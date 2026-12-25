// Customers: list, profiles, purchase history, balances and credit follow-up.
import { get, post, patch, del } from '../api.js';
import { can, biz } from '../store.js';
import { L } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, emptyState, errMessage, toast, openModal, confirmDialog, spinner,
  debounce, orderBadge, paymentBadge, dateShort, dateTime, avatar, whatsappLink, esc
} from '../ui.js';

export default async function renderCustomers(el, ctx) {
  if (ctx.id) return renderDetail(el, ctx);
  return renderList(el, ctx);
}

function customerTotals(items) {
  return items.reduce((a, c) => ({ spent: a.spent + c.total_spent, balance: a.balance + c.balance, withBalance: a.withBalance + (c.balance > 0 ? 1 : 0) }), { spent: 0, balance: 0, withBalance: 0 });
}

async function renderList(el, ctx) {
  mount(el, spinner(L('Loading customers…', 'Chargement des clients…')));
  const f = { search: '', segment: '' };
  const params = new URLSearchParams(location.search);
  const wantNew = params.get('new') === '1';
  const cur = biz().currency;

  mount(el, html`<div>
    ${pageHead(L('Customers', 'Clients'), L('Profiles, purchase history, store credit balances and contact details.', 'Fiches, historique d\'achats, soldes de crédit et coordonnées.'), html`
      ${can('customers.manage') ? html`<button type="button" class="btn btn-primary" id="btn-new-customer">${icon('plus', 16)} ${L('New customer', 'Nouveau client')}</button>` : ''}
    `)}
    <div class="card"><div class="card-body">
      <div class="filter-bar">
        <div class="input-wrap">${icon('search', 16)}<input id="c-search" class="input" type="search" placeholder="${L('Search by name, phone or email…', 'Rechercher par nom, téléphone ou email…')}"></div>
      </div>
      <div class="chips mb-2">
        ${[['', L('All customers', 'Tous les clients')], ['with_balance', L('With a balance', 'Avec un solde')], ['vip', L('Loyal (3+ orders)', 'Fidèles (3+ commandes)')], ['new', L('New (30 days)', 'Nouveaux (30 jours)')]].map(([id, label]) => html`<button type="button" class="chip ${f.segment === id ? 'active' : ''}" data-seg="${id}">${label}</button>`)}
      </div>
      <div id="c-summary" class="muted small mb-2"></div>
      <div id="c-table">${spinner()}</div>
    </div></div>
  </div>`);

  const tableBox = el.querySelector('#c-table');
  const summaryEl = el.querySelector('#c-summary');

  async function refresh() {
    const qs = new URLSearchParams();
    if (f.search.trim()) qs.set('search', f.search.trim());
    if (f.segment) qs.set('segment', f.segment);
    try {
      const res = await get('/api/biz/customers?' + qs.toString());
      const tot = customerTotals(res.items);
      summaryEl.innerHTML = html`${L(`${num(res.total)} customer(s)`, `${num(res.total)} client(s)`)} · ${L('lifetime sales', 'ventes cumulées')} : <strong>${money(tot.spent, cur)}</strong> · ${L('outstanding balances', 'soldes clients')} : <strong>${money(tot.balance, cur)}</strong> (${num(tot.withBalance)} ${L('customer(s)', 'client(s)')})`.s;
      draw(res);
    } catch (err) {
      tableBox.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`;
    }
  }

  function draw(res) {
    if (!res.items.length) {
      tableBox.innerHTML = html`${emptyState('customers',
        f.search || f.segment ? L('No customer matches these filters', 'Aucun client ne correspond à ces filtres') : L('No customers yet', 'Aucun client pour le moment'),
        L('Add customers to track their purchases, contact them on WhatsApp and follow unpaid balances.', 'Ajoutez des clients pour suivre leurs achats, les contacter sur WhatsApp et suivre les soldes impayés.'),
        can('customers.manage') && !f.search && !f.segment ? html`<button type="button" class="btn btn-primary" id="empty-new">${icon('plus', 16)} ${L('Add a customer', 'Ajouter un client')}</button>` : ''
      )}`.s;
      tableBox.querySelector('#empty-new')?.addEventListener('click', () => openCustomerModal(null, ctx));
      return;
    }
    tableBox.innerHTML = html`<div class="table-wrap"><table class="table">
      <thead><tr><th>${L('Customer', 'Client')}</th><th>${L('Phone', 'Téléphone')}</th><th class="num">${L('Orders', 'Commandes')}</th><th class="num">${L('Total spent', 'Total dépensé')}</th><th class="num">${L('Balance', 'Solde dû')}</th><th>${L('Last order', 'Dernier achat')}</th><th class="actions">${L('Actions', 'Actions')}</th></tr></thead>
      <tbody>${res.items.map((c) => html`<tr class="clickable" data-view="${c.id}">
        <td><div class="row gap-2">${avatar(c.name, 32)}<div><strong>${c.name}</strong><span class="sub">${c.email || (c.address || '')}</span></div></div></td>
        <td>${c.phone || html`<span class="muted">—</span>`}</td>
        <td class="num">${num(c.order_count)}</td>
        <td class="num"><strong>${money(c.total_spent, cur)}</strong></td>
        <td class="num">${c.balance > 0 ? html`<span class="badge tone-danger">${money(c.balance, cur)}</span>` : html`<span class="muted">—</span>`}</td>
        <td class="nowrap">${c.last_order_at ? dateShort(c.last_order_at) : html`<span class="muted">—</span>`}</td>
        <td class="actions" data-noclick>
          ${c.phone ? html`<a class="btn btn-ghost btn-icon btn-sm" href="${whatsappLink(c.phone, L(`Hello ${c.name}, `, `Bonjour ${c.name}, `))}" target="_blank" rel="noopener" title="WhatsApp">${icon('whatsapp', 15)}</a>` : ''}
          ${can('customers.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-edit="${c.id}" title="${L('Edit', 'Modifier')}">${icon('edit', 15)}</button>` : ''}
          ${can('customers.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-del="${c.id}" data-name="${esc(c.name)}" title="${L('Delete', 'Supprimer')}">${icon('trash', 15)}</button>` : ''}
        </td>
      </tr>`)}</tbody></table></div>
      <div class="muted small mt-2">${L(`${num(res.total)} customer(s)`, `${num(res.total)} client(s)`)}</div>`.s;

    tableBox.querySelectorAll('tr[data-view]').forEach((tr) => tr.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-noclick]')) return;
      ctx.navigate('/app/customers/' + tr.getAttribute('data-view'));
    }));
    tableBox.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
      try { const d = await get('/api/biz/customers/' + b.getAttribute('data-edit')); openCustomerModal(d.customer, ctx); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
    tableBox.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: L('Delete this customer?', 'Supprimer ce client ?'),
        message: L(`${b.getAttribute('data-name')} will be removed from your customer list. Orders already recorded are kept. This cannot be undone.`, `${b.getAttribute('data-name')} sera retiré de votre liste de clients. Les commandes déjà enregistrées sont conservées. Action irréversible.`),
        confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
      });
      if (!ok) return;
      try { await del('/api/biz/customers/' + b.getAttribute('data-del')); toast(L('Customer deleted.', 'Client supprimé.')); refresh(); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
  }

  el.querySelector('#c-search').addEventListener('input', debounce((ev) => { f.search = ev.target.value; refresh(); }, 250));
  el.querySelectorAll('[data-seg]').forEach((c) => c.addEventListener('click', () => {
    f.segment = c.getAttribute('data-seg');
    el.querySelectorAll('[data-seg]').forEach((x) => x.classList.toggle('active', x === c));
    refresh();
  }));
  el.querySelector('#btn-new-customer')?.addEventListener('click', () => openCustomerModal(null, ctx));

  await refresh();
  if (wantNew && can('customers.manage')) {
    history.replaceState({}, '', '/app/customers');
    openCustomerModal(null, ctx);
  }
}

function openCustomerModal(customer, ctx) {
  const editing = !!customer;
  const c = customer || {};
  const modal = openModal({
    title: editing ? L('Edit customer', 'Modifier le client') : L('New customer', 'Nouveau client'),
    size: 'md',
    content: html`<form id="cust-form" novalidate>
      <div data-c-err class="hidden"></div>
      <div class="form-grid">
        <div class="field span-2"><label for="cf-name">${L('Full name', 'Nom complet')}<span class="req">*</span></label>
          <input class="input" id="cf-name" name="name" maxlength="120" required value="${c.name || ''}" placeholder="${L('e.g. Awa Dossou', 'ex. Awa Dossou')}"></div>
        <div class="field"><label for="cf-phone">${L('Phone (WhatsApp)', 'Téléphone (WhatsApp)')}</label>
          <input class="input" id="cf-phone" name="phone" maxlength="40" value="${c.phone || ''}" placeholder="+229 97 00 00 00"></div>
        <div class="field"><label for="cf-email">${L('Email', 'Email')}</label>
          <input class="input" id="cf-email" name="email" type="email" maxlength="254" value="${c.email || ''}" placeholder="client@exemple.com"></div>
        <div class="field span-2"><label for="cf-address">${L('Address', 'Adresse')}</label>
          <input class="input" id="cf-address" name="address" maxlength="300" value="${c.address || ''}"></div>
        <div class="field span-2"><label for="cf-notes">${L('Notes', 'Notes')}</label>
          <textarea class="textarea" id="cf-notes" name="notes" maxlength="1000" placeholder="${L('Preferences, birthday, delivery instructions…', 'Préférences, anniversaire, consignes de livraison…')}">${c.notes || ''}</textarea></div>
      </div>
      <div class="hint">${L('Customer contact details are only visible to your business team.', 'Les coordonnées des clients ne sont visibles que par l\'équipe de votre entreprise.')}</div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="cf-save">${editing ? L('Save changes', 'Enregistrer') : L('Add customer', 'Ajouter le client')}</button>`
  });
  const form = modal.el.querySelector('#cust-form');
  const errBox = modal.el.querySelector('[data-c-err]');
  modal.el.querySelector('#cf-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const name = form.elements.name.value.trim();
    if (!name) { form.elements.name.focus(); return show(L('Enter the customer name.', 'Saisissez le nom du client.')); }
    const payload = { name, phone: form.elements.phone.value.trim(), email: form.elements.email.value.trim(), address: form.elements.address.value.trim(), notes: form.elements.notes.value.trim() };
    const btn = modal.el.querySelector('#cf-save'); btn.disabled = true;
    try {
      if (editing) await patch('/api/biz/customers/' + c.id, payload); else await post('/api/biz/customers', payload);
      modal.close(); toast(editing ? L('Customer updated.', 'Client mis à jour.') : L('Customer added.', 'Client ajouté.')); ctx.reload();
    } catch (err) { btn.disabled = false; show(errMessage(err)); }
  });
}

async function renderDetail(el, ctx) {
  mount(el, spinner(L('Loading customer…', 'Chargement du client…')));
  let data;
  try { data = await get('/api/biz/customers/' + ctx.id); }
  catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div><a class="btn btn-secondary" href="/app/customers">${L('Back to customers', 'Retour aux clients')}</a></div>`);
    return;
  }
  const c = data.customer;
  const cur = biz().currency;

  mount(el, html`<div>
    <a class="auth-back" href="/app/customers">${icon('arrowLeft', 15)} ${L('Back to customers', 'Retour aux clients')}</a>
    ${pageHead(
      html`<span class="row gap-2" style="display:inline-flex">${avatar(c.name, 36)} ${c.name}</span>`,
      c.phone || c.email || L('Customer profile', 'Fiche client'),
      html`
        ${c.phone ? html`<a class="btn btn-secondary" target="_blank" rel="noopener" href="${whatsappLink(c.phone, L(`Hello ${c.name}, `, `Bonjour ${c.name}, `))}">${icon('whatsapp', 16)} WhatsApp</a>` : ''}
        ${can('customers.manage') ? html`<button type="button" class="btn btn-secondary" id="btn-edit">${icon('edit', 16)} ${L('Edit', 'Modifier')}</button>` : ''}
        ${can('customers.manage') ? html`<button type="button" class="btn btn-danger-soft" id="btn-del">${icon('trash', 16)} ${L('Delete', 'Supprimer')}</button>` : ''}
      `
    )}
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Total spent', 'Total dépensé')}</span><span class="stat-ico">${icon('wallet', 17)}</span></div><div class="stat-value">${money(c.total_spent, cur)}</div><div class="stat-sub"><span>${L('Net of refunds', 'Net de remboursements')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Orders', 'Commandes')}</span><span class="stat-ico info">${icon('orders', 17)}</span></div><div class="stat-value">${num(c.order_count)}</div><div class="stat-sub"><span>${c.last_order_at ? `${L('Last', 'Dernier')} : ${dateShort(c.last_order_at)}` : L('No order yet', 'Aucune commande')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Balance due', 'Solde dû')}</span><span class="stat-ico ${c.balance > 0 ? 'danger' : ''}">${icon(c.balance > 0 ? 'alert' : 'check', 17)}</span></div><div class="stat-value">${money(c.balance, cur)}</div><div class="stat-sub"><span>${c.balance > 0 ? L('Collect on the next visit', 'À encaisser à la prochaine visite') : L('Up to date', 'À jour')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Average basket', 'Panier moyen')}</span><span class="stat-ico purple">${icon('trending', 17)}</span></div><div class="stat-value">${money(c.order_count > 0 ? c.total_spent / c.order_count : 0, cur)}</div><div class="stat-sub"><span>${L('Per order', 'Par commande')}</span></div></div>
    </div>
    <div class="detail-grid">
      <div class="card">
        <div class="card-head bordered"><div><div class="card-title">${L('Purchase history', 'Historique d\'achats')}</div><div class="card-sub">${L('All orders linked to this customer', 'Toutes les commandes liées à ce client')}</div></div></div>
        ${data.orders.length === 0
          ? html`<div class="card-body"><div class="muted small">${L('No order yet. Select this customer in the POS to link a sale.', 'Aucune commande. Sélectionnez ce client dans la caisse pour lier une vente.')}</div></div>`
          : html`<div class="table-wrap"><table class="table">
              <thead><tr><th>${L('Order', 'Commande')}</th><th>${L('Date', 'Date')}</th><th class="num">${L('Total', 'Total')}</th><th class="num">${L('Due', 'Reste dû')}</th><th>${L('Status', 'Statut')}</th><th>${L('Payment', 'Paiement')}</th></tr></thead>
              <tbody>${data.orders.map((o) => html`<tr class="clickable" data-order="${o.id}">
                <td><strong>${o.number}</strong></td><td class="nowrap">${dateShort(o.created_at)}</td>
                <td class="num">${money(o.total, cur)}</td><td class="num">${o.due > 0 ? html`<span style="color:var(--danger);font-weight:700">${money(o.due, cur)}</span>` : '—'}</td>
                <td>${orderBadge(o.status)}</td><td>${paymentBadge(o.payment_status)}</td></tr>`)}</tbody></table></div>`}
      </div>
      <div class="detail-col">
        <div class="card"><div class="card-head bordered"><div class="card-title">${L('Contact details', 'Coordonnées')}</div></div><div class="card-body">
          <dl class="kv">
            <dt>${L('Phone', 'Téléphone')}</dt><dd>${c.phone || '—'}</dd>
            <dt>${L('Email', 'Email')}</dt><dd>${c.email || '—'}</dd>
            <dt>${L('Address', 'Adresse')}</dt><dd>${c.address || '—'}</dd>
            <dt>${L('Customer since', 'Client depuis')}</dt><dd>${dateShort(c.created_at)}</dd>
          </dl>
          ${c.notes ? html`<hr class="divider"><div class="strong mb-1">${L('Notes', 'Notes')}</div><p class="muted small" style="white-space:pre-line;margin:0">${c.notes}</p>` : ''}
        </div></div>
      </div>
    </div>
  </div>`);

  el.querySelectorAll('[data-order]').forEach((tr) => tr.addEventListener('click', () => ctx.navigate('/app/orders/' + tr.getAttribute('data-order'))));
  el.querySelector('#btn-edit')?.addEventListener('click', () => openCustomerModal(c, ctx));
  el.querySelector('#btn-del')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Delete this customer?', 'Supprimer ce client ?'),
      message: L(`${c.name} will be removed from your customer list. Orders already recorded are kept. This cannot be undone.`, `${c.name} sera retiré de votre liste de clients. Les commandes déjà enregistrées sont conservées. Action irréversible.`),
      confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
    });
    if (!ok) return;
    try { await del('/api/biz/customers/' + c.id); toast(L('Customer deleted.', 'Client supprimé.')); ctx.navigate('/app/customers'); }
    catch (err) { toast(errMessage(err), 'error'); }
  });
  void dateTime;
}
