// Opens the page without a connection. The network always comes first, so a new release shows at once.
const NAME = 'opsiwo-3', FILES = ['./', 'style.css?v=3', 'towns.js?v=3', 'geo.js?v=3', 'app.js?v=3', 'vendor/leaflet.js', 'vendor/leaflet.css', 'manifest.json', 'icon.svg', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('opsiwo-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME), saved = () => c.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    try { const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(5000) }); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch (x) { const s = await saved(); if (s) return s; throw x; }
  })());
});
