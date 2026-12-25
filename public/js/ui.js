// UI kit: safe HTML templating, icons, formatters, overlays, charts.
import { state, biz, currency } from './store.js';
import { L, t } from './i18n.js';

/* ----------------------------- Safe HTML ----------------------------- */

export class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s));
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function val(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += val(vals[i]) + strings[i + 1];
  return new Raw(out);
}
export function mount(el, fragment) {
  el.innerHTML = fragment instanceof Raw ? fragment.s : String(fragment ?? '');
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function on(root, event, selector, handler) {
  root.addEventListener(event, (ev) => {
    const target = ev.target.closest(selector);
    if (target && root.contains(target)) handler(ev, target);
  });
}

/* ----------------------------- Icons ----------------------------- */

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  pos: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/>',
  products: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  inventory: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 16l9 5 9-5"/>',
  orders: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-3-2-2 2-2-2-2 2-2-2-3 2V4a1 1 0 0 1 1-1z"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h4"/>',
  customers: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  suppliers: '<path d="M1 4h13v12H1z"/><path d="M14 8h4l4 4v4h-8"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="17.5" cy="18.5" r="2"/>',
  purchases: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><path d="M9 10h6"/><path d="M9 14h6"/><path d="M9 18h3"/>',
  finance: '<path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2"/><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H5a2 2 0 0 1-2-2z"/><circle cx="16" cy="14" r="1.2"/>',
  reports: '<path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="7" rx="1"/><rect x="12" y="7" width="3" height="11" rx="1"/><rect x="17" y="13" width="3" height="5" rx="1"/>',
  stores: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 20v-6h6v6"/>',
  team: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  assistant: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  billing: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  admin: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  x: '<path d="M18 6L6 18"/><path d="M6 6l12 12"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  menu: '<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.9 4.9l1.4 1.4"/><path d="M17.7 17.7l1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M4.9 19.1l1.4-1.4"/><path d="M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  arrowUp: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/>',
  arrowRight: '<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10"/><path d="M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
  filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z"/>',
  barcode: '<path d="M3 5v14"/><path d="M7 5v14"/><path d="M11 5v14"/><path d="M15 5v14"/><path d="M19 5v14"/><path d="M21.5 5v14"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 7l-10 6L2 7"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  message: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.4 8.4 0 0 1-3.9-.9L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>',
  sliders: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7L12 12l8.7-5"/><path d="M12 22V12"/>',
  trending: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  card: '<rect x="1" y="4" width="22" height="16" rx="2"/><path d="M1 10h22"/>',
  whatsapp: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.4 8.4 0 0 1-3.9-.9L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/><path d="M8.5 9.5c.8 2.4 2.6 4.2 5 5l1.2-1.4 1.8 1"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1L12 2z"/>',
  wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1H5"/><circle cx="17" cy="14" r="1.2"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M20 14v.01"/><path d="M20 17v4h-4"/><path d="M14 20h2"/>'
};

export function icon(name, size = 18, cls = '') {
  return raw(`<svg class="ico ${esc(cls)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`);
}

/* ----------------------------- Formatting ----------------------------- */

const zeroDecimal = ['XOF', 'XAF', 'RWF', 'UGX', 'BIF', 'GNF', 'KMF', 'XPF', 'DJF'];
const threeDecimal = ['TND', 'LYD'];
export function decimals(code) {
  const meta = state.meta?.currencies?.find((c) => c.code === code);
  if (meta) return meta.decimals;
  if (zeroDecimal.includes(code)) return 0;
  if (threeDecimal.includes(code)) return 3;
  return 2;
}
export function num(n, digits = null) {
  const v = Number(n || 0);
  const d = digits === null ? (Number.isInteger(v) ? 0 : 2) : digits;
  try { return new Intl.NumberFormat(state.lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v); } catch { return String(v); }
}
export function money(n, cur) {
  const code = cur || currency();
  const v = Number(n || 0);
  const d = decimals(code);
  try {
    return new Intl.NumberFormat(state.lang === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: code, minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  } catch {
    return `${num(v, d)} ${code}`;
  }
}
export function compactMoney(n, cur) {
  const v = Number(n || 0);
  const code = cur || currency();
  try {
    return new Intl.NumberFormat(state.lang === 'fr' ? 'fr-FR' : 'en-US', { style: 'currency', currency: code, notation: 'compact', maximumFractionDigits: 1 }).format(v);
  } catch { return money(v, code); }
}
export function pctText(v) {
  if (v === null || v === undefined) return '—';
  return `${v > 0 ? '+' : ''}${num(v, 1)}%`;
}
function tz() { return biz()?.timezone || undefined; }
function toDate(iso) { return iso instanceof Date ? iso : new Date(iso); }
export function dateLong(iso) {
  if (!iso) return '—';
  try { return new Intl.DateTimeFormat(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz() }).format(toDate(iso)); } catch { return String(iso).slice(0, 10); }
}
export function dateShort(iso) {
  if (!iso) return '—';
  try { return new Intl.DateTimeFormat(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: '2-digit', month: 'short', timeZone: tz() }).format(toDate(iso)); } catch { return String(iso).slice(0, 10); }
}
export function dateTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz() }).format(toDate(iso));
  } catch { return String(iso); }
}
export function timeAgo(iso) {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff)) return '';
  const mins = Math.round(diff / 60000);
  if (mins < 1) return L('just now', 'à l\'instant');
  if (mins < 60) return L(`${mins} min ago`, `il y a ${mins} min`);
  const hours = Math.round(mins / 60);
  if (hours < 24) return L(`${hours} h ago`, `il y a ${hours} h`);
  const days = Math.round(hours / 24);
  if (days < 30) return L(`${days} day(s) ago`, `il y a ${days} jour(s)`);
  return dateShort(iso);
}
// Short label for a chart bucket key produced by the server.
export function bucketLabel(key, granularity) {
  if (!key) return '';
  if (granularity === 'hour') return key.slice(-5);
  if (granularity === 'month') {
    const [y, m] = key.split('-').map(Number);
    try { return new Intl.DateTimeFormat(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))); } catch { return key; }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    const [y, m, d] = key.split('-').map(Number);
    try { return new Intl.DateTimeFormat(state.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))); } catch { return key; }
  }
  return key;
}

/* ----------------------------- Small components ----------------------------- */

export function badge(textValue, tone = 'neutral') {
  return html`<span class="badge tone-${tone}">${textValue}</span>`;
}
export function orderBadge(status) {
  const tone = { pending: 'warning', completed: 'success', cancelled: 'neutral', refunded: 'info' }[status] || 'neutral';
  return badge(t('orderStatus', status), tone);
}
export function paymentBadge(status) {
  const tone = { paid: 'success', partial: 'warning', unpaid: 'danger', refunded: 'info', cancelled: 'neutral' }[status] || 'neutral';
  return badge(t('paymentStatus', status), tone);
}
export function avatar(name, size = 36) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  return html`<span class="avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px">${initials}</span>`;
}
export function pageHead(title, subtitle, actions = '') {
  return html`<div class="page-head">
    <div><h1>${title}</h1>${subtitle ? html`<p class="page-sub">${subtitle}</p>` : ''}</div>
    ${actions ? html`<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}
const PERIOD_KEYS = ['today', 'yesterday', '7d', '30d', 'month', 'last_month', 'year'];
export function periodSelector() {
  return html`<label class="period-select">
    <span class="sr-only">${L('Period', 'Période')}</span>
    <select class="select select-sm" data-period>
      ${PERIOD_KEYS.map((k) => html`<option value="${k}" ${state.period === k ? raw('selected') : ''}>${t('periods', k)}</option>`)}
    </select>
  </label>`;
}
export function bindPeriod(root, onChange) {
  const sel = root.querySelector('[data-period]');
  if (sel) sel.addEventListener('change', () => { onChange(sel.value); });
}
export function spinner(label = '') {
  return html`<div class="loading-block"><span class="spinner"></span>${label ? html`<span>${label}</span>` : ''}</div>`;
}
export function emptyState(iconName, title, text = '', action = '') {
  return html`<div class="empty">
    <div class="empty-ico">${icon(iconName, 26)}</div>
    <h3>${title}</h3>
    ${text ? html`<p>${text}</p>` : ''}
    ${action ? html`<div class="empty-action">${action}</div>` : ''}
  </div>`;
}
export function errorBlock(err) {
  return html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div><strong>${L('Could not load this page', 'Impossible de charger cette page')}</strong><p>${errMessage(err)}</p></div></div></div>`;
}

/* ----------------------------- Errors ----------------------------- */

export function errMessage(err) {
  if (!err) return '';
  if (err.code && err.code !== 'ERROR' && err.code !== 'VALIDATION') {
    const msg = t('errors', err.code, err.details || {});
    if (msg !== err.code) return msg;
  }
  return err.message || L('Something went wrong. Please try again.', 'Une erreur est survenue. Veuillez réessayer.');
}

/* ----------------------------- Toasts & modals ----------------------------- */

export function toast(message, tone = 'success', ms = 4000) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast tone-${tone}`;
  el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  el.innerHTML = `<span class="toast-ico">${val(icon(tone === 'error' ? 'alert' : tone === 'info' ? 'info' : 'check', 18))}</span><span>${esc(message)}</span><button class="toast-x" aria-label="Close">${val(icon('x', 14))}</button>`;
  const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  el.querySelector('.toast-x').addEventListener('click', remove);
  root.appendChild(el);
  setTimeout(remove, tone === 'error' ? Math.max(ms, 6000) : ms);
}

let modalSeq = 0;
export function openModal({ title = '', content, size = 'md', onClose = null, footer = null, className = '' }) {
  const root = document.getElementById('modal-root');
  const id = `modal-${++modalSeq}`;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal-card modal-${esc(size)} ${esc(className)}" role="dialog" aria-modal="true" aria-labelledby="${id}">
    <div class="modal-head"><h2 id="${id}">${esc(title)}</h2><button class="btn btn-ghost btn-icon" data-modal-close aria-label="${esc(L('Close', 'Fermer'))}">${val(icon('x', 20))}</button></div>
    <div class="modal-body">${val(content)}</div>
    ${footer ? `<div class="modal-foot">${val(footer)}</div>` : ''}
  </div>`;
  root.appendChild(overlay);
  const prevFocus = document.activeElement;
  const close = () => {
    if (!overlay.isConnected) return;
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    if (onClose) onClose();
    if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch { /* ignore */ } }
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) close(); });
  overlay.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  requestAnimationFrame(() => {
    const first = overlay.querySelector('input:not([type=hidden]), select, textarea, button.btn-primary');
    if (first && !('ontouchstart' in window)) { try { first.focus(); } catch { /* ignore */ } }
  });
  return { el: overlay, body: overlay.querySelector('.modal-body'), foot: overlay.querySelector('.modal-foot'), close };
}

export function confirmDialog({ title, message, confirmLabel, cancelLabel, tone = 'primary' }) {
  return new Promise((resolve) => {
    let answered = false;
    const modal = openModal({
      title: title || L('Please confirm', 'Veuillez confirmer'),
      size: 'sm',
      content: html`<p class="confirm-text">${message}</p>`,
      footer: html`<button class="btn btn-secondary" data-cancel>${cancelLabel || L('Cancel', 'Annuler')}</button>
        <button class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" data-confirm>${confirmLabel || L('Confirm', 'Confirmer')}</button>`,
      onClose: () => { if (!answered) resolve(false); }
    });
    modal.el.querySelector('[data-cancel]').addEventListener('click', () => { answered = true; modal.close(); resolve(false); });
    modal.el.querySelector('[data-confirm]').addEventListener('click', () => { answered = true; modal.close(); resolve(true); });
  });
}

/* ----------------------------- Charts (pure SVG) ----------------------------- */

const PALETTE = ['#0c6b54', '#e4910f', '#2f7fb8', '#a34d8f', '#c0563a', '#5b8c3a', '#7a6bb5', '#b08a2e'];
export function paletteColor(i) { return PALETTE[i % PALETTE.length]; }

let chartSeq = 0;
export function lineChart(points, { height = 230, formatter = (v) => num(v) } = {}) {
  const data = (points || []).map((p) => ({ label: p.label, value: Number(p.value) || 0 }));
  if (data.length === 0) return html`<div class="chart-empty">${L('No data for this period.', 'Aucune donnée pour cette période.')}</div>`;
  const W = 760; const H = height; const padL = 10; const padR = 10; const padT = 18; const padB = 28;
  const vals = data.map((d) => d.value);
  let max = Math.max(...vals, 0); let min = Math.min(...vals, 0);
  if (max === min) { max = max === 0 ? 1 : max * 1.1; min = Math.min(0, min); }
  else { const span = max - min; max = max + span * 0.12; if (min < 0) min = min - span * 0.12; }
  const range = (max - min) || 1;
  const innerW = W - padL - padR; const innerH = H - padT - padB;
  const n = data.length;
  const xAt = (i) => (n === 1 ? padL + innerW / 2 : padL + (i * innerW) / (n - 1));
  const yAt = (v) => padT + innerH - ((v - min) / range) * innerH;
  const linePath = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(d.value).toFixed(1)}`).join(' ');
  const baseY = yAt(min);
  const areaPath = `${linePath} L${xAt(n - 1).toFixed(1)},${baseY.toFixed(1)} L${xAt(0).toFixed(1)},${baseY.toFixed(1)} Z`;
  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const y = padT + innerH * f;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="chart-grid"/>`;
  }).join('');
  const zeroLine = min < 0 ? `<line x1="${padL}" y1="${yAt(0).toFixed(1)}" x2="${W - padR}" y2="${yAt(0).toFixed(1)}" class="chart-zero"/>` : '';
  const maxLabels = 7;
  const step = Math.max(1, Math.ceil(n / maxLabels));
  const xLabels = data.map((d, i) => {
    if (!(i % step === 0 || i === n - 1)) return '';
    if (i === n - 1 && n > 1 && (n - 1) % step !== 0 && (n - 1) % step < step * 0.5) return '';
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    return `<text x="${xAt(i).toFixed(1)}" y="${H - 7}" text-anchor="${anchor}" class="chart-x">${esc(d.label)}</text>`;
  }).join('');
  const showDots = n <= 40;
  const dots = showDots ? data.map((d, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(d.value).toFixed(1)}" r="${n > 16 ? 2.2 : 3}" class="chart-dot"><title>${esc(d.label)}: ${esc(formatter(d.value))}</title></circle>`).join('') : '';
  const gid = `grad-${++chartSeq}`;
  const peak = Math.max(...vals);
  const peakIndex = vals.indexOf(peak);
  const tip = `<span class="chart-tip">${L('Peak', 'Pic')}: <strong>${esc(formatter(peak))}</strong> · ${esc(data[peakIndex]?.label || '')}</span>`;
  return html`<div class="chart-wrap">
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${L('Line chart', 'Graphique en courbe')}">
      <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="var(--brand)" stop-opacity=".28"/><stop offset="100%" stop-color="var(--brand)" stop-opacity="0"/></linearGradient></defs>
      ${raw(gridLines)}${raw(zeroLine)}
      <path d="${areaPath}" fill="url(#${gid})"/>
      <path d="${linePath}" class="chart-line"/>
      ${raw(dots)}
      ${raw(xLabels)}
    </svg>
    ${raw(tip)}
  </div>`;
}

export function columnChart(points, { height = 200, formatter = (v) => num(v), tone = 'brand' } = {}) {
  const data = (points || []).map((p) => ({ label: p.label, value: Math.max(0, Number(p.value) || 0) }));
  if (!data.length) return html`<div class="chart-empty">${L('No data for this period.', 'Aucune donnée pour cette période.')}</div>`;
  const max = Math.max(...data.map((d) => d.value), 1);
  return html`<div class="columns" style="--col-h:${height}px">
    ${data.map((d) => html`<div class="column" title="${d.label}: ${formatter(d.value)}">
      <div class="column-track"><div class="column-fill tone-${tone}" style="height:${Math.max(2, (d.value / max) * 100)}%"></div></div>
      <span class="column-label">${d.label}</span>
    </div>`)}
  </div>`;
}

export function donutChart(items, { size = 172, thickness = 24, formatter = (v) => num(v) } = {}) {
  const data = (items || []).filter((i) => Number(i.value) > 0).map((i, idx) => ({ ...i, value: Number(i.value), color: i.color || paletteColor(idx) }));
  const total = data.reduce((a, d) => a + d.value, 0);
  if (total <= 0) return html`<div class="chart-empty">${L('No data for this period.', 'Aucune donnée pour cette période.')}</div>`;
  const r = (size - thickness) / 2; const C = 2 * Math.PI * r; let offset = 0;
  const circles = data.map((d) => {
    const len = (d.value / total) * C;
    const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${d.color}" stroke-width="${thickness}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"><title>${esc(d.label)}: ${esc(formatter(d.value))}</title></circle>`;
    offset += len;
    return seg;
  }).join('');
  return html`<div class="donut-wrap">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${L('Donut chart', 'Graphique en anneau')}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${thickness}"/>
      ${raw(circles)}
    </svg>
    <div class="donut-legend">
      ${data.map((d) => html`<div class="legend-row"><span class="legend-dot" style="background:${d.color}"></span><span class="legend-label">${d.label}</span><span class="legend-val">${formatter(d.value)}</span></div>`)}
    </div>
  </div>`;
}

export function hbars(items, { formatter = (v) => num(v), tone = 'brand' } = {}) {
  const data = (items || []).map((i) => ({ ...i, value: Number(i.value) || 0 }));
  if (!data.length) return html`<div class="chart-empty">${L('No data for this period.', 'Aucune donnée pour cette période.')}</div>`;
  const max = Math.max(...data.map((d) => d.value), 1);
  return html`<div class="hbars">
    ${data.map((d) => html`<div class="hbar-row">
      <div class="hbar-top"><span class="hbar-label">${d.label}</span><span class="hbar-val">${formatter(d.value)}</span></div>
      <div class="hbar-track"><div class="hbar-fill tone-${d.tone || tone}" style="width:${Math.max(2, (d.value / max) * 100)}%"></div></div>
    </div>`)}
  </div>`;
}

/* ----------------------------- Misc ----------------------------- */

export function downloadCsvText(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readFileAsDataUrl(file, maxBytes = 1.5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error(L('No file selected', 'Aucun fichier sélectionné')));
    if (file.size > maxBytes) return reject(new Error(L('Image is too large (max 1.5 MB).', 'Image trop lourde (max 1,5 Mo).')));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(L('Could not read the file.', 'Impossible de lire le fichier.')));
    reader.readAsDataURL(file);
  });
}

export function debounce(fn, ms = 300) {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function planLimitText(plan, key) {
  const v = plan?.limits?.[key];
  if (v === undefined || v === null) return '—';
  return num(v);
}
