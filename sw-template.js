/* Service worker for Crux. Built into dist/sw.js by vite.config.ts. */
const VERSION = '__VERSION__';
const CACHE = `crux-${VERSION}`;
const PRECACHE = __PRECACHE__;
const NAV_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('crux-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Network first so updates show up, but fall back to the cached app quickly
    // when the gym has bad signal.
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const fallback = () =>
          caches.match('./', { ignoreSearch: true }).then((cached) => {
            if (!settled && cached) {
              settled = true;
              resolve(cached);
            }
            return cached;
          });
        const timer = setTimeout(fallback, NAV_TIMEOUT_MS);
        // Revalidate with the server instead of trusting the HTTP cache, which
        // GitHub Pages lets hold the page for 10 minutes after a deploy.
        fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
          .then((res) => (res.redirected ? fetch(req) : res))
          .then((res) => {
            clearTimeout(timer);
            if (!settled) {
              settled = true;
              resolve(res);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            fallback().then((cached) => {
              if (!settled) {
                settled = true;
                resolve(cached || Response.error());
              }
            });
          });
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const client = clients[0];
      if (client) return client.focus();
      return self.clients.openWindow('./');
    }),
  );
});
