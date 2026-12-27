// small motion helpers: charts and numbers build themselves when a view opens or when you
// switch what a chart shows. everything uses the Web Animations API on markup the views already
// render, so a view only has to call grow(el) and doesn't need to know how it animates
import { prefersReducedMotion } from './util.js';

const EASE = 'cubic-bezier(.22, 1, .36, 1)';

// start a number at 0 and count up to what's on screen, keeping any suffix ("1,840 m", "77%")
function countUp(el, delay) {
  const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
  if (!node) return;
  const text = node.textContent;
  const m = text.match(/-?[\d,]*\.?\d+/);
  if (!m) return;
  const target = Number(m[0].replace(/,/g, ''));
  if (!Number.isFinite(target) || target === 0) return;
  const decimals = (m[0].split('.')[1] || '').length;
  const before = text.slice(0, m.index);
  const after = text.slice(m.index + m[0].length);
  const fmt = (v) => before + v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + after;
  const ms = Math.min(1400, 600 + Math.log10(Math.abs(target) + 1) * 220);
  const t0 = performance.now() + delay;
  node.textContent = fmt(0);
  const tick = (now) => {
    if (!node.isConnected) return;
    const p = Math.min(1, Math.max(0, (now - t0) / ms));
    const e = 1 - Math.pow(1 - p, 4);
    node.textContent = p >= 1 ? text : fmt(Number((target * e).toFixed(decimals)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const play = (el, frames, opts) => el.animate(frames, { easing: EASE, fill: 'backwards', ...opts });

// a redraw replaces the bar and the rings, so their css transitions never run. read where they are
// now, and the function returned moves the new ones on from there. one that's still moving when the
// next redraw comes carries on from wherever it got to
export function keepBar(bar, key) {
  const fill = bar?.firstElementChild;
  if (!fill || bar.dataset.bar !== String(key) || prefersReducedMotion()) return () => {};
  const from = `${((fill.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100 || 0).toFixed(2)}%`;
  return (root) => {
    const next = root.querySelector('.bar > i');
    if (next && Math.abs(parseFloat(from) - parseFloat(next.style.width)) > 0.1) play(next, [{ width: from }, { width: next.style.width }], { duration: 700 });
  };
}
export function keepRings(root) {
  if (prefersReducedMotion()) return () => {};
  const arcs = () => [...root.querySelectorAll('[data-goal]')].map((b) => [b.dataset.goal, b.querySelector('.arc')]).filter(([, arc]) => arc);
  const was = new Map(arcs().map(([id, arc]) => [id, getComputedStyle(arc).strokeDasharray]));
  return () =>
    arcs().forEach(([id, arc]) => {
      const to = getComputedStyle(arc).strokeDasharray;
      if (was.has(id) && was.get(id) !== to) play(arc, [{ strokeDasharray: was.get(id) }, { strokeDasharray: to }], { duration: 800 });
    });
}

// build the charts inside root. stagger staggers sibling items in lists a little
export function grow(root, { numbers = true } = {}) {
  if (!root || prefersReducedMotion()) return;
  let i = 0;
  const step = () => Math.min(i++, 14) * 45;

  // bars + minibars fill from the left
  root.querySelectorAll('.bar > i, .minibar > i').forEach((el) => {
    play(el, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 120 + step() });
  });

  // ring arcs draw round from 12 o'clock
  i = 0;
  root.querySelectorAll('.orbit .arc').forEach((el) => {
    const full = el.getAttribute('stroke-dasharray');
    if (!full) return;
    const [, c] = full.split(' ');
    play(el, [{ strokeDasharray: `0 ${c}` }, { strokeDasharray: full }], { duration: 1000, delay: 100 + step() });
  });

  // logbook dots pop in column by column
  root.querySelectorAll('.tl').forEach((tl) => {
    // sweep left to right across what's on screen; columns scrolled out of view just appear
    const box = (tl.parentElement ?? tl).getBoundingClientRect();
    tl.querySelectorAll('.c.done i, .c.ref i').forEach((el) => {
      const x = el.getBoundingClientRect().left - box.left;
      if (x < -20 || x > box.width + 20) return;
      play(el, [{ transform: 'scale(0)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 120 + (x / 30) * 16 });
    });
  });

  // anchors on Progress lower down their chains
  i = 0;
  root.querySelectorAll('.deep-col').forEach((col) => {
    const d = 150 + step() * 2;
    col.querySelectorAll('.chainline').forEach((el) => {
      el.style.transformOrigin = 'top';
      play(el, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 1100, delay: d });
    });
    col.querySelectorAll('.drop').forEach((el) => {
      const top = parseFloat(el.style.top) || 0;
      play(el, [{ transform: `translateY(${-top + 40}px)`, opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 1100, delay: d });
    });
  });

  // list rows + stat tiles rise in, one after another
  i = 0;
  root.querySelectorAll('[data-stagger] > *').forEach((el) => {
    play(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: step() });
  });

  if (numbers) {
    i = 0;
    root.querySelectorAll('.big-num, .lb-m, .goal-prog .trio b, .deep-col .lbl, [data-count]').forEach((el) => countUp(el, step()));
  }
}
