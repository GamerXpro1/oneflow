// Subscriptions, invoices, manual payment flow and Paystack checkout + webhook.
import crypto from 'node:crypto';
import { q, q1, run, tx, nowIso } from '../core/db.js';
import { fail, text, oneOf, activity, nextNumber, rateLimit, localDate } from '../core/util.js';
import { bizRoute, requireAdmin } from '../core/auth.js';
import { PLANS, publicPlans, BILLING_CURRENCY, TRIAL_DAYS } from '../core/catalog.js';
import { effectivePlan, getSubscription, usage } from '../core/entitlements.js';

function paystackConfigured() {
  return !!process.env.PAYSTACK_SECRET_KEY;
}

function manualInstructions() {
  return process.env.PAYMENT_INSTRUCTIONS || [
    'Paiement par virement ou Mobile Money : l\'encaissement en ligne n\'est pas encore activé sur cette installation.',
    'Pour activer un forfait payant :',
    '1. Transférez le montant du forfait sur le compte de collecte 1Flow indiqué sur votre facture (contactez le support pour les coordonnées de votre pays).',
    '2. Gardez le numéro de facture (INV-...) comme référence de paiement.',
    '3. Un administrateur 1Flow confirme le paiement dans la console admin ; votre forfait s\'active immédiatement.',
    '',
    'Payment by bank transfer or Mobile Money: online checkout is not yet enabled on this installation.',
    '1. Transfer the plan amount using the invoice number (INV-...) as reference.',
    '2. An administrator confirms the payment and your plan activates immediately.'
  ].join('\n');
}

function mapInvoice(i, cur = BILLING_CURRENCY) {
  const d = cur === 'USD' ? 2 : 0;
  return {
    id: i.id, number: i.number, plan: i.plan, billing_cycle: i.billing_cycle,
    amount: Number((i.amount / 10 ** d).toFixed(d)), currency: i.currency, status: i.status,
    provider: i.provider, paid_at: i.paid_at, created_at: i.created_at
  };
}

function periodDays(cycle) {
  return cycle === 'yearly' ? 365 : 30;
}

// Activates (or extends) the subscription attached to a paid invoice. Runs in a transaction.
export function markInvoicePaid(invoiceId, { provider = 'manual', ref = null } = {}) {
  return tx(() => {
    const inv = q1(`SELECT * FROM invoices WHERE id = ?`, invoiceId);
    if (!inv) fail(404, 'NOT_FOUND', 'Invoice not found');
    if (inv.status === 'paid') return inv;
    const now = new Date();
    const iso = now.toISOString();
    const sub = getSubscription(inv.business_id);
    let base = now.getTime();
    if (sub) {
      for (const candidate of [sub.current_period_end, sub.trial_ends_at]) {
        if (candidate && Date.parse(candidate) > base) base = Date.parse(candidate);
      }
    }
    const end = new Date(base + periodDays(inv.billing_cycle) * 86400000).toISOString();
    run(
      `UPDATE invoices SET status = 'paid', paid_at = ?, provider = ?, provider_ref = ? WHERE id = ?`,
      iso, provider, ref || inv.number, inv.id
    );
    if (sub) {
      run(
        `UPDATE subscriptions SET plan = ?, status = 'active', billing_cycle = ?, current_period_end = ?, provider = ?, provider_ref = ?, cancelled_at = NULL, updated_at = ? WHERE business_id = ?`,
        inv.plan, inv.billing_cycle, end, provider, ref || inv.number, iso, inv.business_id
      );
    } else {
      run(
        `INSERT INTO subscriptions (business_id, plan, status, billing_cycle, current_period_end, provider, provider_ref, created_at, updated_at)
         VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
        inv.business_id, inv.plan, inv.billing_cycle, end, provider, ref || inv.number, iso, iso
      );
    }
    activity(inv.business_id, null, 'billing.paid', `Payment confirmed for ${inv.number} — ${PLANS[inv.plan]?.name || inv.plan} plan active`);
    return q1(`SELECT * FROM invoices WHERE id = ?`, inv.id);
  });
}

export function registerBillingRoutes(router) {
  router.get('/api/biz/billing', bizRoute('billing.manage', async (ctx) => {
    const b = ctx.biz;
    const plan = ctx.plan;
    const today = localDate(nowIso(), b.timezone);
    const invoices = q(`SELECT * FROM invoices WHERE business_id = ? ORDER BY id DESC LIMIT 50`, b.id).map((i) => mapInvoice(i));
    ctx.json({
      plan: {
        plan: plan.plan, name: plan.name, status: plan.status, trial: plan.trial, endsAt: plan.endsAt,
        limits: plan.limits, features: plan.features,
        cycle: plan.subscription?.billing_cycle || 'monthly',
        trialDays: TRIAL_DAYS
      },
      usage: ctx.plan ? usage(b.id) : null,
      plans: publicPlans(),
      billingCurrency: BILLING_CURRENCY,
      invoices,
      providers: { paystack: paystackConfigured(), manual: true },
      manualInstructions: manualInstructions()
    });
  }));

  router.post('/api/biz/billing/checkout', bizRoute('billing.manage', async (ctx) => {
    const b = ctx.biz;
    rateLimit(`checkout:${ctx.user.id}`, 20, 10 * 60 * 1000);
    const planId = oneOf(ctx.body.plan, ['starter', 'professional', 'business'], 'plan');
    const cycle = oneOf(ctx.body.cycle, ['monthly', 'yearly'], 'cycle', 'monthly');
    const planDef = PLANS[planId];
    const amount = planDef.prices[cycle];
    if (!amount || amount <= 0) fail(400, 'VALIDATION', 'This plan has no payable amount');
    const now = nowIso();
    const number = tx(() => nextNumber(b.id, 'invoice', `INV-${now.slice(0, 4)}-`, 4));
    const provider = paystackConfigured() ? 'paystack' : 'manual';
    const info = run(
      `INSERT INTO invoices (business_id, number, plan, billing_cycle, amount, currency, status, provider, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      b.id, number, planId, cycle, amount, BILLING_CURRENCY, provider, now
    );
    const invoiceId = info.lastId;

    if (provider === 'manual') {
      return ctx.json({
        invoice: mapInvoice(q1(`SELECT * FROM invoices WHERE id = ?`, invoiceId)),
        manual: true, instructions: manualInstructions(), billingCurrency: BILLING_CURRENCY
      }, 201);
    }

    // Paystack checkout (card, bank, USSD, mobile money depending on the merchant account country).
    try {
      const proto = ctx.req.headers['x-forwarded-proto'] || 'http';
      const appUrl = (process.env.APP_URL || `${proto}://${ctx.req.headers.host}`).replace(/\/+$/, '');
      const res = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: b.owner_email, amount, currency: BILLING_CURRENCY, reference: number,
          callback_url: `${appUrl}/app/billing?reference=${encodeURIComponent(number)}`,
          metadata: { business_id: b.id, plan: planId, billing_cycle: cycle, invoice_id: invoiceId }
        }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.status || !data.data?.authorization_url) {
        console.error('[billing] Paystack initialize failed:', data.message || res.status);
        fail(502, 'PAYMENT_PROVIDER_ERROR', 'The payment provider did not accept the request. Please try again or use bank transfer.');
      }
      run(`UPDATE invoices SET provider_ref = ? WHERE id = ?`, data.data.reference || number, invoiceId);
      ctx.json({
        invoice: mapInvoice(q1(`SELECT * FROM invoices WHERE id = ?`, invoiceId)),
        manual: false, authorization_url: data.data.authorization_url
      }, 201);
    } catch (err) {
      if (err.code === 'PAYMENT_PROVIDER_ERROR') throw err;
      console.error('[billing] Paystack request error:', err.message);
      fail(502, 'PAYMENT_PROVIDER_ERROR', 'Could not reach the payment provider. Please try again or use bank transfer.');
    }
  }));

  router.post('/api/biz/billing/cancel', bizRoute('billing.manage', async (ctx) => {
    const b = ctx.biz;
    const sub = getSubscription(b.id);
    if (!sub || !['active', 'trialing'].includes(sub.status)) {
      fail(409, 'INVALID_STATUS', 'There is no active subscription to cancel');
    }
    const now = nowIso();
    const end = sub.status === 'trialing' ? sub.trial_ends_at : sub.current_period_end;
    run(
      `UPDATE subscriptions SET status = 'cancelled', current_period_end = ?, cancelled_at = ?, updated_at = ? WHERE business_id = ?`,
      end || now, now, now, b.id
    );
    activity(b.id, ctx.user.id, 'billing.cancelled', 'Subscription cancelled by the owner');
    const plan = effectivePlan(b.id);
    ctx.json({ ok: true, plan: { plan: plan.plan, name: plan.name, status: plan.status, endsAt: plan.endsAt } });
  }));

  /* ---------- Paystack webhook ---------- */
  router.post('/api/webhooks/paystack', async (ctx) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) fail(503, 'NOT_CONFIGURED', 'Payments are not configured on this server');
    const signature = String(ctx.req.headers['x-paystack-signature'] || '');
    const expected = crypto.createHmac('sha512', secret).update(ctx.rawBody || '').digest('hex');
    const a = Buffer.from(signature); const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail(401, 'INVALID_SIGNATURE', 'Invalid webhook signature');
    let event;
    try { event = JSON.parse(ctx.rawBody || '{}'); } catch { fail(400, 'INVALID_JSON', 'Invalid payload'); }
    if (event.event === 'charge.success' && event.data?.reference) {
      const inv = q1(`SELECT * FROM invoices WHERE number = ? OR provider_ref = ?`, event.data.reference, event.data.reference);
      if (inv && inv.status === 'pending' && inv.provider === 'paystack') {
        const amountOk = Number(event.data.amount) === inv.amount;
        const currencyOk = !event.data.currency || event.data.currency === inv.currency;
        if (amountOk && currencyOk) {
          markInvoicePaid(inv.id, { provider: 'paystack', ref: String(event.data.reference) });
        } else {
          console.error('[billing] Webhook amount/currency mismatch for', inv.number, event.data.amount, event.data.currency);
        }
      }
    }
    ctx.json({ received: true });
  });

  /* ---------- Admin billing console ---------- */
  router.get('/api/admin/invoices', async (ctx) => {
    requireAdmin(ctx);
    const rows = q(
      `SELECT i.*, b.name AS business_name, u.email AS owner_email
       FROM invoices i JOIN businesses b ON b.id = i.business_id
       LEFT JOIN memberships m ON m.business_id = b.id AND m.role = 'owner'
       LEFT JOIN users u ON u.id = m.user_id
       ORDER BY i.id DESC LIMIT 200`
    ).map((i) => ({ ...mapInvoice(i), business_id: i.business_id, business_name: i.business_name, owner_email: i.owner_email }));
    ctx.json({ items: rows });
  });

  router.post('/api/admin/invoices/:id/confirm', async (ctx) => {
    const admin = requireAdmin(ctx);
    const id = Number(ctx.params.id);
    const inv = q1(`SELECT * FROM invoices WHERE id = ?`, id);
    if (!inv) fail(404, 'NOT_FOUND', 'Invoice not found');
    if (inv.status === 'paid') fail(409, 'ALREADY_PAID', 'This invoice is already paid');
    const paid = markInvoicePaid(id, { provider: inv.provider === 'manual' ? 'manual' : inv.provider, ref: `admin-${admin.id}` });
    const fresh = q1(
      `SELECT i.*, b.name AS business_name FROM invoices i JOIN businesses b ON b.id = i.business_id WHERE i.id = ?`, id
    );
    ctx.json({ invoice: { ...mapInvoice(fresh), business_name: fresh.business_name } });
  });
}
