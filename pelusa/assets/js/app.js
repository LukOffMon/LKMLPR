import { genes, COMIDAS, CONCEPTOS, COSQUILLAS, descripcion, caracter, azar } from './genes.js';
import * as V from './vida.js';
import { Criatura, retrato, ACCESORIOS } from './criatura.js';
import { activar, silenciar, hablar, fx, ronronear, vibrar, permitirVibrar, nota as tonito } from './sonido.js';
import * as C from './contexto.js';
import * as G from './guardado.js';
import { COMIDA, UI, HALLAZGOS } from './iconos.js';
import { h, $, fecha, dias } from './dom.js';
import * as J from './juegos.js';
import { tarjeta, entregar, tonosDe } from './retrato.js';
import { PREGUNTAS } from './preguntas.js';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
let salto = LOCAL ? +(new URLSearchParams(location.search).get('salto') || 0) * V.DIA : 0; // solo para pruebas locales
const ahora = () => Date.now() + salto;
let D = G.cargar(), s = D.viva, g = s && genes(s.codigo), K = null;
const ctx = { bat: null, lugar: null, volvioACasa: false, zona: false, temblor: 0 };
const TELAS = [['rayado', 'Rayado', 0], ['cuadros', 'Cuadros', 20], ['lunares', 'Lunares', 25], ['mezclilla', 'Mezclilla', 30], ['pana', 'Pana', 35], ['franela', 'Franela', 45]];
const guardar = () => { D.viva = s; if (!G.guardar(D)) tostar('Tu navegador no dejó guardar. Haz una copia en Ajustes.'); };

// ---------- Avisos y hojas ----------
let tT;
function tostar(t) { const e = $('#tostada'); e.textContent = t; try { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } catch { /* sin popover */ } requestAnimationFrame(() => e.classList.add('ve')); clearTimeout(tT); tT = setTimeout(() => { e.classList.remove('ve'); setTimeout(() => { try { e.hidePopover(); } catch { /* ya cerrada */ } }, 220); }, 3400); }
// El foco entra al diálogo, no a su primer botón
const abrir = (d) => { d.tabIndex = -1; d.setAttribute('autofocus', ''); d.showModal(); d.focus(); };
function hoja(titulo, cuerpo, { llena = false } = {}) {
  const d = h('dialog', { clase: llena ? 'llena' : 'hoja', 'aria-label': titulo }, h('div', { clase: 'cab' }, h('h2', {}, titulo), h('button', { clase: 'ico', svg: UI.cerrar, 'aria-label': 'Cerrar', onclick: () => d.close() })), cuerpo);
  d.addEventListener('close', () => { d.remove(); if (K && !document.querySelector('dialog[open]')) K.oculta = false; pintar(); }); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  $('#dialogos').append(d); abrir(d); if (llena && K) K.oculta = true; return d;
}

// ---------- Hablar ----------
let voz = null, tG, tAuto = {}, adivinado = {};
function decir(c, nota = '', { palabra = null, seg = 5.5, gesto, animo = 0 } = {}) {
  if (!s || !K) return;
  const w = palabra || g.idioma[c], sabe = palabra || V.entiende(s, c), sig = CONCEPTOS.find((x) => x[0] === c)?.[1];
  voz = { c: palabra ? null : c, t: Date.now() };
  $('#g-voz').textContent = w;
  const n = $('#g-nota'); n.textContent = '';
  if (!palabra && sabe) n.append(h('span', {}, `«${sig}»`));
  if (nota) n.append(h('span', {}, nota));
  if (!palabra && !sabe && !(Date.now() - (adivinado[c] || 0) < 6e5)) n.append(h('span', { clase: 'adivina' }, '¿Qué dijo?'));
  $('#globo').classList.add('ve'); clearTimeout(tG); tG = setTimeout(() => $('#globo').classList.remove('ve'), seg * 1000);
  if (gesto) K.hacer(gesto, 1.6);
  hablar(w, g, { animo, edad: V.tamano(s), alAbrir: (v) => { K.boca = v; } });
  // Lo que se entiende por el momento también enseña, sin prisa.
  if (!palabra && ['rico', 'guacala', 'hola', 'gracias', 'cosquillas', 'enojo', 'adios', 'feliz'].includes(c) && Date.now() - (tAuto[c] || 0) > 6e5) { tAuto[c] = Date.now(); aprende(c); }
}
function aprende(c) { if (V.entender(s, c)) { fx.logro(); tostar(`Ya entiendes «${g.idioma[c]}»: ${CONCEPTOS.find((x) => x[0] === c)[1]}.`); guardar(); } }
const acerto = (...cs) => { if (voz && cs.includes(voz.c) && Date.now() - voz.t < 45e3) { aprende(voz.c); voz = null; } };
const subio = (n) => { if (n) { setTimeout(() => { fx.logro(); K.hacer('amor', 2); K.soltar('corazon', 7); tostar(`Su vínculo creció: ${n.nombre.toLowerCase()}.`); }, 700); } };

function adivinar() {
  const c = voz?.c; if (!c || V.entiende(s, c)) return;
  const r = Math.random, otras = CONCEPTOS.filter((x) => x[0] !== c).sort(() => r() - 0.5).slice(0, 2), op = [...otras, CONCEPTOS.find((x) => x[0] === c)].sort(() => r() - 0.5);
  adivinado[c] = Date.now();
  const d = hoja(`¿Qué quiere decir «${g.idioma[c]}»?`, [h('p', { clase: 'sub' }, 'Fíjate en cómo está y qué acaba de pasar.'), h('div', { clase: 'opc' }, op.map((o) => h('button', { onclick: (e) => {
    const ok = o[0] === c; e.target.classList.add(ok ? 'si' : 'no'); d.querySelectorAll('.opc button').forEach((b) => { b.disabled = true; });
    if (ok) { aprende(c); K.hacer('feliz'); K.saltar(0.7); fx.bien(); } else { K.hacer('risa'); fx.mal(); }
    guardar(); setTimeout(() => { d.close(); tostar(ok ? 'Sí, eso dijo.' : 'No era eso. Sigue escuchándola.'); }, 750);
  } }, o[1])))]);
}

// ---------- Pantalla ----------
const NEC = [['sac', 'Comida'], ['hig', 'Pelaje'], ['ani', 'Ánimo'], ['ene', 'Energía']];
function armar() {
  $('#nec').append(...NEC.map(([k, n]) => h('li', { id: 'n-' + k }, h('span', {}, n), h('div', { clase: 'punt', role: 'meter', 'aria-label': n, 'aria-valuemin': 0, 'aria-valuemax': 100 }, Array.from({ length: 8 }, () => h('i'))))));
  const A = [['comida', 'Comida', abrirComida], ['peine', 'Peinar', alternarPeine], ['jugar', 'Jugar', abrirJuegos], ['platicar', 'Platicar', abrirPlatica], ['cuaderno', 'Cuaderno', () => abrirCuaderno()]];
  $('#acc').append(...A.map(([id, n, f]) => h('button', { id: 'a-' + id, svg: UI[id], onclick: () => { activar(); fx.toque(); f(); } }, n)));
  $('#i-carrete').innerHTML = UI.carrete; $('#b-abrazo').innerHTML = UI.abrazo; $('#b-te').innerHTML = UI.taza; $('#b-regalo').innerHTML = UI.boton;
  $('#b-luz').onclick = () => { activar(); const d = V.dormida(s); V.luz(s, d); fx.luz(); if (!d) acerto('sueno'); decir(d ? 'enojo' : 'sueno', d ? 'La despertaste.' : 'Se está acomodando.'); hecho(); };
  $('#b-te').onclick = () => { activar(); const r = V.te(s); if (!r.ok) return tostar(r.razon); acerto('malita'); K.hacer('come', 1.6); decir('gracias', 'Se tomó todo el té.'); subio(r.nivel); hecho(); };
  $('#b-regalo').onclick = darRegalo; $('#b-hilo').onclick = abrirHilo; $('#b-nombre').onclick = () => abrirCuaderno('ella'); $('#globo').onclick = adivinar;
  abrazoBoton(); gestos();
}

const CIELO = { madrugada: ['#0c1436', '#22305f', '#fff'], manana: ['#7fb9e6', '#fbd9a0', '#16224a'], tarde: ['#4f9bdc', '#b9dcf5', '#16224a'], noche: ['#151d49', '#4a4187', '#fff'] };
function pintar() {
  if (!s || !K) return;
  const t = ahora(), H = new Date(t).getHours(), parte = C.parteDelDia(H), dor = V.dormida(s), cl = climaVigente();
  $('#app').dataset.parte = parte; $('#app').classList.toggle('dormida', dor); $('#forro').dataset.tela = D.tela;
  let ce = CIELO[parte]; if (cl && ['lluvia', 'tormenta', 'nublado', 'niebla', 'nieve'].includes(cl.tipo) && (parte === 'manana' || parte === 'tarde')) ce = cl.tipo === 'tormenta' ? ['#3c4763', '#76839f', '#fff'] : ['#93a5bd', '#d3dce8', '#16224a'];
  const b = $('#boca').style; b.setProperty('--c1', ce[0]); b.setProperty('--c2', ce[1]); b.setProperty('--ct', ce[2]);
  $('#cielo-izq').textContent = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit' }).format(t);
  const der = $('#cielo-der'); der.textContent = ''; const pon = (svg, x) => der.append(h('span', { svg }, x || ''));
  if (cl) pon({ despejado: H >= 7 && H < 19 ? UI.sol : UI.luna, lluvia: UI.lluvia, tormenta: UI.lluvia, nieve: UI.nieve, nublado: UI.nube, niebla: UI.nube }[cl.tipo], ` ${cl.temp}°`); else pon(H >= 7 && H < 19 ? UI.sol : UI.luna);
  if (ctx.lugar?.km > 2) pon(UI.ubicacion, `a ${ctx.lugar.km} km de casa`);
  if (ctx.bat?.cargando) pon(UI.carga); else if (ctx.bat && ctx.bat.nivel <= 0.2) pon(UI.bateria);
  $('#lluvia').classList.toggle('ve', !!cl && ['lluvia', 'tormenta'].includes(cl.tipo));
  $('#nombre').textContent = s.nombre; $('#etapa').textContent = V.conAbuela(s) ? 'Con la abuela' : `${V.NOMBRE_ETAPA[V.etapa(s)]}, ${dias(Math.floor(V.edad(s, t)))}`;
  $('#hilo').textContent = `Hilo: ${dias(Math.max(1, Math.ceil(V.restante(s, t))))}`;
  for (const [k] of NEC) { const li = $('#n-' + k), n = Math.max(s[k] > 1 ? 1 : 0, Math.round(s[k] / 12.5)); li.classList.toggle('bajo', s[k] < 35); li.querySelectorAll('i').forEach((e, i) => e.classList.toggle('si', i < n)); li.querySelector('.punt').setAttribute('aria-valuenow', Math.round(s[k])); }
  $('#b-luz').innerHTML = dor ? UI.sol : UI.luna; $('#b-luz').setAttribute('aria-label', dor ? 'Prender la luz' : 'Apagar la luz');
  $('#b-te').hidden = s.sal > 70 || dor; $('#b-regalo').hidden = !hayRegalo(); $('#a-platicar').classList.toggle('punto', !V.yaContoHoy(s) && !dor);
  K.humor = V.humor(s); K.oscuro = parte === 'noche' || parte === 'madrugada';
  const r = V.restante(s); K.poner({ tam: V.tamano(s), canas: V.etapa(s) === 'canosa' ? Math.min(0.8, 0.25 + (7 - r) * 0.08) : 0, nudos: s.nudos, suciedad: Math.max(0, (62 - s.hig) / 62), accesorio: s.accesorio });
  K.tiembla = cl && cl.temp <= 10 && s.accesorio !== 'bufanda' && !dor ? 0.7 : V.enferma(s) ? 0.5 : 0;
  fantasma(t);
}
function hecho() { V.avanzar(s, ahora()); s.visita = s.t; pintar(); guardar(); }

/** 1 y 2 de noviembre: una de las que ya no están se asoma. */
function fantasma(t) {
  const hay = C.fechaEspecial(new Date(t)) === 'muertos' && D.costurero.length, e = $('#fantasma');
  if (!hay) return e?.remove(); if (e) return;
  const a = D.costurero[new Date(t).getHours() % D.costurero.length], c = h('canvas', { id: 'fantasma', 'aria-label': `${a.nombre} vino de visita`, role: 'img', estilo: 'position:absolute;left:4%;top:34%;width:38%;height:34%;opacity:.42;pointer-events:none' });
  $('.escena').prepend(c); retrato(c, genes(a.codigo), { humor: 'normal', densidad: 0.6, accesorio: a.accesorio });
  setTimeout(() => decir('hola', `${a.nombre} vino a visitarla hoy.`), 3500);
}

// ---------- Tocar, peinar, abrazar ----------
let peine = false;
function alternarPeine() { peine = !peine; $('#a-peine').setAttribute('aria-pressed', peine); $('#lienzo').classList.toggle('peine', peine); if (peine) tostar(s.nudos ? 'Pasa el dedo varias veces sobre cada nudo.' : 'Arrastra el dedo por su pelaje.'); }
function gestos() {
  const cv = $('#lienzo'); let u = null, acCar = 0, zona = null, zT = 0, ultR = 0, ultFx = 0, ultG = 0;
  const pt = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.addEventListener('pointerdown', (e) => { activar(); cv.setPointerCapture(e.pointerId); const [x, y] = pt(e); u = { x, y, t: performance.now(), rec: 0 }; K.mirar(x, y); if (!V.dormida(s) && K.tocar(x, y, 0, 0)) K.vap = -1; });
  cv.addEventListener('pointermove', (e) => {
    const [x, y] = pt(e); if (!u) { if (e.pointerType === 'mouse') K.mirar(x, y); return; }
    const dx = x - u.x, dy = y - u.y, dist = Math.hypot(dx, dy), t = performance.now(), dt = Math.min(0.1, (t - u.t) / 1000); u = { x, y, t, rec: u.rec + dist };
    K.mirar(x, y); const r = K.tocar(x, y, dx, dy, peine); if (!r || dist < 0.5) return;
    if (peine) {
      subio(V.peinar(s, dist / (K.R * 16)));
      if (r.nudo) { r.nudo.vida -= dist / (K.R * 5); K.vr += (Math.random() - 0.5) * 0.5; if (r.nudo.vida <= 0) { K.nudos.splice(K.nudos.indexOf(r.nudo), 1); V.desenredar(s); K.poner({ nudos: s.nudos }); fx.bien(); vibrar(30); K.soltar('pelo', 6); acerto('peine'); if (!V.dormida(s)) decir('gracias', s.nudos ? `Quedan ${s.nudos} nudos.` : 'Ya no tiene nudos.', { gesto: 'feliz' }); guardar(); } }
      if (t - ultFx > 95) { ultFx = t; fx.peine(); vibrar(6); if (Math.random() < 0.25 && s.hig < 96) K.soltar('pelo', 1); }
    } else {
      acCar += dt; ronronear(1);
      if (acCar > 0.5) { subio(V.acariciar(s, acCar)); acerto('quiero', 'triste'); acCar = 0; if (Math.random() < 0.22) K.soltar('corazon', 1); }
      if (r.zona === zona) zT += dt; else { zona = r.zona; zT = 0; }
      if (zT > 1.1 && dist > 5 && t - ultR > 7000 && !V.dormida(s)) { const c = V.cosquillas(s, zona); if (c) { ultR = t; zT = 0; decir('cosquillas', c.nuevo ? `Tiene cosquillas en ${COSQUILLAS.find((q) => q.id === zona).nombre}.` : '', { gesto: 'risa', animo: 1 }); vibrar([20, 40, 20, 40, 20]); if (c.nuevo) fx.logro(); } }
    }
    if (t - ultG > 5000) { ultG = t; s.visita = s.t; pintar(); guardar(); }
  });
  const suelta = () => { if (u && u.rec < 8 && !V.dormida(s)) { const n = (cv._n = (performance.now() - (cv._t || 0) < 1500 ? cv._n || 0 : 0) + 1); cv._t = performance.now(); if (n >= 6) { cv._n = 0; decir('enojo', 'Ya, ya. Mejor acaríciala.', { gesto: 'enojo', animo: -1 }); } else { fx.toque(); K.parpT = 0.16; if (n === 1 && Math.random() < 0.4) K.saltar(0.5); } } u = null; ronronear(0); pintar(); guardar(); };
  cv.addEventListener('pointerup', suelta); cv.addEventListener('pointercancel', suelta);
}
function abrazoBoton() {
  const b = $('#b-abrazo'), an = $('#anillo'), ci = an.firstElementChild; let id = null, t0 = 0, lat;
  const dar = () => { subio(V.abrazar(s)); acerto('miedo', 'triste', 'quiero'); K.hacer('amor', 2.4); K.soltar('corazon', 8); vibrar([60, 90, 80]); decir('quiero', '', { animo: 0.5 }); hecho(); };
  const alto = () => { cancelAnimationFrame(id); id = null; clearInterval(lat); an.classList.remove('ve'); ronronear(0); };
  b.addEventListener('pointerdown', (e) => {
    activar(); e.preventDefault(); b.setPointerCapture(e.pointerId); const r = b.getBoundingClientRect(), p = $('.escena').getBoundingClientRect(); an.style.left = r.left - p.left + 24 + 'px'; an.style.top = r.top - p.top + 24 + 'px'; an.classList.add('ve'); t0 = performance.now(); ronronear(1);
    const lt = () => { vibrar([45, 110, 60]); tonito(70, 0, 0.16, 'sine', 0.5); tonito(60, 0.17, 0.2, 'sine', 0.4); K.vap = -0.8; }; lt(); lat = setInterval(lt, 850);
    const paso = () => { const k = (performance.now() - t0) / 3200; ci.style.strokeDashoffset = 240 * (1 - k); K.manosea = 1; if (k >= 1) { alto(); dar(); } else id = requestAnimationFrame(paso); }; paso();
  });
  const fin = () => { if (id) { const corto = performance.now() - t0 < 500; alto(); if (corto) tostar('Mantén presionado para abrazarla.'); } };
  b.addEventListener('pointerup', fin); b.addEventListener('pointercancel', fin); b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.addEventListener('click', (e) => { if (e.detail === 0) dar(); }); // teclado y lectores de pantalla
}

// ---------- Comida, juegos y plática ----------
function abrirComida() {
  if (V.dormida(s)) return tostar('Está dormida. Prende la luz si de veras es urgente.');
  const d = hoja('¿Qué le das?', [h('p', { clase: 'sub' }, s.sac > 85 ? 'Está casi llena.' : s.sac < 35 ? 'Tiene mucha hambre.' : 'Le queda espacio.'), h('div', { clase: 'rej' }, COMIDAS.map((c) => h('button', { clase: 'cosa', svg: COMIDA[c.id], onclick: () => { d.close(); darComida(c); } }, c.nombre,
    s.sabe.favorita && c.id === g.favorita ? h('span', { clase: 'marca r' }, 'Favorita') : s.sabe.odiada && c.id === g.odiada ? h('span', { clase: 'marca' }, 'No le gusta') : null)))]);
}
function darComida(c) {
  const r = V.comer(s, c.id); if (!r.ok) { if (r.dice) decir(r.dice, r.razon, { gesto: 'enojo' }); else tostar(r.razon); return; }
  K.hacer('come', 1.5); fx.morder(); K.soltar('miga', 8); if (!r.odia) acerto('hambre');
  setTimeout(() => {
    if (r.odia) decir('guacala', `No le gusta: ${c.nombre.toLowerCase()}.`, { gesto: 'enojo', animo: -1 });
    else if (r.fav) { decir('rico', r.nuevo ? `Es su comida favorita: ${c.nombre.toLowerCase()}.` : '¡Su favorita!', { gesto: 'amor', animo: 1 }); K.saltar(); K.soltar('corazon', 5); if (r.nuevo) fx.logro(); }
    else decir('rico', r.empacho ? 'Demasiado dulce por hoy. Le duele la panza.' : r.aburrida ? 'Otra vez lo mismo. Dale algo distinto.' : '', { gesto: 'feliz' });
  }, 1450); subio(r.nivel); hecho();
}
const look = () => ({ genes: g, nombre: s.nombre, tam: V.tamano(s), edad: V.tamano(s), accesorio: s.accesorio, mechon: tonosDe(s.hebra), canas: K.o.canas });
function abrirJuegos() {
  if (V.dormida(s)) return tostar('Está dormida. Jueguen cuando despierte.');
  if (s.ene < 12) return decir('sueno', 'Está muy cansada para jugar.');
  if (V.enferma(s)) return decir('malita', 'Primero necesita sentirse mejor.');
  const L = [['migas', 'Lluvia de migas', 'Muévela para que coma y esquive alfileres.', COMIDA.galleta], ['eco', 'Eco', 'Repite lo que dice en su idioma.', UI.platicar], ['escondite', 'Escondite', 'Adivina en cuál bolsillo quedó.', UI.jugar]];
  const d = hoja('¿A qué juegan?', h('ul', { clase: 'lista' }, L.map(([id, n, t, svg]) => h('li', {}, h('button', { clase: 'fila', svg, onclick: async () => {
    d.close(); K.oculta = true; const p = await J[id](look()); K.oculta = false; if (p == null) return;
    const r = V.jugar(s, id, p); D.botones += r.botones; acerto('jugar'); tostar(`Ganaste ${r.botones} ${r.botones === 1 ? 'botón' : 'botones'}.`); fx.boton(); decir('feliz', '', { gesto: 'feliz', animo: 1 }); subio(r.nivel); hecho();
  } }, h('div', {}, h('b', {}, n), h('small', {}, t)))))));
}
function preguntaHoy() { const n = Math.floor(V.edad(s)); const o = PREGUNTAS.map((p, i) => [azar(s.codigo + i)(), p]).sort((a, b) => a[0] - b[0]); return o[n % o.length][1]; }
function abrirPlatica() {
  if (V.dormida(s)) return tostar('Está dormida. Le cuentas cuando despierte.');
  const q = preguntaHoy(), ya = V.yaContoHoy(s), ta = h('textarea', { id: 'resp', maxlength: 280 }), pal = h('input', { id: 'pal', maxlength: 18, autocomplete: 'off', placeholder: 'Por ejemplo: chocolate' });
  const nt = h('p', { role: 'status' });
  const ens = () => { const r = V.ensenar(s, pal.value); if (!r) return; if (r.lleno) { nt.textContent = 'Ya le caben 12 palabras y las tiene todas ocupadas.'; return; } const w = V.pronuncia(s, r.e); hablar(w, g, { edad: V.tamano(s), alAbrir: (v) => { K.boca = v; } }); nt.textContent = `Le salió «${w}». ` + (r.e.n >= 5 ? 'Perfecto.' : r.cuenta ? 'Repítesela más tarde, de una en una se le quedan.' : 'Déjala descansar unos 20 minutos antes de repetir.'); pal.value = ''; hecho(); lista(); };
  const cj = h('div', { clase: 'opc', estilo: 'grid-template-columns:repeat(auto-fill,minmax(130px,1fr))' }), lista = () => cj.replaceChildren(...s.ensenadas.map((e) => h('button', { onclick: () => { pal.value = e.p; ens(); } }, `${V.pronuncia(s, e)} (${Math.min(5, e.n)} de 5)`))); lista();
  const d = hoja('Platicar', [
    ya ? h('p', { clase: 'sub' }, 'Ya le contaste algo hoy. Mañana te pregunta otra cosa.') : h('div', { clase: 'campo' }, h('label', { for: 'resp', estilo: 'font:400 1.3rem/1.2 var(--titulo)' }, q), ta, h('small', {}, 'Se queda en este celular. Un día te lo va a recordar.'), h('button', { clase: 'btn', onclick: () => { if (!ta.value.trim()) { ta.focus(); return; } subio(V.contar(s, q, ta.value)); d.close(); K.mirar(K.ox, K.oy); decir('gracias', 'Se lo guardó.', { gesto: 'feliz' }); K.soltar('corazon', 4); hecho(); } }, 'Contarle')),
    h('h3', { clase: 'sec' }, 'Enséñale una palabra'), h('div', { clase: 'campo' }, h('label', { for: 'pal' }, 'Palabra'), pal, h('button', { clase: 'btn claro', onclick: ens }, 'Repetírsela'), nt), h('div', { estilo: 'height:12px' }), cj]);
}

// ---------- Regalos del bolsillo ----------
const hayRegalo = () => s && !V.dormida(s) && !V.conAbuela(s) && s.ani > 40 && s.t - s.hallazgoT > 6 * V.HORA;
function darRegalo() {
  activar(); s.hallazgoT = s.t; const r = azar(s.codigo + s.t), x = HALLAZGOS[Math.floor(r() * HALLAZGOS.length)], n = 2 + Math.floor(r() * 4), nuevo = !D.coleccion[x.id]; D.coleccion[x.id] = (D.coleccion[x.id] || 0) + 1; D.botones += n; fx.boton();
  if (nuevo) V.anotar(s, s.t, `Encontró en el bolsillo: ${x.nombre.toLowerCase()}. ${x.dicho}`);
  K.hacer('feliz'); K.saltar(); hecho(); hoja(`${s.nombre} encontró algo`, h('div', { estilo: 'text-align:center' }, h('div', { svg: x.svg, estilo: 'width:130px;margin:0 auto' }), h('h3', {}, x.nombre), h('p', {}, x.dicho), h('p', { estilo: 'margin-top:12px;font-weight:700' }, `Y ${n} botones.`)));
}

// ---------- Hilo ----------
function abrirHilo() {
  const r = V.restante(s, ahora()), ult = s.historial.at(-1), prom = s.historial.slice(-7);
  const gan = prom.length ? prom.reduce((a, b) => a + b, 0) / prom.length / 100 : null, est = gan == null ? null : Math.round(Math.min(365 - V.edad(s), r / Math.max(0.01, 1 - gan)));
  hoja('Su hilo de vida', [h('dl', { clase: 'dato' }, h('dt', {}, 'Le quedan'), h('dd', {}, `${r.toFixed(1)} días`), h('dt', {}, 'Ha vivido'), h('dd', {}, `${V.edad(s, ahora()).toFixed(1)} días`), ult != null ? [h('dt', {}, 'Ayer repuso'), h('dd', {}, `${ult}% del día`)] : null, est != null ? [h('dt', {}, 'A este paso'), h('dd', {}, `vive unos ${est} días más`)] : null),
    s.historial.length ? [h('div', { clase: 'tira', role: 'img', 'aria-label': 'Hilo repuesto en los últimos 30 días' }, s.historial.slice(-30).map((q) => h('i', { estilo: `height:${q}%` }))), h('p', {}, 'Hilo repuesto cada día. Barra completa: no perdió nada.')] : null,
    h('p', { estilo: 'margin-top:14px' }, 'Cada día gasta un día de hilo. Si estuvo bien comida, peinada y de buen ánimo, lo repone casi todo. El carrete llega hasta 365 días en total: de ahí ya no crece.'), h('p', { estilo: 'margin-top:10px' }, h('a', { href: '../guia.html#hilo' }, 'Cómo funciona el hilo'))]);
}

// ---------- Cuaderno ----------
function abrirCuaderno(ini = 'ella') {
  const T = [['ella', 'Ella', tElla], ['idioma', 'Idioma', tIdioma], ['diario', 'Diario', tDiario], ['cosas', 'Cosas', tCosas], ['familia', 'Familia', tFamilia], ['ajustes', 'Ajustes', tAjustes]], cu = h('div', { role: 'tabpanel' });
  const ir = (id) => { bs.forEach((b) => b.setAttribute('aria-selected', b.dataset.id === id)); cu.replaceChildren(...[T.find((t) => t[0] === id)[2](() => ir(id))].flat(3).filter(Boolean)); d && (d.scrollTop = 0); cu.querySelectorAll('canvas[data-r]').forEach((c) => c._pinta()); };
  const bs = T.map(([id, n]) => h('button', { role: 'tab', 'data-id': id, onclick: (e) => { ir(id); e.target.scrollIntoView({ block: 'nearest', inline: 'center' }); } }, n)); let d;
  d = hoja('Cuaderno', [h('div', { clase: 'pest', role: 'tablist' }, bs), cu], { llena: true }); ir(ini);
}
function lienzo(codigo, op = {}, clase = 'retrato') { const c = h('canvas', { clase, 'data-r': 1, role: 'img', 'aria-label': 'Retrato' }); c._pinta = () => retrato(c, genes(codigo), op); return c; }
const mio = () => lienzo(s.codigo, { tam: V.tamano(s), canas: K.o.canas, accesorio: s.accesorio, mechon: tonosDe(s.hebra) });

function tElla() {
  const igual = (x) => x || h('span', { clase: 'ig' }, 'Todavía no lo descubres'), n = V.nivel(s), fila = (a, b) => [h('dt', {}, a), h('dd', {}, b)];
  const eje = (k, a, b) => h('div', { clase: 'eje', estilo: `--p:${Math.round((s.temple[k] + 1) * 50)}` }, h('div', {}, h('span', {}, a), h('span', {}, b)), h('i'));
  return [mio(), h('dl', { clase: 'dato' }, fila('Pelaje', descripcion(g)), fila('Pelo', g.pelo.nombre[0].toUpperCase() + g.pelo.nombre.slice(1)), fila('Rareza', g.rareza), fila('Etiqueta', s.codigo), fila('Carácter', caracter(s.temple).join(' y ').replace(/^./, (x) => x.toUpperCase())), fila('Vínculo', `${n.nombre} (${Math.round(n.avance * 100)}%)`),
    fila('Favorita', igual(s.sabe.favorita && COMIDAS.find((c) => c.id === g.favorita).nombre)), fila('No soporta', igual(s.sabe.odiada && COMIDAS.find((c) => c.id === g.odiada).nombre)), fila('Cosquillas', igual(s.sabe.cosquillas && 'En ' + COSQUILLAS.find((c) => c.id === g.cosquillas).nombre)), s.hebra && fila('Hebra de', s.hebra.nombre)),
    h('h3', { clase: 'sec' }, 'Cómo se ha ido haciendo'), h('p', {}, 'Nació con una inclinación. Lo demás se lo pegas tú.'), eje('mimosa', 'Independiente', 'Mimosa'), eje('traviesa', 'Tranquila', 'Traviesa'), eje('valiente', 'Tímida', 'Valiente'), eje('platicadora', 'Callada', 'Platicadora'),
    h('div', { clase: 'pila' }, h('button', { clase: 'btn', onclick: async () => entregar(await tarjeta({ ...s, dias: Math.floor(V.edad(s)), tam: V.tamano(s), canas: K.o.canas }), s.nombre) }, 'Guardar su retrato'))];
}
function tIdioma() {
  const n = CONCEPTOS.filter(([c]) => V.entiende(s, c)).length;
  return [h('p', { clase: 'sub' }, `Entiendes ${n} de ${CONCEPTOS.length} palabras. Para aprender otra, atiéndela justo después de que la diga o toca el globo y adivina.`), h('table', { clase: 'dic' }, h('thead', {}, h('tr', {}, h('th', {}, 'Dice'), h('th', {}, 'Quiere decir'), h('th', {}, h('span', { clase: 'sr' }, 'Escuchar')))), h('tbody', {}, CONCEPTOS.filter(([c]) => s.oidas[c]).map(([c, q]) => h('tr', {}, h('td', {}, h('b', {}, g.idioma[c])), h('td', {}, V.entiende(s, c) ? q : `Te falta ${3 - s.oidas[c]}`), h('td', { clase: 'oir' }, h('button', { clase: 'ico', svg: UI.sonido, 'aria-label': `Escuchar ${g.idioma[c]}`, onclick: () => { activar(); hablar(g.idioma[c], g, { edad: V.tamano(s) }); } })))))),
    h('h3', { clase: 'sec' }, 'Palabras tuyas'), s.ensenadas.length ? h('ul', {}, s.ensenadas.map((e) => h('li', {}, `${e.p}: le sale «${V.pronuncia(s, e)}»${e.de ? `, la heredó de ${e.de}` : ''}`))) : h('p', {}, 'Todavía no le enseñas ninguna. Hazlo en Platicar.')];
}
function tDiario() {
  const L = [...s.diario.map((d) => ({ ...d })), ...s.recuerdos.map((r) => ({ t: r.t, txt: `Le contaste: «${r.a}»`, tipo: 'rec' }))].sort((a, b) => b.t - a.t).slice(0, 200);
  return h('ol', { clase: 'lista diario' }, L.map((d) => h('li', { clase: d.tipo === 'hito' ? 'hito' : '' }, h('time', {}, fecha(d.t, { weekday: 'long', day: 'numeric', month: 'long' })), d.txt)));
}
function tCosas(re) {
  const compra = (p, f) => { if (D.botones < p) return tostar(`Te faltan ${p - D.botones} botones. Juega o espera a que encuentre más.`); D.botones -= p; f(); fx.boton(); };
  return [h('p', { clase: 'sub' }, h('b', {}, `Tienes ${D.botones} botones.`), ' Se ganan jugando y con lo que ella encuentra. No se compran con dinero.'), h('h3', { clase: 'sec' }, 'Ropero'),
    h('div', { clase: 'rej' }, ACCESORIOS.map((a) => { const t = D.ropa.includes(a.id), c = lienzo(s.codigo, { accesorio: a.id, densidad: 0.35, base: 0.97, tam: 1.12 }, ''); c.style.cssText = 'width:100%;height:92px'; return h('button', { clase: 'cosa', 'aria-pressed': String(s.accesorio === a.id), onclick: () => { const pon = () => { s.accesorio = s.accesorio === a.id ? null : a.id; }; if (t) pon(); else compra(a.precio, () => { D.ropa.push(a.id); s.accesorio = a.id; }); hecho(); re(); } }, c, a.nombre, h('small', {}, t ? (s.accesorio === a.id ? 'Puesto' : 'Ponérselo') : `${a.precio} botones`)); })),
    h('h3', { clase: 'sec' }, 'Forro del bolsillo'), h('div', { clase: 'rej' }, TELAS.map(([id, n, p]) => { const t = D.telas.includes(id); return h('button', { clase: 'cosa', 'aria-pressed': String(D.tela === id), onclick: () => { if (t) D.tela = id; else compra(p, () => { D.telas.push(id); D.tela = id; }); hecho(); re(); } }, h('div', { clase: 'muestra' }, h('div', { clase: 'forro', 'data-tela': id })), n, h('small', {}, D.tela === id ? 'En uso' : t ? 'Usar' : `${p} botones`)); })),
    h('h3', { clase: 'sec' }, `Lo que ha encontrado (${Object.keys(D.coleccion).length} de ${HALLAZGOS.length})`), h('div', { clase: 'rej' }, HALLAZGOS.map((x) => (D.coleccion[x.id] ? h('div', { clase: 'cosa', svg: x.svg }, x.nombre, h('small', {}, x.dicho)) : h('div', { clase: 'cosa no', svg: x.svg }, 'Sin encontrar'))))];
}
function tFamilia() {
  const url = G.enlaceVisita(s, location.href.split('#')[0].split('?')[0]); let qr = null;
  try { const q = globalThis.qrcode(0, 'M'); q.addData(url); q.make(); qr = h('div', { clase: 'qr', role: 'img', 'aria-label': 'Código QR para visitar', svg: q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }); } catch { /* sin QR */ }
  return [h('h3', { clase: 'sec' }, 'Mándala de visita'), h('p', {}, 'Que alguien con pelusa abra tu enlace o escanee este código: la tuya aparece en su bolsillo a jugar.'), qr,
    h('div', { clase: 'pila' }, h('button', { clase: 'btn', onclick: async () => { try { if (navigator.share) await navigator.share({ title: `${s.nombre} quiere visitarte`, text: `${s.nombre} quiere conocer a tu pelusa.`, url }); else { await navigator.clipboard.writeText(url); tostar('Enlace copiado.'); } } catch (e) { if (e.name !== 'AbortError') tostar('No se pudo compartir. Usa el código QR.'); } } }, 'Compartir enlace')),
    h('h3', { clase: 'sec' }, 'Amigas'), D.amigas.length ? h('ul', { clase: 'lista' }, D.amigas.map((a) => { const c = lienzo(a.codigo, { densidad: 0.4 }, ''); c.style.cssText = 'width:64px;height:58px;flex:none'; return h('li', { clase: 'fila' }, c, h('div', {}, h('b', {}, a.nombre), h('small', {}, `${a.humano ? 'De ' + a.humano + '. ' : ''}Se han visto ${a.veces} ${a.veces === 1 ? 'vez' : 'veces'}.`))); })) : h('p', {}, 'Todavía no conoce a nadie.'), h('h3', { clase: 'sec' }, 'Costurero'), costurero()];
}
function costurero() {
  return D.costurero.length ? h('ul', { clase: 'lista' }, [...D.costurero].reverse().map((a) => { const c = lienzo(a.codigo, { densidad: 0.4, accesorio: a.accesorio }, ''); c.style.cssText = 'width:64px;height:58px;flex:none'; return h('li', {}, h('button', { clase: 'fila', onclick: () => despedida(a, true) }, c, h('div', {}, h('b', {}, a.nombre), h('small', {}, `Vivió ${dias(a.dias)}. Se fue el ${fecha(a.fin, { day: 'numeric', month: 'long', year: 'numeric' })}.`)))); })) : h('p', {}, 'Aquí se guardan las hebras de las que ya se deshilaron.');
}

const SENT = [['ubicacion', 'ubicacion', 'Lugar y clima', 'Sabe si están en casa, en un lugar nuevo o de viaje, y siente lluvia, frío o calor. Tus lugares se guardan aquí; para el clima se manda una zona aproximada a Open-Meteo.'], ['movimiento', 'movimiento', 'Movimiento', 'Se inclina con el celular y se marea si la sacudes.'], ['ruido', 'microfono', 'Ruido', 'Se asusta con ruidos fuertes y se despeina si le soplas. No se graba nada.']];
function interruptor(k, ic, n, t) { return h('label', { clase: 'int', svg: UI[ic] }, h('span', {}, h('b', {}, n), t ? h('small', {}, t) : null), h('input', { type: 'checkbox', role: 'switch', checked: D.ajustes[k], onchange: async (e) => { const v = e.target.checked; D.ajustes[k] = v; if (['ubicacion', 'movimiento', 'ruido'].includes(k)) { const ok = v ? await prender(k, true) : (apagar(k), true); if (!ok) { D.ajustes[k] = false; e.target.checked = false; } } if (k === 'sonido') silenciar(!v); if (k === 'vibra') permitirVibrar(v); guardar(); pintar(); } })); }
function tAjustes(re) {
  const H = D.humano, hora = (id, n, k) => h('div', { clase: 'campo' }, h('label', { for: id }, n), h('select', { id, onchange: (e) => { H[k] = s[k] = +e.target.value; hecho(); } }, Array.from({ length: 24 }, (_, i) => h('option', { value: i, selected: s[k] === i }, `${i}:00`))));
  const [cm, cd] = (H.cumple || '').split('-').map(Number), mes = h('select', { 'aria-label': 'Mes de tu cumpleaños' }, h('option', { value: '' }, 'Mes'), Array.from({ length: 12 }, (_, i) => h('option', { value: i + 1, selected: cm === i + 1 }, fecha(new Date(2024, i, 5), { month: 'long' })))), dia = h('select', { 'aria-label': 'Día de tu cumpleaños' }, h('option', { value: '' }, 'Día'), Array.from({ length: 31 }, (_, i) => h('option', { value: i + 1, selected: cd === i + 1 }, String(i + 1))));
  for (const x of [mes, dia]) x.onchange = () => { H.cumple = mes.value && dia.value ? `${mes.value.padStart(2, '0')}-${dia.value.padStart(2, '0')}` : ''; guardar(); };
  const arch = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => { try { const n = await G.importar(arch.files[0]); if (!confirm(`Esto reemplaza lo que hay en este navegador${s ? `, incluida ${s.nombre}` : ''}. ¿Continuar?`)) return; G.guardar(n); location.reload(); } catch { tostar('Ese archivo no es una copia de Pelusa.'); } } });
  const casa = async () => { try { const p = await C.posicion(); D.lugares.forEach((l) => { l.casa = false; }); C.ubicar(D.lugares, p, ahora()); const l = D.lugares.map((x) => [C.distanciaKm(x, { lat: p.lat, lon: p.lon }), x]).sort((a, b) => a[0] - b[0])[0][1]; l.casa = true; ctx.lugar = { tipo: 'casa', km: 0 }; guardar(); tostar('Listo, esta es su casa.'); } catch { tostar('No se pudo leer tu ubicación.'); } };
  return [h('h3', { clase: 'sec' }, 'Sentidos'), SENT.map((x) => interruptor(...x)), D.ajustes.ubicacion ? h('div', { clase: 'pila' }, h('button', { clase: 'btn claro', onclick: casa }, 'Marcar este lugar como casa'), D.lugares.length ? h('button', { clase: 'btn claro', onclick: () => { D.lugares = []; ctx.lugar = null; guardar(); tostar('Lugares borrados.'); re(); } }, `Olvidar mis lugares (${D.lugares.length})`) : null) : null,
    h('h3', { clase: 'sec' }, 'Sonido'), interruptor('sonido', 'sonido', 'Su voz y efectos'), interruptor('vibra', 'mano', 'Vibración', 'Solo en Android.'),
    h('h3', { clase: 'sec' }, 'Tu horario'), h('div', { estilo: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' }, hora('h1', 'Se duerme', 'dormir'), hora('h2', 'Despierta', 'despertar')), h('p', { estilo: 'margin:14px 0 6px;font-weight:700' }, 'Tu cumpleaños'), h('div', { clase: 'campo', estilo: 'grid-template-columns:1.4fr 1fr' }, dia, mes),
    h('h3', { clase: 'sec' }, 'Recordatorios'), h('p', {}, 'Pelusa no usa servidores, así que no puede mandarte avisos con la app cerrada. Agrega dos citas diarias a tu calendario y él te avisa.'), h('div', { clase: 'pila' }, h('button', { clase: 'btn claro', onclick: recordatorio }, 'Agregar al calendario')),
    h('h3', { clase: 'sec' }, '¿Te vas unos días?'), h('p', {}, 'La abuela la cuida hasta 7 días, una vez cada 30. Come bien y casi no pierde hilo, pero su vida sigue corriendo.'), h('div', { clase: 'pila', estilo: 'grid-template-columns:repeat(3,1fr)' }, [3, 5, 7].map((n) => h('button', { clase: 'btn claro', onclick: (e) => { const r = V.dejarConAbuela(s, n); if (!r.ok) return tostar(r.razon); hecho(); e.target.closest('dialog').close(); escenaAbuela(); } }, dias(n)))),
    h('h3', { clase: 'sec' }, 'Copia de seguridad'), h('p', {}, 'Si borras los datos del navegador, se borra ella. Guarda una copia de vez en cuando; también sirve para mudarla a otro celular.'), h('div', { clase: 'pila' }, h('button', { clase: 'btn', onclick: () => entregar(G.exportar(D), 'Copia de Pelusa') }, 'Guardar copia'), h('button', { clase: 'btn claro', onclick: () => arch.click() }, 'Abrir una copia'), arch),
    h('p', { estilo: 'margin:26px 0 0' }, h('a', { href: '../guia.html' }, 'Guía completa'), ' ', h('a', { href: '../index.html', estilo: 'margin-left:14px' }, 'Sitio oficial'))];
}
function recordatorio() {
  const p = (n) => String(n).padStart(2, '0'), d = new Date(), f = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`, u = d.toISOString().replace(/[-:]|\.\d+/g, ''), a = (s.despertar + 1) % 24, b = (s.dormir + 21) % 24;
  const ev = (H, i, t) => ['BEGIN:VEVENT', `UID:pelusa-${s.codigo}-${i}@pelusa`, `DTSTAMP:${u}`, `DTSTART:${f}T${p(H)}3000`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', `SUMMARY:${t}`, `URL:${location.href.split('#')[0].split('?')[0]}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n');
  const n = s.nombre.replace(/[\\;,]/g, ' ');
  entregar(new File([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pelusa//ES', ev(a, 1, `Desayuno de ${n}`), ev(b, 2, `Cena y peinada de ${n}`), 'END:VCALENDAR'].join('\r\n')], 'pelusa.ics', { type: 'text/calendar' }), 'Recordatorios de Pelusa');
}
function escenaAbuela() {
  const e = $('#sinpel'); if (!V.conAbuela(s)) { e.hidden = true; return false; }
  const c = h('canvas'); e.className = 'sinpel tela-mezclilla'; e.replaceChildren(c, h('h1', {}, `${s.nombre} está con la abuela`), h('p', {}, `Regresa el ${fecha(s.abuela, { weekday: 'long', day: 'numeric', month: 'long' })}. Está comiendo de más.`), h('button', { clase: 'btn', onclick: () => { V.recogerDeAbuela(s); e.hidden = true; hecho(); decir('feliz', 'Te vio y brincó.', { gesto: 'amor' }); K.saltar(); } }, 'Ir por ella')); e.hidden = false; retrato(c, g, { tam: V.tamano(s), accesorio: "bufanda" }); return true;
}

// ---------- Visitas ----------
function visita(a) {
  history.replaceState(null, '', location.pathname + location.search);
  if (s && a.codigo === s.codigo) return tostar('Esa eres tú. Manda el enlace a alguien más.');
  const c1 = lienzo(a.codigo, {}, ''); c1.style.cssText = 'width:50%;height:170px'; const ga = genes(a.codigo), t = ahora();
  if (!s) { const d = hoja(`${a.nombre} vino a visitarte`, [c1, h('p', {}, `${a.humano ? `Es la pelusa de ${a.humano}. ` : ''}Pero tu bolsillo está vacío. Adopta una para que se conozcan.`), h('div', { clase: 'pila' }, h('a', { clase: 'btn', href: '../adoptar.html' }, 'Adoptar una pelusa'))]); d.querySelector('canvas')._pinta(); return; }
  let e = D.amigas.find((x) => x.codigo === a.codigo); const hoy = e && new Date(e.t).toDateString() === new Date(t).toDateString(), primera = !e;
  if (!e) D.amigas.push((e = { ...a, veces: 0 })); Object.assign(e, { nombre: a.nombre, humano: a.humano, dias: a.dias });
  if (!hoy) { e.veces++; e.t = t; s.ani = Math.min(100, s.ani + 12); s.temple.valiente = Math.min(1, s.temple.valiente + 0.04); D.botones += 3; V.anotar(s, s.t, primera ? `Conoció a ${a.nombre}${a.humano ? ', la pelusa de ' + a.humano : ''}.` : `Volvió a ver a ${a.nombre}.`); }
  const c2 = lienzo(s.codigo, { tam: V.tamano(s), accesorio: s.accesorio, mechon: tonosDe(s.hebra) }, ''); c2.style.cssText = c1.style.cssText;
  const d = hoja(`${a.nombre} vino de visita`, [h('div', { estilo: 'display:flex' }, c2, c1), h('p', {}, `${s.nombre} dijo «${g.idioma.hola}». ${a.nombre} contestó «${ga.idioma.hola}». Nadie entendió y se cayeron bien.`), h('p', { estilo: 'margin-top:10px;font-weight:700' }, hoy ? 'Ya se habían visto hoy.' : 'Dejó 3 botones de regalo.')]); d.querySelectorAll('canvas').forEach((c) => c._pinta());
  hablar(g.idioma.hola, g, { animo: 1 }); setTimeout(() => hablar(ga.idioma.hola, ga, { animo: 1 }), 900); hecho();
}

// ---------- Despedida ----------
function despedida(a, repaso = false) {
  const ga = genes(a.codigo), c = lienzo(a.codigo, { canas: 0.8, accesorio: a.accesorio, mechon: tonosDe(a.hebra), humor: 'dormida' });
  const d = h('dialog', { clase: 'llena adios', 'aria-label': `Despedida de ${a.nombre}`, estilo: `--h:${ga.color.tonos[1]}` }, c, h('h2', { estilo: 'font-size:2.2rem;text-align:center' }, `${a.nombre} se deshiló`), h('p', { estilo: 'text-align:center;margin-top:8px' }, `Vivió ${dias(a.dias)}, del ${fecha(a.nacio)} al ${fecha(a.fin, { day: 'numeric', month: 'long', year: 'numeric' })}. Su vínculo: ${a.vinculo[0].toLowerCase()}${a.vinculo.slice(1)}.`), h('div', { clase: 'hebra', role: 'img', 'aria-label': 'Su hebra' }), h('div', { clase: 'carta' }, a.carta.map((l) => h('p', {}, l))),
    a.recuerdos.length ? h('details', {}, h('summary', { estilo: 'min-height:44px;font-weight:700;cursor:pointer' }, `Lo que le contaste (${a.recuerdos.length})`), a.recuerdos.map((r) => h('p', { estilo: 'margin:0 0 12px' }, h('b', {}, `${fecha(r.t)}: ${r.q}`), h('br'), r.a))) : null,
    h('div', { clase: 'pila' }, h('button', { clase: 'btn claro', onclick: async () => entregar(await tarjeta({ ...a, canas: 0.6 }), a.nombre) }, 'Guardar su retrato'), !s ? h('a', { clase: 'btn', href: '../adoptar.html' }, 'Pedir otra pelusa') : null, h('button', { clase: 'btn claro', onclick: () => d.close() }, repaso ? 'Cerrar' : 'Guardarla en el costurero')));
  d.addEventListener('close', () => { d.remove(); if (!s) vacia(); }); document.body.append(d); abrir(d); c._pinta(); if (!repaso) { activar(); fx.despedida(); }
}
function morir() {
  const a = V.ancestro(s); if (!D.costurero.some((x) => x.codigo === a.codigo && x.nacio === a.nacio)) D.costurero.push(a);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close()); K?.parar(); s = null; D.viva = null; G.guardar(D); despedida(a);
}
function vacia() {
  const e = $('#sinpel'), u = D.costurero.at(-1); e.className = 'sinpel tela-mezclilla'; e.hidden = false;
  e.replaceChildren(h('h1', {}, 'Tu bolsillo está vacío'), h('p', {}, u ? `La hebra de ${u.nombre} está en el costurero. Puedes tejerla en la siguiente.` : 'Todavía no hay nadie aquí. Elige una y ponle nombre.'), h('a', { clase: 'btn', href: '../adoptar.html' }, u ? 'Pedir otra pelusa' : 'Adoptar una pelusa'), u ? h('button', { clase: 'btn claro', onclick: () => { const d = hoja('Costurero', costurero()); d.querySelectorAll('canvas').forEach((c) => c._pinta()); } }, 'Abrir el costurero') : null,
    h('label', { estilo: 'text-decoration:underline;cursor:pointer;min-height:44px;display:grid;place-items:center' }, 'Abrir una copia guardada', h('input', { type: 'file', accept: '.json,application/json', clase: 'sr', onchange: async (ev) => { try { G.guardar(await G.importar(ev.target.files[0])); location.reload(); } catch { tostar('Ese archivo no es una copia de Pelusa.'); } } })));
}

// ---------- Sentidos ----------
const climaVigente = () => (D.ajustes.ubicacion && D.clima && Date.now() - D.clima.t < 3 * V.HORA ? D.clima : null);
let ultU = 0;
async function sentirLugar(forzar) {
  if (!forzar && Date.now() - ultU < 10 * 60e3) return true; ultU = Date.now();
  let p; try { p = await C.posicion(); } catch (e) { if (forzar) tostar(e.code === 1 ? 'Tu navegador tiene bloqueada la ubicación. Permítela en sus ajustes.' : 'No se pudo leer tu ubicación. Intenta otra vez.'); return false; }
  const nue = C.ubicar(D.lugares, p, ahora()); ctx.volvioACasa = nue.tipo === 'casa' && !!D.vistas._fuera; D.vistas._fuera = nue.tipo === 'casa' ? 0 : 1; ctx.lugar = nue;
  if (nue.nuevo && s) { V.anotar(s, s.t, nue.tipo === 'viaje' ? `Se fueron de viaje, a ${nue.km} km de casa.` : `Fueron juntos a un lugar nuevo${nue.km > 1 ? `, a ${nue.km} km de casa` : ''}.`, 'lugar'); s.temple.valiente = Math.min(1, s.temple.valiente + 0.03); s.ani = Math.min(100, s.ani + 6); }
  if (!D.clima || Date.now() - D.clima.t > 30 * 60e3) { try { D.clima = await C.clima(p); } catch { /* sin clima por ahora */ } }
  guardar(); pintar(); return true;
}
let movOk = false, paraRuido = null, ultS = 0, ultN = 0, susurro = 0;
async function prender(k, pedido) {
  if (k === 'ubicacion') return sentirLugar(pedido);
  if (k === 'movimiento') {
    if (movOk) return true;
    try { movOk = await C.escucharMovimiento((m) => {
      if (!D.ajustes.movimiento || !K || !s) return; K.incl = [Math.abs(m.x) < 0.08 ? 0 : m.x, m.y];
      if (m.fuerza > 13 && Date.now() - ultS > 9000 && !V.conAbuela(s)) { ultS = Date.now(); if (V.dormida(s)) { V.luz(s, true); } V.sacudir(s); decir('enojo', 'La mareaste.', { gesto: 'mareada', animo: -1 }); vibrar(120); hecho(); }
    }); } catch { movOk = false; }
    if (!movOk && pedido) tostar('Este dispositivo no comparte su movimiento.'); return movOk;
  }
  if (k === 'ruido') {
    if (paraRuido) return true;
    try { paraRuido = await C.escucharRuido((r) => {
      if (!K || !s) return; const t = Date.now(); if (voz && t - voz.t < 1800) return; // no se asusta de su propia voz
      if (r.soplo) { K.viento = 1; clearTimeout(K._v); K._v = setTimeout(() => { K.viento = 0; }, 350); if (t - ultN > 12e3 && !V.dormida(s)) { ultN = t; decir('cosquillas', 'Le soplaste.', { gesto: 'feliz' }); } }
      else if (r.nivel > 0.38 && t - ultN > 20e3) { ultN = t; V.susto(s); K.saltar(0.8); decir('miedo', s.temple.valiente > 0.4 ? 'Qué ruido. Pero aguantó.' : 'Un ruido fuerte. Abrázala.', { gesto: 'susto', animo: -1 }); }
      susurro = r.nivel > 0.02 && r.nivel < 0.2 ? Math.min(90, susurro + 1) : Math.max(0, susurro - 1);
      if (susurro >= 80 && !V.dormida(s) && (s.ene < 35 || V.esNoche(s, s.t))) { susurro = 0; if (s.luz) s.luz = null; if (!V.dormida(s)) V.luz(s, false); V.anotar(s, s.t, 'La arrullaste hasta que se durmió.'); decir('sueno', 'La arrullaste.'); hecho(); }
    }); return true; } catch { if (pedido) tostar('Tu navegador tiene bloqueado el micrófono. Permítelo en sus ajustes.'); return false; }
  }
  return true;
}
function apagar(k) { if (k === 'ruido') { paraRuido?.(); paraRuido = null; } if (k === 'ubicacion') { ctx.lugar = null; D.clima = null; } if (k === 'movimiento' && K) K.incl = [0, 0]; }
function pedirSentidos() {
  D.vistas._sentidos = 1; guardar();
  hoja('Préstale tus sentidos', [h('p', { clase: 'sub' }, `${s.nombre} ya sabe qué hora es${ctx.bat ? ' y cuánta batería tienes' : ''}. Si quieres, también puede sentir esto. Lo apagas cuando sea en Cuaderno, Ajustes.`), SENT.map((x) => interruptor(...x))]);
}

/** Elige qué comentar del entorno. Cada cosa se dice una vez y luego descansa. */
function comentarEntorno() {
  const t = ahora(), d = new Date(t), cl = climaVigente();
  const R = C.reacciones({ bat: ctx.bat, cl, lugar: ctx.lugar, lugares: D.lugares.length, volvioACasa: ctx.volvioACasa, zona: ctx.zona, hora: d.getHours(), fecha: C.fechaEspecial(d, D.humano.cumple), linea: navigator.onLine, nombre: s.nombre, humano: D.humano.nombre, est: C.estacion(d, D.lugares[0]?.lat) });
  const r = R.find((x) => t - (D.vistas[x.clave] || -1e15) > x.cada * V.HORA); if (!r) return false;
  D.vistas[r.clave] = t; if (r.clave === 'casa') ctx.volvioACasa = false; if (r.clave === 'zona') ctx.zona = false;
  decir(r.voz, r.nota, { gesto: r.gesto, seg: 7 }); if (r.salto) K.saltar(); if (r.corazones) K.soltar('corazon', 6); if (r.viento) { K.viento = r.viento; setTimeout(() => { K.viento = 0; }, 3500); }
  if (/^(tormenta|nieve|viaje|fecha|zona)/.test(r.clave)) V.anotar(s, s.t, r.nota); guardar(); return true;
}
let turno = 0;
function vidaPropia() {
  if (!s || !K || document.hidden || document.querySelector('dialog[open]') || V.conAbuela(s)) return;
  if (V.dormida(s)) { K.soltar('z', 1); return; }
  if ($('#globo').classList.contains('ve')) return;
  const n = V.necesidad(s); turno++;
  const NOTA = { malita: 'Dale té o quítale los nudos.', hambre: '', peine: s.nudos ? 'Tiene el pelo enredado.' : '', sueno: 'Bosteza.', jugar: '' };
  if (n && turno % 2) return decir(n, NOTA[n], { animo: -0.4 });
  if (comentarEntorno() || turno % 3) return;
  const op = [], T = s.t, viejos = s.recuerdos.filter((r) => T - r.t > 3 * V.DIA), pal = s.ensenadas.filter((e) => e.n);
  if (viejos.length) op.push(() => { const r = viejos[Math.floor(Math.random() * viejos.length)], hace = Math.round((T - r.t) / V.DIA); decir('quiero', `Se acordó de lo que le contaste hace ${hace} días: «${r.a.length > 90 ? r.a.slice(0, 88) + '…' : r.a}»`, { seg: 9 }); });
  if (pal.length) op.push(() => decir(null, 'Practica la palabra que le enseñaste.', { palabra: V.pronuncia(s, pal[Math.floor(Math.random() * pal.length)]) }));
  if (s.temple.mimosa > 0.35) op.push(() => decir('quiero', 'Se te pega al dedo.', { gesto: 'amor' }));
  if (s.temple.traviesa > 0.35) op.push(() => { K.saltar(1.2); K.vr = 5; decir('jugar', 'Anda haciendo maromas.', { gesto: 'risa' }); });
  if (s.temple.valiente < -0.35) op.push(() => decir('miedo', 'Vio una sombra. Era su oreja.', { gesto: 'susto' }));
  if (s.ani > 65) op.push(() => { decir('feliz', '', { gesto: 'feliz' }); K.soltar('nota', 3); });
  op.push(() => { K.mira = [0, 0.1]; K.miraFija = 3; decir('hola', 'Se te queda viendo.'); }); op[Math.floor(Math.random() * op.length)]();
}

// ---------- Arranque ----------
async function empezar() {
  const v = G.leerVisita(location.hash);
  if (!s) { vacia(); if (v) visita(v); return; }
  armar(); silenciar(!D.ajustes.sonido); permitirVibrar(D.ajustes.vibra);
  const lejos = ahora() - s.visita; V.avanzar(s, ahora());
  K = new Criatura($('#lienzo'), g, { base: 0.86, mechon: tonosDe(s.hebra) });
  if (s.fin) return morir();
  const muda = () => K.medir(); addEventListener('resize', muda); new ResizeObserver(muda).observe($('.escena'));
  pintar(); K.arrancar(); escenaAbuela();
  if (s.abuela && !V.conAbuela(s)) { s.abuela = null; }
  C.bateria((b, ev) => { const antes = ctx.bat; ctx.bat = b; if (s && ev === 'chargingchange' && !V.dormida(s)) { if (b.cargando && !antes?.cargando) { D.vistas['bat-carga'] = ahora(); decir('feliz', 'Conectaste el cargador. Está calientito.', { gesto: 'feliz' }); } else decir('hola', 'Se desconectó el cargador. Se despabiló.', { gesto: 'sorpresa' }); } pintar(); }).then((b) => { ctx.bat = b; pintar(); }).catch(() => {});
  const z = Intl.DateTimeFormat().resolvedOptions().timeZone; ctx.zona = !!D.zona && D.zona !== z; D.zona = z;
  addEventListener('online', () => s && !V.dormida(s) && decir('hola', 'Volvió tu internet.')); addEventListener('offline', () => { if (s && !V.dormida(s)) { D.vistas.sinred = ahora(); decir('feliz', 'Te quedaste sin internet. A ella le da igual: vive aquí.'); } });
  if (D.ajustes.ubicacion) sentirLugar();
  if (D.ajustes.movimiento || D.ajustes.ruido) addEventListener('pointerup', async () => { for (const k of ['movimiento', 'ruido']) if (D.ajustes[k]) await prender(k); }, { once: true });
  if (v) visita(v);
  else if (!V.dormida(s) && !V.conAbuela(s)) setTimeout(() => {
    if (!D.vistas._tuto) { D.vistas._tuto = 1; decir('hola', 'Acaríciala con el dedo para que te conozca.', { seg: 9, gesto: 'sorpresa' }); setTimeout(() => !document.querySelector('dialog[open]') && s && decir('hambre', 'Creo que quiere algo. Prueba con Comida.', { seg: 9 }), 14e3); setTimeout(() => !document.querySelector('dialog[open]') && s && pedirSentidos(), 34e3); }
    else if (lejos > 2 * V.DIA) decir('triste', `No te vio en ${Math.floor(lejos / V.DIA)} días.`, { gesto: 'sorpresa', seg: 8 });
    else if (lejos > 5 * V.HORA) { decir('hola', hayRegalo() ? 'Te guardó algo que encontró.' : 'Te estaba esperando.', { gesto: 'feliz', animo: 1 }); K.saltar(); }
    else if (!comentarEntorno()) decir('hola', '', { gesto: 'feliz' });
    if (D.vistas._tuto && !D.vistas._sentidos && lejos > V.HORA) setTimeout(() => !document.querySelector('dialog[open]') && s && pedirSentidos(), 9000);
  }, 900);
  s.visita = s.t; guardar(); navigator.storage?.persist?.().catch(() => {});
  setInterval(vidaPropia, 6500);
  const tic = () => { if (!s || document.hidden) return; const ev = V.avanzar(s, ahora()); if (s.fin) return morir(); if (V.conAbuela(s) === $('#sinpel').hidden) escenaAbuela(); const hi = ev.find((e) => e.tipo === 'hito'); if (hi) { tostar(hi.txt); fx.logro(); K.soltar('corazon', 8); } pintar(); };
  setInterval(tic, 10e3); setInterval(() => s && !document.hidden && guardar(), 30e3);
  document.addEventListener('visibilitychange', () => { if (!s) return; if (document.hidden) { ronronear(0); guardar(); try { V.necesidad(s) ? navigator.setAppBadge?.() : navigator.clearAppBadge?.(); } catch { /* sin insignia */ } } else { tic(); if (s && D.ajustes.ubicacion) sentirLugar(); try { navigator.clearAppBadge?.(); } catch { /* sin insignia */ } } });
  addEventListener('hashchange', () => { const x = G.leerVisita(location.hash); if (x) visita(x); });
  G.alCambiarFuera(() => { const n = G.cargar(); if (!n.viva || n.viva.codigo !== s?.codigo) return location.reload(); D = n; s = D.viva; pintar(); });
}
if (LOCAL) globalThis.__pelusa = { get s() { return s; }, get D() { return D; }, get K() { return K; }, V, ctx, decir, pintar, salta(d) { salto += d * V.DIA; V.avanzar(s, ahora()); if (s.fin) morir(); else pintar(); }, comentarEntorno };
empezar();
if ('serviceWorker' in navigator && !LOCAL) navigator.serviceWorker.register('../sw.js').catch(() => {});
