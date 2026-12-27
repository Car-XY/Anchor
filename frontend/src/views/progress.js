import { api } from '../api.js';
import { anchorSvg, orbit } from '../anchors/anchors.js';
import { $, addDays, esc, fmt, fmtDate, inRange, isDue, parse, pct, plural } from '../lib/util.js';
import { liveGoals, metres, setState, state } from '../state.js';
import { milesOf, tierFor, wearOf } from '../lib/progression.js';
import { shipSvg } from '../scene/ships.js';
import { saveTick, tickAttrs, toast, undo } from '../ui/feedback.js';
import { announceVoyage } from '../ui/voyage.js';

const CHALLENGER = 10935;
const TOP = 84; // where the surface is in the deep chart
const BAND = 112; // each ocean zone gets the same height, whatever its real size
const BAND_COLOURS = ['#6f9cb0', '#4c7891', '#335a73', '#223f56', '#14273a'];

let root;
let scrolled = false;
const RECENT = 120; // days in the logbook to begin with. a whole year of many habits takes seconds on a phone
let wholeYear = false;

export const progress = {
  eyebrow: () => 'Progress',
  title: () => (state.overview ? `${metres(state.overview.summary.depth)} down` : 'Progress'),
  sub: () => 'How deep each anchor has gone, and every day so far. Every habit you hold drops its anchor 10 m.',

  mount(el) {
    root = el;
    scrolled = false;
    wholeYear = false;
    root.innerHTML = `
      <div data-deep></div>
      <div class="stat-strip mt-12" data-stats data-stagger></div>
      <section class="mt-16" data-insights></section>
      <section class="mt-16" data-shelf></section>
      <section class="mt-16">
        <div class="eyebrow mb-1">Anchors</div>
        <div class="grid gap-x-12 min-[1100px]:grid-cols-2" data-goals data-stagger></div>
      </section>
      <section class="mt-16">
        <div class="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div><div class="eyebrow mb-2">Day by day</div><h2 class="title-md">Every day, every habit</h2></div>
          <div class="flex flex-wrap items-center gap-5 eyebrow">
            <span class="inline-flex items-center gap-2"><i class="inline-block size-[10px] rounded-full bg-sea"></i>Held</span>
            <span class="inline-flex items-center gap-2"><i class="inline-block size-[10px] rounded-full border-2 border-sea opacity-50"></i>Missed</span>
            <span class="inline-flex items-center gap-2"><i class="inline-block size-[5px] rounded-full bg-line-2" style="background:var(--line-2)"></i>Rest day</span>
            <span class="inline-flex items-center gap-2"><i class="inline-block size-[8px] rotate-45 rounded-[2px] bg-accent"></i>Journal</span>
            <span>Click or press Enter on a past day to correct it</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm mb-4" data-earlier hidden>Show the whole year</button>
        <div class="overflow-x-auto" data-scroll></div>
      </section>`;
    $('[data-scroll]', root).addEventListener('click', onLogClick);
    $('[data-earlier]', root).addEventListener('click', () => {
      wholeYear = true;
      const sc = $('[data-scroll]', root);
      const fromEnd = sc.scrollWidth - sc.scrollLeft;
      renderLog(state.overview);
      sc.scrollLeft = sc.scrollWidth - fromEnd; // the same days stay on screen
      sc.querySelector('.c.can[tabindex="0"]')?.focus({ preventScroll: true });
    });
    root.addEventListener('click', (e) => {
      const col = e.target.closest('[data-open-goal]');
      if (!col) return;
      setState({ goalId: Number(col.dataset.openGoal) });
      location.hash = '#today';
    });
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    renderStats(ov);
    renderDeep(ov);
    renderGoals(ov);
    renderInsights(ov);
    renderShelf(ov);
    renderLog(ov);
  },
};

function yFor(depth, zones) {
  const d = Math.min(depth, CHALLENGER);
  let i = zones.length - 1;
  while (i > 0 && d < zones[i].from) i--;
  const from = zones[i].from;
  const to = i + 1 < zones.length ? zones[i + 1].from : CHALLENGER;
  return TOP + i * BAND + ((d - from) / (to - from)) * BAND;
}

function renderStats(ov) {
  const s = ov.summary;
  $('[data-stats]', root).innerHTML = `
    <div><div class="big-num">${Number(s.depth).toLocaleString()}<small>m</small></div><div class="eyebrow">Total depth</div><em>Every anchor added together</em></div>
    <div><div class="big-num">${s.deepest ? Number(s.deepest.depth).toLocaleString() : 0}<small>m</small></div><div class="eyebrow">Deepest anchor</div><em>${s.deepest ? esc(s.deepest.title) : 'Hold a habit to start'}</em></div>
    <div><div class="big-num">${Number(s.week).toLocaleString()}<small>m</small></div><div class="eyebrow">Last 7 days</div><em>${pct(s.hold_rate_7)} of due habits held</em></div>
    <div><div class="big-num">${s.days_aboard}</div><div class="eyebrow">Days aboard</div><em>${s.reflections_30} journal ${s.reflections_30 === 1 ? 'entry' : 'entries'} this month</em></div>`;
}

function renderDeep(ov) {
  const zones = ov.zones;
  const height = TOP + zones.length * BAND + 10;
  const stops = BAND_COLOURS.map((c, i) => `${c} ${((TOP + i * BAND) / height) * 100}%, ${c} ${((TOP + (i + 1) * BAND) / height) * 100}%`).join(', ');
  const bg = `linear-gradient(180deg, #d5e2e6 0, #e6eeee ${((TOP - 2) / height) * 100}%, ${stops})`;
  const axis = zones
    .map((z, i) => {
      const to = i + 1 < zones.length ? zones[i + 1].from : null;
      return `<div style="top:${TOP + i * BAND}px;height:${BAND}px"><b>${esc(z.name)}</b><span>${z.from.toLocaleString()}${to ? `–${to.toLocaleString()}` : '+'} m</span></div>`;
    })
    .join('');
  const live = liveGoals();
  const cols = live.length
    ? live
        .map((g) => {
          const y = yFor(g.depth, zones);
          return `<button class="deep-col" style="height:${height}px" data-open-goal="${g.id}" title="${esc(g.title)}: ${metres(g.depth)}. Open on Today">
            <span class="boat">${shipSvg(g.color, { style: g.style, tier: tierFor(milesOf(g)), wear: wearOf(g), uid: `prog${g.id}`, width: 96 })}</span>
            <span class="name">${esc(g.title)}</span>
            <span class="chainline" style="top:${TOP - 4}px;height:${Math.max(0, y - TOP + 4)}px"></span>
            <span class="drop" style="--c:${g.color};top:${y - 6}px">${anchorSvg(g.style, g.color, { size: 38, shadow: false })}<span class="lbl num">${g.depth ? metres(g.depth) : 'At the surface'}</span></span>
          </button>`;
        })
        .join('')
    : `<div class="grid flex-1 place-items-center px-6 text-center text-white/90" style="height:${height}px"><p class="max-w-[36ch]">Set a goal and hold a habit to see your first anchor sink.</p></div>`;
  const across = $('.deep-cols', root)?.scrollLeft ?? 0;
  $('[data-deep]', root).innerHTML = `
    <div class="deep" style="background:${bg}">
      <div class="deep-axis" style="height:${height}px"><div style="top:0;height:${TOP}px;color:#0e2a3f"><b>Surface</b><span>0 m</span></div>${axis}</div>
      <div class="deep-cols">${cols}</div>
    </div>`;
  $('.deep-cols', root).scrollLeft = across;
}

function renderGoals(ov) {
  $('[data-goals]', root).innerHTML = liveGoals()
    .map((g) => {
      const z = g.zone;
      return `<article class="goal-prog" style="--c:${g.color}">
        ${orbit(g, { size: 72, frac: z.progress, width: 5 })}
        <div class="min-w-0">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 class="text-[19px]">${esc(g.title)}</h3>
            <span class="eyebrow whitespace-nowrap"><span class="gold">${metres(g.depth)}</span> · ${esc(z.name)}</span>
          </div>
          <div class="bar mt-3"><i style="width:${Math.round(z.progress * 100)}%"></i></div>
          <div class="eyebrow mt-2">${z.next ? `${metres(z.to_next)} to the ${esc(z.next)}` : 'Deepest point reached'}</div>
          <div class="trio">
            <div title="Days in a row that every habit under this goal was held. One missed habit resets it, so it can be low while the hold rate is high."><b>${g.streak}</b><span class="eyebrow" data-tip>${g.streak === 1 ? 'day' : 'days'} fully held</span></div>
            <div title="Share of scheduled habit-days held over the last 30 days."><b>${pct(g.rate30)}</b><span class="eyebrow" data-tip>held, 30 days</span></div>
            <div title="Metres this anchor dropped in the last 7 days (10 m per habit held)."><b>${g.week} m</b><span class="eyebrow" data-tip>7 days</span></div>
          </div>
        </div>
      </article>`;
    })
    .join('');
}

function renderLog(ov) {
  const today = ov.today;
  const starts = [...ov.habits.map((h) => h.start), ...ov.reflections.map((r) => r.date), addDays(today, -13)].sort();
  const ends = ov.habits.map((h) => h.end).filter(Boolean).sort();
  let first = starts[0];
  let last = addDays(today, 4);
  if (ends.length && ends.at(-1) > last) last = ends.at(-1);
  if (last > addDays(today, 45)) last = addDays(today, 45);
  if (first < addDays(last, -365)) first = addDays(last, -365);
  const recent = addDays(today, -RECENT);
  $('[data-earlier]', root).hidden = wholeYear || first >= recent;
  if (!wholeYear && first < recent) first = recent;

  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const todayIdx = days.indexOf(today);

  let o = `<div class="tl" role="group" aria-label="Every day, every habit. Use the arrow keys to move between days and habits." style="--n:${days.length}"><div class="lab blank"></div>`;
  days.forEach((d, i) => {
    const date = parse(d);
    o += `<div class="mh">${i === 0 || date.getDate() === 1 ? fmtDate(date, { month: 'short' }) : ''}</div>`;
  });
  o += '<div class="lab" style="color:var(--faint);font-weight:550">Habit</div>';
  days.forEach((d) => {
    const wd = parse(d).getDay();
    o += `<div class="dh${d === today ? ' now' : ''}${wd % 6 === 0 ? ' we' : ''}">${parse(d).getDate()}</div>`;
  });

  const names = days.map((d) => fmt(d));
  for (const g of ov.goals.filter((x) => x.status !== 'archived')) {
    o += `<div class="lab goal gh">${anchorSvg(g.style, g.color, { size: 14, shadow: false })}<span>${esc(g.title)}</span></div>`;
    days.forEach((d) => (o += `<div class="gh${d === today ? ' c now' : ''}"></div>`));
    for (const h of ov.habits.filter((x) => x.goal_id === g.id)) {
      const done = new Set(h.done);
      o += `<div class="lab" style="--c:${h.color}"><span class="dot"></span><span>${esc(h.title)}</span></div>`;
      days.forEach((d, i) => {
        let cls = `c${d === today ? ' now' : ''}`;
        if (!inRange(h, d)) return (o += `<div class="${cls}"></div>`);
        const held = done.has(d);
        const rest = !isDue(h, d);
        const amount = h.amounts?.[d];
        const part = h.target && !held && amount ? Math.round((amount / h.target) * 100) : 0;
        if (d > today) {
          cls += rest ? ' future rest' : ' future';
          return (o += `<div class="${cls}" style="--c:${h.color}"><i></i></div>`);
        }
        cls += ` can ${held ? 'done' : part ? 'part' : rest ? '' : d === today ? 'open' : 'miss'}${rest ? ' rest' : ''}`;
        const prev = days[i - 1];
        if (held && prev && done.has(prev)) cls += ' join';
        const label = `${h.title}, ${names[i]}: ${held ? 'held' : part ? `${amount} of ${h.target}${h.unit ? ` ${h.unit}` : ''}` : rest ? 'rest day' : d === today ? 'not yet' : 'missed'}`;
        // real buttons, so the logbook works from the keyboard too
        o += `<button type="button" class="${cls}" style="--c:${h.color}${part ? `;--p:${part}%` : ''}" data-h="${h.id}" data-d="${d}" ${tickAttrs(h.id, d)} data-col="${i}" tabindex="-1" title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="${held}"><i></i></button>`;
      });
    }
  }

  const byDate = {};
  ov.reflections.forEach((r) => (byDate[r.date] ||= []).push(r.title || 'Journal entry'));
  o += '<div class="lab goal gh"><span class="dot" style="--c:var(--accent);border-radius:2px;transform:rotate(45deg) scale(.85)"></span><span>Journal</span></div>';
  days.forEach((d, i) => {
    const r = byDate[d];
    o += `<div class="c gh${d === today ? ' now' : ''}${r ? ' ref' : ''}" data-col="${i}"${r ? ` title="${esc(r.join(', '))}"` : ''}>${r ? '<i></i>' : ''}</div>`;
  });
  o += '</div>';

  const sc = $('[data-scroll]', root);
  const keep = sc.scrollLeft;
  sc.innerHTML = o;
  // one tab stop for the whole logbook (today's cell, or the latest one), arrows move inside it
  const cells = [...sc.querySelectorAll('.c.can')];
  const home = cells.find((c) => c.dataset.d === today) ?? cells.at(-1);
  if (home) home.tabIndex = 0;
  if (!sc.dataset.keys) {
    sc.dataset.keys = '1';
    sc.addEventListener('keydown', onLogKey);
  }
  const labelW = innerWidth <= 820 ? 130 : 190;
  sc.scrollLeft = scrolled ? keep : Math.max(0, labelW + todayIdx * 30 - sc.clientWidth * 0.7);
  scrolled = true;
}

function onLogKey(e) {
  const cell = e.target.closest?.('.c.can');
  if (!cell) return;
  const sc = e.currentTarget;
  const all = [...sc.querySelectorAll('.c.can')];
  const rows = [...new Set(all.map((c) => c.dataset.h))];
  let next = null;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const row = all.filter((c) => c.dataset.h === cell.dataset.h);
    next = row[row.indexOf(cell) + (e.key === 'ArrowLeft' ? -1 : 1)];
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const step = e.key === 'ArrowUp' ? -1 : 1;
    for (let r = rows.indexOf(cell.dataset.h) + step; r >= 0 && r < rows.length && !next; r += step) {
      next = all.find((c) => c.dataset.h === rows[r] && c.dataset.d === cell.dataset.d);
    }
  } else if (e.key === 'Home' || e.key === 'End') {
    const row = all.filter((c) => c.dataset.h === cell.dataset.h);
    next = e.key === 'Home' ? row[0] : row.at(-1);
  }
  if (!next) return;
  e.preventDefault();
  all.forEach((c) => (c.tabIndex = -1));
  next.tabIndex = 0;
  next.focus();
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function onLogClick(e) {
  const cell = e.target.closest('.c.can');
  if (!cell) return;
  const id = Number(cell.dataset.h);
  const day = cell.dataset.d;
  const h = state.overview.habits.find((x) => x.id === id);
  const on = !h.done.includes(day);
  await saveTick(id, day, async () => {
    const before = state.overview;
    const ov = await api.setLog(id, day, on);
    setState({ overview: ov, justLogged: on ? `${id}|${day}` : null });
    root && $(`[data-h="${id}"][data-d="${day}"]`, root)?.focus({ preventScroll: true });
    toast(on ? `Logged “${h.title}” for ${fmt(day)}` : `Cleared “${h.title}” for ${fmt(day)}`, on ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        run: () => saveTick(id, day, () => undo(async () => setState({ overview: await api.setLog(id, day, !on), justLogged: null }))),
      },
    });
    if (on) announceVoyage(before, ov, h.goal_id);
  });
}

// patterns from the last 12 weeks, worked out on the server (services/metrics.py -> insights)
function renderInsights(ov) {
  const ins = ov.insights;
  const el = $('[data-insights]', root);
  if (!ins || !ins.weekdays.some((w) => w.due)) {
    el.innerHTML = '';
    return;
  }
  const bars = ins.weekdays
    .map((w) => {
      const cls = w.day === ins.best_day ? 'best' : w.day === ins.worst_day ? 'worst' : '';
      const h = w.rate == null ? 0 : Math.max(3, w.rate * 100);
      return `<div class="${cls}" title="${w.day}: ${w.rate == null ? 'nothing due' : `${pct(w.rate)} held`}"><span class="col" style="height:${h}%"></span><b>${pct(w.rate)}</b><span>${w.day.slice(0, 3)}</span></div>`;
    })
    .join('');
  const trend = ins.weeks
    .map((w) => (w.rate == null ? '<i class="none" title="Nothing due"></i>' : `<i style="height:${Math.max(3, w.rate * 100)}%" title="Week of ${fmt(w.start)}: ${pct(w.rate)} held"></i>`))
    .join('');
  const notes = [];
  if (ins.best_day && ins.worst_day) notes.push(`<b>${ins.best_day}s</b> are your strongest day and <b>${ins.worst_day}s</b> your weakest. A smaller version of your habits on ${ins.worst_day}s could even it out.`);
  if (ins.trend != null && Math.abs(ins.trend) >= 0.05) notes.push(ins.trend > 0 ? `You're holding <b>${Math.round(ins.trend * 100)} points more</b> over the last 4 weeks than the 4 before. Keep it going.` : `The last 4 weeks are <b>${Math.round(-ins.trend * 100)} points lower</b> than the 4 before. Worth a look in your next debrief.`);
  for (const p of ins.together) notes.push(`<b>${esc(p.a)}</b> and <b>${esc(p.b)}</b> tend to be held, or missed, on the same days. Stacking them back to back may help.`);
  if (ins.mood_30) notes.push(`Your average journal mood this month is <b>${ins.mood_30}/5</b>.`);
  el.innerHTML = `
    <div class="mb-4"><div class="eyebrow mb-2">Insights</div><h2 class="title-md">Patterns in the last 12 weeks</h2></div>
    <div class="ins-grid">
      <div>
        <div class="eyebrow mb-3">Held by weekday</div>
        <div class="wk-bars">${bars}</div>
        <div class="eyebrow mt-8 mb-3">Weekly hold rate, oldest to this week</div>
        <div class="trend-box">
          <div class="trend-y" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
          <div class="trend">${trend}</div>
          <div class="trend-x" aria-hidden="true"><span>${fmt(ins.weeks[0].start)}</span><span>This week</span></div>
        </div>
      </div>
      <ul class="ins-list">${notes.map((n) => `<li>${n}</li>`).join('') || '<li>Not enough history for patterns yet. Give it a couple of weeks.</li>'}</ul>
    </div>`;
}

// completed goals with the depth they reached
function renderShelf(ov) {
  const done = ov.goals.filter((g) => g.status === 'completed');
  $('[data-shelf]', root).innerHTML = done.length
    ? `<div class="mb-4"><div class="eyebrow mb-2">Trophy shelf</div><h2 class="title-md">Goals you've completed</h2></div>
      <div class="shelf">${done
        .map(
          (g) => `<article class="trophy" style="--c:${g.color}">
            ${orbit(g, { size: 64, frac: 1, width: 4 })}
            <h3>${esc(g.title)}</h3>
            <div class="eyebrow"><span class="gold">${metres(g.depth)}</span> · ${esc(g.zone.name)}</div>
            ${g.completed_on ? `<div class="text-[13px] text-faint">Completed ${fmt(g.completed_on, { day: 'numeric', month: 'long', year: 'numeric' })}</div>` : ''}
          </article>`,
        )
        .join('')}</div>`
    : '';
}
