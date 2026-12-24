/** Crea nodos. El texto siempre entra como texto, nunca como HTML; `svg` es solo para dibujos propios. */
export function h(tag, p = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p || {})) {
    if (v == null || v === false) continue;
    if (k === 'svg') e.insertAdjacentHTML('afterbegin', v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'clase') e.className = v;
    else if (k === 'estilo') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const x of hijos.flat(3)) if (x != null && x !== false) e.append(x);
  return e;
}
export const $ = (s) => document.querySelector(s);
export const fecha = (t, o = { day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('es-MX', o).format(t);
export const dias = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
