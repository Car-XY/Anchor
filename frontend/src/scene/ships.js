// every goal's ship, drawn by the anchor's path and the tier it has earned (see
// lib/progression.js and docs/progression-plan.md). each path has three ship classes: the
// starter, a rehaul at 1,000 m and the flagship at 4,000 m. they all share one stage: the
// waterline at y 214, the bow to the right and the hawse pipe at HAWSE, so the anchor chain
// meets every bow, and each draws the goal's pennant as data-part="ball" so scene.js can hoist it
import { anchorParts, tone } from '../anchors/anchors.js';
import { classAt } from '../lib/progression.js';

const AX = 428;
const HAWSE = { x: AX, y: 174 };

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
export const DAY_BALL_HIDDEN = 'translate(0, 92px)';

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
// tier (0-8, see lib/progression.js) adds upgrades as the goal's anchor goes deeper, and
// flourish (0-2) turns the pennant into a streamer for a long streak
function sloop(color, { tod = 'day', sea = 'calm', ball = false, uid = 'sc', tier = 0, flourish = 0 } = {}) {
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
  const has = (t) => tier >= t;
  const dusk = night || tod === 'dusk' || sea === 'storm';
  const brass = lit('#d8a849');
  const gold = lit('#e9bf55');
  const fit = has(1) ? brass : steel; // fittings: steel, then polished brass
  const flag = has(8) ? gold : goal; // the pennant turns gold at Challenger Deep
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
  // a little brass lantern with a warm halo (tier 3)
  const lantern = (x, y) =>
    `<circle class="lamp-glow" cx="${x}" cy="${y}" r="${night ? 22 : 15}" fill="${url('lantern')}"/>` +
    `<rect x="${x - 3.2}" y="${y - 4}" width="6.4" height="8" rx="1.6" fill="#fff1b8" stroke="${tone(brass, -0.5)}" stroke-width=".8"/>` +
    `<path d="M${x - 4.2} ${y - 3.6}H${x + 4.2}L${x} ${y - 8.4}Z" fill="${url('brass')}" stroke="${tone(brass, -0.5)}" stroke-width=".6"/>` +
    `<path d="M${x - 3.8} ${y + 4.4}H${x + 3.8}" stroke="${brass}" stroke-width="1.8" stroke-linecap="round"/>`;
  // signal flags on a line from the masthead to the bow (tier 2)
  const bunting = () => {
    const at = (t) => [323 + 129 * t, 46 + 111 * t + 9 * Math.sin(Math.PI * t)];
    const cols = [goal, gold, lit('#f4f1ea')];
    let line = '';
    let flags = '';
    for (let i = 0, t = 0.1; t < 0.9; i++, t += 0.068) {
      const [ax, ay] = at(t);
      const [bx, by] = at(t + 0.042);
      const tip = [(ax + bx) / 2 - 1, (ay + by) / 2 + 9];
      flags += `<path d="M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}L${tip[0].toFixed(1)} ${tip[1].toFixed(1)}Z" fill="${cols[i % 3]}" stroke="${tone(cols[i % 3], -0.4)}" stroke-width=".6"/>`;
    }
    for (let t = 0; t <= 1.001; t += 0.05) line += `${t ? 'L' : 'M'}${at(t).map((v) => v.toFixed(1)).join(' ')}`;
    return `<path d="${line}" stroke="${tone(steel, -0.3)}" stroke-width=".9" fill="none"/>${flags}`;
  };
  const star = (cx, cy, r) => {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }
    return `<path d="${d}Z" fill="${url('gold')}" stroke="${tone(gold, -0.45)}" stroke-width=".9" stroke-linejoin="round"/>`;
  };
  // gold filigree along the hull and a scroll at the bow (tier 6)
  const gilding = () => {
    const y = (x) => 199 - ((x - 136) * 6) / 316;
    let curls = '';
    for (let x = 176; x <= 400; x += 32) {
      const yy = y(x);
      curls += `M${x - 9} ${(yy + 0.3).toFixed(1)}q4.5 -6 9 -0.3q4.5 6 9 -0.3`;
    }
    return `<path d="M156 ${y(156).toFixed(1)}L420 ${y(420).toFixed(1)}" stroke="${gold}" stroke-width="1.1" opacity=".9"/>
      <path d="${curls}" stroke="${gold}" stroke-width="1.4" fill="none"/>
      ${[176, 240, 304, 368].map((x) => `<circle cx="${x + 16}" cy="${(y(x + 16) - 0.2).toFixed(1)}" r="1.6" fill="${gold}"/>`).join('')}
      <path d="M418 184Q441 182 447 167Q450 158 443 160Q437 163 441 167" stroke="${url('gold')}" stroke-width="2.6" fill="none"/>
      <path d="M148 170Q142 180 150 188Q156 191 157 185Q156 180 151 182" stroke="${url('gold')}" stroke-width="2.4" fill="none"/>`;
  };
  const MAIN_EDGE = 'M410 154Q394 98 328 52';
  const FORE_EDGE = 'M252 154Q274 108 316 60';
  const capY = has(4) ? 12.5 : 38.5;
  const pennant = flourish
    ? `<path class="pennant" d="M325 40Q356 42 390 45L375 48.5L390 52Q356 55 325 56Z" fill="${url('flag')}" stroke="${flourish > 1 ? gold : tone(flag, -0.4)}" stroke-width="${flourish > 1 ? 1.8 : 0.9}"/>`
    : `<path class="pennant" d="M325 40L358 48L325 56Z" fill="${url('flag')}" stroke="${tone(flag, -0.4)}" stroke-width=".9"/>`;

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
    ${rad('rim', has(1) ? stops([[0, hi(fit, 0.6)], [0.55, hi(fit, 0.1)], [0.8, fit], [1, tone(fit, -0.32)]]) : stops([[0, hi(steel, 0.75)], [0.5, steel], [1, tone(steel, -0.48)]]))}
    ${lin('flag', metal(flag))}
    ${lin('gold', metal(gold))}
    ${lin('brass', metal(brass), 'x1="0" y1="0" x2="1" y2="0"')}
    ${rad('lantern', stops([[0, '#fff3c4', night ? 0.95 : 0.7], [0.3, '#ffd27a', night ? 0.55 : 0.32], [1, '#ffd27a', 0]]), 0.5, 0.5, 0.5)}
    ${rad('bio', stops([[0, '#8ff8ff', 0.75], [0.4, '#5fe0ff', 0.3], [1, '#5fe0ff', 0]]), 0.5, 0.5, 0.5)}
    ${lin('beam', stops([[0, '#fff2c0', night ? 0.55 : dusk ? 0.32 : 0.2], [0.6, '#fff2c0', night ? 0.16 : 0.07], [1, '#fff2c0', 0]]), 'x1="0" y1="0" x2="1" y2="0"')}
    ${rad('glass', glass)}
    ${rad('lamp', stops([[0, '#ffd27a', 0.5], [1, '#ffd27a', 0]]), 0.5, 0.5, 0.5)}
    <clipPath id="${id}clip"><path d="${HULL}"/></clipPath>
  </defs>
  <g stroke-linejoin="round" stroke-linecap="round">
    ${has(5) ? `<g class="sweep" style="transform-origin:287px 115px"><path d="M287 112L600 116L600 222L287 118Z" fill="${url('beam')}"/></g>` : ''}
    <path d="M323 44L452 157" stroke="${tone(steel, -0.3)}" stroke-width="1.3" opacity=".85"/>
    <path d="M316 60L316 154L252 154Q274 108 316 60Z" fill="${url('sail2')}" stroke="${tone(cloth, -0.24)}" stroke-width="1.2"/>
    <path d="M315 99L287 100.5M315 127L268 128" stroke="${tone(cloth, -0.2)}" stroke-width="1" opacity=".6"/>
    ${has(4) ? `<rect x="320.5" y="12" width="4" height="32" rx="2" fill="${url('mast')}" stroke="${tone(steel, -0.55)}" stroke-width=".8"/>
    <path d="M325.5 18L325.5 35L350 35Q343 24 325.5 18Z" fill="${url('sail')}" stroke="${tone(cloth, -0.24)}" stroke-width="1"/>
    <path d="M326 33.4H348" stroke="${gold}" stroke-width="3" stroke-linecap="round"/>
    <path d="M326 33.4H348" stroke="${tone(gold, -0.4)}" stroke-width=".5" opacity=".6"/>` : ''}
    ${has(7) ? `<path d="${FORE_EDGE}" stroke="#7ff6ff" stroke-width="6" opacity=".16" fill="none"/>` : ''}
    <rect x="319" y="38" width="7" height="128" rx="3.5" fill="${url('mast')}" stroke="${tone(steel, -0.55)}" stroke-width=".9"/>
    <g class="day-ball" data-part="ball" style="transform: ${ball ? 'translate(0, 0)' : DAY_BALL_HIDDEN}; opacity: ${ball ? 1 : 0}">
      ${pennant}
    </g>
    <circle cx="322.5" cy="${capY}" r="3.8" fill="${url('rim')}" stroke="${ink}" stroke-width=".8"/>
    ${has(3) ? lantern(322.5, capY - 9) : ''}
    <path d="M328 52L328 154L410 154Q394 98 328 52Z" fill="${url('sail')}" stroke="${tone(cloth, -0.24)}" stroke-width="1.2"/>
    <path d="M328 138L405 138L410 154L328 154Z" fill="${url('goal')}" stroke="${tone(goal, -0.35)}" stroke-width=".9"/>
    <path d="M330 140.2H403" stroke="${L.key}" stroke-width="1" opacity=".45"/>
    ${has(2) ? bunting() : ''}
    ${has(6) ? `<path d="${MAIN_EDGE}" stroke="${goal}" stroke-width="2.4" fill="none"/><path d="${FORE_EDGE}" stroke="${goal}" stroke-width="2.4" fill="none"/>` : ''}
    ${has(7) ? `<path d="${MAIN_EDGE}" stroke="#7ff6ff" stroke-width="6" opacity=".16" fill="none"/><path d="${MAIN_EDGE}M252 154Q274 108 316 60" stroke="#aefbff" stroke-width="1.1" opacity=".9" fill="none"/>` : ''}
    ${has(8) ? star(356, 104, 13) : `<g transform="translate(344 92.5) scale(.25)">${anchorParts('classic', goal, { shadow: false })}</g>`}
    <rect x="323" y="152.4" width="91" height="3.8" rx="1.9" fill="${url('bar')}" stroke="${tone(steel, -0.55)}" stroke-width=".7"/>
    <g stroke-width="1.5" fill="none">
      <path d="M396 ${(sheer(396) - 11).toFixed(1)}L436 ${(sheer(436) - 11).toFixed(1)}Q446 ${(sheer(446) - 11).toFixed(1)} 449 ${(sheer(449) - 2).toFixed(1)}" stroke="${hi(fit, 0.2)}"/>
      <path d="M140 ${(sheer(140) - 2).toFixed(1)}Q141 ${(sheer(146) - 11).toFixed(1)} 148 ${(sheer(148) - 11).toFixed(1)}L182 ${(sheer(182) - 11).toFixed(1)}" stroke="${hi(fit, 0.2)}"/>
      <g stroke="${fit}" stroke-width="1.3">${[400, 418, 436, 152, 168, 182].map((x) => post(x, 11)).join('')}</g>
    </g>
    <rect x="198" y="134" width="94" height="34" rx="8" fill="${url('cabin')}" stroke="${tone(cream, -0.38)}" stroke-width="1.1"/>
    ${port(220, 152, 5.4)}${port(245, 152, 5.4)}${port(270, 152, 5.4)}
    <rect x="189" y="126.5" width="112" height="12" rx="6" fill="${url('goal')}" stroke="${tone(goal, -0.45)}" stroke-width="1.1"/>
    <path d="M196 129.4H294" stroke="${L.key}" stroke-width="1.3" opacity=".5"/>
    ${has(5) ? `<rect x="278" y="118" width="7" height="9" rx="1.5" fill="${url('bar')}" stroke="${tone(steel, -0.55)}" stroke-width=".7"/>
    <rect x="275" y="109" width="13" height="11" rx="4" fill="${url('brass')}" stroke="${tone(brass, -0.5)}" stroke-width=".8"/>
    <ellipse cx="287.5" cy="114.5" rx="2.4" ry="4.4" fill="#fff4c8"/>
    <circle class="lamp-glow" cx="288" cy="114.5" r="${night ? 14 : 9}" fill="${url('lantern')}"/>` : ''}
    ${has(3) ? `<path d="M146 ${(sheer(146) + 1).toFixed(1)}V141" stroke="${brass}" stroke-width="2.4"/>${lantern(146, 135)}` : ''}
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
    ${has(6) ? gilding() : ''}
    ${[190, 222, 254, 286, 318].map((x, i) => port(x, 190 - i, 4.4)).join('')}
    <circle cx="${AX}" cy="174" r="5.8" fill="${url('rim')}" stroke="${ink}" stroke-width=".8"/>
    <circle cx="${AX}" cy="174.4" r="3.3" fill="#071019"/>
    ${has(7) ? `<ellipse class="lamp-glow" cx="296" cy="219" rx="178" ry="11" fill="${url('bio')}"/>
    ${[[170, 212], [232, 222], [300, 216], [362, 223], [420, 210], [392, 196]].map(([x, y], i) => `<circle class="glow" cx="${x}" cy="${y}" r="${1.4 + (i % 3) * 0.5}" fill="#aefbff" style="animation-delay:${-i * 0.6}s"/>`).join('')}` : ''}
  </g>`;
}


// ---------- the shipwright's kit: shared pieces for every other ship class ----------
// each class is drawn on the same stage as the sloop: waterline at y 214, the hawse pipe the
// chain runs from at HAWSE (so the chain meets every bow), the bow to the right
const DIRS = { y: 'x1="0" y1="0" x2="0" y2="1"', x: 'x1="0" y1="0" x2="1" y2="0"', d: 'x1="0" y1=".2" x2="1" y2="0"' };

function kit(color, { tod = 'day', sea = 'calm', ball = false, uid = 'sc', tier = 0, flourish = 0 } = {}) {
  const id = `${uid}v${++vessels}-`;
  const L = tod === 'night' ? LIGHT.night : sea === 'storm' ? STORM_LIGHT : LIGHT[tod] || LIGHT.day;
  const lit = (c) => tint(c, L.tint, L.amt);
  const hi = (c, t) => tint(c, L.key, t);
  const night = tod === 'night';
  const dusk = night || tod === 'dusk' || sea === 'storm';
  const defs = [];
  const cache = new Map();
  const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" style="stop-color:${c}${a == null ? '' : `;stop-opacity:${a}`}"/>`).join('');
  // each gradient is made once per drawing and shared by everything that uses it
  const def = (key, make) => {
    if (!cache.has(key)) {
      const g = `${id}g${cache.size}`;
      cache.set(key, g);
      defs.push(make(g));
    }
    return `url(#${cache.get(key)})`;
  };
  const lin = (key, list, dir = 'y', extra = '') => def(key, (g) => `<linearGradient id="${g}" ${DIRS[dir] ?? dir} ${extra}>${stops(list)}</linearGradient>`);
  const rad = (key, list, cx = 0.35, cy = 0.3, r = 0.75) => def(key, (g) => `<radialGradient id="${g}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`);

  const K = { L, lit, hi, night, dusk, tier, flourish, has: (t) => tier >= t, stops, def, lin, rad };
  K.goal = lit(color);
  K.steel = lit('#b4c1ce');
  K.brass = lit('#d8a849');
  K.gold = lit('#e9bf55');
  K.cloth = lit('#fffaf0');
  K.cream = lit('#f6eedf');
  K.white = lit('#f3f5f7');
  K.dark = lit('#25292f');
  // polished metal: bright edge, body colour, dark core, a little bounced light on the far edge
  K.metal = (c, dir = 'y') => lin(`m${dir}${c}`, [[0, hi(c, 0.55)], [0.2, hi(c, 0.2)], [0.5, c], [0.82, tone(c, -0.34)], [1, tone(c, -0.12)]], dir);
  // painted panels: softer than metal
  K.paint = (c, dir = 'y') => lin(`p${dir}${c}`, [[0, hi(c, 0.42)], [0.28, c], [1, tone(c, -0.2)]], dir);
  K.sailFill = (c = K.cloth) => lin(`s${c}`, [[0, tone(c, -0.1)], [0.3, c], [1, tone(c, -0.06)]], 'd');
  const glassStops = night
    ? [[0, '#fff6d0'], [0.5, '#ffd27a'], [1, '#d98f38']]
    : [[0, hi(lit('#d8f2ff'), 0.6)], [0.45, lit('#8fcdea')], [1, lit('#2f6c96')]];
  K.glassFill = () => lin('glass', glassStops);
  K.tintedFill = () => lin('tinted', night
    ? [[0, '#ffe7a8'], [0.5, '#e0a24c'], [1, '#7a4a1c']]
    : [[0, hi(lit('#3f5a78'), 0.5)], [0.35, lit('#24384f')], [1, lit('#0e1824')]]);
  K.rim = (brass) => {
    const c = brass ? K.brass : K.steel;
    return rad(`rim${brass}`, brass
      ? [[0, hi(c, 0.6)], [0.55, hi(c, 0.1)], [0.8, c], [1, tone(c, -0.32)]]
      : [[0, hi(c, 0.75)], [0.5, c], [1, tone(c, -0.48)]]);
  };
  K.halo = (c, a = 0.6) => rad(`halo${c}${a}`, [[0, c, a], [0.35, c, a * 0.45], [1, c, 0]], 0.5, 0.5, 0.5);

  // ---- pieces ----
  K.hull = (d, c, { y0 = 150, y1 = 228, sheen = [172, 204], glint = 392, inner = '', stroke } = {}) => {
    const cp = def(`clip${d}`, (g) => `<clipPath id="${g}"><path d="${d}"/></clipPath>`);
    const hg = lin(`h${c}${y0}${y1}`, [[0, hi(c, 0.5)], [0.07, hi(c, 0.16)], [0.2, c], [0.52, tone(c, -0.26)], [0.86, tone(c, -0.5)], [1, tone(c, -0.32)]], `x1="0" y1="${y0}" x2="0" y2="${y1}"`, 'gradientUnits="userSpaceOnUse"');
    const sg = lin(`sh${sheen}`, [[0, L.key, 0], [0.4, L.key, 0.3], [0.5, L.key, 0.06], [0.64, L.key, 0.15], [1, L.key, 0]], `x1="0" y1="${sheen[0]}" x2="0" y2="${sheen[1]}"`, 'gradientUnits="userSpaceOnUse"');
    return `<path d="${d}" fill="${hg}" stroke="${stroke ?? tone(c, -0.62)}" stroke-width="2.6" paint-order="stroke"/>
      <g clip-path="${cp}">${inner}
        <rect x="0" y="${sheen[0]}" width="600" height="${sheen[1] - sheen[0]}" fill="${sg}"/>
        ${glint ? `<path d="M${glint} 140L${glint + 10} 140L${glint - 22} 230L${glint - 32} 230Z" fill="${L.key}" opacity=".12"/><path d="M${glint + 17} 140L${glint + 22} 140L${glint - 10} 230L${glint - 15} 230Z" fill="${L.key}" opacity=".09"/>` : ''}
      </g>`;
  };
  // a polygon band (stripe, boot top) to pass as a hull's inner, so it's clipped to the hull
  K.band = (pts, c, { metal = true, op = 1 } = {}) => `<path d="M${pts.map((p) => p.join(' ')).join('L')}Z" fill="${metal ? K.metal(c) : c}" opacity="${op}"/>`;
  K.line = (d, c = L.key, w = 1.2, op = 0.5) => `<path d="${d}" stroke="${c}" stroke-width="${w}" opacity="${op}" fill="none"/>`;
  K.port = (x, y, r, { brass = false } = {}) =>
    (night ? `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${K.halo('#ffd27a', 0.5)}"/>` : '') +
    `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${K.rim(brass)}" stroke="${tone(brass ? K.brass : K.steel, -0.6)}" stroke-width=".8"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${K.glassFill()}"/>` +
    `<circle cx="${(x - r * 0.38).toFixed(1)}" cy="${(y - r * 0.4).toFixed(1)}" r="${(r * 0.3).toFixed(1)}" fill="#fff" opacity=".85"/>`;
  K.hawse = (brass) => `<circle cx="${HAWSE.x}" cy="${HAWSE.y}" r="5.8" fill="${K.rim(brass)}" stroke="${tone(K.steel, -0.7)}" stroke-width=".8"/><circle cx="${HAWSE.x}" cy="${HAWSE.y + 0.4}" r="3.3" fill="#071019"/>`;
  K.mast = (x, top, bot, w = 6, c = K.steel) =>
    `<rect x="${x - w / 2}" y="${top}" width="${w}" height="${bot - top}" rx="${w / 2}" fill="${K.metal(c, 'x')}" stroke="${tone(c, -0.55)}" stroke-width=".9"/>`;
  K.cap = (x, y, brass) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${K.rim(brass)}" stroke="${tone(K.steel, -0.65)}" stroke-width=".8"/>`;
  K.bar = (x1, y1, x2, y2, w = 3, c = K.steel) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${tone(c, -0.5)}" stroke-width="${w + 1.4}"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${K.metal(c)}" stroke-width="${w}"/>`;
  K.rope = (d, op = 0.85) => `<path d="${d}" stroke="${tone(K.steel, -0.35)}" stroke-width="1.1" opacity="${op}" fill="none"/>`;
  K.sail = (d, c = K.cloth, { edge } = {}) => `<path d="${d}" fill="${K.sailFill(c)}" stroke="${edge ?? tone(c, -0.26)}" stroke-width="1.1"/>`;
  // a square sail hung from a yard: a little narrower at the top, bellied at the foot
  K.square = (cx, top, bot, hwT, hwB, { c = K.cloth, yard = true, edge } = {}) =>
    K.sail(`M${cx - hwT} ${top}L${cx + hwT} ${top}L${cx + hwB} ${bot}Q${cx} ${bot - 5} ${cx - hwB} ${bot}Z`, c, { edge }) +
    `<path d="M${cx - hwT * 0.55} ${top + 1}Q${cx - hwB * 0.6} ${(top + bot) / 2} ${cx - hwB * 0.62} ${bot - 2}" stroke="${tone(c, -0.18)}" stroke-width=".9" opacity=".55" fill="none"/>` +
    (yard ? `<rect x="${cx - hwT - 4}" y="${top - 2}" width="${hwT * 2 + 8}" height="3.4" rx="1.7" fill="${K.metal(K.steel)}" stroke="${tone(K.steel, -0.55)}" stroke-width=".6"/>` : '');
  K.house = (x, y, w, h, c, { rx = 5, top = true } = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${K.paint(c)}" stroke="${tone(c, -0.4)}" stroke-width="1.1"/>` +
    (top ? `<path d="M${x + rx} ${y + 1.6}H${x + w - rx}" stroke="${L.key}" stroke-width="1.2" opacity=".55"/>` : '');
  K.shape = (d, c, { w = 1.1, fill } = {}) => `<path d="${d}" fill="${fill ?? K.paint(c)}" stroke="${tone(c, -0.42)}" stroke-width="${w}"/>`;
  K.windows = (x, y, w, h, { rx = 2, tinted = false } = {}) =>
    (night ? `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="${h}" fill="#ffd27a" opacity=".14"/>` : '') +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${tinted ? K.tintedFill() : K.glassFill()}" stroke="${tone(K.steel, -0.6)}" stroke-width=".7"/>` +
    `<path d="M${x + 3} ${y + 1.6}H${x + w * 0.45}" stroke="#fff" stroke-width="1" opacity="${night ? 0.3 : 0.6}"/>`;
  K.panes = (x, y, w, h, n, opts) => {
    let out = '';
    const gap = 3;
    const pw = (w - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) out += K.windows(+(x + i * (pw + gap)).toFixed(1), y, +pw.toFixed(1), h, opts);
    return out;
  };
  K.rail = (x1, y1, x2, y2, { n = 6, h = 10, c } = {}) => {
    const col = c ?? (tier >= 1 ? K.brass : K.steel);
    let posts = '';
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      const y = y1 + ((y2 - y1) * i) / n;
      posts += `M${x.toFixed(1)} ${(y + 1).toFixed(1)}V${(y - h).toFixed(1)}`;
    }
    return `<path d="${posts}" stroke="${col}" stroke-width="1.3" fill="none"/><path d="M${x1} ${y1 - h}L${x2} ${y2 - h}" stroke="${hi(col, 0.2)}" stroke-width="1.6" fill="none"/>`;
  };
  K.funnel = (x, top, bot, w, c, { rake = 0, cap = K.dark, band } = {}) => {
    const d = `M${x} ${bot}L${x - rake} ${top}L${x - rake + w} ${top}L${x + w} ${bot}Z`;
    const capH = 7;
    const at = (y) => x - (rake * (bot - y)) / (bot - top); // left edge at height y
    const strip = (y0, y1, col) => `<path d="M${at(y0)} ${y0}L${at(y1)} ${y1}L${at(y1) + w} ${y1}L${at(y0) + w} ${y0}Z" fill="${K.metal(col, 'x')}"/>`;
    return `<path d="${d}" fill="${K.metal(c, 'x')}" stroke="${tone(c, -0.5)}" stroke-width="1"/>` +
      (band ? strip(top + 12, top + 21, band) : '') + strip(top, top + capH, cap) +
      `<path d="${d}" fill="none" stroke="${tone(c, -0.5)}" stroke-width="1"/>`;
  };
  K.turret = (x, y, { s = 1, barrels = 1, dir = 1, c = lit('#8a96a2') } = {}) => {
    let b = '';
    for (let i = 0; i < barrels; i++) {
      const by = y - 7 * s - (i - (barrels - 1) / 2) * 3.4 * s;
      const x0 = x + dir * 6 * s;
      const x1 = x + dir * 34 * s;
      b += `<path d="M${x0} ${by}L${x1} ${by - 1.4 * s}" stroke="${tone(c, -0.55)}" stroke-width="${3.4 * s}"/><path d="M${x0} ${by}L${x1} ${by - 1.4 * s}" stroke="${K.metal(c)}" stroke-width="${2.2 * s}"/>`;
    }
    const w = 15 * s;
    const body = `M${x - w} ${y}L${x - w + 2 * s} ${y - 9 * s}Q${x - w + 4 * s} ${y - 13 * s} ${x - w + 10 * s} ${y - 13 * s}L${x + w - 10 * s} ${y - 13 * s}Q${x + w - 3 * s} ${y - 13 * s} ${x + w} ${y - 6 * s}L${x + w} ${y}Z`;
    return b + `<path d="${body}" fill="${K.metal(c)}" stroke="${tone(c, -0.55)}" stroke-width="1"/>` + `<path d="M${x - w + 6 * s} ${y - 11 * s}H${x + w - 8 * s}" stroke="${L.key}" stroke-width="1" opacity=".5"/>`;
  };
  K.lantern = (x, y, { c = '#ffd27a', core = '#fff1b8' } = {}) =>
    `<circle class="lamp-glow" cx="${x}" cy="${y}" r="${night ? 22 : 15}" fill="${K.halo(c, night ? 0.85 : 0.55)}"/>` +
    `<rect x="${x - 3.2}" y="${y - 4}" width="6.4" height="8" rx="1.6" fill="${core}" stroke="${tone(K.brass, -0.5)}" stroke-width=".8"/>` +
    `<path d="M${x - 4.2} ${y - 3.6}H${x + 4.2}L${x} ${y - 8.4}Z" fill="${K.metal(K.brass, 'x')}" stroke="${tone(K.brass, -0.5)}" stroke-width=".6"/>` +
    `<path d="M${x - 3.8} ${y + 4.4}H${x + 3.8}" stroke="${K.brass}" stroke-width="1.8" stroke-linecap="round"/>`;
  K.light = (x, y, c, r = 2.6) => `<circle class="lamp-glow" cx="${x}" cy="${y}" r="${night ? r * 6 : r * 4}" fill="${K.halo(c, night ? 0.8 : 0.5)}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${tone(c, -0.5)}" stroke-width=".6"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.35}" fill="#fff" opacity=".8"/>`;
  // a soft beam of light that sweeps slowly (searchlights)
  K.beam = (x, y, ang, len = 300, c = '#fff2c0') => {
    const g = lin(`beam${c}`, [[0, c, night ? 0.55 : dusk ? 0.32 : 0.2], [0.6, c, night ? 0.16 : 0.07], [1, c, 0]], 'x');
    return `<g class="sweep" style="transform-origin:${x}px ${y}px"><path transform="rotate(${ang} ${x} ${y})" d="M${x} ${y - 2.5}L${x + len} ${y - len * 0.17}L${x + len} ${y + len * 0.17}L${x} ${y + 2.5}Z" fill="${g}"/></g>`;
  };
  K.lamp = (x, y, dir = 1) => `<rect x="${x - 6}" y="${y - 5}" width="12" height="10" rx="3.5" fill="${K.metal(tier >= 1 ? K.brass : K.steel)}" stroke="${tone(K.steel, -0.6)}" stroke-width=".8"/><ellipse cx="${x + dir * 6}" cy="${y}" rx="2.2" ry="4" fill="#fff4c8"/>`;
  // bioluminescent glow along the waterline, with a few sparks
  K.bio = (x1, x2, y = 219, c = '#8ff8ff') => {
    const cx = (x1 + x2) / 2;
    let sparks = '';
    for (let i = 0; i < 7; i++) {
      const x = x1 + 10 + ((x2 - x1 - 20) * ((i * 37) % 7)) / 6;
      sparks += `<circle class="glow" cx="${x.toFixed(0)}" cy="${y - 4 + ((i * 13) % 11)}" r="${1.4 + (i % 3) * 0.5}" fill="#aefbff" style="animation-delay:${-i * 0.6}s"/>`;
    }
    return `<ellipse class="lamp-glow" cx="${cx}" cy="${y}" rx="${(x2 - x1) / 2}" ry="11" fill="${K.halo(c, 0.75)}"/>${sparks}`;
  };
  K.glowEdge = (d, c = '#7ff6ff') => `<path d="${d}" stroke="${c}" stroke-width="6" opacity=".18" fill="none"/><path d="${d}" stroke="#bffcff" stroke-width="1.1" opacity=".9" fill="none"/>`;
  K.star = (cx, cy, r, c = K.gold) => {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
    }
    return `<path d="${d}Z" fill="${K.metal(c)}" stroke="${tone(c, -0.45)}" stroke-width=".9"/>`;
  };
  // signal flags on a sagging line
  K.bunting = (x1, y1, x2, y2, sag = 9) => {
    const at = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + sag * Math.sin(Math.PI * t)];
    const cols = [K.goal, K.gold, lit('#f4f1ea')];
    let line = '';
    let flags = '';
    const step = Math.min(0.12, 10 / Math.hypot(x2 - x1, y2 - y1) * 1.6);
    for (let i = 0, t = 0.08; t < 0.9; i++, t += step) {
      const [ax, ay] = at(t);
      const [bx, by] = at(t + step * 0.62);
      flags += `<path d="M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}L${((ax + bx) / 2 - 1).toFixed(1)} ${((ay + by) / 2 + 9).toFixed(1)}Z" fill="${cols[i % 3]}" stroke="${tone(cols[i % 3], -0.4)}" stroke-width=".6"/>`;
    }
    for (let t = 0; t <= 1.001; t += 0.05) line += `${t ? 'L' : 'M'}${at(t).map((v) => v.toFixed(1)).join(' ')}`;
    return `<path d="${line}" stroke="${tone(K.steel, -0.3)}" stroke-width=".9" fill="none"/>${flags}`;
  };
  // the goal's pennant: lowered out of sight until the anchor is set, then hoisted (scene.js)
  K.pennant = (x, y, { flag } = {}) => {
    const f = flag ?? (tier >= 8 ? K.gold : K.goal);
    const fill = typeof f === 'string' && f.startsWith('url(') ? f : K.metal(f);
    const base = typeof f === 'string' && !f.startsWith('url(') ? f : K.gold;
    const d = flourish
      ? `M${x} ${y}Q${x + 31} ${y + 2} ${x + 65} ${y + 5}L${x + 50} ${y + 8.5}L${x + 65} ${y + 12}Q${x + 31} ${y + 15} ${x} ${y + 16}Z`
      : `M${x} ${y}L${x + 33} ${y + 8}L${x} ${y + 16}Z`;
    return `<g class="day-ball" data-part="ball" style="transform: ${ball ? 'translate(0, 0)' : DAY_BALL_HIDDEN}; opacity: ${ball ? 1 : 0}"><path class="pennant" d="${d}" fill="${fill}" stroke="${flourish > 1 ? K.gold : tone(base, -0.4)}" stroke-width="${flourish > 1 ? 1.8 : 0.9}"/></g>`;
  };
  K.emblem = (x, y, s = 0.22, c = K.goal) => `<g transform="translate(${x} ${y}) scale(${s})">${anchorParts('classic', c, { shadow: false })}</g>`;
  K.done = (body) => `<defs>${defs.join('')}</defs><g stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
  return K;
}

// ---------- the sailing line (classic anchor) ----------
const NAVY_STEEL = '#1f4a7a';

function brigantine(K) {
  const { has } = K;
  const hullC = K.lit(NAVY_STEEL);
  const HULL = 'M112 158L462 148Q458 196 410 226L176 226Q124 206 112 158Z';
  const deck = (x) => 158 - ((x - 112) * 10) / 350;
  const brass = has(1);
  let b = '';
  // fore stays and jibs first, behind the foremast
  b += K.rope('M372 30L462 148');
  b += K.sail('M376 46L456 146L404 146Z');
  if (has(5)) {
    b += K.bar(454, 150, 524, 126, 3.2);
    b += K.rope('M372 24L522 126');
    b += K.sail('M380 34L518 128L468 140Z');
  }
  // mainmast: gaff mainsail and topsail
  b += K.mast(236, 24, deck(236) + 2, 6);
  b += K.sail('M240 30L240 56L178 70Z');
  b += K.sail('M240 60L166 74L156 150L240 150Z');
  b += `<path d="M239 140L160 140L158 150L239 150Z" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.35)}" stroke-width=".8"/>`;
  b += K.bar(156, 150, 240, 150, 3);
  b += K.bar(240, 60, 166, 74, 2.6);
  // foremast with three square sails
  b += K.mast(372, 26, deck(372) + 2, 6.4);
  b += K.square(372, 48, 72, 31, 35);
  b += K.square(372, 78, 106, 40, 44);
  b += K.square(372, 112, 144, 48, 52);
  b += K.emblem(361, 113, 0.22);
  b += K.pennant(239, 26);
  b += K.cap(240, 24, brass) + K.cap(372, 26, brass);
  if (has(2)) b += K.bunting(240, 28, 372, 30, 12);
  if (has(3)) b += K.lantern(372, 16) + `<path d="M124 ${deck(124)}V140" stroke="${K.brass}" stroke-width="2.4"/>` + K.lantern(124, 134);
  // aft cabin and rails
  b += K.house(130, 136, 62, 24, K.cream, { rx: 7 });
  b += K.port(148, 148, 4.6, { brass }) + K.port(170, 148, 4.6, { brass });
  b += `<rect x="124" y="130" width="76" height="9" rx="4.5" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width="1"/>`;
  b += K.rail(260, deck(260) - 1, 450, deck(450) - 1, { n: 10 });
  b += K.hull(HULL, hullC, { inner: K.band([[100, 162], [470, 151], [470, 160], [100, 171]], K.goal), glint: 404 });
  b += K.line('M114 163.6L460 153.6', K.L.key, 1.3, 0.55);
  b += [170, 206, 242, 278, 314, 350].map((x) => K.port(x, deck(x) + 28, 4.3, { brass })).join('');
  if (has(5)) b += `<path d="M452 168Q474 166 478 151Q480 142 472 144Q466 147 470 151" stroke="${K.metal(K.gold)}" stroke-width="2.8" fill="none"/><circle cx="464" cy="160" r="3" fill="${K.metal(K.gold)}"/>`;
  b += K.hawse(brass);
  return K.done(b);
}

function clipper(K) {
  const { has } = K;
  const gold8 = has(8);
  const hullC = K.lit(gold8 ? '#18304d' : '#173a5e');
  const HULL = 'M86 156L486 144Q478 190 420 226L150 226Q100 204 86 156Z';
  const deck = (x) => 156 - ((x - 86) * 12) / 400;
  const brass = true;
  const edge = has(8) ? K.gold : has(7) ? '#8ff8ff' : undefined;
  let b = '';
  b += K.bar(478, 146, 556, 116, 3.2);
  b += K.rope('M400 22L554 116') + K.rope('M400 40L520 130');
  b += K.sail('M404 36L548 118L500 132Z', K.cloth, { edge });
  b += K.sail('M404 56L512 132L460 140Z', K.cloth, { edge });
  // mizzen: spanker and two small squares
  b += K.mast(170, 40, deck(170) + 2, 5.6);
  b += K.sail('M174 72L104 84L96 146L174 146Z', K.cloth, { edge });
  b += K.bar(96, 146, 174, 146, 2.8);
  b += K.square(170, 52, 70, 24, 27, { edge });
  b += K.square(170, 76, 104, 30, 34, { edge });
  // main
  b += K.mast(290, 14, deck(290) + 2, 6.6);
  b += K.square(290, 26, 44, 26, 30, { edge });
  b += K.square(290, 50, 74, 36, 41, { edge });
  b += K.square(290, 80, 108, 46, 51, { edge });
  b += K.square(290, 114, 144, 54, 58, { edge });
  // fore
  b += K.mast(400, 22, deck(400) + 2, 6.2);
  b += K.square(400, 36, 52, 23, 27, { edge });
  b += K.square(400, 58, 80, 32, 37, { edge });
  b += K.square(400, 86, 112, 41, 46, { edge });
  b += K.square(400, 118, 146, 48, 52, { edge });
  b += gold8 ? K.star(290, 94, 12) : K.emblem(279, 115, 0.22);
  if (has(7)) b += K.glowEdge('M236 144Q290 139 344 144M346 146Q400 141 452 146M140 104Q170 100 200 104');
  b += K.pennant(293, 14);
  b += K.cap(290, 14, brass) + K.cap(400, 22, brass) + K.cap(170, 40, brass);
  b += K.bunting(293, 18, 397, 26, 10);
  b += K.lantern(400, 12) + `<path d="M98 ${deck(98)}V136" stroke="${K.brass}" stroke-width="2.4"/>` + K.lantern(98, 130);
  b += K.house(204, 138, 54, 20, K.cream, { rx: 6 });
  b += K.port(220, 148, 4, { brass }) + K.port(240, 148, 4, { brass });
  b += K.rail(100, deck(100) - 1, 470, deck(470) - 1, { n: 18, h: 9 });
  const inner = K.band([[80, 160], [490, 148], [490, 156], [80, 168]], K.goal) +
    (gold8 ? K.band([[80, 196], [490, 186], [490, 189], [80, 199]], K.gold) : '');
  b += K.hull(HULL, hullC, { inner, glint: 420 });
  b += K.line('M88 161L484 149', K.L.key, 1.3, 0.55);
  b += [140, 180, 220, 260, 300, 340, 380].map((x) => K.port(x, deck(x) + 27, 4, { brass })).join('');
  // the bow scroll from the brigantine
  b += `<path d="M474 162Q496 160 500 146Q502 137 494 139Q488 142 492 146" stroke="${K.metal(K.gold)}" stroke-width="2.8" fill="none"/>`;
  if (gold8) {
    let curls = '';
    for (let x = 130; x <= 400; x += 30) curls += `M${x - 9} ${(deck(x) + 39).toFixed(1)}q4.5 -6 9 -.3q4.5 6 9 -.3`;
    b += `<path d="${curls}" stroke="${K.gold}" stroke-width="1.5" fill="none"/>`;
    b += `<path d="M96 168Q90 180 98 188Q104 191 105 185Q104 180 99 182" stroke="${K.metal(K.gold)}" stroke-width="2.4" fill="none"/>`;
  }
  b += K.hawse(brass);
  if (has(7)) b += K.bio(110, 470);
  return K.done(b);
}

// ---------- the warship line (navy anchor) ----------
const GREY = '#7f8c99';
const GREY_LIGHT = '#a9b4bf';

// the painted hull number and a dazzle stripe in the goal colour (navy tier 1)
const hullNumber = (K, x, y, size = 15) =>
  `<text x="${x}" y="${y}" font-family="ui-monospace, Menlo, monospace" font-weight="700" font-size="${size}" fill="${K.lit('#f4f6f8')}" stroke="${tone(K.lit(GREY), -0.5)}" stroke-width=".6" letter-spacing="1">${'07'}</text>`;
const radarBar = (K, x, y) =>
  `<rect x="${x - 15}" y="${y - 2}" width="30" height="4" rx="2" fill="${K.metal(K.steel)}" stroke="${tone(K.steel, -0.55)}" stroke-width=".7"/>` +
  `<circle cx="${x}" cy="${y - 7}" r="5" fill="${K.paint(K.white)}" stroke="${tone(K.white, -0.4)}" stroke-width=".8"/>`;
const dish = (K, x, y, s = 1) =>
  `<path d="M${x} ${y + 9 * s}V${y}" stroke="${K.steel}" stroke-width="2"/>` +
  `<g class="dish-spin" style="transform-origin:${x}px ${y}px"><path d="M${x - 13 * s} ${y - 6 * s}Q${x} ${y + 6 * s} ${x + 13 * s} ${y - 6 * s}Q${x} ${y - 1 * s} ${x - 13 * s} ${y - 6 * s}Z" fill="${K.metal(K.white)}" stroke="${tone(K.white, -0.5)}" stroke-width=".8"/></g>`;

function patrolBoat(K) {
  const { has } = K;
  const c = K.lit(GREY);
  const HULL = 'M150 166L400 160Q440 157 470 148Q462 196 418 224L196 224Q160 208 150 166Z';
  let b = '';
  b += K.mast(306, 62, 132, 4.4);
  b += K.bar(292, 84, 320, 84, 2.2);
  if (has(2)) b += radarBar(K, 306, 72);
  b += K.pennant(308.5, has(2) ? 50 : 62);
  if (has(2)) b += K.mast(306, 50, 66, 3);
  b += K.cap(306, has(2) ? 50 : 62);
  // bow gun
  b += K.turret(410, 158, { s: 0.75, c: K.lit(GREY_LIGHT) });
  // wheelhouse
  b += K.shape('M262 164V134Q262 128 268 128H340L358 142V164Z', K.lit(GREY_LIGHT));
  b += K.panes(270, 134, 76, 10, 4);
  b += `<rect x="258" y="124.5" width="86" height="7" rx="3.5" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".9"/>`;
  if (has(3)) b += K.lantern(258, 116) + K.lantern(346, 116);
  // life rafts and rail aft
  b += `<rect x="196" y="150" width="30" height="11" rx="5.5" fill="${K.paint(K.white)}" stroke="${tone(K.white, -0.45)}" stroke-width=".9"/><rect x="230" y="150" width="26" height="11" rx="5.5" fill="${K.paint(K.white)}" stroke="${tone(K.white, -0.45)}" stroke-width=".9"/>`;
  b += K.rail(160, 166, 250, 164, { n: 6, h: 9, c: K.steel });
  const inner = K.band([[140, 170], [480, 152], [480, 159], [140, 177]], K.goal) +
    (has(1) ? K.band([[300, 230], [340, 170], [364, 170], [324, 230]], K.goal, { op: 0.85 }) + K.band([[350, 230], [380, 170], [392, 170], [362, 230]], K.lit('#3a4652'), { metal: false, op: 0.55 }) : '');
  b += K.hull(HULL, c, { inner, glint: 404 });
  b += K.line('M152 171L470 154', K.L.key, 1.2, 0.5);
  if (has(1)) b += hullNumber(K, 380, 198);
  b += [200, 230, 260].map((x) => K.port(x, 188, 3.6)).join('');
  b += K.hawse();
  return K.done(b);
}

function destroyer(K) {
  const { has } = K;
  const c = K.lit(GREY);
  const lightC = K.lit(GREY_LIGHT);
  const HULL = 'M80 172L330 166L420 160Q460 156 490 146Q482 196 430 226L130 226Q92 210 80 172Z';
  let b = '';
  // mast and its kit
  b += K.mast(352, 44, 118, 4.4);
  b += K.rope('M352 52L322 120M352 52L382 118', 0.7);
  b += K.bar(336, 66, 368, 66, 2.2);
  if (has(2)) b += radarBar(K, 352, 78);
  if (has(5)) b += dish(K, 352, 96, 1);
  b += K.pennant(354.2, 44);
  b += K.cap(352, 44);
  // funnel
  b += K.funnel(224, 102, 166, 28, lightC, { rake: 10, band: K.goal });
  // aft turret and deckhouse
  b += K.turret(130, 168, { s: 0.9, dir: -1, c: lightC });
  b += K.house(150, 150, 62, 18, lightC, { rx: 4 });
  // superstructure and bridge
  b += K.house(266, 138, 124, 28, lightC, { rx: 4 });
  b += K.shape('M326 140V122Q326 116 332 116H384L398 128V140Z', lightC);
  b += K.panes(334, 121, 58, 8, 4);
  b += `<rect x="322" y="112.5" width="70" height="6" rx="3" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  b += [280, 300].map((x) => K.port(x, 151, 3.4)).join('');
  if (has(3)) b += K.lantern(318, 112) + K.lantern(400, 116);
  // fore turret
  b += K.turret(424, 160, { s: 1, c: lightC });
  b += K.rail(84, 172, 140, 170, { n: 4, h: 8, c: K.steel });
  const inner = K.band([[70, 176], [500, 150], [500, 157], [70, 183]], K.goal) +
    (has(1) ? K.band([[250, 230], [300, 176], [326, 176], [276, 230]], K.goal, { op: 0.85 }) + K.band([[110, 230], [150, 178], [162, 178], [122, 230]], K.lit('#3a4652'), { metal: false, op: 0.55 }) : '');
  b += K.hull(HULL, c, { inner, glint: 440 });
  b += K.line('M82 177L488 151', K.L.key, 1.2, 0.5);
  if (has(1)) b += hullNumber(K, 366, 196, 17);
  b += K.hawse();
  return K.done(b);
}

function battleship(K) {
  const { has } = K;
  const c = K.lit(has(8) ? '#6f7d8b' : GREY);
  const lightC = K.lit(GREY_LIGHT);
  const HULL = 'M70 176L300 170L430 164Q480 160 512 150Q504 198 446 228L120 228Q80 214 70 176Z';
  let b = '';
  if (has(7)) b += K.beam(338, 92, 12, 280, '#f4fbff') + K.beam(268, 108, 168, 220, '#f4fbff');
  // the admiral's flag on a staff at the stern
  if (has(8)) {
    b += K.mast(80, 120, 176, 3);
    b += `<path d="M81.5 122H106V138H81.5Z" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>` + K.star(93.7, 130, 5.2);
  }
  // main mast
  b += K.mast(318, 22, 84, 4.6);
  b += K.bar(300, 40, 336, 40, 2.4);
  b += radarBar(K, 318, 52);
  b += dish(K, 318, 70, 1.1);
  b += K.pennant(320.3, 22);
  b += K.cap(318, 22, has(8));
  // twin funnels
  b += K.funnel(180, 100, 170, 26, lightC, { rake: 8, band: K.goal });
  b += K.funnel(212, 92, 168, 28, lightC, { rake: 8, band: K.goal });
  // the stepped pagoda superstructure
  b += K.house(240, 138, 124, 32, lightC, { rx: 4 });
  b += K.house(266, 108, 90, 32, lightC, { rx: 4 });
  b += K.house(288, 82, 60, 28, lightC, { rx: 4 });
  b += K.house(298, 62, 40, 22, lightC, { rx: 4 });
  b += K.panes(292, 90, 52, 8, 4);
  b += K.panes(302, 68, 32, 6, 3);
  if (has(8)) b += `<rect x="286" y="84" width="64" height="16" rx="8" fill="#ffd27a" opacity=".22" class="lamp-glow"/>`;
  b += `<rect x="236" y="134" width="132" height="6" rx="3" fill="${K.metal(has(8) ? K.gold : K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  b += [256, 276, 344].map((x) => K.port(x, 154, 3.4, { brass: has(8) })).join('');
  b += [282, 300, 318, 336].map((x) => K.port(x, 124, 3, { brass: has(8) })).join('');
  if (has(3)) b += K.lantern(282, 76) + K.lantern(354, 76);
  if (has(7)) b += K.lamp(338, 92, 1) + K.lamp(268, 108, -1);
  // triple turrets: two forward (one raised), one aft
  b += K.turret(112, 172, { s: 1.15, barrels: 3, dir: -1, c: lightC });
  b += `<rect x="376" y="152" width="40" height="12" rx="3" fill="${K.paint(lightC)}" stroke="${tone(lightC, -0.4)}" stroke-width="1"/>`;
  b += K.turret(396, 153, { s: 1.15, barrels: 3, c: lightC });
  b += K.turret(452, 163, { s: 1.15, barrels: 3, c: lightC });
  const inner = K.band([[60, 180], [520, 154], [520, 161], [60, 187]], has(8) ? K.gold : K.goal) +
    (has(1) ? K.band([[200, 232], [256, 180], [282, 180], [226, 232]], K.goal, { op: 0.85 }) + K.band([[120, 232], [160, 182], [172, 182], [132, 232]], K.lit('#3a4652'), { metal: false, op: 0.55 }) : '');
  b += K.hull(HULL, c, { inner, glint: 460 });
  b += K.line('M72 181L510 155', has(8) ? K.gold : K.L.key, 1.2, has(8) ? 0.9 : 0.5);
  if (has(1)) b += hullNumber(K, 360, 199, 18);
  b += K.hawse(has(8));
  return K.done(b);
}

// ---------- the explorer line (mushroom anchor) ----------
const yellowSub = (K, x, y, s = 1) => {
  const yc = K.lit('#f2c230');
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-4 -14V-20H8V-14" fill="${K.paint(yc)}" stroke="${tone(yc, -0.45)}" stroke-width="1"/>
    <rect x="-24" y="-14" width="48" height="22" rx="11" fill="${K.metal(yc)}" stroke="${tone(yc, -0.5)}" stroke-width="1"/>
    <path d="M-24 -2L-31 -9V7Z" fill="${K.paint(yc)}" stroke="${tone(yc, -0.45)}" stroke-width=".9"/>
    ${K.port(12, -3, 5)}${K.port(-4, -3, 3.4)}
  </g>`;
};
const bathyscaphe = (K, x, y) =>
  `<g transform="translate(${x} ${y})">
    <rect x="-30" y="-16" width="60" height="16" rx="8" fill="${K.metal(K.gold)}" stroke="${tone(K.gold, -0.5)}" stroke-width="1"/>
    <circle cx="0" cy="8" r="12" fill="${K.metal(K.gold)}" stroke="${tone(K.gold, -0.5)}" stroke-width="1"/>
    ${K.port(4, 9, 4, { brass: true })}
    <path d="M-6 -16V-22H6V-16" fill="${K.metal(K.gold)}" stroke="${tone(K.gold, -0.5)}" stroke-width=".9"/>
  </g>`;
// a yellow deck crane: post, jib and a hook
const crane = (K, x, deckY, tx, ty, { hook = true } = {}) => {
  const yc = K.lit('#f2c230');
  return `<rect x="${x - 4}" y="${deckY - 22}" width="8" height="22" rx="2" fill="${K.metal(yc, 'x')}" stroke="${tone(yc, -0.5)}" stroke-width=".9"/>` +
    K.bar(x, deckY - 18, tx, ty, 4, yc) +
    (hook ? `<path d="M${tx} ${ty}V${ty + 22}" stroke="${tone(K.steel, -0.4)}" stroke-width="1"/><path d="M${tx} ${ty + 22}q0 5 4 4" stroke="${K.steel}" stroke-width="1.6" fill="none"/>` : '');
};

function trawler(K) {
  const { has } = K;
  const c = K.lit('#2c6e63');
  const HULL = 'M168 168L380 162Q430 158 462 140Q460 196 414 224L206 224Q174 210 168 168Z';
  const brass = has(1);
  let b = '';
  // mast, net boom and net
  b += K.mast(316, 56, 164, 5);
  b += K.bar(316, 84, 196, 130, 3);
  b += K.rope('M316 60L196 130M316 60L440 146');
  b += `<path d="M196 132Q184 150 200 164L232 164Q214 152 196 132Z" fill="${K.lit('#8fa59a')}" opacity=".85" stroke="${tone(K.lit('#8fa59a'), -0.4)}" stroke-width=".8"/>` +
    `<path d="M200 140L214 164M206 136L224 164M196 148L232 156M198 156L228 160" stroke="${tone(K.lit('#8fa59a'), -0.35)}" stroke-width=".6"/>`;
  b += K.pennant(318.5, 56);
  b += K.cap(316, 56, brass);
  if (has(3)) b += K.lamp(304, 96, -1) + K.lamp(328, 96, 1) + K.light(298, 96, '#fff4c8', 1.6) + K.light(334, 96, '#fff4c8', 1.6);
  if (has(2)) b += crane(K, 236, 166, 196, 112);
  // wheelhouse forward
  b += K.house(330, 122, 70, 42, K.cream, { rx: 6 });
  b += K.panes(338, 129, 54, 11, 3);
  b += `<rect x="324" y="116" width="82" height="9" rx="4.5" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width="1"/>`;
  b += K.port(352, 152, 4, { brass }) + K.port(376, 152, 4, { brass });
  b += K.rail(176, 168, 300, 164, { n: 7, h: 9 });
  b += K.hull(HULL, c, { inner: K.band([[160, 172], [470, 145], [470, 153], [160, 180]], K.goal) + K.band([[150, 206], [480, 200], [480, 240], [150, 240]], K.lit('#a23a32'), { op: 0.95 }), glint: 412 });
  b += K.line('M170 173L460 147', K.L.key, 1.2, 0.5);
  b += [230, 262, 294].map((x) => K.port(x, 190, 4, { brass })).join('');
  b += K.hawse(brass);
  return K.done(b);
}

function researchVessel(K) {
  const { has } = K;
  const c = K.lit('#1f4f86');
  const white = K.white;
  const orange = K.lit('#f08a2c');
  const HULL = 'M96 170L420 162Q462 160 488 148Q480 196 432 226L140 226Q104 212 96 170Z';
  let b = '';
  // survey mast with radomes
  b += K.mast(366, 34, 96, 4.6);
  b += K.bar(350, 60, 382, 60, 2.2);
  b += `<circle cx="352" cy="52" r="6" fill="${K.paint(white)}" stroke="${tone(white, -0.4)}" stroke-width=".8"/><circle cx="380" cy="52" r="5" fill="${K.paint(white)}" stroke="${tone(white, -0.4)}" stroke-width=".8"/>`;
  if (has(3)) b += K.lamp(356, 74, -1) + K.lamp(376, 74, 1);
  b += K.pennant(368.3, 34);
  b += K.cap(366, 34, has(1));
  // A-frame at the stern
  b += `<path d="M110 170L124 106L158 106L148 170" stroke="${tone(orange, -0.5)}" stroke-width="7.4" fill="none"/><path d="M110 170L124 106L158 106L148 170" stroke="${K.metal(orange)}" stroke-width="5.6" fill="none"/>`;
  b += `<path d="M141 106V128" stroke="${tone(K.steel, -0.4)}" stroke-width="1"/>`;
  // funnel
  b += K.funnel(246, 104, 162, 28, white, { rake: 6, band: K.goal });
  // superstructure
  b += K.house(270, 140, 160, 26, white, { rx: 4 });
  b += K.house(296, 114, 126, 28, white, { rx: 4 });
  b += K.shape('M330 116V98Q330 92 336 92H400L416 104V116Z', white);
  b += K.panes(338, 97, 70, 9, 5);
  b += K.panes(304, 121, 110, 8, 6);
  b += [286, 306, 326, 346, 366, 386, 406].map((x) => K.port(x, 153, 3.4, { brass: has(1) })).join('');
  b += `<rect x="290" y="110" width="136" height="6" rx="3" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  if (has(2)) b += crane(K, 214, 166, 174, 108);
  if (has(5)) b += yellowSub(K, 186, 152, 0.75);
  b += K.rail(100, 170, 260, 166, { n: 8, h: 8 });
  b += K.hull(HULL, c, { inner: K.band([[90, 174], [496, 152], [496, 159], [90, 181]], K.goal), glint: 440 });
  b += K.line('M98 175L486 153', K.L.key, 1.2, 0.5);
  b += [130, 162, 194, 226].map((x) => K.port(x, 192, 3.6, { brass: has(1) })).join('');
  if (has(5)) b += `<path d="M420 218Q440 206 462 214Q456 228 432 228Z" fill="${K.paint(white)}" stroke="${tone(white, -0.45)}" stroke-width="1" opacity=".9"/>`;
  b += K.hawse(has(1));
  return K.done(b);
}

function mothership(K) {
  const { has } = K;
  const c = K.lit('#203b5c');
  const white = K.white;
  const HULL = 'M70 176L440 166Q488 164 514 150Q506 198 452 228L118 228Q78 214 70 176Z';
  let b = '';
  // mast with radomes
  b += K.mast(390, 16, 70, 4.8);
  b += K.bar(372, 36, 408, 36, 2.2);
  b += `<circle cx="374" cy="28" r="6.5" fill="${K.paint(white)}" stroke="${tone(white, -0.4)}" stroke-width=".8"/><circle cx="406" cy="28" r="5" fill="${K.paint(white)}" stroke="${tone(white, -0.4)}" stroke-width=".8"/>`;
  b += K.lamp(380, 52, -1) + K.lamp(400, 52, 1);
  b += K.pennant(392.4, 16);
  b += K.cap(390, 16, true);
  // funnel
  b += K.funnel(232, 70, 116, 34, white, { rake: 6, band: K.goal });
  if (has(8)) b += K.star(246, 98, 8);
  // crane over the helideck, with the submersible (or the gold bathyscaphe) on its hook
  const yc = K.lit('#f2c230');
  b += `<rect x="190" y="100" width="10" height="44" rx="2" fill="${K.metal(yc, 'x')}" stroke="${tone(yc, -0.5)}" stroke-width=".9"/>`;
  b += K.bar(195, 104, 132, 68, 4.4, yc);
  b += `<path d="M132 68V98" stroke="${tone(K.steel, -0.4)}" stroke-width="1.1"/>`;
  b += has(8) ? bathyscaphe(K, 132, 116) : yellowSub(K, 132, 112, 0.8);
  // superstructure: four decks
  b += K.house(178, 142, 292, 30, white, { rx: 4 });
  b += K.house(208, 116, 250, 28, white, { rx: 4 });
  b += K.house(262, 90, 180, 28, white, { rx: 4 });
  b += K.shape('M312 92V74Q312 68 318 68H420L438 80V92Z', white);
  b += K.panes(320, 73, 108, 9, 6);
  b += K.panes(270, 97, 164, 8, 8);
  b += K.panes(274, 123, 176, 8, 9);
  b += [190, 210, 230, 250].map((x) => K.port(x, 157, 3.4, { brass: true })).join('');
  b += K.panes(270, 152, 190, 8, 10);
  b += `<rect x="204" y="112" width="258" height="6" rx="3" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  // helideck aft on legs
  b += `<path d="M86 176L94 146M160 174L152 146" stroke="${K.steel}" stroke-width="3"/>`;
  b += `<path d="M72 146H176L172 152H76Z" fill="${K.metal(K.steel)}" stroke="${tone(K.steel, -0.55)}" stroke-width="1"/>`;
  b += `<path d="M78 144.6H170" stroke="${K.lit('#f2c230')}" stroke-width="1.6"/>`;
  b += K.rail(76, 146, 174, 146, { n: 10, h: 6, c: K.steel });
  const inner = K.band([[60, 180], [520, 154], [520, 161], [60, 187]], K.goal);
  b += K.hull(HULL, c, { inner, glint: 470 });
  b += K.line('M72 181L512 155', K.L.key, 1.2, 0.5);
  b += [120, 150, 180, 210, 240, 270, 300, 330, 360, 390].map((x) => K.port(x, 199 - (x - 120) / 30, 3.4, { brass: true })).join('');
  b += `<path d="M450 220Q470 206 492 214Q486 228 462 230Z" fill="${K.paint(white)}" stroke="${tone(white, -0.45)}" stroke-width="1" opacity=".9"/>`;
  if (has(7)) {
    b += K.bio(90, 500, 220);
    b += [110, 170, 230, 290, 350, 410, 460].map((x, i) => K.light(x, 210 - i * 1.4, '#8ff8ff', 1.8)).join('');
  }
  b += K.hawse(true);
  return K.done(b);
}

// ---------- the pirate line (grapnel anchor) ----------
const WOOD = '#6b4528';
const planks = (K, ys, x1 = 60, x2 = 540) => ys.map((y) => `<path d="M${x1} ${y}L${x2} ${y - 12}" stroke="${tone(K.lit(WOOD), -0.4)}" stroke-width=".9" opacity=".7"/>`).join('');
// a black flag with a skull over a little anchor (pirate tier 1)
const jolly = (K, x, top) =>
  K.mast(x, top, top + 70, 3) +
  `<path d="M${x + 1.5} ${top + 2}H${x + 38}Q${x + 34} ${top + 13} ${x + 38} ${top + 24}H${x + 1.5}Z" fill="${K.lit('#1c1d22')}" stroke="${K.lit('#08080a')}" stroke-width=".8"/>` +
  `<circle cx="${x + 19}" cy="${top + 10}" r="5" fill="${K.lit('#f4f1ea')}"/><circle cx="${x + 17}" cy="${top + 9.5}" r="1.3" fill="#111"/><circle cx="${x + 21}" cy="${top + 9.5}" r="1.3" fill="#111"/>` +
  `<path d="M${x + 13} ${top + 20}L${x + 25} ${top + 15}M${x + 13} ${top + 15}L${x + 25} ${top + 20}" stroke="${K.lit('#f4f1ea')}" stroke-width="1.6"/>`;
const swivel = (K, x, y, dir = 1) =>
  `<path d="M${x} ${y + 8}V${y}" stroke="${K.dark}" stroke-width="2"/>` +
  `<path d="M${x - dir * 5} ${y}L${x + dir * 13} ${y - 3}" stroke="${tone(K.brass, -0.5)}" stroke-width="5"/><path d="M${x - dir * 5} ${y}L${x + dir * 13} ${y - 3}" stroke="${K.metal(K.brass)}" stroke-width="3.4"/>`;
const gunports = (K, xs, y, glow) =>
  xs.map((x) => `<rect x="${x - 6}" y="${y - 5}" width="12" height="10" rx="1.5" fill="${glow ? K.lit('#3a2a14') : '#140d08'}" stroke="${K.metal(K.gold)}" stroke-width="1.4"/>` +
    `<path d="M${x - 1} ${y}H${x + 7}" stroke="#0a0a0a" stroke-width="3"/>`).join('');
// patches stitched onto a sail
const patch = (K, x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" opacity=".9"/><rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" fill="none" stroke="${tone(c, -0.35)}" stroke-width=".7" stroke-dasharray="2 1.6"/>`;

function pirateSloop(K) {
  const { has } = K;
  const c = K.lit(WOOD);
  const sailC = K.lit('#efe3c8');
  const HULL = 'M156 162L454 152Q448 196 404 224L198 224Q164 206 156 162Z';
  let b = '';
  if (has(1)) b += jolly(K, 168, 92);
  b += K.rope('M318 36L452 152');
  b += K.sail('M322 46L446 150L334 150Z', sailC);
  b += K.mast(318, 34, 162, 6.4, K.lit('#8a6a48'));
  b += K.sail('M314 50L230 64L214 150L314 150Z', sailC);
  b += patch(K, 254, 84, 16, 14, K.lit('#d9c7a0')) + patch(K, 280, 118, 14, 12, K.lit('#c9b48a')) + patch(K, 360, 120, 12, 10, K.lit('#d9c7a0'));
  b += `<path d="M314 138L218 138L216 150L314 150Z" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.35)}" stroke-width=".8"/>`;
  b += K.bar(214, 150, 316, 150, 3, K.lit('#8a6a48')) + K.bar(314, 50, 230, 64, 2.6, K.lit('#8a6a48'));
  b += K.pennant(321.2, 34);
  b += K.cap(318, 34, true);
  if (has(3)) b += K.lantern(318, 24) + `<path d="M168 ${has(1) ? 162 : 162}V144" stroke="${K.brass}" stroke-width="2.4"/>` + K.lantern(176, 138);
  b += K.house(200, 140, 70, 22, K.lit('#8a5f3a'), { rx: 5 });
  b += `<rect x="208" y="145" width="12" height="9" rx="1.5" fill="${K.glassFill()}"/><rect x="226" y="145" width="12" height="9" rx="1.5" fill="${K.glassFill()}"/>`;
  b += K.rail(170, 160, 450, 152, { n: 14, h: 9, c: K.lit('#8a6a48') });
  if (has(2)) b += swivel(K, 250, 150, -1) + swivel(K, 420, 145, 1);
  b += K.hull(HULL, c, { inner: planks(K, [178, 190, 202, 214]) + K.band([[150, 166], [460, 156], [460, 163], [150, 173]], K.goal), glint: 400 });
  b += K.line('M158 167L452 157', K.L.key, 1.1, 0.45);
  b += K.hawse(true);
  return K.done(b);
}

function raider(K) {
  const { has } = K;
  const c = K.lit('#4e3220');
  const black = K.lit('#2b2b31');
  const HULL = 'M108 158L470 148Q462 198 412 226L170 226Q120 208 108 158Z';
  const deck = (x) => 158 - ((x - 108) * 10) / 362;
  const wood = K.lit('#7a5838');
  let b = '';
  b += jolly(K, 120, 86);
  b += K.rope('M380 30L470 148');
  b += K.sail('M384 48L462 146L410 146Z', black, { edge: tone(black, 0.3) });
  // main: gaff in black, crow's nest
  b += K.mast(250, 22, deck(250) + 2, 6.2, wood);
  b += K.sail('M254 62L176 76L164 150L254 150Z', black, { edge: tone(black, 0.3) });
  b += `<path d="M196 96L230 126M230 96L196 126" stroke="${K.lit('#f4f1ea')}" stroke-width="2.4" opacity=".75"/>`;
  b += K.bar(164, 150, 254, 150, 3, wood) + K.bar(254, 62, 176, 76, 2.6, wood);
  b += `<path d="M238 50H262L259 60H241Z" fill="${K.paint(wood)}" stroke="${tone(wood, -0.5)}" stroke-width="1"/>`;
  // fore: black squares
  b += K.mast(380, 28, deck(380) + 2, 6.4, wood);
  b += K.square(380, 48, 72, 30, 34, { c: black, edge: tone(black, 0.3) });
  b += K.square(380, 78, 106, 40, 44, { c: black, edge: tone(black, 0.3) });
  b += K.square(380, 112, 144, 48, 52, { c: black, edge: tone(black, 0.3) });
  b += `<circle cx="380" cy="126" r="7" fill="${K.lit('#f4f1ea')}" opacity=".85"/><circle cx="377.6" cy="125" r="1.6" fill="#111"/><circle cx="382.4" cy="125" r="1.6" fill="#111"/>`;
  b += K.pennant(252.2, 22);
  b += K.cap(250, 22, true) + K.cap(380, 28, true);
  b += K.lantern(380, 18) + `<path d="M116 ${deck(116)}V138" stroke="${K.brass}" stroke-width="2.4"/>` + K.lantern(116, 132);
  b += K.house(134, 136, 56, 22, K.lit('#8a5f3a'), { rx: 5 });
  b += K.rail(130, deck(130) - 1, 460, deck(460) - 1, { n: 16, h: 9, c: wood });
  b += swivel(K, 290, deck(290) - 8, -1) + swivel(K, 440, deck(440) - 8, 1);
  b += K.hull(HULL, c, { inner: planks(K, [176, 192, 206, 218], 60, 540) + K.band([[100, 162], [480, 151], [480, 158], [100, 169]], K.goal), glint: 410 });
  b += K.line('M110 163L468 153', K.L.key, 1.1, 0.45);
  b += gunports(K, [172, 210, 248, 286, 324, 362], 182, K.night);
  if (has(5)) {
    const g = K.lit('#3f8a5a');
    b += `<path d="M458 156Q486 150 488 132Q490 118 504 116" stroke="${tone(g, -0.5)}" stroke-width="8.4" fill="none"/><path d="M458 156Q486 150 488 132Q490 118 504 116" stroke="${K.metal(g)}" stroke-width="6.4" fill="none"/>` +
      `<path d="M498 110Q514 108 518 116Q512 122 500 122Z" fill="${K.metal(g)}" stroke="${tone(g, -0.5)}" stroke-width="1"/><circle cx="508" cy="114" r="1.8" fill="${K.gold}"/><path d="M518 117l6 2-6 1" stroke="#c0392b" stroke-width="1" fill="none"/>`;
  }
  b += K.hawse(true);
  return K.done(b);
}

function galleon(K) {
  const { has } = K;
  const ghost = has(8);
  const c = K.lit(ghost ? '#3a3a40' : '#5a3a22');
  const wood = K.lit(ghost ? '#5b5b62' : '#7a5838');
  const sailC = ghost ? '#8ff8ff' : K.lit('#efe3c8');
  const edge = ghost ? '#bffcff' : undefined;
  const sop = ghost ? 0.5 : 1;
  const HULL = 'M84 108L152 108L158 140L390 146L424 138Q466 134 494 124Q490 200 430 228L140 228Q96 200 88 150Z';
  let b = '';
  const sails = (s) => `<g opacity="${sop}">${s}</g>`;
  // bowsprit and spritsail
  b += K.bar(484, 128, 552, 104, 3.2, wood);
  b += K.rope('M380 24L550 104') + K.rope('M270 12L380 24');
  b += sails(K.sail('M386 40L540 108L494 122Z', sailC, { edge }) + K.square(520, 116, 134, 16, 19, { c: sailC, edge }));
  // mizzen with a lateen sail
  b += K.mast(150, 40, 108, 5.4, wood);
  b += sails(K.sail('M120 112L190 38L176 108Z', sailC, { edge }));
  b += K.bar(118, 114, 194, 34, 2.4, wood);
  // main and fore, three squares each
  b += K.mast(270, 12, 142, 6.8, wood);
  b += K.mast(380, 24, 144, 6.4, wood);
  b += sails(
    K.square(270, 28, 52, 32, 37, { c: sailC, edge }) + K.square(270, 58, 90, 44, 50, { c: sailC, edge }) + K.square(270, 96, 134, 54, 60, { c: sailC, edge }) +
    K.square(380, 40, 62, 28, 32, { c: sailC, edge }) + K.square(380, 68, 98, 38, 43, { c: sailC, edge }) + K.square(380, 104, 138, 47, 52, { c: sailC, edge }));
  b += `<path d="M262 100V130M248 115H276" stroke="${K.goal}" stroke-width="5" opacity="${ghost ? 0.6 : 0.9}"/>`;
  if (ghost) b += K.glowEdge('M270 12L270 142M380 24L380 144M150 40L150 108M380 24L550 104M270 12L380 24M216 134Q270 129 324 134M328 138Q380 133 432 138');
  b += `<path d="M260 40H280L277 48H263Z" fill="${K.paint(wood)}" stroke="${tone(wood, -0.5)}" stroke-width="1"/>`;
  b += K.pennant(273.4, 12);
  b += K.cap(270, 12, true) + K.cap(380, 24, true);
  // gallery lantern at the stern and the masthead lanterns
  const lamp = has(7) ? { c: '#5ff2e6', core: '#d9fffb' } : {};
  b += K.lantern(86, 98, lamp) + K.lantern(380, 14, lamp);
  if (has(7)) b += [200, 250, 300, 350, 420].map((x) => K.lantern(x, x > 400 ? 128 : 134, lamp)).join('');
  b += jolly(K, 106, 36);
  b += swivel(K, 168, 132, -1) + swivel(K, 460, 128, 1);
  b += K.rail(160, 140, 390, 146, { n: 14, h: 8, c: wood });
  b += K.rail(90, 108, 150, 108, { n: 4, h: 8, c: wood });
  const inner = planks(K, [156, 172, 188, 204, 218], 40, 560) +
    K.band([[80, 150], [500, 128], [500, 135], [80, 157]], K.goal) +
    `<rect x="88" y="112" width="60" height="26" fill="${K.lit(ghost ? '#2c2c33' : '#4a2f1b')}"/>`;
  b += K.hull(HULL, c, { inner, glint: 430 });
  // stern gallery windows
  b += [100, 116, 132].map((x) => `<rect x="${x - 5}" y="117" width="10" height="13" rx="4" fill="${ghost ? K.halo('#8ff8ff', 0.9) : K.glassFill()}" stroke="${K.metal(K.gold)}" stroke-width="1.4"/>`).join('');
  b += `<path d="M86 110H154" stroke="${K.metal(K.gold)}" stroke-width="2.4"/><path d="M90 138H152" stroke="${K.metal(K.gold)}" stroke-width="1.6"/>`;
  b += K.line('M160 145L420 140', K.L.key, 1.1, 0.45);
  b += gunports(K, [176, 212, 248, 284, 320, 356, 392], 166, K.night);
  b += gunports(K, [194, 230, 266, 302, 338, 374], 190, K.night);
  b += K.hawse(true);
  if (ghost) b += K.bio(110, 480, 220, '#5ff2e6');
  return K.done(b);
}

// ---------- the speed line (danforth anchor) ----------
function speedboat(K) {
  const { has } = K;
  const c = K.white;
  const HULL = 'M176 176L404 170Q446 168 474 158Q462 200 410 220L214 222Q184 210 176 176Z';
  let b = '';
  // flagstaff at the stern for the pennant
  b += K.mast(188, 112, 176, 3.4);
  b += K.pennant(189.7, 112);
  b += K.cap(188, 112);
  if (has(2)) {
    b += `<path d="M352 146Q350 110 344 78" stroke="${tone(K.steel, -0.3)}" stroke-width="1.6" fill="none"/>`;
    b += `<path d="M345 82L362 86L346 92Z" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.4)}" stroke-width=".6"/>`;
  }
  // seats and windscreen
  b += `<rect x="236" y="158" width="20" height="14" rx="5" fill="${K.paint(K.lit('#d8cdb8'))}" stroke="${tone(K.lit('#d8cdb8'), -0.4)}" stroke-width=".9"/><rect x="262" y="158" width="20" height="14" rx="5" fill="${K.paint(K.lit('#d8cdb8'))}" stroke="${tone(K.lit('#d8cdb8'), -0.4)}" stroke-width=".9"/>`;
  b += `<path d="M292 172L304 148Q308 142 316 142L344 142L376 172Z" fill="${K.tintedFill()}" stroke="${K.metal(K.steel)}" stroke-width="2.2" opacity=".92"/>`;
  b += `<path d="M308 148L318 147" stroke="#fff" stroke-width="1.4" opacity=".7"/>`;
  if (has(3)) b += K.light(184, 170, '#f7f7ef', 2.2) + K.light(462, 162, '#5ef08c', 2.2);
  const inner = K.band([[160, 200], [490, 190], [490, 240], [160, 240]], K.goal) + K.band([[160, 197], [490, 187], [490, 190], [160, 200]], K.lit('#1e2a38'), { metal: false }) +
    (has(1) ? K.band([[330, 196], [360, 172], [376, 172], [346, 196]], K.goal) + K.band([[356, 196], [386, 172], [394, 172], [364, 196]], K.goal) : '');
  b += K.hull(HULL, c, { y0: 160, y1: 226, sheen: [176, 200], glint: 420, inner });
  b += K.line('M180 180L470 164', K.L.key, 1.3, 0.6);
  b += `<path d="M178 175L404 169Q446 167 472 157" stroke="${K.metal(K.steel)}" stroke-width="2" fill="none"/>`;
  b += K.hawse();
  return K.done(b);
}

function trimaran(K) {
  const { has } = K;
  const c = K.white;
  const carbon = K.lit('#2a2f38');
  const HULL = 'M150 178L420 172Q456 170 482 162Q470 196 430 210L190 212Q160 204 150 178Z';
  const FLOAT = 'M196 166L440 162Q462 161 478 156Q470 178 446 184L226 184Q206 180 196 166Z';
  let b = '';
  // the outrigger float behind, with its crossbeams
  b += K.hull(FLOAT, K.lit('#dfe5ea'), { y0: 154, y1: 188, sheen: [164, 180], glint: 0 });
  b += K.bar(230, 168, 236, 182, 4, carbon) + K.bar(420, 164, 424, 178, 4, carbon);
  // wing sail and jib
  b += K.rope('M306 30L478 162');
  b += K.sail('M312 44L470 162L328 164Z', K.lit('#eef3f6'));
  b += `<path d="M298 28Q314 22 318 40L334 166L284 166Z" fill="${K.metal(has(8) ? K.gold : carbon, 'x')}" stroke="${tone(carbon, -0.4)}" stroke-width="1"/>`;
  b += [60, 90, 120, 150].map((y) => `<path d="M${291 - (y - 28) * 0.05} ${y}L${318 + (y - 28) * 0.12} ${y}" stroke="${K.L.key}" stroke-width=".8" opacity=".35"/>`).join('');
  b += `<path d="M300 100L324 100L328 128L296 128Z" fill="${K.metal(K.goal)}" opacity=".95"/>`;
  b += K.pennant(318, 28);
  if (has(3)) b += K.light(156, 176, '#f7f7ef', 2.2) + K.light(474, 166, '#5ef08c', 2.2);
  // cockpit
  b += `<path d="M220 176L232 164H268L276 176Z" fill="${K.tintedFill()}" stroke="${K.metal(K.steel)}" stroke-width="1.6"/>`;
  if (has(5)) {
    b += `<path d="M250 208V236M420 204V236" stroke="${tone(carbon, -0.3)}" stroke-width="5"/><path d="M250 208V236M420 204V236" stroke="${K.metal(carbon, 'x')}" stroke-width="3.4"/>`;
    b += `<path d="M226 236H276M396 236H446" stroke="${K.metal(carbon)}" stroke-width="4"/>`;
  }
  const inner = K.band([[140, 196], [490, 180], [490, 240], [140, 240]], K.goal) + K.band([[140, 193], [490, 177], [490, 180], [140, 196]], K.lit('#1e2a38'), { metal: false }) +
    K.band([[330, 194], [360, 174], [376, 174], [346, 194]], K.goal) + K.band([[356, 194], [386, 174], [394, 174], [364, 194]], K.goal);
  b += K.hull(HULL, c, { y0: 162, y1: 214, sheen: [176, 198], glint: 430, inner });
  b += K.line('M152 182L480 166', K.L.key, 1.3, 0.6);
  b += K.hawse();
  return K.done(b);
}

function superyacht(K) {
  const { has } = K;
  const c = K.white;
  const gold8 = has(8);
  const trim = gold8 ? K.gold : K.steel;
  const HULL = 'M80 182L440 170Q488 168 514 154Q500 200 446 224L124 226Q88 214 80 182Z';
  let b = '';
  if (gold8) b += `<path d="M10 214Q50 210 90 212" stroke="#8ff8ff" stroke-width="10" opacity=".22" fill="none" class="lamp-glow"/><path d="M14 214Q50 211 90 212" stroke="#c8fdff" stroke-width="2" opacity=".8" fill="none"/>`;
  // radar arch and its mast
  b += K.mast(332, 50, 106, 3.6);
  b += `<path d="M298 108Q304 78 326 76H356Q366 78 368 108" stroke="${tone(trim, -0.5)}" stroke-width="9" fill="none"/><path d="M298 108Q304 78 326 76H356Q366 78 368 108" stroke="${K.metal(trim)}" stroke-width="7" fill="none"/>`;
  b += `<rect x="316" y="70" width="34" height="4" rx="2" fill="${K.metal(K.steel)}"/><circle cx="342" cy="66" r="4.6" fill="${K.paint(K.white)}" stroke="${tone(K.white, -0.4)}" stroke-width=".8"/>`;
  b += K.pennant(333.8, 50);
  b += K.cap(332, 50, gold8);
  if (has(3)) b += K.light(90, 176, '#f7f7ef', 2.2) + K.light(500, 160, '#5ef08c', 2.4);
  // three tiered decks, each set back from the one below, with dark glass bands
  b += K.shape('M120 174V152Q120 146 128 146H420L452 170Z', c);
  b += K.windows(140, 152, 280, 10, { tinted: true });
  b += K.shape('M164 148V128Q164 122 172 122H392L420 146Z', c);
  b += K.windows(180, 128, 214, 9, { tinted: true });
  b += K.shape('M222 124V108Q222 102 230 102H360L384 122Z', c);
  b += K.windows(236, 107, 130, 8, { tinted: true });
  if (gold8) b += `<path d="M120 146.6H420M164 122.6H392M222 102.6H360" stroke="${K.metal(K.gold)}" stroke-width="2.2"/>`;
  b += K.rail(84, 182, 150, 179, { n: 5, h: 8, c: trim });
  const inner = K.band([[70, 206], [520, 190], [520, 240], [70, 240]], K.lit('#1d2c44'), { metal: false }) +
    K.band([[70, 200], [520, 184], [520, 190], [70, 206]], K.goal) +
    (gold8 ? K.band([[70, 186], [520, 170], [520, 173], [70, 189]], K.gold) : '');
  b += K.hull(HULL, c, { y0: 160, y1: 228, sheen: [178, 204], glint: 460, inner });
  b += K.line('M82 186L512 158', K.L.key, 1.3, 0.6);
  b += [150, 176, 202, 228].map((x) => K.port(x, 192 - (x - 150) / 40, 3, { brass: gold8 })).join('');
  if (has(7)) b += K.bio(110, 480, 224, '#6fe6ff') + [140, 220, 300, 380, 450].map((x) => K.light(x, 222 - (x - 140) / 50, '#8ff8ff', 1.8)).join('');
  b += K.hawse(gold8);
  return K.done(b);
}

// ---------- the steam line (plough anchor) ----------
const smoke = (K, x, y) => [0, 1, 2].map((i) => `<circle class="smoke" cx="${x}" cy="${y}" r="${7 + i * 2}" fill="${K.lit('#e6e8ea')}" opacity=".75" style="animation-delay:${-i * 1.2}s"/>`).join('');
const bell = (K, x, y) => `<path d="M${x} ${y - 9}V${y - 6}" stroke="${K.brass}" stroke-width="1.4"/><path d="M${x - 5} ${y + 2}Q${x - 5} ${y - 7} ${x} ${y - 7}Q${x + 5} ${y - 7} ${x + 5} ${y + 2}Z" fill="${K.metal(K.brass)}" stroke="${tone(K.brass, -0.5)}" stroke-width=".8"/>`;
const tyres = (K, xs, y) => xs.map((x) => `<circle cx="${x}" cy="${y}" r="6.4" fill="none" stroke="${K.lit('#1a1c20')}" stroke-width="4"/><path d="M${x - 3} ${y - 4.6}a6 6 0 0 1 6 0" stroke="${K.L.key}" stroke-width="1" opacity=".35" fill="none"/>`).join('');

function tug(K) {
  const { has } = K;
  const c = K.lit('#2d3138');
  const buff = K.lit('#d9b46a');
  const HULL = 'M176 168L390 164Q430 160 456 146Q454 198 410 224L210 224Q178 212 176 168Z';
  let b = '';
  b += K.mast(344, 66, 112, 3.8);
  b += K.bar(334, 82, 354, 82, 2);
  b += K.pennant(345.9, 66);
  b += K.cap(344, 66, has(1));
  b += K.funnel(262, 90, 142, 32, buff, { rake: 4, band: has(2) ? K.goal : undefined });
  if (has(1)) b += `<path d="M286 92V82" stroke="${K.metal(K.brass)}" stroke-width="4"/><circle cx="286" cy="80" r="2.6" fill="${K.metal(K.brass)}"/>`;
  b += K.house(220, 140, 160, 26, K.white, { rx: 4 });
  b += K.house(300, 112, 74, 30, K.white, { rx: 5 });
  b += K.panes(306, 119, 62, 11, 3);
  b += `<rect x="294" y="107" width="86" height="8" rx="4" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width="1"/>`;
  b += [236, 258, 340, 362].map((x) => K.port(x, 153, 3.6, { brass: has(1) })).join('');
  if (has(1)) b += bell(K, 388, 132);
  if (has(3)) b += K.lantern(226, 132) + K.lantern(374, 100);
  const inner = K.band([[160, 200], [470, 194], [470, 240], [160, 240]], K.lit('#b23a2e')) + K.band([[160, 170], [470, 150], [470, 157], [160, 177]], K.goal);
  b += K.hull(HULL, c, { inner, glint: 412 });
  b += K.line('M178 172L454 151', K.L.key, 1.2, 0.5);
  b += `<path d="M446 150Q462 170 452 196" stroke="${K.lit('#1a1c20')}" stroke-width="9" fill="none"/>`;
  b += tyres(K, [214, 254, 294, 334, 374], 178);
  b += K.hawse(has(1));
  return K.done(b);
}

function paddleSteamer(K) {
  const { has } = K;
  const c = K.lit('#2d3138');
  const white = K.white;
  const red = K.lit('#b23a2e');
  const HULL = 'M90 178L470 170Q492 168 506 160Q494 200 452 222L130 222Q98 210 90 178Z';
  let b = '';
  // twin tall stacks with crowns, smoke
  const stack = (x) => K.funnel(x, 34, 130, 14, c, { band: K.goal, cap: K.gold }) + `<path d="M${x - 3} 34H${x + 17}" stroke="${K.metal(K.gold)}" stroke-width="3"/>`;
  if (has(5)) b += smoke(K, 297, 28) + smoke(K, 325, 28);
  b += stack(290) + stack(318);
  if (has(1)) b += `<path d="M311 60H318" stroke="${K.metal(K.brass)}" stroke-width="3"/>`;
  b += K.mast(400, 56, 108, 3.6);
  b += K.pennant(401.8, 56);
  b += K.cap(400, 56, true);
  // decks
  b += K.house(116, 150, 344, 26, white, { rx: 4 });
  b += K.house(160, 128, 258, 24, white, { rx: 4 });
  b += K.house(364, 106, 50, 24, white, { rx: 4 });
  b += K.panes(370, 112, 38, 9, 2);
  b += K.panes(124, 156, 328, 9, 14);
  b += K.panes(168, 134, 242, 8, 11);
  b += `<rect x="110" y="146" width="356" height="6" rx="3" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  b += K.rail(160, 128, 418, 128, { n: 18, h: 7 });
  if (has(1)) b += bell(K, 426, 104);
  if (has(3)) b += K.lantern(120, 140) + K.lantern(454, 140);
  b += K.hull(HULL, c, { inner: K.band([[80, 202], [520, 194], [520, 240], [80, 240]], red), glint: 450 });
  b += K.line('M92 182L504 163', K.L.key, 1.2, 0.5);
  // the paddle box over the hull side
  let spokes = '';
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 9;
    spokes += `M240 186L${(240 + 34 * Math.cos(a)).toFixed(1)} ${(186 + 34 * Math.sin(a)).toFixed(1)}`;
  }
  b += `<path d="M196 190A44 44 0 0 1 284 190Z" fill="${K.metal(red)}" stroke="${tone(red, -0.5)}" stroke-width="1.4"/>`;
  b += `<path d="${spokes}" stroke="${K.metal(K.gold)}" stroke-width="2.4"/><path d="M202 190A38 38 0 0 1 278 190" stroke="${K.metal(K.gold)}" stroke-width="2.4" fill="none"/>`;
  b += `<path d="M194 190H286" stroke="${K.metal(K.gold)}" stroke-width="3"/>`;
  b += K.hawse(true);
  return K.done(b);
}

function icebreaker(K) {
  const { has } = K;
  const red = K.lit('#c23b2f');
  const white = K.white;
  const HULL = 'M80 170L380 160Q440 156 472 128Q506 170 472 214L452 228L120 228Q86 212 80 170Z';
  let b = '';
  if (has(7)) b += K.beam(424, 92, 14, 260, '#bfe9ff') + K.beam(424, 92, 34, 220, '#bfe9ff');
  if (has(5)) b += smoke(K, 214, 84);
  b += K.funnel(196, 88, 140, 40, red, { rake: 6, band: K.goal, cap: K.dark });
  if (has(8)) b += K.star(214, 116, 7);
  if (has(1)) b += `<path d="M236 92V80" stroke="${K.metal(K.brass)}" stroke-width="4"/>`;
  b += K.mast(368, 26, 82, 4.4);
  b += K.bar(352, 44, 384, 44, 2.2);
  b += `<rect x="353" y="56" width="30" height="4" rx="2" fill="${K.metal(K.steel)}"/>`;
  b += K.pennant(370.2, 26, has(8) ? { flag: K.lin('aurora', [[0, '#7dffb2'], [0.5, '#5fd2ff'], [1, '#b07dff']], 'x') } : {});
  b += K.cap(368, 26, has(1));
  // crane aft
  b += crane(K, 140, 168, 104, 120);
  // superstructure
  b += K.house(250, 130, 180, 36, white, { rx: 4 });
  b += K.house(272, 104, 148, 28, white, { rx: 4 });
  b += K.shape('M290 106V86Q290 80 296 80H418L436 92V106Z', white);
  b += `<path d="M282 86H444" stroke="${K.metal(white)}" stroke-width="4"/>`;
  b += K.panes(298, 87, 126, 10, 7);
  b += K.panes(280, 111, 132, 8, 7);
  b += [264, 290, 316, 342, 368, 394, 418].map((x) => K.port(x, 148, 3.4, { brass: has(1) })).join('');
  b += `<rect x="266" y="100" width="158" height="6" rx="3" fill="${K.metal(K.goal)}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  if (has(1)) b += bell(K, 444, 116);
  if (has(3)) b += K.lantern(252, 122) + K.lantern(160, 160);
  if (has(7)) b += K.lamp(424, 92, 1);
  b += K.rail(90, 170, 240, 166, { n: 8, h: 8 });
  const inner = K.band([[70, 196], [520, 186], [520, 204], [70, 214]], K.lit('#eef2f4')) +
    K.band([[70, 174], [500, 150], [500, 157], [70, 181]], K.goal) +
    (has(8) ? K.band([[420, 240], [430, 150], [520, 120], [520, 240]], K.gold) : '');
  b += K.hull(HULL, red, { inner, glint: 470 });
  b += K.line('M82 174L470 134', K.L.key, 1.2, 0.5);
  b += `<text x="120" y="194" font-family="ui-sans-serif, system-ui, sans-serif" font-weight="800" font-size="11" letter-spacing="2" fill="${K.lit('#f4f6f8')}" opacity=".85">ANCHOR</text>`;
  b += K.hawse(has(1));
  return K.done(b);
}

// ---------- the yard: which drawing each path uses at each class ----------
const CLASSES = {
  classic: [null, brigantine, clipper],
  navy: [patrolBoat, destroyer, battleship],
  mushroom: [trawler, researchVessel, mothership],
  grapnel: [pirateSloop, raider, galleon],
  danforth: [speedboat, trimaran, superyacht],
  plough: [tug, paddleSteamer, icebreaker],
};

/** the goal's ship. style is the goal's anchor style, tier 0-8, flourish 0-2 */
export function ship(color, { style = 'classic', tier = 0, ...opts } = {}) {
  const draw = (CLASSES[style] ?? CLASSES.classic)[classAt(tier)];
  if (!draw) return sloop(color, { ...opts, tier });
  return draw(kit(color, { ...opts, tier }));
}

/** a small picture of a ship, for the Shipyard (no sea, no rocking) */
export function shipSvg(color, { style = 'classic', tier = 0, flourish = 0, ball = true, tod = 'day', uid = 'yard', width, height } = {}) {
  const size = width ? ` width="${width}" height="${height ?? Math.round(width / 2)}"` : '';
  return `<svg viewBox="50 -20 520 260"${size} aria-hidden="true">${ship(color, { style, tier, flourish, ball, tod, uid })}</svg>`;
}
