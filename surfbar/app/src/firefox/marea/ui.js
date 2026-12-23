/* Marea: small helpers for its pages. Page text always goes in as text, never as HTML. */
'use strict';
const M = window.Marea;
const $ = (s, r = document) => r.querySelector(s);
const ask = (what, args) => browser.runtime.sendMessage({ do: what, ...args });
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'cls') e.className = v; else if (k === 'css') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
const paintAccent = (cfg) => document.documentElement.style.setProperty('--accent', cfg.accent);
function favicon(icon, title) {
  const letter = () => h('span', { cls: 'fav letter' }, (title || '?').trim().slice(0, 1).toUpperCase());
  if (!/^(data:image\/|https?:)/.test(icon || '')) return letter();
  const i = h('img', { cls: 'fav', src: icon, alt: '' }); i.addEventListener('error', () => i.replaceWith(letter())); return i;
}
const onTell = (types, fn) => { let t = 0; browser.runtime.onMessage.addListener((m) => { if (m && types.includes(m.type)) { clearTimeout(t); t = setTimeout(fn, 80); } }); };
const errText = (e) => String((e && e.message) || e);
