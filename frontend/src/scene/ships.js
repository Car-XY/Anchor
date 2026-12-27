// every goal's ship, drawn by the anchor's path and the tier it has earned (see
// lib/progression.js and docs/progression-plan.md). each path has three ship classes: the
// starter, a rehaul at 1,000 m and the flagship at 4,000 m. every class has its own hull, drawn
// from the side view of the real vessel it's named after. they all share one stage: the waterline
// at y 214, the bow to the right and the hawse pipe at x 428 (its height is in CLASSES, and
// scene.js hangs the chain from it). each marks its hull outline data-part="hull". the goal itself flies
// no flag: the streak shows in the chain (chainArt) and the masthead is kept for mastery (K.award)
import { anchorParts, tone } from '../anchors/anchors.js';
import { classAt, lineOf } from '../lib/progression.js';
import { finishArt, mastheadArt, wakeArt } from './mastery.js';

const AX = 428;
const WL = 214; // the waterline

// light on the boat by time of day. key is the colour the shiny edges catch,
// tint and amt pull every surface toward the sky (night sinks it into blue shadow)
const LIGHT = {
  dawn: { key: '#ffe6d2', tint: '#ffb88f', amt: 0.1 },
  day: { key: '#ffffff', tint: '#ffffff', amt: 0 },
  dusk: { key: '#ffd0aa', tint: '#f08a63', amt: 0.14 },
  night: { key: '#bcd0f4', tint: '#0b1c3a', amt: 0.46 },
};
const STORM_LIGHT = { key: '#e4edf5', tint: '#5d6f80', amt: 0.24 };
// mix a colour toward another. hex is mixed here, anything else (like var(--accent)) via color-mix
function tint(c, to, t) {
  if (!t) return c;
  if (!/^#[0-9a-f]{6}$/i.test(String(c))) return `color-mix(in oklab, ${c}, ${to} ${Math.round(t * 100)}%)`;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [rgb(c), rgb(to)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

let vessels = 0; // the ship is redrawn when the light changes, and gradient ids have to stay unique

// ---------- the shipwright's kit: shared pieces for every other ship class ----------
// hulls come from K.side (a deck curve plus the outline below it), rigs from K.stack, K.squares and
// K.canvas, and steel upperworks from K.block, K.deckEdge and K.glazing
const DIRS = { y: 'x1="0" y1="0" x2="0" y2="1"', x: 'x1="0" y1="0" x2="1" y2="0"', d: 'x1="0" y1=".2" x2="1" y2="0"' };

function kit(color, { tod = 'day', sea = 'calm', uid = 'sc', tier = 0, hawseY = 174, wear = {} } = {}) {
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

  const K = { L, lit, hi, night, dusk, tier, wear, has: (t) => tier >= t, stops, def, lin, rad };
  K.goal = lit(color);
  K.steel = lit('#b4c1ce');
  K.brass = lit('#d8a849');
  K.gold = lit('#e9bf55');
  K.cloth = lit('#fffaf0');
  K.cream = lit('#f6eedf');
  K.white = lit('#f3f5f7');
  K.lettering = lit(wear.finish === 2 ? '#3a4152' : '#f4f6f8'); // white can't be read on mother-of-pearl
  K.dark = lit('#25292f');
  K.wood = lit('#96693f');
  K.rigging = night ? '#7f8c9b' : lit('#3a3f46'); // dark rope would vanish against a night sky
  // polished metal: bright edge, body colour, dark core, a little bounced light on the far edge
  K.metal = (c, dir = 'y') => lin(`m${dir}${c}`, [[0, hi(c, 0.55)], [0.2, hi(c, 0.2)], [0.5, c], [0.82, tone(c, -0.34)], [1, tone(c, -0.12)]], dir);
  // painted panels: softer than metal
  K.paint = (c, dir = 'y') => lin(`p${dir}${c}`, [[0, hi(c, 0.42)], [0.28, c], [1, tone(c, -0.2)]], dir);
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

  K.port = (x, y, r, { brass = false } = {}) =>
    (night ? `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${K.halo('#ffd27a', 0.5)}"/>` : '') +
    `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${K.rim(brass)}" stroke="${tone(brass ? K.brass : K.steel, -0.6)}" stroke-width=".8"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${K.glassFill()}"/>` +
    `<circle cx="${(x - r * 0.38).toFixed(1)}" cy="${(y - r * 0.4).toFixed(1)}" r="${(r * 0.3).toFixed(1)}" fill="#fff" opacity=".85"/>`;
  K.hawse = (brass) => `<circle cx="${AX}" cy="${hawseY}" r="4.6" fill="${K.rim(brass)}" stroke="${tone(K.steel, -0.7)}" stroke-width=".8"/><circle cx="${AX}" cy="${hawseY + 0.4}" r="2.7" fill="#071019"/>`;
  K.cap = (x, y, brass) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${K.rim(brass)}" stroke="${tone(K.steel, -0.65)}" stroke-width=".8"/>`;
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
  // ---- hulls ----
  // a smooth curve through [x, y] points, as a function of x: the sheer (deck edge) of a hull
  K.curve = (pts) => {
    const m = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    });
    const f = (x) => {
      let i = 0;
      while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const h = x1 - x0;
      const t = Math.max(0, Math.min(1, (x - x0) / h));
      const u = 1 - t;
      return +(y0 * (1 + 2 * t) * u * u + m[i] * h * t * u * u + y1 * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u).toFixed(1);
    };
    f.x0 = pts[0][0];
    f.x1 = pts[pts.length - 1][0];
    return f;
  };
  // points along a sheer from x1 to x2, dropped by off: stripes, rails and planking all follow the
  // deck edge this way, so nothing on a hull runs at its own angle
  const along = (s, off, x1, x2, n = 14) => {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      out.push(`${x.toFixed(1)} ${(s(x) + off).toFixed(1)}`);
    }
    return out;
  };
  K.follow = (s, off = 0, x1 = s.x0, x2 = s.x1) => `M${along(s, off, x1, x2).join('L')}`;
  K.strake = (s, off, h, c, { x1 = s.x0 - 4, x2 = s.x1 + 6, op = 1 } = {}) =>
    `<path d="M${along(s, off, x1, x2).join('L')}L${along(s, off + h, x2, x1).join('L')}Z" fill="${c}" opacity="${op}"/><path d="${K.follow(s, off + 0.7, x1, x2)}" stroke="${L.key}" stroke-width=".8" opacity=".4" fill="none"/>`;
  // a hull seen from the side: the sheer from stern to bow, then `run`, the path from the stemhead
  // down the bow, along the keel and up the stern. the topsides are painted in c, a thin boot top
  // sits on the waterline and the bottom paint is below it
  K.side = (s, run, c, { under = lit('#8f3b30'), boot = lit('#e9ecee'), inner = '', y0 = 160, gloss = 0.26 } = {}) => {
    const d = `${K.follow(s)}${run}Z`;
    const cp = def(`clip${d}`, (g) => `<clipPath id="${g}"><path d="${d}"/></clipPath>`);
    const side = lin(`side${c}${y0}`, [[0, hi(c, 0.24)], [0.35, c], [0.8, tone(c, -0.2)], [1, tone(c, -0.3)]], `x1="0" y1="${y0}" x2="0" y2="${WL}"`, 'gradientUnits="userSpaceOnUse"');
    const round = lin(`round${s.x0}${s.x1}`, [[0, '#04101c', 0.4], [0.14, '#04101c', 0], [0.72, '#04101c', 0], [0.88, L.key, 0.13], [1, '#04101c', 0.16]], `x1="${s.x0}" y1="0" x2="${s.x1}" y2="0"`, 'gradientUnits="userSpaceOnUse"');
    return `<path data-part="hull" d="${d}" fill="${side}" stroke="${tone(c, -0.6)}" stroke-width="2.2" paint-order="stroke"/>
      <g clip-path="${cp}">
        ${finishArt(K, s, wear.finish)}${inner}
        <path d="M0 ${WL - 3.4}H600V${WL}H0Z" fill="${boot}"/>
        <path d="M0 ${WL}H600V270H0Z" fill="${under}"/>
        <path d="M0 ${WL}H600V${WL + 5}H0Z" fill="${tone(under, -0.25)}" opacity=".6"/>
        <path d="M${along(s, 5, s.x0, s.x1).join('L')}L${along(s, 10, s.x1, s.x0).join('L')}Z" fill="${L.key}" opacity="${gloss * 0.5}"/>
        <rect x="0" y="60" width="600" height="210" fill="${round}"/>
      </g>
      <path d="${K.follow(s, 0.9)}" stroke="${L.key}" stroke-width="1" opacity=".5" fill="none"/>`;
  };
  // planking or plate seams that follow the sheer
  K.seams = (s, offs, c, op = 0.55) => offs.map((o) => `<path d="${K.follow(s, o)}" stroke="${tone(c, -0.45)}" stroke-width=".7" opacity="${op}" fill="none"/>`).join('');
  K.railing = (s, x1, x2, { step = 14, h = 8, c, mid = true } = {}) => {
    const col = c ?? (tier >= 1 ? K.brass : K.steel);
    let posts = '';
    const n = Math.max(1, Math.round((x2 - x1) / step));
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      posts += `M${x.toFixed(1)} ${s(x).toFixed(1)}v${-h}`;
    }
    return `<path d="${posts}" stroke="${col}" stroke-width="1" fill="none"/><path d="${K.follow(s, -h, x1, x2)}" stroke="${hi(col, 0.15)}" stroke-width="1.2" fill="none"/>` +
      (mid ? `<path d="${K.follow(s, -h / 2, x1, x2)}" stroke="${col}" stroke-width=".7" opacity=".8" fill="none"/>` : '');
  };
  K.flat = (y, x0 = 0, x1 = 600) => Object.assign(() => y, { x0, x1 });

  // ---- spars and rigging ----
  // a round spar that tapers: thick at the first end, thin at the other
  K.spar = (x1, y1, x2, y2, w1, w2 = w1, c = K.wood) => {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const p = (x, y, w, k) => `${(x + nx * w * k).toFixed(1)} ${(y + ny * w * k).toFixed(1)}`;
    const lightSide = ny > 0.5 || nx > 0.5 ? -1 : 1;
    return `<path d="M${p(x1, y1, w1 / 2, 1)}L${p(x2, y2, w2 / 2, 1)}L${p(x2, y2, w2 / 2, -1)}L${p(x1, y1, w1 / 2, -1)}Z" fill="${c}" stroke="${tone(c, -0.55)}" stroke-width=".8"/>` +
      `<path d="M${p(x1, y1, w1 * 0.22, lightSide)}L${p(x2, y2, w2 * 0.22, lightSide)}" stroke="${hi(c, 0.6)}" stroke-width="${(Math.max(w1, w2) * 0.24).toFixed(1)}" opacity=".75"/>`;
  };
  K.line2 = (d, w = 0.8, op = 0.8, c = K.rigging) => `<path d="${d}" stroke="${c}" stroke-width="${w}" opacity="${op}" fill="none"/>`;
  // shrouds with ratlines, from a point on the mast down to the ship's side
  K.shrouds = (x, yTop, yDeck, aft = 20, fore = 6, n = 5) => {
    let d = '';
    for (let i = 0; i < n; i++) d += `M${x} ${yTop}L${(x - aft + ((aft + fore) * i) / (n - 1)).toFixed(1)} ${yDeck}`;
    let r = '';
    const rows = Math.floor((yDeck - yTop) / 6);
    for (let i = 2; i < rows; i++) {
      const t = i / rows;
      const y = (yTop + (yDeck - yTop) * t).toFixed(1);
      r += `M${(x - aft * t).toFixed(1)} ${y}L${(x + fore * t).toFixed(1)} ${y}`;
    }
    return K.line2(d, 0.8, 0.75) + K.line2(r, 0.5, 0.5);
  };
  // fore-and-aft canvas: d is the outline, seams are the cloths sewn along it
  K.canvas = (d, c = K.cloth, { edge, seams = '' } = {}) =>
    `<path d="${d}" fill="${lin(`cv${c}`, [[0, tone(c, -0.13)], [0.45, c], [0.8, hi(c, 0.25)], [1, tone(c, -0.05)]], 'd')}" stroke="${edge ?? tone(c, -0.36)}" stroke-width="${edge ? 1.5 : 0.9}"/>` +
    (seams ? `<path d="${seams}" stroke="${tone(c, -0.25)}" stroke-width=".6" opacity=".7" fill="none"/>` : '');
  // one mast of square sails. ys are the yards from the top down, ending with the foot of the
  // lowest sail; the canvas widens evenly from hw0 at the top to hw1 at the foot, the way each
  // sail is cut to the yard below it
  K.squares = (cx, ys, hw0, hw1, { c = K.cloth, edge, spar = K.wood, op = 1 } = {}) => {
    const top = ys[0];
    const foot = ys[ys.length - 1];
    const hw = (y) => hw0 + ((hw1 - hw0) * (y - top)) / (foot - top);
    const fill = lin(`sq${c}`, [[0, tone(c, -0.2)], [0.3, tone(c, -0.03)], [0.68, hi(c, 0.3)], [1, tone(c, -0.1)]], 'x');
    const belly = lin('belly', [[0, '#04101c', 0.16], [0.3, '#04101c', 0], [0.75, '#04101c', 0], [1, '#04101c', 0.14]], 'y');
    let out = '';
    for (let i = ys.length - 2; i >= 0; i--) {
      const y0 = ys[i] + 1.4;
      const last = i === ys.length - 2;
      const y1 = ys[i + 1] - (last ? 0 : 1.6);
      const a = hw(ys[i]) - 1.5;
      const b = hw(ys[i + 1]) - (last ? 0 : 1);
      const x0 = cx(ys[i]);
      const x1 = cx(ys[i + 1]);
      const h = y1 - y0;
      const d = `M${(x0 - a).toFixed(1)} ${y0}L${(x0 + a).toFixed(1)} ${y0}Q${(x1 + b + 1.6).toFixed(1)} ${(y0 + h * 0.55).toFixed(1)} ${(x1 + b).toFixed(1)} ${y1}Q${x1.toFixed(1)} ${(y1 - h * (last ? 0.24 : 0.16)).toFixed(1)} ${(x1 - b).toFixed(1)} ${y1}Q${(x1 - b - 1.6).toFixed(1)} ${(y0 + h * 0.55).toFixed(1)} ${(x0 - a).toFixed(1)} ${y0}Z`;
      let cloths = '';
      const n = Math.max(3, Math.round(a / 6));
      for (let k = 1; k < n; k++) {
        const t = (k / n) * 2 - 1;
        cloths += `M${(x0 + a * t).toFixed(1)} ${y0 + 1}L${(x1 + b * t).toFixed(1)} ${(y1 - h * 0.13).toFixed(1)}`;
      }
      out += `<g opacity="${op}"><path d="${d}" fill="${fill}" stroke="${edge ?? tone(c, -0.36)}" stroke-width="${edge ? 1.4 : 0.8}"/><path d="${d}" fill="${belly}"/><path d="${cloths}" stroke="${tone(c, -0.22)}" stroke-width=".5" opacity=".6"/></g>`;
      out += K.spar(x0 - a - 4, ys[i], x0 + a + 4, ys[i], 2.4, 2.4, spar);
    }
    return out;
  };
  // a lower mast, its top (the platform) and the thinner topmast above. returns the centre line too
  K.stack = (x, deckY, topY, { rake = 0, w = 6, c = K.wood, joint } = {}) => {
    const cx = (y) => x - (rake * (deckY - y)) / (deckY - topY);
    const j = joint ?? deckY - (deckY - topY) * 0.45;
    const g = K.spar(cx(j + 1), j + 1, cx(topY), topY, w * 0.62, w * 0.36, c) + K.spar(x, deckY, cx(j - 4), j - 4, w, w * 0.85, c) +
      `<path d="M${(cx(j) - w * 1.5).toFixed(1)} ${j - 2}H${(cx(j) + w * 1.5).toFixed(1)}L${(cx(j) + w * 0.9).toFixed(1)} ${j + 2.4}H${(cx(j) - w * 0.9).toFixed(1)}Z" fill="${c}" stroke="${tone(c, -0.55)}" stroke-width=".8"/>`;
    return { cx, g, joint: j };
  };

  // ---- steel superstructure ----
  // a plated block with crisp corners, a lit top edge and a shadow under the deck above
  K.block = (d, c, { w = 1 } = {}) => `<path d="${d}" fill="${lin(`bk${c}`, [[0, hi(c, 0.3)], [0.25, c], [1, tone(c, -0.16)]])}" stroke="${tone(c, -0.45)}" stroke-width="${w}"/>`;
  K.deckEdge = (x1, x2, y, c, h = 2.6) => `<rect x="${x1}" y="${y}" width="${x2 - x1}" height="${h}" fill="${c}" stroke="${tone(c, -0.45)}" stroke-width=".6"/><path d="M${x1 + 1} ${y + 0.7}H${x2 - 1}" stroke="${L.key}" stroke-width=".7" opacity=".55"/><path d="M${x1 + 2} ${y + h + 0.9}H${x2 - 2}" stroke="#04101c" stroke-width="1.4" opacity=".18"/>`;
  // a strip of wheelhouse or saloon glass with mullions
  K.glazing = (d, xs, y1, y2, { tinted = true, lean = 0 } = {}) =>
    (night ? `<path d="${d}" stroke="#ffd27a" stroke-width="6" opacity=".18" fill="none"/>` : '') +
    `<path d="${d}" fill="${tinted ? K.tintedFill() : K.glassFill()}" stroke="${tone(K.steel, -0.6)}" stroke-width=".7"/>` +
    (xs.length ? `<path d="${xs.map((x) => `M${x} ${y2}L${x + lean} ${y1}`).join('')}" stroke="${K.white}" stroke-width="1.1" opacity=".85"/>` : '');
  // small scuttles, for hulls and deckhouses on bigger ships
  K.scuttles = (xs, y, r = 1.8, { brass = false } = {}) => xs.map((x) => {
    const yy = typeof y === 'function' ? y(x) : y;
    return (night ? `<circle cx="${x}" cy="${yy}" r="${r * 2.4}" fill="#ffd27a" opacity=".2"/>` : '') +
      `<circle cx="${x}" cy="${yy}" r="${r}" fill="${night ? '#ffdf96' : lit('#1d3347')}" stroke="${brass ? K.brass : hi(K.steel, 0.2)}" stroke-width="${brass ? 1.2 : 0.9}"/>`;
  }).join('');
  K.door = (x, y, h = 11, c = K.steel) => `<rect x="${x}" y="${y - h}" width="${(h * 0.48).toFixed(1)}" height="${h}" rx="1.2" fill="${tone(c, -0.12)}" stroke="${tone(c, -0.5)}" stroke-width=".7"/>`;
  // a lattice mast, narrowing upward
  K.lattice = (x, bot, top, wb, wt, c = K.steel) => {
    const hw = (y) => (wt + ((wb - wt) * (y - top)) / (bot - top)) / 2;
    let z = '';
    const n = Math.max(3, Math.round((bot - top) / 9));
    for (let i = 0; i < n; i++) {
      const y0 = bot - ((bot - top) * i) / n;
      const y1 = bot - ((bot - top) * (i + 1)) / n;
      z += `M${(x - hw(y0)).toFixed(1)} ${y0.toFixed(1)}L${(x + hw(y1)).toFixed(1)} ${y1.toFixed(1)}M${(x + hw(y0)).toFixed(1)} ${y0.toFixed(1)}L${(x - hw(y1)).toFixed(1)} ${y1.toFixed(1)}M${(x - hw(y1)).toFixed(1)} ${y1.toFixed(1)}L${(x + hw(y1)).toFixed(1)} ${y1.toFixed(1)}`;
    }
    const legs = `M${x - wb / 2} ${bot}L${x - wt / 2} ${top}M${x + wb / 2} ${bot}L${x + wt / 2} ${top}`;
    return `<path d="${z}" stroke="${tone(c, -0.3)}" stroke-width=".9" fill="none"/><path d="${legs}" stroke="${tone(c, -0.5)}" stroke-width="2.4"/><path d="${legs}" stroke="${hi(c, 0.15)}" stroke-width="1.3"/>`;
  };
  K.dome = (x, y, r) => `<path d="M${x - r * 0.6} ${y + r * 1.25}H${x + r * 0.6}L${x + r * 0.4} ${y + r * 0.6}H${x - r * 0.4}Z" fill="${K.steel}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${rad('dome', [[0, hi(K.white, 0.6)], [0.6, K.white], [1, tone(K.white, -0.25)]])}" stroke="${tone(K.white, -0.4)}" stroke-width=".7"/>`;
  // a navigation light in its housing: red to port, green to starboard, white ahead and astern
  K.nav = (x, y, c) => `<rect x="${x - 3}" y="${y - 3.2}" width="6" height="6.4" rx="1.4" fill="${K.dark}"/>${K.light(x, y, c, 2.1)}`;
  // a signal searchlight on its bracket, with the shutter bars across the glass
  K.signal = (x, y, dir = 1) =>
    `<path d="M${x} ${y + 9}V${y + 3}M${x - 4} ${y + 9}H${x + 4}" stroke="${tone(K.steel, -0.35)}" stroke-width="1.6"/>` +
    `<circle class="lamp-glow" cx="${x + dir * 4}" cy="${y}" r="${night ? 17 : 11}" fill="${K.halo('#ffe7a8', night ? 0.85 : 0.6)}"/>` +
    `<rect x="${x - 4}" y="${y - 4.4}" width="8" height="8.8" rx="2" fill="${tone(K.steel, -0.3)}" stroke="${tone(K.steel, -0.65)}" stroke-width=".8"/>` +
    `<ellipse cx="${x + dir * 4}" cy="${y}" rx="1.9" ry="4.4" fill="#fff4c8" stroke="${tone(K.steel, -0.6)}" stroke-width=".7"/><path d="M${x + dir * 4 - 1.6} ${y - 1.6}h3.2M${x + dir * 4 - 1.6} ${y + 1.4}h3.2" stroke="${tone(K.steel, -0.5)}" stroke-width=".6"/>`;
  // a ship's lantern carried on an iron bracket: `from` is where the bracket is bolted on
  K.hung = (x, y, from, opts) => `<path d="M${from[0]} ${from[1]}L${x} ${y + 5}" stroke="${tone(K.brass, -0.35)}" stroke-width="1.8" fill="none"/>${K.lantern(x, y, opts)}`;
  // a wake along the waterline
  K.foam = (x1, x2, op = 0.75) => `<path d="M${x1} ${WL + 2}Q${(x1 + x2) / 2} ${WL - 5} ${x2} ${WL - 1}Q${(x1 + x2) / 2} ${WL + 1} ${x1} ${WL + 2}Z" fill="#fff" opacity="${op}"/>`;
  // what mastery flies at the masthead, at (x, y)
  K.award = (x, y) => mastheadArt(K, x, y, wear.masthead);
  K.emblem = (x, y, s = 0.22, c = K.goal) => `<g transform="translate(${x} ${y}) scale(${s})">${anchorParts('classic', c, { shadow: false })}</g>`;
  K.done = (body) => `<defs>${defs.join('')}</defs><g stroke-linejoin="round" stroke-linecap="round">${body}</g>`;
  return K;
}

// ---------- the sailing line (classic anchor) ----------
const NAVY_BLUE = '#1f4a7a';
const span = (a, b, n) => Array.from({ length: n }, (_, i) => +(a + ((b - a) * i) / Math.max(1, n - 1)).toFixed(1));

// a little wooden cruising sloop: one mast, a big mainsail on a boom behind it and a jib on the
// forestay ahead of it. low coachroof, open cockpit, raked transom, long keel and a rudder
function sloop(K) {
  const { has } = K;
  const c = K.lit(NAVY_BLUE);
  const s = K.curve([[208, 183], [290, 189], [370, 187], [456, 175]]);
  const brass = has(1);
  const metal = brass ? K.brass : K.steel;
  const gold = has(8);
  let b = '';
  // standing rigging: backstay, forestay, shrouds over the spreaders
  b += K.line2('M351 12L214 184M355 26L452 176', 0.9);
  // jib, with the goal colour on its leech and foot like a furling jib's sun strip
  const jib = 'M357 34L448 172Q408 176 370 178Q371 104 357 34Z';
  b += K.canvas(jib, K.cloth, { seams: 'M362 72Q374 74 383 74M366 108Q388 112 408 112M369 142Q400 147 430 146' });
  b += `<path d="M370 178Q408 176 448 172L442 163Q404 169 377 170Q378 104 357 34Q371 104 370 178Z" fill="${K.goal}" opacity=".92"/>`;
  b += K.spar(352, 190, 352, 10, 5.4, 3, K.wood);
  b += K.line2('M352 12L346 187M352 12L358 187M352 66L343 90L341 188M352 66L361 90L363 188', 0.7, 0.7) + K.spar(342, 90, 362, 90, 1.8, 1.4, K.wood);
  // mainsail on its boom
  b += K.canvas('M349 18L349 164Q296 170 238 166Q262 88 336 19Q343 15 349 18Z', K.cloth, { seams: 'M349 48Q328 51 308 49M349 78Q314 82 284 78M349 108Q304 113 266 108M349 138Q294 144 250 138' });
  b += `<path d="M308 48.5l9 1.4M284 77.5l12 1.8M266 107.5l13 2M250 137.5l14 2.2" stroke="${tone(K.cloth, -0.4)}" stroke-width="1.6"/>`;
  b += gold ? K.star(316, 100, 12) : K.emblem(306, 88, 0.2);
  b += K.spar(349, 168, 232, 169, 4, 3, K.wood);
  b += K.line2('M250 170L262 186', 0.8);
  b += K.award(353, 9);
  b += K.cap(352, 9, brass);
  if (has(2)) b += K.bunting(355, 24, 450, 170, 4);
  if (has(3)) b += K.lantern(352, 0);
  // coachroof, hatch and cockpit coaming
  b += K.block('M286 190L290 176Q291 173 295 173H362Q368 173 372 178L380 188V192H286Z', K.cream);
  b += `<path d="M290 174.4H364" stroke="${K.wood}" stroke-width="2.4"/>`;
  b += [[302, 11], [321, 11], [340, 11]].map(([x, w]) => `<rect x="${x}" y="178.6" width="${w}" height="5" rx="2.5" fill="${K.tintedFill()}" stroke="${metal}" stroke-width="1.2"/>`).join('');
  b += `<path d="M226 186L232 179H284V192H226Z" fill="${K.wood}" stroke="${tone(K.wood, -0.5)}" stroke-width=".9"/><path d="M233 180.4H283" stroke="${K.L.key}" stroke-width=".8" opacity=".5"/>`;
  b += `<path d="M222 180L250 175" stroke="${tone(K.wood, -0.4)}" stroke-width="2.4"/><path d="M222 180L250 175" stroke="${K.wood}" stroke-width="1.4"/>`;
  b += `<rect x="268" y="175" width="5" height="5" rx="1" fill="${metal}" stroke="${tone(metal, -0.5)}" stroke-width=".7"/>`;
  // rudder, hung on the transom
  b += `<path d="M206 184L200 238H216L219 196Z" fill="${tone(K.wood, -0.2)}" stroke="${tone(K.wood, -0.55)}" stroke-width="1"/>`;
  b += K.railing(s, 392, 450, { step: 14, h: 9, c: metal }) + K.railing(s, 212, 232, { step: 10, h: 10, c: metal, mid: false });
  b += K.side(s, 'Q451 192 436 213Q424 226 396 230L352 244H236L217 238L213 206Z', c, { inner: K.seams(s, [9, 15, 21], c, 0.35) + K.strake(s, 2.6, 4.2, K.goal), y0: 172 });
  b += `<path d="${K.follow(s)}" stroke="${K.wood}" stroke-width="2.4" fill="none"/>`;
  if (has(3)) b += K.hung(213, 166, [213, 184]) + K.nav(434, 174, '#4fe08a');
  b += K.hawse(brass);
  return K.done(b);
}

// two masts: square sails on the foremast, a big fore-and-aft mainsail with a gaff behind it.
// bluff wooden hull with bulwarks, a raised quarterdeck, a counter stern and shrouds to the rail
function brigantine(K) {
  const { has } = K;
  const c = K.lit(NAVY_BLUE);
  const s = K.curve([[82, 169], [170, 180], [280, 185], [380, 181], [458, 168]]);
  let b = '';
  // bowsprit and headsails, longer once the jib-boom is fitted at tier 5
  const tip = has(5) ? [540, 132] : [506, 148];
  b += K.spar(440, 176, tip[0], tip[1], 5.4, 2.6);
  if (has(5)) b += K.line2(`M352 22L538 133M539 134Q500 180 459 196`, 0.8) + K.canvas('M365 36L531 134Q498 146 474 146Q430 94 365 36Z');
  b += K.line2('M352 44L504 149M352 72L468 166M505 150Q486 178 458 196', 0.8);
  b += K.canvas('M366 62L497 149Q464 158 440 158Q408 112 366 62Z', K.cloth, { seams: 'M400 96L446 156M436 121L468 153' });
  b += K.canvas('M366 92L462 164Q436 170 410 169Q392 130 366 92Z', K.cloth, { seams: 'M390 121L432 168' });
  // mainmast: gaff mainsail and topsail
  const main = K.stack(206, 184, 16, { rake: 7, w: 6.4 });
  b += K.line2('M199 18L352 74M199 18L84 170', 0.8);
  b += main.g;
  b += K.shrouds(201, 96, 182, 22, 8);
  b += K.canvas('M197 30L198 82L124 58Q158 44 197 30Z', K.cloth, { seams: 'M197 48L148 51M198 66L136 60' });
  b += K.canvas('M199 90L204 164Q138 170 74 160Q98 106 116 64Z', K.cloth, { seams: 'M200 108Q152 102 104 92M202 128Q148 126 92 118M203 147Q142 148 82 140' });
  b += K.spar(200, 88, 110, 60, 3.4, 2.4) + K.spar(204, 166, 66, 162, 3.8, 2.8);
  b += `<path d="M104 92l12 2M92 118l13 2M82 140l13 2" stroke="${tone(K.cloth, -0.4)}" stroke-width="1.5"/>`;
  // foremast: course, topsails and topgallant
  const fore = K.stack(346, 186, 14, { rake: 4, w: 6.8 });
  b += fore.g + K.shrouds(343, 98, 182, 26, 6);
  b += K.squares(fore.cx, [28, 52, 80, 112, 158], 20, 54);
  b += K.emblem(334, 114, 0.22);
  b += K.bunting(202, 20, 340, 18, 14);
  b += K.award(200, 14);
  b += K.cap(199, 14, true) + K.cap(342, 12, true);
  b += K.lantern(342, 4);
  // deckhouses, boat and wheel
  b += K.block('M108 178V164H164V184H108Z', K.cream) + `<path d="M104 163.6H168" stroke="${K.wood}" stroke-width="3"/>` + K.scuttles([120, 136, 152], 172, 2.6, { brass: true });
  b += K.block('M244 186V173H290V186Z', K.cream) + `<path d="M241 172.6H293" stroke="${K.wood}" stroke-width="2.6"/>` + K.scuttles([256, 267, 278], 179, 2.2, { brass: true });
  b += K.railing(s, 88, 180, { step: 11, h: 7, mid: false });
  b += K.side(s, 'Q457 186 452 194Q444 214 424 226L406 234H150Q128 226 116 212L96 192Q84 184 82 169Z', c, {
    inner: K.seams(s, [13, 19, 25, 31], c, 0.45) + K.strake(s, 7, 4.6, K.goal), y0: 160, under: K.lit('#9a5a38'),
  });
  b += `<path d="${K.follow(s)}" stroke="${K.wood}" stroke-width="2.6" fill="none"/>`;
  b += `<path d="M180 196h52M320 196h52" stroke="${tone(K.wood, -0.35)}" stroke-width="2.6"/>` + K.line2('M184 184V196M194 185V196M204 185V196M214 185V196M322 186V196M332 186V196M342 186V196M352 186V196', 1.4, 0.8);
  b += K.scuttles([126, 150], (x) => s(x) + 17, 2.4, { brass: true });
  b += K.hung(76, 152, [84, 170]);
  if (has(5)) b += figurehead(K, 458, 178);
  b += K.hawse(true);
  return K.done(b);
}

// a gilded scroll and carved figure tucked under the bowsprit, following the line of the stem
function figurehead(K, x, y) {
  const g = K.gold;
  return `<path d="M${x - 24} ${y + 8}Q${x - 6} ${y + 6} ${x + 6} ${y - 4}" stroke="${tone(g, -0.45)}" stroke-width="3.4" fill="none"/><path d="M${x - 24} ${y + 8}Q${x - 6} ${y + 6} ${x + 6} ${y - 4}" stroke="${g}" stroke-width="2" fill="none"/>` +
    `<path d="M${x - 4} ${y + 6}Q${x + 6} ${y + 2} ${x + 10} ${y - 9}Q${x + 16} ${y - 12} ${x + 17} ${y - 7}Q${x + 16} ${y - 2} ${x + 11} ${y + 1}Q${x + 6} ${y + 9} ${x - 4} ${y + 12}Z" fill="${K.metal(g)}" stroke="${tone(g, -0.5)}" stroke-width=".9"/><circle cx="${x + 13.6}" cy="${y - 13}" r="3.2" fill="${K.metal(g)}" stroke="${tone(g, -0.5)}" stroke-width=".8"/>`;
}

// a tea clipper: long, low and fine, with a concave bow that sweeps up into the bowsprit, a
// counter stern, three raked masts of five square sails each and staysails to the bowsprit
function clipper(K) {
  const { has } = K;
  const gold = has(8);
  const c = K.lit('#17222f');
  const s = K.curve([[46, 180], [140, 187], [260, 190], [370, 187], [470, 174]]);
  const edge = gold ? K.gold : undefined;
  let b = '';
  b += K.spar(452, 180, 572, 140, 6, 2.4);
  b += K.line2('M364 18L570 141M364 40L540 151M365 66L508 161M571 142Q520 184 474 190M571 141L462 190', 0.7);
  b += K.canvas('M386 34L560 142Q520 152 496 150Q444 92 386 34Z', K.cloth, { edge });
  b += K.canvas('M384 58L530 150Q494 160 470 158Q428 110 384 58Z', K.cloth, { edge });
  b += K.canvas('M386 88L497 162Q466 170 444 168Q416 130 386 88Z', K.cloth, { edge });
  // staysails between the masts
  b += K.line2('M256 12L362 84M150 40L250 104M144 40L48 180', 0.7);
  const mizzen = K.stack(152, 188, 34, { rake: 10, w: 5.6 });
  const main = K.stack(262, 191, 6, { rake: 10, w: 7 });
  const fore = K.stack(372, 188, 14, { rake: 8, w: 6.6 });
  b += K.canvas('M142 104L148 170Q104 174 66 166Q84 122 96 88Z', K.cloth, { edge, seams: 'M144 124L84 114M146 148L74 142' });
  b += K.spar(144, 102, 90, 84, 2.8, 2) + K.spar(149, 172, 60, 168, 3.2, 2.4);
  b += mizzen.g + main.g + fore.g;
  b += K.shrouds(146, 112, 186, 22, 5) + K.shrouds(255, 100, 188, 26, 6) + K.shrouds(366, 102, 185, 26, 6);
  b += K.squares(mizzen.cx, [44, 62, 82, 104, 132], 15, 37, { edge });
  b += K.squares(main.cx, [18, 38, 60, 86, 116, 162], 18, 53, { edge });
  b += K.squares(fore.cx, [26, 45, 67, 92, 120, 162], 17, 50, { edge });
  b += gold ? K.star(255, 102, 11) : K.emblem(244, 88, 0.21);
  if (has(7)) {
    b += K.glowEdge('M202 162Q258 152 314 162M322 162Q371 152 420 162M108 132Q148 126 184 132');
    b += K.glowEdge('M560 142Q520 152 496 150');
  }
  b += K.award(254, 4);
  b += K.cap(252, 4, true) + K.cap(364, 12, true) + K.cap(142, 32, true);
  b += K.bunting(145, 38, 249, 12, 14);
  b += K.lantern(364, 4);
  // deckhouses painted white, the way clippers carried them
  b += [[196, 34], [300, 40], [410, 18]].map(([x, w]) => K.block(`M${x} ${s(x) + 1}V${s(x) - 11}H${x + w}V${s(x + w) + 1}Z`, K.white) + `<path d="M${x - 2} ${s(x) - 11.5}H${x + w + 2}" stroke="${K.wood}" stroke-width="2.4"/>` + K.scuttles(span(x + 7, x + w - 7, w > 30 ? 3 : 1), s(x) - 5, 1.8, { brass: true })).join('');
  b += K.block(`M74 184V174H112V187Z`, K.white) + `<path d="M71 173.6H115" stroke="${K.wood}" stroke-width="2.2"/>`;
  b += K.railing(s, 52, 130, { step: 9, h: 6, mid: false }) + K.railing(s, 430, 464, { step: 8, h: 6, mid: false });
  b += K.side(s, 'Q466 188 454 198Q444 210 430 224L414 234H132Q104 226 92 212Q74 200 56 194Q46 188 46 180Z', c, {
    inner: K.strake(s, 6, 3.6, K.goal) + (gold ? K.strake(s, 2, 2, K.gold) + K.strake(s, 11.6, 1.6, K.gold) : ''),
    under: K.lit('#a5623c'), boot: K.lit('#c98a5c'), y0: 168,
  });
  b += `<path d="${K.follow(s)}" stroke="${gold ? K.gold : K.lit('#e7dcc0')}" stroke-width="2" fill="none"/>`;
  b += K.line2('M128 188h40M228 192h50M340 190h50', 2.4, 1, tone(K.wood, -0.3));
  // gilded scrollwork at the bow and round the stern
  b += figurehead(K, 470, 186);
  b += `<path d="M430 ${s(430) + 11}Q446 188 460 182M52 189Q66 190 74 196Q80 199 82 195Q80 191 76 193" stroke="${K.gold}" stroke-width="1.7" fill="none"/>`;
  if (gold) b += `<path d="M398 199q6 -5 11 0q5 5 11 -1q6 -5 11 -2M92 199q6 -5 11 0q5 5 11 0q6 -5 11 -1" stroke="${K.gold}" stroke-width="1.4" fill="none"/>`;
  b += K.hung(40, 164, [48, 181]);
  b += K.hawse(true);
  if (has(7)) b += K.bio(70, 462);
  return K.done(b);
}

// ---------- the warship line (navy anchor) ----------
const GREY = '#8794a1';
const GREY_LIGHT = '#a7b2bd';
const antifoul = (K) => K.lit('#7d3530');

const hullNumber = (K, x, y, size = 15) =>
  `<text x="${x + 1.2}" y="${y + 1}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${size}" fill="${K.lit(K.wear.finish === 2 ? '#ffffff' : '#26313b')}">07</text>` +
  `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${size}" fill="${K.lettering}">07</text>`;
// a diagonal hull slash in the goal colour with a thin dark one behind it, like a patrol cutter's
const slash = (K, x, w = 22, top = 150) =>
  `<path d="M${x} 230L${x + 34} ${top}H${x + 34 + w}L${x + w} 230Z" fill="${K.goal}"/><path d="M${x + w + 4} 230L${x + w + 38} ${top}h6L${x + w + 10} 230Z" fill="${K.lit('#26384a')}"/>`;
const radarBar = (K, x, y, w = 15) =>
  `<path d="M${x} ${y + 5}V${y}" stroke="${tone(K.steel, -0.4)}" stroke-width="2.4"/><rect x="${x - w}" y="${y - 2.4}" width="${w * 2}" height="4.2" rx="1.4" fill="${K.white}" stroke="${tone(K.steel, -0.55)}" stroke-width=".8"/>`;
// a mesh air-search aerial, big enough to see it turn
const dish = (K, x, y, s = 1) => {
  const w = 17 * s;
  const h = 8 * s;
  let mesh = '';
  for (let i = 1; i < 6; i++) mesh += `M${(x - w + (w * i) / 3).toFixed(1)} ${y - h}V${y + h}`;
  return `<path d="M${x} ${y + h + 7 * s}V${y}" stroke="${tone(K.steel, -0.45)}" stroke-width="2.6"/>` +
    `<g class="dish-spin" style="transform-origin:${x}px ${y}px"><path d="M${x - w} ${y - h * 0.6}Q${x} ${y - h * 1.3} ${x + w} ${y - h * 0.6}V${y + h * 0.6}Q${x} ${y + h * 1.3} ${x - w} ${y + h * 0.6}Z" fill="${K.steel}" fill-opacity=".55" stroke="${tone(K.steel, -0.55)}" stroke-width="1.3"/><path d="${mesh}M${x - w} ${y}H${x + w}" stroke="${tone(K.steel, -0.5)}" stroke-width=".8"/></g>`;
};
// an enclosed gun mount: a low angular house on its ring, with long tapered barrels
const mount = (K, x, y, { s = 1, barrels = 1, dir = 1, c, len = 34, lift = 3 } = {}) => {
  const X = (v) => (x + dir * v * s).toFixed(1);
  const Y = (v) => (y - v * s).toFixed(1);
  let b = '';
  for (let i = barrels - 1; i >= 0; i--) {
    const up = 6.4 + i * 1.7;
    const l = len - i * 2.4;
    b += `<path d="M${X(9)} ${Y(up - 1.5)}L${X(9 + l)} ${Y(up + lift - 0.8)}V${Y(up + lift + 0.8)}L${X(9)} ${Y(up + 1.5)}Z" fill="${tone(c, -0.08 - i * 0.12)}" stroke="${tone(c, -0.6)}" stroke-width=".7"/><path d="M${X(7)} ${Y(up - 2)}L${X(15)} ${Y(up - 1.2)}V${Y(up + 2)}L${X(7)} ${Y(up + 2.4)}Z" fill="${K.lit('#4a535c')}"/>`;
  }
  return b + `<path d="M${X(-13)} ${Y(-1)}H${X(11)}V${Y(1.4)}H${X(-13)}Z" fill="${tone(c, -0.4)}"/>` +
    `<path d="M${X(-17)} ${Y(1.4)}L${X(-16)} ${Y(11)}L${X(-12)} ${Y(12.6)}L${X(6)} ${Y(11.4)}L${X(13)} ${Y(4.6)}V${Y(1.4)}Z" fill="${lit2(K, c)}" stroke="${tone(c, -0.55)}" stroke-width="1"/><path d="M${X(-15)} ${Y(11.4)}L${X(5)} ${Y(10.4)}" stroke="${K.L.key}" stroke-width=".9" opacity=".6"/><path d="M${X(-6)} ${Y(1.4)}V${Y(11.6)}" stroke="${tone(c, -0.4)}" stroke-width=".6" opacity=".7"/>`;
};
const lit2 = (K, c) => K.lin(`plate${c}`, [[0, K.hi(c, 0.35)], [0.35, c], [1, tone(c, -0.24)]]);
const railGrey = (K) => tone(K.steel, -0.25);
// a tripod mast with yards, for warships
const tripod = (K, x, bot, top) => K.spar(x - 11, bot, x, top + (bot - top) * 0.45, 2, 1.6, K.steel) + K.spar(x + 11, bot, x, top + (bot - top) * 0.45, 2, 1.6, K.steel) + K.spar(x, bot, x, top, 4, 2, K.steel);

// a coastal patrol cutter: high flared bow falling to a low transom, wheelhouse just ahead of
// midships, a gun on the foredeck and a rigid inflatable boat on the after deck
function patrolBoat(K) {
  const { has } = K;
  const c = K.lit(GREY);
  const up = K.lit(GREY_LIGHT);
  const s = K.curve([[166, 192], [250, 191], [330, 187], [400, 178], [462, 165]]);
  let b = '';
  // mast
  b += K.lattice(286, 146, 96, 15, 7);
  b += K.spar(286, 98, 286, 62, 2.6, 1.6, K.steel) + K.spar(272, 92, 300, 92, 1.6, 1.6, K.steel);
  b += K.line2('M272 92L264 160M300 92L306 150', 0.6);
  if (has(2)) b += radarBar(K, 286, 74, 14) + K.dome(299, 87, 4.4);
  b += K.award(287.4, 58) + K.cap(286, 60);
  // funnel casing, deckhouse and wheelhouse with raked windows
  b += K.block('M226 191V172H262V191Z', up) + K.deckEdge(224, 264, 170, up);
  b += K.block('M232 171L236 154H256L254 171Z', up) + `<path d="M235.4 156H256.4L256 160H234.4Z" fill="${K.goal}"/><path d="M236 153.4H257" stroke="${K.dark}" stroke-width="2.6"/>`;
  b += K.block('M256 191V166H366L376 184V190Z', up) + K.deckEdge(254, 368, 164, up);
  b += K.block('M268 165V149L272 146H340L354 165Z', up);
  b += K.glazing('M276 149.6H338L346 160H276Z', [288, 300, 312, 324, 335], 149.6, 160, { lean: -2 });
  b += `<path d="M264 145.4H342" stroke="${K.white}" stroke-width="3"/><path d="M264 147H342" stroke="${tone(up, -0.4)}" stroke-width=".7"/>`;
  b += K.scuttles([276, 292, 326, 342], 177, 2.2) + K.door(306, 188.6, 14, up);
  if (has(3)) b += K.signal(262, 148, -1) + `<path d="M350 159H362" stroke="${tone(K.steel, -0.4)}" stroke-width="2"/>` + K.signal(359, 150, 1);
  // gun
  b += `<path d="M382 184V179H404V180Z" fill="${tone(up, -0.2)}" stroke="${tone(up, -0.55)}" stroke-width=".8"/>` + mount(K, 394, 178, { s: 0.92, len: 30, c: up });
  // the RIB in its cradle, and a small crane
  b += `<path d="M172 187L176 180H204Q214 180 220 175L216 187Z" fill="${K.lit('#38424c')}" stroke="${K.dark}" stroke-width=".9"/><path d="M174 181.4H204Q213 181 219 176" stroke="${K.lit('#e07a35')}" stroke-width="3.4" fill="none"/><path d="M186 180V174H194V180" stroke="${K.steel}" stroke-width="1.4" fill="none"/>`;
  b += K.spar(222, 190, 222, 164, 3, 2.4, K.steel) + K.spar(222, 165, 190, 160, 2.4, 1.6, K.steel) + K.line2('M191 160V173', 0.7);
  b += K.railing(s, 168, 222, { step: 11, h: 7, c: railGrey(K) }) + K.railing(s, 410, 458, { step: 11, h: 7, c: railGrey(K) });
  b += K.side(s, 'Q446 190 432 214L418 228L190 230L172 214Z', c, { inner: (has(1) ? slash(K, 352, 18) : K.strake(s, 3, 4.4, K.goal)) + `<path d="M166 207Q320 206 440 196" stroke="${tone(c, -0.35)}" stroke-width="1" opacity=".7" fill="none"/>`, under: antifoul(K), boot: K.lit('#1c242c') });
  if (has(1)) b += hullNumber(K, 322, 206, 15);
  b += K.hawse();
  return K.done(b);
}

// a flush-decked wartime destroyer: very long and slim with a raked bow, five single gun houses
// (two forward, one firing over the other), two raked funnels and torpedo tubes amidships
function destroyer(K) {
  const { has } = K;
  const c = K.lit(GREY);
  const up = K.lit(GREY_LIGHT);
  const s = K.curve([[44, 196], [150, 196], [280, 193], [380, 186], [474, 171]]);
  let b = '';
  // foremast behind the bridge
  b += tripod(K, 292, 184, 36);
  b += K.spar(274, 66, 310, 66, 2, 2, K.steel) + K.line2('M292 40L262 158M292 40L330 140M292 44L150 180M274 66L270 150', 0.6);
  if (has(2)) b += radarBar(K, 292, 52, 14) + K.dome(306, 60, 3.6);
  if (has(5)) b += dish(K, 292, 84, 1.1);
  b += K.award(293.2, 32) + K.cap(292, 34);
  // after deckhouse with its gun
  b += K.block('M112 197V182H196V196Z', up) + K.deckEdge(110, 198, 180, up);
  // midships deckhouse, funnels raked aft
  b += K.block('M196 196V184H302V193Z', up);
  const stack = (x) => {
    const d = `M${x} 185L${x - 7} 134H${x + 14}L${x + 23} 185Z`;
    return K.block(d, up) + `<path d="M${x - 7} 134H${x + 14}L${x + 15.4} 141H${x - 6}Z" fill="${K.dark}"/><path d="M${x - 5} 148H${x + 16.6}L${x + 18} 156H${x - 4}Z" fill="${K.goal}"/><path d="M${x + 19} 184L${x + 11} 138" stroke="${K.steel}" stroke-width="1.6"/><path d="M${x - 8} 133.6H${x + 15}" stroke="${tone(up, -0.4)}" stroke-width="1.6"/>`;
  };
  b += stack(208) + stack(262);
  // torpedo tubes between the funnels
  b += `<path d="M232 184V178H252V184Z" fill="${tone(up, -0.25)}"/>` + [0, 1, 2].map((i) => K.spar(224, 177 - i * 3.2, 260, 176 - i * 3.2, 2.8, 2.8, up)).join('');
  // bridge
  b += K.block('M294 193V168H372L378 188Z', up) + K.deckEdge(292, 374, 166, up);
  b += K.block('M300 167V148H350L358 167Z', up) + K.deckEdge(298, 354, 146, up);
  b += K.block('M306 147V131L310 129H338L346 147Z', up);
  b += K.glazing('M312 133H337L341 141H312Z', [320, 328, 335], 133, 141);
  b += `<path d="M303 128.4H341" stroke="${tone(up, -0.15)}" stroke-width="2.6"/>`;
  // gun director on the bridge roof
  b += `<path d="M314 128V122H330V128Z" fill="${tone(up, -0.15)}" stroke="${tone(up, -0.5)}" stroke-width=".8"/><rect x="310" y="112" width="22" height="11" rx="2.4" fill="${lit2(K, up)}" stroke="${tone(up, -0.55)}" stroke-width=".9"/><path d="M332 117h6" stroke="${tone(up, -0.4)}" stroke-width="3"/>`;
  b += K.scuttles([308, 322, 336], 158, 1.8) + K.scuttles([302, 316, 330, 344, 358], 179, 1.8) + K.scuttles([124, 142, 160, 178], 189, 1.6);
  b += K.signal(300, 137, -1) + K.signal(350, 137, 1) + `<path d="M344 146H356" stroke="${tone(up, -0.3)}" stroke-width="2"/>`;
  // light guns amidships
  b += K.spar(286, 176, 296, 168, 1.6, 1, K.dark) + K.spar(204, 178, 194, 170, 1.6, 1, K.dark);
  // main guns
  b += mount(K, 82, 195, { s: 0.92, dir: -1, c: up, len: 28 }) + mount(K, 128, 180, { s: 0.92, dir: -1, c: up, len: 28 }) + K.block('M160 181V173H193V181Z', up) + mount(K, 176, 173, { s: 0.92, dir: -1, c: up, len: 26 });
  b += K.block('M366 188V176H392V185Z', up) + mount(K, 380, 176, { s: 0.92, c: up, len: 30 }) + mount(K, 418, 181, { s: 0.92, c: up, len: 30 });
  b += K.railing(s, 46, 108, { step: 11, h: 6, c: railGrey(K) }) + K.railing(s, 200, 292, { step: 11, h: 6, c: railGrey(K) }) + K.railing(s, 440, 470, { step: 9, h: 6, c: railGrey(K) });
  b += K.side(s, 'Q458 192 444 214L430 228H92Q66 224 54 214L44 206Z', c, { inner: K.strake(s, 3, 3.2, K.goal), under: antifoul(K), boot: K.lit('#1c242c') });
  b += K.scuttles([210, 230, 250, 290, 310, 330, 350, 370], (x) => s(x) + 10, 1.5);
  b += hullNumber(K, 392, 206, 14);
  b += K.hawse();
  return K.done(b);
}

// a fast battleship: a long flush hull with a fine clipper bow, three triple turrets (two forward,
// the second firing over the first), a tall fire-control tower and two funnels close behind it
function battleship(K) {
  const { has } = K;
  const gold = has(8);
  const c = K.lit(gold ? '#6f7e8d' : GREY);
  const up = K.lit(GREY_LIGHT);
  const trim = gold ? K.gold : K.goal;
  const s = K.curve([[28, 192], [140, 195], [280, 194], [390, 187], [482, 170]]);
  let b = '';
  if (has(7)) b += K.beam(312, 118, 10, 260, '#f4fbff') + K.beam(168, 132, 170, 200, '#f4fbff');
  // ensign staff at the stern: the admiral's flag at tier 8
  b += K.spar(38, 193, 32, 146, 2, 1.4, K.steel);
  if (gold) b += `<path d="M33 148L62 146V166L35 167Z" fill="${K.goal}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>` + K.star(48, 156.5, 6);
  // after superstructure with the mainmast
  b += tripod(K, 176, 150, 58) + K.spar(162, 84, 190, 84, 1.8, 1.8, K.steel) + dish(K, 176, 104, 0.9);
  b += K.block('M146 195V170H226V195Z', up) + K.deckEdge(144, 228, 168, up) + K.block('M156 169V150H200V169Z', up) + K.deckEdge(154, 202, 148, up);
  b += `<rect x="160" y="136" width="20" height="11" rx="2" fill="${lit2(K, up)}" stroke="${tone(up, -0.55)}" stroke-width=".9"/>`;
  // midships deckhouse running the length of the citadel
  b += K.block('M140 196V180H346V192Z', up) + K.deckEdge(138, 348, 178, up);
  // funnels
  const stack = (x) => {
    const d = `M${x} 179L${x - 4} 116H${x + 21}L${x + 27} 179Z`;
    return K.block(d, up) + `<path d="M${x - 4} 116H${x + 21}L${x + 21.8} 125H${x - 3.4}Z" fill="${K.dark}"/><path d="M${x - 2.8} 132H${x + 22.6}L${x + 23.4} 141H${x - 2.2}Z" fill="${K.goal}"/><path d="M${x - 5.6} 115.6H${x + 22.6}" stroke="${tone(up, -0.4)}" stroke-width="2"/><path d="M${x + 6} 178V146M${x + 17} 178V146" stroke="${tone(up, -0.3)}" stroke-width=".8"/>`;
  };
  b += stack(204) + stack(248);
  // the tower: conning position, bridge, then the slim fire-control tower with its rangefinder
  b += K.block('M276 179V154H346L352 179Z', up) + K.deckEdge(274, 350, 152, up);
  b += K.block('M282 153V132H332L340 153Z', up) + K.deckEdge(280, 340, 130, up);
  const lamp = gold ? `<path d="M288 137H331L335 146H288Z" fill="#ffd87a" class="lamp-glow" stroke="#ffd27a" stroke-width="5" stroke-opacity=".3"/>` : '';
  b += K.glazing('M288 137H331L335 146H288Z', [298, 308, 318, 327], 137, 146) + lamp;
  b += K.block('M292 131L295 84H315L319 131Z', up) + K.deckEdge(289, 322, 112, up, 2.4) + K.deckEdge(291, 320, 96, up, 2.4);
  b += K.scuttles([302, 310], 105, 1.6) + K.scuttles([301, 311], 122, 1.6);
  b += `<rect x="286" y="72" width="38" height="8" rx="3" fill="${lit2(K, up)}" stroke="${tone(up, -0.55)}" stroke-width=".9"/><rect x="295" y="68" width="20" height="16" rx="2.4" fill="${lit2(K, up)}" stroke="${tone(up, -0.55)}" stroke-width=".9"/>`;
  b += K.spar(305, 68, 305, 20, 3, 1.8, K.steel) + K.spar(290, 48, 320, 48, 1.8, 1.8, K.steel) + radarBar(K, 305, 38, 13);
  b += K.dome(321, 44, 3);
  b += K.line2('M305 22L176 60M290 48L284 130M320 48L338 130M176 60L32 147', 0.6);
  b += K.award(306.2, 16) + K.cap(305, 18, gold);
  // five-inch twin mounts along the deckhouse, with light guns above them
  b += [160, 196, 232, 268, 304].map((x) => mount(K, x, 179, { s: 0.52, barrels: 2, c: up, len: 24, lift: 6 })).join('');
  b += [216, 262].map((x) => K.spar(x, 172, x + 9, 164, 1.6, 1, K.dark)).join('');
  b += K.scuttles([152, 170, 188, 206, 224, 242, 260, 278, 296, 314, 332], 187, 1.5, { brass: gold }) + K.scuttles([286, 300, 314, 328], 164, 1.7, { brass: gold }) + K.scuttles([164, 178, 192], 159, 1.6, { brass: gold });
  b += `<path d="M274 146H282M340 146H350" stroke="${tone(up, -0.3)}" stroke-width="2.4"/>` + K.signal(276, 136, -1) + K.signal(346, 136, 1);
  if (has(7)) b += K.lamp(306, 118, 1) + K.lamp(174, 132, -1);
  // main battery on armoured barbettes
  const barbette = (x, y, h, w = 34) => `<path d="M${x - w / 2} ${y}H${x + w / 2}V${y + h}H${x - w / 2}Z" fill="${lit2(K, up)}" stroke="${tone(up, -0.55)}" stroke-width=".9"/>`;
  b += barbette(98, 188, 8) + mount(K, 98, 188, { s: 1.35, barrels: 3, dir: -1, c: up, len: 30, lift: 3 });
  b += barbette(368, 170, 22) + mount(K, 368, 171, { s: 1.35, barrels: 3, c: up, len: 40, lift: 3 });
  b += barbette(414, 180, 8) + mount(K, 414, 181, { s: 1.35, barrels: 3, c: up, len: 40, lift: 2.4 });
  b += K.railing(s, 36, 64, { step: 9, h: 5, c: railGrey(K), mid: false }) + K.railing(s, 446, 478, { step: 9, h: 5, c: railGrey(K), mid: false });
  b += K.side(s, 'Q468 186 456 200Q450 210 454 218Q448 230 424 232H92Q60 228 46 212L30 202Z', c, {
    inner: K.strake(s, 3, 3.4, trim) + `<path d="M130 204H340" stroke="${tone(c, -0.35)}" stroke-width="1.2" opacity=".8"/>`, under: antifoul(K), boot: K.lit('#1c242c'),
  });
  b += K.scuttles(span(120, 380, 14), (x) => s(x) + 9.4, 1.4, { brass: gold });
  b += hullNumber(K, 392, 208, 14);
  if (gold) b += `<path d="M462 180Q472 178 480 171" stroke="${K.gold}" stroke-width="3" fill="none"/>` + K.star(452, 185, 5.4);
  b += K.hawse(gold);
  return K.done(b);
}

// ---------- the explorer line (mushroom anchor) ----------
const yellowSub = (K, x, y, s = 1) => {
  const yc = K.lit('#f2c230');
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-8 -11V-19H8V-11" fill="${K.lit('#e2552f')}" stroke="${tone(yc, -0.5)}" stroke-width="1"/>
    <path d="M-30 6Q-32 -11 -14 -12H14Q26 -12 27 0Q26 9 14 10H-18Z" fill="${K.paint(yc)}" stroke="${tone(yc, -0.5)}" stroke-width="1.1"/>
    <path d="M-28 -4L-37 -10V8L-28 4Z" fill="${tone(yc, -0.15)}" stroke="${tone(yc, -0.5)}" stroke-width=".9"/>
    <path d="M-18 13H18M-12 10V13M12 10V13" stroke="${K.dark}" stroke-width="2"/>
    <circle cx="16" cy="0" r="7.4" fill="${K.glassFill()}" stroke="${K.steel}" stroke-width="1.8"/><path d="M12 -3Q14 -5.4 17 -5" stroke="#fff" stroke-width="1.4" opacity=".9" fill="none"/>
    <path d="M22 8L31 10L30 14" stroke="${K.dark}" stroke-width="1.6" fill="none"/>
  </g>`;
};
// a bathyscaphe: a long float with the crew's steel sphere hung under it, like the Trieste
const bathyscaphe = (K, x, y) => {
  const g = K.gold;
  return `<g transform="translate(${x} ${y})">
    <circle cx="4" cy="14" r="8.4" fill="${K.paint(g)}" stroke="${tone(g, -0.5)}" stroke-width="1"/>${K.port(7, 14, 3, { brass: true })}
    <path d="M-40 0Q-36 -11 -22 -11H26Q38 -10 40 0Q36 9 26 9H-24Q-36 8 -40 0Z" fill="${K.metal(g)}" stroke="${tone(g, -0.5)}" stroke-width="1.1"/>
    <path d="M-20 -10V8M0 -10V8M20 -10V8" stroke="${tone(g, -0.4)}" stroke-width=".7"/><path d="M-6 -11V-18H8V-11" fill="${K.paint(g)}" stroke="${tone(g, -0.5)}" stroke-width=".9"/>
    <path d="M-38 -2L-46 -8V6Z" fill="${K.paint(g)}" stroke="${tone(g, -0.5)}" stroke-width=".9"/>
  </g>`;
};
// a yellow knuckle-boom crane: pedestal, main boom, jib and a hook
const crane = (K, x, deckY, elbow, tip, { hook = 20, s = 1 } = {}) => {
  const yc = K.lit('#e9b62c');
  const topY = deckY - 20 * s;
  return `<path d="M${x - 5 * s} ${deckY}L${x - 4 * s} ${topY}H${x + 4 * s}L${x + 5 * s} ${deckY}Z" fill="${K.paint(yc)}" stroke="${tone(yc, -0.5)}" stroke-width=".9"/>` +
    `<rect x="${x + (elbow[0] < x ? 1 : -8) * s}" y="${topY - 5 * s}" width="${7 * s}" height="${8 * s}" rx="1.2" fill="${K.tintedFill()}" stroke="${tone(yc, -0.5)}" stroke-width=".9"/>` +
    K.spar(x, topY, elbow[0], elbow[1], 5 * s, 4 * s, yc) + K.spar(elbow[0], elbow[1], tip[0], tip[1], 3.6 * s, 2.4 * s, yc) +
    `<path d="M${x + (elbow[0] - x) * 0.2} ${topY + (elbow[1] - topY) * 0.2 + 5}L${x + (elbow[0] - x) * 0.6} ${topY + (elbow[1] - topY) * 0.6 + 2}" stroke="${K.steel}" stroke-width="1.8"/>` +
    (hook ? `<path d="M${tip[0]} ${tip[1]}v${hook}" stroke="${K.rigging}" stroke-width=".8"/><path d="M${tip[0]} ${tip[1] + hook}q-1 5 3 4.4q2.4 -.6 1.4 -3" stroke="${K.rigging}" stroke-width="1.5" fill="none"/>` : '');
};
// the A-frame over a stern: two legs hinged at the deck, leaning out over the water
const aframe = (K, x, y, tipX, tipY, c, w = 5) =>
  K.spar(x + 20, y, tipX + 12, tipY, w * 0.8, w * 0.7, tone(c, -0.25)) + K.spar(tipX, tipY, tipX + 12, tipY, w * 0.8, w * 0.8, c) + K.spar(x, y, tipX, tipY, w, w * 0.9, c) +
  `<path d="M${x + 12} ${y - 2}L${(x + tipX) / 2 + 1} ${(y + tipY) / 2}" stroke="${K.steel}" stroke-width="2"/><rect x="${tipX + 2}" y="${tipY + 2}" width="6" height="6" rx="1.4" fill="${K.dark}"/>`;

// a stern trawler: high flared bow, wheelhouse forward, a low working deck with the net drum and
// a gantry over the stern that the trawl doors hang from
function trawler(K) {
  const { has } = K;
  const c = K.lit('#2a6a5f');
  const brass = has(1);
  const s = K.curve([[176, 186], [240, 189], [310, 184], [390, 170], [460, 153]]);
  const net = K.lit('#3f8f7c');
  let b = '';
  // mast and derrick, stepped behind the wheelhouse
  b += K.spar(302, 184, 302, 66, 5, 2.8, K.white) + K.line2('M302 72L456 154M302 72L186 146M302 84L236 128', 0.8);
  b += K.spar(302, 160, 238, 122, 3.2, 2.2, K.white);
  b += K.award(303.4, 64) + K.cap(302, 65, brass);
  // stern gantry, net drum and the net wound on it
  const steel = K.lit('#d9863a');
  b += K.spar(186, 188, 190, 144, 4.4, 4, steel) + K.spar(208, 189, 206, 144, 3.6, 3.4, tone(steel, -0.2)) + K.spar(182, 145, 214, 145, 4.4, 4.4, steel);
  b += `<circle cx="238" cy="177" r="11.5" fill="${net}" stroke="${tone(net, -0.5)}" stroke-width="1"/><path d="M229 171Q238 178 247 171M228 178Q238 185 248 178M233 167Q238 177 233 187M243 167Q238 177 243 187" stroke="${tone(net, 0.35)}" stroke-width=".9" fill="none"/><circle cx="238" cy="177" r="3.4" fill="${K.steel}" stroke="${K.dark}" stroke-width=".8"/><path d="M226 190L238 177L250 190" stroke="${tone(steel, -0.1)}" stroke-width="2.6" fill="none"/>`;
  b += `<path d="M228 172Q210 158 196 148" stroke="${net}" stroke-width="2.4" fill="none"/>`;
  b += `<path d="M178 150L184 150L187 172L176 171Z" fill="${K.lit('#8a4a2c')}" stroke="${K.dark}" stroke-width=".9"/><path d="M181 145V150" stroke="${K.dark}" stroke-width="1"/>`;
  b += `<circle cx="264" cy="184" r="4" fill="${K.lit('#e8743b')}" stroke="${K.dark}" stroke-width=".6"/><circle cx="272" cy="183" r="4" fill="${K.lit('#e8743b')}" stroke="${K.dark}" stroke-width=".6"/>`;
  if (has(2)) b += crane(K, 280, 186, [262, 130], [226, 138], { hook: 14, s: 0.85 });
  // deckhouse and wheelhouse with forward-leaning windows
  b += K.block('M306 186V156H388L396 172V180Z', K.white) + K.deckEdge(304, 392, 154, K.white);
  b += K.block('M320 155V130H378L374 155Z', K.white);
  b += K.glazing('M326 134.4H376.4L374.6 145H326Z', [338, 350, 362], 134.4, 145, { lean: 0.6 });
  b += `<path d="M314 128.6H384" stroke="${K.goal}" stroke-width="4.6"/><path d="M314 126.8H384" stroke="${K.L.key}" stroke-width=".9" opacity=".6"/>`;
  b += K.scuttles([334, 352, 372], 168, 3, { brass }) + K.door(312, 183, 18, K.white);
  b += radarBar(K, 350, 122, 11) + K.spar(368, 127, 368, 104, 1.2, 0.8, K.steel);
  if (has(3)) b += [[293, 104, -1], [311, 104, 1]].map(([x, y, d]) => `<path d="M302 ${y}H${x}" stroke="${K.steel}" stroke-width="1.6"/>` + K.lamp(x, y, d) + `<circle class="lamp-glow" cx="${x + d * 7}" cy="${y}" r="${K.night ? 20 : 13}" fill="${K.halo('#fff4c8', K.night ? 0.8 : 0.55)}"/>`).join('');
  b += K.railing(s, 214, 296, { step: 12, h: 7, c: brass ? K.brass : undefined }) + K.railing(s, 398, 454, { step: 11, h: 7 });
  b += K.side(s, 'Q453 180 438 208L428 226Q420 234 396 235H226Q204 228 196 216L180 206Z', c, {
    inner: K.strake(s, 3, 4.4, K.goal) + K.strake(s, 13, 1.6, K.white, { op: 0.8 }) + `<path d="M176 199H270" stroke="${tone(c, -0.4)}" stroke-width="2.4"/>`,
    y0: 156,
  });
  b += `<path d="${K.follow(s)}" stroke="${K.white}" stroke-width="2.2" fill="none"/>`;
  b += K.line2('M226 194v5M250 195v5M274 195v5', 2.4, 0.8, K.dark);
  b += K.hawse(brass);
  return K.done(b);
}

// an oceanographic ship: raised forecastle and a white house forward, a long low working deck aft
// and a big A-frame leaning out over a square stern
function researchVessel(K) {
  const { has } = K;
  const brass = has(1);
  const c = K.lit('#1d4b80');
  const w = K.white;
  const s = K.curve([[58, 191], [150, 192], [226, 191], [244, 182], [256, 173], [360, 169], [474, 156]]);
  let b = '';
  // mast over the bridge
  b += K.lattice(340, 98, 62, 13, 7, K.white) + K.spar(340, 62, 340, 34, 2.4, 1.4, w) + K.spar(322, 74, 358, 74, 2, 2, w);
  b += K.dome(324, 66, 5.6) + K.dome(357, 67, 4.4) + radarBar(K, 340, 56, 12);
  b += K.award(341.2, 30) + K.cap(340, 32, brass);
  b += K.line2('M340 36L470 156M340 36L262 130', 0.6);
  // stern A-frame, winch and crane
  const orange = K.lit('#ee8427');
  b += aframe(K, 70, 191, 46, 126, orange, 6);
  b += `<rect x="112" y="180" width="26" height="12" rx="2" fill="${K.steel}" stroke="${K.dark}" stroke-width=".9"/><circle cx="125" cy="180" r="7.4" fill="${K.lit('#4d5964')}" stroke="${K.dark}" stroke-width=".9"/><path d="M120 177h10M119 181h12" stroke="${K.steel}" stroke-width="1"/>` + K.line2('M122 174L54 133', 0.8);
  b += crane(K, 218, 191, [196, 138], [152, 142], { hook: has(5) ? 18 : 14 });
  if (has(5)) b += yellowSub(K, 166, 179, 0.82) + `<path d="M142 192H190" stroke="${K.dark}" stroke-width="2.4"/>`;
  // funnel, built into the after end of the house
  b += K.block('M262 134L258 104H284L288 134Z', w) + `<path d="M258 104H284L285 110H258.8Z" fill="${K.dark}"/><path d="M259.6 115H285.4L286.6 124H260.8Z" fill="${K.goal}"/>`;
  // superstructure, stepped at the front
  b += K.block('M238 190V152H396L406 171L400 178L250 182Z', w) + K.deckEdge(236, 400, 150, w);
  b += K.block('M250 151V132H384L392 151Z', w) + K.deckEdge(248, 388, 130, w);
  b += K.block('M292 131V114H374L382 131Z', w) + K.deckEdge(290, 380, 112, w);
  b += K.block('M306 113V98H372L368 113Z', w) + K.glazing('M311 101H371L369.6 109H311Z', [321, 331, 341, 351, 361], 101, 109);
  b += `<path d="M302 97H376" stroke="${w}" stroke-width="3.2"/><path d="M302 98.8H376" stroke="${tone(w, -0.45)}" stroke-width=".7"/>`;
  b += K.scuttles(span(262, 372, 9), 142, 2, { brass }) + K.scuttles(span(270, 386, 9), 162, 2, { brass }) + K.scuttles([304, 320, 336, 352, 366], 122, 1.8, { brass }) + K.door(244, 188, 16, w);
  // lifeboat under its davits
  b += `<path d="M262 128Q264 121 272 121H286Q291 122 291 128Z" fill="${orange}" stroke="${tone(orange, -0.5)}" stroke-width=".9"/>`;
  b += [300, 384].map((x, i) => `<path d="M${x} 112V104" stroke="${K.steel}" stroke-width="1.8"/>` + K.lamp(x, 101, i ? 1 : -1) + `<circle class="lamp-glow" cx="${x + (i ? 7 : -7)}" cy="101" r="${K.night ? 18 : 11}" fill="${K.halo('#fff4c8', K.night ? 0.8 : 0.5)}"/>`).join('');
  b += K.railing(s, 80, 226, { step: 12, h: 7 }) + K.railing(s, 404, 468, { step: 11, h: 7 });
  b += K.spar(452, 158, 452, 140, 1.8, 1.4, w);
  b += K.side(s, `Q466 182 450 204L446 214${has(5) ? 'Q462 216 460 224Q452 232 430 233' : 'Q440 228 420 233'}H96Q74 228 64 214L58 206Z`, c, { inner: K.strake(s, 3.4, 4, K.goal) + K.strake(s, 9, 1.4, w, { op: 0.85 }) });
  b += K.scuttles(span(262, 400, 8), (x) => s(x) + 19, 1.9, { brass });
  b += `<path d="M70 198H222" stroke="${tone(c, -0.45)}" stroke-width="2"/>`;
  if (has(5)) b += `<path d="M330 233Q352 243 376 233Z" fill="${w}" stroke="${tone(w, -0.45)}" stroke-width="1"/>`;
  b += K.hawse(brass);
  return K.done(b);
}

// an expedition mothership: a tall house well forward with a helideck out over the bow, then a
// long clear after deck with the submersible's hangar, a heavy crane and the launch A-frame
function mothership(K) {
  const { has } = K;
  const gold = has(8);
  const c = K.lit('#1b3553');
  const w = K.white;
  const s = K.curve([[30, 190], [140, 191], [206, 190], [224, 178], [236, 167], [350, 164], [482, 150]]);
  const orange = K.lit('#ee8427');
  let b = '';
  // mast and radomes above the bridge
  b += K.lattice(330, 70, 38, 14, 7, w) + K.spar(330, 38, 330, 14, 2.2, 1.4, w) + K.spar(312, 48, 348, 48, 2, 2, w);
  b += K.dome(313, 40, 5.4) + K.dome(348, 41, 4) + radarBar(K, 330, 32, 12) + K.dome(292, 62, 7.6);
  b += K.award(331.2, 10) + K.cap(330, 12, true) + K.line2('M330 16L262 92', 0.6);
  // A-frame with the submersible slung from it over the stern
  b += aframe(K, 62, 190, 67, 108, orange, 7);
  // crane and hangar
  b += K.block('M150 191V152H218V190Z', w) + K.deckEdge(147, 220, 150, w) + `<rect x="156" y="160" width="30" height="30" fill="${K.lit('#33424f')}" stroke="${tone(w, -0.5)}" stroke-width=".9"/><path d="M156 166H186M156 172H186M156 178H186M156 184H186" stroke="${tone(K.steel, -0.35)}" stroke-width=".9"/>`;
  b += crane(K, 200, 151, [172, 92], [118, 100], { hook: 22, s: 1.1 });
  b += gold ? bathyscaphe(K, 82, 158) : yellowSub(K, 78, 152, 0.95);
  b += K.line2(gold ? 'M72 115L48 148M72 115L100 148' : 'M72 115L56 141M72 115L92 141', 1.2, 1);
  b += `<path d="M100 192V184H124V192Z" fill="${K.steel}" stroke="${K.dark}" stroke-width=".8"/><circle cx="112" cy="183" r="6.4" fill="${K.lit('#4d5964')}" stroke="${K.dark}" stroke-width=".9"/>`;
  // funnel
  b += K.block('M236 106L230 72H260L266 106Z', w) + `<path d="M230 72H260L261.4 79H231.2Z" fill="${K.dark}"/><path d="M232 84H262.2L264 95H234Z" fill="${K.goal}"/>`;
  if (gold) b += K.star(248, 89.6, 7.4);
  // five decks
  b += K.block('M216 190V146H390L398 163L394 172L230 178Z', w) + K.deckEdge(214, 394, 144, w);
  b += K.block('M222 145V126H384L390 145Z', w) + K.deckEdge(220, 388, 124, w);
  b += K.block('M226 125V106H376L383 125Z', w) + K.deckEdge(224, 380, 104, w);
  b += K.block('M272 105V88H368L375 105Z', w) + K.deckEdge(270, 372, 86, w);
  b += K.block('M286 87V72H366L361 87Z', w) + K.glazing('M291 75H365L362.6 83H291Z', [301, 311, 321, 331, 341, 351], 75, 83);
  b += `<path d="M280 70.8H371" stroke="${w}" stroke-width="3.4"/><path d="M280 72.8H371" stroke="${tone(w, -0.45)}" stroke-width=".7"/>`;
  b += K.scuttles(span(282, 362, 8), 96, 1.7, { brass: true }) + K.scuttles(span(236, 370, 13), 115, 1.7, { brass: true }) + K.scuttles(span(300, 378, 8), 135, 1.7, { brass: true }) + K.scuttles(span(232, 382, 14), 155, 1.7, { brass: true });
  b += [232, 262].map((x) => `<path d="M${x} 141Q${x + 1} 133 ${x + 8} 133H${x + 19}Q${x + 25} 134 ${x + 25} 141Z" fill="${orange}" stroke="${tone(orange, -0.5)}" stroke-width=".9"/><path d="M${x + 3} 133V128M${x + 22} 133V128" stroke="${K.steel}" stroke-width="1.6"/>`).join('');
  // helideck on its trusses above the bow
  b += K.line2('M396 160L418 126M418 160L396 126M418 160L444 126M440 156L418 126M440 156L466 126', 2, 1, tone(K.steel, -0.2));
  b += K.block('M382 120H478L472 127H388Z', K.steel) + `<path d="M384 119.4H476" stroke="${K.lit('#3d6b52')}" stroke-width="2.4"/><path d="M404 118.4H452" stroke="${K.lit('#f2c230')}" stroke-width="1.4"/>` + K.line2('M478 121L486 118M382 121L376 118', 1.4, 0.9);
  b += [274, 376].map((x, i) => `<path d="M${x} 86V78" stroke="${K.steel}" stroke-width="1.8"/>` + K.lamp(x, 75, i ? 1 : -1) + `<circle class="lamp-glow" cx="${x + (i ? 7 : -7)}" cy="75" r="${K.night ? 18 : 11}" fill="${K.halo('#fff4c8', K.night ? 0.8 : 0.5)}"/>`).join('');
  b += K.railing(s, 84, 148, { step: 11, h: 6 }) + K.railing(s, 402, 476, { step: 11, h: 6 });
  b += K.side(s, 'Q474 180 458 204L454 214Q470 215 468 223Q460 233 434 234H76Q50 228 38 214L30 206Z', c, { inner: K.strake(s, 3.4, 4.4, K.goal) + K.strake(s, 9.4, 1.4, w, { op: 0.85 }) });
  b += K.scuttles(span(246, 410, 12), (x) => s(x) + 21, 1.7, { brass: true }) + `<path d="M40 198H200" stroke="${tone(c, -0.45)}" stroke-width="2"/>`;
  if (has(7)) b += K.bio(50, 474, 220) + span(70, 440, 9).map((x) => K.light(+x.toFixed(0), 207, '#8ff8ff', 1.7)).join('');
  b += K.hawse(true);
  return K.done(b);
}

// ---------- the pirate line (grapnel anchor) ----------
const OAK = '#6b4528';
// a black flag with a skull over crossed bones, on a staff
const jolly = (K, x, top, bot) => {
  const bone = K.lit('#f4f1ea');
  return K.spar(x, bot, x, top, 2.4, 1.6, K.wood) +
    `<path class="pennant" d="M${x + 1.2} ${top + 2}Q${x + 12} ${top - 1} ${x + 22} ${top + 3}T${x + 42} ${top + 2}Q${x + 39} ${top + 14} ${x + 42} ${top + 26}Q${x + 32} ${top + 30} ${x + 22} ${top + 27}T${x + 1.2} ${top + 26}Z" fill="${K.lit('#1c1d22')}" stroke="#08080a" stroke-width=".8"/>` +
    `<path d="M${x + 13} ${top + 23}L${x + 29} ${top + 17}M${x + 13} ${top + 17}L${x + 29} ${top + 23}" stroke="${bone}" stroke-width="1.8"/>` +
    `<path d="M${x + 15.6} ${top + 10}Q${x + 15.6} ${top + 4.6} ${x + 21} ${top + 4.6}Q${x + 26.4} ${top + 4.6} ${x + 26.4} ${top + 10}Q${x + 26} ${top + 13} ${x + 24} ${top + 13.6}V${top + 16}H${x + 18}V${top + 13.6}Q${x + 16} ${top + 13} ${x + 15.6} ${top + 10}Z" fill="${bone}"/><circle cx="${x + 18.8}" cy="${top + 10}" r="1.5" fill="#111"/><circle cx="${x + 23.2}" cy="${top + 10}" r="1.5" fill="#111"/>`;
};
const swivel = (K, x, y, dir = 1) =>
  `<path d="M${x} ${y + 9}V${y}M${x - 3} ${y - 2.4}L${x} ${y + 2}L${x + 3} ${y - 2.4}" stroke="${K.dark}" stroke-width="1.8" fill="none"/>` +
  `<path d="M${x - dir * 7} ${y - 0.4}L${x - dir * 5} ${y - 3}L${x + dir * 14} ${y - 6.2}V${y - 2.6}L${x - dir * 5} ${y + 0.8}Z" fill="${K.brass}" stroke="${tone(K.brass, -0.6)}" stroke-width=".9"/><path d="M${x + dir * 13} ${y - 7}V${y - 2}" stroke="${tone(K.brass, -0.3)}" stroke-width="2"/>`;
// square gunports with their lids hinged up and a muzzle run out
const gunports = (K, s, off, xs, lid) => xs.map((x) => {
  const y = s(x) + off;
  return `<rect x="${x - 4.4}" y="${y - 3.8}" width="8.8" height="7.6" fill="${K.night ? '#6b3d12' : '#120b07'}" stroke="${tone(lid, -0.5)}" stroke-width=".8"/><path d="M${x - 5} ${y - 4}L${x - 4} ${y - 8}H${x + 6}L${x + 5} ${y - 4}Z" fill="${lid}" stroke="${tone(lid, -0.55)}" stroke-width=".7"/><rect x="${x - 2}" y="${y - 1.7}" width="4.4" height="3.6" rx="1.6" fill="#2b2d31" stroke="#050505" stroke-width=".6"/>`;
}).join('');
const patch = (K, d, c) => `<path d="${d}" fill="${c}" stroke="${tone(c, -0.45)}" stroke-width="1.1" stroke-dasharray="2.4 1.8"/>`;

// a Jamaica-built trading sloop turned pirate: one raked mast, an enormous gaff mainsail whose boom
// hangs past the stern, a long bowsprit and a low planked hull
function pirateSloop(K) {
  const { has } = K;
  const c = K.lit(OAK);
  const cloth = K.lit('#e8dabb');
  const s = K.curve([[186, 172], [226, 180], [310, 187], [390, 183], [456, 170]]);
  let b = '';
  b += K.spar(436, 178, 540, 144, 5, 2.4);
  b += K.line2('M342 20L538 145M343 50L496 159M539 146Q500 182 458 196', 0.8);
  b += K.canvas('M358 38L526 146Q486 158 456 158Q412 98 358 38Z', cloth, { seams: 'M400 84L462 156M440 108L492 152' });
  b += K.canvas('M360 74L484 160Q448 170 414 170Q388 122 360 74Z', cloth, { seams: 'M390 112L438 168' });
  b += patch(K, 'M424 128L440 134L434 148L420 142Z', K.lit('#9c6b4a'));
  const mast = K.stack(352, 188, 14, { rake: 12, w: 6.6, joint: 76 });
  b += mast.g + K.shrouds(346, 84, 184, 20, 8);
  b += K.canvas('M341 86L350 168Q270 176 176 162Q208 104 232 48Q288 70 341 86Z', cloth, { seams: 'M343 104Q278 96 216 84M346 124Q272 118 206 108M348 146Q264 146 192 134' });
  b += patch(K, 'M250 84L272 88L269 106L247 102Z', K.lit('#9c6b4a')) + patch(K, 'M300 126L318 127L317 142L299 141Z', K.lit('#6f7f86')) + patch(K, 'M214 130L230 133L227 147L211 143Z', K.lit('#b58a55'));
  b += `<path d="M350 158Q270 166 180 153L176 162Q270 176 350 168Z" fill="${K.goal}" stroke="${tone(K.goal, -0.4)}" stroke-width=".7"/>`;
  b += K.spar(341, 84, 224, 44, 3.6, 2.4) + K.spar(350, 171, 166, 164, 4.4, 3);
  b += K.award(341, 12) + K.cap(340, 13, true);
  if (has(1)) b += jolly(K, 191, 100, 176);
  // cabin, tiller and rail
  b += K.block('M246 184L248 172H300L302 188H246Z', K.lit('#8a5f3a')) + `<path d="M244 171.4H304" stroke="${tone(K.wood, -0.2)}" stroke-width="2.8"/>` + K.scuttles([260, 274, 288], 179, 2.6, { brass: true });
  b += K.railing(s, 192, 240, { step: 8, h: 8, c: K.wood, mid: false }) + K.railing(s, 396, 450, { step: 9, h: 7, c: K.wood, mid: false });
  if (has(2)) b += swivel(K, 232, s(232) - 9, -1) + swivel(K, 404, s(404) - 10, 1);
  b += `<path d="M196 186L190 236H206L210 200Z" fill="${tone(c, -0.3)}" stroke="${tone(c, -0.6)}" stroke-width="1"/>`;
  b += K.side(s, 'Q456 188 446 202Q436 218 420 226L402 233H214L206 230L200 200Q186 188 186 172Z', c, {
    inner: K.seams(s, [6, 11, 21, 26, 31], c, 0.8) + K.strake(s, 13.5, 3.8, K.goal), under: K.lit('#cfc4ab'), boot: K.lit('#3a281a'),
  });
  b += `<path d="${K.follow(s)}" stroke="${tone(K.wood, -0.1)}" stroke-width="3" fill="none"/>` + `<path d="${K.follow(s, 11.4)}" stroke="${tone(c, -0.45)}" stroke-width="2" fill="none"/>`;
  b += K.line2('M330 196h34M334 187v9M342 188v8M350 188v8M358 187v9', 1.8, 0.9, tone(K.wood, -0.4));
  if (has(3)) b += K.lantern(340, 4) + K.hung(172, 156, [187, 173]);
  b += K.hawse(true);
  return K.done(b);
}

// a pirate brigantine: black sails on raked masts, a black hull with a pale gun strake, a raised
// quarterdeck and boarding guns on the rail
function raider(K) {
  const { has } = K;
  const c = K.lit('#33241a');
  const black = K.lit('#33333a');
  const light = tone(black, 0.35);
  const ochre = K.lit('#b98a45');
  const s = K.curve([[66, 158], [130, 163], [142, 173], [250, 185], [370, 180], [462, 164]]);
  let b = '';
  b += K.spar(442, 172, 550, 130, 5.6, 2.6);
  b += K.line2('M352 18L548 131M353 44L508 146M549 132Q506 178 462 192', 0.8, 0.9);
  b += K.canvas('M370 36L534 134Q494 146 468 145Q424 92 370 36Z', black, { edge: light });
  b += K.canvas('M370 68L496 149Q460 160 430 160Q402 114 370 68Z', black, { edge: light });
  const main = K.stack(206, 180, 12, { rake: 14, w: 6.8, joint: 78 });
  const fore = K.stack(362, 183, 12, { rake: 10, w: 7, joint: 92 });
  b += K.line2('M194 16L352 90M192 14L68 158', 0.8);
  b += main.g + K.shrouds(199, 86, 178, 24, 8);
  b += K.canvas('M190 26L197 76L118 50Q152 40 190 26Z', black, { edge: light });
  b += K.canvas('M198 86L204 158Q138 164 62 148Q92 96 108 54Z', black, { edge: light, seams: 'M200 106Q148 100 96 86M202 130Q142 130 80 114' });
  b += `<path d="M134 98L162 130M164 100L132 126" stroke="${K.lit('#efeae0')}" stroke-width="3" opacity=".85"/>`;
  b += K.spar(198, 84, 102, 50, 3.6, 2.4) + K.spar(204, 162, 52, 150, 4, 2.8);
  b += fore.g + K.shrouds(357, 92, 178, 26, 6);
  b += K.squares(fore.cx, [26, 50, 78, 110, 156], 20, 54, { c: black, edge: light });
  const bone = K.lit('#efeae0');
  b += `<path d="M349 94Q349 84 358 84Q367 84 367 94Q366 99 363 100V104H353V100Q350 99 349 94Z" fill="${bone}"/><circle cx="354.4" cy="94" r="2.2" fill="#111"/><circle cx="361.6" cy="94" r="2.2" fill="#111"/>`;
  // crow's nest: a barrel on the maintop
  b += `<path d="M192 66H208L206 78H194Z" fill="${K.paint(K.wood)}" stroke="${tone(K.wood, -0.55)}" stroke-width="1"/><path d="M192.6 70H207.4M193.4 74.6H206.8" stroke="${tone(K.wood, -0.5)}" stroke-width=".9"/>`;
  b += K.award(193, 10) + K.cap(192, 11, true) + K.cap(352, 11, true) + K.lantern(352, 2);
  b += K.spar(56, 159, 72, 162, 2.6, 2.6) + jolly(K, 58, 78, 160); // the flagstaff stands on a little bracket over the stern
  b += K.railing(s, 70, 130, { step: 8, h: 7, c: K.wood, mid: false }) + K.railing(s, 390, 456, { step: 9, h: 7, c: K.wood, mid: false });
  b += K.block('M240 186V174H288V186Z', K.lit('#7a5534')) + `<path d="M237 173.6H291" stroke="${K.wood}" stroke-width="2.6"/>`;
  b += swivel(K, 154, s(154) - 9, -1) + swivel(K, 408, s(408) - 10, 1);
  b += K.side(s, 'Q461 184 452 194Q444 212 424 226L406 234H142Q116 226 104 212L84 194Q68 180 66 158Z', c, {
    inner: K.seams(s, [5, 9, 27, 32, 37], c, 0.9) + K.strake(s, 11.6, 12, ochre) + K.strake(s, 4.6, 3.2, K.goal), under: K.lit('#8b5a3a'), boot: K.lit('#1a120d'),
  });
  b += `<path d="${K.follow(s)}" stroke="${ochre}" stroke-width="2.4" fill="none"/>`;
  b += gunports(K, s, 18, [160, 190, 220, 250, 280, 310, 340, 370, 400], K.lit('#7c2a22'));
  // stern windows and lantern
  b += `<path d="M80 172L92 173L96 183L86 181Z" fill="${K.glassFill()}" stroke="${ochre}" stroke-width="1.3"/><path d="M98 174L110 175L112 184L101 183Z" fill="${K.glassFill()}" stroke="${ochre}" stroke-width="1.3"/>`;
  b += K.hung(48, 142, [67, 159]);
  if (has(5)) b += serpent(K, 462, 176);
  b += K.hawse(true);
  return K.done(b);
}

// a serpent carved into the head of the stem, gilded over dark oak
function serpent(K, x, y) {
  const g = tone(K.gold, -0.12);
  const d = `M${x - 26} ${y + 12}Q${x - 4} ${y + 12} ${x + 4} ${y - 2}Q${x + 10} ${y - 14} ${x + 20} ${y - 16}`;
  let scales = '';
  for (const [px, py] of [[-14, 11], [-5, 7], [2, 0], [7, -8], [13, -14]]) scales += `M${x + px} ${y + py - 2.4}q3 2 1 5`;
  return `<path d="${d}" stroke="${tone(g, -0.55)}" stroke-width="7.4" fill="none"/><path d="${d}" stroke="${g}" stroke-width="5.4" fill="none"/><path d="${scales}" stroke="${tone(g, -0.45)}" stroke-width="1" fill="none"/>` +
    `<path d="M${x + 14} ${y - 20}Q${x + 22} ${y - 26} ${x + 29} ${y - 21}L${x + 38} ${y - 17}L${x + 28} ${y - 15}L${x + 36} ${y - 10}L${x + 25} ${y - 9}Q${x + 16} ${y - 10} ${x + 14} ${y - 20}Z" fill="${K.metal(g)}" stroke="${tone(g, -0.6)}" stroke-width="1"/><circle cx="${x + 25}" cy="${y - 19.4}" r="1.5" fill="#7c1d16"/><path d="M${x + 17} ${y - 22}L${x + 9} ${y - 27}L${x + 14} ${y - 18}" fill="${g}" stroke="${tone(g, -0.6)}" stroke-width=".9"/>`;
}

// a galleon: the hull steps up aft in quarterdeck, poop and a towering stern with galleries, dips
// at the waist and ends in a low forecastle with a long beakhead. two square-rigged masts and a
// lateen mizzen, with a spritsail under the bowsprit
function galleon(K) {
  const { has } = K;
  const ghost = has(8);
  const c = K.lit(ghost ? '#3d4347' : '#6a4226');
  const wale = tone(c, -0.45);
  const ochre = ghost ? K.lit('#6fa9a6') : K.lit('#c39248');
  const cloth = ghost ? '#8ff8ff' : K.lit('#e8dabb');
  const wood = ghost ? K.lit('#5b6268') : K.wood;
  const edge = ghost ? '#c9fffb' : undefined;
  const op = ghost ? 0.5 : 1;
  const veil = (x) => (ghost ? `<g opacity="${op}">${x}</g>` : x);
  // wales and planks sag along the whole hull, whatever the decks above them do
  const s = K.curve([[40, 148], [150, 170], [270, 178], [380, 173], [452, 162]]);
  let b = '';
  // bowsprit with its spritsail
  b += K.spar(424, 160, 556, 96, 6, 3, wood);
  b += K.line2('M368 18L554 97M369 42L518 114M556 98Q514 150 482 172', 0.8);
  b += veil(K.canvas('M384 42L528 110Q492 126 468 126Q428 84 384 42Z', cloth, { edge }));
  b += K.line2('M514 118V126', 2) + veil(K.canvas('M496 128H532Q537 142 534 154Q514 148 494 154Q491 142 496 128Z', cloth, { edge })) + K.spar(490, 127, 538, 127, 2.4, 2.4, wood);
  // masts
  const mizzen = K.stack(140, 134, 36, { rake: 6, w: 5.4, c: wood, joint: 70 });
  const main = K.stack(262, 178, 4, { rake: 6, w: 7.6, c: wood, joint: 76 });
  const fore = K.stack(374, 156, 14, { rake: 2, w: 7, c: wood, joint: 78 });
  b += K.line2('M256 8L370 80M136 40L254 78', 0.8);
  b += mizzen.g + K.shrouds(137, 72, 134, 16, 8, 4);
  b += veil(K.canvas('M84 40L186 127Q146 130 104 114Q102 76 84 40Z', cloth, { edge, seams: 'M108 62Q124 90 128 121M134 84Q148 104 152 126' }));
  b += K.spar(194, 134, 76, 33, 3.6, 2, wood);
  b += main.g + fore.g + K.shrouds(258, 80, 172, 28, 8, 6) + K.shrouds(373, 82, 152, 22, 8, 5);
  b += K.squares(main.cx, [18, 42, 82, 150], 20, 56, { c: cloth, edge, spar: wood, op });
  b += K.squares(fore.cx, [28, 48, 84, 140], 18, 46, { c: cloth, edge, spar: wood, op });
  b += `<path d="M259 92V138M236 113H282" stroke="${K.goal}" stroke-width="8" opacity="${ghost ? 0.55 : 0.88}" stroke-linecap="butt"/>`;
  if (ghost) b += K.glowEdge('M256 6L262 176M372 14L374 154M368 18L554 97M256 8L370 80M202 150Q260 134 318 150M328 140Q374 128 420 140');
  // round tops
  b += [[main, 76], [fore, 78]].map(([m, y]) => `<path d="M${m.cx(y) - 12} ${y - 9}H${m.cx(y) + 12}L${m.cx(y) + 8} ${y + 2}H${m.cx(y) - 8}Z" fill="${K.paint(wood)}" stroke="${tone(wood, -0.55)}" stroke-width="1"/>`).join('');
  b += K.award(257, 2) + K.cap(256, 3, true) + K.cap(372, 13, true) + K.cap(134, 35, true);
  const lamp = has(7) ? { c: '#5ff2e6', core: '#d9fffb' } : {};
  b += K.lantern(372, 4, lamp) + jolly(K, 34, 50, 102);
  // the castles: one stepped side from the poop to the forecastle, then the beakhead
  const deck = 'M30 100L98 110L100 126L186 140L188 160L330 166L332 148L432 146L438 160L494 154L500 160Q486 172 462 178Q450 196 434 212L414 230Q404 236 392 236H146Q112 230 94 214Q66 190 52 168Q44 140 30 100Z';
  const cp = K.def('galleon', (g) => `<clipPath id="${g}"><path d="${deck}"/></clipPath>`);
  const plank = K.lin(`oak${c}`, [[0, K.hi(c, 0.2)], [0.5, c], [1, tone(c, -0.35)]], 'x1="0" y1="100" x2="0" y2="214"', 'gradientUnits="userSpaceOnUse"');
  const rail = (x1, y1, x2, y2) => { let p = ''; for (const x of span(x1, x2, Math.round((x2 - x1) / 7))) p += `M${x.toFixed(1)} ${(y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)).toFixed(1)}v-8`; return `<path d="${p}" stroke="${ochre}" stroke-width="1.6"/>` + K.spar(x1 - 1, y1 - 8, x2 + 1, y2 - 8, 2.2, 2.2, ochre); };
  b += rail(34, 101, 96, 110) + rail(104, 127, 184, 140) + rail(336, 148, 428, 146) + K.line2('M440 160L496 154M446 166L486 162M452 158V170M464 157V168M476 156V166', 1.8, 1, ochre);
  b += `<path data-part="hull" d="${deck}" fill="${plank}" stroke="${tone(c, -0.65)}" stroke-width="2.2" paint-order="stroke"/><g clip-path="${cp}">
    ${finishArt(K, s, K.wear.finish)}${K.seams(s, [-34, -28, -22, -16, -10, -4, 8, 14, 26, 32, 38], c, 0.7)}
    ${K.strake(s, 0, 5, K.goal)}
    <path d="M28 98L100 108L102 118L30 109Z" fill="${ghost ? K.lit('#2f3a3f') : K.lit('#28506b')}"/><path d="M30 110L101 119M100 128L188 143" stroke="${ochre}" stroke-width="2"/>
    <path d="${K.follow(s, 9)}" stroke="${wale}" stroke-width="3" fill="none"/><path d="${K.follow(s, 24)}" stroke="${wale}" stroke-width="3" fill="none"/>
    <path d="M0 211H600V214H0Z" fill="${K.lit('#1d130c')}"/><path d="M0 214H600V250H0Z" fill="${K.lit('#cfc4ab')}"/>
    <path d="M30 100Q60 160 100 214V236H0V100Z" fill="#04101c" opacity=".16"/>
  </g>`;
  // quarter gallery: two tiers of windows wrapped round the stern, with a carved hood and foot
  const pane = ghost ? '#bffcf6' : K.glassFill();
  const win = (x, y) => `<path d="M${x} ${y}q4 -4 8 0l1.4 10h-8Z" fill="${pane}" stroke="${ochre}" stroke-width="1.3"/><path d="M${x + 4.4} ${y - 1}l.8 11M${x + 0.6} ${y + 4.6}h8.4" stroke="${ochre}" stroke-width=".6"/>`;
  b += `<path d="M36 119L88 126L94 160Q80 168 66 164L54 156Q42 140 36 119Z" fill="${tone(c, -0.18)}" stroke="${ochre}" stroke-width="1.8"/><path d="M44 139L91 145" stroke="${ochre}" stroke-width="2"/>`;
  b += win(43, 125.4) + win(55, 127) + win(67, 128.6) + win(79, 130.2) + win(53, 145) + win(65, 146.6) + win(77, 148.2);
  b += win(112, 134) + win(130, 137) + win(148, 140);
  b += gunports(K, s, 4 - 7 + 20, [118, 146, 174, 202, 230, 258, 286, 314, 342, 370, 398], K.lit(ghost ? '#4f6a6b' : '#8c2f24'));
  b += gunports(K, s, 3 - 8, [204, 232, 260, 288, 316, 344, 372, 400], K.lit(ghost ? '#4f6a6b' : '#8c2f24'));
  // the carved lion at the end of the beak
  b += `<path d="M488 158Q494 146 503 146Q510 147 509 154Q506 162 496 164Z" fill="${K.metal(K.gold)}" stroke="${tone(K.gold, -0.55)}" stroke-width="1"/>`;
  b += K.hung(20, 86, [32, 101], lamp);
  if (has(7)) b += [196, 240, 284, 322].map((x) => K.lantern(x, 152, lamp)).join('');
  b += swivel(K, 112, 118, -1) + swivel(K, 418, 137, 1);
  b += K.hawse(true);
  if (ghost) b += K.bio(80, 460, 220, '#5ff2e6');
  return K.done(b);
}

// ---------- the speed line (danforth anchor) ----------
const outboard = (K, x, y) => {
  const d = K.lit('#22282f');
  return `<path d="M${x - 3} ${y + 14}L${x - 5} ${y + 44}H${x + 3}L${x + 7} ${y + 14}Z" fill="${d}" stroke="#0b0e12" stroke-width=".9"/><path d="M${x - 14} ${y + 44}H${x + 4}V${y + 48}H${x - 14}Z" fill="${d}"/>` +
    `<path d="M${x - 9} ${y + 14}L${x - 10} ${y - 2}Q${x - 9} ${y - 7} ${x - 3} ${y - 8}L${x + 7} ${y - 6}Q${x + 11} ${y - 4} ${x + 10} ${y + 2}L${x + 9} ${y + 14}Z" fill="${K.metal(d)}" stroke="#0b0e12" stroke-width="1"/><path d="M${x - 9.4} ${y + 6}H${x + 9.6}" stroke="${K.goal}" stroke-width="2.6"/>`;
};

// a deep-V sports boat: long pointed foredeck, sharply raked wraparound screen, an open cockpit
// and twin outboards on a flat transom
function speedboat(K) {
  const { has } = K;
  const c = K.white;
  const s = K.curve([[196, 187], [280, 186], [350, 182], [410, 176], [466, 167]]);
  let b = '';
  if (K.wear.masthead) b += K.spar(214, 187, 208, 97, 2, 1.4, K.steel) + K.award(209, 96) + K.cap(208, 96); // no mast, so a staff for the masthead's flags
  if (has(2)) b += `<path d="M306 172Q302 120 290 74" stroke="${K.rigging}" stroke-width="1.7" fill="none"/><path d="M291 78L311 82L294 89Z" fill="${K.goal}" stroke="${tone(K.goal, -0.45)}" stroke-width=".8"/>`;
  b += outboard(K, 186, 184);
  // sun pad, seats, helm, then the screen
  const seat = K.lit('#cbb491');
  b += `<path d="M206 188V181Q208 178 212 178H238Q242 179 242 182V188Z" fill="${K.paint(seat)}" stroke="${tone(seat, -0.45)}" stroke-width=".9"/><path d="M220 178V188M231 178V188" stroke="${tone(seat, -0.35)}" stroke-width=".8"/>`;
  b += [256, 282].map((x) => `<path d="M${x} 188L${x - 5} 167Q${x - 5} 163 ${x} 163Q${x + 4} 163 ${x + 5} 167L${x + 7} 180H${x + 17}V188Z" fill="${K.paint(seat)}" stroke="${tone(seat, -0.45)}" stroke-width=".9"/>`).join('');
  b += `<path d="M308 186L312 172L330 168V186Z" fill="${K.lit('#39424c')}" stroke="${K.dark}" stroke-width=".9"/><path d="M306 170L313 178" stroke="${K.dark}" stroke-width="2.6"/>`;
  b += `<path d="M304 164L322 157Q328 156 332 158L372 180L326 184Z" fill="${K.lit('#5f8fa8')}" fill-opacity=".62" stroke="${tone(K.steel, -0.4)}" stroke-width="1"/><path d="M304 164L322 157Q328 156 332 158L372 180" stroke="${K.metal(K.steel, 'x')}" stroke-width="2.2" fill="none"/><path d="M326 184L322 157" stroke="${K.steel}" stroke-width="1.6"/><path d="M332 163L352 174" stroke="#fff" stroke-width="1.6" opacity=".7"/>`;
  b += `<path d="M396 178L399 170Q425 164 450 163L455 169" stroke="${K.steel}" stroke-width="1.7" fill="none"/><path d="M418 175L419 167M438 171L438 164" stroke="${K.steel}" stroke-width="1.3"/>`;
  const stripes = has(1) ? `<path d="M196 200Q330 199 456 176L450 184Q330 207 196 207Z" fill="${K.goal}"/><path d="M196 209.4Q320 209 440 193" stroke="${K.lit('#1e2a38')}" stroke-width="2" fill="none"/>` : `<path d="M196 201Q330 200 454 178" stroke="${K.goal}" stroke-width="3.4" fill="none"/>`;
  b += K.side(s, 'Q460 176 444 192Q420 214 388 224Q330 232 264 231H198L196 214Z', c, { inner: stripes + `<path d="M196 211Q340 210 434 198" stroke="${tone(c, -0.4)}" stroke-width="1" fill="none" opacity=".8"/>`, under: K.lit('#24425f'), boot: K.lit('#1e2a38'), y0: 172 });
  b += `<path d="${K.follow(s)}" stroke="${K.steel}" stroke-width="1.8" fill="none"/>`;
  if (has(3)) b += K.nav(438, 171, '#4fe08a') + K.spar(200, 187, 200, 158, 1.6, 1.4, K.steel) + K.light(200, 156, '#fff7dd', 2.6);
  b += K.hawse();
  return K.done(b);
}

// a racing trimaran with a solid wing: needle hulls joined by arched beams, a tall two-part wing
// instead of a mainsail and a headsail on the forestay. with foils (tier 5) it lifts clear
function trimaran(K) {
  const { has } = K;
  const foils = has(5);
  const c = K.white;
  const carbon = K.lit('#2b323b');
  const s = K.curve([[84, 187], [200, 187], [340, 185], [476, 178]]);
  const f = K.curve([[132, 193], [260, 197], [380, 196], [464, 188]]);
  const far = K.curve([[150, 181], [280, 182], [452, 176]]);
  let b = '';
  // the far float, seen past the main hull
  b += `<path d="${K.follow(far)}Q430 190 400 192H170Q154 190 150 181Z" fill="${tone(c, -0.3)}" stroke="${tone(c, -0.6)}" stroke-width="1"/>`;
  // rigging, headsail, wing
  b += K.line2('M268 -4L470 178M266 2L96 187M268 40L450 176', 0.8);
  b += K.canvas('M282 22L458 170Q380 176 306 174Q304 90 282 22Z', K.lit('#eef2f4'), { seams: 'M294 58L322 57M302 94L364 92M305 130L408 128' });
  b += `<path d="M458 170Q380 176 306 174L305.6 163Q380 165 444 158Z" fill="${K.goal}"/>`;
  const clear = K.lin('wing', [[0, K.lit('#dfe8ee')], [0.5, K.hi(K.lit('#f4f8fa'), 0.4)], [1, K.lit('#c3d0da')]], 'x');
  b += `<path d="M266 -8Q280 60 290 176H262Q256 70 258 -6Z" fill="${clear}" stroke="${tone(carbon, -0.2)}" stroke-width="1.2"/>`;
  b += `<path d="M256 -4Q254 70 259 176L222 172Q230 80 246 0Z" fill="${clear}" stroke="${tone(carbon, -0.2)}" stroke-width="1.2"/>`;
  b += `<path d="${[12, 32, 52, 72, 92, 112, 132, 152].map((y) => { const t = y / 176; return `M${(245 - 23 * t).toFixed(0)} ${y}H${(256 + 2 * t).toFixed(0)}M${(258 + 3 * t).toFixed(0)} ${y}H${(269 + 20 * t).toFixed(0)}`; }).join('')}" stroke="${carbon}" stroke-width="1.1" opacity=".75"/>`;
  b += `<path d="M266 -8Q280 60 290 176" stroke="${carbon}" stroke-width="3" fill="none"/>`;
  b += `<path d="M233 74L254.6 72V112L227.6 112Z" fill="${K.goal}"/><path d="M257.4 72H277L281 112H257.8Z" fill="${K.goal}"/>`;
  b += K.award(264, -12);
  b += `<path d="M246 175H276L282 189H240Z" fill="${carbon}" stroke="#0b0e12" stroke-width=".9"/>`; // the step the wing turns on
  // main hull, with the crew's cockpit and the arched carbon beams reaching out to the near float
  b += K.side(s, `Q466 190 450 ${foils ? 200 : 214}Q440 ${foils ? 208 : 222} 420 ${foils ? 208 : 223}H112Q92 ${foils ? 206 : 220} 84 198Z`, c, { inner: K.strake(s, 3, 3.6, K.goal), under: foils ? c : K.lit('#3a4450'), boot: foils ? c : carbon, y0: 172 });
  b += `<path d="M150 188L160 180H214L222 188Z" fill="${carbon}" stroke="#0d1115" stroke-width=".9"/>`;
  b += [168, 186, 204].map((x) => `<circle cx="${x}" cy="172" r="3.6" fill="${K.lit('#e8b48c')}"/><path d="M${x - 4.4} 184V178Q${x} 173 ${x + 4.4} 178V184Z" fill="${K.goal}" stroke="${tone(K.goal, -0.5)}" stroke-width=".7"/><path d="M${x - 3.8} 171.6a3.8 3.8 0 0 1 7.6 0Z" fill="${carbon}"/>`).join('');
  b += [[176, 166], [352, 362]].map(([x0, x1]) => `<path d="M${x0} 184Q${(x0 + x1) / 2} 178 ${x1 + 14} 200L${x1 - 10} 200Q${(x0 + x1) / 2 - 8} 188 ${x0 - 14} 190Z" fill="${K.metal(carbon)}" stroke="#0b0e12" stroke-width="1"/>`).join('');
  b += `<path d="M180 192L352 192L352 196L180 196Z" fill="${carbon}" opacity=".28"/>`;
  if (foils) {
    // surface-piercing daggerfoils and the rudder's T-foil, half out of the water as she flies
    const blade = (d) => `<path d="${d}" stroke="#0b0e12" stroke-width="7" fill="none"/><path d="${d}" stroke="${K.lit('#5a6672')}" stroke-width="4.6" fill="none"/>`;
    b += blade('M318 200Q326 226 300 244H270') + blade('M106 200L100 244') + `<path d="M80 246H122" stroke="#0b0e12" stroke-width="6"/><path d="M80 246H122" stroke="${K.lit('#5a6672')}" stroke-width="3.6"/>`;
  }
  b += K.side(f, `Q452 200 436 ${foils ? 208 : 222}H160Q138 ${foils ? 206 : 220} 132 193Z`, c, { inner: K.strake(f, 2.4, 6, K.goal) + `<path d="M330 230L350 190H362L342 230Z" fill="${carbon}"/>`, under: foils ? c : K.lit('#3a4450'), boot: foils ? c : carbon, y0: 182 });
  if (foils) b += `<path d="M40 226Q90 214 104 224Q92 230 40 226ZM236 226Q296 212 322 224Q300 231 236 226Z" fill="#fff" opacity=".85"/>` + [[70, 216], [84, 212], [262, 215], [282, 210], [298, 214]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff" opacity=".9"/>`).join('');
  if (has(3)) b += K.nav(448, 181, '#4fe08a') + K.light(92, 184, '#fff7dd', 2.4);
  b += K.hawse();
  return foils ? `<g transform="translate(0 -12)">${K.done(b)}</g>` : K.done(b);
}

// a motor yacht: raked bow and long clear foredeck, decks that step back aft over open terraces,
// continuous dark glass, a bathing platform and a mast carrying domes
function superyacht(K) {
  const { has } = K;
  const gold = has(8);
  const c = K.white;
  const trim = gold ? K.gold : K.steel;
  const s = K.curve([[46, 194], [96, 192], [180, 188], [300, 183], [400, 174], [488, 161]]);
  let b = '';
  if (gold) b += `<path d="M-6 216Q26 205 56 211L60 217Q24 221 -6 216Z" fill="#c8fdff" opacity=".85" class="lamp-glow"/><path d="M4 210Q28 202 52 208" stroke="#fff" stroke-width="2.4" opacity=".9" fill="none"/>`;
  // mast on the sun deck
  b += K.block('M222 118L232 92H250L254 118Z', gold ? K.gold : c) + K.spar(240, 92, 240, 58, 2.6, 1.6, K.steel);
  b += `<path d="M214 100H268" stroke="${gold ? K.gold : c}" stroke-width="4"/><path d="M214 102.4H268" stroke="${tone(c, -0.45)}" stroke-width=".8"/>` + K.dome(219, 92, 6) + K.dome(262, 92, 6) + radarBar(K, 240, 80, 13);
  b += K.award(241.3, 55) + K.cap(240, 57, gold);
  // roof over the sun deck, on its posts
  b += K.block('M164 122L170 117H296Q306 118 314 123Z', c) + K.line2('M182 123L178 138M210 123V138', 2, 1, trim);
  // bridge deck
  b += K.block('M220 140V123H306Q320 126 330 140Z', c) + K.glazing('M224 126H305Q314 129 321 137H224Z', [242, 262, 282, 300], 126, 137);
  // upper deck
  b += K.block('M146 141L152 137H334Q346 139 356 144L352 146H146Z', c) + K.block('M180 162V146H338Q356 150 368 162Z', c);
  b += K.glazing('M186 148.6H338Q350 152 358 159H186Z', [208, 230, 252, 274, 296, 318, 338], 148.6, 159) + K.line2('M156 146V162', 2, 1, trim);
  // main deck
  b += K.block('M104 164L112 159H374Q390 162 402 167L396 169H104Z', c) + K.block('M146 190V169H380Q400 172 414 180L410 184Z', c);
  b += K.glazing('M152 171.4H378Q392 174 402 179L398 181Q300 183 152 184Z', [176, 200, 224, 248, 272, 296, 320, 344, 368], 171.4, 183) + K.line2('M114 169V190M130 169V190', 2, 1, trim);
  if (gold) b += `<path d="M164 121.6H310M146 141.6H352M104 164.4H398" stroke="${K.gold}" stroke-width="2.2"/>`;
  // glass rails and loungers on the terraces
  b += `<path d="M150 137V130H216M108 159V152H178" stroke="${trim}" stroke-width="1.4" fill="none"/><path d="M150 131H216V137H150ZM108 153H178V159H108Z" fill="${K.lit('#9fd0e6')}" opacity=".45"/>`;
  b += K.railing(s, 416, 482, { step: 11, h: 7, c: trim });
  b += `<path d="M60 193L66 185H96L100 192Z" fill="${K.paint(K.lit('#cbb491'))}" stroke="${tone(K.lit('#cbb491'), -0.45)}" stroke-width=".8"/>`;
  b += `<path d="M22 205H56V209H22Z" fill="${K.wood}" stroke="${tone(K.wood, -0.5)}" stroke-width=".8"/>` + K.line2('M30 205V198M30 198H46', 1.2, 1, trim);
  const windows = `<path d="${K.follow(s, 11, 210, 392)}L386 ${s(386) + 18}${K.follow(s, 18, 210, 386).slice(1).split('L').reverse().map((p) => `L${p}`).join('')}Z" fill="${K.tintedFill()}"/>` + [240, 270, 300, 330, 360].map((x) => `<path d="M${x} ${s(x) + 10}v9" stroke="${c}" stroke-width="1.6"/>`).join('');
  b += K.side(s, 'Q478 188 464 204L456 214Q470 215 468 222Q460 230 440 231H84Q58 226 50 212L38 206Z', c, {
    inner: windows + K.strake(s, 3.6, 3, K.goal) + (gold ? K.strake(s, 7.6, 1.6, K.gold) : ''), under: K.lit('#24425f'), boot: K.lit('#1e2a38'), y0: 166,
  });
  if (has(3)) b += K.nav(330, 143, '#4fe08a') + K.light(48, 190, '#fff7dd', 2.4);
  if (has(7)) b += K.bio(60, 470, 222, '#6fe6ff') + span(80, 440, 9).map((x) => K.light(+x.toFixed(0), 220, '#8ff8ff', 2)).join('');
  b += K.hawse(gold);
  return K.done(b);
}

// ---------- the steam line (plough anchor) ----------
const smoke = (K, x, y) => [0, 1, 2].map((i) => `<circle class="smoke" cx="${x - i * 11}" cy="${y - i * 12}" r="${7 + i * 2}" fill="${K.lit('#e6e8ea')}" opacity=".75" style="animation-delay:${-i * 1.2}s"/>`).join('');
// a brass bell hanging from a bracket. (bx, by) is where the bracket is bolted on
const bell = (K, x, y, bx, by) => `<path d="M${bx} ${by}L${x} ${y - 9}V${y - 6}M${bx} ${by + 6}L${(x + bx) / 2} ${(y - 9 + by) / 2}" stroke="${tone(K.brass, -0.45)}" stroke-width="1.7" fill="none"/><path d="M${x - 6.4} ${y + 4}Q${x - 4.6} ${y + 1} ${x - 4.4} ${y - 2}Q${x - 4} ${y - 7} ${x} ${y - 7}Q${x + 4} ${y - 7} ${x + 4.4} ${y - 2}Q${x + 4.6} ${y + 1} ${x + 6.4} ${y + 4}Z" fill="${K.metal(K.brass, 'x')}" stroke="${tone(K.brass, -0.55)}" stroke-width=".9"/><circle cx="${x}" cy="${y + 5.4}" r="1.6" fill="${tone(K.brass, -0.4)}"/>`;
// a brass steam whistle clamped to the front of a funnel, with a puff from it
const whistle = (K, x, y) => K.spar(x - 5, y + 14, x, y + 14, 2, 2, K.brass) + K.spar(x, y + 14, x, y, 3.6, 3.6, K.brass) + `<path d="M${x - 3.4} ${y + 1}H${x + 3.4}M${x - 2.6} ${y + 6}H${x + 2.6}" stroke="${tone(K.brass, -0.5)}" stroke-width="1.2"/><path d="M${x + 1} ${y - 4}q5 -4 9 -1q5 -5 9 0q-3 5 -9 3q-5 3 -9 -2Z" fill="${K.lit('#f2f4f5')}" opacity=".85"/>`;
const tyre = (K, x, y) => `<path d="M${x} ${y - 13}V${y - 5}" stroke="${K.steel}" stroke-width="1.2"/><circle cx="${x}" cy="${y}" r="5.6" fill="none" stroke="${K.lit('#15181c')}" stroke-width="4"/><path d="M${x - 5} ${y - 3}a6 6 0 0 1 6 -3" stroke="${K.L.key}" stroke-width=".9" opacity=".4" fill="none"/>`;

// a harbour tug: strong sheer from a high bow to a low towing deck, the house well forward, a tall
// funnel behind it, a thick rope fender round the bow and tyres along the side
function tug(K) {
  const { has } = K;
  const brass = has(1);
  const c = K.lit('#25303b');
  const buff = K.lit('#d3a457');
  const s = K.curve([[186, 188], [240, 193], [300, 190], [380, 176], [460, 156]]);
  let b = '';
  // mast
  b += K.spar(312, 153, 312, 58, 3.8, 2.2, buff) + K.spar(300, 82, 324, 82, 2, 2, buff) + K.line2('M312 62L456 158M312 62L206 190', 0.7);
  b += K.award(313.4, 54) + K.cap(312, 56, brass);
  // funnel, with its casing
  b += K.block('M244 192V168H300V190Z', K.white) + K.deckEdge(242, 300, 166, K.white);
  b += `<path d="M256 167L252 100H282L284 167Z" fill="${K.paint(buff, 'x')}" stroke="${tone(buff, -0.5)}" stroke-width="1.1"/><path d="M252 100H282L282.4 112H252.8Z" fill="${K.dark}"/><path d="M250 99.4H284" stroke="${K.dark}" stroke-width="3"/>`;
  if (has(2)) b += `<path d="M253.2 118H282.6L283 134H254.2Z" fill="${K.goal}" stroke="${tone(K.goal, -0.45)}" stroke-width=".7"/><path d="M253 117.4H282.6M254.2 134.6H283" stroke="${K.white}" stroke-width="1.6"/>`;
  if (brass) b += whistle(K, 290, 108);
  // house and wheelhouse
  b += K.block('M294 191V154H384L388 174Z', K.lit('#a34a35')) + K.deckEdge(290, 390, 152, K.white);
  b += K.block('M312 151V122H370V151Z', K.white) + K.glazing('M316 127H366V139H316Z', [328, 341, 354], 127, 139, { tinted: false });
  b += `<path d="M306 121H376" stroke="${K.goal}" stroke-width="5"/><path d="M306 119H376" stroke="${K.L.key}" stroke-width="1" opacity=".6"/>`;
  b += K.scuttles([322, 340, 358, 374], 166, 3.2, { brass }) + K.door(300, 188, 20, K.lit('#7c3a2a'));
  b += K.railing(K.flat(152), 372, 388, { step: 8, h: 7 });
  if (brass) b += bell(K, 384, 134, 370, 126);
  // towing gear on the after deck
  b += `<path d="M206 192V180M216 193V180M202 183H220" stroke="${K.dark}" stroke-width="3.4"/><path d="M230 192V184H242V193Z" fill="${K.steel}" stroke="${K.dark}" stroke-width=".9"/><circle cx="236" cy="183" r="6" fill="${K.lit('#c9a56a')}" stroke="${K.dark}" stroke-width=".9"/><path d="M232 181q4 -2 8 0M231.4 184q5 -2 9.400 0" stroke="${K.dark}" stroke-width=".7" fill="none"/>`;
  if (has(3)) b += K.hung(238, 154, [246, 167]) + K.hung(400, 142, [388, 153]);
  const red = K.lit('#a5382c');
  b += K.side(s, 'Q458 182 446 208L436 226Q428 234 400 235H232Q212 230 204 214Q190 206 186 188Z', c, { inner: K.strake(s, 10, 3.4, K.goal), under: red, y0: 160 });
  // rubbing strake, and the rope pudding over the bow
  const rubber = K.lit('#191d21');
  b += `<path d="${K.follow(s, 5, 186, 436)}" stroke="${rubber}" stroke-width="6" fill="none"/><path d="${K.follow(s, 3.4, 188, 434)}" stroke="${K.L.key}" stroke-width=".8" opacity=".35" fill="none"/>`;
  b += `<path d="M424 167Q446 163 461 157Q462 172 456 186" stroke="${tone(K.lit('#8a6f4a'), -0.5)}" stroke-width="12" fill="none"/><path d="M424 167Q446 163 461 157Q462 172 456 186" stroke="${K.lit('#a78a5e')}" stroke-width="9" fill="none"/><path d="M430 161l4 10M438 159l5 10M446 156l6 9M465 160l-9 3M466 168l-10 1M464 176l-9 -1M461 183l-8 -3" stroke="${tone(K.lit('#8a6f4a'), -0.35)}" stroke-width="1.1"/>`;
  b += [218, 250, 282, 314, 346].map((x) => tyre(K, x, +(s(x) + 15).toFixed(1))).join('');
  b += K.hawse(brass);
  return K.done(b);
}

// a river side-wheeler: a shallow hull barely above the water, open galleries on slim posts, the
// pilothouse on top, a big paddle box amidships with the floats in the water, and tall crowned
// chimneys side by side ahead of it
function paddleSteamer(K) {
  const { has } = K;
  const c = K.lit('#f0ece2');
  const w = K.white;
  const red = K.lit('#b23a2e');
  const shade = K.lit('#5c6b74');
  const s = K.curve([[40, 194], [160, 199], [300, 199], [400, 197], [480, 188]]);
  let b = '';
  // jackstaff at the bow
  b += K.spar(462, 192, 462, 82, 3, 1.6, K.wood) + K.award(463, 80) + K.cap(462, 81, true);
  // chimneys, a pair (the far one a little behind), with flared iron crowns and a spreader bar
  const black = K.lit('#262b31');
  const stack = (x, k) => {
    const col = tone(black, k);
    return `<path d="M${x - 6} 126V30H${x + 6}V126Z" fill="${K.metal(col, 'x')}" stroke="${tone(col, -0.5)}" stroke-width="1"/><path d="M${x - 6} 40L${x - 11} 25L${x - 7} 29L${x - 4} 23L${x} 29L${x + 4} 23L${x + 7} 29L${x + 11} 25L${x + 6} 40Z" fill="${K.gold}" stroke="${tone(K.gold, -0.55)}" stroke-width=".9"/><path d="M${x - 6} 62H${x + 6}V73H${x - 6}Z" fill="${K.goal}"/><path d="M${x - 7} 61.6H${x + 7}M${x - 7} 73.4H${x + 7}" stroke="${K.gold}" stroke-width="1.6"/>`;
  };
  if (has(5)) b += smoke(K, 334, 22) + smoke(K, 358, 22);
  b += stack(358, 0.12) + K.spar(334, 52, 358, 52, 2, 2, K.gold) + stack(334, 0);
  if (has(1)) b += whistle(K, 372, 96) + K.spar(364, 110, 372, 110, 2, 2, K.brass);
  // pilothouse and the texas under it
  b += K.block('M268 108V82H306V108Z', w) + K.glazing('M272 87H302V99H272Z', [282, 292], 87, 99, { tinted: false }) + `<path d="M263 82L268 76H306L311 82Z" fill="${K.goal}" stroke="${tone(K.goal, -0.45)}" stroke-width=".9"/><path d="M287 76V68" stroke="${K.gold}" stroke-width="1.8"/><circle cx="287" cy="67" r="2.2" fill="${K.gold}"/>`;
  b += K.block('M186 126V110H318V126Z', w) + K.panes(196, 114.6, 114, 7, 9) + K.deckEdge(180, 324, 107.6, w);
  // galleries: a roof edge, dark recess with doors, turned posts, and a fretwork rail
  const gallery = (x1, x2, top, bot) => {
    let posts = '';
    let fret = '';
    let doors = '';
    const n = Math.round((x2 - x1) / 15);
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n;
      posts += `M${x.toFixed(1)} ${top}V${bot}`;
      if (i < n) {
        const m = (x2 - x1) / n;
        fret += `M${x.toFixed(1)} ${top + 5}Q${(x + m / 2).toFixed(1)} ${top + 0.6} ${(x + m).toFixed(1)} ${top + 5}`;
        doors += `<rect x="${(x + m / 2 - 2.8).toFixed(1)}" y="${top + 6}" width="5.6" height="${bot - top - 6}" fill="${K.night ? '#ffd68a' : i % 2 ? K.lit('#8fb0bf') : K.lit('#7a4a38')}"/>`;
      }
    }
    let bal = '';
    for (let x = x1 + 3; x < x2; x += 3.8) bal += `M${x.toFixed(1)} ${bot - 7}V${bot}`;
    return `<rect x="${x1}" y="${top}" width="${x2 - x1}" height="${bot - top}" fill="${tone(w, -0.2)}"/><rect x="${x1}" y="${top}" width="${x2 - x1}" height="5" fill="${shade}" opacity=".45"/>${doors}<path d="${bal}" stroke="${w}" stroke-width="1"/><path d="M${x1} ${bot - 7}H${x2}" stroke="${w}" stroke-width="1.7"/><path d="${posts}" stroke="${w}" stroke-width="2.2"/><path d="${fret}" stroke="${w}" stroke-width="1.7" fill="none"/>`;
  };
  b += gallery(84, 402, 130, 160) + K.deckEdge(76, 414, 126.4, w, 3.6);
  b += `<path d="M78 126H412" stroke="${K.gold}" stroke-width="1.2"/>` + K.railing(K.flat(126), 84, 182, { step: 9, h: 6 }) + K.railing(K.flat(126), 372, 410, { step: 9, h: 6 });
  b += gallery(64, 424, 164, 197) + K.deckEdge(56, 436, 160.4, w, 3.6) + `<path d="M58 160H434" stroke="${K.goal}" stroke-width="2.4"/>`;
  // landing stage slung out over the bow
  b += K.spar(430, 194, 446, 146, 2.6, 1.8, K.wood) + K.line2('M446 147L494 176M446 147L434 178', 0.8) + K.spar(424, 184, 502, 176, 3.4, 3, K.wood);
  b += K.side(s, 'Q474 204 452 214Q440 224 414 225H76Q52 222 44 210Z', c, { inner: K.strake(s, 3, 3, K.goal), under: red, boot: K.lit('#2a3138'), y0: 184 });
  // the wheel, dipping its floats, then the box over its upper half
  const cx = 204;
  const cy = 192;
  let floats = '';
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16;
    const p = (r, o) => `${(cx + r * Math.cos(a) - o * Math.sin(a)).toFixed(1)} ${(cy + r * Math.sin(a) + o * Math.cos(a)).toFixed(1)}`;
    floats += `<path d="M${p(6, 0)}L${p(40, 0)}" stroke="${tone(red, -0.25)}" stroke-width="1.8"/><path d="M${p(31, 0)}L${p(42, 0)}" stroke="${red}" stroke-width="5"/>`;
  }
  b += `<circle cx="${cx}" cy="${cy}" r="43" fill="${K.lit('#27323b')}"/>${floats}<circle cx="${cx}" cy="${cy}" r="30" fill="none" stroke="${red}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="5" fill="${K.gold}"/>`;
  b += `<path d="M${cx - 50} ${cy + 4}V${cy}A50 50 0 0 1 ${cx + 50} ${cy}V${cy + 4}Z" fill="${w}" stroke="${tone(w, -0.5)}" stroke-width="1.4"/>`;
  let rays = '';
  for (let i = 1; i < 12; i++) {
    const a = Math.PI + (Math.PI * i) / 12;
    rays += `M${(cx + 19 * Math.cos(a)).toFixed(1)} ${(cy + 19 * Math.sin(a)).toFixed(1)}L${(cx + 40 * Math.cos(a)).toFixed(1)} ${(cy + 40 * Math.sin(a)).toFixed(1)}`;
  }
  b += `<path d="${rays}" stroke="${K.lit('#3a4a55')}" stroke-width="4.4"/><path d="M${cx - 45} ${cy}A45 45 0 0 1 ${cx + 45} ${cy}" stroke="${K.goal}" stroke-width="4" fill="none"/><path d="M${cx - 16} ${cy + 1}A16 16 0 0 1 ${cx + 16} ${cy + 1}Z" fill="${K.gold}" stroke="${tone(K.gold, -0.5)}" stroke-width=".9"/>` + K.star(cx, cy - 5, 6, K.white) + K.deckEdge(cx - 54, cx + 54, cy + 2, w, 4);
  b += K.foam(cx - 78, cx - 26, 0.8);
  if (has(1)) b += bell(K, 330, 142 - 20, 324, 110);
  if (has(3)) b += K.hung(48, 150, [58, 161]) + K.hung(426, 116, [413, 127]);
  b += K.hawse(true);
  return K.done(b);
}

// a polar icebreaker: a heavy high-sided red hull whose stem slopes away under water so the bow
// rides up on the ice, a tall block of accommodation forward with the bridge across the top and a
// lookout mast, then funnels, crane and a helicopter deck aft
function icebreaker(K) {
  const { has } = K;
  const gold = has(8);
  const brass = has(1);
  const red = K.lit('#bf3527');
  const w = K.white;
  const buff = K.lit('#d3a457');
  const s = K.curve([[40, 182], [170, 182], [230, 179], [340, 168], [482, 150]]);
  let b = '';
  if (has(7)) b += K.beam(372, 76, 20, 260, '#bfe9ff') + K.beam(286, 76, 162, 240, '#bfe9ff');
  // the lookout mast with its enclosed conning top
  b += K.lattice(318, 82, 34, 15, 8, buff) + K.block('M308 40V28H330V40Z', w) + K.glazing('M311 30.500H327V36.500H311Z', [319], 30.5, 36.5) + K.spar(318, 28, 318, 8, 2, 1.3, buff) + K.spar(302, 52, 334, 52, 2, 2, buff) + radarBar(K, 336, 46, 11);
  b += K.award(319, 4) + K.cap(318, 6, brass);
  // funnel, standing on the after end of the house
  if (has(5)) b += smoke(K, 238, 84);
  b += K.block('M214 180V136H290V178Z', w) + K.deckEdge(211, 292, 134, w);
  b += K.block('M222 135L218 90H254L262 135Z', buff) + `<path d="M218 90H254L255.6 99H218.8Z" fill="${K.dark}"/><path d="M219.800 107H257L259 121H221Z" fill="${gold ? K.lin('aurora', [[0, '#7dffb2'], [0.5, '#5fd2ff'], [1, '#b07dff']], 'x') : K.goal}"/>`;
  if (gold) b += K.star(239, 114, 7);
  if (brass) b += whistle(K, 268, 100);
  // helicopter deck and hangar, crane between
  b += K.block('M176 182V152H216V180Z', w) + `<rect x="181" y="158" width="28" height="23" fill="${K.lit('#33424f')}" stroke="${tone(w, -0.5)}" stroke-width=".8"/><path d="M181 164H209M181 170H209M181 176H209" stroke="${tone(K.steel, -0.35)}" stroke-width=".8"/>`;
  b += K.line2('M60 182V170M92 182V170M124 182V170M156 182V170', 2.4, 1, tone(K.steel, -0.25)) + K.block('M44 164H172V170H50Z', K.steel) + `<path d="M46 163.500H170" stroke="${K.lit('#3d6b52')}" stroke-width="2.4"/><path d="M80 162.600H134" stroke="${K.lit('#f2c230')}" stroke-width="1.3"/>`;
  b += helicopter(K, 106, 161);
  b += crane(K, 196, 152, [178, 112], [140, 116], { hook: 12, s: 0.9 });
  // accommodation, five decks, straight-fronted
  b += K.block('M262 178V146H390L398 164Z', w) + K.deckEdge(260, 394, 144, w);
  b += K.block('M268 145V126H384L388 145Z', w) + K.deckEdge(266, 387, 124, w);
  b += K.block('M272 125V106H380L383 125Z', w) + K.deckEdge(270, 383, 104, w);
  b += K.block('M282 105V82H380L376 105Z', w) + K.glazing('M287 86.500H377.4L375.6 96H287Z', [299, 311, 323, 335, 347, 359, 369], 86.5, 96);
  b += K.deckEdge(276, 390, 79.4, w, 3.6) + `<path d="M356 105H392V101H356Z" fill="${w}" stroke="${tone(w, -0.45)}" stroke-width=".8"/>`;
  b += K.scuttles(span(284, 374, 8), 115, 1.8, { brass }) + K.scuttles(span(280, 378, 9), 135, 1.8, { brass }) + K.scuttles(span(274, 384, 9), 155, 1.8, { brass });
  b += `<path d="M274 141Q275 132 284 132H298Q305 133 305 141Z" fill="${K.lit('#ee8427')}" stroke="${tone(K.lit('#ee8427'), -0.5)}" stroke-width=".9"/>`;
  if (brass) b += bell(K, 404, 128, 386, 118);
  b += K.hung(256, 118, [268, 127]) + K.hung(168, 140, [177, 153]);
  if (has(7)) b += K.lamp(366, 76, 1) + K.lamp(292, 76, -1);
  b += K.railing(s, 402, 476, { step: 11, h: 7 });
  // the ice belt along the waterline, and the ice knife (gold for the flagship)
  const belt = `<path d="M0 199H600V211H0Z" fill="${K.lit('#8f2a20')}" opacity=".85"/><path d="M0 199H600" stroke="${tone(red, -0.4)}" stroke-width="1"/>`;
  const plates = `<path d="M110 184V212M180 184V212M250 180V212M320 172V212M390 164V212" stroke="${tone(red, -0.35)}" stroke-width=".7" opacity=".7"/>`;
  const prow = gold ? `<path d="M483 149Q485 168 475 184L446 213Q420 236 384 238Q418 222 438 200Q458 178 462 152Z" fill="${K.metal(K.gold, 'x')}" stroke="${tone(K.gold, -0.5)}" stroke-width="1"/>` + [[474, 160], [470, 174], [460, 188], [448, 201]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="${tone(K.gold, -0.5)}"/>`).join('') : '';
  b += K.side(s, 'Q484 168 474 184L446 213Q420 236 376 238H96Q62 234 50 220Q40 212 40 182Z', red, { inner: plates + belt + K.strake(s, 3.4, 4, K.goal), under: K.lit('#5b2a26'), boot: K.lit('#eef2f4'), y0: 154 });
  if (prow) b += prow;
  b += `<text x="92" y="196" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="10" letter-spacing="3" fill="${K.lettering}">ANCHOR</text>`;
  b += K.hawse(brass);
  return K.done(b);
}
const helicopter = (K, x, y) => {
  const o = K.lit('#e2552f');
  return `<path d="M${x - 14} ${y}H${x + 16}M${x - 7} ${y - 1}L${x - 4} ${y - 5}M${x + 9} ${y - 1}L${x + 6} ${y - 5}" stroke="${K.dark}" stroke-width="1.3"/><path d="M${x - 6} ${y - 14}L${x - 34} ${y - 14}L${x - 38} ${y - 20}L${x - 40} ${y - 11}L${x - 8} ${y - 8}Z" fill="${o}" stroke="${tone(o, -0.5)}" stroke-width=".9"/><path d="M${x - 10} ${y - 5}Q${x - 14} ${y - 17} ${x} ${y - 18}Q${x + 14} ${y - 17} ${x + 18} ${y - 8}Q${x + 18} ${y - 4} ${x + 12} ${y - 4}Z" fill="${K.paint(o)}" stroke="${tone(o, -0.5)}" stroke-width=".9"/><path d="M${x + 5} ${y - 16}Q${x + 13} ${y - 14} ${x + 16} ${y - 8}H${x + 6}Z" fill="${K.tintedFill()}"/><path d="M${x} ${y - 18}V${y - 22}M${x - 26} ${y - 22}H${x + 28}" stroke="${K.rigging}" stroke-width="1.3"/>`;
};

// ---------- the yard: which drawing each path uses at each class ----------
// `hawse` is how high above the waterline (y 214) each ship carries its hawse pipe, just behind the
// stem. scene.js hangs the anchor chain from the same spot, so the two can't drift apart
const CLASSES = {
  classic: [[sloop, 186], [brigantine, 190], [clipper, 195]],
  navy: [[patrolBoat, 183], [destroyer, 190], [battleship, 193]],
  mushroom: [[trawler, 177], [researchVessel, 178], [mothership, 174]],
  grapnel: [[pirateSloop, 189], [raider, 187], [galleon, 187]],
  danforth: [[speedboat, 184], [trimaran, 191], [superyacht, 182]],
  plough: [[tug, 182], [paddleSteamer, 203], [icebreaker, 172]],
};
const classOf = (style, tier) => (CLASSES[lineOf(style)] ?? CLASSES.classic)[classAt(tier)];

/** where the chain leaves the bow of this goal's ship */
export function hawseFor(style = 'classic', tier = 0) {
  const [draw, y] = classOf(style, tier);
  return { x: AX, y: draw === trimaran && tier >= 5 ? y - 12 : y }; // up on its foils
}

/** the light on the water behind this goal's ship. drawn over the sea, not with the ship */
export const wakeOf = (style, tier, level, uid) => wakeArt(level, { ...(classAt(tier) ? {} : { from: 190, to: 460 }), uid });

/** the anchor chain, as lines with no ends set. it shows the goal's streak: steel, every third link
 * gold from 7 days, all of them from 30. at: the ends, for a chain that never moves */
export function chainArt(flourish = 0, at = '') {
  const lines = (dark, light, [link, gap]) =>
    `<line ${at} stroke="${dark}" stroke-width="7" stroke-dasharray="9 ${gap}" stroke-linecap="round"/><line ${at} stroke="${light}" stroke-width="2.6" stroke-dasharray="4 ${link}" stroke-dashoffset="-6"/>`;
  const gold = (every) => lines('#a06a18', '#ffdc7a', every);
  if (flourish > 1) return gold([9, 4]);
  return lines('#4b5d6e', '#8a9cab', [9, 4]) + (flourish ? gold([35, 30]) : '');
}

/** the goal's ship. style is the goal's anchor style, tier 0-8, wear what it has
 * mastered: { finish, wake, masthead }, each 0-3 (scene/mastery.js) */
export function ship(color, { style = 'classic', tier = 0, ...opts } = {}) {
  const [draw, hawseY] = classOf(style, tier);
  return draw(kit(color, { ...opts, tier, hawseY }));
}

/** a small picture of a ship, for the Shipyard and Progress: no rocking. water draws the
 * sea over the hull, flourish (0-2) hangs the anchor chain in it, and close crops in on the small starter ships so their fittings can be seen */
export function shipSvg(color, { style = 'classic', tier = 0, flourish = null, tod = 'day', uid = 'yard', width, height, water = false, close = false, wear = {} } = {}) {
  const size = width ? ` width="${width}" height="${height ?? Math.round(width / 2)}"` : '';
  const sea = water ? `<path class="yard-water" d="M-400 ${WL}H1000V400H-400Z" opacity=".82"/>` : '';
  const pipe = hawseFor(style, tier);
  const chain = water && flourish != null ? chainArt(flourish, `x1="${pipe.x}" y1="${pipe.y + 2}" x2="${pipe.x}" y2="400"`) : '';
  const top = wear.masthead ? 14 : 0; // room for what's flown above the mast
  const box = close ? [148, -14 - top, 420, 254 + top] : [4, -32 - top, 580, 290 + top];
  return `<svg viewBox="${box.join(' ')}"${size} aria-hidden="true">${ship(color, { style, tier, tod, uid, wear })}${sea}${wakeOf(style, tier, wear.wake, `${uid}${++vessels}`)}${chain}</svg>`;
}
