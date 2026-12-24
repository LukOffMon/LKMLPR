// Canica sin internet. Sube VERSION al publicar cambios.
const VERSION = 'canica-2', FIJO = 'canica-fijo'; // FIJO: letras y modelos de visión; no cambian
const BASE = ['./', 'manifest.webmanifest', ...['canica.css', 'app.js', 'ojos.js', 'cerebro.js', 'sentidos.js', 'camara.js', 'manos.js', 'trino.js', 'voz.js', 'qrcode-generator.js', 'icono-192.png'].map((x) => 'assets/' + x)];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('canica-') && x !== VERSION && x !== FIJO).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/^(fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|storage\.googleapis\.com)$/.test(u.hostname)) { e.respondWith(caches.open(FIJO).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()).catch(() => {}); return r; }))); return; }
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => { const c = await caches.open(VERSION); try { const s = new AbortController(), t = setTimeout(() => s.abort(), 4000), r = await fetch(e.request, { signal: s.signal }); clearTimeout(t); if (r.ok) c.put(e.request, r.clone()); return r; } catch { return (await c.match(e.request, { ignoreSearch: true })) || Response.error(); } })());
});
