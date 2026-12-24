// Todo vive en el navegador (localStorage). Nada se manda a ningún servidor.
import { normalizarCodigo, genes, CONCEPTOS, COMIDAS } from './genes.js';
import { ACCESORIOS, ropaDe } from './ropa.js';
import { LUGARES } from './lugares.js';
const K = 'pelusa.v1', KR = 'pelusa.v1.respaldo';

export const vacio = () => ({
  v: 1, viva: null, costurero: [], amigas: [], botones: 10, coleccion: {}, telas: ['rayado'], tela: 'rayado', ropa: [],
  humano: { nombre: '', dormir: 23, despertar: 7, cumple: '' }, lugares: [], vistas: {}, clima: null, zona: null,
  sitios: ['bolsillo', 'ventana', 'cuarto'], razas: {}, insignias: {}, records: {}, cuenta: {},
  ajustes: { sonido: true, ambiente: true, vibra: true, movimiento: false, ruido: false, ubicacion: false },
});

const num = (x, d, a = -Infinity, b = Infinity) => (typeof x === 'number' && isFinite(x) ? Math.max(a, Math.min(b, x)) : d);
const txt = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');
const arr = (x, n) => (Array.isArray(x) ? x.slice(-n) : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const nums = (x) => Object.fromEntries(Object.entries(obj(x)).filter(([k, v]) => k.length < 40 && k !== '__proto__' && typeof v === 'number').slice(0, 200));
const accOk = (x) => (ACCESORIOS.some((a) => a.id === x) ? x : null);

const lugarOk = (x) => (LUGARES.some((l) => l.id === x) ? x : 'bolsillo');
const limpiarRopa = (x) => ropaDe(typeof x?.ropa === 'object' && x.ropa ? x.ropa : x?.accesorio); // antes era una sola prenda
const limpiarPeinado = (l) => (Array.isArray(l) && l.length === 162 ? l.map((x) => Math.round(num(x, 0, -100, 100))) : null);
function limpiarAntojos(a) { a = obj(a); const l = arr(a.l, 3).map((x) => ({ tipo: txt(x?.tipo, 12), dato: txt(x?.dato, 20), txt: txt(x?.txt, 60), ok: !!x?.ok })); return l.length === 3 ? { dia: num(a.dia, 0), l, av: nums(a.av) } : null; }
function limpiarHebra(h) {
  const c = normalizarCodigo(obj(h).codigo);
  return c ? { codigo: c, nombre: txt(h.nombre, 18), palabra: txt(h.palabra, 18) || null } : null;
}
function limpiarRec(l) { return arr(l, 800).map((r) => ({ t: num(r?.t, 0), q: txt(r?.q, 160), a: txt(r?.a, 280) })).filter((r) => r.a); }
function limpiarDiario(l) { return arr(l, 400).map((r) => ({ t: num(r?.t, 0), txt: txt(r?.txt, 240), tipo: txt(r?.tipo, 12) })).filter((r) => r.txt); }

function limpiarViva(s) {
  const codigo = normalizarCodigo(obj(s).codigo); if (!codigo) return null;
  const g = genes(codigo), t = num(s.t, Date.now()), tm = obj(s.temple);
  return {
    v: 1, codigo, nombre: txt(s.nombre, 18) || 'Pelusa', humano: txt(s.humano, 24), dormir: num(s.dormir, 23, 0, 23), despertar: num(s.despertar, 7, 0, 23),
    nacio: num(s.nacio, t, 0, t), t, hilo: num(s.hilo, 30, 30, 365), dia: num(s.dia, 0, 0, 366), suma: num(s.suma, 0, 0), n: num(s.n, 0, 0),
    historial: arr(s.historial, 366).map((x) => num(x, 0, 0, 100)),
    ...Object.fromEntries(['sac', 'hig', 'ani', 'ene', 'sal'].map((k) => [k, num(s[k], 60, 0, 100)])), nudos: Math.round(num(s.nudos, 0, 0, 5)),
    carino: num(s.carino, 0, 0, 9999), carinoHoy: num(s.carinoHoy, 0, 0, 99),
    temple: Object.fromEntries(Object.keys(g.temple).map((k) => [k, num(tm[k], g.temple[k], -1, 1)])),
    luz: s.luz ? { on: !!s.luz.on, hasta: num(s.luz.hasta, 0) } : null, abuela: s.abuela ? num(s.abuela, 0) : null, abuelaUsada: num(s.abuelaUsada, -999),
    comidas: arr(s.comidas, 6).filter((c) => COMIDAS.some((x) => x.id === c)), dulcesHoy: num(s.dulcesHoy, 0, 0, 99), teT: num(s.teT, 0), visita: num(s.visita, t), hallazgoT: num(s.hallazgoT, t),
    oidas: Object.fromEntries(CONCEPTOS.map(([c]) => [c, num(obj(s.oidas)[c], 0, 0, 999)]).filter((x) => x[1])), sabe: nums(s.sabe),
    ensenadas: arr(s.ensenadas, 12).map((e) => ({ p: txt(e?.p, 18), n: num(e?.n, 0, 0, 99), t: num(e?.t, 0), ...(e?.de ? { de: txt(e.de, 18) } : {}) })).filter((e) => e.p),
    recuerdos: limpiarRec(s.recuerdos), diario: limpiarDiario(s.diario), ropa: limpiarRopa(s), peinado: limpiarPeinado(s.peinado), lugar: lugarOk(s.lugar), antojos: limpiarAntojos(s.antojos), banoT: num(s.banoT, 0), suenoDia: num(s.suenoDia, 0),
    trucos: Object.fromEntries(Object.entries(obj(s.trucos)).filter(([k]) => ['saluda', 'salta', 'gira', 'baila', 'muertito'].includes(k)).map(([k, e]) => [k, { n: num(e?.n, 0, 0, 5), t: num(e?.t, 0) }])),
    hebra: limpiarHebra(s.hebra), fin: s.fin ? num(s.fin, t) : null,
  };
}
export function limpiar(x) {
  const b = vacio(); x = obj(x); const h = obj(x.humano), a = obj(x.ajustes);
  return {
    ...b, viva: x.viva ? limpiarViva(x.viva) : null,
    costurero: arr(x.costurero, 60).map((c) => (normalizarCodigo(c?.codigo) ? {
      codigo: normalizarCodigo(c.codigo), nombre: txt(c.nombre, 18), humano: txt(c.humano, 24), nacio: num(c.nacio, 0), fin: num(c.fin, 0), dias: num(c.dias, 30, 0, 366), vinculo: txt(c.vinculo, 40),
      palabra: txt(c.palabra, 18) || null, carta: arr(c.carta, 14).map((l) => txt(l, 400)), recuerdos: limpiarRec(c.recuerdos), diario: limpiarDiario(c.diario), ropa: limpiarRopa(c), peinado: limpiarPeinado(c.peinado), hebra: limpiarHebra(c.hebra) } : null)).filter(Boolean),
    amigas: arr(x.amigas, 60).map(limpiarAmiga).filter(Boolean),
    botones: Math.round(num(x.botones, 10, 0, 99999)), coleccion: nums(x.coleccion), telas: [...new Set(['rayado', ...arr(x.telas, 12).map((t) => txt(t, 20))])], tela: txt(x.tela, 20) || 'rayado', ropa: [...new Set(arr(x.ropa, 60).filter(accOk))],
    sitios: [...new Set([...b.sitios, ...arr(x.sitios, 20).filter((l) => LUGARES.some((q) => q.id === l))])], razas: nums(x.razas), insignias: nums(x.insignias), records: nums(x.records), cuenta: nums(x.cuenta),
    humano: { nombre: txt(h.nombre, 24), dormir: num(h.dormir, 23, 0, 23), despertar: num(h.despertar, 7, 0, 23), cumple: /^\d\d-\d\d$/.test(h.cumple) ? h.cumple : '' },
    lugares: arr(x.lugares, 40).map((l) => ({ lat: num(l?.lat, NaN, -90, 90), lon: num(l?.lon, NaN, -180, 180), casa: !!l?.casa, veces: num(l?.veces, 1), t: num(l?.t, 0) })).filter((l) => !isNaN(l.lat) && !isNaN(l.lon)),
    vistas: nums(x.vistas), zona: txt(x.zona, 60) || null,
    clima: x.clima && typeof x.clima === 'object' ? { t: num(x.clima.t, 0), temp: num(x.clima.temp, 20), viento: num(x.clima.viento, 0), tipo: txt(x.clima.tipo, 12) } : null,
    ajustes: Object.fromEntries(Object.keys(b.ajustes).map((k) => [k, typeof a[k] === 'boolean' ? a[k] : b.ajustes[k]])),
  };
}
export function limpiarAmiga(a) {
  const codigo = normalizarCodigo(obj(a).codigo);
  return codigo ? { codigo, nombre: txt(a.nombre, 18) || 'Pelusa', humano: txt(a.humano, 24), dias: Math.round(num(a.dias, 0, 0, 366)), veces: num(a.veces, 1, 1, 9999), t: num(a.t, 0) } : null;
}

// Modo de prueba (la app jugable del sitio): nada se lee ni se guarda.
let prueba = null;
export const modoPrueba = (d) => { prueba = d; };
export function cargar() {
  if (prueba) return prueba;
  for (const k of [K, KR]) { try { const s = localStorage.getItem(k); if (s) return limpiar(JSON.parse(s)); } catch { /* dañado: se intenta el respaldo */ } }
  return vacio();
}
let ultResp = 0;
export function guardar(d) {
  if (prueba) return true;
  try {
    const s = JSON.stringify(d); localStorage.setItem(K, s);
    if (Date.now() - ultResp > 60e3) { ultResp = Date.now(); localStorage.setItem(KR, s); }
    return true;
  } catch { return false; }
}
export const alCambiarFuera = (cb) => addEventListener('storage', (e) => { if (e.key === K) cb(); });
export function borrarTodo() { localStorage.removeItem(K); localStorage.removeItem(KR); }

export function exportar(d) { return new File([JSON.stringify({ app: 'pelusa', ...d })], `${(d.viva?.nombre || 'mi-pelusa').replace(/[^\p{L}\p{N}-]+/gu, '-')}.pelusa.json`, { type: 'application/json' }); }
export async function importar(file) {
  if (file.size > 4e6) throw new Error('grande');
  const x = JSON.parse(await file.text()); if (x.app !== 'pelusa') throw new Error('otro');
  return limpiar(x);
}

// Visitas: la pelusa viaja completa dentro del enlace, después del # (esa parte nunca llega a un servidor).
export function enlaceVisita(s, base) {
  const dat = [s.codigo, s.nombre, s.humano, Math.floor(s.dia)].map((x) => encodeURIComponent(String(x).replace(/~/g, '-'))).join('~');
  return new URL('./#visita=' + dat, base).href;
}
export function leerVisita(hash) {
  const m = /^#visita=(.+)$/.exec(hash || ''); if (!m) return null;
  try { const [codigo, nombre, humano, dias] = m[1].split('~').map(decodeURIComponent); return limpiarAmiga({ codigo, nombre, humano, dias: +dias, t: Date.now() }); } catch { return null; }
}
