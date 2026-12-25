// Inventory-wide stock movement history.
import { q } from '../core/db.js';
import { toMajor } from '../core/util.js';
import { bizRoute } from '../core/auth.js';

export function registerInventoryRoutes(router) {
  router.get('/api/biz/inventory/movements', bizRoute('inventory.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const where = [`m.business_id = ?`];
    const params = [b.id];
    if (ctx.query.store_id) { where.push(`m.store_id = ?`); params.push(Number(ctx.query.store_id)); }
    if (ctx.query.product_id) { where.push(`m.product_id = ?`); params.push(Number(ctx.query.product_id)); }
    if (ctx.query.type) { where.push(`m.type = ?`); params.push(String(ctx.query.type)); }
    const limit = Math.min(300, Math.max(1, Number(ctx.query.limit) || 100));
    const rows = q(
      `SELECT m.id, m.type, m.quantity, m.unit_cost, m.reference_type, m.reference_id, m.note, m.created_at,
              m.product_id, m.variant_id, m.store_id, p.name AS product_name, p.sku,
              st.name AS store_name, u.name AS user_name
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id AND p.business_id = m.business_id
       LEFT JOIN stores st ON st.id = m.store_id
       LEFT JOIN users u ON u.id = m.user_id
       WHERE ${where.join(' AND ')} ORDER BY m.id DESC LIMIT ?`,
      ...params, limit
    ).map((r) => ({ ...r, unit_cost: toMajor(r.unit_cost, cur) }));
    ctx.json({ items: rows, limit });
  }));
}
