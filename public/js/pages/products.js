// Product catalog: CRUD, variants, images, stock adjustments, CSV import/export.
import { get, post, patch, del, download } from '../api.js';
import { state, can, biz, storesList, hasFeature } from '../store.js';
import { L } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, emptyState, errMessage, toast, openModal, confirmDialog,
  spinner, debounce, readFileAsDataUrl, esc
} from '../ui.js';

const SAMPLE_CSV = 'Name,SKU,Barcode,Category,Cost Price,Price,Stock,Low Stock Alert\nT-shirt cotton,TS-001,1234567890123,Vêtements,2500,5000,12,3\nSac à main cuir,SAC-010,,Accessoires,8000,15000,5,2';

function errHtml(msg) {
  return `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(msg)}</div></div>`;
}

export default async function renderProducts(el, ctx) {
  mount(el, spinner(L('Loading products…', 'Chargement des produits…')));
  const f = { search: '', category_id: '', low: false, include_inactive: false, sort: 'name', page: 1 };
  const params = new URLSearchParams(location.search);
  const wantNew = params.get('new') === '1';
  let cats = [];
  let sups = [];
  try {
    const [c, s] = await Promise.all([
      get('/api/biz/categories').catch(() => ({ categories: [] })),
      can('suppliers.view') ? get('/api/biz/suppliers').catch(() => ({ items: [] })) : Promise.resolve({ items: [] })
    ]);
    cats = c.categories || [];
    sups = s.items || [];
  } catch { /* keep empty lists */ }

  mount(el, html`<div>
    ${pageHead(
      L('Products', 'Produits'),
      L('Your catalog: prices, stock levels, barcodes and variants.', 'Votre catalogue : prix, niveaux de stock, codes-barres et variantes.'),
      html`
        ${can('products.manage') ? html`<button type="button" class="btn btn-secondary" id="btn-import">${icon('upload', 16)} ${L('Import CSV', 'Importer CSV')}</button>` : ''}
        <button type="button" class="btn btn-secondary" id="btn-export">${icon('download', 16)} ${L('Export CSV', 'Exporter CSV')}</button>
        ${can('products.manage') ? html`<button type="button" class="btn btn-secondary" id="btn-cats">${icon('tag', 16)} ${L('Categories', 'Catégories')}</button>` : ''}
        ${can('products.manage') ? html`<button type="button" class="btn btn-primary" id="btn-new">${icon('plus', 16)} ${L('New product', 'Nouveau produit')}</button>` : ''}
      `
    )}
    <div class="card">
      <div class="card-body">
        <div class="filter-bar">
          <div class="input-wrap">${icon('search', 16)}
            <input id="p-search" class="input" type="search" placeholder="${L('Search name, SKU or barcode…', 'Rechercher nom, SKU ou code-barres…')}" aria-label="${L('Search products', 'Rechercher des produits')}">
          </div>
          <select id="p-cat" class="select" aria-label="${L('Category', 'Catégorie')}">
            <option value="">${L('All categories', 'Toutes catégories')}</option>
            ${cats.map((c) => html`<option value="${c.id}" ${c.id === f.category_id ? raw('selected') : ''}>${c.name}</option>`)}
          </select>
          <select id="p-sort" class="select" aria-label="${L('Sort', 'Trier')}">
            <option value="name">${L('Sort: Name', 'Tri : Nom')}</option>
            <option value="newest">${L('Sort: Newest', 'Tri : Plus récents')}</option>
            <option value="stock_asc">${L('Sort: Stock (low first)', 'Tri : Stock (bas d\'abord)')}</option>
            <option value="price_desc">${L('Sort: Price (high first)', 'Tri : Prix (élevé d\'abord)')}</option>
          </select>
          <label class="check"><input type="checkbox" id="p-low"> ${L('Low stock only', 'Stock bas seulement')}</label>
          ${can('products.manage') ? html`<label class="check"><input type="checkbox" id="p-inactive"> ${L('Include archived', 'Inclure archivés')}</label>` : ''}
        </div>
        <div id="p-table">${spinner()}</div>
      </div>
    </div>
  </div>`);

  const tableBox = el.querySelector('#p-table');
  const cur = () => biz().currency;

  async function loadList() {
    const qs = new URLSearchParams();
    qs.set('page', String(f.page));
    qs.set('pageSize', '20');
    qs.set('sort', f.sort);
    if (f.search.trim()) qs.set('search', f.search.trim());
    if (f.category_id) qs.set('category_id', String(f.category_id));
    if (f.low) qs.set('low', '1');
    if (f.include_inactive && can('products.manage')) qs.set('include_inactive', '1');
    return get('/api/biz/products?' + qs.toString());
  }

  function drawTable(res) {
    if (!res.items.length) {
      const isFiltered = !!(f.search.trim() || f.category_id || f.low);
      tableBox.innerHTML = html`${emptyState('products',
        isFiltered ? L('No product matches these filters', 'Aucun produit ne correspond à ces filtres') : L('No products yet', 'Aucun produit pour le moment'),
        isFiltered ? L('Try another search or clear the filters.', 'Essayez une autre recherche ou effacez les filtres.') : L('Add your first product to start selling in the Point of Sale.', 'Ajoutez votre premier produit pour commencer à vendre dans la caisse.'),
        can('products.manage') && !isFiltered ? html`<button type="button" class="btn btn-primary" id="empty-new">${icon('plus', 16)} ${L('Add a product', 'Ajouter un produit')}</button>` : ''
      )}`.s;
      tableBox.querySelector('#empty-new')?.addEventListener('click', () => openProductModal(null, ctx));
      return;
    }
    const pages = Math.max(1, Math.ceil(res.total / res.pageSize));
    tableBox.innerHTML = html`
      <div class="table-wrap"><table class="table">
        <thead><tr>
          <th>${L('Product', 'Produit')}</th><th>${L('Category', 'Catégorie')}</th>
          <th class="num">${L('Cost', 'Coût')}</th><th class="num">${L('Price', 'Prix')}</th>
          <th class="num">${L('Stock', 'Stock')}</th><th class="actions">${L('Actions', 'Actions')}</th>
        </tr></thead>
        <tbody>
          ${res.items.map((p) => {
            const low = p.stock <= p.stock_alert;
            const out = p.stock <= 0;
            return html`<tr>
              <td>
                <div class="row gap-2">
                  <span class="logo-preview" style="width:38px;height:38px;border-radius:10px;border-style:solid">${p.image_url ? html`<img src="${p.image_url}" alt="">` : icon('products', 17)}</span>
                  <div><strong>${p.name}</strong>${!p.is_active ? html` <span class="badge tone-neutral">${L('Archived', 'Archivé')}</span>` : ''}<span class="sub">${[p.sku, p.barcode].filter(Boolean).join(' · ') || '—'}</span></div>
                </div>
              </td>
              <td>${p.category_name || html`<span class="muted">—</span>`}</td>
              <td class="num">${can('profit.view') ? money(p.cost_price, cur()) : html`<span class="muted">—</span>`}</td>
              <td class="num"><strong>${money(p.price, cur())}</strong></td>
              <td class="num">${out ? html`<span class="badge tone-danger">${L('Out of stock', 'Rupture')}</span>` : low ? html`<span class="badge tone-warning">${num(p.stock)} · ${L('low', 'bas')}</span>` : html`<span>${num(p.stock)}</span>`}</td>
              <td class="actions">
                ${can('inventory.adjust') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-adjust="${p.id}" title="${L('Adjust stock', 'Ajuster le stock')}">${icon('sliders', 15)}</button>` : ''}
                ${can('products.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-edit="${p.id}" title="${L('Edit', 'Modifier')}">${icon('edit', 15)}</button>` : ''}
                ${can('products.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-archive="${p.id}" data-active="${p.is_active ? '1' : '0'}" title="${p.is_active ? L('Archive', 'Archiver') : L('Restore', 'Restaurer')}">${icon(p.is_active ? 'trash' : 'refresh', 15)}</button>` : ''}
              </td>
            </tr>`;
          })}
        </tbody>
      </table></div>
      ${pages > 1 ? html`<div class="row between mt-3">
        <span class="muted small">${L(`Page ${res.page} of ${pages} · ${num(res.total)} product(s)`, `Page ${res.page} sur ${pages} · ${num(res.total)} produit(s)`)}</span>
        <div class="row gap-2">
          <button type="button" class="btn btn-secondary btn-sm" data-page="${res.page - 1}" ${res.page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 14)} ${L('Previous', 'Précédent')}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-page="${res.page + 1}" ${res.page >= pages ? 'disabled' : ''}>${L('Next', 'Suivant')} ${icon('chevronRight', 14)}</button>
        </div>
      </div>` : html`<div class="muted small mt-3">${L(`${num(res.total)} product(s)`, `${num(res.total)} produit(s)`)}</div>`}
    `.s;

    tableBox.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openProductModal(Number(b.getAttribute('data-edit')), ctx)));
    tableBox.querySelectorAll('[data-adjust]').forEach((b) => b.addEventListener('click', () => openAdjustModal(Number(b.getAttribute('data-adjust')), { onDone: () => refresh() })));
    tableBox.querySelectorAll('[data-archive]').forEach((b) => b.addEventListener('click', async () => {
      const id = Number(b.getAttribute('data-archive'));
      const active = b.getAttribute('data-active') === '1';
      try {
        if (active) {
          const ok = await confirmDialog({
            title: L('Archive this product?', 'Archiver ce produit ?'),
            message: L('It will disappear from the POS and product lists. Sales history is kept and you can restore it later.', 'Il disparaîtra de la caisse et des listes. L\'historique des ventes est conservé et vous pourrez le restaurer.'),
            confirmLabel: L('Archive', 'Archiver'), tone: 'danger'
          });
          if (!ok) return;
          await del('/api/biz/products/' + id);
          toast(L('Product archived.', 'Produit archivé.'));
        } else {
          await patch('/api/biz/products/' + id, { is_active: true });
          toast(L('Product restored.', 'Produit restauré.'));
        }
        refresh();
      } catch (err) { toast(errMessage(err), 'error'); }
    }));
    tableBox.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => {
      f.page = Number(b.getAttribute('data-page')); refresh(true);
    }));
  }

  let seq = 0;
  async function refresh(scrollTable = false) {
    const my = ++seq;
    try {
      const res = await loadList();
      if (my !== seq) return;
      drawTable(res);
      if (scrollTable) tableBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (err) {
      if (my !== seq) return;
      tableBox.innerHTML = errHtml(errMessage(err));
    }
  }

  /* ---------- Filters ---------- */
  const searchInput = el.querySelector('#p-search');
  searchInput.addEventListener('input', debounce(() => { f.search = searchInput.value; f.page = 1; refresh(); }, 250));
  el.querySelector('#p-cat').addEventListener('change', (ev) => { f.category_id = ev.target.value ? Number(ev.target.value) : ''; f.page = 1; refresh(); });
  const sortSel = el.querySelector('#p-sort');
  sortSel.value = f.sort;
  sortSel.addEventListener('change', () => { f.sort = sortSel.value; f.page = 1; refresh(); });
  el.querySelector('#p-low').addEventListener('change', (ev) => { f.low = ev.target.checked; f.page = 1; refresh(); });
  el.querySelector('#p-inactive')?.addEventListener('change', (ev) => { f.include_inactive = ev.target.checked; f.page = 1; refresh(); });

  /* ---------- Header actions ---------- */
  el.querySelector('#btn-new')?.addEventListener('click', () => openProductModal(null, ctx, cats, sups));
  el.querySelector('#btn-export').addEventListener('click', async () => {
    try {
      await download('/api/biz/products/export.csv', '1flow-products.csv');
    } catch (err) {
      toast(errMessage(err), 'error');
      if (err.code === 'PLAN_FEATURE' && can('billing.manage')) setTimeout(() => ctx.navigate('/app/billing'), 1200);
    }
  });
  el.querySelector('#btn-cats')?.addEventListener('click', () => openCategoriesModal(ctx));
  el.querySelector('#btn-import')?.addEventListener('click', () => openImportModal(ctx));

  await refresh();
  if (wantNew && can('products.manage')) {
    history.replaceState({}, '', '/app/products');
    openProductModal(null, ctx, cats, sups);
  }
}

/* ============================ Product create / edit modal ============================ */

async function openProductModal(productId, ctx, cats = [], sups = []) {
  let detail = null;
  if (productId) {
    try { detail = await get('/api/biz/products/' + productId); } catch (err) { toast(errMessage(err), 'error'); return; }
  }
  const p = detail?.product || {};
  const stores = storesList();
  let variants = (detail?.variants || []).map((v) => ({
    id: v.id, name: v.name, sku: v.sku || '', barcode: v.barcode || '', price: v.price, cost_price: v.cost_price, stock: v.stock
  }));
  let imageUrl = p.image_url || '';

  const modal = openModal({
    title: productId ? L('Edit product', 'Modifier le produit') : L('New product', 'Nouveau produit'),
    size: 'lg',
    content: html`<form id="prod-form" novalidate>
      <div data-form-error class="hidden"></div>
      <div class="form-grid">
        <div class="field span-2"><label for="pf-name">${L('Product name', 'Nom du produit')}<span class="req">*</span></label>
          <input class="input" id="pf-name" name="name" maxlength="120" required value="${p.name || ''}" placeholder="${L('e.g. Wax fabric dress', 'ex. Robe en tissu wax')}"></div>
        <div class="field"><label for="pf-sku">${L('SKU / reference', 'SKU / référence')}</label>
          <input class="input" id="pf-sku" name="sku" maxlength="60" value="${p.sku || ''}"></div>
        <div class="field"><label for="pf-barcode">${L('Barcode', 'Code-barres')}</label>
          <input class="input" id="pf-barcode" name="barcode" maxlength="60" value="${p.barcode || ''}"></div>
        <div class="field"><label for="pf-cat">${L('Category', 'Catégorie')}</label>
          <select class="select" id="pf-cat" name="category_id"><option value="">${L('None', 'Aucune')}</option>
            ${cats.map((c) => html`<option value="${c.id}" ${c.id === p.category_id ? raw('selected') : ''}>${c.name}</option>`)}
          </select></div>
        <div class="field"><label for="pf-sup">${L('Supplier', 'Fournisseur')}</label>
          <select class="select" id="pf-sup" name="supplier_id"><option value="">${L('None', 'Aucun')}</option>
            ${sups.map((s) => html`<option value="${s.id}" ${s.id === p.supplier_id ? raw('selected') : ''}>${s.name}</option>`)}
          </select></div>
        <div class="field"><label for="pf-cost">${L('Purchase price (cost)', 'Prix d\'achat (coût)')}</label>
          <input class="input" id="pf-cost" name="cost_price" type="number" min="0" step="any" inputmode="decimal" value="${p.cost_price ?? 0}">
          <span class="hint">${L('Used to calculate your profit margin.', 'Sert au calcul de votre marge.')}</span></div>
        <div class="field"><label for="pf-price">${L('Selling price', 'Prix de vente')}<span class="req">*</span></label>
          <input class="input" id="pf-price" name="price" type="number" min="0" step="any" inputmode="decimal" required value="${p.price ?? 0}"></div>
        <div class="field"><label for="pf-alert">${L('Low-stock alert level', 'Seuil d\'alerte de stock')}</label>
          <input class="input" id="pf-alert" name="stock_alert" type="number" min="0" step="1" inputmode="numeric" value="${p.stock_alert ?? 5}"></div>
        ${!productId ? html`<div class="field"><label for="pf-store">${L('Store receiving the stock', 'Boutique qui reçoit le stock')}</label>
          <select class="select" id="pf-store" name="store_id">${stores.map((s) => html`<option value="${s.id}" ${s.is_default ? raw('selected') : ''}>${s.name}</option>`)}</select></div>` : ''}
        <div class="field span-2"><label for="pf-desc">${L('Description', 'Description')}</label>
          <textarea class="textarea" id="pf-desc" name="description" maxlength="2000">${p.description || ''}</textarea></div>
        <div class="field span-2"><label>${L('Product image', 'Image du produit')}</label>
          <div class="row gap-3">
            <div class="logo-preview" id="img-prev">${imageUrl ? html`<img src="${imageUrl}" alt="">` : icon('products', 22)}</div>
            <div class="col gap-2">
              <label class="btn btn-secondary btn-sm file-btn">${icon('upload', 14)} ${L('Upload image (PNG, JPG, WebP · 1.5 MB max)', 'Téléverser une image (PNG, JPG, WebP · 1,5 Mo max)')}<input type="file" accept="image/png,image/jpeg,image/webp" id="pf-image"></label>
              <button type="button" class="btn btn-ghost btn-sm" id="pf-img-clear">${L('Remove image', 'Retirer l\'image')}</button>
            </div>
          </div></div>
        ${productId ? html`<div class="field span-2"><label class="check"><input type="checkbox" name="is_active" ${p.is_active ? raw('checked') : ''}> ${L('Active (available for sale in the POS)', 'Actif (disponible à la vente dans la caisse)')}</label></div>` : ''}
      </div>
      <hr class="divider">
      <div class="row between mb-2">
        <div><div class="strong">${L('Variants', 'Variantes')}</div>
          <div class="hint">${L('Optional — for products sold in several sizes, colors or packagings. Each variant has its own price and stock.', 'Optionnel — pour les produits vendus en plusieurs tailles, couleurs ou conditionnements. Chaque variante a son propre prix et stock.')}</div></div>
        <button type="button" class="btn btn-secondary btn-sm" id="pf-add-variant">${icon('plus', 14)} ${L('Add variant', 'Ajouter une variante')}</button>
      </div>
      <div id="variants-box" style="overflow-x:auto"></div>
      ${!productId ? html`<div class="field mt-2" style="max-width:300px"><label for="pf-stock">${L('Initial stock (products without variants)', 'Stock initial (produits sans variantes)')}</label>
        <input class="input" id="pf-stock" name="stock" type="number" min="0" step="1" inputmode="numeric" value="0">
        <span class="hint">${L('Ignored when variants exist: set each variant stock instead.', 'Ignoré si des variantes existent : indiquez le stock de chaque variante.')}</span></div>` : ''}
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="pf-save">${L('Save product', 'Enregistrer le produit')}</button>`
  });

  const form = modal.el.querySelector('#prod-form');
  const errBox = form.querySelector('[data-form-error]');
  const box = modal.el.querySelector('#variants-box');

  const drawVariants = () => {
    if (variants.length === 0) {
      box.innerHTML = html`<div class="hint" style="padding:2px 0 6px">${L('No variants. The product is sold as a single item.', 'Aucune variante. Le produit est vendu comme un article unique.')}</div>`.s;
      return;
    }
    box.innerHTML = variants.map((v, i) => html`<div data-vrow="${i}" style="display:grid;grid-template-columns:1.3fr 1fr .9fr .9fr .8fr auto;gap:8px;align-items:end;margin-bottom:8px;min-width:560px">
      <div class="field" style="margin:0"><label>${L('Variant name', 'Nom de la variante')}</label><input class="input input-sm" data-vf="name" value="${v.name}" maxlength="80" placeholder="${L('e.g. M / Red', 'ex. M / Rouge')}"></div>
      <div class="field" style="margin:0"><label>SKU</label><input class="input input-sm" data-vf="sku" value="${v.sku}" maxlength="60"></div>
      <div class="field" style="margin:0"><label>${L('Price', 'Prix')}</label><input class="input input-sm" data-vf="price" type="number" min="0" step="any" value="${v.price}" placeholder="${p.price ?? ''}"></div>
      <div class="field" style="margin:0"><label>${L('Cost', 'Coût')}</label><input class="input input-sm" data-vf="cost_price" type="number" min="0" step="any" value="${v.cost_price}" placeholder="${p.cost_price ?? ''}"></div>
      <div class="field" style="margin:0"><label>${L('Stock', 'Stock')}</label>${v.id
        ? html`<div class="input input-sm" style="background:var(--surface-2);display:flex;align-items:center;color:var(--muted)" title="${L('Use Adjust stock to change it', 'Utilisez Ajuster le stock pour le modifier')}">${num(v.stock)}</div>`
        : html`<input class="input input-sm" data-vf="stock" type="number" min="0" step="1" value="${v.stock ?? 0}">`}</div>
      <button type="button" class="btn btn-ghost btn-icon btn-sm" data-vdel="${i}" title="${L('Remove variant', 'Retirer la variante')}">${icon('x', 15)}</button>
    </div>`).join('');
  };
  drawVariants();

  box.addEventListener('input', (ev) => {
    const row = ev.target.closest('[data-vrow]');
    const fld = ev.target.getAttribute('data-vf');
    if (!row || !fld) return;
    variants[Number(row.getAttribute('data-vrow'))][fld] = ev.target.value;
  });
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-vdel]');
    if (!b) return;
    variants.splice(Number(b.getAttribute('data-vdel')), 1);
    drawVariants();
  });
  modal.el.querySelector('#pf-add-variant').addEventListener('click', () => {
    variants.push({ id: null, name: '', sku: '', barcode: '', price: '', cost_price: '', stock: 0 });
    drawVariants();
    const names = box.querySelectorAll('[data-vf="name"]');
    names[names.length - 1]?.focus();
  });

  const prev = modal.el.querySelector('#img-prev');
  modal.el.querySelector('#pf-image').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await post('/api/biz/uploads', { dataUrl });
      imageUrl = res.url;
      prev.innerHTML = `<img src="${esc(res.url)}" alt="">`;
      toast(L('Image uploaded.', 'Image téléversée.'));
    } catch (err) { toast(errMessage(err), 'error'); }
    ev.target.value = '';
  });
  modal.el.querySelector('#pf-img-clear').addEventListener('click', () => {
    imageUrl = '';
    prev.innerHTML = html`${icon('products', 22)}`.s;
  });

  const showErr = (msg, focusEl) => {
    errBox.innerHTML = errHtml(msg);
    errBox.classList.remove('hidden');
    if (focusEl) focusEl.focus();
  };

  modal.el.querySelector('#pf-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const g = (n) => form.elements[n];
    const name = g('name').value.trim();
    if (!name) { g('name').setAttribute('aria-invalid', 'true'); return showErr(L('Enter the product name.', 'Saisissez le nom du produit.'), g('name')); }
    if (g('price').value === '' || !Number.isFinite(Number(g('price').value)) || Number(g('price').value) < 0) {
      g('price').setAttribute('aria-invalid', 'true');
      return showErr(L('Enter a valid selling price.', 'Saisissez un prix de vente valide.'), g('price'));
    }
    if (variants.some((v) => !String(v.name).trim())) return showErr(L('Each variant needs a name.', 'Chaque variante doit avoir un nom.'));
    const payload = {
      name,
      sku: g('sku').value.trim(),
      barcode: g('barcode').value.trim(),
      description: g('description').value.trim(),
      category_id: g('category_id').value ? Number(g('category_id').value) : null,
      supplier_id: g('supplier_id').value ? Number(g('supplier_id').value) : null,
      cost_price: g('cost_price').value === '' ? 0 : Number(g('cost_price').value),
      price: Number(g('price').value),
      stock_alert: g('stock_alert').value === '' ? 5 : Math.max(0, Math.round(Number(g('stock_alert').value) || 0)),
      image_url: imageUrl || '',
      variants: variants.map((v) => {
        const out = { name: String(v.name).trim(), sku: String(v.sku || '').trim(), barcode: String(v.barcode || '').trim() };
        if (v.id) out.id = v.id;
        if (v.price !== '' && v.price !== null && v.price !== undefined) out.price = Number(v.price);
        if (v.cost_price !== '' && v.cost_price !== null && v.cost_price !== undefined) out.cost_price = Number(v.cost_price);
        if (!v.id) out.stock = Math.max(0, Math.round(Number(v.stock) || 0));
        return out;
      })
    };
    if (!productId) {
      payload.stock = Math.max(0, Math.round(Number(g('stock').value) || 0));
      payload.store_id = g('store_id') ? Number(g('store_id').value) : undefined;
    } else {
      payload.is_active = g('is_active').checked;
    }
    const btn = modal.el.querySelector('#pf-save');
    btn.disabled = true;
    try {
      if (productId) await patch('/api/biz/products/' + productId, payload);
      else await post('/api/biz/products', payload);
      modal.close();
      toast(productId ? L('Product updated.', 'Produit mis à jour.') : L('Product created.', 'Produit créé.'));
      ctx.reload();
    } catch (err) {
      btn.disabled = false;
      showErr(errMessage(err));
    }
  });
}

/* ============================ Stock adjustment modal ============================ */

export async function openAdjustModal(productId, { onDone } = {}) {
  let detail;
  try { detail = await get('/api/biz/products/' + productId); } catch (err) { toast(errMessage(err), 'error'); return; }
  const p = detail.product;
  const variants = detail.variants || [];
  const stores = detail.stores || [];
  const cur = biz().currency;

  const modal = openModal({
    title: `${L('Adjust stock', 'Ajuster le stock')} · ${p.name}`,
    size: 'sm',
    content: html`<form id="adj-form" novalidate>
      <div data-form-error class="hidden"></div>
      <div class="field"><label>${L('Store', 'Boutique')}</label>
        <select class="select" name="store_id">${stores.map((s) => html`<option value="${s.id}" ${s.is_default ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
      ${variants.length ? html`<div class="field"><label>${L('Variant', 'Variante')}</label>
        <select class="select" name="variant_id">${variants.map((v) => html`<option value="${v.id}">${v.name}</option>`)}</select></div>` : ''}
      <div class="field"><label>${L('Operation', 'Opération')}</label>
        <select class="select" name="mode">
          <option value="add">${L('Add stock (delivery received, return, found)', 'Ajouter du stock (livraison reçue, retour, trouvé)')}</option>
          <option value="set">${L('Set the new counted quantity', 'Définir la nouvelle quantité comptée')}</option>
        </select></div>
      <div class="field"><label>${L('Quantity', 'Quantité')}</label>
        <input class="input" name="quantity" type="number" min="0" step="1" inputmode="numeric" placeholder="0"></div>
      <div class="field"><label>${L('Reason / note', 'Motif / note')}</label>
        <input class="input" name="reason" maxlength="200" placeholder="${L('e.g. Stock count, damaged item, supplier delivery', 'ex. Inventaire, article abîmé, livraison fournisseur')}"></div>
      <div class="subtotal-box"><div class="row between"><span class="muted">${L('Current stock in this store', 'Stock actuel dans cette boutique')}</span><strong data-cur-stock>—</strong></div></div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="adj-save">${L('Apply', 'Appliquer')}</button>`
  });

  const form = modal.el.querySelector('#adj-form');
  const curEl = modal.el.querySelector('[data-cur-stock]');
  const updateCur = () => {
    const sid = Number(form.elements.store_id.value);
    let n = 0;
    if (form.elements.variant_id) {
      const v = variants.find((x) => x.id === Number(form.elements.variant_id.value));
      n = v?.stockByStore?.find((s) => s.store_id === sid)?.stock ?? 0;
    } else {
      n = p.stockByStore?.find((s) => s.store_id === sid)?.stock ?? 0;
    }
    curEl.textContent = `${num(n)} ${cur}`;
  };
  updateCur();
  form.addEventListener('change', updateCur);

  modal.el.querySelector('#adj-save').addEventListener('click', async () => {
    const errBox = form.querySelector('[data-form-error]');
    const rawQty = form.elements.quantity.value;
    const qty = Number(rawQty);
    if (rawQty === '' || !Number.isInteger(qty) || qty < 0) {
      errBox.innerHTML = errHtml(L('Enter a whole quantity of 0 or more.', 'Saisissez une quantité entière de 0 ou plus.'));
      errBox.classList.remove('hidden');
      form.elements.quantity.focus();
      return;
    }
    const btn = modal.el.querySelector('#adj-save');
    btn.disabled = true;
    try {
      await post(`/api/biz/products/${productId}/adjust`, {
        store_id: Number(form.elements.store_id.value),
        variant_id: form.elements.variant_id ? Number(form.elements.variant_id.value) : 0,
        mode: form.elements.mode.value,
        quantity: qty,
        reason: form.elements.reason.value.trim()
      });
      modal.close();
      toast(L('Stock updated.', 'Stock mis à jour.'));
      if (onDone) onDone();
    } catch (err) {
      btn.disabled = false;
      errBox.innerHTML = errHtml(errMessage(err));
      errBox.classList.remove('hidden');
    }
  });
}

/* ============================ CSV import modal ============================ */

function openImportModal(ctx) {
  const modal = openModal({
    title: L('Import products from CSV', 'Importer des produits depuis un CSV'),
    size: 'md',
    content: html`<div id="imp-body">
      <p class="muted small mb-2">${L('Upload a CSV file or paste rows below. The first line must contain column names. Supported columns: Name (required), SKU, Barcode, Category, Cost Price, Price, Stock, Low Stock Alert. Missing categories are created automatically. Products are added to the default store.', 'Téléversez un fichier CSV ou collez les lignes ci-dessous. La première ligne doit contenir les noms de colonnes. Colonnes prises en charge : Name (obligatoire), SKU, Barcode, Category, Cost Price, Price, Stock, Low Stock Alert. Les catégories manquantes sont créées automatiquement. Les produits sont ajoutés à la boutique par défaut.')}</p>
      <div data-imp-err class="hidden"></div>
      <div class="row gap-2 mb-2 wrap">
        <label class="btn btn-secondary btn-sm file-btn">${icon('upload', 14)} ${L('Choose a CSV file', 'Choisir un fichier CSV')}<input type="file" id="imp-file" accept=".csv,text/csv,text/plain"></label>
        <button type="button" class="btn btn-ghost btn-sm" id="imp-sample">${L('Load sample rows', 'Charger un exemple')}</button>
        <a class="btn btn-ghost btn-sm" href="/api/biz/products/export.csv" download>${L('Download current catalog (CSV)', 'Télécharger le catalogue actuel (CSV)')}</a>
      </div>
      <div class="field"><label for="imp-csv">${L('CSV content', 'Contenu CSV')}</label>
        <textarea class="textarea" id="imp-csv" rows="9" style="font-family:var(--mono);font-size:12.5px" spellcheck="false" placeholder="${SAMPLE_CSV}"></textarea></div>
      <div class="hint">${L('Maximum 5,000 products per import. Duplicate SKUs or barcodes are skipped and reported.', '5 000 produits maximum par import. Les SKU ou codes-barres en double sont ignorés et signalés.')}</div>
    </div>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Close', 'Fermer')}</button>
      <button type="button" class="btn btn-primary" id="imp-run">${icon('upload', 15)} ${L('Import products', 'Importer les produits')}</button>`
  });
  let imported = 0;
  const body = modal.el.querySelector('#imp-body');
  const errBox = modal.el.querySelector('[data-imp-err]');
  const csvEl = modal.el.querySelector('#imp-csv');
  modal.el.querySelector('#imp-sample').addEventListener('click', () => { csvEl.value = SAMPLE_CSV; csvEl.focus(); });
  modal.el.querySelector('#imp-file').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { errBox.innerHTML = errHtml(L('File is too large (max 2 MB).', 'Fichier trop volumineux (max 2 Mo).')); errBox.classList.remove('hidden'); return; }
    try { csvEl.value = await file.text(); } catch { errBox.innerHTML = errHtml(L('Could not read this file.', 'Impossible de lire ce fichier.')); errBox.classList.remove('hidden'); }
  });
  modal.el.querySelector('#imp-run').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const csv = csvEl.value;
    if (!csv.trim()) { errBox.innerHTML = errHtml(L('Paste CSV rows or choose a file first.', 'Collez des lignes CSV ou choisissez d\'abord un fichier.')); errBox.classList.remove('hidden'); return; }
    const btn = modal.el.querySelector('#imp-run');
    const original = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
    try {
      const res = await post('/api/biz/products/import', { csv });
      imported = res.imported;
      body.innerHTML = html`<div class="alert tone-success">${icon('check', 18)}<div><strong>${L('Import finished', 'Import terminé')}</strong><p>${L(`${num(res.imported)} product(s) imported, ${num(res.skipped)} skipped.`, `${num(res.imported)} produit(s) importé(s), ${num(res.skipped)} ignoré(s).`)}</p></div></div>
        ${res.errors?.length ? html`<div class="strong mb-1">${L('Skipped lines', 'Lignes ignorées')}</div><div class="code-block" style="max-height:220px;overflow:auto">${res.errors.map((e) => `${L('Line', 'Ligne')} ${e.line}: ${e.message}`).join('\n')}</div>` : ''}`.s;
      btn.remove();
      modal.el.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', () => { if (imported > 0) ctx.reload(); }, { once: true });
      toast(res.imported > 0 ? L(`${num(res.imported)} product(s) imported.`, `${num(res.imported)} produit(s) importé(s).`) : L('Nothing was imported.', 'Aucun produit importé.'), res.imported > 0 ? 'success' : 'info');
      if (imported > 0) ctx.reload();
    } catch (err) {
      btn.disabled = false; btn.innerHTML = original;
      errBox.innerHTML = errHtml(errMessage(err));
      errBox.classList.remove('hidden');
    }
  });
  modal.el.querySelector('.modal-foot [data-modal-close]').addEventListener('click', () => { if (imported > 0) ctx.reload(); });
  void state;
}

/* ============================ Categories modal ============================ */

async function openCategoriesModal(ctx) {
  let changed = false;
  const modal = openModal({
    title: L('Product categories', 'Catégories de produits'),
    size: 'sm',
    content: html`<form id="cat-add" class="row gap-2 mb-3" style="align-items:stretch">
        <input class="input" name="name" maxlength="60" placeholder="${L('New category name', 'Nom de la nouvelle catégorie')}" aria-label="${L('New category name', 'Nom de la nouvelle catégorie')}">
        <button class="btn btn-primary" type="submit">${icon('plus', 15)} ${L('Add', 'Ajouter')}</button>
      </form>
      <div data-cat-err class="hidden"></div>
      <div id="cat-list">${spinner()}</div>`,
    onClose: () => { if (changed) ctx.reload(); }
  });
  const listEl = modal.el.querySelector('#cat-list');
  const errBox = modal.el.querySelector('[data-cat-err]');

  async function draw() {
    try {
      const res = await get('/api/biz/categories');
      if (!res.categories.length) {
        listEl.innerHTML = html`<div class="muted small">${L('No categories yet. Add one above.', 'Aucune catégorie. Ajoutez-en une ci-dessus.')}</div>`.s;
        return;
      }
      listEl.innerHTML = res.categories.map((c) => html`<div class="row gap-2" style="padding:7px 0;border-bottom:1px solid var(--line)" data-cat="${c.id}">
        <input class="input input-sm" value="${c.name}" maxlength="60" aria-label="${L('Category name', 'Nom de la catégorie')}">
        <span class="muted small nowrap">${num(c.product_count)} ${L('prod.', 'prod.')}</span>
        <button type="button" class="btn btn-ghost btn-icon btn-sm" data-save title="${L('Rename', 'Renommer')}">${icon('check', 15)}</button>
        <button type="button" class="btn btn-ghost btn-icon btn-sm" data-del title="${L('Delete', 'Supprimer')}">${icon('trash', 15)}</button>
      </div>`).join('');
      listEl.querySelectorAll('[data-cat]').forEach((row) => {
        const id = Number(row.getAttribute('data-cat'));
        const input = row.querySelector('input');
        row.querySelector('[data-save]').addEventListener('click', async () => {
          errBox.classList.add('hidden');
          try { await patch('/api/biz/categories/' + id, { name: input.value.trim() }); changed = true; toast(L('Category renamed.', 'Catégorie renommée.')); draw(); }
          catch (err) { errBox.innerHTML = errHtml(errMessage(err)); errBox.classList.remove('hidden'); }
        });
        row.querySelector('[data-del]').addEventListener('click', async () => {
          errBox.classList.add('hidden');
          const ok = await confirmDialog({
            title: L('Delete this category?', 'Supprimer cette catégorie ?'),
            message: L('Products in this category are kept but become uncategorized.', 'Les produits de cette catégorie sont conservés mais deviennent sans catégorie.'),
            confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
          });
          if (!ok) return;
          try { await del('/api/biz/categories/' + id); changed = true; toast(L('Category deleted.', 'Catégorie supprimée.')); draw(); }
          catch (err) { errBox.innerHTML = errHtml(errMessage(err)); errBox.classList.remove('hidden'); }
        });
      });
    } catch (err) {
      listEl.innerHTML = errHtml(errMessage(err));
    }
  }
  modal.el.querySelector('#cat-add').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errBox.classList.add('hidden');
    const input = ev.target.elements.name;
    if (!input.value.trim()) return;
    try {
      await post('/api/biz/categories', { name: input.value.trim() });
      changed = true;
      input.value = '';
      toast(L('Category added.', 'Catégorie ajoutée.'));
      draw();
    } catch (err) { errBox.innerHTML = errHtml(errMessage(err)); errBox.classList.remove('hidden'); }
  });
  draw();
}

void hasFeature;
