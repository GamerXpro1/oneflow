// 1Flow SPA entry: boot, router, app shell.
import { get, post, setBusinessId, onUnauthorized } from './api.js';
import { state, saveTheme, can, biz, planInfo, isAdmin } from './store.js';
import { L, t, toggleLang } from './i18n.js';
import { html, raw, mount, icon, $, $$, avatar, spinner, errMessage, openModal, toast } from './ui.js';
import * as marketing from './pages/marketing.js';
import * as authPages from './pages/auth.js';
import * as onboarding from './pages/onboarding.js';
import dashboardPage from './pages/dashboard.js';
import posPage from './pages/pos.js';
import productsPage from './pages/products.js';
import inventoryPage from './pages/inventory.js';
import ordersPage from './pages/orders.js';
import customersPage from './pages/customers.js';
import suppliersPage from './pages/suppliers.js';
import purchasesPage from './pages/purchases.js';
import financePage from './pages/finance.js';
import reportsPage from './pages/reports.js';
import storesPage from './pages/stores.js';
import teamPage from './pages/team.js';
import assistantPage from './pages/assistant.js';
import settingsPage from './pages/settings.js';
import billingPage from './pages/billing.js';
import adminPage from './pages/admin.js';
import profilePage from './pages/profile.js';

const root = document.getElementById('root');

const SECTIONS = {
  dashboard: { title: () => L('Dashboard', 'Tableau de bord'), perm: 'dashboard.view', render: dashboardPage },
  pos: { title: () => L('Point of Sale', 'Caisse'), perm: 'pos.sell', render: posPage },
  orders: { title: () => L('Orders', 'Commandes'), perm: 'orders.view', render: ordersPage },
  customers: { title: () => L('Customers', 'Clients'), perm: 'customers.view', render: customersPage },
  products: { title: () => L('Products', 'Produits'), perm: 'products.view', render: productsPage },
  inventory: { title: () => L('Inventory', 'Stock'), perm: 'inventory.view', render: inventoryPage },
  purchases: { title: () => L('Purchases', 'Achats'), perm: 'purchases.view', render: purchasesPage },
  suppliers: { title: () => L('Suppliers', 'Fournisseurs'), perm: 'suppliers.view', render: suppliersPage },
  finance: { title: () => L('Finance', 'Finance'), perm: 'finance.view', render: financePage },
  reports: { title: () => L('Reports', 'Rapports'), perm: 'reports.view', render: reportsPage },
  stores: { title: () => L('Stores', 'Boutiques'), perm: 'stores.view', render: storesPage },
  team: { title: () => L('Team & access', 'Équipe et accès'), perm: 'team.view', render: teamPage },
  assistant: { title: () => L('AI Assistant', 'Assistant IA'), perm: 'ai.use', render: assistantPage },
  settings: { title: () => L('Settings', 'Paramètres'), perm: 'settings.view', render: settingsPage },
  billing: { title: () => L('Plan & billing', 'Forfait et facturation'), perm: 'billing.manage', render: billingPage },
  admin: { title: () => L('Admin console', 'Console admin'), adminOnly: true, render: adminPage },
  profile: { title: () => L('My profile', 'Mon profil'), render: profilePage }
};

function readBizId() {
  try { return Number(localStorage.getItem('bf_biz') || 0) || null; } catch { return null; }
}
function writeBizId(id) {
  try { if (id) localStorage.setItem('bf_biz', String(id)); else localStorage.removeItem('bf_biz'); } catch { /* ignore */ }
}
state.currentBusinessId = readBizId();

function pickBusiness() {
  const list = state.businesses || [];
  let found = list.find((b) => b.id === state.currentBusinessId);
  if (!found) found = list[0] || null;
  state.currentBusinessId = found ? found.id : null;
  setBusinessId(state.currentBusinessId);
  writeBizId(state.currentBusinessId);
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
}
function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  saveTheme(state.theme);
  applyTheme();
}

/* ----------------------------- Router ----------------------------- */

function parseRoute(path) {
  const segs = path.split('/').filter(Boolean);
  if (segs.length === 0) return { name: 'landing' };
  if (segs[0] === 'features' && segs.length === 1) return { name: 'features' };
  if (segs[0] === 'pricing' && segs.length === 1) return { name: 'pricing' };
  if (segs[0] === 'login' && segs.length === 1) return { name: 'login' };
  if (segs[0] === 'register' && segs.length === 1) return { name: 'register' };
  if (segs[0] === 'forgot' && segs.length === 1) return { name: 'forgot' };
  if (segs[0] === 'reset' && segs.length === 1) return { name: 'reset' };
  if (segs[0] === 'app') {
    if (segs[1] === 'onboarding') return { name: 'onboarding' };
    return { name: 'app', section: segs[1] || 'dashboard', id: segs[2] || null };
  }
  return { name: 'notfound' };
}

export function navigate(path, { replace = false } = {}) {
  const current = location.pathname + location.search;
  if (path === current) { renderRoute(); return; }
  if (replace) history.replaceState({}, '', path);
  else history.pushState({}, '', path);
  renderRoute();
}
window.buffyNavigate = navigate;
window.buffyToggleLang = () => { toggleLang(); renderRoute(); };

function scrollTop() { try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); } }

async function renderRoute() {
  const parsed = parseRoute(location.pathname);
  state.route = parsed;
  document.body.classList.remove('nav-open');
  if (typeof state.pageCleanup === 'function') { try { state.pageCleanup(); } catch { /* ignore */ } state.pageCleanup = null; }

  if (parsed.name === 'landing' || parsed.name === 'features' || parsed.name === 'pricing') {
    mount(root, marketing.render(parsed.name));
    marketing.bind(root, navigate);
    window.scrollTo(0, 0);
    return;
  }
  if (['login', 'register', 'forgot', 'reset'].includes(parsed.name)) {
    if (state.user && ['login', 'register'].includes(parsed.name)) {
      navigate(state.currentBusinessId ? '/app/dashboard' : '/app/onboarding', { replace: true });
      return;
    }
    authPages.render(root, parsed.name, { navigate });
    window.scrollTo(0, 0);
    return;
  }
  if (parsed.name === 'notfound') {
    mount(root, marketing.renderNotFound(navigate));
    window.scrollTo(0, 0);
    return;
  }
  if (parsed.name === 'onboarding') {
    if (!state.user) { navigate('/login?next=/app/onboarding', { replace: true }); return; }
    onboarding.render(root, { navigate });
    window.scrollTo(0, 0);
    return;
  }
  if (parsed.name === 'app') {
    if (!state.user) {
      navigate('/login?next=' + encodeURIComponent(location.pathname), { replace: true });
      return;
    }
    await renderApp(parsed, 0);
  }
}

async function loadOverview() {
  const data = await get('/api/biz/overview');
  state.current = data;
}

async function renderApp(parsed, attempt) {
  if (!state.currentBusinessId || !(state.businesses || []).some((b) => b.id === state.currentBusinessId)) {
    pickBusiness();
    if (!state.currentBusinessId) { navigate('/app/onboarding', { replace: true }); return; }
  }
  if (!state.current) mount(root, html`<div class="boot-screen"><span class="spinner"></span><p>${L('Loading your workspace…', 'Chargement de votre espace…')}</p></div>`);
  try {
    await loadOverview();
  } catch (err) {
    if ([400, 403, 404].includes(err.status) && attempt === 0) {
      try {
        const me = await get('/api/auth/me');
        state.user = me.user; state.businesses = me.businesses || [];
        pickBusiness();
        if (!state.currentBusinessId) { navigate('/app/onboarding', { replace: true }); return; }
        return renderApp(parsed, 1);
      } catch { /* fall through */ }
    }
    mount(root, html`<div class="not-found"><b>!</b><h2>${L('Could not open your workspace', 'Impossible d\'ouvrir votre espace')}</h2><p class="muted">${errMessage(err)}</p><a class="btn btn-primary" href="/app/dashboard">${L('Try again', 'Réessayer')}</a></div>`);
    return;
  }
  const sectionName = SECTIONS[parsed.section] ? parsed.section : 'dashboard';
  const section = SECTIONS[sectionName];
  const actual = { ...parsed, section: sectionName };
  mount(root, shell(actual, section));
  bindShell();
  const pageEl = $('#page');
  document.title = `${section.title()} · ${biz().name} — 1Flow`;
  if (section.adminOnly && !isAdmin()) { mount(pageEl, forbidden(section)); return; }
  if (section.perm && !can(section.perm)) { mount(pageEl, forbidden(section)); return; }
  try {
    await section.render(pageEl, { ...actual, navigate, reload: () => renderRoute() });
  } catch (err) {
    if (err && err.status === 403) {
      mount(pageEl, html`<div class="card feature-lock"><div class="empty-ico">${icon('lock', 26)}</div><h3>${L('Access restricted', 'Accès restreint')}</h3><p class="muted">${errMessage(err)}</p></div>`);
    } else {
      console.error(err);
      mount(pageEl, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div><strong>${L('Something went wrong', 'Une erreur est survenue')}</strong><p>${errMessage(err)}</p></div></div><button class="btn btn-secondary" data-go="/app/${sectionName}">${L('Reload', 'Recharger')}</button></div>`);
    }
  }
}

function forbidden(section) {
  return html`<div class="card feature-lock">
    <div class="empty-ico">${icon('lock', 26)}</div>
    <h3>${L('Access restricted', 'Accès restreint')}</h3>
    <p class="muted">${L('Your role does not allow access to this section. Contact the business owner if you need it.', 'Votre rôle ne donne pas accès à cette section. Contactez le propriétaire si vous en avez besoin.')}</p>
    <div class="mt-2"><a class="btn btn-secondary" href="/app/dashboard">${L('Back to dashboard', 'Retour au tableau de bord')}</a></div>
  </div>`;
}

/* ----------------------------- Shell ----------------------------- */

function planPill() {
  const p = planInfo();
  if (!p) return '';
  const cls = p.trial ? 'plan-pill trial' : 'plan-pill';
  const label = p.trial ? `${L('Trial', 'Essai')} · ${p.name}` : p.name;
  const inner = `${icon(p.trial ? 'clock' : 'star', 14)}<span class="plan-pill-text">${label}</span>`;
  return can('billing.manage')
    ? html`<a class="${cls}" href="/app/billing" title="${L('Plan & billing', 'Forfait et facturation')}">${raw(inner)}</a>`
    : html`<span class="${cls}">${raw(inner)}</span>`;
}

function navGroups() {
  const groups = [
    { label: L('Overview', 'Vue d\'ensemble'), items: [
      { sec: 'dashboard', label: L('Dashboard', 'Tableau de bord'), ico: 'dashboard', perm: 'dashboard.view' },
      { sec: 'pos', label: L('Point of Sale', 'Caisse'), ico: 'pos', perm: 'pos.sell' },
      { sec: 'orders', label: L('Orders', 'Commandes'), ico: 'orders', perm: 'orders.view' },
      { sec: 'customers', label: L('Customers', 'Clients'), ico: 'customers', perm: 'customers.view' }
    ] },
    { label: L('Catalogue', 'Catalogue'), items: [
      { sec: 'products', label: L('Products', 'Produits'), ico: 'products', perm: 'products.view' },
      { sec: 'inventory', label: L('Inventory', 'Stock'), ico: 'inventory', perm: 'inventory.view' },
      { sec: 'purchases', label: L('Purchases', 'Achats'), ico: 'purchases', perm: 'purchases.view' },
      { sec: 'suppliers', label: L('Suppliers', 'Fournisseurs'), ico: 'suppliers', perm: 'suppliers.view' }
    ] },
    { label: L('Finance', 'Finance'), items: [
      { sec: 'finance', label: L('Finance', 'Finance'), ico: 'finance', perm: 'finance.view' },
      { sec: 'reports', label: L('Reports', 'Rapports'), ico: 'reports', perm: 'reports.view' }
    ] },
    { label: L('Business', 'Entreprise'), items: [
      { sec: 'stores', label: L('Stores', 'Boutiques'), ico: 'stores', perm: 'stores.view' },
      { sec: 'team', label: L('Team & access', 'Équipe et accès'), ico: 'team', perm: 'team.view' },
      { sec: 'assistant', label: L('AI Assistant', 'Assistant IA'), ico: 'assistant', perm: 'ai.use' }
    ] },
    { label: L('Account', 'Compte'), items: [
      { sec: 'settings', label: L('Settings', 'Paramètres'), ico: 'settings', perm: 'settings.view' },
      ...(can('billing.manage') ? [{ sec: 'billing', label: L('Plan & billing', 'Forfait et facturation'), ico: 'billing', perm: 'billing.manage' }] : []),
      ...(isAdmin() ? [{ sec: 'admin', label: L('Admin console', 'Console admin'), ico: 'admin' }] : [])
    ] }
  ];
  return groups.map((g) => {
    const items = g.items.filter((it) => (!it.perm || can(it.perm)) || (it.sec === 'admin' && isAdmin()));
    if (!items.length) return '';
    return html`<div class="sb-group">
      <div class="sb-label">${g.label}</div>
      ${items.map((it) => html`<a class="sb-link ${state.route.section === it.sec ? 'active' : ''}" href="/app/${it.sec}">${icon(it.ico, 18)}<span>${it.label}</span></a>`)}
    </div>`;
  });
}

function shell(parsed, section) {
  const c = state.current;
  const user = state.user;
  return html`<div class="app">
    <aside class="sidebar" id="sidebar" aria-label="${L('Main navigation', 'Navigation principale')}">
      <div class="sb-head">
        <a class="sb-logo" href="/app/dashboard">
          <span class="logo-mark"><svg viewBox="0 0 48 48" width="22" height="22"><path d="M22.5 17.2l6.2-4.2h3v21.5h-5V21.6l-4.2 2.6z" fill="#fff"/><circle cx="37" cy="11" r="4.5" fill="#e4910f"/></svg></span>
          1Flow
        </a>
        <div class="sb-biz">
          <select data-biz-switch aria-label="${L('Switch business', 'Changer d\'entreprise')}">
            ${state.businesses.map((b) => html`<option value="${b.id}" ${b.id === state.currentBusinessId ? raw('selected') : ''}>${b.name}</option>`)}
          </select>
        </div>
      </div>
      <nav class="sb-nav">${navGroups()}</nav>
      <div class="sb-foot">
        <a class="sb-user" href="/app/profile" title="${L('My profile', 'Mon profil')}">
          ${avatar(user.name, 34)}
          <span class="grow"><b>${user.name}</b><span>${t('roles', c.role)}</span></span>
        </a>
        <div class="sb-tools">
          <button type="button" id="btn-lang" title="${L('Switch language', 'Changer de langue')}">${icon('globe', 14)} ${state.lang === 'fr' ? 'FR' : 'EN'}</button>
          <button type="button" id="btn-theme" title="${L('Switch theme', 'Changer de thème')}">
            <span class="only-light">${icon('moon', 14)}</span><span class="only-dark">${icon('sun', 14)}</span>
            <span class="only-light-label">${L('Dark', 'Sombre')}</span>
          </button>
          <button type="button" id="btn-logout" title="${L('Sign out', 'Déconnexion')}">${icon('logout', 15)}</button>
        </div>
      </div>
    </aside>
    <div class="sidebar-scrim" data-close-nav></div>
    <div class="app-main">
      <header class="topbar">
        <button class="menu-btn" data-open-nav aria-label="${L('Open menu', 'Ouvrir le menu')}">${icon('menu', 20)}</button>
        <span class="topbar-title">${section.title()}</span>
        <div class="topbar-right">
          ${planPill()}
          ${can('pos.sell') ? html`<a class="btn btn-primary btn-sm" href="/app/pos">${icon('plus', 15)}<span class="hide-mobile">${L('New sale', 'Nouvelle vente')}</span></a>` : ''}
        </div>
      </header>
      <main class="content"><div class="page" id="page">${spinner(L('Loading…', 'Chargement…'))}</div></main>
    </div>
  </div>`;
}

async function doLogout() {
  try { await post('/api/auth/logout'); } catch { /* ignore */ }
  state.user = null; state.current = null; state.businesses = []; state.currentBusinessId = null;
  setBusinessId(null); writeBizId(null);
  toast(L('Signed out. See you soon!', 'Vous êtes déconnecté. À bientôt !'), 'success');
  navigate('/');
}

function bindShell() {
  const sel = $('#sidebar select[data-biz-switch]');
  if (sel) {
    sel.addEventListener('change', () => {
      state.currentBusinessId = Number(sel.value);
      setBusinessId(state.currentBusinessId);
      writeBizId(state.currentBusinessId);
      state.current = null;
      navigate('/app/dashboard');
    });
  }
  $$('[data-open-nav]').forEach((b) => b.addEventListener('click', () => document.body.classList.add('nav-open')));
  $$('[data-close-nav]').forEach((b) => b.addEventListener('click', () => document.body.classList.remove('nav-open')));
  const themeBtn = $('#btn-theme');
  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
  const langBtn = $('#btn-lang');
  if (langBtn) langBtn.addEventListener('click', () => { toggleLang(); renderRoute(); });
  const logoutBtn = $('#btn-logout');
  if (logoutBtn) logoutBtn.addEventListener('click', doLogout);
}

/* ----------------------------- Global listeners ----------------------------- */

document.addEventListener('click', (ev) => {
  const go = ev.target.closest('[data-go]');
  if (go) { ev.preventDefault(); navigate(go.getAttribute('data-go')); return; }
  const a = ev.target.closest('a');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href || a.target === '_blank' || a.hasAttribute('download') || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  if (href.startsWith('/') && !href.startsWith('//')) {
    ev.preventDefault();
    navigate(href);
  }
});

onUnauthorized(() => {
  state.user = null; state.current = null; state.businesses = []; state.currentBusinessId = null;
  setBusinessId(null); writeBizId(null);
  if (location.pathname.startsWith('/app')) {
    navigate('/login?next=' + encodeURIComponent(location.pathname), { replace: true });
  }
});
window.addEventListener('popstate', () => renderRoute());

/* ----------------------------- Boot ----------------------------- */

async function boot() {
  applyTheme();
  document.documentElement.lang = state.lang;
  try {
    state.meta = await get('/api/meta');
  } catch (err) {
    mount(root, html`<div class="not-found"><b>!</b><h2>1Flow is not reachable</h2><p class="muted">${errMessage(err)}</p><p class="muted">Check that the 1Flow server is running, then reload this page.</p></div>`);
    return;
  }
  try {
    const me = await get('/api/auth/me');
    state.user = me.user;
    state.businesses = me.businesses || [];
  } catch { state.user = null; state.businesses = []; }
  pickBusiness();
  await renderRoute();
}

boot();

// Expose helpers used by a few inline handlers created by pages.
export { renderRoute };
