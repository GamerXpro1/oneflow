// Suppliers: profiles, purchase history, balances and payments.
import { get, post, patch, del } from '../api.js';
import { can, biz } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, emptyState, errMessage, toast, openModal, confirmDialog, spinner,
  debounce, dateShort, badge, esc
} from '../ui.js';

export default async function renderSuppliers(el, ctx) {
  if (ctx.id) return renderDetail(el, ctx);
  return renderList(el, ctx);
}

const purchaseTone = (s) => ({ ordered: 'warning', received: 'success', cancelled: 'neutral' }[s] || 'neutral');

async function renderList(el, ctx) {
  mount(el, spinner(L('Loading suppliers…', 'Chargement des fournisseurs…')));
  const f = { search: '' };
  const cur = biz().currency;

  mount(el, html`<div>
    ${pageHead(L('Suppliers', 'Fournisseurs'), L('Your suppliers, purchase orders and what you still owe them.', 'Vos fournisseurs, bons d\'achat et sommes encore dues.'), html`
      ${can('purchases.view') ? html`<a class="btn btn-secondary" href="/app/purchases">${icon('purchases', 16)} ${L('Purchases', 'Achats')}</a>` : ''}
      ${can('suppliers.manage') ? html`<button type="button" class="btn btn-primary" id="btn-new-supplier">${icon('plus', 16)} ${L('New supplier', 'Nouveau fournisseur')}</button>` : ''}
    `)}
    <div class="card"><div class="card-body">
      <div class="filter-bar">
        <div class="input-wrap">${icon('search', 16)}<input id="s-search" class="input" type="search" placeholder="${L('Search by name, phone or email…', 'Rechercher par nom, téléphone ou email…')}"></div>
      </div>
      <div id="s-summary" class="muted small mb-2"></div>
      <div id="s-table">${spinner()}</div>
    </div></div>
  </div>`);

  const tableBox = el.querySelector('#s-table');
  const summaryEl = el.querySelector('#s-summary');

  async function refresh() {
    const qs = new URLSearchParams();
    if (f.search.trim()) qs.set('search', f.search.trim());
    try {
      const res = await get('/api/biz/suppliers?' + qs.toString());
      const owed = res.items.reduce((a, s) => a + s.balance, 0);
      summaryEl.innerHTML = html`${L(`${num(res.total)} supplier(s)`, `${num(res.total)} fournisseur(s)`)} · ${L('total owed', 'total dû')} : <strong>${money(owed, cur)}</strong>`.s;
      draw(res);
    } catch (err) {
      tableBox.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`;
    }
  }

  function draw(res) {
    if (!res.items.length) {
      tableBox.innerHTML = html`${emptyState('suppliers',
        f.search ? L('No supplier matches your search', 'Aucun fournisseur ne correspond à votre recherche') : L('No suppliers yet', 'Aucun fournisseur pour le moment'),
        L('Add suppliers to record purchase orders, receive stock and track what you owe.', 'Ajoutez des fournisseurs pour enregistrer des commandes d\'achat, réceptionner le stock et suivre vos dettes.'),
        can('suppliers.manage') && !f.search ? html`<button type="button" class="btn btn-primary" id="empty-new">${icon('plus', 16)} ${L('Add a supplier', 'Ajouter un fournisseur')}</button>` : ''
      )}`.s;
      tableBox.querySelector('#empty-new')?.addEventListener('click', () => openSupplierModal(null, ctx));
      return;
    }
    tableBox.innerHTML = html`<div class="table-wrap"><table class="table">
      <thead><tr><th>${L('Supplier', 'Fournisseur')}</th><th>${L('Contact', 'Contact')}</th><th>${L('Phone', 'Téléphone')}</th><th class="num">${L('Purchases', 'Achats')}</th><th class="num">${L('Total purchased', 'Total acheté')}</th><th class="num">${L('Balance owed', 'Solde à payer')}</th><th class="actions">${L('Actions', 'Actions')}</th></tr></thead>
      <tbody>${res.items.map((s) => html`<tr class="clickable" data-view="${s.id}">
        <td><strong>${s.name}</strong>${s.email ? html`<span class="sub">${s.email}</span>` : ''}</td>
        <td>${s.contact_name || html`<span class="muted">—</span>`}</td>
        <td>${s.phone || html`<span class="muted">—</span>`}</td>
        <td class="num">${num(s.purchase_count)}</td>
        <td class="num">${money(s.total_purchases, cur)}</td>
        <td class="num">${s.balance > 0 ? html`<span class="badge tone-warning">${money(s.balance, cur)}</span>` : html`<span class="badge tone-success">${L('Settled', 'Réglé')}</span>`}</td>
        <td class="actions" data-noclick>
          ${can('suppliers.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-edit="${s.id}" title="${L('Edit', 'Modifier')}">${icon('edit', 15)}</button>` : ''}
          ${can('suppliers.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-del="${s.id}" data-name="${esc(s.name)}" title="${L('Delete', 'Supprimer')}">${icon('trash', 15)}</button>` : ''}
        </td>
      </tr>`)}</tbody></table></div>
      <div class="muted small mt-2">${L(`${num(res.total)} supplier(s)`, `${num(res.total)} fournisseur(s)`)}</div>`.s;

    tableBox.querySelectorAll('tr[data-view]').forEach((tr) => tr.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-noclick]')) return;
      ctx.navigate('/app/suppliers/' + tr.getAttribute('data-view'));
    }));
    tableBox.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
      try { const d = await get('/api/biz/suppliers/' + b.getAttribute('data-edit')); openSupplierModal(d.supplier, ctx); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
    tableBox.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: L('Delete this supplier?', 'Supprimer ce fournisseur ?'),
        message: L(`${b.getAttribute('data-name')} will be removed from your supplier list. Purchase history is kept. This cannot be undone.`, `${b.getAttribute('data-name')} sera retiré de votre liste de fournisseurs. L'historique des achats est conservé. Action irréversible.`),
        confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
      });
      if (!ok) return;
      try { await del('/api/biz/suppliers/' + b.getAttribute('data-del')); toast(L('Supplier deleted.', 'Fournisseur supprimé.')); refresh(); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
  }

  el.querySelector('#s-search').addEventListener('input', debounce((ev) => { f.search = ev.target.value; refresh(); }, 250));
  el.querySelector('#btn-new-supplier')?.addEventListener('click', () => openSupplierModal(null, ctx));
  await refresh();
  // Reached with ?new=1 (e.g. "Add a supplier" from a purchase order).
  if (new URLSearchParams(location.search).get('new') === '1' && can('suppliers.manage')) {
    history.replaceState({}, '', '/app/suppliers');
    openSupplierModal(null, ctx);
  }
}

function openSupplierModal(supplier, ctx) {
  const editing = !!supplier;
  const s = supplier || {};
  const modal = openModal({
    title: editing ? L('Edit supplier', 'Modifier le fournisseur') : L('New supplier', 'Nouveau fournisseur'),
    size: 'md',
    content: html`<form id="sup-form" novalidate>
      <div data-s-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label for="sf-name">${L('Supplier / company name', 'Nom du fournisseur / société')}<span class="req">*</span></label>
          <input class="input" id="sf-name" name="name" maxlength="120" required value="${s.name || ''}"></div>
        <div class="field"><label for="sf-contact">${L('Contact person', 'Personne de contact')}</label>
          <input class="input" id="sf-contact" name="contact_name" maxlength="120" value="${s.contact_name || ''}"></div>
        <div class="field"><label for="sf-phone">${L('Phone', 'Téléphone')}</label>
          <input class="input" id="sf-phone" name="phone" maxlength="40" value="${s.phone || ''}"></div>
        <div class="field"><label for="sf-email">${L('Email', 'Email')}</label>
          <input class="input" id="sf-email" name="email" type="email" maxlength="254" value="${s.email || ''}"></div>
        <div class="field span-2"><label for="sf-address">${L('Address', 'Adresse')}</label>
          <input class="input" id="sf-address" name="address" maxlength="300" value="${s.address || ''}"></div>
        <div class="field span-2"><label for="sf-notes">${L('Notes', 'Notes')}</label>
          <textarea class="textarea" id="sf-notes" name="notes" maxlength="1000" placeholder="${L('Delivery days, payment terms, minimum order…', 'Jours de livraison, conditions de paiement, commande minimum…')}">${s.notes || ''}</textarea></div>
      </div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="sf-save">${editing ? L('Save changes', 'Enregistrer') : L('Add supplier', 'Ajouter le fournisseur')}</button>`
  });
  const form = modal.el.querySelector('#sup-form');
  const errBox = modal.el.querySelector('[data-s-err]');
  modal.el.querySelector('#sf-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const name = form.elements.name.value.trim();
    if (!name) { form.elements.name.focus(); return show(L('Enter the supplier name.', 'Saisissez le nom du fournisseur.')); }
    const payload = {
      name, contact_name: form.elements.contact_name.value.trim(), phone: form.elements.phone.value.trim(),
      email: form.elements.email.value.trim(), address: form.elements.address.value.trim(), notes: form.elements.notes.value.trim()
    };
    const btn = modal.el.querySelector('#sf-save'); btn.disabled = true;
    try {
      if (editing) await patch('/api/biz/suppliers/' + s.id, payload); else await post('/api/biz/suppliers', payload);
      modal.close(); toast(editing ? L('Supplier updated.', 'Fournisseur mis à jour.') : L('Supplier added.', 'Fournisseur ajouté.')); ctx.reload();
    } catch (err) { btn.disabled = false; show(errMessage(err)); }
  });
}

async function renderDetail(el, ctx) {
  mount(el, spinner(L('Loading supplier…', 'Chargement du fournisseur…')));
  let data;
  try { data = await get('/api/biz/suppliers/' + ctx.id); }
  catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div><a class="btn btn-secondary" href="/app/suppliers">${L('Back to suppliers', 'Retour aux fournisseurs')}</a></div>`);
    return;
  }
  const s = data.supplier;
  const cur = biz().currency;

  mount(el, html`<div>
    <a class="auth-back" href="/app/suppliers">${icon('arrowLeft', 15)} ${L('Back to suppliers', 'Retour aux fournisseurs')}</a>
    ${pageHead(
      s.name,
      [s.contact_name, s.phone, s.email].filter(Boolean).join(' · ') || L('Supplier profile', 'Fiche fournisseur'),
      html`
        ${can('purchases.manage') ? html`<a class="btn btn-primary" href="/app/purchases?new=1&supplier=${s.id}">${icon('plus', 16)} ${L('New purchase order', 'Nouveau bon d\'achat')}</a>` : ''}
        ${can('suppliers.manage') ? html`<button type="button" class="btn btn-secondary" id="btn-edit">${icon('edit', 16)} ${L('Edit', 'Modifier')}</button>` : ''}
        ${can('suppliers.manage') ? html`<button type="button" class="btn btn-danger-soft" id="btn-del">${icon('trash', 16)} ${L('Delete', 'Supprimer')}</button>` : ''}
      `
    )}
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Total purchased', 'Total acheté')}</span><span class="stat-ico">${icon('purchases', 17)}</span></div><div class="stat-value">${money(s.total_purchases, cur)}</div><div class="stat-sub"><span>${num(s.purchase_count)} ${L('purchase order(s)', 'bon(s) d\'achat')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Paid to supplier', 'Payé au fournisseur')}</span><span class="stat-ico info">${icon('wallet', 17)}</span></div><div class="stat-value">${money(s.total_paid, cur)}</div><div class="stat-sub"><span>${L('Supplier payments recorded', 'Paiements enregistrés')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Balance owed', 'Solde à payer')}</span><span class="stat-ico ${s.balance > 0 ? 'danger' : ''}">${icon(s.balance > 0 ? 'alert' : 'check', 17)}</span></div><div class="stat-value">${money(s.balance, cur)}</div><div class="stat-sub"><span>${s.balance > 0 ? L('Pay from a purchase order', 'À régler depuis un bon d\'achat') : L('All settled', 'Tout est réglé')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Supplier since', 'Fournisseur depuis')}</span><span class="stat-ico purple">${icon('clock', 17)}</span></div><div class="stat-value" style="font-size:20px">${dateShort(s.created_at)}</div><div class="stat-sub"><span>${L('Added to your catalog', 'Ajouté à votre catalogue')}</span></div></div>
    </div>
    <div class="detail-grid">
      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Purchase orders', 'Bons d\'achat')}</div><div class="card-sub">${L('Click a line to receive stock or pay', 'Cliquez une ligne pour réceptionner ou payer')}</div></div></div>
          ${data.purchases.length === 0
            ? html`<div class="card-body"><div class="muted small">${L('No purchase order yet.', 'Aucun bon d\'achat pour le moment.')}</div></div>`
            : html`<div class="table-wrap"><table class="table">
                <thead><tr><th>${L('Order', 'Bon')}</th><th>${L('Date', 'Date')}</th><th class="num">${L('Total', 'Total')}</th><th class="num">${L('Paid', 'Payé')}</th><th class="num">${L('Balance', 'Solde')}</th><th>${L('Status', 'Statut')}</th></tr></thead>
                <tbody>${data.purchases.map((p) => html`<tr class="clickable" data-purchase="${p.id}">
                  <td><strong>${p.number}</strong>${p.reference ? html`<span class="sub">${p.reference}</span>` : ''}</td>
                  <td class="nowrap">${dateShort(p.order_date || p.created_at)}</td>
                  <td class="num">${money(p.total, cur)}</td><td class="num">${money(p.paid, cur)}</td>
                  <td class="num">${p.balance > 0 ? html`<span style="color:var(--danger);font-weight:700">${money(p.balance, cur)}</span>` : '—'}</td>
                  <td>${badge(t('purchaseStatus', p.status), purchaseTone(p.status))}</td></tr>`)}</tbody></table></div>`}
        </div>
        ${data.payments.length ? html`<div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Payments made', 'Paiements effectués')}</div></div>
          <div class="list-rows">${data.payments.map((p) => html`<div class="list-row">
            <span class="stat-ico danger" style="width:32px;height:32px">${icon('wallet', 15)}</span>
            <div class="lr-main"><div class="lr-title">${t('methods', p.method)} ${p.purchase_number ? html`<span class="muted" style="font-weight:500">· ${p.purchase_number}</span>` : ''}</div><div class="lr-sub">${dateShort(p.created_at)}${p.reference ? ` · ${p.reference}` : ''}</div></div>
            <div class="lr-side"><div class="lr-amount" style="color:var(--danger)">− ${money(p.amount, cur)}</div></div>
          </div>`)}</div>
        </div>` : ''}
      </div>
      <div class="card"><div class="card-head bordered"><div class="card-title">${L('Contact details', 'Coordonnées')}</div></div><div class="card-body">
        <dl class="kv">
          <dt>${L('Contact', 'Contact')}</dt><dd>${s.contact_name || '—'}</dd>
          <dt>${L('Phone', 'Téléphone')}</dt><dd>${s.phone || '—'}</dd>
          <dt>${L('Email', 'Email')}</dt><dd>${s.email || '—'}</dd>
          <dt>${L('Address', 'Adresse')}</dt><dd>${s.address || '—'}</dd>
        </dl>
        ${s.notes ? html`<hr class="divider"><div class="strong mb-1">${L('Notes', 'Notes')}</div><p class="muted small" style="white-space:pre-line;margin:0">${s.notes}</p>` : ''}
      </div></div>
    </div>
  </div>`);

  el.querySelectorAll('[data-purchase]').forEach((tr) => tr.addEventListener('click', () => ctx.navigate('/app/purchases/' + tr.getAttribute('data-purchase'))));
  el.querySelector('#btn-edit').addEventListener('click', () => openSupplierModal(s, ctx));
  el.querySelector('#btn-del').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Delete this supplier?', 'Supprimer ce fournisseur ?'),
      message: L(`${s.name} will be removed from your supplier list. Purchase history is kept. This cannot be undone.`, `${s.name} sera retiré de votre liste de fournisseurs. L'historique des achats est conservé. Action irréversible.`),
      confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
    });
    if (!ok) return;
    try { await del('/api/biz/suppliers/' + s.id); toast(L('Supplier deleted.', 'Fournisseur supprimé.')); ctx.navigate('/app/suppliers'); }
    catch (err) { toast(errMessage(err), 'error'); }
  });
}
