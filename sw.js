// Offline shell. Network first (so a new deploy shows up on the next load), cache when offline or slow.
// Bump the version when SHELL changes. The prefix matters: GitHub Pages projects share one origin and its caches.
const PREFIX = 'kart-analyzer-', CACHE = PREFIX + 'v2', TIMEOUT = 3000;
const SHELL = ['./', 'manifest.webmanifest',
  // 頁面用到的樣式與程式：新增或改名檔案時要一起改這裡，並把上面的 v 版本號加一
  'css/base.css', 'css/header.css', 'css/app.css', 'css/panels.css', 'css/video.css', 'css/charts.css', 'css/pages.css', 'css/overrides.css',
  'js/core.js', 'js/env.js', 'js/parse.js', 'js/storage.js', 'js/laps.js', 'js/side.js',
  'js/charts.js', 'js/map.js', 'js/analysis.js', 'js/app.js', 'js/video-slots.js', 'js/theo-page.js',
  'js/video-sync.js', 'js/layout.js', 'js/overlay.js', 'js/export.js', 'js/backup.js', 'js/boot.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];
const ROOT = new URL('./', self.location).href;
const URLS = new Set(SHELL.map(p => new URL(p, ROOT).href));

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(SHELL.map(p => new Request(p, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  u.search = u.hash = '';
  // the page itself may be opened as "/", "/index.html" or with a query string: one cache entry for all
  const key = u.href === ROOT + 'index.html' ? ROOT : u.href;
  if (!URLS.has(key)) return;
  const net = (async () => {
    const res = await fetch(r);
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  })();
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const hit = await caches.match(key, { cacheName: CACHE });
    if (!hit) return net;
    const slow = new Promise(done => setTimeout(done, TIMEOUT, null));
    const res = await Promise.race([net.catch(() => null), slow]);
    return res && res.ok ? res : hit;
  })());
});
