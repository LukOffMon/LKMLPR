// Wires the wallpaper window to SurfBar (settings + pause) — or runs a demo in a plain browser.
(function () {
  const q = new URLSearchParams(location.search);
  const w = SurfWall.create(document.getElementById('c'), { style: q.get('style') || 'waves', clock: q.get('clock') !== '0', accent: q.get('accent') || '#3d8bff' });
  if (window.wall) {
    window.wall.onSettings((s) => w.set({ style: s.style, clock: s.clock, speed: s.speed, accent: s.accent }));
    window.wall.onPause((p) => w.pause(p));
  }
})();
