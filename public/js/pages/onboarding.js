// Business creation wizard (also used to add another business).
import { post, setBusinessId } from '../api.js';
import { state, saveTheme } from '../store.js';
import { L, toggleLang } from '../i18n.js';
import { html, raw, mount, icon, errMessage, toast } from '../ui.js';

const LOGO = raw(`<span class="logo-mark"><svg viewBox="0 0 48 48" width="22" height="22"><path d="M22.5 17.2l6.2-4.2h3v21.5h-5V21.6l-4.2 2.6z" fill="#fff"/><circle cx="37" cy="11" r="4.5" fill="#e4910f"/></svg></span>`);

export function render(root, { navigate }) {
  const meta = state.meta;
  const countries = meta.countries;
  const currencies = meta.currencies;
  const userLocale = state.lang;
  const defaultCountry = countries.find((c) => c.code === 'BJ');

  const draw = (prefill = {}) => {
    const country = countries.find((c) => c.code === (prefill.country || defaultCountry.code));
    mount(root, html`<div class="onboarding">
      <div class="onboarding-card">
        <div class="brand-row">
          <a class="m-logo" href="/">${LOGO} 1Flow</a>
          <div class="row gap-1">
            <button type="button" class="lang-btn" data-lang>${icon('globe', 14)} ${state.lang === 'fr' ? 'FR' : 'EN'}</button>
            <button type="button" class="theme-btn" data-theme-toggle aria-label="${L('Switch theme', 'Changer de thème')}"><span class="only-light">${icon('moon', 16)}</span><span class="only-dark">${icon('sun', 16)}</span></button>
          </div>
        </div>
        <div class="stepper"><span class="on"></span><span></span><span></span></div>
        <h1 style="font-size:28px;letter-spacing:-0.03em">${state.businesses.length ? L('Add another business', 'Ajouter une autre entreprise') : L('Welcome, ' + (state.user?.name || '').split(' ')[0] + '! Let\'s set up your business.', 'Bienvenue, ' + (state.user?.name || '').split(' ')[0] + ' ! Configurons votre entreprise.')}</h1>
        <p class="muted" style="margin:8px 0 20px">${L('This takes about a minute. You can change everything later in Settings. A 14-day Professional trial starts automatically.', 'Cela prend environ une minute. Tout est modifiable plus tard dans Paramètres. Un essai Professional de 14 jours démarre automatiquement.')}</p>
        ${state.businesses.length ? html`<div class="card card-pad mb-3">
          <div class="strong mb-2">${L('Your existing businesses', 'Vos entreprises existantes')}</div>
          <div class="col gap-2">
            ${state.businesses.map((b) => html`<button type="button" class="quick-btn" data-open-biz="${b.id}">${icon('stores', 18)}<span class="grow">${b.name}</span>${icon('chevronRight', 16)}</button>`)}
          </div>
        </div>` : ''}
        <div class="card">
          <form id="biz-form" class="card-pad" novalidate>
            <div data-form-error class="hidden"></div>
            <div class="field"><label for="ob-name">${L('Business name', 'Nom de l\'entreprise')}<span class="req">*</span></label>
              <input class="input" id="ob-name" name="name" required maxlength="100" placeholder="${L('e.g. Boutique Élégance', 'ex. Boutique Élégance')}" value="${prefill.name || ''}"></div>
            <div class="form-grid">
              <div class="field"><label for="ob-country">${L('Country', 'Pays')}</label>
                <select class="select" id="ob-country" name="country">
                  ${countries.map((c) => html`<option value="${c.code}" ${c.code === (prefill.country || defaultCountry.code) ? raw('selected') : ''}>${c.name}</option>`)}
                </select></div>
              <div class="field"><label for="ob-currency">${L('Currency', 'Devise')}</label>
                <select class="select" id="ob-currency" name="currency">
                  ${currencies.map((c) => html`<option value="${c.code}" ${c.code === (prefill.currency || country.currency) ? raw('selected') : ''}>${c.code} — ${c.name}</option>`)}
                </select></div>
              <div class="field"><label for="ob-timezone">${L('Time zone', 'Fuseau horaire')}</label>
                <select class="select" id="ob-timezone" name="timezone">
                  ${[...new Set(countries.map((c) => c.timezone))].map((tz) => html`<option value="${tz}" ${tz === (prefill.timezone || country.timezone) ? raw('selected') : ''}>${tz}</option>`)}
                </select></div>
              <div class="field"><label for="ob-locale">${L('Business language', 'Langue de l\'entreprise')}</label>
                <select class="select" id="ob-locale" name="locale">
                  <option value="fr" ${(prefill.locale || userLocale) === 'fr' ? raw('selected') : ''}>Français</option>
                  <option value="en" ${(prefill.locale || userLocale) === 'en' ? raw('selected') : ''}>English</option>
                </select></div>
              <div class="field"><label for="ob-phone">${L('Phone (optional)', 'Téléphone (optionnel)')}</label>
                <input class="input" id="ob-phone" name="phone" maxlength="40" placeholder="+229 97 00 00 00" value="${prefill.phone || ''}"></div>
              <div class="field"><label for="ob-address">${L('Address (optional)', 'Adresse (optionnel)')}</label>
                <input class="input" id="ob-address" name="address" maxlength="300" placeholder="${L('Store address', 'Adresse de la boutique')}" value="${prefill.address || ''}"></div>
              <div class="field"><label for="ob-tax">${L('Tax rate (%)', 'Taux de taxe (%)')}</label>
                <input class="input" id="ob-tax" name="tax_rate" type="number" min="0" max="100" step="0.01" value="${prefill.tax_rate ?? 0}">
                <span class="hint">${L('Set 0 if you do not charge tax on sales.', 'Mettez 0 si vous ne facturez pas de taxe sur les ventes.')}</span></div>
              <div class="field"><label>&nbsp;</label>
                <label class="check" style="height:42px"><input type="checkbox" name="tax_included" ${prefill.tax_included ? raw('checked') : ''}> ${L('Prices already include tax', 'Les prix incluent déjà la taxe')}</label></div>
            </div>
            <div class="row between wrap" style="margin-top:8px">
              ${state.businesses.length ? html`<a class="btn btn-ghost" href="/app/dashboard">${L('Cancel', 'Annuler')}</a>` : html`<button type="button" class="btn btn-ghost" data-logout>${icon('logout', 15)} ${L('Sign out', 'Déconnexion')}</button>`}
              <button class="btn btn-primary btn-lg" type="submit">${L('Create my business', 'Créer mon entreprise')} ${icon('arrowRight', 16)}</button>
            </div>
          </form>
        </div>
        <p class="small muted center mt-2">${L('14-day free trial · No card required · All Professional features included', 'Essai gratuit de 14 jours · Sans carte · Toutes les options Professional incluses')}</p>
      </div>
    </div>`);

    const form = root.querySelector('#biz-form');
    const countrySel = root.querySelector('#ob-country');
    const curSel = root.querySelector('#ob-currency');
    const tzSel = root.querySelector('#ob-timezone');
    const locSel = root.querySelector('#ob-locale');

    countrySel.addEventListener('change', () => {
      const c = countries.find((x) => x.code === countrySel.value);
      if (!c) return;
      curSel.value = c.currency;
      if ([...tzSel.options].some((o) => o.value === c.timezone)) tzSel.value = c.timezone;
      if (c.locale === 'fr' || c.locale === 'en') locSel.value = c.locale;
    });
    // Keep user input when switching UI language or theme.
    const snapshot = () => ({
      name: form.elements.name.value, country: countrySel.value, currency: curSel.value, timezone: tzSel.value,
      locale: locSel.value, phone: form.elements.phone.value, address: form.elements.address.value,
      tax_rate: form.elements.tax_rate.value, tax_included: form.elements.tax_included.checked
    });
    root.querySelector('[data-lang]').addEventListener('click', () => { const s = snapshot(); toggleLang(); draw({ ...s, name: s.name }); });
    root.querySelector('[data-theme-toggle]').addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark'; saveTheme(state.theme); document.documentElement.dataset.theme = state.theme;
    });
    root.querySelectorAll('[data-open-biz]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.getAttribute('data-open-biz'));
      state.currentBusinessId = id; setBusinessId(id);
      try { localStorage.setItem('bf_biz', String(id)); } catch { /* ignore */ }
      navigate('/app/dashboard');
    }));
    root.querySelector('[data-logout]')?.addEventListener('click', async () => {
      try { await post('/api/auth/logout'); } catch { /* ignore */ }
      state.user = null; state.current = null; state.businesses = []; state.currentBusinessId = null; setBusinessId(null);
      navigate('/', { replace: true });
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const errBox = form.querySelector('[data-form-error]');
      errBox.classList.add('hidden');
      const name = form.elements.name.value.trim();
      if (!name) { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${L('Give your business a name.', 'Donnez un nom à votre entreprise.')}</div></div>`; errBox.classList.remove('hidden'); form.elements.name.focus(); return; }
      const btn = form.querySelector('button[type="submit"]');
      const original = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span>`;
      try {
        const res = await post('/api/businesses', {
          name, country: countrySel.value, currency: curSel.value, timezone: tzSel.value, locale: locSel.value,
          phone: form.elements.phone.value, address: form.elements.address.value, tax_rate: Number(form.elements.tax_rate.value || 0), tax_included: form.elements.tax_included.checked
        });
        state.businesses = res.businesses || [];
        state.currentBusinessId = res.business.id;
        setBusinessId(res.business.id);
        try { localStorage.setItem('bf_biz', String(res.business.id)); } catch { /* ignore */ }
        toast(L('Business created. Your 14-day trial has started!', 'Entreprise créée. Votre essai de 14 jours a démarré !'));
        let plan = null;
        try { plan = sessionStorage.getItem('bf_plan'); if (plan) sessionStorage.removeItem('bf_plan'); } catch { /* ignore */ }
        navigate(plan && ['starter', 'professional', 'business'].includes(plan) ? `/app/billing?plan=${plan}` : '/app/dashboard', { replace: true });
      } catch (err) {
        btn.disabled = false; btn.innerHTML = original;
        errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${errMessage(err).replace(/[<>&]/g, '')}</div></div>`;
        errBox.classList.remove('hidden');
      }
    });
  };

  draw({});
}
