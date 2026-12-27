// a small chat window that opens when you click the companion, so you can talk to it
// from any page. it shares its history with the Debrief tab (same /api/companion/messages).
// when you reply to a floating tip, the tip goes along so the companion knows what you mean.
import { api } from '../api.js';
import { esc, renderMarkdown } from '../lib/util.js';
import { setState, state } from '../state.js';

const PROMPTS = ["How's my week going?", 'Help me plan tomorrow', 'Debrief my day'];
const SHOW_LAST = 40; // the mini window only needs the recent part of the conversation

const CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const EXPAND = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
const SEND = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';

export function createMiniChat({ onOpen = () => {}, onClose = () => {} } = {}) {
  const el = document.createElement('section');
  el.className = 'minichat';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'false');
  el.hidden = true;
  el.innerHTML = `
    <header class="mc-head">
      <div class="min-w-0">
        <div class="mc-name" data-name></div>
        <div class="eyebrow truncate" data-status></div>
      </div>
      <div class="flex flex-none">
        <a class="mc-full" href="#debrief" data-full title="Open the full debrief">${EXPAND}<span>Full debrief</span></a>
        <button type="button" class="icon-btn" data-close aria-label="Close chat">${CLOSE}</button>
      </div>
    </header>
    <div class="mc-body" data-scroll><div class="msgs" data-msgs></div></div>
    <div class="mc-prompts" data-prompts>${PROMPTS.map((p) => `<button type="button" class="prompt-chip">${esc(p)}</button>`).join('')}</div>
    <form class="mc-form" novalidate>
      <label class="sr-only" for="mcSay">Message</label>
      <textarea id="mcSay" class="input" rows="1" placeholder="Message"></textarea>
      <button class="mc-send" type="submit" aria-label="Send">${SEND}</button>
    </form>
    <p class="err mc-err" role="alert"></p>`;
  document.body.append(el);

  const input = el.querySelector('textarea');
  const sendBtn = el.querySelector('.mc-send');
  const errEl = el.querySelector('.mc-err');
  let messages = [];
  let loaded = false;
  let sending = false;
  let tip = ''; // a floating tip you're replying to, shown at the bottom until you answer it
  let open = false;

  const who = () => state.user?.companion.name ?? 'Your companion';
  const configured = () => !!state.companion?.configured;

  function bubble(m) {
    const cls = m.tip ? 'msg assistant tip' : `msg ${m.role}`;
    const body = m.role === 'user' ? `<p>${esc(m.content).replace(/\n/g, '<br>')}</p>` : renderMarkdown(m.content);
    return `<div class="${cls}">${m.tip ? '<span class="eyebrow">Tip</span>' : ''}${body}</div>`;
  }

  function draw({ typing = false } = {}) {
    el.setAttribute('aria-label', `Chat with ${who()}`);
    el.querySelector('[data-name]').textContent = who();
    el.querySelector('[data-status]').textContent = configured() ? 'Your companion' : state.user?.demo ? 'Chat is off in the demo' : 'Chat not set up';
    const shown = messages.slice(-SHOW_LAST);
    let html = '';
    if (!shown.length && configured()) {
      html += `<div class="msg assistant"><p>Hi, I'm ${esc(who())}. I can see your goals, habits and journal. Ask me anything, or tell me how today went.</p></div>`;
    }
    html += shown.map(bubble).join('');
    if (tip) html += bubble({ role: 'assistant', content: tip, tip: true });
    if (!configured()) {
      html += state.user?.demo
        ? '<div class="mc-note">I can only chat in your own account. Here I still share tips while I swim around.</div>'
        : `<div class="mc-note">Hi, I'm ${esc(who())}. Chatting with me isn't switched on for this Anchor yet, but I'll keep sharing tips from your goals and habits while I swim around.</div>`;
    }
    if (typing) html += '<div class="msg assistant typing" aria-label="Typing"><span></span><span></span><span></span></div>';
    el.querySelector('[data-msgs]').innerHTML = html;
    el.querySelector('[data-prompts]').hidden = !configured() || messages.length > 0 || !!tip || sending;
    input.disabled = !configured();
    input.placeholder = configured() ? `Message ${who()}` : state.user?.demo ? 'Off in the demo' : 'Not connected yet';
    sendBtn.disabled = !configured() || sending;
    el.querySelectorAll('.prompt-chip').forEach((b) => (b.disabled = sending));
    const sc = el.querySelector('[data-scroll]');
    sc.scrollTop = sc.scrollHeight;
  }

  async function load() {
    try {
      const res = await api.messages();
      messages = res.messages;
      loaded = true;
      if (res.configured !== state.companion?.configured) setState({ companion: { ...state.companion, configured: res.configured } });
    } catch (err) {
      errEl.textContent = err.message;
    }
    if (open) draw();
  }

  async function send(raw) {
    const content = raw.trim();
    if (!content || sending || !configured()) return;
    errEl.textContent = '';
    sending = true;
    const replyingTo = tip;
    const pending = { role: 'user', content };
    // show the tip as part of the conversation straight away, it's saved with the reply
    if (replyingTo) messages = [...messages, { role: 'assistant', content: replyingTo }];
    tip = '';
    messages = [...messages, pending];
    input.value = '';
    fit();
    draw({ typing: true });
    try {
      const res = await api.sendMessage(content, replyingTo || undefined);
      messages = messages.filter((m) => m !== pending && !(replyingTo && m.content === replyingTo && !m.id));
      messages = [...messages, ...res.messages];
    } catch (err) {
      messages = messages.filter((m) => m !== pending && !(replyingTo && m.content === replyingTo && !m.id));
      tip = replyingTo;
      input.value = content;
      errEl.textContent = err.message;
    } finally {
      sending = false;
      draw();
      input.focus();
    }
  }

  function fit() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight + 2, 120)}px`; // + the border, or a scrollbar shows
  }

  el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    send(input.value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(input.value);
    }
  });
  input.addEventListener('input', fit);
  el.querySelector('[data-prompts]').addEventListener('click', (e) => {
    const chip = e.target.closest('.prompt-chip');
    if (chip) send(chip.textContent);
  });
  el.querySelector('[data-close]').addEventListener('click', () => api_.close());
  el.querySelector('[data-full]').addEventListener('click', () => api_.close());
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      api_.close();
    }
  });

  const api_ = {
    el,
    isOpen: () => open,
    /** replyTo: a tip to show at the bottom, ready to answer */
    open({ replyTo = '' } = {}) {
      if (replyTo) tip = replyTo;
      const wasOpen = open;
      open = true;
      el.hidden = false;
      errEl.textContent = '';
      draw();
      load(); // always refresh, the Debrief tab may have added to the conversation
      if (!wasOpen) onOpen();
      requestAnimationFrame(() => (configured() ? input : el.querySelector('[data-close]')).focus());
    },
    close({ silent = false } = {}) {
      if (!open) return;
      open = false;
      el.hidden = true;
      tip = '';
      if (!silent) onClose();
    },
    toggle(opts) {
      return open ? api_.close() : api_.open(opts);
    },
    rect: () => el.getBoundingClientRect(),
    reset() {
      messages = [];
      loaded = false;
      tip = '';
      api_.close({ silent: true });
    },
    get loaded() {
      return loaded;
    },
  };
  return api_;
}
