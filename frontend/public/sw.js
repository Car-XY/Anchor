// Anchor service worker: keeps the app shell so the app opens offline, caches built assets,
// and keeps the last session + overview so today's list still shows without a connection.
// Writes are never cached; offline ticks are queued by the app itself (see src/api.js).
const VERSION = 'anchor-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png'];
// small logbook pictures never change, so they're kept. logging out clears every cache (src/main.js)
const THUMBS = 'anchor-thumbs';
const READS = ['/api/session', '/api/overview', '/api/companion'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== THUMBS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// marked, so the app knows it may be from an earlier day
async function saved(cache, key) {
  const hit = await cache.match(key);
  if (!hit) return null;
  const headers = new Headers(hit.headers);
  headers.set('X-Anchor-Saved', '1');
  return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
}

async function networkFirst(req, fallbackKey) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(fallbackKey || req, res.clone());
    // the server is restarting (a deploy, for example): the saved copy beats an error page
    if ([502, 503, 504].includes(res.status)) return (await saved(cache, fallbackKey || req)) || res;
    return res;
  } catch (err) {
    const copy = await saved(cache, fallbackKey || req);
    if (copy) return copy;
    throw err;
  }
}

// the server sends a picture kept in a bucket on to the bucket's own address. asked for the plain way
// that can be shown but not kept, so ask in a way that says who we are, if the bucket allows it
const thumb = (req) => fetch(req.url, { mode: 'cors', credentials: 'same-origin' }).catch(() => fetch(req));

async function cacheFirst(req, name = VERSION, get = fetch) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await get(req);
  // a page in place of a script would be kept for good
  if (res.ok && !(res.headers.get('Content-Type') || '').includes('text/html')) cache.put(req, res.clone());
  return res;
}

// Android shows reminders through here (src/lib/reminders.js), so a tap lands here too
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (tabs) => {
      if (!tabs.length) return self.clients.openWindow('/#today');
      await tabs[0].focus();
      tabs[0].postMessage('open-today');
    }),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, '/index.html'));
  if (READS.includes(url.pathname)) return e.respondWith(networkFirst(req));
  if (/^\/api\/entries\/\d+\/thumb$/.test(url.pathname)) return e.respondWith(cacheFirst(req, THUMBS, thumb));
  if (url.pathname.startsWith('/assets/')) return e.respondWith(cacheFirst(req)); // hashed names never change
  if (SHELL.includes(url.pathname)) return e.respondWith(networkFirst(req));
});
