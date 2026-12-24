// the sea life in the anchor scene, picked by how deep the goal has gone.
//
// every creature has a depth range (from, peak, to, in metres). its chance of turning up rises
// toward the peak and fades out at the edges, so the zones blend into each other instead of
// switching all at once. the picks are seeded by the goal and its depth band, so the same goal
// shows the same sea until it sinks into the next band.
//
// drawn in the same style as the rest of the scene: simple shaded shapes, dark eyes with a white
// glint, facing right (+x). deep ones carry their own light: soft halos and glowing dots.
import { shade } from '../anchors/anchors.js';

const BAND = 250; // metres per band: the sea is re-picked when a goal sinks into a new one
const TOP = 300; // highest a creature swims in the world (the surface is at 214)
const LOW = 1075; // lowest, just above the sand
const SAND_Y = 1146;

// seeded random, so the same goal at the same depth band always gets the same sea
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GLOWS = { cyan: '#7ff6ff', blue: '#77b8ff', pink: '#ff92d4', gold: '#ffe08a', violet: '#c9a2ff' };

/** gradients the creatures share. ids are per scene, so two scenes on a page don't clash */
export function creatureDefs(uid) {
  return Object.entries(GLOWS)
    .map(([k, c]) => `<radialGradient id="${uid}-cg-${k}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".35" stop-color="${c}" stop-opacity=".4"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`)
    .join('');
}

// ---------- drawing helpers ----------
const eye = (x, y, r, iris = '#1b1b1f') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${iris}"/><circle cx="${(x + r * 0.32).toFixed(2)}" cy="${(y - r * 0.32).toFixed(2)}" r="${(r * 0.36).toFixed(2)}" fill="#fff"/>`;
const halo = (u, x, y, r, k) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${u}-cg-${k})"/>`;
// a glowing dot (photophore): a soft halo and a bright core
const dot = (u, x, y, r, k) => `${halo(u, x, y, r * 3.4, k)}<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity=".9"/>`;
const smile = (x, y, w = 3) => `<path d="M${x - w / 2} ${y}q${w / 2} ${w * 0.7} ${w} 0" stroke="#1b1b1f" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;

function reef(c, stripe) {
  return `<path d="M-16 0L-28 -9L-28 9Z" fill="${shade(c, -0.12)}"/><ellipse cx="0" cy="0" rx="18" ry="11" fill="${c}"/>
    <ellipse cx="2" cy="-4" rx="11" ry="4" fill="#fff" opacity=".18"/>
    ${stripe ? `<path d="M-4 -10.5Q-8 0 -4 10.5M4 -10.5Q0 0 4 10.5" stroke="${stripe}" stroke-width="3" fill="none"/>` : ''}
    ${eye(9, -2, 2.6)}`;
}

const DRAW = {
  reef: (u, r) => {
    const looks = [['#ffe14d', '#22a5e6'], ['#ff9a7a'], ['#7fd3f7'], ['#b9e86a', '#2f9e7a']];
    const [c, s] = looks[Math.floor(r() * looks.length)];
    return reef(c, s);
  },
  clown: () => {
    const band = (x) => `<path d="M${x} -9.9Q${x - 4} 0 ${x} 9.9" stroke="#2a1a14" stroke-width="6.4" fill="none"/><path d="M${x} -9.9Q${x - 4} 0 ${x} 9.9" stroke="#fff" stroke-width="4" fill="none"/>`;
    return `<path d="M-15 0L-26 -9Q-22 0 -26 9Z" fill="#f07a2a" stroke="#2a1a14" stroke-width="1.2"/>
      <path d="M-2 -10Q4 -15 10 -9Z" fill="#f07a2a"/>
      <ellipse cx="0" cy="0" rx="18" ry="10.5" fill="#ff8a3a"/>
      <ellipse cx="2" cy="-4" rx="11" ry="3.6" fill="#fff" opacity=".22"/>
      ${band(7)}${band(-6)}
      ${eye(12, -2, 2.4)}${smile(14, 3, 2.6)}`;
  },
  turtle: () => {
    const plates = [[-6, -5], [6, -5], [10, 0], [6, 5], [-6, 5], [-10, 0]];
    const hex = `M${plates.map((p) => p.join(' ')).join('L')}Z`;
    const spokes = [[-6, -5, -10, -10], [6, -5, 9, -10], [10, 0, 18, 0], [6, 5, 9, 10], [-6, 5, -10, 10], [-10, 0, -18, 0]].map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('');
    return `<path d="M-14 6Q-26 15 -31 10Q-23 5 -13 2Z" fill="#7cae6a"/>
      <path d="M4 -8Q14 -24 1 -26Q-3 -16 -5 -8Z" fill="#6e9e5e"/>
      <ellipse cx="24" cy="-1" rx="8" ry="6.4" fill="#8cc27a"/>
      <ellipse cx="0" cy="0" rx="21" ry="13" fill="#5d8c4a"/>
      <ellipse cx="0" cy="-1" rx="17.5" ry="10.2" fill="#79a85a"/>
      <path d="${hex}" fill="#86b665" stroke="#4f7a3e" stroke-width="1.4"/>
      <path d="${spokes}" stroke="#4f7a3e" stroke-width="1.3"/>
      <ellipse cx="-2" cy="-6" rx="10" ry="2.6" fill="#fff" opacity=".18"/>
      <path d="M-19 4Q0 15 19 4" stroke="#d6e29a" stroke-width="2.2" fill="none"/>
      <path d="M5 7Q14 23 2 25Q-1 15 -3 8Z" fill="#7cae6a"/>
      ${eye(27, -3, 1.9)}${smile(28.6, 1.4, 2.4)}`;
  },
  moonjelly: () => `
    <path d="M-8 4c-5 10 4 18-2 30M0 5c3 10-3 20 1 32M8 4c5 10-4 18 2 30M-15 3c-4 8 1 14-2 22M15 3c4 8-1 14 2 22" stroke="#cfe6f5" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>
    <path d="M-21 5Q-21 -22 0 -22Q21 -22 21 5Q10 9 0 5Q-10 9 -21 5Z" fill="#e4f2ff" opacity=".82"/>
    <path d="M-17 -2Q-16 -18 0 -19" stroke="#fff" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>
    <g fill="none" stroke="#f3a9cb" stroke-width="2.2" opacity=".75"><circle cx="-9" cy="-9" r="3.4"/><circle cx="0" cy="-12" r="3.4"/><circle cx="9" cy="-9" r="3.4"/></g>
    ${eye(-6, -2, 2.2)}${eye(6, -2, 2.2)}${smile(0, 1.6)}`,
  hatchet: (u) => `
    ${halo(u, 0, 4, 26, 'blue')}
    <path d="M18 -4Q16 -10 4 -11L-10 -6L-20 -9L-18 0L-20 8L-10 3Q-2 14 8 11Q17 6 18 -4Z" fill="#c9d6e2"/>
    <path d="M18 -4Q16 -10 4 -11L-10 -6Q2 -7 18 -4Z" fill="#6e8396"/>
    <path d="M-6 -2Q4 -4 14 -1" stroke="#fff" stroke-width="1.4" opacity=".6" fill="none"/>
    ${[-6, -1, 4, 9].map((x, i) => dot(u, x, 5 + (i === 0 ? -1.4 : i * 0.7), 1, 'cyan')).join('')}
    ${eye(10, -5, 3.4)}`,
  lantern: (u) => `
    <path d="M-12 0L-21 -6L-21 6Z" fill="#2c4060"/>
    <ellipse cx="0" cy="0" rx="13" ry="5.6" fill="#38506e"/>
    <path d="M-8 -3Q0 -5.4 9 -3" stroke="#8fb6e0" stroke-width="1.1" opacity=".5" fill="none"/>
    ${[-8, -4, 0, 4].map((x) => dot(u, x, 3.2, 0.9, 'blue')).join('')}${dot(u, 11, 1, 1.1, 'cyan')}
    ${eye(8, -1, 2.6)}`,
  glowjelly: (u) => `
    ${halo(u, 0, -4, 40, 'violet')}
    <path d="M-8 4c-5 14 6 24-1 40M0 5c4 14-4 26 1 44M8 4c5 14-6 24 1 40" stroke="#c9a2ff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>
    <path d="M-19 5Q-19 -21 0 -21Q19 -21 19 5Q10 9 0 5Q-10 9 -19 5Z" fill="#b48cff" opacity=".55"/>
    <path d="M-12 -2Q-10 -14 0 -15Q10 -14 12 -2" stroke="#efe2ff" stroke-width="1.6" fill="none" opacity=".6"/>
    ${[-17, -9, 0, 9, 17].map((x) => dot(u, x, x % 2 ? 6 : 5, 1.2, x ? 'pink' : 'violet')).join('')}
    ${eye(-5, -5, 2)}${eye(5, -5, 2)}`,
  viper: (u) => `
    ${halo(u, 4, 0, 30, 'blue')}
    <path d="M24 -2Q20 -8 6 -8L-20 -4L-30 -9L-28 0L-30 9L-20 4L6 7Q20 6 24 -2Z" fill="#2a3550" stroke="#56739a" stroke-width="1"/>
    <path d="M22 2L30 3L24 6Z" fill="#2a3550" stroke="#56739a" stroke-width=".8"/>
    <path d="M23 -1l-.6 5M26 1l-.4 3.6M20 0l-.4 4" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
    <path d="M2 -8Q4 -20 16 -18" stroke="#56739a" stroke-width="1.2" fill="none"/>${dot(u, 16, -18, 1.4, 'cyan')}
    ${[-18, -11, -4, 3, 10].map((x) => dot(u, x, 4.4 - (x + 18) * 0.03, 0.8, 'cyan')).join('')}
    ${halo(u, 15, -3, 6, 'cyan')}${eye(15, -3, 2.6)}`,
  angler: (u) => `
    ${halo(u, 26, -22, 34, 'gold')}
    <path d="M-16 0L-28 -10L-27 0L-28 10Z" fill="#2c2331"/>
    <path d="M-18 0Q-18 -16 0 -16Q16 -16 19 -3L23 3Q14 14 0 14Q-18 14 -18 0Z" fill="#3a2f3f" stroke="#6b5470" stroke-width="1"/>
    <path d="M-12 -6Q-4 -13 6 -12" stroke="#8a7090" stroke-width="1.4" opacity=".55" fill="none"/>
    <path d="M22 2Q9 11 -3 5" stroke="#14101a" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M18 4.4l1 -3.4 1.4 3M13 7l1 -3.6 1.4 3.2M8 8l.6 -3.4 1.4 3.2M3 7.4l.6 -3 1.2 2.8" stroke="#fff" stroke-width="1" fill="none" stroke-linejoin="round"/>
    <path d="M-4 4Q-10 8 -8 12Q-2 10 0 6Z" fill="#2c2331"/>
    <path d="M4 -15Q12 -36 26 -24" stroke="#6b5470" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <g class="lure">${halo(u, 26, -22, 12, 'gold')}<circle cx="26" cy="-22" r="3.4" fill="#fff4c0"/></g>
    ${eye(7, -6, 3)}`,
  vampire: (u) => `
    ${halo(u, 0, 4, 34, 'blue')}
    <path d="M-12 -2Q-25 18 -15 27Q-6 19 0 29Q6 19 15 27Q25 18 12 -2Z" fill="#6d1428"/>
    <path d="M-7 4Q-12 16 -15 27M0 4V29M7 4Q12 16 15 27" stroke="#4a0c1b" stroke-width="1.4" fill="none"/>
    <path d="M-10 -16Q-23 -23 -19 -9Z" fill="#9a2a42"/><path d="M10 -16Q23 -23 19 -9Z" fill="#9a2a42"/>
    <path d="M-12 1Q-13 -24 0 -28Q13 -24 12 1Z" fill="#8c1f35"/>
    <path d="M-7 -14Q-5 -24 2 -25" stroke="#fff" stroke-width="1.6" opacity=".25" fill="none"/>
    ${[[-15, 27], [0, 29], [15, 27], [-21, 14], [21, 14]].map(([x, y]) => dot(u, x, y, 1.3, 'blue')).join('')}
    ${eye(-5, -6, 3, '#5ac8ff')}${eye(5, -6, 3, '#5ac8ff')}
    <circle cx="-5" cy="-6" r="1.5" fill="#0c1a2a"/><circle cx="5" cy="-6" r="1.5" fill="#0c1a2a"/>`,
  gulper: (u) => `
    ${halo(u, -142, 3, 16, 'pink')}
    <path d="M0 -3Q-30 -6 -60 2" stroke="#2b2a3a" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M-58 2Q-90 10 -120 2" stroke="#2b2a3a" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <path d="M-118 2Q-132 -4 -142 3" stroke="#2b2a3a" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <circle cx="-142" cy="3" r="2.4" fill="#ffd0ec"/>
    <path d="M2 1Q14 6 31 5L33 9Q17 24 -1 9Z" fill="#3b3850" stroke="#63608a" stroke-width="1"/>
    <path d="M6 4Q16 8 29 7Q16 16 4 8Z" fill="#14121c"/>
    <path d="M-2 -5Q16 -17 35 -10L31 -4Q15 -4 2 -1Z" fill="#2b2a3a" stroke="#63608a" stroke-width="1"/>
    <path d="M4 -8Q14 -13 26 -11" stroke="#8a86b8" stroke-width="1.2" opacity=".5" fill="none"/>
    ${eye(6, -6, 1.9)}`,
  dumbo: () => `
    <g class="flap"><path d="M-12 -10Q-28 -22 -26 -5Q-19 -3 -12 -4Z" fill="#f7b9b2"/></g>
    <g class="flap r"><path d="M12 -10Q28 -22 26 -5Q19 -3 12 -4Z" fill="#f7b9b2"/></g>
    <path d="M-14 4Q-19 16 -10 19Q-6 13 -4 19Q0 13 4 19Q6 13 10 19Q19 16 14 4Z" fill="#e88f8a"/>
    <path d="M-14 6Q-16 -19 0 -21Q16 -19 14 6Z" fill="#f2a7a0"/>
    <path d="M-8 -12Q-5 -18 2 -18" stroke="#fff" stroke-width="2" opacity=".4" fill="none" stroke-linecap="round"/>
    <circle cx="-9" cy="0" r="2.4" fill="#ff7f9a" opacity=".45"/><circle cx="9" cy="0" r="2.4" fill="#ff7f9a" opacity=".45"/>
    ${eye(-5, -4, 2.6)}${eye(5, -4, 2.6)}${smile(0, 1.4)}`,
  siphon: (u) => {
    let beads = '';
    let stem = 'M-80 0';
    for (let x = -80; x <= 80; x += 8) {
      const y = 6 * Math.sin(x / 16);
      stem += `L${x} ${y.toFixed(1)}`;
      const k = (x / 8) % 3 === 0 ? 'cyan' : (x / 8) % 3 ? 'violet' : 'pink';
      beads += dot(u, x, +y.toFixed(1), 1.2 + ((x + 80) % 24 === 0 ? 0.8 : 0), k);
    }
    return `<path d="${stem}" stroke="#bfe9ff" stroke-width="1" fill="none" opacity=".5"/>${beads}
      ${halo(u, 90, 0, 16, 'cyan')}<path d="M84 -6Q96 -7 97 0Q96 7 84 6Z" fill="#d8f6ff" opacity=".6"/>`;
  },
  snail: (u) => `
    ${halo(u, 0, 0, 30, 'pink')}
    <path d="M18 0Q18 -9 6 -10Q-6 -9 -14 -3Q-26 0 -36 -1Q-26 3 -14 4Q-4 10 6 9Q18 8 18 0Z" fill="#f3d4d8" opacity=".88" stroke="#e8b6bf" stroke-width="1"/>
    <ellipse cx="0" cy="2" rx="6" ry="3.4" fill="#e7a6b4" opacity=".5"/>
    <path d="M-2 -6Q6 -9 13 -5" stroke="#fff" stroke-width="1.5" opacity=".5" fill="none"/>
    ${eye(11, -3, 2.2)}${smile(14, 2, 2.4)}`,
  isopod: () => {
    let seg = '';
    for (const x of [-15, -9, -3, 3, 9, 15]) {
      const h = Math.sqrt(1 - (x / 22) ** 2) * 16;
      seg += `M${x} 0Q${(x * 1.06).toFixed(1)} ${(-h * 0.6).toFixed(1)} ${(x * 0.88).toFixed(1)} ${(-h + 0.6).toFixed(1)}`;
    }
    const legs = [-16, -10, -4, 2, 8, 14].map((x) => `M${x} 0l-2.4 4.6`).join('');
    return `<path d="${legs}" stroke="#7f7b8c" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M19 -4Q30 -12 36 -5M19 -3Q28 -4 33 2" stroke="#8d899a" stroke-width="1.2" fill="none" stroke-linecap="round"/>
      <path d="M-22 0Q-20 -16 0 -17Q20 -16 22 0Z" fill="#a9a6b4"/>
      <path d="${seg}" stroke="#7f7b8c" stroke-width="1.3" fill="none"/>
      <path d="M-14 -10Q-2 -16 12 -11" stroke="#fff" stroke-width="2" opacity=".3" fill="none" stroke-linecap="round"/>
      <path d="M-24 0Q-28 -3 -27 1Z" fill="#a9a6b4"/>
      ${eye(17, -5, 1.7)}`;
  },
};

// how each one moves: swim crosses the scene (long ones need more room off screen), drift bobs in
// place, crawl walks along the sand. size is the drawing's scale, count is how many come together
export const CREATURES = [
  { key: 'reef', name: 'Reef fish', from: 0, peak: 0, to: 400, move: 'swim', size: [0.75, 1], count: 3, secs: [24, 40] },
  { key: 'clown', name: 'Clownfish', from: 0, peak: 50, to: 250, move: 'swim', size: [0.75, 0.9], count: 2, secs: [26, 36] },
  { key: 'turtle', name: 'Sea turtle', from: 0, peak: 80, to: 350, move: 'swim', size: [1, 1.15], secs: [50, 62] },
  { key: 'moonjelly', name: 'Moon jellyfish', from: 50, peak: 400, to: 1500, move: 'drift', size: [0.85, 1.05] },
  { key: 'hatchet', name: 'Hatchetfish', from: 200, peak: 600, to: 1500, move: 'swim', size: [0.8, 1], count: 2, secs: [28, 38] },
  { key: 'lantern', name: 'Lanternfish', from: 250, peak: 900, to: 2500, move: 'swim', size: [0.85, 1], count: 3, secs: [22, 32] },
  { key: 'glowjelly', name: 'Glowing jellyfish', from: 400, peak: 1500, to: 4000, move: 'drift', size: [0.9, 1.1] },
  { key: 'viper', name: 'Viperfish', from: 800, peak: 2000, to: 4000, move: 'swim', size: [1, 1.15], secs: [34, 44] },
  { key: 'angler', name: 'Anglerfish', from: 1000, peak: 2500, to: 8000, move: 'swim', size: [1.05, 1.25], secs: [44, 56] },
  { key: 'vampire', name: 'Vampire squid', from: 1000, peak: 2000, to: 4500, move: 'drift', size: [0.95, 1.1] },
  { key: 'gulper', name: 'Gulper eel', from: 1500, peak: 3500, to: 10000, move: 'long', size: [0.9, 1.05], secs: [46, 58] },
  { key: 'dumbo', name: 'Dumbo octopus', from: 3000, peak: 4500, to: 8000, move: 'drift', size: [1, 1.15] },
  { key: 'siphon', name: 'Siphonophore', from: 2000, peak: 4000, to: 7000, move: 'long', size: [0.9, 1], secs: [70, 90] },
  { key: 'snail', name: 'Snailfish', from: 5000, peak: 8000, to: 11000, move: 'swim', size: [0.95, 1.1], count: 3, secs: [40, 52] },
  { key: 'isopod', name: 'Giant isopod', from: 3000, peak: 6000, to: 11000, move: 'crawl', size: [0.9, 1], secs: [80, 100] },
];

/** how likely a creature is at this depth: 0 outside its range, rising to 1 at its peak */
export function weightAt(c, depth) {
  if (depth < c.from || depth > c.to) return 0;
  const tri = depth <= c.peak
    ? (c.peak === c.from ? 1 : (depth - c.from) / (c.peak - c.from))
    : 1 - (depth - c.peak) / (c.to - c.peak);
  return 0.15 + 0.85 * tri;
}

/** up to n kinds of creature for this depth, picked by weight without repeats */
export function pickCreatures(depth, r, n = 6) {
  // the trenches go on past Challenger Deep in the data, but the sea stops changing there
  const d = Math.min(depth, 10935);
  const pool = CREATURES.map((c) => ({ c, w: weightAt(c, d) })).filter((p) => p.w > 0);
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let x = r() * total;
    const i = pool.findIndex((p) => (x -= p.w) <= 0);
    out.push(pool.splice(i < 0 ? pool.length - 1 : i, 1)[0].c);
  }
  return out;
}

/** the band a depth falls in. the scene only re-picks its sea life when this changes */
export const bandOf = (depth = 0) => Math.floor(depth / BAND);

/** everything that lives in the water for a goal at this depth: { life } creatures and glowing
 * specks for the water, { floor } anything that walks on the sand (drawn over the sand) */
export function seaLife(depth, { uid, seed = 1 }) {
  const r = rng(seed * 7919 + bandOf(depth) * 104729 + 17);
  const lerp = (a, b) => a + r() * (b - a);
  const picks = pickCreatures(depth, r);
  // shallow ones higher in the column, deep ones lower: one row per creature, in order of depth
  const swimmers = picks.filter((c) => c.move !== 'crawl').sort((a, b) => a.peak - b.peak);
  const rows = [];
  swimmers.forEach((c) => {
    for (let k = 0; k < (c.count ?? 1); k++) rows.push(c);
  });
  const gap = (LOW - TOP) / Math.max(1, rows.length);
  let out = '';
  let drifters = 0;
  rows.forEach((c, i) => {
    const y = TOP + gap * (i + 0.5) + lerp(-gap * 0.25, gap * 0.25);
    const s = lerp(...c.size).toFixed(2);
    const art = DRAW[c.key](uid, r);
    if (c.move === 'drift') {
      // keep clear of the anchor's chain, which hangs at about x 430
      const slots = [110, 230, 330, 530];
      const x = slots[(drifters++ + Math.floor(r() * 4)) % slots.length] + lerp(-20, 20);
      out += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${s})"><g class="jelly" style="animation-duration:${lerp(4.5, 6.5).toFixed(1)}s;animation-delay:${lerp(-6, 0).toFixed(1)}s">${art}</g></g>`;
    } else {
      const rev = r() < 0.5 ? ' rev' : '';
      const long = c.move === 'long' ? ' long' : '';
      out += `<g class="fish${long}${rev}" style="animation-duration:${lerp(...c.secs).toFixed(0)}s;animation-delay:${lerp(-60, 0).toFixed(1)}s"><g transform="translate(0 ${y.toFixed(0)}) scale(${s})">${art}</g></g>`;
    }
  });
  const crawler = picks.find((c) => c.move === 'crawl');
  let floor = '';
  if (crawler) {
    const rev = r() < 0.5 ? ' rev' : '';
    floor += `<g class="crawl${rev}" style="animation-duration:${lerp(...crawler.secs).toFixed(0)}s;animation-delay:${lerp(-90, 0).toFixed(1)}s"><g transform="translate(0 ${SAND_Y - 2}) scale(${lerp(...crawler.size).toFixed(2)})">${DRAW[crawler.key](uid, r)}</g></g>`;
  }
  // marine snow and glowing specks: none in the sunlit shallows, more the deeper it goes
  const specks = depth < 150 ? 0 : Math.min(44, Math.round(4 + depth / 220));
  const cols = depth < 1000 ? ['#9effff'] : depth < 4000 ? ['#9effff', '#9ec8ff', '#d3b6ff'] : ['#9effff', '#9ec8ff', '#d3b6ff', '#ffb6e3'];
  const top = Math.max(TOP, 900 - depth / 6);
  for (let i = 0; i < specks; i++) {
    out += `<circle class="glow" cx="${lerp(10, 590).toFixed(0)}" cy="${lerp(top, 1120).toFixed(0)}" r="${lerp(1.2, 3).toFixed(1)}" fill="${cols[Math.floor(r() * cols.length)]}" style="animation-delay:${lerp(-3, 0).toFixed(1)}s;animation-duration:${lerp(2.4, 4.4).toFixed(1)}s"/>`;
  }
  return { life: out, floor };
}
