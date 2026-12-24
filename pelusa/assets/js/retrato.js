// Tarjeta de recuerdo: imagen lista para guardar o compartir.
import { retrato as dibuja } from './criatura.js';
import { genes, descripcion } from './genes.js';
import { fecha, dias } from './dom.js';
export const tonosDe = (hebra) => (hebra ? genes(hebra.codigo).color.tonos : null);

export async function tarjeta({ codigo, nombre, humano, nacio, fin, dias: d, canas = 0, tam = 1, ropa, peinado, hebra, frase }) {
  await Promise.all([document.fonts.load('80px Caprasimo'), document.fonts.load('600 30px Barlow')]).catch(() => {});
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), g = genes(codigo);
  c.fillStyle = '#2b4a8b'; c.fillRect(0, 0, W, H);
  c.lineWidth = 1.6; for (let i = -H; i < W; i += 6) { c.strokeStyle = i % 12 ? 'rgba(255,255,255,.07)' : 'rgba(8,16,48,.16)'; c.beginPath(); c.moveTo(i, H); c.lineTo(i + H * 0.5, 0); c.stroke(); }
  c.strokeStyle = '#f2a32c'; c.lineWidth = 6; c.setLineDash([24, 14]); c.lineCap = 'round'; c.strokeRect(36, 36, W - 72, H - 72); c.setLineDash([]);
  const k = document.createElement('canvas'); k.width = 940; k.height = 800; dibuja(k, g, { densidad: 1.6, canas, tam, ropa, peinado, mechon: tonosDe(hebra), base: 0.88 }); c.drawImage(k, 70, 70, 940, 800);
  c.fillStyle = '#f5f8fc'; c.fillRect(110, 890, W - 220, 360); c.strokeStyle = '#d8322b'; c.lineWidth = 5; c.setLineDash([16, 10]); for (const x of [130, W - 130]) { c.beginPath(); c.moveTo(x, 905); c.lineTo(x, 1235); c.stroke(); } c.setLineDash([]);
  c.textAlign = 'center'; c.fillStyle = '#16224a'; const cabe = (t, f, px, y) => { do c.font = `${f.replace('$', px)}`; while (c.measureText(t).width > 740 && (px -= 2) > 18); c.fillText(t, W / 2, y); };
  cabe(nombre, '$px Caprasimo', 92, 990); cabe(descripcion(g), '600 $px Barlow', 34, 1050);
  cabe(fin ? `Del ${fecha(nacio, { day: 'numeric', month: 'short', year: 'numeric' })} al ${fecha(fin, { day: 'numeric', month: 'short', year: 'numeric' })}` : `Nació el ${fecha(nacio, { day: 'numeric', month: 'long', year: 'numeric' })}`, '600 $px Barlow', 34, 1100);
  cabe(frase || `${dias(d)} en el bolsillo${humano ? ' de ' + humano : ''}`, '600 $px Barlow', 34, 1150); cabe(`Pelusa ${codigo}`, '700 $px Barlow', 30, 1212);
  return new Promise((r) => cv.toBlob((b) => r(new File([b], `${nombre.replace(/[^\p{L}\p{N}-]+/gu, '-') || 'pelusa'}.png`, { type: 'image/png' })), 'image/png'));
}
export async function entregar(file, titulo) {
  if (file.type !== 'text/calendar' && navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file], title: titulo }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
