import { genes, normalizarCodigo, nuevoCodigo, azar, caracter, descripcion } from './genes.js';
import { Criatura, retrato } from './criatura.js';
import { nueva } from './vida.js';
import { cargar, guardar } from './guardado.js';
import { activar, hablar, fx } from './sonido.js';
import { tonosDe } from './retrato.js';
import { $, h, dias, fecha } from './dom.js';

const D = cargar(), P = $('#paso'), el = { codigo: null, hebra: undefined }; let vivos = [];
const pon = (...x) => { vivos.forEach((k) => k.parar()); vivos = []; P.replaceChildren(...x.flat().filter(Boolean)); scrollTo(0, 0); P.focus({ preventScroll: true }); };
const anima = (cv, g, o) => { const k = new Criatura(cv, g, o); k.arrancar(); vivos.push(k); return k; };

/** Cada día llegan nueve al cajón, en tandas de tres. Mañana son otras. */
function cajon(tanda) {
  let c = null; try { c = JSON.parse(localStorage.getItem('pelusa.cajon')); } catch { /* vacío */ }
  const hoy = new Date().toDateString(); if (!c || c.dia !== hoy || c.n !== D.costurero.length) { c = { dia: hoy, n: D.costurero.length, sal: Math.random().toString(36).slice(2) }; try { localStorage.setItem('pelusa.cajon', JSON.stringify(c)); } catch { /* sin guardado */ } }
  const r = azar(c.sal + tanda); return Array.from({ length: 3 }, () => nuevoCodigo(r));
}

function ocupado() {
  const s = D.viva, cv = h('canvas', { role: 'img', 'aria-label': s.nombre, style: 'width:100%;max-width:420px;height:320px' });
  pon(h('h1', {}, `${s.nombre} te está esperando`), h('p', {}, 'Solo cabe una pelusa por bolsillo. Cuando se le acabe el hilo puedes volver aquí por otra.'), cv, h('div', { clase: 'fila-b' }, h('a', { clase: 'btn', href: 'app/' }, `Ir con ${s.nombre}`)));
  anima(cv, genes(s.codigo), { ropa: s.ropa, peinado: s.peinado, mechon: tonosDe(s.hebra) });
}
function tu() {
  const H = D.humano, no = h('input', { id: 'n', maxlength: 24, autocomplete: 'given-name', value: H.nombre }), hora = (id, v) => h('select', { id }, Array.from({ length: 24 }, (_, i) => h('option', { value: i, selected: i === v }, `${i}:00`))), a = hora('d', H.dormir), b = hora('e', H.despertar), er = h('p', { role: 'alert', style: 'color:#a51f19;font-weight:700', hidden: true });
  pon(h('h1', {}, D.costurero.length ? 'Pide otra pelusa' : 'Primero, tú'), h('p', {}, 'Ella va a usar tu nombre y tu horario. Se quedan en este navegador.'), h('form', { clase: 'papel', onsubmit: (e) => { e.preventDefault(); if (a.value === b.value) { er.textContent = 'La hora de dormir y la de despertar no pueden ser la misma.'; er.hidden = false; return; } Object.assign(H, { nombre: no.value.trim(), dormir: +a.value, despertar: +b.value }); elegir(0); } },
    h('div', { clase: 'campo' }, h('label', { for: 'n' }, '¿Cómo te llamas?'), no), h('div', { clase: 'par' }, h('div', { clase: 'campo' }, h('label', { for: 'd' }, 'Te duermes a las'), a), h('div', { clase: 'campo' }, h('label', { for: 'e' }, 'Despiertas a las'), b)), er, h('button', { clase: 'btn' }, 'Ver quién llegó hoy')));
}
function elegir(t, suelta) {
  const cods = suelta ? [suelta] : cajon(t), sig = h('button', { clase: 'btn', disabled: true, onclick: () => (D.costurero.length ? hebra() : nombre()) }, 'Llevarme a esta');
  const bs = cods.map((c) => { const g = genes(c), cv = h('canvas', { 'aria-hidden': 'true' }); D.razas[g.raza.id] ||= Date.now(); const b = h('button', { 'aria-pressed': 'false', onclick: () => { activar(); el.codigo = c; bs.forEach((x) => x.setAttribute('aria-pressed', x === b)); sig.disabled = false; hablar(g.idioma.hola, g, { edad: 0.6, animo: 1, alAbrir: (v) => { b._k.boca = v; } }); b._k.saltar(); b._k.hacer('feliz'); } }, cv, h('b', {}, g.raza.nombre), h('span', {}, `${g.rareza}. ${caracter(g.temple).join(' y ').replace(/^./, (x) => x.toUpperCase())}. ${descripcion(g)}.`)); b._c = cv; b._g = g; return b; });
  const cod = h('input', { id: 'cod', maxlength: 11, autocomplete: 'off', autocapitalize: 'characters', placeholder: 'ABCDE-23456', style: 'max-width:190px' }), er = h('p', { role: 'alert', hidden: true }, 'Ese código no existe. Son 8 o 10 letras y números, sin 0, 1, I ni O.');
  pon(h('h1', {}, suelta ? 'Aquí está' : 'Hoy llegaron estas'), h('p', {}, suelta ? 'Tócala para oír su voz.' : 'Tócalas para oír su voz. Lo que ves es como nacen: su carácter después lo haces tú.'), h('div', { clase: 'tres' }, bs), h('div', { clase: 'fila-b' }, sig, !suelta && t < 2 ? h('button', { clase: 'plano', onclick: () => elegir(t + 1) }, t ? 'Ver las últimas tres de hoy' : 'Ver otras tres') : null, suelta || t ? h('button', { clase: 'plano', onclick: () => elegir(suelta ? 0 : t - 1) }, suelta ? 'Ver las de hoy' : 'Ver las anteriores') : null),
    h('details', { style: 'margin-top:22px' }, h('summary', { style: 'cursor:pointer;font-weight:700;min-height:44px' }, 'Tengo un código de etiqueta'), h('form', { clase: 'campo', onsubmit: (e) => { e.preventDefault(); const c = normalizarCodigo(cod.value); if (c) elegir(0, c); else er.hidden = false; } }, h('label', { for: 'cod' }, 'Código'), h('div', { clase: 'fila-b', style: 'margin:0;color:var(--indigo)' }, cod, h('button', { clase: 'btn claro' }, 'Buscarla')), er)));
  guardar(D); el.codigo = null; bs.forEach((b) => { b._k = anima(b._c, b._g, { densidad: 0.75, tam: 0.95 }); });
}
function hebra() {
  const op = [...D.costurero].reverse().slice(0, 8), sig = h('button', { clase: 'btn', onclick: nombre }, 'Continuar'); el.hebra = op[0]; const cs = [];
  const bs = [...op, null].map((a, i) => { let c = null; if (a) { c = h('canvas', { 'aria-hidden': 'true' }); cs.push([c, a]); } const b = h('button', { 'aria-pressed': String(i === 0), onclick: () => { el.hebra = a; bs.forEach((x) => x.setAttribute('aria-pressed', x === b)); } }, c, h('div', {}, h('b', {}, a ? `La hebra de ${a.nombre}` : 'Sin hebra'), h('small', {}, a ? `Vivió ${dias(a.dias)}.${a.palabra ? ` Le pasa la palabra «${a.palabra}».` : ''}` : 'Que empiece de cero.'))); return b; });
  pon(h('h1', {}, '¿Le tejes una hebra?'), h('p', {}, 'Nace con un mechón de su color y ya sabe decir hola en un idioma que tú entiendes.'), h('div', { clase: 'hebras' }, bs), h('div', { clase: 'fila-b' }, sig, h('button', { clase: 'plano', onclick: () => elegir(0) }, 'Regresar'))); cs.forEach(([c, a]) => retrato(c, genes(a.codigo), { densidad: 0.4 }));
}
function nombre() {
  const g = genes(el.codigo), cv = h('canvas', { role: 'img', 'aria-label': 'La pelusa que elegiste' }), n = h('input', { id: 'nom', maxlength: 18, autocomplete: 'off' }), er = h('p', { role: 'alert', style: 'color:#a51f19;font-weight:700', hidden: true }, 'Escribe un nombre para continuar.');
  pon(h('h1', {}, 'Ponle nombre'), h('div', { clase: 'nac', style: 'margin-top:20px' }, cv, h('form', { clase: 'papel', onsubmit: (e) => { e.preventDefault(); const x = n.value.trim(); if (!x) { er.hidden = false; n.focus(); return; } nacer(x); } }, h('div', { clase: 'campo' }, h('label', { for: 'nom' }, 'Se va a llamar'), n, h('small', {}, 'No se puede cambiar después. Ella se lo aprende.')), er, h('button', { clase: 'btn' }, 'Adoptarla'))));
  const k = anima(cv, g, { tam: 0.95, mechon: tonosDe(el.hebra) }); n.addEventListener('input', () => { k.mira = [0.5, 0.3]; k.miraFija = 1; }); n.focus({ preventScroll: true });
}
function nacer(nom) {
  const fresco = cargar(); if (fresco.viva) return location.reload(); // otra pestaña se adelantó
  const a = el.hebra, t = Date.now(); D.viva = nueva({ codigo: el.codigo, nombre: nom, humano: D.humano.nombre, dormir: D.humano.dormir, despertar: D.humano.despertar, hebra: a ? { codigo: a.codigo, nombre: a.nombre, palabra: a.palabra } : null, ahora: t }); for (const k of ['_tuto']) delete D.vistas[k];
  if (!guardar(D)) { P.append(h('p', { role: 'alert', style: 'margin-top:20px;font-weight:700' }, 'Tu navegador no deja guardar datos. Sal del modo privado o permite el almacenamiento, y vuelve a intentar.')); return; }
  const g = genes(el.codigo), cv = h('canvas', { role: 'img', 'aria-label': nom }), ios = /iP(hone|ad|od)/.test(navigator.userAgent), inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  pon(h('h1', {}, 'Ya es tuya'), h('div', { clase: 'nac', style: 'margin-top:20px' }, cv, h('div', { clase: 'acta' }, h('h2', {}, nom), h('p', {}, `${g.raza.nombre}. ${descripcion(g)}. Nació el ${fecha(t, { day: 'numeric', month: 'long', year: 'numeric' })}${D.humano.nombre ? `, en el bolsillo de ${D.humano.nombre}` : ''}.`), h('p', {}, `Etiqueta ${el.codigo}`), h('p', {}, 'Trae hilo para 30 días. El resto lo ponen juntos.'))),
    h('div', { clase: 'fila-b' }, h('a', { clase: 'btn', href: 'app/' }, 'Abrir tu bolsillo')), inst ? null : h('p', {}, ios ? 'En iPhone conviene instalarla antes de empezar: la app instalada guarda sus datos aparte de Safari. Toca Compartir, luego «Agregar a inicio», ábrela desde ahí y adopta con el código de esta etiqueta. ' : 'Para tenerla siempre a la mano, instálala desde el menú de tu navegador. ', h('a', { href: 'guia.html#instalar' }, 'Cómo instalarla')));
  activar(); fx.logro(); const k = anima(cv, g, { tam: 0.95, mechon: tonosDe(a) }); k.saltar(1.2); k.hacer('feliz', 2); k.soltar('corazon', 8); setTimeout(() => hablar(g.idioma.hola, g, { edad: 0.6, animo: 1, alAbrir: (v) => { k.boca = v; } }), 700);
}
D.viva ? ocupado() : tu();
addEventListener('resize', () => vivos.forEach((k) => k.medir()));
