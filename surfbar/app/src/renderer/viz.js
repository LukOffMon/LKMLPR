/* SurfBar audio visualizer: what Windows is playing, as bands 0..1, and a painter for them.
   In SurfBar it listens to the system audio (loopback, nothing is recorded or sent anywhere).
   In a plain browser (the website demo, UI tests) it plays a gentle made-up beat instead. */
(function () {
  const C = window.SurfCore;
  const N = 64;
  const inApp = /Electron/i.test(navigator.userAgent) && !!(window.surf || window.wall);
  let stream = null, ctx = null, an = null, bytes = null, raf = 0, last = 0;
  let bands = new Array(N).fill(0);
  let status = 'idle'; // idle | starting | live | demo | error
  const subs = new Set();

  async function open() {
    // Electron gives the whole desktop's sound when both tracks ask for the desktop (Windows loopback)
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'desktop' } },
      video: { mandatory: { chromeMediaSource: 'desktop', maxWidth: 16, maxHeight: 16, maxFrameRate: 1 } },
    });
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
    cancelAnimationFrame(raf); raf = 0;
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch { /* gone */ }
    try { ctx && ctx.close(); } catch { /* gone */ }
    stream = null; ctx = null; an = null; bytes = null;
    bands = new Array(N).fill(0);
    status = 'idle';
  }
  let retry = 0;
  async function restart() { close(); await start(); }
  async function start() {
    if (status === 'live' || status === 'starting' || status === 'demo') return;
    if (!inApp) { status = 'demo'; loop(); return; }
    status = 'starting';
    try { await open(); status = 'live'; retry = 0; loop(); }
    catch (e) {
      close(); status = 'error';
      if (window.surf && window.surf.reportError && retry === 0) window.surf.reportError('visualizer: ' + (e && e.message));
      // try again later (audio device changed, PC just woke up…)
      if (subs.size && retry < 5) { retry++; setTimeout(() => { if (subs.size && status === 'error') { status = 'idle'; start(); } }, 4000 * retry); }
      else loop(); // keep painting flat bars
    }
  }
  function demoBands(t) {
    const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.9)), 8);
    return Array.from({ length: N }, (_, i) => {
      const x = i / N;
      const v = 0.55 * Math.exp(-x * 2.4) * (0.6 + 0.4 * beat) + 0.22 * Math.abs(Math.sin(t * 1.3 + i * 0.45)) * (1 - x * 0.6) + 0.08 * Math.abs(Math.sin(t * 3.1 + i * 1.7));
      return Math.min(1, v);
    });
  }
  function loop(now = performance.now()) {
    raf = requestAnimationFrame(loop);
    if (now - last < 1000 / 40) return; // 40 fps is smooth and cheap
    last = now;
    let next;
    if (status === 'live' && an) { an.getByteFrequencyData(bytes); next = C.vizBands(bytes, ctx.sampleRate, an.fftSize, N); }
    else if (status === 'demo') next = demoBands(now / 1000);
    else next = new Array(N).fill(0);
    bands = C.vizSmooth(bands, next);
    for (const cb of subs) { try { cb(bands); } catch { /* a painter error stays local */ } }
  }
  function subscribe(cb) {
    subs.add(cb);
    if (subs.size === 1) start(); else if (!raf) loop();
    return () => { subs.delete(cb); if (!subs.size) close(); };
  }

  // ---------- painter ----------
  const hexRgb = (h) => { const n = parseInt(String(h || '#3d8bff').slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  // Resample N bands to `count` bars (linear), so any width looks right.
  function resample(src, count) {
    if (count === src.length) return src;
    return Array.from({ length: count }, (_, i) => {
      const f = (i / Math.max(1, count - 1)) * (src.length - 1), a = Math.floor(f), b = Math.min(src.length - 1, a + 1);
      return src[a] + (src[b] - src[a]) * (f - a);
    });
  }
  // g: 2D context. box: { x, y, w, h } in canvas px. style: bars | mirror | wave. scale: device px per CSS px.
  function draw(g, data, box, opts = {}) {
    const { x, y, w, h } = box;
    const style = opts.style || 'bars', k = opts.scale || 1;
    const [r, gg, b] = hexRgb(opts.color);
    const alpha = opts.alpha == null ? 0.9 : opts.alpha;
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
      vals.forEach((v, i) => { const px = x + (i / (count - 1)) * w, py = y + h - Math.max(1.5 * k, v * h); if (i === 0) g.lineTo(px, py); else { const pv = vals[i - 1], ppx = x + ((i - 1) / (count - 1)) * w, ppy = y + h - Math.max(1.5 * k, pv * h); g.quadraticCurveTo(ppx, ppy, (px + ppx) / 2, (py + ppy) / 2); } });
      g.lineTo(x + w, y + h); g.closePath(); g.fill();
      return;
    }
    const rad = Math.min(barW / 2, 4 * k);
    vals.forEach((v, i) => {
      const bh = Math.max(2 * k, v * (style === 'mirror' ? h / 2 : h));
      const bx = x0 + i * (barW + gap);
      const by = style === 'mirror' ? y + h / 2 - bh : y + h - bh;
      const hh = style === 'mirror' ? bh * 2 : bh;
      g.beginPath();
      if (g.roundRect) g.roundRect(bx, by, barW, hh, style === 'mirror' ? rad : [rad, rad, 0, 0]); else g.rect(bx, by, barW, hh);
      g.fill();
    });
  }

  window.SurfViz = { subscribe, draw, get status() { return status; }, get bands() { return bands; }, N, STYLES: [['bars', 'Barras'], ['mirror', 'Espejo'], ['wave', 'Onda']] };
})();
