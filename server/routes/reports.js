// Business intelligence reports and CSV exports (all computed from stored data).
import { q, q1, nowIso } from '../core/db.js';
import { fail, toMajor, toCsv, resolvePeriod, oneOf } from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { assertFeature } from '../core/entitlements.js';
import {
  ORDER_SELECT, withPaymentStatus, periodSales, periodExpenses, periodFinance,
  receivables, payables, listBuckets, granularityFor, percentChange
} from '../services/metrics.js';
import { bucketKeySafe } from '../services/series.js';

function pct(cur, prev) { return percentChange(cur, prev); }

function productPerformance(businessId, startIso, endIso) {
  return q(
    `SELECT oi.product_id, oi.variant_id, MAX(oi.name) AS name, MAX(oi.sku) AS sku,
            SUM(oi.qty) AS qty, SUM(oi.total) AS revenue, SUM(oi.unit_cost * oi.qty) AS cogs,
            (SELECT COALESCE(SUM(i.stock), 0) FROM inventory i WHERE i.product_id = oi.product_id AND i.business_id = oi.business_id) AS stock
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?
     GROUP BY oi.product_id, oi.variant_id
     ORDER BY revenue DESC`,
    businessId, startIso, endIso
  );
}

function slowMovers(businessId, soldProductIds) {
  const all = q(
    `SELECT p.id, p.name, p.sku, p.price, p.cost_price, p.stock_alert, COALESCE(SUM(i.stock), 0) AS stock
     FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
     WHERE p.business_id = ? AND p.is_active = 1 GROUP BY p.id HAVING stock > 0 ORDER BY stock DESC`, businessId
  );
  return all.filter((p) => !soldProductIds.has(p.id));
}

export function registerReportRoutes(router) {
  /* ---------- Sales report ---------- */
  router.get('/api/biz/reports/sales', bizRoute('reports.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const sales = periodSales(b.id, p.startIso, p.endIso);
    const exp = periodExpenses(b.id, p.from, p.to);
    const fin = { ...sales, expenses: exp.total, netProfit: sales.grossProfit - exp.total };
    const gran = granularityFor(p);
    const buckets = listBuckets(p.from, p.to, gran);
    const keyOf = (iso) => bucketKeySafe(iso, b.timezone, gran);
    const cells = new Map(buckets.map((k) => [k, { revenue: 0, orders: 0 }]));
    for (const o of sales._orders) {
      const c = cells.get(keyOf(o.created_at));
      if (c) { c.revenue += o.total - o.tax; c.orders += 1; }
    }
    for (const r of sales._refunds) {
      const c = cells.get(keyOf(r.created_at));
      if (c) c.revenue -= r.amount;
    }
    const series = buckets.map((k) => ({ key: k, revenue: toMajor(cells.get(k).revenue, cur), orders: cells.get(k).orders }));

    const storeNames = new Map(q(`SELECT id, name FROM stores WHERE business_id = ?`, b.id).map((s) => [s.id, s.name]));
    const orderStore = new Map(sales._orders.map((o) => [o.id, o.store_id]));
    const storeMap = new Map();
    for (const o of sales._orders) {
      const c = storeMap.get(o.store_id) || { store_id: o.store_id, store_name: storeNames.get(o.store_id) || '—', revenue: 0, orders: 0 };
      c.revenue += o.total - o.tax; c.orders += 1;
      storeMap.set(o.store_id, c);
    }
    for (const r of sales._refunds) {
      const k = orderStore.get(r.order_id);
      const c = storeMap.get(k);
      if (c) c.revenue -= r.amount;
    }
    const byStore = [...storeMap.values()].map((s) => ({ ...s, revenue: toMajor(s.revenue, cur) }));

    const channelMap = new Map();
    for (const o of sales._orders) {
      const c = channelMap.get(o.channel) || { channel: o.channel, revenue: 0, orders: 0 };
      c.revenue += o.total - o.tax; c.orders += 1;
      channelMap.set(o.channel, c);
    }
    const byChannel = [...channelMap.values()].map((c) => ({ ...c, revenue: toMajor(c.revenue, cur) }));

    const payMap = new Map();
    const payRows = q(
      `SELECT method, direction, COALESCE(SUM(amount), 0) AS total FROM payments
       WHERE business_id = ? AND created_at >= ? AND created_at < ? AND kind IN ('sale', 'refund')
       GROUP BY method, direction`, b.id, p.startIso, p.endIso
    );
    for (const r of payRows) {
      const c = payMap.get(r.method) || { method: r.method, received: 0, refunded: 0 };
      if (r.direction === 'in') c.received += r.total; else c.refunded += r.total;
      payMap.set(r.method, c);
    }
    const byPaymentMethod = [...payMap.values()].map((m) => ({ method: m.method, received: toMajor(m.received, cur), refunded: toMajor(m.refunded, cur) }));

    let comparison = null;
    if (ctx.plan.features.includes('reports.advanced')) {
      const prevS = periodSales(b.id, p.prevStartIso, p.prevEndIso);
      const prevE = periodExpenses(b.id, p.prevFrom, p.prevTo);
      const prevFin = { ...prevS, expenses: prevE.total, netProfit: prevS.grossProfit - prevE.total };
      comparison = {
        revenue: pct(fin.revenue, prevFin.revenue),
        grossProfit: pct(fin.grossProfit, prevFin.grossProfit),
        netProfit: pct(fin.netProfit, prevFin.netProfit),
        ordersCount: pct(fin.ordersCount, prevFin.ordersCount),
        expenses: pct(fin.expenses, prevFin.expenses),
        itemsSold: pct(fin.itemsSold, prevFin.itemsSold),
        previous: {
          revenue: toMajor(prevFin.revenue, cur), grossProfit: toMajor(prevFin.grossProfit, cur),
          netProfit: toMajor(prevFin.netProfit, cur), expenses: toMajor(prevFin.expenses, cur), ordersCount: prevFin.ordersCount
        }
      };
    }

    ctx.json({
      period: { from: p.from, to: p.to, preset: p.preset },
      prevPeriod: { from: p.prevFrom, to: p.prevTo },
      currency: cur,
      totals: {
        revenue: toMajor(fin.revenue, cur), grossRevenue: toMajor(fin.grossRevenue, cur), refunds: toMajor(fin.refunds, cur),
        cogs: toMajor(fin.cogs, cur), grossProfit: toMajor(fin.grossProfit, cur),
        margin: fin.revenue > 0 ? Math.round((fin.grossProfit / fin.revenue) * 1000) / 10 : 0,
        expenses: toMajor(fin.expenses, cur), netProfit: toMajor(fin.netProfit, cur),
        netMargin: fin.revenue > 0 ? Math.round((fin.netProfit / fin.revenue) * 1000) / 10 : 0,
        ordersCount: fin.ordersCount, avgOrder: fin.ordersCount > 0 ? toMajor(Math.round(fin.revenue / fin.ordersCount), cur) : 0,
        itemsSold: fin.itemsSold, discounts: toMajor(fin.discounts, cur), tax: toMajor(fin.tax, cur)
      },
      series, granularity: gran, byStore, byChannel, byPaymentMethod, comparison
    });
  }));

  /* ---------- Product performance ---------- */
  router.get('/api/biz/reports/products', bizRoute('reports.view', async (ctx) => {
    assertFeature(ctx.plan, 'reports.advanced', 'Product profitability is part of Advanced reports. Upgrade your plan to unlock it.');
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const limit = Math.min(200, Math.max(1, Number(ctx.query.limit) || 50));
    const rows = productPerformance(b.id, p.startIso, p.endIso);
    const items = rows.slice(0, limit).map((r) => ({
      product_id: r.product_id, variant_id: r.variant_id, name: r.name, sku: r.sku, qty: r.qty, stock: r.stock,
      revenue: toMajor(r.revenue, cur), cogs: toMajor(r.cogs, cur), profit: toMajor(r.revenue - r.cogs, cur),
      margin: r.revenue > 0 ? Math.round(((r.revenue - r.cogs) / r.revenue) * 1000) / 10 : null
    }));
    const sold = new Set(rows.map((r) => r.product_id));
    const slowAll = slowMovers(b.id, sold).slice(0, 12);
    const slow = slowAll.map((s) => ({
      product_id: s.id, name: s.name, sku: s.sku, stock: s.stock, stock_value: toMajor(s.stock * s.cost_price, cur)
    }));
    const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
    const totalCogs = rows.reduce((s, r) => s + r.cogs, 0);
    ctx.json({
      period: { from: p.from, to: p.to }, currency: cur, items,
      slowMovers: slow,
      slowMoversValue: toMajor(slowAll.reduce((a, s) => a + s.stock * s.cost_price, 0), cur),
      summary: {
        productsSold: rows.length, unitsSold: rows.reduce((s, r) => s + r.qty, 0),
        revenue: toMajor(totalRevenue, cur), cogs: toMajor(totalCogs, cur), profit: toMajor(totalRevenue - totalCogs, cur),
        margin: totalRevenue > 0 ? Math.round(((totalRevenue - totalCogs) / totalRevenue) * 1000) / 10 : 0
      }
    });
  }));

  /* ---------- Customer insights ---------- */
  router.get('/api/biz/reports/customers', bizRoute('reports.view', async (ctx) => {
    assertFeature(ctx.plan, 'reports.advanced', 'Customer insights are part of Advanced reports. Upgrade your plan to unlock them.');
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const totalCustomers = q1(`SELECT COUNT(*) AS c FROM customers WHERE business_id = ?`, b.id).c;
    const newCustomers = q1(`SELECT COUNT(*) AS c FROM customers WHERE business_id = ? AND created_at >= ? AND created_at < ?`, b.id, p.startIso, p.endIso).c;
    const top = q(
      `SELECT c.id, c.name, c.phone, COUNT(o.id) AS orders, SUM(o.total) AS spent, MAX(o.created_at) AS last_order,
         (SELECT COALESCE(SUM(MAX(0, o2.total
             - COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.order_id = o2.id AND pay.kind = 'sale'), 0)
             - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o2.id), 0))), 0)
          FROM orders o2 WHERE o2.customer_id = c.id AND o2.status = 'completed') AS balance
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?
       GROUP BY c.id ORDER BY spent DESC LIMIT 10`, b.id, p.startIso, p.endIso
    ).map((c) => ({
      id: c.id, name: c.name, phone: c.phone, orders: c.orders, spent: toMajor(c.spent, cur),
      balance: toMajor(c.balance, cur), last_order: c.last_order
    }));
    const debtors = q(
      `SELECT c.id, c.name, c.phone,
         (SELECT COALESCE(SUM(MAX(0, o.total
             - COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.order_id = o.id AND pay.kind = 'sale'), 0)
             - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0))), 0)
          FROM orders o WHERE o.customer_id = c.id AND o.status = 'completed') AS balance
       FROM customers c WHERE c.business_id = ? ORDER BY balance DESC LIMIT 5`, b.id
    ).filter((c) => c.balance > 0).map((c) => ({ id: c.id, name: c.name, phone: c.phone, balance: toMajor(c.balance, cur) }));
    const rec = receivables(b.id);
    ctx.json({
      period: { from: p.from, to: p.to }, currency: cur,
      totalCustomers, newCustomers, topCustomers: top, topDebtors: debtors,
      receivables: { total: toMajor(rec.total, cur), count: rec.count, overdue: toMajor(rec.old, cur) }
    });
  }));

  /* ---------- Inventory report ---------- */
  router.get('/api/biz/reports/inventory', bizRoute('reports.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const products = q(
      `SELECT p.id, p.name, p.sku, p.stock_alert, p.cost_price, p.price, c.name AS category_name,
              COALESCE(SUM(i.stock), 0) AS stock
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
       WHERE p.business_id = ? AND p.is_active = 1 GROUP BY p.id ORDER BY p.name COLLATE NOCASE`, b.id
    );
    let valuationCost = 0; let valuationRetail = 0; let units = 0;
    const catMap = new Map();
    const low = []; const out = [];
    for (const p of products) {
      valuationCost += p.stock * p.cost_price;
      valuationRetail += p.stock * p.price;
      units += p.stock;
      const key = p.category_name || '__none__';
      const c = catMap.get(key) || { category: p.category_name || null, units: 0, valueCost: 0, valueRetail: 0, products: 0 };
      c.units += p.stock; c.valueCost += p.stock * p.cost_price; c.valueRetail += p.stock * p.price; c.products += 1;
      catMap.set(key, c);
      if (p.stock <= 0) out.push({ id: p.id, name: p.name, sku: p.sku, stock: p.stock, stock_alert: p.stock_alert });
      else if (p.stock <= p.stock_alert) low.push({ id: p.id, name: p.name, sku: p.sku, stock: p.stock, stock_alert: p.stock_alert, cost_value: toMajor(p.stock * p.cost_price, cur) });
    }
    const byCategory = [...catMap.values()].map((c) => ({
      category: c.category, units: c.units, products: c.products,
      value_cost: toMajor(c.valueCost, cur), value_retail: toMajor(c.valueRetail, cur)
    })).sort((a, b2) => b2.value_cost - a.value_cost);
    const byStore = q(
      `SELECT st.id, st.name, COALESCE(SUM(i.stock), 0) AS units,
              COALESCE(SUM(i.stock * COALESCE(v.cost_price, p.cost_price)), 0) AS value_cost,
              COALESCE(SUM(i.stock * COALESCE(v.price, p.price)), 0) AS value_retail
       FROM stores st
       LEFT JOIN inventory i ON i.store_id = st.id AND i.business_id = st.business_id
       LEFT JOIN products p ON p.id = i.product_id
       LEFT JOIN variants v ON v.id = i.variant_id AND i.variant_id > 0
       WHERE st.business_id = ? GROUP BY st.id ORDER BY st.is_default DESC, st.id`, b.id
    ).map((s) => ({ store_id: s.id, name: s.name, units: s.units, value_cost: toMajor(s.value_cost, cur), value_retail: toMajor(s.value_retail, cur) }));
    ctx.json({
      currency: cur, totals: {
        products: products.length, units,
        valuationCost: toMajor(valuationCost, cur), valuationRetail: toMajor(valuationRetail, cur),
        potentialProfit: toMajor(valuationRetail - valuationCost, cur),
        lowStock: low.length, outOfStock: out.length
      },
      lowStock: low.slice(0, 100), outOfStock: out.slice(0, 100), byCategory, byStore
    });
  }));

  /* ---------- Expense report ---------- */
  router.get('/api/biz/reports/expenses', bizRoute('reports.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const exp = periodExpenses(b.id, p.from, p.to);
    const byMethodMap = new Map();
    for (const r of exp._rows) byMethodMap.set(r.method, (byMethodMap.get(r.method) || 0) + r.amount);
    const gran = p.span <= 62 ? 'day' : 'month';
    const cells = new Map(listBuckets(p.from, p.to, gran).map((k) => [k, 0]));
    for (const r of exp._rows) {
      const key = gran === 'day' ? r.expense_date : r.expense_date.slice(0, 7);
      if (cells.has(key)) cells.set(key, cells.get(key) + r.amount);
    }
    const series = [...cells.entries()].map(([key, amount]) => ({ key, amount: toMajor(amount, cur) }));
    const top = q(
      `SELECT e.id, e.category, e.description, e.amount, e.method, e.expense_date FROM expenses e
       WHERE e.business_id = ? AND e.expense_date >= ? AND e.expense_date <= ? ORDER BY e.amount DESC LIMIT 20`,
      b.id, p.from, p.to
    ).map((e) => ({ ...e, amount: toMajor(e.amount, cur) }));
    let comparison = null;
    if (ctx.plan.features.includes('reports.advanced')) {
      const prev = periodExpenses(b.id, p.prevFrom, p.prevTo);
      comparison = { total: pct(exp.total, prev.total), previous: toMajor(prev.total, cur) };
    }
    ctx.json({
      period: { from: p.from, to: p.to }, currency: cur,
      total: toMajor(exp.total, cur), count: exp.count,
      byCategory: exp.byCategory.map((c) => ({ category: c.category, total: toMajor(c.total, cur), share: exp.total > 0 ? Math.round((c.total / exp.total) * 1000) / 10 : 0 })),
      byMethod: [...byMethodMap.entries()].map(([method, total]) => ({ method, total: toMajor(total, cur) })).sort((a, b2) => b2.total - a.total),
      series, granularity: gran, topExpenses: top, comparison
    });
  }));

  /* ---------- Period comparison ---------- */
  router.get('/api/biz/reports/overview', bizRoute('reports.view', async (ctx) => {
    assertFeature(ctx.plan, 'reports.advanced', 'Period comparison is part of Advanced reports. Upgrade your plan to unlock it.');
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const curFin = periodFinance(b.id, p.from, p.to, p.startIso, p.endIso);
    const prevFin = periodFinance(b.id, p.prevFrom, p.prevTo, p.prevStartIso, p.prevEndIso);
    const newCustomers = (s, e) => q1(`SELECT COUNT(*) AS c FROM customers WHERE business_id = ? AND created_at >= ? AND created_at < ?`, b.id, s, e).c;
    const newProducts = (s, e) => q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ? AND created_at >= ? AND created_at < ?`, b.id, s, e).c;
    const shape = (f) => ({
      revenue: f.revenue, grossProfit: f.grossProfit, expenses: f.expenses, netProfit: f.netProfit,
      ordersCount: f.ordersCount, itemsSold: f.itemsSold, avgOrder: f.ordersCount > 0 ? Math.round(f.revenue / f.ordersCount) : 0
    });
    const c1 = shape(curFin); const p1 = shape(prevFin);
    const deltas = {};
    for (const k of Object.keys(c1)) deltas[k] = pct(c1[k], p1[k]);
    const mapMoney = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'ordersCount' || k === 'itemsSold' ? v : toMajor(v, cur)]));
    const rec = receivables(b.id); const pay = payables(b.id);
    ctx.json({
      period: { from: p.from, to: p.to }, prevPeriod: { from: p.prevFrom, to: p.prevTo }, currency: cur,
      current: { ...mapMoney(c1), newCustomers: newCustomers(p.startIso, p.endIso), newProducts: newProducts(p.startIso, p.endIso) },
      previous: { ...mapMoney(p1), newCustomers: newCustomers(p.prevStartIso, p.prevEndIso), newProducts: newProducts(p.prevStartIso, p.prevEndIso) },
      deltas,
      receivables: toMajor(rec.total, cur), payables: toMajor(pay.total, cur)
    });
  }));

  /* ---------- CSV export ---------- */
  router.get('/api/biz/reports/export', bizRoute('reports.view', async (ctx) => {
    assertFeature(ctx.plan, 'export.csv', 'CSV export is available from the Starter plan. Upgrade to export your reports.');
    const b = ctx.biz;
    const cur = b.currency;
    const type = oneOf(ctx.query.type, ['sales', 'products', 'expenses', 'inventory', 'customers'], 'type', 'sales');
    const p = resolvePeriod(ctx.query, b.timezone);
    let csv;
    let filename;
    if (type === 'sales') {
      const rows = q(`${ORDER_SELECT} WHERE o.business_id = ? AND o.created_at >= ? AND o.created_at < ? ORDER BY o.created_at DESC`, b.id, p.startIso, p.endIso).map(withPaymentStatus);
      csv = toCsv(
        [{ key: 'number', label: 'Number' }, { key: 'created_at', label: 'Date' }, { key: 'channel', label: 'Channel' },
          { key: 'status', label: 'Status' }, { key: 'payment_status', label: 'Payment Status' }, { key: 'customer_name', label: 'Customer' },
          { key: 'store_name', label: 'Store' }, { key: 'cashier_name', label: 'Cashier' }, { key: 'items_count', label: 'Items' },
          { key: 'subtotal', label: 'Subtotal' }, { key: 'discount', label: 'Discount' }, { key: 'tax', label: 'Tax' },
          { key: 'total', label: 'Total' }, { key: 'paid', label: 'Paid' }, { key: 'refunded', label: 'Refunded' }, { key: 'due', label: 'Balance Due' }],
        rows.map((r) => ({
          ...r, customer_name: r.customer_name || '', store_name: r.store_name || '', cashier_name: r.cashier_name || '',
          subtotal: toMajor(r.subtotal, cur), discount: toMajor(r.discount, cur), tax: toMajor(r.tax, cur), total: toMajor(r.total, cur),
          paid: toMajor(r.paid, cur), refunded: toMajor(r.refunded, cur), due: toMajor(r.due, cur)
        }))
      );
      filename = `1flow-sales-${p.from}_${p.to}.csv`;
    } else if (type === 'products') {
      const rows = productPerformance(b.id, p.startIso, p.endIso);
      csv = toCsv(
        [{ key: 'name', label: 'Product' }, { key: 'sku', label: 'SKU' }, { key: 'qty', label: 'Quantity Sold' },
          { key: 'revenue', label: 'Revenue' }, { key: 'cogs', label: 'Cost of Goods' }, { key: 'profit', label: 'Gross Profit' },
          { key: 'margin', label: 'Margin %' }, { key: 'stock', label: 'Stock On Hand' }],
        rows.map((r) => ({
          ...r, revenue: toMajor(r.revenue, cur), cogs: toMajor(r.cogs, cur), profit: toMajor(r.revenue - r.cogs, cur),
          margin: r.revenue > 0 ? Math.round(((r.revenue - r.cogs) / r.revenue) * 1000) / 10 : ''
        }))
      );
      filename = `1flow-products-performance-${p.from}_${p.to}.csv`;
    } else if (type === 'expenses') {
      const rows = q(`SELECT category, description, amount, method, expense_date FROM expenses WHERE business_id = ? AND expense_date >= ? AND expense_date <= ? ORDER BY expense_date DESC`, b.id, p.from, p.to);
      csv = toCsv(
        [{ key: 'expense_date', label: 'Date' }, { key: 'category', label: 'Category' }, { key: 'description', label: 'Description' },
          { key: 'method', label: 'Payment Method' }, { key: 'amount', label: 'Amount' }],
        rows.map((r) => ({ ...r, amount: toMajor(r.amount, cur) }))
      );
      filename = `1flow-expenses-${p.from}_${p.to}.csv`;
    } else if (type === 'inventory') {
      const rows = q(
        `SELECT p.name, p.sku, COALESCE(c.name, '') AS category, st.name AS store, i.stock, p.cost_price, p.price, p.stock_alert
         FROM inventory i JOIN products p ON p.id = i.product_id JOIN stores st ON st.id = i.store_id
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE i.business_id = ? AND p.is_active = 1 ORDER BY p.name COLLATE NOCASE, st.name`, b.id
      );
      csv = toCsv(
        [{ key: 'name', label: 'Product' }, { key: 'sku', label: 'SKU' }, { key: 'category', label: 'Category' },
          { key: 'store', label: 'Store' }, { key: 'stock', label: 'Stock' }, { key: 'cost_price', label: 'Cost Price' },
          { key: 'price', label: 'Selling Price' }, { key: 'value_cost', label: 'Stock Value (Cost)' },
          { key: 'value_retail', label: 'Stock Value (Retail)' }],
        rows.map((r) => ({
          ...r, cost_price: toMajor(r.cost_price, cur), price: toMajor(r.price, cur),
          value_cost: toMajor(r.stock * r.cost_price, cur), value_retail: toMajor(r.stock * r.price, cur)
        }))
      );
      filename = `1flow-inventory-${nowIso().slice(0, 10)}.csv`;
    } else {
      const rows = q(
        `SELECT c.name, c.phone, c.email,
           (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('completed','refunded')) AS orders,
           (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.customer_id = c.id AND o.status IN ('completed','refunded')) AS gross_spent,
           (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r JOIN orders o ON o.id = r.order_id WHERE o.customer_id = c.id) AS refunded_total,
           (SELECT COALESCE(SUM(MAX(0, o.total
               - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id AND p.kind = 'sale'), 0)
               - COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id = o.id), 0))), 0)
            FROM orders o WHERE o.customer_id = c.id AND o.status = 'completed') AS balance
         FROM customers c WHERE c.business_id = ? ORDER BY c.name COLLATE NOCASE`, b.id
      );
      csv = toCsv(
        [{ key: 'name', label: 'Name' }, { key: 'phone', label: 'Phone' }, { key: 'email', label: 'Email' },
          { key: 'orders', label: 'Orders' }, { key: 'total_spent', label: 'Total Spent' }, { key: 'balance', label: 'Outstanding Balance' }],
        rows.map((r) => ({
          ...r, phone: r.phone || '', email: r.email || '',
          total_spent: toMajor(r.gross_spent - r.refunded_total, cur), balance: toMajor(r.balance, cur)
        }))
      );
      filename = `1flow-customers-${nowIso().slice(0, 10)}.csv`;
    }
    ctx.csv(filename, csv);
  }));
}
