// Inventory: stock levels, alerts, movement history and inter-store transfers.
import { get, post } from '../api.js';
import { can, biz, storesList } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, emptyState, errMessage, toast, openModal, spinner, esc, dateShort
} from '../ui.js';
import { openAdjustModal } from './products.js';

export default async function renderInventory(el, ctx) {
  mount(el, spinner(L('Loading inventory…', 'Chargement du stock…')));
  const qs = new URLSearchParams(location.search);
  let tab = ['levels', 'low', 'movements', 'transfers'].includes(qs.get('tab')) ? qs.get('tab') : 'levels';

  let products = [];
  let moves = [];
  let transfers = { items: [], enabled: false };
  let report = null;
  try {
    const [pr, mv, tr, rep] = await Promise.all([
      get('/api/biz/products?pageSize=100&sort=name').catch(() => ({ items: [], total: 0 })),
      get('/api/biz/inventory/movements?limit=200').catch(() => ({ items: [] })),
      can('stores.view') ? get('/api/biz/transfers').catch(() => ({ items: [], enabled: false })) : Promise.resolve({ items: [], enabled: false }),
      get('/api/biz/reports/inventory').catch(() => null)
    ]);
    products = pr.items || [];
    moves = mv.items || [];
    transfers = tr;
    report = rep;
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }

  const cur = biz().currency;
  const totalUnits = products.reduce((a, p) => a + p.stock, 0);
  const valCost = report ? report.totals.valuationCost : products.reduce((a, p) => a + p.stock * p.cost_price, 0);
  const valRetail = report ? report.totals.valuationRetail : products.reduce((a, p) => a + p.stock * p.price, 0);
  const outList = report ? report.outOfStock : products.filter((p) => p.stock <= 0).map((p) => ({ id: p.id, name: p.name, sku: p.sku, stock: p.stock, stock_alert: p.stock_alert }));
  const lowList = report ? report.lowStock : products.filter((p) => p.stock > 0 && p.stock <= p.stock_alert).map((p) => ({ id: p.id, name: p.name, sku: p.sku, stock: p.stock, stock_alert: p.stock_alert }));
  const alertCount = outList.length + lowList.length;
  const canTransfer = transfers.enabled && can('stock.transfer');

  let mvType = 'all';
  let levelSearch = '';

  const statCard = (ico, tone, label, value, sub) => html`<div class="stat-card">
    <div class="stat-top"><span class="stat-label">${label}</span><span class="stat-ico ${tone}">${icon(ico, 17)}</span></div>
    <div class="stat-value">${value}</div><div class="stat-sub"><span>${sub}</span></div></div>`;

  mount(el, html`<div>
    ${pageHead(
      L('Inventory', 'Stock'),
      L('Stock levels, alerts, movements and store transfers.', 'Niveaux de stock, alertes, mouvements et transferts entre boutiques.'),
      html`${canTransfer ? html`<button type="button" class="btn btn-primary" id="btn-transfer">${icon('refresh', 16)} ${L('New transfer', 'Nouveau transfert')}</button>` : ''}`
    )}
    <div class="stat-grid">
      ${statCard('box', '', L('Units in stock', 'Unités en stock'), num(totalUnits), L(`${num(products.length)} active product(s)`, `${num(products.length)} produit(s) actif(s)`))}
      ${statCard('wallet', 'info', L('Stock value at cost', 'Valeur du stock au coût'), money(valCost, cur), L('What your stock cost you', 'Ce que votre stock vous a coûté'))}
      ${statCard('trending', 'purple', L('Retail value', 'Valeur de vente'), money(valRetail, cur), L('Potential margin', 'Marge potentielle') + ' : ' + money(valRetail - valCost, cur))}
      ${statCard('alert', alertCount ? 'danger' : '', L('Stock alerts', 'Alertes de stock'), num(alertCount), `${num(outList.length)} ${L('out of stock', 'en rupture')} · ${num(lowList.length)} ${L('low', 'bas')}`)}
    </div>

    <div class="tabs" role="tablist">
      ${[['levels', L('Stock levels', 'Niveaux de stock'), 'box'], ['low', `${L('Alerts', 'Alertes')}${alertCount ? ` (${alertCount})` : ''}`, 'alert'], ['movements', L('Movements', 'Mouvements'), 'refresh'], ['transfers', L('Transfers', 'Transferts'), 'stores']].map(([id, label, ic]) => html`
        <button type="button" class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${icon(ic, 15)} ${label}</button>`)}
    </div>
    <div id="inv-body"></div>
  </div>`);

  const body = el.querySelector('#inv-body');

  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.getAttribute('data-tab');
    el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    history.replaceState({}, '', '/app/inventory' + (tab === 'levels' ? '' : '?tab=' + tab));
    draw();
  }));
  el.querySelector('#btn-transfer')?.addEventListener('click', () => openTransferModal(ctx, products));

  function statusBadge(p) {
    if (p.stock <= 0) return html`<span class="badge tone-danger">${L('Out of stock', 'Rupture')}</span>`;
    if (p.stock <= p.stock_alert) return html`<span class="badge tone-warning">${L('Low stock', 'Stock bas')}</span>`;
    return html`<span class="badge tone-success">${L('In stock', 'En stock')}</span>`;
  }

  function draw() {
    if (tab === 'levels') {
      if (!products.length) {
        body.innerHTML = html`<div class="card">${emptyState('box', L('No products yet', 'Aucun produit pour le moment'), L('Add products to track their stock here.', 'Ajoutez des produits pour suivre leur stock ici.'), can('products.manage') ? html`<a class="btn btn-primary" href="/app/products?new=1">${icon('plus', 16)} ${L('Add a product', 'Ajouter un produit')}</a>` : '')}</div>`.s;
        return;
      }
      body.innerHTML = html`<div class="card"><div class="card-body">
        <div class="filter-bar">
          <div class="input-wrap">${icon('search', 16)}<input id="lvl-search" class="input" type="search" placeholder="${L('Filter by product, SKU or category…', 'Filtrer par produit, SKU ou catégorie…')}" value="${levelSearch}"></div>
          <span class="muted small">${products.length >= 100 ? L('Showing the first 100 products. Search the full catalog in Products.', 'Affichage des 100 premiers produits. Cherchez dans tout le catalogue via Produits.') : ''}</span>
        </div>
        <div id="lvl-table"></div>
      </div></div>`.s;
      const searchEl = body.querySelector('#lvl-search');
      const tableEl = body.querySelector('#lvl-table');
      const drawRows = () => {
        const q = levelSearch.trim().toLowerCase();
        const list = products.filter((p) => !q || (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q) || (p.category_name || '').toLowerCase().includes(q));
        if (!list.length) { tableEl.innerHTML = html`<div class="table-empty">${L('No product matches this filter.', 'Aucun produit ne correspond à ce filtre.')}</div>`.s; return; }
        tableEl.innerHTML = html`<div class="table-wrap"><table class="table">
          <thead><tr><th>${L('Product', 'Produit')}</th><th>${L('Category', 'Catégorie')}</th><th class="num">${L('In stock', 'En stock')}</th><th class="num">${L('Alert level', 'Seuil')}</th><th class="num">${L('Value at cost', 'Valeur au coût')}</th><th>${L('Status', 'Statut')}</th><th class="actions"></th></tr></thead>
          <tbody>${list.map((p) => html`<tr>
            <td><strong>${p.name}</strong><span class="sub">${p.sku || '—'}</span></td>
            <td>${p.category_name || html`<span class="muted">—</span>`}</td>
            <td class="num"><strong>${num(p.stock)}</strong></td>
            <td class="num">${num(p.stock_alert)}</td>
            <td class="num">${money(p.stock * p.cost_price, cur)}</td>
            <td>${statusBadge(p)}</td>
            <td class="actions">${can('inventory.adjust') ? html`<button type="button" class="btn btn-soft btn-sm" data-adjust="${p.id}">${icon('sliders', 14)} ${L('Adjust', 'Ajuster')}</button>` : ''}</td>
          </tr>`)}</tbody></table></div>`.s;
        tableEl.querySelectorAll('[data-adjust]').forEach((b) => b.addEventListener('click', () => openAdjustModal(Number(b.getAttribute('data-adjust')), { onDone: () => ctx.reload() })));
      };
      searchEl.addEventListener('input', () => { levelSearch = searchEl.value; drawRows(); });
      drawRows();
      return;
    }

    if (tab === 'low') {
      body.innerHTML = html`<div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Low stock', 'Stock bas')}</div><div class="card-sub">${L('Products at or below their alert level', 'Produits au niveau ou sous leur seuil d\'alerte')}</div></div><span class="badge ${lowList.length ? 'tone-warning' : 'tone-neutral'}">${num(lowList.length)}</span></div>
          ${lowList.length === 0
            ? html`<div class="card-body"><div class="alert tone-success" style="margin:0">${icon('check', 17)}<div>${L('No product is low on stock.', 'Aucun produit n\'est en stock bas.')}</div></div></div>`
            : html`<div class="table-wrap"><table class="table"><thead><tr><th>${L('Product', 'Produit')}</th><th class="num">${L('Stock', 'Stock')}</th><th class="num">${L('Alert', 'Seuil')}</th><th class="actions"></th></tr></thead>
                <tbody>${lowList.map((p) => html`<tr><td><strong>${p.name}</strong><span class="sub">${p.sku || '—'}</span></td><td class="num"><span class="badge tone-warning">${num(p.stock)}</span></td><td class="num">${num(p.stock_alert)}</td><td class="actions">${can('inventory.adjust') ? html`<button type="button" class="btn btn-soft btn-sm" data-adjust="${p.id}">${icon('sliders', 14)} ${L('Restock', 'Réapprovisionner')}</button>` : ''}</td></tr>`)}</tbody></table></div>`}
        </div>
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Out of stock', 'En rupture')}</div><div class="card-sub">${L('These products cannot be sold right now', 'Ces produits ne peuvent pas être vendus actuellement')}</div></div><span class="badge ${outList.length ? 'tone-danger' : 'tone-neutral'}">${num(outList.length)}</span></div>
          ${outList.length === 0
            ? html`<div class="card-body"><div class="alert tone-success" style="margin:0">${icon('check', 17)}<div>${L('Every product is available for sale.', 'Tous les produits sont disponibles à la vente.')}</div></div></div>`
            : html`<div class="list-rows">${outList.map((p) => html`<div class="list-row">
                <span class="stat-ico danger" style="width:32px;height:32px">${icon('alert', 15)}</span>
                <div class="lr-main"><div class="lr-title">${p.name}</div><div class="lr-sub">${p.sku || '—'}</div></div>
                <div class="lr-side">${can('inventory.adjust') ? html`<button type="button" class="btn btn-soft btn-sm" data-adjust="${p.id}">${icon('sliders', 14)} ${L('Restock', 'Réapprovisionner')}</button>` : ''}</div>
              </div>`)}</div>`}
        </div>
      </div>`.s;
      body.querySelectorAll('[data-adjust]').forEach((b) => b.addEventListener('click', () => openAdjustModal(Number(b.getAttribute('data-adjust')), { onDone: () => ctx.reload() })));
      return;
    }

    if (tab === 'movements') {
      const types = ['all', 'sale', 'purchase', 'return', 'adjustment', 'transfer_in', 'transfer_out', 'initial'];
      body.innerHTML = html`<div class="card"><div class="card-body">
        <div class="chips mb-2">${types.map((ty) => html`<button type="button" class="chip ${mvType === ty ? 'active' : ''}" data-mtype="${ty}">${ty === 'all' ? L('All', 'Tous') : t('movements', ty)}</button>`)}</div>
        <div id="mv-table"></div>
      </div></div>`.s;
      const drawMoves = () => {
        const list = moves.filter((m) => mvType === 'all' || m.type === mvType);
        const tableEl = body.querySelector('#mv-table');
        if (!list.length) {
          tableEl.innerHTML = html`<div class="table-empty">${L('No stock movement recorded yet.', 'Aucun mouvement de stock enregistré.')}</div>`.s;
          return;
        }
        const tone = (ty) => ty === 'sale' || ty === 'transfer_out' ? 'tone-neutral' : ty === 'adjustment' ? 'tone-warning' : ty === 'return' ? 'tone-info' : 'tone-success';
        tableEl.innerHTML = html`<div class="table-wrap"><table class="table">
          <thead><tr><th>${L('Date', 'Date')}</th><th>${L('Product', 'Produit')}</th><th>${L('Store', 'Boutique')}</th><th>${L('Type', 'Type')}</th><th class="num">${L('Qty', 'Qté')}</th><th>${L('By', 'Par')}</th><th>${L('Note', 'Note')}</th></tr></thead>
          <tbody>${list.map((m) => html`<tr>
            <td class="nowrap">${dateShort(m.created_at)}</td>
            <td><strong>${m.product_name}</strong><span class="sub">${m.sku || '—'}${m.variant_id ? ` · ${L('variant', 'variante')} #${m.variant_id}` : ''}</span></td>
            <td>${m.store_name || '—'}</td>
            <td><span class="badge ${tone(m.type)}">${t('movements', m.type)}</span></td>
            <td class="num"><strong style="color:${m.quantity >= 0 ? 'var(--success)' : 'var(--danger)'}">${m.quantity > 0 ? '+' : ''}${num(m.quantity)}</strong></td>
            <td>${m.user_name || '—'}</td>
            <td>${m.note || '—'}</td>
          </tr>`)}</tbody></table></div>
          <div class="muted small mt-2">${L(`Showing the latest ${num(list.length)} movement(s).`, `Affichage des ${num(list.length)} derniers mouvements.`)}</div>`.s;
      };
      body.querySelectorAll('[data-mtype]').forEach((c) => c.addEventListener('click', () => {
        mvType = c.getAttribute('data-mtype');
        body.querySelectorAll('[data-mtype]').forEach((x) => x.classList.toggle('active', x === c));
        drawMoves();
      }));
      drawMoves();
      return;
    }

    // Transfers
    if (!transfers.enabled) {
      body.innerHTML = html`<div class="card feature-lock">
        <div class="empty-ico">${icon('lock', 26)}</div>
        <h3>${L('Store transfers are a Professional feature', 'Les transferts entre boutiques sont une fonctionnalité Professional')}</h3>
        <p class="muted">${L('Move stock from one boutique to another with full traceability. Upgrade your plan to unlock transfers.', 'Déplacez du stock d\'une boutique à une autre avec une traçabilité complète. Passez à un forfait supérieur pour débloquer les transferts.')}</p>
        <div class="mt-2">${can('billing.manage') ? html`<a class="btn btn-primary" href="/app/billing">${icon('star', 15)} ${L('See plans', 'Voir les forfaits')}</a>` : ''}</div>
      </div>`.s;
      return;
    }
    if (!transfers.items.length) {
      body.innerHTML = html`<div class="card">${emptyState('stores', L('No transfers yet', 'Aucun transfert pour le moment'), L('Move products between your boutiques to balance stock.', 'Déplacez des produits entre vos boutiques pour équilibrer le stock.'), can('stock.transfer') ? html`<button type="button" class="btn btn-primary" data-new-transfer>${icon('refresh', 16)} ${L('New transfer', 'Nouveau transfert')}</button>` : '')}</div>`.s;
    } else {
      body.innerHTML = html`<div class="card"><div class="card-body"><div class="table-wrap"><table class="table">
        <thead><tr><th>${L('Date', 'Date')}</th><th>${L('From', 'De')}</th><th>${L('To', 'Vers')}</th><th class="num">${L('Lines', 'Lignes')}</th><th class="num">${L('Units', 'Unités')}</th><th class="num">${L('Value at cost', 'Valeur au coût')}</th><th>${L('By', 'Par')}</th><th>${L('Note', 'Note')}</th></tr></thead>
        <tbody>${transfers.items.map((tr) => html`<tr>
          <td class="nowrap">${dateShort(tr.created_at)}</td><td><strong>${tr.from_store_name}</strong></td><td><strong>${tr.to_store_name}</strong></td>
          <td class="num">${num(tr.item_count)}</td><td class="num">${num(tr.units)}</td><td class="num">${money(tr.value, cur)}</td>
          <td>${tr.user_name || '—'}</td><td>${tr.note || '—'}</td>
        </tr>`)}</tbody></table></div></div></div>`.s;
    }
    body.querySelectorAll('[data-new-transfer]').forEach((b) => b.addEventListener('click', () => openTransferModal(ctx, products)));
  }

  draw();
  // Reached from the Stores page or the dashboard: open the transfer form directly.
  if (qs.get('new') === '1' && canTransfer) {
    history.replaceState({}, '', '/app/inventory?tab=transfers');
    openTransferModal(ctx, products);
  }
}

/* ---------------------------- Transfer modal ---------------------------- */

function openTransferModal(ctx, products) {
  const stores = storesList();
  if (stores.length < 2) {
    toast(L('Create a second store first (Stores section) to transfer stock.', 'Créez d\'abord une deuxième boutique (section Boutiques) pour transférer du stock.'), 'info');
    return;
  }
  let lines = [{ product_id: '', variant_id: '', qty: 1 }];
  const detailCache = new Map();

  const modal = openModal({
    title: L('Transfer stock between stores', 'Transférer du stock entre boutiques'),
    size: 'lg',
    content: html`<form id="tr-form" novalidate>
      <div data-tr-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label>${L('From store (source)', 'Boutique source (de)')}</label>
          <select class="select" name="from_store_id">${stores.map((s, i) => html`<option value="${s.id}" ${i === 0 ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
        <div class="field"><label>${L('To store (destination)', 'Boutique destination (vers)')}</label>
          <select class="select" name="to_store_id">${stores.map((s, i) => html`<option value="${s.id}" ${i === 1 ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
      </div>
      <div class="field"><label>${L('Note (optional)', 'Note (optionnel)')}</label><input class="input" name="note" maxlength="300" placeholder="${L('e.g. Weekly replenishment', 'ex. Réassort hebdomadaire')}"></div>
      <div class="strong mb-1">${L('Products to move', 'Produits à déplacer')}</div>
      <div id="tr-lines"></div>
      <button type="button" class="btn btn-secondary btn-sm mt-1" id="tr-add">${icon('plus', 14)} ${L('Add a product', 'Ajouter un produit')}</button>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="tr-save">${icon('refresh', 15)} ${L('Transfer stock', 'Transférer le stock')}</button>`
  });
  const form = modal.el.querySelector('#tr-form');
  const box = modal.el.querySelector('#tr-lines');
  const errBox = modal.el.querySelector('[data-tr-err]');

  const drawLines = () => {
    box.innerHTML = lines.map((l, i) => {
      const detail = l.product_id ? detailCache.get(Number(l.product_id)) : null;
      const variants = detail?.variants || [];
      const hasVariants = variants.length > 0;
      return html`<div data-tline="${i}" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.9fr) 84px auto;gap:8px;margin-bottom:8px;align-items:start">
        <select class="select select-sm" data-lf="product_id" aria-label="${L('Product', 'Produit')}">
          <option value="">${L('Choose a product…', 'Choisir un produit…')}</option>
          ${(products || []).map((p) => html`<option value="${p.id}" ${Number(l.product_id) === p.id ? raw('selected') : ''}>${p.name}${p.stock > 0 ? ` (×${p.stock})` : ''}</option>`)}
        </select>
        ${hasVariants ? html`<select class="select select-sm" data-lf="variant_id" aria-label="${L('Variant', 'Variante')}">
            <option value="">${L('Variant…', 'Variante…')}</option>
            ${variants.map((v) => html`<option value="${v.id}" ${Number(l.variant_id) === v.id ? raw('selected') : ''}>${v.name}</option>`)}
          </select>` : html`<div class="input input-sm" style="background:var(--surface-2);display:flex;align-items:center;color:var(--muted);height:34px">${l.product_id ? L('No variants', 'Sans variante') : '—'}</div>`}
        <input class="input input-sm" data-lf="qty" type="number" min="1" step="1" inputmode="numeric" value="${l.qty}" aria-label="${L('Quantity', 'Quantité')}">
        <button type="button" class="btn btn-ghost btn-icon btn-sm" data-tr-del="${i}" title="${L('Remove line', 'Retirer la ligne')}">${icon('x', 15)}</button>
      </div>`;
    }).join('');
  };
  void form;
  box.addEventListener('change', async (ev) => {
    const row = ev.target.closest('[data-tline]');
    const fld = ev.target.getAttribute('data-lf');
    if (!row || !fld) return;
    const i = Number(row.getAttribute('data-tline'));
    if (fld === 'product_id') {
      const pid = ev.target.value ? Number(ev.target.value) : '';
      lines[i].product_id = pid;
      lines[i].variant_id = '';
      if (pid && !detailCache.has(pid)) {
        try { detailCache.set(pid, await get('/api/biz/products/' + pid)); } catch { /* treat as no variants */ }
      }
      drawLines();
    } else if (fld === 'variant_id') {
      lines[i].variant_id = ev.target.value ? Number(ev.target.value) : '';
    } else if (fld === 'qty') {
      lines[i].qty = ev.target.value;
    }
  });
  box.addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-tline]');
    const fld = ev.target.getAttribute('data-lf');
    if (row && fld && fld !== 'product_id' && fld !== 'variant_id') lines[Number(row.getAttribute('data-tline'))][fld] = ev.target.value;
  });
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-tr-del]');
    if (!b) return;
    lines.splice(Number(b.getAttribute('data-tr-del')), 1);
    if (lines.length === 0) lines.push({ product_id: '', variant_id: '', qty: 1 });
    drawLines();
  });
  modal.el.querySelector('#tr-add').addEventListener('click', () => { lines.push({ product_id: '', variant_id: '', qty: 1 }); drawLines(); });

  drawLines();

  modal.el.querySelector('#tr-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const fromId = Number(form.elements.from_store_id.value);
    const toId = Number(form.elements.to_store_id.value);
    if (fromId === toId) return show(L('Source and destination stores must be different.', 'La boutique source et la boutique destination doivent être différentes.'));
    const items = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.product_id) continue;
      const qty = Number(l.qty);
      if (!Number.isInteger(qty) || qty < 1) return show(L(`Line ${i + 1}: enter a whole quantity of at least 1.`, `Ligne ${i + 1} : saisissez une quantité entière d'au moins 1.`));
      const detail = detailCache.get(Number(l.product_id));
      if (detail?.variants?.length && !l.variant_id) return show(L(`Line ${i + 1}: choose a variant for "${detail.product.name}".`, `Ligne ${i + 1} : choisissez une variante pour « ${detail.product.name} ».`));
      items.push({ product_id: Number(l.product_id), variant_id: l.variant_id ? Number(l.variant_id) : 0, qty });
    }
    if (!items.length) return show(L('Add at least one product to transfer.', 'Ajoutez au moins un produit à transférer.'));
    const btn = modal.el.querySelector('#tr-save');
    btn.disabled = true;
    try {
      await post('/api/biz/transfers', { from_store_id: fromId, to_store_id: toId, note: form.elements.note.value.trim(), items });
      modal.close();
      toast(L('Transfer completed. Stock levels updated.', 'Transfert effectué. Stocks mis à jour.'));
      ctx.reload();
    } catch (err) {
      btn.disabled = false;
      show(errMessage(err));
    }
  });
}

