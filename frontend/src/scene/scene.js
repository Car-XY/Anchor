// the anchor scene on Today: a ship on the surface, one goal's anchor on a chain,
// and the sea floor far below. the svg "world" is taller than the window onto it,
// so the camera can follow the anchor down and pan back up to the ship. you can
// also scroll or drag inside it to look around yourself.
//
// each habit held lowers the anchor a step (it shakes, particles fly off). when
// every habit under the goal is held, it drops to the floor, kicks up sand, and
// a light runs up the chain to the ship, with the camera following, to show the goal
// is set for the day.
import { anchorParts, shade, tone } from '../anchors/anchors.js';
import { flourishFor, milesOf, tierFor, wearOf } from '../lib/progression.js';
import { bandOf, creatureDefs, seaLife } from './creatures.js';
import { chainArt, hawseFor, ship, wakeOf } from './ships.js';

export { shipSvg } from './ships.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 600;
const DEFAULT_VIEW_H = 440;
const WORLD_H = 1200;
const SURFACE = 214;
const SUN = { dawn: [62, 176, '#ffb36b'], day: [482, 72, '#ffe17a'], dusk: [530, 168, '#ff9a5c'] };
const FLOOR = 1142; // top of the sand under the anchor
const AX = 428; // the anchor hangs under the hawse pipe at the bow
const SCALE = 0.9;
const RING = { x: 50 * SCALE, y: 13 * SCALE }; // where the chain meets the anchor
const TOP_Y = 238; // ring height when the anchor is raised
const FLOOR_Y = FLOOR - 103 * SCALE; // ring height when it's resting on the sand
const PARTIAL = 0.86; // partly done never quite reaches the floor
const PIVOT = { x: 295, y: 202 }; // the ship rocks around this point
const MASTHEAD = -30; // the tallest rig's top
const SWAY = { calm: 1.6, open: 3.5, storm: 7 }; // degrees of rock
const ROCK = { calm: 1.3, open: 1.7, storm: 2.3 }; // how fast it rocks

export const ringYFor = (frac) => (frac >= 1 ? FLOOR_Y : TOP_Y + (FLOOR_Y - TOP_Y) * frac * PARTIAL);
export const WORLD = { height: WORLD_H, surface: SURFACE, floor: FLOOR };

const SKY = {
  dawn: ['#8fa8e8', '#ffd2b0'],
  day: ['#6ec3f0', '#d3f1fd'],
  dusk: ['#5f6fc9', '#ffb08a'],
  night: ['#0b1c3a', '#2c4a7a'],
};
const STORM_SKY = { night: ['#0d1824', '#2a3a4a'], other: ['#6d8394', '#aebdc8'] };
// water by how deep the goal has gone overall: top, middle, deep
const WATER = [
  ['#3fa9e6', '#1e7fc4', '#0e4f8a'],
  ['#3a9bd8', '#1a5fa3', '#0c2f63'],
  ['#3592cf', '#164b86', '#071c40'],
  ['#2f87c4', '#10396c', '#040f2a'],
  ['#2a7db9', '#0c2b57', '#02081a'],
];
const SAND = [
  ['#f3d9a4', '#e4c185'],
  ['#d8c49a', '#c3ae83'],
  ['#8f8a7e', '#7a7568'],
  ['#5d6470', '#4d535e'],
  ['#3f4652', '#323843'],
];
const WAVES = { calm: [4, 100], open: [8, 100], storm: [15, 200] }; // amplitude, wavelength
const RAY_LEN = 520; // how far the sunlight reaches down before it's gone
// rain falls through a tile this tall. each layer is drawn twice, one copy a tile above the other,
// and slides down exactly one tile per loop, so when it jumps back the picture is identical and
// the drops look like they fall forever
const RAIN_TILE = 440;
const RAIN_TOP = -220; // above the highest the camera can see
const RAIN_SLANT = 5 / 14; // sideways per unit down

const ease = {
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  fall: (t) => t * t * (1.6 - 0.6 * t), // speeds up like it's falling
};

function wavePath(y, amp, len, close) {
  let d = `M-200 ${y} Q${-200 + len / 4} ${y - amp} ${-200 + len / 2} ${y}`;
  for (let x = -200 + len; x <= 1000; x += len / 2) d += ` T${x} ${y}`;
  return `${d} V${close} H-200Z`;
}

const el = (tag, attrs = {}, html = '') => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (html) n.innerHTML = html;
  return n;
};

const rnd = (a, b) => a + Math.random() * (b - a);
let instances = 0; // gradient ids have to be unique per scene on the page

const STATIC = (id) => `
<defs>
  <linearGradient id="${id}-sky" gradientUnits="userSpaceOnUse" x1="0" y1="-120" x2="0" y2="${SURFACE}">
    <stop offset="0" data-k="sky0"/><stop offset="1" data-k="sky1"/>
  </linearGradient>
  <linearGradient id="${id}-water" gradientUnits="userSpaceOnUse" x1="0" y1="${SURFACE - 20}" x2="0" y2="${WORLD_H}">
    <stop offset="0" data-k="w0"/><stop offset=".32" data-k="w1"/><stop offset="1" data-k="w2"/>
  </linearGradient>
  <linearGradient id="${id}-ray" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="${id}-rayfade" gradientUnits="userSpaceOnUse" x1="0" y1="${SURFACE + 20}" x2="0" y2="${SURFACE + RAY_LEN}">
    <stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#999"/><stop offset="1" stop-color="#000"/>
  </linearGradient>
  <mask id="${id}-raymask" maskUnits="userSpaceOnUse" x="-300" y="${SURFACE}" width="1200" height="${RAY_LEN + 40}">
    <rect x="-300" y="${SURFACE}" width="1200" height="${RAY_LEN + 40}" fill="url(#${id}-rayfade)"/>
  </mask>
  <radialGradient id="${id}-glow"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
  ${creatureDefs(id)}
</defs>
<g class="world">
  <rect x="-10" y="-400" width="${W + 20}" height="${SURFACE + 420}" fill="url(#${id}-sky)"/>
  <g data-part="sky"></g>
  <g data-part="clouds"></g>
  <g data-part="storm"></g>
  <g><path class="wave-move back" data-part="wave-back" opacity=".75"/></g>
  <g><path class="wave-move" data-part="wave-under" fill="url(#${id}-water)"/></g>
  <g data-part="vessel"></g>
  <g><path class="wave-move" data-part="wave-front" fill="url(#${id}-water)" fill-opacity=".8"/></g>
  <rect x="-10" y="${SURFACE + 60}" width="${W + 20}" height="${WORLD_H - SURFACE}" fill="url(#${id}-water)"/>
  <g data-part="wake"></g>
  <g class="rays" data-part="rays" mask="url(#${id}-raymask)"></g>
  <g data-part="life"></g>
  <g data-part="floor"></g>
  <g data-part="chain"></g>
  <g data-part="anchor"><g data-part="swing"><g class="shake"><g data-part="anchor-art" transform="scale(${SCALE})"></g></g></g></g>
  <g data-part="fx"></g>
</g>`;

// one layer of rain: n drops scattered over a tile, plus the same drops one tile up and over,
// sliding down the slant by exactly one tile per loop (see RAIN_TILE)
function rainLayer(n, len, width, opacity, secs) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = rnd(-20, 640 + RAIN_TILE * RAIN_SLANT);
    const y = rnd(0, RAIN_TILE);
    d += `M${x.toFixed(0)} ${y.toFixed(0)}l${(-len * RAIN_SLANT).toFixed(1)} ${len}`;
  }
  const drift = -RAIN_TILE * RAIN_SLANT;
  const drops = `<path d="${d}" stroke="#dbe8f2" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"/>`;
  return `<g class="rain" style="--fall:${RAIN_TILE}px;--drift:${drift.toFixed(1)}px;animation-duration:${secs}s">${drops}<g transform="translate(${(-drift).toFixed(1)} ${-RAIN_TILE})">${drops}</g></g>`;
}

function cloud(x, y, s, fill) {
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><circle cx="0" cy="10" r="16"/><circle cx="20" cy="0" r="22"/><circle cx="44" cy="8" r="17"/><rect x="-14" y="8" width="72" height="18" rx="9"/></g>`;
}

function starfish(x, y) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 7 : 17;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${(x + r * Math.cos(a)).toFixed(1)} ${(y + r * Math.sin(a)).toFixed(1)}`;
  }
  return `<path d="${d}Z" fill="#ffe29a" stroke="#f4c86a" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x - 4}" cy="${y - 1}" r="2" fill="#1b1b1f"/><circle cx="${x + 4}" cy="${y - 1}" r="2" fill="#1b1b1f"/>
    <path d="M${x - 3} ${y + 4}q3 3 6 0" stroke="#1b1b1f" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <circle cx="${x - 9}" cy="${y - 6}" r="1.6" fill="#f4c86a"/><circle cx="${x + 10}" cy="${y + 4}" r="1.6" fill="#f4c86a"/>`;
}

export function createScene(svg, { reducedMotion = false, onEvent = () => {}, onView = () => {}, topInset = () => 36 } = {}) {
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const uid = `sc${++instances}`;
  svg.innerHTML = STATIC(uid);
  const part = (k) => svg.querySelector(`[data-part="${k}"]`);
  const stop = (k) => svg.querySelector(`[data-k="${k}"]`);
  const world = svg.querySelector('.world');
  const vessel = part('vessel');
  const wake = part('wake');
  const anchorG = part('anchor');
  const swingG = part('swing');
  const shakeG = anchorG.querySelector('.shake');
  let chainLines = [];
  const fx = part('fx');
  const wrap = svg.parentElement;

  let goalId = null;
  let color = '#7FA8B8';
  let ringY = TOP_Y; // where the chain meets the anchor
  let camY = 0; // top of the window onto the world
  let camTop = MASTHEAD; // how high the camera can rise
  let viewH = DEFAULT_VIEW_H; // the window's height in world units, follows the box's shape
  let rigX = 0; // the ship, chain and anchor slide sideways together when you switch goals
  let frac = 0;
  let set = false;
  let manual = false; // you scrolled the view yourself, so the camera stops following
  let seq = 0; // bumps whenever a new anchor animation starts, so old ones stop
  let playing = ''; // what the anchor is moving to show, while it moves
  let camSeq = 0; // same for camera-only moves (the depth rail, "find my anchor")
  let sea = 'calm';
  let tod = 'day';
  let zone = 0;
  let alive = true;
  let onScreen = true;
  let raf = 0;
  let rock = 0;
  let bob = 0;
  let lastView = '';
  let depth = 0; // the goal's depth in metres: picks the sea life (its miles pick the boat's tier)
  let tier = 0;
  let shownStyle = 'classic'; // and the line it's drawn from, while the last goal's ship sails off
  let shownTier = 0; // the tier the ship is drawn at (lags tier until the unlock moment)
  let flourish = 0;
  let wear = {}; // mastery: the finish, wake and masthead this boat has on
  let style = 'classic'; // the goal's anchor, which picks its ship line
  let refit = false; // a new tier is waiting for its unlock moment before the ship is redrawn
  let band = -1; // depth band the sea life was last picked for

  const camMax = () => Math.max(0, WORLD_H - viewH);
  const clampCam = (y) => Math.min(camMax(), Math.max(camTop, y));
  const camFor = (y) => clampCam(y - viewH * 0.66);
  const restCam = () => (set ? camTop : camFor(ringY));

  // the hawse pipe on the bow, after the ship has rocked and bobbed
  function hawse() {
    const a = (rock * Math.PI) / 180;
    const pipe = hawseFor(shownStyle, shownTier); // each ship carries its hawse pipe at its own height
    const dx = pipe.x - PIVOT.x;
    const dy = pipe.y - PIVOT.y;
    return {
      x: PIVOT.x + dx * Math.cos(a) - dy * Math.sin(a) + rigX,
      y: PIVOT.y + dx * Math.sin(a) + dy * Math.cos(a) + bob,
    };
  }

  // everything that moves is placed from these few numbers, every frame, so the
  // chain can't come loose from the ship or the anchor
  function place() {
    vessel.setAttribute('transform', `translate(${rigX.toFixed(2)} ${bob.toFixed(2)}) rotate(${rock.toFixed(3)} ${PIVOT.x} ${PIVOT.y})`);
    wake.setAttribute('transform', `translate(${rigX.toFixed(2)} ${(bob * 0.6).toFixed(2)})`);
    const ax = AX + rigX;
    const h = hawse();
    chainLines.forEach((l) => {
      l.setAttribute('x1', h.x.toFixed(2));
      l.setAttribute('y1', (h.y + 2).toFixed(2));
      l.setAttribute('x2', ax.toFixed(2));
      l.setAttribute('y2', (ringY - 4).toFixed(2));
    });
    anchorG.setAttribute('transform', `translate(${(ax - RING.x).toFixed(2)} ${(ringY - RING.y).toFixed(2)})`);
    const swing = set ? 9 : reducedMotion ? 0 : SWAY[sea] * 1.1 * Math.sin(performance.now() / 1000 * ROCK[sea] * 0.85 + 1.2);
    swingG.setAttribute('transform', `rotate(${swing.toFixed(3)} ${RING.x} ${RING.y})`);
    world.setAttribute('transform', `translate(0 ${(-camY).toFixed(2)})`);
    const key = `${camY.toFixed(1)}|${ringY.toFixed(1)}|${viewH.toFixed(1)}|${manual}`;
    if (key !== lastView) {
      lastView = key;
      onView({ camY, viewH, worldH: WORLD_H, ringY, surface: SURFACE, floor: FLOOR, manual,
        anchorInView: ringY + 95 > camY && ringY - 10 < camY + viewH });
    }
  }

  function tick(now) {
    raf = 0;
    if (!alive || !onScreen) return;
    const t = now / 1000;
    rock = SWAY[sea] * Math.sin(t * ROCK[sea]);
    bob = 2.2 * Math.sin(t * ROCK[sea] * 1.37 + 0.6);
    place();
    raf = requestAnimationFrame(tick);
  }
  const loop = () => {
    if (!reducedMotion && !raf && alive && onScreen) raf = requestAnimationFrame(tick);
  };

  // live() says whether this animation still owns the scene
  function tween(from, to, ms, fn, onFrame, live) {
    if (reducedMotion || ms <= 0) {
      onFrame(to);
      place();
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now) => {
        if (!live()) return resolve(false);
        const t = Math.min(1, (now - t0) / ms);
        onFrame(from + (to - from) * fn(t));
        place();
        if (t < 1) requestAnimationFrame(step);
        else resolve(true);
      };
      requestAnimationFrame(step);
    });
  }
  const wait = (ms, live) => new Promise((r) => setTimeout(() => r(live()), reducedMotion ? 0 : ms));
  const owns = (token) => () => token === seq && alive;
  // the camera only follows while you haven't taken it over by scrolling
  const follow = (y) => {
    if (!manual) camY = clampCam(y);
  };

  // ---------- the window onto the world ----------
  // topInset() is how much of the box, in px, is covered by pills. the camera rises far enough that
  // they don't hide the masthead or its lantern
  function clearMasts() {
    camTop = MASTHEAD - (topInset() * W) / (wrap.clientWidth || 600);
  }
  function fit() {
    const w = wrap.clientWidth || 600;
    const h = wrap.clientHeight || 440;
    viewH = Math.min(1000, Math.max(300, (W * h) / w));
    clearMasts();
    svg.setAttribute('viewBox', `0 0 ${W} ${viewH.toFixed(2)}`);
    camY = manual ? clampCam(camY) : restCam();
    place();
  }
  const ro = new ResizeObserver(fit);
  ro.observe(wrap);
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    loop();
  });
  io.observe(wrap);

  function panBy(dy) {
    const next = clampCam(camY + dy);
    if (Math.abs(next - camY) < 0.01) return false;
    camSeq++; // your scroll wins over any camera move still running
    camY = next;
    manual = true;
    place();
    return true;
  }
  const worldPerPx = () => viewH / (wrap.clientHeight || 1);

  // scrolling over the scene moves the camera. at the top or bottom it lets the page scroll on
  wrap.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? wrap.clientHeight : 1;
    if (panBy(e.deltaY * unit * worldPerPx())) e.preventDefault();
  }, { passive: false });

  // drag to pan, with a mouse or a finger
  let drag = null;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, a, input')) return;
    drag = { y: e.clientY, cam: camY, id: e.pointerId, moved: false };
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      wrap.setPointerCapture(e.pointerId);
      wrap.classList.add('grabbing');
    }
    const next = clampCam(drag.cam - dy * worldPerPx());
    if (next !== camY) {
      camSeq++;
      camY = next;
      manual = true;
      place();
    }
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) wrap.releasePointerCapture?.(e.pointerId);
    wrap.classList.remove('grabbing');
    drag = null;
  };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);

  wrap.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 70, ArrowUp: -70, PageDown: viewH * 0.8, PageUp: -viewH * 0.8 }[e.key];
    if (step != null) {
      if (panBy(step)) e.preventDefault();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      panBy((e.key === 'Home' ? -1 : 1) * WORLD_H);
    }
  });

  async function panTo(y, ms = 900) {
    const ct = ++camSeq;
    await tween(camY, clampCam(y), ms, ease.inOut, (c) => (camY = c), () => ct === camSeq && alive);
  }

  // ---------- drawing ----------
  function paintSky() {
    const stormy = sea === 'storm';
    const [top, hor] = stormy ? STORM_SKY[tod === 'night' ? 'night' : 'other'] : SKY[tod];
    stop('sky0').setAttribute('stop-color', top);
    stop('sky1').setAttribute('stop-color', hor);
    let s = '';
    if (tod === 'night') {
      for (let i = 0; i < 26; i++) {
        s += `<circle class="twinkle" cx="${rnd(10, 590).toFixed(0)}" cy="${rnd(-60, 170).toFixed(0)}" r="${rnd(0.8, 2).toFixed(1)}" fill="#fff" style="animation-delay:${rnd(-3, 0).toFixed(1)}s"/>`;
      }
      if (!stormy) s += '<circle cx="486" cy="66" r="20" fill="#f4f1de"/><circle cx="479" cy="60" r="4" fill="#e1dcc2"/><circle cx="493" cy="73" r="2.6" fill="#e1dcc2"/>';
    } else if (!stormy) {
      // dawn rises on the left, dusk sets on the right, both clear of the hull
      const [cx, cy, c] = SUN[tod];
      s += `<circle cx="${cx}" cy="${cy}" r="58" fill="url(#${uid}-glow)"/><circle cx="${cx}" cy="${cy}" r="26" fill="${c}"/>`;
    }
    part('sky').innerHTML = s;
    const white = tod === 'night' ? '#4d6489' : stormy ? '#8a9aa8' : '#ffffff';
    part('clouds').innerHTML = [
      // kept in the band below the HUD pills and above the horizon, so they drift behind the ship
      // instead of poking out around the pills
      [30, 128, 0.9, 95, -10],
      [260, 150, 0.65, 120, -70],
      [420, 118, 1.1, 140, -30],
    ]
      .map(([x, y, sc, dur, delay]) => `<g class="cloud" style="animation-duration:${dur}s;animation-delay:${delay}s" opacity="${tod === 'night' ? '.4' : '.92'}">${cloud(x - 300, y, sc, white)}</g>`)
      .join('');
    if (stormy) {
      // a far layer (fine, faint, slower) and a near one (longer, brighter, faster) for depth
      const rain = rainLayer(95, 10, 1.1, 0.4, 0.78) + rainLayer(55, 17, 1.7, 0.68, 0.52);
      part('storm').innerHTML = `<g transform="translate(0 ${RAIN_TOP})">${rain}</g>${cloud(40, 10, 1.4, '#55687a')}${cloud(300, -10, 1.6, '#4b5d6e')}${cloud(470, 20, 1.2, '#5d7082')}`;
    } else part('storm').innerHTML = '';
  }

  function paintWater() {
    let [w0, w1, w2] = WATER[zone];
    if (sea === 'storm') w0 = '#4f86a8';
    if (tod === 'night') w0 = shade(w0, -0.35);
    stop('w0').setAttribute('stop-color', w0);
    stop('w1').setAttribute('stop-color', w1);
    stop('w2').setAttribute('stop-color', w2);
    const [amp, len] = WAVES[sea];
    part('wave-back').setAttribute('d', wavePath(SURFACE - 8, amp * 0.8, len, SURFACE + 40));
    part('wave-back').setAttribute('fill', shade(w0, 0.35));
    // the front wave is a little see-through so the hull below the waterline shows. an opaque
    // copy of it sits behind the ship, so the water itself looks the same either way
    const front = wavePath(SURFACE, amp, len, SURFACE + 64); // overlaps the water below, so no seam
    part('wave-front').setAttribute('d', front);
    part('wave-under').setAttribute('d', front);
    part('rays').innerHTML = sunShafts();
  }

  // sunlight breaking through the surface (crepuscular rays, or "god rays"): thin soft shafts
  // that all lean away from the sun, flicker as the waves above them move, and fade out with
  // depth. no sun means no shafts: not at night, not under storm cloud, not in the deep zones
  function sunShafts() {
    if (tod === 'night' || sea === 'storm' || zone >= 2) return '';
    const sun = SUN[tod][0]; // matches where the sun is drawn in the sky
    const src = { x: sun, y: -260 };
    const strength = (zone ? 0.6 : 1) * (sea === 'open' ? 0.75 : 1);
    let out = '';
    for (let i = 0; i < 9; i++) {
      const x = sun + rnd(-300, 300);
      const dx = x - src.x;
      const dy = SURFACE - src.y;
      const ang = (-Math.atan2(dx, dy) * 180) / Math.PI;
      const w = rnd(8, 26);
      const wb = w * rnd(1.8, 2.6); // they spread as they go down
      const a = (rnd(0.07, 0.16) * strength).toFixed(3);
      out += `<g transform="translate(${x.toFixed(1)} ${SURFACE - 4}) rotate(${ang.toFixed(2)})"><path class="ray" d="M${-w / 2} 0H${w / 2}L${wb / 2} ${RAY_LEN}H${-wb / 2}Z" fill="url(#${uid}-ray)" style="opacity:${a};animation-duration:${rnd(4, 9).toFixed(1)}s;animation-delay:${rnd(-9, 0).toFixed(1)}s"/></g>`;
    }
    return out;
  }

  function paintDepths() {
    const [sand, sandD] = SAND[zone];
    const shallow = zone <= 1;
    let floor = `
      <path d="M-10 1124Q90 1100 200 1118T420 1114T610 1108V1210H-10Z" fill="${sandD}"/>
      <path d="M520 1120q18-30 44-16q22 14 4 30z" fill="${shade(sandD, -0.25)}"/>
      <path d="M-10 1146Q60 1128 130 1140T260 1138T400 1146T520 1134T610 1140V1210H-10Z" fill="${sand}"/>
      <path d="M40 1146q10-26 34-22q24 4 22 24z" fill="#6d7f8f"/><path d="M58 1136q8-6 16-2" stroke="#8fa1b0" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    if (shallow) {
      floor += `
        <path class="weed" d="M110 1142C100 1110 122 1090 110 1060C100 1035 116 1015 110 996" stroke="#3dbe8b" stroke-width="8" fill="none" stroke-linecap="round"/>
        <path class="weed" style="animation-delay:-1.2s" d="M128 1144C122 1120 138 1104 130 1080" stroke="#2fa577" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path class="weed" style="animation-delay:-.6s" d="M556 1140C548 1112 566 1094 556 1066C548 1046 560 1030 556 1014" stroke="#3dbe8b" stroke-width="7" fill="none" stroke-linecap="round"/>
        <g stroke="#f06ba8" stroke-width="7" stroke-linecap="round" fill="none"><path d="M196 1146V1110M196 1124L178 1104M196 1118L214 1098M178 1104V1090M214 1098L222 1086"/></g>
        ${starfish(296, 1152)}
        <path d="M486 1154q-14-20 0-30q14 10 0 30z" fill="#ffc9b5"/><path d="M486 1154l-6-22M486 1154l6-22M486 1154v-26" stroke="#f3a68d" stroke-width="1.6"/>`;
    } else {
      floor += '<path class="weed" d="M110 1142C104 1120 118 1106 110 1086" stroke="#3b6b62" stroke-width="7" fill="none" stroke-linecap="round"/>';
    }
    // the creatures and glowing specks come from the depth table in creatures.js, so the reef
    // fish give way to lanternfish, anglerfish and the like as the anchor goes deeper
    band = bandOf(depth);
    const kin = seaLife(depth, { uid, seed: (goalId ?? 0) + 1 });
    part('floor').innerHTML = floor + kin.floor;
    let life = kin.life;
    for (let i = 0; i < 9; i++) {
      const x = i < 5 ? rnd(100, 130) : rnd(540, 570);
      life += `<circle class="bub" cx="${x.toFixed(0)}" cy="1080" r="${rnd(2, 5).toFixed(1)}" fill="none" stroke="#fff" stroke-width="1.6" opacity="0" style="animation-duration:${rnd(5, 9).toFixed(1)}s;animation-delay:${rnd(-9, 0).toFixed(1)}s"/>`;
    }
    part('life').innerHTML = life;
  }

  function paintVessel() {
    if (!refit) shownTier = tier;
    shownStyle = style;
    vessel.innerHTML = `<g class="hull-wrap">${ship(color, { tod, sea, uid, style, tier: shownTier, wear })}</g>`;
    wake.innerHTML = wakeOf(style, shownTier, wear.wake, uid);
    part('chain').innerHTML = chainArt(flourish); // the streak is in its links
    chainLines = [...part('chain').children];
    if (svg.dataset.ready) place(); // new lines have no ends yet, and with reduced motion no frame follows
  }

  function paintGoal(goal) {
    color = goal?.color ?? '#9fb3c4';
    paintVessel();
    part('anchor-art').innerHTML = goal ? anchorParts(goal.style, color) : '';
    anchorG.style.display = goal ? '' : 'none';
    part('chain').style.display = goal ? '' : 'none';
  }

  // ---------- effects ----------
  function burst(x, y, { count = 16, big = false } = {}) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const bubble = i % 3 === 0;
      const node = bubble
        ? el('circle', { r: rnd(3, 6).toFixed(1), fill: 'none', stroke: '#fff', 'stroke-width': 2 })
        : el('path', { d: 'M0 -7L2 -2L7 0L2 2L0 7L-2 2L-7 0L-2 -2Z', fill: i % 2 ? color : '#ffe58a' });
      fx.append(node);
      const a = rnd(0, Math.PI * 2);
      const dist = rnd(40, big ? 150 : 105);
      const dx = Math.cos(a) * dist;
      const dy = Math.sin(a) * dist - (bubble ? rnd(30, 80) : 0);
      const s = rnd(0.6, 1.3);
      node.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(${s}) rotate(0deg)`, opacity: 1 },
          { transform: `translate(${x + dx}px, ${y + dy}px) scale(${s * 0.3}) rotate(${rnd(-160, 160)}deg)`, opacity: 0 },
        ],
        { duration: rnd(650, 1100), easing: 'cubic-bezier(.15,.8,.3,1)', fill: 'forwards' },
      ).onfinish = () => node.remove();
    }
  }

  // every habit under the goal held: rings of warm light spread out from the anchor on the
  // sand, and a column of glinting bubbles rises from it toward the ship
  function glory() {
    if (reducedMotion) return;
    const x = AX + rigX;
    const y = FLOOR - 30;
    // the anchor itself swells and settles
    shakeG.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: 0.3 }, { transform: 'scale(.96)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 1500, easing: 'ease-in-out' });
    // a fan of light turns slowly behind the anchor
    const fan = el('g', {});
    for (let i = 0; i < 12; i++) {
      const [a, half, len] = [(i / 12) * Math.PI * 2, 0.085, i % 2 ? 430 : 560];
      const at = (d) => `${(Math.cos(a + d) * len).toFixed(1)} ${(Math.sin(a + d) * len).toFixed(1)}`;
      fan.append(el('path', { d: `M0 0L${at(-half)}L${at(half)}Z`, fill: i % 3 ? '#ffe7a3' : color, opacity: i % 2 ? 0.16 : 0.24 }));
    }
    fx.append(fan);
    fan.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.1) rotate(0deg)`, opacity: 0 },
        { transform: `translate(${x}px, ${y}px) scale(1) rotate(14deg)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${x}px, ${y}px) scale(1.15) rotate(40deg)`, opacity: 0 },
      ],
      { duration: 3000, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => fan.remove();
    const glow = el('circle', { cx: 0, cy: 0, r: 90, fill: `url(#${uid}-glow)` });
    fx.append(glow);
    glow.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.2)`, opacity: 0 },
        { transform: `translate(${x}px, ${y}px) scale(3)`, opacity: 0.95, offset: 0.25 },
        { transform: `translate(${x}px, ${y}px) scale(4)`, opacity: 0 },
      ],
      { duration: 2600, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => glow.remove();
    for (let i = 0; i < 4; i++) {
      const ring = el('circle', { cx: 0, cy: 0, r: 10, fill: 'none', stroke: i % 2 ? color : '#ffe7a3', 'stroke-width': 4, 'vector-effect': 'non-scaling-stroke' });
      fx.append(ring);
      ring.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(1, .55)`, opacity: 0.95 },
          { transform: `translate(${x}px, ${y}px) scale(40, 24)`, opacity: 0 },
        ],
        { duration: 2200, delay: i * 260, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
      ).onfinish = () => ring.remove();
    }
    for (let i = 0; i < 56; i++) {
      const spark = i % 3 !== 0;
      const node = spark
        ? el('path', { d: 'M0 -6L1.6 -1.6L6 0L1.6 1.6L0 6L-1.6 1.6L-6 0L-1.6 -1.6Z', fill: i % 2 ? '#ffe58a' : '#fff6d6' })
        : el('circle', { r: rnd(3, 7).toFixed(1), fill: 'none', stroke: '#fff', 'stroke-width': 1.8 });
      fx.append(node);
      const sx = x + rnd(-70, 70);
      const rise = rnd(260, 620);
      const sway = rnd(-130, 130);
      const s = rnd(0.8, 2);
      node.animate(
        [
          { transform: `translate(${sx}px, ${y + 10}px) scale(${s * 0.4})`, opacity: 0 },
          { transform: `translate(${sx + sway * 0.4}px, ${y - rise * 0.25}px) scale(${s})`, opacity: 1, offset: 0.2 },
          { transform: `translate(${sx + sway}px, ${y - rise}px) scale(${s * 0.5}) rotate(${rnd(-180, 180)}deg)`, opacity: 0 },
        ],
        { duration: rnd(1800, 3200), delay: rnd(0, 700), easing: 'cubic-bezier(.25,.6,.35,1)', fill: 'both' },
      ).onfinish = () => node.remove();
    }
  }

  // the light has reached the ship: it flares at the bow and sparks fly off the deck
  function cheer() {
    if (reducedMotion) return;
    const { x, y } = hawse();
    const flare = el('circle', { r: 90, fill: `url(#${uid}-glow)` });
    fx.append(flare);
    flare.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 1 },
        { transform: `translate(${x}px, ${y}px) scale(3)`, opacity: 0 },
      ],
      { duration: 1300, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
    ).onfinish = () => flare.remove();
    burst(x, y, { count: 36, big: true });
  }

  // the boat just earned a new tier: a ring of gold light and sparkles around it. a rehaul
  // (a whole new ship) also throws up a wall of spray, and the new ship rises out of it
  function refitShip({ rehaul = false } = {}) {
    refit = false;
    if (reducedMotion || !rehaul) {
      paintVessel();
      upgradeBurst();
      return;
    }
    spray();
    const wrapOf = () => vessel.querySelector('.hull-wrap');
    const out = wrapOf().animate([{ opacity: 1, filter: 'brightness(1)' }, { opacity: 0, filter: 'brightness(2.2)' }], { duration: 520, easing: 'ease-in', fill: 'forwards' });
    out.onfinish = () => {
      paintVessel();
      wrapOf().animate(
        [
          { opacity: 0, transform: 'translate(0, 26px)', filter: 'brightness(2.2)' },
          { opacity: 1, transform: 'translate(0, 0)', filter: 'brightness(1)' },
        ],
        { duration: 1100, easing: 'cubic-bezier(.2,.8,.3,1)' },
      );
      upgradeBurst();
    };
  }

  // a wall of white water along the hull
  function spray() {
    for (let i = 0; i < 46; i++) {
      const node = el('circle', { r: rnd(4, 11).toFixed(1), fill: i % 3 ? '#ffffff' : '#cfeefc', opacity: 0.9 });
      fx.append(node);
      const x = rnd(110, 500) + rigX;
      const y = SURFACE - 4;
      const up = rnd(40, 150);
      node.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 0.95 },
          { transform: `translate(${x + rnd(-30, 30)}px, ${y - up}px) scale(1.4)`, opacity: 0.85, offset: 0.45 },
          { transform: `translate(${x + rnd(-50, 50)}px, ${y - up * 0.4}px) scale(1.8)`, opacity: 0 },
        ],
        { duration: rnd(1100, 1700), delay: rnd(0, 250), easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' },
      ).onfinish = () => node.remove();
    }
  }

  function upgradeBurst() {
    if (reducedMotion) return;
    const x = 300 + rigX;
    const y = 130 + bob;
    const glow = el('circle', { cx: 0, cy: 0, r: 110, fill: `url(#${uid}-glow)` });
    fx.append(glow);
    glow.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 0 },
        { transform: `translate(${x}px, ${y}px) scale(1.4)`, opacity: 0.9, offset: 0.3 },
        { transform: `translate(${x}px, ${y}px) scale(2)`, opacity: 0 },
      ],
      { duration: 2400, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => glow.remove();
    for (let i = 0; i < 40; i++) {
      const node = i % 4
        ? el('path', { d: 'M0 -6L1.6 -1.6L6 0L1.6 1.6L0 6L-1.6 1.6L-6 0L-1.6 -1.6Z', fill: i % 2 ? '#ffe58a' : '#fff6d6' })
        : el('circle', { r: rnd(2, 4).toFixed(1), fill: color });
      fx.append(node);
      const a = rnd(0, Math.PI * 2);
      const r0 = rnd(20, 60);
      const r1 = rnd(120, 230);
      const s = rnd(0.6, 1.4);
      node.animate(
        [
          { transform: `translate(${x + Math.cos(a) * r0}px, ${y + Math.sin(a) * r0 * 0.6}px) scale(${s * 0.3})`, opacity: 0 },
          { transform: `translate(${x + Math.cos(a) * r1 * 0.5}px, ${y + Math.sin(a) * r1 * 0.3}px) scale(${s})`, opacity: 1, offset: 0.3 },
          { transform: `translate(${x + Math.cos(a) * r1}px, ${y + Math.sin(a) * r1 * 0.6 - 30}px) scale(${s * 0.4}) rotate(${rnd(-180, 180)}deg)`, opacity: 0 },
        ],
        { duration: rnd(1400, 2400), delay: rnd(0, 500), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
      ).onfinish = () => node.remove();
    }
  }

  function puff() {
    if (reducedMotion) return;
    for (let i = 0; i < 22; i++) {
      const node = el('circle', { r: rnd(4, 10).toFixed(1), fill: i % 2 ? SAND[zone][0] : SAND[zone][1] });
      fx.append(node);
      const dir = i % 2 ? 1 : -1;
      const dx = dir * rnd(20, 120);
      const dy = -rnd(10, 70);
      node.animate(
        [
          { transform: `translate(${AX}px, ${FLOOR + 6}px) scale(.4)`, opacity: 0.95 },
          { transform: `translate(${AX + dx}px, ${FLOOR + dy}px) scale(1.5)`, opacity: 0 },
        ],
        { duration: rnd(700, 1300), easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' },
      ).onfinish = () => node.remove();
    }
    wrap?.classList.remove('bump');
    void wrap?.offsetWidth;
    wrap?.classList.add('bump');
  }

  function shake() {
    if (reducedMotion) return Promise.resolve();
    return shakeG.animate(
      [
        { transform: 'rotate(0deg)' },
        { transform: 'rotate(-15deg)' },
        { transform: 'rotate(13deg)' },
        { transform: 'rotate(-9deg)' },
        { transform: 'rotate(5deg)' },
        { transform: 'rotate(0deg)' },
      ],
      { duration: 560, easing: 'ease-out' },
    ).finished;
  }

  // ---------- sequences ----------
  async function lowerTo(next, live) {
    burst(AX + rigX, ringY + 50);
    await shake();
    if (!live()) return;
    const from = ringY;
    const fromCam = camY;
    const to = ringYFor(next);
    await tween(0, 1, 1000, ease.inOut, (t) => {
      ringY = from + (to - from) * t;
      follow(fromCam + (camFor(to) - fromCam) * t);
    }, live);
  }

  async function dropToFloor(live) {
    burst(AX + rigX, ringY + 50, { count: 24, big: true });
    await shake();
    if (!live()) return;
    const from = ringY;
    const fromCam = camY;
    let ok = await tween(0, 1, 1350, ease.fall, (t) => {
      ringY = from + (FLOOR_Y - from) * t;
      follow(fromCam + (camFor(FLOOR_Y) - fromCam) * Math.min(1, t * 1.15));
    }, live);
    if (!ok) return;
    set = true;
    puff();
    glory();
    onEvent('landed');
    ok = await tween(0, 1, 380, (t) => Math.sin(t * Math.PI), (t) => (ringY = FLOOR_Y - 12 * t), live);
    if (!ok || !(await wait(1400, live))) return;
    // then back up to the ship, with a light running up the chain
    if (!manual) {
      const light = el('circle', { r: 26, fill: `url(#${uid}-glow)` });
      fx.append(light);
      const [bottom, fromTop] = [ringY, camY];
      ok = await tween(0, 1, 2300, ease.inOut, (t) => {
        follow(fromTop + (camTop - fromTop) * t);
        const h = hawse();
        light.setAttribute('cx', (AX + rigX + (h.x - AX - rigX) * t).toFixed(1));
        light.setAttribute('cy', (bottom + (h.y - bottom) * t).toFixed(1));
        light.setAttribute('opacity', manual ? 0 : 1); // scrolled away: let them look
      }, live);
      light.remove();
      if (!ok) return;
      if (!manual) cheer();
    }
    onEvent('anchored');
  }

  async function raiseTo(next, live) {
    set = false;
    const from = ringY;
    const fromCam = camY;
    const to = ringYFor(next);
    await tween(0, 1, 900, ease.inOut, (t) => {
      ringY = from + (to - from) * t;
      follow(fromCam + (camFor(to) - fromCam) * t);
    }, live);
  }

  function snap(nextFrac, nextSet, { cam = true } = {}) {
    frac = nextFrac;
    set = nextSet;
    ringY = ringYFor(set ? 1 : frac);
    if (cam) camY = restCam();
    place();
  }

  async function switchTo(goal, nextFrac, nextSet, live, intro) {
    const first = !svg.dataset.ready;
    if (!first && !reducedMotion) {
      // the whole rig sails off: ship, chain and anchor together
      if (!(await tween(rigX, -W * 0.95, 520, ease.in, (v) => (rigX = v), live))) return;
    }
    goalId = goal?.id ?? null;
    paintGoal(goal);
    paintWater();
    paintDepths();
    svg.dataset.ready = '1';
    manual = false;
    snap(nextFrac, nextSet, { cam: false });
    const target = restCam();
    if (first || reducedMotion) {
      rigX = 0;
      const partial = intro && !nextSet && nextFrac > 0 && !reducedMotion;
      camY = partial ? camTop : target;
      place();
      loop();
      if (partial && (await wait(700, live))) await panTo(target, 1600);
      return;
    }
    // ...and the next one sails in while the camera finds its anchor
    rigX = W * 0.95;
    const fromCam = camY;
    await tween(0, 1, 950, ease.out, (t) => {
      rigX = W * 0.95 * (1 - t);
      camY = fromCam + (target - fromCam) * t;
    }, live);
  }

  // ---------- public ----------
  return {
    /** goal: overview goal or null. animate: play the change since the last update */
    async update(goal, { animate = false, intro = false } = {}) {
      // Today redraws for small things too (the logbook offer after a tick). that mustn't cut the
      // anchor's move short, so only something new to show does
      const showing = JSON.stringify([goal?.id, goal?.done_today, goal?.due_today, goal?.all_done, goal?.depth, goal?.style, milesOf(goal), flourishFor(goal?.streak ?? 0), wearOf(goal)]);
      if (!animate && playing === showing) return;
      const cut = playing;
      playing = '';
      clearMasts();
      const due = goal?.due_today ?? 0;
      const nextFrac = due ? goal.done_today / due : 0;
      const nextSet = !!goal?.all_done;
      const newZone = Math.min(4, goal?.zone?.index ?? 0);
      const live = owns(++seq);
      const newDepth = goal?.depth ?? 0;
      const newTier = tierFor(milesOf(goal));
      const newFlourish = flourishFor(goal?.streak ?? 0);
      const newWear = wearOf(goal);

      if ((goal?.id ?? null) !== goalId || !svg.dataset.ready) {
        style = goal?.style ?? 'classic';
        refit = false;
        zone = newZone;
        depth = newDepth;
        tier = newTier;
        flourish = newFlourish;
        wear = newWear;
        return switchTo(goal, nextFrac, nextSet, live, intro);
      }
      depth = newDepth;
      const newStyle = goal?.style ?? 'classic';
      if (newTier !== tier || newFlourish !== flourish || newStyle !== style || Object.keys(newWear).some((k) => newWear[k] !== wear[k])) {
        // a tier earned just now waits for celebrateUpgrade() to show the new ship
        if (animate && newTier > tier && !reducedMotion) refit = true;
        tier = newTier;
        flourish = newFlourish;
        wear = newWear;
        style = newStyle;
        paintVessel();
      }
      if (newZone !== zone) {
        zone = newZone;
        paintWater();
        paintDepths();
      } else if (bandOf(depth) !== band) paintDepths();
      rigX = 0;
      const prevFrac = frac;
      const prevSet = set;
      frac = nextFrac;
      if (!animate || reducedMotion) {
        snap(nextFrac, nextSet, { cam: !manual });
        // with reduced motion nothing drops, but the goal is still held: say so the same way
        if (animate && nextSet && !prevSet) {
          onEvent('landed');
          onEvent('anchored');
        } else if (cut && nextSet) onEvent('anchored'); // the drop was cut short, so it's down now
        return;
      }
      manual = false; // logging a habit hands the camera back so you see the anchor move
      camSeq++; // the anchor's move takes the camera
      playing = showing;
      if (nextSet && !prevSet) await dropToFloor(live);
      else if (nextFrac > prevFrac) await lowerTo(nextFrac, live);
      else if (nextFrac < prevFrac || (prevSet && !nextSet)) await raiseTo(nextFrac, live);
      else snap(nextFrac, nextSet);
      if (live()) playing = '';
    },
    /** glide up to the boat */
    lookAtShip() {
      manual = true;
      return panTo(camTop);
    },
    cheer,
    /** the boat just earned a new tier: show it (a rehaul swaps in the whole new ship) */
    celebrateUpgrade(opts) {
      refitShip(opts);
    },
    /** glide back to wherever this goal's anchor is resting */
    focusAnchor() {
      manual = false;
      return panTo(set ? camFor(ringY) : restCam());
    },
    /** jump the camera so world y sits in the middle of the view (for the depth rail) */
    lookAt(y) {
      manual = true;
      return panTo(y - viewH / 2, 500);
    },
    setSea(next) {
      const changed = next !== sea;
      sea = next;
      if (changed && svg.dataset.ready) paintVessel();
      paintSky();
      paintWater();
      place();
    },
    setSky(nextTod) {
      const changed = nextTod !== tod;
      tod = nextTod;
      svg.dataset.tod = tod; // lets dark theme dim the daytime sky (main.css)
      if (changed && svg.dataset.ready) paintVessel();
      paintSky();
      paintWater();
    },
    destroy() {
      alive = false;
      seq++;
      camSeq++;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    },
  };
}
