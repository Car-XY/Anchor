// mastery: what a boat wears on top of its tier (lib/progression.js MASTERY). it's drawn over any
// ship, so ships.js only says where the hull, the masthead and the waterline are. the moving parts
// are css animations in main.css, which hold still under reduced motion
import { tone } from '../anchors/anchors.js';

const WL = 214; // the waterline, as in ships.js

/** the finish on the topsides, inside the hull's clip. K is the shipwright's kit, s the hull's sheer */
export function finishArt(K, s, level) {
  if (!level) return '';
  const fill = (paint, op) => `<path d="M-40 60H640V${WL}H-40Z" fill="${paint}" opacity="${op}"/>`;
  // a long reflection that follows the deck edge, brightest toward the bow
  const gleam = (off, w, op) => `<path d="${K.follow(s, off)}" stroke="${K.lin('gleam', [[0, '#fff', 0], [0.45, '#fff', 0.5], [0.82, '#fff', 1], [1, '#fff', 0.2]], 'x')}" stroke-width="${w}" opacity="${op}" fill="none"/>`;
  if (level === 1) {
    const deep = K.lit('#1a1220');
    return fill(tone(K.goal, -0.38), 0.86) + fill(K.lin('lacquer', [[0, deep, 0], [0.55, deep, 0.1], [1, deep, 0.6]], `x1="0" y1="150" x2="0" y2="${WL}"`, 'gradientUnits="userSpaceOnUse"'), 1) + gleam(8, 3.4, 0.75) + gleam(15, 1.2, 0.5);
  }
  if (level === 2) {
    const pearl = ['#fdeef4', '#d9f2e9', '#e4dcfb', '#fdf0d8', '#d3eafa', '#fdeef4'].map((c, i) => [i / 5, K.lit(c)]);
    return fill(K.lin('pearl', pearl, 'x1="0" y1="150" x2="118" y2="196"', 'gradientUnits="userSpaceOnUse" spreadMethod="repeat"'), 0.94)
      + fill(K.lin('nacre', [[0, '#5b4f8a', 0], [1, '#5b4f8a', 0.34]], `x1="0" y1="165" x2="0" y2="${WL}"`, 'gradientUnits="userSpaceOnUse"'), 1) + gleam(8, 4, 0.9);
  }
  const lights = ['#2fe0a2', '#2bb6f0', '#7c5cf2', '#e06bc4', '#7c5cf2', '#2bb6f0', '#2fe0a2'].map((c, i) => [i / 6, c]);
  // the lights are two tiles wide and slide by exactly one, so the loop can't be seen
  return fill('#12183a', 0.95) + `<g class="aurora"><path d="M-40 60H1040V${WL}H-40Z" fill="${K.lin('aurora-hull', lights, 'x1="0" y1="140" x2="400" y2="140"', 'gradientUnits="userSpaceOnUse" spreadMethod="repeat"')}" opacity=".8"/></g>`
    + fill(K.lin('dusk-hull', [[0, '#0a0f2c', 0], [1, '#0a0f2c', 0.55]], `x1="0" y1="165" x2="0" y2="${WL}"`, 'gradientUnits="userSpaceOnUse"'), 1) + gleam(8, 2.6, 0.7);
}

/** flown from the masthead at (x, y) */
export function mastheadArt(K, x, y, level) {
  if (level === 1) {
    const d = `M${x} ${y - 3}Q${x + 34} ${y - 9} ${x + 66} ${y - 1}T${x + 118} ${y + 2}Q${x + 94} ${y + 8} ${x + 66} ${y + 5}T${x} ${y + 9}Z`;
    return `<path class="pennant" d="${d}" fill="${K.lin('voyage', [[0, K.lit('#fbf6ea')], [0.2, K.lit('#fbf6ea')], [0.2, K.goal], [1, tone(K.goal, -0.12)]], 'x')}" stroke="${tone(K.goal, -0.45)}" stroke-width=".9"/>`;
  }
  if (level === 2) {
    const cx = x + 20;
    const cy = y + 10;
    // long points north, south, east and west over short ones between, half of each point in shade
    const point = (a, r, c) => `<path transform="rotate(${a} ${cx} ${cy})" d="M${cx} ${cy}L${cx - r * 0.23} ${cy - r * 0.23}L${cx} ${cy - r}Z" fill="${c}"/><path transform="rotate(${a} ${cx} ${cy})" d="M${cx} ${cy}L${cx + r * 0.23} ${cy - r * 0.23}L${cx} ${cy - r}Z" fill="${tone(c, -0.35)}"/>`;
    const rose = [45, 135, 225, 315].map((a) => point(a, 7, K.lit('#e8dfc9'))).join('') + [0, 90, 180, 270].map((a) => point(a, 11, K.gold)).join('');
    return `<g class="pennant"><path d="M${x} ${y - 4}Q${x + 11} ${y - 7} ${x + 21} ${y - 4}T${x + 42} ${y - 4}V${y + 24}Q${x + 31} ${y + 27} ${x + 21} ${y + 24}T${x} ${y + 24}Z" fill="${K.lit('#1f3a5c')}" stroke="${K.lit('#f2ead8')}" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="8.6" fill="none" stroke="${K.lit('#e8dfc9')}" stroke-width=".7"/>${rose}</g>`;
  }
  if (level === 3) {
    // brush light, the way it shows on a mast in a thunderstorm: a violet glow with fine streamers
    const ox = x - 1;
    const jets = [[-58, 17], [-30, 23], [0, 28], [29, 23], [56, 17]].map(([a, r], i) =>
      `<path class="elmo" style="animation-delay:${-i * 0.37}s" transform="rotate(${a} ${ox} ${y})" d="M${ox - 2.2} ${y}Q${ox - 1} ${y - r * 0.55} ${ox} ${y - r}Q${ox + 1} ${y - r * 0.55} ${ox + 2.2} ${y}Z" fill="${K.lin('elmo', [[0, '#b9a4ff', 0.25], [0.55, '#a9c6ff', 0.95], [1, '#ffffff']], 'y')}"/>`).join('');
    return `<circle class="lamp-glow" cx="${ox}" cy="${y - 5}" r="${K.night ? 40 : 30}" fill="${K.halo('#8d7bff', K.night ? 0.8 : 0.62)}"/>${jets}<circle cx="${ox}" cy="${y}" r="3.2" fill="#f1f4ff"/>`;
  }
  return '';
}

const spark = (x, y, r, fill, i) => `<path class="glow" style="animation-delay:${-i * 0.53}s" d="M${x} ${y - r}L${x + r * 0.26} ${y - r * 0.26}L${x + r} ${y}L${x + r * 0.26} ${y + r * 0.26}L${x} ${y + r}L${x - r * 0.26} ${y + r * 0.26}L${x - r} ${y}L${x - r * 0.26} ${y - r * 0.26}Z" fill="${fill}"/>`;

/** the wake: light on the water along the hull and trailing off astern. from: where the stern is */
export function wakeArt(level, { from = 60, to = 470, uid = 'sc' } = {}) {
  if (!level) return '';
  const g = `${uid}-wake${level}`;
  const [soft, core] = [['#e9eff5', '#ffffff'], ['#35e6e0', '#c9fffb'], ['#8f7bff', '#fff0c2']][level - 1];
  const fade = `<linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="${from - 120}" y1="0" x2="${to}" y2="0"><stop offset="0" stop-color="${core}" stop-opacity="0"/><stop offset=".25" stop-color="${core}"/><stop offset="1" stop-color="${core}" stop-opacity=".25"/></linearGradient>`;
  const halo = level > 1 ? `<radialGradient id="${g}h"><stop offset="0" stop-color="${soft}" stop-opacity=".85"/><stop offset="1" stop-color="${soft}" stop-opacity="0"/></radialGradient>` : '';
  // ripples: thin at both ends, further apart the further they are from the hull
  const ripple = (x1, x2, y, h, i) => {
    const m = (x1 + x2) / 2;
    return `<path class="wake-line" style="animation-delay:${-i * 0.9}s" d="M${x1} ${y}Q${m} ${y - h} ${x2} ${y - 1}Q${m} ${y + h * 0.35} ${x1} ${y}Z" fill="url(#${g})"/>`;
  };
  const lines = [
    [from - 30, to - 40, 218, 2.4], [from - 86, from + 130, 224, 3.6], [from - 116, from + 40, 232, 3.4],
    [from + 90, to - 90, 229, 2.6], [from - 70, from + 96, 240, 3], [from + 190, to - 20, 236, 2],
  ].map((r, i) => ripple(...r, i)).join('');
  const at = (x) => (from + (x < 0 ? x : (x * (to - from)) / 410)).toFixed(1); // spread over a hull of any length
  const glow = halo ? `<ellipse class="lamp-glow" cx="${(from + to) / 2 - 50}" cy="224" rx="${(to - from) / 2 + 60}" ry="17" fill="url(#${g}h)"/>` : '';
  const lights = level === 2
    ? [[-70, 230], [-28, 221], [16, 236], [74, 226], [140, 238], [212, 230], [290, 226]].map(([x, y], i) => `<circle class="glow" style="animation-delay:${-i * 0.6}s" cx="${at(x)}" cy="${y}" r="${1.6 + (i % 3) * 0.6}" fill="#d8fffc"/>`).join('')
    : level === 3
      ? [[-84, 231, 5], [-46, 221, 7], [-8, 238, 4.5], [38, 227, 6], [92, 240, 5], [148, 229, 4], [214, 237, 5.5], [282, 228, 4.5], [340, 236, 4]].map(([x, y, r], i) => spark(+at(x), y, r, i % 3 ? '#fff3c9' : '#ffffff', i)).join('')
      : '';
  return `<defs>${fade}${halo}</defs><g opacity=".92">${glow}${lines}${lights}</g>`;
}
