const cachePrefix = '3adda:app-shell:';
const cacheName = `${cachePrefix}7`;
const startUrl = new URL('./', self.registration.scope).href;
const assets = [
  './',
  'styles.css?v=7',
  'app.js?v=7',
  'storage.js?v=4',
  'analytics.js?v=4',
  'vendor/dexie.min.js',
  'fonts/alexandria-arabic-wght-normal.woff2',
  'workout-data.js?v=4',
  'manifest.webmanifest',
  'icons/adda.svg',
  'icons/weights.svg',
  'icons/favicon.ico',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
].map((asset) => new URL(asset, startUrl).href);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map((url) => new Request(url, { cache: 'reload' })));

  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const navigationUrl = new URL(request.url);
  navigationUrl.search = '';
  navigationUrl.hash = '';
  if (request.mode === 'navigate' &&
      (navigationUrl.href === startUrl || navigationUrl.href === new URL('index.html', startUrl).href)) {
    event.respondWith(caches.match(startUrl, { cacheName }).then((cached) => cached ?? fetch(request)));
  } else if (assets.includes(request.url)) {
    event.respondWith(caches.match(request, { cacheName }).then((cached) => cached ?? fetch(request)));
  }
});
