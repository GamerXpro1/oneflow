// Customers and suppliers.
import { q, q1, run, nowIso } from '../core/db.js';
import { fail, text, toMajor, activity, isEmail } from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { ORDER_SELECT, withPaymentStatus } from '../services/metrics.js';

function optionalEmail(value) {
  const v = text(value, 'email', { max: 254 });
  if (v && !isEmail(v)) fail(400, 'VALIDATION', 'Email address is not valid', { field: 'email' });
  return v;
}

const CUSTOMER_SELECT = `
SELECT c.*,
  (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('completed', 'refunded')) AS order_count,
  (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('completed', 'refunded')) AS gross_spent,
  (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r JOIN orders o ON o.id = r.order_id WHERE o.customer_id = c.id) AS refunded_total,
  (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('completed', 'refunded')) AS last_order_at,
  (SELECT COALESCE(SUM(MAX(0, o.total
      - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id AND p.kind = 'sale'), 0)
      - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0))), 0)
   FROM orders o WHERE o.customer_id = c.id AND o.status = 'completed') AS balance
FROM customers c
`;

function mapCustomer(c, cur) {
  return {
    id: c.id, name: c.name, phone: c.phone, email: c.email, address: c.address, notes: c.notes,
    order_count: c.order_count, total_spent: toMajor(c.gross_spent - c.refunded_total, cur),
    balance: toMajor(c.balance, cur), last_order_at: c.last_order_at, created_at: c.created_at
  };
}

const SUPPLIER_SELECT = `
SELECT s.*,
  (SELECT COUNT(*) FROM purchases p WHERE p.supplier_id = s.id) AS purchase_count,
  (SELECT COALESCE(SUM(pi.qty_received * pi.unit_cost), 0) FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id WHERE p.supplier_id = s.id) AS total_purchases,
  (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.supplier_id = s.id AND pay.kind = 'supplier_payment') AS total_paid
FROM suppliers s
`;

function mapSupplier(s, cur) {
  return {
    id: s.id, name: s.name, contact_name: s.contact_name, phone: s.phone, email: s.email, address: s.address,
    notes: s.notes, purchase_count: s.purchase_count, total_purchases: toMajor(s.total_purchases, cur),
    total_paid: toMajor(s.total_paid, cur), balance: toMajor(s.total_purchases - s.total_paid, cur), created_at: s.created_at
  };
}

export function registerContactRoutes(router) {
  /* ---------- Customers ---------- */
  router.get('/api/biz/customers', bizRoute('customers.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const where = [`c.business_id = ?`];
    const params = [b.id];
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(c.name) LIKE ? OR LOWER(COALESCE(c.phone, '')) LIKE ? OR LOWER(COALESCE(c.email, '')) LIKE ?)`);
      params.push(s, s, s);
    }
    const segment = ctx.query.segment;
    let rows = q(`${CUSTOMER_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.name COLLATE NOCASE`, ...params);
    if (segment === 'with_balance') rows = rows.filter((r) => r.balance > 0);
    if (segment === 'vip') rows = rows.filter((r) => r.order_count >= 3);
    if (segment === 'new') rows = rows.filter((r) => r.created_at >= new Date(Date.now() - 30 * 86400000).toISOString());
    ctx.json({ items: rows.map((r) => mapCustomer(r, cur)), total: rows.length });
  }));

  router.get('/api/biz/customers/:id', bizRoute('customers.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const row = q1(`${CUSTOMER_SELECT} WHERE c.business_id = ? AND c.id = ?`, b.id, id);
    if (!row) fail(404, 'NOT_FOUND', 'Customer not found');
    const orders = q(
      `${ORDER_SELECT} WHERE o.business_id = ? AND o.customer_id = ? ORDER BY o.id DESC LIMIT 100`, b.id, id
    ).map((o) => {
      const x = withPaymentStatus(o);
      return {
        id: x.id, number: x.number, channel: x.channel, status: x.status, payment_status: x.payment_status,
        total: toMajor(x.total, cur), paid: toMajor(x.paid, cur), refunded: toMajor(x.refunded, cur),
        due: toMajor(x.due, cur), created_at: x.created_at, items_count: x.items_count
      };
    });
    ctx.json({ customer: mapCustomer(row, cur), orders });
  }));

  router.post('/api/biz/customers', bizRoute('customers.manage', async (ctx) => {
    const b = ctx.biz;
    const name = text(ctx.body.name, 'name', { required: true, max: 120 });
    const phone = text(ctx.body.phone, 'phone', { max: 40 });
    const email = optionalEmail(ctx.body.email);
    const address = text(ctx.body.address, 'address', { max: 300 });
    const notes = text(ctx.body.notes, 'notes', { max: 1000 });
    const now = nowIso();
    const info = run(
      `INSERT INTO customers (business_id, name, phone, email, address, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id, name, phone, email, address, notes, now, now
    );
    activity(b.id, ctx.user.id, 'customer.created', `Customer "${name}" added`);
    const row = q1(`${CUSTOMER_SELECT} WHERE c.id = ?`, info.lastId);
    ctx.json({ customer: mapCustomer(row, b.currency) }, 201);
  }));

  router.patch('/api/biz/customers/:id', bizRoute('customers.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM customers WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Customer not found');
    const body = ctx.body;
    const name = body.name !== undefined ? text(body.name, 'name', { required: true, max: 120 }) : existing.name;
    const phone = body.phone !== undefined ? text(body.phone, 'phone', { max: 40 }) : existing.phone;
    const email = body.email !== undefined ? optionalEmail(body.email) : existing.email;
    const address = body.address !== undefined ? text(body.address, 'address', { max: 300 }) : existing.address;
    const notes = body.notes !== undefined ? text(body.notes, 'notes', { max: 1000 }) : existing.notes;
    run(`UPDATE customers SET name = ?, phone = ?, email = ?, address = ?, notes = ?, updated_at = ? WHERE id = ?`,
      name, phone, email, address, notes, nowIso(), id);
    const row = q1(`${CUSTOMER_SELECT} WHERE c.id = ?`, id);
    ctx.json({ customer: mapCustomer(row, b.currency) });
  }));

  router.delete('/api/biz/customers/:id', bizRoute('customers.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM customers WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Customer not found');
    const bal = q1(
      `SELECT COALESCE(SUM(MAX(0, o.total
          - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id AND p.kind = 'sale'), 0)
          - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0))), 0) AS b
       FROM orders o WHERE o.customer_id = ? AND o.status = 'completed'`, id
    ).b;
    if (bal > 0) fail(409, 'CUSTOMER_HAS_BALANCE', 'This customer has an outstanding balance. Settle it before deleting.');
    run(`DELETE FROM customers WHERE id = ?`, id);
    activity(b.id, ctx.user.id, 'customer.deleted', `Customer "${existing.name}" deleted`);
    ctx.json({ ok: true });
  }));

  /* ---------- Suppliers ---------- */
  router.get('/api/biz/suppliers', bizRoute('suppliers.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const where = [`s.business_id = ?`];
    const params = [b.id];
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(s.name) LIKE ? OR LOWER(COALESCE(s.phone, '')) LIKE ? OR LOWER(COALESCE(s.email, '')) LIKE ?)`);
      params.push(s, s, s);
    }
    const rows = q(`${SUPPLIER_SELECT} WHERE ${where.join(' AND ')} ORDER BY s.name COLLATE NOCASE`, ...params);
    ctx.json({ items: rows.map((r) => mapSupplier(r, cur)), total: rows.length });
  }));

  router.get('/api/biz/suppliers/:id', bizRoute('suppliers.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const id = Number(ctx.params.id);
    const row = q1(`${SUPPLIER_SELECT} WHERE s.business_id = ? AND s.id = ?`, b.id, id);
    if (!row) fail(404, 'NOT_FOUND', 'Supplier not found');
    const purchases = q(
      `SELECT p.id, p.number, p.reference, p.status, p.total, p.order_date, p.created_at, p.received_at,
              (SELECT COALESCE(SUM(pay.amount), 0) FROM payments pay WHERE pay.purchase_id = p.id AND pay.kind = 'supplier_payment') AS paid,
              (SELECT COALESCE(SUM(pi.qty_received * pi.unit_cost), 0) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS received_value
       FROM purchases p WHERE p.business_id = ? AND p.supplier_id = ? ORDER BY p.id DESC LIMIT 100`, b.id, id
    ).map((p) => ({
      id: p.id, number: p.number, reference: p.reference, status: p.status, total: toMajor(p.total, cur),
      paid: toMajor(p.paid, cur), balance: toMajor(Math.max(0, p.received_value - p.paid), cur),
      order_date: p.order_date, created_at: p.created_at, received_at: p.received_at
    }));
    const payments = q(
      `SELECT pay.id, pay.amount, pay.method, pay.reference, pay.created_at, pay.purchase_id, p.number AS purchase_number
       FROM payments pay LEFT JOIN purchases p ON p.id = pay.purchase_id
       WHERE pay.business_id = ? AND pay.supplier_id = ? AND pay.kind = 'supplier_payment' ORDER BY pay.id DESC LIMIT 100`, b.id, id
    ).map((p) => ({ ...p, amount: toMajor(p.amount, cur) }));
    ctx.json({ supplier: mapSupplier(row, cur), purchases, payments });
  }));

  function parseSupplier(body, existing = null) {
    const has = (k) => body[k] !== undefined;
    const out = {};
    if (!existing || has('name')) out.name = text(body.name, 'name', { required: true, max: 120 });
    if (!existing || has('contact_name')) out.contact_name = text(body.contact_name, 'contact_name', { max: 120 });
    if (!existing || has('phone')) out.phone = text(body.phone, 'phone', { max: 40 });
    if (!existing || has('email')) out.email = optionalEmail(body.email);
    if (!existing || has('address')) out.address = text(body.address, 'address', { max: 300 });
    if (!existing || has('notes')) out.notes = text(body.notes, 'notes', { max: 1000 });
    return out;
  }

  router.post('/api/biz/suppliers', bizRoute('suppliers.manage', async (ctx) => {
    const b = ctx.biz;
    const s = parseSupplier(ctx.body);
    const now = nowIso();
    const info = run(
      `INSERT INTO suppliers (business_id, name, contact_name, phone, email, address, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id, s.name, s.contact_name, s.phone, s.email, s.address, s.notes, now, now
    );
    activity(b.id, ctx.user.id, 'supplier.created', `Supplier "${s.name}" added`);
    const row = q1(`${SUPPLIER_SELECT} WHERE s.id = ?`, info.lastId);
    ctx.json({ supplier: mapSupplier(row, b.currency) }, 201);
  }));

  router.patch('/api/biz/suppliers/:id', bizRoute('suppliers.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM suppliers WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Supplier not found');
    const s = parseSupplier(ctx.body, existing);
    const keys = Object.keys(s);
    if (keys.length) {
      run(`UPDATE suppliers SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...Object.values(s), nowIso(), id);
    }
    const row = q1(`${SUPPLIER_SELECT} WHERE s.id = ?`, id);
    ctx.json({ supplier: mapSupplier(row, b.currency) });
  }));

  router.delete('/api/biz/suppliers/:id', bizRoute('suppliers.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM suppliers WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Supplier not found');
    const bal = q1(
      `SELECT COALESCE(SUM(bal), 0) AS b FROM (
         SELECT (SELECT COALESCE(SUM(pi.qty_received * pi.unit_cost), 0) FROM purchase_items pi WHERE pi.purchase_id = p.id)
           - COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.purchase_id = p.id AND pay.kind = 'supplier_payment'), 0) AS bal
         FROM purchases p WHERE p.supplier_id = ?)`, id
    ).b;
    if (bal > 0) fail(409, 'SUPPLIER_HAS_BALANCE', 'This supplier has an outstanding balance. Settle it before deleting.');
    run(`DELETE FROM suppliers WHERE id = ?`, id);
    activity(b.id, ctx.user.id, 'supplier.deleted', `Supplier "${existing.name}" deleted`);
    ctx.json({ ok: true });
  }));
}
