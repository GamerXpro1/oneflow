// Products, variants, categories, stock adjustments and imports/exports.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import {
  fail, text, int, toMinor, toMajor, bool, activity, nextNumber, toCsv, parseCsv, oneOf
} from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { assertFeature } from '../core/entitlements.js';
import { addStock, assertStore, defaultStore, totalStock, variantsOf, inventoryByStore } from '../services/inventory.js';

function checkImageUrl(value) {
  if (!value) return null;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value)) return value;
  if (/^https:\/\/[^\s"']+$/i.test(value) && value.length <= 500) return value;
  fail(400, 'VALIDATION', 'Invalid image URL', { field: 'image_url' });
}

function resolveRef(table, id, businessId, field) {
  if (id === undefined || id === null || id === '' || id === 0) return null;
  const n = Number(id);
  const row = q1(`SELECT id FROM ${table} WHERE id = ? AND business_id = ?`, n, businessId);
  if (!row) fail(400, 'VALIDATION', `${field} not found`, { field });
  return n;
}

function assertUniqueCode(businessId, { sku, barcode }, excludeProductId = 0, excludeVariantId = 0) {
  if (sku) {
    const dup = q1(
      `SELECT id FROM products WHERE business_id = ? AND sku = ? COLLATE NOCASE AND id != ?`,
      businessId, sku, excludeProductId
    ) || q1(
      `SELECT id FROM variants WHERE business_id = ? AND sku = ? COLLATE NOCASE AND id != ? AND product_id != ?`,
      businessId, sku, excludeVariantId, excludeProductId
    );
    if (dup) fail(409, 'SKU_TAKEN', `SKU "${sku}" is already used by another product`, { field: 'sku' });
  }
  if (barcode) {
    const dup = q1(
      `SELECT id FROM products WHERE business_id = ? AND barcode = ? AND id != ?`,
      businessId, barcode, excludeProductId
    ) || q1(
      `SELECT id FROM variants WHERE business_id = ? AND barcode = ? AND id != ? AND product_id != ?`,
      businessId, barcode, excludeVariantId, excludeProductId
    );
    if (dup) fail(409, 'BARCODE_TAKEN', `Barcode "${barcode}" is already used by another product`, { field: 'barcode' });
  }
}

export function productDetail(businessId, productId, currency) {
  const p = q1(
    `SELECT p.*, c.name AS category_name, s.name AS supplier_name
     FROM products p LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.business_id = ? AND p.id = ?`,
    businessId, productId
  );
  if (!p) return null;
  const stores = q(`SELECT id, name, is_default FROM stores WHERE business_id = ? ORDER BY is_default DESC, id ASC`, businessId);
  const vs = variantsOf(productId);
  const inv = inventoryByStore(businessId, productId);
  const stockMap = new Map(inv.map((r) => [`${r.variant_id}:${r.store_id}`, r.stock]));

  const stockByStore = stores.map((s) => ({ store_id: s.id, name: s.name, stock: stockMap.get(`0:${s.id}`) || 0 }));
  const variantsOut = vs.map((v) => {
    const perStore = stores.map((s) => ({ store_id: s.id, name: s.name, stock: stockMap.get(`${v.id}:${s.id}`) || 0 }));
    return {
      id: v.id, name: v.name, sku: v.sku, barcode: v.barcode,
      price: toMajor(v.price, currency), cost_price: toMajor(v.cost_price, currency),
      stock: perStore.reduce((a, x) => a + x.stock, 0), stockByStore: perStore
    };
  });
  const stock = vs.length ? variantsOut.reduce((a, v) => a + v.stock, 0) : stockByStore.reduce((a, s) => a + s.stock, 0);
  const movements = q(
    `SELECT m.id, m.type, m.quantity, m.unit_cost, m.reference_type, m.reference_id, m.note, m.created_at,
            m.store_id, m.variant_id, st.name AS store_name, u.name AS user_name
     FROM stock_movements m LEFT JOIN stores st ON st.id = m.store_id LEFT JOIN users u ON u.id = m.user_id
     WHERE m.business_id = ? AND m.product_id = ? ORDER BY m.id DESC LIMIT 50`,
    businessId, productId
  ).map((m) => ({ ...m, unit_cost: toMajor(m.unit_cost, currency) }));

  return {
    product: {
      ...p,
      cost_price: toMajor(p.cost_price, currency),
      price: toMajor(p.price, currency),
      stock,
      stockByStore,
      is_active: !!p.is_active
    },
    variants: variantsOut,
    stores,
    movements
  };
}

function parseProductPayload(biz, body, { partial = false, existing = null } = {}) {
  const cur = biz.currency;
  const has = (k) => body[k] !== undefined;
  const out = {};
  if (!partial || has('name')) out.name = text(body.name, 'name', { required: true, max: 120 });
  if (!partial || has('sku')) out.sku = text(body.sku, 'sku', { max: 60 });
  if (!partial || has('barcode')) out.barcode = text(body.barcode, 'barcode', { max: 60 });
  if (!partial || has('description')) out.description = text(body.description, 'description', { max: 2000 });
  if (!partial || has('category_id')) out.category_id = resolveRef('categories', body.category_id, biz.id, 'category_id');
  if (!partial || has('supplier_id')) out.supplier_id = resolveRef('suppliers', body.supplier_id, biz.id, 'supplier_id');
  if (!partial || has('cost_price')) out.cost_price = toMinor(body.cost_price ?? 0, cur, 'cost_price');
  if (!partial || has('price')) out.price = toMinor(body.price ?? 0, cur, 'price');
  if (!partial || has('stock_alert')) out.stock_alert = int(body.stock_alert, 'stock_alert', { min: 0, max: 1000000, fallback: existing ? existing.stock_alert : 5 });
  if (!partial || has('is_active')) out.is_active = bool(body.is_active, existing ? !!existing.is_active : true) ? 1 : 0;
  if (!partial || has('image_url')) out.image_url = checkImageUrl(text(body.image_url, 'image_url', { max: 500 }));
  if (out.cost_price !== undefined && out.cost_price < 0) fail(400, 'VALIDATION', 'cost_price cannot be negative', { field: 'cost_price' });
  if (out.price !== undefined && out.price < 0) fail(400, 'VALIDATION', 'price cannot be negative', { field: 'price' });
  return out;
}

function parseVariants(biz, raw, productPriceMinor, productCostMinor) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) fail(400, 'VALIDATION', 'variants must be a list', { field: 'variants' });
  if (raw.length > 100) fail(400, 'VALIDATION', 'Too many variants (max 100)', { field: 'variants' });
  const seen = new Set();
  return raw.map((v, i) => {
    const name = text(v.name, `variants[${i}].name`, { required: true, max: 80 });
    const key = name.toLowerCase();
    if (seen.has(key)) fail(400, 'VALIDATION', `Duplicate variant name "${name}"`, { field: 'variants' });
    seen.add(key);
    const price = v.price !== undefined && v.price !== '' ? toMinor(v.price, biz.currency, 'variant price') : productPriceMinor;
    const cost = v.cost_price !== undefined && v.cost_price !== '' ? toMinor(v.cost_price, biz.currency, 'variant cost') : productCostMinor;
    if (price < 0 || cost < 0) fail(400, 'VALIDATION', 'Variant prices cannot be negative', { field: 'variants' });
    return {
      id: v.id ? Number(v.id) : null,
      name,
      sku: text(v.sku, `variants[${i}].sku`, { max: 60 }),
      barcode: text(v.barcode, `variants[${i}].barcode`, { max: 60 }),
      price,
      cost_price: cost,
      stock: int(v.stock, `variants[${i}].stock`, { min: 0, max: 1000000, fallback: 0 })
    };
  });
}

export function registerProductRoutes(router) {
  /* ---------- Categories ---------- */
  router.get('/api/biz/categories', bizRoute('products.view', async (ctx) => {
    const rows = q(
      `SELECT c.id, c.name, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
       FROM categories c WHERE c.business_id = ? ORDER BY c.name COLLATE NOCASE`,
      ctx.businessId
    );
    ctx.json({ categories: rows });
  }));

  router.post('/api/biz/categories', bizRoute('products.manage', async (ctx) => {
    const name = text(ctx.body.name, 'name', { required: true, max: 60 });
    if (q1(`SELECT id FROM categories WHERE business_id = ? AND name = ? COLLATE NOCASE`, ctx.businessId, name)) {
      fail(409, 'DUPLICATE', 'This category already exists');
    }
    const info = run(`INSERT INTO categories (business_id, name, created_at) VALUES (?, ?, ?)`, ctx.businessId, name, nowIso());
    ctx.json({ category: { id: info.lastId, name } }, 201);
  }));

  router.patch('/api/biz/categories/:id', bizRoute('products.manage', async (ctx) => {
    const id = Number(ctx.params.id);
    const row = q1(`SELECT * FROM categories WHERE id = ? AND business_id = ?`, id, ctx.businessId);
    if (!row) fail(404, 'NOT_FOUND', 'Category not found');
    const name = text(ctx.body.name, 'name', { required: true, max: 60 });
    const dup = q1(`SELECT id FROM categories WHERE business_id = ? AND name = ? COLLATE NOCASE AND id != ?`, ctx.businessId, name, id);
    if (dup) fail(409, 'DUPLICATE', 'This category already exists');
    run(`UPDATE categories SET name = ? WHERE id = ?`, name, id);
    ctx.json({ category: { id, name } });
  }));

  router.delete('/api/biz/categories/:id', bizRoute('products.manage', async (ctx) => {
    const id = Number(ctx.params.id);
    const row = q1(`SELECT * FROM categories WHERE id = ? AND business_id = ?`, id, ctx.businessId);
    if (!row) fail(404, 'NOT_FOUND', 'Category not found');
    run(`DELETE FROM categories WHERE id = ?`, id);
    ctx.json({ ok: true });
  }));

  /* ---------- Products ---------- */
  router.get('/api/biz/products', bizRoute('products.view', async (ctx) => {
    const b = ctx.biz;
    const cur = b.currency;
    const query = ctx.query;
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const where = [`p.business_id = ?`];
    const params = [b.id];
    if (query.include_inactive !== '1') where.push(`p.is_active = 1`);
    if (query.search) {
      const s = `%${String(query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.sku,'')) LIKE ? OR LOWER(COALESCE(p.barcode,'')) LIKE ?)`);
      params.push(s, s, s);
    }
    if (query.category_id) { where.push(`p.category_id = ?`); params.push(Number(query.category_id)); }
    if (query.supplier_id) { where.push(`p.supplier_id = ?`); params.push(Number(query.supplier_id)); }
    const having = query.low === '1' ? 'HAVING stock <= p.stock_alert' : '';
    const sortMap = {
      name: 'p.name COLLATE NOCASE ASC', stock_asc: 'stock ASC, p.name COLLATE NOCASE ASC',
      stock_desc: 'stock DESC', price_desc: 'p.price DESC', newest: 'p.id DESC'
    };
    const orderBy = sortMap[query.sort] || 'p.name COLLATE NOCASE ASC';

    const baseFrom = `FROM products p LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN suppliers s ON s.id = p.supplier_id
      LEFT JOIN inventory i ON i.product_id = p.id AND i.business_id = p.business_id
      WHERE ${where.join(' AND ')} GROUP BY p.id ${having}`;
    const total = q1(`SELECT COUNT(*) AS c FROM (SELECT p.id, COALESCE(SUM(i.stock), 0) AS stock ${baseFrom})`, ...params).c;
    const rows = q(
      `SELECT p.*, c.name AS category_name, s.name AS supplier_name, COALESCE(SUM(i.stock), 0) AS stock
       ${baseFrom} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      ...params, pageSize, (page - 1) * pageSize
    );
    const items = rows.map((p) => ({
      id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, description: p.description, image_url: p.image_url,
      category_id: p.category_id, category_name: p.category_name, supplier_id: p.supplier_id, supplier_name: p.supplier_name,
      cost_price: toMajor(p.cost_price, cur), price: toMajor(p.price, cur), stock: p.stock, stock_alert: p.stock_alert,
      is_active: !!p.is_active, created_at: p.created_at
    }));
    ctx.json({ items, total, page, pageSize });
  }));

  router.get('/api/biz/products/:id', bizRoute('products.view', async (ctx) => {
    const detail = productDetail(ctx.businessId, Number(ctx.params.id), ctx.biz.currency);
    if (!detail) fail(404, 'NOT_FOUND', 'Product not found');
    ctx.json(detail);
  }));

  router.post('/api/biz/products', bizRoute('products.manage', async (ctx) => {
    const b = ctx.biz;
    ctx.plan = ctx.plan; // plan already resolved by middleware
    const max = ctx.plan.limits.products;
    const used = q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ? AND is_active = 1`, b.id).c;
    if (used + 1 > max) fail(403, 'PLAN_LIMIT', `Your ${ctx.plan.name} plan allows ${max} active products. Upgrade to add more.`, { limit: 'products', max, used });

    const data = parseProductPayload(b, ctx.body);
    const variants = parseVariants(b, ctx.body.variants, data.price, data.cost_price) || [];
    assertUniqueCode(b.id, { sku: data.sku, barcode: data.barcode });
    for (const v of variants) assertUniqueCode(b.id, { sku: v.sku, barcode: v.barcode });
    const store = ctx.body.store_id ? assertStore(b.id, Number(ctx.body.store_id)) : defaultStore(b.id);
    const initialStock = int(ctx.body.stock, 'stock', { min: 0, max: 10000000, fallback: 0 });
    const now = nowIso();

    const productId = tx(() => {
      const info = run(
        `INSERT INTO products (business_id, category_id, supplier_id, name, sku, barcode, description, image_url,
           cost_price, price, stock_alert, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        b.id, data.category_id, data.supplier_id, data.name, data.sku, data.barcode, data.description, data.image_url,
        data.cost_price, data.price, data.stock_alert, data.is_active, now, now
      );
      const pid = info.lastId;
      if (variants.length) {
        for (const v of variants) {
          const vi = run(
            `INSERT INTO variants (business_id, product_id, name, sku, barcode, price, cost_price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            b.id, pid, v.name, v.sku, v.barcode, v.price, v.cost_price, now
          );
          if (v.stock > 0) {
            addStock({
              businessId: b.id, storeId: store.id, productId: pid, variantId: vi.lastId, delta: v.stock,
              type: 'initial', unitCost: v.cost_price, referenceType: 'product', referenceId: pid,
              note: 'Initial stock', userId: ctx.user.id
            });
          }
        }
      } else if (initialStock > 0) {
        addStock({
          businessId: b.id, storeId: store.id, productId: pid, variantId: 0, delta: initialStock,
          type: 'initial', unitCost: data.cost_price, referenceType: 'product', referenceId: pid,
          note: 'Initial stock', userId: ctx.user.id
        });
      }
      activity(b.id, ctx.user.id, 'product.created', `Product "${data.name}" created`);
      return pid;
    });

    ctx.json(productDetail(b.id, productId, b.currency), 201);
  }));

  router.patch('/api/biz/products/:id', bizRoute('products.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM products WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Product not found');
    const data = parseProductPayload(b, ctx.body, { partial: true, existing });
    const existingVariants = variantsOf(id);
    const variants = parseVariants(b, ctx.body.variants, data.price ?? existing.price, data.cost_price ?? existing.cost_price);

    assertUniqueCode(b.id, { sku: data.sku !== undefined ? data.sku : existing.sku, barcode: data.barcode !== undefined ? data.barcode : existing.barcode }, id);
    if (variants) {
      for (const v of variants) {
        if (v.id) {
          const own = existingVariants.find((x) => x.id === v.id);
          if (!own) fail(400, 'VALIDATION', 'Variant not found on this product', { field: 'variants' });
          assertUniqueCode(b.id, { sku: v.sku, barcode: v.barcode }, id, v.id);
        } else {
          assertUniqueCode(b.id, { sku: v.sku, barcode: v.barcode }, id);
        }
      }
    }

    const now = nowIso();
    tx(() => {
      if (variants && variants.length > 0 && existingVariants.length === 0) {
        if (totalStock(b.id, id) > 0) {
          fail(409, 'STOCK_MIGRATION', 'Set stock to zero before adding variants to a product that has stock');
        }
      }
      const newVariants = (variants || []).filter((v) => !v.id);
      if (variants && variants.length > 0) {
        const max = ctx.plan.limits.products;
        // Variants do not count as separate plan products.
        void max;
      }

      const keys = Object.keys(data);
      if (keys.length) {
        const setSql = keys.map((k) => `${k} = ?`).join(', ');
        run(`UPDATE products SET ${setSql}, updated_at = ? WHERE id = ?`, ...Object.values(data), now, id);
      } else {
        run(`UPDATE products SET updated_at = ? WHERE id = ?`, now, id);
      }

      if (variants) {
        if (variants.length === 0) {
          // Removing all variants is only possible when no variant still holds stock.
          for (const ev of existingVariants) {
            const st = q1(`SELECT COALESCE(SUM(stock),0) AS s FROM inventory WHERE product_id = ? AND variant_id = ?`, id, ev.id).s;
            if (st > 0) fail(409, 'VARIANT_HAS_STOCK', `Variant "${ev.name}" still has stock. Adjust it to zero first.`);
          }
          for (const ev of existingVariants) run(`DELETE FROM variants WHERE id = ?`, ev.id);
        } else {
          const keepIds = new Set(variants.filter((v) => v.id).map((v) => v.id));
          for (const ev of existingVariants) {
            if (!keepIds.has(ev.id)) {
              const st = q1(`SELECT COALESCE(SUM(stock),0) AS s FROM inventory WHERE product_id = ? AND variant_id = ?`, id, ev.id).s;
              if (st > 0) fail(409, 'VARIANT_HAS_STOCK', `Variant "${ev.name}" still has stock. Adjust it to zero first.`);
              run(`DELETE FROM variants WHERE id = ?`, ev.id);
            }
          }
          for (const v of variants) {
            if (v.id) {
              run(`UPDATE variants SET name = ?, sku = ?, barcode = ?, price = ?, cost_price = ? WHERE id = ? AND product_id = ?`,
                v.name, v.sku, v.barcode, v.price, v.cost_price, v.id, id);
            } else {
              run(`INSERT INTO variants (business_id, product_id, name, sku, barcode, price, cost_price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                b.id, id, v.name, v.sku, v.barcode, v.price, v.cost_price, now);
            }
          }
        }
      }
      activity(b.id, ctx.user.id, 'product.updated', `Product "${data.name || existing.name}" updated`);
    });

    ctx.json(productDetail(b.id, id, b.currency));
  }));

  router.delete('/api/biz/products/:id', bizRoute('products.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const existing = q1(`SELECT * FROM products WHERE id = ? AND business_id = ?`, id, b.id);
    if (!existing) fail(404, 'NOT_FOUND', 'Product not found');
    const hard = ctx.query.hard === '1';
    if (hard) {
      const used = q1(`SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?`, id).c
        + q1(`SELECT COUNT(*) AS c FROM stock_movements WHERE product_id = ?`, id).c
        + q1(`SELECT COUNT(*) AS c FROM purchase_items WHERE product_id = ?`, id).c;
      if (used > 0) fail(409, 'PRODUCT_IN_USE', 'This product has history. Archive it instead of deleting.');
      run(`DELETE FROM products WHERE id = ?`, id);
    } else {
      run(`UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?`, nowIso(), id);
    }
    activity(b.id, ctx.user.id, 'product.archived', `Product "${existing.name}" ${hard ? 'deleted' : 'archived'}`);
    ctx.json({ ok: true });
  }));

  router.post('/api/biz/products/:id/adjust', bizRoute('inventory.adjust', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const product = q1(`SELECT * FROM products WHERE id = ? AND business_id = ?`, id, b.id);
    if (!product) fail(404, 'NOT_FOUND', 'Product not found');
    const store = assertStore(b.id, int(ctx.body.store_id, 'store_id', { required: true, min: 1 }));
    const vs = variantsOf(id);
    let variantId = int(ctx.body.variant_id, 'variant_id', { min: 0, fallback: 0 }) || 0;
    let unitCost = product.cost_price;
    if (vs.length > 0) {
      if (!variantId) fail(400, 'VALIDATION', 'Select a variant for this product', { field: 'variant_id' });
      const variant = vs.find((v) => v.id === variantId);
      if (!variant) fail(400, 'VALIDATION', 'Variant not found', { field: 'variant_id' });
      unitCost = variant.cost_price;
    } else if (variantId !== 0) {
      fail(400, 'VALIDATION', 'This product has no variants', { field: 'variant_id' });
    }
    const mode = oneOf(ctx.body.mode, ['add', 'set'], 'mode', 'set');
    const quantity = int(ctx.body.quantity, 'quantity', { required: true, min: 0, max: 10000000 });
    const reason = text(ctx.body.reason, 'reason', { max: 200 }) || (mode === 'set' ? 'Stock count' : 'Stock adjustment');
    const current = q1(
      `SELECT stock FROM inventory WHERE business_id = ? AND store_id = ? AND product_id = ? AND variant_id = ?`,
      b.id, store.id, id, variantId
    )?.stock || 0;
    const delta = mode === 'add' ? quantity : quantity - current;
    if (delta === 0) fail(400, 'NO_CHANGE', 'The stock quantity is already ' + quantity);

    let newStock;
    tx(() => {
      newStock = addStock({
        businessId: b.id, storeId: store.id, productId: id, variantId, delta,
        type: 'adjustment', unitCost, referenceType: 'adjustment', note: reason, userId: ctx.user.id
      });
      activity(b.id, ctx.user.id, 'stock.adjusted', `Stock for "${product.name}" ${delta > 0 ? '+' : ''}${delta} at ${store.name}`, { product_id: id, delta, store_id: store.id });
    });
    ctx.json({ product_id: id, variant_id: variantId, store_id: store.id, stock: newStock, delta });
  }));

  /* ---------- CSV export / import ---------- */
  router.get('/api/biz/products/export.csv', bizRoute('products.view', async (ctx) => {
    assertFeature(ctx.plan, 'export.csv', 'CSV export is available from the Starter plan. Upgrade to export your data.');
    const b = ctx.biz;
    const rows = q(
      `SELECT p.name, p.sku, p.barcode, COALESCE(c.name, '') AS category, p.cost_price, p.price, p.stock_alert,
              COALESCE((SELECT SUM(i.stock) FROM inventory i WHERE i.product_id = p.id), 0) AS stock
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.business_id = ? AND p.is_active = 1 ORDER BY p.name`,
      b.id
    );
    const csv = toCsv(
      [
        { key: 'name', label: 'Name' }, { key: 'sku', label: 'SKU' }, { key: 'barcode', label: 'Barcode' },
        { key: 'category', label: 'Category' }, { key: 'cost_price', label: 'Cost Price' },
        { key: 'price', label: 'Price' }, { key: 'stock', label: 'Stock' }, { key: 'stock_alert', label: 'Low Stock Alert' }
      ],
      rows.map((r) => ({
        ...r, cost_price: toMajor(r.cost_price, b.currency), price: toMajor(r.price, b.currency)
      }))
    );
    ctx.csv('1flow-products.csv', csv);
  }));

  router.post('/api/biz/products/import', bizRoute('products.manage', async (ctx) => {
    const b = ctx.biz;
    const raw = String(ctx.body.csv || '');
    if (!raw.trim()) fail(400, 'VALIDATION', 'CSV content is empty');
    const table = parseCsv(raw);
    if (table.length < 2) fail(400, 'VALIDATION', 'CSV must have a header line and at least one product line');
    if (table.length > 5001) fail(400, 'VALIDATION', 'Too many lines at once (max 5000 products per import)');
    const header = table[0].map((h) => h.trim().toLowerCase());
    const col = (names) => {
      for (const n of names) { const i = header.indexOf(n); if (i !== -1) return i; }
      return -1;
    };
    const idx = {
      name: col(['name', 'nom', 'product', 'produit']),
      sku: col(['sku', 'reference', 'référence']),
      barcode: col(['barcode', 'code-barres', 'code barre']),
      category: col(['category', 'catégorie', 'categorie']),
      cost: col(['cost price', 'cost', 'prix achat', 'prix d\'achat', 'purchase price']),
      price: col(['price', 'prix', 'prix vente', 'prix de vente', 'selling price']),
      stock: col(['stock', 'quantité', 'quantite', 'qty']),
      alert: col(['low stock alert', 'stock_alert', 'alert', 'seuil', 'seuil alerte'])
    };
    if (idx.name === -1) fail(400, 'VALIDATION', 'CSV header must include a "Name" column');
    const store = defaultStore(b.id);
    const planMax = ctx.plan.limits.products;
    let activeCount = q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ? AND is_active = 1`, b.id).c;
    const result = { imported: 0, skipped: 0, errors: [] };
    const catCache = new Map(q(`SELECT id, name FROM categories WHERE business_id = ?`, b.id).map((c) => [c.name.toLowerCase(), c.id]));

    tx(() => {
      for (let i = 1; i < table.length; i++) {
        const line = table[i];
        const lineNo = i + 1;
        const cell = (j) => (j === -1 ? '' : String(line[j] ?? '').trim());
        const name = cell(idx.name);
        if (!name) { result.skipped++; result.errors.push({ line: lineNo, message: 'Missing product name' }); continue; }
        if (ctx.plan.limits.products !== Infinity && activeCount >= planMax) {
          result.errors.push({ line: lineNo, message: `Plan limit reached (${planMax} products)` });
          result.skipped += table.length - i;
          break;
        }
        const priceN = Number(String(cell(idx.price)).replace(',', '.'));
        const costN = Number(String(cell(idx.cost)).replace(',', '.'));
        const stockN = Number(String(cell(idx.stock) || '0').replace(',', '.'));
        const alertN = Number(String(cell(idx.alert) || '').replace(',', '.'));
        if (cell(idx.price) && (!Number.isFinite(priceN) || priceN < 0)) { result.errors.push({ line: lineNo, message: 'Invalid price' }); result.skipped++; continue; }
        if (cell(idx.cost) && (!Number.isFinite(costN) || costN < 0)) { result.errors.push({ line: lineNo, message: 'Invalid cost price' }); result.skipped++; continue; }
        if (!Number.isInteger(stockN) || stockN < 0) { result.errors.push({ line: lineNo, message: 'Invalid stock quantity (must be a whole number)' }); result.skipped++; continue; }
        const sku = cell(idx.sku) || null;
        const barcode = cell(idx.barcode) || null;
        const dup = (sku && q1(`SELECT id FROM products WHERE business_id = ? AND sku = ? COLLATE NOCASE`, b.id, sku))
          || (barcode && q1(`SELECT id FROM products WHERE business_id = ? AND barcode = ?`, b.id, barcode));
        if (dup) { result.errors.push({ line: lineNo, message: `SKU or barcode already exists (${name})` }); result.skipped++; continue; }

        let categoryId = null;
        const catName = cell(idx.category);
        if (catName) {
          const key = catName.toLowerCase();
          if (catCache.has(key)) categoryId = catCache.get(key);
          else {
            const ci = run(`INSERT INTO categories (business_id, name, created_at) VALUES (?, ?, ?)`, b.id, catName.slice(0, 60), nowIso());
            categoryId = ci.lastId;
            catCache.set(key, categoryId);
          }
        }
        const now = nowIso();
        const price = toMinor(priceN || 0, b.currency);
        const cost = toMinor(costN || 0, b.currency);
        const alert = Number.isFinite(alertN) && alertN >= 0 ? Math.round(alertN) : 5;
        const info = run(
          `INSERT INTO products (business_id, category_id, name, sku, barcode, cost_price, price, stock_alert, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          b.id, categoryId, name.slice(0, 120), sku, barcode, cost, price, alert, now, now
        );
        if (stockN > 0) {
          addStock({
            businessId: b.id, storeId: store.id, productId: info.lastId, variantId: 0, delta: stockN,
            type: 'initial', unitCost: cost, referenceType: 'import', note: 'CSV import', userId: ctx.user.id
          });
        }
        activeCount += 1;
        result.imported += 1;
      }
      activity(b.id, ctx.user.id, 'products.imported', `${result.imported} product(s) imported from CSV`);
    });
    ctx.json(result);
  }));
}
