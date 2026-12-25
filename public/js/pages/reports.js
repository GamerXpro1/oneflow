// Reports: sales, product performance, customers, inventory, expenses, period comparison + CSV exports.
import { get, download } from '../api.js';
import { state, can, biz, setPeriod } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pctText, pageHead, periodSelector, bindPeriod, spinner, errMessage, toast,
  lineChart, hbars, donutChart, columnChart, dateShort, bucketLabel, esc, badge
} from '../ui.js';

const TABS = [
  ['sales', 'Sales', 'reports'],
  ['products', 'Products', 'products'],
  ['customers', 'Customers', 'customers'],
  ['inventory', 'Inventory', 'inventory'],
  ['expenses', 'Expenses', 'finance'],
  ['compare', 'Comparison', 'trending']
];
const TAB_LABEL = {
  sales: L('Sales', 'Ventes'), products: L('Products', 'Produits'), customers: L('Customers', 'Clients'),
  inventory: L('Inventory', 'Stock'), expenses: L('Expenses', 'Dépenses'), compare: L('Period comparison', 'Comparaison de périodes')
};

export default async function renderReports(el, ctx) {
  const qs = new URLSearchParams(location.search);
  let tab = TABS.some((x) => x[0] === qs.get('tab')) ? qs.get('tab') : 'sales';
  const cur = biz().currency;
  const p = encodeURIComponent(state.period);

  mount(el, html`<div>
    ${pageHead(L('Reports', 'Rapports'), L('Understand what sells, what it earns and where your money goes. Every figure comes from your stored data.', 'Comprenez ce qui se vend, ce que cela rapporte et où passe votre argent. Chaque chiffre provient de vos données enregistrées.'), html`${periodSelector()}`)}
    <div class="tabs" role="tablist">
      ${TABS.map(([id, , ic]) => html`<button type="button" class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${icon(ic, 15)} ${TAB_LABEL[id]}</button>`)}
    </div>
    <div id="rep-body">${spinner()}</div>
  </div>`);
  const body = el.querySelector('#rep-body');

  bindPeriod(el, (value) => { setPeriod(value); ctx.reload(); });
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.getAttribute('data-tab');
    history.replaceState({}, '', '/app/reports' + (tab === 'sales' ? '' : '?tab=' + tab));
    el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  }));

  async function exportCsv(type, name) {
    try { await download(`/api/biz/reports/export?type=${type}&period=${p}`, `1flow-${type}-${state.period}.csv`); }
    catch (err) {
      toast(errMessage(err), 'error');
      if (err.code === 'PLAN_FEATURE' && can('billing.manage')) setTimeout(() => ctx.navigate('/app/billing'), 1200);
    }
  }

  function lock(err) {
    body.innerHTML = html`<div class="card feature-lock">
      <div class="empty-ico">${icon('lock', 26)}</div>
      <h3>${L('Advanced report', 'Rapport avancé')}</h3>
      <p class="muted">${errMessage(err)}</p>
      <div class="mt-2">${can('billing.manage') ? html`<a class="btn btn-primary" href="/app/billing">${icon('star', 15)} ${L('See plans', 'Voir les forfaits')}</a>` : ''}</div>
    </div>`.s;
  }

  function statCard(ico, tone, label, value, sub = '') {
    return html`<div class="stat-card"><div class="stat-top"><span class="stat-label">${label}</span><span class="stat-ico ${tone}">${icon(ico, 17)}</span></div>
      <div class="stat-value">${value}</div>${sub ? html`<div class="stat-sub"><span>${sub}</span></div>` : ''}</div>`;
  }
  function deltaBadge(v) {
    if (v === null || v === undefined) return html`<span class="delta flat">—</span>`;
    return html`<span class="delta ${v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat'}">${icon(v > 0.05 ? 'arrowUp' : v < -0.05 ? 'arrowDown' : 'minus', 11)} ${pctText(v)}</span>`;
  }
  function exportBtn(type, label) {
    return html`<button type="button" class="btn btn-secondary btn-sm" data-export="${type}">${icon('download', 14)} ${label}</button>`;
  }
  function bindExports() {
    body.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => {
      const ty = b.getAttribute('data-export');
      exportCsv(ty, ty);
    }));
  }

  async function draw() {
    body.innerHTML = html`${spinner(L('Building report…', 'Construction du rapport…'))}`.s;
    try {
      if (tab === 'sales') return await tabSales();
      if (tab === 'products') return await tabProducts();
      if (tab === 'customers') return await tabCustomers();
      if (tab === 'inventory') return await tabInventory();
      if (tab === 'expenses') return await tabExpenses();
      return await tabCompare();
    } catch (err) {
      if (err.code === 'PLAN_FEATURE') return lock(err);
      body.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`;
    }
  }

  /* ---------- Sales ---------- */
  async function tabSales() {
    const r = await get(`/api/biz/reports/sales?period=${p}`);
    const tt = r.totals;
    const comp = r.comparison;
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${statCard('wallet', '', L('Revenue (excl. tax)', 'Chiffre d\'affaires (hors taxe)'), money(tt.revenue, cur), comp ? html`${deltaBadge(comp.revenue)} ${L('vs previous period', 'vs période précédente')}` : `${num(tt.ordersCount)} ${L('orders', 'commandes')}`)}
        ${statCard('trending', 'info', L('Gross profit', 'Bénéfice brut'), money(tt.grossProfit, cur), `${L('Margin', 'Marge')} ${num(tt.margin, 1)}%`)}
        ${statCard('finance', 'accent', L('Expenses', 'Dépenses'), money(tt.expenses, cur), comp ? html`${deltaBadge(comp.expenses)} ${L('vs previous period', 'vs période précédente')}` : '')}
        ${statCard('trending', 'purple', L('Net profit (estimated)', 'Bénéfice net (estimé)'), money(tt.netProfit, cur), `${L('Net margin', 'Marge nette')} ${num(tt.netMargin, 1)}%`)}
      </div>
      <div class="detail-grid">
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Revenue trend', 'Évolution du chiffre d\'affaires')}</div><div class="card-sub">${dateShort(r.period.from)} → ${dateShort(r.period.to)}</div></div>${exportBtn('sales', L('Export sales (CSV)', 'Exporter les ventes (CSV)'))}</div>
            <div class="card-body">${lineChart(r.series.map((s) => ({ label: bucketLabel(s.key, r.granularity), value: s.revenue })), { formatter: (v) => money(v, cur) })}</div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Sales by store', 'Ventes par boutique')}</div><div class="card-sub">${L('Net revenue per boutique', 'Chiffre d\'affaires net par boutique')}</div></div></div>
            <div class="card-body">${r.byStore.length ? hbars(r.byStore.map((s) => ({ label: s.store_name, value: s.revenue, display: money(s.revenue, cur) })).map((x) => ({ ...x })), { formatter: (v) => money(v, cur) }) : html`<div class="chart-empty">${L('No sales in this period.', 'Aucune vente sur cette période.')}</div>`}</div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Payments by method', 'Paiements par moyen')}</div></div>
            ${r.byPaymentMethod.length === 0
              ? html`<div class="card-body muted small">${L('No payment recorded in this period.', 'Aucun paiement sur cette période.')}</div>`
              : html`<div class="table-wrap"><table class="table">
                  <thead><tr><th>${L('Method', 'Moyen')}</th><th class="num">${L('Received', 'Encaissé')}</th><th class="num">${L('Refunded', 'Remboursé')}</th></tr></thead>
                  <tbody>${r.byPaymentMethod.map((m) => html`<tr><td>${t('methods', m.method)}</td><td class="num">${money(m.received, cur)}</td><td class="num">${m.refunded ? `− ${money(m.refunded, cur)}` : '—'}</td></tr>`)}</tbody>
                </table></div>`}
          </div>
        </div>
        <div class="detail-col">
          ${comp ? html`<div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Compared with previous period', 'Comparé à la période précédente')}</div><div class="card-sub">${dateShort(r.prevPeriod.from)} → ${dateShort(r.prevPeriod.to)}</div></div></div>
            <div class="table-wrap"><table class="table"><tbody>
              ${[[L('Revenue', 'Chiffre d\'affaires'), comp.revenue, comp.previous.revenue], [L('Gross profit', 'Bénéfice brut'), comp.grossProfit, comp.previous.grossProfit], [L('Expenses', 'Dépenses'), comp.expenses, comp.previous.expenses], [L('Net profit', 'Bénéfice net'), comp.netProfit, comp.previous.netProfit]].map(([label, delta, prev]) => html`<tr><td>${label}<span class="sub">${L('Previous', 'Précédent')} : ${money(prev, cur)}</span></td><td class="num">${deltaBadge(delta)}</td></tr>`)}
              <tr><td>${L('Orders', 'Commandes')}<span class="sub">${L('Previous', 'Précédent')} : ${num(comp.previous.ordersCount)}</span></td><td class="num">${deltaBadge(comp.ordersCount)}</td></tr>
              <tr><td>${L('Items sold', 'Articles vendus')}</td><td class="num">${deltaBadge(comp.itemsSold)}</td></tr>
            </tbody></table></div>
          </div>` : html`<div class="card"><div class="card-body"><div class="alert tone-info" style="margin:0">${icon('info', 18)}<div>${L('Period-over-period comparison is part of Advanced reports (Starter plan and above).', 'La comparaison de périodes fait partie des rapports avancés (forfait Starter et supérieurs).')}</div></div></div></div>`}
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Key figures', 'Chiffres clés')}</div></div>
            <div class="card-body"><dl class="kv">
              <dt>${L('Gross sales (incl. tax)', 'Ventes brutes (taxes incl.)')}</dt><dd>${money(tt.grossRevenue, cur)}</dd>
              <dt>${L('Refunds', 'Remboursements')}</dt><dd>${money(tt.refunds, cur)}</dd>
              <dt>${L('Cost of goods sold', 'Coût des marchandises')}</dt><dd>${money(tt.cogs, cur)}</dd>
              <dt>${L('Discounts given', 'Remises accordées')}</dt><dd>${money(tt.discounts, cur)}</dd>
              <dt>${L('Tax collected', 'Taxe collectée')}</dt><dd>${money(tt.tax, cur)}</dd>
              <dt>${L('Orders', 'Commandes')}</dt><dd>${num(tt.ordersCount)}</dd>
              <dt>${L('Average sale', 'Panier moyen')}</dt><dd>${money(tt.avgOrder, cur)}</dd>
              <dt>${L('Items sold', 'Articles vendus')}</dt><dd>${num(tt.itemsSold)}</dd>
            </dl></div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Sales by channel', 'Ventes par canal')}</div></div>
            <div class="card-body">${donutChart(r.byChannel.map((c) => ({ label: t('channels', c.channel), value: c.revenue })), { formatter: (v) => money(v, cur), size: 150, thickness: 20 })}</div>
          </div>
        </div>
      </div>
    </div>`.s;
    bindExports();
  }

  /* ---------- Products ---------- */
  async function tabProducts() {
    const r = await get(`/api/biz/reports/products?period=${p}`);
    const s = r.summary;
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${statCard('products', '', L('Products sold', 'Produits vendus'), num(s.productsSold), `${num(s.unitsSold)} ${L('unit(s)', 'unité(s)')}`)}
        ${statCard('wallet', 'info', L('Revenue from products', 'CA des produits'), money(s.revenue, cur), '')}
        ${statCard('trending', 'purple', L('Gross profit', 'Bénéfice brut'), money(s.profit, cur), `${L('Margin', 'Marge')} ${num(s.margin, 1)}%`)}
        ${statCard('box', 'accent', L('Slow movers (no sale)', 'Produits dormants (sans vente)'), num(r.slowMovers.length), `${L('Stock value', 'Valeur stock')} : ${money(r.slowMoversValue, cur)}`)}
      </div>
      <div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Product performance', 'Performance des produits')}</div><div class="card-sub">${L('Ranked by revenue in the period', 'Classés par chiffre d\'affaires sur la période')}</div></div>${exportBtn('products', L('Export (CSV)', 'Exporter (CSV)'))}</div>
          ${r.items.length === 0
            ? html`<div class="card-body"><div class="chart-empty">${L('No product sold in this period.', 'Aucun produit vendu sur cette période.')}</div></div>`
            : html`<div class="table-wrap"><table class="table">
                <thead><tr><th>${L('Product', 'Produit')}</th><th class="num">${L('Qty', 'Qté')}</th><th class="num">${L('Revenue', 'CA')}</th><th class="num">${L('COGS', 'Coût')}</th><th class="num">${L('Profit', 'Marge €')}</th><th class="num">${L('Margin', 'Taux')}</th><th class="num">${L('Stock', 'Stock')}</th></tr></thead>
                <tbody>${r.items.map((it) => html`<tr>
                  <td><strong>${it.name}</strong><span class="sub">${it.sku || '—'}</span></td>
                  <td class="num">${num(it.qty)}</td><td class="num">${money(it.revenue, cur)}</td>
                  <td class="num">${money(it.cogs, cur)}</td>
                  <td class="num"><strong style="color:${it.profit >= 0 ? 'var(--success)' : 'var(--danger)'}">${money(it.profit, cur)}</strong></td>
                  <td class="num">${it.margin === null ? '—' : `${num(it.margin, 1)}%`}</td>
                  <td class="num">${num(it.stock)}</td>
                </tr>`)}</tbody></table></div>`}
        </div>
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Slow-moving products', 'Produits qui ne se vendent pas')}</div><div class="card-sub">${L('In stock, with no sale in the period. They tie up cash.', 'En stock, sans vente sur la période. Ils immobilisent de la trésorerie.')}</div></div></div>
            ${r.slowMovers.length === 0
              ? html`<div class="card-body"><div class="alert tone-success" style="margin:0">${icon('check', 17)}<div>${L('Every product in stock sold at least once in this period.', 'Chaque produit en stock a été vendu au moins une fois sur la période.')}</div></div></div>`
              : html`<div class="list-rows">${r.slowMovers.map((m) => html`<div class="list-row">
                  <span class="stat-ico accent" style="width:32px;height:32px">${icon('clock', 15)}</span>
                  <div class="lr-main"><div class="lr-title">${m.name}</div><div class="lr-sub">${m.sku || '—'} · ${num(m.stock)} ${L('in stock', 'en stock')}</div></div>
                  <div class="lr-side"><div class="lr-amount">${money(m.stock_value, cur)}</div></div>
                </div>`)}</div>`}
          </div>
          <div class="card"><div class="card-body"><div class="alert tone-info" style="margin:0">${icon('info', 18)}<div>${L('Profit per product = revenue − cost of goods at the time of sale. It excludes expenses such as rent or salaries.', 'Bénéfice par produit = chiffre d\'affaires − coût des marchandises au moment de la vente. Hors dépenses comme le loyer ou les salaires.')}</div></div></div></div>
        </div>
      </div>
    </div>`.s;
    bindExports();
  }

  /* ---------- Customers ---------- */
  async function tabCustomers() {
    const r = await get(`/api/biz/reports/customers?period=${p}`);
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${statCard('customers', '', L('Total customers', 'Clients au total'), num(r.totalCustomers), '')}
        ${statCard('users', 'info', L('New customers (period)', 'Nouveaux clients (période)'), num(r.newCustomers), `${dateShort(r.period.from)} → ${dateShort(r.period.to)}`)}
        ${statCard('clock', 'accent', L('Owed by customers', 'Créances clients'), money(r.receivables.total, cur), `${num(r.receivables.count)} ${L('order(s) with a balance', 'commande(s) avec solde')}`)}
        ${statCard('alert', 'danger', L('Overdue (30+ days)', 'Échu (30+ jours)'), money(r.receivables.overdue, cur), '')}
      </div>
      <div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Top customers', 'Meilleurs clients')}</div><div class="card-sub">${L('By amount spent in the period', 'Par montant dépensé sur la période')}</div></div>${exportBtn('customers', L('Export (CSV)', 'Exporter (CSV)'))}</div>
          ${r.topCustomers.length === 0
            ? html`<div class="card-body"><div class="chart-empty">${L('No customer purchase in this period.', 'Aucun achat client sur cette période.')}</div></div>`
            : html`<div class="table-wrap"><table class="table">
                <thead><tr><th>${L('Customer', 'Client')}</th><th>${L('Phone', 'Téléphone')}</th><th class="num">${L('Orders', 'Commandes')}</th><th class="num">${L('Spent', 'Dépensé')}</th><th class="num">${L('Balance', 'Solde dû')}</th></tr></thead>
                <tbody>${r.topCustomers.map((c) => html`<tr><td><strong>${c.name}</strong>${c.last_order ? html`<span class="sub">${L('Last', 'Dernier')} : ${dateShort(c.last_order)}</span>` : ''}</td><td>${c.phone || '—'}</td><td class="num">${num(c.orders)}</td><td class="num"><strong>${money(c.spent, cur)}</strong></td><td class="num">${c.balance > 0 ? html`<span class="badge tone-danger">${money(c.balance, cur)}</span>` : '—'}</td></tr>`)}</tbody>
              </table></div>`}
        </div>
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Customers with a balance', 'Clients débiteurs')}</div><div class="card-sub">${L('Follow up to collect outstanding credit', 'Relancez pour encaisser le crédit en cours')}</div></div></div>
          ${r.topDebtors.length === 0
            ? html`<div class="card-body"><div class="alert tone-success" style="margin:0">${icon('check', 17)}<div>${L('No customer owes you money.', 'Aucun client ne vous doit d\'argent.')}</div></div></div>`
            : html`<div class="list-rows">${r.topDebtors.map((c) => html`<div class="list-row">
                <span class="stat-ico danger" style="width:32px;height:32px">${icon('customers', 15)}</span>
                <div class="lr-main"><div class="lr-title">${c.name}</div><div class="lr-sub">${c.phone || '—'}</div></div>
                <div class="lr-side"><div class="lr-amount" style="color:var(--danger)">${money(c.balance, cur)}</div></div>
              </div>`)}</div>`}
        </div>
      </div>
    </div>`.s;
    bindExports();
  }

  /* ---------- Inventory ---------- */
  async function tabInventory() {
    const r = await get('/api/biz/reports/inventory');
    const tt = r.totals;
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${statCard('box', '', L('Stock value at cost', 'Valeur du stock au coût'), money(tt.valuationCost, cur), `${num(tt.units)} ${L('unit(s)', 'unité(s)')} · ${num(tt.products)} ${L('product(s)', 'produit(s)')}`)}
        ${statCard('trending', 'info', L('Retail value', 'Valeur au prix de vente'), money(tt.valuationRetail, cur), '')}
        ${statCard('wallet', 'purple', L('Potential gross margin', 'Marge brute potentielle'), money(tt.potentialProfit, cur), L('If all stock is sold at current prices', 'Si tout le stock est vendu aux prix actuels'))}
        ${statCard('alert', tt.lowStock + tt.outOfStock ? 'danger' : '', L('Alerts', 'Alertes'), num(tt.lowStock + tt.outOfStock), `${num(tt.outOfStock)} ${L('out of stock', 'en rupture')} · ${num(tt.lowStock)} ${L('low', 'bas')}`)}
      </div>
      <div class="detail-grid">
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Stock by store', 'Stock par boutique')}</div></div>${exportBtn('inventory', L('Export (CSV)', 'Exporter (CSV)'))}</div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>${L('Store', 'Boutique')}</th><th class="num">${L('Units', 'Unités')}</th><th class="num">${L('Value at cost', 'Valeur au coût')}</th><th class="num">${L('Retail value', 'Valeur de vente')}</th></tr></thead>
              <tbody>${r.byStore.map((s) => html`<tr><td><strong>${s.name}</strong></td><td class="num">${num(s.units)}</td><td class="num">${money(s.value_cost, cur)}</td><td class="num">${money(s.value_retail, cur)}</td></tr>`)}</tbody>
            </table></div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Stock by category', 'Stock par catégorie')}</div></div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>${L('Category', 'Catégorie')}</th><th class="num">${L('Products', 'Produits')}</th><th class="num">${L('Units', 'Unités')}</th><th class="num">${L('Value at cost', 'Valeur au coût')}</th><th class="num">${L('Retail value', 'Valeur de vente')}</th></tr></thead>
              <tbody>${r.byCategory.map((c) => html`<tr><td><strong>${c.category || L('Uncategorized', 'Sans catégorie')}</strong></td><td class="num">${num(c.products)}</td><td class="num">${num(c.units)}</td><td class="num">${money(c.value_cost, cur)}</td><td class="num">${money(c.value_retail, cur)}</td></tr>`)}</tbody>
            </table></div>
            <div class="card-body" style="padding-top:14px">${hbars(r.byCategory.slice(0, 8).map((c) => ({ label: c.category || L('Uncategorized', 'Sans catégorie'), value: c.value_cost })), { formatter: (v) => money(v, cur) })}</div>
          </div>
        </div>
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Out of stock', 'En rupture')}</div><span class="badge ${r.outOfStock.length ? 'tone-danger' : 'tone-neutral'}">${num(r.outOfStock.length)}</span></div>
            ${r.outOfStock.length === 0
              ? html`<div class="card-body muted small">${L('No product is out of stock.', 'Aucun produit en rupture.')}</div>`
              : html`<div class="list-rows">${r.outOfStock.slice(0, 12).map((p) => html`<div class="list-row"><span class="stat-ico danger" style="width:32px;height:32px">${icon('alert', 15)}</span><div class="lr-main"><div class="lr-title">${p.name}</div><div class="lr-sub">${p.sku || '—'}</div></div></div>`)}</div>`}
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Low stock', 'Stock bas')}</div><span class="badge ${r.lowStock.length ? 'tone-warning' : 'tone-neutral'}">${num(r.lowStock.length)}</span></div>
            ${r.lowStock.length === 0
              ? html`<div class="card-body muted small">${L('No product is below its alert level.', 'Aucun produit sous son seuil d\'alerte.')}</div>`
              : html`<div class="list-rows">${r.lowStock.slice(0, 12).map((p) => html`<div class="list-row"><span class="stat-ico accent" style="width:32px;height:32px">${icon('box', 15)}</span><div class="lr-main"><div class="lr-title">${p.name}</div><div class="lr-sub">${p.sku || '—'} · ${L('alert at', 'seuil')} ${num(p.stock_alert)}</div></div><div class="lr-side"><span class="badge tone-warning">${num(p.stock)}</span></div></div>`)}</div>`}
          </div>
        </div>
      </div>
    </div>`.s;
    bindExports();
  }

  /* ---------- Expenses ---------- */
  async function tabExpenses() {
    const r = await get(`/api/biz/reports/expenses?period=${p}`);
    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${statCard('finance', 'accent', L('Total expenses', 'Total des dépenses'), money(r.total, cur), `${num(r.count)} ${L('expense(s)', 'dépense(s)')}`)}
        ${statCard('wallet', '', L('Average expense', 'Dépense moyenne'), money(r.count ? r.total / r.count : 0, cur), `${dateShort(r.period.from)} → ${dateShort(r.period.to)}`)}
        ${statCard('trending', 'info', L('Largest category', 'Principale catégorie'), r.byCategory[0] ? r.byCategory[0].category : '—', r.byCategory[0] ? `${money(r.byCategory[0].total, cur)} · ${num(r.byCategory[0].share, 1)}%` : '')}
        ${statCard('trending', r.comparison && r.comparison.total > 0 ? 'danger' : 'purple', L('vs previous period', 'vs période précédente'), r.comparison ? pctText(r.comparison.total) : '—', r.comparison ? `${L('Previous', 'Précédent')} : ${money(r.comparison.previous, cur)}` : L('Advanced reports', 'Rapports avancés'))}
      </div>
      <div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Largest expenses', 'Principales dépenses')}</div><div class="card-sub">${L('Top 20 expenses of the period', '20 plus grosses dépenses de la période')}</div></div>${exportBtn('expenses', L('Export (CSV)', 'Exporter (CSV)'))}</div>
          ${r.topExpenses.length === 0
            ? html`<div class="card-body"><div class="chart-empty">${L('No expense recorded in this period.', 'Aucune dépense enregistrée sur cette période.')}</div></div>`
            : html`<div class="table-wrap"><table class="table">
                <thead><tr><th>${L('Date', 'Date')}</th><th>${L('Category', 'Catégorie')}</th><th>${L('Description', 'Description')}</th><th>${L('Method', 'Moyen')}</th><th class="num">${L('Amount', 'Montant')}</th></tr></thead>
                <tbody>${r.topExpenses.map((e) => html`<tr><td class="nowrap">${dateShort(e.expense_date)}</td><td><span class="badge tone-neutral">${e.category}</span></td><td>${e.description || '—'}</td><td>${t('methods', e.method)}</td><td class="num"><strong>${money(e.amount, cur)}</strong></td></tr>`)}</tbody>
              </table></div>`}
        </div>
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Expenses by category', 'Dépenses par catégorie')}</div></div>
            <div class="card-body">${donutChart(r.byCategory.map((c) => ({ label: c.category, value: c.total })), { formatter: (v) => money(v, cur) })}</div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Expenses by payment method', 'Dépenses par moyen de paiement')}</div></div>
            <div class="card-body">${r.byMethod.length ? hbars(r.byMethod.map((m) => ({ label: t('methods', m.method), value: m.total })), { formatter: (v) => money(v, cur), tone: 'accent' }) : html`<div class="chart-empty">${L('No expense in this period.', 'Aucune dépense sur cette période.')}</div>`}</div>
          </div>
        </div>
      </div>
    </div>`.s;
    bindExports();
  }

  /* ---------- Comparison ---------- */
  async function tabCompare() {
    const r = await get(`/api/biz/reports/overview?period=${p}`);
    const rows = [
      ['revenue', L('Revenue', 'Chiffre d\'affaires'), 'money'],
      ['grossProfit', L('Gross profit', 'Bénéfice brut'), 'money'],
      ['expenses', L('Expenses', 'Dépenses'), 'money'],
      ['netProfit', L('Net profit (estimated)', 'Bénéfice net (estimé)'), 'money'],
      ['ordersCount', L('Orders', 'Commandes'), 'num'],
      ['itemsSold', L('Items sold', 'Articles vendus'), 'num'],
      ['avgOrder', L('Average sale', 'Panier moyen'), 'money'],
      ['newCustomers', L('New customers', 'Nouveaux clients'), 'num'],
      ['newProducts', L('New products', 'Nouveaux produits'), 'num']
    ];
    const fmt = (kind, v) => (kind === 'money' ? money(v, cur) : num(v));
    body.innerHTML = html`<div>
      <div class="card mb-3">
        <div class="card-head bordered"><div><div class="card-title">${L('Current period vs previous period', 'Période actuelle vs période précédente')}</div><div class="card-sub">${dateShort(r.period.from)} → ${dateShort(r.period.to)} ${L('compared with', 'comparé à')} ${dateShort(r.prevPeriod.from)} → ${dateShort(r.prevPeriod.to)}</div></div></div>
        <div class="table-wrap"><table class="table compare-table">
          <thead><tr><th>${L('Indicator', 'Indicateur')}</th><th class="num">${L('Previous period', 'Période précédente')}</th><th class="num">${L('Current period', 'Période actuelle')}</th><th class="num">${L('Change', 'Variation')}</th></tr></thead>
          <tbody>${rows.map(([key, label, kind]) => html`<tr>
            <td><strong>${label}</strong></td>
            <td class="num">${fmt(kind, r.previous[key])}</td>
            <td class="num"><strong>${fmt(kind, r.current[key])}</strong></td>
            <td class="num">${deltaBadge(r.deltas[key])}</td>
          </tr>`)}</tbody>
        </table></div>
        <div class="card-foot">${L('Outstanding customer balances:', 'Créances clients :')} <strong>${money(r.receivables, cur)}</strong> · ${L('Supplier balances:', 'Dettes fournisseurs :')} <strong>${money(r.payables, cur)}</strong></div>
      </div>
      <div class="detail-grid">
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Orders: previous vs current', 'Commandes : précédent vs actuel')}</div></div>
          <div class="card-body">${columnChart([
            { label: L('Previous', 'Précédent'), value: r.previous.ordersCount },
            { label: L('Current', 'Actuel'), value: r.current.ordersCount }
          ], { height: 150, formatter: (v) => num(v) })}</div>
        </div>
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Net profit: previous vs current', 'Bénéfice net : précédent vs actuel')}</div></div>
          <div class="card-body">${columnChart([
            { label: L('Previous', 'Précédent'), value: Math.max(0, r.previous.netProfit) },
            { label: L('Current', 'Actuel'), value: Math.max(0, r.current.netProfit) }
          ], { height: 150, formatter: (v) => money(v, cur), tone: 'accent' })}</div>
        </div>
      </div>
    </div>`.s;
  }

  await draw();
  void badge; void raw;
}
