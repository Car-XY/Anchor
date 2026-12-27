// explains the ocean words: a choice to see the demo and a short tour the first time someone signs in,
// and a "?" legend in the header for later (zones, sea states, the sea-floor pill, the stats)
import { anchorSvg } from '../anchors/anchors.js';
import { $, esc, store } from '../lib/util.js';
import { shipSvg } from '../scene/ships.js';
import { SEA, state } from '../state.js';

const ZONE_COLOURS = ['#6f9cb0', '#4c7891', '#335a73', '#223f56', '#14273a'];
const ZONE_ENDS = [200, 1000, 4000, 6000, null];

const STEPS = [
  {
    art: () => anchorSvg('classic', '#5EC8E5', { size: 40 }),
    title: 'A goal is an anchor',
    body: 'Each goal is who you want to become, like “Become a runner”. It gets its own anchor, hanging from a ship on Today.',
  },
  {
    art: () => '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v14M7 12l5 5 5-5"/><path d="M4 21h16"/></svg>',
    title: 'Every habit you hold drops it 10 m',
    body: 'Habits hang off a goal. Tick one and its anchor sinks 10 m deeper, through the real ocean zones. Hold all of today’s habits and the anchor touches the sea floor for the day.',
  },
  {
    art: () => shipSvg('#5EC8E5', { style: 'classic', tier: 2, uid: 'tour', width: 72 }),
    title: 'Metres sink the anchor, miles grow the boat',
    body: 'Every habit you hold also earns miles, and miles upgrade the goal’s boat. Hold at least 70% of what’s due in a Monday to Sunday week and that week is on course, which earns more.',
  },
  {
    art: () => '<svg width="40" height="26" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 7c2-3 4-3 5.3 0S10 10 12 7s3.5-3 5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    title: 'The sea shows your last 7 days',
    body: 'Hold 75% or more of your habits and the water stays a calm harbour. Under 45% brings a storm. Tap the “?” at the top of any page to see this again.',
  },
];

function dialog() {
  let dlg = $('#helpDlg');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    dlg.id = 'helpDlg';
    dlg.setAttribute('aria-labelledby', 'helpTitle');
    document.body.append(dlg);
  }
  return dlg;
}

const tourKey = () => `anchor.toured.${state.user?.id ?? 'x'}`;

/** the first time someone signs in: look around a demo or start fresh, then the tour. once per
    account on this device */
export function firstRun() {
  const seen = store.get(tourKey(), false);
  if (!state.user || seen === true) return;
  // someone who already has goals has met the app before (e.g. on another device)
  if ((state.overview?.goals.length ?? 0) > 0 && (state.overview?.summary.days_aboard ?? 0) > 3) {
    store.set(tourKey(), true);
    return;
  }
  if (seen === 'demo' || state.overview?.goals.length) openTour(); // back from the demo: straight to the tour
  else openWelcome();
}

// main.js opens the demo for any [data-open-demo] button
function openWelcome() {
  const dlg = dialog();
  const card = (art, eyebrow, title, text, button) => `
    <section class="start-card">
      <div class="start-art" aria-hidden="true">${art}</div>
      <div class="eyebrow">${eyebrow}</div>
      <h3>${title}</h3>
      <p>${text}</p>
      ${button}
    </section>`;
  dlg.classList.add('wide');
  dlg.innerHTML = `
    <h2 id="helpTitle" class="mb-2">Welcome aboard, ${esc(state.user.username)}</h2>
    <p class="mb-6 text-muted">See where this can go, or set your first anchor now.</p>
    <div class="start-cards">
      ${card(shipSvg('#CF8B70', { style: 'classic', tier: 6, uid: 'start-demo', width: 280 }), 'Four months in', 'Look around a demo',
        'Open an account that’s been used for months, with goals, streaks, a journal and a crew. Yours stays empty and waits for you.',
        '<button type="button" class="btn btn-primary" data-open-demo>Open the demo</button>')}
      ${card(shipSvg('#7FA8B8', { style: 'classic', tier: 0, uid: 'start-fresh', width: 210 }), 'Day one', 'Start fresh',
        'Take a one-minute tour of how Anchor works, then pick who you want to become.',
        '<button type="button" class="btn" data-fresh>Start fresh</button>')}
    </div>`;
  // still open when the demo loads, which closes it. it comes back if the demo couldn't be opened and they reload
  dlg.querySelector('[data-open-demo]').addEventListener('click', () => {
    dlg.onclose = null;
    store.set(tourKey(), 'demo');
  });
  dlg.querySelector('[data-fresh]').onclick = () => {
    dlg.onclose = null;
    openTour();
  };
  dlg.onclose = () => {
    store.set(tourKey(), true);
    dlg.onclose = null;
  };
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('[data-open-demo]').focus();
}

export function openTour() {
  const dlg = dialog();
  dlg.classList.remove('wide');
  let i = 0;
  const draw = () => {
    const s = STEPS[i];
    dlg.innerHTML = `
      <div class="eyebrow mb-3">How Anchor works · ${i + 1} of ${STEPS.length}</div>
      <div class="tour-step">
        <div class="tour-art" style="color:var(--sea)">${s.art()}</div>
        <div><h2 id="helpTitle" class="mb-2" style="font-size:28px">${esc(s.title)}</h2></div>
      </div>
      <p class="mt-4 mb-6 text-muted">${esc(s.body)}</p>
      <div class="flex items-center justify-between gap-3">
        <div class="tour-dots" aria-hidden="true">${STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="flex gap-2">
          <button type="button" class="btn btn-ghost" data-skip>${i === STEPS.length - 1 ? 'Close' : 'Skip'}</button>
          <button type="button" class="btn btn-primary" data-next>${i === STEPS.length - 1 ? 'Got it' : 'Next'}</button>
        </div>
      </div>`;
    dlg.querySelector('[data-next]').onclick = () => (i < STEPS.length - 1 ? (i++, draw()) : done());
    dlg.querySelector('[data-skip]').onclick = done;
    dlg.querySelector('[data-next]').focus();
  };
  const done = () => {
    store.set(tourKey(), true);
    dlg.close();
  };
  dlg.onclose = () => {
    store.set(tourKey(), true);
    dlg.onclose = null;
  };
  draw();
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('[data-next]').focus();
}

/** the "?" legend */
export function openLegend() {
  const dlg = dialog();
  dlg.classList.remove('wide');
  const zones = state.overview?.zones ?? [];
  dlg.onclose = null;
  dlg.innerHTML = `
    <div class="legend">
      <div class="mb-1 flex items-start justify-between gap-4">
        <div><div class="eyebrow mb-2">Legend</div><h2 id="helpTitle">Reading the sea</h2></div>
        <button type="button" class="icon-btn -mt-1 -mr-2" data-close aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <h3>Anchors and depth</h3>
      <dl>
        <dt>Anchor</dt><dd>One per goal. Its habits hang off it.</dd>
        <dt>10 m</dt><dd>How far an anchor drops for each habit you hold. Depth never goes back up unless you clear a day or delete a habit.</dd>
        <dt>Sea floor</dt><dd>Hold every habit due today under a goal and its anchor touches the floor. “2 habits to the sea floor” means two are left today.</dd>
        <dt>Anchored</dt><dd>That goal’s habits are all held for today.</dd>
        <dt>Days fully held</dt><dd>Days in a row that every habit under a goal was held. One miss resets it, so it can be low while the hold rate is high.</dd>
        <dt>Rest day</dt><dd>A day a habit isn’t scheduled. Rest days never break a streak.</dd>
      </dl>
      <h3>Boats and miles</h3>
      <dl>
        <dt>Miles</dt><dd>What grows a goal’s boat. Each habit you hold earns 10, for the first three a day under each goal. A week’s miles are yours for good seven days after it ends. Days from before the week you made the goal add metres but no miles.</dd>
        <dt>Week on course</dt><dd>A Monday to Sunday where you held at least 70% of what was due. They add up over the life of a goal, and a bad week never resets them.</dd>
        <dt>Voyage</dt><dd>4, 12, 26 and 52 weeks on course each pay a bonus and make every habit worth more, up to double. Tap the boat’s tier on Today for the details.</dd>
        <dt>Waypoint</dt><dd>A checkpoint you write for a goal, like “Run 5 km without stopping”. Reaching one earns 50 miles, or 100 with a file. One is paid a week, and the rest wait their turn.</dd>
        <dt>Laurel</dt><dd>For completing a goal after 12 or more weeks on course. It comes with 250 miles, once per goal.</dd>
        <dt>Mastery</dt><dd>Effects your boat wears on any tier. Weeks on course earn a hull finish, days with a logbook entry earn a wake, and waypoints earn something to fly from the mast. Choose them in the Shipyard.</dd>
        <dt>Earned anchors</dt><dd>Six anchors come from staying with it, like the Claw after 8 weeks on course in one goal. Once you have one it’s yours for any goal, for good.</dd>
        <dt>Logbook</dt><dd>Photos, videos, documents and notes you add to a held habit. A file is worth 10 miles and a note 5, for your best three a week under each goal. Find them all in Journal.</dd>
        <dt>Pause</dt><dd>For illness, trips and breaks. Paused days never count as missed, and you can add up to two weeks after the fact.</dd>
      </dl>
      <h3>Ocean zones</h3>
      <div class="zones">${zones
        .map((z, k) => `<div style="background:${ZONE_COLOURS[k] ?? ZONE_COLOURS.at(-1)}"><span>${esc(z.name)}</span><span class="num">${z.from.toLocaleString()}${ZONE_ENDS[k] ? `–${ZONE_ENDS[k].toLocaleString()}` : '+'} m</span></div>`)
        .join('')}</div>
      <p class="mt-2 mb-0 text-[13px] text-faint">Each anchor sinks through its own zones. The total in the sidebar adds every anchor together.</p>
      <h3>Sea state (your last 7 days)</h3>
      <dl>
        <dt>${SEA.calm.name}</dt><dd>75% or more of scheduled habits held.</dd>
        <dt>${SEA.open.name}</dt><dd>45 to 75% held.</dd>
        <dt>${SEA.storm.name}</dt><dd>Under 45% held.</dd>
        <dt>No data yet</dt><dd>Nothing logged in the last week, so there’s nothing to judge.</dd>
      </dl>
      <div class="dlg-foot flex justify-between gap-2">
        <button type="button" class="btn btn-ghost" data-tour>Replay the tour</button>
        <button type="button" class="btn btn-primary" data-close>Done</button>
      </div>
    </div>`;
  dlg.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => dlg.close()));
  dlg.querySelector('[data-tour]').onclick = () => openTour();
  if (!dlg.open) dlg.showModal();
}
