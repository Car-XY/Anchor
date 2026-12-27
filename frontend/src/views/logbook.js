// the Logbook tab inside Journal: everything you've added, newest first, by month
import { api } from '../api.js';
import { $, esc, fmt } from '../lib/util.js';
import { state } from '../state.js';
import { added, KINDS, openEntry, tile, visible } from '../ui/logbook.js';

let root;
let entries = [];
let next = null;
let asked = 0; // so a slow answer to an old filter can't replace a newer one
let seen = null; // what the list was loaded for, so it reloads when something was added
const filter = { goal: '', habit: '', kind: '' };

export const logbook = {
  mount(el) {
    root = el;
    seen = null;
    entries = [];
    root.innerHTML = `
      <div class="j-filters" role="search" aria-label="Filter the logbook">
        <label class="sr-only" for="lbGoal">Goal</label><select class="input" id="lbGoal" data-f="goal"></select>
        <label class="sr-only" for="lbHabit">Habit</label><select class="input" id="lbHabit" data-f="habit"></select>
        <label class="sr-only" for="lbKind">Type</label><select class="input" id="lbKind" data-f="kind"><option value="">All types</option>${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v}s</option>`).join('')}</select>
      </div>
      <p class="sr-only" role="status" data-said></p>
      <div data-grid></div>
      <div class="mt-8" data-more-row hidden><button type="button" class="btn" data-more>Show older</button><p class="err" role="alert" data-more-err></p></div>`;
    root.addEventListener('change', (e) => {
      const f = e.target.dataset.f;
      if (!f) return;
      filter[f] = e.target.value;
      if (f === 'goal') filter.habit = '';
      logbook.update();
    });
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-entry]');
      if (t) return openEntry(visible(entries), Number(t.dataset.entry));
      if (e.target.closest('[data-more]')) load(next);
      if (e.target.closest('[data-retry]')) load();
    });
    addEventListener('anchor:logbook', render);
  },

  unmount() {
    removeEventListener('anchor:logbook', render);
    root = null;
    asked++;
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    const option = (v, label, on) => `<option value="${v}"${String(v) === on ? ' selected' : ''}>${esc(label)}</option>`;
    if (!ov.goals.some((g) => String(g.id) === filter.goal)) filter.goal = '';
    const habits = ov.habits.filter((h) => !filter.goal || String(h.goal_id) === filter.goal);
    if (!habits.some((h) => String(h.id) === filter.habit)) filter.habit = '';
    $('#lbGoal', root).innerHTML = option('', 'All goals', filter.goal) + ov.goals.map((g) => option(g.id, g.title, filter.goal)).join('');
    $('#lbHabit', root).innerHTML = option('', 'All habits', filter.habit) + habits.map((h) => option(h.id, h.title, filter.habit)).join('');
    $('#lbKind', root).value = filter.kind;
    $('.j-filters', root).hidden = !ov.logbook?.count;
    const key = JSON.stringify([filter, added(ov.logbook?.count)]);
    if (key !== seen) {
      seen = key;
      load();
    }
  },
};

async function load(before = null) {
  const mine = ++asked;
  const grid = $('[data-grid]', root);
  if (!entries.length) grid.innerHTML = '<p class="muted">Opening your logbook…</p>';
  const more = $('[data-more]', root);
  const moreErr = $('[data-more-err]', root);
  more.disabled = true;
  moreErr.textContent = '';
  try {
    const page = await api.entries({ ...filter, before });
    if (mine !== asked || !root) return;
    entries = before ? [...entries, ...page.entries] : page.entries;
    next = page.next;
    render();
    const n = visible(entries).length;
    $('[data-said]', root).textContent = `${n}${next ? ' or more' : ''} ${n === 1 ? 'entry' : 'entries'}`;
  } catch (err) {
    if (mine !== asked || !root) return;
    if (before) moreErr.textContent = err.message;
    else grid.innerHTML = `<p class="muted">${esc(err.message)}</p><button type="button" class="btn mt-3" data-retry>Try again</button>`;
  } finally {
    more.disabled = false;
  }
}

function render() {
  if (!root) return;
  const shown = visible(entries);
  const months = Map.groupBy ? Map.groupBy(shown, (e) => e.day.slice(0, 7)) : shown.reduce((m, e) => m.set(e.day.slice(0, 7), [...(m.get(e.day.slice(0, 7)) ?? []), e]), new Map());
  $('[data-grid]', root).innerHTML = shown.length
    ? [...months].map(([m, list]) => `<section class="lb-month"><h3 class="eyebrow">${fmt(`${m}-01`, { month: 'long', year: 'numeric' })}</h3><div class="lb-grid">${list.map(tile).join('')}</div></section>`).join('')
    : state.overview?.logbook?.count
      ? '<p class="muted">Nothing matches. Try other filters.</p>'
      : '<div class="empty" style="padding-top:0"><h3>Nothing in your logbook yet</h3><p>Hold a habit on Today, then add a photo, a video, a document or a few words about it. It all collects here to look back on, and only you can see it.</p></div>';
  $('[data-more-row]', root).hidden = !next;
}
