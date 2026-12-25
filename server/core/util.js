// Shared helpers: errors, money, dates/time zones, validation, CSV, rate limiting, numbering, activity log.
import { CURRENCIES } from './catalog.js';
import { q1, run, nowIso } from './db.js';

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function fail(status, code, message, details) {
  throw new HttpError(status, code, message, details);
}

/* ----------------------------- Money ----------------------------- */

const CURRENCY_MAP = new Map(CURRENCIES.map((c) => [c.code, c]));

export function currencyInfo(code) {
  return CURRENCY_MAP.get(code) || CURRENCY_MAP.get('USD');
}

export function currencyDecimals(code) {
  return currencyInfo(code).decimals;
}

export function toMinor(value, currency, field = 'amount') {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(n)) fail(400, 'INVALID_AMOUNT', `Invalid amount for ${field}`, { field });
  return Math.round(n * 10 ** currencyDecimals(currency));
}

export function toMajor(minor, currency) {
  const d = currencyDecimals(currency);
  return Number(((minor || 0) / 10 ** d).toFixed(d));
}

/* ----------------------------- Time zones ----------------------------- */

const dtfCache = new Map();
function formatter(tz) {
  let f = dtfCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      });
    } catch {
      f = formatter('UTC');
    }
    dtfCache.set(tz, f);
  }
  return f;
}

export function tzParts(iso, tz) {
  const date = iso instanceof Date ? iso : new Date(iso);
  const parts = formatter(tz).formatToParts(date);
  const o = {};
  for (const p of parts) if (p.type !== 'literal') o[p.type] = p.value;
  return o;
}

const pad = (n) => String(n).padStart(2, '0');

export function localDate(iso, tz) {
  const p = tzParts(iso, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function localHour(iso, tz) {
  return Number(tzParts(iso, tz).hour);
}

export function offsetMs(tz, date) {
  const p = tzParts(date, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// Returns the UTC ISO instant of local midnight for a YYYY-MM-DD date in a time zone.
export function zonedMidnightUtc(dateStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  const off1 = offsetMs(tz, new Date(base));
  let ts = base - off1;
  const off2 = offsetMs(tz, new Date(ts));
  if (off2 !== off1) ts = base - off2;
  return new Date(ts).toISOString();
}

export function isDateStr(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  const a = Date.parse(from + 'T00:00:00Z');
  const b = Date.parse(to + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
}

export function resolvePeriod(query, tz) {
  const today = localDate(nowIso(), tz);
  const preset = String(query.period || '30d');
  let from;
  let to = today;
  switch (preset) {
    case 'today': from = today; break;
    case 'yesterday': from = addDays(today, -1); to = from; break;
    case '7d': from = addDays(today, -6); break;
    case '30d': from = addDays(today, -29); break;
    case 'month': from = today.slice(0, 8) + '01'; break;
    case 'last_month': {
      const firstThis = today.slice(0, 8) + '01';
      to = addDays(firstThis, -1);
      from = to.slice(0, 8) + '01';
      break;
    }
    case 'year': from = today.slice(0, 4) + '-01-01'; break;
    case 'custom': {
      if (!isDateStr(query.from) || !isDateStr(query.to)) fail(400, 'INVALID_PERIOD', 'Invalid custom period');
      from = query.from;
      to = query.to;
      if (from > to) fail(400, 'INVALID_PERIOD', 'Start date must be before end date');
      if (daysBetween(from, to) > 731) fail(400, 'INVALID_PERIOD', 'Period is too long (max 2 years)');
      break;
    }
    default: from = addDays(today, -29);
  }
  const normalizedPreset = ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'year', 'custom'].includes(preset) ? preset : '30d';
  const span = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(span - 1));
  return {
    preset: normalizedPreset,
    from,
    to,
    startIso: zonedMidnightUtc(from, tz),
    endIso: zonedMidnightUtc(addDays(to, 1), tz),
    prevFrom,
    prevTo,
    prevStartIso: zonedMidnightUtc(prevFrom, tz),
    prevEndIso: zonedMidnightUtc(addDays(prevTo, 1), tz),
    span,
    today
  };
}

/* ----------------------------- Validation helpers ----------------------------- */

export function text(value, field, { required = false, min = 0, max = 200, trim = true } = {}) {
  let s = value === undefined || value === null ? '' : String(value);
  if (trim) s = s.trim();
  if (!s && required) fail(400, 'VALIDATION', `${field} is required`, { field });
  if (s && s.length < min) fail(400, 'VALIDATION', `${field} is too short`, { field });
  if (s.length > max) fail(400, 'VALIDATION', `${field} is too long`, { field });
  return s || null;
}

export function int(value, field, { required = false, min = null, max = null, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(400, 'VALIDATION', `${field} is required`, { field });
    return fallback;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) fail(400, 'VALIDATION', `${field} must be a whole number`, { field });
  if (min !== null && n < min) fail(400, 'VALIDATION', `${field} must be at least ${min}`, { field });
  if (max !== null && n > max) fail(400, 'VALIDATION', `${field} must be at most ${max}`, { field });
  return n;
}

export function num(value, field, { required = false, min = null, max = null, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) fail(400, 'VALIDATION', `${field} is required`, { field });
    return fallback;
  }
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(n)) fail(400, 'VALIDATION', `${field} must be a number`, { field });
  if (min !== null && n < min) fail(400, 'VALIDATION', `${field} must be at least ${min}`, { field });
  if (max !== null && n > max) fail(400, 'VALIDATION', `${field} must be at most ${max}`, { field });
  return n;
}

export function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  return value === true || value === 1 || value === '1' || value === 'true';
}

export function oneOf(value, allowed, field, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!allowed.includes(value)) fail(400, 'VALIDATION', `${field} is not valid`, { field });
  return value;
}

export function isEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
}

/* ----------------------------- CSV ----------------------------- */

export function toCsv(columns, rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Guard against spreadsheet formula injection in text values (plain numbers are safe).
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r;]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => esc(row[c.key])).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function parseCsv(textBody) {
  const raw = String(textBody || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',' || ch === ';') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else if (ch === '\r') { /* skip */ }
    else field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/* ----------------------------- Rate limiting ----------------------------- */

const buckets = new Map();

export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  if (b.count > max) {
    const retry = Math.ceil((b.resetAt - now) / 1000);
    throw new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Try again later.', { retryAfter: retry });
  }
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
}

export function resetRateLimits() {
  buckets.clear();
}

/* ----------------------------- Numbering & activity ----------------------------- */

export function nextNumber(businessId, name, prefix, width = 6) {
  run(
    `INSERT INTO counters (business_id, name, value) VALUES (?, ?, 0)
     ON CONFLICT (business_id, name) DO NOTHING`,
    businessId, name
  );
  run(`UPDATE counters SET value = value + 1 WHERE business_id = ? AND name = ?`, businessId, name);
  const row = q1(`SELECT value FROM counters WHERE business_id = ? AND name = ?`, businessId, name);
  return `${prefix}${String(row.value).padStart(width, '0')}`;
}

export function activity(businessId, userId, type, summary, meta = null) {
  try {
    run(
      `INSERT INTO activity_log (business_id, user_id, type, summary, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      businessId, userId || null, type, summary, meta ? JSON.stringify(meta) : null, nowIso()
    );
  } catch { /* logging must never break a request */ }
}

export function parseJson(value, fallback = null) {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
