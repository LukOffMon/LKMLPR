// Motor de vida. Funciones puras sobre el estado: sin DOM, sin red y sin reloj propio.
import { genes, azar, COMIDAS, CONCEPTOS, COSQUILLAS } from './genes.js';

export const MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA;
export const HILO_INICIAL = 30, HILO_MAX = 365;
const PASO = 10 * MIN;
const lim = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));

export const NIVELES = [
  [0, 'Apenas se conocen'], [30, 'Se reconocen'], [90, 'Se tienen confianza'], [200, 'Amigas'],
  [400, 'Uña y mugre'], [800, 'Inseparables'], [1500, 'Del mismo hilo'],
];

export function nueva({ codigo, nombre, humano = '', dormir = 23, despertar = 7, hebra = null, ahora }) {
  const g = genes(codigo);
  const s = {
    v: 1, codigo, nombre, humano, dormir, despertar, nacio: ahora, t: ahora,
    hilo: HILO_INICIAL, dia: 0, suma: 0, n: 0, historial: [],
    sac: 62, hig: 88, ani: 70, ene: 85, sal: 100, nudos: 0,
    carino: 0, carinoHoy: 0, temple: { ...g.temple }, luz: null, abuela: null, abuelaUsada: -999,
    comidas: [], dulcesHoy: 0, teT: 0, visita: ahora, hallazgoT: ahora,
    oidas: {}, sabe: {}, ensenadas: [], recuerdos: [], diario: [], ropa: {}, peinado: null, lugar: 'bolsillo', trucos: {}, antojos: null, banoT: 0, suenoDia: 0, hebra, fin: null,
  };
  if (esNoche(s, ahora)) s.luz = { on: true, hasta: ahora + HORA }; // recién llegada: se queda despierta un rato
  if (hebra) {
    s.oidas.hola = 9;
    if (hebra.palabra) s.ensenadas.push({ p: hebra.palabra, n: 6, de: hebra.nombre });
  }
  anotar(s, ahora, `${nombre} apareció en tu bolsillo.` + (hebra ? ` Trae tejida una hebra de ${hebra.nombre}.` : ''), 'hito');
  return s;
}

export function anotar(s, t, txt, tipo = 'nota') {
  s.diario.push({ t, txt, tipo });
  if (s.diario.length > 400) s.diario.splice(1, s.diario.length - 400);
}

export const edad = (s, t = s.t) => ((s.fin || t) - s.nacio) / DIA;
export const restante = (s, t = s.t) => Math.max(0, s.hilo - edad(s, t));
export function etapa(s) {
  if (edad(s) >= 3 && restante(s) <= 7) return 'canosa';
  const e = edad(s);
  return e < 3 ? 'mota' : e < 10 ? 'borlita' : 'pelusa';
}
export const NOMBRE_ETAPA = { mota: 'Mota', borlita: 'Borlita', pelusa: 'Pelusa', canosa: 'Canosa' };
export const tamano = (s) => 0.58 + 0.42 * Math.min(1, edad(s) / 14);

export function nivel(s) {
  let i = 0;
  while (i + 1 < NIVELES.length && s.carino >= NIVELES[i + 1][0]) i++;
  const sig = NIVELES[i + 1];
  return { i, nombre: NIVELES[i][1], avance: sig ? (s.carino - NIVELES[i][0]) / (sig[0] - NIVELES[i][0]) : 1 };
}

export function esNoche(s, t) {
  const d = new Date(t), h = d.getHours() + d.getMinutes() / 60;
  return s.dormir > s.despertar ? h >= s.dormir || h < s.despertar : h >= s.dormir && h < s.despertar;
}
// luz: {on, hasta} es una decisión tuya que manda sobre su horario durante un rato.
export function dormida(s, t = s.t) {
  if (s.luz && t < s.luz.hasta) return !s.luz.on;
  return esNoche(s, t);
}
export const conAbuela = (s, t = s.t) => !!(s.abuela && t < s.abuela);
export const enferma = (s) => s.sal < 45;
export const bienestar = (s) => 0.3 * s.sac + 0.2 * s.hig + 0.3 * s.ani + 0.1 * s.ene + 0.1 * s.sal;
// Cuánto hilo gana un día según su bienestar promedio. Vida total = 30 / (1 - ganancia), hasta 365.
const CURVA = [[10, 0], [25, 0.3], [65, 0.73], [82, 0.88], [86, 0.94], [92, 1]];
export function calidad(prom) {
  if (prom <= CURVA[0][0]) return 0;
  for (let i = 1; i < CURVA.length; i++) {
    const [x0, y0] = CURVA[i - 1], [x1, y1] = CURVA[i];
    if (prom <= x1) return y0 + ((prom - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 1;
}

/** Adelanta la vida hasta `ahora`. Devuelve lo que pasó mientras tanto. */
export function avanzar(s, ahora) {
  const ev = [];
  if (s.fin) return ev;
  if (ahora < s.t) { // reloj atrasado: no se castiga ni se regala tiempo
    if (s.t - ahora > 2 * HORA) { const d = s.t - ahora; mover(s, d); }
    return ev;
  }
  while (s.t < ahora && !s.fin) {
    const dt = Math.min(PASO, ahora - s.t);
    paso(s, dt, ev);
  }
  return ev;
}
function mover(s, d) {
  for (const k of ['t', 'nacio', 'visita', 'hallazgoT', 'teT']) s[k] -= d;
  if (s.abuela) s.abuela -= d;
  if (s.luz) s.luz.hasta -= d;
}

function paso(s, dt, ev) {
  const h = dt / HORA, zz = dormida(s), ab = conAbuela(s);
  s.t += dt;
  if (ab) {
    s.sac += (78 - s.sac) * 0.1 * h * 6; s.hig += (80 - s.hig) * 0.05 * h * 6;
    s.ani += (66 - s.ani) * 0.05 * h * 6; s.sal = lim(s.sal + 2 * h); s.nudos = 0;
    s.ene = lim(s.ene + (zz ? 100 / 7 : -100 / 19) * h);
  } else {
    s.sac = lim(s.sac - (100 / 22) * h * (zz ? 0.35 : 1));
    s.hig = lim(s.hig - (100 / 84) * h);
    s.ani = lim(s.ani - (100 / 30) * h * (s.lugar === genes(s.codigo).raza.lugar ? 0.88 : 1) * (zz ? 0.1 : 1) * (s.sac < 25 || s.hig < 25 ? 1.5 : 1));
    s.ene = lim(s.ene + (zz ? 100 / 7 : -100 / 19) * h);
    if (s.hig < 45 && s.nudos < 5) {
      const k = Math.floor(s.t / HORA);
      if (k !== Math.floor((s.t - dt) / HORA) && azar(s.codigo + k)() < 0.14) s.nudos++;
    }
    const mal = (s.sac < 12 ? 1 : 0) + (s.nudos >= 3 ? 1 : 0) + (s.hig < 8 ? 0.5 : 0);
    s.sal = lim(s.sal + (mal ? -2.4 * mal : 1.6) * h);
  }
  s.suma += bienestar(s) * dt; s.n += dt;

  const e = edad(s);
  if (Math.floor(e) > s.dia) {
    const q = ab ? Math.max(0.85, calidad(s.suma / s.n)) : calidad(s.suma / s.n);
    s.hilo = Math.min(HILO_MAX, s.hilo + q);
    s.historial.push(Math.round(q * 100));
    s.dia = Math.floor(e); s.suma = 0; s.n = 0; s.carinoHoy = 0; s.dulcesHoy = 0;
    if (s.t - s.visita > 3 * DIA) s.carino = Math.max(0, s.carino - 3);
    hitos(s, ev);
  }
  if (edad(s) >= s.hilo) {
    s.fin = Math.round(s.nacio + s.hilo * DIA);
    anotar(s, s.fin, `${s.nombre} se deshiló. Vivió ${Math.round(s.hilo)} días.`, 'hito');
    ev.push({ tipo: 'fin' });
  }
}

function hitos(s, ev) {
  const d = s.dia, di = (txt, clave) => { anotar(s, s.t, txt, 'hito'); ev.push({ tipo: 'hito', txt, clave }); };
  if (d === 3) di(`${s.nombre} ya es una borlita.`, 'borlita');
  if (d === 10) di(`${s.nombre} creció: ya es toda una pelusa.`, 'pelusa');
  if (d && d % 30 === 0) di(d === 30 ? `${s.nombre} cumplió un mes contigo.` : `${s.nombre} cumplió ${d / 30} meses contigo.`, 'cumplemes');
  if (d === 100) di(`Cien días juntos.`, 'cien');
  const r = restante(s);
  if (r <= 7 && r > 6 && d >= 3) di(`A ${s.nombre} le salieron canas. Le queda como una semana de hilo.`, 'canosa');
  if (r <= 1 && r > 0) di(`A ${s.nombre} le queda un día de hilo.`, 'ultimo');
}

// ---------- Lo que haces con ella ----------

export function querer(s, pts) {
  const antes = nivel(s).i, p = Math.min(pts, Math.max(0, 22 - s.carinoHoy));
  s.carino += p; s.carinoHoy += p;
  const n = nivel(s);
  if (n.i > antes) anotar(s, s.t, `Subió su vínculo: ${n.nombre.toLowerCase()}.`, 'vinculo');
  return n.i > antes ? n : null;
}
const templar = (s, k, d) => { s.temple[k] = lim(s.temple[k] + d, -1, 1); };
const descubrir = (s, k, txt) => { if (s.sabe[k]) return false; s.sabe[k] = s.t; anotar(s, s.t, txt, 'descubri'); return true; };

export function comer(s, id) {
  const g = genes(s.codigo), c = COMIDAS.find((x) => x.id === id);
  if (dormida(s)) return { ok: false, razon: 'Está dormida.' };
  if (s.sac > 93) return { ok: false, razon: 'Ya está llena.', dice: 'enojo' };
  const ult = s.comidas.slice(-2), rep = ult.length === 2 && ult.every((x) => x === id);
  const r = { ok: true, dice: 'rico', fav: false, odia: false };
  if (id === g.odiada) {
    s.sac = lim(s.sac + c.sac * 0.3); s.ani = lim(s.ani - 8); r.odia = true; r.dice = 'guacala';
    r.nuevo = descubrir(s, 'odiada', `Descubriste que no soporta: ${c.nombre.toLowerCase()}.`);
  } else {
    s.sac = lim(s.sac + c.sac);
    if (id === g.favorita) {
      s.ani = lim(s.ani + (rep ? 3 : 10)); r.fav = true;
      r.nuevo = descubrir(s, 'favorita', `Descubriste su comida favorita: ${c.nombre.toLowerCase()}.`);
    } else if (!rep) s.ani = lim(s.ani + 3);
    else r.aburrida = true;
    r.nivel = querer(s, r.fav ? 3 : 1.5);
  }
  if (c.dulce && ++s.dulcesHoy > 3) { s.sal = lim(s.sal - 9); r.empacho = true; }
  if (!s.sabe.comio) { s.sabe.comio = s.t; anotar(s, s.t, `Su primera comida: ${c.nombre.toLowerCase()}.`); }
  s.comidas = [...s.comidas, id].slice(-6);
  return r;
}

/** Peinar: `f` es la fracción de pelaje recorrida en este gesto (0 a 1). */
export function peinar(s, f) {
  const antes = s.hig;
  s.hig = lim(s.hig + f * 26);
  if (antes < 97) { s.ani = lim(s.ani + f * 5); return querer(s, f * 1.6); }
  return null;
}
export function desenredar(s) { s.nudos = Math.max(0, s.nudos - 1); s.ani = lim(s.ani + 3); s.sal = lim(s.sal + 4); return querer(s, 1.5); }

/** Acariciar: `seg` segundos de caricia. */
export function acariciar(s, seg) {
  if (s.ani < 88) s.ani = lim(s.ani + seg * 1.6);
  templar(s, 'mimosa', seg * 0.0012);
  return querer(s, seg * 0.12);
}
export function cosquillas(s, zona) {
  const g = genes(s.codigo);
  if (zona !== g.cosquillas) return null;
  s.ani = lim(s.ani + 6); templar(s, 'traviesa', 0.01);
  const z = COSQUILLAS.find((x) => x.id === zona).nombre;
  return { nuevo: descubrir(s, 'cosquillas', `Descubriste que tiene cosquillas en ${z}.`) };
}
export function abrazar(s) {
  s.ani = lim(s.ani + 14); templar(s, 'mimosa', 0.03);
  if (!s.sabe.abrazo) { s.sabe.abrazo = s.t; anotar(s, s.t, 'Su primer abrazo.', 'hito'); }
  return querer(s, 4);
}
export function jugar(s, juego, puntos) {
  const b = lim(puntos, 0, 100);
  s.ani = lim(s.ani + 12 + b * 0.16); s.ene = lim(s.ene - 6); s.sac = lim(s.sac - 2);
  templar(s, juego === 'eco' ? 'platicadora' : 'traviesa', 0.025);
  const botones = 1 + Math.floor(b / 20);
  return { botones, nivel: querer(s, 3 + b * 0.02) };
}
export function te(s) {
  if (s.t - s.teT < 3 * HORA) return { ok: false, razon: 'Ya tomó té. Dale otro en un rato.' };
  if (s.sal > 85) return { ok: false, razon: 'Se siente bien, no necesita té.' };
  s.teT = s.t; s.sal = lim(s.sal + 35);
  return { ok: true, nivel: querer(s, 3) };
}
export function sacudir(s) { s.ani = lim(s.ani - 5); templar(s, 'traviesa', 0.015); }
export function susto(s) { s.ani = lim(s.ani - 2); templar(s, 'valiente', 0.012); }
export function luz(s, on) {
  // Apagar cuando le toca estar despierta es una siesta; prender de noche la desvela un rato.
  if (on === !esNoche(s, s.t)) { s.luz = null; return; }
  s.luz = { on, hasta: s.t + (on ? 1 : 2) * HORA };
  if (on) s.ani = lim(s.ani - 4);
}
export function dejarConAbuela(s, dias) {
  if (edad(s) - s.abuelaUsada < 30) return { ok: false, razon: `La abuela puede otra vez en ${Math.ceil(30 - (edad(s) - s.abuelaUsada))} días.` };
  s.abuela = s.t + dias * DIA; s.abuelaUsada = edad(s);
  anotar(s, s.t, `Se quedó con la abuela ${dias} ${dias === 1 ? 'día' : 'días'}.`);
  return { ok: true };
}
export function recogerDeAbuela(s) { s.abuela = null; s.visita = s.t; }

// ---------- Idioma ----------

/** La oíste decir algo y le atinaste a lo que quería. A la tercera, ya entiendes la palabra. */
export function entender(s, concepto) {
  const n = (s.oidas[concepto] = (s.oidas[concepto] || 0) + 1);
  if (n !== 3) return false;
  anotar(s, s.t, `Entendiste una palabra: «${genes(s.codigo).idioma[concepto]}» es «${CONCEPTOS.find((c) => c[0] === concepto)[1]}».`, 'palabra');
  querer(s, 3);
  return true;
}
export const entiende = (s, c) => (s.oidas[c] || 0) >= 3;

export function ensenar(s, palabra) {
  const p = palabra.trim().toLowerCase().slice(0, 18);
  if (!p) return null;
  let e = s.ensenadas.find((x) => x.p === p);
  if (!e) {
    if (s.ensenadas.length >= 12) return { lleno: true };
    s.ensenadas.push((e = { p, n: 0, t: 0 }));
    anotar(s, s.t, `Le empezaste a enseñar «${p}».`, 'palabra');
  }
  const cuenta = s.t - (e.t || 0) > 20 * MIN; // repetir seguido no cuenta: necesita dejarla reposar
  if (cuenta) { e.n++; e.t = s.t; querer(s, 2); templar(s, 'platicadora', 0.03); }
  if (cuenta && e.n === 5) anotar(s, s.t, `Ya dice «${p}» perfecto.`, 'hito');
  return { e, cuenta };
}
/** Cómo le sale una palabra según cuánto la ha practicado. */
export function pronuncia(s, e) {
  if (e.n >= 5) return e.p;
  const r = azar(s.codigo + e.p), suyas = ['p', 'm', 'ñ', 't', 'b', 'ch'], fallas = [1, 0.75, 0.5, 0.3, 0.15][e.n] ?? 0.15;
  return e.p.replace(/ch|ll|rr|[bcdfghjklmnñpqrstvwxyz]/g, (c) => { const a = r(), b = r(); return a < fallas ? suyas[Math.floor(b * 6)] : c; });
}

export function contar(s, pregunta, respuesta) {
  s.recuerdos.push({ t: s.t, q: pregunta, a: respuesta.trim().slice(0, 280) });
  s.ani = lim(s.ani + 8); templar(s, 'platicadora', 0.04);
  return querer(s, 5);
}
export const yaContoHoy = (s) => { const u = s.recuerdos.at(-1); return !!u && new Date(u.t).toDateString() === new Date(s.t).toDateString(); };

// ---------- Qué siente ahora ----------

export function necesidad(s) {
  if (s.fin || dormida(s) || conAbuela(s)) return null;
  if (enferma(s)) return 'malita';
  if (s.sac < 35) return 'hambre';
  if (s.nudos || s.hig < 40) return 'peine';
  if (s.ene < 18) return 'sueno';
  if (s.ani < 45) return 'jugar';
  return null;
}
export function humor(s) {
  if (dormida(s)) return 'dormida';
  if (enferma(s)) return 'enferma';
  if (s.ani < 30 || s.sac < 15) return 'triste';
  if (s.ene < 18) return 'cansada';
  return s.ani > 78 ? 'contenta' : 'normal';
}

// ---------- Despedida ----------

export function carta(s) {
  const g = genes(s.codigo), d = Math.round(s.hilo), L = [];
  const fav = COMIDAS.find((c) => c.id === g.favorita).nombre.toLowerCase();
  const q = s.historial.length ? s.historial.reduce((a, b) => a + b, 0) / s.historial.length : 0;
  L.push(`${s.humano ? s.humano + ':' : 'Hola:'}`);
  L.push(`Se me acabó el hilo. Fueron ${d} días en tu bolsillo.`);
  if (s.sabe.favorita) L.push(`Gracias por darte cuenta de que lo mío era ${/a$/.test(fav.split(' ')[0]) ? 'la' : 'el'} ${fav}.`);
  if (s.sabe.cosquillas) L.push('Fuiste la única persona que supo dónde me daban cosquillas.');
  const w = s.ensenadas.filter((e) => e.n >= 3 && !e.de).at(-1);
  if (w) L.push(`Me llevo la palabra que me enseñaste: «${w.p}».`);
  const rec = [...s.recuerdos].sort((a, b) => b.a.length - a.a.length)[0];
  if (rec) L.push(`Todavía me acuerdo de cuando me contaste: «${rec.a.length > 110 ? rec.a.slice(0, 107).trimEnd() + '…' : rec.a}».`);
  if (q < 25) L.push('Hubo muchos días en que no te vi. Los que sí viniste los guardé todos.');
  else if (d >= HILO_MAX) L.push('Un año entero. No hay hilo más largo que este.');
  L.push(`Te dejo una hebra. Si un día llega otra, téjesela: así le cuento cómo se dice hola.`);
  L.push(`${g.idioma.quiero[0].toUpperCase()}${g.idioma.quiero.slice(1)}.`);
  return L;
}
export function ancestro(s) {
  const w = s.ensenadas.filter((e) => e.n >= 3).at(-1);
  return { codigo: s.codigo, nombre: s.nombre, humano: s.humano, nacio: s.nacio, fin: s.fin, dias: Math.round(s.hilo),
    vinculo: nivel(s).nombre, palabra: w ? w.p : null, carta: carta(s), recuerdos: s.recuerdos, diario: s.diario.slice(-60),
    ropa: s.ropa, peinado: s.peinado, hebra: s.hebra };
}

/** Vida estimada con cierto número de visitas al día. Usa este mismo motor, sin atajos. */
export function simular(visitas) {
  const ini = new Date(2026, 0, 5, 9).getTime();
  const s = nueva({ codigo: 'PELU-SA22', nombre: 'x', ahora: ini });
  const cada = visitas >= 1 ? 1 : Math.round(1 / visitas), n = Math.max(1, Math.round(visitas));
  const horas = { 1: [18], 2: [9, 20], 3: [8, 14, 21], 4: [8, 12, 17, 21] }[n];
  const base = new Date(2026, 0, 5).getTime();
  for (let d = 0; !s.fin && d < 400; d++) {
    if (d % cada) continue;
    for (const h of horas) {
      avanzar(s, base + d * DIA + h * HORA);
      if (s.fin) break;
      const g = genes(s.codigo);
      for (const c of COMIDAS) if (!c.dulce && c.id !== g.odiada && s.sac < 88) comer(s, c.id);
      while (s.nudos) desenredar(s);
      peinar(s, 1); acariciar(s, 15); jugar(s, 'migas', 60); te(s);
    }
  }
  if (!s.fin) avanzar(s, base + 500 * DIA);
  return Math.round(s.hilo);
}
