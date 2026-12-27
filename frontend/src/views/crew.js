import { api } from '../api.js';
import { animalSvg } from '../companion/animals.js';
import { grow } from '../lib/motion.js';
import { glideSeg } from '../lib/seg.js';
import { $, esc } from '../lib/util.js';
import { metres, state } from '../state.js';
import { attempt, busy, confirmDialog, toast, working } from '../ui/feedback.js';

let root;
let crew = null;
let board = 'week'; // 'week' | 'depth'
const asking = new Set(); // cheers and changes on their way, so a second click doesn't send them twice
let seen = null; // the overview the leaderboard was last loaded with
const CHEERS = { wave: ['👋', 'Wave'], anchor: ['⚓', 'Hold steady'], star: ['⭐', 'Nice work'], fire: ['🔥', "You're on fire"] };

export const crewView = {
  eyebrow: () => 'Crew',
  title: () => 'Leaderboard',
  sub: () => 'How far you and your friends have dropped anchor.',

  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="grid items-start gap-x-16 gap-y-12 min-[1100px]:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
        <section>
          <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div class="eyebrow">Ranked by metres dropped</div>
            <div class="seg" role="group" aria-label="Rank by">
              <button type="button" data-board="week">This week</button>
              <button type="button" data-board="depth">All time</button>
            </div>
          </div>
          <div class="lb-box" data-board-rows data-stagger><div class="empty">Loading your crew…</div></div>
        </section>
        <aside class="grid gap-12">
          <section data-cheers hidden></section>
          <section>
            <div class="eyebrow">Your crew code</div>
            <div class="mt-3 flex items-center gap-4">
              <span class="crew-code" data-code>····-····</span>
              <button class="btn btn-sm" data-copy disabled>Copy</button>
            </div>
            <p class="mt-3 mb-0 text-[14px] text-muted">Share it with friends so they can add you. Your crew sees your depth and goal count, never your habits.</p>
            <button class="linkish mt-4" style="color:var(--faint)" data-new-code disabled>Get a new code</button>
          </section>
          <section class="hair pt-10">
            <div class="eyebrow">Add a crewmate</div>
            <form class="mt-4 flex gap-2" novalidate data-add>
              <label for="crewCode" class="sr-only">Their crew code</label>
              <input class="input flex-1 uppercase tracking-[.12em]" id="crewCode" maxlength="20" placeholder="ABCD-2345" autocomplete="off" spellcheck="false">
              <button class="btn btn-primary" type="submit">Add</button>
            </form>
            <p class="err mt-2 mb-0" role="alert"></p>
          </section>
        </aside>
      </div>`;

    root.addEventListener('click', async (e) => {
      const retry = e.target.closest('[data-retry]');
      if (retry) return busy(retry, 'Trying again…') && load();
      const b = e.target.closest('[data-board]');
      if (b) {
        if (board === b.dataset.board) return;
        board = b.dataset.board;
        return draw({ animate: true });
      }
      if (e.target.closest('[data-copy]')) return copyCode();
      if (e.target.closest('[data-new-code]')) return newCode();
      const ch = e.target.closest('[data-cheer]');
      if (ch) return sendCheer(Number(ch.dataset.cheer), ch.dataset.kind);
      const rm = e.target.closest('[data-remove]');
      if (rm) return remove(Number(rm.dataset.remove));
    });
    $('[data-add]', root).addEventListener('submit', add);
    markBoard();
    load();
  },

  update() {
    // the leaderboard has its own data, but your own row should follow your logging
    if (root && crew && state.overview && state.overview !== seen) load();
  },
};

async function load() {
  const first = !crew;
  seen = state.overview;
  try {
    crew = await api.crew();
  } catch (err) {
    if (!first) return toast(err.message, 'danger');
    const box = root && $('[data-board-rows]', root);
    if (box) box.innerHTML = `<div class="empty"><h3>Your crew didn't load</h3><p>${esc(err.message)}</p><button type="button" class="btn btn-primary" data-retry>Try again</button></div>`;
    return;
  }
  draw({ animate: first });
}

function markBoard() {
  root.querySelectorAll('[data-board]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.board === board)));
  glideSeg($('.seg', root));
}

function draw({ animate = false } = {}) {
  if (!root || !crew) return;
  markBoard();
  $('[data-code]', root).textContent = crew.code;
  root.querySelectorAll('[data-copy], [data-new-code]').forEach((b) => (b.disabled = false));
  const rows = [...crew.members].sort((a, b) => b[board] - a[board] || b.depth - a.depth || a.username.localeCompare(b.username));
  const max = Math.max(1, ...rows.map((r) => r[board]));
  const solo = rows.length === 1;
  $('[data-board-rows]', root).innerHTML =
    rows
      .map((r, i, all) => {
        // equal scores share a rank (1, 2, 2, 4)
        const rank = all.findIndex((o) => o[board] === r[board]) + 1;
        const medal = !solo && rank <= 3 && r[board] > 0;
        return `<div class="lb-row${r.you ? ' you' : ''}">
          <span class="lb-rank${medal ? ` r${rank}` : ''}">${rank}</span>
          <span class="lb-av">${animalSvg(r.animal, 'calm')}</span>
          <div class="min-w-0">
            <div class="lb-name truncate text-[16px] font-bold tracking-[-0.01em]">${esc(r.username)} ${r.you ? '<span class="tag you">You</span>' : ''}</div>
            <div class="text-[12.5px] leading-snug text-faint">${r.goals ? `${r.goals} ${r.goals === 1 ? 'anchor' : 'anchors'} · deepest in the ${esc(r.zone)}` : 'No anchors yet'}${r.today ? ` · +${r.today} m today` : ''}</div>
            ${r.you ? '' : `<div class="cheers mt-1.5" role="group" aria-label="Cheer on ${esc(r.username)}">${Object.entries(CHEERS).map(([k, [icon, label]]) => `<button type="button" class="cheer-btn" data-cheer="${r.id}" data-kind="${k}" aria-pressed="${r.cheered === k}" title="${label}" aria-label="${label}, to ${esc(r.username)}">${icon}</button>`).join('')}</div>`}
          </div>
          <div class="bar" style="--c:${r.you ? 'var(--accent)' : 'var(--sea)'}"><i style="width:${(r[board] / max) * 100}%"></i></div>
          <span class="lb-m">${metres(r[board]).replace(' m', '')}<small> m</small></span>
          ${r.you ? '<span></span>' : `<button class="icon-btn" data-remove="${r.id}" aria-label="Remove ${esc(r.username)} from your crew" title="Remove from crew"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}
        </div>`;
      })
      .join('') +
    (solo
      ? `<div class="empty"><h3>It's just you on deck</h3><p>Send your crew code to a friend, or add theirs. Then you can see whose anchors are dropping fastest.</p></div>`
      : '');
  const got = crew.cheers ?? [];
  const box = $('[data-cheers]', root);
  box.hidden = !got.length;
  box.innerHTML = got.length
    ? `<div class="eyebrow">Cheers for you</div><ul class="m-0 mt-3 grid list-none gap-2 p-0">${got
        .map((c) => `<li class="text-[14px]"><span class="mr-2">${CHEERS[c.kind]?.[0] ?? '👋'}</span><b>${esc(c.from)}</b> <span class="text-muted">${esc(CHEERS[c.kind]?.[1] ?? 'cheered you on')}${c.day === state.overview?.today ? ', today' : ''}</span></li>`)
        .join('')}</ul>`
    : '';
  // the bars race out again whenever you switch between this week and all time
  if (animate) grow($('[data-board-rows]', root));
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(crew.code);
    toast('Crew code copied', 'ok');
    const btn = root?.querySelector('[data-copy]');
    if (btn) {
      btn.textContent = 'Copied ✓';
      setTimeout(() => (btn.textContent = 'Copy'), 2000);
    }
  } catch {
    toast(`Your code is ${crew.code}`);
  }
}

async function newCode() {
  const ok = await confirmDialog({
    title: 'Get a new crew code?',
    body: 'Your old code stops working, so anyone you shared it with will need the new one. Your current crew stays.',
    confirm: 'New code',
    danger: false,
  });
  if (!ok) return;
  if (asking.has('code')) return;
  asking.add('code');
  const note = working('Getting a new code…');
  try {
    crew = await api.newCrewCode();
    draw();
    note.done('New crew code ready');
  } catch (err) {
    note.fail(err.message);
  } finally {
    asking.delete('code');
  }
}

async function add(e) {
  e.preventDefault();
  const input = $('#crewCode', root);
  const err = $('[data-add] + .err', root);
  const code = input.value.trim();
  if (!code) return ((err.textContent = "Enter your friend's crew code."), input.focus());
  const free = busy($('[data-add] button', root), 'Adding…');
  if (!free) return;
  const res = await attempt(() => api.addCrewmate(code), { errorEl: err });
  free();
  if (!res) return input.focus();
  crew = res;
  input.value = '';
  draw();
  toast(`${res.added} joined your crew`, 'ok');
}

async function remove(id) {
  const who = crew.members.find((m) => m.id === id);
  if (!who) return;
  const ok = await confirmDialog({
    title: `Remove ${who.username}?`,
    body: "You'll both drop off each other's leaderboard. You can add each other again with a crew code.",
    confirm: 'Remove',
  });
  if (!ok) return;
  if (asking.has(`remove ${id}`)) return;
  asking.add(`remove ${id}`);
  const note = working(`Removing ${who.username}…`);
  try {
    crew = await api.removeCrewmate(id);
    draw();
    note.done(`Removed ${who.username} from your crew`);
  } catch (err) {
    note.fail(err.message);
  } finally {
    asking.delete(`remove ${id}`);
  }
}

async function sendCheer(id, kind) {
  const who = crew.members.find((m) => m.id === id);
  if (asking.has(`cheer ${id}`)) return;
  asking.add(`cheer ${id}`);
  const note = working(`Sending ${CHEERS[kind][0]}…`);
  try {
    crew = await api.cheer(id, kind);
    draw();
    note.done(`Sent ${CHEERS[kind][0]} to ${who?.username ?? 'your crewmate'}`);
  } catch (err) {
    note.fail(err.message);
  } finally {
    asking.delete(`cheer ${id}`);
  }
}
