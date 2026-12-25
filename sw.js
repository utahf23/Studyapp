// Network first, clearing older caches so updates (including app.js) show immediately.
const C = 'studyapp-v12';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e =>
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== C).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
);
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/__') || u.pathname.endsWith('firebase-applet-config.json') || u.pathname.endsWith('app.js')) return;
  e.respondWith(
    fetch(r)
      .then(res => {
        if (res.ok && !res.redirected) {
          const c = res.clone();
          caches.open(C).then(x => x.put(r, c));
        }
        return res;
      })
      .catch(() => caches.match(r).then(m => m || Response.error()))
  );
});
