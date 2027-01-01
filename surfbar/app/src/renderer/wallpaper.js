/* SurfBar animated wallpapers.
   Light on purpose: each scene draws as often, and at the size, its own movement needs; what does not move is painted once;
   everything stops while paused. The clock is HTML on top (wallpaper-boot.js), so a minute does not cost a frame. */
(function () {
  const hexRgb = (h) => { const n = parseInt(String(h || '#3d8bff').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  function create(canvas, opts = {}) {
    // [frames per second, resolution]. Frames: enough for a step of about 2 px of the screen. Soft scenes have no edges to keep sharp.
    const COST = { waves: [30, 0.6], aurora: [24, 0.12], particles: [30, 0.6], gradient: [15, 0.08], mountains: [8, 0.75], snow: [30, 0.6], stars: [15, 0.75] };
    let g = canvas.getContext('2d', { alpha: false });
    let o = { style: 'waves', speed: 1, accent: '#3d8bff', scale: 0.6, panX: 0, panY: 0, ...opts };
    const wrap = (v, m) => ((v % m) + m) % m;
    const px = () => (o.panX || 0) * o.scale, py = () => (o.panY || 0) * o.scale;
    let timer = 0, t0 = performance.now(), paused = false, dirty = true, W = 0, H = 0, parts = [], due = 0, before = 0, fast = false, kept = null, keptKey = '';
    // the part of a scene that stays the same between frames
    function once(paint) {
      const key = [o.style, o.accent, W, H, o.panX, o.panY].join();
      if (key !== keptKey) { kept = kept || document.createElement('canvas'); kept.width = W; kept.height = H; const screen = g; g = kept.getContext('2d', { alpha: false }); paint(); g = screen; keptKey = key; }
      g.drawImage(kept, 0, 0);
    }
    // One fill per dot: the graphics card has a shortcut for a lone circle, and none for a path with hundreds (measured: 3 times the work)
    const dot = (x, y, r, color) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = color; g.fill(); };
    let waves = [], wavesKey = '';
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const deep = [5, 8, 26];

    function size() {
      const r = canvas.getBoundingClientRect();
      o.scale = opts.scale || (COST[o.style] || COST.waves)[1];
      W = Math.max(64, Math.round(r.width * o.scale)); H = Math.max(64, Math.round(r.height * o.scale));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      if (o.style === 'snow' && !parts.length) for (let i = 0; i < 170; i++) { const z = 0.3 + Math.random() * 0.7; parts.push({ x: Math.random(), y: Math.random(), z, s: Math.random() * 7 }); }
      if (o.style === 'stars' && !parts.length) for (let i = 0; i < 260; i++) parts.push({ x: Math.random(), y: Math.random() ** 1.3, z: Math.random(), s: Math.random() * 7 });
      if (o.style === 'particles' && parts.length === 0) {
        const n = Math.round(Math.min(110, (W * H) / 9000));
        for (let i = 0; i < n; i++) parts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: 0.8 + Math.random() * 1.8 });
      }
    }

    function drawWaves(t) {
      const acc = hexRgb(o.accent);
      once(() => sky(mix(deep, acc, 0.18), deep));
      // each wave is a picture painted once, a screen and a period wide, that slides and rises: filling seven curves per frame was most of the cost
      const key = [o.accent, W, H].join();
      if (key !== wavesKey) {
        wavesKey = key;
        waves = Array.from({ length: 7 }, (_, i) => {
          const len = Math.round(W / (1.3 + i * 0.22)), amp = H * (0.05 + i * 0.012), top = amp * 1.3, c = document.createElement('canvas'), k = c.getContext('2d');
          c.width = W + len + 2; c.height = Math.ceil(H * (0.58 - i * 0.075) + top + H * 0.04);
          k.beginPath(); k.moveTo(0, c.height); for (let x = 0; x <= c.width + 6; x += 6) { const u = x / len * Math.PI * 2; k.lineTo(x, top + Math.sin(u + i) * amp + Math.sin(u * 2 + i * 2) * amp * 0.22); }
          k.lineTo(c.width, c.height); k.closePath(); k.fillStyle = rgba(mix(acc, [255, 255, 255], i / 14), 0.07 + i * 0.025); k.fill();
          return { c, len, top, amp };
        });
      }
      waves.forEach((w, i) => g.drawImage(w.c, -wrap((i % 2 ? -1 : 1) * t * (0.25 + i * 0.07) * w.len / 6.283 - px() * (0.6 + i * 0.12), w.len), H * (0.42 + i * 0.075) - w.top + py() * 0.25 - H * 0.02 + Math.sin(t * 0.35 + i * 1.7) * H * 0.018));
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
    function drawParticles(t, dt) {
      const acc = hexRgb(o.accent);
      once(() => {
        const bg = g.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, Math.max(W, H));
        bg.addColorStop(0, rgba(mix(deep, acc, 0.25), 1)); bg.addColorStop(1, rgba(deep, 1));
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
      });
      const link = Math.min(W, H) * 0.14, go = dt * 22; // speeds are per 1/22 s
      for (const p of parts) { p.x += p.vx * go; p.y += p.vy * go; if (p.x < 0) p.vx = Math.abs(p.vx); if (p.x > W) p.vx = -Math.abs(p.vx); if (p.y < 0) p.vy = Math.abs(p.vy); if (p.y > H) p.vy = -Math.abs(p.vy); }
      const ox = px(), oy = py(), q = parts.map((p) => ({ x: wrap(p.x + ox, W), y: wrap(p.y + oy, H), r: p.r })).sort((a, b) => a.x - b.x), links = [];
      for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length && q[j].x - q[i].x < link; j++) { const d = Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y); if (d < link) links.push([q[i], q[j], 1 - d / link]); }
      g.lineWidth = 1;
      for (const [a, b, k] of links) { g.strokeStyle = rgba(acc, k * 0.35); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      const light = rgba(mix(acc, [255, 255, 255], 0.5), 0.85); for (const p of q) dot(p.x, p.y, p.r, light);
    }
    function drawGradient(t) {
      const acc = hexRgb(o.accent);
      const a = mix(acc, [123, 92, 255], 0.5 + 0.5 * Math.sin(t * 0.15)), b = mix(deep, acc, 0.3 + 0.2 * Math.cos(t * 0.12));
      const k = t * 0.05 - px() / W;
      const gr = g.createLinearGradient(W * (0.5 + 0.5 * Math.cos(k)), 0, W * (0.5 - 0.5 * Math.cos(k)), H);
      gr.addColorStop(0, rgba(a, 1)); gr.addColorStop(1, rgba(b, 1));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }
    // 2.0 · a range of hills. `seed` keeps each one the same shape on every frame.
    function hills(base, amp, seed, shift, color) {
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + 6; x += 6) { const u = (x - shift) / W; g.lineTo(x, H * base - H * amp * (0.55 * Math.sin(u * 5.1 + seed) + 0.3 * Math.sin(u * 11.7 + seed * 2.3) + 0.12 * Math.abs(Math.sin(u * 23 + seed * 5)) + 0.03 * Math.sin(u * 71 + seed))); }
      g.lineTo(W, H); g.closePath(); g.fillStyle = color; g.fill();
    }
    const sky = (top, low) => { const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, rgba(top, 1)); bg.addColorStop(1, rgba(low, 1)); g.fillStyle = bg; g.fillRect(0, 0, W, H); };
    function drawMountains(t) {
      const acc = hexRgb(o.accent), d = new Date(), hr = d.getHours() + d.getMinutes() / 60;
      const day = Math.max(0, Math.sin(((hr - 6) / 13) * Math.PI)); // 0 at night, 1 at midday
      const haze = mix(mix(acc, [255, 170, 120], 0.45), [225, 238, 255], day * 0.6);
      sky(mix(mix(deep, acc, 0.12), mix(acc, [120, 180, 240], 0.5), day), mix(mix(deep, acc, 0.45), haze, 0.35 + day * 0.65));
      // the sun by day, the moon by night, where the hour puts it
      const p = hr >= 6 && hr < 19 ? (hr - 6) / 13 : ((hr + 5) % 24) / 11, mx = W * (0.12 + 0.76 * p) + px() * 0.1, my = H * (0.5 - 0.34 * Math.sin(p * Math.PI)), mr = H * 0.045;
      const glow = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 7); glow.addColorStop(0, 'rgba(255,250,235,.4)'); glow.addColorStop(1, 'rgba(255,250,235,0)');
      g.fillStyle = glow; g.fillRect(0, 0, W, H); g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); g.fillStyle = 'rgba(255,250,238,.95)'; g.fill();
      for (let i = 0; i < 5; i++) {
        const near = i / 4;
        hills(0.6 + i * 0.09, 0.2 - i * 0.03, 1.3 + i * 2.1, px() * (0.15 + near * 0.5) + Math.sin(t * 0.02 + i) * W * 0.012, rgba(mix(mix(haze, acc, 0.35), deep, 0.28 + near * 0.66), 1));
        const fog = g.createLinearGradient(0, H * (0.6 + i * 0.095), 0, H * (0.72 + i * 0.095)); fog.addColorStop(0, rgba(haze, 0)); fog.addColorStop(1, rgba(haze, 0.13 * (1 - near) * (0.75 + 0.25 * Math.sin(t * 0.15 + i))));
        g.fillStyle = fog; g.fillRect(0, H * (0.6 + i * 0.095), W, H);
      }
    }
    function drawSnow(t) {
      const acc = hexRgb(o.accent);
      once(() => { sky(mix(deep, acc, 0.14), mix(mix(deep, acc, 0.5), [200, 220, 245], 0.22)); hills(0.8, 0.07, 2.2, px() * 0.2, rgba(mix(mix(deep, acc, 0.45), [210, 225, 245], 0.25), 1)); hills(0.93, 0.04, 5.4, px() * 0.6, rgba(mix([232, 240, 252], acc, 0.18), 1)); });
      for (const f of parts) {
        const y = wrap(f.y * H + t * H * 0.045 * (0.4 + f.z) + py() * f.z, H + 10) - 5, x = wrap(f.x * W + Math.sin(t * 0.5 + f.s) * W * 0.012 * f.z + t * W * 0.004 * f.z + px() * f.z, W + 10) - 5;
        if (y < H * 0.915) dot(x, y, Math.max(0.7, H * 0.0042 * f.z), `rgba(255,255,255,${0.25 + f.z * 0.6})`);
      }
    }
    function drawStars(t) {
      const acc = hexRgb(o.accent);
      once(() => { sky(mix(deep, [0, 0, 0], 0.35), mix(deep, acc, 0.4));
      const milky = g.createLinearGradient(0, H * 0.75, W, H * 0.05); milky.addColorStop(0.25, rgba(acc, 0)); milky.addColorStop(0.5, rgba(mix(acc, [255, 255, 255], 0.35), 0.16)); milky.addColorStop(0.75, rgba(acc, 0));
      g.fillStyle = milky; g.fillRect(0, 0, W, H); });
      for (const s of parts) {
        const x = wrap(s.x * W + t * W * 0.0012 + px() * (0.2 + s.z * 0.4), W), y = s.y * H + py() * 0.1;
        dot(x, y, 0.5 + s.z * s.z * H * 0.0022, `rgba(255,255,255,${0.25 + s.z * 0.45 + 0.25 * Math.sin(t * (0.6 + s.z) + s.s)})`);
      }
      // a shooting star every 14 s
      const c = t % 14, turn = Math.floor(t / 14);
      fast = c > 13.8 || c < 0.95; // it crosses the sky in under a second
      if (c < 0.9) { const u = c / 0.9, sx = W * (0.15 + ((turn * 0.37) % 0.6)) + u * W * 0.22, sy = H * (0.08 + ((turn * 0.23) % 0.25)) + u * H * 0.16; const tail = g.createLinearGradient(sx, sy, sx - W * 0.09, sy - H * 0.065); tail.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - u)})`); tail.addColorStop(1, 'rgba(255,255,255,0)'); g.strokeStyle = tail; g.lineWidth = Math.max(1, H * 0.003); g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - W * 0.09, sy - H * 0.065); g.stroke(); }
      hills(0.95, 0.05, 3.7, px() * 0.6, rgba(mix(deep, [0, 0, 0], 0.45), 1));
    }
    const stopped = () => paused || document.hidden || o.style === 'photo' || o.style === 'gallery';
    function frame() {
      timer = 0;
      if (stopped()) return;
      const now = performance.now();
      if (dirty) { size(); dirty = false; }
      const t = ((now - t0) / 1000) * o.speed, dt = Math.min(0.2, (now - before) / 1000) * o.speed; before = now; fast = false;
      ({ waves: drawWaves, aurora: drawAurora, particles: drawParticles, gradient: drawGradient, snow: drawSnow, mountains: drawMountains, stars: drawStars }[o.style] || drawWaves)(t, dt);
      if (!o.still && !motion.matches && !document.body.classList.contains('still') && o.speed)
      {
        // a fixed beat, not "x ms after the last one": Windows rounds each wait up to 15.6 ms, and that turned 30 fps into 22
        due = Math.max(due + 1000 / (fast ? 60 : Math.min(30, (COST[o.style] || COST.waves)[0] * Math.max(1, o.speed))), now);
        timer = setTimeout(frame, Math.max(1, due - performance.now()));
      }
    }
    function wake() {
      clearTimeout(timer); timer = 0; dirty = true;
      if (!stopped()) timer = setTimeout(frame, 0);
    }
    const resize = new ResizeObserver(wake); resize.observe(canvas);
    document.addEventListener('visibilitychange', wake); motion.addEventListener('change', wake);
    const api = {
      set(next) { const style = o.style; o = { ...o, ...next }; if (o.style !== style) parts = []; wake(); },
      pause(v) { if (paused !== !!v) { paused = !!v; wake(); } },
      destroy() { paused = true; clearTimeout(timer); resize.disconnect(); document.removeEventListener('visibilitychange', wake); motion.removeEventListener('change', wake); },
    };
    wake();
    return api;
  }
  window.SurfWall = { create, STYLES: [['photo', 'El de Windows'], ['waves', 'Olas'], ['aurora', 'Aurora'], ['particles', 'Partículas'], ['gradient', 'Degradado'], ['mountains', 'Montañas'], ['snow', 'Nieve'], ['stars', 'Estrellas']] };
})();
