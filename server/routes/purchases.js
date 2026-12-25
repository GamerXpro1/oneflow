// Purchase orders and supplier replenishment.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import {
  fail, text, int, toMinor, toMajor, oneOf, activity, nextNumber, isDateStr, localDate
} from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { PAYMENT_METHODS } from '../core/catalog.js';
import { addStock, assertStore, variantsOf } from '../services/inventory.js';
import { payables } from '../services/metrics.js';

const METHODS = PAYMENT_METHODS.map((m) => m.id);

function parsePayments(raw, currency) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) fail(400, 'VALIDATION', 'payments must be a list', { field: 'payments' });
  const out = [];
  for (let i = 0; i < raw.length && i < 10; i++) {
    const p = raw[i] || {};
    const amount = toMinor(p.amount ?? 0, currency, `payments[${i}].amount`);
    if (amount < 0) fail(400, 'VALIDATION', 'Payment amount cannot be negative', { field: 'payments' });
    if (amount === 0) continue;
    out.push({
      method: oneOf(p.method, METHODS, `payments[${i}].method`, 'cash'),
      amount, reference: text(p.reference, `payments[${i}].reference`, { max: 120 })
    });
  }
  return out;
}

function purchaseDetail(biz, id) {
  const cur = biz.currency;
  const p = q1(
    `SELECT p.*, s.name AS supplier_name, st.name AS store_name,
       (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.purchase_id = p.id AND pay.kind = 'supplier_payment') AS paid
     FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN stores st ON st.id = p.store_id
     WHERE p.business_id = ? AND p.id = ?`, biz.id, id
  );
  if (!p) fail(404, 'NOT_FOUND', 'Purchase order not found');
  const items = q(
    `SELECT pi.*, (SELECT COALESCE(SUM(stock),0) FROM inventory i WHERE i.product_id = pi.product_id AND i.variant_id = pi.variant_id AND i.business_id = pi.business_id) AS stock_on_hand
     FROM purchase_items pi WHERE pi.purchase_id = ? ORDER BY pi.id`, id
  ).map((i) => ({
    id: i.id, product_id: i.product_id, variant_id: i.variant_id, name: i.name, qty: i.qty,
    unit_cost: toMajor(i.unit_cost, cur), qty_received: i.qty_received, received: !!i.received,
    remaining: Math.max(0, i.qty - i.qty_received), stock_on_hand: i.stock_on_hand
  }));
  const payments = q(
    `SELECT pay.id, pay.amount, pay.method, pay.reference, pay.created_at, u.name AS user_name
     FROM payments pay LEFT JOIN users u ON u.id = pay.user_id
     WHERE pay.purchase_id = ? AND pay.kind = 'supplier_payment' ORDER BY pay.id`, id
  ).map((x) => ({ ...x, amount: toMajor(x.amount, cur) }));
  const receivedValue = q1(`SELECT COALESCE(SUM(qty_received * unit_cost), 0) AS v FROM purchase_items WHERE purchase_id = ?`, id).v;
  return {
    purchase: {
      id: p.id, number: p.number, reference: p.reference, status: p.status,
      supplier_id: p.supplier_id, supplier_name: p.supplier_name, store_id: p.store_id, store_name: p.store_name,
      total: toMajor(p.total, cur), paid: toMajor(p.paid, cur),
      balance: toMajor(Math.max(0, receivedValue - p.paid), cur),
      order_date: p.order_date, notes: p.notes, created_at: p.created_at, received_at: p.received_at
    },
    items, payments
  };
}

export function registerPurchaseRoutes(router) {
  router.get('/api/biz/purchases', bizRoute('purchases.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const where = [`p.business_id = ?`];
    const params = [b.id];
    if (ctx.query.status) { where.push(`p.status = ?`); params.push(String(ctx.query.status)); }
    if (ctx.query.supplier_id) { where.push(`p.supplier_id = ?`); params.push(Number(ctx.query.supplier_id)); }
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(p.number) LIKE ? OR LOWER(COALESCE(p.reference, '')) LIKE ? OR LOWER(COALESCE(s.name, '')) LIKE ?)`);
      params.push(s, s, s);
    }
    const rows = q(
      `SELECT p.*, s.name AS supplier_name, st.name AS store_name,
         (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.purchase_id = p.id AND pay.kind = 'supplier_payment') AS paid,
         (SELECT COALESCE(SUM(pi.qty_received * pi.unit_cost), 0) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS received_value,
         (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
       FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN stores st ON st.id = p.store_id
       WHERE ${where.join(' AND ')} ORDER BY p.id DESC LIMIT 500`, ...params
    ).map((p) => ({
      id: p.id, number: p.number, reference: p.reference, status: p.status, supplier_id: p.supplier_id,
      supplier_name: p.supplier_name, store_id: p.store_id, store_name: p.store_name, item_count: p.item_count,
      total: toMajor(p.total, cur), paid: toMajor(p.paid, cur),
      balance: toMajor(Math.max(0, p.received_value - p.paid), cur),
      order_date: p.order_date, created_at: p.created_at, received_at: p.received_at
    }));
    ctx.json({ items: rows, total: rows.length, payables: toMajor(payables(b.id).total, cur) });
  }));

  router.get('/api/biz/purchases/:id', bizRoute('purchases.view', async (ctx) => {
    ctx.json(purchaseDetail(ctx.biz, Number(ctx.params.id)));
  }));

  router.post('/api/biz/purchases', bizRoute('purchases.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const store = assertStore(b.id, int(ctx.body.store_id, 'store_id', { required: true, min: 1 }));
    const supplierId = int(ctx.body.supplier_id, 'supplier_id', { required: true, min: 1 });
    if (!q1(`SELECT id FROM suppliers WHERE id = ? AND business_id = ?`, supplierId, b.id)) {
      fail(400, 'VALIDATION', 'Supplier not found', { field: 'supplier_id' });
    }
    const today = localDate(nowIso(), b.timezone);
    const orderDate = ctx.body.order_date ? String(ctx.body.order_date) : today;
    if (!isDateStr(orderDate)) fail(400, 'VALIDATION', 'Invalid order date', { field: 'order_date' });
    if (!Array.isArray(ctx.body.items) || ctx.body.items.length === 0) fail(400, 'VALIDATION', 'Add at least one product to the purchase order', { field: 'items' });
    if (ctx.body.items.length > 200) fail(400, 'VALIDATION', 'Too many items (max 200)');

    const lines = ctx.body.items.map((raw, idx) => {
      const product = q1(`SELECT * FROM products WHERE id = ? AND business_id = ?`, Number(raw.product_id), b.id);
      if (!product) fail(400, 'VALIDATION', `Product not found on line ${idx + 1}`, { field: 'items' });
      const vs = variantsOf(product.id);
      const variantId = raw.variant_id ? Number(raw.variant_id) : 0;
      let variant = null;
      if (vs.length > 0) {
        variant = vs.find((v) => v.id === variantId);
        if (!variant) fail(400, 'VALIDATION', `Select a variant for "${product.name}"`, { field: 'items' });
      } else if (variantId) fail(400, 'VALIDATION', `"${product.name}" has no variants`, { field: 'items' });
      const qty = Number(raw.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 10000000) fail(400, 'VALIDATION', `Quantity on line ${idx + 1} is not valid`, { field: 'items' });
      const unitCost = raw.unit_cost !== undefined && raw.unit_cost !== null && raw.unit_cost !== ''
        ? toMinor(raw.unit_cost, cur, 'unit_cost') : (variant ? variant.cost_price : product.cost_price);
      if (unitCost < 0) fail(400, 'VALIDATION', 'Unit cost cannot be negative', { field: 'items' });
      return {
        product_id: product.id, variant_id: variantId,
        name: variant ? `${product.name} — ${variant.name}` : product.name,
        qty, unit_cost: unitCost
      };
    });
    const total = lines.reduce((s, l) => s + l.qty * l.unit_cost, 0);
    const reference = text(ctx.body.reference, 'reference', { max: 80 });
    const notes = text(ctx.body.notes, 'notes', { max: 500 });

    const id = tx(() => {
      const now = nowIso();
      const number = nextNumber(b.id, 'purchase', 'PO-', 6);
      const info = run(
        `INSERT INTO purchases (business_id, store_id, supplier_id, number, reference, status, total, order_date, notes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'ordered', ?, ?, ?, ?, ?)`,
        b.id, store.id, supplierId, number, reference, total, orderDate, notes, ctx.user.id, now
      );
      for (const l of lines) {
        run(
          `INSERT INTO purchase_items (purchase_id, business_id, product_id, variant_id, name, qty, unit_cost, qty_received, received)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)`,
          info.lastId, b.id, l.product_id, l.variant_id, l.name, l.qty, l.unit_cost
        );
      }
      activity(b.id, ctx.user.id, 'purchase.created', `Purchase order ${number} created (${toMajor(total, cur)} ${cur})`, { purchase_id: info.lastId });
      return info.lastId;
    });
    ctx.json(purchaseDetail(b, id), 201);
  }));

  router.post('/api/biz/purchases/:id/receive', bizRoute('purchases.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const purchase = q1(`SELECT * FROM purchases WHERE id = ? AND business_id = ?`, id, b.id);
    if (!purchase) fail(404, 'NOT_FOUND', 'Purchase order not found');
    if (purchase.status !== 'ordered') fail(409, 'INVALID_STATUS', 'Only open purchase orders can receive stock');
    const items = q(`SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id`, id);
    const bodyItems = Array.isArray(ctx.body.items) ? ctx.body.items : null;
    const plan = [];
    for (const it of items) {
      const remaining = it.qty - it.qty_received;
      if (remaining <= 0) continue;
      let take = remaining;
      if (bodyItems) {
        const requested = bodyItems.find((x) => Number(x.id) === it.id);
        if (!requested) continue;
        take = int(requested.qty_received, 'qty_received', { min: 0, max: remaining, fallback: 0 });
      }
      if (take > 0) plan.push({ item: it, take });
    }
    if (plan.length === 0) fail(400, 'VALIDATION', 'Enter at least one quantity to receive');
    const payments = parsePayments(ctx.body.payments, cur);
    const updateCost = ctx.body.update_cost === undefined ? true : !!ctx.body.update_cost;

    tx(() => {
      const now = nowIso();
      for (const { item, take } of plan) {
        addStock({
          businessId: b.id, storeId: purchase.store_id, productId: item.product_id, variantId: item.variant_id,
          delta: take, type: 'purchase', unitCost: item.unit_cost, referenceType: 'purchase', referenceId: id,
          note: purchase.number, userId: ctx.user.id
        });
        const newReceived = item.qty_received + take;
        run(`UPDATE purchase_items SET qty_received = ?, received = ? WHERE id = ?`,
          newReceived, newReceived >= item.qty ? 1 : 0, item.id);
        if (updateCost && item.unit_cost > 0) {
          if (item.variant_id > 0) run(`UPDATE variants SET cost_price = ? WHERE id = ? AND product_id = ?`, item.unit_cost, item.variant_id, item.product_id);
          else run(`UPDATE products SET cost_price = ?, updated_at = ? WHERE id = ?`, item.unit_cost, now, item.product_id);
        }
      }
      for (const p of payments) {
        run(
          `INSERT INTO payments (business_id, store_id, purchase_id, supplier_id, direction, kind, amount, method, reference, user_id, created_at)
           VALUES (?, ?, ?, ?, 'out', 'supplier_payment', ?, ?, ?, ?, ?)`,
          b.id, purchase.store_id, id, purchase.supplier_id, p.amount, p.method, p.reference, ctx.user.id, now
        );
      }
      const open = q1(`SELECT COUNT(*) AS c FROM purchase_items WHERE purchase_id = ? AND received = 0`, id).c;
      if (open === 0) {
        run(`UPDATE purchases SET status = 'received', received_at = ? WHERE id = ?`, now, id);
      }
      activity(b.id, ctx.user.id, 'purchase.received', `Stock received for ${purchase.number}`, { purchase_id: id });
    });
    ctx.json(purchaseDetail(b, id));
  }));

  router.post('/api/biz/purchases/:id/pay', bizRoute('purchases.manage', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const purchase = q1(`SELECT * FROM purchases WHERE id = ? AND business_id = ?`, id, b.id);
    if (!purchase) fail(404, 'NOT_FOUND', 'Purchase order not found');
    if (purchase.status === 'cancelled') fail(409, 'INVALID_STATUS', 'This purchase order is cancelled');
    const receivedValue = q1(`SELECT COALESCE(SUM(qty_received * unit_cost), 0) AS v FROM purchase_items WHERE purchase_id = ?`, id).v;
    const paid = q1(`SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE purchase_id = ? AND kind = 'supplier_payment'`, id).v;
    const balance = Math.max(0, receivedValue - paid);
    if (balance <= 0) fail(409, 'NOTHING_DUE', 'There is no balance to pay on this purchase order');
    const amount = toMinor(ctx.body.amount, cur, 'amount');
    if (amount <= 0) fail(400, 'VALIDATION', 'Amount must be greater than zero', { field: 'amount' });
    if (amount > balance) fail(400, 'OVERPAYMENT', `Amount is larger than the balance due (${toMajor(balance, cur)} ${cur})`, { due: toMajor(balance, cur) });
    const method = oneOf(ctx.body.method, METHODS, 'method', 'cash');
    const reference = text(ctx.body.reference, 'reference', { max: 120 });
    tx(() => {
      run(
        `INSERT INTO payments (business_id, store_id, purchase_id, supplier_id, direction, kind, amount, method, reference, user_id, created_at)
         VALUES (?, ?, ?, ?, 'out', 'supplier_payment', ?, ?, ?, ?, ?)`,
        b.id, purchase.store_id, id, purchase.supplier_id, amount, method, reference, ctx.user.id, nowIso()
      );
      activity(b.id, ctx.user.id, 'purchase.payment', `Supplier payment of ${toMajor(amount, cur)} ${cur} on ${purchase.number}`, { purchase_id: id });
    });
    ctx.json(purchaseDetail(b, id));
  }));

  router.post('/api/biz/purchases/:id/cancel', bizRoute('purchases.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const purchase = q1(`SELECT * FROM purchases WHERE id = ? AND business_id = ?`, id, b.id);
    if (!purchase) fail(404, 'NOT_FOUND', 'Purchase order not found');
    const received = q1(`SELECT COALESCE(SUM(qty_received), 0) AS q FROM purchase_items WHERE purchase_id = ?`, id).q;
    const paid = q1(`SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE purchase_id = ? AND kind = 'supplier_payment'`, id).v;
    if (purchase.status !== 'ordered' || received > 0) fail(409, 'INVALID_STATUS', 'Only open purchase orders without received stock can be cancelled');
    if (paid > 0) fail(409, 'PAYMENT_EXISTS', 'This purchase order already has supplier payments recorded');
    run(`UPDATE purchases SET status = 'cancelled', cancelled_at = ? WHERE id = ?`, nowIso(), id);
    activity(b.id, ctx.user.id, 'purchase.cancelled', `Purchase order ${purchase.number} cancelled`, { purchase_id: id });
    ctx.json(purchaseDetail(b, id));
  }));
}
