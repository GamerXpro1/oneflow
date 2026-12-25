// Point of Sale: fast product selection, cart, payments, change and receipts.
import { get, post } from '../api.js';
import { state, biz, currency } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, mount, icon, money, num, spinner, toast, errMessage, openModal, emptyState, debounce, decimals, pageHead, esc
} from '../ui.js';
import { openReceiptModal } from '../receipt.js';

export default async function renderPos(el, ctx) {
  mount(el, spinner(L('Opening the Point of Sale…', 'Ouverture de la caisse…')));
  let storeId = state.posStoreId || null;
  const load = async (sid) => {
    const qs = sid ? `?store_id=${sid}` : '';
    return get('/api/biz/pos/catalog' + qs);
  };
  let data;
  try {
    data = await load(storeId);
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  const cur = data.currency;
  state.posStoreId = data.store.id;
  storeId = data.store.id;

  const st = {
    catalog: data,
    cart: new Map(),
    customerId: null,
    method: 'cash',
    discount: '',
    tendered: null,
    touchedTendered: false,
    category: 'all',
    search: '',
    busy: false
  };

  const factor = () => 10 ** decimals(cur);
  const methods = (state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit');

  function variantsOf(productId) {
    return st.catalog.variants.filter((v) => v.product_id === productId);
  }
  function productStockAtStore(p) {
    const vs = variantsOf(p.id);
    if (vs.length) return vs.reduce((a, v) => a + v.stock, 0);
    return p.stock;
  }
  function productMinPrice(p) {
    const vs = variantsOf(p.id);
    if (vs.length) return Math.min(...vs.map((v) => v.price));
    return p.price;
  }

  function calc() {
    const f = factor();
    let subtotalM = 0;
    for (const line of st.cart.values()) subtotalM += Math.round(line.price * f) * line.qty;
    const discM = Math.min(subtotalM, Math.max(0, Math.round((Number(st.discount) || 0) * f)));
    const taxableM = subtotalM - discM;
    const rate = Number(st.catalog.tax_rate) || 0;
    let taxM = 0;
    let totalM;
    if (st.catalog.tax_included) {
      taxM = rate > 0 ? Math.round(taxableM - taxableM / (1 + rate / 100)) : 0;
      totalM = taxableM;
    } else {
      taxM = Math.round((taxableM * rate) / 100);
      totalM = taxableM + taxM;
    }
    return { subtotalM, discM, taxM, totalM, rate };
  }

  mount(el, html`<div>
    ${pageHead(L('Point of Sale', 'Caisse'), L('Search or scan a product, add it to the cart and take payment.', 'Cherchez ou scannez un produit, ajoutez-le au panier et encaissez.'), html`<span class="pill">${icon('clock', 14)} ${L('Keyboard', 'Clavier')} : <strong>F2</strong> ${L('search', 'rechercher')}</span>`)}
    <div class="pos-layout">
      <section class="pos-main">
        <div class="pos-bar">
          <div class="input-wrap grow">
            ${icon('search', 17)}
            <input id="pos-search" class="input" type="search" autocomplete="off" placeholder="${L('Search by name, SKU or scan barcode…', 'Rechercher par nom, SKU ou scanner un code-barres…')}" aria-label="${L('Search products', 'Rechercher des produits')}">
          </div>
          <select id="pos-store" class="select" aria-label="${L('Store', 'Boutique')}">
            ${st.catalog.stores.map((s) => html`<option value="${s.id}" ${s.id === st.catalog.store.id ? 'selected' : ''}>${s.name}</option>`)}
          </select>
        </div>
        <div class="chips" id="pos-cats"></div>
        <div class="pos-grid" id="pos-grid"></div>
      </section>
      <aside class="pos-cart" id="pos-cart" aria-label="${L('Shopping cart', 'Panier')}"></aside>
    </div>
    <div class="pos-mobile-bar hidden" id="pos-mobile-bar"></div>
  </div>`);

  const searchEl = el.querySelector('#pos-search');
  const gridEl = el.querySelector('#pos-grid');
  const catsEl = el.querySelector('#pos-cats');
  const cartEl = el.querySelector('#pos-cart');
  const storeEl = el.querySelector('#pos-store');
  const mobileBar = el.querySelector('#pos-mobile-bar');
  mobileBar?.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-go-cart]')) cartEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function filtered() {
    const q = st.search.trim().toLowerCase();
    return st.catalog.products.filter((p) => {
      if (st.category !== 'all' && p.category_id !== st.category) return false;
      if (!q) return true;
      if ((p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q)) return true;
      return variantsOf(p.id).some((v) => (v.sku || '').toLowerCase().includes(q) || (v.barcode || '').toLowerCase().includes(q) || (v.name || '').toLowerCase().includes(q));
    });
  }

  function renderCats() {
    const cats = st.catalog.categories;
    catsEl.innerHTML = html`<button type="button" class="chip ${st.category === 'all' ? 'active' : ''}" data-cat="all">${L('All', 'Tous')}</button>
      ${cats.map((c) => {
        const count = st.catalog.products.filter((p) => p.category_id === c.id).length;
        if (!count && st.category !== c.id) return '';
        return html`<button type="button" class="chip ${st.category === c.id ? 'active' : ''}" data-cat="${c.id}">${c.name}</button>`;
      })}`.s;
  }

  function renderGrid() {
    const list = filtered();
    if (list.length === 0) {
      gridEl.innerHTML = html`<div style="grid-column:1/-1">${emptyState('search', st.search ? L('No product matches your search', 'Aucun produit ne correspond à votre recherche') : L('No active products yet', 'Aucun produit actif pour le moment'), st.search ? L('Try another name, SKU or barcode.', 'Essayez un autre nom, SKU ou code-barres.') : L('Add products in the Products section to start selling.', 'Ajoutez des produits dans la section Produits pour commencer à vendre.'), '')}</div>`.s;
      return;
    }
    gridEl.innerHTML = list.map((p) => {
      const vs = variantsOf(p.id);
      const stock = productStockAtStore(p);
      const price = productMinPrice(p);
      const disabled = stock <= 0;
      const initials = (p.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
      const stockCls = disabled ? 'out' : (stock <= p.stock_alert ? 'low' : '');
      const image = p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : esc(initials);
      return `<button type="button" class="pos-tile ${disabled ? 'disabled' : ''}" data-product="${p.id}" ${disabled ? 'disabled' : ''} aria-label="${esc(p.name)}">
        <span class="pos-tile-img">${image}</span>
        <span class="pos-tile-body">
          <span class="pos-tile-name">${esc(p.name)}</span>
          <span class="pos-tile-foot">
            <span class="pos-tile-price">${vs.length ? `${esc(L('from', 'dès'))} ` : ''}${esc(money(price, cur))}</span>
            <span class="pos-tile-stock ${stockCls}">${vs.length ? `${vs.length} ${esc(L('var.', 'var.'))}` : disabled ? esc(L('Out', 'Épuisé')) : `×${stock}`}</span>
          </span>
        </span>
      </button>`;
    }).join('');
  }

  function addToCart(product, variant, qty = 1) {
    const variantId = variant ? variant.id : 0;
    const key = `${product.id}:${variantId}`;
    const stock = variant ? variant.stock : product.stock;
    const line = st.cart.get(key);
    const current = line ? line.qty : 0;
    if (current + qty > stock) {
      toast(L(`Only ${stock} in stock for this product.`, `Seulement ${stock} en stock pour ce produit.`), 'error');
      return;
    }
    st.cart.set(key, {
      product_id: product.id, variant_id: variantId,
      name: variant ? `${product.name} — ${variant.name}` : product.name,
      sku: variant ? variant.sku : product.sku,
      price: variant ? variant.price : product.price,
      stock, qty: current + qty
    });
    st.touchedTendered = false;
    renderCart();
  }

  function openVariantPicker(product) {
    const vs = variantsOf(product.id);
    const modal = openModal({
      title: product.name,
      size: 'sm',
      content: html`<p class="muted small mb-2">${L('Choose a variant:', 'Choisissez une variante :')}</p>
        <div class="col gap-2">
          ${vs.map((v) => html`<button type="button" class="quick-btn" data-variant="${v.id}" ${v.stock <= 0 ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}>
            ${icon('tag', 16)}<span class="grow">${v.name}${v.sku ? html` <span class="muted small">· ${v.sku}</span>` : ''}</span>
            <span class="right"><strong>${money(v.price, cur)}</strong><span class="sub muted small">${v.stock > 0 ? `×${v.stock}` : L('Out of stock', 'Épuisé')}</span></span>
          </button>`)}
        </div>`
    });
    modal.el.querySelectorAll('[data-variant]').forEach((b) => b.addEventListener('click', () => {
      const v = vs.find((x) => x.id === Number(b.getAttribute('data-variant')));
      if (v) { addToCart(product, v, 1); modal.close(); searchEl.focus(); }
    }));
  }

  function renderCart() {
    const c = calc();
    const f = factor();
    const count = [...st.cart.values()].reduce((a, l) => a + l.qty, 0);
    const totalMajor = c.totalM / f;
    if (!st.touchedTendered || st.tendered === null) st.tendered = totalMajor;
    const tenderedM = Math.round((Number(st.tendered) || 0) * f);
    const changeM = Math.max(0, tenderedM - c.totalM);
    const shortM = Math.max(0, c.totalM - tenderedM);
    const customer = st.catalog.customers.find((x) => x.id === st.customerId);
    const quickAmounts = [totalMajor, Math.ceil(totalMajor / 5) * 5, Math.ceil(totalMajor / 10) * 10, Math.ceil(totalMajor / 50) * 50, Math.ceil(totalMajor / 100) * 100]
      .filter((v, i, arr) => arr.indexOf(v) === i && v > 0).slice(0, 4);

    cartEl.innerHTML = html`
      <div class="cart-head">
        <div class="cart-head-top">
          <h2>${L('Cart', 'Panier')} <span class="muted" style="font-weight:500">(${count})</span></h2>
          ${count > 0 ? html`<button type="button" class="btn btn-ghost btn-sm" data-clear>${icon('trash', 14)} ${L('Clear', 'Vider')}</button>` : ''}
        </div>
        <select id="pos-customer" class="select select-sm" aria-label="${L('Customer', 'Client')}">
          <option value="">${L('Walk-in customer', 'Client de passage')}</option>
          ${st.catalog.customers.map((cu) => html`<option value="${cu.id}" ${cu.id === st.customerId ? 'selected' : ''}>${cu.name}${cu.phone ? ` · ${cu.phone}` : ''}</option>`)}
        </select>
      </div>
      <div class="cart-items">
        ${count === 0
          ? html`<div class="cart-empty">${icon('pos', 28)}<span>${L('Your cart is empty.', 'Votre panier est vide.')}</span><span class="small">${L('Tap a product to add it, or scan a barcode.', 'Touchez un produit pour l\'ajouter, ou scannez un code-barres.')}</span></div>`
          : [...st.cart.entries()].map(([key, line]) => html`<div class="cart-line">
              <div class="cart-line-top">
                <div><div class="cart-line-name">${line.name}</div><div class="cart-line-meta">${money(line.price, cur)} · ${line.sku || ''}</div></div>
                <div class="cart-line-price">${money((Math.round(line.price * f) * line.qty) / f, cur)}</div>
              </div>
              <div class="cart-line-bottom">
                <div class="qty-ctl">
                  <button type="button" data-minus="${key}" aria-label="${L('Decrease', 'Diminuer')}" ${line.qty <= 1 ? 'disabled' : ''}>${icon('minus', 14)}</button>
                  <span class="qty-val">${line.qty}</span>
                  <button type="button" data-plus="${key}" aria-label="${L('Increase', 'Augmenter')}">${icon('plus', 14)}</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm btn-icon" data-remove="${key}" aria-label="${L('Remove', 'Retirer')}">${icon('x', 15)}</button>
              </div>
            </div>`)}
      </div>
      ${count > 0 ? html`
        <div class="cart-totals">
          <div class="tot-row"><span>${L('Subtotal', 'Sous-total')}</span><span>${money(c.subtotalM / f, cur)}</span></div>
          <div class="tot-row"><span>${L('Discount', 'Remise')}</span>
            <span class="grow-input"><input id="pos-discount" class="input input-sm" type="number" min="0" step="any" inputmode="decimal" value="${st.discount}" placeholder="0" aria-label="${L('Order discount', 'Remise sur la commande')}"><span class="muted small">${esc(cur)}</span></span></div>
          ${c.rate > 0 ? html`<div class="tot-row"><span>${L('Tax', 'Taxe')} (${num(c.rate, 2)}%${st.catalog.tax_included ? ` · ${L('included', 'incluse')}` : ''})</span><span>${money(c.taxM / f, cur)}</span></div>` : ''}
          <div class="tot-row total"><span>${L('Total', 'Total')}</span><span>${money(totalMajor, cur)}</span></div>
        </div>
        <div class="cart-pay">
          <div class="pay-methods">
            ${methods.map((m) => html`<button type="button" class="pay-method ${st.method === m.id ? 'active' : ''}" data-method="${m.id}">${methodName(m.id)}</button>`)}
          </div>
          <div class="pay-amount-row">
            <input id="pos-tendered" class="input" type="number" min="0" step="any" inputmode="decimal" value="${st.tendered}" aria-label="${L('Amount received', 'Montant reçu')}">
            <span class="affix" style="display:flex;align-items:center;padding:0 12px;background:var(--surface-2);border:1px solid var(--line-strong);border-left:0;border-radius:0 11px 11px 0;font-weight:700;font-size:13px">${esc(cur)}</span>
          </div>
          <div class="quick-cash">
            ${quickAmounts.map((a) => html`<button type="button" data-quick="${a}">${money(a, cur)}</button>`)}
          </div>
          ${changeM > 0 ? html`<div class="pos-change"><span>${L('Change to return', 'Monnaie à rendre')}</span><span>${money(changeM / f, cur)}</span></div>` : ''}
          ${shortM > 0 ? html`<div class="pos-short">${customer
            ? html`${icon('info', 14)} ${L(`Credit sale: ${money(shortM / f, cur)} will be added to ${customer.name}'s balance.`, `Vente à crédit : ${money(shortM / f, cur)} seront ajoutés au solde de ${customer.name}.`)}`
            : html`${icon('alert', 14)} ${L(`Short by ${money(shortM / f, cur)}. Select a customer to sell on credit.`, `Il manque ${money(shortM / f, cur)}. Sélectionnez un client pour vendre à crédit.`)}`}</div>` : ''}
        </div>
        <div class="cart-foot">
          <button type="button" class="btn btn-primary btn-lg btn-block" id="pos-checkout" ${shortM > 0 && !customer ? 'disabled' : ''}>
            ${icon('check', 18)} ${L('Charge', 'Encaisser')} ${money(totalMajor, cur)}
          </button>
        </div>
      ` : html`<div class="cart-foot"><div class="small muted center">${L('Payment options: cash, Mobile Money, card, bank transfer or customer credit.', 'Paiement : espèces, Mobile Money, carte, virement ou crédit client.')}</div></div>`}
    `;
    // Mobile/tablet: a fixed bar keeps the total and a shortcut to the cart always reachable.
    if (mobileBar) {
      mobileBar.classList.toggle('hidden', count === 0);
      mobileBar.innerHTML = count === 0 ? '' : html`
        <div class="pmb-info"><b>${money(totalMajor, cur)}</b><span>${count === 1 ? L('1 item', '1 article') : L(`${count} items`, `${count} articles`)}</span></div>
        <button type="button" class="btn btn-primary" data-go-cart>${icon('pos', 17)} ${L('View cart', 'Voir le panier')}</button>
      `.s;
    }
  }

  function methodName(id) {
    return t('methods', id);
  }

  async function checkout() {
    if (st.busy) return;
    const items = [...st.cart.values()].map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, qty: l.qty }));
    if (items.length === 0) { toast(L('Your cart is empty.', 'Votre panier est vide.'), 'info'); return; }
    const c = calc();
    const f = factor();
    const tenderedM = Math.round((Number(st.tendered) || 0) * f);
    if (tenderedM < c.totalM && !st.customerId) { toast(L('Select a customer to sell on credit.', 'Sélectionnez un client pour vendre à crédit.'), 'error'); return; }
    st.busy = true;
    const btn = cartEl.querySelector('#pos-checkout');
    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span>`; }
    try {
      const res = await post('/api/biz/sales', {
        store_id: st.catalog.store.id,
        customer_id: st.customerId || null,
        items,
        discount: Math.max(0, Number(st.discount) || 0),
        payments: tenderedM > 0 ? [{ method: st.method, amount: Number(st.tendered) || 0 }] : []
      });
      // Reset cart
      st.cart.clear(); st.customerId = null; st.discount = ''; st.tendered = null; st.touchedTendered = false; st.method = 'cash';
      toast(L(`Sale ${res.order.number} recorded.`, `Vente ${res.order.number} enregistrée.`));
      openReceiptModal(res, biz(), {
        onClose: () => {
          refreshCatalog();
        }
      });
      refreshCatalog();
    } catch (err) {
      st.busy = false;
      toast(errMessage(err), 'error');
      renderCart();
    }
  }

  async function refreshCatalog() {
    try {
      const fresh = await load(st.catalog.store.id);
      st.catalog = fresh;
      // Remove cart lines that no longer exist or exceed stock
      for (const [key, line] of [...st.cart.entries()]) {
        const p = fresh.products.find((x) => x.id === line.product_id);
        if (!p) { st.cart.delete(key); continue; }
        const stock = line.variant_id ? (fresh.variants.find((v) => v.id === line.variant_id)?.stock ?? 0) : p.stock;
        if (stock <= 0) st.cart.delete(key); else if (line.qty > stock) line.qty = stock;
      }
      st.busy = false;
      renderCats(); renderGrid(); renderCart();
    } catch { st.busy = false; }
  }

  /* ----------------------------- Events ----------------------------- */

  const applySearch = debounce(() => { st.search = searchEl.value; renderGrid(); }, 120);
  searchEl.addEventListener('input', applySearch);

  searchEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      const q = searchEl.value.trim().toLowerCase();
      if (!q) return;
      // 1) Exact barcode / SKU on a variant
      for (const v of st.catalog.variants) {
        if ((v.barcode || '').toLowerCase() === q || (v.sku || '').toLowerCase() === q) {
          const p = st.catalog.products.find((x) => x.id === v.product_id);
          if (p) { addToCart(p, v, 1); searchEl.value = ''; st.search = ''; renderGrid(); }
          return;
        }
      }
      // 2) Exact barcode / SKU on a product
      const exact = st.catalog.products.find((p) => (p.barcode || '').toLowerCase() === q || (p.sku || '').toLowerCase() === q);
      if (exact) {
        const vs = variantsOf(exact.id);
        if (vs.length) openVariantPicker(exact); else addToCart(exact, null, 1);
        searchEl.value = ''; st.search = ''; renderGrid();
        return;
      }
      // 3) First match in the filtered list
      const list = filtered();
      if (list.length > 0) {
        const p = list[0];
        const vs = variantsOf(p.id);
        if (vs.length) openVariantPicker(p); else addToCart(p, null, 1);
        searchEl.value = ''; st.search = ''; renderGrid();
      }
    } else if (ev.key === 'Escape') {
      searchEl.value = ''; st.search = ''; renderGrid();
    }
  });

  catsEl.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-cat]');
    if (!b) return;
    const val = b.getAttribute('data-cat');
    st.category = val === 'all' ? 'all' : Number(val);
    renderCats(); renderGrid();
  });

  gridEl.addEventListener('click', (ev) => {
    const tile = ev.target.closest('[data-product]');
    if (!tile || tile.disabled) return;
    const p = st.catalog.products.find((x) => x.id === Number(tile.getAttribute('data-product')));
    if (!p) return;
    const vs = variantsOf(p.id);
    if (vs.length) openVariantPicker(p); else addToCart(p, null, 1);
  });

  storeEl.addEventListener('change', async () => {
    const sid = Number(storeEl.value);
    try {
      const fresh = await load(sid);
      st.catalog = fresh; st.cart.clear(); st.customerId = null; st.category = 'all'; st.search = ''; searchEl.value = '';
      st.discount = ''; st.tendered = null; st.touchedTendered = false;
      state.posStoreId = fresh.store.id;
      renderCats(); renderGrid(); renderCart();
    } catch (err) { toast(errMessage(err), 'error'); }
  });

  cartEl.addEventListener('click', (ev) => {
    const plus = ev.target.closest('[data-plus]');
    const minus = ev.target.closest('[data-minus]');
    const remove = ev.target.closest('[data-remove]');
    const method = ev.target.closest('[data-method]');
    const quick = ev.target.closest('[data-quick]');
    const clear = ev.target.closest('[data-clear]');
    const checkoutBtn = ev.target.closest('#pos-checkout');
    if (plus) {
      const line = st.cart.get(plus.getAttribute('data-plus'));
      if (!line) return;
      if (line.qty + 1 > line.stock) { toast(L(`Only ${line.stock} in stock.`, `Seulement ${line.stock} en stock.`), 'error'); return; }
      line.qty += 1; st.touchedTendered = false; renderCart();
    } else if (minus) {
      const key = minus.getAttribute('data-minus');
      const line = st.cart.get(key);
      if (!line) return;
      if (line.qty <= 1) st.cart.delete(key); else line.qty -= 1;
      st.touchedTendered = false; renderCart();
    } else if (remove) {
      st.cart.delete(remove.getAttribute('data-remove')); st.touchedTendered = false; renderCart();
    } else if (method) {
      st.method = method.getAttribute('data-method'); renderCart();
    } else if (quick) {
      st.tendered = Number(quick.getAttribute('data-quick')); st.touchedTendered = true; renderCart();
    } else if (clear) {
      st.cart.clear(); st.discount = ''; st.tendered = null; st.touchedTendered = false; renderCart();
    } else if (checkoutBtn) {
      checkout();
    }
  });

  cartEl.addEventListener('change', (ev) => {
    if (ev.target.id === 'pos-customer') {
      st.customerId = ev.target.value ? Number(ev.target.value) : null;
      renderCart();
    }
  });

  cartEl.addEventListener('input', (ev) => {
    if (ev.target.id === 'pos-discount') {
      const raw = ev.target.value;
      st.discount = raw;
      st.touchedTendered = false;
      // Update totals without replacing the focused discount input.
      const pos = ev.target.selectionStart;
      renderCart();
      const inp = cartEl.querySelector('#pos-discount');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch { /* ignore */ } }
    } else if (ev.target.id === 'pos-tendered') {
      st.tendered = ev.target.value === '' ? 0 : Number(ev.target.value);
      st.touchedTendered = true;
      const pos = ev.target.selectionStart;
      renderCart();
      const inp = cartEl.querySelector('#pos-tendered');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch { /* ignore */ } }
    }
  });

  const keyHandler = (ev) => {
    if (ev.key === 'F2' || (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''))) {
      ev.preventDefault();
      searchEl.focus(); searchEl.select();
    }
  };
  document.addEventListener('keydown', keyHandler);
  state.pageCleanup = () => document.removeEventListener('keydown', keyHandler);

  renderCats();
  renderGrid();
  renderCart();
  if (!('ontouchstart' in window)) searchEl.focus();
}
