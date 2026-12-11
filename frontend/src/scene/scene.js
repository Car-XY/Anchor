// the anchor scene on Today: a ship on the surface, one goal's anchor on a chain,
// and the sea floor far below. the svg "world" is taller than the window onto it,
// so the camera can follow the anchor down and pan back up to the ship. you can
// also scroll or drag inside it to look around yourself.
//
// each habit held lowers the anchor a step (it shakes, particles fly off). when
// every habit under the goal is held, it drops to the floor, kicks up sand, and
// the camera pans back up to the ship, which hoists its pennant up the mast to show the goal
// is set for the day.
import { anchorParts, shade, tone } from '../anchors/anchors.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 600;
const DEFAULT_VIEW_H = 440;
const WORLD_H = 1200;
const SURFACE = 214;
const FLOOR = 1142; // top of the sand under the anchor
const AX = 428; // the anchor hangs under the hawse pipe at the bow
const SCALE = 0.9;
const RING = { x: 50 * SCALE, y: 13 * SCALE }; // where the chain meets the anchor
const TOP_Y = 238; // ring height when the anchor is raised
const FLOOR_Y = FLOOR - 103 * SCALE; // ring height when it's resting on the sand
const PARTIAL = 0.86; // partly done never quite reaches the floor
const PIVOT = { x: 295, y: 202 }; // the ship rocks around this point
const HAWSE = { x: AX, y: 174 }; // where the chain leaves the bow
const CAM_TOP = -46; // the camera can rise a little above the masthead, so the depth pill over the scene doesn't hide the pennant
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
  <g class="rays" data-part="rays" mask="url(#${id}-raymask)"></g>
  <g data-part="life"></g>
  <g data-part="floor"></g>
  <g data-part="chain">
    <line stroke="#4b5d6e" stroke-width="7" stroke-dasharray="9 4" stroke-linecap="round"/>
    <line stroke="#8a9cab" stroke-width="2.6" stroke-dasharray="4 9" stroke-dashoffset="-6"/>
  </g>
  <g data-part="anchor"><g data-part="swing"><g class="shake"><g data-part="anchor-art" transform="scale(${SCALE})"></g></g></g></g>
  <g data-part="fx"></g>
</g>`;

// light on the boat by time of day. key is the colour the shiny edges catch,
// tint and amt pull every surface toward the sky (night sinks it into blue shadow)
const LIGHT = {
  dawn: { key: '#ffe6d2', tint: '#ffb88f', amt: 0.1 },
  day: { key: '#ffffff', tint: '#ffffff', amt: 0 },
  dusk: { key: '#ffd0aa', tint: '#f08a63', amt: 0.14 },
  night: { key: '#bcd0f4', tint: '#0b1c3a', amt: 0.46 },
};
const STORM_LIGHT = { key: '#e4edf5', tint: '#5d6f80', amt: 0.24 };
// the pennant is lowered down the mast, out of sight, until the anchor is set. then it's hoisted
// to the masthead
const DAY_BALL_HIDDEN = 'translate(0, 92px)';

// mix a colour toward another. hex is mixed here, anything else (like var(--accent)) via color-mix
function tint(c, to, t) {
  if (!t) return c;
  if (!/^#[0-9a-f]{6}$/i.test(String(c))) return `color-mix(in oklab, ${c}, ${to} ${Math.round(t * 100)}%)`;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [rgb(c), rgb(to)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

let vessels = 0; // the ship is redrawn when the light changes, and gradient ids have to stay unique

// the ship: a steel hull with a polished sheen, chrome fittings and soft canvas sails, drawn the
// same way as the anchors and the companion: smooth shaded pieces with a thin deeper-toned outline
function ship(color, { tod = 'day', sea = 'calm', ball = false, uid = 'sc' } = {}) {
  const id = `${uid}v${++vessels}-`;
  const L = tod === 'night' ? LIGHT.night : sea === 'storm' ? STORM_LIGHT : LIGHT[tod] || LIGHT.day;
  const lit = (c) => tint(c, L.tint, L.amt);
  const hi = (c, t) => tint(c, L.key, t); // a surface catching the light
  const night = tod === 'night';
  const hull = lit('#1f4a7a');
  const steel = lit('#b4c1ce');
  const cloth = lit('#fffaf0');
  const cream = lit('#f6eedf');
  const goal = lit(color);
  const ink = tone(hull, -0.62);
  const url = (k) => `url(#${id}${k})`;
  const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" style="stop-color:${c}${a == null ? '' : `;stop-opacity:${a}`}"/>`).join('');
  // a polished bar: bright edge, body colour, dark core, a little bounced light on the far edge
  const metal = (c) => stops([[0, hi(c, 0.55)], [0.2, hi(c, 0.2)], [0.5, c], [0.82, tone(c, -0.34)], [1, tone(c, -0.12)]]);
  const lin = (k, list, xy = 'x1="0" y1="0" x2="0" y2="1"', extra = '') => `<linearGradient id="${id}${k}" ${xy} ${extra}>${list}</linearGradient>`;
  const rad = (k, list, cx = 0.35, cy = 0.3, r = 0.75) => `<radialGradient id="${id}${k}" cx="${cx}" cy="${cy}" r="${r}">${list}</radialGradient>`;
  const sheer = (x) => 164 - ((x - 136) * 10) / 318; // the deck edge, falling slightly toward the bow
  const HULL = 'M136 164L454 154Q448 196 404 224L188 224Q148 206 136 164Z';
  const glass = night
    ? stops([[0, '#fff6d0'], [0.5, '#ffd27a'], [1, '#d98f38']]) // cabin lights on after dark
    : stops([[0, hi(lit('#d8f2ff'), 0.6)], [0.45, lit('#8fcdea')], [1, lit('#2f6c96')]]);
  const port = (x, y, r) =>
    (night ? `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${url('lamp')}"/>` : '') +
    `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${url('rim')}" stroke="${ink}" stroke-width=".8"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${url('glass')}"/>` +
    `<circle cx="${x - r * 0.38}" cy="${y - r * 0.4}" r="${r * 0.3}" fill="#fff" opacity=".85"/>`;
  const post = (x, h) => `<path d="M${x} ${sheer(x) + 2}V${(sheer(x) - h).toFixed(1)}"/>`;

  return `
  <defs>
    ${lin('hull', stops([[0, hi(hull, 0.5)], [0.07, hi(hull, 0.16)], [0.2, hull], [0.52, tone(hull, -0.26)], [0.86, tone(hull, -0.5)], [1, tone(hull, -0.32)]]), 'x1="0" y1="152" x2="0" y2="226"', 'gradientUnits="userSpaceOnUse"')}
    ${lin('sheen', stops([[0, L.key, 0], [0.4, L.key, 0.3], [0.5, L.key, 0.06], [0.64, L.key, 0.15], [1, L.key, 0]]), 'x1="0" y1="174" x2="0" y2="204"', 'gradientUnits="userSpaceOnUse"')}
    ${lin('goal', metal(goal))}
    ${lin('mast', metal(steel), 'x1="0" y1="0" x2="1" y2="0"')}
    ${lin('bar', metal(steel))}
    ${lin('sail', stops([[0, tone(cloth, -0.1)], [0.3, cloth], [1, tone(cloth, -0.06)]]), 'x1="0" y1=".2" x2="1" y2="0"')}
    ${lin('sail2', stops([[0, tone(cloth, -0.08)], [0.6, tone(cloth, -0.02)], [1, tone(cloth, -0.12)]]), 'x1="0" y1="0" x2="1" y2=".2"')}
    ${lin('cabin', stops([[0, hi(cream, 0.4)], [0.45, cream], [1, tone(cream, -0.16)]]))}
    ${rad('rim', stops([[0, hi(steel, 0.75)], [0.5, steel], [1, tone(steel, -0.48)]]))}
    ${rad('glass', glass)}
    ${rad('lamp', stops([[0, '#ffd27a', 0.5], [1, '#ffd27a', 0]]), 0.5, 0.5, 0.5)}
    <clipPath id="${id}clip"><path d="${HULL}"/></clipPath>
  </defs>
  <g stroke-linejoin="round" stroke-linecap="round">
    <path d="M323 44L452 157" stroke="${tone(steel, -0.3)}" stroke-width="1.3" opacity=".85"/>
    <path d="M316 60L316 154L252 154Q274 108 316 60Z" fill="${url('sail2')}" stroke="${tone(cloth, -0.24)}" stroke-width="1.2"/>
    <path d="M315 99L287 100.5M315 127L268 128" stroke="${tone(cloth, -0.2)}" stroke-width="1" opacity=".6"/>
    <rect x="319" y="38" width="7" height="128" rx="3.5" fill="${url('mast')}" stroke="${tone(steel, -0.55)}" stroke-width=".9"/>
    <g class="day-ball" data-part="ball" style="transform: ${ball ? 'translate(0, 0)' : DAY_BALL_HIDDEN}; opacity: ${ball ? 1 : 0}">
      <path class="pennant" d="M325 40L358 48L325 56Z" fill="${url('goal')}" stroke="${tone(goal, -0.4)}" stroke-width=".9"/>
    </g>
    <circle cx="322.5" cy="38.5" r="3.8" fill="${url('rim')}" stroke="${ink}" stroke-width=".8"/>
    <path d="M328 52L328 154L410 154Q394 98 328 52Z" fill="${url('sail')}" stroke="${tone(cloth, -0.24)}" stroke-width="1.2"/>
    <path d="M328 138L405 138L410 154L328 154Z" fill="${url('goal')}" stroke="${tone(goal, -0.35)}" stroke-width=".9"/>
    <path d="M330 140.2H403" stroke="${L.key}" stroke-width="1" opacity=".45"/>
    <g transform="translate(344 92.5) scale(.25)">${anchorParts('classic', goal, { shadow: false })}</g>
    <rect x="323" y="152.4" width="91" height="3.8" rx="1.9" fill="${url('bar')}" stroke="${tone(steel, -0.55)}" stroke-width=".7"/>
    <g stroke-width="1.5" fill="none">
      <path d="M396 ${(sheer(396) - 11).toFixed(1)}L436 ${(sheer(436) - 11).toFixed(1)}Q446 ${(sheer(446) - 11).toFixed(1)} 449 ${(sheer(449) - 2).toFixed(1)}" stroke="${hi(steel, 0.2)}"/>
      <path d="M140 ${(sheer(140) - 2).toFixed(1)}Q141 ${(sheer(146) - 11).toFixed(1)} 148 ${(sheer(148) - 11).toFixed(1)}L182 ${(sheer(182) - 11).toFixed(1)}" stroke="${hi(steel, 0.2)}"/>
      <g stroke="${steel}" stroke-width="1.3">${[400, 418, 436, 152, 168, 182].map((x) => post(x, 11)).join('')}</g>
    </g>
    <rect x="198" y="134" width="94" height="34" rx="8" fill="${url('cabin')}" stroke="${tone(cream, -0.38)}" stroke-width="1.1"/>
    ${port(220, 152, 5.4)}${port(245, 152, 5.4)}${port(270, 152, 5.4)}
    <rect x="189" y="126.5" width="112" height="12" rx="6" fill="${url('goal')}" stroke="${tone(goal, -0.45)}" stroke-width="1.1"/>
    <path d="M196 129.4H294" stroke="${L.key}" stroke-width="1.3" opacity=".5"/>
    <path d="${HULL}" fill="${url('hull')}" stroke="${ink}" stroke-width="3" paint-order="stroke"/>
    <g clip-path="url(#${id}clip)">
      <rect x="130" y="172" width="330" height="34" fill="${url('sheen')}"/>
      <path d="M388 160L398 160L378 226L368 226Z" fill="${L.key}" opacity=".13"/>
      <path d="M405 159L410 159L390 226L385 226Z" fill="${L.key}" opacity=".1"/>
      <path d="M152 186Q300 178.5 446 172.5" stroke="${L.key}" stroke-width="1.4" opacity=".4" fill="none"/>
    </g>
    <path d="M137 169L453 159L451 168L139 178Z" fill="${url('goal')}"/>
    <path d="M139 170.4L451 160.4" stroke="${L.key}" stroke-width="1" opacity=".55"/>
    <path d="M139 164.6L451 154.6" stroke="${L.key}" stroke-width="1.3" opacity=".55"/>
    ${[190, 222, 254, 286, 318].map((x, i) => port(x, 190 - i, 4.4)).join('')}
    <circle cx="${AX}" cy="174" r="5.8" fill="${url('rim')}" stroke="${ink}" stroke-width=".8"/>
    <circle cx="${AX}" cy="174.4" r="3.3" fill="#071019"/>
  </g>`;
}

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

function fish(color, stripe) {
  return `<path d="M-16 0L-28 -9L-28 9Z" fill="${shade(color, -0.12)}"/><ellipse cx="0" cy="0" rx="18" ry="11" fill="${color}"/>
    ${stripe ? `<path d="M-4 -10.5Q-8 0 -4 10.5M4 -10.5Q0 0 4 10.5" stroke="${stripe}" stroke-width="3" fill="none"/>` : ''}
    <circle cx="9" cy="-2" r="2.6" fill="#1b1b1f"/><circle cx="9.8" cy="-2.8" r=".9" fill="#fff"/>`;
}

export function createScene(svg, { reducedMotion = false, onEvent = () => {}, onView = () => {} } = {}) {
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const uid = `sc${++instances}`;
  svg.innerHTML = STATIC(uid);
  const part = (k) => svg.querySelector(`[data-part="${k}"]`);
  const stop = (k) => svg.querySelector(`[data-k="${k}"]`);
  const world = svg.querySelector('.world');
  const vessel = part('vessel');
  const anchorG = part('anchor');
  const swingG = part('swing');
  const shakeG = anchorG.querySelector('.shake');
  const chainLines = [...part('chain').querySelectorAll('line')];
  const fx = part('fx');
  const wrap = svg.parentElement;

  let goalId = null;
  let color = '#7FA8B8';
  let ringY = TOP_Y; // where the chain meets the anchor
  let camY = 0; // top of the window onto the world
  let viewH = DEFAULT_VIEW_H; // the window's height in world units, follows the box's shape
  let rigX = 0; // the ship, chain and anchor slide sideways together when you switch goals
  let frac = 0;
  let set = false;
  let manual = false; // you scrolled the view yourself, so the camera stops following
  let seq = 0; // bumps whenever a new anchor animation starts, so old ones stop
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
  let ballOn = false; // the "at anchor" day shape is hoisted

  const camMax = () => Math.max(0, WORLD_H - viewH);
  const clampCam = (y) => Math.min(camMax(), Math.max(CAM_TOP, y));
  const camFor = (y) => clampCam(y - viewH * 0.66);
  const restCam = () => (set ? CAM_TOP : camFor(ringY));

  // the hawse pipe on the bow, after the ship has rocked and bobbed
  function hawse() {
    const a = (rock * Math.PI) / 180;
    const dx = HAWSE.x - PIVOT.x;
    const dy = HAWSE.y - PIVOT.y;
    return {
      x: PIVOT.x + dx * Math.cos(a) - dy * Math.sin(a) + rigX,
      y: PIVOT.y + dx * Math.sin(a) + dy * Math.cos(a) + bob,
    };
  }

  // everything that moves is placed from these few numbers, every frame, so the
  // chain can't come loose from the ship or the anchor
  function place() {
    vessel.setAttribute('transform', `translate(${rigX.toFixed(2)} ${bob.toFixed(2)}) rotate(${rock.toFixed(3)} ${PIVOT.x} ${PIVOT.y})`);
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
  function fit() {
    const w = wrap.clientWidth || 600;
    const h = wrap.clientHeight || 440;
    viewH = Math.min(1000, Math.max(300, (W * h) / w));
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
      const low = tod !== 'day';
      const [cx, cy, c] = low ? [140, 168, '#ffb36b'] : [482, 72, '#ffe17a'];
      s += `<circle cx="${cx}" cy="${cy}" r="58" fill="url(#${uid}-glow)"/><circle cx="${cx}" cy="${cy}" r="26" fill="${c}"/>`;
    }
    part('sky').innerHTML = s;
    const white = tod === 'night' ? '#4d6489' : stormy ? '#8a9aa8' : '#ffffff';
    part('clouds').innerHTML = [
      [30, 60, 0.9, 95, -10],
      [260, 110, 0.65, 120, -70],
      [420, 30, 1.1, 140, -30],
    ]
      .map(([x, y, sc, dur, delay]) => `<g class="cloud" style="animation-duration:${dur}s;animation-delay:${delay}s" opacity=".92">${cloud(x - 300, y, sc, white)}</g>`)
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
    const sun = tod === 'day' ? 482 : 140; // matches where the sun is drawn in the sky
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
    part('floor').innerHTML = floor;

    let life = `
      <g class="fish" style="animation-duration:26s;animation-delay:-8s"><g transform="translate(0 440)">${fish('#ffe14d', '#22a5e6')}</g></g>
      <g class="fish rev" style="animation-duration:34s;animation-delay:-20s"><g transform="translate(0 640)">${fish('#ff9a7a')}</g></g>
      <g class="fish" style="animation-duration:41s;animation-delay:-3s"><g transform="translate(0 860) scale(.8)">${fish('#7fd3f7')}</g></g>`;
    if (zone >= 1) {
      life += `<g transform="translate(150 700)"><g class="jelly">
        <path d="M-6 6c-6 10 4 18-2 28M4 6c6 10-4 18 2 28M-14 4c-4 10 2 16-2 24M14 4c4 10-2 16 2 24" stroke="#2fc4bf" stroke-width="4" fill="none" stroke-linecap="round"/>
        <path d="M-20 6Q-20 -22 0 -22Q20 -22 20 6Q10 10 0 6Q-10 10 -20 6Z" fill="#9ef0f5"/>
        <circle cx="-6" cy="-6" r="2.6" fill="#1b1b1f"/><circle cx="6" cy="-6" r="2.6" fill="#1b1b1f"/><path d="M-3 -1q3 2.5 6 0" stroke="#1b1b1f" stroke-width="1.3" fill="none"/></g></g>`;
    }
    if (zone >= 2) {
      for (let i = 0; i < 18; i++) {
        life += `<circle class="glow" cx="${rnd(20, 580).toFixed(0)}" cy="${rnd(700, 1100).toFixed(0)}" r="${rnd(1.5, 3.2).toFixed(1)}" fill="#9effff" style="animation-delay:${rnd(-3, 0).toFixed(1)}s"/>`;
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = i < 5 ? rnd(100, 130) : rnd(540, 570);
      life += `<circle class="bub" cx="${x.toFixed(0)}" cy="1080" r="${rnd(2, 5).toFixed(1)}" fill="none" stroke="#fff" stroke-width="1.6" opacity="0" style="animation-duration:${rnd(5, 9).toFixed(1)}s;animation-delay:${rnd(-9, 0).toFixed(1)}s"/>`;
    }
    part('life').innerHTML = life;
  }

  function paintVessel() {
    vessel.innerHTML = ship(color, { tod, sea, ball: ballOn, uid });
  }

  function paintGoal(goal) {
    color = goal?.color ?? '#9fb3c4';
    paintVessel();
    part('anchor-art').innerHTML = goal ? anchorParts(goal.style, color) : '';
    anchorG.style.display = goal ? '' : 'none';
    part('chain').style.display = goal ? '' : 'none';
  }

  function showBall(on) {
    ballOn = on;
    const ball = part('ball');
    if (!ball) return;
    ball.style.transform = on ? 'translate(0, 0)' : DAY_BALL_HIDDEN;
    ball.style.opacity = on ? '1' : '0';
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
    const glow = el('circle', { cx: 0, cy: 0, r: 90, fill: `url(#${uid}-glow)` });
    fx.append(glow);
    glow.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(.2)`, opacity: 0 },
        { transform: `translate(${x}px, ${y}px) scale(1.3)`, opacity: 0.85, offset: 0.25 },
        { transform: `translate(${x}px, ${y}px) scale(1.8)`, opacity: 0 },
      ],
      { duration: 2600, easing: 'ease-out', fill: 'forwards' },
    ).onfinish = () => glow.remove();
    for (let i = 0; i < 3; i++) {
      const ring = el('circle', { cx: 0, cy: 0, r: 10, fill: 'none', stroke: i === 1 ? color : '#ffe7a3', 'stroke-width': 3, 'vector-effect': 'non-scaling-stroke' });
      fx.append(ring);
      ring.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(1, .55)`, opacity: 0.95 },
          { transform: `translate(${x}px, ${y}px) scale(19, 10.5)`, opacity: 0 },
        ],
        { duration: 1900, delay: i * 260, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
      ).onfinish = () => ring.remove();
    }
    for (let i = 0; i < 34; i++) {
      const spark = i % 3 !== 0;
      const node = spark
        ? el('path', { d: 'M0 -6L1.6 -1.6L6 0L1.6 1.6L0 6L-1.6 1.6L-6 0L-1.6 -1.6Z', fill: i % 2 ? '#ffe58a' : '#fff6d6' })
        : el('circle', { r: rnd(3, 7).toFixed(1), fill: 'none', stroke: '#fff', 'stroke-width': 1.8 });
      fx.append(node);
      const sx = x + rnd(-40, 40);
      const rise = rnd(260, 620);
      const sway = rnd(-50, 50);
      const s = rnd(0.6, 1.3);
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
    if (!ok || !(await wait(900, live))) return;
    // then back up to the ship, which shows it's at anchor
    if (!manual) {
      ok = await tween(camY, CAM_TOP, 2300, ease.inOut, (c) => follow(c), live);
      if (!ok) return;
    }
    showBall(true);
    onEvent('anchored');
  }

  async function raiseTo(next, live) {
    set = false;
    showBall(false);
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
    showBall(set);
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
      camY = partial ? CAM_TOP : target;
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
      const due = goal?.due_today ?? 0;
      const nextFrac = due ? goal.done_today / due : 0;
      const nextSet = !!goal?.all_done;
      const newZone = Math.min(4, goal?.zone?.index ?? 0);
      const live = owns(++seq);

      if ((goal?.id ?? null) !== goalId || !svg.dataset.ready) {
        zone = newZone;
        return switchTo(goal, nextFrac, nextSet, live, intro);
      }
      if (newZone !== zone) {
        zone = newZone;
        paintWater();
        paintDepths();
      }
      rigX = 0;
      const prevFrac = frac;
      const prevSet = set;
      frac = nextFrac;
      if (!animate || reducedMotion) return snap(nextFrac, nextSet, { cam: !manual });
      manual = false; // logging a habit hands the camera back so you see the anchor move
      camSeq++; // the anchor's move takes the camera
      if (nextSet && !prevSet) return dropToFloor(live);
      if (nextFrac > prevFrac) return lowerTo(nextFrac, live);
      if (nextFrac < prevFrac || (prevSet && !nextSet)) return raiseTo(nextFrac, live);
      return snap(nextFrac, nextSet);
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
