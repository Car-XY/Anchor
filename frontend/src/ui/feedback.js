// toasts + a confirm dialog that matches the theme (finally replacing the browser confirm() popup)
import { $ } from '../lib/util.js';

// action: { label: 'Undo', run() {} } adds a button and keeps the toast up a little longer
export function toast(message, kind = 'info', { action } = {}) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.setProperty('--k', kind === 'ok' ? 'var(--ok)' : kind === 'danger' ? 'var(--danger)' : 'var(--sea)');
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  const close = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 320);
  };
  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-act';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      close();
      action.run();
    });
    el.append(btn);
  }
  // one undo toast at a time, so an old Undo can't act on a newer change
  if (action) $('#toasts').querySelectorAll('.toast.has-act').forEach((t) => t.remove());
  el.classList.toggle('has-act', !!action);
  $('#toasts').append(el);
  setTimeout(close, action ? 6000 : 3400);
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

// runs an api call and shows the error (toast, or inline if errorEl is given). null if it failed
export async function attempt(fn, { errorEl } = {}) {
  try {
    if (errorEl) errorEl.textContent = '';
    return await fn();
  } catch (err) {
    if (errorEl) errorEl.textContent = err.message;
    else toast(err.message, 'danger');
    return null;
  }
}

// delete with a few seconds to change your mind: the item disappears straight away, the
// server delete only happens when the Undo toast runs out (or the page is closed)
const pending = new Set();
export function deferDelete({ message, hide, commit, restore }) {
  hide();
  let done = false;
  const run = async () => {
    if (done) return;
    done = true;
    pending.delete(run);
    try {
      await commit();
    } catch (err) {
      toast(err.message, 'danger');
      restore();
    }
  };
  pending.add(run);
  const timer = setTimeout(run, 6000);
  toast(message, 'danger', {
    action: {
      label: 'Undo',
      run() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending.delete(run);
        restore();
      },
    },
  });
}
// leaving the page (or logging out) finishes any deletes still waiting
export const flushDeletes = () => Promise.all([...pending].map((fn) => fn()));
addEventListener('pagehide', () => flushDeletes());
