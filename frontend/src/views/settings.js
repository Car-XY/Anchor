import { api } from '../api.js';
import { ANIMALS, animalSvg } from '../companion/animals.js';
import { dayGradient, daylightOn, previewDaylight } from '../lib/daylight.js';
import { $, esc, store } from '../lib/util.js';
import { SEA, seaState, setState, state } from '../state.js';
import { sizeText } from '../lib/media.js';
import { attempt, busy, confirmDialog, toast } from '../ui/feedback.js';
import { entryCount, offerOn, setOffer } from '../ui/logbook.js';
import { notificationsSupported, remindersOn, setReminders } from '../lib/reminders.js';
import { ambientVolume, playHeld, setAmbientVolume, setSoundOn, soundOn } from '../lib/sound.js';

let root;

export const settings = {
  eyebrow: () => 'Settings',
  title: () => 'Settings',
  sub: () => '',

  mount(el) {
    root = el;
    const c = state.user.companion;
    const lb = state.overview?.logbook;
    const { demo } = state.user; // no password, and nothing to keep
    root.innerHTML = `
      <div class="max-w-[1000px]">
        <section class="set-sec">
          <div><div class="eyebrow mb-2">Companion</div><p class="m-0 text-[14px] text-muted">Follows you around the app, shares tips from your data every so often, and runs your debriefs. Click it any time to chat.</p>${state.companion.configured ? '<p class="mt-3 mb-0 text-[13px] text-faint">Its answers come from an AI model through OpenRouter, which is sent your goals, habits, latest journal entries and this chat. Your username and logbook are never sent.</p>' : ''}</div>
          <div>
          <div class="pick mb-6" role="radiogroup" aria-label="Character">
            ${Object.entries(ANIMALS).map(([key, a]) => `
              <input type="radio" name="animal" id="an-${key}" value="${key}"${key === c.animal ? ' checked' : ''}>
              <label for="an-${key}">${animalSvg(key, 'calm')}<b>${a.label}</b><span class="text-center text-xs text-faint">${a.blurb}</span></label>`).join('')}
          </div>
          <form class="flex flex-wrap items-end gap-3" data-name-form novalidate>
            <div class="field mb-0 min-w-[200px] flex-1"><label for="cName">Name</label><input class="input" id="cName" maxlength="32" value="${esc(c.name)}"></div>
            <button class="btn" type="submit">Rename</button>
            <span class="self-center text-sm font-semibold" style="color:var(--ok)" data-name-ok role="status"></span>
          </form>
          <p class="err mt-2" data-name-err role="alert"></p>
          <label class="flex cursor-pointer items-center justify-between gap-4 border-t border-line pt-5">
            <span><b class="block text-[15px]">Follow my cursor</b><span class="text-sm text-muted">Off (the default) keeps your companion waiting in the corner. On, it swims after your cursor but steps aside while you type. On touch screens it always waits in the corner.</span></span>
            <input type="checkbox" class="switch" data-roam${c.roam ? ' checked' : ''}>
          </label>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Appearance</div><p class="m-0 text-[14px] text-muted">The ocean behind the app follows your clock, your week and how deep your anchors have gone.</p></div>
          <div>
          <div class="field"><span class="lbl">Theme</span>
            <div class="seg-pick !mt-0 !border-0 !pt-0 sm:!grid-cols-3" role="radiogroup" aria-label="Theme">
              ${[['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<label><input type="radio" name="theme" value="${v}"${state.theme === v ? ' checked' : ''}> ${l}</label>`).join('')}
            </div>
          </div>
          <label class="field flex cursor-pointer items-center justify-between gap-4">
            <span><b class="block text-[15px]">Follow the time of day</b><span class="text-sm text-muted">Text, accents and anchors start warm at sunrise, cool to blue through the day and dim at night.</span></span>
            <input type="checkbox" class="switch" data-daylight${daylightOn() ? ' checked' : ''}>
          </label>
          <div class="field" data-tod-row${daylightOn() ? '' : ' hidden'}><span class="lbl">Preview the day</span>
            <div class="flex items-center gap-3">
              <input type="range" class="tod-range" style="--track:${dayGradient(mode())}" min="0" max="23.75" step="0.25" value="${nowHour()}" data-tod aria-label="Preview time of day">
              <span class="num w-12 text-right text-sm" data-tod-label>${clock(nowHour())}</span>
              <button type="button" class="btn" data-tod-now>Now</button>
            </div>
          </div>
          <div class="field mb-0"><span class="lbl">Sea state</span>
            <p class="m-0 mb-2 text-sm text-muted">The sea follows how well your habits held over the last 7 days. Try the others here: a preview lasts until you leave Settings, then your own sea comes back.</p>
            <div class="seg-pick !mt-0 !border-0 !pt-0" role="radiogroup" aria-label="Sea state">
              ${[['auto', 'From my habits'], ...Object.entries(SEA).map(([k, v]) => [k, v.name])].map(([v, l]) => `<label><input type="radio" name="sea" value="${v}"${state.seaPreview === v ? ' checked' : ''}> ${l}</label>`).join('')}
            </div>
          </div>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Reminders</div><p class="m-0 text-[14px] text-muted">Set a reminder time on any habit (edit it on Goals). Anchor sends a notification at that time if it isn't held yet, while Anchor is open or installed.</p></div>
          <div>
          <label class="flex cursor-pointer items-center justify-between gap-4">
            <span><b class="block text-[15px]">Habit reminders</b><span class="text-sm text-muted" data-rem-note>${notificationsSupported() ? (Notification.permission === 'denied' ? 'Notifications are blocked for Anchor. Allow them in your browser or system settings, then turn this on.' : 'Your device will ask for permission the first time.') : "This browser can't show notifications. On iPhone, add Anchor to your home screen first."}</span></span>
            <input type="checkbox" class="switch" data-reminders${remindersOn() ? ' checked' : ''}${notificationsSupported() ? '' : ' disabled'}>
          </label>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Sound</div><p class="m-0 text-[14px] text-muted">Rain and waves play quietly behind the app and follow your sea: soft water in a calm harbour, rain on open water, a downpour with thunder in a storm. Holding a habit chimes.</p></div>
          <div>
          <label class="flex cursor-pointer items-center justify-between gap-4">
            <span><b class="block text-[15px]">Sound</b><span class="text-sm text-muted">Ocean sounds and the habit chime. Starts after your first click, as browsers require.</span></span>
            <input type="checkbox" class="switch" data-sound${soundOn() ? ' checked' : ''}>
          </label>
          <label class="mt-5 flex items-center justify-between gap-4" data-vol-row${soundOn() ? '' : ' hidden'}>
            <span class="text-[15px] font-semibold">Ocean volume</span>
            <input type="range" class="tod-range max-w-[240px]" min="0" max="1" step="0.05" value="${ambientVolume()}" data-vol aria-label="Ocean volume">
          </label>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Logbook</div><p class="m-0 text-[14px] text-muted">${lb ? `${entryCount(lb.count)}, using ${sizeText(lb.used)} of ${sizeText(lb.limit)}. ` : ''}Only you can see it, and your companion doesn’t read it.</p></div>
          <div>
          <label class="flex cursor-pointer items-center justify-between gap-4">
            <span><b class="block text-[15px]">Offer to add to the logbook</b><span class="text-sm text-muted">Once a day, after the first habit you hold. You can always add from the book next to a held habit.</span></span>
            <input type="checkbox" class="switch" data-offer${offerOn() ? ' checked' : ''}>
          </label>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Performance</div></div>
          <div>
          <label class="flex cursor-pointer items-center justify-between gap-4">
            <span><b class="block text-[15px]">Low-power ocean</b><span class="text-sm text-muted">Keeps the ocean behind the app still instead of animating it. Easier on laptop batteries and older machines. Reloads Anchor.</span></span>
            <input type="checkbox" class="switch" data-lowpower${store.get('anchor.lowPower', false) ? ' checked' : ''}>
          </label>
          </div>
        </section>

        <section class="set-sec">
          <div><div class="eyebrow mb-2">Account</div></div>
          <div>
          <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
            <dt class="text-muted">Username</dt><dd class="m-0 font-semibold">${esc(state.user.username)}</dd>
            <dt class="text-muted">Timezone</dt><dd class="m-0" data-tz>${esc(state.user.timezone)}</dd>
          </dl>
          <div class="mt-4 flex flex-wrap gap-2">
            <button class="btn" data-sync-tz>Use this device's timezone</button>
            ${demo ? '<button class="btn" data-leave-demo>Leave the demo</button>' : '<button class="btn" data-logout>Log out</button>'}
          </div>
          ${demo ? '' : `
          <details class="mt-8 border-t border-line pt-6">
            <summary class="cursor-pointer font-semibold">Change password</summary>
            <form class="mt-4 max-w-[420px]" data-pw novalidate>
              <div class="field"><label for="pwCur">Current password</label><input class="input" type="password" id="pwCur" autocomplete="current-password"></div>
              <div class="field"><label for="pwNew">New password</label><input class="input" type="password" id="pwNew" autocomplete="new-password"><span class="hint">At least 8 characters.</span></div>
              <div class="field"><label for="pwNew2">Confirm new password</label><input class="input" type="password" id="pwNew2" autocomplete="new-password"></div>
              <p class="err" role="alert"></p>
              <button class="btn btn-primary" type="submit">Change password</button>
            </form>
          </details>
          <div class="mt-6 border-t border-line pt-6">
            <b class="block text-[15px]">Export your data</b>
            <p class="mt-1 mb-3 text-sm text-muted">Everything Anchor holds about you: goals, habits, every logged day, journal and chat.</p>
            <div class="flex flex-wrap gap-2">
              <a class="btn" href="/api/account/export" download>Download JSON</a>
              <a class="btn" href="/api/account/export?format=csv" download>Logged days as CSV</a>
            </div>
          </div>
          <details class="mt-6 border-t border-line pt-6">
            <summary class="cursor-pointer font-semibold" style="color:var(--danger)">Delete account</summary>
            <form class="mt-4 max-w-[420px]" data-del-account novalidate>
              <p class="mt-0 text-sm text-muted">This deletes your account, goals, habits, journal and chat for good, and takes you off your crew's leaderboards. Export first if you want a copy.</p>
              <div class="field"><label for="delPw">Your password</label><input class="input" type="password" id="delPw" autocomplete="current-password"></div>
              <p class="err" role="alert"></p>
              <button class="btn btn-danger" type="submit">Delete my account</button>
            </form>
          </details>`}
          </div>
        </section>
      </div>`;

    root.addEventListener('change', async (e) => {
      const t = e.target;
      // these two change straight away, so put them back if the save fails
      if (t.name === 'animal') {
        const saved = await saveCompanion({ animal: t.value }, `${ANIMALS[t.value].label} it is.`);
        const was = !saved && $(`#an-${state.user?.companion.animal}`, root);
        if (was) was.checked = true;
        return;
      }
      if (t.matches('[data-roam]')) {
        if (!(await saveCompanion({ roam: t.checked }))) t.checked = !!state.user?.companion.roam;
        return;
      }
      if (t.matches('[data-reminders]')) {
        const on = await setReminders(t.checked);
        t.checked = on;
        if (t.checked !== on || (!on && Notification.permission === 'denied')) $('[data-rem-note]', root).textContent = 'Notifications are blocked for Anchor. Allow them in your browser or system settings, then try again.';
        return toast(on ? 'Reminders on' : 'Reminders off', on ? 'ok' : 'info');
      }
      if (t.matches('[data-sound]')) {
        setSoundOn(t.checked);
        $('[data-vol-row]', root).hidden = !t.checked;
        if (t.checked) playHeld(); // a quick sample so you know it's working
        return;
      }
      if (t.matches('[data-offer]')) return setOffer(t.checked);
      if (t.matches('[data-lowpower]')) {
        store.set('anchor.lowPower', t.checked);
        return location.reload();
      }
      if (t.name === 'theme') return setState({ theme: t.value });
      if (t.name === 'sea') return setState({ seaPreview: t.value });
      if (t.matches('[data-daylight]')) {
        store.set('anchor.daylight', t.checked);
        $('[data-tod-row]', root).hidden = !t.checked;
        previewDaylight(null, mode());
        dispatchEvent(new Event('anchor:daylight'));
      }
    });
    // scrub through the day; the real clock comes back with Now or on leaving settings
    root.addEventListener('input', (e) => {
      if (e.target.matches('[data-vol]')) return setAmbientVolume(Number(e.target.value));
      if (!e.target.matches('[data-tod]')) return;
      const h = Number(e.target.value);
      $('[data-tod-label]', root).textContent = clock(h);
      previewDaylight(h, mode());
    });
    $('[data-tod-now]', root).addEventListener('click', () => {
      const h = nowHour();
      $('[data-tod]', root).value = h;
      $('[data-tod-label]', root).textContent = clock(h);
      previewDaylight(null, mode());
    });
    $('[data-name-form]', root).addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#cName', root).value.trim();
      const errEl = $('[data-name-err]', root);
      if (!name) return (errEl.textContent = 'Give your companion a name.');
      const ok = $('[data-name-ok]', root);
      const free = busy($('button', e.target), 'Saving…');
      if (!free) return;
      ok.textContent = '';
      const saved = await saveCompanion({ name }, `Say hi to ${name}.`, errEl);
      free();
      if (saved) {
        ok.textContent = 'Saved';
        setTimeout(() => (ok.textContent = ''), 2500);
      }
    });
    $('[data-sync-tz]', root).addEventListener('click', async (e) => {
      const free = busy(e.currentTarget, 'Updating…');
      if (!free) return;
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await attempt(async () => {
        const { user } = await api.updateAccount({ timezone });
        setState({ user });
        $('[data-tz]', root).textContent = user.timezone;
        return { user, overview: await api.overview() };
      });
      free();
      if (res) {
        setState(res);
        toast(`Timezone set to ${res.user.timezone}`, 'ok');
      }
    });
    $('[data-pw]', root)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const err = $('.err', f);
      const [cur, next, again] = ['#pwCur', '#pwNew', '#pwNew2'].map((id) => $(id, f).value);
      const problems = [];
      if (!cur) problems.push('Enter your current password.');
      if (next.length < 8) problems.push('Use at least 8 characters for the new password.');
      if (next !== again) problems.push("The new passwords don't match.");
      if (problems.length) return (err.innerHTML = problems.map((p) => `<span class="block">${p}</span>`).join(''));
      const free = busy($('[type=submit]', f), 'Changing password…');
      if (!free) return;
      const changed = await attempt(() => api.changePassword(cur, next, again), { errorEl: err });
      free();
      if (changed) {
        f.reset();
        f.closest('details').open = false;
        toast('Password changed', 'ok');
      }
    });
    $('[data-del-account]', root)?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const err = $('.err', f);
      const pw = $('#delPw', root).value;
      if ($('[type=submit]', f).getAttribute('aria-busy') === 'true') return;
      if (!pw) return (err.textContent = 'Enter your password to confirm.');
      err.textContent = '';
      if (!(await attempt(() => api.checkDeletePassword(pw), { errorEl: err }))) return; // wrong password: say so before asking
      const ok = await confirmDialog({ title: 'Delete your account for good?', body: "Everything goes, and it can't be undone.", confirm: 'Delete account' });
      if (!ok) return;
      const free = busy($('[type=submit]', f), 'Deleting your account…');
      if (!free) return;
      const gone = await attempt(() => api.deleteAccount(pw), { errorEl: err });
      free();
      if (gone) {
        history.replaceState(null, '', location.pathname);
        window.dispatchEvent(new CustomEvent('anchor:signed-out'));
        toast('Your account was deleted', 'ok');
      }
    });
    $('[data-logout]', root)?.addEventListener('click', (e) => {
      const free = busy(e.currentTarget, 'Logging out…');
      if (free) window.dispatchEvent(new CustomEvent('anchor:logout', { detail: { failed: free } }));
    });
  },

  unmount() {
    previewDaylight(null, mode());
    if (state.seaPreview !== 'auto') setState({ seaPreview: 'auto' });
  },

  update() {
    if (!root) return;
    const sea = $(`input[name=sea][value="${state.seaPreview}"]`, root);
    if (sea) sea.checked = true;
    // keep the picker's characters in the current mood
    root.querySelectorAll('.pick label').forEach((label) => {
      const key = label.htmlFor.slice(3);
      label.querySelector('svg').outerHTML = animalSvg(key, seaState());
    });
  },
};

const nowHour = () => new Date().getHours() + Math.floor(new Date().getMinutes() / 15) / 4;
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const mode = () =>
  state.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : state.theme;

async function saveCompanion(companion, message, errorEl) {
  const res = await attempt(() => api.updateAccount({ companion }), { errorEl });
  if (!res) return false;
  setState({ user: res.user });
  if (message) toast(message, 'ok');
  return true;
}
