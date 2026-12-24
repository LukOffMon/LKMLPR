import { genes, ejemplar, RAZAS, razaDe, rarezaRaza, probRaza, descripcion } from './genes.js';
import { Criatura, retrato } from './criatura.js';
import { Lugar, LUGARES, tinte } from './lugares.js';
import { ACCESORIOS } from './ropa.js';
import { activar, hablar, cantar } from './sonido.js';
import { cargar } from './guardado.js';
import { h, $ } from './dom.js';
const D = cargar(), NIV = ['Común', 'Poco común', 'Rara', 'Rarísima', 'Legendaria'], CL = { despejado: 'Despejado', nublado: 'Nublado', lluvia: 'Lluvia', nieve: 'Nieve', niebla: 'Niebla', tormenta: 'Tormenta' }, cada = (z) => `1 de cada ${Math.round(1 / probRaza(z))}`;
const n = RAZAS.filter((z) => D.razas[z.id]).length; $('#conoces').textContent = n ? `Ya conoces ${n} de ${RAZAS.length}.` : '';
const ojo = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; ojo.unobserve(e.target); requestAnimationFrame(() => retrato(e.target, genes(ejemplar(e.target.dataset.z)), { densidad: 1, tam: e.target.dataset.z === 'conejina' ? 0.86 : 1 })); }), { rootMargin: '300px' });
for (const z of RAZAS) { const c = h('canvas', { 'data-z': z.id, 'aria-hidden': 'true' }); $('#album').append(h('li', { 'data-r': rarezaRaza(z) }, h('button', { onclick: () => { history.replaceState(null, '', '#' + z.id); abrir(z.id); } }, c, h('b', {}, z.nombre), h('span', {}, `${rarezaRaza(z)}, ${cada(z)}`), D.razas[z.id] ? h('small', {}, 'Ya la conoces') : null))); ojo.observe(c); }
const filtra = (r) => { document.querySelectorAll('#album li').forEach((l) => { l.hidden = r && l.dataset.r !== r; }); [...$('#filtro').children].forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.r || null) === r))); };
$('#filtro').append(...[null, ...NIV].map((r) => h('button', { 'data-r': r, onclick: () => filtra(r) }, r || 'Todas'))); filtra(null);

let vivo = null;
function abrir(id) {
  const z = razaDe(id), d = $('#ficha'); let num = 0, k = null, canto = null, raf, u = 0; cierra();
  const lu = h('canvas', { 'aria-hidden': 'true' }), cv = h('canvas', { role: 'img', 'aria-label': `Una ${z.nombre}` }), des = h('p'), H = { luna: 22, azotea: 18.7, ventana: 10, jardin: 11, playa: 13, cuarto: 21 }[z.lugar];
  const pon = () => { k?.parar(); canto?.parar(); const g = genes(ejemplar(id, num)); k = new Criatura(cv, g, { base: 0.84, densidad: 1.4, tam: id === 'conejina' ? 0.8 : 0.9 }); k.tinte = tinte(H, z.lugar, z.clima); k.arrancar(); k.hacer('saluda', 1.6); k.saltar(0.7); des.textContent = `${descripcion(g)}, ${g.ojos.nombre}.`; };
  const boca = (v) => { k.boca = v; }, i = RAZAS.indexOf(z), ir = (q) => { const x = RAZAS[(i + q + RAZAS.length) % RAZAS.length].id; history.replaceState(null, '', '#' + x); abrir(x); };
  d.replaceChildren(h('div', { clase: 'esc' }, lu, cv), h('div', { clase: 'info' }, h('h2', {}, z.nombre), h('p', { clase: 'di' }, z.dicho), des, h('dl', {}, h('dt', {}, 'Rareza'), h('dd', {}, `${rarezaRaza(z)}. Llega ${cada(z)}.`), h('dt', {}, 'Su lugar'), h('dd', {}, LUGARES.find((l) => l.id === z.lugar).nombre), h('dt', {}, 'Su clima'), h('dd', {}, CL[z.clima]), h('dt', {}, 'Una costumbre'), h('dd', {}, z.costumbre)),
    h('div', { clase: 'fila-b' }, h('button', { clase: 'btn', onclick: () => { activar(); canto?.parar(); hablar(k.g.idioma.hola + ' ' + k.g.idioma.feliz, k.g, { animo: 1, alAbrir: boca }); k.hacer('feliz'); } }, 'Oír su voz'), h('button', { clase: 'btn claro', onclick: () => { activar(); canto?.parar(); canto = cantar(k.g, { alAbrir: boca }); k.hacer('baila', canto.dura); } }, 'Que cante'), h('button', { clase: 'btn claro', onclick: () => { num++; pon(); } }, 'Ver otra igual'), h('button', { clase: 'btn claro', onclick: () => { const de = (s) => { const l = ACCESORIOS.filter((a) => a.sitio === s); return Math.random() < 0.6 ? l[Math.floor(Math.random() * l.length)].id : undefined; }; k.poner({ ropa: Object.fromEntries(['cabeza', 'cara', 'cuello', 'mano'].map((s) => [s, de(s)]).filter((x) => x[1])) }); k.saltar(0.8); } }, 'Vestirla'))),
    h('div', { clase: 'pasa' }, h('button', { clase: 'plano', onclick: () => ir(-1) }, 'Anterior'), h('button', { clase: 'plano', onclick: () => ir(1) }, 'Siguiente'), h('button', { clase: 'plano', onclick: () => d.close() }, 'Cerrar')));
  if (!d.open) { d.tabIndex = -1; d.showModal(); } d.scrollTop = 0; const L = new Lugar(lu); L.poner({ id: z.lugar, hora: H, clima: z.clima, est: z.clima === 'nieve' ? 'invierno' : 'primavera', suelo: 0.84 }); pon();
  let p = null; cv.addEventListener('pointermove', (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; k.mirar(x, y); if (p) k.tocar(x, y, x - p[0], y - p[1]); p = [x, y]; }); cv.addEventListener('pointerdown', () => k.soltar('corazon', 3));
  const f = (t) => { raf = requestAnimationFrame(f); const dt = (t - u) / 1000; if (dt < 0.032) return; u = t; L.dibujar(Math.min(dt, 0.1)); }; raf = requestAnimationFrame(f); const med = () => { L.medir(); k.medir(); }; addEventListener('resize', med);
  vivo = () => { cancelAnimationFrame(raf); k.parar(); canto?.parar(); removeEventListener('resize', med); };
}
function cierra() { vivo?.(); vivo = null; }
$('#ficha').addEventListener('close', () => { cierra(); history.replaceState(null, '', location.pathname); }); $('#ficha').addEventListener('click', (e) => { if (e.target === $('#ficha')) $('#ficha').close(); });
const alHash = () => { const id = location.hash.slice(1); if (RAZAS.some((z) => z.id === id)) abrir(id); }; alHash(); addEventListener('hashchange', alHash);
