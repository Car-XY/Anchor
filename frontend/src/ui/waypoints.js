// a goal's waypoints and finish line on Goals, its "then and now" photos, and downloading its logbook
import { api } from '../api.js';
import { sizeText } from '../lib/media.js';
import { miles } from '../lib/progression.js';
import { $, $$, esc, fmt, parse, plural } from '../lib/util.js';
import { createZip } from '../lib/zip.js';
import { setState, state } from '../state.js';
import { attempt, busy, clearUndos, deferDelete, emptyDialog, flushDeletes, guardDraft, toast, undo } from './feedback.js';
import { entryCount, logIcon, openEntry, openLogbook, visible } from './logbook.js';
import { announceEarned, milesGained } from './voyage.js';

const svg = (p, s = 17) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const PEN = '<path d="M4 20h4L19 9l-4-4L4 16z"/>';
const BIN = '<path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l1 13h9l1-13"/>';
const CLOSE = '<path d="M6 6l12 12M18 6L6 18"/>';
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const LEAF = '<path d="M12 21C6 19 4 14 5 8M12 21c6-2 8-7 7-13M5.5 13C8 13 9 14.5 9 17M5 8c2.5.5 3.5 2 3.5 4M18.5 13C16 13 15 14.5 15 17M19 8c-2.5.5-3.5 2-3.5 4"/>';
export const laurel = (size = 15) => svg(LEAF, size);
const MAX = 8;

const goalOf = (id) => state.overview.goals.find((g) => g.id === id);
const day = (d) => fmt(d, { day: 'numeric', month: 'short', ...(d.slice(0, 4) === state.overview.today.slice(0, 4) ? {} : { year: 'numeric' }) });
const daysTo = (d) => Math.round((parse(d) - parse(state.overview.today)) / 864e5);
const saving = new Set(); // waypoints whose tick is on its way

/** "Finish line 3 Mar, 10 weeks to go" */
export function finishLine(g) {
  if (!g.target_on || g.status === 'completed' || g.status === 'archived') return '';
  const left = daysTo(g.target_on);
  const text = left > 13 ? `${plural(Math.round(left / 7), 'week')} to go` : left > 0 ? `${plural(left, 'day')} to go` : left === 0 ? 'That’s today' : 'Move it, or mark the goal as completed when you’re ready';
  return `<p class="mt-3 mb-0 text-[13.5px] text-faint">${left < 0 ? 'Finish line was' : 'Finish line'} <b class="text-text">${day(g.target_on)}</b>. ${text}.</p>`;
}

// a redraw drops the focus. put it back, unless you've moved on to something else
const focusOn = (...tries) => {
  if (document.activeElement && document.activeElement !== document.body) return;
  tries.map((s) => $(`#view ${s}`)).find(Boolean)?.focus();
};
const menuOf = (g) => `[data-goal-menu="${g.id}"] summary`;

function meta(w, g) {
  if (!w.reached_on) return w.settled ? `${miles(w.miles)} kept from the first time` : g.waypoints_left ? 'Worth 50 miles, or 100 with a new file' : `This goal’s ${MAX} paid waypoints are used, so this one is for the record`;
  const got = `Reached ${day(w.reached_on)}`;
  if (!w.pays) return got;
  if (w.settled) return `${got} · +${miles(w.miles)}`;
  const later = w.pays > state.overview.today ? ` in the week of ${day(w.pays)}` : '';
  return `${got} · +${miles(w.miles)}${later}${w.miles < 100 ? ', or 100 with a new file' : ''}`;
}

/** the waypoints part of a goal on Goals. resting: a completed or archived goal, just the list */
export function waypointList(g) {
  const list = g.waypoints ?? [];
  if (!list.length) return '';
  const reached = list.filter((w) => w.reached_on).length;
  return `<section class="waypoints" aria-label="Waypoints for ${esc(g.title)}">
    <h3 class="eyebrow">Waypoints · ${reached} of ${list.length} reached</h3>
    <ul>${list.map((w) => `<li class="hrow${w.reached_on ? ' done' : ''}">
      <button type="button" class="check" data-reach="${w.id}" aria-pressed="${!!w.reached_on}" aria-label="${esc(w.title)}: ${w.reached_on ? 'reached, select to undo' : 'mark as reached'}"${saving.has(w.id) ? ' aria-busy="true"' : ''}>${svg(CHECK, 15)}</button>
      <div class="min-w-0"><div class="font-semibold wrap-anywhere">${esc(w.title)}</div><div class="text-[13px] text-faint">${meta(w, g)}</div></div>
      <div class="flex">
        <button type="button" class="icon-btn log-btn" data-log-waypoint="${w.id}" aria-label="Add to logbook: ${esc(w.title)}${w.entries ? `, ${entryCount(w.entries)}` : ''}" title="Add to logbook">${logIcon('add', 17)}${w.entries ? `<b aria-hidden="true">${w.entries}</b>` : ''}</button>
        <button type="button" class="icon-btn" data-edit-waypoint="${w.id}" aria-label="Edit ${esc(w.title)}" title="Edit">${svg(PEN)}</button>
        <button type="button" class="icon-btn" data-del-waypoint="${w.id}" aria-label="Delete ${esc(w.title)}" title="Delete">${svg(BIN)}</button>
      </div></li>`).join('')}</ul>
  </section>`;
}
export const canAddWaypoint = (g) => (g.waypoints ?? []).length < MAX;

/** two photos side by side, when they've been picked */
export function thenNow(g) {
  if (!g.then_now || visible(g.then_now).length < 2) return '';
  return `<figure class="then-now">${g.then_now.map((e, i) => `<button type="button" data-then-now="${g.id}" data-at="${i}" aria-label="${i ? 'Now' : 'Then'}, ${day(e.day)}. Open the photo">
      ${e.thumb ? `<img src="${esc(e.thumb)}" alt="${esc(e.text)}" loading="lazy" decoding="async">` : `<span class="lb-file">${logIcon('photo', 26)}</span>`}<span><b>${i ? 'Now' : 'Then'}</b> ${day(e.day)}</span></button>`).join('')}</figure>`;
}

/** clicks inside Goals that belong here. true when it was one */
export function waypointClick(e) {
  const at = (name) => e.target.closest(`[data-${name}]`);
  const find = (id) => state.overview.goals.flatMap((g) => (g.waypoints ?? []).map((w) => ({ g, w }))).find((x) => x.w.id === Number(id));
  let b;
  if ((b = at('new-waypoint'))) openWaypoint(goalOf(Number(b.dataset.newWaypoint)));
  else if ((b = at('reach'))) reach(find(b.dataset.reach));
  else if ((b = at('log-waypoint'))) openLogbook(null, state.overview.today, Number(b.dataset.logWaypoint));
  else if ((b = at('edit-waypoint'))) {
    const { g, w } = find(b.dataset.editWaypoint);
    openWaypoint(g, w);
  } else if ((b = at('del-waypoint'))) remove(find(b.dataset.delWaypoint));
  else if ((b = at('then-now'))) openEntry(goalOf(Number(b.dataset.thenNow)).then_now.map((x) => ({ ...x })), goalOf(Number(b.dataset.thenNow)).then_now[Number(b.dataset.at)].id);
  else if ((b = at('pick-then-now'))) openThenNow(goalOf(Number(b.dataset.pickThenNow)));
  else if ((b = at('zip'))) openDownload(goalOf(Number(b.dataset.zip)));
  else return false;
  b.closest('details.menu')?.removeAttribute('open');
  return true;
}

async function reach({ g, w }) {
  if (saving.has(w.id)) return;
  const on = !w.reached_on;
  const mark = (busyNow) => {
    busyNow ? saving.add(w.id) : saving.delete(w.id);
    $$(`[data-reach="${w.id}"]`).forEach((el) => (busyNow ? el.setAttribute('aria-busy', 'true') : el.removeAttribute('aria-busy')));
  };
  mark(true);
  const before = state.overview;
  try {
    const overview = await api.updateWaypoint(w.id, { reached: on });
    saving.delete(w.id);
    setState({ overview });
    toast(on ? `Reached “${w.title}”${milesGained(before, overview, g.id)}` : `“${w.title}” isn’t reached yet`, on ? 'ok' : 'info', {
      action: { label: 'Undo', run: () => undo(async () => setState({ overview: await api.updateWaypoint(w.id, on ? { reached: false } : { reached: true, reached_on: w.reached_on }) })) },
    });
    if (on) announceEarned(before, overview, g.id);
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    mark(false);
    focusOn(`[data-reach="${w.id}"]`);
  }
}

function remove({ g, w }) {
  const near = g.waypoints[g.waypoints.indexOf(w) + 1] ?? g.waypoints[g.waypoints.indexOf(w) - 1];
  deferDelete({
    message: `Deleted “${w.title}”${w.pays && !w.settled ? ` and its ${miles(w.miles)}` : ''}${w.entries ? '. Its logbook entries stay' : ''}`,
    hide: (ov) => ({ ...ov, goals: ov.goals.map((x) => (x.id === g.id ? { ...x, waypoints: x.waypoints.filter((y) => y.id !== w.id) } : x)) }),
    commit: async () => setState({ overview: await api.deleteWaypoint(w.id) }),
    restore: async () => setState({ overview: await api.overview() }),
  });
  focusOn(`[data-del-waypoint="${near?.id}"]`, `[data-new-waypoint="${g.id}"]`);
}

function dialog(id, title) {
  let dlg = $(`#${id}`);
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    dlg.id = id;
    dlg.setAttribute('aria-labelledby', title);
    document.body.append(dlg);
  }
  dlg.oncancel = dlg.onclose = null;
  return dlg;
}
const top = (g, id, title, text) => `
  <div class="mb-5 flex items-start justify-between gap-4">
    <div class="min-w-0"><div class="eyebrow mb-2 truncate">${esc(g.title)}</div><h2 id="${id}">${title}</h2>${text ? `<p class="m-0 mt-1 text-sm text-muted">${text}</p>` : ''}</div>
    <button type="button" class="icon-btn -mt-1 -mr-2" data-cancel aria-label="Close">${svg(CLOSE, 18)}</button>
  </div>`;

function openWaypoint(g, w = null) {
  const dlg = dialog('waypointDlg', 'waypointTitle');
  dlg.innerHTML = `<form novalidate>
    ${top(g, 'waypointTitle', w ? 'Edit waypoint' : 'New waypoint', 'A checkpoint on the way to this goal that ticking habits doesn’t show.')}
    <div class="field"><label for="wTitle">What will you have done?</label><input class="input" id="wTitle" maxlength="120" placeholder="Like “Run 5 km without stopping”">
      ${w ? '' : `<span class="hint">${g.waypoints_left ? 'Reaching it earns 50 miles, or 100 with a new photo, video or document. One is paid a week, and the rest wait their turn.' : `This goal’s ${MAX} paid waypoints are used, so this one is for the record.`}</span>`}</div>
    <div class="dlg-foot flex flex-wrap items-center justify-end gap-2"><p class="err m-0 mr-auto" role="alert"></p>
      <button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn btn-primary">${w ? 'Save changes' : 'Add waypoint'}</button></div>
  </form>`;
  const form = $('form', dlg);
  const input = $('#wTitle', form);
  input.value = w?.title ?? '';
  guardDraft(dlg, form, () => input.value.trim() !== (w?.title ?? ''));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.err', form);
    const title = input.value.trim();
    if (!title) return ((err.textContent = 'Say what you’ll have done.'), input.focus());
    const free = busy($('[type=submit]', form), w ? 'Saving…' : 'Adding…');
    if (!free) return;
    // the server still counts one whose delete is waiting on its Undo
    if (!w && g.waypoints.length === MAX - 1) {
      clearUndos();
      await flushDeletes();
    }
    const next = await attempt(() => (w ? api.updateWaypoint(w.id, { title }) : api.addWaypoint(g.id, { title })), { errorEl: err });
    free();
    if (!next) return;
    if (form.isConnected) dlg.close();
    setState({ overview: next });
    toast(w ? `Saved “${title}”` : `Added “${title}”`, 'ok');
  };
  dlg.onclose = () => setTimeout(() => focusOn(w ? `[data-edit-waypoint="${w.id}"]` : `[data-new-waypoint="${g.id}"]`, menuOf(g)));
  dlg.showModal();
  input.focus();
}

// every photo in a goal's logbook, newest first, loaded a page at a time
async function openThenNow(g) {
  const dlg = dialog('thenNowDlg', 'thenNowTitle');
  const picked = { then: g.then_now?.[0] ?? null, now: g.then_now?.[1] ?? null };
  let slot = picked.then ? 'now' : 'then';
  let photos = [];
  let next = null;
  dlg.innerHTML = `<form novalidate>
    ${top(g, 'thenNowTitle', 'Then and now', 'Pick two photos from this goal’s logbook to show side by side on Goals. Only you see them.')}
    <div class="then-now pick" role="group" aria-label="Which photo are you choosing?"></div>
    <div data-photos></div>
    <div class="dlg-foot flex flex-wrap items-center justify-end gap-2"><p class="err m-0 mr-auto" role="alert"></p>
      ${g.then_now ? '<button type="button" class="btn" data-off>Stop showing</button>' : ''}<button type="submit" class="btn btn-primary">Save</button></div>
  </form>`;
  const form = $('form', dlg);
  const err = $('.err', form);
  const box = $('[data-photos]', form);
  $$('[data-cancel]', dlg).forEach((b) => (b.onclick = () => dlg.close()));

  function drawSlots() {
    $('.pick', form).innerHTML = ['then', 'now'].map((k) => {
      const e = picked[k];
      return `<button type="button" data-slot="${k}" aria-pressed="${slot === k}">${e?.thumb ? `<img src="${esc(e.thumb)}" alt="">` : `<span class="lb-file">${logIcon('photo', 26)}</span>`}<span><b>${k === 'then' ? 'Then' : 'Now'}</b> ${e ? day(e.day) : 'Pick a photo'}</span></button>`;
    }).join('');
  }
  function drawPhotos() {
    box.innerHTML = photos.length
      ? `<div class="lb-grid small">${photos.map((e) => `<button type="button" class="lb-tile photo" data-photo="${e.id}" aria-pressed="${picked.then?.id === e.id || picked.now?.id === e.id}" aria-label="${esc(`${e.habit}, ${day(e.day)}`)}">${e.thumb ? `<img src="${esc(e.thumb)}" alt="" loading="lazy">` : logIcon('photo', 26)}</button>`).join('')}</div>${next ? '<button type="button" class="btn btn-sm mt-4" data-more>Show older</button>' : ''}`
      : '<p class="muted">There are no photos in this goal’s logbook yet. Add one to a habit you’ve held, or to a waypoint.</p>';
  }
  async function load(before) {
    if (!before) box.innerHTML = '<p class="muted">Finding your photos…</p>';
    const page = await attempt(() => api.entries({ goal: g.id, kind: 'photo', before }), { errorEl: err });
    if (!page || !form.isConnected) return;
    photos = [...photos, ...page.entries];
    next = page.next;
    drawPhotos();
  }
  form.addEventListener('click', (e) => {
    const s = e.target.closest('[data-slot]');
    if (s) {
      slot = s.dataset.slot;
      drawSlots();
      return $(`[data-slot="${slot}"]`, form).focus();
    }
    const p = e.target.closest('[data-photo]');
    if (p) {
      const photo = photos.find((x) => x.id === Number(p.dataset.photo));
      const other = slot === 'then' ? 'now' : 'then';
      if (picked[other]?.id === photo.id) picked[other] = null; // one photo can't be both
      picked[slot] = photo;
      if (!picked[other]) slot = other;
      err.textContent = '';
      drawSlots();
      $$('[data-photo]', form).forEach((el) => el.setAttribute('aria-pressed', String([picked.then?.id, picked.now?.id].includes(Number(el.dataset.photo)))));
    }
    if (e.target.closest('[data-more]')) load(next);
  });
  const save = async (btn, pair, done) => {
    const free = busy(btn, 'Saving…');
    if (!free) return;
    const overview = await attempt(() => api.setThenNow(g.id, pair), { errorEl: err });
    free();
    if (!overview) return;
    if (form.isConnected) dlg.close();
    setState({ overview });
    toast(done, 'ok');
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!picked.then || !picked.now) return void (err.textContent = 'Pick both photos first.');
    save($('[type=submit]', form), { then: picked.then.id, now: picked.now.id }, 'Then and now is on Goals');
  };
  if ($('[data-off]', form)) $('[data-off]', form).onclick = (e) => save(e.currentTarget, { then: null, now: null }, 'Then and now is off');
  drawSlots();
  dlg.onclose = () => {
    emptyDialog(dlg);
    setTimeout(() => focusOn(menuOf(g)));
  };
  dlg.showModal();
  load();
}

// ---------- downloading a goal's logbook ----------
const PART = 1.5 * 1024 ** 3; // a bigger logbook comes as more than one zip
const safe = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().match(/^.{0,60}/u)[0].replace(/[. ]+$/, '');

async function openDownload(g) {
  const dlg = dialog('zipDlg', 'zipTitle');
  dlg.innerHTML = `<form novalidate>
    ${top(g, 'zipTitle', 'Download the logbook', '')}
    <p data-about class="muted">Counting your entries…</p>
    <div class="bar my-4" data-bar hidden><i></i></div>
    <div class="dlg-foot flex flex-wrap items-center justify-end gap-2"><p class="err m-0 mr-auto" role="alert"></p>
      <button type="button" class="btn" data-cancel>Cancel</button><button type="submit" class="btn btn-primary" disabled>Download</button></div>
  </form>`;
  const form = $('form', dlg);
  const about = $('[data-about]', form);
  const err = $('.err', form);
  const go = $('[type=submit]', form);
  const stop = new AbortController();
  dlg.onclose = () => {
    stop.abort();
    setTimeout(() => focusOn(menuOf(g)));
  };
  $$('[data-cancel]', dlg).forEach((b) => (b.onclick = () => dlg.close()));
  dlg.showModal();

  const entries = [];
  let before = null;
  do {
    const page = await attempt(() => api.entries({ goal: g.id, before }), { errorEl: err });
    if (stop.signal.aborted) return;
    if (!page) return void (about.textContent = 'Your entries couldn’t be loaded. Close this and try again.');
    entries.push(...page.entries);
    before = page.next;
  } while (before);
  const files = entries.filter((e) => e.file).reverse(); // oldest first
  const total = files.reduce((n, e) => n + e.size, 0);
  const many = Math.ceil(total / PART);
  about.textContent = `${files.length ? `${plural(files.length, 'file')}, ${sizeText(total)}, with your captions and notes` : `${entryCount(entries.length)}, all notes,`} in a text file.${many > 1 ? ` It comes as about ${many} zips, and your browser may ask to allow more than one.` : ''}`;
  go.disabled = false;

  form.onsubmit = async (e) => {
    e.preventDefault();
    const free = busy(go, 'Getting your files…');
    if (!free) return;
    err.textContent = '';
    const bar = $('[data-bar]', form);
    bar.hidden = false;
    const missed = [];
    const lines = entries.toReversed().map((x) => ({ x, name: x.file ? `${x.day} ${safe(x.habit)} ${x.id}${(x.name.match(/\.[a-z0-9]{1,5}$/i) ?? [''])[0].toLowerCase()}` : null }));
    let zip = createZip();
    let part = 1;
    let got = 0;
    const save = (last) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(zip.finish());
      a.download = `${safe(g.title) || 'Goal'} logbook${part > 1 || !last ? ` ${part}` : ''}.zip`;
      a.click();
      const url = a.href;
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
      part++;
      zip = createZip();
    };
    try {
      for (const { x, name } of lines) {
        if (!name) continue;
        if (zip.size && zip.size + x.size > PART) save(false);
        // one that can't be read doesn't stop the rest
        const res = await fetch(x.file, { signal: stop.signal }).catch(() => null);
        if (res?.status === 401) return void dispatchEvent(new Event('anchor:signed-out')); // that closes this too
        const blob = res?.ok ? await res.blob().catch(() => null) : null;
        if (stop.signal.aborted) return;
        if (blob) await zip.add(name, blob, x.day);
        else missed.push(name);
        got += x.size;
        $('i', bar).style.width = `${(got / total) * 100}%`;
      }
      if (files.length && missed.length === files.length) return void (err.textContent = 'None of the files could be reached. Check your connection and try again.');
      const notes = lines.map(({ x, name }) => `${x.day}  ${x.habit}${name ? `\r\n${name}${missed.includes(name) ? ' (couldn’t be downloaded)' : ''}` : ''}${x.text ? `\r\n${x.text}` : ''}`).join('\r\n\r\n');
      await zip.add('Captions and notes.txt', new Blob([`\ufeff${g.title}\r\n\r\n${notes}\r\n`]), state.overview.today);
      save(true);
      dlg.close();
      toast(missed.length ? `Downloaded, but ${plural(missed.length, 'file')} couldn’t be reached. They’re marked in the text file` : `Downloaded the logbook for “${g.title}”`, missed.length ? 'danger' : 'ok');
    } catch {
      err.textContent = 'The zip couldn’t be made. Your browser may be out of space.';
    } finally {
      free();
      bar.hidden = true;
    }
  };
  go.focus();
}
