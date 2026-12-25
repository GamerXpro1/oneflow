// Platform admin API (users with is_admin = 1).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q, q1 } from '../core/db.js';
import { fail, toMajor } from '../core/util.js';
import { requireAdmin, bizRoute } from '../core/auth.js';
import { effectivePlan } from '../core/entitlements.js';
import { PLANS, PLAN_ORDER, BILLING_CURRENCY } from '../core/catalog.js';
import { UPLOAD_DIR } from '../core/db.js';

export function registerAdminRoutes(router) {
  router.get('/api/admin/overview', async (ctx) => {
    requireAdmin(ctx);
    const users = q1(`SELECT COUNT(*) AS c FROM users`).c;
    const businesses = q1(`SELECT COUNT(*) AS c FROM businesses`).c;
    const orders = q1(`SELECT COUNT(*) AS c FROM orders`).c;
    const products = q1(`SELECT COUNT(*) AS c FROM products`).c;
    const paid = q1(`SELECT COALESCE(SUM(amount), 0) AS v, COUNT(*) AS c FROM invoices WHERE status = 'paid'`).v;
    const pendingInvoices = q1(`SELECT COUNT(*) AS c FROM invoices WHERE status = 'pending'`).c;
    const planCounts = {};
    for (const id of PLAN_ORDER) planCounts[id] = 0;
    for (const row of q(`SELECT id FROM businesses`)) {
      const p = effectivePlan(row.id);
      planCounts[p.plan] = (planCounts[p.plan] || 0) + 1;
    }
    const recent = q(
      `SELECT b.id, b.name, b.country, b.currency, b.created_at,
         (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.business_id = b.id AND m.role = 'owner' LIMIT 1) AS owner_email,
         (SELECT COUNT(*) FROM orders o WHERE o.business_id = b.id) AS order_count,
         (SELECT COUNT(*) FROM products p WHERE p.business_id = b.id AND p.is_active = 1) AS product_count
       FROM businesses b ORDER BY b.id DESC LIMIT 10`
    ).map((b) => {
      const p = effectivePlan(b.id);
      return { ...b, plan: p.plan, plan_status: p.status };
    });
    ctx.json({
      counts: { users, businesses, orders, products, pendingInvoices },
      billing: { collectedUsd: Number((paid / 100).toFixed(2)), currency: BILLING_CURRENCY },
      planCounts, recentBusinesses: recent
    });
  });

  router.get('/api/admin/businesses', async (ctx) => {
    requireAdmin(ctx);
    const where = [];
    const params = [];
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(b.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)`);
      params.push(s, s);
    }
    const rows = q(
      `SELECT b.id, b.name, b.country, b.currency, b.timezone, b.created_at,
         u.email AS owner_email, u.name AS owner_name,
         (SELECT COUNT(*) FROM memberships m2 WHERE m2.business_id = b.id) AS members,
         (SELECT COUNT(*) FROM stores s WHERE s.business_id = b.id) AS stores,
         (SELECT COUNT(*) FROM products p WHERE p.business_id = b.id AND p.is_active = 1) AS products,
         (SELECT COUNT(*) FROM orders o WHERE o.business_id = b.id) AS orders
       FROM businesses b
       LEFT JOIN memberships m ON m.business_id = b.id AND m.role = 'owner'
       LEFT JOIN users u ON u.id = m.user_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY b.id DESC LIMIT 200`, ...params
    ).map((b) => {
      const p = effectivePlan(b.id);
      return { ...b, plan: p.plan, plan_status: p.status, trial: p.trial, ends_at: p.endsAt };
    });
    ctx.json({ items: rows });
  });

  router.get('/api/admin/users', async (ctx) => {
    requireAdmin(ctx);
    const where = [];
    const params = [];
    if (ctx.query.search) {
      const s = `%${String(ctx.query.search).trim().toLowerCase()}%`;
      where.push(`(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ?)`);
      params.push(s, s);
    }
    const rows = q(
      `SELECT u.id, u.name, u.email, u.locale, u.is_admin, u.created_at,
         (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS business_count
       FROM users u ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.id DESC LIMIT 200`, ...params
    ).map((u) => ({ ...u, is_admin: !!u.is_admin }));
    ctx.json({ items: rows });
  });

  router.get('/api/admin/plans', async (ctx) => {
    requireAdmin(ctx);
    ctx.json({ plans: PLAN_ORDER.map((id) => ({ id, name: PLANS[id].name, prices: PLANS[id].prices, limits: PLANS[id].limits })) });
  });

  /* ---------- Uploads (business logos and product images) ---------- */
  router.post('/api/biz/uploads', bizRoute(null, async (ctx) => {
    if (!ctx.can('products.manage') && !ctx.can('settings.manage')) {
      fail(403, 'FORBIDDEN', 'Your role does not allow uploading images');
    }
    const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(ctx.body.dataUrl || ''));
    if (!m) fail(400, 'VALIDATION', 'Upload a PNG, JPG or WebP image');
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 1.5 * 1024 * 1024) fail(400, 'VALIDATION', 'Image is too large (max 1.5 MB)');
    if (buf.length < 16) fail(400, 'VALIDATION', 'Invalid image file');
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
    const isWebp = buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
    const ok = (ext === 'png' && isPng) || (ext === 'jpg' && isJpg) || (ext === 'webp' && isWebp);
    if (!ok) fail(400, 'VALIDATION', 'File content is not a valid image');
    const filename = `img-${ctx.businessId}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
    ctx.json({ url: `/uploads/${filename}` }, 201);
  }));
}
