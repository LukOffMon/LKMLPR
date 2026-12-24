// Dibujo de la pelusa: pelaje simulado hebra por hebra en canvas 2D.
import { azar } from './genes.js';

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mezcla = (a, b, k) => a.map((x, i) => Math.round(lerp(x, b[i], k)));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const TONOS = 6;
function rampa(t) {
  const [a, b, c] = t.map(hex);
  return Array.from({ length: TONOS }, (_, i) => { const k = i / (TONOS - 1); return rgb(k < 0.5 ? mezcla(a, b, k * 2) : mezcla(b, c, k * 2 - 1)); });
}
const CANAS = ['#8f94a0', '#d5d8df', '#ffffff'];
const quieto = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');

export class Criatura {
  /** opts: densidad, mechon (tonos), tam, canas, accesorio, margen */
  constructor(canvas, g, opts = {}) {
    this.cv = canvas; this.cx = canvas.getContext('2d'); this.g = g;
    this.o = { densidad: 1, tam: 1, canas: 0, accesorio: null, mechon: null, nudos: 0, suciedad: 0, base: 0.8, ...opts };
    this.humor = 'normal'; this.gesto = null; this.gestoT = 0;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.rot = 0; this.vr = 0; this.ap = 0; this.vap = 0;
    this.mira = [0, 0]; this.miraA = [0, 0]; this.parp = 1; this.sigParp = 1.5; this.boca = 0; this.bocaA = 0;
    this.viento = 0; this.incl = [0, 0]; this.tiembla = 0; this.part = []; this.t = 0; this.manosea = 0;
    this.nudos = []; this._semilla = azar('cuerpo:' + g.codigo); this._pelar(); this.medir();
  }

  medir() {
    const b = this.cv.getBoundingClientRect(), d = b.width ? Math.min(3, globalThis.devicePixelRatio || 1) : 1;
    this.W = b.width || this.cv.width; this.H = b.height || this.cv.height; this.d = d;
    this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
    this._escala();
  }
  _escala() { this.R = Math.min(this.W / 3.5, this.H / 3.7) * this.o.tam; this.ox = this.W / 2; this.oy = this.H * this.o.base - this.R * this.g.cuerpo.ry; }
  poner(o) {
    const re = ('canas' in o && Math.abs(o.canas - this.o.canas) > 0.02) || ('mechon' in o && o.mechon !== this.o.mechon);
    Object.assign(this.o, o); if (re) this._pelar(); this._escala();
    while (this.nudos.length < this.o.nudos) this._nudo();
    if (this.nudos.length > this.o.nudos) this.nudos.length = this.o.nudos;
  }
  _nudo() {
    const lug = [[-0.72, 0.15], [0.7, 0.3], [-0.45, 0.68], [0.42, 0.72], [0.62, -0.35]];
    const p = lug.find((q) => !this.nudos.some((n) => n.u === q[0])) || lug[0];
    this.nudos.push({ u: p[0], v: p[1], vida: 1, s: this.nudos.length });
  }

  // ---- construcción del pelaje ----
  _pelar() {
    const g = this.g, r = azar('pelo:' + g.codigo), P = g.pelo, B = g.cuerpo, den = this.o.densidad;
    const partes = [];
    const parte = (x) => partes.push({ rot: 0, taper: 0, largo: P.largo, nivel: 0, ...x });
    const lado = (f) => { f(-1); f(1); };
    if (g.cola.id === 'pompon') parte({ cx: B.rx * 0.98, cy: B.ry * 0.42, rx: 0.2, ry: 0.2, n: 110, largo: 0.24, cola: 1 });
    if (g.cola.id === 'larga') for (let i = 0; i < 5; i++) parte({ cx: B.rx * 0.86 + i * 0.13, cy: B.ry * 0.6 - i * i * 0.05, rx: 0.13, ry: 0.13, n: 46, largo: 0.17, cola: 1 + i * 0.4, c2: i > 2 });
    const oy = -B.ry, ox = B.rx * (1 - B.taper);
    if (g.orejas.id === 'oso') lado((s) => parte({ cx: s * ox * 0.62, cy: oy * 0.84, rx: 0.22, ry: 0.22, n: 120, largo: 0.17, oreja: s, dentro: 1 }));
    if (g.orejas.id === 'gato') lado((s) => parte({ cx: s * ox * 0.56, cy: oy * 0.98, rx: 0.2, ry: 0.32, rot: s * 0.3, taper: 0.8, n: 140, largo: 0.14, oreja: s, dentro: 1 }));
    if (g.orejas.id === 'conejo') lado((s) => parte({ cx: s * ox * 0.34, cy: oy * 1.36, rx: 0.15, ry: 0.5, rot: s * 0.16, n: 170, largo: 0.14, oreja: s, dentro: 1 }));
    if (g.orejas.id === 'caidas') lado((s) => parte({ cx: s * ox * 0.94, cy: oy * 0.28, rx: 0.19, ry: 0.46, rot: -s * 0.22, n: 170, largo: 0.2, oreja: s, frente: 1, c2: g.patron.id !== 'liso' }));
    if (g.orejas.id === 'antenas') lado((s) => parte({ cx: s * ox * 0.42, cy: oy * 1.52, rx: 0.12, ry: 0.12, n: 60, largo: 0.16, oreja: s, antena: 1, c2: true }));
    parte({ cx: 0, cy: 0, rx: B.rx, ry: B.ry, taper: B.taper, n: 1150, cuerpo: 1 });
    if (g.patas) lado((s) => parte({ cx: s * B.rx * 0.4, cy: B.ry * 0.97, rx: 0.2, ry: 0.12, n: 80, largo: 0.12, pata: s, frente: 1, c2: g.patron.id === 'calcetin' }));

    const juegos = [rampa(g.color.tonos), rampa(g.color2.tonos), rampa(this.o.mechon || CANAS), rampa(CANAS)];
    this.juegos = juegos; this.partes = partes; this.grupos = [];
    const manchas = Array.from({ length: 5 }, () => [r() * 1.7 - 0.85, r() * 1.7 - 0.85, 0.2 + r() * 0.24]);
    const mecho = !!this.o.mechon;
    let total = 0;
    partes.forEach((p) => {
      const n = Math.round(p.n * den), hs = [];
      for (let i = 0; i < n; i++) {
        const rr = Math.sqrt((i + 0.5) / n), a = i * 2.39996 + r() * 0.5, u = rr * Math.cos(a), v = rr * Math.sin(a);
        const w = 1 + p.taper * v;
        let dx = u * 1.05 + (r() - 0.5) * P.caos, dy = v * 0.95 + P.caida * (0.25 + 0.4 * (1 - rr)) + (r() - 0.5) * P.caos;
        const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
        const L = p.largo * (0.5 + 0.5 * rr) * (0.7 + r() * 0.6);
        let luz = 0.52 - v * 0.34 - u * 0.16 + (r() - 0.5) * 0.42, set = 0;
        if (p.cuerpo) {
          const id = g.patron.id;
          if (id === 'panza' && (u / 0.6) ** 2 + ((v - 0.5) / 0.55) ** 2 < 1) set = 1;
          if (id === 'antifaz' && Math.abs(v + 0.12 + u * u * 0.12) < 0.24) set = 1;
          if (id === 'rayas' && Math.sin(v * 10 + Math.cos(u * 3) * 1.2) > 0.35) set = 1;
          if (id === 'manchas' && manchas.some((q) => Math.hypot(u - q[0], v - q[1]) < q[2])) set = 1;
          if (id === 'calcetin' && v > 0.55) set = 1;
          if (id === 'mitad' && u > 0) set = 1;
          if (mecho && v < -0.72 && Math.abs(u - 0.12) < 0.2) set = 2;
        } else if (p.c2 || (g.patron.id === 'mitad' && (p.cx > 0))) set = 1;
        if (set !== 2 && this.o.canas && r() < this.o.canas * (0.45 + (v < 0 ? 0.35 : 0.1))) set = 3;
        const tono = cl(Math.floor(luz * TONOS), 0, TONOS - 1);
        hs.push({ x: u * p.rx * w, y: v * p.ry, dx, dy, L: set === 2 ? L * 1.6 : L, lado: r() < 0.5 ? -1 : 1, set, tono,
          band: Math.min(9, Math.floor(((1 - v * 0.55 - rr * 0.45 + 0.2) / 1.75) * 10)), cara: p.cuerpo && Math.abs(u) < 0.62 && v > -0.5 && v < 0.42 });
      }
      p.h = hs; p.i0 = total; total += hs.length;
      const mapa = new Map();
      hs.forEach((h, i) => { const k = h.band * 100 + h.set * 10 + h.tono; (mapa.get(k) || mapa.set(k, []).get(k)).push(i); });
      p.gr = [...mapa.entries()].sort((a, b) => a[0] - b[0]).map(([k, is]) => ({ is, set: Math.floor(k / 10) % 10, tono: k % 10 }));
    });
    this.bx = new Float32Array(total); this.by = new Float32Array(total);
    this.vbx = new Float32Array(total); this.vby = new Float32Array(total);
  }

  // ---- interacción ----
  aLocal(px, py) { return [(px - this.ox) / this.R - this.x, (py - this.oy) / this.R - this.y]; }
  /** Peina o acaricia. Devuelve la zona tocada o null si el dedo no está sobre ella. */
  tocar(px, py, dx, dy, peine = false) {
    const [lx, ly] = this.aLocal(px, py), B = this.g.cuerpo, rad = peine ? 0.42 : 0.34;
    const dentro = (lx / (B.rx * 1.35)) ** 2 + (ly / (B.ry * 1.4)) ** 2 < 1;
    if (!dentro) return null;
    const k = peine ? 0.055 : 0.035;
    for (const p of this.partes) for (let i = 0; i < p.h.length; i++) {
      const h = p.h[i], q = p.i0 + i, ddx = p.cx + h.x - lx, ddy = p.cy + h.y - ly, d2 = ddx * ddx + ddy * ddy;
      if (d2 < rad * rad) { const f = 1 - Math.sqrt(d2) / rad; this.vbx[q] += dx * k * f; this.vby[q] += dy * k * f; }
    }
    this.vr += dx * 0.0016 * (ly < 0 ? 1 : -0.6); this.vap += Math.abs(dy) * 0.0008;
    this.manosea = 1;
    let zona = ly < -B.ry * 0.62 ? 'coronilla' : ly > B.ry * 0.25 && Math.abs(lx) < B.rx * 0.5 ? 'panza' : lx < -B.rx * 0.5 ? 'izquierda' : lx > B.rx * 0.5 ? 'derecha' : 'cara';
    const nudo = this.nudos.find((n) => Math.hypot(n.u * B.rx - lx, n.v * B.ry - ly) < 0.32);
    return { zona, nudo };
  }
  mirar(px, py) { const [x, y] = this.aLocal(px, py); const m = Math.max(1, Math.hypot(x, y) / 1.2); this.mira = [x / m, y / m]; this.miraFija = 1.6; }
  hacer(gesto, seg = 1.4) { this.gesto = gesto; this.gestoT = seg; }
  saltar(f = 1) { if (this.y > -0.02) { this.vy = -2.7 * f; this.vap = 1.2; } }
  soltar(tipo, n = 5) {
    for (let i = 0; i < n; i++) this.part.push({ tipo, x: this.x + (Math.random() - 0.5) * 1.1, y: this.y + (tipo === 'miga' ? 0.2 : -0.5), vx: (Math.random() - 0.5) * 0.7, vy: tipo === 'miga' ? -1 : -0.5 - Math.random() * 0.5, v: 1, g: tipo === 'miga' ? 3 : -0.05, r: Math.random() * TAU, s: 0.7 + Math.random() * 0.6 });
    if (this.part.length > 60) this.part.splice(0, this.part.length - 60);
  }

  // ---- animación ----
  paso(dt) {
    dt = Math.min(dt, 0.05); this.t += dt;
    const calma = quieto && quieto.matches, t = this.t, dor = this.humor === 'dormida';
    this.vy += 9 * dt; this.y += this.vy * dt;
    if (this.y > 0) { if (this.vy > 0.8) this.vap = -this.vy * 1.1; this.y = 0; this.vy = 0; }
    const tx = cl(this.incl[0], -1, 1) * 0.28 + (this.irA || 0);
    this.vx += (tx - this.x) * 12 * dt; this.vx *= Math.exp(-4 * dt); this.x += this.vx * dt;
    this.vap += -this.ap * 90 * dt; this.vap *= Math.exp(-7 * dt); this.ap += this.vap * dt; this.ap = cl(this.ap, -0.28, 0.28);
    this.vr += -this.rot * 60 * dt; this.vr *= Math.exp(-5 * dt); this.rot += this.vr * dt; this.rot = cl(this.rot, -0.4, 0.4);
    if (this.gestoT > 0 && (this.gestoT -= dt) <= 0) this.gesto = null;
    if (this.manosea > 0) this.manosea -= dt * 1.5;
    if (!dor && !calma) {
      this.sigParp -= dt;
      if (this.sigParp < 0) { this.sigParp = Math.random() < 0.15 ? 0.22 : 2 + Math.random() * 4; this.parpT = 0.16; }
      if ((this.miraFija = (this.miraFija || 0) - dt) < 0) { this.miraFija = 1 + Math.random() * 3; this.mira = Math.random() < 0.5 ? [0, 0] : [Math.random() * 1.4 - 0.7, Math.random() * 0.9 - 0.4]; }
    }
    if (this.parpT > 0) this.parpT -= dt;
    this.parp = this.parpT > 0 ? 0.08 : 1;
    for (const i of [0, 1]) this.miraA[i] = lerp(this.miraA[i], this.mira[i], 1 - Math.exp(-14 * dt));
    this.bocaA = lerp(this.bocaA, this.boca, 1 - Math.exp(-30 * dt));
    const P = this.g.pelo, brisa = (calma ? 0 : 0.35) + Math.abs(this.viento) * 2, wx = this.viento * 26 - this.vx * 9 + this.incl[0] * 3, wy = -this.vy * 5;
    const K = 34, D = Math.exp(-4.2 * dt);
    let q = 0;
    for (const p of this.partes) for (const h of p.h) {
      const osc = Math.sin(t * 1.7 + h.x * 3 + h.y * 2) * brisa;
      this.vbx[q] = (this.vbx[q] + (-this.bx[q] * K + wx + osc) * dt) * D;
      this.vby[q] = (this.vby[q] + (-this.by[q] * K + wy) * dt) * D;
      this.bx[q] = cl(this.bx[q] + this.vbx[q] * dt, -1.3, 1.3); this.by[q] = cl(this.by[q] + this.vby[q] * dt, -1.3, 1.3);
      q++;
    }
    for (const p of this.part) { p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.v -= dt * 0.65; }
    this.part = this.part.filter((p) => p.v > 0);
  }

  dibujar() {
    const c = this.cx, R = this.R, B = this.g.cuerpo, t = this.t, dor = this.humor === 'dormida';
    c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, this.W, this.H);
    const alto = cl(-this.y, 0, 1.4);
    c.save(); c.translate(this.ox + this.x * R, this.oy + B.ry * R * 1.08); c.scale(1, 0.16);
    const sg = c.createRadialGradient(0, 0, 0, 0, 0, R * B.rx * (1.15 - alto * 0.3));
    sg.addColorStop(0, `rgba(12,20,50,${0.36 - alto * 0.16})`); sg.addColorStop(1, 'rgba(12,20,50,0)');
    c.fillStyle = sg; c.beginPath(); c.arc(0, 0, R * 1.4, 0, TAU); c.fill(); c.restore();

    const resp = Math.sin(t * (dor ? 1.5 : 2.4)) * (dor ? 0.028 : 0.014), tem = this.tiembla ? Math.sin(t * 55) * 0.012 * this.tiembla : 0;
    const sy = 1 + resp + this.ap, sx = 1 - (resp + this.ap) * 0.7;
    c.save();
    c.translate(this.ox + (this.x + tem) * R, this.oy + this.y * R + B.ry * R);
    c.rotate(this.rot + (this.gesto === 'mareada' ? Math.sin(t * 7) * 0.09 : 0)); c.scale(R * sx, R * sy); c.translate(0, -B.ry);
    c.lineCap = 'round';
    for (const p of this.partes) if (!p.frente) this._parte(c, p, t);
    for (const p of this.partes) if (p.frente) this._parte(c, p, t);
    if (this.o.suciedad > 0.05) this._mugre(c);
    this._cara(c, t);
    for (const n of this.nudos) this._dibNudo(c, n);
    if (this.o.accesorio) accesorio(c, this.o.accesorio, this.g, t);
    c.restore();
    this._particulas(c, R);
  }

  _parte(c, p, t) {
    const g = this.g, P = g.pelo, dir = p.c2 || (g.patron.id === 'mitad' && p.cx > 0) ? 1 : 0;
    c.save(); c.translate(p.cx, p.cy);
    let rot = p.rot;
    if (p.oreja) rot += Math.sin(t * 1.3 + p.oreja) * 0.02 - this.vx * 0.12 + (this.humor === 'triste' || this.humor === 'enferma' ? p.oreja * 0.28 : 0) + (this.gesto === 'susto' ? -p.oreja * 0.16 : 0);
    if (p.cola) { const m = Math.sin(t * (this.humor === 'contenta' || this.manosea > 0 ? 9 : 2.2) - p.cola) * 0.05 * p.cola; c.translate(0, m); }
    if (p.pata) c.translate(0, -Math.max(0, -this.y) * 0.1);
    if (p.antena) {
      c.strokeStyle = this.juegos[0][0]; c.lineWidth = 0.05; c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(-p.oreja * 0.04, 0.4, -p.cx * 0.3, -p.cy - g.cuerpo.ry * 0.85); c.stroke();
    }
    c.rotate(rot);
    // base para que no se vea hueco entre hebras
    const rp = this.juegos[dir];
    const gr = c.createRadialGradient(-p.rx * 0.3, -p.ry * 0.4, 0, 0, 0, Math.max(p.rx, p.ry) * 1.1);
    gr.addColorStop(0, rp[3]); gr.addColorStop(1, rp[1]);
    c.fillStyle = gr; c.beginPath();
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU, v = Math.sin(a); c.lineTo(Math.cos(a) * p.rx * (1 + p.taper * v) * 0.97, v * p.ry * 0.97); }
    c.fill();
    const pone = this.g.patron.id === 'puntas', sucio = this.o.suciedad * 0.5, rz = P.rizo;
    c.lineWidth = (p.cuerpo ? 0.036 : 0.03) * (this.o.densidad < 0.7 ? 1.35 : Math.min(1, 1.12 / Math.sqrt(this.o.densidad)));
    for (const G of p.gr) {
      c.strokeStyle = this.juegos[G.set][G.tono]; c.beginPath();
      const puntas = pone && G.set === 0 ? [] : null;
      for (const i of G.is) {
        const h = p.h[i], q = p.i0 + i, L = h.cara ? h.L * 0.72 : h.L;
        let ex = h.dx + this.bx[q] * 1.5, ey = h.dy + this.by[q] * 1.5;
        if (sucio) { ex += h.lado * sucio * 0.7; ey += Math.sin(i) * sucio * 0.7; }
        const m = Math.hypot(ex, ey) || 1; ex = (ex / m) * L; ey = (ey / m) * L;
        const px = -ey * h.lado, py = ex * h.lado, mx = h.x + h.dx * L * 0.5 + px * (0.12 + rz * 0.55), my = h.y + h.dy * L * 0.5 + py * (0.12 + rz * 0.55);
        const fx = h.x + ex * (1 - rz * 0.25) - px * rz * 0.5, fy = h.y + ey * (1 - rz * 0.25) - py * rz * 0.5;
        c.moveTo(h.x, h.y); c.quadraticCurveTo(mx, my, fx, fy);
        if (puntas) puntas.push(mx * 0.45 + fx * 0.55, my * 0.45 + fy * 0.55, fx, fy);
      }
      c.stroke();
      if (puntas) { c.strokeStyle = this.juegos[1][G.tono]; c.beginPath(); for (let i = 0; i < puntas.length; i += 4) { c.moveTo(puntas[i], puntas[i + 1]); c.lineTo(puntas[i + 2], puntas[i + 3]); } c.stroke(); }
    }
    if (p.dentro) { c.fillStyle = 'rgba(255,150,165,.5)'; c.beginPath(); c.ellipse(0, p.ry * 0.1, p.rx * 0.42, p.ry * 0.5, 0, 0, TAU); c.fill(); }
    c.restore();
  }

  _mugre(c) {
    const r = azar('m' + this.g.codigo), n = Math.round(this.o.suciedad * 26), B = this.g.cuerpo;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 0.95, x = Math.cos(a) * d * B.rx, y = Math.sin(a) * d * B.ry, s = 0.012 + r() * 0.02;
      c.fillStyle = i % 3 ? 'rgba(74,62,54,.55)' : 'rgba(235,235,240,.8)'; c.beginPath(); c.ellipse(x, y, s * 1.8, s, a, 0, TAU); c.fill();
    }
  }
  _dibNudo(c, n) {
    const x = n.u * this.g.cuerpo.rx, y = n.v * this.g.cuerpo.ry, s = 0.1 + 0.1 * n.vida, r = azar('n' + n.s), oscuro = this.juegos[0][0];
    c.save(); c.translate(x, y); c.rotate(n.s * 1.3); c.fillStyle = 'rgba(16,14,34,.28)'; c.beginPath(); c.ellipse(0, 0.02, s * 1.05, s * 0.95, 0, 0, TAU); c.fill();
    for (let i = 0; i < 9; i++) { // madeja: óvalos cruzados con cabos sueltos
      const a = r() * TAU, w = s * (0.65 + r() * 0.45), q = s * (0.22 + r() * 0.4), ini = r() * TAU;
      for (const [an, col] of [[0.046, 'rgba(16,14,34,.6)'], [0.026, i % 3 ? this.juegos[0][3] : oscuro]]) { c.strokeStyle = col; c.lineWidth = an; c.beginPath(); c.ellipse((r() - 0.5) * 0.02, 0, w, q, a, ini, ini + 5); c.stroke(); }
    }
    c.restore();
  }

  _cara(c, t) {
    const g = this.g, O = g.ojos, ge = this.gesto, hu = this.humor, B = g.cuerpo;
    const y0 = -0.1 * B.ry, mx = this.miraA[0], my = this.miraA[1], fx = mx * 0.05, fy = my * 0.04;
    c.save(); c.translate(fx, fy);
    if (g.chapitas || ge === 'amor' || this.manosea > 0.2) {
      c.fillStyle = `rgba(255,96,128,${ge === 'amor' ? 0.5 : 0.32})`;
      for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 0.56 * B.rx, y0 + 0.24, 0.12, 0.075, 0, 0, TAU); c.fill(); }
    }
    const n = O.n || 2, pos = n === 1 ? [0] : n === 3 ? [-1, 0, 1] : [-1, 1];
    const cerr = hu === 'dormida', arco = ge === 'feliz' || (this.manosea > 0.35 && !ge && hu !== 'enferma'), tinta = '#1b1c30';
    for (const s of pos) {
      const r = O.r * (O.dispar && s > 0 ? 0.68 : 1), x = s * O.sep * (n === 3 ? 1.05 : 1), y = y0 - (n === 3 && s === 0 ? 0.13 : 0);
      c.save(); c.translate(x, y); c.lineWidth = 0.05;
      if (cerr || arco || ge === 'mareada' || ge === 'amor') {
        // almohadilla clara para que se lea sobre cualquier pelaje
        c.fillStyle = 'rgba(255,255,255,.88)'; c.beginPath(); c.ellipse(0, 0, r * 1.12, r * 0.98, 0, 0, TAU); c.fill();
        c.strokeStyle = tinta; c.beginPath();
        if (ge === 'mareada') { for (let i = 0; i < 26; i++) { const a = i * 0.5 + t * 6; c.lineTo(Math.cos(a) * r * i / 30, Math.sin(a) * r * i / 30); } c.lineWidth = 0.032; c.stroke(); }
        else if (ge === 'amor') { corazon(c, 0, 0.01, r * 0.8 * (1 + Math.sin(t * 9) * 0.08), '#e0314f'); }
        else { c.lineWidth = Math.max(0.045, r * 0.28); if (cerr) c.arc(0, -r * 0.42, r * 0.72, 0.18 * Math.PI, 0.82 * Math.PI); else c.arc(0, r * 0.45, r * 0.72, 1.18 * Math.PI, 1.82 * Math.PI); c.stroke(); }
        c.restore(); continue;
      }
      const gr = ge === 'susto' || ge === 'sorpresa' ? 1.18 : 1, ab = this.parp;
      let tapa = O.parpado || 0; if (hu === 'cansada') tapa = Math.max(tapa, 0.5); if (hu === 'enferma') tapa = Math.max(tapa, 0.42);
      c.scale(gr, gr * Math.max(0.08, ab));
      c.fillStyle = O.boton ? g.iris.c : '#fff'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.lineWidth = 0.022; c.strokeStyle = 'rgba(27,28,48,.75)'; c.stroke();
      if (O.boton) {
        c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.arc(0, 0, r * 0.76, 0, TAU); c.stroke();
        c.fillStyle = tinta; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(a * r * 0.24, b * r * 0.24, r * 0.12, 0, TAU); c.fill(); }
      } else {
        c.save(); c.beginPath(); c.arc(0, 0, r * 0.985, 0, TAU); c.clip();
        const ir = r * O.iris * (ge === 'susto' ? 0.6 : 1), lx = mx * r * 0.34, ly = my * r * 0.34;
        c.fillStyle = g.iris.c; c.beginPath(); c.arc(lx, ly, ir, 0, TAU); c.fill();
        c.fillStyle = '#0d0e1c'; c.beginPath();
        if (O.rendija) c.ellipse(lx, ly, ir * (this.oscuro ? 0.5 : 0.2), ir * 0.84, 0, 0, TAU); else c.arc(lx, ly, ir * (ge === 'susto' ? 0.45 : this.oscuro ? 0.76 : 0.6), 0, TAU);
        c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(lx - ir * 0.34, ly - ir * 0.38, ir * 0.25, 0, TAU); c.arc(lx + ir * 0.34, ly + ir * 0.34, ir * 0.11, 0, TAU); c.fill();
        const en = ge === 'enojo';
        if (tapa || en || hu === 'triste') {
          c.fillStyle = this.juegos[g.patron.id === 'antifaz' ? 1 : 0][2]; c.beginPath();
          const k = en ? 0.34 : hu === 'triste' ? 0.24 : tapa, in_ = en ? 0.55 * -Math.sign(s || 1) : hu === 'triste' ? 0.5 * Math.sign(s || 1) : 0;
          c.moveTo(-r * 1.2, -r * 1.3); c.lineTo(r * 1.2, -r * 1.3); c.lineTo(r * 1.2, r * (-1 + 2 * k + in_ * 0.8)); c.lineTo(-r * 1.2, r * (-1 + 2 * k - in_ * 0.8)); c.fill();
        }
        c.restore();
      }
      if (g.pestanas) { c.strokeStyle = tinta; c.lineWidth = 0.026; c.beginPath(); for (const a of [-2.35, -2, -1.14, -0.79]) if (Math.sign(Math.cos(a)) === Math.sign(s || Math.cos(a))) { c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4); } c.stroke(); }
      c.restore();
    }
    // nariz y boca
    const by = y0 + Math.max(0.27, O.r + 0.11);
    if (g.nariz) { c.fillStyle = '#e8607c'; c.strokeStyle = 'rgba(27,28,48,.55)'; c.lineWidth = 0.014; c.beginPath(); c.ellipse(0, by - 0.05, 0.05, 0.035, 0, 0, TAU); c.fill(); c.stroke(); }
    c.translate(0, by + 0.04); c.strokeStyle = tinta; c.lineWidth = 0.034; c.lineJoin = 'round';
    const ab = Math.max(this.bocaA, ge === 'risa' ? 0.7 + Math.sin(t * 22) * 0.3 : ge === 'susto' ? 0.55 : ge === 'come' ? 0.35 + Math.sin(t * 17) * 0.35 : 0);
    if (ab > 0.06) {
      const w = ge === 'susto' ? 0.07 : 0.115, h = 0.03 + ab * 0.12;
      c.fillStyle = '#5b1628'; c.beginPath(); c.ellipse(0, h * 0.5, w, h, 0, 0, TAU); c.fill(); c.stroke();
      c.save(); c.clip(); c.fillStyle = '#f0788f'; c.beginPath(); c.ellipse(0, h * 1.25, w * 0.8, h * 0.6, 0, 0, TAU); c.fill(); c.restore();
      if (g.boca.id === 'colmillo' || g.boca.id === 'dientitos') diente(c, g.boca.id, -h * 0.42);
    } else {
      const mal = hu === 'triste' || hu === 'enferma' || ge === 'enojo'; c.beginPath();
      if (mal) c.arc(0, 0.09, 0.09, 1.2 * Math.PI, 1.8 * Math.PI);
      else if (g.boca.id === 'gatito') { c.moveTo(-0.12, 0); c.quadraticCurveTo(-0.06, 0.08, 0, 0); c.quadraticCurveTo(0.06, 0.08, 0.12, 0); }
      else if (g.boca.id === 'piquito') { c.ellipse(0, 0.02, 0.035, 0.045, 0, 0, TAU); }
      else c.arc(0, -0.05, 0.11, 0.18 * Math.PI, 0.82 * Math.PI);
      c.stroke();
      if (!mal && (g.boca.id === 'colmillo' || g.boca.id === 'dientitos')) diente(c, g.boca.id, 0.045);
    }
    c.restore();
  }

  _particulas(c, R) {
    for (const p of this.part) {
      c.save(); c.globalAlpha = cl(p.v * 1.6, 0, 1); c.translate(this.ox + p.x * R, this.oy + p.y * R); c.scale(R, R);
      if (p.tipo === 'corazon') corazon(c, 0, 0, 0.1 * p.s, '#e0314f');
      else if (p.tipo === 'miga') { c.fillStyle = p.r > 3 ? '#d9a05b' : '#b97a35'; c.beginPath(); c.arc(0, 0, 0.028 * p.s, 0, TAU); c.fill(); }
      else if (p.tipo === 'pelo') { c.rotate(p.r + p.v * 3); c.strokeStyle = this.juegos[0][3]; c.lineWidth = 0.022; c.beginPath(); c.arc(0, 0, 0.07, 0, 2.4); c.stroke(); }
      else if (p.tipo === 'gota') { c.fillStyle = '#6db6ee'; c.beginPath(); c.moveTo(0, -0.08); c.quadraticCurveTo(0.07, 0.03, 0, 0.05); c.quadraticCurveTo(-0.07, 0.03, 0, -0.08); c.fill(); }
      else { c.fillStyle = '#fff'; c.strokeStyle = '#1b2a5a'; c.lineWidth = 0.03; c.font = `${p.tipo === 'z' ? 0.24 * p.s : 0.26}px Caprasimo, serif`; c.lineJoin = 'round'; const g = p.tipo === 'z' ? 'z' : p.tipo === 'nota' ? '♪' : p.tipo; c.strokeText(g, 0, 0); c.fillText(g, 0, 0); }
      c.restore();
    }
  }

  // ---- ciclo ----
  arrancar(cb) {
    let ant = 0, acum = 0;
    const f = (ms) => {
      this._raf = requestAnimationFrame(f);
      const dt = Math.min(0.1, (ms - ant) / 1000); ant = ms; acum += dt;
      if (document.hidden || this.oculta) return;
      const activa = this.manosea > 0 || this.y < 0 || this.gesto || this.part.length || Math.abs(this.vr) > 0.05;
      if (acum < (activa ? 1 / 62 : 1 / 31)) return; // en reposo va a 30 cuadros para cuidar la batería
      this.paso(acum); if (cb) cb(acum); this.dibujar(); acum = 0;
    };
    this._raf = requestAnimationFrame(f); return this;
  }
  parar() { cancelAnimationFrame(this._raf); }
}

function corazon(c, x, y, s, col) {
  c.fillStyle = col; c.beginPath(); c.moveTo(x, y + s * 0.8);
  c.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.2, x, y - s * 0.4);
  c.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.5, y - s * 0.2, x, y + s * 0.8); c.fill();
}
function diente(c, id, y) {
  c.save(); c.fillStyle = '#fff'; c.lineWidth = 0.014; c.beginPath();
  if (id === 'colmillo') { c.moveTo(0.03, y); c.lineTo(0.085, y - 0.005); c.lineTo(0.06, y + 0.07); c.closePath(); }
  else { c.rect(-0.045, y, 0.043, 0.055); c.rect(0.002, y, 0.043, 0.055); }
  c.fill(); c.stroke(); c.restore();
}

export const ACCESORIOS = [
  { id: 'mono', nombre: 'Moño', precio: 12 }, { id: 'bufanda', nombre: 'Bufanda', precio: 18 },
  { id: 'gorro', nombre: 'Gorro tejido', precio: 25 }, { id: 'flor', nombre: 'Flor', precio: 15 },
  { id: 'lentes', nombre: 'Lentes', precio: 30 }, { id: 'paliacate', nombre: 'Paliacate', precio: 22 },
  { id: 'audifonos', nombre: 'Audífonos', precio: 45 }, { id: 'corona', nombre: 'Corona de papel', precio: 60 },
];
function accesorio(c, id, g, t) {
  const B = g.cuerpo, top = -B.ry - 0.04, an = B.rx * (1 - B.taper);
  c.save(); c.lineJoin = 'round'; c.lineWidth = 0.03; c.strokeStyle = 'rgba(20,24,50,.55)';
  const fs = (col) => { c.fillStyle = col; c.fill(); c.stroke(); };
  if (id === 'mono' || id === 'flor') {
    c.translate(an * 0.5, top * 0.84); c.rotate(0.35);
    if (id === 'mono') { for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * 0.2, -0.26, s * 0.34, -0.12); c.quadraticCurveTo(s * 0.38, 0.1, s * 0.3, 0.17); c.quadraticCurveTo(s * 0.14, 0.14, 0, 0); fs('#d8322b'); } c.beginPath(); c.arc(0, 0.01, 0.075, 0, TAU); fs('#b01f1f'); }
    else { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c.beginPath(); c.ellipse(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.11, 0.075, a, 0, TAU); fs('#fff'); } c.beginPath(); c.arc(0, 0, 0.08, 0, TAU); fs('#f5b52e'); }
  } else if (id === 'gorro') {
    c.beginPath(); c.moveTo(-an * 0.74, top * 0.66); c.bezierCurveTo(-an * 0.76, top * 1.5, an * 0.76, top * 1.5, an * 0.74, top * 0.66); c.quadraticCurveTo(0, top * 0.84, -an * 0.74, top * 0.66); fs('#2f6fb3');
    c.save(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(i * an * 0.24, top * 0.82); c.lineTo(i * an * 0.18, top * 1.16); } c.stroke(); c.restore();
    c.lineWidth = 0.17; c.strokeStyle = '#f2f5fa'; c.beginPath(); c.moveTo(-an * 0.76, top * 0.68); c.quadraticCurveTo(0, top * 0.86, an * 0.76, top * 0.68); c.stroke();
    c.fillStyle = '#f2f5fa'; c.beginPath(); c.arc(0, top * 1.32, 0.13, 0, TAU); c.fill();
  } else if (id === 'bufanda') {
    const y = B.ry * 0.5, w = B.rx * (1 + B.taper * 0.5) * 0.98; c.lineCap = 'round';
    c.strokeStyle = 'rgba(20,24,50,.4)'; c.lineWidth = 0.26; c.beginPath(); c.moveTo(-w, y - 0.06); c.quadraticCurveTo(0, y + 0.3, w, y - 0.06); c.stroke();
    c.strokeStyle = '#d8322b'; c.lineWidth = 0.21; c.stroke();
    c.save(); c.translate(w * 0.42, y + 0.14); c.rotate(Math.sin(t * 1.6) * 0.05 - 0.1); c.beginPath(); c.rect(-0.1, 0, 0.21, 0.44); c.lineWidth = 0.025; c.strokeStyle = 'rgba(20,24,50,.4)'; fs('#d8322b'); c.fillStyle = '#ffd98a'; c.fillRect(-0.1, 0.24, 0.21, 0.05); c.fillRect(-0.1, 0.33, 0.21, 0.05); c.restore();
  } else if (id === 'lentes') {
    const O = g.ojos, r = Math.max(0.2, O.r * 1.25), s = Math.max(O.sep || 0.25, r * 1.02), y = -0.1 * B.ry; c.lineWidth = 0.045; c.strokeStyle = '#1b1c30';
    c.fillStyle = 'rgba(160,210,255,.16)'; for (const k of [-1, 1]) { c.beginPath(); c.arc(k * s, y, r, 0, TAU); c.fill(); c.stroke(); }
    c.beginPath(); c.moveTo(-s + r, y); c.quadraticCurveTo(0, y - 0.05, s - r, y); c.stroke();
  } else if (id === 'paliacate') {
    const y = B.ry * 0.42; c.beginPath(); c.moveTo(-B.rx * 0.93, y - 0.05); c.quadraticCurveTo(0, y + 0.18, B.rx * 0.93, y - 0.05); c.quadraticCurveTo(B.rx * 0.3, y + 0.42, 0, y + 0.62); c.quadraticCurveTo(-B.rx * 0.3, y + 0.42, -B.rx * 0.93, y - 0.05); fs('#c5282d');
    c.fillStyle = '#fff'; for (const [x, d] of [[-0.36, 0.2], [0, 0.22], [0.36, 0.2], [-0.17, 0.32], [0.17, 0.32], [0, 0.44]]) { c.beginPath(); c.arc(x, y + d, 0.03, 0, TAU); c.fill(); }
  } else if (id === 'audifonos') {
    c.strokeStyle = '#20242f'; c.lineWidth = 0.09; c.beginPath(); c.moveTo(-B.rx * 1.02, -0.08); c.bezierCurveTo(-B.rx * 1.05, top * 1.42, B.rx * 1.05, top * 1.42, B.rx * 1.02, -0.08); c.stroke();
    c.lineWidth = 0.03; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * B.rx * 1.03, 0, 0.13, 0.23, 0, 0, TAU); fs('#f2a32c'); }
  } else if (id === 'corona') {
    const w = an * 0.56, y = top * 0.9; c.beginPath(); c.moveTo(-w, y); c.lineTo(-w * 1.12, y - 0.36); c.lineTo(-w * 0.5, y - 0.16); c.lineTo(0, y - 0.44); c.lineTo(w * 0.5, y - 0.16); c.lineTo(w * 1.12, y - 0.36); c.lineTo(w, y); c.quadraticCurveTo(0, y - 0.1, -w, y); fs('#f7c948');
  }
  c.restore();
}

/** Retrato fijo en un canvas (para tarjetas, listas y el costurero). */
export function retrato(canvas, g, opts = {}) {
  const k = new Criatura(canvas, g, { densidad: 0.8, base: 0.84, ...opts });
  for (let i = 0; i < 12; i++) k.paso(0.04);
  k.parp = 1; k.miraA = [0.12, 0.05]; k.humor = opts.humor || 'normal'; if (opts.nudos) k.poner({ nudos: opts.nudos });
  k.dibujar(); return k;
}
