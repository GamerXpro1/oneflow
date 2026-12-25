// Plan & billing: subscription, usage, upgrade/cancel flows, invoices.
import { get, post } from '../api.js';
import { can } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, spinner, errMessage, toast, openModal, confirmDialog, dateShort, badge, esc
} from '../ui.js';

const PLAN_FEATURES = {
  free: [],
  starter: ['reports.advanced', 'export.csv'],
  professional: ['reports.advanced', 'export.csv', 'transfers', 'branding'],
  business: ['reports.advanced', 'export.csv', 'transfers', 'branding', 'api']
};

function usd(cents, cycle) {
  const v = (Number(cents) || 0) / 100;
  return `$${num(v, Number.isInteger(v) ? 0 : 2)}${cycle === 'monthly' ? '' : ''}`;
}

export default async function renderBilling(el, ctx) {
  mount(el, spinner(L('Loading plan & billing…', 'Chargement du forfait et de la facturation…')));
  const qs = new URLSearchParams(location.search);
  const wantedPlan = qs.get('plan');
  const reference = qs.get('reference');
  let data;
  try { data = await get('/api/biz/billing'); }
  catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  let cycle = 'monthly';
  const plan = data.plan;
  const usage = data.usage || {};
  const limits = plan.limits;
  const bCur = data.billingCurrency || 'USD';

  const usageBar = (label, used, max) => {
    const pct = max && Number.isFinite(max) ? Math.min(100, Math.round((used / max) * 100)) : 0;
    const near = pct >= 90;
    return html`<div class="hbar-row">
      <div class="hbar-top"><span class="hbar-label">${label}</span><span class="hbar-val">${num(used)} / ${Number.isFinite(max) ? num(max) : '∞'}</span></div>
      <div class="hbar-track"><div class="hbar-fill tone-${near ? 'danger' : 'brand'}" style="width:${Math.max(2, pct)}%"></div></div>
    </div>`;
  };

  mount(el, html`<div>
    ${pageHead(L('Plan & billing', 'Forfait et facturation'), L('Your subscription, usage limits and payment history. Prices are in US dollars; local payment methods are supported where available.', 'Votre abonnement, limites d\'utilisation et historique de paiement. Les prix sont en dollars US ; les moyens de paiement locaux sont pris en charge selon disponibilité.'))}
    ${reference ? html`<div class="alert tone-info">${icon('info', 18)}<div>${L(`Payment reference ${reference} received. If you completed the payment, your plan activates automatically as soon as the payment provider confirms it. Reload this page in a moment.`, `Référence de paiement ${reference} reçue. Si vous avez terminé le paiement, votre forfait s'active automatiquement dès confirmation par le prestataire. Rechargez la page dans un instant.`)}</div></div>` : ''}

    <div class="detail-grid mb-3">
      <div class="card">
        <div class="card-head bordered">
          <div><div class="card-title">${L('Current plan', 'Forfait actuel')} : ${plan.name}</div>
            <div class="card-sub">${L('Billing cycle', 'Cycle de facturation')} : ${plan.cycle === 'yearly' ? L('Yearly', 'Annuel') : L('Monthly', 'Mensuel')}${plan.endsAt ? ` · ${plan.trial ? L('Trial ends', 'Fin de l\'essai') : (plan.status === 'cancelled' ? L('Access until', 'Accès jusqu\'au') : L('Renews / ends', 'Renouvellement / fin'))} ${dateShort(plan.endsAt)}` : ''}</div></div>
          ${badge(t('planStatus', plan.status), plan.status === 'active' ? 'success' : plan.status === 'trialing' ? 'warning' : plan.status === 'cancelled' || plan.status === 'expired' ? 'danger' : 'neutral')}
        </div>
        <div class="card-body">
          ${plan.trial ? html`<div class="alert tone-warning">${icon('clock', 18)}<div>${L(`You are on a free 14-day Professional trial. Choose a paid plan before ${plan.endsAt ? dateShort(plan.endsAt) : 'the end of the trial'} to keep advanced reports, transfers, branding and your usage limits.`, `Vous êtes en essai Professional gratuit de 14 jours. Choisissez un forfait payant avant ${plan.endsAt ? dateShort(plan.endsAt) : "la fin de l'essai"} pour garder les rapports avancés, les transferts, l'image de marque et vos limites.`)}</div></div>` : ''}
          <div class="grid cols-2">
            ${usageBar(L('Products', 'Produits'), usage.products || 0, limits.products)}
            ${usageBar(L('Stores', 'Boutiques'), usage.stores || 0, limits.stores)}
            ${usageBar(L('Team members', 'Membres de l\'équipe'), usage.members || 0, limits.members)}
            ${usageBar(L('Assistant messages this month', 'Messages assistant ce mois'), usage.ai || 0, limits.ai)}
          </div>
          <hr class="divider">
          <div class="strong mb-1">${L('Included features', 'Fonctionnalités incluses')}</div>
          <div class="row gap-2 wrap" style="flex-wrap:wrap">
            ${(plan.features || []).length ? plan.features.map((f) => html`<span class="pill">${icon('check', 13)} ${t('features', f)}</span>`) : html`<span class="muted small">${L('Core features: POS, inventory, orders, customers, basic reports, assistant.', 'Fonctions de base : caisse, stock, commandes, clients, rapports de base, assistant.')}</span>`}
          </div>
        </div>
      </div>
      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Payment methods', 'Moyens de paiement')}</div></div></div>
          <div class="card-body">
            <div class="alert ${data.providers.paystack ? 'tone-success' : 'tone-info'}" style="margin-bottom:12px">${icon(data.providers.paystack ? 'check' : 'info', 18)}<div>${data.providers.paystack
              ? L('Card and Mobile Money checkout is active. Clicking a paid plan opens the secure Paystack checkout page.', 'Le paiement par carte et Mobile Money est actif. Choisir un forfait payant ouvre la page sécurisée Paystack.')
              : L('Online card checkout is not enabled on this installation. Choose a plan to generate an invoice and pay by bank transfer or Mobile Money.', 'Le paiement en ligne par carte n\'est pas activé sur cette installation. Choisissez un forfait pour générer une facture et payer par virement ou Mobile Money.')}</div></div>
            ${plan.status === 'active' || plan.status === 'trialing' ? html`<button type="button" class="btn btn-danger-soft btn-sm" id="btn-cancel-sub">${L('Cancel subscription', 'Annuler l\'abonnement')}</button>` : ''}
          </div>
        </div>
        ${!data.providers.paystack ? html`<div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('How to activate a paid plan', 'Comment activer un forfait payant')}</div></div></div>
          <div class="card-body"><div class="code-block" style="margin:0">${data.manualInstructions}</div></div>
        </div>` : ''}
      </div>
    </div>

    <div class="row between wrap mb-2">
      <h2 style="font-size:19px;letter-spacing:-0.02em">${L('Choose your plan', 'Choisissez votre forfait')}</h2>
      <div class="billing-toggle" style="margin:0">
        <button type="button" class="${cycle === 'monthly' ? 'active' : ''}" data-cycle="monthly">${L('Monthly', 'Mensuel')}</button>
        <button type="button" class="${cycle === 'yearly' ? 'active' : ''}" data-cycle="yearly">${L('Yearly (2 months free)', 'Annuel (2 mois offerts)')}</button>
      </div>
    </div>
    <div class="pricing-grid mb-3" id="plan-grid"></div>

    <div class="card">
      <div class="card-head bordered"><div><div class="card-title">${L('Invoices & billing history', 'Factures et historique')}</div><div class="card-sub">${L('Invoices are issued in US dollars. Your plan activates as soon as payment is confirmed.', 'Les factures sont émises en dollars US. Votre forfait s\'active dès confirmation du paiement.')}</div></div></div>
      ${data.invoices.length === 0
        ? html`<div class="card-body muted small">${L('No invoice yet. Invoices appear when you choose a paid plan or renew.', 'Aucune facture. Les factures apparaissent quand vous choisissez un forfait payant ou renouvelez.')}</div>`
        : html`<div class="table-wrap"><table class="table">
            <thead><tr><th>${L('Invoice', 'Facture')}</th><th>${L('Date', 'Date')}</th><th>${L('Plan', 'Forfait')}</th><th>${L('Cycle', 'Cycle')}</th><th class="num">${L('Amount', 'Montant')}</th><th>${L('Status', 'Statut')}</th><th>${L('Provider', 'Prestataire')}</th></tr></thead>
            <tbody>${data.invoices.map((i) => html`<tr>
              <td><strong>${i.number}</strong></td><td class="nowrap">${dateShort(i.created_at)}</td>
              <td>${t('plans', i.plan)}</td><td>${i.billing_cycle === 'yearly' ? L('Yearly', 'Annuel') : L('Monthly', 'Mensuel')}</td>
              <td class="num"><strong>${money(i.amount, i.currency)}</strong></td>
              <td>${badge(i.status === 'paid' ? L('Paid', 'Payée') : i.status === 'pending' ? L('Pending', 'En attente') : i.status, i.status === 'paid' ? 'success' : i.status === 'pending' ? 'warning' : 'neutral')}</td>
              <td>${i.provider === 'paystack' ? 'Paystack' : i.provider === 'manual' ? L('Bank transfer / Mobile Money', 'Virement / Mobile Money') : i.provider}</td>
            </tr>`)}</tbody></table></div>`}
    </div>
  </div>`);

  const grid = el.querySelector('#plan-grid');
  function drawPlans() {
    grid.innerHTML = data.plans.map((p) => {
      const isCurrent = p.id === plan.plan && ['active', 'trialing'].includes(plan.status) && !(plan.trial && p.id === 'free');
      const price = cycle === 'yearly' ? p.prices.yearly : p.prices.monthly;
      const perMonth = cycle === 'yearly' ? Math.round(p.prices.yearly / 12) : p.prices.monthly;
      const feats = PLAN_FEATURES[p.id] || p.features || [];
      const isWanted = wantedPlan === p.id;
      return html`<div class="plan-card ${p.id === 'professional' ? 'featured' : ''}" ${isWanted ? raw('style="outline:3px solid var(--accent);outline-offset:2px"') : ''}>
        ${p.id === 'professional' ? html`<span class="plan-tag">${L('Most popular', 'Le plus choisi')}</span>` : ''}
        <div class="plan-name">${t('plans', p.id)}</div>
        <div class="plan-tagline">${L(p.tagline, ({
          'Start organizing your shop': 'Commencez à organiser votre boutique',
          'For a single shop going digital': 'Pour une boutique qui se digitalise',
          'For growing shops with a team': 'Pour les boutiques en croissance avec une équipe',
          'For multi-boutique businesses': 'Pour les entreprises multi-boutiques'
        })[p.tagline] || p.tagline)}</div>
        <div class="plan-price"><b>${usd(perMonth, cycle)}</b><span>${L('/ month', '/ mois')}</span></div>
        <div class="plan-yearly">${p.prices.monthly === 0 ? L('Free forever', 'Gratuit pour toujours') : cycle === 'yearly' ? L(`Billed ${usd(price, cycle)} per year`, `Facturé ${usd(price, cycle)} par an`) : L(`${usd(p.prices.yearly, 'yearly')} per year (2 months free)`, `${usd(p.prices.yearly, 'yearly')} par an (2 mois offerts)`)}</div>
        ${isCurrent
          ? html`<button type="button" class="btn btn-secondary" disabled>${icon('check', 15)} ${L('Current plan', 'Forfait actuel')}</button>`
          : p.id === 'free'
            ? html`<button type="button" class="btn btn-secondary" disabled title="${L('Cancel your paid plan to return to Free at the end of the period', 'Annulez votre forfait payant pour revenir au forfait Gratuit en fin de période')}">${L('Free plan', 'Forfait gratuit')}</button>`
            : html`<button type="button" class="btn ${p.id === 'professional' ? 'btn-primary' : 'btn-secondary'}" data-choose="${p.id}">${plan.plan === p.id && plan.status === 'active' ? L('Switch billing cycle', 'Changer de cycle') : L(`Choose ${t('plans', p.id)}`, `Choisir ${t('plans', p.id)}`)}</button>`}
        <ul class="plan-list">
          <li>${icon('check', 15)} ${L('Point of Sale, orders & customers', 'Caisse, commandes et clients')}</li>
          <li>${icon('check', 15)} ${L('Inventory, purchases & suppliers', 'Stock, achats et fournisseurs')}</li>
          <li>${icon('check', 15)} ${L(`Up to ${num(p.limits.products)} products`, `Jusqu'à ${num(p.limits.products)} produits`)}</li>
          <li>${icon('check', 15)} ${L(`${num(p.limits.stores)} store(s) · ${num(p.limits.members)} team member(s)`, `${num(p.limits.stores)} boutique(s) · ${num(p.limits.members)} membre(s)`)}</li>
          <li>${icon('check', 15)} ${L(`${num(p.limits.ai)} assistant messages / month`, `${num(p.limits.ai)} messages assistant / mois`)}</li>
          ${feats.map((f) => html`<li>${icon('check', 15)} ${t('features', f)}</li>`)}
        </ul>
      </div>`;
    }).join('');
    grid.querySelectorAll('[data-choose]').forEach((b) => b.addEventListener('click', () => checkout(b.getAttribute('data-choose'), cycle)));
  }
  drawPlans();

  el.querySelectorAll('[data-cycle]').forEach((b) => b.addEventListener('click', () => {
    cycle = b.getAttribute('data-cycle');
    el.querySelectorAll('[data-cycle]').forEach((x) => x.classList.toggle('active', x === b));
    drawPlans();
  }));

  el.querySelector('#btn-cancel-sub')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Cancel your subscription?', 'Annuler votre abonnement ?'),
      message: L('Your paid features stay active until the end of the current period, then the business moves to the Free plan. Your data is kept. You can subscribe again at any time.', 'Vos options payantes restent actives jusqu\'à la fin de la période en cours, puis l\'entreprise passe au forfait Gratuit. Vos données sont conservées. Vous pouvez vous réabonner à tout moment.'),
      confirmLabel: L('Cancel subscription', 'Annuler l\'abonnement'), cancelLabel: L('Keep my plan', 'Garder mon forfait'), tone: 'danger'
    });
    if (!ok) return;
    try { await post('/api/biz/billing/cancel', {}); toast(L('Subscription cancelled. It stays active until the end of the period.', 'Abonnement annulé. Il reste actif jusqu\'à la fin de la période.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  });

  async function checkout(planId, cyc) {
    try {
      const res = await post('/api/biz/billing/checkout', { plan: planId, cycle: cyc });
      if (!res.manual && res.authorization_url) {
        window.location.href = res.authorization_url;
        return;
      }
      const inv = res.invoice;
      openModal({
        title: L('Invoice created — complete your payment', 'Facture créée — finalisez votre paiement'),
        size: 'md',
        content: html`<div class="alert tone-info">${icon('info', 18)}<div><strong>${L('Your plan is not active yet.', 'Votre forfait n\'est pas encore actif.')}</strong><p>${L('Complete the payment using the instructions below. Your plan activates as soon as a 1Flow administrator confirms the payment.', 'Effectuez le paiement selon les instructions ci-dessous. Votre forfait s\'active dès qu\'un administrateur 1Flow confirme le paiement.')}</p></div></div>
          <div class="subtotal-box mb-2">
            <div class="tot-row"><span>${L('Invoice number', 'Numéro de facture')}</span><strong>${inv.number}</strong></div>
            <div class="tot-row"><span>${L('Plan', 'Forfait')}</span><strong>${t('plans', inv.plan)} · ${inv.billing_cycle === 'yearly' ? L('Yearly', 'Annuel') : L('Monthly', 'Mensuel')}</strong></div>
            <div class="tot-row total"><span>${L('Amount to pay', 'Montant à payer')}</span><span>${money(inv.amount, inv.currency)}</span></div>
          </div>
          <div class="strong mb-1">${L('Payment instructions', 'Instructions de paiement')}</div>
          <div class="code-block" style="margin:0">${res.instructions}</div>`,
        footer: html`<button type="button" class="btn btn-primary" data-modal-close>${L('I understand', 'J\'ai compris')}</button>`,
        onClose: () => ctx.reload()
      });
      toast(L(`Invoice ${inv.number} created (pending payment).`, `Facture ${inv.number} créée (en attente de paiement).`), 'info');
    } catch (err) {
      toast(errMessage(err), 'error');
    }
  }
  void bCur; void can;
}
