// Dibujo de la pelusa: pelaje simulado hebra por hebra en canvas 2D.
import { azar } from './genes.js';
import { ropaDe, vestir } from './ropa.js';
export { ACCESORIOS } from './ropa.js';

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
const IRISADO = [['#a3122f', '#ee4a5a', '#ff9a9a'], ['#b5500c', '#fb8f35', '#ffc88a'], ['#a67c06', '#fbd23f', '#fff0a0'], ['#2b7d3c', '#6cc85f', '#bdf0a8'], ['#1b5da8', '#4aa3ee', '#abdafd'], ['#5a2ca0', '#a06be6', '#d9bdfb']];
const NEGRO = ['#0c0d16', '#23242f', '#4b4d5c'];
const CAMPO = 9; // rejilla del peinado
const claro = (h) => { const [a, b, c] = hex(h); return (a * 0.3 + b * 0.59 + c * 0.11) / 255; };
const CANAS = ['#8f94a0', '#d5d8df', '#ffffff'];
const quieto = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');

export class Criatura {
  /** opts: densidad, mechon (tonos), tam, canas, accesorio, margen */
  constructor(canvas, g, opts = {}) {
    this.cv = canvas; this.cx = canvas.getContext('2d'); this.g = g;
    this.o = { densidad: 1, tam: 1, canas: 0, accesorio: null, mechon: null, nudos: 0, ropa: null, peinado: null, suciedad: 0, base: 0.8, ...opts };
    this.humor = 'normal'; this.gesto = null; this.gestoT = 0;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.rot = 0; this.vr = 0; this.ap = 0; this.vap = 0;
    this.mira = [0, 0]; this.miraA = [0, 0]; this.parp = 1; this.sigParp = 1.5; this.boca = 0; this.bocaA = 0;
    this.viento = 0; this.incl = [0, 0]; this.tiembla = 0; this.part = []; this.t = 0; this.manosea = 0;
    this.nudos = []; this.espuma = []; this.brazo = { '-1': 0.35, 1: 0.35 }; this.campo = new Float32Array(CAMPO * CAMPO * 2); this.flota = (g.extra || []).includes('flota');
    if (this.o.peinado) this.campo.set(this.o.peinado.slice(0, this.campo.length).map((x) => x / 100)); if (this.o.accesorio) this.o.ropa = ropaDe(this.o.accesorio); this.o.ropa = ropaDe(this.o.ropa); this._pelar(); this.medir();
  }

  medir() {
    const b = this.cv.getBoundingClientRect(), d = b.width ? Math.min(3, globalThis.devicePixelRatio || 1) : 1;
    this.W = b.width || this.cv.width; this.H = b.height || this.cv.height; this.d = d;
    this.cv.width = Math.round(this.W * d); this.cv.height = Math.round(this.H * d);
    this._escala();
  }
  _escala() { this.R = Math.min(this.W / 3.5, this.H / 3.7) * this.o.tam; this.ox = this.W / 2; this.oy = this.H * this.o.base - this.R * this.g.cuerpo.ry; }
  peinado() { return [...this.campo].map((x) => Math.round(x * 100)); }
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
  /** Qué estambre lleva cada punto del cuerpo (u, v en el disco unitario). */
  _estambre(u, v, manchas, rnd = 0.5) {
    const g = this.g, id = g.patron.id, O = g.ojos, rx = g.cuerpo.rx, d2 = (a, b, c, d) => ((u - a) / c) ** 2 + ((v - b) / d) ** 2;
    const ojo = (k) => Math.min(...(O.n === 1 ? [0] : [-1, 1]).map((q) => d2((q * O.sep) / rx, -0.1, O.r * k, O.r * k * 1.1)));
    if (id === 'panza') return d2(0, 0.5, 0.6, 0.55) < 1 ? 1 : 0;
    if (id === 'antifaz') return Math.abs(v + 0.12 + u * u * 0.12) < 0.24 ? 1 : 0;
    if (id === 'rayas') return Math.sin(v * 10 + Math.cos(u * 3) * 1.2) > 0.35 ? 1 : 0;
    if (id === 'manchas' || id === 'motas') return manchas.some((q) => Math.hypot(u - q[0], v - q[1]) < q[2]) ? 1 : 0;
    if (id === 'calcetin') return v > 0.55 ? 1 : 0;
    if (id === 'mitad') return u > 0 ? 1 : 0;
    if (id === 'ojeras') return ojo(1.9) < 1 ? 1 : 0;
    if (id === 'cara') return (g.raza?.cara2 ? Math.min(d2(-0.27, -0.12, 0.36, 0.4), d2(0.27, -0.12, 0.36, 0.4), d2(0, 0.42, 0.66, 0.6)) : d2(0, 0.02, 0.62, 0.55)) < 1 ? 1 : 0;
    if (id === 'corazon') { const x = u / 0.3, y = -(v - 0.5) / 0.3; return (x * x + y * y - 1) ** 3 - x * x * y ** 3 < 0 ? 1 : 0; }
    if (id === 'degradado') return v + (rnd - 0.5) * 0.7 > 0.12 ? 1 : 0;
    if (id === 'arcoiris') return 4 + cl(Math.floor(((Math.hypot(u, v - 1.2) - 0.25) / 1.95) * 6), 0, 5);
    if (id === 'calavera') { const e = ojo(1); if (e < 2.9) return 10; if (e < 5.2) return 4 + Math.floor(((Math.atan2(v + 0.1, Math.abs(u) - O.sep / rx) / TAU + 1) * 10) % 6); return Math.hypot(u * 1.5, v - 0.16) < 0.09 ? 10 : 0; }
    return 0;
  }
  _pelar() {
    const g = this.g, r = azar('pelo:' + g.codigo), P = g.pelo, B = g.cuerpo, den = this.o.densidad, X = g.extra || [];
    const partes = [];
    const parte = (x) => partes.push({ rot: 0, taper: 0, largo: P.largo, nivel: 0, ...x });
    const lado = (f) => { f(-1); f(1); };
    if (g.cola.id === 'pompon') parte({ cx: B.rx * 0.98, cy: B.ry * 0.42, rx: 0.2, ry: 0.2, n: 110, largo: 0.24, cola: 1 });
    if (g.cola.id === 'larga') for (let i = 0; i < 5; i++) parte({ cx: B.rx * 0.86 + i * 0.13, cy: B.ry * 0.6 - i * i * 0.05, rx: 0.13, ry: 0.13, n: 46, largo: 0.17, cola: 1 + i * 0.4, c2: i > 2 });
    const oy = -B.ry, ox = B.rx * (1 - B.taper);
    const E = g.codigo.length > 9 ? Math.max(0, P.largo - 0.16) : 0; // con pelo largo, las orejas salen más para que se vean
    if (g.orejas.id === 'oso') lado((s) => parte({ cx: s * (ox * 0.62 + E * 0.7), cy: oy * 0.84 - E * 0.9, rx: 0.22 + E * 0.3, ry: 0.22 + E * 0.3, n: 120, largo: 0.17, oreja: s, dentro: 1, c2: !!g.raza?.orejas2 }));
    if (g.orejas.id === 'gato') lado((s) => parte({ cx: s * (ox * 0.56 + E * 0.5), cy: oy * 0.98 - E * 1.1, rx: 0.2 + E * 0.35, ry: 0.32 + E * 0.5, rot: s * 0.3, taper: 0.8, n: 140, largo: 0.14, oreja: s, dentro: 1 }));
    if (g.orejas.id === 'conejo') lado((s) => parte({ cx: s * ox * 0.34, cy: oy * 1.36, rx: 0.15, ry: 0.5, rot: s * 0.16, n: 170, largo: 0.14, oreja: s, dentro: 1 }));
    if (g.orejas.id === 'caidas') lado((s) => parte({ cx: s * ox * 0.94, cy: oy * 0.28, rx: 0.19, ry: 0.46, rot: -s * 0.22, n: 170, largo: 0.2, oreja: s, frente: 1, c2: g.patron.id !== 'liso' }));
    if (g.orejas.id === 'antenas') lado((s) => parte({ cx: s * ox * 0.42, cy: oy * 1.52, rx: 0.12, ry: 0.12, n: 60, largo: 0.16, oreja: s, antena: 1, c2: true }));
    if (g.orejas.id === 'penachos') lado((s) => parte({ cx: s * ox * 0.6, cy: oy * 0.92, rx: 0.1, ry: 0.22, rot: s * 0.45, n: 70, largo: 0.3, oreja: s }));
    if (g.orejas.id === 'branquias') lado((s) => [0.75, 1.3, 1.85].forEach((a, i) => parte({ cx: s * (B.rx * 0.86 + Math.sin(a) * 0.24), cy: -0.28 - Math.cos(a) * 0.34, rx: 0.07, ry: 0.26, rot: s * a, n: 64, largo: 0.17, oreja: s, c2: true })));
    if (g.cola.id === 'zorra') [[0.9, 0.62, 0.17], [1.1, 0.42, 0.22], [1.24, 0.14, 0.24], [1.28, -0.14, 0.17]].forEach(([x, y, q], i) => parte({ cx: B.rx * x, cy: B.ry * y, rx: q, ry: q, n: 90, largo: 0.24, cola: 0.7 + i * 0.4, c2: i === 3, irisado: X.includes('crin') }));
    if (X.includes('melena')) parte({ cx: 0, cy: -B.ry * 0.14, rx: B.rx * 1.06, ry: B.ry * 1.02, n: 620, largo: 0.5, c2: true });
    if (X.includes('alas') && g.boca.id === 'pico') lado((s) => parte({ cx: s * B.rx * 0.98, cy: 0.12, rx: 0.2, ry: 0.5, rot: s * 0.2, n: 170, largo: 0.24, ala: s }));
    parte({ cx: 0, cy: 0, rx: B.rx, ry: B.ry, taper: B.taper, n: 1150, cuerpo: 1 });
    if (B.id === 'nube') [[-0.72, 0.1, 0.42], [0.74, 0.12, 0.4], [-0.34, -0.42, 0.46], [0.36, -0.4, 0.42]].forEach(([x, y, q]) => parte({ cx: x, cy: y, rx: q, ry: q * 0.9, n: 260, largo: P.largo * 0.8, lobulo: 1 }));
    if (g.orejas.id === 'rana') lado((s) => parte({ cx: s * 0.42, cy: oy * 0.94, rx: 0.25, ry: 0.24, n: 170, largo: 0.12, frente: 1 }));
    if (X.includes('hongo')) parte({ cx: 0, cy: oy * 0.82, rx: B.rx * 1.12, ry: 0.42, taper: 0.35, n: 560, largo: 0.13, frente: 1, c2: true });
    lado((s) => parte({ cx: s * B.rx * (1 + B.taper * 0.2) * 0.88, cy: B.ry * 0.3, rx: 0.115, ry: 0.23, n: 70, largo: 0.11, brazo: s, frente: 1, c2: g.patron.id === 'calcetin' || g.patron.id === 'ojeras' }));
    if (g.patas) lado((s) => parte({ cx: s * B.rx * 0.4, cy: B.ry * 0.97, rx: 0.2, ry: 0.12, n: 80, largo: 0.12, pata: s, frente: 1, c2: g.patron.id === 'calcetin' }));

    const juegos = [rampa(g.color.tonos), rampa(g.color2.tonos), rampa(this.o.mechon || CANAS), rampa(CANAS), ...IRISADO.map(rampa), rampa(NEGRO)];
    this.juegos = juegos; this.partes = partes; this.grupos = [];
    const manchas = g.patron.id === 'motas' ? Array.from({ length: 13 }, () => [r() * 1.8 - 0.9, r() * 1.8 - 0.9, 0.08 + r() * 0.08]) : Array.from({ length: 5 }, () => [r() * 1.7 - 0.85, r() * 1.7 - 0.85, 0.2 + r() * 0.24]);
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
          set = this._estambre(u, v, manchas, r());
          if (X.includes('crin') && v < -0.55 && Math.abs(u) < 0.26) set = 4 + cl(Math.floor((u + 0.26) / 0.52 * 6), 0, 5);
          if (mecho && v < -0.72 && Math.abs(u - 0.12) < 0.2) set = 2;
        } else if (g.patron.id === 'arcoiris' || p.irisado) set = 4 + (i % 6);
        else if (p.lobulo) set = g.patron.id === 'degradado' && v + r() * 0.5 > 0.5 ? 1 : 0;
        else if (p.c2 || (g.patron.id === 'mitad' && (p.cx > 0))) set = 1;
        if (set !== 2 && this.o.canas && r() < this.o.canas * (0.45 + (v < 0 ? 0.35 : 0.1))) set = 3;
        const tono = cl(Math.floor(luz * TONOS), 0, TONOS - 1);
        hs.push({ x: u * p.rx * w, y: v * p.ry, dx, dy, L: set === 2 || (p.cuerpo && set > 3 && X.includes('crin')) ? L * 1.6 : L, lado: r() < 0.5 ? -1 : 1, set, tono,
          band: Math.min(9, Math.floor(((1 - v * 0.55 - rr * 0.45 + 0.2) / 1.75) * 10)), celda: p.cuerpo ? (cl(Math.floor((v + 1) / 2 * CAMPO), 0, CAMPO - 1) * CAMPO + cl(Math.floor((u + 1) / 2 * CAMPO), 0, CAMPO - 1)) * 2 : -1, cara: p.cuerpo && Math.abs(u) < 0.62 && v > -0.5 && v < 0.42 });
      }
      p.h = hs; p.i0 = total; total += hs.length;
      const mapa = new Map();
      hs.forEach((h, i) => { const k = h.band * 10000 + h.set * 100 + h.tono; (mapa.get(k) || mapa.set(k, []).get(k)).push(i); });
      p.gr = [...mapa.entries()].sort((a, b) => a[0] - b[0]).map(([k, is]) => ({ is, set: Math.floor(k / 100) % 100, tono: k % 100 }));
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
    const k = peine ? 0.055 : 0.035, L = Math.hypot(dx, dy);
    for (const p of this.partes) for (let i = 0; i < p.h.length; i++) {
      const h = p.h[i], q = p.i0 + i, ddx = p.cx + h.x - lx, ddy = p.cy + h.y - ly, d2 = ddx * ddx + ddy * ddy;
      if (d2 < rad * rad) { const f = 1 - Math.sqrt(d2) / rad; this.vbx[q] += dx * k * f; this.vby[q] += dy * k * f; if (peine && h.celda >= 0 && L > 1) { const a = 0.012 * f; this.campo[h.celda] += ((dx / L) * 0.75 - this.campo[h.celda]) * a; this.campo[h.celda + 1] += ((dy / L) * 0.75 - this.campo[h.celda + 1]) * a; } }
    }
    this.vr += dx * 0.0016 * (ly < 0 ? 1 : -0.6); this.vap += Math.abs(dy) * 0.0008;
    this.manosea = 1;
    let zona = ly < -B.ry * 0.62 ? 'coronilla' : ly > B.ry * 0.25 && Math.abs(lx) < B.rx * 0.5 ? 'panza' : lx < -B.rx * 0.5 ? 'izquierda' : lx > B.rx * 0.5 ? 'derecha' : 'cara';
    const nudo = this.nudos.find((n) => Math.hypot(n.u * B.rx - lx, n.v * B.ry - ly) < 0.32);
    return { zona, nudo };
  }
  /** Tallar con jabón: agrega burbujas donde pasa el dedo. */
  jabonar(px, py) { const [x, y] = this.aLocal(px, py); if (this.espuma.length < 90) for (let i = 0; i < 2; i++) this.espuma.push({ x: x + (Math.random() - 0.5) * 0.3, y: y + (Math.random() - 0.5) * 0.3, r: 0.05 + Math.random() * 0.09, k: 0 }); }
  enjuagar() { const n = this.espuma.length; this.espuma = []; this.soltar('gota', Math.min(24, 6 + n / 4)); this.hacer('sacude', 1.1); }
  alisar() { this.campo.fill(0); }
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
    // brazos: cada gesto tiene su pose
    const ge = this.gesto, sen = (f, a = 1) => Math.sin(t * f) * a, pose = (s) => (ge === 'saluda' ? (s > 0 ? 2.5 + sen(11, 0.35) : 0.35) : ge === 'susto' ? 2.7 : ge === 'baila' ? 1.5 + sen(8, 1) * s : ge === 'feliz' || ge === 'risa' ? 1.15 + sen(12, 0.3) : ge === 'amor' ? 0.95 : ge === 'come' ? -0.55 + sen(16, 0.14) : ge === 'enojo' ? 0.75 : ge === 'gira' ? 1.6 : ge === 'dormida' || dor ? 0.12 : this.y < -0.05 ? 1.9 : 0.35 + sen(1.4, 0.05));
    for (const s of [-1, 1]) this.brazo[s] = lerp(this.brazo[s], pose(s) , 1 - Math.exp(-13 * dt));
    if (ge === 'baila') { this.vr += sen(8, 16) * dt; if (this.y === 0 && Math.sin(t * 8) > 0.96) this.vy = -1.2; }
    if (ge === 'sacude') this.vr += sen(38, 70) * dt;
    for (const b of this.espuma) b.k = Math.min(1, b.k + dt * 6);
    const P = this.g.pelo, brisa = (calma ? 0 : 0.35) + Math.abs(this.viento) * 2, wx = this.viento * 26 - this.vx * 9 + this.incl[0] * 3, wy = -this.vy * 5;
    const K = 34, D = Math.exp(-4.2 * dt);
    let q = 0;
    for (const p of this.partes) for (const h of p.h) {
      const osc = Math.sin(t * 1.7 + h.x * 3 + h.y * 2) * brisa;
      const hx = h.celda >= 0 ? this.campo[h.celda] : 0, hy = h.celda >= 0 ? this.campo[h.celda + 1] : 0;
      this.vbx[q] = (this.vbx[q] + ((hx - this.bx[q]) * K + wx + osc) * dt) * D;
      this.vby[q] = (this.vby[q] + ((hy - this.by[q]) * K + wy) * dt) * D;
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
    const sy = 1 + resp + this.ap, gx = this.gesto === 'gira' ? Math.cos((1 - cl(this.gestoT / 1.4, 0, 1)) * TAU * 2) : 1, sx = (1 - (resp + this.ap) * 0.7) * (Math.abs(gx) < 0.08 ? 0.08 : gx), fl = this.flota && !dor ? -0.13 - Math.sin(t * 1.5) * 0.05 : 0, X = this.g.extra || [];
    c.save();
    c.translate(this.ox + (this.x + tem) * R, this.oy + (this.y + fl) * R + B.ry * R);
    const cae = this.gesto === 'muertito' ? Math.min(1, (2.6 - this.gestoT) * 3, this.gestoT * 3) * 1.45 : 0;
    c.rotate(this.rot + cae + (this.gesto === 'mareada' ? Math.sin(t * 7) * 0.09 : 0)); c.scale(R * sx, R * sy); c.translate(0, -B.ry);
    c.lineCap = 'round';
    const ro = this.o.ropa || {}; for (const k in ro) vestir(c, ro[k], this.g, t, 'detras');
    this._detras(c, t, X);
    for (const p of this.partes) if (!p.frente) this._parte(c, p, t);
    for (const p of this.partes) if (p.frente) this._parte(c, p, t);
    if (this.o.suciedad > 0.05) this._mugre(c);
    this._luz(c, X);
    if (gx > 0) this._cara(c, t);
    this._delante(c, t, X);
    for (const n of this.nudos) this._dibNudo(c, n);
    for (const k in ro) vestir(c, ro[k], this.g, t, 'frente');
    for (const b of this.espuma) { const q = b.r * b.k; c.fillStyle = 'rgba(255,255,255,.86)'; c.beginPath(); c.arc(b.x, b.y, q, 0, TAU); c.fill(); c.strokeStyle = 'rgba(120,170,220,.55)'; c.lineWidth = 0.012; c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x - q * 0.3, b.y - q * 0.3, q * 0.25, 0, TAU); c.fill(); }
    c.restore();
    this._particulas(c, R);
  }

  /** Volumen: luz arriba a la izquierda, sombra abajo. Solo pinta encima de lo ya dibujado. */
  _luz(c, X) {
    const B = this.g.cuerpo; c.save(); c.globalCompositeOperation = 'source-atop';
    let q = c.createRadialGradient(-B.rx * 0.35, -B.ry * 0.5, 0.1, 0, 0, 1.75); q.addColorStop(0, 'rgba(255,250,232,.2)'); q.addColorStop(0.45, 'rgba(255,250,232,0)'); q.addColorStop(0.62, 'rgba(18,16,58,0)'); q.addColorStop(1, 'rgba(18,16,58,.4)');
    c.fillStyle = q; c.fillRect(-2.6, -2.8, 5.2, B.ry * 1.06 + 2.8);
    if (this.tinte) { c.fillStyle = this.tinte; c.fillRect(-2.6, -2.8, 5.2, 5.4); }
    if (X.includes('traslucida')) { c.globalCompositeOperation = 'destination-out'; q = c.createLinearGradient(0, -0.4, 0, B.ry * 1.25); q.addColorStop(0, 'rgba(0,0,0,.08)'); q.addColorStop(1, 'rgba(0,0,0,.85)'); c.fillStyle = q; c.fillRect(-2.6, -2.8, 5.2, 5.4); }
    c.restore();
  }
  _detras(c, t, X) {
    const g = this.g, B = g.cuerpo, tinta = 'rgba(20,24,50,.6)'; c.save(); c.lineWidth = 0.03; c.lineJoin = 'round';
    if (X.includes('aureola')) { c.strokeStyle = '#c98f12'; c.lineWidth = 0.1; c.beginPath(); c.ellipse(0, -B.ry * 1.5 + Math.sin(t * 1.6) * 0.03, 0.42, 0.1, 0, 0, TAU); c.stroke(); c.strokeStyle = '#ffe48a'; c.lineWidth = 0.055; c.stroke(); }
    if (X.includes('puas')) { c.fillStyle = g.color2.tonos[1]; c.strokeStyle = tinta; c.lineWidth = 0.03; for (const a of [-0.75, -0.38, 0, 0.38, 0.75]) { c.save(); c.rotate(a); c.beginPath(); c.moveTo(-0.15, -B.ry * 0.95); c.lineTo(0, -B.ry * 1.42); c.lineTo(0.15, -B.ry * 0.95); c.fill(); c.stroke(); c.restore(); } }
    if (X.includes('alas') && g.boca.id !== 'pico') {
      const abeja = g.raza.id === 'abejorra', am = abeja ? Math.sin(t * (this.y < 0 || this.gesto ? 46 : 20)) * 0.16 : Math.sin(t * (this.y < 0 || this.gesto ? 13 : 2)) * 0.2;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * B.rx * 0.72, -B.ry * 0.3); c.scale(s, 1); c.rotate(am); c.strokeStyle = tinta;
        if (abeja) { c.fillStyle = 'rgba(225,242,255,.82)'; c.beginPath(); c.ellipse(0.42, -0.42, 0.56, 0.3, -0.65, 0, TAU); c.fill(); c.stroke(); c.beginPath(); c.ellipse(0.42, 0.02, 0.38, 0.21, 0.15, 0, TAU); c.fill(); c.stroke(); }
        else { c.fillStyle = g.color2.tonos[1]; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0.35, -0.85, 1.02, -0.72); c.quadraticCurveTo(0.86, -0.42, 0.94, -0.16); c.quadraticCurveTo(0.72, -0.26, 0.62, 0.08); c.quadraticCurveTo(0.42, -0.06, 0.28, 0.24); c.quadraticCurveTo(0.12, 0.14, 0, 0.26); c.closePath(); c.fill(); c.stroke(); c.lineWidth = 0.022; c.beginPath(); c.moveTo(0.02, 0); c.quadraticCurveTo(0.5, -0.5, 0.92, -0.18); c.moveTo(0.02, 0); c.quadraticCurveTo(0.4, -0.3, 0.6, 0.06); c.stroke(); }
        c.restore();
      }
    }
    if (g.cola.id === 'diabla') { const m = Math.sin(t * 2.4) * 0.07; c.lineCap = 'round'; for (const [w, k] of [[0.13, tinta], [0.085, g.color.tonos[1]]]) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(B.rx * 0.7, B.ry * 0.75); c.bezierCurveTo(B.rx * 1.5, B.ry * 1.05, B.rx * 1.05 + m, B.ry * 0.2, B.rx * 1.42 + m, B.ry * 0.05); c.stroke(); } c.save(); c.translate(B.rx * 1.45 + m, B.ry * 0.02); c.rotate(0.7); c.fillStyle = g.color2.tonos[1]; c.strokeStyle = tinta; c.lineWidth = 0.03; c.beginPath(); c.moveTo(0, -0.24); c.lineTo(0.16, 0.08); c.lineTo(0, 0.02); c.lineTo(-0.16, 0.08); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    c.restore();
  }
  _delante(c, t, X) {
    const g = this.g, B = g.cuerpo, tinta = 'rgba(20,24,50,.6)'; c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    if (X.includes('bigotes')) { c.strokeStyle = claro(this.tonoCara()) < 0.42 ? 'rgba(255,255,255,.8)' : 'rgba(27,28,48,.7)'; c.lineWidth = 0.018; c.beginPath(); for (const s of [-1, 1]) for (const [a, b] of [[0.1, -0.05], [0.17, 0.04], [0.24, 0.13]]) { c.moveTo(s * 0.34, a); c.quadraticCurveTo(s * 0.6, a - 0.02, s * 0.86, a + b + Math.sin(t * 2) * 0.012); } c.stroke(); }
    if (X.includes('hongo')) { c.fillStyle = 'rgba(255,250,238,.95)'; for (const [x, y, q] of [[-0.6, 0.76, 0.12], [-0.18, 1.02, 0.15], [0.32, 0.9, 0.11], [0.68, 0.72, 0.1], [0.08, 0.72, 0.07]]) { c.beginPath(); c.ellipse(x * B.rx, -B.ry * y, q, q * 0.78, 0, 0, TAU); c.fill(); } }
    if (X.includes('espinas')) { const r = azar('e' + g.codigo); c.strokeStyle = '#fffbe6'; c.lineWidth = 0.022; c.beginPath(); for (let i = 0; i < 26; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 26), x = Math.cos(a) * d * B.rx, y = Math.sin(a) * d * B.ry; if (Math.abs(x) < 0.55 && y > -0.45 && y < 0.4) continue; for (const k of [-0.6, 0, 0.6]) { const w = Math.atan2(y, x) + k + (r() - 0.5) * 0.2; c.moveTo(x, y); c.lineTo(x + Math.cos(w) * 0.13, y + Math.sin(w) * 0.13); } } c.stroke(); }
    if (!this.o.ropa?.cabeza) {
      if (X.includes('flor')) this._flor(c, 0.12, -B.ry * 1.1, 1.1, '#f0559a');
      if (X.includes('flores')) [[-0.5, 0.86, 0.8, '#f2a32c'], [-0.22, 1.02, 0.95, '#f0559a'], [0.12, 1.06, 1, '#f2a32c'], [0.42, 0.92, 0.85, '#a06be6']].forEach(([x, y, q, k]) => this._flor(c, x * B.rx, -B.ry * y, q, k));
      if (X.includes('cuerno')) { c.translate(0, -B.ry * 0.86); c.rotate(0.06); const q = c.createLinearGradient(0, 0, 0, -0.68); q.addColorStop(0, '#f0b429'); q.addColorStop(1, '#fff6cf'); c.fillStyle = q; c.strokeStyle = tinta; c.lineWidth = 0.028; c.beginPath(); c.moveTo(-0.13, 0); c.lineTo(0, -0.7); c.lineTo(0.13, 0); c.quadraticCurveTo(0, 0.07, -0.13, 0); c.fill(); c.stroke(); c.lineWidth = 0.02; c.beginPath(); for (const y of [0.14, 0.3, 0.45]) { const w = 0.13 * (1 - y / 0.7); c.moveTo(-w, -y + 0.05); c.lineTo(w, -y - 0.03); } c.stroke(); }
    }
    c.restore();
    if (X.includes('brillos')) { const r = azar('b' + g.codigo); for (let i = 0; i < 16; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 1.02, f = Math.max(0, Math.sin(t * (1 + r() * 1.6) + r() * 9)) ** 3, x = Math.cos(a) * d * B.rx, y = Math.sin(a) * d * B.ry; if (Math.abs(x) < 0.5 && Math.abs(y) < 0.32) continue; const q = 0.1 * f; c.fillStyle = `rgba(255,252,220,${f})`; c.beginPath(); c.moveTo(x, y - q); c.quadraticCurveTo(x, y, x + q, y); c.quadraticCurveTo(x, y, x, y + q); c.quadraticCurveTo(x, y, x - q, y); c.quadraticCurveTo(x, y, x, y - q); c.fill(); } }
  }
  _flor(c, x, y, s, col) { c.save(); c.translate(x, y); c.strokeStyle = 'rgba(20,24,50,.5)'; c.lineWidth = 0.022; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c.fillStyle = col; c.beginPath(); c.ellipse(Math.cos(a) * 0.12 * s, Math.sin(a) * 0.12 * s, 0.1 * s, 0.07 * s, a, 0, TAU); c.fill(); c.stroke(); } c.fillStyle = '#fff0a8'; c.beginPath(); c.arc(0, 0, 0.065 * s, 0, TAU); c.fill(); c.stroke(); c.restore(); }
  /** Color del pelaje a la altura de ojos o boca, para que los trazos siempre contrasten. */
  tonoCara(v = 0.2, u = 0) { const e = this._estambre(u, v, []); return e === 10 ? NEGRO[1] : e > 3 ? IRISADO[e - 4][1] : e === 1 ? this.g.color2.tonos[1] : this.o.canas > 0.5 ? '#d5d8df' : this.g.color.tonos[1]; }

  _parte(c, p, t) {
    const g = this.g, P = g.pelo, dir = p.c2 || (g.patron.id === 'mitad' && p.cx > 0) ? 1 : 0;
    c.save();
    if (p.brazo) { c.translate(p.cx, p.cy - p.ry * 0.8); c.rotate(-p.brazo * this.brazo[p.brazo]); c.translate(0, p.ry * 0.8); } else if (p.ala) { c.translate(p.cx, p.cy - p.ry); c.rotate(-p.ala * (0.08 + Math.max(0, this.brazo[p.ala] - 0.35) * 0.7)); c.translate(0, p.ry); } else c.translate(p.cx, p.cy);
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
    const rp = this.juegos[p.cuerpo ? (this.g.patron.id === 'arcoiris' ? 7 : 0) : p.gr[0] ? p.gr[Math.floor(p.gr.length / 2)].set : dir];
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
    const arriba = !!g.raza?.ojosArriba, y0 = -0.1 * B.ry, yO = arriba ? -B.ry * 0.96 : y0, mx = this.miraA[0], my = this.miraA[1], fx = mx * 0.05, fy = my * 0.04;
    c.save(); c.translate(fx, fy);
    if (g.chapitas || ge === 'amor' || this.manosea > 0.2) {
      c.fillStyle = `rgba(255,96,128,${ge === 'amor' ? 0.5 : 0.32})`;
      for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 0.56 * B.rx, y0 + 0.24, 0.12, 0.075, 0, 0, TAU); c.fill(); }
    }
    const osc = claro(this.tonoCara(arriba ? -0.9 : -0.1, arriba ? 0 : O.sep / B.rx)) < 0.4, trazo = osc ? '#fff4e2' : '#1b1c30', n = O.n || 2, pos = n === 1 ? [0] : n === 3 ? [-1, 0, 1] : [-1, 1];
    const cerr = hu === 'dormida', arco = ge === 'feliz' || (this.manosea > 0.35 && !ge && hu !== 'enferma'), tinta = '#1b1c30';
    for (const s of pos) {
      const r = O.r * (O.dispar && s > 0 ? 0.68 : 1), x = s * (arriba ? 0.42 : O.sep) * (n === 3 ? 1.05 : 1), y = yO - (n === 3 && s === 0 ? 0.13 : 0), iris = O.bicolor && s > 0 ? (g.iris2 || g.iris).c : g.iris.c;
      c.save(); c.translate(x, y); c.lineWidth = 0.05;
      if (cerr || arco || ge === 'mareada' || ge === 'amor') {
        // párpado del color de su pelo, para que el trazo se lea entre las hebras
        const q = Math.max(r, 0.13), pg = c.createRadialGradient(0, 0, 0, 0, 0, q * 1.25), [pa, pb, pc] = hex(this.tonoCara(arriba ? -0.9 : -0.1, arriba ? 0 : O.sep / B.rx)); pg.addColorStop(0, `rgba(${pa},${pb},${pc},.95)`); pg.addColorStop(0.62, `rgba(${pa},${pb},${pc},.8)`); pg.addColorStop(1, `rgba(${pa},${pb},${pc},0)`);
        c.fillStyle = pg; c.beginPath(); c.arc(0, 0, q * 1.25, 0, TAU); c.fill();
        c.strokeStyle = trazo; c.beginPath();
        if (ge === 'mareada') { for (let i = 0; i < 26; i++) { const a = i * 0.5 + t * 6; c.lineTo(Math.cos(a) * r * i / 30, Math.sin(a) * r * i / 30); } c.lineWidth = 0.032; c.stroke(); }
        else if (ge === 'amor') { corazon(c, 0, 0.01, r * 0.8 * (1 + Math.sin(t * 9) * 0.08), '#e0314f'); }
        else { const w = Math.max(r, 0.14); c.lineWidth = 0.05; if (cerr) c.arc(0, -w * 0.42, w * 0.72, 0.16 * Math.PI, 0.84 * Math.PI); else c.arc(0, w * 0.45, w * 0.74, 1.16 * Math.PI, 1.84 * Math.PI); c.stroke(); }
        c.restore(); continue;
      }
      const gr = ge === 'susto' || ge === 'sorpresa' ? 1.18 : 1, ab = this.parp;
      let tapa = O.parpado || 0; if (hu === 'cansada') tapa = Math.max(tapa, 0.5); if (hu === 'enferma') tapa = Math.max(tapa, 0.42);
      c.scale(gr, gr * Math.max(0.08, ab));
      c.fillStyle = O.boton ? iris : '#fff'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.lineWidth = 0.022; c.strokeStyle = 'rgba(27,28,48,.75)'; c.stroke();
      if (O.boton) {
        c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.arc(0, 0, r * 0.76, 0, TAU); c.stroke();
        c.fillStyle = tinta; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(a * r * 0.24, b * r * 0.24, r * 0.12, 0, TAU); c.fill(); }
      } else {
        c.save(); c.beginPath(); c.arc(0, 0, r * 0.985, 0, TAU); c.clip();
        const ir = r * O.iris * (ge === 'susto' ? 0.6 : 1), lx = mx * r * 0.34, ly = my * r * 0.34;
        const [ia, ib, ic] = hex(iris), ig = c.createRadialGradient(lx, ly + ir * 0.45, ir * 0.1, lx, ly, ir); ig.addColorStop(0, rgb(mezcla([ia, ib, ic], [255, 255, 255], 0.42))); ig.addColorStop(0.6, iris); ig.addColorStop(1, rgb(mezcla([ia, ib, ic], [8, 8, 24], 0.55))); c.fillStyle = ig; c.beginPath(); c.arc(lx, ly, ir, 0, TAU); c.fill();
        c.fillStyle = '#0d0e1c'; c.beginPath();
        if (O.rendija) c.ellipse(lx, ly, ir * (this.oscuro ? 0.5 : 0.2), ir * 0.84, 0, 0, TAU); else c.arc(lx, ly, ir * (ge === 'susto' ? 0.45 : this.oscuro ? 0.76 : 0.6), 0, TAU);
        c.fill();
        if (O.lucero) { c.fillStyle = '#fff'; const q = ir * 0.5, X = lx - ir * 0.25, Y = ly - ir * 0.28; c.beginPath(); c.moveTo(X, Y - q); c.quadraticCurveTo(X, Y, X + q, Y); c.quadraticCurveTo(X, Y, X, Y + q); c.quadraticCurveTo(X, Y, X - q, Y); c.quadraticCurveTo(X, Y, X, Y - q); c.fill(); }
        c.fillStyle = 'rgba(16,14,44,.2)'; c.fillRect(-r, -r, r * 2, r * 0.42);
        c.fillStyle = '#fff'; c.beginPath(); if (!O.lucero) c.arc(lx - ir * 0.34, ly - ir * 0.38, ir * 0.25, 0, TAU); c.arc(lx + ir * 0.34, ly + ir * 0.34, ir * 0.11, 0, TAU); c.fill();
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
    const by = y0 + Math.max(0.27, (arriba ? 0 : O.r) + 0.11), tB = claro(this.tonoCara(by / B.ry)) < 0.4 ? '#fff4e2' : tinta;
    if (g.nariz) { c.fillStyle = '#e8607c'; c.strokeStyle = 'rgba(27,28,48,.55)'; c.lineWidth = 0.014; c.beginPath(); c.ellipse(0, by - 0.05, 0.05, 0.035, 0, 0, TAU); c.fill(); c.stroke(); }
    if (g.boca.id === 'pico') { const ab = Math.max(this.bocaA, ge === 'risa' ? 0.6 + Math.sin(t * 22) * 0.4 : ge === 'come' ? 0.4 + Math.sin(t * 17) * 0.4 : ge === 'susto' ? 0.6 : 0) * 0.09; c.translate(0, by - 0.04); c.strokeStyle = 'rgba(27,28,48,.7)'; c.lineWidth = 0.022; c.lineJoin = 'round'; c.fillStyle = '#d97a14'; c.beginPath(); c.moveTo(-0.1, 0.02 + ab * 0.3); c.quadraticCurveTo(0, 0.17 + ab * 1.6, 0.1, 0.02 + ab * 0.3); c.fill(); c.stroke(); c.fillStyle = '#f7a52f'; c.beginPath(); c.moveTo(-0.14, 0.01); c.quadraticCurveTo(0, -0.13, 0.14, 0.01); c.quadraticCurveTo(0.03, 0.08, 0, 0.12); c.quadraticCurveTo(-0.03, 0.08, -0.14, 0.01); c.fill(); c.stroke(); c.restore(); return; }
    c.translate(0, by + 0.04); c.strokeStyle = tB; c.lineWidth = 0.034; c.lineJoin = 'round';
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
      else if (g.boca.id === 'ancha') c.arc(0, -0.2, 0.32, 0.22 * Math.PI, 0.78 * Math.PI);
      else c.arc(0, -0.05, 0.11, 0.18 * Math.PI, 0.82 * Math.PI);
      c.stroke();
      if (!mal && g.boca.id === 'lengua') { c.fillStyle = '#f0788f'; c.lineWidth = 0.02; c.beginPath(); c.moveTo(0.0, 0.055); c.quadraticCurveTo(0.005, 0.17, 0.05, 0.16); c.quadraticCurveTo(0.095, 0.15, 0.08, 0.035); c.fill(); c.stroke(); }
      if (!mal && (g.boca.id === 'colmillo' || g.boca.id === 'dientitos')) diente(c, g.boca.id, 0.045);
    }
    c.restore();
  }

  _particulas(c, R) {
    for (const p of this.part) {
      c.save(); c.globalAlpha = cl(p.v * 1.6, 0, 1); c.translate(this.ox + p.x * R, this.oy + p.y * R); c.scale(R, R);
      if (p.tipo === 'corazon') corazon(c, 0, 0, 0.1 * p.s, '#e0314f');
      else if (p.tipo === 'miga') { c.fillStyle = p.r > 3 ? '#d9a05b' : '#b97a35'; c.beginPath(); c.arc(0, 0, 0.028 * p.s, 0, TAU); c.fill(); }
      else if (p.tipo === 'brillo') { const q = 0.1 * p.s; c.fillStyle = '#fff6b8'; c.strokeStyle = 'rgba(150,100,0,.4)'; c.lineWidth = 0.012; c.rotate(p.r); c.beginPath(); c.moveTo(0, -q); c.quadraticCurveTo(0, 0, q, 0); c.quadraticCurveTo(0, 0, 0, q); c.quadraticCurveTo(0, 0, -q, 0); c.quadraticCurveTo(0, 0, 0, -q); c.fill(); c.stroke(); }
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

/** Retrato fijo en un canvas (para tarjetas, listas y el costurero). */
export function retrato(canvas, g, opts = {}) {
  const k = new Criatura(canvas, g, { densidad: 0.8, base: 0.84, ...opts, ropa: ropaDe(opts.ropa || opts.accesorio) }); if (opts.gesto) k.hacer(opts.gesto, 9);
  for (let i = 0; i < 12; i++) k.paso(0.04);
  k.parp = 1; k.miraA = [0.12, 0.05]; k.humor = opts.humor || 'normal'; if (opts.nudos) k.poner({ nudos: opts.nudos });
  k.dibujar(); return k;
}
