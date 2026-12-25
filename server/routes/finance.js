// Expenses, financial summary, cash flow and payment records.
import { q, q1, run, nowIso } from '../core/db.js';
import {
  fail, text, int, toMinor, toMajor, oneOf, activity, resolvePeriod, isDateStr, localDate
} from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { PAYMENT_METHODS } from '../core/catalog.js';
import {
  periodFinance, periodSales, periodExpenses, receivables, payables,
  listBuckets, granularityFor
} from '../services/metrics.js';
import { bucketKeySafe } from '../services/series.js';

const METHODS = PAYMENT_METHODS.map((m) => m.id);

function mapExpense(e, cur) {
  return {
    id: e.id, category: e.category, description: e.description, amount: toMajor(e.amount, cur),
    method: e.method, expense_date: e.expense_date, store_id: e.store_id, store_name: e.store_name || null,
    supplier_id: e.supplier_id, supplier_name: e.supplier_name || null,
    user_name: e.user_name || null, created_at: e.created_at
  };
}

const EXPENSE_SELECT = `
SELECT e.*, st.name AS store_name, s.name AS supplier_name, u.name AS user_name
FROM expenses e LEFT JOIN stores st ON st.id = e.store_id
LEFT JOIN suppliers s ON s.id = e.supplier_id LEFT JOIN users u ON u.id = e.user_id
`;

function validateExpense(biz, body, existing = null) {
  const cur = biz.currency;
  const has = (k) => body[k] !== undefined;
  const out = {};
  if (!existing || has('category')) out.category = text(body.category, 'category', { required: true, max: 60 });
  if (!existing || has('description')) out.description = text(body.description, 'description', { max: 300 });
  if (!existing || has('amount')) {
    out.amount = toMinor(body.amount, cur, 'amount');
    if (out.amount <= 0) fail(400, 'VALIDATION', 'Amount must be greater than zero', { field: 'amount' });
  }
  if (!existing || has('method')) out.method = oneOf(body.method, METHODS, 'method', existing ? existing.method : 'cash');
  if (!existing || has('expense_date')) {
    const d = body.expense_date ? String(body.expense_date) : localDate(nowIso(), biz.timezone);
    if (!isDateStr(d)) fail(400, 'VALIDATION', 'Invalid expense date', { field: 'expense_date' });
    out.expense_date = d;
  }
  if (has('store_id')) {
    if (body.store_id === null || body.store_id === '' || Number(body.store_id) === 0) out.store_id = null;
    else {
      const sid = Number(body.store_id);
      if (!q1(`SELECT id FROM stores WHERE id = ? AND business_id = ?`, sid, biz.id)) fail(400, 'VALIDATION', 'Store not found', { field: 'store_id' });
      out.store_id = sid;
    }
  } else if (!existing) {
    const def = q1(`SELECT id FROM stores WHERE business_id = ? ORDER BY is_default DESC, id LIMIT 1`, biz.id);
    out.store_id = def ? def.id : null;
  }
  if (has('supplier_id')) {
    if (body.supplier_id === null || body.supplier_id === '' || Number(body.supplier_id) === 0) out.supplier_id = null;
    else {
      const sid = Number(body.supplier_id);
      if (!q1(`SELECT id FROM suppliers WHERE id = ? AND business_id = ?`, sid, biz.id)) fail(400, 'VALIDATION', 'Supplier not found', { field: 'supplier_id' });
      out.supplier_id = sid;
    }
  }
  return out;
}

export function registerFinanceRoutes(router) {
  /* ---------- Expenses ---------- */
  router.get('/api/biz/expenses', bizRoute('finance.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const where = [`e.business_id = ?`, `e.expense_date >= ?`, `e.expense_date <= ?`];
    const params = [b.id, p.from, p.to];
    if (ctx.query.category) { where.push(`e.category = ?`); params.push(String(ctx.query.category)); }
    if (ctx.query.method) { where.push(`e.method = ?`); params.push(String(ctx.query.method)); }
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(COALESCE(e.description, '')) LIKE ? OR LOWER(e.category) LIKE ?)`);
      params.push(s, s);
    }
    const page = Math.max(1, Number(ctx.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(ctx.query.pageSize) || 25));
    const totalRow = q1(`SELECT COUNT(*) AS c, COALESCE(SUM(e.amount), 0) AS t FROM expenses e WHERE ${where.join(' AND ')}`, ...params);
    const rows = q(`${EXPENSE_SELECT} WHERE ${where.join(' AND ')} ORDER BY e.expense_date DESC, e.id DESC LIMIT ? OFFSET ?`, ...params, pageSize, (page - 1) * pageSize);
    const categories = q(`SELECT DISTINCT category FROM expenses WHERE business_id = ? ORDER BY category COLLATE NOCASE`, b.id).map((r) => r.category);
    ctx.json({
      items: rows.map((r) => mapExpense(r, cur)), total: totalRow.c, totalAmount: toMajor(totalRow.t, cur),
      page, pageSize, categories, from: p.from, to: p.to
    });
  }));

  router.post('/api/biz/expenses', bizRoute('expenses.manage', async (ctx) => {
    const b = ctx.biz;
    const data = validateExpense(b, ctx.body);
    const now = nowIso();
    const info = run(
      `INSERT INTO expenses (business_id, store_id, category, description, amount, method, expense_date, supplier_id, user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id, data.store_id, data.category, data.description, data.amount, data.method, data.expense_date, data.supplier_id ?? null, ctx.user.id, now, now
    );
    activity(b.id, ctx.user.id, 'expense.created', `Expense "${data.category}" recorded (${toMajor(data.amount, b.currency)} ${b.currency})`, { expense_id: info.lastId });
    ctx.json({ expense: mapExpense(q1(`${EXPENSE_SELECT} WHERE e.id = ?`, info.lastId), b.currency) }, 201);
  }));

  router.patch('/api/biz/expenses/:id', bizRoute('expenses.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM expenses WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Expense not found');
    const data = validateExpense(b, ctx.body, existing);
    const keys = Object.keys(data);
    if (keys.length) {
      run(`UPDATE expenses SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...Object.values(data), nowIso(), id);
    }
    ctx.json({ expense: mapExpense(q1(`${EXPENSE_SELECT} WHERE e.id = ?`, id), b.currency) });
  }));

  router.delete('/api/biz/expenses/:id', bizRoute('expenses.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM expenses WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Expense not found');
    run(`DELETE FROM expenses WHERE id = ?`, id);
    activity(b.id, ctx.user.id, 'expense.deleted', `Expense "${existing.category}" deleted`, { expense_id: id });
    ctx.json({ ok: true });
  }));

  router.get('/api/biz/expenses/summary', bizRoute('finance.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const exp = periodExpenses(b.id, p.from, p.to);
    const byMethod = new Map();
    for (const r of exp._rows) byMethod.set(r.method, (byMethod.get(r.method) || 0) + r.amount);
    const gran = p.span <= 62 ? 'day' : 'month';
    const map = new Map();
    for (const r of exp._rows) {
      const key = gran === 'day' ? r.expense_date : r.expense_date.slice(0, 7);
      map.set(key, (map.get(key) || 0) + r.amount);
    }
    const series = listBuckets(p.from, p.to, gran).map((key) => ({ key, amount: toMajor(map.get(key) || 0, cur) }));
    ctx.json({
      total: toMajor(exp.total, cur), count: exp.count, from: p.from, to: p.to,
      byCategory: exp.byCategory.map((c) => ({ category: c.category, total: toMajor(c.total, cur) })),
      byMethod: [...byMethod.entries()].map(([method, total]) => ({ method, total: toMajor(total, cur) })).sort((a, b) => b.total - a.total),
      series
    });
  }));

  /* ---------- Finance summary ---------- */
  router.get('/api/biz/finance/summary', bizRoute('finance.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const fin = periodFinance(b.id, p.from, p.to, p.startIso, p.endIso);
    const rec = receivables(b.id);
    const pay = payables(b.id);
    const methodRows = q(
      `SELECT method, direction, COALESCE(SUM(amount), 0) AS total FROM payments
       WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY method, direction`,
      b.id, p.startIso, p.endIso
    );
    const byMethod = new Map();
    for (const r of methodRows) {
      const m = byMethod.get(r.method) || { method: r.method, inflow: 0, outflow: 0 };
      if (r.direction === 'in') m.inflow += r.total; else m.outflow += r.total;
      byMethod.set(r.method, m);
    }
    const moneyIn = methodRows.filter((r) => r.direction === 'in').reduce((s, r) => s + r.total, 0);
    const paymentsOut = methodRows.filter((r) => r.direction === 'out').reduce((s, r) => s + r.total, 0);
    const margin = fin.revenue > 0 ? Math.round((fin.grossProfit / fin.revenue) * 1000) / 10 : 0;
    const netMargin = fin.revenue > 0 ? Math.round((fin.netProfit / fin.revenue) * 1000) / 10 : 0;
    // Previous period for trend context.
    const prev = periodFinance(b.id, p.prevFrom, p.prevTo, p.prevStartIso, p.prevEndIso);
    ctx.json({
      period: { from: p.from, to: p.to, preset: p.preset },
      currency: cur,
      revenue: toMajor(fin.revenue, cur),
      grossRevenue: toMajor(fin.grossRevenue, cur),
      refunds: toMajor(fin.refunds, cur),
      cogs: toMajor(fin.cogs, cur),
      grossProfit: toMajor(fin.grossProfit, cur),
      grossMargin: margin,
      expenses: toMajor(fin.expenses, cur),
      netProfit: toMajor(fin.netProfit, cur),
      netMargin,
      taxCollected: toMajor(fin.tax, cur),
      discounts: toMajor(fin.discounts, cur),
      ordersCount: fin.ordersCount,
      expensesCount: fin.expensesCount,
      itemsSold: fin.itemsSold,
      expensesByCategory: fin.expensesByCategory.map((c) => ({ category: c.category, total: toMajor(c.total, cur) })),
      receivables: { total: toMajor(rec.total, cur), count: rec.count, overdue: toMajor(rec.old, cur) },
      payables: { total: toMajor(pay.total, cur), count: pay.count },
      moneyFlow: {
        in: toMajor(moneyIn, cur),
        out: toMajor(paymentsOut + fin.expenses, cur),
        net: toMajor(moneyIn - paymentsOut - fin.expenses, cur),
        byMethod: [...byMethod.values()].map((m) => ({ method: m.method, inflow: toMajor(m.inflow, cur), outflow: toMajor(m.outflow, cur) }))
      },
      previous: {
        revenue: toMajor(prev.revenue, cur), grossProfit: toMajor(prev.grossProfit, cur),
        expenses: toMajor(prev.expenses, cur), netProfit: toMajor(prev.netProfit, cur),
        ordersCount: prev.ordersCount
      }
    });
  }));

  /* ---------- Cash flow series ---------- */
  router.get('/api/biz/finance/cashflow', bizRoute('finance.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const gran = granularityFor(p);
    const bucket = (iso) => bucketKeySafe(iso, b.timezone, gran);
    const buckets = listBuckets(p.from, p.to, gran);
    const map = new Map(buckets.map((k) => [k, { key: k, in: 0, out: 0 }]));
    const payments = q(
      `SELECT direction, amount, created_at FROM payments WHERE business_id = ? AND created_at >= ? AND created_at < ?`,
      b.id, p.startIso, p.endIso
    );
    for (const pay of payments) {
      const key = bucket(pay.created_at);
      const cell = map.get(key);
      if (!cell) continue;
      if (pay.direction === 'in') cell.in += pay.amount; else cell.out += pay.amount;
    }
    const expenses = q(
      `SELECT amount, expense_date FROM expenses WHERE business_id = ? AND expense_date >= ? AND expense_date <= ?`,
      b.id, p.from, p.to
    );
    for (const e of expenses) {
      const key = gran === 'hour' ? `${p.from} 00:00` : (gran === 'month' ? e.expense_date.slice(0, 7) : e.expense_date);
      const cell = map.get(key);
      if (!cell) continue;
      if (gran === 'hour') { cell.out += e.amount; continue; }
      cell.out += e.amount;
    }
    const series = [...map.values()].map((c) => ({ key: c.key, in: toMajor(c.in, cur), out: toMajor(c.out, cur), net: toMajor(c.in - c.out, cur) }));
    const totals = series.reduce((a, s) => ({ in: a.in + s.in, out: a.out + s.out, net: a.net + s.net }), { in: 0, out: 0, net: 0 });
    ctx.json({ series, totals, from: p.from, to: p.to, granularity: gran, currency: cur });
  }));

  /* ---------- Payment records ---------- */
  router.get('/api/biz/payments', bizRoute('finance.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const where = [`pay.business_id = ?`, `pay.created_at >= ?`, `pay.created_at < ?`];
    const params = [b.id, p.startIso, p.endIso];
    if (ctx.query.kind) { where.push(`pay.kind = ?`); params.push(String(ctx.query.kind)); }
    if (ctx.query.method) { where.push(`pay.method = ?`); params.push(String(ctx.query.method)); }
    const rows = q(
      `SELECT pay.*, o.number AS order_number, c.name AS customer_name, s.name AS supplier_name, pu.number AS purchase_number, u.name AS user_name
       FROM payments pay
       LEFT JOIN orders o ON o.id = pay.order_id
       LEFT JOIN customers c ON c.id = pay.customer_id
       LEFT JOIN suppliers s ON s.id = pay.supplier_id
       LEFT JOIN purchases pu ON pu.id = pay.purchase_id
       LEFT JOIN users u ON u.id = pay.user_id
       WHERE ${where.join(' AND ')} ORDER BY pay.id DESC LIMIT 500`, ...params
    ).map((r) => ({
      id: r.id, direction: r.direction, kind: r.kind, amount: toMajor(r.amount, cur), method: r.method,
      reference: r.reference, note: r.note, created_at: r.created_at, order_id: r.order_id, order_number: r.order_number,
      customer_name: r.customer_name, supplier_name: r.supplier_name, purchase_number: r.purchase_number, user_name: r.user_name
    }));
    ctx.json({ items: rows, total: rows.length, from: p.from, to: p.to });
  }));
}
