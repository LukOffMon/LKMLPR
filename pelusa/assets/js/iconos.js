// Dibujos en SVG, trazo tipo puntada. Todos en caja de 48.
const N = '#16224a';
const s = (x) => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="${N}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${x}</svg>`;
const p = (d, f = 'none', e = '') => `<path d="${d}" fill="${f}" ${e}/>`;
const c = (x, y, r, f = 'none', e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
export const COMIDA = {
  galleta: s(p('M9 27c-2-10 7-19 17-18 3 0 3 4 6 5 3 0 4 3 7 4 3 8-2 20-14 21-9 1-15-5-16-12z', '#d99a52') + c(20, 20, 2.4, N) + c(29, 26, 2.4, N) + c(19, 30, 2.4, N)),
  tortilla: s(c(24, 24, 16, '#f6dc9a') + p('M17 20l3 1M28 17l3 2M25 27l3-1M16 29l3 2M31 30l-1 2', 'none', 'stroke="#c48a35"')),
  queso: s(p('M6 30l22-17c8 1 14 8 14 17v7H6z', '#fbcf4e') + p('M6 30h36') + c(17, 34, 1.8, '#d99a1d') + c(29, 24, 2.6, '#d99a1d') + c(33, 34, 1.6, '#d99a1d')),
  uva: s([[17, 20], [28, 20], [22.5, 28], [33, 28], [12, 28], [18, 36], [28, 36]].map(([x, y]) => c(x, y, 5.6, '#8d5fd3')).join('') + p('M23 15c0-5 3-8 8-8')),
  fideo: s(p('M8 26h32c0 9-6 15-16 15S8 35 8 26z', '#e9584b') + p('M13 26c0-9 7-9 7 0M20 26c0-12 9-12 9 0M28 26c0-9 7-9 7 0', 'none', 'stroke="#e2a921" stroke-width="3.4"')),
  palomita: s(p('M15 33c-7 0-9-8-3-11-3-7 6-12 11-7 5-6 14-1 12 6 7 2 6 11-1 12-3 6-15 6-19 0z', '#fffaf0') + p('M21 26c1 3 5 3 6 0', 'none', 'stroke="#e2a921"')),
  zanahoria: s(p('M29 17c5 5-6 19-20 24 3-14 14-29 20-24z', '#f08233') + p('M29 17c0-5 3-9 6-10M31 19c4-1 8 0 10 2M30 17c4-3 7-3 10-3', 'none', 'stroke="#3f8a46" stroke-width="3"') + p('M20 27l3 2M16 33l3 2')),
  cacahuate: s(p('M17 7c7-1 9 6 8 11 0 4 7 6 7 13 0 7-6 10-11 10-7 0-11-6-9-13 1-4-2-6-2-11 0-6 3-9 7-10z', '#d9a764') + p('M17 15v3M22 28v4M18 33v2', 'none', 'stroke="#9a6a2c"')),
  chocolate: s(p('M12 8h24v32H12z', '#7a452e') + p('M24 8v32M12 18.500h24M12 29h24')),
  paleta: s(p('M24 26v16') + c(24, 17, 11, '#f283b0') + p('M24 17c0-3 5-3 5 1s-9 5-10-1 6-9 10-6', 'none', 'stroke="#fff"')),
};
export const HALLAZGOS = [
  ['corcholata', 'Corcholata', 'Se la pone de sombrero.', p('M24 7l5 3 6-1 2 6 5 3-2 6 2 6-5 3-2 6-6-1-5 3-5-3-6 1-2-6-5-3 2-6-2-6 5-3 2-6 6 1z', '#d8322b') + c(24, 24, 8, '#fff')],
  ['boleto', 'Boleto usado', 'Pregunta a dónde fueron.', p('M6 15h36v6a4 4 0 0 0 0 7v6H6v-6a4 4 0 0 0 0-7z', '#fbdc74') + p('M30 15v19', 'none', 'stroke-dasharray="2 4"') + p('M12 22h11M12 28h8')],
  ['canica', 'Canica', 'Vio su propio reflejo y la saludó.', c(24, 24, 14, '#8fd0f2') + p('M16 28c6-14 12 4 17-9', 'none', 'stroke="#2b74c9" stroke-width="4"')],
  ['llave', 'Llavecita', 'No sabe qué abre. Sospecha de todo.', c(16, 17, 8, '#e2a921') + p('M22 23l16 16M33 34l4-4M28 29l4-4')],
  ['clip', 'Clip', 'Lo usa de tobogán.', p('M32 14v18a8 8 0 0 1-16 0V13a5 5 0 0 1 10 0v17a2 2 0 0 1-4 0V16')],
  ['moneda', 'Moneda vieja', 'La guarda por si suben los precios.', c(24, 24, 15, '#d6dbe6') + c(24, 24, 10) + p('M24 19v10M21 21h6M21 27h6')],
  ['frijol', 'Frijol', 'Está segura de que es un huevo.', p('M13 17c5-9 23-8 23 5 0 11-10 19-18 14-6-4 0-8-1-11-1-3-6-3-4-8z', '#6d3340') + p('M27 19c2 1 3 3 2 5', 'none', 'stroke="#e6b3bb"')],
  ['liga', 'Liga', 'Salió disparada. Quiere otra vez.', p('M10 23c2-13 27-15 29-1 2 12-13 6-17 9-6 5-14 4-12-8z', 'none', 'stroke="#d8322b" stroke-width="4"')],
  ['curita', 'Curita', 'Dice que es una cobija.', p('M9 28L28 9c5-3 14 6 11 11L20 39C14 42 6 33 9 28z', '#efb98a') + p('M20 17l11 11') + c(24, 24, 1, N)],
  ['piedrita', 'Piedrita', 'Le puso nombre. No te quiere decir cuál.', p('M9 31c0-9 7-16 16-15 9 0 15 7 14 15-1 7-29 7-30 0z', '#9aa6b8') + p('M18 23c2-2 5-3 7-2', 'none', 'stroke="#fff"')],
  ['semilla', 'Semilla', 'La regó con té. Todavía nada.', p('M24 8c9 9 11 30 0 32-11-2-9-23 0-32z', '#b98a4a') + p('M24 16v16', 'none', 'stroke="#fff3d6"')],
  ['estampilla', 'Estampilla', 'Trató de mandarse por correo.', p('M9 11h30v26H9z', '#fff', 'stroke-dasharray="3 3"') + p('M14 16h20v16H14z', '#74b8ea') + p('M15 31l7-8 5 5 3-3 4 6', '#97c777')],
].map(([id, nombre, dicho, d]) => ({ id, nombre, dicho, svg: s(d) }));

export const UI = {
  comida: s(p('M7 25h34c0 9-7 15-17 15S7 34 7 25z') + p('M18 18c-3-3 2-5 0-9M27 18c-3-3 2-5 0-9')),
  peine: s(p('M8 12h32v9H8z') + p('M11 21v17M17 21v14M23 21v14M29 21v14M35 21v17')),
  mano: s(p('M16 26V13a3.200 3.200 0 0 1 6.400 0v9M22.400 21V10a3.200 3.200 0 0 1 6.400 0v11M28.800 21v-8a3.200 3.200 0 0 1 6.400 0v14c0 9-5 14-11.500 14-7 0-9-4-14-13-2-4 3-6 5-3l1.500 3')),
  jugar: s(c(24, 24, 15) + p('M10 19c9 6 20 6 28 0M14 35c5-7 15-7 20 0')),
  platicar: s(p('M8 11h32v21H24l-9 8v-8H8z') + p('M16 19h16M16 25h9')),
  cuaderno: s(p('M12 7h26v34H12z') + p('M18 7v34M8 14h7M8 24h7M8 34h7M24 16h8M24 22h8')),
  luna: s(p('M31 8a17 17 0 1 0 9 26A15 15 0 0 1 31 8z', '#fbdc74')),
  sol: s(c(24, 24, 8, '#f5b52e') + p('M24 6v5M24 37v5M6 24h5M37 24h5M11 11l4 4M33 33l4 4M37 11l-4 4M15 33l-4 4')),
  boton: s(c(24, 24, 16, '#f2a32c') + c(24, 24, 11) + c(20.500, 20.500, 1.200, N) + c(27.500, 20.500, 1.200, N) + c(20.500, 27.500, 1.200, N) + c(27.500, 27.500, 1.200, N)),
  carrete: s(p('M12 7h24v6H12zM12 35h24v6H12z', '#e8c79a') + p('M15 13h18v22H15z', '#f2a32c') + p('M15 19l18-3M15 25l18-3M15 31l18-3')),
  taza: s(p('M9 18h25v12c0 6-5 10-12 10S9 36 9 30z', '#c9e8b9') + p('M34 21c8-1 8 11 0 11M17 12c-2-2 1-4 0-6M25 12c-2-2 1-4 0-6')),
  abrazo: s(p('M24 40C10 30 6 23 8 16c2-7 12-9 16-1 4-8 14-6 16 1 2 7-2 14-16 24z', '#f283b0')),
  cerrar: s(p('M12 12l24 24M36 12L12 36')), atras: s(p('M29 10L15 24l14 14')),
  sonido: s(p('M8 19h8l10-8v26l-10-8H8z') + p('M32 18c3 3 3 9 0 12M37 13c6 6 6 16 0 22')), mudo: s(p('M8 19h8l10-8v26l-10-8H8z') + p('M33 19l9 10M42 19l-9 10')),
  ubicacion: s(p('M24 42C14 30 11 25 11 19a13 13 0 0 1 26 0c0 6-3 11-13 23z') + c(24, 19, 5)),
  lluvia: s(p('M14 27c-8 0-8-11 0-11 2-9 17-9 19 0 9-1 9 11 1 11z', '#dbe6f5') + p('M16 33l-2 6M25 33l-2 6M34 33l-2 6', 'none', 'stroke="#2b74c9"')),
  nube: s(p('M14 33c-9 0-9-12 0-12 2-10 18-10 20 0 9-1 9 12 1 12z', '#eef3fa')), nieve: s(p('M24 7v34M9 15.500l30 17M39 15.500l-30 17', 'none', 'stroke="#2b74c9"')),
  bateria: s(p('M6 15h32v18H6zM38 21h4v6h-4') + p('M10 19h8v10h-8z', '#d8322b')), carga: s(p('M27 5L12 27h11l-3 16 16-23H25z', '#fbcf4e')),
  movimiento: s(p('M17 8h14v32H17z') + p('M10 15l-4 9 4 9M38 15l4 9-4 9')), microfono: s(p('M18 9a6 6 0 0 1 12 0v13a6 6 0 0 1-12 0z') + p('M11 21c0 17 26 17 26 0M24 34v8M17 42h14')),
  reloj: s(c(24, 24, 17) + p('M24 13v11l8 5')), sobre: s(p('M6 12h36v25H6z') + p('M6 13l18 14 18-14')), casa: s(p('M8 23L24 8l16 15M12 20v20h24V20') + p('M20 40V28h8v12')),
};
