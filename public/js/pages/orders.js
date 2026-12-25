// Orders: list, manual order creation, detail, payments, refunds, cancellation, receipts.
import { get, post } from '../api.js';
import { state, can, biz, storesList, setPeriod } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, periodSelector, bindPeriod, orderBadge, paymentBadge, emptyState,
  errMessage, toast, openModal, confirmDialog, spinner, debounce, esc, dateShort, dateTime
} from '../ui.js';
import { openReceiptModal } from '../receipt.js';

export default async function renderOrders(el, ctx) {
  if (ctx.id) return renderDetail(el, ctx);
  return renderList(el, ctx);
}

/* ============================ List ============================ */

async function renderList(el, ctx) {
  mount(el, spinner(L('Loading orders…', 'Chargement des commandes…')));
  const f = { search: '', status: '', payment_status: '', channel: '', page: 1 };
  const params = new URLSearchParams(location.search);
  const wantNew = params.get('new') === '1';
  const methods = state.meta?.paymentMethods || [];

  mount(el, html`<div>
    ${pageHead(L('Orders', 'Commandes'), L('Every sale and order, with payment status, receipts and refunds.', 'Chaque vente et commande, avec statut de paiement, tickets et remboursements.'), html`
      ${periodSelector()}
      ${can('pos.sell') ? html`<button type="button" class="btn btn-primary" id="btn-new-order">${icon('plus', 16)} ${L('New order', 'Nouvelle commande')}</button>` : html`<a class="btn btn-primary" href="/app/pos">${icon('pos', 16)} ${L('Open POS', 'Ouvrir la caisse')}</a>`}
    `)}
    <div class="card"><div class="card-body">
      <div class="filter-bar">
        <div class="input-wrap">${icon('search', 16)}<input id="o-search" class="input" type="search" placeholder="${L('Search by order number, customer or phone…', 'Rechercher par numéro, client ou téléphone…')}"></div>
        <select id="o-status" class="select" aria-label="${L('Status', 'Statut')}">
          <option value="">${L('All statuses', 'Tous les statuts')}</option>
          ${['pending', 'completed', 'refunded', 'cancelled'].map((s) => html`<option value="${s}">${t('orderStatus', s)}</option>`)}
        </select>
        <select id="o-pay" class="select" aria-label="${L('Payment', 'Paiement')}">
          <option value="">${L('All payments', 'Tous les paiements')}</option>
          ${['paid', 'partial', 'unpaid', 'refunded'].map((s) => html`<option value="${s}">${t('paymentStatus', s)}</option>`)}
        </select>
        <select id="o-channel" class="select" aria-label="${L('Channel', 'Canal')}">
          <option value="">${L('All channels', 'Tous les canaux')}</option>
          ${['pos', 'order', 'phone', 'whatsapp', 'online'].map((s) => html`<option value="${s}">${t('channels', s)}</option>`)}
        </select>
      </div>
      <div id="o-summary" class="muted small mb-2"></div>
      <div id="o-table">${spinner()}</div>
    </div></div>
  </div>`);

  const tableBox = el.querySelector('#o-table');
  const summaryEl = el.querySelector('#o-summary');
  const cur = biz().currency;

  async function refresh() {
    const qs = new URLSearchParams();
    qs.set('page', String(f.page)); qs.set('pageSize', '25'); qs.set('period', state.period);
    if (f.search.trim()) qs.set('search', f.search.trim());
    if (f.status) qs.set('status', f.status);
    if (f.payment_status) qs.set('payment_status', f.payment_status);
    if (f.channel) qs.set('channel', f.channel);
    try {
      const res = await get('/api/biz/orders?' + qs.toString());
      summaryEl.innerHTML = html`${L(`${num(res.summary.count)} order(s)`, `${num(res.summary.count)} commande(s)`)} · ${f.payment_status === 'unpaid' || f.payment_status === 'partial' ? L('unpaid balance', 'solde impayé') : L('total', 'total')} : <strong>${money(res.summary.total, cur)}</strong>${res.truncated ? ' · ' + L('showing the most recent 3000 matches', 'affichage des 3 000 correspondances les plus récentes') : ''}`.s;
      drawTable(res);
    } catch (err) {
      tableBox.innerHTML = html`<div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div>`.s;
    }
  }

  function drawTable(res) {
    if (!res.items.length) {
      tableBox.innerHTML = html`${emptyState('orders', L('No orders found', 'Aucune commande trouvée'), L('Record a sale in the Point of Sale or create an order.', 'Enregistrez une vente dans la caisse ou créez une commande.'), can('pos.sell') ? html`<button type="button" class="btn btn-primary" id="empty-order">${icon('plus', 16)} ${L('New order', 'Nouvelle commande')}</button>` : '')}`.s;
      tableBox.querySelector('#empty-order')?.addEventListener('click', () => openOrderModal(ctx));
      return;
    }
    const pages = Math.max(1, Math.ceil(res.total / res.pageSize));
    tableBox.innerHTML = html`<div class="table-wrap"><table class="table">
      <thead><tr><th>${L('Order', 'Commande')}</th><th>${L('Date', 'Date')}</th><th>${L('Customer', 'Client')}</th><th>${L('Channel', 'Canal')}</th><th class="num">${L('Total', 'Total')}</th><th class="num">${L('Due', 'Reste dû')}</th><th>${L('Status', 'Statut')}</th><th>${L('Payment', 'Paiement')}</th></tr></thead>
      <tbody>${res.items.map((o) => html`<tr class="clickable" data-order="${o.id}">
        <td><strong>${o.number}</strong><span class="sub">${o.store_name || ''}${o.cashier_name ? ` · ${o.cashier_name}` : ''}</span></td>
        <td class="nowrap">${dateTime(o.created_at)}</td>
        <td>${o.customer_name || html`<span class="muted">${L('Walk-in', 'Passage')}</span>`}</td>
        <td>${t('channels', o.channel)}</td>
        <td class="num"><strong>${money(o.total, cur)}</strong><span class="sub">${num(o.items_count)} ${L('item(s)', 'article(s)')}</span></td>
        <td class="num">${o.due > 0 ? html`<span style="color:var(--danger);font-weight:700">${money(o.due, cur)}</span>` : html`<span class="muted">—</span>`}</td>
        <td>${orderBadge(o.status)}</td>
        <td>${paymentBadge(o.payment_status)}</td>
      </tr>`)}</tbody></table></div>
      ${pages > 1 ? html`<div class="row between mt-3"><span class="muted small">${L(`Page ${res.page} of ${pages}`, `Page ${res.page} sur ${pages}`)}</span>
        <div class="row gap-2"><button type="button" class="btn btn-secondary btn-sm" data-page="${res.page - 1}" ${res.page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 14)} ${L('Previous', 'Précédent')}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-page="${res.page + 1}" ${res.page >= pages ? 'disabled' : ''}>${L('Next', 'Suivant')} ${icon('chevronRight', 14)}</button></div></div>` : ''}`.s;
    tableBox.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate('/app/orders/' + row.getAttribute('data-order'))));
    tableBox.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => { f.page = Number(b.getAttribute('data-page')); refresh(); }));
  }

  el.querySelector('#o-search').addEventListener('input', debounce((ev) => { f.search = ev.target.value; f.page = 1; refresh(); }, 250));
  el.querySelector('#o-status').addEventListener('change', (ev) => { f.status = ev.target.value; f.page = 1; refresh(); });
  el.querySelector('#o-pay').addEventListener('change', (ev) => { f.payment_status = ev.target.value; f.page = 1; refresh(); });
  el.querySelector('#o-channel').addEventListener('change', (ev) => { f.channel = ev.target.value; f.page = 1; refresh(); });
  bindPeriod(el, (value) => { setPeriod(value); f.page = 1; refresh(); });
  el.querySelector('#btn-new-order')?.addEventListener('click', () => openOrderModal(ctx));

  await refresh();
  if (wantNew && can('pos.sell')) {
    history.replaceState({}, '', '/app/orders');
    openOrderModal(ctx);
  }
  void methods;
}

/* ============================ New manual order ============================ */

async function openOrderModal(ctx) {
  let products = [];
  let customers = [];
  try {
    const [pr, cu] = await Promise.all([
      get('/api/biz/products?pageSize=100&sort=name'),
      get('/api/biz/customers').catch(() => ({ items: [] }))
    ]);
    products = pr.items || [];
    customers = cu.items || [];
  } catch (err) { toast(errMessage(err), 'error'); return; }
  if (!products.length) { toast(L('Add products first to create an order.', 'Ajoutez d\'abord des produits pour créer une commande.'), 'info'); return; }
  const stores = storesList();
  const today = state.current?.today || new Date().toISOString().slice(0, 10);
  const lines = [{ product_id: '', variant_id: '', qty: 1, unit_price: '' }];
  const cache = new Map();

  const modal = openModal({
    title: L('New order', 'Nouvelle commande'),
    size: 'lg',
    content: html`<form id="ord-form" novalidate>
      <div data-ord-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label>${L('Customer', 'Client')}</label>
          <select class="select" name="customer_id"><option value="">${L('Walk-in customer', 'Client de passage')}</option>
            ${customers.map((c) => html`<option value="${c.id}">${c.name}${c.phone ? ` · ${c.phone}` : ''}</option>`)}
          </select></div>
        <div class="field"><label>${L('Store', 'Boutique')}</label>
          <select class="select" name="store_id">${stores.map((s) => html`<option value="${s.id}" ${s.is_default ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
        <div class="field"><label>${L('Channel', 'Canal')}</label>
          <select class="select" name="channel">
            ${['order', 'phone', 'whatsapp', 'online'].map((c) => html`<option value="${c}">${t('channels', c)}</option>`)}
          </select></div>
        <div class="field"><label>${L('Order discount (optional)', 'Remise sur la commande (optionnel)')}</label>
          <input class="input" name="discount" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></div>
      </div>
      <div class="strong mb-1">${L('Products', 'Produits')}</div>
      <div id="ord-lines"></div>
      <button type="button" class="btn btn-secondary btn-sm mt-1" id="ord-add">${icon('plus', 14)} ${L('Add a product', 'Ajouter un produit')}</button>
      <div class="field mt-3"><label>${L('Note for the order (optional)', 'Note pour la commande (optionnel)')}</label>
        <input class="input" name="note" maxlength="500" placeholder="${L('e.g. Deliver on Saturday, customer will pick up…', 'ex. Livraison samedi, le client passe récupérer…')}"></div>
      <div class="hint">${L('The order is saved as Pending. Stock is deducted and payments are recorded when you complete it.', 'La commande est enregistrée En attente. Le stock est déduit et les paiements enregistrés lors de sa finalisation.')}</div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="ord-save">${L('Create order', 'Créer la commande')}</button>`
  });
  const form = modal.el.querySelector('#ord-form');
  const box = modal.el.querySelector('#ord-lines');
  const errBox = modal.el.querySelector('[data-ord-err]');

  const drawLines = () => {
    box.innerHTML = lines.map((l, i) => {
      const detail = l.product_id ? cache.get(Number(l.product_id)) : null;
      const variants = detail?.variants || [];
      return html`<div data-line="${i}" style="display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.9fr) 70px 110px auto;gap:8px;margin-bottom:8px;align-items:start">
        <select class="select select-sm" data-lf="product_id" aria-label="${L('Product', 'Produit')}">
          <option value="">${L('Choose a product…', 'Choisir un produit…')}</option>
          ${products.map((p) => html`<option value="${p.id}" ${Number(l.product_id) === p.id ? raw('selected') : ''}>${p.name} — ${money(p.price, biz().currency)}</option>`)}
        </select>
        ${variants.length ? html`<select class="select select-sm" data-lf="variant_id" aria-label="${L('Variant', 'Variante')}">
            <option value="">${L('Variant…', 'Variante…')}</option>
            ${variants.map((v) => html`<option value="${v.id}" ${Number(l.variant_id) === v.id ? raw('selected') : ''}>${v.name} — ${money(v.price, biz().currency)}</option>`)}
          </select>` : html`<div class="input input-sm" style="background:var(--surface-2);display:flex;align-items:center;color:var(--muted);height:34px">${l.product_id ? L('No variants', 'Sans variante') : '—'}</div>`}
        <input class="input input-sm" data-lf="qty" type="number" min="1" step="1" inputmode="numeric" value="${l.qty}" aria-label="${L('Quantity', 'Quantité')}" placeholder="${L('Qty', 'Qté')}">
        <input class="input input-sm" data-lf="unit_price" type="number" min="0" step="any" inputmode="decimal" value="${l.unit_price}" aria-label="${L('Unit price', 'Prix unitaire')}" placeholder="${L('Price', 'Prix')}">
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
      lines[i].unit_price = p ? p.price : '';
      if (pid && !cache.has(pid)) {
        try { cache.set(pid, await get('/api/biz/products/' + pid)); } catch { /* no variants */ }
      }
      drawLines();
    } else if (fld === 'variant_id') {
      lines[i].variant_id = ev.target.value ? Number(ev.target.value) : '';
      const v = cache.get(Number(lines[i].product_id))?.variants?.find((x) => x.id === Number(lines[i].variant_id));
      if (v) lines[i].unit_price = v.price;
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
    if (!lines.length) lines.push({ product_id: '', variant_id: '', qty: 1, unit_price: '' });
    drawLines();
  });
  modal.el.querySelector('#ord-add').addEventListener('click', () => { lines.push({ product_id: '', variant_id: '', qty: 1, unit_price: '' }); drawLines(); });

  modal.el.querySelector('#ord-save').addEventListener('click', async () => {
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
      if (l.unit_price !== '' && l.unit_price !== null && Number.isFinite(Number(l.unit_price))) item.unit_price = Number(l.unit_price);
      items.push(item);
    }
    if (!items.length) return show(L('Add at least one product to the order.', 'Ajoutez au moins un produit à la commande.'));
    const btn = modal.el.querySelector('#ord-save');
    btn.disabled = true;
    try {
      const res = await post('/api/biz/orders', {
        store_id: Number(form.elements.store_id.value),
        customer_id: form.elements.customer_id.value ? Number(form.elements.customer_id.value) : null,
        channel: form.elements.channel.value,
        discount: form.elements.discount.value === '' ? 0 : Number(form.elements.discount.value),
        note: form.elements.note.value.trim(),
        items
      });
      modal.close();
      toast(L(`Order ${res.order.number} created.`, `Commande ${res.order.number} créée.`));
      ctx.navigate('/app/orders/' + res.order.id);
    } catch (err) {
      btn.disabled = false;
      show(errMessage(err));
    }
  });
  void today;
}

/* ============================ Detail ============================ */

async function renderDetail(el, ctx) {
  mount(el, spinner(L('Loading order…', 'Chargement de la commande…')));
  let detail;
  try {
    detail = await get('/api/biz/orders/' + ctx.id);
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div><a class="btn btn-secondary" href="/app/orders">${L('Back to orders', 'Retour aux commandes')}</a></div>`);
    return;
  }
  const o = detail.order;
  const cur = biz().currency;
  const manage = can('orders.manage');
  const remaining = Math.max(0, Math.round((o.total - o.refunded) * 100) / 100);
  // Pending orders have no payment yet: show the full total as still to collect.
  const dueDisplay = o.status === 'pending' ? remaining : o.due;
  const salePayments = detail.payments.filter((p) => p.kind === 'sale');
  const refundPayments = detail.payments.filter((p) => p.kind === 'refund');

  mount(el, html`<div>
    <a class="auth-back" href="/app/orders">${icon('arrowLeft', 15)} ${L('Back to orders', 'Retour aux commandes')}</a>
    ${pageHead(
      html`${o.number} ${orderBadge(o.status)} ${paymentBadge(o.payment_status)}`,
      `${dateTime(o.created_at)} · ${t('channels', o.channel)} · ${o.store_name || ''}`,
      html`
        <button type="button" class="btn btn-secondary" id="btn-receipt">${icon('printer', 16)} ${L('Receipt / invoice', 'Ticket / facture')}</button>
        ${manage && o.status === 'pending' ? html`<button type="button" class="btn btn-primary" id="btn-complete">${icon('check', 16)} ${L('Complete order', 'Finaliser la commande')}</button>` : ''}
        ${manage && o.status === 'completed' && o.due > 0 ? html`<button type="button" class="btn btn-primary" id="btn-pay">${icon('wallet', 16)} ${L('Add payment', 'Encaisser un paiement')}</button>` : ''}
        ${manage && o.status === 'completed' && remaining > 0 ? html`<button type="button" class="btn btn-secondary" id="btn-refund">${icon('refresh', 16)} ${L('Refund', 'Rembourser')}</button>` : ''}
        ${manage && o.status === 'pending' ? html`<button type="button" class="btn btn-danger-soft" id="btn-cancel">${icon('x', 16)} ${L('Cancel order', 'Annuler la commande')}</button>` : ''}
      `
    )}
    <div class="detail-grid">
      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Items', 'Articles')}</div><span class="muted small">${num(o.items_count)} ${L('item(s)', 'article(s)')}</span></div>
          <div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Product', 'Produit')}</th><th class="num">${L('Qty', 'Qté')}</th><th class="num">${L('Unit price', 'Prix unitaire')}</th><th class="num">${L('Discount', 'Remise')}</th><th class="num">${L('Total', 'Total')}</th></tr></thead>
            <tbody>${detail.items.map((it) => html`<tr>
              <td><strong>${it.name}</strong><span class="sub">${it.sku || '—'}</span></td>
              <td class="num">${num(it.qty)}</td><td class="num">${money(it.unit_price, cur)}</td>
              <td class="num">${it.discount ? `− ${money(it.discount, cur)}` : '—'}</td><td class="num"><strong>${money(it.total, cur)}</strong></td>
            </tr>`)}</tbody>
          </table></div>
        </div>

        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Payments', 'Paiements')}</div></div>
          ${detail.payments.length === 0
            ? html`<div class="card-body muted small">${o.status === 'pending' ? L('No payment yet. Payments are recorded when the order is completed.', 'Aucun paiement. Les paiements sont enregistrés à la finalisation.') : L('No payment recorded for this order.', 'Aucun paiement enregistré pour cette commande.')}</div>`
            : html`<div class="list-rows">${detail.payments.map((p) => html`<div class="list-row">
                <span class="stat-ico ${p.direction === 'in' ? '' : 'danger'}" style="width:32px;height:32px">${icon(p.direction === 'in' ? 'wallet' : 'refresh', 15)}</span>
                <div class="lr-main"><div class="lr-title">${t('methods', p.method)} <span class="badge ${p.direction === 'in' ? 'tone-success' : 'tone-info'}">${p.direction === 'in' ? L('Received', 'Reçu') : L('Refunded', 'Remboursé')}</span></div>
                  <div class="lr-sub">${dateTime(p.created_at)}${p.user_name ? ` · ${p.user_name}` : ''}${p.reference ? ` · ${L('ref', 'réf')} ${p.reference}` : ''}</div></div>
                <div class="lr-side"><div class="lr-amount" style="color:${p.direction === 'in' ? 'var(--success)' : 'var(--danger)'}">${p.direction === 'in' ? '+' : '−'} ${money(p.amount, cur)}</div></div>
              </div>`)}</div>`}
        </div>

        ${detail.refunds.length ? html`<div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Refunds', 'Remboursements')}</div></div>
          <div class="list-rows">${detail.refunds.map((r) => html`<div class="list-row">
            <span class="stat-ico danger" style="width:32px;height:32px">${icon('refresh', 15)}</span>
            <div class="lr-main"><div class="lr-title">${money(r.amount, cur)}${r.restock ? html` <span class="badge tone-info">${L('Stock returned', 'Stock réintégré')}</span>` : ''}</div>
              <div class="lr-sub">${dateTime(r.created_at)}${r.user_name ? ` · ${r.user_name}` : ''}${r.reason ? ` · ${r.reason}` : ''}</div></div>
          </div>`)}</div>
        </div>` : ''}

        ${o.note ? html`<div class="card"><div class="card-head bordered"><div class="card-title">${L('Note', 'Note')}</div></div><div class="card-body" style="white-space:pre-line">${o.note}</div></div>` : ''}
      </div>

      <div class="detail-col">
        <div class="card"><div class="card-body">
          <div class="subtotal-box">
            <div class="tot-row"><span>${L('Subtotal', 'Sous-total')}</span><span>${money(o.subtotal, cur)}</span></div>
            ${o.discount ? html`<div class="tot-row"><span>${L('Discount', 'Remise')}</span><span>− ${money(o.discount, cur)}</span></div>` : ''}
            ${o.tax ? html`<div class="tot-row"><span>${L('Tax', 'Taxe')} (${num(o.tax_rate, 2)}%)</span><span>${money(o.tax, cur)}</span></div>` : ''}
            <div class="tot-row total"><span>${L('Total', 'Total')}</span><span>${money(o.total, cur)}</span></div>
          </div>
          <dl class="kv mt-3">
            <dt>${L('Paid', 'Payé')}</dt><dd>${money(o.paid, cur)}</dd>
            ${o.refunded ? html`<dt>${L('Refunded', 'Remboursé')}</dt><dd>− ${money(o.refunded, cur)}</dd>` : ''}
            ${o.change ? html`<dt>${L('Change given', 'Monnaie rendue')}</dt><dd>${money(o.change, cur)}</dd>` : ''}
            <dt>${L('Balance due', 'Reste à payer')}</dt><dd style="color:${dueDisplay > 0 ? 'var(--danger)' : 'var(--success)'}">${money(dueDisplay, cur)}</dd>
            ${o.gross_profit !== undefined ? html`<dt>${L('Gross profit', 'Bénéfice brut')}</dt><dd>${money(o.gross_profit, cur)}</dd>` : ''}
          </dl>
        </div></div>

        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Customer', 'Client')}</div>${detail.customer && can('customers.view') ? html`<a class="btn btn-ghost btn-sm" href="/app/customers/${detail.customer.id}">${L('View', 'Voir')} ${icon('chevronRight', 14)}</a>` : ''}</div>
          <div class="card-body">
            ${detail.customer ? html`<dl class="kv">
                <dt>${L('Name', 'Nom')}</dt><dd>${detail.customer.name}</dd>
                ${detail.customer.phone ? html`<dt>${L('Phone', 'Téléphone')}</dt><dd>${detail.customer.phone}</dd>` : ''}
                ${detail.customer.email ? html`<dt>${L('Email', 'Email')}</dt><dd>${detail.customer.email}</dd>` : ''}
                ${detail.customer.address ? html`<dt>${L('Address', 'Adresse')}</dt><dd>${detail.customer.address}</dd>` : ''}
              </dl>` : html`<div class="muted small">${L('Walk-in customer (not linked to a customer profile).', 'Client de passage (non lié à une fiche client).')}</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Details', 'Détails')}</div></div>
          <div class="card-body"><dl class="kv">
            <dt>${L('Store', 'Boutique')}</dt><dd>${o.store_name || '—'}</dd>
            <dt>${L('Cashier', 'Caissier')}</dt><dd>${o.cashier_name || '—'}</dd>
            <dt>${L('Channel', 'Canal')}</dt><dd>${t('channels', o.channel)}</dd>
            <dt>${L('Created', 'Créée')}</dt><dd>${dateTime(o.created_at)}</dd>
            ${o.completed_at ? html`<dt>${L('Completed', 'Finalisée')}</dt><dd>${dateTime(o.completed_at)}</dd>` : ''}
            ${o.cancelled_at ? html`<dt>${L('Cancelled', 'Annulée')}</dt><dd>${dateTime(o.cancelled_at)}</dd>` : ''}
          </dl></div>
        </div>
      </div>
    </div>
  </div>`);

  el.querySelector('#btn-receipt').addEventListener('click', () => openReceiptModal(detail, biz()));

  el.querySelector('#btn-complete')?.addEventListener('click', () => {
    const modal = openModal({
      title: `${L('Complete order', 'Finaliser la commande')} ${o.number}`,
      size: 'sm',
      content: html`<form id="cmp-form" novalidate>
        <div data-m-err class="hidden"></div>
        <p class="muted small mb-2">${L('Stock will be deducted from', 'Le stock sera déduit de')} ${o.store_name || ''}. ${L('Total to collect:', 'Total à encaisser :')} <strong>${money(o.total, cur)}</strong></p>
        <div class="field"><label>${L('Payment method', 'Moyen de paiement')}</label>
          <select class="select" name="method">${(state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit').map((m) => html`<option value="${m.id}">${t('methods', m.id)}</option>`)}</select></div>
        <div class="field"><label>${L('Amount received', 'Montant reçu')}</label>
          <input class="input" name="amount" type="number" min="0" step="any" inputmode="decimal" value="${o.total}">
          <span class="hint">${o.customer_id ? L('Leave less than the total to record a credit sale on the customer\'s account.', 'Laissez moins que le total pour enregistrer une vente à crédit sur le compte du client.') : L('A customer is required for a credit sale: the amount must cover the total.', 'Un client est requis pour une vente à crédit : le montant doit couvrir le total.')}</span></div>
        <div class="field"><label>${L('Reference (optional)', 'Référence (optionnel)')}</label><input class="input" name="reference" maxlength="120"></div>
      </form>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
        <button type="button" class="btn btn-primary" id="cmp-save">${L('Complete & collect', 'Finaliser et encaisser')}</button>`
    });
    modal.el.querySelector('#cmp-save').addEventListener('click', async () => {
      const form = modal.el.querySelector('#cmp-form');
      const errBox = form.querySelector('[data-m-err]');
      const amount = Number(form.elements.amount.value);
      if (!Number.isFinite(amount) || amount < 0) { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(L('Enter a valid amount.', 'Saisissez un montant valide.'))}</div></div>`; errBox.classList.remove('hidden'); return; }
      const btn = modal.el.querySelector('#cmp-save'); btn.disabled = true;
      try {
        await post(`/api/biz/orders/${o.id}/complete`, { payments: amount > 0 ? [{ method: form.elements.method.value, amount, reference: form.elements.reference.value.trim() }] : [] });
        modal.close(); toast(L('Order completed.', 'Commande finalisée.')); ctx.reload();
      } catch (err) { btn.disabled = false; errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(errMessage(err))}</div></div>`; errBox.classList.remove('hidden'); }
    });
  });

  el.querySelector('#btn-pay')?.addEventListener('click', () => {
    const modal = openModal({
      title: L('Add payment', 'Encaisser un paiement'),
      size: 'sm',
      content: html`<form id="pay-form" novalidate>
        <div data-m-err class="hidden"></div>
        <p class="muted small mb-2">${L('Balance due:', 'Reste à payer :')} <strong>${money(o.due, cur)}</strong></p>
        <div class="field"><label>${L('Amount', 'Montant')}</label><input class="input" name="amount" type="number" min="0.01" step="any" inputmode="decimal" value="${o.due}"></div>
        <div class="field"><label>${L('Payment method', 'Moyen de paiement')}</label>
          <select class="select" name="method">${(state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit').map((m) => html`<option value="${m.id}">${t('methods', m.id)}</option>`)}</select></div>
        <div class="field"><label>${L('Reference (optional)', 'Référence (optionnel)')}</label><input class="input" name="reference" maxlength="120"></div>
      </form>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
        <button type="button" class="btn btn-primary" id="pay-save">${L('Record payment', 'Enregistrer le paiement')}</button>`
    });
    modal.el.querySelector('#pay-save').addEventListener('click', async () => {
      const form = modal.el.querySelector('#pay-form');
      const errBox = form.querySelector('[data-m-err]');
      const btn = modal.el.querySelector('#pay-save'); btn.disabled = true;
      try {
        await post(`/api/biz/orders/${o.id}/payments`, { amount: Number(form.elements.amount.value), method: form.elements.method.value, reference: form.elements.reference.value.trim() });
        modal.close(); toast(L('Payment recorded.', 'Paiement enregistré.')); ctx.reload();
      } catch (err) { btn.disabled = false; errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(errMessage(err))}</div></div>`; errBox.classList.remove('hidden'); }
    });
  });

  el.querySelector('#btn-refund')?.addEventListener('click', () => {
    const modal = openModal({
      title: `${L('Refund', 'Rembourser')} ${o.number}`,
      size: 'sm',
      content: html`<form id="ref-form" novalidate>
        <div data-m-err class="hidden"></div>
        <p class="muted small mb-2">${L('Refundable balance:', 'Solde remboursable :')} <strong>${money(remaining, cur)}</strong></p>
        <div class="field"><label>${L('Refund amount', 'Montant du remboursement')}</label><input class="input" name="amount" type="number" min="0.01" step="any" inputmode="decimal" value="${remaining}"></div>
        <div class="field"><label>${L('Refund method', 'Moyen de remboursement')}</label>
          <select class="select" name="method">${(state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit').map((m) => html`<option value="${m.id}">${t('methods', m.id)}</option>`)}</select></div>
        <div class="field"><label>${L('Reason', 'Motif')}</label><input class="input" name="reason" maxlength="300" placeholder="${L('e.g. Damaged item, customer changed mind', 'ex. Article abîmé, le client a changé d\'avis')}"></div>
        <label class="check"><input type="checkbox" name="restock" checked> ${L('Return the items to stock (full refund only)', 'Remettre les articles en stock (remboursement total uniquement)')}</label>
        <div class="hint mt-1">${L('A partial refund keeps the order open for the remaining balance. A full refund marks it as refunded.', 'Un remboursement partiel laisse la commande ouverte pour le solde restant. Un remboursement total la marque comme remboursée.')}</div>
      </form>`,
      footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
        <button type="button" class="btn btn-danger" id="ref-save">${L('Confirm refund', 'Confirmer le remboursement')}</button>`
    });
    modal.el.querySelector('#ref-save').addEventListener('click', async () => {
      const form = modal.el.querySelector('#ref-form');
      const errBox = form.querySelector('[data-m-err]');
      const btn = modal.el.querySelector('#ref-save'); btn.disabled = true;
      try {
        await post(`/api/biz/orders/${o.id}/refund`, {
          amount: Number(form.elements.amount.value), method: form.elements.method.value,
          reason: form.elements.reason.value.trim(), restock: form.elements.restock.checked
        });
        modal.close(); toast(L('Refund recorded.', 'Remboursement enregistré.')); ctx.reload();
      } catch (err) { btn.disabled = false; errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(errMessage(err))}</div></div>`; errBox.classList.remove('hidden'); }
    });
  });

  el.querySelector('#btn-cancel')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Cancel this order?', 'Annuler cette commande ?'),
      message: L('The pending order will be cancelled. It has no effect on stock or payments since nothing was collected yet.', 'La commande en attente sera annulée. Aucun effet sur le stock ou les paiements puisque rien n\'a encore été encaissé.'),
      confirmLabel: L('Cancel order', 'Annuler la commande'), cancelLabel: L('Keep it', 'La conserver'), tone: 'danger'
    });
    if (!ok) return;
    try { await post(`/api/biz/orders/${o.id}/cancel`, {}); toast(L('Order cancelled.', 'Commande annulée.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  });
  void salePayments; void refundPayments;
}
