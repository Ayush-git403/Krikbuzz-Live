const CACHE = 'krikbuzz-v1';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// pages: network first, so deploys show up; fall back to the saved copy offline
// assets: saved copy first, refreshed in the background
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  e.respondWith(e.request.mode === 'navigate'
    ? fetch(e.request).then(r => { save(e.request, r.clone()); return r; }).catch(() => caches.match('/'))
    : caches.match(e.request).then(hit => {
        const fresh = fetch(e.request).then(r => { if (r.ok) save(e.request, r.clone()); return r; });
        return hit ?? fresh;
      }));
});

const save = (req, res) => caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? '/' : req, res));
