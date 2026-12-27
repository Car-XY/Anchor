// toasts + a confirm dialog that matches the theme (finally replacing the browser confirm() popup)
import { $, $$ } from '../lib/util.js';
import { hiding, setState, state } from '../state.js';

const MARKS = {
  ok: '<svg viewBox="0 0 16 16" width="15" height="15"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  work: '<i class="spin"></i>',
};
const COLOURS = { ok: 'var(--ok)', danger: 'var(--danger)' };
const SLOW = 6000; // after this long, say it's still going

// keep: a delete's Undo stays, because the delete itself is still waiting on it
const dropUndos = () => $$('.toast.has-act:not(.keep)', $('#toasts')).forEach((t) => t.remove());
// logging out: none of these can be undone from the login page
export const clearUndos = () => $$('.toast.has-act', $('#toasts')).forEach((t) => t.remove());

// fill in a toast. also used to turn a "Saving…" toast into its result without a second one popping up
function paint(el, message, kind, action) {
  clearTimeout(el.timer);
  el.className = 'toast';
  el.style.setProperty('--k', COLOURS[kind] ?? 'var(--sea)');
  const mark = document.createElement('span');
  mark.className = 'toast-mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.innerHTML = MARKS[kind] ?? '';
  const text = document.createElement('span');
  text.textContent = message;
  el.replaceChildren(mark, text);
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-act';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      dismiss(el);
      action.run();
    });
    el.append(btn);
    // one undo toast at a time, so an old Undo can't act on a newer change
    if (!action.keep) dropUndos();
    el.classList.add('has-act');
    el.classList.toggle('keep', !!action.keep);
  }
}

function dismiss(el) {
  clearTimeout(el.timer);
  el.classList.add('out');
  setTimeout(() => el.remove(), 320);
}

// toasts are a popover, so one that arrives while a dialog is open shows above it, not behind it
function raise() {
  const box = $('#toasts');
  if (!box.showPopover) return;
  const open = box.matches(':popover-open');
  if (open && !$('dialog[open]')) return;
  if (open) box.hidePopover();
  box.showPopover();
}

function show(message, kind, action) {
  const el = document.createElement('div');
  paint(el, message, kind, action);
  $('#toasts').append(el);
  raise();
  return el;
}
const expire = (el, action) => (el.timer = setTimeout(() => dismiss(el), action ? 6000 : 3400));

// action: { label: 'Undo', run() {} } adds a button and keeps the toast up a little longer
export function toast(message, kind = 'info', { action } = {}) {
  expire(show(message, kind, action), action);
}

const still = (label) => `Still ${label[0].toLowerCase()}${label.slice(1)}`;

// a toast for something the server is still doing, for when there's no button left on screen to show
// it (a menu that closed, an Undo). it stays until done(), fail() or close(), and done() turns it
// into the confirmation. delay: only show it if the wait turns out to be noticeable
export function working(label, { delay = 0 } = {}) {
  let el = null;
  const open = () => (el = show(label, 'work'));
  const wait = delay ? setTimeout(open, delay) : open();
  const slow = setTimeout(() => el && (el.children[1].textContent = still(label)), SLOW);
  const stop = () => {
    if (delay) clearTimeout(wait);
    clearTimeout(slow);
  };
  const done = (message, kind = 'ok', { action } = {}) => {
    stop();
    if (!el?.isConnected) return toast(message, kind, { action });
    paint(el, message, kind, action);
    raise();
    expire(el, action);
  };
  return {
    done,
    fail: (message) => done(message, 'danger'),
    close() {
      stop();
      if (el) dismiss(el);
    },
  };
}

// the button you pressed says what it's doing until the server answers: busy(btn, 'Saving…')
// returns a function that puts it back, or null if it's already busy (so a second click does nothing)
export function busy(btn, label) {
  if (btn.getAttribute('aria-busy') === 'true') return null;
  const was = [...btn.childNodes];
  const spin = document.createElement('i');
  spin.className = 'spin';
  const text = document.createElement('span');
  text.textContent = label;
  btn.style.minWidth = `${btn.offsetWidth}px`; // a shorter label shouldn't make the button jump
  btn.setAttribute('aria-busy', 'true');
  btn.replaceChildren(spin, text);
  const slow = setTimeout(() => (text.textContent = still(label)), SLOW);
  return () => {
    clearTimeout(slow);
    btn.removeAttribute('aria-busy');
    btn.style.minWidth = '';
    if (spin.isConnected || !btn.isConnected) btn.replaceChildren(...was); // unless the view relabelled it meanwhile
  };
}

// runs an Undo, saying so while it's on its way
export async function undo(run, message = 'Undone') {
  const note = working('Undoing…');
  try {
    await run();
    note.done(message);
  } catch (err) {
    note.fail(err.message);
  }
}

// habit ticks on their way to the server, as "habitId|date". Today, Calendar and the logbook all put
// tickAttrs() on their tick buttons, so the one you pressed shows it straight away, and keeps
// showing it if the view re-renders before the answer comes back
const ticking = new Set();
const tickKey = (id, day) => `${id}|${day}`;
export const isTicking = (id, day) => ticking.has(tickKey(id, day));
export const tickAttrs = (id, day) => `data-tick="${tickKey(id, day)}"${isTicking(id, day) ? ' aria-busy="true"' : ''}`;
export async function saveTick(id, day, run) {
  const key = tickKey(id, day);
  if (ticking.has(key)) return;
  const mark = (on) => document.querySelectorAll(`[data-tick="${key}"]`).forEach((el) => (on ? el.setAttribute('aria-busy', 'true') : el.removeAttribute('aria-busy')));
  dropUndos();
  ticking.add(key);
  mark(true);
  try {
    await run();
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    ticking.delete(key);
    mark(false);
  }
}

export function confirmDialog({ title, body, confirm, danger = true }) {
  const dlg = $('#confirmDlg');
  $('#confirmTitle').textContent = title;
  $('#confirmBody').textContent = body;
  const yes = $('#confirmYes');
  yes.textContent = confirm;
  yes.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
  return new Promise((resolve) => {
    const done = (value) => {
      dlg.close();
      resolve(value);
    };
    yes.onclick = () => done(true);
    $('#confirmNo').onclick = () => done(false);
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
    $('#confirmNo').focus();
  });
}

// a closed dialog lets go of what it held, once it has faded out
export const emptyDialog = (dlg) => setTimeout(() => dlg.open || dlg.replaceChildren(), 200);

// Cancel, the × and Escape all leave a form the same way: straight away if nothing changed, and
// asking first if something did. dirty: says if there's anything to lose, when typing isn't the test
export function guardDraft(dlg, form, dirty) {
  let typed = false;
  form.addEventListener('input', () => (typed = true));
  const leave = async () => {
    const ok = !(dirty ? dirty() : typed) || (await confirmDialog({ title: 'Discard your changes?', body: "What you've typed here hasn't been saved.", confirm: 'Discard' }));
    if (ok && form.isConnected) dlg.close();
  };
  form.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = leave));
  dlg.oncancel = (e) => {
    if (e.target !== dlg) return;
    e.preventDefault();
    leave();
  };
}

// runs an api call and shows the error (toast, or inline if errorEl is given and still on screen:
// a slow save can fail after its dialog was closed). null if it failed
export async function attempt(fn, { errorEl } = {}) {
  try {
    if (errorEl) errorEl.textContent = '';
    return await fn();
  } catch (err) {
    if (errorEl && (errorEl.checkVisibility?.() ?? errorEl.isConnected)) errorEl.textContent = err.message;
    else toast(err.message, 'danger');
    return null;
  }
}

// delete with a few seconds to change your mind: the item disappears straight away, the
// server delete only happens when the Undo toast runs out (or the page is closed)
// hide: takes an overview and returns it without the item
const pending = new Set();
export function deferDelete({ message, hide, commit, restore }) {
  hiding.add(hide);
  setState({ overview: state.overview });
  let done = false;
  const run = async () => {
    if (done) return;
    done = true;
    pending.delete(run);
    try {
      await commit();
      hiding.delete(hide);
    } catch (err) {
      hiding.delete(hide);
      toast(err.message, 'danger');
      restore().catch(() => {}); // offline: it comes back with the next refresh
    }
  };
  pending.add(run);
  const timer = setTimeout(run, 6000);
  toast(message, 'info', {
    action: {
      label: 'Undo',
      keep: true,
      run() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending.delete(run);
        hiding.delete(hide);
        undo(restore, 'Restored');
      },
    },
  });
}
// leaving the page (or logging out) finishes any deletes still waiting
export const flushDeletes = () => Promise.all([...pending].map((fn) => fn()));
addEventListener('pagehide', () => flushDeletes());
