// Los 480 pares de ojos y cómo se dibujan. Un par = forma (20) × color (24). No cambiar el orden: el número identifica al par.
// forma: [nombre, alto/ancho, cuadratura, huevo, giro, pupila, ancho, alto, dibujo, rareza]
export const FORMAS = [
  ['Bolita', 1.12, 2, 0, 0, 'redonda', 0.46, 0.46, 'liso', 0], ['Frijol', 1.3, 2, 0.16, 0.12, 'ovalo', 0.36, 0.52, 'liso', 0], ['Huevo', 1.34, 2, -0.2, -0.1, 'redonda', 0.42, 0.42, 'liso', 0], ['Pastilla', 1.5, 3.4, 0, 0, 'ovalo', 0.4, 0.56, 'liso', 0],
  ['Botón', 1, 2, 0, 0, 'boton', 0.5, 0.5, 'anillo', 0], ['Agüita', 1.16, 2, 0, 0.1, 'redonda', 0.36, 0.36, 'remolino', 0], ['Gato', 1.18, 2, -0.08, -0.14, 'rendija', 0.22, 0.86, 'liso', 1], ['Cabra', 1.06, 2.2, 0, 0, 'barra', 0.66, 0.24, 'liso', 1],
  ['Dado', 1.08, 6, 0, 0.05, 'cuadro', 0.4, 0.4, 'liso', 1], ['Media luna', 1.2, 2, 0.1, 0, 'luna', 0.5, 0.5, 'liso', 1], ['Ponche', 1.12, 2, 0, 0, 'redonda', 0.34, 0.34, 'gajos', 1], ['Trébol', 1.14, 2.4, 0, 0, 'trebol', 0.5, 0.5, 'liso', 1],
  ['Pinta', 1.26, 2, 0.12, -0.12, 'redonda', 0.36, 0.36, 'puntos', 1], ['Bicolor', 1.2, 2.6, 0, 0, 'ovalo', 0.36, 0.5, 'mitad', 2], ['Diana', 1.06, 2, 0, 0, 'redonda', 0.26, 0.26, 'diana', 2], ['Doble', 1.22, 2, 0, 0, 'doble', 0.42, 0.62, 'liso', 2],
  ['Estrella', 1.14, 2, 0, 0, 'estrella', 0.56, 0.56, 'liso', 2], ['Flor', 1.12, 2, 0, 0, 'flor', 0.52, 0.52, 'anillo', 2], ['Ojo de gato', 1.2, 2, 0, 0.16, 'rendija', 0.2, 0.7, 'remolino', 3], ['Galaxia', 1.16, 2, 0, 0, 'redonda', 0.34, 0.34, 'galaxia', 3],
];
// color: [nombre, blanco del ojo, pupila, acento, rareza, blanco del otro ojo?, pupila del otro ojo?]
export const COLORES = [
  ['leche', '#fdfdf8', '#1440ff', '#b9c8ff', 0], ['limón', '#e9ff57', '#12813c', '#a9d400', 0], ['mandarina', '#ffb14a', '#5a1500', '#ff7a1c', 0], ['chicle', '#ffc0e4', '#d10a63', '#ff7cc3', 0], ['menta', '#a9ffdc', '#00705f', '#49e0b0', 0], ['cielo', '#a7e2ff', '#0b2f8f', '#4fb6f5', 0],
  ['crema', '#fff1c4', '#ff3b1f', '#ffd257', 0], ['lila', '#dcc6ff', '#5516b8', '#ab82ff', 0], ['sandía', '#ff8d8d', '#0b5f33', '#ff5468', 0], ['maíz', '#ffe04a', '#2a1a00', '#ffb800', 0], ['pistache', '#d3f59a', '#7a2b83', '#9fd24b', 1], ['hielo', '#e4faff', '#00a5c8', '#a0e8f7', 1],
  ['durazno', '#ffd0b0', '#a11f4c', '#ff9d78', 1], ['uva', '#b79bff', '#22005e', '#8a5cf6', 1], ['jade', '#6fe8b4', '#062b22', '#22b98a', 1], ['cobre', '#f2a473', '#3a0f2c', '#c8683a', 1], ['turquesa', '#5ff0ea', '#d4145a', '#19b9c4', 1], ['mostaza', '#f0c93a', '#1b3d8f', '#c99a10', 1],
  ['desigual', '#fff6d8', '#e02020', '#ffd76a', 2, '#fff6d8', '#1a5cff'], ['volteado', '#ffd23e', '#6d1ed4', '#ff9a3e', 2, '#c9a5ff', '#c77800'], ['neón', '#c8ff00', '#ff0a78', '#7dff4a', 2], ['humo', '#c9ced6', '#e6330f', '#8d96a3', 2], ['aurora', '#8cffd2', '#5a1be0', '#ff8ae0', 3, '#ffb3ec', '#007d78'], ['oro', '#ffdd7a', '#7a3d00', '#fff6cf', 3],
];
export const TOTAL = FORMAS.length * COLORES.length;
export const RAREZAS = ['Común', 'Poco común', 'Rara', 'Rarísima', 'Única'];
const PESO = [100, 40, 14, 5, 1.2];
export function par(n) {
  n = ((n | 0) % TOTAL + TOTAL) % TOTAL; const f = FORMAS[Math.floor(n / COLORES.length)], k = COLORES[n % COLORES.length], r = Math.min(4, f[9] + k[4]);
  return { n, nombre: `${f[0]} ${k[0]}`, rareza: r, alto: f[1], cua: f[2], huevo: f[3], giro: f[4], pup: f[5], pw: f[6], ph: f[7], dib: f[8], c: [[k[1], k[2]], [k[5] || k[1], k[6] || k[2]]], acento: k[3] };
}
/** Un par al azar según su rareza, sin repetir los de `no` mientras queden. */
export function sorteo(r = Math.random, no = []) {
  const s = new Set(no.length >= TOTAL ? [] : no); let t = 0; const l = []; for (let n = 0; n < TOTAL; n++) if (!s.has(n)) { t += PESO[par(n).rareza]; l.push([n, t]); }
  const x = r() * t; return l.find((q) => q[1] > x)?.[0] ?? l.at(-1)[0];
}

const T = Math.PI * 2;
function contorno(c, L, rx, ry) { c.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * T, u = Math.cos(a), v = Math.sin(a), p = 2 / L.cua, y = Math.sign(v) * Math.abs(v) ** p, x = Math.sign(u) * Math.abs(u) ** p * (1 + L.huevo * y); c.lineTo(x * rx, y * ry); } c.closePath(); }
function pupila(c, id, w, h, fondo) {
  c.beginPath();
  if (id === 'rendija') { c.moveTo(0, -h); c.quadraticCurveTo(w * 1.7, 0, 0, h); c.quadraticCurveTo(-w * 1.7, 0, 0, -h); }
  else if (id === 'barra' || id === 'cuadro') c.roundRect(-w, -h, w * 2, h * 2, Math.min(w, h) * 0.45);
  else if (id === 'corazon') { const s = Math.max(w, h) * 1.25; c.moveTo(0, s * 0.85); c.bezierCurveTo(-s * 1.5, -s * 0.15, -s * 0.75, -s * 1.15, 0, -s * 0.38); c.bezierCurveTo(s * 0.75, -s * 1.15, s * 1.5, -s * 0.15, 0, s * 0.85); }
  else if (id === 'estrella') for (let i = 0; i < 10; i++) { const a = i / 10 * T - T / 4, r = i % 2 ? 0.52 : 1.1; c.lineTo(Math.cos(a) * w * r, Math.sin(a) * h * r); }
  else if (id === 'trebol' || id === 'flor') { const n = id === 'flor' ? 5 : 3; for (let i = 0; i < n; i++) { const a = i / n * T - T / 4; c.moveTo(Math.cos(a) * w * 0.52 + w * 0.48, Math.sin(a) * h * 0.52); c.arc(Math.cos(a) * w * 0.52, Math.sin(a) * h * 0.52, w * 0.48, 0, T); } }
  else if (id === 'doble') { c.ellipse(0, -h * 0.5, w * 0.7, h * 0.4, 0, 0, T); c.moveTo(w * 0.7, h * 0.5); c.ellipse(0, h * 0.5, w * 0.7, h * 0.4, 0, 0, T); }
  else c.ellipse(0, 0, w, h, 0, 0, T);
  c.closePath(); c.fill(); c.fillStyle = fondo;
  if (id === 'luna') { c.beginPath(); c.arc(w * 0.42, -h * 0.28, w * 0.78, 0, T); c.fill(); }
  if (id === 'boton') for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.beginPath(); c.arc(x * w * 0.32, y * h * 0.32, w * 0.15, 0, T); c.fill(); }
  if (id === 'flor') { c.beginPath(); c.arc(0, 0, w * 0.26, 0, T); c.fill(); }
}
function dibujo(c, L, rx, ry, gx, gy, t) {
  c.fillStyle = c.strokeStyle = L.acento; const x = gx * 0.5, y = gy * 0.5;
  if (L.dib === 'anillo') { c.lineWidth = rx * 0.11; c.beginPath(); c.arc(gx, gy, rx * 0.68, 0, T); c.stroke(); }
  else if (L.dib === 'diana') for (const r of [0.86, 0.5]) { c.lineWidth = rx * 0.16; c.beginPath(); c.arc(gx, gy, rx * r, 0, T); c.stroke(); }
  else if (L.dib === 'gajos') for (let i = 0; i < 6; i++) { const a = i / 6 * T + t * 0.12; c.beginPath(); c.moveTo(x, y); c.arc(x, y, rx * 2.4, a, a + T / 12); c.fill(); }
  else if (L.dib === 'mitad') c.fillRect(-rx * 2, y, rx * 4, ry * 3);
  else if (L.dib === 'puntos' || L.dib === 'galaxia') { const n = L.dib === 'puntos' ? 16 : 34; for (let i = 0; i < n; i++) { const a = i * 2.4 + (n > 20 ? t * 0.1 : 0), r = Math.sqrt((i + 0.5) / n) * 1.05; c.beginPath(); c.arc(Math.cos(a) * r * rx + x * 0.4, Math.sin(a) * r * ry + y * 0.4, rx * (n > 20 ? 0.025 + (i % 4) * 0.018 : 0.1), 0, T); c.fill(); } }
  else if (L.dib === 'remolino') { c.save(); c.translate(x, y); c.rotate(-0.5 + Math.sin(t * 0.3) * 0.1); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-rx * 0.1, -ry * 1.5); c.bezierCurveTo(s * rx * 1.5, -ry * 0.5, -s * rx * 0.7, ry * 0.4, rx * 0.15, ry * 1.5); c.bezierCurveTo(-s * rx * 0.1, ry * 0.4, s * rx * 0.75, -ry * 0.4, -rx * 0.1, -ry * 1.5); c.fill(); } c.restore(); }
}
/** Dibuja un ojo centrado en (0,0). lado -1 izquierdo, 1 derecho. q: pose ya suavizada de ese ojo. */
export function ojo(c, L, lado, rx, ry, q, t = 0) {
  const [bl, pu] = L.c[lado < 0 ? 0 : 1]; c.save(); c.scale(q.sx ?? 1, q.sy ?? 1);
  if (q.a + q.b < 0.9) {
    c.save(); c.rotate(L.giro * -lado); contorno(c, L, rx, ry); c.clip(); c.rotate(L.giro * lado);
    if (q.nivel != null) { // batería: el ojo se llena
      c.fillStyle = '#262626'; c.fillRect(-rx * 2, -ry * 2, rx * 4, ry * 4); const y = ry - q.nivel * 2 * ry; c.fillStyle = q.nivel <= 0.2 ? '#ff3b30' : bl; c.beginPath(); c.moveTo(-rx * 1.4, ry * 1.4); for (let i = -14; i <= 14; i++) c.lineTo(i / 10 * rx, y + Math.sin(i * 0.5 + t * 3.2 + lado) * ry * 0.035); c.lineTo(rx * 1.4, ry * 1.4); c.fill();
    } else {
      c.fillStyle = bl; c.fillRect(-rx * 2, -ry * 2, rx * 4, ry * 4);
      if (q.mareo > 0.05) { c.strokeStyle = pu; c.lineWidth = rx * 0.13; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < 90; i++) { const a = i * 0.2, r = i / 90 * rx * 0.98; c.lineTo(Math.cos(a - t * 7 * lado) * r, Math.sin(a - t * 7 * lado) * r * ry / rx); } c.stroke(); }
      else {
        const k = q.p * rx, w = L.pw * k, h = L.ph * k, mx = rx * 0.95 - Math.min(w, rx * 0.7), my = ry * 0.95 - Math.min(h, ry * 0.7), gx = q.gx * mx, gy = q.gy * my; dibujo(c, L, rx, ry, gx, gy, t);
        c.save(); c.translate(gx, gy); c.fillStyle = q.amor > 0.5 ? '#ff1f4f' : pu; const lat = q.amor > 0.5 ? 1 + 0.12 * Math.max(0, Math.sin(t * 9)) : 1; pupila(c, q.amor > 0.5 ? 'corazon' : L.pup, w * lat, h * lat, bl); c.restore();
        c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.ellipse(gx * 0.86 - rx * 0.2, gy * 0.86 - rx * 0.24, rx * 0.1, rx * 0.075, -0.6, 0, T); c.fill();
      }
    }
    // párpados: negro sobre negro
    c.fillStyle = '#000'; const R = 2.2; if (q.a > 0.005 || Math.abs(q.ang) > 0.01) { const y = -ry + q.a * 2 * ry, d = q.ang * ry * lado; c.beginPath(); c.moveTo(-rx * R, -ry * R); c.lineTo(rx * R, -ry * R); c.lineTo(rx * R, y - d * R); c.quadraticCurveTo(0, y + ry * 0.1, -rx * R, y + d * R); c.fill(); }
    if (q.b > 0.005) { const y = ry - q.b * 2 * ry; c.beginPath(); c.moveTo(-rx * R, ry * R); c.lineTo(rx * R, ry * R); c.lineTo(rx * R, y + ry * 1.3 * q.curva); c.quadraticCurveTo(0, y - ry * 1.3 * q.curva, -rx * R, y + ry * 1.3 * q.curva); c.fill(); }
    c.restore();
  } else { c.strokeStyle = bl; c.lineWidth = rx * 0.13; c.lineCap = 'round'; const k = q.curva > 0.3 ? -1 : 1; c.beginPath(); c.moveTo(-rx * 0.72, -k * ry * 0.08); c.quadraticCurveTo(0, k * ry * 0.36, rx * 0.72, -k * ry * 0.08); c.stroke(); }
  c.restore();
}
export const NEUTRA = { a: 0, b: 0, ang: 0, curva: 0, p: 1, gx: 0, gy: 0, sx: 1, sy: 1, mareo: 0, amor: 0 };
/** Par quieto para el álbum. */
export function retrato(cv, n, tapado) {
  const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; cv.width = w * d; cv.height = h * d; const c = cv.getContext('2d'), L = par(n); c.scale(d, d);
  const rx = Math.min(w * 0.205, h * 0.4 / L.alto); for (const s of [-1, 1]) { c.save(); c.translate(w / 2 + s * rx * 1.1, h / 2); if (tapado) { c.fillStyle = '#3a3a3a'; c.rotate(L.giro * -s); contorno(c, L, rx, rx * L.alto); c.fill(); } else ojo(c, L, s, rx, rx * L.alto, { ...NEUTRA, gx: -s * 0.12, gy: 0.1 }); c.restore(); }
}
