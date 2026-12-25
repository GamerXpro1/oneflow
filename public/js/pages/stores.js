// Stores (boutiques): create, edit, compare performance and launch stock transfers.
import { get, post, patch, del } from '../api.js';
import { state, can, biz, planInfo, hasFeature, setPeriod } from '../store.js';
import { L } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, periodSelector, bindPeriod, emptyState, errMessage, toast, openModal,
  confirmDialog, spinner, columnChart, dateShort, badge, esc
} from '../ui.js';

export default async function renderStores(el, ctx) {
  mount(el, spinner(L('Loading stores…', 'Chargement des boutiques…')));
  let stores = { items: [], limit: 0, plan: '' };
  let compare = null;
  let transfers = { items: [], enabled: false };
  try {
    const [st, tr] = await Promise.all([
      get('/api/biz/stores'),
      get('/api/biz/transfers').catch(() => ({ items: [], enabled: false }))
    ]);
    stores = st;
    transfers = tr;
    if (can('profit.view')) compare = await get(`/api/biz/stores/compare?period=${encodeURIComponent(state.period)}`).catch(() => null);
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  const cur = biz().currency;
  const limit = stores.limit;
  const atLimit = stores.items.length >= limit;
  const canManage = can('stores.manage');
  const canTransfer = transfers.enabled && can('stock.transfer');

  mount(el, html`<div>
    ${pageHead(L('Stores', 'Boutiques'), L('Your boutiques, their stock and their performance. Stock is tracked separately per store.', 'Vos boutiques, leur stock et leurs performances. Le stock est suivi séparément par boutique.'), html`
      ${compare ? periodSelector() : ''}
      ${can('inventory.view') ? html`<a class="btn btn-secondary" href="/app/inventory?tab=transfers">${icon('refresh', 16)} ${L('Transfers', 'Transferts')}</a>` : ''}
      ${canManage ? html`<button type="button" class="btn btn-primary" id="btn-new-store" ${atLimit ? 'disabled title="' + esc(L('Store limit reached', 'Limite de boutiques atteinte')) + '"' : ''}>${icon('plus', 16)} ${L('New store', 'Nouvelle boutique')}</button>` : ''}
    `)}

    ${atLimit && canManage ? html`<div class="alert tone-info">${icon('info', 18)}<div>${L(`Your ${planInfo()?.name || ''} plan includes ${num(limit)} store(s). Upgrade to add more boutiques.`, `Votre forfait ${planInfo()?.name || ''} inclut ${num(limit)} boutique(s). Passez à un forfait supérieur pour en ajouter.`)} ${can('billing.manage') ? html`<a href="/app/billing">${L('See plans', 'Voir les forfaits')}</a>` : ''}</div></div>` : ''}

    <div class="grid auto mb-3">
      ${stores.items.map((s) => html`<div class="card card-pad">
        <div class="row between" style="align-items:flex-start">
          <div class="row gap-2">
            <span class="stat-ico">${icon('stores', 18)}</span>
            <div><div class="strong" style="font-size:16px">${s.name}</div>
              <div class="muted small">${s.address || L('No address', 'Adresse non renseignée')}${s.phone ? ` · ${s.phone}` : ''}</div></div>
          </div>
          ${s.is_default ? html`<span class="badge tone-brand">${L('Default', 'Par défaut')}</span>` : ''}
        </div>
        <div class="row gap-4 mt-3">
          <div><div class="stat-label">${L('Units in stock', 'Unités en stock')}</div><div class="strong" style="font-size:18px">${num(s.units)}</div></div>
          <div><div class="stat-label">${L('Orders recorded', 'Commandes enregistrées')}</div><div class="strong" style="font-size:18px">${num(s.order_count)}</div></div>
        </div>
        ${canManage ? html`<div class="row gap-2 mt-3" style="flex-wrap:wrap">
          <button type="button" class="btn btn-secondary btn-sm" data-edit="${s.id}">${icon('edit', 14)} ${L('Edit', 'Modifier')}</button>
          ${!s.is_default ? html`<button type="button" class="btn btn-ghost btn-sm" data-default="${s.id}">${icon('star', 14)} ${L('Set as default', 'Par défaut')}</button>` : ''}
          ${!s.is_default ? html`<button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" data-del="${s.id}" data-name="${esc(s.name)}">${icon('trash', 14)} ${L('Delete', 'Supprimer')}</button>` : ''}
        </div>` : ''}
      </div>`)}
    </div>

    ${compare && compare.items.length ? html`<div class="card mb-3">
      <div class="card-head bordered"><div><div class="card-title">${L('Store performance comparison', 'Comparaison des performances')}</div><div class="card-sub">${dateShort(compare.from)} → ${dateShort(compare.to)}</div></div></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>${L('Store', 'Boutique')}</th><th class="num">${L('Orders', 'Commandes')}</th><th class="num">${L('Revenue', 'CA')}</th><th class="num">${L('Gross profit', 'Bénéfice brut')}</th><th class="num">${L('Expenses', 'Dépenses')}</th><th class="num">${L('Net profit', 'Bénéfice net')}</th><th class="num">${L('Margin', 'Taux')}</th></tr></thead>
        <tbody>${compare.items.map((s) => html`<tr>
          <td><strong>${s.store_name}</strong>${s.is_default ? html` <span class="badge tone-brand">${L('Default', 'Défaut')}</span>` : ''}</td>
          <td class="num">${num(s.orders)}</td><td class="num">${money(s.revenue, cur)}</td><td class="num">${money(s.grossProfit, cur)}</td>
          <td class="num">${money(s.expenses, cur)}</td><td class="num"><strong style="color:${s.netProfit >= 0 ? 'var(--success)' : 'var(--danger)'}">${money(s.netProfit, cur)}</strong></td>
          <td class="num">${num(s.margin, 1)}%</td>
        </tr>`)}</tbody></table></div>
      <div class="card-body" style="padding-top:14px">${columnChart(compare.items.map((s) => ({ label: s.store_name, value: Math.max(0, s.revenue) })), { height: 150, formatter: (v) => money(v, cur) })}</div>
    </div>` : ''}

    <div class="card">
      <div class="card-head bordered"><div><div class="card-title">${L('Recent stock transfers', 'Derniers transferts de stock')}</div><div class="card-sub">${L('Movements of products between your boutiques', 'Mouvements de produits entre vos boutiques')}</div></div>${canTransfer ? html`<button type="button" class="btn btn-soft btn-sm" id="btn-transfer">${icon('refresh', 15)} ${L('New transfer', 'Nouveau transfert')}</button>` : ''}</div>
      ${!transfers.enabled
        ? html`<div class="card-body"><div class="alert tone-info" style="margin:0">${icon('lock', 18)}<div>${L('Store-to-store transfers are included from the Professional plan.', 'Les transferts entre boutiques sont inclus à partir du forfait Professional.')}</div></div></div>`
        : transfers.items.length === 0
          ? html`<div class="card-body muted small">${L('No transfer yet. Move stock between stores to balance your inventory.', 'Aucun transfert. Déplacez du stock entre boutiques pour équilibrer votre inventaire.')}</div>`
          : html`<div class="list-rows">${transfers.items.slice(0, 10).map((tr) => html`<div class="list-row">
              <span class="stat-ico info" style="width:32px;height:32px">${icon('refresh', 15)}</span>
              <div class="lr-main"><div class="lr-title">${tr.from_store_name} → ${tr.to_store_name}</div><div class="lr-sub">${dateShort(tr.created_at)} · ${num(tr.units)} ${L('unit(s)', 'unité(s)')}${tr.user_name ? ` · ${tr.user_name}` : ''}${tr.note ? ` · ${tr.note}` : ''}</div></div>
              <div class="lr-side"><div class="lr-amount">${money(tr.value, cur)}</div></div>
            </div>`)}</div>`}
    </div>
  </div>`);

  bindPeriod(el, (value) => { setPeriod(value); ctx.reload(); });
  el.querySelector('#btn-new-store')?.addEventListener('click', () => openStoreModal(null, ctx));
  el.querySelector('#btn-transfer')?.addEventListener('click', () => ctx.navigate('/app/inventory?tab=transfers&new=1'));
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const s = stores.items.find((x) => x.id === Number(b.getAttribute('data-edit')));
    if (s) openStoreModal(s, ctx);
  }));
  el.querySelectorAll('[data-default]').forEach((b) => b.addEventListener('click', async () => {
    try { await post(`/api/biz/stores/${b.getAttribute('data-default')}/default`, {}); toast(L('Default store updated.', 'Boutique par défaut mise à jour.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  }));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Delete this store?', 'Supprimer cette boutique ?'),
      message: L(`${b.getAttribute('data-name')} can only be deleted when it holds no stock and has no sales history. This cannot be undone.`, `${b.getAttribute('data-name')} ne peut être supprimée que si elle ne contient aucun stock et aucun historique de ventes. Action irréversible.`),
      confirmLabel: L('Delete store', 'Supprimer la boutique'), tone: 'danger'
    });
    if (!ok) return;
    try { await del('/api/biz/stores/' + b.getAttribute('data-del')); toast(L('Store deleted.', 'Boutique supprimée.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  }));
  void hasFeature; void badge;
}

function openStoreModal(store, ctx) {
  const editing = !!store;
  const s = store || {};
  const modal = openModal({
    title: editing ? L('Edit store', 'Modifier la boutique') : L('New store', 'Nouvelle boutique'),
    size: 'sm',
    content: html`<form id="store-form" novalidate>
      <div data-st-err class="hidden"></div>
      <div class="field"><label for="st-name">${L('Store name', 'Nom de la boutique')}<span class="req">*</span></label>
        <input class="input" id="st-name" name="name" maxlength="100" required value="${s.name || ''}" placeholder="${L('e.g. Boutique Cocody', 'ex. Boutique Cocody')}"></div>
      <div class="field"><label for="st-addr">${L('Address', 'Adresse')}</label>
        <input class="input" id="st-addr" name="address" maxlength="300" value="${s.address || ''}"></div>
      <div class="field"><label for="st-phone">${L('Phone', 'Téléphone')}</label>
        <input class="input" id="st-phone" name="phone" maxlength="40" value="${s.phone || ''}"></div>
      ${!editing ? html`<div class="hint">${L('Each store has its own stock. Finish creating it, then add stock with "Adjust stock" or a transfer.', 'Chaque boutique a son propre stock. Après sa création, ajoutez du stock via « Ajuster le stock » ou un transfert.')}</div>` : ''}
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="st-save">${editing ? L('Save changes', 'Enregistrer') : L('Create store', 'Créer la boutique')}</button>`
  });
  const form = modal.el.querySelector('#store-form');
  const errBox = modal.el.querySelector('[data-st-err]');
  modal.el.querySelector('#st-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const name = form.elements.name.value.trim();
    if (!name) { form.elements.name.focus(); return show(L('Enter the store name.', 'Saisissez le nom de la boutique.')); }
    const payload = { name, address: form.elements.address.value.trim(), phone: form.elements.phone.value.trim() };
    const btn = modal.el.querySelector('#st-save'); btn.disabled = true;
    try {
      if (editing) await patch('/api/biz/stores/' + s.id, payload); else await post('/api/biz/stores', payload);
      modal.close(); toast(editing ? L('Store updated.', 'Boutique mise à jour.') : L('Store created.', 'Boutique créée.')); ctx.reload();
    } catch (err) { btn.disabled = false; show(errMessage(err)); }
  });
}
