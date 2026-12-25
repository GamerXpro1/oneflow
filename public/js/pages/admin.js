// Platform admin console: overview, businesses, users, invoices and plan limits.
import { get, post } from '../api.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, spinner, errMessage, toast, confirmDialog, debounce, dateShort, badge, avatar, hbars, esc
} from '../ui.js';

const TABS = [
  ['overview', 'Overview', 'dashboard'],
  ['businesses', 'Businesses', 'stores'],
  ['users', 'Users', 'team'],
  ['invoices', 'Invoices', 'billing'],
  ['plans', 'Plans', 'star']
];
const LABEL = { overview: L('Overview', 'Vue d\'ensemble'), businesses: L('Businesses', 'Entreprises'), users: L('Users', 'Utilisateurs'), invoices: L('Invoices', 'Factures'), plans: L('Plans & limits', 'Forfaits et limites') };

export default async function renderAdmin(el, ctx) {
  const qs = new URLSearchParams(location.search);
  let tab = TABS.some((x) => x[0] === qs.get('tab')) ? qs.get('tab') : 'overview';

  mount(el, html`<div>
    ${pageHead(L('Admin console', 'Console admin'), L('Platform-wide monitoring: businesses, users, invoices and plan limits. Restricted to platform administrators.', 'Suivi de la plateforme : entreprises, utilisateurs, factures et limites des forfaits. Réservé aux administrateurs de la plateforme.'))}
    <div class="tabs" role="tablist">
      ${TABS.map(([id, , ic]) => html`<button type="button" class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${icon(ic, 15)} ${LABEL[id]}</button>`)}
    </div>
    <div id="adm-body">${spinner()}</div>
  </div>`);
  const body = el.querySelector('#adm-body');
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.getAttribute('data-tab');
    history.replaceState({}, '', '/app/admin' + (tab === 'overview' ? '' : '?tab=' + tab));
    el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  }));

  async function fail(err) {
    body.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`;
  }

  async function draw() {
    body.innerHTML = html`${spinner()}`.s;
    try {
      if (tab === 'overview') return await drawOverview();
      if (tab === 'businesses') return await drawBusinesses();
      if (tab === 'users') return await drawUsers();
      if (tab === 'invoices') return await drawInvoices();
      return await drawPlans();
    } catch (err) { fail(err); }
  }

  async function drawOverview() {
    const r = await get('/api/admin/overview');
    const c = r.counts;
    const card = (ico, tone, label, value, sub = '') => html`<div class="stat-card"><div class="stat-top"><span class="stat-label">${label}</span><span class="stat-ico ${tone}">${icon(ico, 17)}</span></div><div class="stat-value">${value}</div>${sub ? html`<div class="stat-sub"><span>${sub}</span></div>` : ''}</div>`;
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${card('stores', '', L('Businesses', 'Entreprises'), num(c.businesses))}
        ${card('team', 'info', L('Users', 'Utilisateurs'), num(c.users))}
        ${card('orders', 'purple', L('Orders (all time)', 'Commandes (total)'), num(c.orders), `${num(c.products)} ${L('products', 'produits')}`)}
        ${card('billing', 'accent', L('Collected (paid invoices)', 'Encaissé (factures payées)'), money(r.billing.collectedUsd, r.billing.currency), `${num(c.pendingInvoices)} ${L('invoice(s) awaiting payment', 'facture(s) en attente')}`)}
      </div>
      <div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Recent businesses', 'Entreprises récentes')}</div></div><button type="button" class="btn btn-ghost btn-sm" data-goto="businesses">${L('View all', 'Tout voir')} ${icon('chevronRight', 14)}</button></div>
          ${r.recentBusinesses.length === 0
            ? html`<div class="card-body muted small">${L('No business yet.', 'Aucune entreprise pour le moment.')}</div>`
            : html`<div class="table-wrap"><table class="table">
                <thead><tr><th>${L('Business', 'Entreprise')}</th><th>${L('Owner', 'Propriétaire')}</th><th>${L('Country', 'Pays')}</th><th>${L('Plan', 'Forfait')}</th><th class="num">${L('Products', 'Produits')}</th><th class="num">${L('Orders', 'Commandes')}</th><th>${L('Created', 'Créée')}</th></tr></thead>
                <tbody>${r.recentBusinesses.map((b) => html`<tr>
                  <td><strong>${b.name}</strong><span class="sub">${b.currency}</span></td><td>${b.owner_email || '—'}</td><td>${b.country}</td>
                  <td>${badge(t('plans', b.plan), b.plan === 'free' ? 'neutral' : 'brand')}</td><td class="num">${num(b.product_count)}</td><td class="num">${num(b.order_count)}</td>
                  <td class="nowrap">${dateShort(b.created_at)}</td>
                </tr>`)}</tbody></table></div>`}
        </div>
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Businesses by effective plan', 'Entreprises par forfait effectif')}</div><div class="card-sub">${L('Trials count as Professional', 'Les essais comptent comme Professional')}</div></div></div>
          <div class="card-body">${hbars(Object.entries(r.planCounts).map(([id, count]) => ({ label: t('plans', id), value: count })), { formatter: (v) => num(v) })}</div>
        </div>
      </div>
    </div>`.s;
    body.querySelector('[data-goto]')?.addEventListener('click', () => body.parentElement.querySelector('[data-tab="businesses"]')?.click());
  }

  async function drawBusinesses() {
    let search = '';
    body.innerHTML = html`<div class="card"><div class="card-body">
      <div class="filter-bar"><div class="input-wrap">${icon('search', 16)}<input id="ab-search" class="input" type="search" placeholder="${L('Search by business name or owner email…', 'Rechercher par nom d\'entreprise ou email du propriétaire…')}"></div></div>
      <div id="ab-table">${spinner()}</div>
    </div></div>`.s;
    const tableEl = body.querySelector('#ab-table');
    const load = async () => {
      try {
        const r = await get('/api/admin/businesses' + (search.trim() ? '?search=' + encodeURIComponent(search.trim()) : ''));
        if (!r.items.length) { tableEl.innerHTML = html`<div class="table-empty">${L('No business found.', 'Aucune entreprise trouvée.')}</div>`.s; return; }
        tableEl.innerHTML = html`<div class="table-wrap"><table class="table">
          <thead><tr><th>${L('Business', 'Entreprise')}</th><th>${L('Owner', 'Propriétaire')}</th><th>${L('Country', 'Pays')}</th><th>${L('Plan', 'Forfait')}</th><th class="num">${L('Members', 'Membres')}</th><th class="num">${L('Stores', 'Boutiques')}</th><th class="num">${L('Products', 'Produits')}</th><th class="num">${L('Orders', 'Commandes')}</th><th>${L('Created', 'Créée')}</th></tr></thead>
          <tbody>${r.items.map((b) => html`<tr>
            <td><strong>${b.name}</strong><span class="sub">#${b.id} · ${b.currency} · ${b.timezone}</span></td>
            <td>${b.owner_name || '—'}<span class="sub">${b.owner_email || ''}</span></td>
            <td>${b.country}</td>
            <td>${badge(t('plans', b.plan), b.plan === 'free' ? 'neutral' : 'brand')} ${b.plan_status === 'trialing' ? badge(L('Trial', 'Essai'), 'warning') : b.plan_status === 'cancelled' ? badge(L('Cancelled', 'Annulé'), 'danger') : ''}</td>
            <td class="num">${num(b.members)}</td><td class="num">${num(b.stores)}</td><td class="num">${num(b.products)}</td><td class="num">${num(b.orders)}</td>
            <td class="nowrap">${dateShort(b.created_at)}</td>
          </tr>`)}</tbody></table></div>`.s;
      } catch (err) { tableEl.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`; }
    };
    body.querySelector('#ab-search').addEventListener('input', debounce((ev) => { search = ev.target.value; load(); }, 250));
    await load();
  }

  async function drawUsers() {
    let search = '';
    body.innerHTML = html`<div class="card"><div class="card-body">
      <div class="filter-bar"><div class="input-wrap">${icon('search', 16)}<input id="au-search" class="input" type="search" placeholder="${L('Search by name or email…', 'Rechercher par nom ou email…')}"></div></div>
      <div id="au-table">${spinner()}</div>
    </div></div>`.s;
    const tableEl = body.querySelector('#au-table');
    const load = async () => {
      try {
        const r = await get('/api/admin/users' + (search.trim() ? '?search=' + encodeURIComponent(search.trim()) : ''));
        if (!r.items.length) { tableEl.innerHTML = html`<div class="table-empty">${L('No user found.', 'Aucun utilisateur trouvé.')}</div>`.s; return; }
        tableEl.innerHTML = html`<div class="table-wrap"><table class="table">
          <thead><tr><th>${L('User', 'Utilisateur')}</th><th>${L('Locale', 'Langue')}</th><th>${L('Role', 'Rôle plateforme')}</th><th class="num">${L('Businesses', 'Entreprises')}</th><th>${L('Registered', 'Inscription')}</th></tr></thead>
          <tbody>${r.items.map((u) => html`<tr>
            <td><div class="row gap-2">${avatar(u.name, 32)}<div><strong>${u.name}</strong><span class="sub">${u.email}</span></div></div></td>
            <td>${u.locale === 'fr' ? 'Français' : 'English'}</td>
            <td>${u.is_admin ? badge(L('Platform admin', 'Admin plateforme'), 'brand') : html`<span class="muted small">${L('Member', 'Membre')}</span>`}</td>
            <td class="num">${num(u.business_count)}</td><td class="nowrap">${dateShort(u.created_at)}</td>
          </tr>`)}</tbody></table></div>`.s;
      } catch (err) { tableEl.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`; }
    };
    body.querySelector('#au-search').addEventListener('input', debounce((ev) => { search = ev.target.value; load(); }, 250));
    await load();
  }

  async function drawInvoices() {
    const r = await get('/api/admin/invoices');
    const pending = r.items.filter((i) => i.status === 'pending').length;
    body.innerHTML = html`<div class="card">
      <div class="card-head bordered"><div><div class="card-title">${L('Invoices', 'Factures')}</div><div class="card-sub">${num(r.items.length)} ${L('invoice(s)', 'facture(s)')} · ${num(pending)} ${L('awaiting confirmation', 'en attente de confirmation')}</div></div></div>
      ${r.items.length === 0
        ? html`<div class="card-body muted small">${L('No invoice has been issued yet.', 'Aucune facture émise pour le moment.')}</div>`
        : html`<div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Invoice', 'Facture')}</th><th>${L('Business', 'Entreprise')}</th><th>${L('Plan', 'Forfait')}</th><th class="num">${L('Amount', 'Montant')}</th><th>${L('Provider', 'Prestataire')}</th><th>${L('Status', 'Statut')}</th><th>${L('Created', 'Créée')}</th><th class="actions">${L('Action', 'Action')}</th></tr></thead>
            <tbody>${r.items.map((i) => html`<tr>
              <td><strong>${i.number}</strong>${i.paid_at ? html`<span class="sub">${L('Paid', 'Payée')} ${dateShort(i.paid_at)}</span>` : ''}</td>
              <td>${i.business_name}<span class="sub">${i.owner_email || ''}</span></td>
              <td>${t('plans', i.plan)}<span class="sub">${i.billing_cycle === 'yearly' ? L('Yearly', 'Annuel') : L('Monthly', 'Mensuel')}</span></td>
              <td class="num"><strong>${money(i.amount, i.currency)}</strong></td>
              <td>${i.provider === 'paystack' ? 'Paystack' : i.provider === 'manual' ? L('Manual', 'Manuel') : i.provider}</td>
              <td>${badge(i.status === 'paid' ? L('Paid', 'Payée') : i.status === 'pending' ? L('Pending', 'En attente') : i.status, i.status === 'paid' ? 'success' : i.status === 'pending' ? 'warning' : 'neutral')}</td>
              <td class="nowrap">${dateShort(i.created_at)}</td>
              <td class="actions">${i.status === 'pending' ? html`<button type="button" class="btn btn-soft btn-sm" data-confirm-inv="${i.id}" data-number="${esc(i.number)}">${icon('check', 14)} ${L('Confirm payment', 'Confirmer le paiement')}</button>` : html`<span class="muted small">—</span>`}</td>
            </tr>`)}</tbody></table></div>`}
    </div>`.s;
    body.querySelectorAll('[data-confirm-inv]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: L('Confirm this payment?', 'Confirmer ce paiement ?'),
        message: L(`Confirm that the payment for invoice ${b.getAttribute('data-number')} has been received. The business plan activates immediately and the invoice is marked as paid.`, `Confirmez que le paiement de la facture ${b.getAttribute('data-number')} a bien été reçu. Le forfait de l'entreprise s'active immédiatement et la facture est marquée payée.`),
        confirmLabel: L('Confirm payment', 'Confirmer le paiement')
      });
      if (!ok) return;
      try { await post(`/api/admin/invoices/${b.getAttribute('data-confirm-inv')}/confirm`, {}); toast(L('Payment confirmed. Plan activated.', 'Paiement confirmé. Forfait activé.')); drawInvoices(); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
  }

  async function drawPlans() {
    const r = await get('/api/admin/plans');
    body.innerHTML = html`<div class="grid cols-2">
      ${r.plans.map((p) => html`<div class="card"><div class="card-head bordered"><div><div class="card-title">${t('plans', p.id)}</div><div class="card-sub">${money(p.prices.monthly / 100, 'USD')} / ${L('month', 'mois')} · ${money(p.prices.yearly / 100, 'USD')} / ${L('year', 'an')}</div></div>${badge(p.id, 'brand')}</div>
        <div class="card-body"><dl class="kv">
          <dt>${L('Active products', 'Produits actifs')}</dt><dd>${num(p.limits.products)}</dd>
          <dt>${L('Stores', 'Boutiques')}</dt><dd>${num(p.limits.stores)}</dd>
          <dt>${L('Team members', 'Membres de l\'équipe')}</dt><dd>${num(p.limits.members)}</dd>
          <dt>${L('Assistant messages / month', 'Messages assistant / mois')}</dt><dd>${num(p.limits.ai)}</dd>
        </dl>
        <div class="row gap-2 wrap mt-2">${(p.features || []).length ? p.features.map((f) => html`<span class="pill">${t('features', f)}</span>`) : html`<span class="muted small">${L('Core features only', 'Fonctions de base uniquement')}</span>`}</div>
        </div></div>`)}
    </div>`;
    void raw;
  }

  await draw();
}
