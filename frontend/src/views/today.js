import { api } from '../api.js';
import { anchorSvg, orbit } from '../anchors/anchors.js';
import { grow, keepBar, keepRings } from '../lib/motion.js';
import { $, esc, fmt, greeting, heldOn, inRange, pct, plural, prefersReducedMotion, scheduleText, timeOfDay } from '../lib/util.js';
import { FLOURISHES, MASTERY, classAt, flourishFor, miles, milesOf, nextTier, pathFor, tierFor, wearOf, zoneFor } from '../lib/progression.js';
import { WORLD, createScene, ringYFor, shipSvg } from '../scene/scene.js';
import { currentGoal, dayMoved, goalHabits, liveGoals, metres, seaState, setState, state } from '../state.js';
import { isTicking, saveTick, tickAttrs, toast, undo } from '../ui/feedback.js';
import { announceVoyage, milesGained, voyagePanel, weekText, weeksText } from '../ui/voyage.js';
import { endOffer, entryCount, logIcon, offerLogbook, offeredFor, openLogbook } from '../ui/logbook.js';
import { openGoalDialog, openHabitDialog } from './goals.js';

const CHECK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TICK = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let root;
let scene = null;
let introPlayed = false;
let animateNext = false; // set right before an update that came from ticking a habit
let dropGoal; // whose anchor it is
let owed; // a goal finished while its drop was cut short by leaving, so its moment is still to come
let justHeld = { id: 0, at: 0 }; // the habit just ticked, so only its tick pops
const POP = 450; // ms, check-pop in main.css
let dropping = false; // the anchor is on its way to the floor, so don't say "anchored" yet
const wasSet = new Map(); // goal id -> all_done at the last update
const zoneWas = new Map(); // goal id -> zone index at the last update, for the zone celebration
const tierWas = new Map(); // goal id -> boat tier at the last update, for the upgrade moment

// dev preview: /?depth=4500&miles=6000&streak=12#today shows the current goal as if it were that
// deep and had sailed that far (miles follows depth when left out), to check every boat tier and
// the sea life at each depth without logging hundreds of habits
const PREVIEW = (() => {
  const q = new URLSearchParams(location.search);
  if (!import.meta.env.DEV || !q.has('depth')) return null; // dev server only, never in the built app
  return { depth: Math.max(0, Number(q.get('depth')) || 0), miles: Math.max(0, Number(q.get('miles') ?? q.get('depth')) || 0), streak: q.has('streak') ? Math.max(0, Number(q.get('streak')) || 0) : null, style: q.get('style') };
})();
const shown = (goal) =>
  goal && PREVIEW ? { ...goal, depth: PREVIEW.depth, voyage: { ...goal.voyage, miles: PREVIEW.miles }, zone: zoneFor(PREVIEW.depth), streak: PREVIEW.streak ?? goal.streak, style: PREVIEW.style ?? goal.style } : goal;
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
      <div class="orbits mb-8" data-tabs></div>
      <div class="today-grid">
        <div class="scene-wrap" data-wrap tabindex="0" role="region" aria-label="Anchor view. Scroll, drag or use the arrow keys to look up and down.">
          <svg class="scene" role="img" data-scene></svg>
          <div class="scene-hud">
            <div class="hud-top"><span class="hud-pill" data-depth></span><button type="button" class="hud-pill shipyard-pill" data-shipyard hidden></button></div>
            <span class="hud-pill hud-status" data-status></span>
          </div>
          <button class="hud-pill find-anchor" data-find hidden>${anchorSvg('classic', '#ffffff', { size: 11, shadow: false })}Find my anchor</button>
          <div class="depth-rail" data-rail title="The whole water column. Click to look there."></div>
          <div class="zone-banner" data-zone-banner hidden></div>
          <div class="zone-banner goal-banner" data-goal-banner hidden></div>
          <div class="zone-banner upgrade-banner" data-upgrade-banner hidden></div>
        </div>
        <section data-panel aria-live="polite"></section>
      </div>
      <div class="stat-strip mt-14" data-stats data-stagger></div>`;

    scene = createScene($('[data-scene]', root), {
      reducedMotion: prefersReducedMotion(),
      onEvent(type) {
        if (type === 'landed') {
          owed = null;
          celebrateGoal(currentGoal());
        }
        if (type === 'anchored') {
          dropping = false;
          const g = currentGoal();
          dispatchEvent(new CustomEvent('anchor:anchored', { detail: { title: g?.title } }));
          renderStatus(g);
        }
      },
      onView: renderView,
      topInset: () => {
        const pills = $('.hud-top', root);
        const box = $('[data-wrap]', root).getBoundingClientRect();
        const { top, bottom } = pills.getBoundingClientRect();
        return top - box.top > box.height / 2 ? 24 : bottom - box.top + 8; // on phones they're at the bottom
      },
    });
    scene.setSky(timeOfDay());
    scene.setSea(seaState());

    root.addEventListener('click', onClick);
    $('[data-shipyard]', root).addEventListener('click', () => openShipyard(shown(currentGoal())));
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
    const goal = shown(currentGoal());
    if (goal && goal.id !== state.goalId) state.goalId = goal.id;
    const animate = animateNext;
    animateNext = false;
    if (goal) {
      if (!goal.all_done || prefersReducedMotion() || (!animate && goal.id !== dropGoal)) dropping = false;
      else if (animate && !wasSet.get(goal.id)) {
        [dropping, dropGoal] = [true, goal.id];
        owed = `${goal.id}|${ov.today}`;
        showScene();
      }
      wasSet.set(goal.id, goal.all_done);
    }
    // undone, or another goal picked: the banner is about something you no longer see
    if (bannerGoal && (goal?.id !== bannerGoal || !goal.all_done)) hideGoalBanner();

    if (goal) {
      const before = zoneWas.get(goal.id);
      if (animate && before != null && goal.zone.index > before) celebrateZone(goal);
    }
    ov.goals.forEach((g) => zoneWas.set(g.id, g.zone.index));
    if (goal) {
      const tierBefore = tierWas.get(goal.id);
      const tierNow = tierFor(milesOf(goal));
      if (tierBefore != null && tierNow > tierBefore) celebrateUpgrade(goal, tierNow);
      tierWas.set(goal.id, tierNow);
    }
    // a tier earned by another goal (or from Calendar) is kept until you look at that goal's boat
    ov.goals.forEach((g) => {
      const t = tierFor(milesOf(shown(g)));
      if (!tierWas.has(g.id) || t < tierWas.get(g.id)) tierWas.set(g.id, t);
    });

    renderTabs(ov, goal);
    renderPanel(goal);
    renderStats(ov);
    renderHud(goal);
    renderShipyardPill(goal);
    scene.setSea(seaState());
    scene.update(goal, { animate, intro: !introPlayed });
    introPlayed = true;
    if (goal && !dropping && owed === `${goal.id}|${ov.today}`) {
      owed = null;
      if (goal.all_done) {
        celebrateGoal(goal);
        setTimeout(() => scene?.cheer(), 900);
      }
    }
  },

  unmount() {
    hideGoalBanner();
    dropping = false;
    scene?.destroy();
    scene = null;
    root = null;
  },
};

// the sky follows the clock even while Today stays open
setInterval(() => scene?.setSky(timeOfDay()), 5 * 60 * 1000);

// on phones the scene is under the habits, so the drop would play off screen
function showScene() {
  const wrap = $('[data-wrap]', root);
  const { top, bottom, height } = wrap.getBoundingClientRect();
  if (Math.min(bottom, innerHeight) - Math.max(top, 0) < height * 0.7) wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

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
  const glide = keepRings($('[data-tabs]', root));
  $('[data-tabs]', root).innerHTML = `${tabs ? `<div class="contents" role="tablist" aria-label="Goals">${tabs}</div>` : ''}<button class="orbit-btn add" data-new-goal><i aria-hidden="true">+</i><span class="ol"><b>New goal</b><span class="sub">Set an anchor</span></span></button>`;
  glide();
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
  // a little gauge of all five zones, so 10 m and 830 m look different even though both anchors sit on the floor
  const at = Math.min(100, ((goal.zone.index + goal.zone.progress) / 5) * 100);
  depth.innerHTML = `<span class="num">${metres(goal.depth)}</span><span class="dim">${esc(goal.zone.name)}</span><span class="zbar" title="How far down the ocean this anchor is: ${esc(goal.zone.name)}" aria-hidden="true">${'<b></b>'.repeat(5)}<i style="left:${at.toFixed(1)}%"></i></span>`;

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
      <button class="btn btn-primary mt-7" data-new-goal>Set your first anchor</button>
      <p class="mt-6 mb-0 text-sm text-faint">Not sure what this turns into? <button type="button" class="linkish" data-open-demo>Look around a demo</button></p>`;
    return;
  }
  const habits = goalHabits(goal).sort((a, b) => goal.habit_ids.indexOf(a.id) - goal.habit_ids.indexOf(b.id));
  // due today, flexible habits still short of their week, and anything already held today
  const due = goal.status === 'paused' ? [] : habits.filter((h) => h.open_today || h.done_today || h.due_today);
  const resting = goal.status === 'paused' ? [] : habits.filter((h) => !due.includes(h) && inRange(h, state.overview.today));
  const gained = Math.round(habits.reduce((n, h) => n + heldOn(h, state.overview.today), 0) * (state.overview.summary.metres_per_hold ?? 10));
  const z = goal.zone;
  const glide = keepBar($('.bar', panel), goal.id);
  panel.innerHTML = `
    <div class="eyebrow"><span class="gold">Goal</span> · ${metres(goal.depth)} · ${esc(z.name)}</div>
    <h2 class="title-lg mt-3">${esc(goal.title)}</h2>
    ${goal.identity ? `<p class="identity mt-2.5 text-[15.5px]">${esc(goal.identity)}</p>` : ''}
    <div class="mt-8 flex items-baseline justify-between gap-3">
      <span class="eyebrow"><b>${goal.due_today ? `${goal.done_today} of ${goal.due_today}` : 'Nothing'}</b> ${goal.due_today ? 'held today' : 'due today'}</span>
      <span class="eyebrow">${gained ? `+${gained} m` : ''}${goal.streak ? `${gained ? ' · ' : ''}<span data-tip title="Days in a row that every habit under this goal was held">${goal.streak} ${goal.streak === 1 ? 'day' : 'days'} fully held</span>` : ''}</span>
    </div>
    <div class="bar mt-3" data-bar="${goal.id}" style="--c:${goal.color}"><i style="width:${goal.due_today ? (goal.done_today / goal.due_today) * 100 : 0}%"></i></div>
    ${goal.voyage && habits.length ? `<p class="mt-3 mb-0 text-[13.5px] text-faint" title="A week counts when you hold at least 70% of what was due, Monday to Sunday. Weeks on course earn miles, and miles upgrade your boat. A bad week never resets them"><b data-tip>${weeksText(goal.voyage.weeks)}</b>${weekText(goal) ? ` · ${weekText(goal)}` : ''}</p>` : ''}
    <ul class="habit-rows mt-7" data-stagger>
      ${due.length ? due.map(row).join('') : `<li class="hrow" style="grid-template-columns:1fr"><span class="muted">${goal.status === 'paused' ? 'This goal is paused, so nothing is due and streaks wait for you. Resume it on Goals.' : habits.length ? 'None of these habits are due today.' : 'What does someone like this do every day? Add one small habit.'}</span></li>`}
    </ul>
    ${resting.length ? `<p class="mt-4 text-[13.5px] text-faint">Rest day for ${resting.map((h) => `<b>${esc(h.title)}</b> <span class="whitespace-nowrap">(${h.per_week ? `${h.week_done} of ${h.per_week} done this week` : esc(scheduleText(h.days))})</span>`).join(', ')}. Rest days never break a streak.</p>` : ''}
    <div class="mt-6 flex flex-wrap gap-x-7 gap-y-3">
      <button class="linkish" data-new-habit="${goal.id}">+ Add a habit</button>
      <a class="linkish" href="#goals" style="color:var(--faint)">Edit goals</a>
    </div>
    ${z.next ? `<p class="mt-10 text-[13.5px] text-faint">${metres(z.to_next)} more and this anchor reaches the ${esc(z.next)}.</p>` : ''}`;
  glide(panel);
}

function row(h) {
  const n = h.entries?.[state.overview.today] ?? 0;
  const sub = [
    h.per_week ? `${h.week_done} of ${h.per_week} this week${h.due_today || h.done_today ? '' : ' · optional today'}` : '',
    h.notes ? esc(h.notes) : '',
  ].filter(Boolean).join(' · ');
  // quantity habits: type how much, ticking fills the target
  const amount = h.target
    ? `<label class="amt"><span class="sr-only">${esc(h.title)}: amount today</span><input type="number" inputmode="numeric" min="0" max="100000" value="${h.amount_today ?? ''}" placeholder="0" data-amount="${h.id}"><span>/ ${h.target}${h.unit ? ` ${esc(h.unit)}` : ''}</span></label>`
    : '';
  // the logbook offer redraws the row right after a tick, so the pop picks up where it was
  const since = justHeld.id === h.id && h.done_today ? Math.round(performance.now() - justHeld.at) : POP;
  const popping = since < POP;
  return `<li class="hrow${h.done_today ? ' done' : ''}${popping ? ' just-held' : ''}${h.target ? ' qty' : ''}" style="--c:${h.color}${popping ? `;--since:-${since}ms` : ''}">
    <button class="check" data-toggle="${h.id}" ${tickAttrs(h.id, state.overview.today)} aria-pressed="${h.done_today}" aria-label="${esc(h.title)}: ${h.done_today ? 'held today, select to undo' : 'mark as held today'}"${h.target && !h.done_today && h.amount_today ? ` style="--fill:${Math.round((h.amount_today / h.target) * 100)}%"` : ''}>${CHECK}</button>
    <div class="min-w-0"><div class="title font-semibold">${esc(h.title)}</div>${sub ? `<div class="truncate text-[13px] text-faint">${sub}</div>` : ''}${amount}</div>
    <div class="meta" title="${!h.streak ? 'Hold it today to start a streak' : h.per_week ? 'Times you held this habit without missing a week' : 'Scheduled days in a row you held this habit'}"><b>${h.streak}</b>${h.per_week ? 'in a row' : 'day streak'}</div>
    ${h.done_today ? `<button type="button" class="icon-btn log-btn" data-log="${h.id}" aria-label="Add to logbook: ${esc(h.title)}${n ? `, ${entryCount(n)} today` : ''}" title="Add to logbook">${logIcon('add', 19)}${n ? `<b>${n}</b>` : ''}</button>` : ''}
    ${h.done_today && offeredFor(h.id) ? `<div class="log-offer"><span>Want to remember this one?</span><button type="button" class="linkish" data-log="${h.id}">Add to logbook</button><button type="button" class="linkish" style="color:var(--faint)" data-no-offer>Not now</button></div>` : ''}
  </li>`;
}

function renderStats(ov) {
  const s = ov.summary;
  $('[data-stats]', root).innerHTML = `
    <div><div class="big-num">${Number(s.depth).toLocaleString()}<small>m</small></div><div class="eyebrow">Total depth</div><em>Across ${plural(ov.goals.length, 'anchor')}${ov.goals.length > liveGoals().length ? ', finished ones included' : ''}</em></div>
    <div><div class="big-num">${Number(s.week).toLocaleString()}<small>m</small></div><div class="eyebrow">Last 7 days</div><em>${s.today_metres ? `+${s.today_metres} m today` : 'Nothing logged yet today'}</em></div>
    <div title="Goals whose habits are all held today, so the anchor is on the sea floor"><div class="big-num">${s.goals_anchored}<small>/ ${s.goals_due}</small></div><div class="eyebrow" data-tip>Anchors set today</div><em>${s.due_today ? `${s.done_today} of ${s.due_today} habits held` : 'Nothing due'}</em></div>
    <div title="Share of scheduled habits held over the last 7 days. This sets the sea state."><div class="big-num">${pct(s.hold_rate_7)}</div><div class="eyebrow" data-tip>Held, 7 days</div><em>${s.best ? `Best streak: ${esc(s.best.title)}, ${plural(s.best.days, 'day')}` : 'No streak yet'}</em></div>`;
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
    $(`[data-tabs] [data-goal="${id}"]`, root)?.focus({ preventScroll: true });
    // the panel for the new goal builds itself: its bar fills and its habits rise in
    return requestAnimationFrame(() => grow($('[data-panel]', root), { numbers: false }));
  }
  const log = e.target.closest('[data-log]');
  if (log) return openLogbook(Number(log.dataset.log), state.overview.today);
  if (e.target.closest('[data-no-offer]')) return endOffer();
  const toggle = e.target.closest('[data-toggle]');
  if (toggle) {
    const id = Number(toggle.dataset.toggle);
    await toggleToday(id);
    // the redraw dropped the focus. put it back, unless you've moved on to something else
    if (root && document.activeElement === document.body) $(`[data-toggle="${id}"]`, root)?.focus({ preventScroll: true });
  }
}

// left open past midnight, the page still says yesterday. fetch the new day before logging anything
async function newDay() {
  if (!dayMoved()) return false;
  const was = state.overview.today;
  const next = await api.overview().catch((err) => {
    if (err.status) throw err;
    return { offline: true };
  });
  if (next.offline) throw new Error("It's past midnight, and Anchor needs a connection to start the new day.");
  setState({ overview: next, justLogged: null });
  return next.today !== was;
}

export async function toggleToday(id) {
  const ov = state.overview;
  const habit = ov.habits.find((h) => h.id === id);
  if (!habit) return;
  const on = !habit.done_today;
  const partial = habit.done_today ? 0 : habit.amount_today ?? 0; // "15 of 20", so Undo can put it back
  const showing = state.goalId; // you may look at another goal while this saves
  const key = `${id}|${ov.today}`;
  const back = !on && habit.amount_today === habit.target ? filled.get(key) : 0;
  await saveTick(id, ov.today, async () => {
    if (await newDay()) return toast("It's a new day, so today's habits are fresh. Tick it again to hold it for today.", 'info');
    const next = back ? await api.setAmount(id, ov.today, back) : await api.setLog(id, ov.today, on);
    partial ? filled.set(key, partial) : filled.delete(key);
    animateNext = true;
    if (on) justHeld = { id, at: performance.now() };
    setState({ overview: next, justLogged: on ? `${id}|${ov.today}` : null, goalId: state.goalId === showing ? habit.goal_id : state.goalId });
    if (next.offline) return toast(`${on ? 'Held' : 'Unticked'} “${habit.title}” on this device. It syncs when the connection is back.`, 'info');
    if (on) dispatchEvent(new CustomEvent('anchor:held', { detail: { habit: id } }));
    const sunk = Math.round((1 - heldOn(habit, ov.today)) * (next.summary.metres_per_hold ?? 10)); // less when part was logged already
    toast(on ? `Held “${habit.title}” · +${sunk} m${milesGained(ov, next, habit.goal_id)}` : back ? `“${habit.title}” is back to ${back} of ${habit.target}` : `Unticked “${habit.title}”`, on ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        run: () => saveTick(id, ov.today, () => undo(async () => setState({ overview: partial ? await api.setAmount(id, ov.today, partial) : await api.setLog(id, ov.today, !on), justLogged: null }))),
      },
    });
    if (on) {
      announceVoyage(ov, next, habit.goal_id);
      offerLogbook(id);
    }
  });
}

async function setAmount(id, raw) {
  const ov = state.overview;
  const habit = ov.habits.find((h) => h.id === id);
  if (!habit) return;
  const amount = Math.max(0, Math.min(100000, Math.round(Number(raw) || 0)));
  const before = habit.amount_today ?? 0;
  if (amount === before) return;
  if (isTicking(id, ov.today)) return toast('Still saving your last change. Try again in a moment.');
  await saveTick(id, ov.today, async () => {
    if (await newDay()) return;
    const next = await api.setAmount(id, ov.today, amount);
    animateNext = true;
    const now = next.habits.find((h) => h.id === id);
    if (now?.done_today && !habit.done_today) justHeld = { id, at: performance.now() };
    setState({ overview: next });
    if (now?.done_today && !habit.done_today) dispatchEvent(new CustomEvent('anchor:held', { detail: { habit: id } }));
    toast(`${habit.title}: ${amount} of ${habit.target}${habit.unit ? ` ${habit.unit}` : ''}`, now?.done_today ? 'ok' : 'info', {
      action: {
        label: 'Undo',
        run: () => saveTick(id, ov.today, () => undo(async () => setState({ overview: await api.setAmount(id, ov.today, before) }))),
      },
    });
    if (amount > before) announceVoyage(ov, next, habit.goal_id);
  });
}

// a partial amount that ticking filled up to the target, so unticking can put it back
const filled = new Map();

// every habit under a goal held for today: a banner as the anchor lands (the scene adds the
// light and the sound plays from main.js). waits for a new-zone banner to finish first
let bannerGoal = null; // the goal the banner is for, or waiting to be
function celebrateGoal(goal) {
  if (!goal) return;
  dispatchEvent(new CustomEvent('anchor:goal-done', { detail: { title: goal.title } }));
  if (!root) return;
  hideGoalBanner();
  bannerGoal = goal.id;
  const show = () => {
    const el = root && $('[data-goal-banner]', root);
    if (!el) return;
    const n = goal.due_today;
    const gained = Math.round(goalHabits(goal).reduce((sum, h) => sum + heldOn(h, state.overview.today), 0) * (state.overview.summary.metres_per_hold ?? 10));
    const extras = [gained ? `+${gained} m` : '', goal.streak > 1 ? `${goal.streak} days fully held` : ''].filter(Boolean).join(' · ');
    el.innerHTML = `<span class="eyebrow">Anchor set</span><b>${esc(goal.title)}</b><span>${n === 1 ? 'Your habit is' : n === 2 ? 'Both habits are' : `All ${n} habits are`} held for today</span>${extras ? `<span class="goal-gain">${extras}</span>` : ''}`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    celebrateGoal.t = setTimeout(hideGoalBanner, 4200);
  };
  const zone = $('[data-zone-banner]', root);
  if (zone && !zone.hidden) celebrateGoal.t = setTimeout(show, 4600);
  else show();
}
function hideGoalBanner() {
  clearTimeout(celebrateGoal.t);
  bannerGoal = null;
  const el = root && $('[data-goal-banner]', root);
  if (el) el.hidden = true;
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

// ---------- the boat's progression (lib/progression.js) ----------

// the pill under the depth: this boat's tier and what's next
function renderShipyardPill(goal) {
  const pill = root && $('[data-shipyard]', root);
  if (!pill) return;
  pill.hidden = !goal;
  if (!goal) return;
  const t = tierFor(milesOf(goal));
  const next = nextTier(goal.style, milesOf(goal));
  const TIERS = pathFor(goal.style).tiers;
  pill.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h18l-3 4H6z"/><path d="M12 3v14M12 4l6 10h-6"/></svg>`
    + `<span>Tier ${t}</span>${next ? `<span class="dim">Next: ${esc(next.name)} in ${miles(next.to_go)}</span>` : `<span class="dim">${esc(TIERS[t].name)}</span>`}`;
  pill.title = 'Open the shipyard: every upgrade this boat can earn';
  pill.setAttribute('aria-label', `Boat tier ${t}, ${TIERS[t].name}.${next ? ` Next: ${next.name} in ${miles(next.to_go)}.` : ''} Open the shipyard.`);
}

function shipyardDialog() {
  let dlg = $('#shipyardDlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'dlg wide';
    dlg.id = 'shipyardDlg';
    dlg.setAttribute('aria-labelledby', 'shipyardTitle');
    document.body.append(dlg);
  }
  return dlg;
}

// ---------- mastery: what the boat wears on top of its tier ----------
const yardShip = (goal, t, fl) => shipSvg(goal.color, { style: goal.style, tier: t, flourish: fl, water: true, wear: wearOf(goal), uid: 'worn' });

// one tier's picture in the list. the earned ones wear the mastery too
const yardArt = (goal, i, t, fl) => shipSvg(goal.color, { style: goal.style, tier: i, flourish: i <= t ? fl : null, water: true, close: classAt(i) === 0, wear: i <= t ? wearOf(goal) : {} });

function masteryPanel(goal, t, fl) {
  if (!goal.mastery) return ''; // an overview saved by an older version
  const row = ({ key, name, unit, of, levels }) => {
    const m = goal.mastery[key];
    const next = m.at.find((n) => m.have < n);
    const pick = (level, label) => {
      const locked = level > m.earned;
      const id = `ms-${key}-${level}`;
      return `<input type="radio" name="${key}" id="${id}" value="${level}"${m.worn === level ? ' checked' : ''}${locked ? ' disabled' : ''}><label for="${id}">${label}${locked ? `<small>${m.at[level - 1] === next ? `${m.have} of ${plural(next, unit)}` : plural(m.at[level - 1], unit)}</small>` : ''}</label>`;
    };
    return `<fieldset class="mastery"><legend>${name}<span>${plural(m.have, unit)} ${of}</span></legend>
      <div class="mastery-picks">${pick(0, 'None')}${levels.map((l, i) => pick(i + 1, l)).join('')}</div></fieldset>`;
  };
  return `<h3>Mastery</h3>
    <div class="yard-ship" data-worn aria-hidden="true">${yardShip(goal, t, fl)}</div>
    <p class="mt-3 mb-0 text-[13.5px] text-muted">Your boat puts on each new effect as you earn it. Choose a different one, or none, whenever you like.</p>
    <div style="--c:${goal.color}">${MASTERY.map(row).join('')}</div>`;
}

// the boat changes at once and the server catches up. picks go one at a time (ordered in api.js),
// so once the newest one is settled the picker shows what the server has
let wearing = 0;
async function wearIt(id, track, level, dlg) {
  const mine = ++wearing;
  const goalNow = () => state.overview?.goals.find((g) => g.id === id);
  const paint = (goal) => {
    const box = $('[data-worn]', dlg);
    if (!goal || !box) return;
    const g = shown(goal);
    const [t, fl] = [tierFor(milesOf(g)), flourishFor(g.streak)];
    box.innerHTML = yardShip(g, t, fl);
    dlg.querySelectorAll('[data-art]').forEach((art) => Number(art.dataset.art) <= t && (art.innerHTML = yardArt(g, Number(art.dataset.art), t, fl)));
    for (const { key } of MASTERY) dlg.querySelector(`#ms-${key}-${goal.mastery[key].worn}`).checked = true;
  };
  const before = goalNow();
  const looks = Object.fromEntries(MASTERY.map(({ key }) => [key, { ...before.mastery[key], worn: Number(dlg.querySelector(`input[name=${key}]:checked`)?.value ?? 0) }]));
  paint({ ...before, mastery: looks });
  // the best one is saved as "always the best", so the next level goes on by itself
  const { have, at } = before.mastery[track];
  const best = level > 0 && level === at.filter((n) => have >= n).length;
  try {
    const overview = await api.setMastery(id, { [track]: best ? null : level });
    setState({ overview });
  } catch (err) {
    toast(err.message, 'danger');
  }
  if (mine === wearing && dlg.dataset.goal === String(id)) paint(goalNow());
}

/** every tier this goal's boat can earn: earned ones ticked, the next with its progress, the rest locked */
export function openShipyard(goal) {
  if (!goal) return;
  const dlg = shipyardDialog();
  dlg.dataset.goal = goal.id;
  const t = tierFor(milesOf(goal));
  const next = nextTier(goal.style, milesOf(goal));
  const fl = flourishFor(goal.streak);
  const path = pathFor(goal.style);
  const TIERS = path.tiers;
  const rows = TIERS.map((tier, i) => {
    const kind = i <= t ? 'earned' : i === t + 1 ? 'next' : 'locked';
    const status = kind === 'earned'
      ? `<span class="yard-tick">${TICK} Earned</span>`
      : kind === 'next'
        ? `<span class="yard-next"><span class="bar" style="--c:${goal.color}"><i style="width:${(next.progress * 100).toFixed(1)}%"></i></span>${miles(next.to_go)} to go</span>`
        : `<span class="yard-lock">${miles(tier.at)}</span>`;
    return `<li class="yard-row ${kind}${tier.rehaul ? ' rehaul' : ''}">
      <div class="yard-art" data-art="${i}">${yardArt(goal, i, t, fl)}</div>
      <div class="min-w-0"><div class="eyebrow">Tier ${i} · ${tier.at ? miles(tier.at) : 'Start'}${tier.rehaul ? ' · <span class="yard-new">New ship</span>' : ''}</div><b>${esc(tier.name)}</b><p>${esc(tier.desc)}</p></div>
      ${status}
    </li>`;
  }).join('');
  dlg.innerHTML = `
    <div class="shipyard">
      <div class="mb-1 flex items-start justify-between gap-4">
        <div><div class="eyebrow mb-2">Shipyard · ${esc(goal.title)} · ${esc(path.name)}</div><h2 id="shipyardTitle">${esc(TIERS[t].name)}</h2>
          <p class="muted mt-2 mb-0">${esc(path.blurb)} ${next ? `${miles(next.to_go)} more and ${next.rehaul ? `this goal sails a whole new ship: the <b>${esc(next.name)}</b>` : `this ship gets <b>${esc(next.name)}</b>`}. It has sailed <b>${miles(milesOf(goal))}</b>.` : `This ship has every upgrade there is, after ${miles(milesOf(goal))}.`}</p></div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-close aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      ${voyagePanel(goal)}
      ${masteryPanel(goal, t, fl)}
      <h3>Upgrades</h3>
      <ol class="yard-list">${rows}</ol>
      <h3>Streak chain</h3>
      <ul class="yard-flourish">${FLOURISHES.map((f, i) => `<li class="${fl > i ? 'earned' : ''}"><b>${esc(f.name)}</b><span>${esc(f.desc)}</span><em>${fl > i ? `${TICK} Earned` : `${goal.streak} of ${f.at} days`}</em></li>`).join('')}</ul>
      <div class="dlg-foot flex justify-end"><button type="button" class="btn btn-primary" data-close>Back to sea</button></div>
    </div>`;
  dlg.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => dlg.close()));
  dlg.onchange = (e) => MASTERY.some((m) => m.key === e.target.name) && wearIt(goal.id, e.target.name, Number(e.target.value), dlg);
  dlg.onclick = (e) => void (e.target === dlg && dlg.close()); // a click on the backdrop. void, because returning false would stop the radios
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0; // open at the top, the intro and the voyage already say what's next
}

// the boat just earned a tier: once the anchor has moved and any zone or anchor-set banner has
// gone, the camera rises to the boat, it sparkles, and a banner says what changed
function celebrateUpgrade(goal, t) {
  const tier = pathFor(goal.style).tiers[t];
  let waited = 0;
  const show = () => {
    if (!root || !scene) return;
    const busyBanner = ['[data-zone-banner]', '[data-goal-banner]'].some((k) => !$(k, root)?.hidden);
    if ((busyBanner || dropping) && waited < 20000) {
      waited += 500;
      return setTimeout(show, 500);
    }
    // you may have moved to another goal, or undone the tick, while this waited
    const now = shown(currentGoal());
    if (now?.id !== goal.id) return void tierWas.set(goal.id, Math.min(t - 1, tierWas.get(goal.id) ?? t));
    if (tierFor(milesOf(now)) < t) return;
    scene.lookAtShip?.();
    setTimeout(() => scene?.celebrateUpgrade({ rehaul: tier.rehaul }), prefersReducedMotion() ? 0 : 700);
    dispatchEvent(new CustomEvent('anchor:upgrade', { detail: { title: goal.title, tier: tier.name } }));
    const el = $('[data-upgrade-banner]', root);
    if (!el) return;
    const next = nextTier(goal.style, milesOf(goal));
    el.innerHTML = `<span class="eyebrow">${tier.rehaul ? 'New ship' : 'Boat upgrade'} · Tier ${t}</span><b>${esc(tier.name)}</b><span>${esc(tier.desc)}${next ? ` Next: ${esc(next.name)} at ${miles(next.at)}.` : ''}</span>`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(celebrateUpgrade.t);
    celebrateUpgrade.t = setTimeout(() => (el.hidden = true), 5200);
  };
  setTimeout(show, prefersReducedMotion() ? 0 : 1400);
}
