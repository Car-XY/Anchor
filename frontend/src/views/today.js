import { api } from '../api.js';
import { anchorSvg, orbit } from '../anchors/anchors.js';
import { grow } from '../lib/motion.js';
import { $, esc, fmt, greeting, inRange, pct, plural, prefersReducedMotion, scheduleText, timeOfDay } from '../lib/util.js';
import { WORLD, createScene, ringYFor } from '../scene/scene.js';
import { currentGoal, goalHabits, liveGoals, metres, seaState, setState, state } from '../state.js';
import { toast } from '../ui/feedback.js';
import { openGoalDialog, openHabitDialog } from './goals.js';

const CHECK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TICK = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let root;
let scene = null;
let introPlayed = false;
let animateNext = false; // set right before an update that came from ticking a habit
let dropping = false; // the anchor is on its way to the floor, so don't say "anchored" yet
const wasSet = new Map(); // goal id -> all_done at the last update
const zoneWas = new Map(); // goal id -> zone index at the last update, for the zone celebration
const busy = new Set();
const pctOf = (y) => `${((y / WORLD.height) * 100).toFixed(2)}%`;

export const today = {
  eyebrow: () => (state.overview ? fmt(state.overview.today, { weekday: 'long', day: 'numeric', month: 'long' }) : ''),
  title: () => greeting(state.user?.username),
  // the name sits in the serif italic, like a signature
  titleHtml: () => {
    const name = state.user?.username;
    const part = greeting('');
    return name ? `${esc(part)}, <em>${esc(name)}</em>` : esc(part);
  },
  sub: () => '',

  mount(el) {
    root = el;
    root.innerHTML = `
      <div class="orbits mb-8" role="tablist" aria-label="Goals" data-tabs></div>
      <div class="today-grid">
        <div class="scene-wrap" data-wrap tabindex="0" role="region" aria-label="Anchor view. Scroll, drag or use the arrow keys to look up and down.">
          <svg class="scene" role="img" data-scene></svg>
          <div class="scene-hud">
            <span class="hud-pill" data-depth></span>
            <span class="hud-pill hud-status" data-status></span>
          </div>
          <button class="hud-pill find-anchor" data-find hidden>${anchorSvg('classic', '#ffffff', { size: 11, shadow: false })}Find my anchor</button>
          <div class="depth-rail" data-rail title="The whole water column. Click to look there."></div>
          <div class="zone-banner" data-zone-banner hidden></div>
          <div class="zone-banner goal-banner" data-goal-banner hidden></div>
        </div>
        <section data-panel aria-live="polite"></section>
      </div>
      <div class="stat-strip mt-14" data-stats data-stagger></div>`;

    scene = createScene($('[data-scene]', root), {
      reducedMotion: prefersReducedMotion(),
      onEvent(type) {
        if (type === 'landed') celebrateGoal(currentGoal());
        if (type === 'anchored') {
          dropping = false;
          const g = currentGoal();
          dispatchEvent(new CustomEvent('anchor:anchored', { detail: { title: g?.title } }));
          renderStatus(g);
        }
      },
      onView: renderView,
    });
    scene.setSky(timeOfDay());
    scene.setSea(seaState());

    root.addEventListener('click', onClick);
    root.addEventListener('change', (e) => {
      const input = e.target.closest('[data-amount]');
      if (input) setAmount(Number(input.dataset.amount), input.value);
    });
    $('[data-tabs]', root).addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        step(e.key === 'ArrowRight' ? 1 : -1);
      }
    });
    $('[data-rail]', root).addEventListener('click', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      scene.lookAt(((e.clientY - r.top) / r.height) * WORLD.height);
    });
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    const goal = currentGoal();
    if (goal && goal.id !== state.goalId) state.goalId = goal.id;
    const animate = animateNext;
    animateNext = false;
    if (goal) {
      if (!animate || !goal.all_done || prefersReducedMotion()) dropping = false;
      else if (!wasSet.get(goal.id)) dropping = true;
      wasSet.set(goal.id, goal.all_done);
    }

    if (goal) {
      const before = zoneWas.get(goal.id);
      if (animate && before != null && goal.zone.index > before) celebrateZone(goal);
    }
    ov.goals.forEach((g) => zoneWas.set(g.id, g.zone.index));

    renderTabs(ov, goal);
    renderPanel(goal);
    renderStats(ov);
    renderHud(goal);
    scene.setSea(seaState());
    scene.update(goal, { animate, intro: !introPlayed });
    introPlayed = true;
  },

  unmount() {
    scene?.destroy();
    scene = null;
    root = null;
  },
};

// the sky follows the clock even while Today stays open
setInterval(() => scene?.setSky(timeOfDay()), 5 * 60 * 1000);

function renderTabs(ov, goal) {
  const tabs = liveGoals()
    .map((g) => {
      const sel = g.id === goal?.id;
      const sub = g.status === 'paused' ? 'Paused' : g.all_done ? 'Anchored' : g.due_today ? `${g.done_today} of ${g.due_today} today` : g.habit_ids.length ? 'Resting' : 'No habits yet';
      return `<button class="orbit-btn${g.all_done ? ' set' : ''}" role="tab" data-goal="${g.id}" aria-selected="${sel}" tabindex="${sel ? 0 : -1}">
        ${orbit(g, { size: 46, frac: g.due_today ? g.done_today / g.due_today : 0, width: 6 })}
        <span class="ol"><b>${esc(g.title)}</b><span class="sub">${sub}</span></span>
      </button>`;
    })
    .join('');
  $('[data-tabs]', root).innerHTML = `${tabs}<button class="orbit-btn add" data-new-goal><i aria-hidden="true">+</i><span class="ol"><b>New goal</b><span class="sub">Set an anchor</span></span></button>`;
}

function renderHud(goal) {
  const depth = $('[data-depth]', root);
  const rail = $('[data-rail]', root);
  if (!goal) {
    depth.innerHTML = 'No anchors yet';
    rail.hidden = true;
    renderStatus(null);
    return;
  }
  const gained = goal.done_today * (state.overview.summary.metres_per_hold ?? 10);
  // a little gauge of all five zones, so 10 m and 830 m look different even though both anchors sit on the floor
  const at = Math.min(100, ((goal.zone.index + goal.zone.progress) / 5) * 100);
  depth.innerHTML = `<span class="num">${metres(goal.depth)}</span><span class="dim">${esc(goal.zone.name)}</span><span class="zbar" title="How far down the ocean this anchor is: ${esc(goal.zone.name)}" aria-hidden="true">${'<b></b>'.repeat(5)}<i style="left:${at.toFixed(1)}%"></i></span>${gained ? `<span class="dim extra">· +${gained} m today</span>` : ''}`;

  // the rail: surface, a mark for each of today's habits, the floor, then the view + anchor (renderView)
  rail.hidden = false;
  rail.style.setProperty('--c', goal.color);
  const steps = Array.from({ length: goal.due_today }, (_, i) => {
    const y = ringYFor((i + 1) / goal.due_today) + 50;
    return `<i class="step${i < goal.done_today ? ' on' : ''}" style="top:${pctOf(y)}"></i>`;
  }).join('');
  rail.innerHTML = `<span class="win" data-win></span><b class="surf" style="top:${pctOf(WORLD.surface)}"></b>${steps}<b class="floor" style="top:${pctOf(WORLD.floor)}"></b><span class="me" data-me></span>`;
  renderStatus(goal);
}

// called by the scene whenever the camera or the anchor moves
function renderView(v) {
  if (!root) return;
  const win = $('[data-win]', root);
  const me = $('[data-me]', root);
  if (win) {
    // the camera can sit a little above the surface of the world, keep the window on the rail
    win.style.top = pctOf(Math.max(0, v.camY));
    win.style.height = pctOf(v.viewH + Math.min(0, v.camY));
  }
  if (me) me.style.top = pctOf(v.ringY + 50);
  const find = $('[data-find]', root);
  if (find) find.hidden = v.anchorInView || !currentGoal();
}

function renderStatus(goal) {
  const el = $('[data-status]', root);
  if (!el) return;
  el.classList.remove('set');
  if (!goal) el.textContent = 'Set a goal to drop an anchor';
  else if (goal.status === 'paused') el.textContent = 'Paused · resting at the surface';
  else if (!goal.habit_ids.length) el.textContent = 'Add a habit to start lowering';
  else if (!goal.due_today) el.textContent = 'Nothing due · resting at the surface';
  else if (goal.all_done && dropping) el.textContent = 'Dropping anchor…';
  else if (goal.all_done) {
    el.innerHTML = `${TICK} Anchored for today`;
    el.classList.add('set');
  } else {
    const left = goal.due_today - goal.done_today;
    el.textContent = `${plural(left, 'habit')} to the sea floor`;
  }
  $('[data-scene]', root)?.setAttribute('aria-label', goal ? `${goal.title}: ${el.textContent}. ${metres(goal.depth)} deep overall.` : 'An empty ship. Set a goal to drop an anchor.');
}

function renderPanel(goal) {
  const panel = $('[data-panel]', root);
  if (!goal) {
    panel.innerHTML = `
      <div class="eyebrow gold">Start here</div>
      <h2 class="title-lg mt-3">Who do you want to become?</h2>
      <p class="muted mt-4 max-w-[44ch]">Goals are the anchors you hold onto. Each one gets its own anchor and a few small habits, and every habit you hold drops it ten metres deeper.</p>
      <button class="btn btn-primary mt-7" data-new-goal>Set your first anchor</button>`;
    return;
  }
  const habits = goalHabits(goal).sort((a, b) => goal.habit_ids.indexOf(a.id) - goal.habit_ids.indexOf(b.id));
  // due today, flexible habits still short of their week, and anything already held today
  const due = goal.status === 'paused' ? [] : habits.filter((h) => h.open_today || h.done_today || h.due_today);
  const resting = goal.status === 'paused' ? [] : habits.filter((h) => !due.includes(h) && inRange(h, state.overview.today));
  const gained = goal.done_today * (state.overview.summary.metres_per_hold ?? 10);
  const z = goal.zone;
  panel.innerHTML = `
    <div class="eyebrow"><span class="gold">Anchored goal</span> · ${metres(goal.depth)} · ${esc(z.name)}</div>
    <h2 class="title-lg mt-3">${esc(goal.title)}</h2>
    ${goal.identity ? `<p class="identity mt-2.5 text-[15.5px]">${esc(goal.identity)}</p>` : ''}
    <div class="mt-8 flex items-baseline justify-between gap-3">
      <span class="eyebrow"><b>${goal.due_today ? `${goal.done_today} of ${goal.due_today}` : 'Nothing'}</b> ${goal.due_today ? 'held today' : 'due today'}</span>
      <span class="eyebrow">${gained ? `+${gained} m` : ''}${goal.streak ? `${gained ? ' · ' : ''}<span data-tip title="Days in a row that every habit under this goal was held">${goal.streak} ${goal.streak === 1 ? 'day' : 'days'} fully held</span>` : ''}</span>
    </div>
    <div class="bar mt-3" style="--c:${goal.color}"><i style="width:${goal.due_today ? (goal.done_today / goal.due_today) * 100 : 0}%"></i></div>
    <ul class="habit-rows mt-7" data-stagger>
      ${due.length ? due.map(row).join('') : `<li class="hrow" style="grid-template-columns:1fr"><span class="muted">${goal.status === 'paused' ? 'This goal is paused, so nothing is due and streaks wait for you. Resume it on Goals.' : habits.length ? 'None of these habits are due today.' : 'What does someone like this do every day? Add one small habit.'}</span></li>`}
    </ul>
    ${resting.length ? `<p class="mt-4 text-[13.5px] text-faint">Rest day for ${resting.map((h) => `<b>${esc(h.title)}</b> <span class="whitespace-nowrap">(${h.per_week ? `${h.week_done} of ${h.per_week} done this week` : esc(scheduleText(h.days))})</span>`).join(', ')}. Rest days never break a streak.</p>` : ''}
    <div class="mt-6 flex flex-wrap gap-x-7 gap-y-3">
      <button class="linkish" data-new-habit="${goal.id}">+ Add a habit</button>
      <a class="linkish" href="#goals" style="color:var(--faint)">Edit goals</a>
    </div>
    ${z.next ? `<p class="mt-10 text-[13.5px] text-faint">${metres(z.to_next)} more and this anchor reaches the ${esc(z.next)}.</p>` : ''}`;
}

function row(h) {
  const sub = [
    h.per_week ? `${h.week_done} of ${h.per_week} this week${h.due_today || h.done_today ? '' : ' · optional today'}` : '',
    h.notes ? esc(h.notes) : '',
  ].filter(Boolean).join(' · ');
  // quantity habits: type how much, ticking fills the target
  const amount = h.target
    ? `<label class="amt"><span class="sr-only">${esc(h.title)}: amount today</span><input type="number" inputmode="numeric" min="0" max="100000" value="${h.amount_today ?? ''}" placeholder="0" data-amount="${h.id}"><span>/ ${h.target}${h.unit ? ` ${esc(h.unit)}` : ''}</span></label>`
    : '';
  return `<li class="hrow${h.done_today ? ' done' : ''}${h.target ? ' qty' : ''}" style="--c:${h.color}">
    <button class="check" data-toggle="${h.id}" aria-pressed="${h.done_today}" aria-label="${esc(h.title)}: ${h.done_today ? 'held today, select to undo' : 'mark as held today'}"${h.target && !h.done_today && h.amount_today ? ` style="--fill:${Math.round((h.amount_today / h.target) * 100)}%"` : ''}>${CHECK}</button>
    <div class="min-w-0"><div class="title font-semibold">${esc(h.title)}</div>${sub ? `<div class="truncate text-[13px] text-faint">${sub}</div>` : ''}${amount}</div>
    <div class="meta" title="${h.streak ? 'Scheduled days in a row you held this habit' : 'Hold it today to start a streak'}"><b>${h.streak}</b>day streak</div>
  </li>`;
}

function renderStats(ov) {
  const s = ov.summary;
  $('[data-stats]', root).innerHTML = `
    <div><div class="big-num">${Number(s.depth).toLocaleString()}<small>m</small></div><div class="eyebrow">Total depth</div><em>Across ${plural(ov.goals.length, 'anchor')}</em></div>
    <div><div class="big-num">${Number(s.week).toLocaleString()}<small>m</small></div><div class="eyebrow">This week</div><em>${s.today_metres ? `+${s.today_metres} m today` : 'Nothing logged yet today'}</em></div>
    <div title="Goals whose habits are all held today, so the anchor is on the sea floor"><div class="big-num">${s.goals_anchored}<small>/ ${s.goals_due}</small></div><div class="eyebrow" data-tip>Anchors set today</div><em>${s.due_today ? `${s.done_today} of ${s.due_today} habits held` : 'Nothing due'}</em></div>
    <div title="Share of scheduled habits held over the last 7 days. This sets the sea state."><div class="big-num">${pct(s.hold_rate_7)}</div><div class="eyebrow" data-tip>Held this week</div><em>${s.best ? `Best streak: ${esc(s.best.title)}, ${plural(s.best.days, 'day')}` : 'No streak yet'}</em></div>`;
}

function step(dir) {
  const goals = liveGoals();
  if (goals.length < 2) return;
  const i = goals.findIndex((g) => g.id === currentGoal()?.id);
  const next = goals[(i + dir + goals.length) % goals.length];
  setState({ goalId: next.id });
  $(`[data-tabs] [data-goal="${next.id}"]`, root)?.focus();
}

async function onClick(e) {
  if (e.target.closest('[data-new-goal]')) return openGoalDialog();
  if (e.target.closest('[data-find]')) return scene?.focusAnchor();
  const nh = e.target.closest('[data-new-habit]');
  if (nh) return openHabitDialog(null, { goalId: Number(nh.dataset.newHabit) });
  const pick = e.target.closest('[data-goal]');
  if (pick) {
    const id = Number(pick.dataset.goal);
    if (id === state.goalId) return;
    setState({ goalId: id });
    // the panel for the new goal builds itself: its bar fills and its habits rise in
    return requestAnimationFrame(() => grow($('[data-panel]', root), { numbers: false }));
  }
  const toggle = e.target.closest('[data-toggle]');
  if (toggle) {
    const id = Number(toggle.dataset.toggle);
    await toggleToday(id);
    root && $(`[data-toggle="${id}"]`, root)?.focus();
  }
}

export async function toggleToday(id) {
  if (busy.has(id)) return;
  const ov = state.overview;
  const habit = ov.habits.find((h) => h.id === id);
  if (!habit) return;
  busy.add(id);
  const on = !habit.done_today;
  try {
    const next = await api.setLog(id, ov.today, on);
    animateNext = true;
    setState({ overview: next, justLogged: on ? `${id}|${ov.today}` : null, goalId: habit.goal_id });
    if (on) dispatchEvent(new CustomEvent('anchor:held', { detail: { habit: id } }));
    toast(on ? `Held "${habit.title}" · +10 m` : `Unticked "${habit.title}"`, on ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        async run() {
          try {
            setState({ overview: await api.setLog(id, ov.today, !on), justLogged: null });
          } catch (err) {
            toast(err.message, 'danger');
          }
        },
      },
    });
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    busy.delete(id);
  }
}

async function setAmount(id, raw) {
  const ov = state.overview;
  const habit = ov.habits.find((h) => h.id === id);
  if (!habit || busy.has(id)) return;
  const amount = Math.max(0, Math.min(100000, Math.round(Number(raw) || 0)));
  const before = habit.amount_today ?? 0;
  if (amount === before) return;
  busy.add(id);
  try {
    const next = await api.setAmount(id, ov.today, amount);
    animateNext = true;
    setState({ overview: next, goalId: habit.goal_id });
    const now = next.habits.find((h) => h.id === id);
    if (now?.done_today && !habit.done_today) dispatchEvent(new CustomEvent('anchor:held', { detail: { habit: id } }));
    toast(`${habit.title}: ${amount} of ${habit.target}${habit.unit ? ` ${habit.unit}` : ''}`, now?.done_today ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        async run() {
          try {
            setState({ overview: await api.setAmount(id, ov.today, before) });
          } catch (err) {
            toast(err.message, 'danger');
          }
        },
      },
    });
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    busy.delete(id);
  }
}

// every habit under a goal held for today: a banner as the anchor lands (the scene adds the
// light and the sound plays from main.js). waits for a new-zone banner to finish first
function celebrateGoal(goal) {
  if (!goal) return;
  dispatchEvent(new CustomEvent('anchor:goal-done', { detail: { title: goal.title } }));
  const el = root && $('[data-goal-banner]', root);
  if (!el) return;
  const zone = $('[data-zone-banner]', root);
  const show = () => {
    const n = goalHabits(goal).length;
    el.innerHTML = `<span class="eyebrow">Anchor set</span><b>${esc(goal.title)}</b><span>${n === 1 ? 'Your habit is' : `All ${n} habits are`} held for today</span>`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(celebrateGoal.t);
    celebrateGoal.t = setTimeout(() => (el.hidden = true), 3600);
  };
  if (zone && !zone.hidden) setTimeout(show, 4600);
  else show();
}

// a banner over the scene when an anchor sinks into a new ocean zone
function celebrateZone(goal) {
  const el = root && $('[data-zone-banner]', root);
  dispatchEvent(new CustomEvent('anchor:zone', { detail: { title: goal.title, zone: goal.zone.name } }));
  if (!el) return;
  el.innerHTML = `<span class="eyebrow">New zone</span><b>${esc(goal.title)} reached the ${esc(goal.zone.name)}</b><span>${metres(goal.depth)} down${goal.zone.next ? `. Next: the ${esc(goal.zone.next)}` : ''}</span>`;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(celebrateZone.t);
  celebrateZone.t = setTimeout(() => (el.hidden = true), 5200);
}
