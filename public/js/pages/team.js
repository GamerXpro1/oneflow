// Team & access: members, roles, permissions and seat limits.
import { get, post, patch, del } from '../api.js';
import { state, can, planInfo } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, num, pageHead, errMessage, toast, openModal, confirmDialog, spinner, avatar, dateShort, esc
} from '../ui.js';

const PERM_SRC = {
  'dashboard.view': ['Dashboard', 'Tableau de bord'],
  'profit.view': ['Profit & financial figures', 'Bénéfice et chiffres financiers'],
  'pos.sell': ['Use the Point of Sale', 'Utiliser la caisse'],
  'orders.view': ['View orders', 'Voir les commandes'],
  'orders.manage': ['Complete, refund & cancel orders', 'Finaliser, rembourser et annuler'],
  'products.view': ['View products', 'Voir les produits'],
  'products.manage': ['Create & edit products', 'Créer et modifier les produits'],
  'inventory.view': ['View stock', 'Voir le stock'],
  'inventory.adjust': ['Adjust stock', 'Ajuster le stock'],
  'stock.transfer': ['Transfer stock between stores', 'Transférer le stock'],
  'suppliers.view': ['View suppliers', 'Voir les fournisseurs'],
  'suppliers.manage': ['Manage suppliers', 'Gérer les fournisseurs'],
  'purchases.view': ['View purchases', 'Voir les achats'],
  'purchases.manage': ['Create & receive purchases', 'Créer et réceptionner les achats'],
  'customers.view': ['View customers', 'Voir les clients'],
  'customers.manage': ['Manage customers', 'Gérer les clients'],
  'finance.view': ['View finance', 'Voir la finance'],
  'expenses.manage': ['Record expenses', 'Enregistrer les dépenses'],
  'reports.view': ['View reports', 'Voir les rapports'],
  'reports.export': ['Export reports', 'Exporter les rapports'],
  'stores.view': ['View stores', 'Voir les boutiques'],
  'stores.manage': ['Manage stores', 'Gérer les boutiques'],
  'team.view': ['View team', 'Voir l\'équipe'],
  'team.manage': ['Manage team & roles', 'Gérer l\'équipe et les rôles'],
  'settings.view': ['View settings', 'Voir les paramètres'],
  'settings.manage': ['Change settings', 'Modifier les paramètres'],
  'billing.manage': ['Manage plan & billing', 'Gérer le forfait et la facturation'],
  'ai.use': ['Use AI assistant', 'Utiliser l\'assistant IA']
};
const permLabel = (p) => { const e = PERM_SRC[p]; return e ? L(e[0], e[1]) : p; };

export default async function renderTeam(el, ctx) {
  mount(el, spinner(L('Loading team…', 'Chargement de l\'équipe…')));
  let data;
  try { data = await get('/api/biz/team'); }
  catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  const manage = can('team.manage');
  const limit = data.limit;
  const full = data.used >= limit;
  const myRank = state.current?.plan ? null : null;
  const roles = data.roles || [];

  mount(el, html`<div>
    ${pageHead(L('Team & access', 'Équipe et accès'), L('Invite employees and control exactly what each person can see and do.', 'Invitez vos employés et contrôlez précisément ce que chacun peut voir et faire.'), html`
      ${manage ? html`<button type="button" class="btn btn-primary" id="btn-add-member" ${full ? 'disabled' : ''}>${icon('plus', 16)} ${L('Add a member', 'Ajouter un membre')}</button>` : ''}
    `)}
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Team members', 'Membres de l\'équipe')}</span><span class="stat-ico">${icon('team', 17)}</span></div><div class="stat-value">${num(data.used)} / ${num(limit)}</div><div class="stat-sub"><span>${L('Seats included in your plan', 'Sièges inclus dans votre forfait')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Your role', 'Votre rôle')}</span><span class="stat-ico info">${icon('user', 17)}</span></div><div class="stat-value" style="font-size:20px">${t('roles', data.myRole)}</div><div class="stat-sub"><span>${manage ? L('You can manage the team', 'Vous pouvez gérer l\'équipe') : L('Read-only team view', 'Vue équipe en lecture seule')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Available roles', 'Rôles disponibles')}</span><span class="stat-ico purple">${icon('lock', 17)}</span></div><div class="stat-value">${num(roles.length + 1)}</div><div class="stat-sub"><span>${L('Owner + configurable roles', 'Propriétaire + rôles configurables')}</span></div></div>
      <div class="stat-card"><div class="stat-top"><span class="stat-label">${L('Plan', 'Forfait')}</span><span class="stat-ico accent">${icon('star', 17)}</span></div><div class="stat-value" style="font-size:20px">${planInfo()?.name || '—'}</div><div class="stat-sub"><span>${full ? L('Seat limit reached', 'Limite de sièges atteinte') : L('Seats available', 'Sièges disponibles')}</span></div></div>
    </div>

    ${full && manage ? html`<div class="alert tone-info">${icon('info', 18)}<div>${L(`All ${num(limit)} team seats of your plan are used.`, `Les ${num(limit)} sièges d'équipe de votre forfait sont utilisés.`)} ${can('billing.manage') ? html`<a href="/app/billing">${L('Upgrade to add more members', 'Passer à un forfait supérieur pour ajouter des membres')}</a>` : ''}</div></div>` : ''}

    <div class="card mb-3">
      <div class="card-head bordered"><div><div class="card-title">${L('Members', 'Membres')}</div><div class="card-sub">${L('Changing a role applies immediately to that person.', 'Changer un rôle s\'applique immédiatement à cette personne.')}</div></div></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>${L('Member', 'Membre')}</th><th>${L('Role', 'Rôle')}</th><th>${L('Member since', 'Membre depuis')}</th><th class="actions"></th></tr></thead>
        <tbody>${data.items.map((m) => {
          const isSelf = m.user_id === state.user?.id;
          const editable = manage && m.role !== 'owner' && !isSelf;
          return html`<tr>
            <td><div class="row gap-2">${avatar(m.name, 34)}<div><strong>${m.name}</strong>${isSelf ? html` <span class="badge tone-neutral">${L('You', 'Vous')}</span>` : ''}<span class="sub">${m.email}</span></div></div></td>
            <td>${editable
              ? html`<select class="select select-sm" style="width:auto;min-width:170px" data-role="${m.id}" aria-label="${L('Role', 'Rôle')}">
                  ${roles.map((r) => html`<option value="${r.id}" ${r.id === m.role ? raw('selected') : ''}>${t('roles', r.id)}</option>`)}
                </select>`
              : html`<span class="badge ${m.role === 'owner' ? 'tone-brand' : 'tone-neutral'}">${t('roles', m.role)}</span>`}</td>
            <td class="nowrap">${dateShort(m.created_at)}</td>
            <td class="actions">${editable ? html`<button type="button" class="btn btn-ghost btn-icon btn-sm" data-remove="${m.id}" data-name="${esc(m.name)}" title="${L('Remove from business', 'Retirer de l\'entreprise')}">${icon('trash', 15)}</button>` : ''}</td>
          </tr>`;
        })}</tbody>
      </table></div>
    </div>

    <div class="card">
      <div class="card-head bordered"><div><div class="card-title">${L('What each role can do', 'Ce que chaque rôle peut faire')}</div><div class="card-sub">${L('Sensitive data such as profit, finance and costs is only shown to roles that include it.', 'Les données sensibles comme le bénéfice, la finance et les coûts ne sont montrées qu\'aux rôles autorisés.')}</div></div></div>
      <div class="card-body">
        <div class="insights">
          <div class="insight info">${icon('star', 17)}<div><strong>${t('roles', 'owner')}</strong><br>${L('Full access including billing and plan management. The owner cannot be removed.', 'Accès complet y compris la facturation et la gestion du forfait. Le propriétaire ne peut pas être retiré.')}</div></div>
          ${roles.map((r) => html`<div class="insight info">${icon(r.id === 'admin' ? 'admin' : r.id === 'manager' ? 'sliders' : r.id === 'cashier' ? 'pos' : r.id === 'inventory' ? 'box' : 'user', 17)}<div>
            <strong>${t('roles', r.id)}</strong><br>
            ${r.permissions.map((p) => permLabel(p)).join(' · ')}
          </div></div>`)}
        </div>
      </div>
    </div>
  </div>`);

  el.querySelector('#btn-add-member')?.addEventListener('click', () => openAddMemberModal(roles, ctx));

  el.querySelectorAll('[data-role]').forEach((sel) => sel.addEventListener('change', async () => {
    const id = Number(sel.getAttribute('data-role'));
    try {
      await patch('/api/biz/team/' + id, { role: sel.value });
      toast(L('Role updated.', 'Rôle mis à jour.'));
      ctx.reload();
    } catch (err) { toast(errMessage(err), 'error'); ctx.reload(); }
  }));

  el.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: L('Remove this member?', 'Retirer ce membre ?'),
      message: L(`${b.getAttribute('data-name')} will lose access to this business immediately. Their account and other businesses are not affected.`, `${b.getAttribute('data-name')} perdra immédiatement l'accès à cette entreprise. Son compte et ses autres entreprises ne sont pas affectés.`),
      confirmLabel: L('Remove', 'Retirer'), tone: 'danger'
    });
    if (!ok) return;
    try { await del('/api/biz/team/' + b.getAttribute('data-remove')); toast(L('Member removed.', 'Membre retiré.')); ctx.reload(); }
    catch (err) { toast(errMessage(err), 'error'); }
  }));
  void myRank;
}

function openAddMemberModal(roles, ctx) {
  const modal = openModal({
    title: L('Add a team member', 'Ajouter un membre à l\'équipe'),
    size: 'md',
    content: html`<form id="tm-form" novalidate>
      <div data-tm-err class="hidden"></div>
      <div class="form-grid">
        <div class="field"><label for="tm-name">${L('Full name', 'Nom complet')}<span class="req">*</span></label>
          <input class="input" id="tm-name" name="name" maxlength="80" required placeholder="${L('e.g. Kofi Mensah', 'ex. Kofi Mensah')}"></div>
        <div class="field"><label for="tm-email">${L('Email address', 'Adresse email')}<span class="req">*</span></label>
          <input class="input" id="tm-email" name="email" type="email" maxlength="254" required placeholder="employe@exemple.com"></div>
        <div class="field"><label for="tm-role">${L('Role', 'Rôle')}</label>
          <select class="select" id="tm-role" name="role">
            ${roles.map((r) => html`<option value="${r.id}" ${r.id === 'cashier' ? raw('selected') : ''}>${t('roles', r.id)}</option>`)}
          </select>
          <span class="hint">${L('The permissions of each role are listed at the bottom of the page.', 'Les permissions de chaque rôle sont listées en bas de la page.')}</span></div>
        <div class="field"><label for="tm-pw">${L('Temporary password', 'Mot de passe temporaire')}</label>
          <input class="input" id="tm-pw" name="password" type="password" minlength="8" autocomplete="new-password" placeholder="${L('At least 8 characters', 'Au moins 8 caractères')}">
          <span class="hint">${L('Required only if this email does not have a 1Flow account yet. The person can change it after signing in.', 'Requis uniquement si cet email n\'a pas encore de compte 1Flow. La personne pourra le changer après connexion.')}</span></div>
      </div>
    </form>`,
    footer: html`<button type="button" class="btn btn-secondary" data-modal-close>${L('Cancel', 'Annuler')}</button>
      <button type="button" class="btn btn-primary" id="tm-save">${L('Add member', 'Ajouter le membre')}</button>`
  });
  const form = modal.el.querySelector('#tm-form');
  const errBox = modal.el.querySelector('[data-tm-err]');
  const show = (m) => { errBox.innerHTML = `<div class="alert tone-danger">${raw(icon('alert', 18).s)}<div>${esc(m)}</div></div>`; errBox.classList.remove('hidden'); };
  modal.el.querySelector('#tm-save').addEventListener('click', async () => {
    errBox.classList.add('hidden');
    const name = form.elements.name.value.trim();
    const email = form.elements.email.value.trim();
    if (!name) { form.elements.name.focus(); return show(L('Enter the person\'s name.', 'Saisissez le nom de la personne.')); }
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { form.elements.email.focus(); return show(L('Enter a valid email address.', 'Saisissez une adresse email valide.')); }
    const password = form.elements.password.value;
    if (password && password.length < 8) { form.elements.password.focus(); return show(L('The temporary password must have at least 8 characters.', 'Le mot de passe temporaire doit contenir au moins 8 caractères.')); }
    const btn = modal.el.querySelector('#tm-save'); btn.disabled = true;
    try {
      const payload = { name, email, role: form.elements.role.value };
      if (password) payload.password = password;
      const res = await post('/api/biz/team', payload);
      modal.close();
      toast(L(`${res.member.name} added as ${t('roles', res.member.role)}.`, `${res.member.name} ajouté comme ${t('roles', res.member.role)}.`));
      ctx.reload();
    } catch (err) {
      btn.disabled = false;
      if (err.code === 'VALIDATION' && /password/i.test(err.message || '')) show(L('This email has no 1Flow account yet: enter a temporary password (8+ characters).', 'Cet email n\'a pas encore de compte 1Flow : saisissez un mot de passe temporaire (8 caractères minimum).'));
      else show(errMessage(err));
    }
  });
}
