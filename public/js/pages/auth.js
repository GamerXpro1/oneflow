// Login, registration, password recovery and reset.
import { get, post, setBusinessId } from '../api.js';
import { state, saveTheme } from '../store.js';
import { L } from '../i18n.js';
import { html, raw, mount, icon, errMessage, toast, $ } from '../ui.js';

const LOGO = raw(`<span class="logo-mark"><svg viewBox="0 0 48 48" width="22" height="22"><path d="M22.5 17.2l6.2-4.2h3v21.5h-5V21.6l-4.2 2.6z" fill="#fff"/><circle cx="37" cy="11" r="4.5" fill="#e4910f"/></svg></span>`);

function sidePanel(mode) {
  const copy = {
    login: {
      title: L('Welcome back. Your shop is waiting.', 'Bon retour. Votre boutique vous attend.'),
      text: L('Sign in to see today\'s sales, check stock, record orders and follow your profit.', 'Connectez-vous pour voir les ventes du jour, vérifier le stock, enregistrer des commandes et suivre votre bénéfice.'),
      points: [L('Real-time dashboard and stock alerts', 'Tableau de bord en temps réel et alertes de stock'), L('Fast POS with cash, Mobile Money and credit', 'Caisse rapide avec espèces, Mobile Money et crédit'), L('Your data isolated and protected', 'Vos données isolées et protégées')]
    },
    register: {
      title: L('Start with a free 14-day Professional trial.', 'Commencez avec 14 jours d\'essai Professional offerts.'),
      text: L('Create your workspace in two minutes. No card required. Keep your data even if you stay on the Free plan.', 'Créez votre espace en deux minutes. Sans carte bancaire. Vos données restent même avec le forfait Gratuit.'),
      points: [L('Point of Sale, inventory and orders included', 'Caisse, stock et commandes inclus'), L('Finance, reports and AI assistant', 'Finance, rapports et assistant IA'), L('English & French, 40+ currencies, Mobile Money ready', 'Français et anglais, plus de 40 devises, prêt pour Mobile Money')]
    },
    forgot: {
      title: L('Forgot your password? It happens.', 'Mot de passe oublié ? Cela arrive.'),
      text: L('Enter your account email and we will generate a secure reset link.', 'Saisissez l\'email de votre compte et nous générerons un lien de réinitialisation sécurisé.'),
      points: [L('Reset links expire after 30 minutes', 'Les liens expirent après 30 minutes'), L('All other sessions are signed out after a reset', 'Toutes les autres sessions sont fermées après réinitialisation')]
    },
    reset: {
      title: L('Choose a new password.', 'Choisissez un nouveau mot de passe.'),
      text: L('Use at least 8 characters. You will be signed out from other devices.', 'Utilisez au moins 8 caractères. Vous serez déconnecté des autres appareils.'),
      points: [L('Passwords are stored hashed with scrypt', 'Les mots de passe sont stockés hachés avec scrypt'), L('Never share your password with anyone', 'Ne partagez jamais votre mot de passe')]
    }
  }[mode];
  return html`<aside class="auth-side">
    <a class="m-logo" href="/">${LOGO} 1Flow</a>
    <div>
      <h2>${copy.title}</h2>
      <p>${copy.text}</p>
      <div class="side-points">
        ${copy.points.map((p) => html`<div>${icon('check', 17)}<span>${p}</span></div>`)}
      </div>
    </div>
    <div class="side-foot">${L('Your Business. Under Control. — 1Flow', 'Votre boutique. Sous contrôle. — 1Flow')}</div>
  </aside>`;
}

function themeButtons() {
  return html`<div class="row gap-1">
    <button type="button" class="lang-btn" data-lang>${icon('globe', 14)} ${state.lang === 'fr' ? 'FR' : 'EN'}</button>
    <button type="button" class="theme-btn" data-theme-toggle aria-label="${L('Switch theme', 'Changer de thème')}">
      <span class="only-light">${icon('moon', 16)}</span><span class="only-dark">${icon('sun', 16)}</span>
    </button>
  </div>`;
}

function fieldError(form, name, message) {
  const input = form.querySelector(`[name="${name}"]`);
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
  const box = form.querySelector('[data-form-error]');
  if (box) { box.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${message.replace(/[<>&]/g, '')}</div></div>`; box.classList.remove('hidden'); }
}

function formError(err) {
  const msg = err.details?.field ? errMessage(err) : errMessage(err);
  return msg;
}

function afterAuth(data, navigate, next) {
  state.user = data.user;
  state.businesses = data.businesses || [];
  const saved = Number(localStorage.getItem('bf_biz') || 0);
  const found = state.businesses.find((b) => b.id === saved) || state.businesses[0];
  if (found) {
    state.currentBusinessId = found.id;
    setBusinessId(found.id);
    try { localStorage.setItem('bf_biz', String(found.id)); } catch { /* ignore */ }
    const safeNext = next && next.startsWith('/app') ? next : '/app/dashboard';
    navigate(safeNext, { replace: true });
  } else {
    navigate('/app/onboarding', { replace: true });
  }
}

export function render(root, mode, { navigate }) {
  const params = new URLSearchParams(location.search);
  const next = params.get('next');
  const token = params.get('token') || '';
  const plan = params.get('plan');

  let body = '';
  if (mode === 'login') {
    body = html`<h1>${L('Sign in to 1Flow', 'Connexion à 1Flow')}</h1>
      <p class="auth-sub">${L('Good to see you again.', 'Ravi de vous revoir.')}</p>
      <div class="card">
        <form id="auth-form" novalidate>
          <div data-form-error class="hidden"></div>
          <div class="field"><label for="email">${L('Email address', 'Adresse email')}</label>
            <input class="input" type="email" id="email" name="email" autocomplete="email" required placeholder="vous@exemple.com"></div>
          <div class="field"><label for="password">${L('Password', 'Mot de passe')}</label>
            <input class="input" type="password" id="password" name="password" autocomplete="current-password" required placeholder="••••••••"></div>
          <div class="row between" style="margin:2px 0 16px">
            <span></span>
            <a href="/forgot" class="small">${L('Forgot password?', 'Mot de passe oublié ?')}</a>
          </div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">${L('Sign in', 'Se connecter')}</button>
        </form>
      </div>
      <p class="auth-foot">${L('New to 1Flow?', 'Nouveau sur 1Flow ?')} <a href="/register">${L('Create a free account', 'Créer un compte gratuit')}</a></p>`;
  } else if (mode === 'register') {
    body = html`<h1>${L('Create your account', 'Créez votre compte')}</h1>
      <p class="auth-sub">${plan && plan !== 'free' ? L(`Your 14-day Professional trial starts now. You picked the ${plan} plan after the trial.`, `Vos 14 jours d'essai Professional commencent maintenant. Vous avez choisi le forfait ${plan} après l'essai.`) : L('14 days of Professional features. No card required.', '14 jours d\'options Professional. Sans carte bancaire.')}</p>
      <div class="card">
        <form id="auth-form" novalidate>
          <div data-form-error class="hidden"></div>
          <div class="field"><label for="name">${L('Full name', 'Nom complet')}<span class="req">*</span></label>
            <input class="input" type="text" id="name" name="name" autocomplete="name" required maxlength="80" placeholder="${L('e.g. Awa Dossou', 'ex. Awa Dossou')}"></div>
          <div class="field"><label for="email">${L('Email address', 'Adresse email')}<span class="req">*</span></label>
            <input class="input" type="email" id="email" name="email" autocomplete="email" required placeholder="vous@exemple.com"></div>
          <div class="field"><label for="password">${L('Password', 'Mot de passe')}<span class="req">*</span></label>
            <input class="input" type="password" id="password" name="password" autocomplete="new-password" required minlength="8" placeholder="${L('At least 8 characters', 'Au moins 8 caractères')}">
            <span class="hint">${L('8 characters minimum. Use a phrase you do not use elsewhere.', '8 caractères minimum. Utilisez une phrase unique.')}</span></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">${L('Create my account', 'Créer mon compte')}</button>
        </form>
      </div>
      <p class="auth-foot">${L('Already have an account?', 'Vous avez déjà un compte ?')} <a href="/login${next ? `?next=${encodeURIComponent(next)}` : ''}">${L('Sign in', 'Se connecter')}</a></p>`;
  } else if (mode === 'forgot') {
    body = html`<a class="auth-back" href="/login">${icon('arrowLeft', 15)} ${L('Back to sign in', 'Retour à la connexion')}</a>
      <h1>${L('Reset your password', 'Réinitialiser votre mot de passe')}</h1>
      <p class="auth-sub">${L('Enter the email linked to your 1Flow account.', 'Saisissez l\'email lié à votre compte 1Flow.')}</p>
      <div class="card">
        <form id="auth-form" novalidate>
          <div data-form-error class="hidden"></div>
          <div class="field"><label for="email">${L('Email address', 'Adresse email')}</label>
            <input class="input" type="email" id="email" name="email" autocomplete="email" required placeholder="vous@exemple.com"></div>
          <button class="btn btn-primary btn-block btn-lg" type="submit">${L('Send reset instructions', 'Envoyer les instructions')}</button>
        </form>
      </div>`;
  } else {
    if (!token) {
      body = html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${L('This reset link is incomplete. Request a new one.', 'Ce lien de réinitialisation est incomplet. Demandez-en un nouveau.')}</div></div><a class="btn btn-primary" href="/forgot">${L('Request a new link', 'Demander un nouveau lien')}</a></div>`;
    } else {
      body = html`<a class="auth-back" href="/login">${icon('arrowLeft', 15)} ${L('Back to sign in', 'Retour à la connexion')}</a>
        <h1>${L('Choose a new password', 'Choisissez un nouveau mot de passe')}</h1>
        <p class="auth-sub">${L('Minimum 8 characters.', '8 caractères minimum.')}</p>
        <div class="card">
          <form id="auth-form" novalidate>
            <div data-form-error class="hidden"></div>
            <div class="field"><label for="password">${L('New password', 'Nouveau mot de passe')}</label>
              <input class="input" type="password" id="password" name="password" autocomplete="new-password" required minlength="8"></div>
            <div class="field"><label for="password2">${L('Confirm password', 'Confirmer le mot de passe')}</label>
              <input class="input" type="password" id="password2" name="password2" autocomplete="new-password" required minlength="8"></div>
            <button class="btn btn-primary btn-block btn-lg" type="submit">${L('Save new password', 'Enregistrer le mot de passe')}</button>
          </form>
        </div>`;
    }
  }

  mount(root, html`<div class="auth-wrap">
    ${sidePanel(mode)}
    <main class="auth-main">
      <div class="auth-card">
        <div class="row between mb-3">
          <a class="m-logo" href="/" style="font-size:16px">${LOGO} 1Flow</a>
          ${themeButtons()}
        </div>
        ${body}
      </div>
    </main>
  </div>`);

  root.querySelector('[data-lang]')?.addEventListener('click', () => {
    // Language toggles through the global helper exposed by main.js.
    const btn = root.querySelector('[data-lang]');
    if (window.buffyToggleLang) window.buffyToggleLang();
  });
  root.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveTheme(state.theme);
    document.documentElement.dataset.theme = state.theme;
  });

  const form = $('#auth-form', root);
  if (!form) return;
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errBox = form.querySelector('[data-form-error]');
    if (errBox) errBox.classList.add('hidden');
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const btn = form.querySelector('button[type="submit"]');
    const original = btn.innerHTML;
    const data = Object.fromEntries(new FormData(form).entries());
    const finish = (msg) => { btn.disabled = false; btn.innerHTML = original; if (msg) fieldError(form, '', msg); toast(msg, 'error'); };
    btn.disabled = true; btn.innerHTML = `<span class="spinner"></span>`;

    try {
      if (mode === 'login') {
        if (!data.email || !data.password) { finish(L('Enter your email and password.', 'Saisissez votre email et votre mot de passe.')); return; }
        const res = await post('/api/auth/login', { email: data.email, password: data.password });
        toast(L(`Welcome back, ${res.user.name.split(' ')[0]}!`, `Bon retour, ${res.user.name.split(' ')[0]} !`));
        afterAuth(res, navigate, next);
        return;
      }
      if (mode === 'register') {
        if (!data.name || !data.email || !data.password) { finish(L('Fill in all the fields.', 'Remplissez tous les champs.')); return; }
        if (data.password.length < 8) { finish(L('Password must have at least 8 characters.', 'Le mot de passe doit contenir au moins 8 caractères.')); return; }
        const res = await post('/api/auth/register', { name: data.name, email: data.email, password: data.password, locale: state.lang });
        if (plan && ['starter', 'professional', 'business'].includes(plan)) { try { sessionStorage.setItem('bf_plan', plan); } catch { /* ignore */ } }
        toast(L('Account created. Let\'s set up your business!', 'Compte créé. Configurons votre entreprise !'));
        afterAuth(res, navigate, null);
        return;
      }
      if (mode === 'forgot') {
        if (!data.email) { finish(L('Enter your email address.', 'Saisissez votre adresse email.')); return; }
        const res = await post('/api/auth/forgot', { email: data.email });
        btn.disabled = false; btn.innerHTML = original;
        form.innerHTML = html`<div data-form-error class="hidden"></div>
          <div class="alert tone-success">${icon('check', 18)}<div><strong>${L('Request received', 'Demande envoyée')}</strong><p>${L('If an account exists for this email, reset instructions have been generated.', 'Si un compte existe pour cet email, les instructions de réinitialisation ont été générées.')}</p></div></div>
          ${res.resetToken ? html`<div class="alert tone-info">${icon('info', 18)}<div><strong>${L('Email delivery is not configured on this installation.', 'L\'envoi d\'emails n\'est pas configuré sur cette installation.')}</strong><p>${L('Use this secure link to reset your password now:', 'Utilisez ce lien sécurisé pour réinitialiser votre mot de passe :')}</p><p><a class="btn btn-primary btn-sm mt-1" href="/reset?token=${encodeURIComponent(res.resetToken)}">${L('Reset my password', 'Réinitialiser mon mot de passe')}</a></p><p class="small muted">${L('In production this link is sent by email and never shown in the browser.', 'En production, ce lien est envoyé par email et n\'est jamais affiché dans le navigateur.')}</p></div></div>` : ''}`;
        return;
      }
      if (mode === 'reset') {
        if (!data.password || data.password.length < 8) { finish(L('Password must have at least 8 characters.', 'Le mot de passe doit contenir au moins 8 caractères.')); return; }
        if (data.password !== data.password2) { finish(L('The two passwords do not match.', 'Les deux mots de passe ne correspondent pas.')); return; }
        await post('/api/auth/reset', { token, password: data.password });
        toast(L('Password updated. You can sign in now.', 'Mot de passe mis à jour. Vous pouvez vous connecter.'));
        navigate('/login', { replace: true });
        return;
      }
    } catch (err) {
      finish(formError(err));
    }
  });
}
