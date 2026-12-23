/* SurfBar gallery: 35 minimalist wallpapers drawn by code, so they are SurfBar's own, weigh nothing in the
   installer and come out sharp at any screen size. Same id + same proportions = same picture. */
(function (root) {
  const LIST = [
    ['dunas-noche', 'Dunas de noche', 'dunes', { sky: ['#8fa3b5', '#c9d1d8'], land: ['#4a525b', '#0b0d10'], seed: 3, n: 5 }],
    ['dunas-brasa', 'Brasa', 'dunes', { sky: ['#17171a', '#3a3535'], land: ['#2a2728', '#060607'], seed: 11, n: 5, sun: ['#ff6b3d', 0.52, 0.5, 0.075] }],
    ['dunas-arena', 'Arena', 'dunes', { sky: ['#f0d9c0', '#f7ebdc'], land: ['#e3b98f', '#8a4f33'], seed: 23, n: 6, sun: ['#fff6e6', 0.7, 0.3, 0.06] }],
    ['dunas-rosa', 'Desierto rosa', 'dunes', { sky: ['#f7c9c4', '#fbe6dc'], land: ['#e59a98', '#6a3350'], seed: 37, n: 6, sun: ['#fffaf2', 0.3, 0.32, 0.07] }],
    ['dunas-oliva', 'Colinas', 'dunes', { sky: ['#dfe5d2', '#f1f1e2'], land: ['#a9b88d', '#26372c'], seed: 41, n: 7 }],
    ['cumbres-alba', 'Alba', 'peaks', { sky: ['#7fa3bf', '#f3d9b8'], land: ['#8fb0c6', '#16324a'], seed: 5, n: 5, sun: ['#ffc069', 0.36, 0.42, 0.08] }],
    ['cumbres-niebla', 'Niebla', 'peaks', { sky: ['#cfd6da', '#eef0ef'], land: ['#c3ccd1', '#2b353b'], seed: 14, n: 7 }],
    ['cumbres-azul', 'Hora azul', 'peaks', { sky: ['#0d1b3a', '#4a6fa5'], land: ['#3f639a', '#060d1f'], seed: 28, n: 6, stars: 90 }],
    ['cumbres-vino', 'Vino', 'peaks', { sky: ['#2b1230', '#e0685a'], land: ['#a8435a', '#150716'], seed: 33, n: 6, sun: ['#ffd9a0', 0.62, 0.5, 0.06] }],
    ['cumbres-luna', 'Luna llena', 'peaks', { sky: ['#0a0c10', '#262c34'], land: ['#2c333c', '#050607'], seed: 47, n: 5, sun: ['#eef1f4', 0.7, 0.26, 0.055], stars: 120 }],
    ['cumbres-menta', 'Menta', 'peaks', { sky: ['#d3ece4', '#f6f7ec'], land: ['#9fd0c3', '#1c4a4a'], seed: 52, n: 6 }],
    ['papel-negro', 'Papel negro', 'paper', { from: '#5a5c61', to: '#08080a', seed: 2, n: 9, ang: -0.55 }],
    ['papel-gris', 'Escala de grises', 'paper', { from: '#0a0a0b', to: '#d9d9d9', seed: 9, n: 9, ang: -0.7 }],
    ['papel-marino', 'Marino', 'paper', { from: '#0a1730', to: '#5b8fd6', seed: 17, n: 8, ang: 0.35 }],
    ['papel-coral', 'Coral', 'paper', { from: '#ffd9c7', to: '#d94f4f', seed: 26, n: 8, ang: -0.3 }],
    ['papel-bosque', 'Bosque', 'paper', { from: '#0c1f1a', to: '#7fae8c', seed: 31, n: 9, ang: 0.6 }],
    ['papel-lila', 'Lila', 'paper', { from: '#efe6fb', to: '#6b4fb3', seed: 44, n: 8, ang: 0.15 }],
    ['seda-plata', 'Seda plateada', 'silk', { bg: ['#0a0b0d', '#17191d'], line: ['#5c636d', '#f2f4f7'], seed: 4 }],
    ['seda-azul', 'Corriente', 'silk', { bg: ['#040817', '#0a1636'], line: ['#1d4ed8', '#8fd3ff'], seed: 12 }],
    ['seda-oro', 'Hilo de oro', 'silk', { bg: ['#0d0a07', '#1c140c'], line: ['#8a5a1f', '#ffe0a3'], seed: 21 }],
    ['seda-blanca', 'Lino', 'silk', { bg: ['#f4f2ee', '#e6e2da'], line: ['#b9b1a3', '#5e574b'], seed: 35 }],
    ['orbita-azul', 'Órbita', 'planet', { bg: ['#02030a', '#070b1c'], rim: '#4f9dff', body: '#04060f', x: 0.5, y: 1.45, r: 0.95, seed: 6, stars: 160 }],
    ['orbita-ambar', 'Eclipse', 'planet', { bg: ['#050303', '#120a07'], rim: '#ff9a4d', body: '#050303', x: 0.5, y: 0.5, r: 0.21, seed: 15, stars: 60 }],
    ['orbita-violeta', 'Horizonte violeta', 'planet', { bg: ['#07040f', '#140a24'], rim: '#b07bff', body: '#08040f', x: 1.25, y: 1.1, r: 0.9, seed: 24, stars: 140 }],
    ['orbita-hielo', 'Luna de hielo', 'planet', { bg: ['#0c1116', '#1a232b'], rim: '#dff3ff', body: '#0d1319', x: 1.2, y: 0.46, r: 0.27, seed: 38, stars: 90 }],
    ['arcos-terra', 'Arcos', 'arcs', { bg: '#efe4d4', c: ['#c8613f', '#e2a55e', '#32525a', '#f7f0e4'], kind: 'rainbow' }],
    ['arcos-sol', 'Sol naciente', 'arcs', { bg: '#1c2b3a', c: ['#f2704d', '#f7a65a', '#f8d08a', '#243a4e'], kind: 'sunrise' }],
    ['arcos-negro', 'Círculo negro', 'arcs', { bg: '#e9e7e3', c: ['#141414', '#d8432f', '#c9c5bd', '#8c8880'], kind: 'zen' }],
    ['arcos-pastel', 'Bauhaus pastel', 'arcs', { bg: '#f3eee9', c: ['#f2b8a8', '#a8c8d8', '#f0d58c', '#5b6b8c'], kind: 'tiles' }],
    ['lago-luna', 'Lago en calma', 'lake', { sky: ['#0b1626', '#3c5a78'], land: '#07101b', sun: '#f3ead2', seed: 7, x: 0.5, y: 0.27, r: 0.06 }],
    ['lago-ocaso', 'Ocaso', 'lake', { sky: ['#40304f', '#ff9e6b'], land: '#22142b', sun: '#fff0c9', seed: 18, x: 0.42, y: 0.4, r: 0.08 }],
    ['lago-bruma', 'Bruma', 'lake', { sky: ['#b9c9cf', '#f0ece2'], land: '#55707a', sun: '#ffffff', seed: 29, x: 0.64, y: 0.33, r: 0.055 }],
    ['relieve-carbon', 'Relieve carbón', 'topo', { bg: ['#101114', '#1b1d21'], line: '#8b929c', seed: 8 }],
    ['relieve-mar', 'Carta marina', 'topo', { bg: ['#07212b', '#0d3a48'], line: '#6fd0d6', seed: 19 }],
    ['relieve-papel', 'Mapa de papel', 'topo', { bg: ['#f5f1e8', '#ebe4d4'], line: '#a5764c', seed: 30 }],
  ].map(([id, name, kind, o]) => ({ id, name, kind, o }));

  // ---------- helpers
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return x.map((v, i) => Math.round(v + (y[i] - v) * t)); };
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  function rand(seed) { let s = (seed * 2654435761) >>> 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const hash = (x, y, s) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function noise(x, y, s) { // smooth 2D value noise, 0..1
    const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y);
    const a = hash(X, Y, s), b = hash(X + 1, Y, s), c = hash(X, Y + 1, s), d = hash(X + 1, Y + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y, s, oct) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { v += noise(x, y, s + i) * a; t += a; x *= 2.03; y *= 2.03; a *= 0.5; } return v / t; };
  function vgrad(g, y0, y1, a, b) { const k = g.createLinearGradient(0, y0, 0, y1); k.addColorStop(0, a); k.addColorStop(1, b); return k; }
  function disc(g, W, H, [color, x, y, r], glow = 0.35) {
    const cx = x * W, cy = y * H, R = r * H, c = rgb(color);
    const gr = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 5);
    gr.addColorStop(0, css(c, glow)); gr.addColorStop(0.35, css(c, glow * 0.3)); gr.addColorStop(1, css(c, 0));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = color; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  }
  function stars(g, W, H, n, seed, maxY = 0.6) {
    const r = rand(seed + 77), k = H / 1000;
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(255,255,255,${(0.15 + r() * 0.65).toFixed(2)})`; g.beginPath(); g.arc(r() * W, r() * H * maxY, (0.5 + r() * 1.1) * k, 0, 7); g.fill(); }
  }
  // one filled ridge: f(x in 0..1 of the height scale) gives y in 0..1
  function ridge(g, W, H, f, fill) {
    const step = Math.max(1, H / 540);
    g.beginPath(); g.moveTo(-2, H + 2);
    for (let x = -2; x <= W + step; x += step) g.lineTo(x, f(x / H) * H);
    g.lineTo(W + 4, H + 2); g.closePath(); g.fillStyle = fill; g.fill();
  }

  // ---------- scenes
  const SCENES = {
    dunes(g, W, H, o) {
      g.fillStyle = vgrad(g, 0, H * 0.7, ...o.sky); g.fillRect(0, 0, W, H);
      if (o.sun) disc(g, W, H, o.sun);
      for (let i = 0; i < o.n; i++) {
        const t = i / (o.n - 1), base = 0.56 + t * 0.36, amp = 0.21 + t * 0.04, fr = 1.15 - t * 0.4;
        const f = (x) => base + (0.5 - noise(x * fr + i * 7.3, i * 3.1, o.seed)) * amp * 2 + Math.sin(x * 1.7 + i * 2 + o.seed) * 0.018;
        const c = mix(...o.land, t), hi = mix(...o.land, Math.max(0, t - 0.3));
        ridge(g, W, H, f, vgrad(g, (base - amp) * H, (base + 0.28) * H, css(hi), css(c)));
      }
    },
    peaks(g, W, H, o) {
      g.fillStyle = vgrad(g, 0, H * 0.75, ...o.sky); g.fillRect(0, 0, W, H);
      if (o.stars) stars(g, W, H, o.stars, o.seed, 0.5);
      if (o.sun) disc(g, W, H, o.sun);
      for (let i = 0; i < o.n; i++) {
        const t = i / (o.n - 1), base = 0.62 + t * 0.32, amp = 0.34 - t * 0.12, fr = 1.5 + t * 1.1;
        const f = (x) => {
          // folded noise gives sharp crests; small octaves add rock
          let v = 0, a = 1, k = fr, sum = 0;
          for (let j = 0; j < 6; j++) { v += (1 - Math.abs(noise(x * k + i * 9.7, j * 5.3 + i, o.seed + j) * 2 - 1)) * a; sum += a; a *= 0.42; k *= 2.1; }
          return base - (v / sum - 0.5) * amp;
        };
        const c = mix(...o.land, t), fog = mix(...o.land, Math.max(0, t - 0.34));
        ridge(g, W, H, f, vgrad(g, (base - amp * 0.45) * H, (base + 0.26) * H, css(c), css(fog)));
      }
    },
    paper(g, W, H, o) {
      const D = Math.hypot(W, H) / 2, k = H / 1000;
      g.fillStyle = o.from; g.fillRect(0, 0, W, H);
      g.save(); g.translate(W / 2, H / 2); g.rotate(o.ang);
      for (let i = 1; i <= o.n; i++) {
        const t = i / o.n, y0 = -D + (2 * D * i) / (o.n + 1), step = Math.max(1, H / 360);
        g.beginPath(); g.moveTo(-D - 9, D + 9);
        for (let x = -D - 9; x <= D + step; x += step) { const u = x / H; g.lineTo(x, y0 + ((noise(u * 1.5 + i * 0.35, i * 0.55, o.seed) - 0.5) * 0.34 + Math.sin(u * 2.6 + i * 0.6 + o.seed) * 0.035) * H); }
        g.lineTo(D + 9, D + 9); g.closePath();
        g.shadowColor = 'rgba(0,0,0,.42)'; g.shadowBlur = 46 * k; g.shadowOffsetY = -9 * k;
        g.fillStyle = vgrad(g, y0 - 0.15 * H, y0 + 0.4 * H, css(mix(o.from, o.to, t)), css(mix(o.from, o.to, Math.max(0, t - 0.16)))); g.fill();
      }
      g.restore();
    },
    silk(g, W, H, o) {
      g.fillStyle = vgrad(g, 0, H, ...o.bg); g.fillRect(0, 0, W, H);
      const N = 110, step = Math.max(2, H / 240);
      g.lineWidth = Math.max(0.5, H / 1000 * 1.1);
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1), c = mix(...o.line, 0.5 + 0.5 * Math.sin(t * 5 + o.seed));
        const sweep = g.createLinearGradient(0, 0, W, 0), a = 0.16 + 0.5 * Math.sin(t * Math.PI);
        sweep.addColorStop(0, css(c, 0)); sweep.addColorStop(0.3, css(c, a)); sweep.addColorStop(0.75, css(c, a * 0.8)); sweep.addColorStop(1, css(c, 0.05));
        g.strokeStyle = sweep; g.beginPath();
        for (let x = 0; x <= W + step; x += step) {
          const u = x / W, tw = Math.sin(u * 4.2 + o.seed) * 0.5 + Math.sin(u * 2.3 + o.seed * 2) * 0.5; // the ribbon twists
          const y = 0.54 + (noise(u * 2.2, 0.5, o.seed) - 0.5) * 0.5 + (t - 0.5) * (0.09 + 0.36 * tw) + (noise(u * 2.6 + 4, t * 1.6, o.seed + 3) - 0.5) * 0.16;
          x ? g.lineTo(x, y * H) : g.moveTo(x, y * H);
        }
        g.stroke();
      }
    },
    planet(g, W, H, o) {
      g.fillStyle = vgrad(g, 0, H, ...o.bg); g.fillRect(0, 0, W, H);
      stars(g, W, H, o.stars, o.seed, 1);
      // x counts in heights when the planet sits to one side, so it keeps its place on wide screens
      const cx = o.x === 0.5 ? W / 2 : W / 2 + (o.x - 0.5) * H * 0.6, cy = o.y * H, R = o.r * H, c = rgb(o.rim);
      const out = g.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1 + H * 0.34);
      out.addColorStop(0, css(c, 0.75)); out.addColorStop(0.08, css(c, 0.34)); out.addColorStop(0.35, css(c, 0.1)); out.addColorStop(1, css(c, 0));
      g.fillStyle = out; g.fillRect(0, 0, W, H);
      g.fillStyle = o.body; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
      // light falls on one edge
      const lx = cx - R * 0.16, ly = cy + R * 0.24, inn = g.createRadialGradient(lx, ly, R * 0.82, lx, ly, R * 1.3);
      inn.addColorStop(0, css(c, 0)); inn.addColorStop(0.45, css(c, 0.16)); inn.addColorStop(1, css(mix(o.rim, '#ffffff', 0.5), 0.95));
      g.fillStyle = inn; g.fillRect(cx - R, cy - R, R * 2, R * 2); g.restore();
    },
    arcs(g, W, H, o) {
      g.fillStyle = o.bg; g.fillRect(0, 0, W, H);
      const dot = (x, y, r, c, a0 = 0, a1 = 7) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a0, a1); g.fill(); };
      const [a, b, c, d] = o.c;
      if (o.kind === 'rainbow') {
        [[0.44, a], [0.355, d], [0.33, b], [0.245, d], [0.22, c], [0.135, o.bg]].forEach(([r, col]) => dot(W / 2, H * 0.78, r * H, col, Math.PI, Math.PI * 2));
        g.fillStyle = c; g.fillRect(0, H * 0.78, W, H * 0.22);
        dot(W / 2 + H * 0.6, H * 0.24, H * 0.065, a);
      } else if (o.kind === 'sunrise') {
        [[0.62, '#2a4054'], [0.5, '#3c4a58'], [0.38, a], [0.28, b], [0.18, c]].forEach(([r, col]) => dot(W / 2, H * 0.68, r * H, col));
        g.fillStyle = d; g.fillRect(0, H * 0.68, W, H * 0.32);
        [[0.56, 0.72], [0.4, 0.765], [0.24, 0.81], [0.1, 0.855]].forEach(([w, y], i) => { g.fillStyle = [a, b, c, c][i]; g.globalAlpha = 0.8 - i * 0.12; g.fillRect(W / 2 - w * H / 2, y * H, w * H, H * 0.012); }); g.globalAlpha = 1;
      } else if (o.kind === 'zen') {
        dot(W / 2 - H * 0.12, H * 0.46, H * 0.25, a); dot(W / 2 + H * 0.2, H * 0.62, H * 0.085, b);
        g.fillStyle = d; g.fillRect(W / 2 - H * 0.62, H * 0.77, H * 1.24, Math.max(1, H * 0.003));
      } else {
        const s = H / 4, nx = Math.ceil(W / s / 2) * 2, x0 = (W - nx * s) / 2;
        for (let y = 0; y < 4; y++) for (let i = 0; i < nx; i++) {
          const k = i - nx / 2, h1 = hash(k, y, 5), h2 = hash(k, y, 9), x = x0 + i * s, Y = y * s; // counted from the middle
          g.fillStyle = [o.bg, o.bg, a, b, c, d][Math.floor(h1 * 6)]; g.fillRect(x, Y, s + 1, s + 1);
          const col = [d, c, b, a, o.bg][Math.floor(h2 * 5)], q = Math.floor(hash(k, y, 13) * 4), P = Math.PI / 2;
          if (h1 * 7 % 1 < 0.62) dot(x + (q === 1 || q === 2 ? s : 0), Y + (q > 1 ? s : 0), s, col, q * P, (q + 1) * P);
          else if (h1 * 7 % 1 < 0.85) dot(x + s / 2, Y + s / 2, s * 0.3, col);
        }
      }
    },
    lake(g, W, H, o) {
      const hz = Math.round(H * 0.62);
      const land = (x, i) => 0.62 - (0.02 + 0.13 * Math.pow(fbm(x * (1.1 + i * 0.5) + i * 8, i, o.seed, 5), 1.6)) * (i ? 0.75 : 1.5);
      const top = () => {
        g.fillStyle = vgrad(g, 0, hz, ...o.sky); g.fillRect(0, 0, W, hz + 1);
        disc(g, W, H, [o.sun, o.x, o.y, o.r]);
        for (let i = 0; i < 2; i++) ridge(g, W, H, (x) => land(x, i), css(mix(o.sky[1], o.land, i ? 1 : 0.55)));
      };
      top();
      // the water: the same scene upside down, darker and broken by thin ripples
      g.save(); g.beginPath(); g.rect(0, hz, W, H - hz); g.clip(); g.translate(0, hz * 2); g.scale(1, -1); top(); g.restore();
      g.fillStyle = vgrad(g, hz, H, css(rgb(o.land), 0.25), css(rgb(o.land), 0.82)); g.fillRect(0, hz, W, H - hz);
      const r = rand(o.seed), s = rgb(o.sun);
      for (let i = 0; i < 90; i++) {
        const t = r(), y = hz + 4 + t * t * (H - hz), w = H * (0.02 + t * 0.16) * (0.4 + r());
        g.fillStyle = css(s, 0.05 + r() * 0.2 * (1 - t)); g.fillRect(o.x * W + (r() - 0.5) * H * (0.1 + t * 0.32) - w / 2, y, w, Math.max(0.6, H * 0.0016));
      }
    },
    topo(g, W, H, o) {
      g.fillStyle = vgrad(g, 0, H, ...o.bg); g.fillRect(0, 0, W, H);
      const cell = H / 150, nx = Math.ceil(W / cell) + 1, ny = 152, v = new Float32Array(nx * ny);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) v[y * nx + x] = fbm((x / 150 - W / H / 2) * 1.7 + 20, y / 150 * 1.7, o.seed, 3);
      for (let L = 0; L < 22; L++) { // marching squares, one line per height
        const lv = 0.16 + L * 0.032, big = L % 5 === 0; g.beginPath();
        for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
          const a = v[y * nx + x], b = v[y * nx + x + 1], c = v[(y + 1) * nx + x + 1], d = v[(y + 1) * nx + x], p = [];
          if ((a > lv) !== (b > lv)) p.push([x + (lv - a) / (b - a), y]);
          if ((b > lv) !== (c > lv)) p.push([x + 1, y + (lv - b) / (c - b)]);
          if ((d > lv) !== (c > lv)) p.push([x + (lv - d) / (c - d), y + 1]);
          if ((a > lv) !== (d > lv)) p.push([x, y + (lv - a) / (d - a)]);
          for (let i = 0; i + 1 < p.length; i += 2) { g.moveTo(p[i][0] * cell, p[i][1] * cell); g.lineTo(p[i + 1][0] * cell, p[i + 1][1] * cell); }
        }
        g.lineCap = 'round'; g.lineWidth = Math.max(0.5, H / 1000 * (big ? 2 : 1.1)); g.strokeStyle = css(rgb(o.line), big ? 0.62 : 0.3); g.stroke();
      }
    },
  };

  // a very light grain hides the bands that dark gradients show on big screens
  function grain(g, W, H, doc) {
    const t = doc.createElement('canvas'); t.width = t.height = 256;
    const k = t.getContext('2d'), im = k.createImageData(256, 256), r = rand(99);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() < 0.5 ? 0 : 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = r() * 9; }
    k.putImageData(im, 0, 0); g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, W, H);
  }

  const find = (id) => LIST.find((x) => x.id === id) || null;
  function draw(canvas, id, w, h) {
    const it = find(id); if (!it) return false;
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d', { alpha: false });
    SCENES[it.kind](g, w, h, it.o);
    if (h > 400) grain(g, w, h, canvas.ownerDocument || document);
    return true;
  }
  const API = { LIST, find, draw };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.SurfGallery = API;
})(typeof window === 'object' ? window : globalThis);
