// Voz y efectos, sintetizados en el momento (no hay archivos de audio).
import { silabas, azar } from './genes.js';
let ctx, sal, mudo = false, ronr = null;
const FORM = { a: [800, 1250], e: [480, 1900], i: [320, 2300], o: [480, 900], u: [340, 750] };
const limpia = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function activar() {
  const A = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!A) return;
  if (!ctx) { ctx = new A(); sal = ctx.createGain(); sal.gain.value = 0.5; const k = ctx.createDynamicsCompressor(); sal.connect(k); k.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume();
}
export function silenciar(v) { mudo = v; if (v) ronronear(0); }
const listo = () => ctx && !mudo && ctx.state === 'running';

/** Dice un texto con su voz. `alAbrir(0..1)` mueve la boca. Devuelve la duración en segundos. */
export function hablar(texto, g, { animo = 0, edad = 1, alAbrir } = {}) {
  const sil = limpia(texto).split(/\s+/).flatMap((w) => [...silabas(w), null]).slice(0, 26);
  let t = 0.03; const dur = 0.135 / g.ritmo;
  sil.forEach((s, i) => {
    if (!s) { t += 0.07; return; }
    const v = (s.match(/[aeiou]/) || ['a'])[0], f0 = g.tono * (1.45 - 0.45 * edad) * (1 + animo * 0.14) * (1 + Math.sin(i * 2.1 + g.timbre * 6) * 0.13);
    if (alAbrir) { setTimeout(() => alAbrir(v === 'a' || v === 'o' ? 0.9 : 0.5), t * 1000); setTimeout(() => alAbrir(0), (t + dur * 0.75) * 1000); }
    if (listo()) voz(ctx.currentTime + t, dur, f0, v, g.timbre, /^[pbtkcg]/.test(s), animo);
    t += dur;
  });
  return t;
}
function voz(t, d, f, v, timbre, golpe, animo) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), a = ctx.createGain(), mz = ctx.createGain();
  o.type = 'sawtooth'; o2.type = 'triangle'; mz.gain.value = 0.25 + timbre * 0.35;
  for (const x of [o, o2]) { x.frequency.setValueAtTime(f * (golpe ? 0.8 : 0.95), t); x.frequency.exponentialRampToValueAtTime(f * (1.06 + animo * 0.08), t + d * 0.4); x.frequency.exponentialRampToValueAtTime(f * (0.96 + animo * 0.1), t + d); }
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.5, t + (golpe ? 0.012 : 0.03)); a.gain.exponentialRampToValueAtTime(0.0001, t + d * 0.98);
  for (const [i, ff] of FORM[v].entries()) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff * 1.35; b.Q.value = 5; const k = ctx.createGain(); k.gain.value = i ? 0.8 : 1.5; o.connect(mz); mz.connect(b); b.connect(k); k.connect(a); }
  const s = ctx.createGain(); s.gain.value = 0.42; o2.connect(s); s.connect(a); a.connect(sal);
  o.start(t); o2.start(t); o.stop(t + d + 0.02); o2.stop(t + d + 0.02);
}
export function nota(f, t0 = 0, d = 0.16, tipo = 'triangle', vol = 0.3) {
  if (!listo()) return;
  const t = ctx.currentTime + t0, o = ctx.createOscillator(), a = ctx.createGain(); o.type = tipo; o.frequency.value = f;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(vol, t + 0.01); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a); a.connect(sal); o.start(t); o.stop(t + d + 0.02);
}
function ruido(t0, d, f, vol) {
  if (!listo()) return;
  const n = Math.floor(ctx.sampleRate * d), b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), a = ctx.createGain(); s.buffer = b; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 1.2; a.gain.value = vol;
  s.connect(q); q.connect(a); a.connect(sal); s.start(ctx.currentTime + t0);
}
export const fx = {
  morder: () => [0, 0.15, 0.3].forEach((t) => ruido(t, 0.07, 1500, 0.6)),
  peine: () => ruido(0, 0.09, 4200, 0.13),
  toque: () => nota(520, 0, 0.06, 'triangle', 0.14),
  bien: () => [523, 659, 784].forEach((f, i) => nota(f, i * 0.08, 0.2)),
  logro: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.1, 0.34)),
  mal: () => [300, 230].forEach((f, i) => nota(f, i * 0.12, 0.2, 'sine')),
  boton: () => { nota(1180, 0, 0.07); nota(1570, 0.06, 0.12); },
  luz: () => ruido(0, 0.03, 2400, 0.7),
  despedida: () => [659, 587, 523, 440, 392].forEach((f, i) => nota(f, i * 0.5, 1.4, 'sine', 0.2)),
};
export function ronronear(v) {
  if (!listo() && v) return;
  if (!ronr && v) {
    const o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), a = ctx.createGain(), f = ctx.createBiquadFilter(), m = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 62; l.frequency.value = 23; lg.gain.value = 0.5; m.gain.value = 0.5; f.type = 'lowpass'; f.frequency.value = 330; a.gain.value = 0;
    l.connect(lg); lg.connect(m.gain); o.connect(f); f.connect(m); m.connect(a); a.connect(sal); o.start(); l.start(); ronr = a;
  }
  if (ronr) ronr.gain.setTargetAtTime(v * 0.42, ctx.currentTime, 0.15);
}
let vib = true;
export const permitirVibrar = (v) => { vib = v; };
export const vibrar = (p) => { if (!vib) return; try { navigator.vibrate && navigator.vibrate(p); } catch { /* sin vibración */ } };

// ---------- Su canción: sale de su código, siempre la misma ----------
const ESC = [0, 2, 4, 7, 9, 12, 14, 16];
/** Notas {f, d (en tiempos), s (sílaba)} y el tempo en segundos. */
export function cancion(g) {
  const r = azar('cancion:' + g.codigo), base = 261.6 * 2 ** (Math.floor(r() * 6) / 12), sil = Object.values(g.idioma).flatMap(silabas), RIT = [[1, 1, 2], [0.5, 0.5, 1, 2], [1, 0.5, 0.5, 2], [1.5, 0.5, 2], [0.5, 0.5, 0.5, 0.5, 2]], ra = RIT[Math.floor(r() * 5)], rb = RIT[Math.floor(r() * 5)];
  let p = 2 + Math.floor(r() * 3); const frase = (ri, fin) => ri.map((d, i) => { p = Math.max(0, Math.min(7, p + Math.floor(r() * 5) - 2)); return { n: i === ri.length - 1 && fin != null ? fin : p, d, s: sil[Math.floor(r() * sil.length)] }; });
  const A = frase(ra), B = frase(rb, 1), C = frase(ra, 0); return { tempo: 0.34 + r() * 0.12, notas: [...A, ...B, ...A, ...frase(rb, 4), ...A, ...C].map((x) => ({ ...x, f: base * 2 ** (ESC[x.n] / 12) })), base };
}
/** La canta. `alAbrir` mueve la boca, `cada(i)` avisa en cada nota. Devuelve {dura, parar}. */
export function cantar(g, { edad = 1, alAbrir, cada, volumen = 1 } = {}) {
  const c = cancion(g), T = []; let t = 0.12, vivo = true;
  c.notas.forEach((n, i) => { const d = n.d * c.tempo, v = (n.s.match(/[aeiou]/) || ['a'])[0]; T.push(setTimeout(() => { if (!vivo) return; cada?.(i, n); alAbrir?.(v === 'a' || v === 'o' ? 1 : 0.6); if (listo()) { voz(ctx.currentTime, d * 0.95, n.f * (1.25 - 0.25 * edad), v, g.timbre, false, 0); nota(n.f / 2, 0, d * 1.1, 'triangle', 0.09 * volumen); if (n.d >= 1) nota(c.base / 2, 0, d, 'sine', 0.1 * volumen); } }, t * 1000), setTimeout(() => alAbrir?.(0), (t + d * 0.8) * 1000)); t += d; });
  return { dura: t, parar() { vivo = false; T.forEach(clearTimeout); alAbrir?.(0); } };
}
// ---------- Ambiente: lluvia, mar, grillos, viento. Bajito. ----------
let amb = null, ambK = '';
export function ambiente(tipo) {
  if (!listo()) tipo = ''; if (tipo === ambK) return; ambK = tipo; if (amb) { const a = amb; a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.4); setTimeout(() => a.n.forEach((x) => { try { x.stop(); } catch { /* ya paró */ } }), 2000); clearInterval(a.id); amb = null; } if (!tipo) return;
  const g = ctx.createGain(), n = []; g.gain.value = 0; g.connect(sal); let id = 0;
  if (tipo === 'grillos') { id = setInterval(() => { if (document.hidden || !listo()) return; for (let i = 0; i < 3; i++) nota(4300, i * 0.07, 0.05, 'sine', 0.022); }, 1300); }
  else {
    const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), x = b.getChannelData(0); let u = 0; for (let i = 0; i < x.length; i++) { const w = Math.random() * 2 - 1; u = tipo === 'lluvia' ? w : (u + 0.03 * w) / 1.03; x[i] = tipo === 'lluvia' ? w * 0.5 : u * 3; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = b; s.loop = true; f.type = tipo === 'lluvia' ? 'highpass' : 'lowpass'; f.frequency.value = tipo === 'lluvia' ? 1800 : 620; s.connect(f); f.connect(g); s.start(); n.push(s);
    if (tipo !== 'lluvia') { const l = ctx.createOscillator(), k = ctx.createGain(); l.frequency.value = tipo === 'mar' ? 0.13 : 0.07; k.gain.value = 0.05; l.connect(k); k.connect(g.gain); l.start(); n.push(l); }
    g.gain.setTargetAtTime(tipo === 'lluvia' ? 0.035 : 0.075, ctx.currentTime, 0.8);
  }
  amb = { g, n, id };
}
export const trueno = () => { ruido(0.25, 1.4, 110, 1.6); ruido(0.5, 1.8, 70, 1.4); };
export const burbuja = () => nota(500 + Math.random() * 700, 0, 0.05, 'sine', 0.07);
export const agua = () => { for (let i = 0; i < 6; i++) ruido(i * 0.12, 0.35, 1400 + i * 200, 0.22); };
