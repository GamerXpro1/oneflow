// User profile: personal details, password, businesses and session.
import { get, post, patch, setBusinessId } from '../api.js';
import { state, saveLang } from '../store.js';
import { L } from '../i18n.js';
import { html, raw, mount, icon, pageHead, toast, errMessage, avatar, dateShort, esc } from '../ui.js';

export default async function renderProfile(el, ctx) {
  const u = state.user;
  let me = null;
  try { me = await get('/api/auth/me'); state.user = me.user; state.businesses = me.businesses || []; }
  catch { /* use cached state */ }
  const user = state.user;
  const curBizId = state.currentBusinessId;

  mount(el, html`<div>
    ${pageHead(L('My profile', 'Mon profil'), L('Your personal account, password and businesses. Your profile is separate from each business workspace.', 'Votre compte personnel, mot de passe et entreprises. Votre profil est distinct de chaque espace d\'entreprise.'))}
    <div class="detail-grid">
      <div class="detail-col">
        <div class="card"><div class="card-body">
          <div class="row gap-3 mb-3">
            ${avatar(user.name, 56)}
            <div><div class="strong" style="font-size:18px">${user.name}</div><div class="muted small">${user.email}</div>
              <div class="mt-1">${user.isAdmin ? html`<span class="badge tone-brand">${L('Platform administrator', 'Administrateur plateforme')}</span>` : ''}</div></div>
          </div>
          <form id="f-profile" novalidate>
            <div data-err class="hidden"></div>
            <div class="form-grid">
              <div class="field"><label for="pf-name">${L('Full name', 'Nom complet')}<span class="req">*</span></label>
                <input class="input" id="pf-name" name="name" maxlength="80" required value="${user.name || ''}"></div>
              <div class="field"><label for="pf-email">${L('Email address', 'Adresse email')}<span class="req">*</span></label>
                <input class="input" id="pf-email" name="email" type="email" maxlength="254" required value="${user.email || ''}"></div>
              <div class="field"><label for="pf-locale">${L('Preferred language', 'Langue préférée')}</label>
                <select class="select" id="pf-locale" name="locale" aria-label="${L('Preferred language', 'Langue préférée')}">
                  <option value="en" ${user.locale === 'en' ? raw('selected') : ''}>English</option>
                  <option value="fr" ${user.locale === 'fr' ? raw('selected') : ''}>Français</option>
                </select>
                <span class="hint">${L('Used for new team accounts you create and the assistant language.', 'Utilisée pour les nouveaux comptes créés et la langue de l\'assistant.')}</span></div>
            </div>
            <button type="submit" class="btn btn-primary">${icon('check', 15)} ${L('Save profile', 'Enregistrer le profil')}</button>
          </form>
        </div></div>

        <div class="card"><div class="card-body">
          <h3 style="font-size:16px;margin-bottom:4px">${icon('lock', 17)} ${L('Change password', 'Changer le mot de passe')}</h3>
          <div class="muted small mb-2">${L('After a password change, all your other sessions are signed out. This session stays connected.', 'Après un changement de mot de passe, toutes vos autres sessions sont déconnectées. Celle-ci reste connectée.')}</div>
          <form id="f-password" novalidate>
            <div data-err class="hidden"></div>
            <div class="form-grid">
              <div class="field span-2"><label for="pw-cur">${L('Current password', 'Mot de passe actuel')}</label>
                <input class="input" id="pw-cur" name="currentPassword" type="password" autocomplete="current-password" required></div>
              <div class="field"><label for="pw-new">${L('New password', 'Nouveau mot de passe')}</label>
                <input class="input" id="pw-new" name="newPassword" type="password" autocomplete="new-password" minlength="8" required placeholder="${L('At least 8 characters', 'Au moins 8 caractères')}"></div>
              <div class="field"><label for="pw-new2">${L('Confirm new password', 'Confirmer le nouveau mot de passe')}</label>
                <input class="input" id="pw-new2" name="newPassword2" type="password" autocomplete="new-password" minlength="8" required></div>
            </div>
            <button type="submit" class="btn btn-secondary">${icon('lock', 15)} ${L('Update password', 'Mettre à jour le mot de passe')}</button>
          </form>
        </div></div>
      </div>

      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Your businesses', 'Vos entreprises')}</div><div class="card-sub">${L('Each business has its own data, team and plan.', 'Chaque entreprise a ses propres données, équipe et forfait.')}</div></div></div>
          ${state.businesses.length === 0
            ? html`<div class="card-body muted small">${L('You do not belong to any business yet.', 'Vous n\'appartenez à aucune entreprise pour le moment.')}</div>`
            : html`<div class="list-rows">${state.businesses.map((b) => html`<div class="list-row">
                <span class="stat-ico" style="width:34px;height:34px">${icon('stores', 16)}</span>
                <div class="lr-main"><div class="lr-title">${b.name} ${b.id === curBizId ? html`<span class="badge tone-brand">${L('Current', 'Actuelle')}</span>` : ''}</div><div class="lr-sub">${L('Your role:', 'Votre rôle :')} ${L(({ owner: 'Owner', admin: 'Administrator', manager: 'Manager', cashier: 'Cashier', inventory: 'Inventory Manager', employee: 'Employee' })[b.role] || b.role, ({ owner: 'Propriétaire', admin: 'Administrateur', manager: 'Gérant', cashier: 'Caissier', inventory: 'Gestionnaire de stock', employee: 'Employé' })[b.role] || b.role)}</div></div>
                <div class="lr-side">${b.id === curBizId ? '' : html`<button type="button" class="btn btn-secondary btn-sm" data-open-biz="${b.id}">${L('Open', 'Ouvrir')}</button>`}</div>
              </div>`)}</div>`}
          <div class="card-foot"><a href="/app/onboarding">${icon('plus', 14)} ${L('Create another business', 'Créer une autre entreprise')}</a></div>
        </div>

        <div class="card"><div class="card-body">
          <div class="strong mb-1">${L('Session', 'Session')}</div>
          <p class="muted small mb-2">${L('Signed in as', 'Connecté en tant que')} <strong>${user.email}</strong>. ${L('Sign out on this device when you are done, especially on a shared computer.', 'Déconnectez-vous sur cet appareil quand vous avez terminé, surtout sur un ordinateur partagé.')}</p>
          <button type="button" class="btn btn-danger-soft" id="btn-signout">${icon('logout', 15)} ${L('Sign out', 'Se déconnecter')}</button>
        </div></div>
      </div>
    </div>
  </div>`);

  const showErr = (form, msg) => {
    const box = form.querySelector('[data-err]');
    box.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(msg)}</div></div>`;
    box.classList.remove('hidden');
  };

  const fProfile = el.querySelector('#f-profile');
  fProfile.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = fProfile.elements.name.value.trim();
    const email = fProfile.elements.email.value.trim();
    if (!name) { showErr(fProfile, L('Enter your name.', 'Saisissez votre nom.')); return; }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showErr(fProfile, L('Enter a valid email address.', 'Saisissez une adresse email valide.')); return; }
    const btn = fProfile.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const res = await patch('/api/auth/profile', { name, email, locale: fProfile.elements.locale.value });
      state.user = { ...state.user, ...res.user };
      if (fProfile.elements.locale.value !== state.lang) { saveLang(fProfile.elements.locale.value); }
      toast(L('Profile saved.', 'Profil enregistré.'));
      ctx.reload();
    } catch (err) { btn.disabled = false; showErr(fProfile, errMessage(err)); }
  });

  const fPassword = el.querySelector('#f-password');
  fPassword.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const cur = fPassword.elements.currentPassword.value;
    const np = fPassword.elements.newPassword.value;
    const np2 = fPassword.elements.newPassword2.value;
    if (!cur) { showErr(fPassword, L('Enter your current password.', 'Saisissez votre mot de passe actuel.')); return; }
    if (np.length < 8) { showErr(fPassword, L('The new password must have at least 8 characters.', 'Le nouveau mot de passe doit contenir au moins 8 caractères.')); return; }
    if (np !== np2) { showErr(fPassword, L('The two new passwords do not match.', 'Les deux nouveaux mots de passe ne correspondent pas.')); return; }
    const btn = fPassword.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await post('/api/auth/password', { currentPassword: cur, newPassword: np });
      fPassword.reset();
      toast(L('Password updated. Other devices have been signed out.', 'Mot de passe mis à jour. Les autres appareils ont été déconnectés.'));
    } catch (err) { showErr(fPassword, errMessage(err)); }
    btn.disabled = false;
  });

  el.querySelectorAll('[data-open-biz]').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.getAttribute('data-open-biz'));
    state.currentBusinessId = id;
    setBusinessId(id);
    try { localStorage.setItem('bf_biz', String(id)); } catch { /* ignore */ }
    state.current = null;
    ctx.navigate('/app/dashboard');
  }));

  el.querySelector('#btn-signout').addEventListener('click', async () => {
    try { await post('/api/auth/logout', {}); } catch { /* ignore */ }
    state.user = null; state.current = null; state.businesses = []; state.currentBusinessId = null;
    setBusinessId(null);
    try { localStorage.removeItem('bf_biz'); } catch { /* ignore */ }
    ctx.navigate('/');
  });
  void dateShort; void user;
}
