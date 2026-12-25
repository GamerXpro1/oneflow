// Dashboard: live business overview built only from stored data.
import { q, q1, nowIso } from '../core/db.js';
import { toMajor, resolvePeriod } from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import {
  ORDER_SELECT, withPaymentStatus, periodSales, periodExpenses, receivables, payables,
  listBuckets, granularityFor, percentChange
} from '../services/metrics.js';
import { bucketKeySafe } from '../services/series.js';
import { lowStockProducts, stockSummary } from '../services/inventory.js';

export function registerDashboardRoutes(router) {
  router.get('/api/biz/dashboard', bizRoute('dashboard.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const tz = b.timezone;
    const p = resolvePeriod(ctx.query, tz);
    const canProfit = ctx.can('profit.view');

    const sales = periodSales(b.id, p.startIso, p.endIso);
    const exp = periodExpenses(b.id, p.from, p.to);
    const prevSales = periodSales(b.id, p.prevStartIso, p.prevEndIso);
    const prevExp = periodExpenses(b.id, p.prevFrom, p.prevTo);

    const revenue = sales.revenue;
    const grossProfit = sales.grossProfit;
    const netProfit = grossProfit - exp.total;
    const prevRevenue = prevSales.revenue;
    const prevProfit = prevSales.grossProfit - prevExp.total;

    const gran = granularityFor(p);
    const buckets = listBuckets(p.from, p.to, gran);
    const cells = new Map(buckets.map((k) => [k, { revenue: 0, orders: 0 }]));
    const keyOf = (iso) => bucketKeySafe(iso, tz, gran);
    for (const o of sales._orders) {
      const c = cells.get(keyOf(o.created_at));
      if (c) { c.revenue += o.total - o.tax; c.orders += 1; }
    }
    for (const r of sales._refunds) {
      const c = cells.get(keyOf(r.created_at));
      if (c) c.revenue -= r.amount;
    }
    const series = buckets.map((k) => ({
      key: k, orders: cells.get(k).orders,
      revenue: canProfit ? toMajor(cells.get(k).revenue, cur) : null
    }));

    const stock = stockSummary(b.id);
    const lowList = lowStockProducts(b.id, 8).map((r) => ({
      id: r.id, name: r.name, sku: r.sku, stock: r.stock, stock_alert: r.stock_alert,
      value: canProfit ? toMajor(r.stock * r.cost_price, cur) : null
    }));

    const recentOrders = q(
      `${ORDER_SELECT} WHERE o.business_id = ? ORDER BY o.id DESC LIMIT 8`, b.id
    ).map((o) => {
      const x = withPaymentStatus(o);
      return {
        id: x.id, number: x.number, channel: x.channel, status: x.status, payment_status: x.payment_status,
        customer_name: x.customer_name, store_name: x.store_name, total: toMajor(x.total, cur),
        due: toMajor(x.due, cur), created_at: x.created_at, items_count: x.items_count
      };
    });

    const topRows = q(
      `SELECT oi.product_id, MAX(oi.name) AS name, SUM(oi.qty) AS qty, SUM(oi.total) AS revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.business_id = ? AND o.status IN ('completed', 'refunded') AND o.created_at >= ? AND o.created_at < ?
       GROUP BY oi.product_id ORDER BY qty DESC LIMIT 5`, b.id, p.startIso, p.endIso
    );
    const topProducts = topRows.map((t) => ({
      product_id: t.product_id, name: t.name, qty: t.qty,
      revenue: canProfit ? toMajor(t.revenue, cur) : null
    }));

    const counts = {
      products: stock.products,
      lowStock: stock.low,
      outOfStock: stock.out,
      customers: q1(`SELECT COUNT(*) AS c FROM customers WHERE business_id = ?`, b.id).c,
      stores: q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, b.id).c,
      pendingOrders: q1(`SELECT COUNT(*) AS c FROM orders WHERE business_id = ? AND status = 'pending'`, b.id).c
    };

    const rec = receivables(b.id);
    const pay = payables(b.id);
    const activityRows = q(
      `SELECT a.id, a.type, a.summary, a.created_at, u.name AS user_name FROM activity_log a
       LEFT JOIN users u ON u.id = a.user_id WHERE a.business_id = ? ORDER BY a.id DESC LIMIT 8`, b.id
    );

    // Contextual notifications derived from real state.
    const notifications = [];
    if (counts.outOfStock > 0) notifications.push({ type: 'out_of_stock', severity: 'danger', count: counts.outOfStock });
    if (counts.lowStock > 0) notifications.push({ type: 'low_stock', severity: 'warning', count: counts.lowStock });
    if (counts.pendingOrders > 0) notifications.push({ type: 'pending_orders', severity: 'info', count: counts.pendingOrders });
    if (canProfit && rec.count > 0) notifications.push({ type: 'unpaid_orders', severity: 'warning', count: rec.count, amount: toMajor(rec.total, cur) });
    if (ctx.plan.trial && ctx.plan.endsAt) {
      const days = Math.ceil((Date.parse(ctx.plan.endsAt) - Date.now()) / 86400000);
      if (days <= 5) notifications.push({ type: 'trial_ending', severity: days <= 1 ? 'danger' : 'warning', days: Math.max(0, days) });
    }
    const lim = ctx.plan.limits;
    if (lim.products && counts.products >= lim.products) notifications.push({ type: 'product_limit', severity: 'danger', limit: lim.products });
    else if (lim.products && counts.products >= lim.products * 0.9) notifications.push({ type: 'product_limit_near', severity: 'info', limit: lim.products, used: counts.products });
    if (lim.ai) {
      const aiUsed = q1(`SELECT COUNT(*) AS c FROM ai_messages WHERE business_id = ? AND role = 'user' AND created_at >= ?`, b.id, new Date().toISOString().slice(0, 8) + '01T00:00:00.000Z').c;
      if (aiUsed >= lim.ai) notifications.push({ type: 'ai_limit', severity: 'info', limit: lim.ai });
    }

    const payload = {
      period: { from: p.from, to: p.to, preset: p.preset, prevFrom: p.prevFrom, prevTo: p.prevTo },
      currency: cur,
      generatedAt: nowIso(),
      financial: canProfit,
      sales: {
        revenue: canProfit ? toMajor(revenue, cur) : null,
        grossRevenue: canProfit ? toMajor(sales.grossRevenue, cur) : null,
        refunds: canProfit ? toMajor(sales.refunds, cur) : null,
        cogs: canProfit ? toMajor(sales.cogs, cur) : null,
        grossProfit: canProfit ? toMajor(grossProfit, cur) : null,
        expenses: canProfit ? toMajor(exp.total, cur) : null,
        netProfit: canProfit ? toMajor(netProfit, cur) : null,
        grossMargin: canProfit && revenue > 0 ? Math.round((grossProfit / revenue) * 1000) / 10 : null,
        netMargin: canProfit && revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : null,
        ordersCount: sales.ordersCount,
        avgOrder: sales.ordersCount > 0 ? toMajor(Math.round(revenue / sales.ordersCount), cur) : 0,
        itemsSold: sales.itemsSold,
        tax: canProfit ? toMajor(sales.tax, cur) : null
      },
      deltas: {
        revenue: canProfit ? percentChange(revenue, prevRevenue) : null,
        netProfit: canProfit ? percentChange(netProfit, prevProfit) : null,
        ordersCount: percentChange(sales.ordersCount, prevSales.ordersCount)
      },
      series, granularity: gran,
      counts, lowStock: lowList, topProducts, recentOrders,
      receivables: canProfit ? { total: toMajor(rec.total, cur), count: rec.count, overdue: toMajor(rec.old, cur) } : null,
      payables: canProfit ? { total: toMajor(pay.total, cur), count: pay.count } : null,
      notifications, activity: activityRows
    };
    ctx.json(payload);
  }));
}
