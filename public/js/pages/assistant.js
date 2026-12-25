// AI assistant: chat grounded in the business's real data, insights and usage.
import { get, post, del } from '../api.js';
import { state, can, biz } from '../store.js';
import { L, t } from '../i18n.js';
import {
  html, raw, mount, icon, money, num, pageHead, spinner, errMessage, toast, dateTime, esc
} from '../ui.js';

const SUGGESTIONS = [
  () => L('How much did I sell this month?', 'Combien ai-je vendu ce mois-ci ?'),
  () => L('What is my profit this month?', 'Quel est mon bénéfice ce mois-ci ?'),
  () => L('Which products should I restock?', 'Quels produits dois-je réapprovisionner ?'),
  () => L('Who owes me money?', 'Qui me doit de l\'argent ?'),
  () => L('How can I reduce my expenses?', 'Comment réduire mes dépenses ?'),
  () => L('What are my best-selling products?', 'Quels sont mes produits les plus vendus ?')
];

function sourceLabel(source, st) {
  if (source === 'local' || source === 'local-fallback') return L('1Flow built-in data engine', 'Moteur de données 1Flow');
  if (source === 'ai') return st?.configured ? L(`AI answer (${st.provider}${st.model ? ' · ' + st.model : ''})`, `Réponse IA (${st.provider}${st.model ? ' · ' + st.model : ''})`) : L('AI answer', 'Réponse IA');
  return L('You', 'Vous');
}

function insightText(item, cur) {
  const p = { ...(item.params || {}) };
  if (p.currency) {
    if (p.amount !== undefined && p.amount !== null) p.amount = money(p.amount, p.currency || cur);
    if (p.value !== undefined && p.value !== null) p.value = money(p.value, p.currency || cur);
    if (p.overdue !== undefined && p.overdue !== null) p.overdue = money(p.overdue, p.currency || cur);
    if (p.topCategory !== undefined && p.category === undefined) p.category = p.topCategory;
  }
  if (Array.isArray(p.names)) p.names = p.names.join(', ');
  const out = t('insights', item.code, p);
  return out === item.code ? '' : out;
}

export default async function renderAssistant(el, ctx) {
  mount(el, spinner(L('Loading the assistant…', 'Chargement de l\'assistant…')));
  let status; let history = { messages: [] }; let insights = { items: [] };
  try {
    const res = await Promise.all([
      get('/api/biz/assistant/status'),
      get('/api/biz/assistant/history').catch(() => ({ messages: [] })),
      get('/api/biz/assistant/insights').catch(() => ({ items: [] }))
    ]);
    status = res[0]; history = res[1]; insights = res[2];
  } catch (err) {
    mount(el, html`<div class="card card-pad"><div class="alert tone-danger">${icon('alert', 18)}<div>${errMessage(err)}</div></div></div>`);
    return;
  }
  const cur = biz().currency;
  const aiMeta = state.meta?.ai || {};
  let messages = history.messages || [];
  let busy = false;

  const limitTxt = status.limit === null || status.limit === undefined ? '∞' : num(status.limit);

  mount(el, html`<div>
    ${pageHead(L('AI Assistant', 'Assistant IA'), L('Ask questions about your sales, stock, profit and customers. Answers use only your business data.', 'Posez des questions sur vos ventes, votre stock, votre bénéfice et vos clients. Les réponses utilisent uniquement les données de votre entreprise.'))}
    <div class="chat-wrap">
      <div class="card chat">
        <div class="chat-head">
          <span class="stat-ico">${icon('assistant', 17)}</span>
          <div class="grow"><div class="strong">${L('1Flow Assistant', 'Assistant 1Flow')}</div>
            <div class="muted tiny">${status.configured
              ? L(`Connected to ${status.provider}${status.model ? ' · ' + status.model : ''}`, `Connecté à ${status.provider}${status.model ? ' · ' + status.model : ''}`)
              : L('Built-in data engine (no external AI key needed)', 'Moteur de données intégré (aucune clé IA externe requise)')}</div></div>
          ${messages.length ? html`<button type="button" class="btn btn-ghost btn-sm" id="chat-clear">${icon('trash', 14)} ${L('Clear', 'Effacer')}</button>` : ''}
        </div>
        <div class="chat-stream" id="chat-stream"></div>
        <form class="chat-form" id="chat-form">
          <textarea class="textarea" id="chat-input" rows="1" maxlength="2000" placeholder="${L('Ask about your business… e.g. How much did I sell this week?', 'Posez une question sur votre entreprise… ex. Combien ai-je vendu cette semaine ?')}" aria-label="${L('Your question', 'Votre question')}" ${!status.enabled ? 'disabled' : ''}></textarea>
          <button type="submit" class="btn btn-primary" id="chat-send" ${!status.enabled ? 'disabled' : ''}>${icon('arrowRight', 17)}<span class="hide-mobile">${L('Send', 'Envoyer')}</span></button>
        </form>
      </div>

      <div class="detail-col">
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Assistant status', 'État de l\'assistant')}</div></div></div>
          <div class="card-body"><dl class="kv">
            <dt>${L('Answer engine', 'Moteur de réponse')}</dt><dd>${status.configured ? L('External AI configured', 'IA externe configurée') : L('Built-in (local)', 'Intégré (local)')}</dd>
            <dt>${L('Provider', 'Fournisseur')}</dt><dd>${aiMeta.provider || 'local'}${status.model ? ` · ${status.model}` : ''}</dd>
            <dt>${L('Messages this month', 'Messages ce mois')}</dt><dd>${num(status.used)} / ${limitTxt}</dd>
            <dt>${L('Enabled', 'Activé')}</dt><dd>${status.enabled ? html`<span class="badge tone-success">${L('Yes', 'Oui')}</span>` : html`<span class="badge tone-danger">${L('No', 'Non')}</span>`}</dd>
          </dl>
          ${!status.enabled && can('settings.manage') ? html`<div class="mt-2"><a class="btn btn-secondary btn-sm" href="/app/settings">${icon('settings', 14)} ${L('Enable in Settings', 'Activer dans Paramètres')}</a></div>` : ''}
          </div>
        </div>
        <div class="card">
          <div class="card-head bordered"><div><div class="card-title">${L('Business insights', 'Analyses de votre activité')}</div><div class="card-sub">${L('Computed from your stored data', 'Calculées à partir de vos données enregistrées')}</div></div></div>
          <div class="card-body">
            ${insights.items.length === 0
              ? html`<div class="muted small">${L('No insight available yet. Record sales, stock and expenses to get recommendations.', 'Aucune analyse disponible. Enregistrez ventes, stock et dépenses pour obtenir des recommandations.')}</div>`
              : html`<div class="insights">${insights.items.map((it) => {
                  const txt = insightText(it, cur);
                  if (!txt) return '';
                  const ico = it.severity === 'danger' ? 'alert' : it.severity === 'warning' ? 'bell' : it.severity === 'positive' ? 'check' : 'info';
                  return html`<div class="insight ${it.severity || 'info'}">${icon(ico, 17)}<div>${txt}</div></div>`;
                })}</div>`}
          </div>
        </div>
        <div class="card"><div class="card-body"><div class="alert tone-info" style="margin:0">${icon('info', 18)}<div>${L('The assistant only reads your business data. It never invents figures: when data is missing, it tells you what to record first. Answers are estimates for guidance, not certified accounting or forecasts.', 'L\'assistant lit uniquement les données de votre entreprise. Il n\'invente jamais de chiffres : si des données manquent, il indique quoi enregistrer d\'abord. Les réponses sont des estimations d\'aide, pas une comptabilité certifiée ni des prévisions garanties.')}</div></div></div></div>
      </div>
    </div>
  </div>`);

  const stream = el.querySelector('#chat-stream');
  const form = el.querySelector('#chat-form');
  const input = el.querySelector('#chat-input');

  function msgEl(m) {
    const d = document.createElement('div');
    d.className = `msg ${m.role === 'user' ? 'user' : 'assistant'}`;
    d.innerHTML = `<div class="msg-bubble">${esc(m.content)}</div><div class="msg-meta">${esc(m.role === 'user' ? L('You', 'Vous') : sourceLabel(m.source, status))}${m.created_at ? ` · ${esc(dateTime(m.created_at))}` : ''}</div>`;
    return d;
  }
  function scrollDown() { stream.scrollTop = stream.scrollHeight; }

  function drawStream() {
    stream.innerHTML = '';
    if (!status.enabled) {
      stream.innerHTML = html`<div class="chat-welcome"><div class="empty-ico">${icon('lock', 26)}</div><strong>${L('The assistant is turned off for this business.', 'L\'assistant est désactivé pour cette entreprise.')}</strong><span class="small">${can('settings.manage') ? L('Turn it on in Settings → AI assistant.', 'Activez-le dans Paramètres → Assistant IA.') : L('Ask the business owner to turn it on in Settings.', 'Demandez au propriétaire de l\'activer dans Paramètres.')}</span></div>`.s;
      return;
    }
    if (!messages.length) {
      stream.innerHTML = html`<div class="chat-welcome">
        <div class="empty-ico">${icon('assistant', 26)}</div>
        <strong>${L('Hello! I can explain your numbers and suggest actions.', 'Bonjour ! Je peux expliquer vos chiffres et suggérer des actions.')}</strong>
        <span class="small">${L('Try one of these questions:', 'Essayez l\'une de ces questions :')}</span>
        <div class="chat-suggest">${SUGGESTIONS.map((s, i) => html`<button type="button" data-suggest="${i}">${s()}</button>`)}</div>
      </div>`.s;
      stream.querySelectorAll('[data-suggest]').forEach((b) => b.addEventListener('click', () => {
        input.value = SUGGESTIONS[Number(b.getAttribute('data-suggest'))]();
        send();
      }));
      return;
    }
    messages.forEach((m) => stream.appendChild(msgEl(m)));
    scrollDown();
  }

  async function send() {
    if (busy) return;
    const text = input.value.trim();
    if (!text) return;
    if (!status.enabled) { toast(L('The assistant is turned off for this business.', 'L\'assistant est désactivé pour cette entreprise.'), 'error'); return; }
    busy = true;
    input.value = '';
    input.style.height = '';
    const userMsg = { role: 'user', content: text, source: 'user', created_at: new Date().toISOString() };
    messages.push(userMsg);
    if (messages.length === 1) stream.innerHTML = '';
    stream.appendChild(msgEl(userMsg));
    const pending = document.createElement('div');
    pending.className = 'msg assistant';
    pending.innerHTML = `<div class="msg-bubble"><span class="spinner"></span></div>`;
    stream.appendChild(pending);
    scrollDown();
    const btn = el.querySelector('#chat-send');
    btn.disabled = true;
    try {
      const res = await post('/api/biz/assistant/chat', { message: text, lang: state.lang });
      pending.remove();
      const reply = { role: 'assistant', content: res.reply, source: res.source, created_at: new Date().toISOString() };
      messages.push(reply);
      stream.appendChild(msgEl(reply));
      status.used = res.used; status.limit = res.limit;
      scrollDown();
    } catch (err) {
      pending.remove();
      const errMsg = errMessage(err);
      const errBubble = document.createElement('div');
      errBubble.className = 'msg assistant';
      errBubble.innerHTML = `<div class="msg-bubble" style="border-color:var(--danger)">${esc(errMsg)}</div>`;
      stream.appendChild(errBubble);
      scrollDown();
      if (err.code === 'AI_LIMIT' || err.code === 'AI_DISABLED') toast(errMsg, 'error');
    } finally {
      busy = false;
      btn.disabled = !status.enabled;
      input.focus();
    }
  }

  form.addEventListener('submit', (ev) => { ev.preventDefault(); send(); });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); }
  });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(130, input.scrollHeight) + 'px';
  });
  el.querySelector('#chat-clear')?.addEventListener('click', async () => {
    try {
      await del('/api/biz/assistant/history');
      messages = [];
      toast(L('Conversation cleared.', 'Conversation effacée.'));
      ctx.reload();
    } catch (err) { toast(errMessage(err), 'error'); }
  });

  drawStream();
  if (status.enabled && !('ontouchstart' in window)) input.focus();
  void raw;
}
