// Sales (POS) and order management, payments, refunds and receipts data.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import {
  fail, text, int, num, toMinor, toMajor, bool, oneOf, activity, nextNumber, resolvePeriod, localDate, isEmail
} from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { PAYMENT_METHODS } from '../core/catalog.js';
import { addStock, assertStore, stockAt, variantsOf } from '../services/inventory.js';
import { ORDER_SELECT, getOrderRow, withPaymentStatus } from '../services/metrics.js';

const METHODS = PAYMENT_METHODS.map((m) => m.id);

function parsePayments(raw, currency) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) fail(400, 'VALIDATION', 'payments must be a list', { field: 'payments' });
  if (raw.length > 10) fail(400, 'VALIDATION', 'Too many payment lines (max 10)', { field: 'payments' });
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i] || {};
    const amount = toMinor(p.amount ?? 0, currency, `payments[${i}].amount`);
    if (amount < 0) fail(400, 'VALIDATION', 'Payment amount cannot be negative', { field: 'payments' });
    if (amount === 0) continue;
    const method = oneOf(p.method, METHODS, `payments[${i}].method`, 'cash');
    out.push({ method, amount, reference: text(p.reference, `payments[${i}].reference`, { max: 120 }) });
  }
  return out;
}

function prepareLines(biz, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    fail(400, 'VALIDATION', 'Add at least one product', { field: 'items' });
  }
  if (rawItems.length > 200) fail(400, 'VALIDATION', 'Too many items in one order (max 200)', { field: 'items' });
  const cur = biz.currency;
  return rawItems.map((raw, idx) => {
    const productId = Number(raw.product_id);
    const product = q1(`SELECT * FROM products WHERE id = ? AND business_id = ?`, productId, biz.id);
    if (!product) fail(400, 'VALIDATION', `Product not found on line ${idx + 1}`, { field: 'items' });
    if (!product.is_active) fail(400, 'PRODUCT_INACTIVE', `"${product.name}" is archived and cannot be sold`, { field: 'items' });
    const vs = variantsOf(productId);
    const variantId = raw.variant_id ? Number(raw.variant_id) : 0;
    let variant = null;
    if (vs.length > 0) {
      variant = vs.find((v) => v.id === variantId);
      if (!variant) fail(400, 'VALIDATION', `Select a variant for "${product.name}"`, { field: 'items' });
    } else if (variantId) {
      fail(400, 'VALIDATION', `"${product.name}" has no variants`, { field: 'items' });
    }
    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) {
      fail(400, 'VALIDATION', `Quantity on line ${idx + 1} must be a whole number of at least 1`, { field: 'items' });
    }
    const defaultPrice = variant ? variant.price : product.price;
    const unitPrice = raw.unit_price !== undefined && raw.unit_price !== null && raw.unit_price !== ''
      ? toMinor(raw.unit_price, cur, 'unit_price') : defaultPrice;
    if (unitPrice < 0) fail(400, 'VALIDATION', 'Unit price cannot be negative', { field: 'items' });
    const lineDiscount = raw.discount !== undefined && raw.discount !== null && raw.discount !== ''
      ? toMinor(raw.discount, cur, 'discount') : 0;
    if (lineDiscount < 0) fail(400, 'VALIDATION', 'Discount cannot be negative', { field: 'discount' });
    const gross = unitPrice * qty;
    if (lineDiscount > gross) fail(400, 'INVALID_DISCOUNT', `Discount on line ${idx + 1} is larger than its total`, { field: 'discount' });
    return {
      product_id: productId,
      variant_id: variantId,
      name: variant ? `${product.name} — ${variant.name}` : product.name,
      sku: variant ? (variant.sku || product.sku) : product.sku,
      qty,
      unit_price: unitPrice,
      unit_cost: variant ? variant.cost_price : product.cost_price,
      discount: lineDiscount,
      total: gross - lineDiscount
    };
  });
}

function computeTotals(biz, lines, orderDiscount, taxRate) {
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  if (orderDiscount > subtotal) fail(400, 'INVALID_DISCOUNT', 'Discount cannot be larger than the subtotal', { field: 'discount' });
  const taxable = subtotal - orderDiscount;
  let tax;
  let total;
  if (biz.tax_included) {
    tax = taxRate > 0 ? Math.round(taxable - taxable / (1 + taxRate / 100)) : 0;
    total = taxable;
  } else {
    tax = Math.round(taxable * taxRate / 100);
    total = taxable + tax;
  }
  const cogs = lines.reduce((s, l) => s + l.unit_cost * l.qty, 0);
  return { subtotal, tax, total, cogs };
}

function reserveLines(biz, lines, storeId) {
  const need = new Map();
  for (const l of lines) {
    const k = `${l.product_id}:${l.variant_id}`;
    need.set(k, (need.get(k) || 0) + l.qty);
  }
  for (const [k, qty] of need) {
    const [pid, vid] = k.split(':').map(Number);
    const available = stockAt(biz.id, storeId, pid, vid);
    if (available < qty) {
      const line = lines.find((l) => l.product_id === pid && l.variant_id === vid);
      fail(409, 'INSUFFICIENT_STOCK', `Not enough stock for "${line ? line.name : 'product'}" (available: ${available})`, {
        product_id: pid, variant_id: vid, available, requested: qty
      });
    }
  }
  return need;
}

function deductLines(biz, orderId, number, storeId, lines, need, userId) {
  for (const [k, qty] of need) {
    const [pid, vid] = k.split(':').map(Number);
    const line = lines.find((l) => l.product_id === pid && l.variant_id === vid);
    addStock({
      businessId: biz.id, storeId, productId: pid, variantId: vid, delta: -qty,
      type: 'sale', unitCost: line.unit_cost, referenceType: 'order', referenceId: orderId,
      note: number, userId
    });
  }
}

// Applies payments to an order up to the remaining amount. Returns cash change.
function applySalePayments({ biz, storeId, orderId, customerId, payments, total, userId, now }) {
  let remaining = total;
  let change = 0;
  for (const p of payments) {
    const applied = Math.min(p.amount, remaining);
    if (applied > 0) {
      run(
        `INSERT INTO payments (business_id, store_id, order_id, customer_id, direction, kind, amount, method, reference, user_id, created_at)
         VALUES (?, ?, ?, ?, 'in', 'sale', ?, ?, ?, ?, ?)`,
        biz.id, storeId, orderId, customerId || null, applied, p.method, p.reference, userId, now
      );
      remaining -= applied;
    }
    change += p.amount - applied;
  }
  if (change > 0) run(`UPDATE orders SET change = ? WHERE id = ?`, change, orderId);
  return { change, remaining };
}

export function orderDetail(biz, orderId, includeCost = false) {
  const cur = biz.currency;
  const row = getOrderRow(biz.id, orderId);
  if (!row) fail(404, 'NOT_FOUND', 'Order not found');
  const items = q(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id`, orderId).map((i) => ({
    id: i.id, product_id: i.product_id, variant_id: i.variant_id, name: i.name, sku: i.sku, qty: i.qty,
    unit_price: toMajor(i.unit_price, cur), discount: toMajor(i.discount, cur), total: toMajor(i.total, cur),
    ...(includeCost ? { unit_cost: toMajor(i.unit_cost, cur) } : {})
  }));
  const payments = q(
    `SELECT p.id, p.amount, p.method, p.reference, p.kind, p.direction, p.created_at, u.name AS user_name
     FROM payments p LEFT JOIN users u ON u.id = p.user_id WHERE p.order_id = ? ORDER BY p.id`, orderId
  ).map((p) => ({ ...p, amount: toMajor(p.amount, cur) }));
  const refunds = q(
    `SELECT r.id, r.amount, r.reason, r.restock, r.created_at, u.name AS user_name
     FROM refunds r LEFT JOIN users u ON u.id = r.user_id WHERE r.order_id = ? ORDER BY r.id`, orderId
  ).map((r) => ({ ...r, amount: toMajor(r.amount, cur), restock: !!r.restock }));
  const customer = row.customer_id
    ? q1(`SELECT id, name, phone, email, address FROM customers WHERE id = ?`, row.customer_id) : null;
  const store = q1(`SELECT id, name, address, phone FROM stores WHERE id = ?`, row.store_id);
  const order = {
    id: row.id, number: row.number, channel: row.channel, status: row.status, payment_status: row.payment_status,
    store_id: row.store_id, store_name: row.store_name, customer_id: row.customer_id, customer_name: row.customer_name,
    cashier_name: row.cashier_name, subtotal: toMajor(row.subtotal, cur), discount: toMajor(row.discount, cur),
    tax_rate: row.tax_rate, tax: toMajor(row.tax, cur), total: toMajor(row.total, cur), change: toMajor(row.change, cur),
    paid: toMajor(row.paid, cur), refunded: toMajor(row.refunded, cur), due: toMajor(row.due, cur),
    note: row.note, items_count: row.items_count, created_at: row.created_at, completed_at: row.completed_at,
    cancelled_at: row.cancelled_at
  };
  if (includeCost) {
    order.cogs = toMajor(row.cogs, cur);
    order.gross_profit = toMajor(row.total - row.tax - row.cogs, cur);
  }
  return { order, items, payments, refunds, customer, store };
}

function listMoney(row, cur) {
  return {
    id: row.id, number: row.number, channel: row.channel, status: row.status, payment_status: row.payment_status,
    store_id: row.store_id, store_name: row.store_name, customer_id: row.customer_id, customer_name: row.customer_name,
    cashier_name: row.cashier_name, items_count: row.items_count,
    subtotal: toMajor(row.subtotal, cur), discount: toMajor(row.discount, cur), tax: toMajor(row.tax, cur),
    total: toMajor(row.total, cur), paid: toMajor(row.paid, cur), refunded: toMajor(row.refunded, cur),
    due: toMajor(row.due, cur), created_at: row.created_at, completed_at: row.completed_at
  };
}

export function registerOrderRoutes(router) {
  /* ---------- POS catalog ---------- */
  router.get('/api/biz/pos/catalog', bizRoute('pos.sell', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const storeId = ctx.query.store_id ? Number(ctx.query.store_id) : null;
    const stores = q(`SELECT id, name, is_default FROM stores WHERE business_id = ? ORDER BY is_default DESC, id ASC`, b.id);
    const store = storeId ? assertStore(b.id, storeId) : (stores.find((s) => s.is_default) || stores[0]);
    const includeCost = ctx.can('profit.view');
    const products = q(
      `SELECT p.id, p.name, p.sku, p.barcode, p.category_id, p.price, p.cost_price, p.image_url, p.stock_alert,
              COALESCE((SELECT stock FROM inventory i WHERE i.product_id = p.id AND i.variant_id = 0 AND i.store_id = ?), 0) AS stock
       FROM products p WHERE p.business_id = ? AND p.is_active = 1 ORDER BY p.name COLLATE NOCASE`,
      store.id, b.id
    ).map((p) => ({
      id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, category_id: p.category_id,
      price: toMajor(p.price, cur), cost_price: includeCost ? toMajor(p.cost_price, cur) : null,
      image_url: p.image_url, stock: p.stock, stock_alert: p.stock_alert
    }));
    const variants = q(
      `SELECT v.id, v.product_id, v.name, v.sku, v.barcode, v.price, v.cost_price,
              COALESCE((SELECT stock FROM inventory i WHERE i.product_id = v.product_id AND i.variant_id = v.id AND i.store_id = ?), 0) AS stock
       FROM variants v JOIN products p ON p.id = v.product_id
       WHERE v.business_id = ? AND p.is_active = 1 ORDER BY v.id`,
      store.id, b.id
    ).map((v) => ({
      id: v.id, product_id: v.product_id, name: v.name, sku: v.sku, barcode: v.barcode,
      price: toMajor(v.price, cur), cost_price: includeCost ? toMajor(v.cost_price, cur) : null, stock: v.stock
    }));
    const categories = q(`SELECT id, name FROM categories WHERE business_id = ? ORDER BY name COLLATE NOCASE`, b.id);
    const customers = q(`SELECT id, name, phone FROM customers WHERE business_id = ? ORDER BY name COLLATE NOCASE LIMIT 500`, b.id);
    ctx.json({
      store, stores, products, variants, categories, customers,
      currency: cur, tax_rate: b.tax_rate, tax_included: !!b.tax_included
    });
  }));

  /* ---------- POS sale (completed immediately) ---------- */
  router.post('/api/biz/sales', bizRoute('pos.sell', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const store = assertStore(b.id, int(ctx.body.store_id, 'store_id', { required: true, min: 1 }));
    const customerId = ctx.body.customer_id ? int(ctx.body.customer_id, 'customer_id', { min: 1 }) : null;
    if (customerId && !q1(`SELECT id FROM customers WHERE id = ? AND business_id = ?`, customerId, b.id)) {
      fail(400, 'VALIDATION', 'Customer not found', { field: 'customer_id' });
    }
    const lines = prepareLines(b, ctx.body.items);
    const discount = ctx.body.discount ? toMinor(ctx.body.discount, cur, 'discount') : 0;
    if (discount < 0) fail(400, 'VALIDATION', 'Discount cannot be negative', { field: 'discount' });
    const taxRate = ctx.body.tax_rate !== undefined && ctx.body.tax_rate !== null && ctx.body.tax_rate !== ''
      ? num(ctx.body.tax_rate, 'tax_rate', { min: 0, max: 100 }) : b.tax_rate;
    const { subtotal, tax, total, cogs } = computeTotals(b, lines, discount, taxRate);
    const need = reserveLines(b, lines, store.id);
    const payments = parsePayments(ctx.body.payments, cur);
    const paidSum = payments.reduce((s, p) => s + p.amount, 0);
    if (paidSum < total && !customerId) {
      fail(400, 'PAYMENT_REQUIRED', 'The payment does not cover the total. Select a customer to record a credit sale.', {
        total: toMajor(total, cur), paid: toMajor(paidSum, cur)
      });
    }
    const note = text(ctx.body.note, 'note', { max: 500 });

    let change = 0;
    const orderId = tx(() => {
      const now = nowIso();
      const number = nextNumber(b.id, 'order', 'BF-', 6);
      const info = run(
        `INSERT INTO orders (business_id, store_id, number, channel, customer_id, status, subtotal, discount, tax_rate, tax, total, cogs, note, created_by, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, 'pos', ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        b.id, store.id, number, customerId, subtotal, discount, taxRate, tax, total, cogs, note, ctx.user.id, now, now, now
      );
      const oid = info.lastId;
      for (const l of lines) {
        run(
          `INSERT INTO order_items (order_id, business_id, product_id, variant_id, name, sku, qty, unit_price, unit_cost, discount, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          oid, b.id, l.product_id, l.variant_id, l.name, l.sku, l.qty, l.unit_price, l.unit_cost, l.discount, l.total
        );
      }
      deductLines(b, oid, number, store.id, lines, need, ctx.user.id);
      const res = applySalePayments({ biz: b, storeId: store.id, orderId: oid, customerId, payments, total, userId: ctx.user.id, now });
      change = res.change;
      if (res.remaining > 0) {
        run(`UPDATE orders SET note = COALESCE(note, '') || ? WHERE id = ?`, '', oid);
      }
      activity(b.id, ctx.user.id, 'sale.created', `Sale ${number} — ${toMajor(total, cur)} ${cur}`, { order_id: oid });
      return oid;
    });
    const detail = orderDetail(b, orderId, ctx.can('profit.view'));
    detail.order.change = toMajor(change, cur);
    ctx.json(detail, 201);
  }));

  /* ---------- Manual orders (pending until completed) ---------- */
  router.post('/api/biz/orders', bizRoute('pos.sell', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const store = assertStore(b.id, int(ctx.body.store_id, 'store_id', { required: true, min: 1 }));
    const customerId = ctx.body.customer_id ? int(ctx.body.customer_id, 'customer_id', { min: 1 }) : null;
    if (customerId && !q1(`SELECT id FROM customers WHERE id = ? AND business_id = ?`, customerId, b.id)) {
      fail(400, 'VALIDATION', 'Customer not found', { field: 'customer_id' });
    }
    const lines = prepareLines(b, ctx.body.items);
    const discount = ctx.body.discount ? toMinor(ctx.body.discount, cur, 'discount') : 0;
    if (discount < 0) fail(400, 'VALIDATION', 'Discount cannot be negative', { field: 'discount' });
    const taxRate = ctx.body.tax_rate !== undefined && ctx.body.tax_rate !== null && ctx.body.tax_rate !== ''
      ? num(ctx.body.tax_rate, 'tax_rate', { min: 0, max: 100 }) : b.tax_rate;
    const { subtotal, tax, total, cogs } = computeTotals(b, lines, discount, taxRate);
    const note = text(ctx.body.note, 'note', { max: 500 });
    const channel = oneOf(ctx.body.channel, ['order', 'phone', 'whatsapp', 'online'], 'channel', 'order');

    const orderId = tx(() => {
      const now = nowIso();
      const number = nextNumber(b.id, 'order', 'BF-', 6);
      const info = run(
        `INSERT INTO orders (business_id, store_id, number, channel, customer_id, status, subtotal, discount, tax_rate, tax, total, cogs, note, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        b.id, store.id, number, channel, customerId, subtotal, discount, taxRate, tax, total, cogs, note, ctx.user.id, now, now
      );
      const oid = info.lastId;
      for (const l of lines) {
        run(
          `INSERT INTO order_items (order_id, business_id, product_id, variant_id, name, sku, qty, unit_price, unit_cost, discount, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          oid, b.id, l.product_id, l.variant_id, l.name, l.sku, l.qty, l.unit_price, l.unit_cost, l.discount, l.total
        );
      }
      activity(b.id, ctx.user.id, 'order.created', `Order ${number} created (${toMajor(total, cur)} ${cur})`, { order_id: oid });
      return oid;
    });
    ctx.json(orderDetail(b, orderId, ctx.can('profit.view')), 201);
  }));

  router.get('/api/biz/orders', bizRoute('orders.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const query = ctx.query;
    const where = [`o.business_id = ?`];
    const params = [b.id];
    if (query.status) { where.push(`o.status = ?`); params.push(String(query.status)); }
    if (query.channel) { where.push(`o.channel = ?`); params.push(String(query.channel)); }
    if (query.store_id) { where.push(`o.store_id = ?`); params.push(Number(query.store_id)); }
    if (query.customer_id) { where.push(`o.customer_id = ?`); params.push(Number(query.customer_id)); }
    if (query.search) {
      const s = `%${String(query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(o.number) LIKE ? OR LOWER(COALESCE(c.name, '')) LIKE ? OR LOWER(COALESCE(c.phone, '')) LIKE ?)`);
      params.push(s, s, s);
    }
    if (query.period || query.from || query.to) {
      const p = resolvePeriod(query, b.timezone);
      where.push(`o.created_at >= ? AND o.created_at < ?`);
      params.push(p.startIso, p.endIso);
    }
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 25));
    let rows = q(`${ORDER_SELECT} WHERE ${where.join(' AND ')} ORDER BY o.id DESC LIMIT 3000`, ...params).map(withPaymentStatus);
    const totalBefore = rows.length;
    let sumTotal = rows.reduce((s, r) => s + r.total, 0);
    if (query.payment_status) rows = rows.filter((r) => r.payment_status === query.payment_status);
    if (query.payment_status === 'unpaid' || query.payment_status === 'partial') {
      sumTotal = rows.reduce((s, r) => s + r.due, 0);
    }
    const total = rows.length;
    const start = (page - 1) * pageSize;
    const items = rows.slice(start, start + pageSize).map((r) => listMoney(r, cur));
    if (!ctx.can('profit.view')) {
      for (const it of items) { delete it.margin; }
    }
    ctx.json({
      items, total, page, pageSize, truncated: totalBefore >= 3000,
      summary: { count: rows.length, total: toMajor(sumTotal, cur) }
    });
  }));

  router.get('/api/biz/orders/:id', bizRoute('orders.view', async (ctx) => {
    const id = Number(ctx.params.id);
    ctx.json(orderDetail(ctx.biz, id, ctx.can('profit.view')));
  }));

  router.post('/api/biz/orders/:id/complete', bizRoute('orders.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const order = q1(`SELECT * FROM orders WHERE id = ? AND business_id = ?`, id, b.id);
    if (!order) fail(404, 'NOT_FOUND', 'Order not found');
    if (order.status !== 'pending') fail(409, 'INVALID_STATUS', 'Only pending orders can be completed');
    const items = q(`SELECT * FROM order_items WHERE order_id = ? ORDER BY id`, id);
    const lines = items.map((i) => ({
      product_id: i.product_id, variant_id: i.variant_id, name: i.name, sku: i.sku,
      qty: i.qty, unit_price: i.unit_price, unit_cost: i.unit_cost, discount: i.discount, total: i.total
    }));
    const need = reserveLines(b, lines, order.store_id);
    const payments = parsePayments(ctx.body.payments, cur);
    const paidSum = payments.reduce((s, p) => s + p.amount, 0);
    if (paidSum < order.total && !order.customer_id) {
      fail(400, 'PAYMENT_REQUIRED', 'The payment does not cover the total. Link a customer to record a credit sale.');
    }
    tx(() => {
      const now = nowIso();
      deductLines(b, id, order.number, order.store_id, lines, need, ctx.user.id);
      applySalePayments({ biz: b, storeId: order.store_id, orderId: id, customerId: order.customer_id, payments, total: order.total, userId: ctx.user.id, now });
      run(`UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?`, now, now, id);
      activity(b.id, ctx.user.id, 'order.completed', `Order ${order.number} completed`, { order_id: id });
    });
    ctx.json(orderDetail(b, id, ctx.can('profit.view')));
  }));

  router.post('/api/biz/orders/:id/payments', bizRoute('orders.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const row = getOrderRow(b.id, id);
    if (!row) fail(404, 'NOT_FOUND', 'Order not found');
    if (row.status !== 'completed') fail(409, 'INVALID_STATUS', 'Payments can only be added to completed orders with a balance');
    const due = row.due;
    if (due <= 0) fail(409, 'NOTHING_DUE', 'This order is fully paid');
    const amount = toMinor(ctx.body.amount, cur, 'amount');
    if (amount <= 0) fail(400, 'VALIDATION', 'Amount must be greater than zero', { field: 'amount' });
    if (amount > due) fail(400, 'OVERPAYMENT', `Amount is larger than the balance due (${toMajor(due, cur)} ${cur})`, { due: toMajor(due, cur) });
    const method = oneOf(ctx.body.method, METHODS, 'method', 'cash');
    const reference = text(ctx.body.reference, 'reference', { max: 120 });
    tx(() => {
      run(
        `INSERT INTO payments (business_id, store_id, order_id, customer_id, direction, kind, amount, method, reference, user_id, created_at)
         VALUES (?, ?, ?, ?, 'in', 'sale', ?, ?, ?, ?, ?)`,
        b.id, row.store_id, id, row.customer_id, amount, method, reference, ctx.user.id, nowIso()
      );
      run(`UPDATE orders SET updated_at = ? WHERE id = ?`, nowIso(), id);
      activity(b.id, ctx.user.id, 'order.payment', `Payment of ${toMajor(amount, cur)} ${cur} on order ${row.number}`, { order_id: id });
    });
    ctx.json(orderDetail(b, id, ctx.can('profit.view')));
  }));

  router.post('/api/biz/orders/:id/cancel', bizRoute('orders.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const order = q1(`SELECT * FROM orders WHERE id = ? AND business_id = ?`, id, b.id);
    if (!order) fail(404, 'NOT_FOUND', 'Order not found');
    if (order.status !== 'pending') fail(409, 'INVALID_STATUS', 'Only pending orders can be cancelled. Use a refund for completed sales.');
    run(`UPDATE orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), id);
    activity(b.id, ctx.user.id, 'order.cancelled', `Order ${order.number} cancelled`, { order_id: id, reason: text(ctx.body.reason, 'reason', { max: 200 }) });
    ctx.json(orderDetail(b, id, ctx.can('profit.view')));
  }));

  router.post('/api/biz/orders/:id/refund', bizRoute('orders.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const row = getOrderRow(b.id, id);
    if (!row) fail(404, 'NOT_FOUND', 'Order not found');
    if (row.status !== 'completed') fail(409, 'INVALID_STATUS', 'Only completed orders can be refunded');
    const remaining = row.total - row.refunded;
    if (remaining <= 0) fail(409, 'INVALID_STATUS', 'This order is already fully refunded');
    const amount = ctx.body.amount !== undefined && ctx.body.amount !== null && ctx.body.amount !== ''
      ? toMinor(ctx.body.amount, cur, 'amount') : remaining;
    if (amount <= 0) fail(400, 'VALIDATION', 'Refund amount must be greater than zero', { field: 'amount' });
    if (amount > remaining) fail(400, 'INVALID_REFUND', 'Refund amount is larger than the refundable balance', { maximum: toMajor(remaining, cur) });
    const fullRefund = row.refunded + amount >= row.total;
    const restock = fullRefund && bool(ctx.body.restock);
    const reason = text(ctx.body.reason, 'reason', { max: 300 });
    const method = oneOf(ctx.body.method, METHODS, 'method', 'cash');

    const priorReversed = q1(`SELECT COALESCE(SUM(cogs), 0) AS c FROM refunds WHERE order_id = ?`, id).c;
    const maxReversal = Math.max(0, row.cogs - priorReversed);
    const cogsReversal = fullRefund ? maxReversal
      : Math.min(maxReversal, row.total > 0 ? Math.round(row.cogs * amount / row.total) : 0);
    const paidNet = row.paid - q1(
      `SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE order_id = ? AND kind = 'refund' AND direction = 'out'`, id
    ).c;
    const cashOut = Math.min(amount, Math.max(0, paidNet));

    tx(() => {
      const now = nowIso();
      run(
        `INSERT INTO refunds (business_id, order_id, amount, cogs, reason, restock, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        b.id, id, amount, cogsReversal, reason, restock ? 1 : 0, ctx.user.id, now
      );
      if (restock) {
        const items = q(`SELECT * FROM order_items WHERE order_id = ? AND restocked = 0 ORDER BY id`, id);
        for (const it of items) {
          addStock({
            businessId: b.id, storeId: row.store_id, productId: it.product_id, variantId: it.variant_id,
            delta: it.qty, type: 'return', unitCost: it.unit_cost, referenceType: 'refund', referenceId: id,
            note: `Refund ${row.number}`, userId: ctx.user.id
          });
          run(`UPDATE order_items SET restocked = 1 WHERE id = ?`, it.id);
        }
      }
      if (cashOut > 0) {
        run(
          `INSERT INTO payments (business_id, store_id, order_id, customer_id, direction, kind, amount, method, reference, note, user_id, created_at)
           VALUES (?, ?, ?, ?, 'out', 'refund', ?, ?, ?, ?, ?, ?)`,
          b.id, row.store_id, id, row.customer_id, cashOut, method, null, reason, ctx.user.id, now
        );
      }
      run(
        `UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`,
        fullRefund ? 'refunded' : 'completed', now, id
      );
      activity(b.id, ctx.user.id, 'order.refunded', `Refund of ${toMajor(amount, cur)} ${cur} on order ${row.number}${restock ? ' (stock returned)' : ''}`, { order_id: id });
    });
    ctx.json(orderDetail(b, id, ctx.can('profit.view')));
  }));
}
