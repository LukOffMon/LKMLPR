// Wires the wallpaper window to SurfBar (settings, pause, your wallpaper picture, audio bars) — or runs a demo in a plain browser.
(function () {
  const q = new URLSearchParams(location.search);
  const photo = document.getElementById('photo');
  const vc = document.getElementById('v');
  let cur = { speed: 1, style: q.get('style') || 'waves', clock: q.get('clock') !== '0', accent: q.get('accent') || '#3d8bff', viz: q.has('viz'), vizStyle: q.get('vizStyle') || 'bars' };
  let paused = false, unsub = null;
  const w = SurfWall.create(document.getElementById('c'), cur);

  // ---- audio bars along the bottom of the screen
  const vg = vc.getContext('2d');
  function paint(bands) {
    const k = window.devicePixelRatio || 1, r = vc.getBoundingClientRect();
    const W = Math.round(r.width * k), H = Math.round(r.height * k);
    if (vc.width !== W || vc.height !== H) { vc.width = W; vc.height = H; }
    vg.clearRect(0, 0, W, H);
    SurfViz.draw(vg, bands, { x: 12 * k, y: 0, w: W - 24 * k, h: H - 6 * k }, { color: cur.accent, style: cur.vizStyle, scale: k, barWidth: 9, gap: 4, alpha: 0.85 });
  }
  function applyViz() {
    const want = !!cur.viz && !paused;
    vc.style.display = cur.viz ? '' : 'none';
    if (want && !unsub) unsub = SurfViz.subscribe(paint);
    if (!want && unsub) { unsub(); unsub = null; if (!cur.viz) vg.clearRect(0, 0, vc.width, vc.height); }
  }

  // «Tu fondo»: the animated canvas is switched off; the clock becomes a light HTML layer over the picture
  const clock = document.getElementById('clock'), canvas = document.getElementById('c');
  let clockTimer = 0;
  function tickClock() {
    const d = new Date();
    clock.firstChild.textContent = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
    const date = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    clock.lastChild.textContent = date.charAt(0).toUpperCase() + date.slice(1);
  }
  function apply(s) {
    cur = { ...cur, ...s };
    const isPhoto = cur.style === 'photo' || cur.style === 'gallery';
    w.set({ style: cur.style, clock: cur.clock, speed: cur.speed, accent: cur.accent });
    photo.classList.toggle('on', isPhoto);
    canvas.classList.toggle('off', isPhoto);
    const htmlClock = isPhoto && cur.clock;
    clock.classList.toggle('on', htmlClock);
    clearInterval(clockTimer);
    if (htmlClock) { tickClock(); clockTimer = setInterval(tickClock, 5000); }
    applyViz();
  }
  apply({});

  // infinite desktop: the scene slides with the windows (your picture repeats, so it never runs out)
  function pan(m) {
    const x = (m && m.x) | 0, y = (m && m.y) | 0;
    w.set({ panX: x, panY: y });
    photo.style.backgroundRepeat = x || y ? 'repeat' : '';
    photo.style.backgroundPosition = x || y ? `calc(50% + ${x}px) calc(50% + ${y}px)` : '';
  }
  window.SurfWallPan = pan;

  if (window.wall) {
    window.wall.onSettings((s) => apply(s));
    window.wall.onPause((p) => { paused = !!p; w.pause(p); applyViz(); });
    if (window.wall.onPan) window.wall.onPan(pan);
    if (window.wall.onImage) window.wall.onImage((b64) => { photo.style.backgroundImage = b64 ? `url("data:image/jpeg;base64,${b64}")` : ''; });
  } else if (q.get('photo')) photo.style.backgroundImage = `url("${q.get('photo')}")`;
})();
