// Guarda la app en el celular para que abra sin internet. Los datos no pasan por aquí.
const CAJA = 'casa-nube-15', ARCHIVOS = ['./', 'app.js?v=15', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('casa-nube') && k !== CAJA).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const guardar = (q, r) => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CAJA).then(x => x.put(q, c)); } return r; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/^fonts\.g/.test(u.hostname)) return e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(r => guardar(e.request, r))));
  if (u.origin !== location.origin) return;
  // El ícono instalado abre con la dirección de Google incluida.
  if (u.pathname.endsWith('.webmanifest')) return e.respondWith((async () => { const r = await caches.match('manifest.webmanifest') || await fetch('manifest.webmanifest'), m = await r.json();
    m.start_url = './' + u.search; for (const i of m.icons) i.src = new URL(i.src, self.registration.scope).href; return new Response(JSON.stringify(m), { headers: { 'content-type': 'application/manifest+json' } }); })());
  // Lo que lleva versión no cambia: sale de la copia, sin esperar.
  if (u.search.startsWith('?v=') && u.pathname.endsWith('.js') || u.pathname.endsWith('.png')) return e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(r => guardar(e.request, r))));
  // Primero internet, para tener siempre la última versión; si tarda o falla, la copia guardada.
  e.respondWith((async () => { const copia = await caches.match(e.request, { ignoreSearch: true }), red = fetch(e.request, { cache: 'no-cache' }).then(r => guardar(e.request.mode === 'navigate' ? './' : e.request, r));
    if (!copia) return red; red.catch(() => {}); return Promise.race([red.catch(() => copia), new Promise(r => setTimeout(() => r(copia), 500))]); })());
});

// Avisos: llegan vacíos y aquí se pide el texto para cada perfil guardado en este celular.
const bd = () => new Promise((ok, no) => { const q = indexedDB.open('casa-nube', 1); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onupgradeneeded = () => q.transaction.abort(); });
const kv = (d, k, v) => new Promise((ok, no) => { const t = d.transaction('kv', v === undefined ? 'readonly' : 'readwrite'), o = t.objectStore('kv'), q = v === undefined ? o.get(k) : o.put(v, k); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); });
async function mostrar() {
  let n = 0; const ver = (t, x, tag) => { n++; return self.registration.showNotification(t, { body: x, icon: 'icono-192.png', tag, lang: 'es' }); };
  try {
    const d = await bd(), url = 'https://script.google.com/macros/s/' + await kv(d, 'conexion') + '/exec';
    for (const p of await kv(d, 'perfiles') || []) {
      const llave = await kv(d, 'llave-' + p); if (!llave || !await kv(d, 'aviso-' + p)) continue;
      const r = await (await fetch(url, { method: 'POST', body: JSON.stringify({ llave, accion: 'avisos', datos: { desde: await kv(d, 'visto-' + p) || 0 } }) })).json();
      if (!r.ok) continue;
      for (const [i, a] of r.avisos.entries()) await ver('Casa Nube · ' + p, a, p + r.ahora + i);
      await kv(d, 'visto-' + p, r.ahora);
    }
  } catch (e) {}
  if (!n) await ver('Casa Nube', 'Hay una novedad. Abre la app para verla.', 'novedad');
}
self.addEventListener('push', e => e.waitUntil(mostrar()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : self.clients.openWindow('./'))); });
