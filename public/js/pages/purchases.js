// Purchases: purchase orders to suppliers, stock receiving, supplier payments.
import { get, post } from '../api.js';
import { state, can, biz, storesList } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, emptyState, errMessage, toast, openModal, confirmDialog, spinner,
  debounce, dateShort, dateTime, badge, esc
} from '../ui.js';

const statusTone = (s) => ({ ordered: 'warning', received: 'success', cancelled: 'neutral' }[s] || 'neutral');

export default async function renderPurchases(el, ctx) {
  if (ctx.id) return renderDetail(el, ctx);
  return renderList(el, ctx);
}

/* ============================ List ============================ */

async function renderList(el, ctx) {
  mount(el, spinner(L('Loading purchases…', 'Chargement des achats…')));
  const f = { search: '', status: '' };
  const params = new URLSearchParams(location.search);
  const wantNew = params.get('new') === '1';
  const supplierParam = params.get('supplier');
  const cur = biz().currency;

  mount(el, html`<div>
    ${pageHead(L('Purchases', 'Achats'), L('Purchase orders to your suppliers, stock deliveries and supplier balances.', 'Bons d\'achat fournisseurs, réceptions de stock et soldes fournisseurs.'), html`
      ${can('suppliers.view') ? html`<a class="btn btn-secondary" href="/app/suppliers">${icon('suppliers', 16)} ${L('Suppliers', 'Fournisseurs')}</a>` : ''}
      ${can('purchases.manage') ? html`<button type="button" class="btn btn-primary" id="btn-new-po">${icon('plus', 16)} ${L('New purchase order', 'Nouveau bon d\'achat')}</button>` : ''}
    `)}
    <div class="card"><div class="card-body">
      <div class="filter-bar">
        <div class="input-wrap">${icon('search', 16)}<input id="po-search" class="input" type="search" placeholder="${L('Search by number, reference or supplier…', 'Rechercher par numéro, référence ou fournisseur…')}"></div>
      </div>
      <div class="chips mb-2">
        ${[['', L('All', 'Tous')], ['ordered', t('purchaseStatus', 'ordered')], ['received', t('purchaseStatus', 'received')], ['cancelled', t('purchaseStatus', 'cancelled')]].map(([id, label]) => html`<button type="button" class="chip ${f.status === id ? 'active' : ''}" data-status="${id}">${label}</button>`)}
      </div>
      <div id="po-summary" class="muted small mb-2"></div>
      <div id="po-table">${spinner()}</div>
    </div></div>
  </div>`);

  const tableBox = el.querySelector('#po-table');
  const summaryEl = el.querySelector('#po-summary');

  async function refresh() {
    const qs = new URLSearchParams();
    if (f.search.trim()) qs.set('search', f.search.trim());
    if (f.status) qs.set('status', f.status);
    try {
      const res = await get('/api/biz/purchases?' + qs.toString());
      summaryEl.innerHTML = html`${L(`${num(res.total)} purchase order(s)`, `${num(res.total)} bon(s) d\'achat`)} · ${L('owed to suppliers (received goods)', 'dû aux fournisseurs (marchandises reçues)')} : <strong>${money(res.payables, cur)}</strong>`.s;
      draw(res);
    } catch (err) {
      tableBox.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`;
    }
  }

  function draw(res) {
    if (!res.items.length) {
      const filtered = !!(f.search.trim() || f.status);
      tableBox.innerHTML = html`${emptyState('purchases',
        filtered ? L('No purchase order matches these filters', 'Aucun bon d\'achat ne correspond à ces filtres') : L('No purchase orders yet', 'Aucun bon d\'achat pour le moment'),
        L('Create a purchase order to order stock from a supplier. Receiving it adds the quantities to your inventory.', 'Créez un bon d\'achat pour commander du stock à un fournisseur. Sa réception ajoute les quantités à votre stock.'),
        can('purchases.manage') && !filtered ? html`<button type="button" class="btn btn-primary" id="empty-new">${icon('plus', 16)} ${L('New purchase order', 'Nouveau bon d\'achat')}</button>` : ''
      )}`.s;
      tableBox.querySelector('#empty-new')?.addEventListener('click', () => openPurchaseModal(ctx));
      return;
    }
    tableBox.innerHTML = html`<div class="table-wrap"><table class="table">
      <thead><tr><th>${L('Order', 'Bon')}</th><th>${L('Supplier', 'Fournisseur')}</th><th>${L('Store', 'Boutique')}</th><th>${L('Date', 'Date')}</th><th class="num">${L('Items', 'Lignes')}</th><th class="num">${L('Total', 'Total')}</th><th class="num">${L('Paid', 'Payé')}</th><th class="num">${L('Balance', 'Solde')}</th><th>${L('Status', 'Statut')}</th></tr></thead>
      <tbody>${res.items.map((p) => html`<tr class="clickable" data-purchase="${p.id}">
        <td><strong>${p.number}</strong>${p.reference ? html`<span class="sub">${p.reference}</span>` : ''}</td>
        <td>${p.supplier_name || '—'}</td><td>${p.store_name || '—'}</td>
        <td class="nowrap">${dateShort(p.order_date || p.created_at)}</td>
        <td class="num">${num(p.item_count)}</td>
        <td class="num"><strong>${money(p.total, cur)}</strong></td>
        <td class="num">${money(p.paid, cur)}</td>
        <td class="num">${p.balance > 0 ? html`<span style="color:var(--danger);font-weight:700">${money(p.balance, cur)}</span>` : html`<span class="muted">—</span>`}</td>
        <td>${badge(t('purchaseStatus', p.status), statusTone(p.status))}</td>
      </tr>`)}</tbody></table></div>`.s;
    tableBox.querySelectorAll('[data-purchase]').forEach((tr) => tr.addEventListener('click', () => ctx.navigate('/app/purchases/' + tr.getAttribute('data-purchase'))));
  }

  el.querySelector('#po-search').addEventListener('input', debounce((ev) => { f.search = ev.target.value; refresh(); }, 250));
  el.querySelectorAll('[data-status]').forEach((c) => c.addEventListener('click', () => {
    f.status = c.getAttribute('data-status');
    el.querySelectorAll('[data-status]').forEach((x) => x.classList.toggle('active', x === c));
    refresh();
  }));
  el.querySelector('#btn-new-po')?.addEventListener('click', () => openPurchaseModal(ctx));

  await refresh();
  if (wantNew && can('purchases.manage')) {
    history.replaceState({}, '', '/app/purchases');
    openPurchaseModal(ctx, supplierParam ? Number(supplierParam) : null);
  }
}

/* ============================ New purchase order ============================ */

async function openPurchaseModal(ctx, supplierId = null) {
  let products = [];
  let suppliers = [];
  try {
    const [pr, su] = await Promise.all([
      get('/api/biz/products?pageSize=100&sort=name'),
      get('/api/biz/suppliers').catch(() => ({ items: [] }))
    ]);
    products = pr.items || [];
    suppliers = su.items || [];
  } catch (err) { toast(errMessage(err), 'error'); return; }
  if (!suppliers.length) {
    const modal = openModal({
      title: L('Add a supplier first', 'Ajoutez d\'abord un fournisseur'),
      size: 'sm',
      content: html`<p class="muted">${L('A purchase order needs a supplier. Create your first supplier, then come back here.', 'Un bon d\'achat nécessite un fournisseur. Créez votre premier fournisseur puis revenez ici.')}</p>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Close', 'Fermer')}</button>${can('suppliers.manage') ? html`<a class="btn btn-primary" href="/app/suppliers?new=1">${icon('plus', 15)} ${L('Add a supplier', 'Ajouter un fournisseur')}</a>` : ''}`
    });
    void modal;
    return;
  }
  if (!products.length) { toast(L('Add products first to order stock.', 'Ajoutez d\'abord des produits pour commander du stock.'), 'info'); return; }
  const stores = storesList();
  const today = state.current?.today || new Date().toISOString().slice(0, 10);
  const lines = [{ product_id: '', variant_id: '', qty: 1, unit_cost: '' }];
  const cache = new Map();

  const modal = openModal({
    title: L('New purchase order', 'Nouveau bon d\'achat'),
    size: 'lg',
    content: html`<form id="po-form" novalidate>
      <div data-po-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label>${L('Supplier', 'Fournisseur')}<span class="req">*</span></label>
          <select class="select" name="supplier_id">${suppliers.map((s) => html`<option value="${s.id}" ${Number(supplierId) === s.id ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
        <div class="field"><label>${L('Deliver to store', 'Livrer dans la boutique')}</label>
          <select class="select" name="store_id">${stores.map((s) => html`<option value="${s.id}" ${s.is_default ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
        <div class="field"><label>${L('Order date', 'Date de commande')}</label>
          <input class="input" name="order_date" type="date" value="${today}"></div>
        <div class="field"><label>${L('Supplier reference (optional)', 'Référence fournisseur (optionnel)')}</label>
          <input class="input" name="reference" maxlength="80" placeholder="${L('e.g. invoice or delivery note number', 'ex. numéro de facture ou bon de livraison')}"></div>
      </div>
      <div class="strong mb-1">${L('Products ordered', 'Produits commandés')}</div>
      <div id="po-lines"></div>
      <button type="button" class="btn btn-secondary btn-sm mt-1" id="po-add">${icon('plus', 14)} ${L('Add a product', 'Ajouter un produit')}</button>
      <div class="field mt-3"><label>${L('Notes (optional)', 'Notes (optionnel)')}</label>
        <input class="input" name="notes" maxlength="500" placeholder="${L('e.g. Delivery expected Friday', 'ex. Livraison prévue vendredi')}"></div>
      <div class="hint">${L('Creating the order does not change stock. Use "Receive stock" on the order when the goods arrive.', 'Créer le bon ne modifie pas le stock. Utilisez « Réceptionner » sur le bon quand la marchandise arrive.')}</div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="po-save">${L('Create purchase order', 'Créer le bon d\'achat')}</button>`
  });
  const form = modal.el.querySelector('#po-form');
  const box = modal.el.querySelector('#po-lines');
  const errBox = modal.el.querySelector('[data-po-err]');

  const drawLines = () => {
    box.innerHTML = lines.map((l, i) => {
      const detail = l.product_id ? cache.get(Number(l.product_id)) : null;
      const variants = detail?.variants || [];
      return html`<div data-line="${i}" style="display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.9fr) 70px 110px auto;gap:8px;margin-bottom:8px;align-items:start">
        <select class="select select-sm" data-lf="product_id" aria-label="${L('Product', 'Produit')}">
          <option value="">${L('Choose a product…', 'Choisir un produit…')}</option>
          ${products.map((p) => html`<option value="${p.id}" ${Number(l.product_id) === p.id ? raw('selected') : ''}>${p.name}</option>`)}
        </select>
        ${variants.length ? html`<select class="select select-sm" data-lf="variant_id" aria-label="${L('Variant', 'Variante')}">
            <option value="">${L('Variant…', 'Variante…')}</option>
            ${variants.map((v) => html`<option value="${v.id}" ${Number(l.variant_id) === v.id ? raw('selected') : ''}>${v.name}</option>`)}
          </select>` : html`<div class="input input-sm" style="background:var(--surface-2);display:flex;align-items:center;color:var(--muted);height:34px">${l.product_id ? L('No variants', 'Sans variante') : '—'}</div>`}
        <input class="input input-sm" data-lf="qty" type="number" min="1" step="1" inputmode="numeric" value="${l.qty}" aria-label="${L('Quantity', 'Quantité')}" placeholder="${L('Qty', 'Qté')}">
        <input class="input input-sm" data-lf="unit_cost" type="number" min="0" step="any" inputmode="decimal" value="${l.unit_cost}" aria-label="${L('Unit cost', 'Coût unitaire')}" placeholder="${L('Unit cost', 'Coût unit.')}">
        <button type="button" class="btn btn-ghost btn-icon btn-sm" data-del="${i}" title="${L('Remove line', 'Retirer la ligne')}">${icon('x', 15)}</button>
      </div>`;
    }).join('');
  };
  drawLines();

  box.addEventListener('change', async (ev) => {
    const row = ev.target.closest('[data-line]');
    const fld = ev.target.getAttribute('data-lf');
    if (!row || !fld) return;
    const i = Number(row.getAttribute('data-line'));
    if (fld === 'product_id') {
      const pid = ev.target.value ? Number(ev.target.value) : '';
      lines[i].product_id = pid; lines[i].variant_id = '';
      const p = products.find((x) => x.id === pid);
      lines[i].unit_cost = p ? p.cost_price : '';
      if (pid && !cache.has(pid)) {
        try { cache.set(pid, await get('/api/biz/products/' + pid)); } catch { /* no variants */ }
      }
      drawLines();
    } else if (fld === 'variant_id') {
      lines[i].variant_id = ev.target.value ? Number(ev.target.value) : '';
      const v = cache.get(Number(lines[i].product_id))?.variants?.find((x) => x.id === Number(lines[i].variant_id));
      if (v) lines[i].unit_cost = v.cost_price;
      drawLines();
    }
  });
  box.addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-line]');
    const fld = ev.target.getAttribute('data-lf');
    if (!row || !fld) return;
    lines[Number(row.getAttribute('data-line'))][fld] = ev.target.value;
  });
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-del]');
    if (!b) return;
    lines.splice(Number(b.getAttribute('data-del')), 1);
    if (!lines.length) lines.push({ product_id: '', variant_id: '', qty: 1, unit_cost: '' });
    drawLines();
  });
  modal.el.querySelector('#po-add').addEventListener('click', () => { lines.push({ product_id: '', variant_id: '', qty: 1, unit_cost: '' }); drawLines(); });

  modal.el.querySelector('#po-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.product_id) continue;
      const qty = Number(l.qty);
      if (!Number.isInteger(qty) || qty < 1) return show(L(`Line ${i + 1}: enter a whole quantity of at least 1.`, `Ligne ${i + 1} : saisissez une quantité entière d'au moins 1.`));
      const detail = cache.get(Number(l.product_id));
      if (detail?.variants?.length && !l.variant_id) return show(L(`Line ${i + 1}: choose a variant for "${detail.product.name}".`, `Ligne ${i + 1} : choisissez une variante pour « ${detail.product.name} ».`));
      const item = { product_id: Number(l.product_id), variant_id: l.variant_id ? Number(l.variant_id) : 0, qty };
      if (l.unit_cost !== '' && l.unit_cost !== null && Number.isFinite(Number(l.unit_cost))) item.unit_cost = Number(l.unit_cost);
      items.push(item);
    }
    if (!items.length) return show(L('Add at least one product to the purchase order.', 'Ajoutez au moins un produit au bon d\'achat.'));
    const btn = modal.el.querySelector('#po-save'); btn.disabled = true;
    try {
      const res = await post('/api/biz/purchases', {
        supplier_id: Number(form.elements.supplier_id.value),
        store_id: Number(form.elements.store_id.value),
        order_date: form.elements.order_date.value || undefined,
        reference: form.elements.reference.value.trim(),
        notes: form.elements.notes.value.trim(),
        items
      });
      modal.close();
      toast(L(`Purchase order ${res.purchase.number} created.`, `Bon d'achat ${res.purchase.number} créé.`));
      ctx.navigate('/app/purchases/' + res.purchase.id);
    } catch (err) { btn.disabled = false; show(errMessage(err)); }
  });
}

/* ============================ Detail ============================ */

async function renderDetail(el, ctx) {
  mount(el, spinner(L('Loading purchase order…', 'Chargement du bon d\'achat…')));
  let detail;
  try { detail = await get('/api/biz/purchases/' + ctx.id); }
  catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div><a class="btn btn-secondary" href="/app/purchases">${L('Back to purchases', 'Retour aux achats')}</a></div>`);
    return;
  }
  const p = detail.purchase;
  const cur = biz().currency;
  const manage = can('purchases.manage');
  const open = p.status === 'ordered';
  const remainingItems = detail.items.filter((i) => i.remaining > 0);
  const methods = (state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit');

  mount(el, html`<div>
    <a class="auth-back" href="/app/purchases">${icon('arrowLeft', 15)} ${L('Back to purchases', 'Retour aux achats')}</a>
    ${pageHead(
      html`${p.number} ${badge(t('purchaseStatus', p.status), statusTone(p.status))}`,
      `${p.supplier_name || '—'} · ${p.store_name || '—'} · ${L('Ordered', 'Commandé le')} ${dateShort(p.order_date || p.created_at)}`,
      html`
        ${open ? html`<button type="button" class="btn btn-primary" id="btn-receive">${icon('box', 16)} ${L('Receive stock', 'Réceptionner')}</button>` : ''}
        ${manage && p.balance > 0 && p.status !== 'cancelled' ? html`<button type="button" class="btn btn-secondary" id="btn-pay">${icon('wallet', 16)} ${L('Pay supplier', 'Payer le fournisseur')}</button>` : ''}
        ${manage && open ? html`<button type="button" class="btn btn-danger-soft" id="btn-cancel-po">${icon('x', 16)} ${L('Cancel', 'Annuler')}</button>` : ''}
      `
    )}
    <div class="detail-grid">
      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Items', 'Articles')}</div></div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Product', 'Produit')}</th><th class="num">${L('Ordered', 'Commandé')}</th><th class="num">${L('Received', 'Reçu')}</th><th class="num">${L('Unit cost', 'Coût unit.')}</th><th class="num">${L('Line total', 'Total ligne')}</th><th class="num">${L('In stock', 'Stock actuel')}</th></tr></thead>
            <tbody>${detail.items.map((it) => html`<tr>
              <td><strong>${it.name}</strong>${it.received ? html` <span class="badge tone-success">${L('Received', 'Reçu')}</span>` : (it.qty_received > 0 ? html` <span class="badge tone-warning">${L('Partial', 'Partiel')}</span>` : '')}</td>
              <td class="num">${num(it.qty)}</td><td class="num">${num(it.qty_received)}</td>
              <td class="num">${money(it.unit_cost, cur)}</td><td class="num">${money(it.qty * it.unit_cost, cur)}</td>
              <td class="num">${num(it.stock_on_hand)}</td>
            </tr>`)}</tbody></table></div>
        </div>
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Supplier payments', 'Paiements fournisseur')}</div></div>
          ${detail.payments.length === 0
            ? html`<div class="card-body muted small">${L('No payment recorded yet.', 'Aucun paiement enregistré.')}</div>`
            : html`<div class="list-rows">${detail.payments.map((pay) => html`<div class="list-row">
                <span class="stat-ico danger" style="width:32px;height:32px">${icon('wallet', 15)}</span>
                <div class="lr-main"><div class="lr-title">${t('methods', pay.method)}</div><div class="lr-sub">${dateTime(pay.created_at)}${pay.user_name ? ` · ${pay.user_name}` : ''}${pay.reference ? ` · ${pay.reference}` : ''}</div></div>
                <div class="lr-side"><div class="lr-amount" style="color:var(--danger)">− ${money(pay.amount, cur)}</div></div>
              </div>`)}</div>`}
        </div>
        ${p.notes ? html`<div class="card"><div class="card-head bordered"><div class="card-title">${L('Notes', 'Notes')}</div></div><div class="card-body" style="white-space:pre-line">${p.notes}</div></div>` : ''}
      </div>
      <div class="detail-col">
        <div class="card"><div class="card-body">
          <div class="subtotal-box">
            <div class="tot-row"><span>${L('Order total', 'Total commandé')}</span><span>${money(p.total, cur)}</span></div>
            <div class="tot-row"><span>${L('Paid', 'Payé')}</span><span>${money(p.paid, cur)}</span></div>
            <div class="tot-row total"><span>${L('Balance owed', 'Solde à payer')}</span><span style="color:${p.balance > 0 ? 'var(--danger)' : 'var(--success)'}">${money(p.balance, cur)}</span></div>
          </div>
          <div class="hint mt-2">${L('The balance is calculated on goods already received. Unreceived lines are not owed yet.', 'Le solde est calculé sur les marchandises déjà reçues. Les lignes non reçues ne sont pas encore dues.')}</div>
        </div></div>
        <div class="card"><div class="card-head bordered"><div class="card-title">${L('Details', 'Détails')}</div></div><div class="card-body"><dl class="kv">
          <dt>${L('Supplier', 'Fournisseur')}</dt><dd>${p.supplier_name || '—'}</dd>
          <dt>${L('Store', 'Boutique')}</dt><dd>${p.store_name || '—'}</dd>
          <dt>${L('Reference', 'Référence')}</dt><dd>${p.reference || '—'}</dd>
          <dt>${L('Order date', 'Date de commande')}</dt><dd>${p.order_date || '—'}</dd>
          <dt>${L('Created', 'Créé le')}</dt><dd>${dateShort(p.created_at)}</dd>
          ${p.received_at ? html`<dt>${L('Received', 'Réceptionné le')}</dt><dd>${dateShort(p.received_at)}</dd>` : ''}
        </dl></div></div>
      </div>
    </div>
  </div>`);

  /* ---------- Receive stock ---------- */
  el.querySelector('#btn-receive')?.addEventListener('click', () => {
    if (!remainingItems.length) { toast(L('Everything has already been received on this order.', 'Tout a déjà été réceptionné sur ce bon.'), 'info'); return; }
    const modal = openModal({
      title: `${L('Receive stock', 'Réceptionner le stock')} ${p.number}`,
      size: 'md',
      content: html`<form id="rcv-form" novalidate>
        <div data-m-err class="hidden"></div>
        <p class="muted small mb-2">${L('Enter the quantity received for each line. The stock will be added to', 'Saisissez la quantité reçue pour chaque ligne. Le stock sera ajouté à')} <strong>${p.store_name || ''}</strong>.</p>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>${L('Product', 'Produit')}</th><th class="num">${L('Remaining', 'Restant')}</th><th class="num">${L('Received now', 'Reçu maintenant')}</th><th class="num">${L('Unit cost', 'Coût unit.')}</th></tr></thead>
          <tbody>${remainingItems.map((it) => html`<tr>
            <td><strong>${it.name}</strong></td><td class="num">${num(it.remaining)}</td>
            <td class="num" style="width:120px"><input class="input input-sm" style="text-align:right" type="number" min="0" max="${it.remaining}" step="1" inputmode="numeric" data-item="${it.id}" value="${it.remaining}" aria-label="${L('Received now', 'Reçu maintenant')}"></td>
            <td class="num">${money(it.unit_cost, cur)}</td>
          </tr>`)}</tbody></table></div>
        <hr class="divider">
        <div class="strong mb-1">${L('Record a payment now (optional)', 'Enregistrer un paiement maintenant (optionnel)')}</div>
        <div class="form-grid">
          <div class="field"><label>${L('Amount paid', 'Montant payé')}</label><input class="input" name="pay_amount" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></div>
          <div class="field"><label>${L('Payment method', 'Moyen de paiement')}</label><select class="select" name="pay_method">${methods.map((m) => html`<option value="${m.id}">${t('methods', m.id)}</option>`)}</select></div>
          <div class="field span-2"><label>${L('Payment reference (optional)', 'Référence du paiement (optionnel)')}</label><input class="input" name="pay_ref" maxlength="120"></div>
        </div>
        <label class="check"><input type="checkbox" name="update_cost" checked> ${L('Update each product\'s cost price with the ordered unit cost', 'Mettre à jour le prix d\'achat de chaque produit avec le coût commandé')}</label>
      </form>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
        <button type="button" class="btn btn-primary" id="rcv-save">${L('Receive & update stock', 'Réceptionner et mettre à jour le stock')}</button>`
    });
    modal.el.querySelector('#rcv-save').addEventListener('click', async () => {
      const form = modal.el.querySelector('#rcv-form');
      const errBox = form.querySelector('[data-m-err]');
      const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
      const rows = [...modal.el.querySelectorAll('[data-item]')];
      const items = [];
      for (const inp of rows) {
        const qty = Number(inp.value || 0);
        const max = Number(inp.getAttribute('max'));
        if (!Number.isInteger(qty) || qty < 0 || qty > max) return show(L('Received quantities must be whole numbers between 0 and the remaining quantity.', 'Les quantités reçues doivent être des nombres entiers entre 0 et la quantité restante.'));
        if (qty > 0) items.push({ id: Number(inp.getAttribute('data-item')), qty_received: qty });
      }
      if (!items.length) return show(L('Enter at least one quantity to receive.', 'Saisissez au moins une quantité à réceptionner.'));
      const payAmount = Number(form.elements.pay_amount.value || 0);
      if (!Number.isFinite(payAmount) || payAmount < 0) return show(L('Enter a valid payment amount.', 'Saisissez un montant de paiement valide.'));
      const payments = payAmount > 0 ? [{ method: form.elements.pay_method.value, amount: payAmount, reference: form.elements.pay_ref.value.trim() }] : [];
      const btn = modal.el.querySelector('#rcv-save'); btn.disabled = true;
      try {
        await post(`/api/biz/purchases/${p.id}/receive`, { items, payments, update_cost: form.elements.update_cost.checked });
        modal.close(); toast(L('Stock received. Inventory updated.', 'Stock réceptionné. Inventaire mis à jour.')); ctx.reload();
      } catch (err) { btn.disabled = false; show(errMessage(err)); }
    });
  });

  /* ---------- Pay supplier ---------- */
  el.querySelector('#btn-pay')?.addEventListener('click', () => {
    const modal = openModal({
      title: `${L('Pay supplier', 'Payer le fournisseur')} ${p.number}`,
      size: 'sm',
      content: html`<form id="sp-form" novalidate>
        <div data-m-err class="hidden"></div>
        <p class="muted small mb-2">${L('Balance owed:', 'Solde à payer :')} <strong>${money(p.balance, cur)}</strong>${p.supplier_name ? ` · ${p.supplier_name}` : ''}</p>
        <div class="field"><label>${L('Amount', 'Montant')}</label><input class="input" name="amount" type="number" min="0.01" step="any" inputmode="decimal" value="${p.balance}"></div>
        <div class="field"><label>${L('Payment method', 'Moyen de paiement')}</label><select class="select" name="method">${methods.map((m) => html`<option value="${m.id}">${t('methods', m.id)}</option>`)}</select></div>
        <div class="field"><label>${L('Reference (optional)', 'Référence (optionnel)')}</label><input class="input" name="reference" maxlength="120"></div>
      </form>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
        <button type="button" class="btn btn-primary" id="sp-save">${L('Record payment', 'Enregistrer le paiement')}</button>`
    });
    modal.el.querySelector('#sp-save').addEventListener('click', async () => {
      const form = modal.el.querySelector('#sp-form');
      const errBox = form.querySelector('[data-m-err]');
      const btn = modal.el.querySelector('#sp-save'); btn.disabled = true;
      try {
        await post(`/api/biz/purchases/${p.id}/pay`, { amount: Number(form.elements.amount.value), method: form.elements.method.value, reference: form.elements.reference.value.trim() });
        modal.close(); toast(L('Supplier payment recorded.', 'Paiement fournisseur enregistré.')); ctx.reload();
      } catch (err) { btn.disabled = false; errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(errMessage(err))}</div></div>`; errBox.classList.remove('hidden'); }
    });
  });

  /* ---------- Cancel ---------- */
  el.querySelector('#btn-cancel-po')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Cancel this purchase order?', 'Annuler ce bon d\'achat ?'),
      message: L('Only orders with no received stock and no payment can be cancelled. This cannot be undone.', 'Seuls les bons sans stock reçu ni paiement peuvent être annulés. Action irréversible.'),
      confirmLabel: L('Cancel the order', 'Annuler le bon'), cancelLabel: L('Keep it', 'Le conserver'), tone: 'danger'
    });
    if (!ok) return;
    try { await post(`/api/biz/purchases/${p.id}/cancel`, {}); toast(L('Purchase order cancelled.', 'Bon d\'achat annulé.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  });
}
