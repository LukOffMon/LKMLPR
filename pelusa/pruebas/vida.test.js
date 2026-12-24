import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../assets/js/vida.js';
import * as G from '../assets/js/genes.js';

const t0 = new Date(2026, 2, 1, 10).getTime();
const cria = (x = {}) => V.nueva({ codigo: 'ABCD-2345', nombre: 'Nube', humano: 'Ana', ahora: t0, ...x });

test('abandonada vive 30 días, ni menos ni mucho más', () => {
  const s = cria(); V.avanzar(s, t0 + 400 * V.DIA);
  assert.ok(s.fin); assert.ok(s.hilo >= 30 && s.hilo < 33, String(s.hilo));
});
test('nunca pasa de 365 días y mejor cuidado es más vida', () => {
  const v = [0.33, 0.5, 1, 2, 3, 4].map(V.simular);
  v.forEach((d, i) => { assert.ok(d >= 30 && d <= 365); if (i) assert.ok(d >= v[i - 1]); });
  assert.equal(v.at(-1), 365); assert.ok(v[2] > 60 && v[2] < 160, String(v)); 
});
test('avanzar de golpe o por partes da casi lo mismo', () => {
  const a = cria(), b = cria(); V.avanzar(a, t0 + 5 * V.DIA);
  for (let i = 1; i <= 120; i++) V.avanzar(b, t0 + i * V.HORA);
  for (const k of ['sac', 'hig', 'ani', 'ene', 'sal', 'hilo']) assert.ok(Math.abs(a[k] - b[k]) < 0.5, k);
  assert.equal(a.nudos, b.nudos);
});
test('atrasar el reloj no regala vida', () => {
  const s = cria(); V.avanzar(s, t0 + 3 * V.DIA); const r = V.restante(s);
  V.avanzar(s, t0 + 1 * V.DIA); assert.ok(Math.abs(V.restante(s) - r) < 0.01);
});
test('el mismo código da la misma pelusa y su idioma no repite palabras', () => {
  assert.deepEqual(G.genes('ABCD-2345'), G.genes('ABCD-2345'));
  for (let i = 0; i < 500; i++) { const d = Object.values(G.idioma(G.nuevoCodigo())); assert.equal(new Set(d).size, G.CONCEPTOS.length); }
});
test('códigos inválidos se rechazan', () => {
  assert.equal(G.normalizarCodigo('abcd2345'), 'ABCD-2345');
  for (const x of ['', null, 'ABCD-234', 'ABCD-23O5', '<script>']) assert.equal(G.normalizarCodigo(x), null);
});
test('comida: descubre favorita y odiada, y rechaza si está llena o dormida', () => {
  const s = cria(), g = G.genes(s.codigo); s.sac = 20;
  assert.equal(V.comer(s, g.favorita).nuevo, true); assert.equal(V.comer(s, g.odiada).odia, true);
  s.sac = 99; assert.equal(V.comer(s, 'uva').ok, false);
  s.sac = 20; s.t = new Date(2026, 2, 2, 2).getTime(); assert.equal(V.comer(s, 'uva').ok, false);
});
test('con la abuela no sufre', () => {
  const s = cria(); V.dejarConAbuela(s, 7); V.avanzar(s, t0 + 6 * V.DIA);
  assert.ok(V.bienestar(s) > 65); assert.equal(V.dejarConAbuela(s, 7).ok, false);
});
test('palabras: se aprenden con reposo, no por repetir seguido', () => {
  const s = cria(); for (let i = 0; i < 9; i++) V.ensenar(s, 'chocolate');
  assert.equal(s.ensenadas[0].n, 1);
  for (let i = 0; i < 4; i++) { V.avanzar(s, s.t + V.HORA); V.ensenar(s, 'chocolate'); }
  assert.equal(V.pronuncia(s, s.ensenadas[0]), 'chocolate');
});
test('la carta y la herencia salen de lo vivido', () => {
  const s = cria(); V.contar(s, '¿?', 'Hoy vi el mar'); s.ensenadas.push({ p: 'mar', n: 5, t: 0 });
  V.avanzar(s, t0 + 400 * V.DIA); const a = V.ancestro(s);
  assert.match(a.carta.join(' '), /Hoy vi el mar/);
  const h = V.nueva({ codigo: 'WXYZ-6789', nombre: 'Dos', ahora: t0, hebra: { codigo: a.codigo, nombre: a.nombre, palabra: a.palabra } });
  assert.ok(V.entiende(h, 'hola')); assert.equal(h.ensenadas[0].p, 'mar');
});
import * as C from '../assets/js/contexto.js';
import { limpiar, leerVisita, enlaceVisita } from '../assets/js/guardado.js';
test('lugares: casa, conocido, nuevo y viaje', () => {
  const L = [], casa = { lat: 21.88, lon: -102.29 };
  assert.equal(C.ubicar(L, casa, 0).tipo, 'casa');
  assert.equal(C.ubicar(L, { lat: 21.95, lon: -102.29 }, 1).tipo, 'nuevo');
  assert.equal(C.ubicar(L, { lat: 21.951, lon: -102.291 }, 2).tipo, 'conocido');
  const v = C.ubicar(L, { lat: 19.43, lon: -99.13 }, 3); assert.equal(v.tipo, 'viaje'); assert.ok(v.km > 380 && v.km < 460);
});
test('contexto: clima, batería, hora y estación producen reacciones', () => {
  const k = C.reacciones({ hora: 2, linea: false, bat: { nivel: 0.1, cargando: false }, cl: { temp: 5, viento: 50, tipo: 'tormenta' }, fecha: 'cumple' }).map((r) => r.clave);
  for (const x of ['bat-baja', 'tormenta', 'frio', 'viento', 'madrugada', 'sinred', 'fecha-cumple']) assert.ok(k.includes(x), x);
  assert.equal(C.estacion(new Date(2026, 6, 1), -34), 'invierno'); assert.equal(C.estacion(new Date(2026, 6, 1), 20), 'verano');
  assert.equal(C.tipoClima(95), 'tormenta'); assert.equal(C.tipoClima(80), 'lluvia'); assert.equal(C.tipoClima(0), 'despejado');
});
test('guardado: sobrevive ida y vuelta, y limpia datos hostiles', () => {
  const s = cria(); V.avanzar(s, t0 + 12 * V.DIA);
  assert.deepEqual(limpiar(JSON.parse(JSON.stringify({ viva: s }))).viva, JSON.parse(JSON.stringify(s)));
  const m = limpiar({ viva: { codigo: 'ABCD-2345', hilo: 9e9, sac: 'x', accesorio: 'nope' }, amigas: 'no', botones: NaN });
  assert.equal(m.viva.hilo, 365); assert.equal(m.viva.accesorio, null); assert.deepEqual(m.amigas, []);
  assert.equal(limpiar(null).viva, null); assert.equal(leerVisita('#visita=%E0%A4%A'), null);
  const v = leerVisita(new URL(enlaceVisita(cria({ nombre: 'Ñu ~ é' }), 'https://a.b/pelusa/app/')).hash); assert.equal(v.codigo, 'ABCD-2345');
});
