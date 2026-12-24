// Pelusa sin internet. Sube VERSION al publicar cambios.
const VERSION = 'pelusa-2';
const J = ['app', 'adoptar', 'sitio', 'genes', 'vida', 'criatura', 'sonido', 'contexto', 'guardado', 'iconos', 'dom', 'juegos', 'retrato', 'preguntas', 'ropa', 'lugares', 'diario', 'pelusario'].map((x) => `assets/js/${x}.js`);
const BASE = ['./', 'index.html', 'adoptar.html', 'guia.html', 'pelusario.html', 'app/', 'manifest.webmanifest', 'assets/css/base.css', 'assets/css/app.css', 'assets/css/sitio.css', 'assets/vendor/qrcode-generator.js', 'assets/img/icono-192.png', ...J];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('pelusa-') && x !== VERSION && x !== 'pelusa-letras').map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) { // letras: primero lo guardado
    e.respondWith(caches.open('pelusa-letras').then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }))); return;
  }
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return; // el clima va directo
  // Red primero para que todos los archivos sean de la misma versión; sin red, lo guardado.
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    try { const s = new AbortController(), t = setTimeout(() => s.abort(), 4000), r = await fetch(e.request, { signal: s.signal }); clearTimeout(t); if (r.ok) c.put(e.request, r.clone()); return r; } catch { return (await c.match(e.request, { ignoreSearch: true })) || Response.error(); }
  })());
});
