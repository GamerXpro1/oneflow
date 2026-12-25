// Subscription state, plan limits and usage counters.
import { q1, run, nowIso } from './db.js';
import { PLANS, planFeature, TRIAL_DAYS, TRIAL_PLAN } from './catalog.js';
import { fail } from './util.js';

export function getSubscription(businessId) {
  return q1(`SELECT * FROM subscriptions WHERE business_id = ?`, businessId);
}

export function createTrialSubscription(businessId) {
  const now = new Date();
  const trialEnds = new Date(now.getTime() + TRIAL_DAYS * 86400000).toISOString();
  const iso = now.toISOString();
  run(
    `INSERT INTO subscriptions (business_id, plan, status, billing_cycle, trial_ends_at, created_at, updated_at)
     VALUES (?, ?, 'trialing', 'monthly', ?, ?, ?)`,
    businessId, TRIAL_PLAN, trialEnds, iso, iso
  );
  return getSubscription(businessId);
}

// Resolves the plan that applies right now. An expired trial or subscription falls back to Free.
export function effectivePlan(businessId) {
  const sub = getSubscription(businessId);
  const now = nowIso();
  let plan = 'free';
  let status = 'free';
  let trial = false;
  let endsAt = null;

  if (sub) {
    if (sub.status === 'active' && (!sub.current_period_end || sub.current_period_end > now)) {
      plan = PLANS[sub.plan] ? sub.plan : 'free';
      status = 'active';
      endsAt = sub.current_period_end || null;
    } else if (sub.status === 'trialing' && sub.trial_ends_at && sub.trial_ends_at > now) {
      plan = PLANS[sub.plan] ? sub.plan : TRIAL_PLAN;
      status = 'trialing';
      trial = true;
      endsAt = sub.trial_ends_at;
    } else if (sub.status === 'cancelled' && sub.current_period_end && sub.current_period_end > now) {
      plan = PLANS[sub.plan] ? sub.plan : 'free';
      status = 'cancelled';
      endsAt = sub.current_period_end;
    } else if (sub.status === 'trialing') {
      status = 'trial_expired';
    } else if (sub.status === 'active' || sub.status === 'cancelled') {
      status = 'expired';
    } else {
      status = sub.status;
    }
  }

  const def = PLANS[plan];
  return {
    plan,
    name: def.name,
    status,
    trial,
    endsAt,
    limits: { ...def.limits },
    features: [...def.features],
    subscription: sub || null
  };
}

export function hasFeature(planInfo, feature) {
  return planFeature(planInfo, feature);
}

export function assertFeature(planInfo, feature, message) {
  if (!planFeature(planInfo, feature)) {
    fail(403, 'PLAN_FEATURE', message || 'This feature is not included in your plan. Upgrade to continue.', { feature });
  }
}

export function monthStartIso(tz, localDateStr) {
  // localDateStr is YYYY-MM-DD in the business time zone; month start is the 1st of that month.
  return localDateStr.slice(0, 8) + '01';
}

export function usage(businessId, tz, localToday) {
  const products = q1(`SELECT COUNT(*) AS c FROM products WHERE business_id = ? AND is_active = 1`, businessId).c;
  const members = q1(`SELECT COUNT(*) AS c FROM memberships WHERE business_id = ?`, businessId).c;
  const stores = q1(`SELECT COUNT(*) AS c FROM stores WHERE business_id = ?`, businessId).c;
  // AI messages are counted from the 1st of the current month (UTC approximation).
  const monthStart = new Date().toISOString().slice(0, 8) + '01T00:00:00.000Z';
  const ai = q1(
    `SELECT COUNT(*) AS c FROM ai_messages WHERE business_id = ? AND role = 'user' AND created_at >= ?`,
    businessId, monthStart
  ).c;
  return { products, members, stores, ai };
}

export function assertWithinLimit(businessId, planInfo, limitKey, adding = 1) {
  const used = usage(businessId);
  const max = planInfo.limits[limitKey];
  if (max !== undefined && max !== null && used[limitKey] + adding > max) {
    const code = limitKey === 'ai' ? 'AI_LIMIT' : 'PLAN_LIMIT';
    fail(403, code, `Your ${planInfo.name} plan limit is reached (${max} ${limitKey}). Upgrade to add more.`, {
      limit: limitKey, max, used: used[limitKey]
    });
  }
  return used;
}
