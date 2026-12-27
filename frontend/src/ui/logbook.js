// the logbook: photos, videos, documents and notes on a habit's day. this is the Add to logbook
// dialog, the viewer, and the tiles that Journal and Calendar show. files are read in lib/media.js
import { api } from '../api.js';
import { ACCEPT, prepare, sizeText } from '../lib/media.js';
import { $, $$, esc, fmt, plural, store } from '../lib/util.js';
import { setState, state } from '../state.js';
import { attempt, busy, confirmDialog, deferDelete, emptyDialog, toast } from './feedback.js';
import { announceEarned, milesGained } from './voyage.js';

const svg = (p, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const CLOSE = '<path d="M6 6l12 12M18 6L6 18"/>';
const ICONS = {
  add: '<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v16H6.500A1.5 1.5 0 0 1 5 18.500z"/><path d="M5 18.500A1.5 1.5 0 0 1 6.5 17H19M12 7.500v5M9.5 10h5"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 3.5 2.500L16 12l4.5 4"/>',
  video: '<rect x="3.5" y="6" width="12" height="12" rx="2.5"/><path d="M15.5 11l5-3v8l-5-3"/>',
  file: '<path d="M7 3.500h7l4 4v13H7z"/><path d="M14 3.500v4h4M10 12h5M10 15.500h5"/>',
  note: '<path d="M5 5h14v10l-4 4H5z"/><path d="M15 19v-4h4M8.5 9h7M8.5 12.500h4"/>',
};
export const logIcon = (name, size) => svg(ICONS[name], size);
export const KINDS = { photo: 'Photo', video: 'Video', file: 'Document', note: 'Note' };

const filesOn = () => state.overview?.logbook?.files ?? false;

// ---------- the once-a-day offer on Today ----------
const OFFER = 'anchor.logbookOffer';
export const offerOn = () => store.get(OFFER, { on: true }).on;
export const setOffer = (on) => store.set(OFFER, { ...store.get(OFFER, {}), on });
let offering = null; // the habit it's showing under
export const offeredFor = (id) => offering === id;
export function offerLogbook(id) {
  const ov = state.overview;
  const { on = true, day } = store.get(OFFER, {});
  if (!on || day === ov.today || ov.habits.find((h) => h.id === id)?.entries?.[ov.today]) return;
  store.set(OFFER, { on, day: ov.today });
  offering = id;
  setState({});
}
export function endOffer() {
  if (offering == null) return;
  offering = null;
  setState({});
}

// ---------- tiles ----------
export function tile(e) {
  const inside = e.thumb
    ? `<img src="${esc(e.thumb)}" alt="" loading="lazy" decoding="async">${e.kind === 'video' ? `<span class="lb-play">${logIcon('video', 15)}</span>` : ''}`
    : e.kind === 'note' ? `<span class="lb-note">${esc(e.text)}</span>` : `<span class="lb-file">${logIcon(e.kind, 26)}<span>${esc(e.name || KINDS[e.kind])}</span></span>`;
  const label = `${KINDS[e.kind]}, ${e.habit}, ${fmt(e.day, { day: 'numeric', month: 'long' })}${e.kind !== 'note' && e.text ? `: ${e.text}` : ''}`;
  return `<button type="button" class="lb-tile ${e.kind}" data-entry="${e.id}" aria-label="${esc(label)}">${inside}</button>`;
}

// entries whose delete is still waiting on its Undo
const gone = new Set();
export const visible = (entries) => entries.filter((e) => !gone.has(e.id));
// goes up when something is added, but not when it's deleted, so a list doesn't reload just to lose one tile
let removed = 0;
export const added = (count = 0) => count + removed;
export const forgetThumbs = () => 'caches' in window && caches.delete('anchor-thumbs').catch(() => {});

function dialog(id, title, wide = false) {
  let dlg = $(`#${id}`);
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = `dlg${wide ? ' wide' : ''}`;
    dlg.id = id;
    dlg.setAttribute('aria-labelledby', title);
    document.body.append(dlg);
  }
  return dlg;
}

// ---------- Add to logbook ----------
export function openLogbook(habitId, day, waypointId = null) {
  const ov = state.overview;
  const waypoint = waypointId && ov.goals.flatMap((g) => (g.waypoints ?? []).map((x) => ({ ...x, goal_id: g.id }))).find((x) => x.id === waypointId);
  const habit = waypoint || ov.habits.find((h) => h.id === habitId);
  if (!habit) return;
  const to = waypoint ? { waypoint_id: waypointId } : { habit_id: habitId, day };
  const goal = ov.goals.find((g) => g.id === habit.goal_id);
  const held = !!waypoint || habit.done.includes(day);
  const w = goal?.voyage?.week;
  const left = w && day >= w.start ? w.entries_max - w.entries : null;
  const by = goal?.voyage?.multiplier ?? 1;
  const worth = waypoint
    ? !waypoint.reached_on && !goal.waypoints_left ? 'This goal’s paid waypoints are used, so anything here is kept without miles.' : waypoint.settled ? 'This waypoint’s miles are settled, so anything you add is kept without miles.' : waypoint.miles >= 100 ? 'This waypoint already earns its full 100 miles.' : 'With a photo, video or document, reaching this earns 100 miles instead of 50. A file you’ve used before doesn’t count again.'
    : !held
    ? 'Entries earn miles once the habit is held for that day.'
    : left == null
      ? 'Everything here stays private to you.'
      : left > 0
        ? `A file adds ${10 * by} miles and a note adds ${5 * by}. ${left === w.entries_max ? `Your best ${left} a week count.` : `${left} more can count this week.`}`
        : `You’ve had this week’s ${w.entries_max} paid entries. More are kept without miles, unless a file takes a note’s place.`;
  const dlg = dialog('logbookDlg', 'logbookTitle');
  dlg.innerHTML = `
    <form novalidate>
      <div class="mb-5 flex items-start justify-between gap-4">
        <div class="min-w-0"><div class="eyebrow mb-2">${esc(habit.title)} · ${waypoint ? 'Waypoint' : day === ov.today ? 'Today' : fmt(day)}</div><h2 id="logbookTitle">Add to logbook</h2>
          <p class="m-0 mt-1 text-sm text-muted">${worth}</p></div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-cancel aria-label="Close">${svg(CLOSE)}</button>
      </div>
      ${filesOn() ? `
      <label class="lb-drop" data-drop><input type="file" multiple accept="${ACCEPT}" class="sr-only" data-files>${logIcon('photo', 26)}<b>Choose photos, videos or documents</b><span>Up to 10${waypoint ? '' : ' a day'}. Photos lose their location, videos keep it.</span></label>
      <ul class="lb-list" data-list></ul>` : '<p class="muted mt-0">Photos and files can’t be saved on this server yet, but notes can.</p>'}
      <div class="field"><label for="lbNote">${filesOn() ? 'Or write a note' : 'Write a note'}</label><textarea class="input" id="lbNote" rows="3" maxlength="2000" placeholder="What did you do? How did it go?"></textarea></div>
      <p class="err" role="alert"></p>
      <div class="dlg-foot flex justify-end gap-2">
        <button type="button" class="btn" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-primary">Save to logbook</button>
      </div>
    </form>`;
  const form = $('form', dlg);
  const err = $('.err', form);
  const list = $('[data-list]', form);
  let items = []; // { id, file, caption, ready, error, progress }
  let n = 0;
  let sending = null; // an AbortController while files are on their way
  let before = state.overview;
  let saved = 0;

  const status = (it) =>
    it.error ? `<span class="text-danger">${esc(it.error)}</span>` : it.progress != null ? `Uploading ${Math.round(it.progress * 100)}%` : it.ready ? `${KINDS[it.ready.kind]} · ${sizeText(it.ready.blob.size)}` : 'Getting it ready…';
  function draw() {
    if (!list) return;
    for (const it of items) {
      let li = $(`[data-item="${it.id}"]`, list);
      if (!li) {
        li = document.createElement('li');
        li.dataset.item = it.id;
        li.innerHTML = `<span class="lb-pic"></span><div class="min-w-0"><div class="truncate text-[14px] font-semibold">${esc(it.file.name)}</div><div class="text-[12.5px] text-faint" data-st></div>
          <input class="input" maxlength="300" placeholder="Caption (optional)" aria-label="Caption for ${esc(it.file.name)}"><span class="bar" hidden><i></i></span></div>
          <button type="button" class="icon-btn" data-drop-item="${it.id}" aria-label="Remove ${esc(it.file.name)}">${svg(CLOSE, 15)}</button>`;
        $('input', li).oninput = (e) => (it.caption = e.target.value);
        list.append(li);
      }
      const pic = $('.lb-pic', li);
      if (!pic.childNodes.length && it.ready) pic.innerHTML = it.ready.thumb ? `<img src="${it.ready.thumb}" alt="">` : logIcon(it.ready.kind, 22);
      $('[data-st]', li).innerHTML = status(it);
      $('input', li).hidden = !!it.bad;
      $('.bar', li).hidden = it.progress == null;
      $('.bar i', li).style.width = `${(it.progress ?? 0) * 100}%`;
      $('input', li).disabled = $('[data-drop-item]', li).disabled = !!sending;
    }
    $$('[data-item]', list).forEach((li) => !items.some((it) => it.id === Number(li.dataset.item)) && li.remove());
  }

  let reading = Promise.resolve(); // files being got ready
  const take = (files) => (reading = reading.then(() => read(files)));
  async function read(files) {
    if (sending) return;
    err.textContent = '';
    const there = waypoint ? state.overview.goals.flatMap((g) => g.waypoints ?? []).find((x) => x.id === waypointId)?.entries : state.overview.habits.find((h) => h.id === habitId)?.entries?.[day];
    const room = 10 - items.length - (there ?? 0);
    if (files.length > room) err.textContent = `${waypoint ? 'A waypoint can hold 10 entries' : 'A habit can hold 10 entries a day'}, so there’s room for ${Math.max(0, room)} more.`;
    const fresh = [...files].slice(0, Math.max(0, room)).map((file) => ({ id: ++n, file, caption: '' }));
    items = [...items, ...fresh];
    draw();
    for (const it of fresh) {
      try {
        it.ready = await prepare(it.file); // one at a time: ten full-size photos at once can run a phone out of memory
      } catch (e) {
        it.error = e.message;
        it.bad = true;
      }
      draw();
    }
  }

  const drop = $('[data-drop]', form);
  drop?.addEventListener('change', (e) => {
    take([...e.target.files]);
    e.target.value = '';
  });
  for (const type of ['dragover', 'dragleave', 'drop']) {
    drop?.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.toggle('over', type === 'dragover');
      if (type === 'drop') take([...e.dataTransfer.files]);
    });
  }
  list?.addEventListener('click', (e) => {
    const x = e.target.closest('[data-drop-item]');
    if (!x) return;
    items = items.filter((it) => it.id !== Number(x.dataset.dropItem));
    draw();
    $('[data-files]', form).focus();
  });
  $$('[data-cancel]', form).forEach((b) => (b.onclick = leave));
  dlg.oncancel = (e) => {
    if (e.target !== dlg) return; // the file picker's cancel bubbles up to here
    e.preventDefault();
    leave();
  };
  async function leave() {
    const waiting = sending || items.some((it) => !it.bad) || $('#lbNote', form).value.trim();
    const ok = !waiting || (await confirmDialog(sending
      ? { title: 'Stop uploading?', body: 'What has already been saved stays in your logbook. The rest won’t be added.', confirm: 'Stop uploading' }
      : { title: 'Close without saving?', body: 'What you’ve added here isn’t in your logbook yet.', confirm: 'Close without saving' }));
    if (ok && form.isConnected) dlg.close();
  }
  dlg.onclose = () => {
    sending?.abort();
    emptyDialog(dlg);
    if (saved) finish();
    const again = waypoint ? `[data-log-waypoint="${waypointId}"]` : `[data-log="${habitId}"]`; // a save redrew the page
    setTimeout(() => document.activeElement === document.body && $(`#view ${again}`)?.focus());
  };

  function finish() {
    const now = state.overview;
    toast(`Added ${saved === 1 ? 'an entry' : `${saved} entries`} to your logbook${milesGained(before, now, habit.goal_id)}`, 'ok');
    announceEarned(before, now, habit.goal_id);
    saved = 0;
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const note = $('#lbNote', form).value.trim();
    if (!items.some((it) => !it.bad) && !note) return void (err.textContent = items.length ? 'None of these files can be added.' : filesOn() ? 'Choose a file or write a note.' : 'Write a few words first.');
    const free = busy($('[type=submit]', form), 'Saving…');
    if (!free) return;
    err.textContent = '';
    await reading;
    if (!form.isConnected) return;
    const queue = items.filter((it) => !it.bad);
    before = state.overview;
    const me = state.user?.id;
    const job = (sending = new AbortController());
    let failed = false;
    for (const it of queue) {
      if (job.signal.aborted) return;
      it.error = null;
      it.progress = 0;
      draw();
      try {
        const overview = await api.uploadEntry(
          { ...to, text: it.caption, kind: it.ready.kind, name: it.ready.name, size: it.ready.blob.size, mime: it.ready.mime },
          it.ready,
          { signal: job.signal, onProgress: (p) => ((it.progress = p), draw()) },
        );
        saved++;
        items = items.filter((x) => x !== it);
        if (state.user?.id !== me) return; // logged out meanwhile
        setState({ overview });
        if (!form.isConnected) return finish(); // closed during the last step, after it was too late to stop
      } catch (ex) {
        if (job.signal.aborted) return;
        it.error = ex.message;
        failed = true;
      }
      it.progress = null;
      draw();
    }
    if (note && !job.signal.aborted) {
      const overview = await attempt(() => api.addNote({ ...to, text: note }), { errorEl: err });
      if (overview) {
        saved++;
        setState({ overview });
        if (dlg.open) $('#lbNote', form).value = '';
      } else failed = true;
    }
    sending = null;
    free();
    draw();
    if (!failed && !items.length) dlg.close();
    else if (!err.textContent) err.textContent = failed ? 'Some of it didn’t save. Save again to retry.' : 'The rest can’t be added. Remove them or close this.';
  };
  endOffer();
  dlg.showModal();
  $(filesOn() ? '[data-files]' : '#lbNote', form).focus();
}

// ---------- the viewer ----------
export function openEntry(entries, id) {
  const dlg = dialog('entryDlg', 'entryTitle', true);
  let at = Math.max(0, entries.findIndex((e) => e.id === id));
  const show = () => {
    const e = entries[at];
    const goal = state.overview.goals.find((g) => g.id === e.goal_id);
    const media = e.kind === 'photo'
      ? `<img src="${esc(e.file)}" alt="${esc(e.text || `Photo for ${e.habit}`)}">`
      : e.kind === 'video'
        ? `<video src="${esc(e.file)}" controls playsinline preload="metadata"${e.thumb ? ` poster="${esc(e.thumb)}"` : ''}></video>`
        : e.kind === 'file' ? `<div class="lb-doc">${logIcon('file', 44)}<b>${esc(e.name)}</b><span class="text-faint">${sizeText(e.size)}</span></div>` : '';
    dlg.innerHTML = `
      <div class="lb-view">
        <div class="mb-4 flex items-start justify-between gap-4">
          <div class="min-w-0"><div class="eyebrow mb-2">${esc(goal?.title ?? '')}${goal ? ' · ' : ''}${fmt(e.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div><h2 id="entryTitle" class="wrap-anywhere">${esc(e.habit)}</h2></div>
          <button type="button" class="icon-btn -mt-1 -mr-2" data-close aria-label="Close">${svg(CLOSE)}</button>
        </div>
        ${media ? `<div class="lb-media ${e.kind}">${media}</div>` : ''}
        <p class="err" role="alert" data-play-err></p>
        <form class="field mt-4"><label for="entryText">${e.kind === 'note' ? 'Note' : 'Caption'}</label>
          <textarea class="input" id="entryText" rows="${e.kind === 'note' ? 6 : 2}" maxlength="${e.kind === 'note' ? 2000 : 300}" placeholder="${e.kind === 'note' ? '' : 'Add a caption'}">${esc(e.text)}</textarea>
          <p class="err" role="alert" data-text-err></p>
          <button class="btn btn-sm justify-self-start" data-save-text hidden>Save</button></form>
        <div class="dlg-foot flex flex-wrap items-center gap-2">
          <button type="button" class="icon-btn" data-go="-1" aria-label="Newer entry"${at ? '' : ' disabled'}>${svg('<path d="M14.5 6 8.5 12l6 6"/>')}</button>
          <button type="button" class="icon-btn" data-go="1" aria-label="Older entry"${at < entries.length - 1 ? '' : ' disabled'}>${svg('<path d="M9.5 6l6 6-6 6"/>')}</button>
          <span class="flex-1"></span>
          <button type="button" class="btn" data-remove>Delete</button>
          ${e.file ? `<a class="btn" href="${esc(e.file)}?download=1" download>Download</a>` : ''}
          <button type="button" class="btn btn-primary max-sm:hidden" data-close>Done</button>
        </div>
      </div>`;
    $$('[data-close]', dlg).forEach((b) => (b.onclick = () => dlg.close()));
    $$('[data-go]', dlg).forEach((b) => (b.onclick = () => go(Number(b.dataset.go))));
    const video = $('video', dlg);
    if (video) {
      video.onerror = () => {
        const at = video.currentTime;
        video.onerror = () => ($('[data-play-err]', dlg).textContent = 'This browser can’t play the video. Download it to watch it.');
        video.src = `${e.file}?again=${Date.now()}`; // the address only works for a while, so ask for a new one
        video.currentTime = at;
      };
    }
    const input = $('#entryText', dlg);
    const save = $('[data-save-text]', dlg);
    input.oninput = () => (save.hidden = input.value.trim() === e.text);
    $('form', dlg).onsubmit = async (ev) => {
      ev.preventDefault();
      const free = busy(save, 'Saving…');
      if (!free) return;
      const res = await attempt(() => api.editEntry(e.id, input.value.trim()), { errorEl: $('[data-text-err]', dlg) });
      free();
      if (!res) return;
      Object.assign(e, res.entry);
      save.hidden = true;
      dispatchEvent(new Event('anchor:logbook'));
      toast(e.kind === 'note' ? 'Note saved' : 'Caption saved', 'ok');
    };
    $('[data-remove]', dlg).onclick = () => {
      const near = visible(entries).filter((x) => x !== e)[Math.max(0, visible(entries).indexOf(e) - 1)];
      dlg.close();
      removeEntry(e);
      ($(`#view [data-entry="${near?.id}"]`) ?? $('#view h1, #view [data-tab=logbook], #view [data-open-logbook]') ?? $('#viewTitle'))?.focus();
    };
    dlg.scrollTop = 0;
  };
  const go = (step) => {
    if (!entries[at + step]) return;
    at += step;
    show();
    ($(`[data-go="${step}"]:not([disabled])`, dlg) ?? $('[data-go]:not([disabled])', dlg))?.focus();
  };
  dlg.onkeydown = (e) => {
    if (e.target.closest('textarea, video')) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  };
  const from = document.activeElement?.dataset?.entry;
  dlg.onclose = () => {
    $$('video, audio', dlg).forEach((v) => v.pause());
    emptyDialog(dlg);
    if (from) $(`#view [data-entry="${from}"]`)?.focus();
  };
  show();
  dlg.showModal();
  $('[data-close]', dlg).focus();
}

function removeEntry(e) {
  const changed = () => dispatchEvent(new Event('anchor:logbook'));
  gone.add(e.id);
  deferDelete({
    message: `${KINDS[e.kind]} deleted. Its miles stay`,
    hide: (ov) => ov,
    commit: async () => {
      const overview = await api.deleteEntry(e.id);
      removed++;
      setState({ overview });
      if (e.thumb && 'caches' in window) caches.open('anchor-thumbs').then((c) => c.delete(e.thumb)).catch(() => {});
    },
    restore: async () => {
      gone.delete(e.id);
      changed();
    },
  });
  changed();
}

export const entryCount = (n) => plural(n, 'entry').replace('entrys', 'entries');
