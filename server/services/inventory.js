// Stock engine: every stock change goes through addStock() and leaves a movement record.
import { q, q1, run, nowIso } from '../core/db.js';
import { fail } from '../core/util.js';

export function assertStore(businessId, storeId) {
  const s = q1(`SELECT * FROM stores WHERE id = ? AND business_id = ?`, storeId, businessId);
  if (!s) fail(400, 'INVALID_STORE', 'Store not found');
  return s;
}

export function defaultStore(businessId) {
  return q1(`SELECT * FROM stores WHERE business_id = ? ORDER BY is_default DESC, id ASC LIMIT 1`, businessId);
}

export function stockAt(businessId, storeId, productId, variantId = 0) {
  const r = q1(
    `SELECT stock FROM inventory WHERE business_id = ? AND store_id = ? AND product_id = ? AND variant_id = ?`,
    businessId, storeId, productId, variantId
  );
  return r ? r.stock : 0;
}

export function totalStock(businessId, productId) {
  const r = q1(`SELECT COALESCE(SUM(stock), 0) AS s FROM inventory WHERE business_id = ? AND product_id = ?`, businessId, productId);
  return r.s;
}

/**
 * Applies a signed stock delta to one store/SKU. Refuses negative stock.
 * Records a stock movement in the same transaction as the caller.
 */
export function addStock({
  businessId, storeId, productId, variantId = 0, delta,
  type, unitCost = 0, referenceType = null, referenceId = null, note = null, userId = null
}) {
  if (!Number.isInteger(delta)) fail(400, 'INVALID_QUANTITY', 'Quantity must be a whole number');
  const current = stockAt(businessId, storeId, productId, variantId);
  const next = current + delta;
  if (next < 0) {
    fail(409, 'INSUFFICIENT_STOCK', 'Not enough stock for this operation', {
      product_id: productId, variant_id: variantId, available: current, requested: Math.abs(delta)
    });
  }
  run(
    `INSERT INTO inventory (business_id, store_id, product_id, variant_id, stock) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (product_id, variant_id, store_id) DO UPDATE SET stock = excluded.stock`,
    businessId, storeId, productId, variantId, next
  );
  if (delta !== 0) {
    run(
      `INSERT INTO stock_movements
        (business_id, store_id, product_id, variant_id, type, quantity, unit_cost, reference_type, reference_id, note, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      businessId, storeId, productId, variantId, type, delta, unitCost, referenceType, referenceId, note, userId, nowIso()
    );
  }
  return next;
}

export function variantsOf(productId) {
  return q(`SELECT * FROM variants WHERE product_id = ? ORDER BY id`, productId);
}

export function inventoryByStore(businessId, productId) {
  return q(`SELECT store_id, variant_id, stock FROM inventory WHERE business_id = ? AND product_id = ?`, businessId, productId);
}

// Low stock products (all stores combined). Variant products use the sum of their variants.
export function lowStockProducts(businessId, limit = 50) {
  return q(
    `SELECT p.id, p.name, p.sku, p.stock_alert, p.price, p.cost_price, COALESCE(SUM(i.stock), 0) AS stock
     FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
     WHERE p.business_id = ? AND p.is_active = 1
     GROUP BY p.id
     HAVING stock <= p.stock_alert
     ORDER BY (stock - p.stock_alert) ASC, p.name ASC
     LIMIT ?`,
    businessId, limit
  );
}

export function stockSummary(businessId) {
  const row = q1(
    `SELECT COUNT(*) AS products,
            COALESCE(SUM(CASE WHEN s.stock <= p.stock_alert AND s.stock > 0 THEN 1 ELSE 0 END), 0) AS low,
            COALESCE(SUM(CASE WHEN s.stock <= 0 THEN 1 ELSE 0 END), 0) AS out
     FROM (
       SELECT p.id, p.stock_alert, COALESCE(SUM(i.stock), 0) AS stock
       FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
       WHERE p.business_id = ? AND p.is_active = 1
       GROUP BY p.id
     ) s JOIN products p ON p.id = s.id`,
    businessId
  );
  return { products: row.products, low: row.low, out: row.out };
}
