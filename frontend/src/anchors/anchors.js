// anchor designs for goals. each one is drawn in a 100 x 120 box with the ring
// at the top (50, 13), so the chain always attaches in the same place

/** the anchors that are drawn as prizes, and shown a little bigger where they're picked */
export const PRIZES = ['claw', 'stockless', 'northill', 'trotman', 'northstar'];

export const ANCHOR_STYLES = {
  classic: 'Classic',
  navy: 'Navy',
  mushroom: 'Mushroom',
  grapnel: 'Grapnel',
  danforth: 'Danforth',
  plough: 'Plough',
  killick: 'Killick',
  claw: 'Claw',
  stockless: 'Stockless',
  northill: 'Northill',
  trotman: 'Trotman',
  northstar: 'North Star',
};

// muted, earthy goal colours: readable on the warm dark and the paper theme without glowing
export const GOAL_COLOURS = ['#7FA8B8', '#CF8B70', '#9C93C9', '#8DB89C', '#D4B26A', '#C98FA4', '#8AA4D1', '#B5BC7C'];

// goals saved with the old bright palette get shown in the matching muted colour
const LEGACY = { '#5EC8E5': 0, '#F08A6C': 1, '#9C8CF0': 2, '#6FD3A8': 3, '#F2C46D': 4, '#F28DB2': 5, '#7FB3FF': 6, '#D6E36B': 7 };
export const softColour = (hex) => {
  const i = LEGACY[String(hex ?? '').toUpperCase()];
  return i == null ? hex : GOAL_COLOURS[i];
};

// lighten (amt > 0) or darken (amt < 0) a #rrggbb colour
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

// colours can be plain #rrggbb (goal colours) or any css colour, like var(--accent), so the
// time-of-day theme can recolour an anchor. hex gets mixed here, anything else via color-mix
const isHex = (c) => /^#[0-9a-f]{6}$/i.test(String(c));
export const tone = (c, amt) =>
  isHex(c) ? shade(c, amt) : `color-mix(in oklab, ${c}, ${amt < 0 ? 'black' : 'white'} ${Math.round(Math.abs(amt) * 100)}%)`;

// every anchor is a stack of forged parts. each part is a filled outline with a light direction:
// x = upright bar (lit from the left), y = flat bar (lit from above), d = plate (lit from top left),
// r = round knob. dim darkens a part that sits further back
const P = (d, g = 'x', extra = {}) => ({ d, g, ...extra });
const circ = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const flip = (d) => d.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, x, y) => `${+(100 - x).toFixed(2)} ${y}`);

const RING = P(`${circ(50, 13, 9)}${circ(50, 13, 5)}`, 'd', { evenodd: true });
const EYE = P(circ(50, 24, 5.6), 'r');
const ringShine = 'M43.6 10.4a7 7 0 0 1 4.6-4.2';

const ARM_L = 'M50 106.5C31 106.5 16 92 16 69.5L22 71C22.5 88 34.5 99 50 99Z';
const FLUKE_L = 'M19 55C21.2 62.5 25.4 70 28.4 76.5C24 75.4 20.3 76.6 17.2 80C14.6 77.2 10.6 75.7 6.4 76.2C10.6 69.6 15.6 62.6 19 55Z';
const TINE_L = 'M46 99.5C32 102.5 21 94 18.5 77L24 77C25.5 88 33 93 45.5 91Z';
const TINE_TIP_L = 'M19.5 60C21 66.5 24.4 72 27.6 77.6C23.6 76.4 19.4 76.8 15.4 79C14.8 72.6 16.4 66.2 19.5 60Z';
const BACK_TINE_L = 'M46 98C38.5 101.5 33 96.5 33 86L38 86C38.5 92.5 41 94 46 92Z';
const BACK_TIP_L = 'M35.5 75.5C37 79.5 39.2 83 41 87C37.8 85.9 34.2 86 30.8 87.6C31.4 83.2 33.2 79.2 35.5 75.5Z';
const DANF_L = 'M43.5 100C38.6 88 31 71 25.6 58.2C24.2 54 26.8 51 30.8 52.8C36.6 56 40.4 60.6 42.4 66.6C44.6 74.4 47 84 49.6 93Z';

const SHAPES = {
  classic: {
    parts: [
      P(FLUKE_L, 'd'), P(flip(FLUKE_L), 'd'),
      P(`${ARM_L}${flip(ARM_L)}`, 'v'),
      P('M46.2 26C46.6 50 45.6 78 44.6 98L55.4 98C54.4 78 53.4 50 53.8 26Z'),
      P('M50 108C45.6 108 43 104.6 43 100.8C43 97 46 94.6 50 94.6C54 94.6 57 97 57 100.8C57 104.6 54.4 108 50 108Z', 'r'),
      P('M25 30.4C38 28.8 62 28.8 75 30.4L75 35.6C62 37.2 38 37.2 25 35.6Z', 'y'),
      P(circ(23, 33, 5.2), 'r'), P(circ(77, 33, 5.2), 'r'),
    ],
    shine: ['M47.7 40C47.9 58 47.4 76 46.7 92', 'M29 31.3C40 30.2 60 30.2 71 31.3', 'M19.5 74C21 90 33 101.5 46 103.4', 'M16.2 66.5C17.6 63 18.6 60.4 19.2 58.5'],
  },
  navy: {
    parts: [
      P('M45 26C45.2 50 44.6 66 44 80L56 80C55.4 66 54.8 50 55 26Z'),
      P('M6 64C16 73 25 81.5 33 85C44 89 56 89 67 85C75 81.5 84 73 94 64C94.5 82 87 96 76 104C68 110 58 113.5 50 113.5C42 113.5 32 110 24 104C13 96 5.5 82 6 64Z', 'v'),
      P('M50 89C53 97 53 106 50 113.5C47 106 47 97 50 89Z', 'x', { dim: 0.22 }),
      P('M40 74H60A4.5 4.5 0 0 1 64.5 78.5V87A4.5 4.5 0 0 1 60 91.5H40A4.5 4.5 0 0 1 35.5 87V78.5A4.5 4.5 0 0 1 40 74Z', 'x'),
    ],
    shine: ['M46.8 32C46.9 48 46.5 60 46.2 70', 'M10 72C14 86 22 97 34 103.6', 'M38.5 79V86'],
  },
  mushroom: {
    parts: [
      P('M46 26C46.3 50 45.6 66 45.4 81L54.6 81C54.4 66 53.7 50 54 26Z'),
      P('M14 84C30 77 70 77 86 84C86 101 70 113.5 50 113.5C30 113.5 14 101 14 84Z', 'v'),
      P('M16.5 84.2C32 79.6 68 79.6 83.5 84.2C68 88.6 32 88.6 16.5 84.2Z', 'v', { dim: 0.38 }),
      P('M41 80.5C41 77.5 45 75.5 50 75.5C55 75.5 59 77.5 59 80.5C59 83.5 55 85.5 50 85.5C45 85.5 41 83.5 41 80.5Z', 'r'),
    ],
    shine: ['M47.6 32C47.8 48 47.3 62 47.1 72', 'M19 90C22 101 32 108.6 44 110.4'],
  },
  grapnel: {
    parts: [
      P(BACK_TINE_L, 'v', { dim: 0.3 }), P(flip(BACK_TINE_L), 'v', { dim: 0.3 }),
      P(BACK_TIP_L, 'd', { dim: 0.3 }), P(flip(BACK_TIP_L), 'd', { dim: 0.3 }),
      P('M46 26C46.3 55 45.8 80 45.5 92L54.5 92C54.2 80 53.7 55 54 26Z'),
      P(TINE_L, 'v'), P(flip(TINE_L), 'v'),
      P(TINE_TIP_L, 'd'), P(flip(TINE_TIP_L), 'd'),
      P(circ(50, 95.5, 8.6), 'r'),
    ],
    shine: ['M47.6 34C47.8 56 47.4 76 47.2 86', 'M21 80C23 92 31 98.6 42 98.6', 'M45.5 91.5a4.8 4.8 0 0 1 3.4-1.8'],
  },
  danforth: {
    parts: [
      P(DANF_L, 'd'), P(flip(DANF_L), 'd', { dim: 0.16 }),
      P('M46.5 26C46.7 55 46.3 80 46 96L54 96C53.7 80 53.3 55 53.5 26Z'),
      P('M21 98.6C40 97.6 60 97.6 79 98.6L79 104.4C60 105.4 40 105.4 21 104.4Z', 'y'),
      P(circ(19.5, 101.5, 5.2), 'r'), P(circ(80.5, 101.5, 5.2), 'r'),
      P('M40.5 95H59.5C60.6 95 61.3 96 60.9 97L57.4 105.6C57.1 106.4 56.4 107 55.5 107H44.5C43.6 107 42.9 106.4 42.6 105.6L39.1 97C38.7 96 39.4 95 40.5 95Z', 'x'),
    ],
    shine: ['M48 34C48.1 56 47.8 76 47.6 88', 'M28.6 56.4C33 66 38 78 42.6 90', 'M25 99.8C40 99 60 99 75 99.8'],
  },
  plough: {
    parts: [
      P('M46 26C46 46 51 60 46.5 72L54.5 74.5C59 60 54 46 54 26Z'),
      P('M50 64C58 72.5 70 81 77.5 89.5C73.5 101 63 110 50 116.5C37 110 26.5 101 22.5 89.5C30 81 42 72.5 50 64Z'),
      P('M50 64C58 72.5 70 81 77.5 89.5C73.5 101 63 110 50 116.5C52.6 100 52.6 82 50 64Z', 'x', { dim: 0.2 }),
    ],
    shine: ['M47.6 34C47.9 48 51 58 48.5 66', 'M26 90C31 99 39.5 106.4 48 111', 'M48.8 70C50.4 84 50.4 100 49.2 110'],
  },
};

// a killick: a stone caged in bent wooden staves, on a crossbar with pointed ends. the oldest kind there is
const STAVE_L = 'M46.5 25C36 37 27.5 49 27.5 63C27.5 77 34 88 42.5 97.5L48.5 94C40.5 85 34.5 75.5 34.5 63C34.5 51 42 40.5 51.5 30Z';
SHAPES.killick = {
  parts: [
    P('M50 36C61.5 36 69 48.5 69 63C69 78.5 61 91 50 91C39 91 31 78.5 31 63C31 48.5 38.5 36 50 36Z', 'r', { dim: 0.12 }),
    P('M5 79C12 90 28 98 50 98C72 98 88 90 95 79C96.5 97 78 111.5 50 111.5C22 111.5 3.5 97 5 79Z', 'v'),
    P(STAVE_L, 'd'), P(flip(STAVE_L), 'd', { dim: 0.14 }),
    P('M46.8 26L53.2 26L53.6 97L46.4 97Z'),
    P('M38.5 39.5C46 37.6 54 37.6 61.5 39.5L62.5 45.5C54 43.6 46 43.6 37.5 45.5Z', 'y'),
    P('M37.5 93C46 91.2 54 91.2 62.5 93L62.5 103C54 104.8 46 104.8 37.5 103Z', 'y'),
  ],
  shine: ['M33 50C30.5 56 30 66 32 74', 'M10 88C18 98 30 103.6 42 105', 'M41 95.8C47 94.8 53 94.8 59 95.8'],
};

// ---- the earned anchors ----
// prizes for weeks on course, so they carry more than the ones everyone starts with: gold fittings,
// a cut gem and engraving. m picks a part's metal ('gold', 'gem' or the goal's own colour), and rim
// gives a part its own dark edge where it lies on top of others
const GOLD = '#E2B04A';
const SILVER = '#DCE3EC'; // for goals whose own colour is yellow, where gold wouldn't show
const goldish = (c) => {
  if (!isHex(c)) return false;
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return Math.min(red, green) - blue > 40;
};
const G = { m: 'gold', rim: 1.5 };
const n1 = (v) => +v.toFixed(1);
const at = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return `${n1(cx + r * Math.sin(a))} ${n1(cy - r * Math.cos(a))}`;
};
// a round gem in a gold setting: the facets are lit from the top left
const gem = (cx, cy, r) => [
  P(circ(cx, cy, r + 3), 'r', G),
  P(circ(cx, cy, r), 'r', { m: 'gem', rim: 1 }),
  P(`M${at(cx, cy, r, -80)}L${at(cx, cy, r * 0.5, -60)}L${at(cx, cy, r * 0.5, 30)}L${at(cx, cy, r, 50)}A${r} ${r} 0 0 0 ${at(cx, cy, r, -80)}Z`, 'd', { m: 'shine' }),
];

// the claw: a dragon's foot. four talons rise out of one scaled palm, tipped in gold, round a gem
const TALON_L = 'M50 115C25 114 7 99 4.5 75C3.5 61 8.5 51 19 42C17 55 20 65 27 74C34 84 42 88 50 90Z';
const TALON_TIP_L = 'M19 42C10 49.7 5.2 58 4.3 68Q12 63.5 21.6 66C18.4 59 17.6 51 19 42Z';
const TOE_L = 'M50 110C34 107 25.5 97 25 82C25 72 28.5 64 36 57C35.5 67 38 75 43 82L50 88Z';
const TOE_TIP_L = 'M36 57C30.5 62.2 27 67.8 25.6 74.5Q31.5 71.5 38 74C36.2 69 35.6 63.5 36 57Z';
SHAPES.claw = {
  parts: [
    P(TALON_L, 'd'), P(flip(TALON_L), 'd', { dim: 0.12 }),
    P(TALON_TIP_L, 'd', G), P(flip(TALON_TIP_L), 'd', G),
    P(TOE_L, 'd', { rim: 1.6 }), P(flip(TOE_L), 'd', { rim: 1.6, dim: 0.12 }),
    P(TOE_TIP_L, 'd', G), P(flip(TOE_TIP_L), 'd', G),
    P('M45.5 26L43 88H57L54.5 26Z', 'x', { rim: 1.4 }),
    P('M41 36H59L57.5 43.5H42.5Z', 'x', G),
    ...gem(50, 95, 9.5),
  ],
  cuts: ['M45.4 50L50 54L54.6 50M45 58L50 62L55 58M44.6 66L50 70L55.4 66M44.2 74L50 78L55.8 74', 'M10 80Q16 76 23 78M14 89Q20 84 28 85.5M21 98Q25 92 31 92.5', 'M90 80Q84 76 77 78M86 89Q80 84 72 85.5M79 98Q75 92 69 92.5'],
  shine: ['M7.5 74C9 90 19 102 33 108', 'M28.5 82C29.5 89 32 94.5 36 98.5'],
};

// the stockless: a flagship's bower. gold-edged flukes, a gold crest on the tripping head and the
// chain wound round the shank, the way it lies on an admiral's badge
const FLUKE_UP_L = 'M20 98C15 78 16.5 57 26.5 36C34 52 39 72 40 97Z';
const INLAY_L = 'M26.5 45C30.5 58 33.5 74 34.5 92L25 92C22 76 22.5 60 26.5 45Z';
const FULLER_L = 'M27 56C29.5 66 31 78 31.3 90L27.8 90C26 78 25.8 66 27 56Z';
const link = (x, y, deg) => {
  const p = (dx, dy) => { const a = (deg * Math.PI) / 180; return `${n1(x + dx * Math.cos(a) - dy * Math.sin(a))} ${n1(y + dx * Math.sin(a) + dy * Math.cos(a))}`; };
  const loop = (w, h) => `M${p(-w, 0)}C${p(-w, -h * 1.3)} ${p(w, -h * 1.3)} ${p(w, 0)}C${p(w, h * 1.3)} ${p(-w, h * 1.3)} ${p(-w, 0)}Z`;
  return P(loop(4.4, 3.2) + loop(2.1, 1.1), 'd', { ...G, rim: 1.1, evenodd: true });
};
const chainOver = (y) => [link(43, y - 3.2, 24), link(57, y + 3.2, 24), link(50, y, 24)];
SHAPES.stockless = {
  parts: [
    P(FLUKE_UP_L, 'd'), P(flip(FLUKE_UP_L), 'd', { dim: 0.14 }),
    P(INLAY_L, 'd', G), P(flip(INLAY_L), 'd', G),
    P(FULLER_L, 'x', { dim: 0.3 }), P(flip(FULLER_L), 'x', { dim: 0.36 }),
    P('M44.5 26H55.5L58 94H42Z'),
    ...chainOver(41), ...chainOver(57), ...chainOver(73),
    P('M9 94C23 88.5 36 87 50 87C64 87 77 88.5 91 94L95 108C80 114.5 65 117 50 117C35 117 20 114.5 5 108Z', 'y'),
    P('M9 94C23 88.5 36 87 50 87C64 87 77 88.5 91 94L92 97.6C78 92.3 64 90.8 50 90.8C36 90.8 22 92.3 8 97.6Z', 'y', G),
    P('M36 88H64V101C64 109 57 114 50 118C43 114 36 109 36 101Z', 'd', G),
    P('M39.5 91.5H60.5V101C60.5 106.8 55.5 110.6 50 113.8C44.5 110.6 39.5 106.8 39.5 101Z', 'd', { m: 'gem' }),
    P(starPath(50, 101, 8.6, 3.7, 5), 'd', { m: 'gold', rim: 0.8 }),
    ...[14, 25, 75, 86].map((x) => P(circ(x, x < 50 ? 105 + (x - 14) * 0.2 : 105 + (86 - x) * 0.2, 2), 'r', G)),
  ],
  shine: ['M21 72C20.5 80 21.2 86 22 91'],
};

// the northill: it held flying boats, so its arms are a pair of wings
const WING_L = 'M49 86C34 82 18 68 5 40C1 51 2 62 9 71C5.5 70.5 3.5 71.5 4 74C7 83 13 89 20.5 91C17 91.5 15.5 93 17 95.5C22 102.5 28.5 105.5 35.5 105.5C33.5 107 34 109 36.5 110C41 112 45 112.5 50 112.5Z';
const WING_EDGE_L = 'M50 90C34 86 17 71 5 40C4 43 3.3 46 3 49C14 74 31 89 50 96Z';
SHAPES.northill = {
  parts: [
    P(WING_L, 'v'), P(flip(WING_L), 'v', { dim: 0.12 }),
    P(WING_EDGE_L, 'd', G), P(flip(WING_EDGE_L), 'd', G),
    P('M46 26L45 92H55L54 26Z', 'x', { rim: 1.4 }),
    P('M42.5 38H57.5V44H42.5Z', 'x', G), P('M43.5 60H56.5V64H43.5Z', 'x', G),
    P('M50 84C58 86 63 91 63 98C63 106 57 111 50 119C43 111 37 106 37 98C37 91 42 86 50 84Z', 'd', G),
    ...gem(50, 98, 7.5).slice(1),
  ],
  cuts: ['M9 71C17 77.5 26 83 35 86.5M20.5 91C26 93.5 31 95 37 95.5M35.5 105.5C38 105.5 40 105 42 104', 'M91 71C83 77.5 74 83 65 86.5M79.5 91C74 93.5 69 95 63 95.5M64.5 105.5C62 105.5 60 105 58 104', 'M7 62C11 69 16 74.5 22 79M13 82C18 86 24 88.5 30 90M93 62C89 69 84 74.5 78 79M87 82C82 86 76 88.5 70 90'],
  shine: ['M47.8 47V58', 'M47.5 67V82'],
};

// the trotman: its arms swing on a pin, so they hang from a ship's wheel put hard over. the flukes
// are barbed like harpoons and the stock ends in crowns
const tilt = (d) => d.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, x, y) => {
  const a = (-11 * Math.PI) / 180;
  const [dx, dy] = [x - 50, y - 86];
  return `${n1(50 + dx * Math.cos(a) - dy * Math.sin(a))} ${n1(86 + dx * Math.sin(a) + dy * Math.cos(a))}`;
});
const TROT_ARM = 'M50 113C28 112 13 98 10 74L18 72C22 91 34 100 50 101C66 100 78 91 82 72L90 74C87 98 72 112 50 113Z';
const TROT_BARB = 'M13 46C18 55 23 64 30 71L21.5 72.5L25 82L15.5 76L6 84L7 74L1 75C5 66 9 56 13 46Z';
const TROT_VEIN = 'M13 53C15.5 60 17 66 17.5 73L13.5 75L9.5 74C10 67 11.5 60 13 53Z';
const wheel = (cx, cy, r, turn) => {
  const spoke = (k) => {
    const a = turn + k * 45;
    const side = (rr, w, s) => at(cx, cy, Math.hypot(rr, w), a + (s * Math.atan2(w, rr) * 180) / Math.PI);
    return P(`M${side(4, 1.5, -1)}L${side(r + 3, 1.5, -1)}L${side(r + 5, 2.6, -1)}L${side(r + 9, 1.8, -1)}L${side(r + 9, 1.8, 1)}L${side(r + 5, 2.6, 1)}L${side(r + 3, 1.5, 1)}L${side(4, 1.5, 1)}Z`, 'd', G);
  };
  return [...[0, 1, 2, 3, 4, 5, 6, 7].map(spoke), P(circ(cx, cy, r + 1.5) + circ(cx, cy, r - 3.5), 'd', { ...G, evenodd: true }), ...gem(cx, cy, 4.6)];
};
const crown = (x) => P(`M${x - 6} 40L${x - 7.5} 27L${x - 3} 32L${x} 24L${x + 3} 32L${x + 7.5} 27L${x + 6} 40Z`, 'd', G);
SHAPES.trotman = {
  parts: [
    P(tilt(TROT_ARM), 'v'),
    P(tilt(TROT_BARB), 'd', { rim: 1.4 }), P(tilt(flip(TROT_BARB)), 'd', { rim: 1.4 }),
    P(tilt(TROT_VEIN), 'd', G), P(tilt(flip(TROT_VEIN)), 'd', G),
    P('M45.5 26L44 88H56L54.5 26Z', 'x', { rim: 1.4 }),
    P('M22 33.5C38 31.5 62 31.5 78 33.5V38.5C62 40.5 38 40.5 22 38.5Z', 'y', { rim: 1.4 }),
    crown(18), crown(82),
    P('M43 31H57V41H43Z', 'x', G),
    ...wheel(50, 88, 17, 12),
  ],
  cuts: ['M47 48H53M46.7 53H53.3M46.5 58H53.5'],
  shine: ['M26 34.5C31 33.9 36 33.6 40 33.5', 'M60 33.5C65 33.6 70 33.9 74 34.5'],
};

// the North Star: a gold anchor nearly hidden behind the star it's named after, cut like a gem in
// the goal's colour. the light halves are close to white, so it shows on gold whatever the colour is
function starPath(cx, cy, r, inner, points, turn = 0) {
  let d = '';
  for (let i = 0; i < points * 2; i++) d += `${i ? 'L' : 'M'}${at(cx, cy, i % 2 ? inner : r, turn + (i * 180) / points)}`;
  return `${d}Z`;
}
const star4 = (cx, cy, rs, inner, turn = 0) => [0, 1, 2, 3].flatMap((k) => [-1, 1].map((side) => {
  const r = rs[k % rs.length];
  const a = k * 90 + turn;
  return P(`M${cx} ${cy}L${at(cx, cy, r, a)}L${at(cx, cy, inner, a + side * 45)}Z`, 'd', { m: side < 0 ? 'pale' : 'deep' });
}));
const rim4 = (cx, cy, rs, inner, turn = 0) => P(`M${[0, 1, 2, 3].map((k) => `${at(cx, cy, rs[k % rs.length], k * 90 + turn)}L${at(cx, cy, inner, k * 90 + 45 + turn)}`).join('L')}Z`, 'd', { m: 'deep', rim: 3.4 });
const NS_FLUKE = 'M17 40C19 51 24 60 32 67C25.5 66.5 20 69 16 74C12 70.5 7 69.5 1.5 70.5C8 62 13.5 52 17 40Z';
SHAPES.northstar = {
  gold: true,
  parts: [
    P(NS_FLUKE, 'd'), P(flip(NS_FLUKE), 'd'),
    P('M50 114C27 113 13 96 11 66L19 65.5C22 87 33 102 50 103C67 102 78 87 81 65.5L89 66C87 96 73 113 50 114Z', 'v'),
    P('M46 26L45 92H55L54 26Z'),
    P('M27 30.5C40 29 60 29 73 30.5V35.5C60 37 40 37 27 35.5Z', 'y'),
    P('M22 25L29 33L22 41L15 33Z', 'd'), P('M78 25L85 33L78 41L71 33Z', 'd'),
    P(circ(50, 80, 21) + circ(50, 80, 17), 'd', { ...G, evenodd: true }),
    rim4(50, 80, [23], 8, 45), ...star4(50, 80, [23], 8, 45),
    rim4(50, 80, [42, 32, 39, 32], 10), ...star4(50, 80, [42, 32, 39, 32], 10),
    P(circ(50, 80, 3.4), 'r', { m: 'shine' }),
  ],
  shine: ['M30.5 31.5C38 30.7 44 30.5 48 30.5', 'M14.5 72C17 88 25 99.5 36 105'],
};

const GRAD = {
  x: 'x1="0" y1="0" x2="1" y2="0"',
  y: 'x1="0" y1="0" x2="0" y2="1"',
  v: 'x1=".15" y1="0" x2=".55" y2="1"',
  d: 'x1="0" y1="0" x2="1" y2="1"',
};
let ids = 0; // gradient ids must be unique on the page, the same anchor is often drawn many times

function metal(id, c) {
  // a forged bar: bright edge where the light hits, the body colour, then a dark core
  // and a little bounced light on the far edge, so each piece reads as round
  const stops = [[0, tone(c, 0.45)], [0.22, tone(c, 0.16)], [0.5, c], [0.82, tone(c, -0.3)], [1, tone(c, -0.14)]]
    .map(([o, s]) => `<stop offset="${o}" style="stop-color:${s}"/>`).join('');
  return (
    Object.entries(GRAD).map(([k, v]) => `<linearGradient id="${id}${k}" ${v}>${stops}</linearGradient>`).join('') +
    `<radialGradient id="${id}r" cx=".36" cy=".32" r=".75"><stop offset="0" style="stop-color:${tone(c, 0.5)}"/><stop offset=".45" style="stop-color:${c}"/><stop offset="1" style="stop-color:${tone(c, -0.32)}"/></radialGradient>`
  );
}

function draw(style, c) {
  const s = SHAPES[style] || SHAPES.classic;
  const parts = [RING, EYE, ...s.parts];
  const id = `anc${++ids}-`;
  const main = s.gold ? GOLD : c;
  const ink = tone(main, -0.55);
  // each metal a part can ask for, made only when this anchor uses it
  const trim = !s.gold && goldish(c) ? SILVER : GOLD;
  const metals = { gold: trim, gem: tone(c, -0.12), pale: tone(c, 0.72), deep: tone(c, -0.22) };
  const used = new Set(parts.map((p) => p.m).filter((m) => metals[m]));
  const fillOf = (p) => (p.m === 'shine' ? tone(c, 0.7) : `url(#${id}${p.m ?? ''}${p.g})`);
  const rule = (p) => (p.evenodd ? ' fill-rule="evenodd"' : '');
  // one thick dark pass under everything gives the whole anchor a single clean outline
  const outline = parts.map((p) => `<path d="${p.d}"${rule(p)} style="fill:${ink};stroke:${ink}" stroke-width="3.6" stroke-linejoin="round"/>`).join('');
  const rim = (p) => (p.rim ? ` stroke-width="${p.rim}" stroke-linejoin="round" paint-order="stroke" style="fill:${fillOf(p)};stroke:${p.m === 'gold' ? tone(trim, -0.62) : ink}"` : ` style="fill:${fillOf(p)}"`);
  const body = parts
    .map((p) => `<path d="${p.d}"${rule(p)}${rim(p)}/>` + (p.dim ? `<path d="${p.d}"${rule(p)} fill="#000" opacity="${p.dim}"/>` : ''))
    .join('');
  const shine = [ringShine, ...s.shine].map((d) => `<path d="${d}"/>`).join('');
  return {
    defs: `<defs>${metal(id, main)}${[...used].map((m) => metal(`${id}${m}`, metals[m])).join('')}</defs>`,
    ink,
    main,
    outline,
    art:
      outline +
      body +
      (s.cuts ? `<path d="${s.cuts.join('')}" style="stroke:${ink}" stroke-width="1.3" stroke-linecap="round" fill="none" opacity=".6"/>` : '') +
      `<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".55">${shine}</g>` +
      `<circle cx="48.4" cy="23" r="1.6" fill="#fff" opacity=".6"/>`,
  };
}

// the anchor's inner parts as svg markup (no <svg> wrapper), for drawing inside scenes
export function anchorParts(style, color, { shadow = true } = {}) {
  const a = draw(style, color);
  const back = shadow ? `<g transform="translate(2.5 3.5)" opacity=".45">${a.outline.replaceAll(a.ink, tone(a.main, -0.7))}</g>` : '';
  return a.defs + back + a.art;
}

export function anchorSvg(style, color, { size = 40, label = '', shadow = true, cls = '' } = {}) {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="anchor-icon ${cls}" width="${size}" height="${size * 1.2}" viewBox="-4 -2 108 124" ${a11y}>${anchorParts(style, color, { shadow })}</svg>`;
}

// a glowing ring with the goal's anchor in the middle. frac (0..1) fills the ring like a
// progress arc; leave it out for a full ring
export function orbit(goal, { size = 56, frac = null, width = 5, cls = '' } = {}) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const f = frac == null ? 1 : Math.max(0, Math.min(1, frac));
  const arc = f > 0
    ? `<circle class="arc" cx="50" cy="50" r="${r}" stroke-width="${width}" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/>`
    : '';
  return `<svg class="orbit ${cls}" style="--c:${goal.color}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">
    <circle class="track" cx="50" cy="50" r="${r}" stroke-width="${width}"/>${arc}
    <g class="glyph" transform="translate(28 23.5) scale(.44)">${anchorParts(goal.style, goal.color, { shadow: false })}</g>
  </svg>`;
}

// kept for the places that just want "this goal's anchor, in a ring"
export const anchorBadge = (goal, size = 56) => orbit(goal, { size });
