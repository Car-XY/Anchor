import { api } from '../api.js';
import { ANCHOR_STYLES, GOAL_COLOURS, anchorSvg, orbit } from '../anchors/anchors.js';
import { $, $$, WEEKDAYS, esc, fmt, pct, plural, scheduleText } from '../lib/util.js';
import { goalHabits, liveGoals, metres, setState, state } from '../state.js';
import { attempt, confirmDialog, deferDelete, toast } from '../ui/feedback.js';

const PEN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const BIN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13"/></svg>';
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
      const st = e.target.closest('[data-status]');
      if (st) {
        st.closest('details')?.removeAttribute('open');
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
        <p class="m-0 text-sm text-faint">${live.length > 1 ? 'Drag the handles (or focus one and use the arrow keys) to reorder.' : ''}</p>
        <button class="btn btn-primary" data-new-goal>${PLUS}New goal</button>
      </div>
      <div data-goal-list>${live.map((g) => goalSection(g, ov.today)).join('') || '<p class="muted">Every goal is completed or archived. Set a new anchor, or bring one back below.</p>'}</div>
      ${done.length ? `<details class="shelf-sec" open><summary class="eyebrow mb-4">Completed · ${done.length} on the trophy shelf</summary>${done.map(shelved).join('')}</details>` : ''}
      ${archived.length ? `<details class="shelf-sec"><summary class="eyebrow mb-4">Archived · ${archived.length}</summary>${archived.map(shelved).join('')}</details>` : ''}`;
  },
};

function closeMenus(e) {
  root?.querySelectorAll('details.menu[open]').forEach((d) => !d.contains(e.target) && d.removeAttribute('open'));
}

function goalMenu(g) {
  const items = [];
  if (g.status === 'paused') items.push(['active', 'Resume']);
  else if (g.status === 'active' || !g.status) items.push(['paused', 'Pause (nothing due, streaks wait)']);
  if (g.status !== 'completed') items.push(['completed', 'Mark as completed']);
  if (g.status !== 'archived') items.push(['archived', 'Archive (hide, keep history)']);
  if (g.status === 'completed' || g.status === 'archived') items.unshift(['active', 'Make active again']);
  return `<details class="menu"><summary class="icon-btn" aria-label="More for ${esc(g.title)}" title="Pause, complete or archive">${DOTS}</summary>
    <div class="menu-list" role="menu">
      ${items.map(([st, label]) => `<button type="button" role="menuitem" data-status="${st}" data-goal="${g.id}">${label}</button>`).join('')}
      <button type="button" role="menuitem" class="danger" data-del-goal="${g.id}">Delete for good</button>
    </div></details>`;
}

// completed and archived goals: a compact row with their final depth
function shelved(g) {
  return `<div class="hl" style="--c:${g.color};grid-template-columns:auto minmax(0,1fr) auto">
    ${anchorSvg(g.style, g.color, { size: 26, shadow: false })}
    <div class="min-w-0"><div class="truncate font-semibold">${esc(g.title)}</div>
      <div class="text-[13px] text-faint">${metres(g.depth)} · ${esc(g.zone.name)}${g.completed_on ? ` · completed ${fmt(g.completed_on, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</div></div>
    <div class="actions flex">${goalMenu(g)}</div>
  </div>`;
}

function goalSection(g, today) {
  const habits = goalHabits(g).sort((a, b) => g.habit_ids.indexOf(a.id) - g.habit_ids.indexOf(b.id));
  const z = g.zone;
  return `<article class="goal-sec${g.status === 'paused' ? ' paused' : ''}" style="--c:${g.color}" data-goal-item="${g.id}">
    <button class="cursor-pointer self-start border-0 bg-transparent p-0" data-open-goal="${g.id}" title="Show this anchor on Today" aria-label="Show ${esc(g.title)} on Today">${orbit(g, { size: 104, frac: z.progress, width: 4 })}</button>
    <div class="min-w-0">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="eyebrow">${g.status === 'paused' ? '<span class="status-tag mr-2">Paused</span>' : ''}<span class="gold">${metres(g.depth)}</span> · ${esc(z.name)}${z.next ? ` · ${metres(z.to_next)} to the ${esc(z.next)}` : ''}</div>
          <h2 class="title-lg mt-2.5">${esc(g.title)}</h2>
          ${g.identity ? `<p class="identity mt-2 text-[15.5px]">${esc(g.identity)}</p>` : ''}
        </div>
        <div class="actions flex flex-none items-center">
          <button class="drag" data-drag="goal" data-id="${g.id}" aria-label="Move ${esc(g.title)}. Use the up and down arrow keys" title="Drag to reorder">${GRIP}</button>
          <button class="icon-btn" data-edit-goal="${g.id}" aria-label="Edit ${esc(g.title)}" title="Edit goal">${PEN}</button>
          ${goalMenu(g)}
        </div>
      </div>
      <ul class="m-0 mt-6 list-none p-0" data-habit-list="${g.id}">
        ${habits.length ? habits.map((h) => habitRow(h, today)).join('') : '<li class="hl" style="grid-template-columns:1fr"><span class="muted">No habits yet. What does someone like this do every day?</span></li>'}
      </ul>
      <button class="linkish mt-5" data-new-habit="${g.id}">+ Add a habit</button>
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
    <div class="text-right whitespace-nowrap max-sm:hidden"><span class="minibar"><i style="width:${h.rate30 == null ? 0 : Math.round(h.rate30 * 100)}%"></i></span><b class="num text-[14px]">${pct(h.rate30)}</b><span class="eyebrow block">${plural(h.streak, 'day')} streak</span></div>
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
    title: `Delete "${g.title}"?`,
    body: `This removes the goal${n ? `, its ${plural(n, 'habit')} and every day you logged for them` : ''}, and its ${metres(g.depth)} of depth. To keep the history, archive it or mark it completed instead.`,
    confirm: 'Delete goal',
  });
  if (!ok) return;
  const before = state.overview;
  deferDelete({
    message: `Deleted "${g.title}"`,
    hide: () => setState({ overview: { ...before, goals: before.goals.filter((x) => x.id !== id), habits: before.habits.filter((h) => h.goal_id !== id) } }),
    commit: async () => setState({ overview: await api.deleteGoal(id) }),
    restore: async () => setState({ overview: await api.overview() }),
  });
}

async function setStatus(id, status) {
  const g = state.overview.goals.find((x) => x.id === id);
  if (!g) return;
  const ov = await attempt(() => api.setGoalStatus(id, status));
  if (!ov) return;
  setState({ overview: ov });
  const words = { active: `"${g.title}" is active again`, paused: `Paused "${g.title}". Nothing is due until you resume it`, completed: `"${g.title}" is on the trophy shelf`, archived: `Archived "${g.title}"` };
  toast(words[status], 'ok', { action: { label: 'Undo', run: async () => setState({ overview: await api.setGoalStatus(id, g.status || 'active') }) } });
}

// ---------- reordering: drag a handle, or focus it and press the arrow keys ----------
function setupReorder(el) {
  let drag = null; // { kind, id, item }
  const listOf = (kind, item) => (kind === 'goal' ? $('[data-goal-list]', el) : item.parentElement);
  const itemOf = (kind, node) => node.closest(kind === 'goal' ? '[data-goal-item]' : '[data-habit-item]');
  const ids = (kind, list) => $$(kind === 'goal' ? ':scope > [data-goal-item]' : ':scope > [data-habit-item]', list).map((n) => Number(n.dataset[kind === 'goal' ? 'goalItem' : 'habitItem']));

  async function save(kind, order) {
    const call = kind === 'goal' ? api.orderGoals(order) : api.orderHabits(order);
    const ov = await attempt(() => call);
    if (ov) setState({ overview: ov });
  }

  el.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('[data-drag]');
    if (!handle) return;
    const item = itemOf(handle.dataset.drag, handle);
    item.draggable = true;
    drag = { kind: handle.dataset.drag, item };
  });
  el.addEventListener('dragstart', (e) => {
    if (!drag) return e.preventDefault();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    drag.item.classList.add('dragging');
  });
  el.addEventListener('dragover', (e) => {
    if (!drag) return;
    const over = itemOf(drag.kind, e.target);
    if (!over || over === drag.item || over.parentElement !== drag.item.parentElement) return;
    e.preventDefault();
    const r = over.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    $$('.drop-before, .drop-after', el).forEach((n) => n.classList.remove('drop-before', 'drop-after'));
    over.classList.add(after ? 'drop-after' : 'drop-before');
  });
  el.addEventListener('drop', (e) => {
    if (!drag) return;
    const over = itemOf(drag.kind, e.target);
    e.preventDefault();
    if (over && over !== drag.item && over.parentElement === drag.item.parentElement) {
      over.classList.contains('drop-after') ? over.after(drag.item) : over.before(drag.item);
      save(drag.kind, ids(drag.kind, listOf(drag.kind, drag.item)));
    }
  });
  el.addEventListener('dragend', () => {
    if (!drag) return;
    drag.item.classList.remove('dragging');
    drag.item.draggable = false;
    $$('.drop-before, .drop-after', el).forEach((n) => n.classList.remove('drop-before', 'drop-after'));
    drag = null;
  });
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
    [order[i], order[j]] = [order[j], order[i]];
    save(kind, order).then(() => root && $(`[data-drag="${kind}"][data-id="${handle.dataset.id}"]`, root)?.focus());
  });
}

async function deleteHabit(id) {
  const h = state.overview.habits.find((x) => x.id === id);
  if (!h) return;
  // no confirm: the Undo on the toast covers a slip
  const before = state.overview;
  deferDelete({
    message: h.done.length ? `Deleted "${h.title}" and its ${plural(h.done.length, 'logged day')}` : `Deleted "${h.title}"`,
    hide: () => setState({ overview: { ...before, habits: before.habits.filter((x) => x.id !== id) } }),
    commit: async () => setState({ overview: await api.deleteHabit(id) }),
    restore: async () => setState({ overview: await api.overview() }),
  });
}

// ---------- the goal creation screen ----------
export function openGoalDialog(id) {
  const dlg = $('#goalDlg');
  const ov = state.overview;
  const editing = id ? ov.goals.find((g) => g.id === id) : null;
  const used = new Set(ov.goals.map((g) => g.color.toUpperCase()));
  const colour = editing ? editing.color.toUpperCase() : GOAL_COLOURS.find((c) => !used.has(c.toUpperCase())) || GOAL_COLOURS[0];
  const usedStyles = new Set(ov.goals.map((g) => g.style));
  const style = editing ? editing.style : Object.keys(ANCHOR_STYLES).find((s) => !usedStyles.has(s)) || 'classic';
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
              ${Object.entries(ANCHOR_STYLES).map(([k, label]) => `<input type="radio" name="gstyle" id="st-${k}" value="${k}"${k === style ? ' checked' : ''}><label for="st-${k}" data-style="${k}">${anchorSvg(k, colour, { size: 34 })}${label}</label>`).join('')}
            </div>
          </div>
          <div class="field"><span class="lbl" id="colourLbl">Colour</span>
            <div class="swatches" role="radiogroup" aria-labelledby="colourLbl">
              ${GOAL_COLOURS.map((c, i) => `<input type="radio" name="gcolor" id="gc${i}" value="${c}"${c.toUpperCase() === colour ? ' checked' : ''}><label for="gc${i}" style="--c:${c}"><span class="sr-only">Colour ${i + 1}</span></label>`).join('')}
            </div>
          </div>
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
      <p class="err mt-2" role="alert"></p>
      <div class="dlg-foot flex justify-end gap-2">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Drop anchor'}</button>
      </div>
    </form>`;

  const form = dlg.querySelector('form');
  $('#gTitle', form).value = editing?.title ?? '';
  $('#gIdentity', form).value = editing?.identity ?? '';
  form.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => dlg.close()));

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
      pick.querySelectorAll('label').forEach((l) => (l.querySelector('svg').outerHTML = anchorSvg(l.dataset.style, c, { size: 34 })));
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
      ...picked(),
    };
    if (!data.title) return ((err.textContent = 'Name the goal: who do you want to become?'), $('#gTitle', form).focus());
    if (!editing) data.habits = [...form.querySelectorAll('[data-starters] input')].map((i) => i.value.trim()).filter(Boolean);
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const next = await attempt(() => (editing ? api.updateGoal(editing.id, data) : api.createGoal(data)), { errorEl: err });
    submit.disabled = false;
    if (!next) return;
    dlg.close();
    setState({ overview: next, ...(next.created ? { goalId: next.created } : {}) });
    toast(editing ? `Saved "${data.title}"` : `Anchor set: ${data.title}`, 'ok');
  };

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
      <div class="eyebrow mb-2">Habit</div>
      <h2 id="habitDlgTitle" class="mb-6">${editing ? 'Edit habit' : 'New habit'}</h2>
      <div class="field"><label for="hTitle">Habit</label><input class="input" type="text" id="hTitle" maxlength="120" required placeholder="Small and specific, like 'Read 10 pages'"></div>
      <div class="field"><label for="hGoal">Builds towards</label>
        <select class="input" id="hGoal">${ov.goals.map((g) => `<option value="${g.id}"${g.id === selected ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="hNotes">Notes <span class="opt">(optional)</span></label><input class="input" type="text" id="hNotes" maxlength="500" placeholder="When, where, or a two-minute version for hard days"></div>
      <div class="field"><span class="lbl" id="hDaysLbl">How often?</span>
        <div class="sched-kind" role="radiogroup" aria-labelledby="hDaysLbl">
          <input type="radio" name="sched" id="schDays" value="days"${flexible ? '' : ' checked'}><label for="schDays">On set days</label>
          <input type="radio" name="sched" id="schWeek" value="week"${flexible ? ' checked' : ''}><label for="schWeek">Times a week</label>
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
      <p class="err" role="alert"></p>
      <div class="dlg-foot flex justify-end gap-2">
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
  form.querySelector('[data-cancel]').onclick = () => dlg.close();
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
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const next = await attempt(() => (editing ? api.updateHabit(editing.id, data) : api.createHabit(data)), { errorEl: err });
    submit.disabled = false;
    if (!next) return;
    dlg.close();
    setState({ overview: next });
    toast(editing ? `Saved "${data.title}"` : `Added "${data.title}"`, 'ok');
  };

  dlg.showModal();
  $('#hTitle', form).focus();
}
