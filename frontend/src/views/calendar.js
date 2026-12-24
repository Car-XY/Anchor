// calendar: a month grid of everything you've done and everything coming up.
// past days are tinted by how much you held, with a dot per goal and a diamond for journal entries.
// future days show what's scheduled. click (or arrow-key to) any day to open it on the side:
// tick habits for past days, read that day's journal, or write a quick entry for it.
import '../styles/calendar.css';
import { api } from '../api.js';
import { anchorSvg } from '../anchors/anchors.js';
import { $, $$, addDays, esc, fmt, inRange, isDue, iso, parse, pct, plural, prefersReducedMotion } from '../lib/util.js';
import { setState, state } from '../state.js';
import { toast } from '../ui/feedback.js';

const HISTORY_DAYS = 400; // the overview only carries about this many days of logs
const EASE = 'cubic-bezier(.22, 1, .36, 1)';

let root;
let month = null; // 'YYYY-MM-01' of the month on screen
let selected = null; // 'YYYY-MM-DD'
let lastMonth = null;

const monthOf = (d) => `${d.slice(0, 7)}-01`;
const addMonths = (m, n) => {
  const d = parse(m);
  return iso(new Date(d.getFullYear(), d.getMonth() + n, 1));
};

// first day of the week from the browser's locale (Sunday in Canada and the US, Monday in most of Europe)
const WEEK_START = (() => {
  try {
    const loc = new Intl.Locale(navigator.language);
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    return (info?.firstDay ?? 7) % 7;
  } catch {
    return 0;
  }
})();

const ICON = {
  prev: '<path d="M14.5 6 8.5 12l6 6"/>',
  next: '<path d="M9.5 6l6 6-6 6"/>',
  check: '<path d="M6 12.5l4 4 8-9"/>',
  flag: '<path d="M6 20.5V4.5M6 5h10l-2 3.5 2 3.5H6"/>',
};
const svg = (p, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

// everything about one day, worked out from the overview
function dayInfo(ov, d) {
  const today = ov.today;
  const known = d > addDays(today, -HISTORY_DAYS);
  // scheduled habits, plus any held on one of their rest days
  const habits = ov.habits.filter((h) => isDue(h, d) || (inRange(h, d) && h.done.includes(d)));
  const held = habits.filter((h) => h.done.includes(d));
  const refs = ov.reflections.filter((r) => r.date === d);
  const ending = ov.habits.filter((h) => h.end === d);
  const starting = ov.habits.filter((h) => h.start === d);
  const when = d < today ? 'past' : d === today ? 'today' : 'future';
  return { d, when, known, habits, held, refs, ending, starting, rate: habits.length && known ? held.length / habits.length : null };
}

function groups(ov, habits) {
  const out = ov.goals.map((g) => ({ goal: g, habits: habits.filter((h) => h.goal_id === g.id) })).filter((x) => x.habits.length);
  const loose = habits.filter((h) => !ov.goals.some((g) => g.id === h.goal_id));
  if (loose.length) out.push({ goal: null, habits: loose });
  return out;
}

function bounds(ov) {
  const firsts = [...ov.habits.map((h) => h.start), ...ov.reflections.map((r) => r.date), ov.today].sort();
  let min = monthOf(firsts[0]);
  const floor = monthOf(addDays(ov.today, -HISTORY_DAYS));
  if (min < floor) min = floor;
  return { min, max: addMonths(monthOf(ov.today), 12) };
}

export const calendar = {
  eyebrow: () => 'Calendar',
  title: () => (month ? parse(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'Calendar'),
  sub: () => 'Every day you have logged and everything coming up. Pick a day to see it in full.',

  mount(el) {
    root = el;
    const ov = state.overview;
    selected ??= ov?.today ?? iso(new Date());
    month = monthOf(selected);
    lastMonth = null;
    const heads = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(2023, 0, 1 + ((WEEK_START + i) % 7)); // 1 Jan 2023 was a Sunday
      return `<div>${day.toLocaleDateString(undefined, { weekday: 'short' })}</div>`;
    }).join('');
    root.innerHTML = `
      <div class="cal-wrap">
        <section class="cal-main">
          <div class="cal-bar">
            <div class="cal-nav">
              <button class="icon-btn" data-step="-1" aria-label="Previous month">${svg(ICON.prev)}</button>
              <button class="btn btn-sm" data-today>Today</button>
              <button class="icon-btn" data-step="1" aria-label="Next month">${svg(ICON.next)}</button>
            </div>
            <div class="cal-sum eyebrow" data-sum></div>
          </div>
          <div class="cal-heads" aria-hidden="true">${heads}</div>
          <div class="cal-grid" role="grid" aria-label="Month" data-grid></div>
          <div class="cal-key eyebrow">
            <span><i class="k-tint"></i>Shade shows how much you held</span>
            <span><i class="k-dot"></i>Goal fully held</span>
            <span><i class="k-dot part"></i>Partly held</span>
            <span><i class="k-ref"></i>Journal</span>
            <span><i class="k-dot plan"></i>Coming up</span>
            <span class="inline-flex items-center gap-1.5">${svg(ICON.flag, 12)}A habit's last day</span>
          </div>
        </section>
        <aside class="cal-day" data-day aria-live="polite"></aside>
      </div>`;

    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    $('[data-grid]', root).addEventListener('keydown', onKey);
  },

  unmount() {
    root = null;
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    renderMonth(ov);
    renderDay(ov);
  },
};

function renderMonth(ov) {
  const first = parse(month);
  const lead = (first.getDay() - WEEK_START + 7) % 7;
  const start = addDays(month, -lead);
  const next = addMonths(month, 1);
  const weeks = Math.ceil((lead + (parse(addDays(next, -1)).getDate())) / 7);
  const { min, max } = bounds(ov);

  let o = '';
  let heldN = 0;
  let dueN = 0;
  let refN = 0;
  for (let w = 0; w < weeks; w++) {
    o += '<div class="cal-row" role="row">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i);
      const inMonth = d >= month && d < next;
      const info = dayInfo(ov, d);
      if (inMonth && info.when !== 'future' && info.known) {
        heldN += info.held.length;
        dueN += info.habits.length;
      }
      if (inMonth) refN += info.refs.length;
      o += cell(ov, info, inMonth);
    }
    o += '</div>';
  }

  const grid = $('[data-grid]', root);
  grid.innerHTML = o;
  grid.style.setProperty('--weeks', weeks);

  const metres = heldN * (ov.summary.metres_per_hold ?? 10);
  const past = month <= monthOf(ov.today);
  $('[data-sum]', root).innerHTML = past
    ? `<span><b>${dueN ? pct(heldN / dueN) : '-'}</b> held this month</span><span><b class="gold">+${metres.toLocaleString()} m</b></span><span><b>${refN}</b> ${refN === 1 ? 'entry' : 'entries'}</span>`
    : `<span>${plural(ov.habits.filter((h) => inRange(h, month) || inRange(h, addDays(next, -1)) || (h.start >= month && h.start < next)).length, 'habit')} planned this month</span>`;

  $('[data-step="-1"]', root).disabled = month <= min;
  $('[data-step="1"]', root).disabled = month >= max;
  $('[data-today]', root).disabled = selected === ov.today && month === monthOf(ov.today);

  if (lastMonth && lastMonth !== month && !prefersReducedMotion()) {
    const dir = month > lastMonth ? 1 : -1;
    grid.animate([{ opacity: 0, transform: `translateX(${dir * 22}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  } else if (!lastMonth && !prefersReducedMotion()) {
    $$('.cal-cell', grid).forEach((el, i) =>
      el.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)' }, { opacity: 1, transform: 'none' }], {
        duration: 520,
        delay: 60 + (Math.floor(i / 7) + (i % 7)) * 22,
        easing: EASE,
        fill: 'backwards',
      }),
    );
  }
  lastMonth = month;
}

function cell(ov, info, inMonth) {
  const { d, when, rate, refs } = info;
  const cls = ['cal-cell', when];
  if (!inMonth) cls.push('out');
  if (d === selected) cls.push('sel');
  if (rate === 1) cls.push('full');

  const dots = groups(ov, info.habits)
    .map(({ goal, habits }) => {
      const c = goal?.color ?? 'var(--sea)';
      if (when === 'future' || !info.known) return `<i class="dot plan" style="--c:${c}"></i>`;
      const n = habits.filter((h) => h.done.includes(d)).length;
      const kind = n === habits.length ? 'held' : n ? 'part' : 'miss';
      return `<i class="dot ${kind}" style="--c:${c}"></i>`;
    })
    .join('');
  const flags = info.ending.length && when === 'future' ? `<span class="flag" title="${esc(info.ending.map((h) => h.title).join(', '))} ends">${svg(ICON.flag, 12)}</span>` : '';
  const date = parse(d);
  const label = [
    date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
    rate != null && when !== 'future' ? `${info.held.length} of ${info.habits.length} held` : '',
    when === 'future' && info.habits.length ? plural(info.habits.length, 'habit') + ' planned' : '',
    refs.length ? plural(refs.length, 'journal entry').replace('entrys', 'entries') : '',
  ]
    .filter(Boolean)
    .join(', ');
  const tint = rate && when !== 'future' ? Math.round(6 + rate * 26) : 0; // nothing held, no shade

  return `<button type="button" role="gridcell" class="${cls.join(' ')}" data-d="${d}" style="--tint:${tint}%" tabindex="${d === selected ? 0 : -1}" aria-selected="${d === selected}" aria-label="${esc(label)}">
    <span class="n num">${date.getDate()}</span>
    ${refs.length ? '<span class="ref" aria-hidden="true"></span>' : ''}${flags}
    ${rate != null && when !== 'future' ? `<span class="rate num">${Math.round(rate * 100)}%</span>` : ''}
    <span class="dots" aria-hidden="true">${dots}</span>
  </button>`;
}

function renderDay(ov) {
  const el = $('[data-day]', root);
  const info = dayInfo(ov, selected);
  const date = parse(selected);
  const { when } = info;
  const rel =
    when === 'today' ? 'Today' : selected === addDays(ov.today, -1) ? 'Yesterday' : selected === addDays(ov.today, 1) ? 'Tomorrow' : date.toLocaleDateString(undefined, { weekday: 'long' });

  let status;
  if (!info.habits.length) status = when === 'future' ? 'Nothing scheduled yet.' : 'No habits were due.';
  else if (when === 'future') status = `${plural(info.habits.length, 'habit')} coming up.`;
  else if (!info.known) status = `${plural(info.habits.length, 'habit')} due. Logs this old aren't kept here.`;
  else status = `Held ${info.held.length} of ${info.habits.length}${info.held.length ? ` · <span class="gold">+${info.held.length * (ov.summary.metres_per_hold ?? 10)} m</span>` : ''}`;

  const canTick = when !== 'future' && info.known;
  const habitRows = groups(ov, info.habits)
    .map(({ goal, habits }) => {
      const head = goal
        ? `<div class="cal-goal">${anchorSvg(goal.style, goal.color, { size: 18, shadow: false })}<span>${esc(goal.title)}</span></div>`
        : '<div class="cal-goal"><span>Other habits</span></div>';
      const rows = habits
        .map((h) => {
          const done = h.done.includes(selected);
          const note = h.end === selected ? '<em>Last day</em>' : h.start === selected ? '<em>First day</em>' : '';
          if (!canTick)
            return `<li class="cal-habit plan" style="--c:${h.color}"><span class="tick"></span><span class="t">${esc(h.title)}</span>${note}</li>`;
          return `<li class="cal-habit${done ? ' done' : ''}" style="--c:${h.color}">
            <button type="button" class="tick" data-h="${h.id}" aria-pressed="${done}" aria-label="${esc(h.title)}: ${done ? 'held, click to clear' : 'mark as held'}">${svg(ICON.check, 14)}</button>
            <span class="t">${esc(h.title)}</span>${note}</li>`;
        })
        .join('');
      return `<div class="cal-group">${head}<ul>${rows}</ul></div>`;
    })
    .join('');

  const refs = info.refs
    .map(
      (r) => `<article class="cal-ref">
        ${r.title ? `<h4>${esc(r.title)}</h4>` : ''}
        <p>${esc(r.content)}</p>
      </article>`,
    )
    .join('');

  const ends = when === 'future' && info.ending.length ? `<p class="cal-note">${svg(ICON.flag, 13)} Last day for ${info.ending.map((h) => `<b>${esc(h.title)}</b>`).join(', ')}</p>` : '';
  const starts = info.starting.length && when === 'future' ? `<p class="cal-note">Starting: ${info.starting.map((h) => `<b>${esc(h.title)}</b>`).join(', ')}</p>` : '';

  const write =
    when === 'future'
      ? ''
      : `<details class="cal-write">
          <summary class="linkish">${info.refs.length ? 'Add another entry' : 'Write about this day'}</summary>
          <form data-write class="mt-3">
            <input class="input" name="title" maxlength="160" placeholder="Title (optional)">
            <textarea class="input mt-2" name="content" rows="4" placeholder="How did it go?" required></textarea>
            <div class="mt-3 flex items-center gap-3"><button class="btn btn-primary btn-sm">Save to journal</button><span class="err text-danger text-[13px]"></span></div>
          </form>
        </details>`;

  const openNow = el.querySelector('.cal-write')?.open && el.dataset.for === selected;
  el.dataset.for = selected;
  el.innerHTML = `
    <div class="cal-day-in">
      <div class="eyebrow">${esc(rel)}${when === 'past' ? ' · logbook' : when === 'future' ? ' · coming up' : ''}</div>
      <h2 class="cal-date">${date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}<span>${date.getFullYear() !== parse(ov.today).getFullYear() ? ` ${date.getFullYear()}` : ''}</span></h2>
      <p class="cal-status">${status}</p>
      ${info.rate != null && when !== 'future' ? `<div class="bar mt-3"><i style="width:${Math.round(info.rate * 100)}%"></i></div>` : ''}
      ${starts}${ends}
      ${habitRows ? `<div class="cal-sec"><div class="eyebrow mb-2">Habits</div>${habitRows}</div>` : ''}
      ${refs ? `<div class="cal-sec"><div class="mb-2 flex items-baseline justify-between"><span class="eyebrow">Journal</span><a class="textlink text-[13px]" href="#journal">Open journal</a></div>${refs}</div>` : ''}
      ${write ? `<div class="cal-sec">${write}</div>` : ''}
    </div>`;
  if (openNow) el.querySelector('.cal-write').open = true;
}

function select(d, { focus = false } = {}) {
  const ov = state.overview;
  const { min, max } = bounds(ov);
  const m = monthOf(d);
  if (m < min || m > max) return;
  const changedDay = d !== selected;
  selected = d;
  month = m;
  setState({}); // re-renders this view and lets the header pick up the new month title
  if (focus) $(`.cal-cell[data-d="${d}"]`, root)?.focus();
  if (changedDay && !prefersReducedMotion()) {
    $('.cal-day-in', root)?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE });
  }
  // on narrow screens the day panel sits under the grid, so bring it into view
  if (!focus && changedDay && innerWidth < 1100) $('[data-day]', root)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
}

async function onClick(e) {
  const day = e.target.closest('.cal-cell');
  if (day) return select(day.dataset.d);
  const step = e.target.closest('[data-step]');
  if (step) {
    const m = addMonths(month, Number(step.dataset.step));
    const ov = state.overview;
    // keep the same day of the month where possible, but land on today if it's in that month
    const want = monthOf(ov.today) === m ? ov.today : `${m.slice(0, 8)}${String(Math.min(parse(selected).getDate(), new Date(parse(m).getFullYear(), parse(m).getMonth() + 1, 0).getDate())).padStart(2, '0')}`;
    return select(want);
  }
  if (e.target.closest('[data-today]')) return select(state.overview.today);
  // the name toggles too, not just the 18px circle
  const tick = e.target.closest('.tick[data-h]') ?? e.target.closest('.cal-habit:not(.plan)')?.querySelector('.tick[data-h]');
  if (tick) return toggle(Number(tick.dataset.h));
}

async function toggle(id) {
  const h = state.overview.habits.find((x) => x.id === id);
  if (!h) return;
  const on = !h.done.includes(selected);
  const day = selected;
  try {
    const ov = await api.setLog(id, day, on);
    setState({ overview: ov, justLogged: on ? `${id}|${day}` : null });
    toast(on ? `Logged "${h.title}" for ${fmt(day)}` : `Cleared "${h.title}" for ${fmt(day)}`, on ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        async run() {
          try {
            setState({ overview: await api.setLog(id, day, !on), justLogged: null });
          } catch (err) {
            toast(err.message, 'danger');
          }
        },
      },
    });
  } catch (err) {
    toast(err.message, 'danger');
  }
}

async function onSubmit(e) {
  const form = e.target.closest('[data-write]');
  if (!form) return;
  e.preventDefault();
  const err = $('.err', form);
  const data = { title: form.title.value.trim(), date: selected, content: form.content.value.trim() };
  if (!data.content) return ((err.textContent = 'Write a few words about how it went.'), form.content.focus());
  const btn = $('button', form);
  btn.disabled = true;
  try {
    const ov = await api.createReflection(data);
    $('.cal-write', root).open = false;
    setState({ overview: ov });
    toast(`Entry saved for ${fmt(selected)}`, 'ok');
  } catch (ex) {
    err.textContent = ex.message;
    btn.disabled = false;
  }
}

function onKey(e) {
  const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  let d = null;
  if (moves[e.key]) d = addDays(selected, moves[e.key]);
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    // same day next/previous month, clamped to that month's length
    const m = addMonths(month, e.key === 'PageUp' ? -1 : 1);
    const last = new Date(parse(m).getFullYear(), parse(m).getMonth() + 1, 0).getDate();
    d = `${m.slice(0, 8)}${String(Math.min(parse(selected).getDate(), last)).padStart(2, '0')}`;
  } else if (e.key === 'Home') d = addDays(selected, -((parse(selected).getDay() - WEEK_START + 7) % 7));
  else if (e.key === 'End') d = addDays(selected, 6 - ((parse(selected).getDay() - WEEK_START + 7) % 7));
  if (!d) return;
  e.preventDefault();
  select(d, { focus: true });
}
