import { api } from '../api.js';
import { ANCHOR_STYLES, GOAL_COLOURS, PRIZES, anchorSvg, orbit } from '../anchors/anchors.js';
import { $, $$, WEEKDAYS, addDays, esc, fmt, pct, plural, scheduleText } from '../lib/util.js';
import { miles, milesOf } from '../lib/progression.js';
import { goalHabits, liveGoals, metres, setState, state } from '../state.js';
import { attempt, busy, confirmDialog, deferDelete, guardDraft, toast, undo, working } from '../ui/feedback.js';
import { entryCount, forgetThumbs } from '../ui/logbook.js';
import { voyageLine } from '../ui/voyage.js';
import { canAddWaypoint, finishLine, laurel, thenNow, waypointClick, waypointList } from '../ui/waypoints.js';

const pickArt = (style, colour) => anchorSvg(style, colour, { size: PRIZES.includes(style) ? 48 : 34 });

const PEN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const BIN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13"/></svg>';
const CLOSE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const GRIP = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
const DOTS = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
const PLUS = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 2v10M2 7h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

// placeholder ideas for the goal form, rotated so each new goal suggests something different
const EXAMPLES = [
  ['Become a runner', 'I am someone who moves every day'],
  ['Read more books', 'I am a reader'],
  ['Rested and focused', 'I protect my sleep and my attention'],
  ['Learn the guitar', 'I am a musician who practises a little every day'],
];

let root;

export const goals = {
  eyebrow: () => (state.overview ? `${plural(liveGoals().length, 'anchor')} · ${plural(state.overview.habits.filter((h) => h.active !== false).length, 'habit')}` : 'Goals'),
  title: () => 'Who you’re becoming',
  sub: () => 'Each goal is an anchor. The habits under it are how it sinks.',

  mount(el) {
    root = el;
    root.innerHTML = '<div data-body></div>';
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-new-goal]')) return openGoalDialog();
      if (waypointClick(e)) return;
      const st = e.target.closest('[data-status]');
      if (st) {
        st.closest('details')?.removeAttribute('open');
        if (st.dataset.status === 'paused') return openPauseDialog(Number(st.dataset.goal));
        return setStatus(Number(st.dataset.goal), st.dataset.status);
      }
      const eg = e.target.closest('[data-edit-goal]');
      if (eg) return openGoalDialog(Number(eg.dataset.editGoal));
      const dg = e.target.closest('[data-del-goal]');
      if (dg) return deleteGoal(Number(dg.dataset.delGoal));
      const nh = e.target.closest('[data-new-habit]');
      if (nh) return openHabitDialog(null, { goalId: Number(nh.dataset.newHabit) });
      const eh = e.target.closest('[data-edit]');
      if (eh) return openHabitDialog(Number(eh.dataset.edit));
      const dh = e.target.closest('[data-del]');
      if (dh) return deleteHabit(Number(dh.dataset.del));
      const open = e.target.closest('[data-open-goal]');
      if (open) {
        setState({ goalId: Number(open.dataset.openGoal) });
        location.hash = '#today';
      }
    });
    // close a goal's menu when clicking elsewhere
    document.addEventListener('click', closeMenus);
    root.addEventListener('toggle', placeMenu, true); // toggle doesn't bubble
    setupReorder(root);
  },

  unmount() {
    document.removeEventListener('click', closeMenus);
  },

  update() {
    const ov = state.overview;
    if (!root || !ov) return;
    const body = $('[data-body]', root);
    if (!ov.goals.length) {
      body.innerHTML = `
        <div class="empty">
          ${orbit({ style: 'classic', color: '#D4B26A' }, { size: 92 })}
          <h3 class="mt-6">Set your first anchor</h3>
          <p>Start with who you want to become, like <i>Become a runner</i> or <i>Read more books</i>. Then hang a few small habits off it. Every habit you hold drops that anchor deeper.</p>
          <button class="btn btn-primary" data-new-goal>${PLUS}New goal</button>
        </div>`;
      return;
    }
    const live = liveGoals();
    const done = ov.goals.filter((g) => g.status === 'completed');
    const archived = ov.goals.filter((g) => g.status === 'archived');
    body.innerHTML = `
      <div class="mb-6 flex items-center justify-between gap-4">
        <p class="m-0 text-sm text-faint">${live.length > 1 ? 'Drag the handles<span class="[@media(hover:none)]:hidden"> (or focus one and use the arrow keys)</span> to reorder.' : ''}</p>
        <button class="btn btn-primary" data-new-goal>${PLUS}New goal</button>
      </div>
      <div data-goal-list>${live.map((g) => goalSection(g, ov.today)).join('') || '<p class="muted">Every goal is completed or archived. Set a new anchor, or bring one back below.</p>'}</div>
      ${done.length ? `<details class="shelf-sec" open><summary class="eyebrow mb-4">Completed · ${done.length} on the trophy shelf</summary>${done.map(shelved).join('')}</details>` : ''}
      ${archived.length ? `<details class="shelf-sec"><summary class="eyebrow mb-4">Archived · ${archived.length}</summary>${archived.map(shelved).join('')}</details>` : ''}`;
  },
};

// opens upward when the bottom of the screen (or the phone's tab bar) would cover it
function placeMenu(e) {
  if (!e.target.matches?.('details.menu[open]')) return;
  const list = $('.menu-list', e.target);
  list.classList.remove('up');
  const r = list.getBoundingClientRect();
  if (r.bottom > innerHeight - (innerWidth < 821 ? 74 : 10) && r.top > r.height + 50) list.classList.add('up');
}

function closeMenus(e) {
  root?.querySelectorAll('details.menu[open]').forEach((d) => !d.contains(e.target) && d.removeAttribute('open'));
}

function goalMenu(g) {
  const items = [];
  if (g.status === 'paused') items.push(['active', 'Resume']);
  else if (g.status === 'active' || !g.status) items.push(['paused', 'Pause (nothing due, streaks wait)…']);
  if (g.status !== 'completed') items.push(['completed', 'Mark as completed']);
  if (g.status !== 'archived') items.push(['archived', 'Archive (hide, keep history)']);
  if (g.status === 'completed' || g.status === 'archived') items.unshift(['active', 'Make active again']);
  return `<details class="menu" data-goal-menu="${g.id}"><summary class="icon-btn" aria-label="More for ${esc(g.title)}" title="Pause, complete or archive">${DOTS}</summary>
    <div class="menu-list">
      ${items.map(([st, label]) => `<button type="button" data-status="${st}" data-goal="${g.id}">${label}</button>`).join('')}
      <button type="button" data-pick-then-now="${g.id}">Then and now photos…</button>
      ${g.entries ? `<button type="button" data-zip="${g.id}">Download its logbook…</button>` : ''}
      <button type="button" class="danger" data-del-goal="${g.id}">Delete for good</button>
    </div></details>`;
}

const laurelTag = `<span class="laurel" title="Completed after 12 or more weeks on course">${laurel()}Laurel</span>`;

// completed and archived goals: a compact row with their final depth
function shelved(g) {
  return `<div class="hl" style="--c:${g.color};grid-template-columns:auto minmax(0,1fr) auto">
    ${anchorSvg(g.style, g.color, { size: 26, shadow: false })}
    <div class="min-w-0"><div class="truncate font-semibold">${esc(g.title)}</div>
      <div class="text-[13px] text-faint">${metres(g.depth)} · ${miles(milesOf(g))} sailed${g.completed_on ? ` · completed ${fmt(g.completed_on, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</div>
      ${g.laurel_on ? laurelTag : ''}${g.waypoints?.length ? `<div class="text-[13px] text-faint">${g.waypoints.filter((w) => w.reached_on).length} of ${plural(g.waypoints.length, 'waypoint')} reached</div>` : ''}${thenNow(g)}</div>
    <div class="actions flex">${goalMenu(g)}</div>
  </div>`;
}

function goalSection(g, today) {
  const habits = goalHabits(g).sort((a, b) => g.habit_ids.indexOf(a.id) - g.habit_ids.indexOf(b.id));
  const z = g.zone;
  return `<article class="goal-sec${g.status === 'paused' ? ' paused' : ''}" style="--c:${g.color}" data-goal-item="${g.id}">
    <button class="cursor-pointer self-start border-0 bg-transparent p-0" data-open-goal="${g.id}" title="Show this anchor on Today" aria-label="Show ${esc(g.title)} on Today">${orbit(g, { size: 104, frac: z.progress, width: 4 })}</button>
    <div class="min-w-0">
      <div class="goal-head flex items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="eyebrow">${g.status === 'paused' ? '<span class="status-tag mr-2">Paused</span>' : ''}<span class="gold">${metres(g.depth)}</span> · ${esc(z.name)}${z.next ? `<span class="to-next"> · ${metres(z.to_next)} to the ${esc(z.next)}</span>` : ''}${g.paused_until ? ` · back ${fmt(g.paused_until)}` : ''}</div>
          <h2 class="title-lg mt-2.5">${esc(g.title)}</h2>
          ${g.identity ? `<p class="identity mt-2 text-[15.5px]">${esc(g.identity)}</p>` : ''}
        </div>
        <div class="actions flex flex-none items-center">
          <button class="drag" data-drag="goal" data-id="${g.id}" aria-label="Move ${esc(g.title)}. Use the up and down arrow keys" title="Drag to reorder">${GRIP}</button>
          <button class="icon-btn" data-edit-goal="${g.id}" aria-label="Edit ${esc(g.title)}" title="Edit goal">${PEN}</button>
          ${goalMenu(g)}
        </div>
      </div>
      ${g.laurel_on ? laurelTag : ''}
      ${habits.length ? voyageLine(g) : ''}
      ${finishLine(g)}
      <ul class="m-0 mt-6 list-none p-0" data-habit-list="${g.id}">
        ${habits.length ? habits.map((h) => habitRow(h, today)).join('') : '<li class="hl" style="grid-template-columns:1fr"><span class="muted">No habits yet. What does someone like this do every day?</span></li>'}
      </ul>
      ${waypointList(g)}
      <div class="mt-5 flex flex-wrap gap-x-7 gap-y-3"><button class="linkish" data-new-habit="${g.id}">+ Add a habit</button>${canAddWaypoint(g) ? `<button class="linkish" data-new-waypoint="${g.id}">+ Add a waypoint</button>` : ''}</div>
      ${thenNow(g)}
    </div>
  </article>`;
}

function habitRow(h, today) {
  const tag = h.end && h.end < today ? '<span class="tag">Ended</span>' : h.start > today ? '<span class="tag">Upcoming</span>' : '';
  const extras = [
    h.per_week || (h.days && h.days.length < 7) ? `<span class="font-semibold">${esc(scheduleText(h.days, h.per_week))}</span>` : '',
    h.target ? `${h.target}${h.unit ? ` ${esc(h.unit)}` : ''} a day` : '',
    h.remind_at ? `Reminder ${h.remind_at}` : '',
  ].filter(Boolean).join(' · ');
  return `<li class="hl" data-habit-item="${h.id}">
    <button class="drag" data-drag="habit" data-id="${h.id}" aria-label="Move ${esc(h.title)}. Use the up and down arrow keys" title="Drag to reorder">${GRIP}</button>
    <div class="min-w-0"><div class="truncate font-semibold">${esc(h.title)} ${tag}</div>
      <div class="truncate text-[13px] text-faint">${extras ? `${extras} · ` : ''}${h.notes ? esc(h.notes) : h.end ? `${fmt(h.start)} to ${fmt(h.end)}` : `Since ${fmt(h.start, { day: 'numeric', month: 'short', year: 'numeric' })}`}</div></div>
    <div class="text-right whitespace-nowrap max-sm:hidden"><span class="minibar"><i style="width:${h.rate30 == null ? 0 : Math.round(h.rate30 * 100)}%"></i></span><b class="num text-[14px]">${pct(h.rate30)}</b><span class="eyebrow block">${h.per_week ? `${h.streak} in a row` : `${h.streak}-day streak`}</span></div>
    <div class="acts flex whitespace-nowrap">
      <button class="icon-btn" data-edit="${h.id}" aria-label="Edit ${esc(h.title)}" title="Edit">${PEN}</button>
      <button class="icon-btn" data-del="${h.id}" aria-label="Delete ${esc(h.title)}" title="Delete">${BIN}</button>
    </div>
  </li>`;
}

async function deleteGoal(id) {
  const g = state.overview.goals.find((x) => x.id === id);
  if (!g) return;
  const n = g.habit_ids.length;
  const ok = await confirmDialog({
    title: `Delete “${g.title}”?`,
    body: `This removes the goal${n ? `, its ${plural(n, 'habit')} and every day you logged for them` : ''}${g.entries ? `, ${entryCount(g.entries)} in the logbook with ${g.entries === 1 ? 'its' : 'their'} files` : ''}, and its ${metres(g.depth)} of depth and ${miles(milesOf(g))}. To keep the history, archive it or mark it completed instead.`,
    confirm: 'Delete goal',
  });
  if (!ok) return;
  deferDelete({
    message: `Deleted “${g.title}”`,
    hide: (ov) => ({ ...ov, goals: ov.goals.filter((x) => x.id !== id), habits: ov.habits.filter((h) => h.goal_id !== id) }),
    commit: async () => {
      setState({ overview: await api.deleteGoal(id) });
      if (g.entries) forgetThumbs();
    },
    restore: async () => setState({ overview: await api.overview() }),
  });
}

async function setStatus(id, status) {
  const g = state.overview.goals.find((x) => x.id === id);
  if (!g) return;
  // the menu has closed by now, so the toast says it's happening
  const doing = { active: `Resuming “${g.title}”…`, paused: `Pausing “${g.title}”…`, completed: `Completing “${g.title}”…`, archived: `Archiving “${g.title}”…` };
  const note = working(doing[status]);
  try {
    setState({ overview: await api.setGoalStatus(id, status) });
  } catch (err) {
    return note.fail(err.message);
  }
  const goalNow = () => state.overview.goals.find((x) => x.id === id);
  const words = { active: `“${g.title}” is active again`, paused: `Paused “${g.title}”. Nothing is due until you resume it`, completed: `“${g.title}” is on the trophy shelf${goalNow()?.laurel_on && !g.laurel_on ? '. It earned a laurel and 250 miles' : ''}`, archived: `Archived “${g.title}”` };
  note.done(words[status], 'ok', { action: { label: 'Undo', run: () => undo(async () => setState({ overview: await api.restoreGoal(g) })) } });
}

// a pause has dates, so the days it covers never count as missed. it can start up to two weeks
// back for days that already got away, and end by itself
function openPauseDialog(id) {
  const ov = state.overview;
  const goal = ov.goals.find((g) => g.id === id);
  if (!goal) return;
  const others = liveGoals().filter((g) => g.id !== id && g.status !== 'paused');
  let dlg = $('#pauseDlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    dlg.id = 'pauseDlg';
    dlg.setAttribute('aria-labelledby', 'pauseTitle');
    document.body.append(dlg);
  }
  dlg.innerHTML = `
    <form novalidate>
      <div class="mb-2 flex items-start justify-between gap-4">
        <div class="min-w-0"><div class="eyebrow mb-2">Pause</div><h2 id="pauseTitle" class="wrap-anywhere">Rest “${esc(goal.title)}”</h2></div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-cancel aria-label="Close">${CLOSE}</button>
      </div>
      <p class="muted mt-0 mb-6">Nothing is due while a goal rests. Its streaks wait and its boat keeps every mile.</p>
      <div class="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <div class="field"><label for="pFrom">First day off</label><input class="input" type="date" id="pFrom" min="${addDays(ov.today, -14)}" max="${ov.today}" value="${ov.today}" required>
          <span class="hint">Up to two weeks back, if you were ill or away.</span></div>
        <div class="field"><label for="pUntil">Day you’re back <span class="opt">(optional)</span></label><input class="input" type="date" id="pUntil" min="${addDays(ov.today, -13)}" max="${addDays(ov.today, 365)}">
          <span class="hint">Leave it empty to resume when you’re ready.</span></div>
      </div>
      ${others.length ? `<label class="mt-1 mb-4 flex items-center gap-3 text-sm"><input type="checkbox" id="pAll"> Pause my other ${plural(others.length, 'goal')} too</label>` : ''}
      <p class="err" role="alert"></p>
      <div class="dlg-foot flex justify-end gap-2">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">Pause</button>
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const submit = form.querySelector('[type=submit]');
  guardDraft(dlg, form);
  const past = () => !!$('#pUntil', form).value && $('#pUntil', form).value <= ov.today;
  form.addEventListener('input', () => (submit.textContent = past() ? 'Excuse those days' : 'Pause'));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const all = !!$('#pAll', form)?.checked;
    const until = $('#pUntil', form).value || null;
    const excused = past();
    const free = busy(submit, excused ? 'Excusing…' : 'Pausing…');
    if (!free) return;
    const next = await attempt(
      () => api.pauseGoals({ goal_ids: [id, ...(all ? others.map((g) => g.id) : [])], from: $('#pFrom', form).value, until }),
      { errorEl: form.querySelector('.err') },
    );
    free();
    if (!next) return;
    dlg.close();
    setState({ overview: next });
    const what = all ? 'your goals' : `“${goal.title}”`;
    toast(excused ? `Those days won’t count as missed for ${what}` : `Paused ${what}${until ? ` until ${fmt(until)}` : '. Nothing is due until you resume'}`, 'ok', {
      action: {
        label: 'Undo',
        run: () => undo(async () => {
          let back;
          for (const g of [goal, ...(all ? others : [])]) back = await api.restoreGoal(g);
          setState({ overview: back });
        }),
      },
    });
  };
  // the menu that opened this is closed by now, so hand the focus back to its button
  dlg.onclose = () => root && $(`[data-goal-item="${id}"] details.menu summary`, root)?.focus();
  dlg.showModal();
  $('#pFrom', form).focus();
}

// ---------- reordering: drag a handle, or focus it and press the arrow keys ----------
function setupReorder(el) {
  let drag = null; // { kind, item, id: the pointer's, from, y, moved, over, after }
  const listOf = (kind, item) => (kind === 'goal' ? $('[data-goal-list]', el) : item.parentElement);
  const itemOf = (kind, node) => node.closest(kind === 'goal' ? '[data-goal-item]' : '[data-habit-item]');
  const ids = (kind, list) => $$(kind === 'goal' ? ':scope > [data-goal-item]' : ':scope > [data-habit-item]', list).map((n) => Number(n.dataset[kind === 'goal' ? 'goalItem' : 'habitItem']));

  let latest = 0;
  async function save(kind, order) {
    const mine = ++latest;
    const note = working('Saving the new order…', { delay: 400 });
    const ov = await attempt(() => (kind === 'goal' ? api.orderGoals(order) : api.orderHabits(order)));
    note.close();
    if (mine !== latest) return; // moved again since: that answer is on its way
    if (ov) setState({ overview: ov });
    else goals.update(); // didn't save, so put it back where it was
  }

  // pointer events instead of the browser's own drag and drop, which phones don't start from a touch
  const unmark = () => $$('.drop-before, .drop-after', el).forEach((n) => n.classList.remove('drop-before', 'drop-after'));
  const mark = () => {
    unmark();
    const rows = [...listOf(drag.kind, drag.item).children].filter((n) => n === itemOf(drag.kind, n)).map((n) => [n, n.getBoundingClientRect()]);
    // past either end of the list means first or last
    const [over] = drag.y < rows[0][1].top ? rows[0] : rows.findLast(([, r]) => drag.y >= r.top) ?? rows.at(-1);
    drag.over = over === drag.item ? null : over;
    if (!drag.over) return;
    // it takes the place of the one it's over. waiting for the halfway line felt stuck on tall goals
    drag.after = !!(drag.item.compareDocumentPosition(drag.over) & Node.DOCUMENT_POSITION_FOLLOWING);
    drag.over.classList.add(drag.after ? 'drop-after' : 'drop-before');
  };
  // held near the top or bottom of the screen, the page scrolls along
  const creep = () => {
    if (!drag) return;
    const by = drag.y < 90 ? -9 : drag.y > innerHeight - 130 ? 9 : 0;
    if (by && drag.moved) {
      scrollBy({ top: by, behavior: 'instant' });
      mark();
    }
    requestAnimationFrame(creep);
  };
  const stop = (dropped) => {
    if (!drag) return;
    const { kind, item, over, after } = drag;
    drag = null;
    item.classList.remove('dragging');
    unmark();
    if (!dropped || !over) return;
    after ? over.after(item) : over.before(item);
    save(kind, ids(kind, listOf(kind, item)));
  };
  el.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('[data-drag]');
    if (!handle || e.button || drag) return;
    handle.setPointerCapture(e.pointerId);
    drag = { kind: handle.dataset.drag, item: itemOf(handle.dataset.drag, handle), id: e.pointerId, from: e.clientY, y: e.clientY };
    requestAnimationFrame(creep);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id) return;
    drag.y = e.clientY;
    if (!drag.moved && Math.abs(drag.y - drag.from) < 5) return;
    drag.moved = true;
    drag.item.classList.add('dragging');
    mark();
  });
  el.addEventListener('pointerup', (e) => e.pointerId === drag?.id && stop(true));
  el.addEventListener('pointercancel', (e) => e.pointerId === drag?.id && stop(false));
  el.addEventListener('keydown', (e) => {
    const handle = e.target.closest('[data-drag]');
    if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const kind = handle.dataset.drag;
    const list = listOf(kind, itemOf(kind, handle));
    const order = ids(kind, list);
    const i = order.indexOf(Number(handle.dataset.id));
    const j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= order.length) return;
    // move it now, like a drop does, and save behind it
    const item = itemOf(kind, handle);
    const other = itemOf(kind, $(`[data-drag="${kind}"][data-id="${order[j]}"]`, list));
    j < i ? other.before(item) : other.after(item);
    handle.focus();
    save(kind, ids(kind, list)).then(() => root && document.activeElement === document.body && $(`[data-drag="${kind}"][data-id="${handle.dataset.id}"]`, root)?.focus());
  });
}

async function deleteHabit(id) {
  const h = state.overview.habits.find((x) => x.id === id);
  if (!h) return;
  // no confirm: the Undo on the toast covers a slip
  deferDelete({
    message: h.done.length ? `Deleted “${h.title}” and its ${plural(h.done.length, 'logged day')}` : `Deleted “${h.title}”`,
    hide: (ov) => ({ ...ov, habits: ov.habits.filter((x) => x.id !== id) }),
    commit: async () => setState({ overview: await api.deleteHabit(id) }),
    restore: async () => setState({ overview: await api.overview() }),
  });
}

// ---------- the goal creation screen ----------
const unlocks = (a) => (a.what === 'days' ? `${plural(a.need, 'day')} with a logbook entry` : `${plural(a.need, 'week')} on course in one goal`);
export function openGoalDialog(id) {
  const dlg = $('#goalDlg');
  const ov = state.overview;
  const editing = id ? ov.goals.find((g) => g.id === id) : null;
  const used = new Set(ov.goals.map((g) => g.color.toUpperCase()));
  const colour = editing ? editing.color.toUpperCase() : GOAL_COLOURS.find((c) => !used.has(c.toUpperCase())) || GOAL_COLOURS[0];
  // earned anchors: shown as a silhouette with how far along they are until they unlock
  const locked = (s) => (s === editing?.style ? null : (ov.anchors ?? []).find((a) => a.style === s && !a.unlocked));
  const usedStyles = new Set(ov.goals.map((g) => g.style));
  const style = editing ? editing.style : Object.keys(ANCHOR_STYLES).find((s) => !usedStyles.has(s) && !locked(s)) || 'classic';
  const example = EXAMPLES[ov.goals.length % EXAMPLES.length];

  dlg.innerHTML = `
    <form novalidate>
      <div class="mb-5 flex items-start justify-between gap-4">
        <div>
          <div class="eyebrow mb-2">${editing ? 'Goal' : 'New goal'}</div>
          <h2 id="goalDlgTitle">${editing ? 'Edit goal' : 'Set a new anchor'}</h2>
          <p class="m-0 mt-1 text-sm text-muted">${editing ? 'Change how this anchor looks or what it stands for.' : 'A goal is who you want to become. Habits under it are how you get there.'}</p>
        </div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-cancel aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <div class="goal-form">
        <div>
          <div class="field"><label for="gTitle">Who do you want to become?</label><input class="input" type="text" id="gTitle" maxlength="80" required placeholder="${esc(example[0])}"></div>
          <div class="field"><label for="gIdentity">Say it as who you are <span class="opt">(optional)</span></label><input class="input" type="text" id="gIdentity" maxlength="160" placeholder="${esc(example[1])}">
            <span class="hint">Each habit you hold is a vote for this person.</span></div>
          <div class="field"><span class="lbl" id="styleLbl">Anchor</span>
            <div class="style-pick" role="radiogroup" aria-labelledby="styleLbl" style="--c:${colour}">
              ${Object.entries(ANCHOR_STYLES).map(([k, label]) => `<input type="radio" name="gstyle" id="st-${k}" value="${k}"${k === style ? ' checked' : ''}${locked(k) ? ' disabled' : ''}><label for="st-${k}" data-style="${k}"${locked(k) ? ` class="locked" title="Unlocks after ${unlocks(locked(k))}"` : ''}>${pickArt(k, colour)}${label}${locked(k) ? `<small>${locked(k).have} of ${plural(locked(k).need, locked(k).what === 'days' ? 'day' : 'week')}</small>` : ''}</label>`).join('')}
            </div>
            ${(ov.anchors ?? []).some((a) => locked(a.style)) ? `<span class="hint">The dashed ones are earned and then yours for good. Weeks are weeks on course in one goal${(ov.anchors ?? []).some((a) => a.what === 'days' && locked(a.style)) ? ', and days are days with a logbook entry in any goal' : ''}.</span>` : ''}
          </div>
          <div class="field"><span class="lbl" id="colourLbl">Colour</span>
            <div class="swatches" role="radiogroup" aria-labelledby="colourLbl">
              ${GOAL_COLOURS.map((c, i) => `<input type="radio" name="gcolor" id="gc${i}" value="${c}"${c.toUpperCase() === colour ? ' checked' : ''}><label for="gc${i}" style="--c:${c}"><span class="sr-only">Colour ${i + 1}</span></label>`).join('')}
            </div>
          </div>
          <div class="field"><label for="gTarget">Finish line <span class="opt">(optional)</span></label><input class="input !w-auto" type="date" id="gTarget" min="${addDays(ov.today, 1)}" max="${addDays(ov.today, 3650)}">
            <span class="hint">A date to aim for. Moving it or missing it costs nothing.</span></div>
          ${editing ? '' : `
          <div class="field mb-2"><span class="lbl">First habits <span class="opt">(optional, you can add more later)</span></span>
            <div class="grid gap-2" data-starters>
              <input class="input" type="text" maxlength="120" placeholder="Something small you'll do most days">
              <input class="input" type="text" maxlength="120" placeholder="Another one, if you like">
            </div>
            <button type="button" class="linkish mt-1 justify-self-start text-sm" data-more>+ Another habit</button>
          </div>`}
        </div>
        <div class="max-[759px]:order-first max-[759px]:mb-4">
          <div class="preview" aria-hidden="true">
            <div data-pv-anchor></div>
            <h3 data-pv-title></h3>
            <p data-pv-identity></p>
          </div>
        </div>
      </div>
      <div class="dlg-foot flex flex-wrap items-center justify-end gap-2">
        <p class="err m-0 mr-auto" role="alert"></p>
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Drop anchor'}</button>
      </div>
    </form>`;

  const form = dlg.querySelector('form');
  $('#gTitle', form).value = editing?.title ?? '';
  $('#gIdentity', form).value = editing?.identity ?? '';
  $('#gTarget', form).value = editing?.target_on ?? '';

  const picked = () => ({
    style: form.querySelector('input[name=gstyle]:checked')?.value ?? 'classic',
    color: form.querySelector('input[name=gcolor]:checked')?.value ?? GOAL_COLOURS[0],
  });
  function preview() {
    const { style: s, color: c } = picked();
    $('[data-pv-anchor]', form).innerHTML = orbit({ style: s, color: c }, { size: 150, width: 3 });
    $('[data-pv-title]', form).textContent = $('#gTitle', form).value.trim() || 'Your goal';
    const who = $('#gIdentity', form).value.trim();
    $('[data-pv-identity]', form).textContent = who || 'I am someone who…';
    $('[data-pv-identity]', form).classList.toggle('ph', !who);
    const pick = form.querySelector('.style-pick');
    if (pick.style.getPropertyValue('--c') !== c) {
      pick.style.setProperty('--c', c);
      pick.querySelectorAll('label').forEach((l) => (l.querySelector('svg').outerHTML = pickArt(l.dataset.style, c)));
    }
  }
  form.addEventListener('input', preview);
  form.addEventListener('change', preview);
  preview();

  form.querySelector('[data-more]')?.addEventListener('click', (e) => {
    const box = $('[data-starters]', form);
    if (box.children.length >= 5) return;
    const input = document.createElement('input');
    Object.assign(input, { className: 'input', type: 'text', maxLength: 120, placeholder: 'Another small habit' });
    box.append(input);
    input.focus();
    if (box.children.length >= 5) e.currentTarget.hidden = true;
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = form.querySelector('.err');
    const data = {
      title: $('#gTitle', form).value.trim(),
      identity: $('#gIdentity', form).value.trim(),
      target_on: $('#gTarget', form).value || null,
      ...picked(),
    };
    if (!data.title) return ((err.textContent = 'Name the goal: who do you want to become?'), $('#gTitle', form).focus());
    if (!editing) data.habits = [...form.querySelectorAll('[data-starters] input')].map((i) => i.value.trim()).filter(Boolean);
    const free = busy(form.querySelector('[type=submit]'), editing ? 'Saving…' : 'Dropping anchor…');
    if (!free) return;
    const next = await attempt(() => (editing ? api.updateGoal(editing.id, data) : api.createGoal(data)), { errorEl: err });
    free();
    if (!next) return;
    if (form.isConnected) dlg.close(); // unless it was closed and another one opened while this saved
    setState({ overview: next, ...(next.created ? { goalId: next.created } : {}) });
    toast(editing ? `Saved “${data.title}”` : `Anchor set: ${data.title}`, 'ok');
  };

  guardDraft(dlg, form);
  dlg.showModal();
  $('#gTitle', form).focus();
}

// ---------- habits ----------
export function openHabitDialog(id, { goalId } = {}) {
  const dlg = $('#habitDlg');
  const ov = state.overview;
  const editing = id ? ov.habits.find((h) => h.id === id) : null;
  if (!ov.goals.length) return openGoalDialog();
  const selected = editing?.goal_id ?? goalId ?? state.goalId ?? ov.goals[0].id;
  const days = editing?.days ?? [0, 1, 2, 3, 4, 5, 6];
  const flexible = !!editing?.per_week;

  dlg.innerHTML = `
    <form novalidate>
      <div class="mb-6 flex items-start justify-between gap-4">
        <div><div class="eyebrow mb-2">Habit</div><h2 id="habitDlgTitle">${editing ? 'Edit habit' : 'New habit'}</h2></div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-cancel aria-label="Close">${CLOSE}</button>
      </div>
      <div class="field"><label for="hTitle">Habit</label><input class="input" type="text" id="hTitle" maxlength="120" required placeholder="Small and specific, like 'Read 10 pages'"></div>
      <div class="field"><label for="hGoal">Builds towards</label>
        <select class="input" id="hGoal">${ov.goals.filter((g) => liveGoals().includes(g) || g.id === selected).map((g) => `<option value="${g.id}"${g.id === selected ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="hNotes">Notes <span class="opt">(optional)</span></label><input class="input" type="text" id="hNotes" maxlength="500" placeholder="When, where, or a two-minute version for hard days"></div>
      <div class="field"><span class="lbl" id="hDaysLbl">How often?</span>
        <div class="seg mb-2.5 justify-self-start" role="radiogroup" aria-labelledby="hDaysLbl">
          <label><input class="sr-only" type="radio" name="sched" value="days"${flexible ? '' : ' checked'}>On set days</label>
          <label><input class="sr-only" type="radio" name="sched" value="week"${flexible ? ' checked' : ''}>Times a week</label>
        </div>
        <div data-sched-week${flexible ? '' : ' hidden'}>
          <label class="flex items-center gap-3 text-sm"><select class="input !w-auto" id="hPerWeek">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${(editing?.per_week ?? 3) === n ? ' selected' : ''}>${n}</option>`).join('')}</select> times a week, any days</label>
          <span class="hint mt-2 block">It only counts as missed once there aren't enough days left in the week.</span>
        </div>
        <div data-sched-days${flexible ? ' hidden' : ''}>
        <div class="days-pick" role="group" aria-label="Days of the week">
          ${WEEKDAYS.map((d, i) => `<input type="checkbox" id="hd${i}" value="${i}"${days.includes(i) ? ' checked' : ''}><label for="hd${i}">${d}</label>`).join('')}
        </div>
        <div class="days-quick"><button type="button" class="linkish" data-days="0,1,2,3,4,5,6">Every day</button><button type="button" class="linkish" data-days="0,1,2,3,4">Weekdays</button><button type="button" class="linkish" data-days="5,6">Weekends</button></div>
        <span class="hint">Other days are rest days. They never break a streak, and holding the habit on one still counts.</span>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div class="field"><label for="hTarget">Daily target <span class="opt">(optional)</span></label><input class="input" type="number" inputmode="numeric" min="1" max="100000" id="hTarget" placeholder="e.g. 20"></div>
        <div class="field"><label for="hUnit">Unit</label><input class="input" type="text" id="hUnit" maxlength="24" placeholder="pages, glasses, minutes"></div>
      </div>
      <p class="-mt-2 mb-4 text-[12.5px] text-faint">With a target, a part-done day still drops the anchor part of the way.</p>
      <div class="field"><label for="hRemind">Reminder <span class="opt">(optional)</span></label><input class="input !w-auto" type="time" id="hRemind">
        <span class="hint">A notification at this time if it isn't held yet. Turn notifications on in Settings.</span></div>
      <div class="grid grid-cols-2 gap-3">
        <div class="field"><label for="hStart">Start date</label><input class="input" type="date" id="hStart" required></div>
        <div class="field"><label for="hEnd">End date <span class="opt">(optional)</span></label><input class="input" type="date" id="hEnd"></div>
      </div>
      <div class="dlg-foot flex flex-wrap items-center justify-end gap-2">
        <p class="err m-0 mr-auto" role="alert"></p>
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Add habit'}</button>
      </div>
    </form>`;

  const form = dlg.querySelector('form');
  $('#hTitle', form).value = editing?.title ?? '';
  $('#hNotes', form).value = editing?.notes ?? '';
  $('#hStart', form).value = editing?.start ?? ov.today;
  $('#hEnd', form).value = editing?.end ?? '';
  $('#hTarget', form).value = editing?.target ?? '';
  $('#hUnit', form).value = editing?.unit ?? '';
  $('#hRemind', form).value = editing?.remind_at ?? '';
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'sched') return;
    const week = e.target.value === 'week';
    $('[data-sched-week]', form).hidden = !week;
    $('[data-sched-days]', form).hidden = week;
  });
  form.querySelectorAll('[data-days]').forEach(
    (b) =>
      (b.onclick = () => {
        const pick = b.dataset.days.split(',').map(Number);
        form.querySelectorAll('.days-pick input').forEach((i) => (i.checked = pick.includes(Number(i.value))));
      }),
  );

  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = form.querySelector('.err');
    const data = {
      title: $('#hTitle', form).value.trim(),
      days: [...form.querySelectorAll('.days-pick input:checked')].map((i) => Number(i.value)),
      per_week: form.querySelector('input[name=sched]:checked').value === 'week' ? Number($('#hPerWeek', form).value) : null,
      target: $('#hTarget', form).value ? Number($('#hTarget', form).value) : null,
      unit: $('#hUnit', form).value.trim(),
      remind_at: $('#hRemind', form).value || null,
      goal_id: Number($('#hGoal', form).value),
      notes: $('#hNotes', form).value.trim(),
      start: $('#hStart', form).value,
      end: $('#hEnd', form).value || null,
    };
    if (!data.title) return ((err.textContent = 'Give the habit a name.'), $('#hTitle', form).focus());
    if (!data.per_week && !data.days.length) return ((err.textContent = 'Pick at least one day of the week.'), $('#hd0', form).focus());
    if (!data.start) return ((err.textContent = 'Pick a start date.'), $('#hStart', form).focus());
    if (data.end && data.end < data.start) {
      err.textContent = 'The end date needs to be on or after the start date.';
      return $('#hEnd', form).focus();
    }
    const free = busy(form.querySelector('[type=submit]'), editing ? 'Saving…' : 'Adding habit…');
    if (!free) return;
    const save = () => (editing ? api.updateHabit(editing.id, data) : api.createHabit(data));
    const next = await attempt(async () => {
      try {
        return await save();
      } catch (e) {
        if (e.field !== 'history') throw e;
        // the new dates leave logged days outside them, and those would be gone for good
        if (!(await confirmDialog({ title: 'Remove logged days?', body: e.message, confirm: 'Change the dates anyway' }))) return null;
        data.drop_logs = true;
        return save();
      }
    }, { errorEl: err });
    free();
    if (!next) return;
    if (form.isConnected) dlg.close(); // unless it was closed and another one opened while this saved
    setState({ overview: next });
    toast(editing ? `Saved “${data.title}”` : `Added “${data.title}”`, 'ok');
  };

  guardDraft(dlg, form);
  dlg.showModal();
  $('#hTitle', form).focus();
}
