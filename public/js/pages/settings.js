// Business settings: identity, localisation & tax, receipts & branding, AI assistant.
import { get, post, patch } from '../api.js';
import { state, can, biz, planInfo, hasFeature } from '../store.js';
import { L } from '../i18n.js';
import {
  html, raw, mount, icon, num, pageHead, errMessage, toast, spinner, readFileAsDataUrl, esc
} from '../ui.js';

export default async function renderSettings(el, ctx) {
  const b = biz();
  const meta = state.meta;
  const plan = planInfo();
  const manage = can('settings.manage');
  const countries = meta.countries;
  const currencies = meta.currencies;
  const tzList = [...new Set(countries.map((c) => c.timezone))];
  let logoUrl = b.logoUrl || '';
  let assistantStatus = null;
  try { assistantStatus = await get('/api/biz/assistant/status').catch(() => null); } catch { /* ignore */ }
  const branding = hasFeature('branding');

  mount(el, html`<div>
    ${pageHead(L('Settings', 'Paramètres'), L('Business information, currency, tax, receipts and assistant preferences.', 'Informations de l\'entreprise, devise, taxe, tickets et préférences de l\'assistant.'))}
    ${!manage ? html`<div class="alert tone-info">${icon('info', 18)}<div>${L('You can view these settings but only owners, administrators and managers can change them.', 'Vous pouvez consulter ces paramètres mais seuls les propriétaires, administrateurs et gérants peuvent les modifier.')}</div></div>` : ''}

    <div class="card settings-section">
      <div class="card-body">
        <h3>${icon('stores', 18)} ${L('Business information', 'Informations de l\'entreprise')}</h3>
        <div class="desc">${L('Shown on receipts and invoices. The business name and address help your customers recognise you.', 'Affichées sur les tickets et factures. Le nom et l\'adresse aident vos clients à vous reconnaître.')}</div>
        <form id="f-business" novalidate>
          <div data-err class="hidden"></div>
          <div class="form-grid">
            <div class="field span-2"><label for="s-name">${L('Business name', 'Nom de l\'entreprise')}<span class="req">*</span></label>
              <input class="input" id="s-name" name="name" maxlength="100" required value="${b.name}" ${manage ? '' : 'disabled'}></div>
            <div class="field"><label for="s-country">${L('Country', 'Pays')}</label>
              <select class="select" id="s-country" name="country" ${manage ? '' : 'disabled'}>${countries.map((c) => html`<option value="${c.code}" ${c.code === b.country ? raw('selected') : ''}>${c.name}</option>`)}</select></div>
            <div class="field"><label for="s-currency">${L('Currency', 'Devise')}</label>
              <select class="select" id="s-currency" name="currency" ${manage ? '' : 'disabled'}>${currencies.map((c) => html`<option value="${c.code}" ${c.code === b.currency ? raw('selected') : ''}>${c.code} — ${c.name}</option>`)}</select>
              <span class="hint">${L('Currency can only be changed while the business has no products or transactions.', 'La devise ne peut être changée que tant que l\'entreprise n\'a ni produits ni transactions.')}</span></div>
            <div class="field"><label for="s-phone">${L('Phone', 'Téléphone')}</label>
              <input class="input" id="s-phone" name="phone" maxlength="40" value="${b.phone || ''}" ${manage ? '' : 'disabled'}></div>
            <div class="field"><label for="s-address">${L('Address', 'Adresse')}</label>
              <input class="input" id="s-address" name="address" maxlength="300" value="${b.address || ''}" ${manage ? '' : 'disabled'}></div>
          </div>
          ${manage ? html`<button type="submit" class="btn btn-primary">${icon('check', 15)} ${L('Save business information', 'Enregistrer')}</button>` : ''}
        </form>
      </div>
    </div>

    <div class="card settings-section">
      <div class="card-body">
        <h3>${icon('globe', 18)} ${L('Localisation, currency & tax', 'Localisation, devise et taxe')}</h3>
        <div class="desc">${L('Dates, numbers and receipts use the business time zone. The tax rate is applied to new sales.', 'Les dates, nombres et tickets utilisent le fuseau horaire de l\'entreprise. Le taux de taxe s\'applique aux nouvelles ventes.')}</div>
        <form id="f-local" novalidate>
          <div data-err class="hidden"></div>
          <div class="form-grid">
            <div class="field"><label for="s-locale">${L('Business language (receipts, team defaults)', 'Langue de l\'entreprise (tickets, équipe)')}</label>
              <select class="select" id="s-locale" name="locale" ${manage ? '' : 'disabled'}>
                <option value="fr" ${b.locale === 'fr' ? raw('selected') : ''}>Français</option>
                <option value="en" ${b.locale === 'en' ? raw('selected') : ''}>English</option>
              </select></div>
            <div class="field"><label for="s-tz">${L('Time zone', 'Fuseau horaire')}</label>
              <select class="select" id="s-tz" name="timezone" ${manage ? '' : 'disabled'}>
                ${tzList.map((tz) => html`<option value="${tz}" ${tz === b.timezone ? raw('selected') : ''}>${tz}</option>`)}
              </select></div>
            <div class="field"><label for="s-tax">${L('Tax rate (%)', 'Taux de taxe (%)')}</label>
              <input class="input" id="s-tax" name="tax_rate" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${b.taxRate ?? 0}" ${manage ? '' : 'disabled'}>
              <span class="hint">${L('Set 0 if you do not charge tax on sales.', 'Mettez 0 si vous ne facturez pas de taxe sur les ventes.')}</span></div>
            <div class="field"><label>&nbsp;</label>
              <label class="check" style="min-height:42px"><input type="checkbox" name="tax_included" ${b.taxIncluded ? raw('checked') : ''} ${manage ? '' : 'disabled'}> ${L('Displayed prices already include tax', 'Les prix affichés incluent déjà la taxe')}</label></div>
          </div>
          ${manage ? html`<button type="submit" class="btn btn-primary">${icon('check', 15)} ${L('Save localisation & tax', 'Enregistrer')}</button>` : ''}
        </form>
      </div>
    </div>

    <div class="card settings-section">
      <div class="card-body">
        <h3>${icon('printer', 18)} ${L('Receipts & branding', 'Tickets et image de marque')}</h3>
        <div class="desc">${L('Add your logo and a thank-you message at the bottom of every receipt.', 'Ajoutez votre logo et un message de remerciement en bas de chaque ticket.')}</div>
        ${!branding ? html`<div class="alert tone-info">${icon('lock', 18)}<div>${L('Custom logo and receipt branding are included from the Professional plan.', 'Le logo personnalisé et l\'image de marque des tickets sont inclus à partir du forfait Professional.')} ${can('billing.manage') ? html`<a href="/app/billing">${L('See plans', 'Voir les forfaits')}</a>` : ''}</div></div>` : ''}
        <form id="f-receipt" novalidate>
          <div data-err class="hidden"></div>
          <div class="row gap-3 mb-2" style="align-items:center;flex-wrap:wrap">
            <div class="logo-preview" id="logo-prev">${logoUrl ? html`<img src="${logoUrl}" alt="">` : icon('stores', 24)}</div>
            <div class="col gap-2">
              <label class="btn btn-secondary btn-sm file-btn" ${manage && branding ? '' : 'style="opacity:.55;pointer-events:none"'}>${icon('upload', 14)} ${L('Upload logo (PNG, JPG, WebP · 1.5 MB max)', 'Téléverser un logo (PNG, JPG, WebP · 1,5 Mo max)')}<input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp" ${manage && branding ? '' : 'disabled'}></label>
              <button type="button" class="btn btn-ghost btn-sm" id="logo-clear" ${manage && branding ? '' : 'disabled'}>${L('Remove logo', 'Retirer le logo')}</button>
            </div>
          </div>
          <div class="field"><label for="s-footer">${L('Receipt footer message', 'Message en bas du ticket')}</label>
            <input class="input" id="s-footer" name="receipt_footer" maxlength="300" value="${b.receiptFooter || ''}" placeholder="${L('e.g. Thank you for your visit! Follow us on Instagram @maboutique', 'ex. Merci de votre visite ! Suivez-nous sur Instagram @maboutique')}" ${manage ? '' : 'disabled'}>
            <span class="hint">${L('Leave empty to show the default thank-you line.', 'Laissez vide pour afficher la ligne de remerciement par défaut.')}</span></div>
          ${manage ? html`<button type="submit" class="btn btn-primary">${icon('check', 15)} ${L('Save receipt settings', 'Enregistrer les réglages du ticket')}</button>` : ''}
        </form>
      </div>
    </div>

    <div class="card settings-section">
      <div class="card-body">
        <h3>${icon('assistant', 18)} ${L('AI assistant', 'Assistant IA')}</h3>
        <div class="desc">${L('The assistant answers questions about your business from your own data. It works even without an external AI provider.', 'L\'assistant répond aux questions sur votre entreprise à partir de vos propres données. Il fonctionne même sans fournisseur IA externe.')}</div>
        <form id="f-ai" novalidate>
          <div data-err class="hidden"></div>
          <div class="subtotal-box mb-2" style="gap:4px">
            <div class="row between"><span class="muted small">${L('Answer engine', 'Moteur de réponse')}</span><strong>${state.meta.ai?.configured ? L(`External AI (${state.meta.ai.provider})`, `IA externe (${state.meta.ai.provider})`) : L('Built-in data engine (local)', 'Moteur de données intégré (local)')}</strong></div>
            ${assistantStatus ? html`<div class="row between"><span class="muted small">${L('Messages used this month', 'Messages utilisés ce mois')}</span><strong>${num(assistantStatus.used)} / ${assistantStatus.limit === null || assistantStatus.limit === undefined ? '∞' : num(assistantStatus.limit)}</strong></div>` : ''}
          </div>
          <label class="switch" style="margin-bottom:14px"><input type="checkbox" name="ai_enabled" id="s-ai" ${b.aiEnabled ? raw('checked') : ''} ${manage ? '' : 'disabled'}><span class="track"></span><span>${L('Enable the AI assistant for this business', 'Activer l\'assistant IA pour cette entreprise')}</span></label>
          <div class="row gap-2 wrap">
            ${manage ? html`<button type="submit" class="btn btn-primary">${icon('check', 15)} ${L('Save assistant setting', 'Enregistrer')}</button>` : ''}
            ${can('ai.use') ? html`<a class="btn btn-secondary" href="/app/assistant">${icon('assistant', 15)} ${L('Open the assistant', 'Ouvrir l\'assistant')}</a>` : ''}
          </div>
        </form>
      </div>
    </div>

    ${plan ? html`<div class="card settings-section">
      <div class="card-body">
        <h3>${icon('billing', 18)} ${L('Plan & usage', 'Forfait et utilisation')}</h3>
        <div class="desc">${L(`${plan.name} plan`, `Forfait ${plan.name}`)}${plan.trial ? ` · ${L('free trial', 'essai gratuit')}` : ''}${plan.endsAt ? ` · ${L('until', 'jusqu\'au')} ${String(plan.endsAt).slice(0, 10)}` : ''}</div>
        <div class="stat-grid" style="margin-bottom:10px">
          <div class="stat-card"><div class="stat-label">${L('Products', 'Produits')}</div><div class="stat-value" style="font-size:20px">${num(plan.usage.products)} / ${num(plan.limits.products)}</div></div>
          <div class="stat-card"><div class="stat-label">${L('Stores', 'Boutiques')}</div><div class="stat-value" style="font-size:20px">${num(plan.usage.stores)} / ${num(plan.limits.stores)}</div></div>
          <div class="stat-card"><div class="stat-label">${L('Team members', 'Membres')}</div><div class="stat-value" style="font-size:20px">${num(plan.usage.members)} / ${num(plan.limits.members)}</div></div>
          <div class="stat-card"><div class="stat-label">${L('Assistant messages', 'Messages assistant')}</div><div class="stat-value" style="font-size:20px">${num(plan.usage.ai)} / ${num(plan.limits.ai)}</div></div>
        </div>
        ${can('billing.manage') ? html`<a class="btn btn-secondary btn-sm" href="/app/billing">${icon('billing', 14)} ${L('Manage plan & billing', 'Gérer le forfait et la facturation')}</a>` : ''}
      </div>
    </div>` : ''}
  </div>`);

  const showErr = (form, msg) => {
    const box = form.querySelector('[data-err]');
    box.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(msg)}</div></div>`;
    box.classList.remove('hidden');
  };
  const save = async (form, payload, okMsg) => {
    const btn = form.querySelector('button[type="submit"]');
    const orig = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
    try {
      await patch('/api/biz/settings', payload);
      toast(okMsg);
      ctx.reload();
    } catch (err) {
      btn.disabled = false; btn.innerHTML = orig;
      showErr(form, errMessage(err));
    }
  };

  const fBusiness = el.querySelector('#f-business');
  fBusiness.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = fBusiness.elements.name.value.trim();
    if (!name) { showErr(fBusiness, L('The business name cannot be empty.', 'Le nom de l\'entreprise ne peut pas être vide.')); return; }
    save(fBusiness, {
      name, country: fBusiness.elements.country.value, currency: fBusiness.elements.currency.value,
      phone: fBusiness.elements.phone.value.trim(), address: fBusiness.elements.address.value.trim()
    }, L('Business information saved.', 'Informations enregistrées.'));
  });

  const fLocal = el.querySelector('#f-local');
  fLocal.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const tax = Number(fLocal.elements.tax_rate.value);
    if (!Number.isFinite(tax) || tax < 0 || tax > 100) { showErr(fLocal, L('The tax rate must be between 0 and 100.', 'Le taux de taxe doit être entre 0 et 100.')); return; }
    save(fLocal, {
      locale: fLocal.elements.locale.value, timezone: fLocal.elements.timezone.value,
      tax_rate: tax, tax_included: fLocal.elements.tax_included.checked
    }, L('Localisation and tax settings saved.', 'Paramètres de localisation et taxe enregistrés.'));
  });

  const logoPrev = el.querySelector('#logo-prev');
  el.querySelector('#logo-file').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await post('/api/biz/uploads', { dataUrl });
      logoUrl = res.url;
      logoPrev.innerHTML = `<img src="${esc(res.url)}" alt="">`;
      toast(L('Logo uploaded. Click Save to apply it to receipts.', 'Logo téléversé. Cliquez Enregistrer pour l\'appliquer aux tickets.'));
    } catch (err) { showErr(el.querySelector('#f-receipt'), errMessage(err)); }
    ev.target.value = '';
  });
  el.querySelector('#logo-clear').addEventListener('click', () => {
    logoUrl = '';
    logoPrev.innerHTML = html`${icon('stores', 24)}`.s;
  });

  const fReceipt = el.querySelector('#f-receipt');
  fReceipt.addEventListener('submit', (ev) => {
    ev.preventDefault();
    save(fReceipt, { receipt_footer: fReceipt.elements.receipt_footer.value.trim(), logo_url: logoUrl }, L('Receipt settings saved.', 'Réglages du ticket enregistrés.'));
  });

  const fAi = el.querySelector('#f-ai');
  fAi.addEventListener('submit', (ev) => {
    ev.preventDefault();
    save(fAi, { ai_enabled: fAi.elements.ai_enabled.checked }, L('Assistant setting saved.', 'Réglage de l\'assistant enregistré.'));
  });
  void spinner;
}
