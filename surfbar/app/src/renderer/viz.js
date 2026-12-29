/* SurfBar audio visualizer: what Windows is playing, as bands 0..1, and a painter for them.
   In SurfBar it listens to the system audio (loopback, nothing is recorded or sent anywhere).
   In a plain browser (the website demo, UI tests) it plays a gentle made-up beat instead. */
(function () {
  const C = window.SurfCore;
  const N = 64;
  const inApp = /Electron/i.test(navigator.userAgent) && !!(window.surf || window.wall);
  let stream = null, ctx = null, an = null, bytes = null, timer = 0, raf = 0, state, generation = 0;
  const bands = new Array(N).fill(0), next = bands.slice();
  let status = 'idle'; // idle | starting | live | demo | error
  const subs = new Set();

  async function open(id) {
    // Electron gives the whole desktop's sound when both tracks ask for the desktop (Windows loopback)
    const input = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'desktop' } },
      video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 16, maxHeight: 16, maxFrameRate: 1 } },
    });
    if (id !== generation) { input.getTracks().forEach(t => t.stop()); return; }
    stream = input;
    if (!stream.getAudioTracks().length) throw new Error('sin audio del sistema');
    // the picture is not used: keep the track (stopping it can end the sound on some PCs) but switch it off
    stream.getVideoTracks().forEach((t) => { t.enabled = false; });
    ctx = new AudioContext();
    an = ctx.createAnalyser();
    an.fftSize = 2048;
    an.smoothingTimeConstant = 0.55;
    ctx.createMediaStreamSource(stream).connect(an); // never to the speakers: no echo
    bytes = new Uint8Array(an.frequencyBinCount);
    stream.getAudioTracks()[0].addEventListener('ended', () => { if (subs.size) restart(); });
  }
  function close() {
    generation++; clearTimeout(timer); cancelAnimationFrame(raf); state = null;
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch { /* gone */ }
    try { ctx && ctx.close(); } catch { /* gone */ }
    stream = null; ctx = null; an = null; bytes = null;
    bands.fill(0);
    status = 'idle';
  }
  let retry = 0, drawn = 0;
  async function restart() { close(); await start(); }
  async function start() {
    if (status === 'live' || status === 'starting' || status === 'demo') return;
    if (!inApp) { status = 'demo'; loop(); return; }
    status = 'starting';
    const id = generation;
    try { await open(id); if (id !== generation) return; status = 'live'; retry = 0; loop(); }
    catch (e) {
      if (id !== generation) return;
      close(); status = 'error'; notify(true);
      if (window.surf && window.surf.reportError && retry === 0) window.surf.reportError('visualizer: ' + (e && e.message));
      // try again later (audio device changed, PC just woke up…)
      if (subs.size && retry < 5) { retry++; timer = setTimeout(() => { if (subs.size && status === 'error') { status = 'idle'; start(); } }, 4000 * retry); }
    }
  }
  function demoBands(t) {
    const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.9)), 8);
    for (let i = 0; i < N; i++) {
      const x = i / N;
      const v = 0.55 * Math.exp(-x * 2.4) * (0.6 + 0.4 * beat) + 0.22 * Math.abs(Math.sin(t * 1.3 + i * 0.45)) * (1 - x * 0.6) + 0.08 * Math.abs(Math.sin(t * 3.1 + i * 1.7));
      next[i] = Math.min(1, v);
    }
  }
  function notify(clear) {
    for (const cb of subs) { try { cb(bands, clear); } catch { /* isolate painters */ } }
  }
  function loop() {
    if (!subs.size) return;
    const now = performance.now(), dt = Math.min(100, now - drawn);
    if (dt < 15) { raf = requestAnimationFrame(loop); return; } // 60 times a second is smooth; the screen may ask for 240
    drawn = now;
    if (status === 'live' && an) {
      try { an.getByteFrequencyData(bytes); } catch { restart(); return; }
      state = C.vizState(state, bytes.some(audible), now);
      if (state.asleep) {
        if (state.clear) { bands.fill(0); notify(true); }
        timer = setTimeout(loop, state.delay); return;
      }
      C.vizBands(bytes, ctx.sampleRate, an.fftSize, N, 50, 12000, next);
    } else if (status === 'demo') demoBands(now / 1000);
    else return;
    const per = (k) => 1 - (1 - k) ** (dt / 34); // the same rise and fall whatever the frame rate
    C.vizSmooth(bands, next, per(0.6), per(0.12), bands);
    notify(false);
    raf = requestAnimationFrame(loop);
  }
  const audible = v => v > 2;
  function subscribe(cb) {
    subs.add(cb);
    if (subs.size === 1) start(); else if (state?.asleep || status === 'error') cb(bands, true);
    return () => { subs.delete(cb); if (!subs.size) close(); };
  }

  // ---------- painter ----------
  const valTide = new Float32Array(60), low = new Float32Array(60), radii = [0, 0, 0, 0];
  let buffer = new Float32Array(256);
  // Resample N bands to `count` bars (linear), so any width looks right.
  function resample(src, count) {
    if (count === src.length) return src;
    if (count > buffer.length) buffer = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const f = (i / Math.max(1, count - 1)) * (src.length - 1), a = Math.floor(f), b = Math.min(src.length - 1, a + 1);
      buffer[i] = src[a] + (src[b] - src[a]) * (f - a);
    }
    return buffer;
  }
  // 2.0 · scenes that fill the whole box
  const SCENES = {
    // three ribbons of water, thicker where the sound is
    tide(g, v, { x, y, w, h }, c, k, t) {
      const n = 60, raw = resample(v, n), val = valTide; for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = -4; j <= 4; j++) { const q = raw[i + j]; if (i + j >= 0 && i + j < n) { const e = 5 - Math.abs(j); s += q * e; m += e; } } val[i] = s / m; }
      for (let r = 0; r < 3; r++) {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), px = x + u * w, edge = Math.sin(u * Math.PI);
          const mid = y + h / 2 + Math.sin(u * (5 + r * 2) + t * (0.9 + r * 0.35) + r * 2) * h * 0.13 * edge;
          const th = k + val[Math.round(Math.abs(u - 0.5) * 2 * (n - 1) * (1 - r * 0.25))] * h * (0.34 - r * 0.07) * edge;
          if (i) g.lineTo(px, mid - th); else g.moveTo(px, mid - th); low[i] = mid + th;
        }
        for (let i = n - 1; i >= 0; i--) g.lineTo(x + i / (n - 1) * w, low[i]);
        g.closePath();
        g.fillStyle = c(0.32 + r * 0.16, r * 45); g.fill();
      }
    },
    // a board of small lights that fills from the bottom
    dots(g, v, { x, y, w, h }, c, k) {
      const step = Math.max(6 * k, Math.min(13 * k, h / 9)), cols = Math.max(4, Math.floor(w / step)), rows = Math.max(3, Math.floor(h / step)), val = resample(v, cols);
      const ox = x + (w - cols * step) / 2, oy = y + (h - rows * step) / 2;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const lit = val[i] * rows - (rows - 1 - j), a = Math.max(0, Math.min(1, lit));
        g.beginPath(); g.arc(ox + (i + 0.5) * step, oy + (j + 0.5) * step, step * (0.16 + a * 0.2), 0, Math.PI * 2);
        g.fillStyle = c(0.14 + a * 0.8, a * (1 - j / rows) * 90); g.fill();
      }
    },
    // 3.3 · lines of a landscape, one behind the other; the nearest ones move most
    contour(g, v, { x, y, w, h }, c, k, t) {
      const rows = 14, n = 64, val = resample(v, n / 2);
      g.lineWidth = Math.max(1, 1.2 * k); g.lineJoin = 'round';
      for (let r = 0; r < rows; r++) {
        const near = r / (rows - 1), base = y + h * (0.34 + 0.62 * near), amp = h * (0.1 + 0.22 * near);
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const u = i / n, d = Math.abs(u - 0.5) * 2, hill = Math.pow(1 - d, 1.4), q = val[Math.min(n / 2 - 1, Math.floor(d * n / 2))];
          const up = hill * (q + 0.1 + 0.07 * Math.sin(u * 19 + r * 0.7 + t * 0.8)) * amp;
          if (i) g.lineTo(x + u * w, base - up); else g.moveTo(x, base - up);
        }
        g.strokeStyle = c(0.16 + near * 0.74, near * 70); g.stroke();
      }
    },
    // a sun over a floor of lines that comes towards you
    horizon(g, v, { x, y, w, h }, c, k, t) {
      const bass = (v[0] + v[1] + v[2] + v[3]) / 4, hy = y + h * 0.58, cx = x + w / 2, R = Math.min(w * 0.2, h * 0.36) * (1 + bass * 0.22), val = resample(v, 24);
      g.save(); g.beginPath(); g.rect(x, y, w, hy - y); g.clip();
      g.beginPath(); g.arc(cx, hy, R, 0, Math.PI * 2); const s = g.createLinearGradient(0, hy - R, 0, hy); s.addColorStop(0, c(0.95, 80)); s.addColorStop(1, c(0.35)); g.fillStyle = s; g.fill();
      g.restore();
      const bw = w / 48;
      for (let i = 0; i < 48; i++) { const d = i < 24 ? 23 - i : i - 24, bh = val[d] * h * 0.3; g.fillStyle = c(0.3 + val[d] * 0.4, 30); g.fillRect(x + i * bw + bw * 0.2, hy - bh, bw * 0.6, bh); }
      g.save(); g.beginPath(); g.rect(x, hy, w, y + h - hy); g.clip(); g.lineWidth = Math.max(1, k);
      g.strokeStyle = c(0.45 + bass * 0.4, 20);
      for (let i = -12; i <= 12; i++) { g.beginPath(); g.moveTo(cx + i * w * 0.045, hy); g.lineTo(cx + i * w * 0.2, y + h); g.stroke(); }
      for (let i = 0; i < 8; i++) { const p = ((i + t * 0.6) % 8) / 8, ly = hy + (y + h - hy) * p * p; g.beginPath(); g.moveTo(x, ly); g.lineTo(x + w, ly); g.stroke(); }
      g.restore();
    },
    // two eyes made of lights: they blink, look around and open wide with the bass
    eyes(g, v, { x, y, w, h }, c, k, t) {
      const bass = (v[0] + v[1] + v[2] + v[3]) / 4, loud = v.reduce((a, b) => a + b, 0) / v.length;
      const cols = 6, rows = 8, step = Math.min(w / (cols * 2 + 5), h / (rows + 2)), blink = t % 4.6 < 0.16 ? 0.12 : 1;
      const open = blink * Math.min(1, 0.62 + bass * 0.6), look = Math.sin(t * 0.7) * step * 0.9, bob = -loud * step * 1.5;
      for (let side = -1; side <= 1; side += 2) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if ((i === 0 || i === cols - 1) && (j === 0 || j === rows - 1)) continue; // round corners
        const cy = (j - (rows - 1) / 2) * step, lit = Math.abs(cy) <= (rows / 2) * step * open;
        g.beginPath(); g.arc(x + w / 2 + look + side * step * (cols / 2 + 1.25) + (i - (cols - 1) / 2) * step, y + h / 2 + bob + cy, step * (lit ? 0.4 : 0.14), 0, Math.PI * 2);
        g.fillStyle = c(lit ? 0.95 : 0.18, lit ? 90 : 0); g.fill();
      }
    },
    // rays around a core that swells with the bass
    ring(g, v, { x, y, w, h }, c, k, t) {
      const R = Math.min(w, h) / 2, n = 72, val = resample(v, n / 2), bass = (v[0] + v[1] + v[2] + v[3]) / 4, cx = x + w / 2, cy = y + h / 2, r0 = R * (0.4 + bass * 0.12);
      g.lineCap = 'round'; g.lineWidth = Math.max(1.5 * k, R * 0.035);
      for (let i = 0; i < n; i++) {
        const q = val[i < n / 2 ? i : n - 1 - i], a = (i / n) * Math.PI * 2 + t * 0.12 + Math.PI / 2, r1 = Math.min(R - g.lineWidth / 2, r0 + R * 0.05 + q * R * 0.6);
        g.strokeStyle = c(0.45 + q * 0.5, q * 90); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
      }
      g.beginPath(); g.arc(cx, cy, r0 * (0.5 + bass * 0.3), 0, Math.PI * 2); g.fillStyle = c(0.85, 40); g.fill();
    },
  };
  // g: 2D context. box: { x, y, w, h } in canvas px. style: bars | mirror | wave. scale: device px per CSS px.
  function draw(g, data, box, opts = {}) {
    const { x, y, w, h } = box;
    const style = opts.style || 'bars', k = opts.scale || 1;
    const rgb = parseInt((opts.color || '#3d8bff').slice(1), 16), r = rgb >> 16 & 255, gg = rgb >> 8 & 255, b = rgb & 255;
    const liftBy = (q, v) => Math.round(Math.min(255, q + (v || 0)));
    const alpha = opts.alpha == null ? 0.9 : opts.alpha;
    if (SCENES[style]) { SCENES[style](g, data, box, (a, lift) => `rgba(${liftBy(r, lift)},${liftBy(gg, lift)},${liftBy(b, lift)},${a * alpha})`, k, opts.time == null ? performance.now() / 1000 : opts.time); return; }
    const barW = Math.max(2 * k, (opts.barWidth || 7) * k), gap = Math.max(1 * k, (opts.gap || 3) * k);
    const count = Math.max(4, Math.floor((w + gap) / (barW + gap)));
    const vals = resample(data, count);
    const used = count * barW + (count - 1) * gap, x0 = x + (w - used) / 2;
    const grad = g.createLinearGradient(0, y + h, 0, y);
    grad.addColorStop(0, `rgba(${r},${gg},${b},${alpha})`);
    grad.addColorStop(1, `rgba(${Math.min(255, r + 60)},${Math.min(255, gg + 60)},${Math.min(255, b + 60)},${alpha * 0.55})`);
    g.fillStyle = grad;
    if (style === 'wave') {
      g.beginPath();
      g.moveTo(x, y + h);
      for (let i = 0; i < count; i++) { const v = vals[i]; const px = x + (i / (count - 1)) * w, py = y + h - Math.max(1.5 * k, v * h); if (i === 0) g.lineTo(px, py); else { const pv = vals[i - 1], ppx = x + ((i - 1) / (count - 1)) * w, ppy = y + h - Math.max(1.5 * k, pv * h); g.quadraticCurveTo(ppx, ppy, (px + ppx) / 2, (py + ppy) / 2); } }
      g.lineTo(x + w, y + h); g.closePath(); g.fill();
      return;
    }
    const rad = Math.min(barW / 2, 4 * k);
    for (let i = 0; i < count; i++) { const v = vals[i];
      const bh = Math.max(2 * k, v * (style === 'mirror' ? h / 2 : h));
      const bx = x0 + i * (barW + gap);
      const by = style === 'mirror' ? y + h / 2 - bh : y + h - bh;
      const hh = style === 'mirror' ? bh * 2 : bh;
      g.beginPath();
      radii[0] = radii[1] = rad; if (g.roundRect) g.roundRect(bx, by, barW, hh, style === 'mirror' ? rad : radii); else g.rect(bx, by, barW, hh);
      g.fill();
    }
  }

  window.SurfViz = { subscribe, draw, get status() { return status; }, get bands() { return bands; }, N, STYLES: [['bars', 'Barras'], ['mirror', 'Espejo'], ['wave', 'Onda'], ['tide', 'Marea'], ['dots', 'Luces'], ['ring', 'Anillo'], ['contour', 'Relieve'], ['horizon', 'Horizonte'], ['eyes', 'Ojos']] };
})();
