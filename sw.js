const prefix = 'murin-proxy-v2:' + self.registration.scope + ':';
const cacheVersion = prefix + '17';
const shell = [
  './index.html',
  './style.css',
  './app.js',
  './install.js',
  './ranking.js',
  './rating-config.js',
  './catalog.js',
  './manifest.webmanifest',
  './assets/qr.js',
  './assets/latin.woff2',
  './assets/cyrillic.woff2',
  './assets/murin.svg',
  './assets/murin-192.png',
  './assets/murin-512.png',
  './assets/murin-1024.png',
  './assets/murin-maskable.png',
  './assets/world.svg',
];
const urls = shell.map((p) => new URL(p, self.registration.scope).href);
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const bucket = await caches.open(cacheVersion);
      await bucket.addAll(urls.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheVersion) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  url.search = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!urls.includes(url.href)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheVersion);
      try {
        const res = await fetch(e.request, { signal: AbortSignal.timeout(6000) });
        if (res.ok && !res.redirected) {
          try {
            await cache.put(url.href, res.clone());
          } catch {}
        }
        if (res.status >= 500) return (await cache.match(url.href)) || res;
        return res;
      } catch {
        return (await cache.match(url.href)) || Response.error();
      }
    })(),
  );
});
