import { genes, nuevoCodigo, ejemplar, RAZAS, COMBINACIONES, probRaza } from './genes.js';
import { Criatura, retrato } from './criatura.js';
import { Lugar, LUGARES, tinte } from './lugares.js';
import { reacciones, estacion } from './contexto.js';
import { simular } from './vida.js';
import { activar, hablar, cantar } from './sonido.js';
import { cargar } from './guardado.js';
import { UI } from './iconos.js';
import { $, h } from './dom.js';

const D = cargar(), quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, chico = innerWidth < 760, ahora = new Date(), HORA = ahora.getHours() + ahora.getMinutes() / 60, EST = estacion(ahora);
if (D.viva) { $('#cta').textContent = `Ir con ${D.viva.nombre}`; $('#cta').href = 'app/'; } else $('#abrir').textContent = 'Abrir la app';

// Solo se anima lo que se ve
const vis = new Map(), ojo = new IntersectionObserver((es) => es.forEach((e) => vis.get(e.target)?.(e.isIntersecting)), { rootMargin: '80px' }), alVer = (el, f) => { vis.set(el, f); ojo.observe(el); };
const L = []; let ul = 0; const ciclo = (t) => { requestAnimationFrame(ciclo); const dt = (t - ul) / 1000; if (dt < (quieto ? 1 : 0.032) || document.hidden) return; ul = t; for (const l of L) if (l.ve) l.dibujar(Math.min(dt, 0.1)); };
const lugar = (cv, o) => { const l = new Lugar(cv); l.poner(o); l.ve = false; l.dibujar(0.1); L.push(l); alVer(cv, (v) => { l.ve = v; }); return l; };
const viva = (cv, cod, o) => { const k = new Criatura(cv, genes(cod), o); k.arrancar(); alVer(cv, (v) => { k.oculta = !v; }); return k; };
const acaricia = (cv, q) => { let u = null; cv.addEventListener('pointermove', (e) => { const k = q(), b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; k.mirar(x, y); if (u) k.tocar(x, y, x - u[0], y - u[1]); u = [x, y]; }); cv.addEventListener('pointerleave', () => { u = null; }); cv.addEventListener('pointerdown', () => { const k = q(); k.hacer(['feliz', 'saluda', 'risa'][Math.floor(Math.random() * 3)], 1.3); k.saltar(0.5); k.soltar('corazon', 3); }); };

// ---------- Portada ----------
const paisaje = lugar($('#paisaje'), { id: 'jardin', hora: HORA, est: EST, suelo: 0.86 });
const SITIO = chico ? [['michi', 0, 40, 30, 5], ['dragonina', 28, 48, 38, 0], ['conejina', 62, 40, 32, 2]] : [['ranita', 0, 19, 40, 0], ['osita', 15, 20, 47, 2], ['michi', 32, 21, 56, 5], ['dragonina', 49, 29, 74, 0], ['pinguina', 73, 20, 58, 0], ['conejina', 84, 17, 52, 2]];
const N0 = SITIO.map((x) => [x[0], x[4]]), camada = SITIO.map(([z, x, w, a], i) => { const c = h('canvas', { estilo: `left:${x}%;width:${w}%;height:${a}%;z-index:${i % 2}` }); $('#camada').append(c); const q = { c }; return q; });
const poner = (cods) => camada.forEach((q, i) => { q.k?.parar(); q.k = viva(q.c, cods[i], { base: 0.99, densidad: chico ? 0.9 : 1.15, tam: 0.98 }); q.k.tinte = tinte(HORA, 'jardin'); q.k.vy = -1.6 - i * 0.2; });
poner(N0.map(([z, n]) => ejemplar(z, n))); camada.forEach((q) => acaricia(q.c, () => q.k));
$('#portada').addEventListener('pointermove', (e) => { for (const q of camada) { const b = q.c.getBoundingClientRect(); q.k.mirar(e.clientX - b.left, e.clientY - b.top); } });
$('#otra').onclick = () => { poner(camada.map(() => nuevoCodigo())); camada.forEach((q) => { q.k.oculta = false; q.k.saltar(1.1); }); };

// ---------- Razas ----------
$('#combi').textContent = Math.floor(COMBINACIONES / 1e6).toLocaleString('es-MX');
for (const z of RAZAS) { const c = h('canvas', { 'aria-hidden': 'true' }); $('#fila-r').append(h('li', {}, h('a', { href: `pelusario.html#${z.id}` }, c, h('b', {}, z.nombre), h('span', {}, `1 de cada ${Math.round(1 / probRaza(z))}`)))); alVer(c, (v) => { if (v && !c._h) { c._h = 1; retrato(c, genes(ejemplar(z.id)), { densidad: 0.75, tam: z.id === 'conejina' ? 0.86 : 0.98 }); } }); }

// ---------- Una vida, con el scroll ----------
const VIDA = [[1, 'Aparece en tu bolsillo. Es una mota y no sabe quién eres.'], [3, 'Come todo lo que le das, menos el queso. Ya sabes que no soporta el queso.'], [10, 'Creció. Tiene cosquillas en la panza y lo descubriste sin querer.'], [24, 'Dijo «ñapla» y le diste de comer. Le entendiste.'], [48, 'Le enseñaste la palabra «mandarina». Le salió «manparima».'], [85, 'Primera vez en la playa. Trae arena hasta en las orejas.'], [130, 'Ya baila su canción completa. Tú también te la sabes.'], [190, 'Le contaste algo que no le habías contado a nadie.'], [250, 'Conoció a otra pelusa. Nadie entendió nada y se cayeron bien.'], [310, 'Dice «mandarina» perfecto. La dice a cada rato.'], [358, 'Le salieron canas. Le queda una semana de hilo.'], [365, 'Se deshiló. Te dejó una carta y una hebra para la que sigue.']];
const V = $('#hilo'), vl = lugar($('#v-lugar'), { id: 'bolsillo', hora: 9, est: 'invierno', suelo: 0.8 }), vk = viva($('#v-pel'), ejemplar('osita', 4), { base: 0.8, densidad: chico ? 1 : 1.5, tam: 0.5 }), heb = $('#v-hebra'); let vi = -1;
const LUG = ['bolsillo', 'bolsillo', 'cuarto', 'ventana', 'ventana', 'playa', 'azotea', 'cuarto', 'jardin', 'azotea', 'jardin', 'jardin'], HO = [8, 13, 17, 9, 16, 12, 20.5, 23, 10, 18.6, 17.8, 19.2], ROPA = [{}, {}, {}, {}, { cabeza: 'mono' }, { cara: 'sol' }, { cabeza: 'audifonos' }, {}, { cuello: 'paliacate' }, { cabeza: 'sombrero' }, { cuello: 'bufanda' }, { cuello: 'bufanda' }], GES = ['sorpresa', 'enojo', 'risa', 'feliz', 'saluda', 'feliz', 'baila', 'amor', 'saluda', 'feliz', 'saluda', null];
const mueveVida = () => {
  const b = V.getBoundingClientRect(), p = Math.max(0, Math.min(1, -b.top / (b.height - innerHeight))), q = p * (VIDA.length - 1) + 0.35, i = Math.min(VIDA.length - 1, Math.floor(q)), sig = VIDA[i + 1]?.[0] ?? 365, d = Math.round(VIDA[i][0] + (sig - VIDA[i][0]) * Math.max(0, Math.min(1, i ? q - i : (q - 0.35) / 0.65)));
  $('#v-dia').textContent = `Día ${Math.max(1, Math.min(365, d))}`; $('#v-barra').style.transform = `scaleX(${1 - d / 366})`;
  if (i !== vi) { vi = i; $('#v-cap').textContent = VIDA[i][1]; vl.poner({ id: LUG[i], hora: HO[i], est: ['invierno', 'invierno', 'invierno', 'primavera', 'primavera', 'verano', 'verano', 'verano', 'otono', 'otono', 'invierno', 'otono'][i] }); vk.poner({ ropa: ROPA[i], canas: i >= 10 ? 0.7 : 0 }); vk.tinte = tinte(HO[i], LUG[i]); if (GES[i]) vk.hacer(GES[i], 2.4); }
  vk.poner({ tam: 0.46 + 0.4 * Math.min(1, d / 24) }); const f = i === VIDA.length - 1 ? 1 : i === VIDA.length - 2 ? Math.max(0, (q - i - 0.55) / 0.45) : 0; $('#v-pel').style.opacity = 1 - f; heb.style.strokeDashoffset = 100 * (1 - f);
}; let pend = false; addEventListener('scroll', () => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; mueveVida(); }); } }, { passive: true }); mueveVida();

// ---------- Hilo ----------
const cos = $('#costura'); for (let i = 0; i < 365; i++) cos.append(h('i'));
const memo = {}, TX = { 0.14: 'Ni así se muere de un día para otro, pero apenas alcanza el mes.', 0.5: 'Pasa hambre un día sí y otro no. Le alcanza para poco más de un mes.', 1: 'Una visita al día le da para conocerse bien.', 2: 'Desayuno y cena. Es el ritmo que le recomendamos a casi todos.', 3: 'El carrete completo: un año, y ni un día más.' };
const ponHilo = (v) => { const d = (memo[v] ??= simular(+v)); $('#vive').textContent = d >= 365 ? 'Vive un año entero' : `Vive unos ${d} días`; $('#vive-t').textContent = `${TX[v]} Lo calcula aquí mismo el motor de la app; cada visita toma como un minuto.`; [...cos.children].forEach((e, i) => e.classList.toggle('si', i < d)); };
$('#visitas').addEventListener('change', (e) => ponHilo(e.target.value)); (globalThis.requestIdleCallback || setTimeout)(() => ponHilo($('#visitas input:checked').value));

// ---------- Laboratorio ----------
const F = $('#mandos'), lz = ejemplar('zorruna', 1), ll = lugar($('#l-lugar'), { id: 'azotea', suelo: 0.84 }), lk = viva($('#l-pel'), lz, { base: 0.84, densidad: chico ? 1 : 1.4, tam: 0.9 }), chip = (n, v, t, si) => h('label', {}, h('input', { type: 'radio', name: n, value: v, checked: si }), h('span', {}, t));
$('#m-lugar').append(...LUGARES.map((l) => chip('lugar', l.id, l.nombre.replace(/^(El|La|Tu) /, '').replace(/^./, (x) => x.toUpperCase()), l.id === 'azotea'))); $('#m-clima').append(...[['despejado', 'Despejado'], ['nublado', 'Nublado'], ['lluvia', 'Lluvia'], ['tormenta', 'Tormenta'], ['nieve', 'Nieve'], ['niebla', 'Niebla']].map(([v, t]) => chip('clima', v, t, v === 'despejado')));
F.hora.value = Math.round(HORA * 4) / 4; acaricia($('#l-pel'), () => lk);
const lab = (nom) => {
  const hr = +F.hora.value, id = F.lugar.value, tp = F.clima.value; if (nom === 'clima' && tp === 'nieve' && +F.temp.value > 2) F.temp.value = -1; const te = +F.temp.value, ba = +F.bat.value;
  $('#o-hora').textContent = `${Math.floor(hr)}:${String(Math.round((hr % 1) * 60)).padStart(2, '0')}`; $('#o-temp').textContent = `${te}°`; $('#o-bat').textContent = `${ba}%`;
  ll.poner({ id, hora: hr, clima: tp, est: EST, luz: true, viento: tp === 'tormenta' ? 1 : 0 }); lk.tinte = tinte(hr, id, tp); lk.tiembla = te <= 10 ? 0.8 : 0; lk.humor = hr < 5.5 && nom === 'hora' ? 'cansada' : ba <= 15 ? 'cansada' : te >= 32 ? 'cansada' : 'normal'; lk.poner({ ropa: { ...(te <= 5 ? { cuello: 'bufanda', cabeza: 'gorro' } : te >= 32 ? { cara: 'sol' } : {}), ...(tp === 'lluvia' && id !== 'luna' ? { mano: 'paraguas' } : {}) } }); if (!nom) return;
  const R = reacciones({ bat: { nivel: ba / 100, cargando: false }, cl: { tipo: tp, temp: te, viento: 0 }, hora: hr, linea: true, lugares: 1 }), quiere = { bat: /^bat/, temp: /^(frio|calor)/, hora: /^(madrugada|manana)/, clima: new RegExp('^' + (tp === 'despejado' ? 'sol' : tp)) }[nom], x = R.find((q) => quiere?.test(q.clave)), l = LUGARES.find((q) => q.id === id);
  const t = nom === 'lugar' ? l.dicho : x ? x.nota : { bat: 'Tiene pila de sobra.', temp: `${te}°. Ni se inmuta.`, hora: hr > 21 ? 'Ya se le están cerrando los ojos.' : hr > 17.5 && hr < 20 ? 'Se queda viendo cómo se va el sol.' : 'Es su hora de andar por ahí.', clima: tp === 'nublado' ? 'Busca formas en las nubes. Todas son comida.' : 'Bonito día. Quiere salir.' }[nom]; const e = $('#l-dice'); e.textContent = t; e.classList.add('ve'); if (nom === 'lugar') lk.saltar(1.1); const ge = x?.gesto || (nom === 'lugar' ? 'sorpresa' : null); if (ge && lk.gesto !== ge) lk.hacer(ge, 1.3);
};
F.addEventListener('input', (e) => lab(e.target.name)); F.addEventListener('submit', (e) => e.preventDefault()); lab(); $('#l-dice').textContent = 'Cámbiale el clima o la hora.'; $('#l-dice').classList.add('ve');

// ---------- Idioma ----------
const cod2 = ejemplar('ajolota', 1), g2 = genes(cod2), hb = $('#hablante'), k2 = viva(hb, cod2, { base: 0.88, densidad: chico ? 1.1 : 1.6 }); acaricia(hb, () => k2); let canto = null;
const boca = (v) => { k2.boca = v; }, calla = () => { canto?.parar(); canto = null; k2.gesto = null; $('#cantar').textContent = 'Pedirle su canción'; };
for (const [c, q, ge] of [['hambre', 'Tengo hambre', 'sorpresa'], ['cosquillas', 'Me da risa', 'risa'], ['quiero', 'Te quiero', 'amor']]) { const t = h('span', {}, 'Tócala para oírla'), b = h('button', { onclick: () => { activar(); calla(); hablar(g2.idioma[c], g2, { animo: 0.5, alAbrir: boca }); k2.hacer(ge, 1.4); t.textContent = q; } }, h('b', {}, g2.idioma[c]), t); $('#frases').append(h('li', {}, b)); }
$('#cantar').onclick = () => { if (canto) return calla(); activar(); k2.hacer('baila', 99); canto = cantar(g2, { alAbrir: boca, cada: (i, n) => n.d >= 1 && k2.soltar('nota', 1) }); $('#cantar').textContent = 'Callarla'; const c = canto; setTimeout(() => c === canto && calla(), c.dura * 1000 + 300); };

// ---------- App jugable ----------
retrato($('#t-pel'), genes(ejemplar('michi', 3)), { densidad: 1, tam: 1, gesto: 'saluda' });
$('#arr').onclick = () => { $('#tel').replaceChildren(h('iframe', { src: 'app/?demo=1', title: 'Pelusa, versión de prueba', allow: 'autoplay' })); };
$('#hace').append(...[['lugar', 'Siete lugares con tu cielo de verdad'], ['jugar', 'Seis juegos y cinco trucos'], ['bano', 'Baño con espuma y peinados que se quedan'], ['percha', '23 prendas para combinar'], ['corazon', 'Tres antojos nuevos cada día'], ['camara', 'Fotos para guardar o mandar'], ['sobre', 'Visitas de las pelusas de tus amigos']].map(([i, t]) => h('li', { svg: UI[i] }, t)));

addEventListener('resize', () => { [...camada.map((q) => q.k), vk, lk, k2].forEach((k) => k.medir()); L.forEach((l) => l.medir()); mueveVida(); });
requestAnimationFrame(ciclo);
const q = globalThis.qrcode(0, 'M'); q.addData(new URL('adoptar.html', location.href.split('#')[0]).href); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
if ('serviceWorker' in navigator && !/^(localhost|127)/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
