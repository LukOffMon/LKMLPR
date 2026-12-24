import { genes, nuevoCodigo, COMBINACIONES, descripcion } from './genes.js';
import { Criatura, retrato } from './criatura.js';
import { simular } from './vida.js';
import { activar, hablar } from './sonido.js';
import { cargar } from './guardado.js';
import { UI } from './iconos.js';
import { $, h } from './dom.js';

const D = cargar();
if (D.viva) { $('#cta').textContent = `Ir con ${D.viva.nombre}`; $('#cta').href = 'app/'; } else $('#abrir').textContent = 'Abrir la app';

// Solo se anima lo que se ve
const ver = (cv, k) => new IntersectionObserver((e) => { k.oculta = !e[0].isIntersecting; }).observe(cv);
const acaricia = (cv, k) => { let u = null; cv.addEventListener('pointermove', (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; k.mirar(x, y); if (u) k.tocar(x, y, x - u[0], y - u[1]); u = [x, y]; }); cv.addEventListener('pointerleave', () => { u = null; }); cv.addEventListener('pointerdown', () => { k.saltar(0.6); k.soltar('corazon', 2); }); };

const HEROES = ['SU2H-PW5D', 'U9HG-PW5D', 'JXWG-PW5D', 'BCVG-PW5D', 'S7SH-PW5D', '4WEG-PW5D']; let nH = 0;
const heroe = $('#heroe'); let k1;
const ponHeroe = (cod) => { const g = genes(cod); k1?.parar(); k1 = new Criatura(heroe, g, { base: 0.93, densidad: innerWidth < 700 ? 1.3 : 2.2, tam: 0.98 }); k1.arrancar(); ver(heroe, k1); };
ponHeroe(HEROES[0]);
heroe.addEventListener('pointermove', (e) => { const b = heroe.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; k1.mirar(x, y); if (heroe._u) k1.tocar(x, y, x - heroe._u[0], y - heroe._u[1]); heroe._u = [x, y]; });
heroe.addEventListener('pointerleave', () => { heroe._u = null; }); heroe.addEventListener('pointerdown', () => { k1.hacer('feliz', 1.2); k1.soltar('corazon', 3); });
$('#otra').onclick = () => { ponHeroe(HEROES[++nH] || nuevoCodigo()); k1.saltar(1.1); };
addEventListener('resize', () => { k1.medir(); k2.medir(); });

// Hilo
const cos = $('#costura'); for (let i = 0; i < 365; i++) cos.append(h('i'));
const memo = {}, TX = { 0.14: 'Ni así se muere de un día para otro, pero apenas alcanza el mes.', 0.5: 'Pasa hambre un día sí y otro no. Le alcanza para poco más de un mes.', 1: 'Una visita al día le da para conocerse bien.', 2: 'Desayuno y cena. Es el ritmo que le recomendamos a casi todos.', 3: 'El carrete completo: un año, y ni un día más.' };
const ponHilo = (v) => { const d = (memo[v] ??= simular(+v)); $('#vive').textContent = d >= 365 ? 'Vive un año entero' : `Vive unos ${d} días`; $('#vive-t').textContent = `${TX[v]} Lo calcula aquí mismo el motor de la app; cada visita toma como un minuto.`; [...cos.children].forEach((e, i) => e.classList.toggle('si', i < d)); };
$('#visitas').addEventListener('change', (e) => ponHilo(e.target.value)); (globalThis.requestIdleCallback || setTimeout)(() => ponHilo($('#visitas input:checked').value));

// Idioma
const g2 = genes('CHKA-2345'), hb = $('#hablante'), k2 = new Criatura(hb, g2, { base: 0.88, densidad: 1.6 }); k2.arrancar(); ver(hb, k2); acaricia(hb, k2);
for (const [c, q, ge] of [['hambre', 'Tengo hambre', 'sorpresa'], ['cosquillas', 'Me da risa', 'risa'], ['quiero', 'Te quiero', 'amor']]) {
  const t = h('span', {}, 'Tócala para oírla'), b = h('button', { onclick: () => { activar(); hablar(g2.idioma[c], g2, { animo: 0.5, alAbrir: (v) => { k2.boca = v; } }); k2.hacer(ge, 1.4); t.textContent = q; } }, h('b', {}, g2.idioma[c]), t); $('#frases').append(h('li', {}, b));
}

// Sentidos
$('#sent').append(...[['nube', 'El clima', 'Tiembla con el frío, se derrite con el calor y se asusta con los truenos. Con lluvia, la ves caer en la boca del bolsillo.'], ['ubicacion', 'El lugar', 'Se afloja al llegar a casa, husmea los lugares nuevos y anota en su diario cuando salen de viaje.'], ['bateria', 'La batería', 'Le da sueño cuando te queda poca y se acurruca cuando conectas el cargador. En Android y Chrome.'],
  ['reloj', 'La hora', 'Duerme cuando tú duermes. Si abres a las tres de la mañana, te pregunta por qué no te has dormido.'], ['movimiento', 'El movimiento', 'Se ladea contigo. Si la sacudes se marea, y se le nota el coraje.'], ['microfono', 'El ruido', 'Un grito la espanta, un soplido la despeina y una canción bajita la duerme.'],
  ['cuaderno', 'Las fechas', 'Sabe de tu cumpleaños, del cambio de estación y de Navidad. En Día de Muertos la visitan las que ya no están.'], ['sobre', 'Otras pelusas', 'Mándala de visita con un código QR. Se acuerda de todas las que conoce.']].map(([i, t, x]) => h('li', { svg: UI[i] }, h('div', {}, h('b', {}, t), x))));

// Cajón
$('#combi').textContent = `Más de ${Math.floor(COMBINACIONES / 1e6).toLocaleString('es-MX')} millones de`;
const saca = () => $('#rejilla').replaceChildren(...Array.from({ length: 8 }, () => { const g = genes(nuevoCodigo()), c = h('canvas', { role: 'img', 'aria-label': descripcion(g) }), f = h('figure', {}, c, h('figcaption', {}, h('b', {}, g.rareza), h('br'), g.color.nombre[0].toUpperCase() + g.color.nombre.slice(1), g.orejas.id === 'ninguna' ? '' : `, ${g.orejas.nombre}`)); requestAnimationFrame(() => retrato(c, g, { densidad: 0.7, tam: 1.1 })); return f; }));
$('#ocho').onclick = saca; new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); saca(); } }, { rootMargin: '300px' }).observe($('#rejilla'));

const q = globalThis.qrcode(0, 'M'); q.addData(new URL('adoptar.html', location.href.split('#')[0]).href); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
if ('serviceWorker' in navigator && !/^(localhost|127)/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
