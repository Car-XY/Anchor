// the copy of Anchor kept on this device, so it opens without a connection. public/sw.js serves
// it; this part fills in what the service worker can't see by itself
import { pendingTicks } from '../api.js';
import { state } from '../state.js';

const CACHE = 'anchor-v1'; // VERSION in public/sw.js
const has = () => 'caches' in window && 'serviceWorker' in navigator && !import.meta.env.DEV && location.protocol !== 'file:';

export function registerOffline() {
  if (!has()) return;
  addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      await keepApp();
    } catch {
      /* storage blocked or full: Anchor just won't open offline */
    }
  });
}

// on the first visit the scripts and fonts load before the service worker is running, so it never
// sees them. also drops the scripts of older versions, which would otherwise pile up
async function keepApp() {
  const cache = await caches.open(CACHE);
  await document.fonts?.ready;
  const used = performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith('/assets/'));
  await Promise.all(used.map(async (u) => (await cache.match(u.href)) || cache.add(u.href)));
  const now = new Set(used.map((u) => u.pathname));
  if (![...now].some((path) => path.endsWith('.js'))) return;
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url);
    if (/^\/assets\/.*\.(js|css)$/.test(pathname) && !now.has(pathname)) await cache.delete(req);
  }
}

// a tick's answer carries the new overview, but only a fresh page load asks for one. without this,
// opening offline showed the day as it was at the last page load
let timer = 0;
export function keepOverview() {
  if (!has()) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const { user, overview } = state;
    if (!user || !overview || pendingTicks()) return; // unsent ticks are put back on top by api.js
    try {
      const cache = await caches.open(CACHE);
      const json = (data) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
      if (state.user?.id !== user.id) return;
      await Promise.all([cache.put('/api/session', json({ user })), cache.put('/api/overview', json(overview))]);
      if (state.user?.id !== user.id) await forgetOfflineCopy(); // logged out while it was saving
    } catch {
      /* storage blocked or full */
    }
  }, 400);
}

// the next person on this device shouldn't see the last one's data. the app's own files stay, so
// it still opens offline
export async function forgetOfflineCopy() {
  clearTimeout(timer);
  if (!('caches' in window)) return;
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith('/api/')) await cache.delete(req);
  }
}
