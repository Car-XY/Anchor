// daylight: the accent, text and anchors follow the sun. a handful of colour stops around
// the clock (sunrise apricot, morning gold, cool blue through the afternoon, indigo at dusk,
// dim moonlight at night) are blended in OKLab so the in-betweens stay clean instead of
// going muddy, then written onto :root as the usual theme tokens. css transitions on those
// tokens (see main.css) make each step a slow fade rather than a jump

import { store } from './util.js';

// [hour, colour]. the colour is the dark-theme accent; light-theme values are derived from it
const STOPS = [
  [0, '#7b87ad'], // night: moonlit slate
  [4.5, '#7b87ad'],
  [6, '#b48aa0'], // first light: mauve
  [7.25, '#e8976c'], // sunrise: apricot
  [9.5, '#ddb468'], // morning: gold
  [12.5, '#a3c0c2'], // midday: pale sea glass
  [15.5, '#86a9d6'], // afternoon: clear blue
  [18.5, '#8d8dcb'], // dusk: indigo
  [21, '#7b87ad'], // nightfall
  [24, '#7b87ad'],
];

// how far into night it is, 0 (day) .. 1 (deep night)
const NIGHT = [[0, 1], [4.5, 1], [7, 0], [18, 0], [21.5, 1], [24, 1]];

// ---------- colour maths ----------
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const rgb2hex = (c) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);

function toLab(hex) {
  const [r, g, b] = hex2rgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return rgb2hex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(gam));
}

// mix two hex colours, t = share of b
export const mix = (a, b, t) => {
  const A = toLab(a);
  const B = toLab(b);
  return fromLab(A.map((v, i) => v + (B[i] - v) * t));
};
const alpha = (hex, a) => `rgb(${hex2rgb(hex).map((v) => Math.round(v * 255)).join(' ')} / ${a})`;

// smooth (eased) interpolation along a list of [hour, value] stops
function along(stops, hour, blend) {
  let i = 0;
  while (i < stops.length - 2 && hour >= stops[i + 1][0]) i++;
  const [h0, v0] = stops[i];
  const [h1, v1] = stops[i + 1];
  const t = h1 === h0 ? 0 : (hour - h0) / (h1 - h0);
  return blend(v0, v1, t * t * (3 - 2 * t));
}

// ---------- the palette for a moment of the day ----------
// --faint keeps 4.5:1 on every surface at every hour (night in the light theme is the tightest)
export function daylightPalette(hour, mode = 'dark') {
  hour = ((hour % 24) + 24) % 24;
  const sun = along(STOPS, hour, mix);
  const night = along(NIGHT, hour, (a, b, t) => a + (b - a) * t);

  if (mode === 'dark') {
    const bg = mix(mix('#0e0d0c', sun, 0.035), '#07080c', 0.7 * night);
    const text = mix(mix('#f3eee4', sun, 0.08), bg, 0.1 * night);
    const accent = mix(sun, bg, 0.14 * night);
    return {
      sun, night,
      vars: {
        '--bg': bg,
        '--text': text,
        '--muted': alpha(text, 0.66),
        '--faint': alpha(text, 0.6), // keep in step with main.css: small text needs 4.5:1
        '--surface': mix(mix('#181614', sun, 0.03), '#0f1015', 0.6 * night),
        '--surface-2': mix(mix('#1f1d1a', sun, 0.03), '#15161c', 0.6 * night),
        '--rail': alpha(bg, 0.72),
        '--sticky': alpha(mix(bg, '#ffffff', 0.015), 0.85),
        '--scrim': alpha(bg, 0.74 + 0.06 * night),
        '--accent': accent,
        '--accent-ink': mix(accent, '#ffffff', 0.18),
        '--tod-glow': alpha(sun, 0.28 - 0.1 * night),
      },
    };
  }
  const bg = mix(mix('#f3efe6', sun, 0.05), '#c4c6cf', 0.28 * night);
  const text = mix('#1c1a17', sun, 0.08);
  return {
    sun, night,
    vars: {
      '--bg': bg,
      '--text': text,
      '--muted': alpha(text, 0.77),
      '--faint': alpha(text, 0.66),
      '--surface': mix(mix('#fbf9f4', sun, 0.03), '#d9dae1', 0.25 * night),
      '--surface-2': mix(mix('#f6f2ea', sun, 0.04), '#d0d2da', 0.25 * night),
      '--rail': alpha(bg, 0.78),
      '--sticky': alpha(bg, 0.82),
      '--scrim': alpha(bg, 0.8),
      '--accent': mix(sun, '#1c1a17', 0.32),
      '--accent-ink': mix(sun, '#1c1a17', 0.48),
      '--tod-glow': alpha(sun, 0.22),
    },
  };
}

// ---------- the light that falls on the anchors ----------
// an svg filter washes every anchor in the colour of the hour: a warm glaze at sunrise, a
// cool one through the day, a deep blue shade at night. goal colours stay recognisable
let filterEl = null;
function anchorLight() {
  if (filterEl) return filterEl;
  const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  holder.setAttribute('aria-hidden', 'true');
  holder.setAttribute('width', '0');
  holder.setAttribute('height', '0');
  holder.style.position = 'absolute';
  holder.innerHTML = `<filter id="tod-light" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
      <feFlood data-wash result="wash"/>
      <feComposite in="wash" in2="SourceGraphic" operator="in" result="tint"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="tint"/></feMerge>
    </filter>`;
  document.body.append(holder);
  filterEl = holder.querySelector('[data-wash]');
  return filterEl;
}

function paintAnchors({ sun, night }, mode) {
  const wash = anchorLight();
  // daytime: a thin glaze of the sun colour. night: a deep shade that dims the anchor
  const shade = mode === 'dark' ? '#0a1030' : '#1d2547';
  wash.setAttribute('flood-color', mix(sun, shade, night));
  wash.setAttribute('flood-opacity', (0.16 + 0.22 * night).toFixed(3));
}

// ---------- wiring ----------
const KEYS = Object.keys(daylightPalette(12).vars);
let previewHour = null;

export const daylightOn = () => store.get('anchor.daylight', true);
const nowHour = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

// write the palette for now (or the preview hour) onto :root, or clear it when turned off
export function applyDaylight(mode) {
  const root = document.documentElement;
  if (!daylightOn() && previewHour == null) {
    KEYS.forEach((k) => root.style.removeProperty(k));
    root.removeAttribute('data-daylight');
    filterEl?.setAttribute('flood-opacity', '0');
    return;
  }
  const pal = daylightPalette(previewHour ?? nowHour(), mode);
  Object.entries(pal.vars).forEach(([k, v]) => root.style.setProperty(k, v));
  root.dataset.daylight = '';
  paintAnchors(pal, mode);
}

// settings uses this to scrub through the day; null goes back to the clock
export function previewDaylight(hour, mode) {
  previewHour = hour;
  applyDaylight(mode);
}

// the whole day as a gradient, for the preview slider's track
export function dayGradient(mode) {
  const stops = [];
  for (let h = 0; h <= 24; h += 1) stops.push(`${daylightPalette(h, mode).vars['--accent']} ${((h / 24) * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
