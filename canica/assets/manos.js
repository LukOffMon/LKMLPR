// Lee un gesto en los 21 puntos de una mano. Coordenadas ya corregidas por la proporción de la imagen; y crece hacia abajo.
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function gesto(m) {
  if (!m || m.length < 21) return null; const mu = m[0], palma = d(mu, m[9]) || 1e-6;
  const abierto = (b) => d(m[b + 3], mu) > d(m[b + 1], mu) * 1.12 && d(m[b + 3], m[b]) > palma * 0.55, cerrado = (b) => d(m[b + 3], mu) < d(m[b + 1], mu) * 1.03;
  const A = [5, 9, 13, 17].map(abierto), C = [5, 9, 13, 17].map(cerrado), pulgar = d(m[4], m[5]) > palma * 0.55 && d(m[4], m[17]) > d(m[3], m[17]), v = (m[4].y - m[2].y) / (d(m[4], m[2]) || 1e-6);
  if (A[1] && C[0] && C[2] && C[3]) return 'groseria'; if (A[0] && A[1] && C[2] && C[3]) return d(m[8], m[12]) > palma * 0.28 ? 'paz' : null; if (A.every(Boolean)) return 'hola'; if (A[0] && C[1] && C[2] && C[3]) return 'apunta';
  if (C.every(Boolean)) { if (pulgar && v < -0.72) return 'pulgar'; if (pulgar && v > 0.72) return 'pulgarabajo'; return pulgar ? null : 'puno'; } return null;
}
