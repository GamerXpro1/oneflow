// Business metrics computed from real stored data. All amounts are integer minor units.
import { q, q1 } from '../core/db.js';

export const ORDER_SELECT = `
SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, s.name AS store_name, u.name AS cashier_name,
  COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id AND p.kind = 'sale'), 0) AS paid,
  COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0) AS refunded,
  (SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
FROM orders o
LEFT JOIN customers c ON c.id = o.customer_id
LEFT JOIN stores s ON s.id = o.store_id
LEFT JOIN users u ON u.id = o.created_by
`;

export function withPaymentStatus(o) {
  const paid = o.paid || 0;
  const refunded = o.refunded || 0;
  const total = o.total || 0;
  let payment_status;
  if (o.status === 'cancelled') payment_status = 'cancelled';
  else if (o.status === 'pending') payment_status = 'unpaid';
  else if (total > 0 && refunded >= total) payment_status = 'refunded';
  else if (paid >= total - refunded) payment_status = 'paid';
  else if (paid > 0 || refunded > 0) payment_status = 'partial';
  else payment_status = 'unpaid';
  const due = o.status === 'completed' ? Math.max(0, total - refunded - paid) : 0;
  return { ...o, payment_status, due };
}

export function getOrderRow(businessId, orderId) {
  const row = q1(`${ORDER_SELECT} WHERE o.business_id = ? AND o.id = ?`, businessId, orderId);
  return row ? withPaymentStatus(row) : null;
}

export function listOrderRows(businessId, startIso, endIso) {
  return q(
    `${ORDER_SELECT} WHERE o.business_id = ? AND o.created_at >= ? AND o.created_at < ? ORDER BY o.created_at DESC`,
    businessId, startIso, endIso
  ).map(withPaymentStatus);
}

// Completed/refunded sales in a UTC instant range, minus refunds issued in that range.
export function periodSales(businessId, startIso, endIso) {
  const orders = q(
    `SELECT id, total, cogs, discount, tax, store_id, channel, created_at FROM orders
     WHERE business_id = ? AND status IN ('completed', 'refunded') AND created_at >= ? AND created_at < ?`,
    businessId, startIso, endIso
  );
  const refunds = q(
    `SELECT order_id, amount, cogs, created_at FROM refunds
     WHERE business_id = ? AND created_at >= ? AND created_at < ?`,
    businessId, startIso, endIso
  );
  const items = q1(
    `SELECT COALESCE(SUM(oi.qty), 0) AS qty FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?`,
    businessId, startIso, endIso
  );
  const grossRevenue = orders.reduce((s, o) => s + o.total, 0);
  const taxCollected = orders.reduce((s, o) => s + o.tax, 0);
  const refundsTotal = refunds.reduce((s, r) => s + r.amount, 0);
  const cogsGross = orders.reduce((s, o) => s + o.cogs, 0);
  const cogsRefund = refunds.reduce((s, r) => s + r.cogs, 0);
  // Revenue is net of tax collected for the tax authority, minus refunds issued in the period.
  const revenue = grossRevenue - taxCollected - refundsTotal;
  const cogs = cogsGross - cogsRefund;
  return {
    grossRevenue,
    refunds: refundsTotal,
    revenue,
    cogs,
    grossProfit: revenue - cogs,
    ordersCount: orders.length,
    itemsSold: items.qty,
    discounts: orders.reduce((s, o) => s + o.discount, 0),
    tax: taxCollected,
    _orders: orders,
    _refunds: refunds
  };
}

export function stripInternal(m) {
  const { _orders, _refunds, ...rest } = m;
  return rest;
}

// Expenses use the expense_date field (YYYY-MM-DD in the business time zone).
export function periodExpenses(businessId, from, to) {
  const rows = q(
    `SELECT category, amount, method, expense_date FROM expenses
     WHERE business_id = ? AND expense_date >= ? AND expense_date <= ?`,
    businessId, from, to
  );
  const byCategory = new Map();
  let total = 0;
  for (const r of rows) {
    total += r.amount;
    byCategory.set(r.category, (byCategory.get(r.category) || 0) + r.amount);
  }
  return {
    total,
    count: rows.length,
    byCategory: [...byCategory.entries()].map(([category, t]) => ({ category, total: t })).sort((a, b) => b.total - a.total),
    _rows: rows
  };
}

export function periodFinance(businessId, from, to, startIso, endIso) {
  const sales = periodSales(businessId, startIso, endIso);
  const exp = periodExpenses(businessId, from, to);
  return {
    ...stripInternal(sales),
    expenses: exp.total,
    expensesCount: exp.count,
    expensesByCategory: exp.byCategory,
    netProfit: sales.grossProfit - exp.total
  };
}

// Outstanding customer balances across all completed orders (current state, not date-filtered).
export function receivables(businessId) {
  const row = q1(
    `SELECT COALESCE(SUM(due), 0) AS total, COUNT(*) AS count, COALESCE(SUM(CASE WHEN due > 0 AND created_at < ? THEN due ELSE 0 END), 0) AS old
     FROM (
       SELECT o.id, o.created_at,
         MAX(0, o.total
           - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id AND p.kind = 'sale'), 0)
           - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0)) AS due
       FROM orders o WHERE o.business_id = ? AND o.status = 'completed'
     ) WHERE due > 0`,
    new Date(Date.now() - 30 * 86400000).toISOString(), businessId
  );
  return { total: row.total, count: row.count, old: row.old };
}

// Outstanding supplier balances: received goods value minus supplier payments.
export function payables(businessId) {
  const row = q1(
    `SELECT COALESCE(SUM(bal), 0) AS total, COUNT(*) AS count FROM (
       SELECT p.id,
         (SELECT COALESCE(SUM(pi.qty_received * pi.unit_cost), 0) FROM purchase_items pi WHERE pi.purchase_id = p.id)
         - COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.purchase_id = p.id AND pay.kind = 'supplier_payment'), 0) AS bal
       FROM purchases p WHERE p.business_id = ? AND p.status IN ('ordered', 'received')
     ) WHERE bal > 0`,
    businessId
  );
  return { total: row.total, count: row.count };
}

/* ----------------------------- Series helpers ----------------------------- */

export function pad2(n) { return String(n).padStart(2, '0'); }

export function listBuckets(from, to, granularity) {
  const out = [];
  if (granularity === 'hour') {
    for (let h = 0; h < 24; h++) out.push(`${from} ${pad2(h)}:00`);
    return out;
  }
  if (granularity === 'month') {
    let [y, m] = from.slice(0, 7).split('-').map(Number);
    const [ey, em] = to.slice(0, 7).split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      out.push(`${y}-${pad2(m)}`);
      m += 1;
      if (m > 12) { m = 1; y += 1; }
    }
    return out;
  }
  let cur = from;
  let guard = 0;
  while (cur <= to && guard < 800) {
    out.push(cur);
    const [y, m, d] = cur.split('-').map(Number);
    cur = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    guard += 1;
  }
  return out;
}

export function granularityFor(period) {
  if (period.span <= 1) return 'hour';
  if (period.span <= 62) return 'day';
  return 'month';
}

export function bucketKey(iso, tz, granularity, localDateFn, localHourFn) {
  if (granularity === 'month') return iso.slice(0, 7) && monthKeyInTz(iso, tz);
  if (granularity === 'hour') return `${localDateFn(iso, tz)} ${pad2(localHourFn(iso, tz))}:00`;
  return localDateFn(iso, tz);
}

import { tzParts } from '../core/util.js';
function monthKeyInTz(iso, tz) {
  const p = tzParts(iso, tz);
  return `${p.year}-${p.month}`;
}

export function totalsByKey(rows, keyFn, valueFns) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { key };
      for (const [name] of Object.entries(valueFns)) bucket[name] = 0;
      map.set(key, bucket);
    }
    for (const [name, fn] of Object.entries(valueFns)) bucket[name] += fn(row) || 0;
  }
  return map;
}

export function percentChange(current, previous) {
  if (!previous) return current ? null : 0;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
