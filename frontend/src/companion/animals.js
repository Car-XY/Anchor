// companion characters as inline svg, all facing right (viewBox 0 0 120 90).
// soft storybook style: smooth single-piece bodies, countershading (darker back, pale belly),
// a thin outline in a deeper tone of the body, and big glossy eyes with lids.
// mood comes from the sea state: calm = happy, open = focused, storm = worried.
// the .tail, .fin, .wiggle and .eye groups are animated from main.css

export const ANIMALS = {
  seal: { label: 'Seal', blurb: 'Patient and steady' },
  fish: { label: 'Fish', blurb: 'Quick and cheerful' },
  shark: { label: 'Shark', blurb: 'Direct, keeps you moving' },
  turtle: { label: 'Turtle', blurb: 'Slow and sure' },
  octopus: { label: 'Octopus', blurb: 'Juggles a lot at once' },
};

const INK = '#1b1b1f';
let uid = 0; // gradient and clip ids must be unique, the same critter can be on screen more than once

const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('');
const linear = (id, list, [x1, y1, x2, y2] = [0, 0, 0, 1]) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const radial = (id, list, cx = 0.4, cy = 0.3, r = 0.8) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;
// a soft white gloss that fades out, laid over the top of a head or shell
const gloss = (id) => radial(id, [[0, '#fff', 0.55], [1, '#fff', 0]], 0.5, 0.5, 0.5);

// a glossy eye: dark iris with a warm ring, two catchlights, and a lid in the body colour
function eye(x, y, r = 4.6, lid = null) {
  return `<g class="eye">
    <ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.14}" fill="${INK}"/>
    <ellipse cx="${x}" cy="${y + r * 0.1}" rx="${r * 0.72}" ry="${r * 0.82}" fill="none" stroke="#6b5240" stroke-width="${r * 0.22}" opacity=".55"/>
    <circle cx="${x + r * 0.3}" cy="${y - r * 0.42}" r="${r * 0.4}" fill="#fff"/>
    <circle cx="${x - r * 0.38}" cy="${y + r * 0.48}" r="${r * 0.17}" fill="#fff" opacity=".85"/>
    ${lid ? `<path d="M${x - r * 1.15} ${y - r * 0.35}Q${x} ${y - r * 1.75} ${x + r * 1.15} ${y - r * 0.35}" fill="none" stroke="${lid}" stroke-width="${r * 0.32}" stroke-linecap="round"/>` : ''}
  </g>`;
}

function mouth(x, y, mood, w = 4) {
  const d =
    mood === 'storm'
      ? `M${x - w} ${y + 2} Q${x} ${y - 1.5} ${x + w} ${y + 2}`
      : mood === 'open'
        ? `M${x - w * 0.7} ${y + 0.8} Q${x} ${y + 1.3} ${x + w * 0.7} ${y + 0.8}`
        : `M${x - w} ${y} Q${x} ${y + w * 0.95} ${x + w} ${y}`;
  return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
}

function mood(ex, ey, m, cheeks = []) {
  if (m === 'storm') {
    return (
      `<path d="M${ex - 5} ${ey - 8} Q${ex} ${ey - 10.8} ${ex + 4.5} ${ey - 10.5}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>` +
      `<path d="M${ex + 11} ${ey - 13} q3 4.6 0 6.8 q-3 -2.2 0 -6.8z" fill="#bfe3f2" stroke="#6fa6bf" stroke-width=".8"/>` +
      `<circle cx="${ex + 10.4}" cy="${ey - 8.6}" r=".8" fill="#fff"/>`
    );
  }
  if (m === 'calm') return cheeks.map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="2.5" fill="#e8869c" opacity=".42"/>`).join('');
  return '';
}

// a tapered, curling arm built along a cubic curve, with suckers on the inner side
function tentacle([p0, p1, p2, p3], w0, w1, fill, edge, sucker, side = 1) {
  const n = 18;
  const pt = (t) => {
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((i) => k[0] * p0[i] + k[1] * p1[i] + k[2] * p2[i] + k[3] * p3[i]);
  };
  const left = [], right = [], cups = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const [x, y] = pt(t);
    const [ax, ay] = pt(Math.min(1, t + 0.01));
    const [bx, by] = pt(Math.max(0, t - 0.01));
    const len = Math.hypot(ax - bx, ay - by) || 1;
    const nx = -(ay - by) / len, ny = (ax - bx) / len;
    const w = (w0 + (w1 - w0) * Math.pow(t, 0.8)) / 2;
    left.push([x + nx * w, y + ny * w]);
    right.push([x - nx * w, y - ny * w]);
    if (i > 3 && i < n - 2 && i % 3 === 0) cups.push([x + nx * w * 0.55 * side, y + ny * w * 0.55 * side, Math.max(0.6, w * 0.34)]);
  }
  const f = (n) => n.toFixed(1);
  const tip = pt(1);
  const d = `M${left.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Q${f(tip[0] + (tip[0] - pt(0.95)[0]) * 1.4)} ${f(tip[1] + (tip[1] - pt(0.95)[1]) * 1.4)} ${right.reverse().map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
  return (
    `<path d="${d}" fill="${fill}" stroke="${edge}" stroke-width="1.2" stroke-linejoin="round"/>` +
    cups.map(([x, y, r]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${sucker}" stroke="${edge}" stroke-width=".5" stroke-opacity=".6"/>`).join('')
  );
}

const DRAW = {
  shark(m, id) {
    const line = '#2d4a5c';
    const body = 'M22 46C34 34 58 27 84 28.5C101 29.5 113 37 117 46.5C118.6 50.6 116.4 54.8 111 57.6C100 63.4 82 66 62 65C44 64 30 57 22 46Z';
    return `
      <defs>
        ${linear(`${id}b`, [[0, '#4c7896'], [0.45, '#6d98b4'], [0.62, '#a9c3d2'], [0.75, '#e6eef1']])}
        ${linear(`${id}f`, [[0, '#5a86a3'], [1, '#3c6580']])}
        ${gloss(`${id}g`)}
      </defs>
      <g class="tail"><path d="M28 46C21 38 15 27 7.4 18.6C6.2 17.4 4.4 18.2 4.8 19.8C6.6 30 8.6 39 11.6 47C9 54 7.6 61 6.6 68.8C6.4 70.4 8 71.2 9 70.2C15.4 63.4 21.6 56 28 48Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.3" stroke-linejoin="round"/></g>
      <path d="M56 30.6C58.2 20.4 63.4 11.6 73 6.6C74.6 5.8 76 7 75.4 8.6C72.8 15.4 72.8 23 76.4 30.2Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M38 59C36.8 62.6 34.4 65.2 30.6 66.6C32.6 63 33 60 32.6 57Z" fill="#3f6985" stroke="${line}" stroke-width="1" stroke-linejoin="round"/>
      <path d="${body}" fill="url(#${id}b)" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/>
      <g fill="none" stroke="${line}" stroke-width="1.2" stroke-linecap="round" opacity=".38"><path d="M83 39.6C81.4 44.4 81.4 49.4 83 54"/><path d="M87.6 39C86 44 86 49.6 87.6 54.6"/><path d="M92.2 39.4C90.8 44 90.8 49 92.2 53.6"/></g>
      <path d="M32 41.6C46 34 64 30.6 84 31.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".28"/>
      <ellipse cx="96" cy="33" rx="9" ry="3.4" fill="url(#${id}g)"/>
      <g class="fin"><path d="M71 60C70 69 64.6 76.4 55.4 80.8C54 81.4 53 80.2 53.8 79C57.4 72.4 58.8 66 59.2 59.2Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.3" stroke-linejoin="round"/></g>
      ${eye(98, 42, 4.2, '#4f7a96')}${mouth(106, 54, m, 3.4)}${mood(98, 42, m, [[101, 50]])}`;
  },
  fish(m, id) {
    const line = '#6f5a22';
    const teal = '#2f6f8c';
    const body = 'M30 46C38 26 60 15 84 18C101 20.5 110 32 110 45C110 58 100 70 82 73.5C60 77 38 66 30 46Z';
    const band = (x, w) => `M${x} 8C${x - 8} 36 ${x - 6} 62 ${x + 2} 86L${x + 2 + w} 86C${x - 6 + w} 62 ${x - 8 + w} 36 ${x + w} 8Z`;
    return `
      <defs>
        <clipPath id="${id}c"><path d="${body}"/></clipPath>
        ${linear(`${id}b`, [[0, '#d8a73e'], [0.5, '#ecc761'], [1, '#f6e2a2']])}
        ${linear(`${id}s`, [[0, '#2a5f7a'], [1, '#3f87a4']], [0, 0, 1, 0])}
        ${linear(`${id}f`, [[0, teal, 0.95], [1, '#5aa3bd', 0.8]], [0, 0, 1, 1])}
        ${gloss(`${id}g`)}
      </defs>
      <g class="tail"><path d="M34 46C26.6 39.4 18.6 34.2 9.6 32C8.2 31.6 7.2 32.8 7.8 34C11.6 41.4 12 50.6 7.8 58C7.2 59.2 8.4 60.4 9.8 60C18.4 57.6 26.6 53 34 47Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M12 37L30 45M11 46H31M12 55L30 47" stroke="#fff" stroke-width=".9" opacity=".3" stroke-linecap="round"/></g>
      <path d="M50 24C56 13 69 7.6 82 9.4C88 10.2 92.4 13.6 94.6 18.6C84.6 16 70.6 17.4 57.6 25.4Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M54 68.6C59 75.6 68 79.4 77 77.4C71 74.8 65 72.4 60.6 67.6Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="${body}" fill="url(#${id}b)"/>
      <g clip-path="url(#${id}c)">
        <g fill="url(#${id}s)" stroke="#f8e9b8" stroke-width="1" stroke-opacity=".7">
          <path d="${band(51, 7.5)}"/><path d="${band(69, 7.5)}"/><path d="${band(86, 5)}"/>
        </g>
        <path d="M30 60C48 74 76 80 110 58V90H30Z" fill="#fff" opacity=".12"/>
      </g>
      <path d="${body}" fill="none" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/>
      <ellipse cx="88" cy="27" rx="12" ry="5" fill="url(#${id}g)"/>
      <g class="fin"><path d="M74 54C79.6 60.6 80 68.6 73.4 74.6C71.6 67 69.4 61 67.6 55.2Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.1" stroke-linejoin="round" opacity=".92"/>
        <path d="M70 57L73.4 71M72.8 56.4L76.6 66" stroke="#fff" stroke-width=".8" opacity=".35" stroke-linecap="round"/></g>
      ${eye(97, 40, 4.4, '#c99a3a')}${mouth(104, 52, m, 2.8)}${mood(97, 40, m, [[101, 50]])}`;
  },
  turtle(m, id) {
    const line = '#3c4a22';
    const skinLine = '#56703c';
    const plate = (pts) => `<path d="M${pts}Z" fill="url(#${id}p)" stroke="url(#${id}p)" stroke-width="4" stroke-linejoin="round"/>`;
    const skin = `fill="url(#${id}k)" stroke="${skinLine}" stroke-width="1.3" stroke-linejoin="round"`;
    const dots = (list) => list.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.8}" fill="#6f8c52" opacity=".55"/>`).join('');
    return `
      <defs>
        ${linear(`${id}k`, [[0, '#a9c08a'], [1, '#86a468']])}
        ${radial(`${id}s`, [[0, '#7e9448'], [0.7, '#5a6e30'], [1, '#46561f']], 0.42, 0.25, 0.85)}
        ${linear(`${id}p`, [[0, '#a3b468'], [1, '#76893f']])}
        ${gloss(`${id}g`)}
      </defs>
      <g class="tail"><path d="M28 60C21.6 65.4 15.4 68.6 9.2 68.8C7.8 68.8 7.4 67.6 8.4 66.8C13.4 63 18.6 59 24.6 56Z" ${skin}/></g>
      <path d="M44 62C40 72.6 32.6 79.6 22.6 82.4C21 82.8 20.2 81.4 21.2 80.4C26 75 30.6 68 35.4 60Z" ${skin}/>
      ${dots([[33, 72, 1.6], [28, 77, 1.2]])}
      <path d="M88 51C91 40.6 98.6 31.4 107 29.4C115.2 27.6 120 33.4 119.6 41.2C119.2 49 113.2 54.6 104.2 56C97.6 57 92 55.4 88 51Z" ${skin}/>
      ${dots([[100, 33, 1.5], [104, 30.6, 1.1], [96, 38, 1.2], [99, 51, 1.3]])}
      <path d="M22 59C22 33.6 40.6 18.6 61.4 18.6C82.2 18.6 100.6 33.6 100.6 59Z" fill="url(#${id}s)" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/>
      ${plate('51 26 71.6 26 76 34.4 70.4 41.4 52.2 41.4 46.6 34.4')}
      ${plate('52.4 45.4 70.2 45.4 75.4 54.4 47.2 54.4')}
      ${plate('29.6 53.6 32.6 42.8 41.6 37.2 47.4 44.2 43 53.6')}
      ${plate('93.2 53.6 90.2 42.8 81.2 37.2 75.4 44.2 79.8 53.6')}
      <ellipse cx="54" cy="27" rx="15" ry="6" fill="url(#${id}g)"/>
      <path d="M18.6 59.4C18.6 56.6 21 55 24 55H98.8C101.8 55 104.2 56.6 104.2 59.4C104.2 62.6 101.8 64.2 98.8 64.2H24C21 64.2 18.6 62.6 18.6 59.4Z" fill="#cfc98e" stroke="${line}" stroke-width="1.3"/>
      <path d="M33 55.4V64M45 55.4V64M57 55.4V64M69 55.4V64M81 55.4V64M93 55.4V64" stroke="#8f8a55" stroke-width="1" opacity=".7"/>
      <path d="M24 57.2H98" stroke="#fff" stroke-width="1.2" opacity=".35" stroke-linecap="round"/>
      <g class="fin"><path d="M80 60C86 70.6 95 78 107 81C108.8 81.4 109.8 79.8 108.8 78.4C104 70.4 96 63.4 86 58Z" ${skin}/>${dots([[92, 70, 1.7], [98, 75, 1.3], [88, 64.6, 1.2]])}</g>
      ${eye(108, 38, 4, '#86a468')}${mouth(113.4, 48, m, 3)}${mood(108, 38, m, [[110, 47]])}`;
  },
  octopus(m, id) {
    const line = '#9a5468';
    const arm = (c, back = false) => tentacle(c, 9.5, 1.4, back ? `url(#${id}d)` : `url(#${id}a)`, line, '#f0c3cd', c[3][0] < 60 ? -1 : 1);
    return `
      <defs>
        ${radial(`${id}h`, [[0, '#f4c6cf'], [0.55, '#e39cab'], [1, '#c27486']], 0.4, 0.28, 0.85)}
        ${linear(`${id}a`, [[0, '#dd94a4'], [1, '#c98092']])}
        ${linear(`${id}d`, [[0, '#bf7487'], [1, '#a9677a']])}
        ${gloss(`${id}g`)}
      </defs>
      <g class="wiggle">
        ${arm([[56, 56], [55, 72], [50, 82], [46, 85]], true)}${arm([[64, 56], [65, 72], [70, 82], [74, 85]], true)}
        ${arm([[38, 50], [26, 60], [12, 59], [12, 48]])}${arm([[44, 55], [38, 70], [24, 77], [19, 68]])}${arm([[52, 57], [51, 72], [43, 83], [35, 80]])}
        ${arm([[68, 57], [69, 72], [77, 83], [85, 80]])}${arm([[76, 55], [82, 70], [96, 77], [101, 68]])}${arm([[82, 50], [94, 60], [108, 59], [108, 48]])}
      </g>
      <path d="M60 5.6C78.4 5.6 91.4 18.8 91.4 35C91.4 47.4 83.6 55.6 72.6 58.2C64.6 60 55.4 60 47.4 58.2C36.4 55.6 28.6 47.4 28.6 35C28.6 18.8 41.6 5.6 60 5.6Z" fill="url(#${id}h)" stroke="${line}" stroke-width="1.4"/>
      <ellipse cx="48" cy="18" rx="11" ry="7" fill="url(#${id}g)" transform="rotate(-20 48 18)"/>
      <g fill="#b56a7e" opacity=".5"><circle cx="74" cy="14" r="2.6"/><circle cx="81" cy="21" r="1.8"/><circle cx="68.4" cy="9.6" r="1.5"/><circle cx="84" cy="30" r="1.4"/></g>
      ${eye(50, 37, 4.8, '#c27486')}${eye(70, 37, 4.8, '#c27486')}${mouth(60, 47, m, 3.4)}${mood(70, 37, m, [[43, 46], [77, 46]])}`;
  },
  seal(m, id) {
    const line = '#4f6576';
    const body = 'M12 58C11 46 30 36.4 58 35.4C72 34.9 80.4 33 84.6 28.8C89.6 23.6 96.4 21.2 103.2 22.6C112.2 24.4 118.4 32 118.4 41.6C118.4 50.6 112.6 57 104.4 60.2C92.6 67.8 78 72 60 72C36 72 14 69 12 58Z';
    return `
      <defs>
        <clipPath id="${id}c"><path d="${body}"/></clipPath>
        ${linear(`${id}b`, [[0, '#7f95a8'], [0.45, '#9db1c1'], [0.75, '#c6d3dc'], [1, '#e6ecf0']])}
        ${linear(`${id}f`, [[0, '#7890a4'], [1, '#5d7489']])}
        ${gloss(`${id}g`)}
      </defs>
      <g class="tail"><path d="M19 56C11 50 4.6 48.8 2.8 51.4C2 53 4.6 55.2 9.2 57.2C4.4 60.2 2.2 63.2 3.6 65.2C5.4 67.4 11.4 64.6 19.6 61Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.3" stroke-linejoin="round"/></g>
      <path d="${body}" fill="url(#${id}b)" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/>
      <g clip-path="url(#${id}c)" fill="#5f768a" opacity=".22">
        <ellipse cx="48" cy="42" rx="3.4" ry="2.2"/><ellipse cx="60" cy="40" rx="2.2" ry="1.6"/><ellipse cx="38" cy="47" rx="2.4" ry="1.6"/><ellipse cx="70" cy="44" rx="2.8" ry="1.8"/><ellipse cx="54" cy="48" rx="1.8" ry="1.3"/><ellipse cx="28" cy="51" rx="1.8" ry="1.2"/>
      </g>
      <path d="M22 50C34 41 52 38 72 37.6C80 37.4 86 34 90 29.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".3"/>
      <ellipse cx="100" cy="29" rx="10" ry="4.6" fill="url(#${id}g)" transform="rotate(-12 100 29)"/>
      <path d="M101 47.4C101 42.6 106 40.2 111 41C116.2 41.8 119.2 45 118.8 49C118.4 53 113.6 55.4 108.6 55C103.8 54.6 101 51.6 101 47.4Z" fill="#e8eef1" stroke="${line}" stroke-width=".9" stroke-opacity=".5"/>
      <g fill="#8a9cab"><circle cx="106.4" cy="48" r=".7"/><circle cx="109" cy="49.6" r=".7"/><circle cx="105.6" cy="51" r=".7"/><circle cx="112.6" cy="50.4" r=".7"/><circle cx="115.4" cy="48.8" r=".7"/></g>
      <path d="M107 50L96 48M107 51.6L96.6 53M114 50L120 48.4M114 51.4L120.4 52.6" stroke="#7a8d9c" stroke-width=".8" stroke-linecap="round" opacity=".8"/>
      <path d="M110.6 42.6C111.2 41 115.6 41 116.4 42.6C116.8 43.8 114.8 45.8 113.4 46C112 45.8 110.2 43.8 110.6 42.6Z" fill="${INK}"/>
      <ellipse cx="112.4" cy="42.6" rx="1.1" ry=".6" fill="#fff" opacity=".6"/>
      <g class="fin"><path d="M68 63.6C67 72 62 78.4 54 81.8C52.6 82.4 51.6 81 52.4 80C56 75 58 69 58.6 63Z" fill="url(#${id}f)" stroke="${line}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M60.6 70.6L57.6 77M64 69.6L61 76" stroke="${line}" stroke-width=".8" opacity=".45" stroke-linecap="round"/></g>
      ${eye(99, 35, 5, '#7f95a8')}${mouth(109.6, 52.6, m, 2.6)}${mood(99, 35, m, [[95, 46]])}`;
  },
};

export function animalSvg(kind, m = 'calm', { title } = {}) {
  const draw = DRAW[kind] || DRAW.seal;
  return `<svg class="critter" viewBox="0 0 120 90" aria-hidden="${title ? 'false' : 'true'}"${title ? ` role="img" aria-label="${title}"` : ''}>${draw(m, `critter${++uid}-`)}</svg>`;
}
