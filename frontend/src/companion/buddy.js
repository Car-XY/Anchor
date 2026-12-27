// floating companion. it waits in the corner by default. with "follow my cursor" on (desktop
// only) it swims after your cursor, keeping a little distance, and steps aside while you type.
// it shares one tip per session from /api/companion/nudge, and another only after you've done
// something (and not more than every ten minutes). "Quiet today" stops unprompted tips until tomorrow.
// click it to chat: a small window opens and it swims over to sit on top of it.
import { api } from '../api.js';
import { esc, prefersReducedMotion, store } from '../lib/util.js';
import { seaState, state, subscribe } from '../state.js';
import { animalSvg } from './animals.js';
import { createMiniChat } from './minichat.js';

const GAP = 92; // how far it keeps from the cursor (px, centre to cursor)
const REFRESH_EVERY = 5 * 60 * 1000; // keeps the tips fresh, but doesn't show one by itself
const FIRST_TIP = 8000;
const TIP_GAP = 10 * 60 * 1000; // at least this long between unprompted tips
const SHOW_FOR = 10000;
const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]';

const todayKey = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local
const quietToday = () => store.get('anchor.quietDay', '') === todayKey();
const tippedThisSession = () => {
  try {
    return sessionStorage.getItem('anchor.tipped') === '1';
  } catch {
    return false;
  }
};
const markTipped = () => {
  try {
    sessionStorage.setItem('anchor.tipped', '1');
  } catch {
    /* storage blocked */
  }
};

export function mountBuddy() {
  const el = document.createElement('div');
  el.className = 'buddy';
  el.innerHTML = `
    <div class="bubble" role="status" hidden>
      <div class="who"></div><div class="say"></div>
      <div class="bubble-acts">
        <button type="button" class="btn btn-primary btn-sm" data-reply>Reply</button>
        <button type="button" class="btn btn-ghost btn-sm" data-next>Another tip</button>
        <button type="button" class="btn btn-ghost btn-sm" data-hush>Hide</button>
        <button type="button" class="btn btn-ghost btn-sm" data-quiet title="No more tips until tomorrow. You can still click me to chat.">Quiet today</button>
      </div>
    </div>
    <button type="button" class="buddy-body"><div class="buddy-flip"><div class="buddy-tilt"><div class="buddy-bob"></div></div></div></button>`;
  document.body.append(el);

  const bubble = el.querySelector('.bubble');
  const bob = el.querySelector('.buddy-bob');
  const tilt = el.querySelector('.buddy-tilt');
  const btn = el.querySelector('.buddy-body');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  let x = 0, y = 0, vx = 0, vy = 0;
  let px = null, py = null; // last pointer position
  let raf = 0, last = 0;
  let visible = false, hovering = false, typing = false;
  let allowed = true, started = false; // the page can hide it (Debrief), and it waits for start()
  let tips = [], tipIdx = 0, lastShown = 0;
  let hideTimer = 0, tipTimer = 0, firstTimer = 0;
  let lastAnimal = '', lastMood = '';
  let shownTip = ''; // the tip in the bubble (or behind the dot on phones), for Reply

  const chat = createMiniChat({
    onOpen() {
      hush();
      el.classList.remove('has-tip');
      el.classList.add('chatting');
      reposition();
      // the window rises into place, so measure again once it has settled, or the companion
      // ends up sitting over the name instead of on top of the window
      chat.el.addEventListener('animationend', reposition, { once: true });
      setTimeout(reposition, 600);
    },
    onClose() {
      el.classList.remove('chatting');
      reposition();
      btn.focus({ preventScroll: true });
    },
  });

  const following = () => visible && state.user?.companion.roam && !prefersReducedMotion() && finePointer.matches && !typing;
  const paused = () => !bubble.hidden || hovering;
  const size = () => ({ w: el.offsetWidth || 96, h: el.offsetHeight || 72 });

  function bounds() {
    const { w, h } = size();
    const vw = document.documentElement.clientWidth || innerWidth; // leaves out the scrollbar
    const mobile = innerWidth <= 820;
    // on desktop it stays out of the sidebar, so it never sits on the nav labels
    const rail = mobile ? 0 : document.querySelector('#app:not([hidden]) .rail')?.getBoundingClientRect().right ?? 0;
    return { left: rail + 8, top: 8, right: vw - w - 8, bottom: innerHeight - h - (mobile ? 96 : 14) };
  }

  function chatSpot() {
    const r = chat.rect();
    const { w, h } = size();
    return { x: Math.max(8, r.left + 10), y: Math.max(8, r.top - h + 16), w };
  }

  function apply() {
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    el.classList.toggle('bubble-right', x + size().w / 2 < innerWidth / 2);
    el.classList.toggle('bubble-below', y < 230);
  }

  function frame(now) {
    raf = 0;
    if (!following()) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000 || 0.016);
    last = now;
    const { w, h } = size();
    let tx = x, ty = y;
    if (chat.isOpen()) {
      const spot = chatSpot();
      tx = spot.x;
      ty = spot.y;
    } else if (px != null && !paused()) {
      const cx = x + w / 2, cy = y + h / 2;
      const dx = px - cx, dy = py - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > GAP) {
        tx = px - (dx / dist) * GAP - w / 2;
        ty = py - (dy / dist) * GAP - h / 2;
      }
    }
    const b = bounds();
    if (!chat.isOpen()) {
      tx = Math.min(b.right, Math.max(b.left, tx));
      ty = Math.min(b.bottom, Math.max(b.top, ty));
    }
    // a soft spring: it accelerates after you, overshoots a touch, then settles
    const swim = { calm: 1, open: 1.25, storm: 1.6 }[seaState()] ?? 1;
    const k = 9 * swim, damp = 5.2;
    vx += (tx - x) * k * dt;
    vy += (ty - y) * k * dt;
    const f = Math.exp(-damp * dt);
    vx *= f;
    vy *= f;
    x += vx * dt;
    y += vy * dt;
    if (vx < -25) el.classList.add('left');
    else if (vx > 25) el.classList.remove('left');
    const facing = el.classList.contains('left') ? -1 : 1;
    const angle = Math.max(-16, Math.min(16, vy * 0.045)) * facing;
    tilt.style.transform = `rotate(${angle.toFixed(1)}deg)`;
    el.classList.toggle('fast', Math.hypot(vx, vy) > 260);
    apply();
    const moving = Math.hypot(vx, vy) > 2 || Math.hypot(tx - x, ty - y) > 1;
    if (moving) raf = requestAnimationFrame(frame);
    else {
      tilt.style.transform = '';
      if (chat.isOpen()) el.classList.remove('left'); // settle facing the conversation
    }
  }

  const kick = () => {
    if (!raf && following()) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  function dock() {
    cancelAnimationFrame(raf);
    raf = 0;
    el.classList.add('docked');
    tilt.style.transform = '';
    if (chat.isOpen()) {
      const spot = chatSpot();
      el.classList.remove('left');
      x = spot.x;
      y = spot.y;
    } else {
      const spot = parkingSpot();
      el.classList.toggle('left', spot.x > innerWidth / 2);
      x = spot.x;
      y = spot.y;
    }
    apply();
  }

  // pick the corner that covers the least: sample a grid of points under each candidate spot and
  // count how many land on something you'd want to read or click. it stays put unless another
  // corner is clearly better, so it doesn't hop about while you scroll
  const BUSY = 'button, a, summary, input, textarea, select, label, [role=button], [tabindex]:not(#main):not(.scene-wrap), li, p, h1, h2, h3, h4, td, th, img, .cal-cell, .stat, .card, .scene-hud > *, .depth-rail';
  let spotKey = 'br';
  function coverScore(sx, sy) {
    const { w, h } = size();
    let n = 0;
    for (const fx of [0.15, 0.5, 0.85]) {
      for (const fy of [0.2, 0.55, 0.9]) {
        const hit = document.elementFromPoint(sx + w * fx, sy + h * fy);
        // the scene's open water is fine to swim over, but not its HUD pills or depth rail
        if (!hit || el.contains(hit) || hit.closest('canvas') || (hit.closest('svg.scene') && !hit.closest('button, [role=button]'))) continue;
        if (hit.closest(BUSY)) n++;
      }
    }
    return n;
  }
  function parkingSpot() {
    const b = bounds();
    const mid = Math.max(b.top, Math.round((b.top + b.bottom) / 2));
    const spots = {
      br: { x: b.right, y: b.bottom },
      bl: { x: b.left, y: b.bottom },
      mr: { x: b.right, y: mid },
      ml: { x: b.left, y: mid },
    };
    const was = el.style.visibility;
    el.style.visibility = 'hidden'; // so the samples see what's underneath
    const scores = Object.fromEntries(Object.entries(spots).map(([k, p]) => [k, coverScore(p.x, p.y)]));
    el.style.visibility = was;
    let best = spotKey in spots ? spotKey : 'br';
    for (const k of Object.keys(spots)) if (scores[k] < scores[best] - 1 || (scores[k] === 0 && scores[best] > 0)) best = k;
    spotKey = best;
    return spots[best];
  }

  // after scrolling or a re-render, check the parking spot again
  let parkTimer = 0;
  const repark = () => {
    clearTimeout(parkTimer);
    parkTimer = setTimeout(() => {
      if (visible && !following() && !chat.isOpen() && !hovering) dock();
    }, 300);
  };
  addEventListener('scroll', repark, { passive: true, capture: true });
  new MutationObserver(repark).observe(document.getElementById('view') ?? document.body, { childList: true, subtree: true });

  function reposition() {
    if (!visible) return;
    if (following()) {
      el.classList.remove('docked');
      const b = bounds();
      x = Math.min(b.right, Math.max(b.left, x));
      y = Math.min(b.bottom, Math.max(b.top, y));
      apply();
      kick();
    } else dock();
  }

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    px = e.clientX;
    py = e.clientY;
    kick();
  }, { passive: true });

  // keep out of the way of forms: it goes back to its corner while you type (and on phones,
  // where the corner is near the fields, it ducks out of sight until you're done)
  addEventListener('focusin', (e) => {
    if (!e.target.matches?.(TEXT_FIELD) || el.contains(e.target) || chat.el.contains(e.target)) return;
    typing = true;
    el.classList.toggle('tucked', !finePointer.matches);
    hush();
    reposition();
  });
  addEventListener('focusout', (e) => {
    if (!e.target.matches?.(TEXT_FIELD)) return;
    setTimeout(() => {
      if (document.activeElement?.matches?.(TEXT_FIELD) && !chat.el.contains(document.activeElement)) return;
      typing = false;
      el.classList.remove('tucked');
      reposition();
    }, 0);
  });
  addEventListener('resize', reposition);
  // a click anywhere else puts the tip away, so it never blocks what you were reaching for
  addEventListener('pointerdown', (e) => {
    if (!bubble.hidden && !el.contains(e.target)) hush();
  }, { capture: true });
  finePointer.addEventListener?.('change', reposition);

  // ---------- tips ----------
  function say(text, { sticky = false, actions = true } = {}) {
    if (!text || !visible || chat.isOpen()) return;
    shownTip = text;
    el.querySelector('.who').textContent = state.user.companion.name;
    el.querySelector('.say').innerHTML = esc(text);
    el.querySelector('.bubble-acts').hidden = !actions;
    el.querySelector('[data-next]').hidden = tips.length < 2;
    bubble.hidden = false;
    el.classList.remove('has-tip');
    lastShown = Date.now();
    clearTimeout(hideTimer);
    if (!sticky) hideTimer = setTimeout(hush, SHOW_FOR);
  }
  function hush() {
    bubble.hidden = true;
    clearTimeout(hideTimer);
    kick();
  }

  const canInterrupt = () =>
    visible && !typing && !quietToday() && !chat.isOpen() && !document.hidden && !document.querySelector('dialog[open], details.menu[open]');

  function nextTip({ sticky = false } = {}) {
    if (!tips.length) return false;
    const text = tips[tipIdx % tips.length];
    tipIdx++;
    if (!finePointer.matches && !sticky) {
      el.classList.add('has-tip'); // on phones a bubble covers too much, so just show a dot
      shownTip = text;
      return true;
    }
    say(text, { sticky });
    return true;
  }

  async function fetchTips() {
    if (!state.user) return false;
    try {
      const res = await api.nudge();
      const fresh = res.tips?.length ? res.tips : [res.text].filter(Boolean);
      const changed = fresh.join('|') !== tips.join('|');
      if (changed) {
        tips = fresh;
        tipIdx = 0;
      }
      return changed;
    } catch {
      return false; // tips are optional
    }
  }

  // tips stay fresh in the background, but only show on their own once per session (see start)
  // and after you've done something (see the subscribe below)
  function schedule() {
    clearInterval(tipTimer);
    tipTimer = setInterval(fetchTips, REFRESH_EVERY);
  }

  function draw() {
    const animal = state.user?.companion.animal ?? 'seal';
    const m = seaState();
    if (animal === lastAnimal && m === lastMood) return;
    lastAnimal = animal;
    lastMood = m;
    bob.innerHTML = animalSvg(animal, m);
    btn.setAttribute('aria-label', `Chat with ${state.user?.companion.name ?? 'your companion'}`);
  }

  function setVisible(on) {
    visible = on;
    el.hidden = !on;
    if (!on) {
      cancelAnimationFrame(raf);
      raf = 0;
      bubble.hidden = true;
      chat.close({ silent: true });
      el.classList.remove('chatting');
      return;
    }
    reposition();
  }

  let reacting = 0;
  function react(kind) {
    if (!visible) return;
    const cls = kind === 'spin' ? 'spin' : 'hop';
    el.classList.remove('hop', 'spin');
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(reacting);
    reacting = setTimeout(() => el.classList.remove(cls), 1100);
  }

  // click the companion to talk to it. a tip waiting behind the dot (phones) comes along
  btn.addEventListener('click', () => {
    const waiting = el.classList.contains('has-tip') ? shownTip : '';
    chat.toggle({ replyTo: waiting });
  });
  el.addEventListener('pointerenter', () => (hovering = true));
  el.addEventListener('pointerleave', () => {
    hovering = false;
    kick();
  });
  el.querySelector('[data-hush]').addEventListener('click', hush);
  el.querySelector('[data-quiet]').addEventListener('click', () => {
    store.set('anchor.quietDay', todayKey());
    hush();
    el.classList.remove('has-tip');
  });
  el.querySelector('[data-next]').addEventListener('click', () => nextTip({ sticky: true }));
  el.querySelector('[data-reply]').addEventListener('click', () => chat.open({ replyTo: shownTip }));

  // a goal menu opening wins over a tip that could cover it
  document.addEventListener('toggle', (e) => e.target.matches?.('details.menu') && e.target.open && hush(), true);

  // celebrate with the anchor scene
  addEventListener('anchor:held', () => react('hop'));
  addEventListener('anchor:zone', (e) => {
    react('spin');
    const { title, zone } = e.detail ?? {};
    setTimeout(() => {
      if (visible && !chat.isOpen() && !typing) say(`${title} just sank into the ${zone}. That's a milestone worth noticing.`, { actions: false });
    }, 900);
  });
  addEventListener('anchor:anchored', (e) => {
    react('spin');
    const title = e.detail?.title;
    setTimeout(() => {
      if (canInterrupt() && bubble.hidden) say(title ? `Anchor's down for ${title}. That's another vote for who you're becoming.` : "Anchor's down. Nicely held.", { actions: false });
    }, 500);
  });

  let debounce = 0;
  subscribe((s, patch) => {
    if (!s.user) return setVisible(false);
    draw();
    if ('overview' in patch && patch.overview) {
      // a tip that names a habit you've just held, or counts what's left, is out of date at once
      if (!bubble.hidden && shownTip) {
        const held = patch.overview.habits?.filter((h) => h.done_today).map((h) => h.title) ?? [];
        if (/ to go\b/.test(shownTip) || held.some((t) => shownTip.includes(t))) hush();
      }
      clearTimeout(debounce);
      debounce = setTimeout(async () => {
        const before = tips;
        const changed = await fetchTips();
        // a tip on screen that your new data has made out of date (like "1 habit to go" right
        // after you held it) quietly goes away instead of sitting there being wrong
        if (changed && before.includes(shownTip) && !tips.includes(shownTip)) {
          bubble.hidden = true;
          el.classList.remove('has-tip');
        }
        // after a change in your data, share a fresh tip, but not too often
        // (and not before the first one has had its turn)
        if (changed && lastShown && canInterrupt() && bubble.hidden && Date.now() - lastShown > TIP_GAP) nextTip();
      }, 2500);
    }
    if ('user' in patch) reposition();
  });

  return {
    start() {
      draw();
      const b = bounds();
      x = b.right;
      y = b.bottom;
      el.classList.add('left');
      apply();
      started = true;
      setVisible(allowed);
      clearTimeout(firstTimer);
      firstTimer = setTimeout(async () => {
        await fetchTips();
        if (tippedThisSession()) return void (lastShown = Date.now());
        if (canInterrupt() && bubble.hidden && !lastShown && nextTip()) markTipped();
      }, FIRST_TIP);
      schedule();
    },
    stop() {
      started = false;
      chat.reset();
      setVisible(false);
      clearInterval(tipTimer);
      clearTimeout(firstTimer);
      tips = [];
    },
    show(on) {
      allowed = on;
      setVisible(on && started);
    },
  };
}
