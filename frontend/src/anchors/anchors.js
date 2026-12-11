// anchor designs for goals. each one is drawn in a 100 x 120 box with the ring
// at the top (50, 13), so the chain always attaches in the same place

export const ANCHOR_STYLES = {
  classic: 'Classic',
  navy: 'Navy',
  mushroom: 'Mushroom',
  grapnel: 'Grapnel',
  danforth: 'Danforth',
  plough: 'Plough',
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
  const ink = tone(c, -0.55);
  const rule = (p) => (p.evenodd ? ' fill-rule="evenodd"' : '');
  // one thick dark pass under everything gives the whole anchor a single clean outline
  const outline = parts.map((p) => `<path d="${p.d}"${rule(p)} style="fill:${ink};stroke:${ink}" stroke-width="3.6" stroke-linejoin="round"/>`).join('');
  const body = parts
    .map((p) => `<path d="${p.d}"${rule(p)} fill="url(#${id}${p.g})"/>` + (p.dim ? `<path d="${p.d}"${rule(p)} fill="#000" opacity="${p.dim}"/>` : ''))
    .join('');
  const shine = [ringShine, ...s.shine].map((d) => `<path d="${d}"/>`).join('');
  return {
    defs: `<defs>${metal(id, c)}</defs>`,
    outline,
    art:
      outline +
      body +
      `<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".55">${shine}</g>` +
      `<circle cx="48.4" cy="23" r="1.6" fill="#fff" opacity=".6"/>`,
  };
}

// the anchor's inner parts as svg markup (no <svg> wrapper), for drawing inside scenes
export function anchorParts(style, color, { shadow = true } = {}) {
  const a = draw(style, color);
  const back = shadow ? `<g transform="translate(2.5 3.5)" opacity=".45">${a.outline.replaceAll(tone(color, -0.55), tone(color, -0.7))}</g>` : '';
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
