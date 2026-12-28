// Guarda la app en el celular para que abra sin internet. Los datos no pasan por aquí.
const CAJA = 'casa-nube-1', ARCHIVOS = ['./', 'app.js', 'config.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('casa-nube') && k !== CAJA).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const guardar = (q, r) => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CAJA).then(x => x.put(q, c)); } return r; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/^fonts\.g/.test(u.hostname)) return e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(r => guardar(e.request, r))));
  if (u.origin !== location.origin) return;
  // Primero internet, para tener siempre la última versión; si tarda o falla, la copia guardada.
  e.respondWith((async () => { const copia = await caches.match(e.request, { ignoreSearch: true }), red = fetch(e.request).then(r => guardar(e.request, r));
    if (!copia) return red; red.catch(() => {}); return Promise.race([red.catch(() => copia), new Promise(r => setTimeout(() => r(copia), 2500))]); })());
});
