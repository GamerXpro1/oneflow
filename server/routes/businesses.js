// Meta, businesses (workspaces), business overview and settings.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import {
  fail, text, num, bool, oneOf, localDate, resolvePeriod, activity, toMajor
} from '../core/util.js';
import { requireUser, bizRoute, businessesForUser } from '../core/auth.js';
import { createTrialSubscription } from '../core/entitlements.js';
import {
  CURRENCIES, COUNTRIES, PLANS, PLAN_ORDER, PAYMENT_METHODS, ROLES, ROLE_LABELS,
  publicPlans, TRIAL_DAYS, BILLING_CURRENCY
} from '../core/catalog.js';
import { aiStatus } from '../services/assistant.js';

export function registerBusinessRoutes(router) {
  router.get('/api/meta', async (ctx) => {
    ctx.json({
      appName: '1Flow',
      tagline: 'Your Business. Under Control.',
      currencies: CURRENCIES,
      countries: COUNTRIES,
      plans: publicPlans(),
      planOrder: PLAN_ORDER,
      paymentMethods: PAYMENT_METHODS,
      roles: ROLES,
      roleLabels: ROLE_LABELS,
      trialDays: TRIAL_DAYS,
      billingCurrency: BILLING_CURRENCY,
      ai: aiStatus()
    });
  });

  router.get('/api/businesses', async (ctx) => {
    const user = requireUser(ctx);
    ctx.json({ businesses: businessesForUser(user.id) });
  });

  router.post('/api/businesses', async (ctx) => {
    const user = requireUser(ctx);
    const body = ctx.body;
    const owned = q1(`SELECT COUNT(*) AS c FROM memberships WHERE user_id = ? AND role = 'owner'`, user.id).c;
    if (owned >= 20) fail(400, 'LIMIT_REACHED', 'You have reached the maximum number of businesses for one account');

    const name = text(body.name, 'name', { required: true, max: 100 });
    const countryCode = oneOf(String(body.country || 'BJ').toUpperCase(), COUNTRIES.map((c) => c.code), 'country', 'BJ');
    const country = COUNTRIES.find((c) => c.code === countryCode);
    const currency = oneOf(String(body.currency || country.currency).toUpperCase(), CURRENCIES.map((c) => c.code), 'currency', country.currency);
    const locale = oneOf(body.locale, ['en', 'fr'], 'locale', country.locale === 'fr' ? 'fr' : 'en');
    let timezone = text(body.timezone, 'timezone', { max: 64 }) || country.timezone;
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { timezone = country.timezone; }
    const taxRate = num(body.tax_rate, 'tax_rate', { min: 0, max: 100, fallback: 0 });
    const phone = text(body.phone, 'phone', { max: 40 });
    const address = text(body.address, 'address', { max: 300 });
    const now = nowIso();

    const created = tx(() => {
      const info = run(
        `INSERT INTO businesses (name, country, currency, timezone, locale, tax_rate, tax_included, phone, address, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        name, countryCode, currency, timezone, locale, taxRate, bool(body.tax_included) ? 1 : 0, phone, address, now, now
      );
      const bizId = info.lastId;
      const storeName = locale === 'fr' ? 'Boutique principale' : 'Main store';
      run(`INSERT INTO stores (business_id, name, is_default, address, phone, created_at) VALUES (?, ?, 1, ?, ?, ?)`,
        bizId, storeName, address, phone, now);
      run(`INSERT INTO memberships (business_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)`, bizId, user.id, now);
      createTrialSubscription(bizId);
      activity(bizId, user.id, 'business.created', `Business "${name}" created`);
      return { id: bizId };
    });

    ctx.json({ business: { id: created.id, name, country: countryCode, currency, timezone, locale, role: 'owner' }, businesses: businessesForUser(user.id) }, 201);
  });

  // Full context for the active workspace: business, role, permissions, plan, usage, stores.
  router.get('/api/biz/overview', bizRoute(null, async (ctx) => {
    const b = ctx.biz;
    const tz = b.timezone;
    const today = localDate(nowIso(), tz);
    const monthStart = new Date().toISOString().slice(0, 8) + '01T00:00:00.000Z';
    const usage = {
      products: q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ? AND is_active = 1`, b.id).c,
      members: q1(`SELECT COUNT(*) AS c FROM memberships WHERE business_id = ?`, b.id).c,
      stores: q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, b.id).c,
      ai: q1(`SELECT COUNT(*) AS c FROM ai_messages WHERE business_id = ? AND role = 'user' AND created_at >= ?`, b.id, monthStart).c
    };
    const stores = q(`SELECT id, name, address, phone, is_default FROM stores WHERE business_id = ? ORDER BY is_default DESC, id ASC`, b.id);
    const plan = ctx.plan;
    ctx.json({
      business: {
        id: b.id, name: b.name, country: b.country, currency: b.currency, timezone: b.timezone,
        locale: b.locale, taxRate: b.tax_rate, taxIncluded: !!b.tax_included, phone: b.phone,
        address: b.address, receiptFooter: b.receipt_footer, logoUrl: b.logo_url, aiEnabled: !!b.ai_enabled,
        createdAt: b.created_at
      },
      role: ctx.role,
      roleLabel: ROLE_LABELS[ctx.role],
      permissions: ctx.permissions,
      plan: {
        plan: plan.plan, name: plan.name, status: plan.status, trial: plan.trial, endsAt: plan.endsAt,
        limits: plan.limits, features: plan.features, usage
      },
      stores,
      today,
      serverNow: nowIso()
    });
  }));

  router.patch('/api/biz/settings', bizRoute('settings.manage', async (ctx) => {
    const b = ctx.biz;
    const body = ctx.body;
    const updates = {};
    const has = (k) => body[k] !== undefined;

    if (has('name')) updates.name = text(body.name, 'name', { required: true, max: 100 });
    if (has('country')) updates.country = oneOf(String(body.country).toUpperCase(), COUNTRIES.map((c) => c.code), 'country');
    if (has('currency')) {
      const cur = oneOf(String(body.currency).toUpperCase(), CURRENCIES.map((c) => c.code), 'currency');
      if (cur !== b.currency) {
        const hasData = q1(`SELECT COUNT(*) AS c FROM orders WHERE business_id = ?`, b.id).c > 0
          || q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ?`, b.id).c > 0
          || q1(`SELECT COUNT(*) AS c FROM expenses WHERE business_id = ?`, b.id).c > 0
          || q1(`SELECT COUNT(*) AS c FROM purchases WHERE business_id = ?`, b.id).c > 0;
        if (hasData) fail(409, 'CURRENCY_LOCKED', 'Currency cannot be changed after products or transactions exist');
        updates.currency = cur;
      }
    }
    if (has('timezone')) {
      const tz = text(body.timezone, 'timezone', { required: true, max: 64 });
      try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { fail(400, 'VALIDATION', 'Invalid time zone', { field: 'timezone' }); }
      updates.timezone = tz;
    }
    if (has('locale')) updates.locale = oneOf(body.locale, ['en', 'fr'], 'locale');
    if (has('tax_rate')) updates.tax_rate = num(body.tax_rate, 'tax_rate', { required: true, min: 0, max: 100 });
    if (has('tax_included')) updates.tax_included = bool(body.tax_included) ? 1 : 0;
    if (has('phone')) updates.phone = text(body.phone, 'phone', { max: 40 });
    if (has('address')) updates.address = text(body.address, 'address', { max: 300 });
    if (has('receipt_footer')) updates.receipt_footer = text(body.receipt_footer, 'receipt_footer', { max: 300 });
    if (has('ai_enabled')) updates.ai_enabled = bool(body.ai_enabled) ? 1 : 0;
    if (has('logo_url')) {
      const v = text(body.logo_url, 'logo_url', { max: 400 });
      if (v && !/^\/uploads\/[a-zA-Z0-9._-]+$/.test(v)) fail(400, 'VALIDATION', 'Logo must be uploaded to 1Flow', { field: 'logo_url' });
      updates.logo_url = v;
    }

    const keys = Object.keys(updates);
    if (keys.length) {
      updates.updated_at = nowIso();
      const setSql = Object.keys(updates).map((k) => `${k} = ?`).join(', ');
      run(`UPDATE businesses SET ${setSql} WHERE id = ?`, ...Object.values(updates), b.id);
      activity(b.id, ctx.user.id, 'settings.updated', 'Business settings updated', { fields: keys });
    }
    const fresh = q1(`SELECT * FROM businesses WHERE id = ?`, b.id);
    ctx.json({ business: fresh });
  }));
}
