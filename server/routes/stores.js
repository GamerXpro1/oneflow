// Stores (boutiques), stock transfers and store comparison.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import { fail, text, int, toMinor, toMajor, activity, resolvePeriod } from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { assertFeature } from '../core/entitlements.js';
import { addStock, assertStore, stockAt, variantsOf } from '../services/inventory.js';

export function registerStoreRoutes(router) {
  router.get('/api/biz/stores', bizRoute('stores.view', async (ctx) => {
    const b = ctx.biz;
    const rows = q(
      `SELECT s.*,
         (SELECT COALESCE(SUM(i.stock), 0) FROM inventory i WHERE i.store_id = s.id) AS units,
         (SELECT COUNT(*) FROM orders o WHERE o.store_id = s.id) AS order_count
       FROM stores s WHERE s.business_id = ? ORDER BY s.is_default DESC, s.id ASC`, b.id
    );
    ctx.json({ items: rows.map((s) => ({ ...s, is_default: !!s.is_default })), limit: ctx.plan.limits.stores, plan: ctx.plan.plan });
  }));

  router.post('/api/biz/stores', bizRoute('stores.manage', async (ctx) => {
    const b = ctx.biz;
    const max = ctx.plan.limits.stores;
    const used = q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, b.id).c;
    if (used + 1 > max) fail(403, 'PLAN_LIMIT', `Your ${ctx.plan.name} plan allows ${max} store(s). Upgrade to add more stores.`, { limit: 'stores', max, used });
    const name = text(ctx.body.name, 'name', { required: true, max: 100 });
    const address = text(ctx.body.address, 'address', { max: 300 });
    const phone = text(ctx.body.phone, 'phone', { max: 40 });
    const info = run(`INSERT INTO stores (business_id, name, address, phone, is_default, created_at) VALUES (?, ?, ?, ?, 0, ?)`, b.id, name, address, phone, nowIso());
    activity(b.id, ctx.user.id, 'store.created', `Store "${name}" created`);
    ctx.json({ store: q1(`SELECT * FROM stores WHERE id = ?`, info.lastId) }, 201);
  }));

  router.patch('/api/biz/stores/:id', bizRoute('stores.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const store = q1(`SELECT * FROM stores WHERE id = ? AND business_id = ?`, id, b.id);
    if (!store) fail(404, 'NOT_FOUND', 'Store not found');
    const name = ctx.body.name !== undefined ? text(ctx.body.name, 'name', { required: true, max: 100 }) : store.name;
    const address = ctx.body.address !== undefined ? text(ctx.body.address, 'address', { max: 300 }) : store.address;
    const phone = ctx.body.phone !== undefined ? text(ctx.body.phone, 'phone', { max: 40 }) : store.phone;
    run(`UPDATE stores SET name = ?, address = ?, phone = ? WHERE id = ?`, name, address, phone, id);
    ctx.json({ store: q1(`SELECT * FROM stores WHERE id = ?`, id) });
  }));

  router.post('/api/biz/stores/:id/default', bizRoute('stores.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const store = q1(`SELECT * FROM stores WHERE id = ? AND business_id = ?`, id, b.id);
    if (!store) fail(404, 'NOT_FOUND', 'Store not found');
    tx(() => {
      run(`UPDATE stores SET is_default = 0 WHERE business_id = ?`, b.id);
      run(`UPDATE stores SET is_default = 1 WHERE id = ?`, id);
    });
    ctx.json({ ok: true });
  }));

  router.delete('/api/biz/stores/:id', bizRoute('stores.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const store = q1(`SELECT * FROM stores WHERE id = ? AND business_id = ?`, id, b.id);
    if (!store) fail(404, 'NOT_FOUND', 'Store not found');
    if (store.is_default) fail(409, 'STORE_IN_USE', 'The default store cannot be deleted');
    const count = q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, b.id).c;
    if (count <= 1) fail(409, 'STORE_IN_USE', 'A business needs at least one store');
    const stock = q1(`SELECT COALESCE(SUM(stock), 0) AS s FROM inventory WHERE store_id = ?`, id).s;
    if (stock > 0) fail(409, 'STORE_IN_USE', 'This store still holds stock. Transfer or adjust it to zero first.');
    const used = q1(`SELECT COUNT(*) AS c FROM orders WHERE store_id = ?`, id).c + q1(`SELECT COUNT(*) AS c FROM purchases WHERE store_id = ?`, id).c;
    if (used > 0) fail(409, 'STORE_IN_USE', 'This store has sales or purchase history and cannot be deleted.');
    run(`DELETE FROM inventory WHERE store_id = ?`, id);
    run(`DELETE FROM stores WHERE id = ?`, id);
    activity(b.id, ctx.user.id, 'store.deleted', `Store "${store.name}" deleted`);
    ctx.json({ ok: true });
  }));

  /* ---------- Stock transfers ---------- */
  router.get('/api/biz/transfers', bizRoute('stores.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const rows = q(
      `SELECT t.*, fs.name AS from_store_name, ts.name AS to_store_name, u.name AS user_name,
         (SELECT COUNT(*) FROM transfer_items ti WHERE ti.transfer_id = t.id) AS item_count,
         (SELECT COALESCE(SUM(ti.qty), 0) FROM transfer_items ti WHERE ti.transfer_id = t.id) AS units
       FROM transfers t LEFT JOIN stores fs ON fs.id = t.from_store_id LEFT JOIN stores ts ON ts.id = t.to_store_id
       LEFT JOIN users u ON u.id = t.created_by
       WHERE t.business_id = ? ORDER BY t.id DESC LIMIT 200`, b.id
    );
    const items = rows.length
      ? q(`SELECT ti.*, p.cost_price AS p_cost, v.cost_price AS v_cost FROM transfer_items ti
           LEFT JOIN products p ON p.id = ti.product_id LEFT JOIN variants v ON v.id = ti.variant_id AND ti.variant_id > 0
           WHERE ti.transfer_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.id))
      : [];
    const valueByTransfer = new Map();
    for (const it of items) {
      const cost = it.variant_id > 0 ? (it.v_cost ?? it.p_cost ?? 0) : (it.p_cost ?? 0);
      valueByTransfer.set(it.transfer_id, (valueByTransfer.get(it.transfer_id) || 0) + cost * it.qty);
    }
    ctx.json({
      items: rows.map((t) => ({
        id: t.id, from_store_id: t.from_store_id, from_store_name: t.from_store_name, to_store_id: t.to_store_id,
        to_store_name: t.to_store_name, note: t.note, user_name: t.user_name, item_count: t.item_count,
        units: t.units, value: toMajor(valueByTransfer.get(t.id) || 0, cur), created_at: t.created_at
      })),
      enabled: ctx.plan.features.includes('transfers')
    });
  }));

  router.post('/api/biz/transfers', bizRoute('stock.transfer', async (ctx) => {
    const b = ctx.biz;
    assertFeature(ctx.plan, 'transfers', 'Store transfers are available from the Professional plan. Upgrade to transfer stock between stores.');
    const from = assertStore(b.id, int(ctx.body.from_store_id, 'from_store_id', { required: true, min: 1 }));
    const to = assertStore(b.id, int(ctx.body.to_store_id, 'to_store_id', { required: true, min: 1 }));
    if (from.id === to.id) fail(400, 'VALIDATION', 'Source and destination stores must be different', { field: 'to_store_id' });
    if (!Array.isArray(ctx.body.items) || ctx.body.items.length === 0) fail(400, 'VALIDATION', 'Add at least one product to transfer', { field: 'items' });
    if (ctx.body.items.length > 200) fail(400, 'VALIDATION', 'Too many lines (max 200)');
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
      if (!Number.isInteger(qty) || qty < 1 || qty > 10000000) fail(400, 'VALIDATION', `Invalid quantity on line ${idx + 1}`, { field: 'items' });
      return {
        product_id: product.id, variant_id: variantId, qty,
        name: variant ? `${product.name} — ${variant.name}` : product.name,
        cost: variant ? variant.cost_price : product.cost_price
      };
    });
    const note = text(ctx.body.note, 'note', { max: 300 });
    const id = tx(() => {
      const now = nowIso();
      const tinfo = run(`INSERT INTO transfers (business_id, from_store_id, to_store_id, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        b.id, from.id, to.id, note, ctx.user.id, now);
      const tid = tinfo.lastId;
      for (const l of lines) {
        run(`INSERT INTO transfer_items (transfer_id, product_id, variant_id, name, qty) VALUES (?, ?, ?, ?, ?)`,
          tid, l.product_id, l.variant_id, l.name, l.qty);
        addStock({ businessId: b.id, storeId: from.id, productId: l.product_id, variantId: l.variant_id, delta: -l.qty, type: 'transfer_out', unitCost: l.cost, referenceType: 'transfer', referenceId: tid, note: `To ${to.name}`, userId: ctx.user.id });
        addStock({ businessId: b.id, storeId: to.id, productId: l.product_id, variantId: l.variant_id, delta: l.qty, type: 'transfer_in', unitCost: l.cost, referenceType: 'transfer', referenceId: tid, note: `From ${from.name}`, userId: ctx.user.id });
      }
      activity(b.id, ctx.user.id, 'stock.transferred', `Stock transferred from ${from.name} to ${to.name} (${lines.length} line(s))`, { transfer_id: tid });
      return tid;
    });
    ctx.json({ id, ok: true }, 201);
  }));

  /* ---------- Store comparison ---------- */
  router.get('/api/biz/stores/compare', bizRoute('profit.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const p = resolvePeriod(ctx.query, b.timezone);
    const stores = q(`SELECT id, name, is_default FROM stores WHERE business_id = ? ORDER BY is_default DESC, id`, b.id);
    const items = stores.map((s) => {
      const orders = q(
        `SELECT total, tax, cogs FROM orders WHERE business_id = ? AND store_id = ? AND status IN ('completed','refunded') AND created_at >= ? AND created_at < ?`,
        b.id, s.id, p.startIso, p.endIso
      );
      const refunds = q1(
        `SELECT COALESCE(SUM(r.amount), 0) AS amount, COALESCE(SUM(r.cogs), 0) AS cogs FROM refunds r JOIN orders o ON o.id = r.order_id
         WHERE r.business_id = ? AND o.store_id = ? AND r.created_at >= ? AND r.created_at < ?`,
        b.id, s.id, p.startIso, p.endIso
      );
      const exp = q1(
        `SELECT COALESCE(SUM(amount), 0) AS t FROM expenses WHERE business_id = ? AND store_id = ? AND expense_date >= ? AND expense_date <= ?`,
        b.id, s.id, p.from, p.to
      ).t;
      const netSales = orders.reduce((sum, o) => sum + o.total - o.tax, 0);
      const revenue = netSales - refunds.amount;
      const cogs = orders.reduce((sum, o) => sum + o.cogs, 0) - refunds.cogs;
      const grossProfit = revenue - cogs;
      return {
        store_id: s.id, store_name: s.name, is_default: !!s.is_default, orders: orders.length,
        revenue: toMajor(revenue, cur), cogs: toMajor(cogs, cur), grossProfit: toMajor(grossProfit, cur),
        expenses: toMajor(exp, cur), netProfit: toMajor(grossProfit - exp, cur),
        margin: revenue > 0 ? Math.round((grossProfit / revenue) * 1000) / 10 : 0
      };
    });
    ctx.json({ items, from: p.from, to: p.to, currency: cur });
  }));
}
