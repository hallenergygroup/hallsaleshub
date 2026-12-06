// HallSalesHub v1.1 service worker.
// App shell is pre-cached on install. Lead data files are cached the first time
// each area is opened, so areas you've opened once keep working offline.
// Map tiles and routing still need a connection.
var VERSION = 'v1.2.0';
var SHELL_CACHE = 'hallsaleshub-shell-' + VERSION;
var DATA_CACHE = 'hallsaleshub-data-2026-10-16';   // bump when the lead files change
var SHELL = ['./', './index.html', './app.css', './app.js', './config.js', './leaflet.js', './leaflet.css',
  './manifest.json', './data/index.json', './data/storms.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png',
  './icons/hhs-mark.png', './icons/hhs-logo-no-tagline.webp'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL_CACHE).then(function (c) { return c.addAll(SHELL); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      return k.indexOf('hallsaleshub') === 0 && k !== SHELL_CACHE && k !== DATA_CACHE;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;           // tiles / routing: network only
  if (e.request.cache === 'no-store') {
    e.respondWith(fetch(e.request));
    return;
  }
  // Week synopsis numbers are computed in the page from the live knock book.
  // Always try the network first and do not let the HTTP cache answer.
  // A previously saved copy of the page shell is used only if the network is down.
  // That copy has no totals in it; the page re-reads the knock book when it runs.
  if (/\/(manager\.html|manager\.js|manager\.css|kpi\.js|gate\.js)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(function (r) {
      if (r && r.ok) {
        var copy = r.clone();
        caches.open(SHELL_CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () {});
      }
      return r;
    }).catch(function () {
      return caches.match(e.request).then(function (hit) {
        return hit || new Response('Week synopsis needs a connection the first time.', { status: 504, headers: { 'Content-Type': 'text/plain' } });
      });
    }));
    return;
  }
  if (url.pathname.indexOf('/data/leads-') >= 0) {
    // big lead files: cache-first, store on first download
    e.respondWith(caches.open(DATA_CACHE).then(function (c) {
      return c.match(e.request).then(function (hit) {
        return hit || fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; });
      });
    }));
    return;
  }
  // app shell: cache-first, fall back to network
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request); }));
});
