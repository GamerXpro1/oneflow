// AI assistant routes: chat, history, status and insights.
import { q, q1, run, nowIso } from '../core/db.js';
import { fail, text, rateLimit } from '../core/util.js';
import { bizRoute } from '../core/auth.js';
import { aiStatus, buildSnapshot, localAnswer, askProvider, buildInsights } from '../services/assistant.js';

function monthStartIso() {
  return new Date().toISOString().slice(0, 8) + '01T00:00:00.000Z';
}

function aiUsed(businessId) {
  return q1(`SELECT COUNT(*) AS c FROM ai_messages WHERE business_id = ? AND role = 'user' AND created_at >= ?`, businessId, monthStartIso()).c;
}

export function registerAssistantRoutes(router) {
  router.get('/api/biz/assistant/status', bizRoute(null, async (ctx) => {
    const st = aiStatus();
    ctx.json({
      enabled: !!ctx.biz.ai_enabled,
      canUse: ctx.can('ai.use'),
      provider: st.provider,
      configured: st.configured,
      model: st.model,
      used: aiUsed(ctx.businessId),
      limit: ctx.plan.limits.ai,
      plan: ctx.plan.plan
    });
  }));

  router.get('/api/biz/assistant/history', bizRoute('ai.use', async (ctx) => {
    const rows = q(
      `SELECT id, role, content, source, created_at FROM ai_messages WHERE business_id = ? ORDER BY id DESC LIMIT 60`, ctx.businessId
    ).reverse();
    ctx.json({ messages: rows });
  }));

  router.delete('/api/biz/assistant/history', bizRoute('ai.use', async (ctx) => {
    run(`DELETE FROM ai_messages WHERE business_id = ?`, ctx.businessId);
    ctx.json({ ok: true });
  }));

  router.get('/api/biz/assistant/insights', bizRoute('ai.use', async (ctx) => {
    const snapshot = buildSnapshot(ctx.biz);
    ctx.json({ ...buildInsights(snapshot), generatedAt: nowIso(), snapshotAsOf: snapshot.asOf });
  }));

  router.post('/api/biz/assistant/chat', bizRoute('ai.use', async (ctx) => {
    const b = ctx.biz;
    if (!b.ai_enabled) fail(403, 'AI_DISABLED', 'The assistant is turned off for this business. Enable it in Settings.');
    rateLimit(`ai:${ctx.user.id}`, 40, 10 * 60 * 1000);
    const message = text(ctx.body.message, 'message', { required: true, min: 1, max: 2000 });
    const lang = ctx.body.lang === 'fr' || ctx.body.lang === 'en' ? ctx.body.lang : (ctx.user.locale === 'fr' ? 'fr' : 'en');
    const limit = ctx.plan.limits.ai;
    const used = aiUsed(b.id);
    if (limit !== null && used >= limit) {
      fail(403, 'AI_LIMIT', `You have used all ${limit} assistant messages included in your ${ctx.plan.name} plan this month. Upgrade your plan or try again next month.`, { limit, used });
    }

    const now = nowIso();
    run(`INSERT INTO ai_messages (business_id, user_id, role, content, source, created_at) VALUES (?, ?, 'user', ?, 'user', ?)`, b.id, ctx.user.id, message, now);
    const history = q(
      `SELECT role, content FROM ai_messages WHERE business_id = ? AND id < (SELECT MAX(id) FROM ai_messages WHERE business_id = ?) ORDER BY id DESC LIMIT 8`,
      b.id, b.id
    ).reverse();

    const snapshot = buildSnapshot(b);
    const st = aiStatus();
    let reply;
    let source = 'local';
    if (st.configured) {
      try {
        reply = await askProvider({ snapshot, history, message, lang });
        source = 'ai';
      } catch (err) {
        console.error('[assistant] provider failed, using local engine:', err.message);
        reply = localAnswer(message, snapshot, lang);
        source = 'local-fallback';
      }
    } else {
      reply = localAnswer(message, snapshot, lang);
    }
    if (!reply) reply = localAnswer(message, snapshot, lang);
    run(`INSERT INTO ai_messages (business_id, user_id, role, content, source, created_at) VALUES (?, ?, 'assistant', ?, ?, ?)`, b.id, ctx.user.id, reply, source, nowIso());
    ctx.json({
      reply, source, provider: st.provider, model: st.model,
      used: used + 1, limit, remaining: limit === null ? null : Math.max(0, limit - used - 1)
    });
  }));
}
