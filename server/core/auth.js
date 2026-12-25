// Authentication, sessions and business-scoped authorization.
import crypto from 'node:crypto';
import { q, q1, run, nowIso } from './db.js';
import { fail, text, isEmail, rateLimit } from './util.js';
import { can, permissionsFor } from './catalog.js';
import { effectivePlan } from './entitlements.js';

export const SESSION_COOKIE = 'bf_session';
const SESSION_DAYS = 30;

/* ----------------------------- Passwords ----------------------------- */

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const test = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(hash, 'hex');
    return test.length === expected.length && crypto.timingSafeEqual(test, expected);
  } catch {
    return false;
  }
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    fail(400, 'WEAK_PASSWORD', 'Password must have at least 8 characters');
  }
  if (password.length > 200) fail(400, 'WEAK_PASSWORD', 'Password is too long');
}

/* ----------------------------- Cookies ----------------------------- */

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

function cookieSecure() {
  return process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production';
}

export function setSessionCookie(res, token, maxAgeSeconds) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`
  ];
  if (cookieSecure()) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/* ----------------------------- Sessions ----------------------------- */

export function createSession(userId, req, res) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = nowIso();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  run(`INSERT INTO sessions (token, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)`,
    token, userId, created, expires, String(req.headers['user-agent'] || '').slice(0, 200));
  setSessionCookie(res, token, SESSION_DAYS * 86400);
  return token;
}

export function publicUser(user) {
  return {
    id: user.id, name: user.name, email: user.email, locale: user.locale,
    isAdmin: !!user.is_admin, createdAt: user.created_at
  };
}

export function businessesForUser(userId) {
  const rows = q(
    `SELECT b.id, b.name, b.country, b.currency, b.timezone, b.locale, b.logo_url, m.role
     FROM businesses b JOIN memberships m ON m.business_id = b.id
     WHERE m.user_id = ? ORDER BY b.id ASC`,
    userId
  );
  return rows.map((r) => {
    const plan = effectivePlan(r.id);
    return { ...r, roleLabel: r.role, plan: plan.plan, planStatus: plan.status };
  });
}

export function requireUser(ctx) {
  const token = ctx.cookies[SESSION_COOKIE];
  if (!token) fail(401, 'UNAUTHENTICATED', 'Please sign in');
  const session = q1(`SELECT * FROM sessions WHERE token = ?`, token);
  if (!session) fail(401, 'UNAUTHENTICATED', 'Please sign in');
  if (session.expires_at <= nowIso()) {
    run(`DELETE FROM sessions WHERE token = ?`, token);
    fail(401, 'UNAUTHENTICATED', 'Session expired. Please sign in again.');
  }
  const user = q1(`SELECT * FROM users WHERE id = ?`, session.user_id);
  if (!user) fail(401, 'UNAUTHENTICATED', 'Please sign in');
  ctx.user = user;
  ctx.sessionToken = token;
  return user;
}

export function requireAdmin(ctx) {
  const user = requireUser(ctx);
  if (!user.is_admin) fail(403, 'FORBIDDEN', 'Platform administrator access required');
  return user;
}

export function getMembership(userId, businessId) {
  return q1(
    `SELECT b.*, m.role, m.id AS membership_id, u.email AS owner_email
     FROM businesses b
     JOIN memberships m ON m.business_id = b.id AND m.user_id = ?
     JOIN users u ON u.id = (SELECT user_id FROM memberships WHERE business_id = b.id AND role = 'owner' ORDER BY id LIMIT 1)
     WHERE b.id = ?`,
    userId, businessId
  );
}

// Wraps a handler with authentication + business context + permission check.
export function bizRoute(permission, handler) {
  return async (ctx) => {
    const user = requireUser(ctx);
    const raw = ctx.req.headers['x-business-id'];
    const businessId = Number(raw);
    if (!raw || !Number.isInteger(businessId) || businessId <= 0) {
      fail(400, 'BUSINESS_REQUIRED', 'Select a business first');
    }
    const row = getMembership(user.id, businessId);
    if (!row) fail(403, 'FORBIDDEN', 'You do not have access to this business');
    const perms = permissionsFor(row.role);
    if (permission && !perms.includes(permission)) {
      fail(403, 'FORBIDDEN', 'Your role does not allow this action', { permission });
    }
    ctx.biz = row;
    ctx.role = row.role;
    ctx.businessId = row.id;
    ctx.permissions = perms;
    ctx.can = (p) => can(row.role, p);
    ctx.plan = effectivePlan(row.id);
    return handler(ctx);
  };
}

/* ----------------------------- Auth routes ----------------------------- */

export function registerAuthRoutes(router) {
  router.post('/api/auth/register', async (ctx) => {
    rateLimit(`register:${ctx.ip}`, 20, 10 * 60 * 1000);
    const { body } = ctx;
    const name = text(body.name, 'name', { required: true, max: 80 });
    const email = text(body.email, 'email', { required: true, max: 254 }).toLowerCase();
    if (!isEmail(email)) fail(400, 'VALIDATION', 'Email address is not valid', { field: 'email' });
    validatePassword(body.password);
    const locale = ['en', 'fr'].includes(body.locale) ? body.locale : 'fr';
    if (q1(`SELECT id FROM users WHERE email = ?`, email)) {
      fail(409, 'EMAIL_TAKEN', 'An account already exists with this email');
    }
    const now = nowIso();
    const adminEmails = String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const isAdmin = adminEmails.includes(email) ? 1 : 0;
    const info = run(
      `INSERT INTO users (email, password_hash, name, locale, is_admin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      email, hashPassword(body.password), name, locale, isAdmin, now, now
    );
    createSession(info.lastId, ctx.req, ctx.res);
    const user = q1(`SELECT * FROM users WHERE id = ?`, info.lastId);
    ctx.json({ user: publicUser(user), businesses: businessesForUser(user.id) }, 201);
  });

  router.post('/api/auth/login', async (ctx) => {
    rateLimit(`login:${ctx.ip}`, 30, 10 * 60 * 1000);
    const email = String(ctx.body.email || '').trim().toLowerCase();
    const password = String(ctx.body.password || '');
    if (!email || !password) fail(400, 'VALIDATION', 'Email and password are required');
    const user = q1(`SELECT * FROM users WHERE email = ?`, email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    }
    createSession(user.id, ctx.req, ctx.res);
    ctx.json({ user: publicUser(user), businesses: businessesForUser(user.id) });
  });

  router.post('/api/auth/logout', async (ctx) => {
    const token = ctx.cookies[SESSION_COOKIE];
    if (token) run(`DELETE FROM sessions WHERE token = ?`, token);
    clearSessionCookie(ctx.res);
    ctx.json({ ok: true });
  });

  router.get('/api/auth/me', async (ctx) => {
    const user = requireUser(ctx);
    ctx.json({ user: publicUser(user), businesses: businessesForUser(user.id) });
  });

  router.post('/api/auth/forgot', async (ctx) => {
    rateLimit(`forgot:${ctx.ip}`, 15, 10 * 60 * 1000);
    const email = String(ctx.body.email || '').trim().toLowerCase();
    if (!isEmail(email)) fail(400, 'VALIDATION', 'Email address is not valid', { field: 'email' });
    const user = q1(`SELECT * FROM users WHERE email = ?`, email);
    const response = { ok: true };
    if (user) {
      const token = crypto.randomBytes(24).toString('hex');
      run(`INSERT INTO password_resets (token, user_id, created_at, expires_at, used) VALUES (?, ?, ?, ?, 0)`,
        token, user.id, nowIso(), new Date(Date.now() + 30 * 60 * 1000).toISOString());
      // Email delivery is not configured in this build. In non-production the token is returned
      // so the reset flow can be completed; in production it is written to the server log only.
      if (process.env.NODE_ENV !== 'production' || process.env.EXPOSE_RESET_TOKEN === '1') {
        response.resetToken = token;
      }
      console.log(`[auth] Password reset requested for ${email}. Token: ${token}`);
    }
    ctx.json(response);
  });

  router.post('/api/auth/reset', async (ctx) => {
    rateLimit(`reset:${ctx.ip}`, 15, 10 * 60 * 1000);
    const token = String(ctx.body.token || '');
    const row = q1(`SELECT * FROM password_resets WHERE token = ?`, token);
    if (!row || row.used || row.expires_at <= nowIso()) {
      fail(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired');
    }
    validatePassword(ctx.body.password);
    const now = nowIso();
    run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, hashPassword(ctx.body.password), now, row.user_id);
    run(`UPDATE password_resets SET used = 1 WHERE token = ?`, token);
    run(`DELETE FROM sessions WHERE user_id = ?`, row.user_id);
    ctx.json({ ok: true });
  });

  router.patch('/api/auth/profile', async (ctx) => {
    const user = requireUser(ctx);
    const name = ctx.body.name !== undefined ? text(ctx.body.name, 'name', { required: true, max: 80 }) : user.name;
    const locale = ctx.body.locale !== undefined ? (['en', 'fr'].includes(ctx.body.locale) ? ctx.body.locale : user.locale) : user.locale;
    let email = user.email;
    if (ctx.body.email !== undefined) {
      email = text(ctx.body.email, 'email', { required: true, max: 254 }).toLowerCase();
      if (!isEmail(email)) fail(400, 'VALIDATION', 'Email address is not valid', { field: 'email' });
      const other = q1(`SELECT id FROM users WHERE email = ? AND id != ?`, email, user.id);
      if (other) fail(409, 'EMAIL_TAKEN', 'An account already exists with this email');
    }
    run(`UPDATE users SET name = ?, email = ?, locale = ?, updated_at = ? WHERE id = ?`, name, email, locale, nowIso(), user.id);
    const fresh = q1(`SELECT * FROM users WHERE id = ?`, user.id);
    ctx.json({ user: publicUser(fresh) });
  });

  router.post('/api/auth/password', async (ctx) => {
    const user = requireUser(ctx);
    rateLimit(`pwchange:${user.id}`, 10, 10 * 60 * 1000);
    if (!verifyPassword(String(ctx.body.currentPassword || ''), user.password_hash)) {
      fail(400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }
    validatePassword(ctx.body.newPassword);
    run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, hashPassword(ctx.body.newPassword), nowIso(), user.id);
    // Revoke all other sessions, keep the current one.
    run(`DELETE FROM sessions WHERE user_id = ? AND token != ?`, user.id, ctx.sessionToken);
    ctx.json({ ok: true });
  });
}

// Removes expired sessions and password reset tokens (called on a timer).
export function purgeExpired() {
  const now = nowIso();
  run(`DELETE FROM sessions WHERE expires_at <= ?`, now);
  run(`DELETE FROM password_resets WHERE expires_at <= ?`, now);
}
