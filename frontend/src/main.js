import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource-variable/geist-mono';
import './styles/main.css';

import { api, dropPending, flushOutbox, pendingTicks } from './api.js';
import { anchorSvg } from './anchors/anchors.js';
import { mountBuddy } from './companion/buddy.js';
import { applyDaylight } from './lib/daylight.js';
import { grow } from './lib/motion.js';
import { forgetOfflineCopy, keepOverview, registerOffline } from './lib/offline.js';
import { startReminders, stopReminders } from './lib/reminders.js';
import { initSound, playGoalComplete, playHeld, setAmbientSea, setSoundSession } from './lib/sound.js';
import { $, $$, pct, prefersReducedMotion, store, timeOfDay } from './lib/util.js';
import { createOcean } from './ocean/ocean.js';
import { SEA, dayMoved, goalHabits, metres, noSeaData, seaLabel, seaState, setState, state, subscribe } from './state.js';
import { busy, clearUndos, flushDeletes, toast, working } from './ui/feedback.js';
import { firstRun, openLegend } from './ui/help.js';
import { renderAuth } from './views/auth.js';
import { crewView } from './views/crew.js';
import { debrief } from './views/debrief.js';
import { goals } from './views/goals.js';
import { progress } from './views/progress.js';
import { calendar } from './views/calendar.js';
import { reflections } from './views/reflections.js';
import { settings } from './views/settings.js';
import { today } from './views/today.js';

const VIEWS = { today, goals, progress, calendar, crew: crewView, journal: reflections, debrief, settings };

const ICONS = {
  today: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 3.5v6.3M12 14.2v6.3M3.5 12h6.3M14.2 12h6.3"/>',
  goals: '<circle cx="12" cy="4.6" r="1.9"/><path d="M12 6.5V20.5M8.2 9.5h7.6M5 14.2c.6 3.6 3.4 6.3 7 6.3s6.4-2.7 7-6.3"/>',
  progress: '<path d="M3.5 6.5c2 0 2-1.6 4.2-1.6S9.9 6.5 12 6.5s2-1.6 4.2-1.6 2.2 1.6 4.3 1.6"/><path d="M12 9.5v9.5M9.2 16.5l2.8 2.8 2.8-2.8"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 9.8h17M8 3v4M16 3v4"/><path d="M8 13.6h.01M12 13.6h.01M16 13.6h.01M8 17h.01M12 17h.01" stroke-width="2.4"/>',
  crew: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.4-3.3 2.6-5.3 5.5-5.3s5.1 2 5.5 5.3"/><circle cx="16.6" cy="9.4" r="2.5"/><path d="M15.6 14.3c2.6-.2 4.5 1.5 4.9 4.6"/>',
  journal: '<path d="M5.5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H8a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M5.5 17.5A2.5 2.5 0 0 1 8 15h10.5M9.5 8.5h5"/>',
  debrief: '<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H10l-4.5 4v-4h0a1 1 0 0 1-1-1z"/><path d="M9 10h.01M12 10h.01M15 10h.01" stroke-width="2.6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const LABELS = { today: 'Today', goals: 'Goals', progress: 'Progress', calendar: 'Calendar', crew: 'Crew', journal: 'Journal', debrief: 'Debrief', settings: 'Settings' };
const icon = (name, size = 21) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// old links (#habits, #reflections, #timeline) still land somewhere sensible
const ALIASES = { habits: 'goals', reflections: 'journal', timeline: 'progress' };

// the live ocean behind everything. waves follow the sea state, the sky follows the clock,
// and the deeper your anchors have gone in total, the further the view sinks into dark water
let ocean = null;
try {
  // "low-power ocean" in Settings keeps it still, like reduced motion does
  ocean = createOcean($('#ocean'), { reducedMotion: prefersReducedMotion() || store.get('anchor.lowPower', false) });
} catch (err) {
  console.warn('Ocean shader unavailable, using the simple waves.', err);
}
if (!ocean) {
  $('#ocean').hidden = true;
  $('#seaFallback').hidden = false;
}

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const resolvedTheme = () => (state.theme === 'system' ? (darkQuery.matches ? 'dark' : 'light') : state.theme);

function applyTheme() {
  const root = document.documentElement;
  // picking a theme changes everything at once. the slow fades are for the daylight moving on
  if (root.dataset.shown && root.dataset.shown !== resolvedTheme()) {
    root.classList.add('swapping');
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('swapping')));
  }
  root.dataset.shown = resolvedTheme();
  if (state.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = state.theme;
  ocean?.setPalette(resolvedTheme(), timeOfDay());
  applyDaylight(resolvedTheme());
}
darkQuery.addEventListener('change', applyTheme);
setInterval(applyTheme, 5 * 60 * 1000); // the sky follows the clock
setInterval(() => applyDaylight(resolvedTheme()), 60 * 1000); // and so do the accent, text and anchors
addEventListener('anchor:daylight', applyTheme);

// total depth -> 0..1, giving each ocean zone an equal share so early progress shows too
function depthFactor(ov) {
  const zones = ov?.zones;
  const total = ov?.summary.depth ?? 0;
  if (!zones?.length) return 0;
  const ends = [...zones.slice(1).map((z) => z.from), 10935];
  let i = zones.length - 1;
  while (i > 0 && total < zones[i].from) i--;
  const within = Math.min(1, (total - zones[i].from) / (ends[i] - zones[i].from));
  return (i + within) / zones.length;
}

function applySea({ instant = false } = {}) {
  const sea = seaState();
  document.documentElement.dataset.sea = sea;
  ocean?.setSea(sea, { instant });
  setAmbientSea(sea);
  ocean?.setDepth(state.user ? depthFactor(state.overview) : 0, { instant });
}

// the sea's sound starts on your first click or key press (browsers block it before that)
initSound();

// a habit just got held: chime. when it was the last one its goal needed today, the bigger
// goal-complete sound follows. on Today that waits for the anchor to hit the sea floor (the
// scene fires anchor:goal-done), anywhere else it plays straight after the chime
function heldChime(s, key) {
  const [id, day] = key.split('|');
  const ov = s.overview;
  const habit = ov?.habits.find((h) => h.id === Number(id));
  const goal = habit && ov.goals.find((g) => g.id === habit.goal_id);
  const anchored = day === ov?.today && !!goal && goalHabits(goal).every((h) => h.done_today);
  playHeld();
  if (anchored && current !== today) {
    setTimeout(playGoalComplete, 450);
    toast(`Anchor set for “${goal.title}”. Every habit held today`, 'ok');
  }
}
addEventListener('anchor:goal-done', () => playGoalComplete());
// a goal's boat earned a new tier (views/today.js)
addEventListener('anchor:upgrade', () => playGoalComplete());

// nav, header, routing
const buddy = mountBuddy();
let current = null;

function renderNav() {
  $('#brand').innerHTML = `Anchor`;
  $('#nav').innerHTML = Object.keys(VIEWS)
    .map(
      (key) => `<a href="#${key}" data-view="${key}" class="flex items-center gap-3 rounded-2xl px-3 py-2.5 max-[820px]:flex-1 max-[820px]:flex-col max-[820px]:gap-0.5 max-[820px]:px-1 max-[820px]:py-1.5 max-[820px]:text-[11px]${key === 'settings' ? ' max-[820px]:hidden' : ''}">${icon(key)}${LABELS[key]}</a>`,
    )
    .join('');
}

// the total adds every anchor together, so it isn't in a zone itself. the zone shown is the
// deepest anchor's, the same one Today, Goals and Crew use
function renderRailFoot() {
  const ov = state.overview;
  const s = ov?.summary;
  const deepest = ov?.goals.find((g) => g.id === s?.deepest?.goal_id);
  $('#railFoot').innerHTML = s
    ? `<div class="px-1 pb-1"><div class="eyebrow" title="Every anchor's depth added together">Total dropped</div>
        <div class="mt-1.5 text-[26px] leading-none font-semibold tracking-[-0.035em] text-ink num">${metres(s.depth)}</div>
        <div class="mt-2 text-[12.5px]">+${Number(s.week).toLocaleString()} m in 7 days</div>
        ${deepest ? `<div class="mt-1 text-[12.5px]" title="Your deepest anchor">Deepest: ${deepest.zone.name}</div>` : ''}</div>`
    : '';
}

function renderTools() {
  const sea = seaState();
  const s = state.overview?.summary;
  const empty = noSeaData();
  const why = empty
    ? 'Nothing logged in the last 7 days yet. Once you hold a few habits, the sea follows how well they held: 75% or more keeps the harbour calm, under 45% brings a storm.'
    : s?.hold_rate_7 == null
      ? 'Once you have a few days logged, the sea follows how well your habits held over the last 7 days.'
      : `You held ${pct(s.hold_rate_7)} of due habits ${(s.sea_days ?? 7) >= 7 ? 'over the last 7 days' : `over the ${s.sea_days === 1 ? 'one day' : `${s.sea_days} days`} you've tracked so far (the sea looks back up to 7)`}. 75% or more keeps the harbour calm; under 45% brings a storm.`;
  const preview = state.seaPreview !== 'auto' ? ' This is a preview. It goes back to your own sea when you reload, leave Settings or pick “From my habits”.' : '';
  const open = $('#seaCtl')?.open;
  const picking = open && document.activeElement?.name === 'seaPick';
  const name = seaLabel();
  $('#tools').innerHTML = `
    <details class="relative" id="seaCtl"${open ? ' open data-still' : ''}>
      <summary class="chip" aria-label="Sea state: ${name}"><svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 7c2-3 4-3 5.3 0S10 10 12 7s3.5-3 5 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${name}</summary>
      <div class="popover">
        <h3 class="mb-1 text-[21px]">${name}</h3>
        ${empty ? '' : `<p>${SEA[sea].line}</p>`}
        <p>${why}${preview}</p>
        <div class="seg-pick" role="radiogroup" aria-label="Show sea state">
          ${[['auto', 'From my habits'], ...Object.entries(SEA).map(([k, v]) => [k, v.name])]
            .map(([v, l]) => `<label><input type="radio" name="seaPick" value="${v}"${state.seaPreview === v ? ' checked' : ''}> ${l}</label>`)
            .join('')}
        </div>
      </div>
    </details>
    <button type="button" class="help-btn" data-legend aria-label="What do the ocean words mean?" title="What does this mean?">?</button>
    <a class="icon-btn solid min-[821px]:hidden" href="#settings" aria-label="Settings">${icon('settings', 19)}</a>`;
  if (picking) $('#seaCtl input:checked').focus();
  $('#seaCtl').addEventListener('toggle', (e) => e.target.open || delete e.target.dataset.still);
}

document.addEventListener('change', (e) => {
  if (e.target.name === 'seaPick') setState({ seaPreview: e.target.value });
});
document.addEventListener('click', (e) => {
  // dotted underlines explain themselves on hover, and on tap for phones
  const tip = e.target.closest('[data-tip]')?.closest('[title]');
  if (tip) toast(tip.title, 'info');
  if (e.target.closest('[data-legend]')) openLegend();
  const ctl = $('#seaCtl');
  if (ctl?.open && !ctl.contains(e.target)) ctl.open = false;
});
document.addEventListener('keydown', (e) => {
  const ctl = $('#seaCtl');
  if (e.key === 'Escape' && ctl?.open) {
    ctl.open = false;
    ctl.querySelector('summary').focus();
  }
});

function renderHeader(view, key = current && Object.keys(VIEWS).find((k) => VIEWS[k] === view)) {
  $('#viewEyebrow').textContent = view.eyebrow?.() ?? LABELS[key] ?? '';
  if (view.titleHtml) $('#viewTitle').innerHTML = view.titleHtml();
  else $('#viewTitle').textContent = view.title();
  const sub = view.sub();
  $('#viewSub').textContent = sub;
  $('#viewSub').hidden = !sub;
}

// the overview didn't load: say so and offer another go, instead of an empty page
function loadFailed() {
  const box = document.createElement('div');
  box.className = 'empty';
  box.innerHTML = '<h3>Your anchors didn\'t load</h3><p>Check your connection. Everything you\'ve logged is safe.</p><button type="button" class="btn btn-primary mt-4">Try again</button>';
  box.querySelector('button').onclick = () => enterApp(state.user);
  $('#view .view').replaceChildren(box);
}

// Escape closes an open menu and hands the focus back to its button
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  $$('details.menu[open]').forEach((d) => {
    d.open = false;
    d.querySelector('summary').focus();
  });
});

let entering = false; // an account is loading. it shows the page the address asks for once it has
function route() {
  if (!state.user || entering) return;
  let key = location.hash.slice(1);
  if (ALIASES[key]) {
    key = ALIASES[key];
    history.replaceState(null, '', `#${key}`);
  }
  if (!VIEWS[key]) key = 'today';
  const view = VIEWS[key];
  $$('#nav a').forEach((a) => (a.dataset.view === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const fresh = current !== view;
  if (fresh) {
    // Back or a link to another page closes whatever was open on the old one, so no dialog or
    // menu is left floating over a different view
    $$('dialog[open]').forEach((d) => d.close());
  $$('#goalDlg, #habitDlg, #pauseDlg, #waypointDlg, #thenNowDlg, #zipDlg, #logbookDlg, #entryDlg, #shipyardDlg').forEach((d) => d.replaceChildren());
    $$('details.menu[open]').forEach((d) => (d.open = false));
    if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('#nav')) document.activeElement.blur();
    current?.unmount?.();
    current = view;
    const section = document.createElement('section');
    section.className = 'view';
    $('#view').replaceChildren(section);
    view.mount(section);
    scrollTo({ top: 0 });
  }
  renderHeader(view, key);
  document.body.dataset.view = key; // e.g. hides the phone settings shortcut on Settings itself
  document.title = key === 'today' ? 'Anchor' : `${LABELS[key]} · Anchor`;
  buddy.show(key !== 'debrief');
  view.update();
  if (!state.overview) loadFailed();
  if (fresh) {
    // replay the header's rise and let the new page's charts build themselves
    const header = $('main > header');
    header.classList.remove('enter');
    void header.offsetWidth;
    header.classList.add('enter');
    requestAnimationFrame(() => grow($('#view .view')));
  }
}
addEventListener('hashchange', route);

subscribe((s, patch) => patch.overview && keepOverview());
subscribe((s, patch) => {
  if ('theme' in patch) applyTheme();
  if (patch.justLogged) heldChime(s, patch.justLogged);
  if ('overview' in patch || 'seaPreview' in patch) {
    applySea();
    if (s.user) {
      renderTools();
      renderRailFoot();
    }
  }
  if (s.user && current) {
    current.update();
    renderHeader(current);
  }
});

// days follow the timezone saved on the account. signing in sets it, but people stay signed in while
// they travel, so match this device whenever the app is opened or comes back to the front
async function matchTimezone() {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  if (!state.user || !timeZone || state.user.timezone === timeZone || !navigator.onLine) return false;
  try {
    const { user } = await api.updateAccount({ timezone: timeZone });
    setState({ user });
    toast(`Timezone changed to ${user.timezone.replaceAll('_', ' ')} to match this device`);
    return true;
  } catch {
    return false; // tried again next time
  }
}

// login state
async function enterApp(user, { welcome, loading = working('Loading your anchors…', { delay: 400 }) } = {}) {
  entering = true;
  setState({ user });
  setSoundSession(true);
  $('#auth').hidden = true;
  $('#app').hidden = false;
  $('#demoBar').hidden = !user.demo;
  renderNav();
  try {
    await syncOutbox({ quiet: true });
    await matchTimezone();
    const [overview, companion] = await Promise.all([api.overview(), api.companion()]);
    setState({ overview, companion });
    if (welcome) loading.done(welcome);
    else loading.close();
  } catch (err) {
    loading.fail(err.message);
  }
  applySea({ instant: true });
  renderTools();
  renderRailFoot();
  current?.unmount?.();
  current = null;
  entering = false;
  route();
  buddy.start();
  if (!user.demo) {
    startReminders();
    firstRun();
  }
}

// leave nothing of theirs behind: the next account shows the app before its own data has loaded
function clearOut() {
  buddy.stop();
  stopReminders();
  current?.unmount?.();
  current = null;
  setState({ user: null, overview: null });
  $('#view').replaceChildren();
  ['#viewEyebrow', '#viewTitle', '#viewSub', '#tools', '#railFoot'].forEach((sel) => $(sel).replaceChildren());
  $$('dialog[open]').forEach((d) => d.close());
  clearUndos();
}

function showAuth({ forget = true, mode = 'login' } = {}) {
  if (forget) forgetOfflineCopy().catch(() => {});
  setSoundSession(false);
  clearOut();
  $('#app').hidden = true;
  $('#auth').hidden = false;
  applySea({ instant: true });
  renderAuth($('#auth'), {
    mode,
    onSignedIn: (user, mode) =>
      enterApp(user, { welcome: mode === 'register' ? `Welcome aboard, ${user.username}` : null }),
  });
}

// from one account to another without the sign-in page: into the demo, and back out of it
async function changeAccount(user) {
  await forgetOfflineCopy().catch(() => {});
  clearOut();
  history.replaceState(null, '', location.pathname + location.search);
  if (user) await enterApp(user);
  else showAuth({ mode: 'register' }); // they looked around before signing up
}

async function openDemo(btn) {
  const free = busy(btn, 'Opening the demo…');
  if (!free) return;
  try {
    if (state.user) {
      await flushDeletes();
      await flushOutbox();
    }
    const { user } = await api.openDemo();
    await changeAccount(user);
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    free();
  }
}

async function leaveDemo(btn) {
  const free = busy(btn, 'Leaving the demo…');
  if (!free) return;
  try {
    await flushDeletes();
    const { user } = await api.leaveDemo();
    dropPending();
    await changeAccount(user);
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    free();
  }
}
document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-open-demo]');
  if (open) openDemo(open);
  const leave = e.target.closest('[data-leave-demo]');
  if (leave) leaveDemo(leave);
});

window.addEventListener('anchor:signed-out', async () => {
  if (!state.user) return;
  if (!state.user.demo) return showAuth();
  // demos are cleared after a day. the server knows whose account to go back to
  dropPending();
  clearOut();
  const { user } = await api.session().catch(() => ({ user: null }));
  await changeAccount(user);
  toast('That demo has ended', 'info');
});
// detail.failed: puts the Log out button back when we're still logged in
window.addEventListener('anchor:logout', async ({ detail }) => {
  await flushDeletes();
  await flushOutbox(); // anything that still can't be sent waits for this person's next login
  try {
    await api.logout();
  } catch (err) {
    // 401: already logged out. anything else means the session is still open, so don't say otherwise
    if (err.status !== 401) {
      detail?.failed?.();
      return toast(`You're still logged in. ${err.message}`, 'danger');
    }
  }
  // back to a plain URL, so the next person to sign in doesn't land on #settings
  history.replaceState(null, '', location.pathname + location.search);
  showAuth();
  toast('Logged out', 'ok');
});

// fields with a length cap show a counter as they get close, so nothing is cut off silently
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) || !(t.maxLength > 0) || t.type === 'password') return;
  let counter = t.nextElementSibling?.classList.contains('char-count') ? t.nextElementSibling : null;
  const len = t.value.length;
  const max = t.maxLength;
  if (len < max * 0.7) return counter?.remove();
  if (!counter) {
    counter = document.createElement('span');
    counter.className = 'char-count';
    counter.setAttribute('aria-live', 'polite');
    t.after(counter);
  }
  counter.textContent = len >= max ? `${len}/${max}: that's the limit` : `${len}/${max}`;
  counter.classList.toggle('near', len < max);
  counter.classList.toggle('full', len >= max);
});

// refetch if the window was hidden for a while (e.g. left open overnight)
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return void (hiddenAt = Date.now());
  if (state.user && ((await matchTimezone()) || dayMoved() || Date.now() - hiddenAt > 10 * 60 * 1000)) {
    try {
      setState({ overview: await api.overview() });
    } catch {
      /* handled by the 401 listener */
    }
  }
  applyTheme();
});

applyTheme();
(async () => {
  const loading = working('Loading Anchor…', { delay: 400 });
  try {
    const { user } = await api.session();
    if (user) return await enterApp(user, { loading });
    showAuth();
    loading.close();
  } catch (err) {
    showAuth({ forget: false }); // the server didn't answer, which doesn't mean they're logged out
    loading.fail(err.message);
  }
})();

// send any ticks made while offline
async function syncOutbox({ quiet } = {}) {
  const sent = await flushOutbox((overview) => state.user && setState({ overview }));
  if (pendingTicks()) return; // the timer below tries again
  if (sent && !quiet) toast(`Back online · synced ${sent} offline ${sent === 1 ? 'change' : 'changes'}`, 'ok');
}
addEventListener('online', () => state.user && (state.overview ? syncOutbox() : enterApp(state.user)));
// the browser can say it's online while requests fail, so saved ticks also retry on a timer. the
// same timer brings in the new day if the app is left open past midnight
setInterval(async () => {
  if (!state.user || document.hidden) return;
  if (pendingTicks()) await syncOutbox();
  if (dayMoved()) api.overview().then((overview) => setState({ overview })).catch(() => {});
}, 60 * 1000);
addEventListener('offline', () => state.user && toast("You're offline. Ticks and amounts are saved and will sync when you're back.", 'info'));

// install + offline: the service worker keeps the app shell and your last overview, and
// replays habit ticks made offline once you're back (see public/sw.js and api.js)
registerOffline();

// skip link: the hash is the router, so focus the page content directly instead of linking to #main
document.querySelector('[data-skip]')?.addEventListener('click', () => {
  const target = $('#app').hidden ? $('#auth input') : $('#main');
  target?.focus();
});
