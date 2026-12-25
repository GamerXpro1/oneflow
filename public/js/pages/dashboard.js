// Business dashboard — every number comes from stored data.
import { get, ApiError } from '../api.js';
import { state, setPeriod, can, biz, planInfo, currency } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, mount, icon, money, num, pctText, pageHead, periodSelector, bindPeriod, orderBadge, paymentBadge,
  lineChart, hbars, spinner, errMessage, bucketLabel, dateLong, compactMoney, money as M
} from '../ui.js';

function deltaBadge(v) {
  if (v === null || v === undefined) return html`<span class="delta flat">—</span>`;
  const cls = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
  const ico = v > 0.05 ? 'arrowUp' : v < -0.05 ? 'arrowDown' : 'minus';
  return html`<span class="delta ${cls}">${icon(ico, 11)} ${pctText(v)}</span>`;
}

function notifText(n) {
  if (n.type === 'out_of_stock' || n.type === 'low_stock' || n.type === 'pending_orders') return t('notifications', n.type, { count: n.count });
  if (n.type === 'unpaid_orders') return t('notifications', n.type, { count: n.count, amount: money(n.amount) });
  if (n.type === 'trial_ending') return t('notifications', n.type, { days: n.days });
  if (n.type === 'product_limit') return t('notifications', n.type, { limit: n.limit });
  if (n.type === 'product_limit_near') return t('notifications', n.type, { used: n.used, limit: n.limit });
  if (n.type === 'ai_limit') return t('notifications', n.type, { limit: n.limit });
  return '';
}

export default async function renderDashboard(el, ctx) {
  mount(el, spinner(L('Loading dashboard…', 'Chargement du tableau de bord…')));
  let data;
  try {
    data = await get(`/api/biz/dashboard?period=${encodeURIComponent(state.period)}`);
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  const cur = data.currency;
  const fin = data.financial;
  const s = data.sales;
  const d = data.deltas;
  const counts = data.counts;
  const p = planInfo();
  const chartPoints = data.series.map((pt) => ({
    label: bucketLabel(pt.key, data.granularity),
    value: fin ? pt.revenue : pt.orders
  }));
  const chartTitle = fin ? L('Revenue trend', 'Tendance du chiffre d\'affaires') : L('Sales trend', 'Tendance des ventes');
  const chartFormatter = fin ? (v) => money(v, cur) : (v) => L(`${num(v)} sale(s)`, `${num(v)} vente(s)`);
  const notifs = data.notifications || [];
  const orderTotal = (o) => (fin || o.total !== undefined ? money(o.total, cur) : '');

  const htmlOut = html`<div>
    ${pageHead(
      L('Dashboard', 'Tableau de bord'),
      `${biz().name} · ${dateLong(data.period.from)} → ${dateLong(data.period.to)}`,
      html`${periodSelector()}${can('pos.sell') ? html`<a class="btn btn-primary" href="/app/pos">${icon('plus', 16)} ${L('New sale', 'Nouvelle vente')}</a>` : ''}`
    )}

    ${fin ? html`
      <div class="dash-grid" style="margin-bottom:18px">
        <div class="card">
          <div class="hero-stat">
            <div class="grow">
              <div class="lbl">${L('REVENUE (EXCL. TAX)', 'CHIFFRE D\'AFFAIRES (HORS TAXE)')}</div>
              <div class="row wrap gap-2"><span class="big">${money(s.revenue, cur)}</span>${deltaBadge(d.revenue)}</div>
              <div class="muted small mt-1">${L('Refunds', 'Remboursements')} : ${money(s.refunds, cur)} · ${L('vs previous period', 'vs période précédente')} : ${pctText(d.revenue)}</div>
            </div>
            <div class="mini"><span>${L('Gross profit', 'Bénéfice brut')}</span><b>${money(s.grossProfit, cur)}</b><span>${L('Margin', 'Marge')} ${num(s.grossMargin, 1)}%</span></div>
            <div class="mini"><span>${L('Expenses', 'Dépenses')}</span><b>${money(s.expenses, cur)}</b></div>
            <div class="mini"><span>${L('Net profit (est.)', 'Bénéfice net (est.)')}</span><b>${money(s.netProfit, cur)}</b><span class="row gap-1">${deltaBadge(d.netProfit)}</span></div>
          </div>
          <div class="card-head" style="padding-top:6px"><div><div class="card-title">${chartTitle}</div><div class="card-sub">${data.granularity === 'hour' ? L('By hour', 'Par heure') : data.granularity === 'month' ? L('By month', 'Par mois') : L('By day', 'Par jour')}</div></div></div>
          ${lineChart(chartPoints, { formatter: chartFormatter, height: 215 })}
        </div>
        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('At a glance', 'En un coup d\'œil')}</div></div>
          <div class="list-rows">
            ${glanceRow('orders', L('Orders / sales', 'Commandes / ventes'), num(s.ordersCount), deltaBadge(d.ordersCount))}
            ${glanceRow('trending', L('Average sale', 'Panier moyen'), money(s.avgOrder, cur), '')}
            ${glanceRow('box', L('Items sold', 'Articles vendus'), num(s.itemsSold), '')}
            ${glanceRow('wallet', L('Tax collected', 'Taxe collectée'), money(s.tax, cur), '')}
            ${glanceRow('trending', L('Gross sales (incl. tax)', 'Ventes brutes (taxes incl.)'), money(s.grossRevenue, cur), '')}
            ${data.receivables ? glanceRow('clock', L('Unpaid by customers', 'Impayés clients'), money(data.receivables.total, cur), html`<span class="badge ${data.receivables.count ? 'tone-warning' : 'tone-neutral'}">${num(data.receivables.count)}</span>`) : ''}
            ${data.payables ? glanceRow('suppliers', L('Owed to suppliers', 'Dû aux fournisseurs'), money(data.payables.total, cur), html`<span class="badge ${data.payables.count ? 'tone-warning' : 'tone-neutral'}">${num(data.payables.count)}</span>`) : ''}
          </div>
          ${can('reports.view') ? html`<div class="card-foot"><a href="/app/reports">${L('Open full reports', 'Ouvrir les rapports complets')} →</a></div>` : ''}
        </div>
      </div>
    ` : html`
      <div class="stat-grid">
        ${statCard('orders', L('Sales recorded', 'Ventes enregistrées'), num(s.ordersCount), L('In the selected period', 'Sur la période choisie'), '', deltaBadge(d.ordersCount))}
        ${statCard('box', L('Items sold', 'Articles vendus'), num(s.itemsSold), L('Units', 'Unités'), 'info')}
        ${statCard('products', L('Active products', 'Produits actifs'), num(counts.products), L('In your catalog', 'Dans votre catalogue'), 'purple')}
        ${statCard('alert', L('Stock alerts', 'Alertes de stock'), num(counts.lowStock + counts.outOfStock), `${num(counts.outOfStock)} ${L('out of stock', 'en rupture')}`, 'danger')}
      </div>
      <div class="card mb-3">
        <div class="card-head"><div><div class="card-title">${chartTitle}</div><div class="card-sub">${L('Number of sales per period', 'Nombre de ventes par période')}</div></div></div>
        ${lineChart(chartPoints, { formatter: chartFormatter, height: 200 })}
      </div>
    `}

    ${fin ? html`<div class="stat-grid">
      ${statCard('wallet', L('Revenue', 'Chiffre d\'affaires'), money(s.revenue, cur), L('Orders', 'Commandes') + ' ' + num(s.ordersCount) + ' · ' + L('avg', 'panier') + ' ' + money(s.avgOrder, cur), '', deltaBadge(d.revenue))}
      ${statCard('trending', L('Gross profit', 'Bénéfice brut'), money(s.grossProfit, cur), L('Margin', 'Marge') + ' ' + num(s.grossMargin, 1) + '% · ' + L('COGS', 'Coût marchandises') + ' ' + money(s.cogs, cur), 'info')}
      ${statCard('finance', L('Expenses', 'Dépenses'), money(s.expenses, cur), `${num(counts.products)} ${L('active products', 'produits actifs')} · ${num(s.itemsSold)} ${L('items sold', 'articles vendus')}`, 'accent')}
      ${statCard('trending', L('Net profit (estimated)', 'Bénéfice net (estimé)'), money(s.netProfit, cur), L('Net margin', 'Marge nette') + ' ' + num(s.netMargin, 1) + '%', 'purple', deltaBadge(d.netProfit))}
    </div>` : ''}

    <div class="dash-grid">
      <div class="dash-col">
        <div class="card">
          <div class="card-head bordered">
            <div><div class="card-title">${L('Recent transactions', 'Transactions récentes')}</div><div class="card-sub">${L('Latest sales and orders', 'Dernières ventes et commandes')}</div></div>
            ${can('orders.view') ? html`<a class="btn btn-ghost btn-sm" href="/app/orders">${L('View all', 'Tout voir')} ${icon('chevronRight', 14)}</a>` : ''}
          </div>
          ${data.recentOrders.length === 0
            ? html`<div class="empty"><div class="empty-ico">${icon('orders', 26)}</div><h3>${L('No sales yet', 'Aucune vente pour le moment')}</h3><p>${L('Record your first sale in the Point of Sale. It will appear here instantly.', 'Enregistrez votre première vente dans la Caisse. Elle apparaîtra ici instantanément.')}</p>${can('pos.sell') ? html`<div class="empty-action"><a class="btn btn-primary" href="/app/pos">${icon('pos', 16)} ${L('Open Point of Sale', 'Ouvrir la caisse')}</a></div>` : ''}</div>`
            : html`<div class="list-rows">
                ${data.recentOrders.map((o) => html`<div class="list-row clickable" data-order="${o.id}">
                  <span class="avatar" style="width:34px;height:34px;font-size:12px">${icon('orders', 15)}</span>
                  <div class="lr-main">
                    <div class="lr-title">${o.number} <span class="muted" style="font-weight:500">· ${o.customer_name || L('Walk-in customer', 'Client de passage')}</span></div>
                    <div class="lr-sub">${dateLong(o.created_at)} · ${t('channels', o.channel)} · ${o.store_name || ''}</div>
                  </div>
                  <div class="lr-side">
                    <div class="lr-amount">${money(o.total, cur)}</div>
                    <div class="mt-1">${paymentBadge(o.payment_status)}</div>
                  </div>
                </div>`)}
              </div>`}
        </div>

        <div class="card">
          <div class="card-head bordered">
            <div><div class="card-title">${L('Top products in this period', 'Meilleurs produits sur la période')}</div><div class="card-sub">${L('Ranked by quantity sold', 'Classés par quantité vendue')}</div></div>
          </div>
          <div class="card-body">
            ${data.topProducts.length === 0
              ? html`<div class="chart-empty">${L('No products sold in this period yet.', 'Aucun produit vendu sur cette période.')}</div>`
              : hbars(data.topProducts.map((tp) => ({ label: tp.name, value: tp.qty, display: fin && tp.revenue !== null ? `${num(tp.qty)} · ${money(tp.revenue, cur)}` : num(tp.qty) })), { formatter: (v) => num(v) })}
          </div>
        </div>
      </div>

      <div class="dash-col">
        ${notifs.length ? html`<div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Notifications', 'Notifications')}</div><span class="badge tone-neutral">${notifs.length}</span></div>
          <div class="card-body"><div class="notif-list">
            ${notifs.map((n) => html`<div class="notif ${n.severity}">${icon(n.severity === 'danger' ? 'alert' : n.severity === 'warning' ? 'bell' : 'info', 17)}<span>${notifText(n)}</span></div>`)}
          </div></div>
        </div>` : ''}

        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Stock alerts', 'Alertes de stock')}</div>${can('inventory.view') ? html`<a class="btn btn-ghost btn-sm" href="/app/inventory">${L('Inventory', 'Stock')} ${icon('chevronRight', 14)}</a>` : ''}</div>
          ${data.lowStock.length === 0
            ? html`<div class="card-body"><div class="alert tone-success" style="margin:0">${icon('check', 17)}<div>${L('All products are above their alert level.', 'Tous les produits sont au-dessus de leur seuil d\'alerte.')}</div></div></div>`
            : html`<div class="list-rows">
                ${data.lowStock.map((p2) => html`<div class="list-row">
                  <span class="stat-ico ${p2.stock <= 0 ? 'danger' : 'accent'}" style="width:32px;height:32px">${icon(p2.stock <= 0 ? 'alert' : 'box', 15)}</span>
                  <div class="lr-main"><div class="lr-title">${p2.name}</div><div class="lr-sub">${p2.sku || ''} · ${L('alert at', 'seuil')} ${num(p2.stock_alert)}</div></div>
                  <div class="lr-side"><span class="badge ${p2.stock <= 0 ? 'tone-danger' : 'tone-warning'}">${p2.stock <= 0 ? L('Out of stock', 'Rupture') : `${num(p2.stock)} ${L('left', 'restants')}`}</span></div>
                </div>`)}
              </div>`}
        </div>

        ${can('pos.sell') ? html`<div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Quick actions', 'Actions rapides')}</div></div>
          <div class="quick-actions">
            <a class="quick-btn" href="/app/pos">${icon('pos', 18)}<span>${L('New sale', 'Nouvelle vente')}</span></a>
            ${can('orders.view') ? html`<a class="quick-btn" href="/app/orders">${icon('orders', 18)}<span>${L('Orders', 'Commandes')}</span></a>` : ''}
            ${can('customers.manage') ? html`<a class="quick-btn" href="/app/customers?new=1">${icon('customers', 18)}<span>${L('Add customer', 'Ajouter un client')}</span></a>` : ''}
            ${can('products.manage') ? html`<a class="quick-btn" href="/app/products?new=1">${icon('products', 18)}<span>${L('Add product', 'Ajouter un produit')}</span></a>` : ''}
            ${can('expenses.manage') ? html`<a class="quick-btn" href="/app/finance?tab=expenses&new=1">${icon('finance', 18)}<span>${L('Add expense', 'Ajouter une dépense')}</span></a>` : ''}
            ${can('ai.use') ? html`<a class="quick-btn" href="/app/assistant">${icon('assistant', 18)}<span>${L('Ask the assistant', 'Demander à l\'assistant')}</span></a>` : ''}
          </div>
        </div>` : ''}

        <div class="card">
          <div class="card-head bordered"><div class="card-title">${L('Recent activity', 'Activité récente')}</div></div>
          ${data.activity.length === 0
            ? html`<div class="card-body muted small">${L('Activity will appear here as your team works.', 'L\'activité apparaîtra ici au fil du travail de votre équipe.')}</div>`
            : html`<div class="timeline" style="padding:8px 0">
                ${data.activity.map((a) => html`<div class="timeline-item"><span class="timeline-dot"></span><div><div>${a.summary}</div><div class="t-sub">${a.user_name || L('System', 'Système')} · ${dateLong(a.created_at)}</div></div></div>`)}
              </div>`}
        </div>
      </div>
    </div>
  </div>`;
  mount(el, htmlOut);
  bindPeriod(el, (value) => { setPeriod(value); ctx.reload(); });
  el.querySelectorAll('[data-order]').forEach((row) => row.addEventListener('click', () => ctx.navigate('/app/orders/' + row.getAttribute('data-order'))));
}

function glanceRow(ico, label, value, extra) {
  return html`<div class="list-row" style="padding:11px 22px">
    <span class="stat-ico" style="width:32px;height:32px">${icon(ico, 15)}</span>
    <div class="lr-main"><div class="lr-sub" style="font-size:13px">${label}</div><div class="lr-title" style="font-size:15px">${value}</div></div>
    ${extra ? html`<div class="lr-side">${extra}</div>` : ''}
  </div>`;
}

function statCard(ico, label, value, sub, tone, extra) {
  return html`<div class="stat-card">
    <div class="stat-top"><span class="stat-label">${label}</span><span class="stat-ico ${tone}">${icon(ico, 17)}</span></div>
    <div class="stat-value">${value}</div>
    <div class="stat-sub">${extra || ''}${sub ? html`<span>${sub}</span>` : ''}</div>
  </div>`;
}
