// Lo que cambia cada día (antojos y sueños) y lo que se junta con el tiempo (trucos e insignias). Funciones puras.
import { genes, azar, COMIDAS, RAZAS, CONCEPTOS } from './genes.js';
import { LUGARES } from './lugares.js';
import { NIVELES, nivel, edad, anotar, querer, entiende, MIN } from './vida.js';

export const claveDia = (t) => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
export const JUEGOS = [['migas', 'Lluvia de migas', 'Muévela para que coma y esquive alfileres.'], ['brincos', 'Brincos', 'Toca para saltar los botones y agarrar hilo.'], ['baile', 'Baile', 'Toca al ritmo de su propia canción.'], ['pares', 'Pares', 'Destapa los parches y encuentra las parejas.'], ['eco', 'Eco', 'Repite lo que dice en su idioma.'], ['escondite', 'Escondite', 'Adivina en cuál bolsillo quedó.']];
const minus = (x) => x[0].toLowerCase() + x.slice(1);

// ---------- Antojos: tres al día. No cumplirlos no tiene castigo. ----------
/** `D` son las cosas de la casa (lugares que ya abrió, ropa). Cambian a la medianoche local. */
export function antojos(s, D) {
  const k = claveDia(s.t); if (s.antojos?.dia === k) return s.antojos;
  const r = azar(s.codigo + 'antojo' + k), g = genes(s.codigo), de = (l) => l[Math.floor(r() * l.length)], sit = LUGARES.filter((l) => D.sitios.includes(l.id) && l.id !== s.lugar), c = de(COMIDAS.filter((x) => x.id !== g.odiada)), j = de(JUEGOS), l = de(sit.length ? sit : LUGARES.slice(0, 1));
  const L = [['comer', c.id, `Comer ${minus(c.nombre)}`], ['jugar', j[0], `Jugar ${minus(j[1])}`], ['lugar', l.id, `Ir a ${minus(l.nombre)}`], ['abrazo', '', 'Un abrazo largo'], ['peine', '', 'Que la peines bien'], ['cancion', '', 'Que cante su canción contigo'], ['bano', '', 'Un baño con burbujas'], ['caricia', '', 'Que la acaricies un rato'], ['platica', '', 'Que le cuentes algo'], ['truco', '', 'Practicar un truco']];
  if (D.ropa.length) L.push(['vestir', '', 'Cambiarse de ropa']);
  const el = []; while (el.length < 3) { const x = L.splice(Math.floor(r() * L.length), 1)[0]; el.push({ tipo: x[0], dato: x[1], txt: x[2], ok: false }); }
  s.antojos = { dia: k, l: el, av: {} }; return s.antojos;
}
/** Avisa que pasó algo. Devuelve el antojo cumplido (o null) y si con ese se completaron los tres. */
export function cumplir(s, D, tipo, dato = '', cuanto = 1, meta = 1) {
  const A = antojos(s, D), a = A.l.find((x) => !x.ok && x.tipo === tipo && (!x.dato || x.dato === dato)); if (!a) return null;
  A.av[tipo] = (A.av[tipo] || 0) + cuanto; if (A.av[tipo] < meta) return null;
  a.ok = true; s.ani = Math.min(100, s.ani + 6); const todos = A.l.every((x) => x.ok), botones = todos ? 14 : 4; D.botones += botones; D.cuenta.antojos = (D.cuenta.antojos || 0) + 1; if (todos) D.cuenta.completos = (D.cuenta.completos || 0) + 1;
  return { a, todos, botones, nivel: querer(s, 3) };
}

// ---------- Trucos: salen mejor con práctica y con reposo ----------
export const TRUCOS = [['saluda', 'Saludar', 'saluda', 1.8, 0], ['salta', 'Brincar', 'feliz', 1.2, 0], ['gira', 'Dar vueltas', 'gira', 1.4, 1], ['baila', 'Bailar', 'baila', 3, 2], ['muertito', 'Hacerse la muerta', 'muertito', 2.6, 3]].map(([id, nombre, gesto, seg, niv]) => ({ id, nombre, gesto, seg, niv }));
export const SABE = 5;
export function practicar(s, id, azarr = Math.random()) {
  const q = TRUCOS.find((x) => x.id === id), e = (s.trucos[id] ||= { n: 0, t: 0 });
  if (nivel(s).i < q.niv) return { ok: false, razon: `Primero tienen que llegar a «${NIVELES[q.niv][1].toLowerCase()}».` };
  if (s.ene < 10) return { ok: false, razon: 'Está muy cansada para practicar.' };
  const cuenta = e.n < SABE && s.t - e.t > 10 * MIN, sale = e.n >= SABE || azarr < 0.25 + e.n * 0.16; s.ene = Math.max(0, s.ene - 1.5); if (sale) s.ani = Math.min(100, s.ani + 3);
  let nuevo = false, niv = null; if (cuenta) { e.n++; e.t = s.t; niv = querer(s, 1.5); s.temple.traviesa = Math.min(1, s.temple.traviesa + 0.01); if (e.n === SABE) { nuevo = true; anotar(s, s.t, `Aprendió un truco: ${q.nombre.toLowerCase()}.`, 'hito'); } }
  return { ok: true, sale, cuenta, nuevo, e, nivel: niv };
}

// ---------- Baño ----------
export function banar(s) {
  const nuevo = s.t - (s.banoT || 0) > 10 * 3600e3, z = genes(s.codigo).raza.id, ama = ['ranita', 'pinguina', 'ajolota', 'nubosa'].includes(z), odia = ['michi', 'leonina', 'diablilla'].includes(z);
  s.hig = 100; s.nudos = 0; s.banoT = s.t; s.ani = Math.max(0, Math.min(100, s.ani + (odia ? -2 : ama ? 12 : 6)));
  if (!s.sabe.bano) { s.sabe.bano = s.t; anotar(s, s.t, odia ? 'Su primer baño. No le pareció.' : 'Su primer baño.'); }
  return { ama, odia, nivel: nuevo ? querer(s, 2.5) : null };
}

// ---------- Sueños: uno por noche, hechos con lo que ha vivido ----------
export function sueno(s, D) {
  const k = claveDia(s.t); if (s.suenoDia === k) return null; const r = azar(s.codigo + 'sueno' + k), de = (l) => l[Math.floor(r() * l.length)], g = genes(s.codigo), op = [], com = COMIDAS.find((c) => c.id === (s.comidas.at(-1) || g.favorita)).nombre.toLowerCase();
  op.push([`que llovía ${com} y nadie traía paraguas`, 'comida'], [`que tú cabías en su bolsillo`, 'tu'], [`que ${de(LUGARES).nombre.toLowerCase()} era de lana`, 'lugar'], ['que volaba, pero bajito, por si acaso', 'vuela']);
  if (D.amigas.length) { const n = de(D.amigas).nombre; op.push([`que ella y ${n} ponían una tienda de botones`, 'amiga'], [`que ${n} hablaba español y daba clases`, 'amiga']); }
  if (s.ensenadas.length) { const p = de(s.ensenadas).p; op.push([`que «${p}» era una persona y le caía bien`, 'palabra'], [`que todo el mundo saludaba diciendo «${p}»`, 'palabra']); }
  if (s.hebra) op.push([`con ${s.hebra.nombre}. Dice que está bien y que te saluda`, 'hebra']); if (s.recuerdos.length) op.push(['con lo que le contaste. Salía mejor', 'recuerdo']);
  if (s.sac < 30) op.push(['que un sándwich gigante la dejaba en visto', 'comida']);
  const [txt, tipo] = de(op); s.suenoDia = k; D.cuenta.suenos = (D.cuenta.suenos || 0) + 1; anotar(s, s.t, `Soñó ${txt}.`, 'sueno'); return { txt: `Soñó ${txt}.`, tipo };
}

// ---------- Insignias ----------
const cu = (D, k) => D.cuenta[k] || 0, sabidos = (s) => CONCEPTOS.filter(([c]) => entiende(s, c)).length;
export const INSIGNIAS = [
  ['primera', 'Primer día', 'Pasa un día completo con ella.', '#8fd0f2', 'sol', (s) => edad(s) >= 1], ['semana', 'Una semana', 'Lleguen juntos a los 7 días.', '#97c777', 'cuaderno', (s) => edad(s) >= 7], ['mes', 'Un mes', 'Lleguen a los 30 días.', '#f2a32c', 'luna', (s) => edad(s) >= 30], ['cien', 'Cien días', 'Lleguen a los 100 días.', '#f283b0', 'carrete', (s) => edad(s) >= 100], ['ano', 'El carrete completo', 'Que viva los 365 días.', '#fbcf4e', 'abrazo', (s, D) => (s && edad(s) >= 364.9) || D.costurero.some((c) => c.dias >= 365)],
  ['paladar', 'Buen paladar', 'Descubre su comida favorita.', '#e9584b', 'comida', (s) => s.sabe.favorita], ['jaja', 'Punto débil', 'Encuentra dónde tiene cosquillas.', '#fbcf4e', 'mano', (s) => s.sabe.cosquillas], ['palabra', 'Primera palabra', 'Entiende una palabra suya.', '#a88be2', 'platicar', (s) => sabidos(s) >= 1], ['bilingue', 'Bilingüe', 'Entiende sus 16 palabras.', '#2f8f86', 'platicar', (s) => sabidos(s) >= CONCEPTOS.length], ['maestra', 'Le enseñaste a hablar', 'Que diga perfecto una palabra tuya.', '#8fd0f2', 'sonido', (s) => s.ensenadas.some((e) => e.n >= 5 && !e.de)],
  ['confianza', 'Confianza', 'Lleguen a «Se tienen confianza».', '#f283b0', 'abrazo', (s) => nivel(s).i >= 2], ['mugre', 'Uña y mugre', 'Lleguen a «Uña y mugre».', '#97c777', 'abrazo', (s) => nivel(s).i >= 4], ['hilo', 'Del mismo hilo', 'Lleguen al vínculo más alto.', '#d8322b', 'carrete', (s) => nivel(s).i >= 6],
  ['limpia', 'Rechinando', 'Báñala cinco veces.', '#8fd0f2', 'bano', (s, D) => cu(D, 'banos') >= 5], ['nudos', 'Paciencia', 'Desenreda diez nudos.', '#f2a32c', 'peine', (s, D) => cu(D, 'nudos') >= 10], ['antojo', 'Consentidora', 'Cúmplele diez antojos.', '#f283b0', 'corazon', (s, D) => cu(D, 'antojos') >= 10], ['lista', 'Lista completa', 'Cumple los tres antojos de un día.', '#97c777', 'corazon', (s, D) => cu(D, 'completos') >= 1],
  ['juego', 'Juguetona', 'Jueguen los seis juegos.', '#fbcf4e', 'jugar', (s, D) => JUEGOS.every((j) => j[0] in D.records)], ['migas', 'Ni una miga', 'Atrapa 30 en Lluvia de migas.', '#e8b26c', 'comida', (s, D) => D.records.migas >= 30], ['alto', 'Patas de resorte', 'Llega a 25 en Brincos.', '#a88be2', 'movimiento', (s, D) => D.records.brincos >= 25], ['ritmo', 'Oído de peluche', 'Atina el 90% en Baile.', '#f283b0', 'nota', (s, D) => D.records.baile >= 90],
  ['truco', 'Con maña', 'Enséñale un truco.', '#8fd0f2', 'mano', (s) => Object.values(s.trucos).some((e) => e.n >= SABE)], ['circo', 'Todo un circo', 'Enséñale los cinco trucos.', '#d8322b', 'mano', (s) => TRUCOS.every((q) => s.trucos[q.id]?.n >= SABE)], ['ropero', 'Ropero lleno', 'Junta ocho prendas.', '#2f8f86', 'percha', (s, D) => D.ropa.length >= 8], ['turista', 'Turista', 'Abre los siete lugares.', '#97c777', 'ubicacion', (s, D) => D.sitios.length >= LUGARES.length],
  ['amiga', 'Buena anfitriona', 'Recibe una visita.', '#f2a32c', 'sobre', (s, D) => D.amigas.length >= 1], ['cosas', 'Bolsillos llenos', 'Junta los doce hallazgos.', '#e8b26c', 'boton', (s, D) => Object.keys(D.coleccion).length >= 12], ['ojo', 'Buen ojo', 'Conoce 12 razas.', '#a88be2', 'lupa', (s, D) => Object.keys(D.razas).length >= 12], ['pelusologa', 'Pelusóloga', 'Conoce las 25 razas.', '#fbcf4e', 'lupa', (s, D) => RAZAS.every((z) => D.razas[z.id])],
  ['hebra', 'Hilo con hilo', 'Teje la hebra de otra pelusa.', '#d8322b', 'carrete', (s) => !!s.hebra],
].map(([id, nombre, como, color, icono, si]) => ({ id, nombre, como, color, icono, si }));
export function nuevasInsignias(s, D) { const n = INSIGNIAS.filter((i) => !D.insignias[i.id] && i.si(s, D)); for (const i of n) { D.insignias[i.id] = s.t; D.botones += 5; anotar(s, s.t, `Ganaron un parche: ${i.nombre}.`, 'hito'); } return n; }
