// Dos teléfonos cerca se pasan un mensaje de 40 bits con sonido: 3 tonos de aviso + 12 de 4 bits (10 de datos y 2 de verificación).
export const SIM = 0.07; const F0 = 1500, PASO = 150, N = 18, tono = (i) => F0 + i * PASO, AVISO = [16, 17, 16];
const crc = (b) => { let c = 0x5a; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 128 ? ((c << 1) ^ 0x31) & 255 : (c << 1) & 255; } return c; };
export function empaca({ ojos, mana, ack, id }) { const hi = (ojos & 511) << 7 | (mana & 15) << 3 | (ack ? 1 : 0), b = [hi >> 8, hi & 255, id >> 16 & 255, id >> 8 & 255, id & 255]; return [...b, crc(b)].flatMap((x) => [x >> 4, x & 15]); }
export function desempaca(s) { const b = []; for (let i = 0; i < 12; i += 2) b.push(s[i] << 4 | s[i + 1]); if (crc(b.slice(0, 5)) !== b[5]) return null; const hi = b[0] << 8 | b[1]; return { ojos: hi >> 7, mana: hi >> 3 & 15, ack: !!(hi & 1), id: b[2] << 16 | b[3] << 8 | b[4] }; }
export const DURA = (AVISO.length + 12) * SIM;
export function onda(msg, sr) {
  const S = [...AVISO, ...empaca(msg)], n = Math.round(SIM * sr), o = new Float32Array(n * S.length); let f = 0;
  S.forEach((s, k) => { for (let i = 0; i < n; i++) { f += 2 * Math.PI * tono(s) / sr; const e = Math.min(1, i / (n * 0.12), (n - i) / (n * 0.18)); o[k * n + i] = Math.sin(f) * e * 0.8; } }); return o;
}
export class Oido {
  constructor(sr, alOir) { this.sr = sr; this.al = alOir; this.paso = Math.round(sr * 0.01); this.ven = Math.round(sr * 0.04); this.buf = new Float32Array(0); this.h = []; this.co = Array.from({ length: N }, (_, i) => 2 * Math.cos(2 * Math.PI * tono(i) / sr)); this.vent = Float32Array.from({ length: this.ven }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / this.ven)); this.sordo = 0; }
  limpia() { this.h = []; this.buf = new Float32Array(0); }
  empuja(x) {
    const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length); let p = 0;
    for (; p + this.ven <= b.length; p += this.paso) { this.h.push(this.co.map((co) => { let s1 = 0, s2 = 0; for (let i = 0; i < this.ven; i++) { const s = b[p + i] * this.vent[i] + co * s1 - s2; s2 = s1; s1 = s; } return s1 * s1 + s2 * s2 - co * s1 * s2; })); this.busca(); } this.buf = b.slice(p);
  }
  busca() {
    const q = SIM / 0.01, L = 15 * q; if (this.h.length > 400) this.h.splice(0, 200); const i0 = this.h.length - L; if (i0 < 0) return;
    const lee = (k) => { const c = Math.round(i0 + k * q + 1.5), a = new Array(N).fill(0); for (const j of [c - 1, c, c + 1]) if (this.h[j]) this.h[j].forEach((v, i) => { a[i] += v; }); let m = 0, t = 1e-12; a.forEach((v, i) => { t += v; if (v > a[m]) m = i; }); return [m, a[m] / t]; };
    for (let k = 0; k < 3; k++) { const [m, r] = lee(k); if (m !== AVISO[k] || r < 0.4) return; } const s = []; for (let k = 3; k < 15; k++) { const [m] = lee(k); if (m > 15) return; s.push(m); } const d = desempaca(s); if (d) { this.h = []; this.al(d); }
  }
}
