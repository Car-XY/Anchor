export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const pct = (rate) => (rate == null ? '-' : `${Math.round(rate * 100)}%`);

// dates are YYYY-MM-DD strings everywhere. new Date('2026-01-01') parses as UTC
// and can land on the wrong day, so these build local dates instead
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
// habits can be scheduled on some weekdays only. days: [0..6], Monday = 0 (missing = every day)
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const weekday = (s) => (parse(s).getDay() + 6) % 7;
export const inRange = (h, d) => d >= h.start && (!h.end || d <= h.end);
// days a goal was paused (or already finished), as [first day, day it resumed or null]
export const isPaused = (h, d) => (h.pauses ?? []).some(([from, until]) => d >= from && (!until || d < until));
// flexible habits (n times a week) can't be worked out here, so only days they were held count
export const isDue = (h, d) =>
  inRange(h, d) && !isPaused(h, d) && ((h.active ?? true) || !!h.pauses?.length) && (h.per_week ? h.done.includes(d) : !h.days || h.days.includes(weekday(d)));
/** how much of a habit was held on a day, 0 to 1: 10 of 20 pages is half (the backend's partial()) */
export const heldOn = (h, d) => (h.done.includes(d) ? 1 : h.target ? Math.min(1, (h.amounts?.[d] ?? 0) / h.target) : 0);
export function scheduleText(days, perWeek) {
  if (perWeek) return `${perWeek}× a week`;
  if (!days || days.length === 7) return 'Every day';
  const key = days.join(',');
  if (key === '0,1,2,3,4') return 'Weekdays';
  if (key === '5,6') return 'Weekends';
  return days.map((d) => WEEKDAYS[d]).join(' · ');
}
// making a date formatter is slow, and Progress and Calendar need thousands of dates, so each kind is kept
const formats = new Map();
export function fmtDate(date, opts) {
  const key = JSON.stringify(opts);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(undefined, opts));
  return formats.get(key).format(date);
}
export const fmt = (s, opts = { day: 'numeric', month: 'short' }) => fmtDate(parse(s), opts);

export function timeOfDay(hour = new Date().getHours()) {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function greeting(name) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

export const store = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode or blocked storage: keep going without it */
    }
  },
};

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// small markdown renderer for companion replies (paragraphs, lists, bold, italic)
// escapes everything first so model output can't inject html
export function renderMarkdown(src) {
  const inline = (t) =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
  const out = [];
  let list = null;
  for (const raw of String(src).split('\n')) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const tag = ul ? 'ul' : 'ol';
      if (!list || list.tag !== tag) {
        if (list) out.push(`</${list.tag}>`);
        list = { tag };
        out.push(`<${tag}>`);
      }
      out.push(`<li>${inline((ul || ol)[1])}</li>`);
      continue;
    }
    if (list) {
      out.push(`</${list.tag}>`);
      list = null;
    }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  if (list) out.push(`</${list.tag}>`);
  return out.join('');
}
