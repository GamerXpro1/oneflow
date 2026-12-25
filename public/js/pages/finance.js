// Finance: P&L summary, expenses management, payment records and cash flow.
import { get, post, patch, del } from '../api.js';
import { state, can, biz, storesList, setPeriod } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, periodSelector, bindPeriod, emptyState, errMessage, toast, openModal,
  confirmDialog, spinner, donutChart, dateShort, dateTime, badge, esc
} from '../ui.js';

export default async function renderFinance(el, ctx) {
  const qs = new URLSearchParams(location.search);
  let tab = ['overview', 'expenses', 'payments'].includes(qs.get('tab')) ? qs.get('tab') : 'overview';
  let wantNewExpense = qs.get('new') === '1' && tab === 'expenses';
  if (wantNewExpense) history.replaceState({}, '', '/app/finance?tab=expenses');

  const cur = biz().currency;
  mount(el, html`<div>
    ${pageHead(L('Finance', 'Finance'), L('Revenue, expenses, profit and money movements — calculated from your recorded sales and expenses.', 'Chiffre d\'affaires, dépenses, bénéfice et mouvements d\'argent — calculés à partir de vos ventes et dépenses enregistrées.'), html`
      ${periodSelector()}
      ${can('expenses.manage') ? html`<button type="button" class="btn btn-primary" id="btn-expense">${icon('plus', 16)} ${L('Add expense', 'Ajouter une dépense')}</button>` : ''}
    `)}
    <div class="tabs" role="tablist">
      <button type="button" class="tab ${tab === 'overview' ? 'active' : ''}" data-tab="overview">${icon('finance', 15)} ${L('Overview', 'Vue d\'ensemble')}</button>
      <button type="button" class="tab ${tab === 'expenses' ? 'active' : ''}" data-tab="expenses">${icon('purchases', 15)} ${L('Expenses', 'Dépenses')}</button>
      <button type="button" class="tab ${tab === 'payments' ? 'active' : ''}" data-tab="payments">${icon('wallet', 15)} ${L('Payments', 'Paiements')}</button>
    </div>
    <div id="fin-body">${spinner()}</div>
  </div>`);

  const body = el.querySelector('#fin-body');
  bindPeriod(el, (value) => { setPeriod(value); ctx.reload(); });
  el.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.getAttribute('data-tab');
    history.replaceState({}, '', '/app/finance' + (tab === 'overview' ? '' : '?tab=' + tab));
    el.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  }));
  el.querySelector('#btn-expense')?.addEventListener('click', () => openExpenseModal(null, ctx));

  async function draw() {
    body.innerHTML = html`${spinner()}`.s;
    if (tab === 'overview') return drawOverview();
    if (tab === 'expenses') return drawExpenses();
    return drawPayments();
  }

  /* ============================ Overview ============================ */
  async function drawOverview() {
    let s; let cf = null;
    try {
      [s, cf] = await Promise.all([
        get(`/api/biz/finance/summary?period=${encodeURIComponent(state.period)}`),
        get(`/api/biz/finance/cashflow?period=${encodeURIComponent(state.period)}`).catch(() => null)
      ]);
    } catch (err) { body.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`; return; }
    const card = (ico, tone, label, value, sub) => html`<div class="stat-card">
      <div class="stat-top"><span class="stat-label">${label}</span><span class="stat-ico ${tone}">${icon(ico, 17)}</span></div>
      <div class="stat-value">${value}</div><div class="stat-sub"><span>${sub}</span></div></div>`;
    const pnlRow = (label, value, opts = {}) => html`<tr style="${opts.strong ? 'font-weight:700' : ''}">
      <td>${label}${opts.hint ? html`<span class="sub">${opts.hint}</span>` : ''}</td><td class="num">${money(value, cur)}</td><td class="num muted">${opts.pct !== undefined ? `${num(opts.pct, 1)}%` : ''}</td></tr>`;

    body.innerHTML = html`<div>
      <div class="stat-grid">
        ${card('wallet', '', L('Revenue (excl. tax)', 'Chiffre d\'affaires (hors taxe)'), money(s.revenue, cur), `${num(s.ordersCount)} ${L('orders', 'commandes')} · ${L('avg', 'panier moyen')} ${money(s.ordersCount ? s.revenue / s.ordersCount : 0, cur)}`)}
        ${card('trending', 'info', L('Gross profit', 'Bénéfice brut'), money(s.grossProfit, cur), `${L('Margin', 'Marge')} ${num(s.grossMargin, 1)}%`)}
        ${card('finance', 'accent', L('Expenses', 'Dépenses'), money(s.expenses, cur), `${num(s.expensesCount)} ${L('expense(s) recorded', 'dépense(s) enregistrée(s)')}`)}
        ${card('trending', 'purple', L('Net profit (estimated)', 'Bénéfice net (estimé)'), money(s.netProfit, cur), `${L('Net margin', 'Marge nette')} ${num(s.netMargin, 1)}%`)}
      </div>
      <div class="detail-grid">
        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Profit & loss statement', 'Compte de résultat simplifié')}</div><div class="card-sub">${dateShort(s.period.from)} → ${dateShort(s.period.to)}</div></div></div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>${L('Line', 'Ligne')}</th><th class="num">${L('Amount', 'Montant')}</th><th class="num">% ${L('of revenue', 'du CA')}</th></tr></thead>
              <tbody>
                ${pnlRow(L('Gross sales (incl. tax)', 'Ventes brutes (taxes incl.)'), s.grossRevenue)}
                ${s.refunds ? html`<tr><td>${L('Less: refunds', 'Moins : remboursements')}</td><td class="num">− ${money(s.refunds, cur)}</td><td></td></tr>` : ''}
                ${pnlRow(L('Revenue (excl. tax)', 'Chiffre d\'affaires (hors taxe)'), s.revenue, { strong: true, pct: 100 })}
                ${pnlRow(L('Cost of goods sold', 'Coût des marchandises vendues'), s.cogs, { pct: s.revenue ? (s.cogs / s.revenue) * 100 : 0 })}
                ${pnlRow(L('Gross profit', 'Bénéfice brut'), s.grossProfit, { strong: true, pct: s.grossMargin })}
                ${pnlRow(L('Operating expenses', 'Charges d\'exploitation'), s.expenses, { pct: s.revenue ? (s.expenses / s.revenue) * 100 : 0 })}
                ${pnlRow(L('Net profit (estimated)', 'Bénéfice net (estimé)'), s.netProfit, { strong: true, pct: s.netMargin, hint: L('Before tax on profit, financing and depreciation', 'Avant impôt sur le bénéfice, financement et amortissements') })}
              </tbody>
            </table></div>
            <div class="card-foot">${L('Tax collected on sales:', 'Taxe collectée sur les ventes :')} <strong>${money(s.taxCollected, cur)}</strong> · ${L('Discounts given:', 'Remises accordées :')} <strong>${money(s.discounts, cur)}</strong> · ${L('Items sold:', 'Articles vendus :')} <strong>${num(s.itemsSold)}</strong></div>
          </div>

          <div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Money movements by method', 'Mouvements d\'argent par moyen')}</div><div class="card-sub">${L('Cash in', 'Entrées')} ${money(s.moneyFlow.in, cur)} · ${L('Cash out', 'Sorties')} ${money(s.moneyFlow.out, cur)} · ${L('Net', 'Net')} ${money(s.moneyFlow.net, cur)}</div></div></div>
            ${s.moneyFlow.byMethod.length === 0
              ? html`<div class="card-body muted small">${L('No payment recorded in this period.', 'Aucun paiement enregistré sur cette période.')}</div>`
              : html`<div class="table-wrap"><table class="table">
                  <thead><tr><th>${L('Method', 'Moyen')}</th><th class="num">${L('Money in', 'Entrées')}</th><th class="num">${L('Money out', 'Sorties')}</th></tr></thead>
                  <tbody>${s.moneyFlow.byMethod.map((m) => html`<tr><td>${t('methods', m.method)}</td><td class="num" style="color:var(--success)">${money(m.inflow, cur)}</td><td class="num" style="color:var(--danger)">${m.outflow ? `− ${money(m.outflow, cur)}` : '—'}</td></tr>`)}</tbody>
                </table></div>`}
          </div>

          ${cf && cf.series.length ? html`<div class="card">
            <div class="card-head bordered"><div><div class="card-title">${L('Cash flow', 'Flux de trésorerie')}</div><div class="card-sub">${L('Cash received minus refunds, supplier payments and expenses', 'Argent reçu moins remboursements, paiements fournisseurs et dépenses')}</div></div></div>
            <div class="card-body">${donutChart([
              { label: L('Cash in', 'Entrées'), value: Math.max(0, cf.totals.in), color: '#0c6b54' },
              { label: L('Cash out', 'Sorties'), value: Math.max(0, cf.totals.out), color: '#c0563a' }
            ], { formatter: (v) => money(v, cur), size: 150, thickness: 20 })}</div>
          </div>` : ''}
        </div>

        <div class="detail-col">
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Expenses by category', 'Dépenses par catégorie')}</div></div>
            <div class="card-body">${donutChart(s.expensesByCategory.map((c) => ({ label: c.category, value: c.total })), { formatter: (v) => money(v, cur) })}</div>
          </div>
          <div class="card">
            <div class="card-head bordered"><div class="card-title">${L('Outstanding & cash position', 'Créances et dettes')}</div></div>
            <div class="card-body"><dl class="kv">
              <dt>${L('Owed by customers', 'Créances clients')}</dt><dd>${money(s.receivables.total, cur)} (${num(s.receivables.count)})</dd>
              <dt>${L('of which over 30 days', 'dont plus de 30 jours')}</dt><dd>${money(s.receivables.overdue, cur)}</dd>
              <dt>${L('Owed to suppliers', 'Dettes fournisseurs')}</dt><dd>${money(s.payables.total, cur)} (${num(s.payables.count)})</dd>
              <dt>${L('Money in (period)', 'Entrées (période)')}</dt><dd>${money(s.moneyFlow.in, cur)}</dd>
              <dt>${L('Money out (period)', 'Sorties (période)')}</dt><dd>${money(s.moneyFlow.out, cur)}</dd>
              <dt>${L('Net cash movement', 'Flux net')}</dt><dd>${money(s.moneyFlow.net, cur)}</dd>
            </dl></div>
          </div>
          <div class="card"><div class="card-body">
            <div class="alert tone-info" style="margin:0">${icon('info', 18)}<div><strong>${L('Estimates, not certified accounting', 'Estimations, pas une comptabilité certifiée')}</strong><p>${L('Figures come from your recorded sales, purchases and expenses. 1Flow does not replace an accountant or tax filing.', 'Les chiffres proviennent de vos ventes, achats et dépenses enregistrés. 1Flow ne remplace pas un comptable ni une déclaration fiscale.')}</p></div></div>
          </div></div>
        </div>
      </div>
    </div>`;
  }

  /* ============================ Expenses ============================ */
  const ef = { search: '', category: '', page: 1 };
  async function drawExpenses() {
    let res;
    try {
      const qs2 = new URLSearchParams();
      qs2.set('period', state.period); qs2.set('page', String(ef.page)); qs2.set('pageSize', '25');
      if (ef.search.trim()) qs2.set('search', ef.search.trim());
      if (ef.category) qs2.set('category', ef.category);
      res = await get('/api/biz/expenses?' + qs2.toString());
    } catch (err) { body.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`; return; }

    body.innerHTML = html`<div class="card"><div class="card-body">
      <div class="filter-bar">
        <div class="input-wrap">${icon('search', 16)}<input id="ex-search" class="input" type="search" placeholder="${L('Search description or category…', 'Rechercher description ou catégorie…')}" value="${ef.search}"></div>
        <select id="ex-cat" class="select" aria-label="${L('Category', 'Catégorie')}"><option value="">${L('All categories', 'Toutes catégories')}</option>${res.categories.map((c) => html`<option value="${c}" ${c === ef.category ? raw('selected') : ''}>${c}</option>`)}</select>
        <span class="pill">${L('Total', 'Total')} : <strong>${money(res.totalAmount, cur)}</strong> · ${num(res.total)} ${L('expense(s)', 'dépense(s)')}</span>
      </div>
      ${res.items.length === 0
        ? html`${emptyState('finance', L('No expense recorded in this period', 'Aucune dépense enregistrée sur cette période'), L('Record rent, transport, salaries, electricity, packaging… to see your real net profit.', 'Enregistrez loyer, transport, salaires, électricité, emballage… pour connaître votre vrai bénéfice net.'), can('expenses.manage') ? html`<button type="button" class="btn btn-primary" id="ex-new">${icon('plus', 16)} ${L('Add expense', 'Ajouter une dépense')}</button>` : '')}`
        : html`<div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Date', 'Date')}</th><th>${L('Category', 'Catégorie')}</th><th>${L('Description', 'Description')}</th><th>${L('Paid with', 'Payé par')}</th><th>${L('Store', 'Boutique')}</th><th class="num">${L('Amount', 'Montant')}</th><th class="actions"></th></tr></thead>
            <tbody>${res.items.map((e) => html`<tr>
              <td class="nowrap">${dateShort(e.expense_date)}</td>
              <td><span class="badge tone-neutral">${e.category}</span></td>
              <td>${e.description || '—'}${e.supplier_name ? html`<span class="sub">${e.supplier_name}</span>` : ''}</td>
              <td>${t('methods', e.method)}</td><td>${e.store_name || '—'}</td>
              <td class="num"><strong>${money(e.amount, cur)}</strong></td>
              <td class="actions">${can('expenses.manage') ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-ex-edit="${e.id}" title="${L('Edit', 'Modifier')}">${icon('edit', 15)}</button><button type="button" class="btn btn-ghost btn-icon btn-sm" data-ex-del="${e.id}" title="${L('Delete', 'Supprimer')}">${icon('trash', 15)}</button>` : ''}</td>
            </tr>`)}</tbody></table></div>
            ${Math.ceil(res.total / res.pageSize) > 1 ? html`<div class="row between mt-3"><span class="muted small">${L(`Page ${res.page} of ${Math.ceil(res.total / res.pageSize)}`, `Page ${res.page} sur ${Math.ceil(res.total / res.pageSize)}`)}</span>
              <div class="row gap-2"><button type="button" class="btn btn-secondary btn-sm" data-expage="${res.page - 1}" ${res.page <= 1 ? 'disabled' : ''}>${icon('chevronLeft', 14)} ${L('Previous', 'Précédent')}</button><button type="button" class="btn btn-secondary btn-sm" data-expage="${res.page + 1}" ${res.page >= Math.ceil(res.total / res.pageSize) ? 'disabled' : ''}>${L('Next', 'Suivant')} ${icon('chevronRight', 14)}</button></div></div>` : ''}`}
    </div></div>`;
    void res;

    body.querySelector('#ex-search')?.addEventListener('input', (ev) => {
      const v = ev.target.value; clearTimeout(body._t); body._t = setTimeout(() => { ef.search = v; ef.page = 1; drawExpenses(); }, 250);
    });
    body.querySelector('#ex-cat')?.addEventListener('change', (ev) => { ef.category = ev.target.value; ef.page = 1; drawExpenses(); });
    body.querySelector('#ex-new')?.addEventListener('click', () => openExpenseModal(null, ctx, res.categories));
    body.querySelectorAll('[data-expage]').forEach((b) => b.addEventListener('click', () => { ef.page = Number(b.getAttribute('data-expage')); drawExpenses(); }));
    body.querySelectorAll('[data-ex-edit]').forEach((b) => b.addEventListener('click', () => {
      const e = res.items.find((x) => x.id === Number(b.getAttribute('data-ex-edit')));
      if (e) openExpenseModal(e, ctx, res.categories);
    }));
    body.querySelectorAll('[data-ex-del]').forEach((b) => b.addEventListener('click', async () => {
      const e = res.items.find((x) => x.id === Number(b.getAttribute('data-ex-del')));
      const ok = await confirmDialog({
        title: L('Delete this expense?', 'Supprimer cette dépense ?'),
        message: `${e ? e.category + ' — ' + money(e.amount, cur) : ''}\n${L('Your net profit will be recalculated without it. This cannot be undone.', 'Votre bénéfice net sera recalculé sans elle. Action irréversible.')}`,
        confirmLabel: L('Delete', 'Supprimer'), tone: 'danger'
      });
      if (!ok) return;
      try { await del('/api/biz/expenses/' + b.getAttribute('data-ex-del')); toast(L('Expense deleted.', 'Dépense supprimée.')); drawExpenses(); }
      catch (err) { toast(errMessage(err), 'error'); }
    }));
    if (wantNewExpense) { wantNewExpense = false; if (can('expenses.manage')) openExpenseModal(null, ctx, res.categories); }
  }

  /* ============================ Payments ============================ */
  async function drawPayments() {
    let res;
    try { res = await get(`/api/biz/payments?period=${encodeURIComponent(state.period)}`); }
    catch (err) { body.innerHTML = `<div class="alert tone-danger">${icon('alert', 18).s}<div>${esc(errMessage(err))}</div></div>`; return; }
    const kindLabel = { sale: L('Sale payment', 'Paiement vente'), refund: L('Refund', 'Remboursement'), supplier_payment: L('Supplier payment', 'Paiement fournisseur') };
    body.innerHTML = html`<div class="card">
      <div class="card-head bordered"><div><div class="card-title">${L('Payment records', 'Registre des paiements')}</div><div class="card-sub">${L('All money received and paid in the selected period', 'Tout l\'argent reçu et payé sur la période choisie')}</div></div><span class="pill">${num(res.total)} ${L('record(s)', 'écriture(s)')}</span></div>
      ${res.items.length === 0
        ? html`<div class="card-body">${emptyState('wallet', L('No payment in this period', 'Aucun paiement sur cette période'), L('Payments appear here when you take payment in the POS, pay a supplier or refund an order.', 'Les paiements apparaissent ici quand vous encaissez en caisse, payez un fournisseur ou remboursez une commande.'))}</div>`
        : html`<div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Date', 'Date')}</th><th>${L('Type', 'Type')}</th><th>${L('Method', 'Moyen')}</th><th>${L('Related to', 'Lié à')}</th><th>${L('Party', 'Tiers')}</th><th>${L('By', 'Par')}</th><th class="num">${L('Amount', 'Montant')}</th></tr></thead>
            <tbody>${res.items.map((p) => html`<tr>
              <td class="nowrap">${dateTime(p.created_at)}</td>
              <td><span class="badge ${p.kind === 'refund' ? 'tone-info' : p.kind === 'supplier_payment' ? 'tone-warning' : 'tone-success'}">${kindLabel[p.kind] || p.kind}</span></td>
              <td>${t('methods', p.method)}</td>
              <td>${p.order_number || p.purchase_number || '—'}${p.reference ? html`<span class="sub">${L('ref', 'réf')} ${p.reference}</span>` : ''}</td>
              <td>${p.customer_name || p.supplier_name || '—'}</td><td>${p.user_name || '—'}</td>
              <td class="num"><strong style="color:${p.direction === 'in' ? 'var(--success)' : 'var(--danger)'}">${p.direction === 'in' ? '+' : '−'} ${money(p.amount, cur)}</strong></td>
            </tr>`)}</tbody></table></div>`}
    </div>`;
  }

  await draw();
}

/* ============================ Expense modal ============================ */

async function openExpenseModal(expense, ctx, knownCategories = []) {
  const editing = !!expense;
  const e = expense || {};
  let suppliers = [];
  if (can('suppliers.view')) { try { suppliers = (await get('/api/biz/suppliers')).items || []; } catch { /* ignore */ } }
  const stores = storesList();
  const today = state.current?.today || new Date().toISOString().slice(0, 10);
  const methods = (state.meta?.paymentMethods || []).filter((m) => m.id !== 'credit');

  const dataList = [...new Set([...knownCategories, 'Loyer / Rent', 'Salaires / Salaries', 'Transport', 'Électricité / Utilities', 'Eau / Water', 'Internet', 'Emballage / Packaging', 'Publicité / Marketing', 'Entretien / Maintenance', 'Taxes / Taxes', 'Autre / Other'])];
  const modal = openModal({
    title: editing ? L('Edit expense', 'Modifier la dépense') : L('Add expense', 'Ajouter une dépense'),
    size: 'md',
    content: html`<form id="exp-form" novalidate>
      <div data-e-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label for="ef-cat">${L('Category', 'Catégorie')}<span class="req">*</span></label>
          <input class="input" id="ef-cat" name="category" list="exp-cats" maxlength="60" required value="${e.category || ''}" placeholder="${L('e.g. Rent, Transport, Salaries', 'ex. Loyer, Transport, Salaires')}">
          <datalist id="exp-cats">${dataList.map((c) => html`<option value="${c}"></option>`)}</datalist></div>
        <div class="field"><label for="ef-amount">${L('Amount', 'Montant')}<span class="req">*</span></label>
          <div class="input-affix"><input class="input" id="ef-amount" name="amount" type="number" min="0.01" step="any" inputmode="decimal" required value="${e.amount ?? ''}"><span class="affix">${biz().currency}</span></div></div>
        <div class="field span-2"><label for="ef-desc">${L('Description (optional)', 'Description (optionnel)')}</label>
          <input class="input" id="ef-desc" name="description" maxlength="300" value="${e.description || ''}" placeholder="${L('e.g. November shop rent', 'ex. Loyer boutique novembre')}"></div>
        <div class="field"><label for="ef-method">${L('Paid with', 'Payé par')}</label>
          <select class="select" id="ef-method" name="method">${methods.map((m) => html`<option value="${m.id}" ${(e.method || 'cash') === m.id ? raw('selected') : ''}>${t('methods', m.id)}</option>`)}</select></div>
        <div class="field"><label for="ef-date">${L('Expense date', 'Date de la dépense')}</label>
          <input class="input" id="ef-date" name="expense_date" type="date" value="${e.expense_date || today}"></div>
        <div class="field"><label for="ef-store">${L('Store (optional)', 'Boutique (optionnel)')}</label>
          <select class="select" id="ef-store" name="store_id"><option value="">${L('Business-wide (no store)', 'Entreprise entière (sans boutique)')}</option>
            ${stores.map((s) => html`<option value="${s.id}" ${e.store_id === s.id ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
        <div class="field"><label for="ef-sup">${L('Supplier (optional)', 'Fournisseur (optionnel)')}</label>
          <select class="select" id="ef-sup" name="supplier_id"><option value="">${L('None', 'Aucun')}</option>
            ${suppliers.map((s) => html`<option value="${s.id}" ${e.supplier_id === s.id ? raw('selected') : ''}>${s.name}</option>`)}</select></div>
      </div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="ef-save">${editing ? L('Save changes', 'Enregistrer') : L('Record expense', 'Enregistrer la dépense')}</button>`
  });
  const form = modal.el.querySelector('#exp-form');
  const errBox = modal.el.querySelector('[data-e-err]');
  modal.el.querySelector('#ef-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
    const category = form.elements.category.value.trim();
    const amount = Number(form.elements.amount.value);
    if (!category) { form.elements.category.focus(); return show(L('Enter an expense category.', 'Saisissez une catégorie de dépense.')); }
    if (!Number.isFinite(amount) || amount <= 0) { form.elements.amount.focus(); return show(L('Enter an amount greater than zero.', 'Saisissez un montant supérieur à zéro.')); }
    const payload = {
      category, amount, description: form.elements.description.value.trim(), method: form.elements.method.value,
      expense_date: form.elements.expense_date.value || undefined,
      store_id: form.elements.store_id.value ? Number(form.elements.store_id.value) : null,
      supplier_id: form.elements.supplier_id.value ? Number(form.elements.supplier_id.value) : null
    };
    const btn = modal.el.querySelector('#ef-save'); btn.disabled = true;
    try {
      if (editing) await patch('/api/biz/expenses/' + e.id, payload); else await post('/api/biz/expenses', payload);
      modal.close(); toast(editing ? L('Expense updated.', 'Dépense mise à jour.') : L('Expense recorded.', 'Dépense enregistrée.')); ctx.reload();
    } catch (err) { btn.disabled = false; show(errMessage(err)); }
  });
  void badge;
}

