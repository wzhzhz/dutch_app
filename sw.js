// 离线使用：有网用最新版，没网或网太慢时用上次缓存的版本
const CACHE = 'woordje';
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'suggest.js', 'store.js', 'config.js', 'sync.js', 'app.js',
  'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'icons/512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const network = fetch(e.request.url, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(e.request.url, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  e.respondWith((async () => {
    const cached = await caches.match(e.request.url, { ignoreSearch: true });
    if (!cached) return network;
    const slow = new Promise(r => setTimeout(r, 2500, cached));
    return Promise.race([network.catch(() => cached), slow]);
  })());
});
