/* SurfBar animated wallpapers: waves, aurora, particles, gradient (+ optional big clock).
   Light on purpose: drawn at reduced resolution, capped at 30 fps, stopped completely while paused. */
(function () {
  const hexRgb = (h) => { const n = parseInt(String(h || '#3d8bff').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function create(canvas, opts = {}) {
    const g = canvas.getContext('2d', { alpha: false }); // opaque: the "lighter" blending of Aurora needs it
    let o = { style: 'waves', clock: false, speed: 1, accent: '#3d8bff', scale: 0.6, panX: 0, panY: 0, ...opts };
    const wrap = (v, m) => ((v % m) + m) % m;
    const px = () => (o.panX || 0) * o.scale, py = () => (o.panY || 0) * o.scale;
    let raf = 0, last = 0, t0 = performance.now(), paused = false, W = 0, H = 0, parts = [];
    const deep = [5, 8, 26];

    function size() {
      const r = canvas.getBoundingClientRect();
      W = Math.max(64, Math.round(r.width * o.scale)); H = Math.max(64, Math.round(r.height * o.scale));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      if (o.style === 'particles' && parts.length === 0) {
        const n = Math.round(Math.min(110, (W * H) / 9000));
        for (let i = 0; i < n; i++) parts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: 0.8 + Math.random() * 1.8 });
      }
    }

    function drawWaves(t) {
      const acc = hexRgb(o.accent);
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, rgba(mix(deep, acc, 0.18), 1)); bg.addColorStop(1, rgba(deep, 1));
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const sx = px(), sy = py() * 0.25;
      for (let i = 0; i < 7; i++) {
        const c = mix(acc, [255, 255, 255], i / 14);
        const y0 = H * (0.42 + i * 0.075), amp = H * (0.05 + i * 0.012), len = W / (1.3 + i * 0.22);
        g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W + 8; x += 8) { const u = x - sx * (0.6 + i * 0.12); g.lineTo(x, sy + y0 + Math.sin(u / len * Math.PI * 2 + t * (0.25 + i * 0.07) + i) * amp + Math.sin(u / (len * 0.45) - t * 0.4 + i * 2) * amp * 0.25); }
        g.lineTo(W, H); g.closePath();
        g.fillStyle = rgba(c, 0.07 + i * 0.025); g.fill();
      }
    }
    function drawAurora(t) {
      const acc = hexRgb(o.accent);
      g.fillStyle = rgba(deep, 1); g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const blobs = [[acc, 0.35], [mix(acc, [123, 92, 255], 0.7), 0.3], [mix(acc, [34, 211, 238], 0.7), 0.25], [mix(acc, [255, 61, 127], 0.6), 0.2]];
      blobs.forEach(([c, a], i) => {
        const x = W * (0.5 + 0.38 * Math.sin(t * 0.11 * (i + 1) + i * 1.7 - px() / W * 2)), y = H * (0.45 + 0.3 * Math.cos(t * 0.09 * (i + 1.3) + i - py() / H * 2));
        const r = Math.max(W, H) * (0.45 + 0.1 * Math.sin(t * 0.2 + i));
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(c, a)); gr.addColorStop(1, rgba(c, 0));
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      });
      g.globalCompositeOperation = 'source-over';
    }
    function drawParticles() {
      const acc = hexRgb(o.accent);
      const bg = g.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, Math.max(W, H));
      bg.addColorStop(0, rgba(mix(deep, acc, 0.25), 1)); bg.addColorStop(1, rgba(deep, 1));
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      const link = Math.min(W, H) * 0.14;
      for (const p of parts) { p.x += p.vx * o.speed; p.y += p.vy * o.speed; if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1; }
      g.lineWidth = 1;
      const ox = px(), oy = py(), q = parts.map((p) => ({ x: wrap(p.x + ox, W), y: wrap(p.y + oy, H), r: p.r }));
      for (let i = 0; i < q.length; i++) {
        for (let j = i + 1; j < q.length; j++) {
          const a = q[i], b = q[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
          if (d < link) { g.strokeStyle = rgba(acc, (1 - d / link) * 0.35); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
        }
      }
      for (const p of q) { g.fillStyle = rgba(mix(acc, [255, 255, 255], 0.5), 0.85); g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill(); }
    }
    function drawGradient(t) {
      const acc = hexRgb(o.accent);
      const a = mix(acc, [123, 92, 255], 0.5 + 0.5 * Math.sin(t * 0.15)), b = mix(deep, acc, 0.3 + 0.2 * Math.cos(t * 0.12));
      const k = t * 0.05 - px() / W;
      const gr = g.createLinearGradient(W * (0.5 + 0.5 * Math.cos(k)), 0, W * (0.5 - 0.5 * Math.cos(k)), H);
      gr.addColorStop(0, rgba(a, 1)); gr.addColorStop(1, rgba(b, 1));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    function drawClock() {
      const d = new Date();
      const time = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
      const date = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
      g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.92)'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 18 * o.scale;
      g.font = `200 ${Math.round(H * 0.13)}px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif`;
      g.fillText(time, W / 2, H * 0.3);
      g.font = `500 ${Math.round(H * 0.028)}px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillText(date.charAt(0).toUpperCase() + date.slice(1), W / 2, H * 0.3 + H * 0.05);
      g.shadowBlur = 0;
    }
    function frame(now) {
      raf = 0;
      if (paused || o.style === 'photo') return; // «Tu fondo» is a picture: nothing to animate here
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / 30) return; // 30 fps is plenty for a background
      last = now;
      size();
      const t = ((now - t0) / 1000) * o.speed;
      ({ waves: drawWaves, aurora: drawAurora, particles: drawParticles, gradient: drawGradient }[o.style] || drawWaves)(t);
      if (o.clock) drawClock();
    }
    const api = {
      set(next) { const style = o.style; o = { ...o, ...next }; if (o.style !== style) parts = []; if (!raf && !paused) raf = requestAnimationFrame(frame); },
      pause(v) { paused = !!v; if (!paused && !raf) raf = requestAnimationFrame(frame); },
      destroy() { paused = true; if (raf) cancelAnimationFrame(raf); raf = 0; },
    };
    raf = requestAnimationFrame(frame);
    return api;
  }
  window.SurfWall = { create, STYLES: [['photo', 'Tu fondo'], ['waves', 'Olas'], ['aurora', 'Aurora'], ['particles', 'Partículas'], ['gradient', 'Degradado']] };
})();
