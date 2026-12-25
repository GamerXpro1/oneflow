// Team members and role-based access control.
import { q, q1, run, tx, nowIso } from '../core/db.js';
import { fail, text, isEmail, activity } from '../core/util.js';
import { bizRoute, hashPassword, validatePassword } from '../core/auth.js';
import { ROLES, ROLE_LABELS, ROLE_RANK, ROLE_PERMISSIONS } from '../core/catalog.js';

export function registerTeamRoutes(router) {
  router.get('/api/biz/team', bizRoute('team.view', async (ctx) => {
    const b = ctx.biz;
    const rows = q(
      `SELECT m.id, m.role, m.created_at, u.id AS user_id, u.name, u.email
       FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.business_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, u.name COLLATE NOCASE`, b.id
    );
    ctx.json({
      items: rows.map((r) => ({ ...r, role_label: ROLE_LABELS[r.role] || r.role })),
      roles: ROLES.filter((r) => r !== 'owner').map((r) => ({
        id: r, label: ROLE_LABELS[r], permissions: ROLE_PERMISSIONS[r], rank: ROLE_RANK[r]
      })),
      limit: ctx.plan.limits.members,
      used: rows.length,
      plan: ctx.plan.plan,
      myRole: ctx.role
    });
  }));

  router.post('/api/biz/team', bizRoute('team.manage', async (ctx) => {
    const b = ctx.biz;
    const myRank = ROLE_RANK[ctx.role];
    const name = text(ctx.body.name, 'name', { required: true, max: 80 });
    const email = text(ctx.body.email, 'email', { required: true, max: 254 }).toLowerCase();
    if (!isEmail(email)) fail(400, 'VALIDATION', 'Email address is not valid', { field: 'email' });
    const role = ctx.body.role;
    if (!ROLES.includes(role) || role === 'owner') fail(400, 'VALIDATION', 'Choose a valid role', { field: 'role' });
    if (ROLE_RANK[role] >= myRank) fail(403, 'FORBIDDEN', 'You cannot assign a role equal to or higher than your own');

    const max = ctx.plan.limits.members;
    const used = q1(`SELECT COUNT(*) AS c FROM memberships WHERE business_id = ?`, b.id).c;
    if (used + 1 > max) fail(403, 'PLAN_LIMIT', `Your ${ctx.plan.name} plan allows ${max} team member(s). Upgrade to add more.`, { limit: 'members', max, used });

    let user = q1(`SELECT * FROM users WHERE email = ?`, email);
    if (user) {
      if (q1(`SELECT id FROM memberships WHERE business_id = ? AND user_id = ?`, b.id, user.id)) {
        fail(409, 'ALREADY_MEMBER', 'This person is already a member of the business');
      }
    } else {
      validatePassword(ctx.body.password);
      if (!ctx.body.password) fail(400, 'VALIDATION', 'A temporary password is required for a new user', { field: 'password' });
    }

    const membershipId = tx(() => {
      const now = nowIso();
      if (!user) {
        const info = run(
          `INSERT INTO users (email, password_hash, name, locale, is_admin, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)`,
          email, hashPassword(ctx.body.password), name, b.locale === 'fr' ? 'fr' : 'en', now, now
        );
        user = q1(`SELECT * FROM users WHERE id = ?`, info.lastId);
      }
      const info = run(`INSERT INTO memberships (business_id, user_id, role, created_at) VALUES (?, ?, ?, ?)`, b.id, user.id, role, now);
      activity(b.id, ctx.user.id, 'team.member_added', `${user.name} added as ${ROLE_LABELS[role]}`, { user_id: user.id, role });
      return info.lastId;
    });
    ctx.json({
      member: { id: membershipId, user_id: user.id, name: user.name, email: user.email, role, role_label: ROLE_LABELS[role], created_at: nowIso() },
      newUser: !ctx.body.password
    }, 201);
  }));

  router.patch('/api/biz/team/:id', bizRoute('team.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const target = q1(
      `SELECT m.*, u.name AS user_name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.business_id = ?`, id, b.id
    );
    if (!target) fail(404, 'NOT_FOUND', 'Team member not found');
    if (target.role === 'owner') fail(403, 'FORBIDDEN', 'The owner role cannot be changed');
    if (target.user_id === ctx.user.id) fail(403, 'FORBIDDEN', 'You cannot change your own role');
    const myRank = ROLE_RANK[ctx.role];
    if (ROLE_RANK[target.role] >= myRank) fail(403, 'FORBIDDEN', 'You cannot change the role of this member');
    const role = ctx.body.role;
    if (!ROLES.includes(role) || role === 'owner') fail(400, 'VALIDATION', 'Choose a valid role', { field: 'role' });
    if (ROLE_RANK[role] >= myRank) fail(403, 'FORBIDDEN', 'You cannot assign a role equal to or higher than your own');
    run(`UPDATE memberships SET role = ? WHERE id = ?`, role, id);
    activity(b.id, ctx.user.id, 'team.role_changed', `${target.user_name} is now ${ROLE_LABELS[role]}`, { user_id: target.user_id, role });
    ctx.json({ ok: true, role, role_label: ROLE_LABELS[role] });
  }));

  router.delete('/api/biz/team/:id', bizRoute('team.manage', async (ctx) => {
    const b = ctx.biz;
    const id = Number(ctx.params.id);
    const target = q1(
      `SELECT m.*, u.name AS user_name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.business_id = ?`, id, b.id
    );
    if (!target) fail(404, 'NOT_FOUND', 'Team member not found');
    if (target.role === 'owner') fail(403, 'FORBIDDEN', 'The owner cannot be removed from the business');
    if (target.user_id === ctx.user.id) fail(403, 'FORBIDDEN', 'You cannot remove yourself');
    if (ROLE_RANK[target.role] >= ROLE_RANK[ctx.role]) fail(403, 'FORBIDDEN', 'You cannot remove this member');
    run(`DELETE FROM memberships WHERE id = ?`, id);
    // Revoke that user's sessions for this platform if they no longer belong to any business.
    const remaining = q1(`SELECT COUNT(*) AS c FROM memberships WHERE user_id = ?`, target.user_id).c;
    if (remaining === 0) run(`DELETE FROM sessions WHERE user_id = ?`, target.user_id);
    activity(b.id, ctx.user.id, 'team.member_removed', `${target.user_name} removed from the team`, { user_id: target.user_id });
    ctx.json({ ok: true });
  }));
}
