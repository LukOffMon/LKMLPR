/* Archivos: SurfBar's file explorer. The window only draws and asks; every change to a file happens in explorer.js. */
(() => {
  'use strict';
  const api = window.shellApi, call = api.call, I = window.ICON;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const clean = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  window.addEventListener('error', (e) => api.error(`archivos: ${e.message} @${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => { toast(clean(e.reason), { error: true }); api.error('archivos: ' + clean(e.reason)); });

  const COLOR = { red: '#ff6b5e', orange: '#ff9f43', yellow: '#f5c945', green: '#4fcf8b', blue: '#4d9dff', purple: '#a78bfa', gray: '#98a2b5' };
  const COLOR_ES = { red: 'Rojo', orange: 'Naranja', yellow: 'Amarillo', green: 'Verde', blue: 'Azul', purple: 'Morado', gray: 'Gris' };
  const nf = new Intl.NumberFormat('es-MX'), coll = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  const bytes = (b) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = b || 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${i === 0 || b >= 100 ? Math.round(b) : b.toFixed(1)} ${u[i]}`; };
  const day = (t) => { if (!t) return '—'; const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); const hm = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); return k === 0 ? `Hoy, ${hm}` : k === 1 ? `Ayer, ${hm}` : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); };
  const count = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
  const SEP = '\\', base = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p, dirOf = (p) => { const i = p.lastIndexOf(SEP); return i <= 2 ? p.slice(0, 3) : /^\\\\[^\\]+$/.test(p.slice(0, i)) ? p : p.slice(0, i); }; // a shared folder (\\pc\fotos) has nothing above it
  const url = (p) => 'file:///' + p.split(SEP).map((x, i) => (i === 0 ? x : encodeURIComponent(x))).join('/');
  const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };

  let S = {}, X = { favorites: [], recent: [], shelf: [], labels: {}, prefs: {}, painted: {} }, PLACES = [], DRIVES = [];
  let tabs = [], tab = null, clip = { files: [], cut: false }, busyMenu = null;
  const Z = () => (S.textScale || 100) / 100; // the body is zoomed by this; the mouse and getBoundingClientRect are not
  const P = () => X.prefs, pane = () => tab.panes[tab.active];

  // ---------------------------------------------------------------- pictures
  const glyphs = { downloads: 'M48 34v17m-7-6 7 7 7-7M37 55v4h22v-4', music: 'M44 54V37l13-3v17M44 54a5 4 0 1 1-5-4h5m13 1a5 4 0 1 1-5-4h5', videos: 'M41 35l17 11-17 11z', documents: 'M39 34h18v25H39zM43 41h10M43 46h10M43 51h6', pictures: 'M35 36h26v21H35zM36 54l8-9 6 7 4-4 6 7M54 41h1', desktop: 'M34 35h28v18H34zM48 53v6m-7 0h14', home: 'M35 46l13-12 13 12M39 44v14h18V44' };
  function folderSvg(c, p, small) {
    if (small) return `<svg class="fo" viewBox="0 0 20 20" aria-hidden="true"><path fill="${c}" d="M1 5q0-2 2-2h5l2 2h7q2 0 2 2v9q0 1-2 1H3q-2 0-2-2Z"/><path fill="#fff" opacity=".32" d="M1 7h18v8q0 2-2 2H3q-2 0-2-2Z"/></svg>`;
    const glyph = glyphs[PLACES.find((x) => x.path === p)?.key];
    return `<svg class="fo" viewBox="0 0 96 78" aria-hidden="true"><path fill="${c}" d="M5 14Q5 6 13 6H34Q38 6 41 9L46 14H83Q91 14 91 22V64H5Z"/><path fill="#192838" opacity=".19" d="M5 14Q5 6 13 6H34Q38 6 41 9L46 14H83Q91 14 91 22V64H5Z"/><rect x="11" y="18" width="74" height="34" rx="4" fill="#f7faff"/><path fill="${c}" d="M3 32Q3 25 10 25H86Q93 25 93 32L90 65Q89 72 82 72H14Q7 72 6 65Z"/><path fill="#fff" opacity=".19" d="M3 32Q3 25 10 25H86Q93 25 93 32L92 42H4Z"/><path stroke="#fff" stroke-width="2" opacity=".44" d="M10 26h76"/>${glyph ? '<path stroke="#142844" opacity=".52" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" d="' + glyph + '"/>' : ''}</svg>`;
  }
  const KC = { Video: '#e0567a', Imagen: '#4fcf8b', Audio: '#a78bfa', PDF: '#ff6b5e', Documento: '#4d9dff', 'Hoja de cálculo': '#3fb57f', 'Presentación': '#ff9f43', 'Archivo comprimido': '#c9a24b', Programa: '#7d89a1', Archivo: '#8a94a8' };
  const paperSvg = (it, small) => {
    const x = (extOf(it.name) || it.kind).slice(0, small ? 1 : 4).toUpperCase(), c = KC[it.kind] || KC.Archivo;
    if (small) return `<svg class="pa" viewBox="0 0 20 20" aria-hidden="true"><path fill="${c}" d="M3 1h10l4 4v14H3z"/><path d="M12 1v5h5" fill="#fff" opacity=".65"/><text x="10" y="16" text-anchor="middle" font-size="11" font-weight="700" fill="#162337">${esc(x)}</text></svg>`;
    const mark = ({ Video: 'M24 18l16 9-16 10Z', Imagen: 'M14 37l11-14 8 9 5-5 9 10', Audio: 'M17 25v6m7-12v18m7-23v28m7-21v14m7-9v4', 'Archivo comprimido': 'M26 9h6v6h-6v6h6v6h-6v6h6v6h-6' })[it.kind] || 'M14 20h18M14 28h31M14 36h23';
    return `<svg class="pa" viewBox="0 0 64 78" aria-hidden="true"><path d="M10 2h31l19 19v49q0 6-6 6H10q-6 0-6-6V8Q4 2 10 2Z" fill="#f4f6fa" stroke="#bec8d6"/><path d="M41 2v13q0 6 6 6h13" fill="#c5d0e0"/><path stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none" d="${mark}"/><rect x="1" y="48" width="53" height="22" rx="5" fill="${c}"/><text x="28" y="64" text-anchor="middle" font-weight="700" font-size="13" fill="#152136">${esc(x)}</text></svg>`;
  };
  const folderColor = (p) => COLOR[X.labels[p]] || S.accent || '#3d8bff';
  const THUMB = new Map(), HAS_THUMB = new Set(['Imagen', 'Video', 'PDF']);
  const wantsIcon = (it) => /^(exe|lnk|msi|ico|url|appref-ms)$/.test(extOf(it.name));
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); loadThumb(e.target); } }), { rootMargin: '250px' });
  async function loadThumb(node) {
    const it = node._it, icon = wantsIcon(it), k = thumbKey(it);
    let src = THUMB.get(k);
    if (src === undefined) { src = await call('x:thumb', it.path, 256, icon).catch(() => null); if (THUMB.size > 1500) THUMB.clear(); THUMB.set(k, src); }
    if (!src || !node.isConnected) return;
    showThumb(node, it, src);
  }
  const thumbKey = (it) => `${it.path}|${it.mtime}`;
  function showThumb(node, it, src) { const im = new Image(); im.alt = ''; im.draggable = false; im.src = src; if (!wantsIcon(it)) im.className = 'ph'; node.replaceChildren(im); if (it.kind === 'Video') node.append(el('span', 'play', I('play'))); }
  function picOf(it, small) { const p = el('div', 'pic'); if (it.dir) p.innerHTML = folderSvg(folderColor(it.path), it.path, small); else { p.innerHTML = paperSvg(it, small); const src = THUMB.get(thumbKey(it)); if (src) showThumb(p, it, src); else if (!it.archive && src === undefined && (HAS_THUMB.has(it.kind) || wantsIcon(it))) { p._it = it; seen.observe(p); } } return p; }

  // ---------------------------------------------------------------- small UI
  let toastT = null;
  function toast(text, o = {}) { const t = $('#toast'); clearTimeout(toastT); const d = el('div', o.error ? 'err' : '', `<span>${esc(text)}</span>`); if (o.action) { const b = el('button', '', esc(o.action)); b.onclick = () => { t.replaceChildren(); o.run(); }; d.append(b); } t.replaceChildren(d); toastT = setTimeout(() => t.replaceChildren(), o.error ? 6000 : 4200); }
  const fail = (e) => { toast(clean(e), { error: true }); };
  const undoable = (text) => toast(text, { action: 'Deshacer', run: undo });
  function closeMenu() { if (busyMenu) { busyMenu.remove(); busyMenu = null; } }
  // items: [label, icon, fn or more items, {kbd, sel}] | '-' | Element
  function menu(x, y, items, up) {
    closeMenu(); const m = busyMenu = el('div', 'menu' + (up ? ' in' : '')); m.setAttribute('role', 'menu');
    const again = up && up !== 1 ? () => menu(x, y, up, 1) : null; if (again) { const b = el('button', 'back', `${I('chevronL')}<span>Atrás</span>`); b.setAttribute('role', 'menuitem'); b.onclick = again; m.append(b, el('hr')); }
    for (const it of items) {
      if (!it) continue; if (it === '-') { if (m.lastChild && m.lastChild.tagName !== 'HR') m.append(el('hr')); continue; } if (it instanceof Element) { m.append(it); continue; }
      const [l, ic, fn, o = {}] = it, sub = Array.isArray(fn); if (sub && !fn.some(Boolean)) continue;
      const b = el('button', o.sel ? 'sel' : '', `${I(o.sel ? 'check' : ic || 'chevron')}<span>${esc(l)}</span>${sub ? I('chevron', 'go') : o.kbd ? `<kbd>${o.kbd}</kbd>` : ''}`); b.setAttribute('role', 'menuitem'); if (sub) b.setAttribute('aria-haspopup', 'menu');
      b.onclick = () => { if (sub) return menu(x, y, fn, items); closeMenu(); fn(); }; m.append(b);
    }
    document.body.append(m); const z = Z(); m.style.left = Math.max(8, Math.min(x / z, innerWidth / z - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y / z, innerHeight / z - m.offsetHeight - 8)) + 'px'; // offset*: the opening animation shrinks the other measure
    m.addEventListener('keydown', (e) => { const bs = $$('button', m), i = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') bs[(i + 1) % bs.length].focus(); else if (e.key === 'ArrowUp') bs[(i - 1 + bs.length) % bs.length].focus(); else if (e.key === 'ArrowRight' && bs[i]?.hasAttribute('aria-haspopup')) bs[i].click(); else if (e.key === 'ArrowLeft' && again) again(); else return; e.preventDefault(); e.stopPropagation(); });
    const f = $('button', m); if (f) f.focus({ focusVisible: false });
  }
  addEventListener('pointerdown', (e) => { if (busyMenu && !busyMenu.contains(e.target)) closeMenu(); }, true); addEventListener('blur', closeMenu);
  const menuAt = (b, items) => { const r = b.getBoundingClientRect(); menu(r.left, r.bottom + 6, items); };
  let dlg = null; // the open dialog: keys never reach the files behind it
  function dialog(title, html, buttons) {
    const v = el('div', 'veil'), d = el('div', 'dlg', `<h2>${esc(title)}</h2><div class="sc">${html}</div><div class="ft"><span class="msg"></span></div>`); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', title);
    const prev = dlg, focus = document.activeElement; d.setAttribute('aria-modal', 'true');
    const close = () => { v.remove(); if (dlg === o) dlg = prev; if (focus?.isConnected) focus.focus({ preventScroll: true }); if (o.onclose) o.onclose(); }, o = { el: d, close, msg: (t) => { $('.msg', d).textContent = t; } };
    for (const [l, cls, fn] of buttons) { const b = el('button', 'btn ' + cls, esc(l)); b.onclick = () => (fn ? fn(b) : close()); $('.ft', d).append(b); }
    v.append(d); v.addEventListener('pointerdown', (e) => { if (e.target === v) close(); }); v.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Tab') { const a = $$('button:not(:disabled),input:not(:disabled),select', d); if (e.target === a[e.shiftKey ? 0 : a.length - 1]) { e.preventDefault(); a[e.shiftKey ? a.length - 1 : 0]?.focus(); } } else if (e.key === 'Escape') close(); else if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox]), select')) { const p = $('.btn.p', d); if (p) p.click(); } }); document.body.append(v); dlg = o;
    const f = $('input, button', d); if (f) f.focus(); return o;
  }

  // ---------------------------------------------------------------- tabs, panes, navigation
  // columns only make sense inside a real folder: search results, labels and the shelf use the grid
  const mode = (q) => (q.view.view === 'columns' && (!isReal(q.dir) || q.found) ? 'grid' : q.view.view);
  const inZip = (q) => q.dir.startsWith('zip:'), zipParts = (p) => p.slice(4).split('|'), zipFiles = (a) => call('x:zipOut', a[0].archive, a.map((i) => i.rel));
  const HOME = 'home:', RECENT = 'recent:', SHELF = 'shelf:', BIN = 'bin:', isReal = (p) => /^([a-z]:\\|\\\\)/i.test(p);
  // in the recycle bin things can only be looked at or put back
  const binned = () => { if (inZip(pane())) { toast('El ZIP es de solo lectura'); return true; } if (pane().dir !== BIN) return false; toast('Primero restáuralo', { action: 'Restaurar', run: restore }); return true; };
  const newPane = (p) => ({ dir: p || HOME, back: [], fwd: [], items: [], sel: new Set(), cur: '', filter: '', only: '', sizes: null, view: { view: 'grid', size: 104, sort: 'name', desc: false, group: 'none' }, cols: [], found: null, seq: 0, shown: 300 });
  function titleOf(p) { if (p.startsWith('zip:')) return base(zipParts(p)[1] || zipParts(p)[0]); if (p === HOME) return 'Inicio'; if (p === RECENT) return 'Recientes'; if (p === SHELF) return 'Repisa'; if (p === BIN) return 'Papelera'; if (p.startsWith('label:')) return COLOR_ES[p.slice(6)]; const pl = PLACES.find((x) => x.path.toLowerCase() === p.toLowerCase()); if (pl) return pl.name; const d = DRIVES.find((x) => x.path.toLowerCase() === p.toLowerCase()); return d ? driveName(d) : base(p); }
  const driveName = (d) => d.label || (d.type === 'Removable' ? 'Memoria USB' : d.type === 'Network' ? 'Red' : 'Disco local');
  function addTab(p, focus = true) { const t = { panes: [newPane(p)], active: 0 }; if (P().dual) t.panes.push(newPane(p)); tabs.push(t); if (focus) { tab = t; render(); } t.panes.forEach((x) => load(x)); return t; }
  function closeTab(t) { if (tabs.length === 1) { call('x:win', 'close'); return; } const i = tabs.indexOf(t); tabs.splice(i, 1); closed.push([t.panes[0].dir, i]); if (closed.length > 20) closed.shift(); if (tab === t) tab = tabs[Math.min(i, tabs.length - 1)]; saveTabs(); render(); }
  const closed = [];
  function reopen() { const c = closed.pop(); if (!c) return toast('No has cerrado ninguna pestaña'); const t = addTab(c[0]); tabs.splice(tabs.indexOf(t), 1); tabs.splice(Math.min(c[1], tabs.length), 0, t); drawTabs(); saveTabs(); }
  const saveTabs = () => call('x:tabs', tabs.map((t) => t.panes[0].dir).filter(isReal)).catch(() => {});
  function go(p, o = {}) {
    const q = o.pane || pane(); if (p === q.dir && !o.force) { if (o.select) selectPath(q, o.select); return Promise.resolve(); }
    if (!o.history && p !== q.dir) { q.back.push(q.dir); if (q.back.length > 60) q.back.shift(); q.fwd = []; }
    const from = q.dir; stopSearch(q); q.dir = p; q.filter = q.only = ''; q.sizes = null; q.found = null; q.sel.clear(); q.cur = ''; q.shown = 300;
    return load(q, { select: o.select || (from.startsWith(p) && isReal(from) ? childOf(p, from) : ''), enter: true });
  }
  const childOf = (dir, deep) => { const d = dir.endsWith(SEP) ? dir : dir + SEP; return deep.startsWith(d) ? d + deep.slice(d.length).split(SEP)[0] : ''; };
  function hist(n) { const q = pane(), a = n < 0 ? q.back : q.fwd, b = n < 0 ? q.fwd : q.back; if (!a.length) return; b.push(q.dir); go(a.pop(), { history: true }); }
  const up = () => { const q = pane(); if (inZip(q)) { const [p, sub] = zipParts(q.dir); return go(sub ? 'zip:' + p + '|' + sub.split(SEP).slice(0, -1).join(SEP) : dirOf(p)); } if (isReal(q.dir)) { const u = dirOf(q.dir); go(u.length < q.dir.length ? u : HOME); } else go(HOME); };
  async function load(q, o = {}) {
    const n = ++q.seq, d = q.dir;
    try {
      let items = [];
      if (inZip(q)) { items = await call('x:zipList', ...zipParts(d)); q.view = { ...q.view, view: 'list', group: 'none' }; }
      else if (d === RECENT) items = await call('x:recent'); else if (d === SHELF) items = await call('x:shelf'); else if (d === BIN) { if (o.enter || !q.loaded) q.view = { ...q.view, view: 'list', sort: 'date', desc: false, group: 'none' }; items = await call('x:bin'); } else if (d.startsWith('label:')) items = await call('x:labeled', d.slice(6));
      else if (isReal(d)) { const r = await call('x:list', d, true); if (n !== q.seq) return; items = r.items; q.stamp = r.stamp; if ((o.enter || !q.loaded) && (r.own || !q.loaded)) q.view = r.view; q.dir = r.dir; if (mode(q) === 'columns') setCols(q); }
      if (n !== q.seq) return;
      q.items = items; q.byPath = new Map(items.map((i) => [i.path, i])); q.error = ''; q.loaded = true; q.items.forEach((it) => { if (it.label) X.labels[it.path] = it.label; else delete X.labels[it.path]; }); if (d === HOME) q.home = null;
    } catch (e) { if (n !== q.seq) return; q.items = []; q.byPath = null; q.error = clean(e); q.loaded = true; }
    // nothing new: leave the screen, the scroll and what is playing alone
    const sig = d === HOME ? '' : JSON.stringify([d, q.error, q.items.map((i) => [i.path, i.mtime, i.size, i.label])]), same = sig && sig === q.sig; q.sig = sig; if (same && !o.enter && !o.select) return; if (!same) q.sizes = null;
    if (q.items[0]?.lazy) hydrate(q, n); // measured before the change
    const still = new Set(q.items.map((i) => i.path)); for (const p of [...q.sel]) if (!still.has(p)) q.sel.delete(p); if (!still.has(q.cur)) q.cur = '';
    q.fresh = !!o.enter; if (o.select) { q.sel = new Set([o.select]); q.cur = o.select; }
    if (tabs.some((t) => t.panes.includes(q))) { if (tab.panes.includes(q)) { drawPane(q); if (o.select) reveal(q, o.select); drawSide(); if (q === pane()) drawSel(); } drawTabs(); saveTabs(); }
  }
  async function hydrate(q, seq) {
    const all = q.items;
    for (let i = 0; i < all.length; i += 512) {
      if (q.seq !== seq) return;
      const rows = await call('x:many', all.slice(i, i + 512).map((it) => it.path)).catch(() => []);
      if (q.seq !== seq) return;
      rows.forEach((it) => { const old = q.byPath.get(it.path); if (old) Object.assign(old, it, { lazy: false }); });
      if (!i && q.el?.isConnected && !$('.ren', q.el)) drawBody(q);
    }
    if (q.el?.isConnected && !$('.ren', q.el)) { drawBody(q); if (q === pane()) drawSel(); }
  }
  const reload = () => { branches.clear(); return Promise.all(tab.panes.map((q) => load(q))); };
  function setCols(q) { const i = q.cols.findIndex((c) => c.dir === dirOf(q.dir)), at = q.cols.findIndex((c) => c.dir === q.dir); if (at >= 0) q.cols = q.cols.slice(0, at + 1); else if (i >= 0) q.cols = [...q.cols.slice(0, i + 1), { dir: q.dir }]; else q.cols = [{ dir: q.dir }]; }

  // ---------------------------------------------------------------- what is listed, and in which order
  const RANGE = (t) => { const d = (Date.now() - t) / 864e5; return d < 1 ? 'Hoy' : d < 7 ? 'Esta semana' : d < 31 ? 'Este mes' : d < 366 ? 'Este año' : 'Más antiguos'; };
  const { familyOf, compareFolders, parseSearch, matchesSearch } = window.SurfOS;
  function visible(q) {
    const v = q.view, f = parseSearch(q.filter);
    let list = (q.found || q.items).filter((i) => (P().hidden || !i.hidden) && (q.found || !f.any || matchesSearch(f, i)));
    q.fams = new Map(); for (const i of list) { const k = familyOf(i.kind); q.fams.set(k, (q.fams.get(k) || 0) + 1); }
    if (q.only && !q.fams.has(q.only)) q.only = ''; if (q.only) list = list.filter((i) => familyOf(i.kind) === q.only);
    const sizeOf = (i) => (i.dir && q.sizes && q.sizes.get(i.path)) || i.size;
    if (q.dir === RECENT && !q.found && v.group === 'none') return list;
    const by = { created: (a, b) => b.btime - a.btime, ext: (a, b) => coll.compare(extOf(a.name), extOf(b.name)), label: (a, b) => coll.compare(X.labels[a.path] || '', X.labels[b.path] || ''), folder: (a, b) => coll.compare(dirOf(a.path), dirOf(b.path)), name: (a, b) => coll.compare(a.name, b.name), date: (a, b) => b.mtime - a.mtime, size: (a, b) => sizeOf(b) - sizeOf(a), kind: (a, b) => coll.compare(a.kind, b.kind) || coll.compare(a.name, b.name) }[v.sort];
    const mix = (v.sort === 'size' && q.sizes) || q.dir === BIN; // the bin shows the last thing you deleted first, folder or not
    list.sort((a, b) => (mix ? 0 : b.dir - a.dir) || (v.desc ? -by(a, b) : by(a, b)) || coll.compare(a.name, b.name));
    if (v.group !== 'none') { const g = (i) => (i.g = v.group === 'size' ? (i.dir ? 'Carpetas' : i.lazy ? 'Calculando…' : i.size === 0 ? 'Vacíos' : i.size < 1e6 ? 'Menos de 1 MB' : i.size < 1e8 ? '1 a 100 MB' : '100 MB o más') : v.group === 'kind' ? i.kind : v.group === 'date' ? RANGE(i.mtime) : (norm(i.name)[0] || '#').toUpperCase().replace(/[^A-Z]/, '#')); list.forEach(g); const order = [...new Set(list.map((i) => i.g))]; if (v.group === 'date') { const o = ['Hoy', 'Esta semana', 'Este mes', 'Este año', 'Más antiguos']; order.sort((a, b) => o.indexOf(a) - o.indexOf(b)); } else order.sort(coll.compare); list.sort((a, b) => order.indexOf(a.g) - order.indexOf(b.g)); }
    return list;
  }
  const nameHtml = (it) => { const l = X.labels[it.path], x = P().ext || it.dir ? '' : extOf(it.name); return `${l && !it.dir ? `<i class="lb" style="--c:${COLOR[l]}"></i>` : ''}${esc(x ? it.name.slice(0, -x.length - 1) : it.name)}`; };
  const headings = { name: 'Nombre', date: 'Modificado', created: 'Creado', kind: 'Tipo', ext: 'Extensión', size: 'Tamaño', label: 'Etiqueta', folder: 'Carpeta' };
  const columns = (q) => q.dir === HOME ? ['name', 'folder', 'date'] : q.view.columns || ['name', 'date', q.found || !isReal(q.dir) ? 'folder' : 'kind', 'size'];
  function cell(q, it, key) {
    if (key === 'size') return it.lazy ? '' : it.dir ? q.sizes?.has(it.path) ? bytes(q.sizes.get(it.path)) : '' : bytes(it.size);
    if (key === 'date' || key === 'created') return day(key === 'date' ? it.mtime : it.btime);
    return ({ name: it.name, kind: it.kind, ext: it.dir ? '' : extOf(it.name), label: COLOR_ES[X.labels[it.path]], folder: it.from || (it.archive ? base(it.archive) : dirOf(it.path)) })[key] || '';
  }
  function details(q, w) {
    const th = el('div', 'th'), keys = columns(q), widths = q.view.widths ||= {};
    function layout() {
      const px = keys.map((k) => widths[k] || ({ name: 180, size: 84, date: 144, created: 144, folder: 200 })[k] || 112);
      w.style.minWidth = px.reduce((a, n) => a + n, 16) + 'px';
      w.style.setProperty('--tracks', px.map((n, i) => !i && !widths.name ? 'minmax(' + n + 'px,1fr)' : n + 'px').join(' '));
    }
    function options(e) {
      e.preventDefault(); e.stopPropagation(); act(q);
      menu(e.clientX, e.clientY, Object.keys(headings).slice(1).map((k) => [headings[k], '', () => setView({ columns: keys.includes(k) ? keys.filter((v) => v !== k) : [...keys, k] }), { sel: keys.includes(k) }]));
    }
    th.oncontextmenu = options; layout();
    for (const k of keys) {
      const sorted = q.view.sort === k, b = el('button', sorted ? 'sel' : '', (q.dir === BIN && k === 'date' ? 'Borrado' : headings[k]) + (sorted ? (q.view.desc ? ' ↓' : ' ↑') : ''));
      const grip = el('i', 'resize'), set = (n) => { widths[k] = Math.max(64, Math.min(1600, Math.round(n))); layout(); };
      const save = () => { if (isReal(q.dir)) call('x:view', q.dir, q.view, false); };
      grip.onpointerdown = (e) => {
        if (e.button) return; e.stopPropagation(); grip.setPointerCapture(e.pointerId); const x = e.clientX, width = b.offsetWidth;
        grip.onpointermove = (ev) => set(width + (ev.clientX - x) / Z()); grip.onlostpointercapture = () => { grip.onpointermove = null; save(); };
      };
      grip.onclick = (e) => e.stopPropagation();
      grip.ondblclick = (e) => { e.stopPropagation(); const ctx = el('canvas').getContext('2d'); ctx.font = getComputedStyle(b).font;
        let max = ctx.measureText(headings[k]).width + 36; for (const it of q.list) max = Math.max(max, ctx.measureText(cell(q, it, k)).width + (k === 'name' ? 64 : 24)); set(max); save(); };
      b.onkeydown = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); set(b.offsetWidth + (e.key === 'ArrowLeft' ? -8 : 8)); save(); } };
      b.onclick = () => { act(q); setView({ sort: k, desc: sorted && !q.view.desc }); }; b.append(grip); th.append(b);
    }
    w.append(th);
  }
  function itemEl(q, it, v) {
    const e = el('div', 'it' + (it.hidden ? ' hid' : '') + (clip.cut && clip.files.includes(it.path) ? ' cut' : '')); e.dataset.p = it.path; e.draggable = true; e.setAttribute('role', 'option'); e.setAttribute('aria-label', it.name);
    const nm = el('div', 'nm', nameHtml(it)); nm.title = it.name;
    const small = ['list', 'columns', 'compact'].includes(v);
    if (v === 'list') {
      const c = el('div', 'c1'); c.append(picOf(it, true), nm); e.append(c);
      for (const k of columns(q).slice(1)) { const value = cell(q, it, k), d = el('div', 'd ' + k, esc(value)); d.title = value; e.append(d); }
    } else {
      e.append(picOf(it, small), nm); if (v === 'columns' && it.dir) e.append(el('span', 'go', I('chevron', 'go')));
      if (v === 'tiles' || v === 'content') e.append(el('small', '', esc([it.kind, cell(q, it, 'size'), v === 'content' && day(it.mtime)].filter(Boolean).join(' · '))));
    }
    if (P().checks) { const check = el('input', 'pick'); check.type = 'checkbox'; check.setAttribute('aria-label', 'Elegir ' + it.name); e.append(check); }
    return e;
  }

  // ---------------------------------------------------------------- drawing
  function render() { document.body.classList.toggle('dual', tab.panes.length > 1); const box = $('#panes'); box.replaceChildren(); tab.panes.forEach((q) => { q.el = el('section', 'pane'); q.el._q = q; box.append(q.el); drawPane(q); }); drawTabs(); drawSide(); drawSel(); }
  let dragTab;
  function tabActions(b, t) {
    b.draggable = true; b.ondragstart = (e) => { dragTab = t; e.dataTransfer.setData('text/x-surf-tab', 'tab'); };
    b.ondragend = () => { dragTab = null; };
    b.addEventListener('dragover', (e) => { if (dragTab) e.preventDefault(); });
    b.ondrop = (e) => { if (!dragTab) return; e.preventDefault(); const idx = tabs.indexOf(t); tabs.splice(tabs.indexOf(dragTab), 1); tabs.splice(idx, 0, dragTab); dragTab = null; drawTabs(); saveTabs(); };
    b.oncontextmenu = (e) => {
      e.preventDefault(); const p = t.panes[t.active].dir;
      menu(e.clientX, e.clientY, [['Duplicar', 'copy', () => addTab(p)], ['Cerrar las demás', 'x', () => tabs.filter((x) => x !== t).forEach(closeTab)], ['Cerrar a la derecha', 'x', () => tabs.slice(tabs.indexOf(t) + 1).forEach(closeTab)], ['Reabrir', 'history', reopen], ['Mover a ventana nueva', 'external', async () => { if (await call('x:win', 'new', p)) closeTab(t); }], ['Cerrar', 'x', () => closeTab(t)]]);
    };
  }
  function drawTabs() {
    const n = $('#tabs'); n.replaceChildren();
    for (const t of tabs) { const p = t.panes[0].dir, b = el('button', 'tab' + (t === tab ? ' sel' : ''), `${I(p === HOME ? 'star' : 'folder')}<span>${esc(titleOf(p))}${t.panes[1] ? ' · ' + esc(titleOf(t.panes[1].dir)) : ''}</span><i title="Cerrar">${I('x')}</i>`); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t === tab); b.onclick = (e) => { if (e.target.closest('i')) closeTab(t); else if (t !== tab) { tab = t; render(); } }; b.onauxclick = (e) => { if (e.button === 1) closeTab(t); }; b.ondragover = (e) => { if (t !== tab && hasFiles(e)) b._t ||= setTimeout(() => { tab = t; render(); }, 500); }; b.ondragleave = () => { clearTimeout(b._t); b._t = 0; }; tabActions(b, t); n.append(b); }
    const on = $('.tab.sel', n); if (on) on.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    document.title = `${titleOf(tab.panes[0].dir)} - Archivos`;
  }
  function place(p, ic, name, extra = '') { const b = el('button', 'pl' + (pane().dir === p ? ' sel' : ''), `${I(ic)}<span>${esc(name)}</span>${extra}`); b.onclick = () => go(p); b.onauxclick = (e) => { if (e.button === 1) addTab(p); }; if (isReal(p)) { dropTarget(b, () => p); b.title = p; b.oncontextmenu = (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [['Abrir', 'folder', () => go(p)], ['Abrir en otra pestaña', 'plus', () => addTab(p)], X.favorites.includes(p) ? ['Quitar de favoritos', 'star', () => fav(p, false)] : ['Agregar a favoritos', 'star', () => fav(p, true)], ['Abrir PowershellSurf aquí', 'term', () => consoleAt(p)], ...driveMenu(p), ...(X.favorites.includes(p) ? [['Subir', 'up', () => reorder(p, -1)], ['Bajar', 'down', () => reorder(p, 1)]] : [])]); }; } return b; }
  async function reorder(p, n) { X.favorites = await call('x:reorder', p, n); drawSide(); }
  const branches = new Map(), openNodes = new Set();
  const under = (p, dir) => p.toLowerCase() === dir.toLowerCase() || p.toLowerCase().startsWith((dir.endsWith(SEP) ? dir : dir + SEP).toLowerCase());
  function tree(box, current, choose, expanded = openNodes) {
    box.classList.add('tree'); box.setAttribute('role', 'tree');
    const roots = [...PLACES, ...DRIVES.map((d) => ({ ...d, name: driveName(d) + ' (' + d.path.slice(0, 2) + ')', icon: 'disk' }))];
    const active = roots.filter((x) => under(current, x.path)).sort((a, b) => b.path.length - a.path.length)[0];
    function node(parent, p, name, ic, depth, follow) {
      const row = el('div', 'branch'), kids = el('div'), btn = choose ? el('button', 'pl', I(ic) + '<span>' + esc(name) + '</span>') : place(p, ic, name);
      if (choose) btn.onclick = () => choose(p);
      btn.dataset.path = p; btn.title = p; btn.style.paddingLeft = Math.min(80, depth * 12) + 'px';
      const arrow = el('i', 'expand', I('chevron')); btn.prepend(arrow); btn.setAttribute('role', 'treeitem'); btn.setAttribute('aria-expanded', false);
      row.append(btn, kids); parent.append(row);
      async function expand(on) {
        btn.setAttribute('aria-expanded', on); kids.hidden = !on;
        if (!on) { expanded.delete(p); return; }
        expanded.add(p); if (kids.childElementCount) return;
        try {
          const paths = branches.get(p) || await call('x:folders', p); if (!row.isConnected || kids.childElementCount) return;
          branches.set(p, paths);
          for (const child of paths) node(kids, child, base(child), 'folder', depth + 1, follow && under(current, child));
          if (!paths.length) arrow.style.visibility = 'hidden';
        } catch { expanded.delete(p); btn.setAttribute('aria-expanded', false); }
      }
      arrow.onclick = (e) => { e.stopPropagation(); expand(btn.getAttribute('aria-expanded') !== 'true'); };
      btn.onkeydown = async (e) => {
        const k = e.key; if (!/^Arrow/.test(k)) return; e.stopPropagation(); e.preventDefault();
        const on = btn.getAttribute('aria-expanded') === 'true';
        if (k === 'ArrowRight') { if (!on) await expand(true); else $('.pl', kids)?.focus(); }
        else if (k === 'ArrowLeft') { if (on) expand(false); else parent.closest('.branch')?.firstChild.focus(); }
        else { const a = $$('.pl', box).filter((b) => !b.closest('[hidden]')); a[a.indexOf(btn) + (k === 'ArrowUp' ? -1 : 1)]?.focus(); }
      };
      if (follow && current.toLowerCase() === p.toLowerCase()) { btn.classList.add('sel'); requestAnimationFrame(() => { if (btn.isConnected) btn.scrollIntoView({ block: 'nearest' }); }); }
      else if (follow || expanded.has(p)) expand(true);
    }
    for (const [title, list] of [['Lugares', roots.filter((x) => x.key)], ['Discos', roots.filter((x) => x.type && x.type !== 'Network')], ['Red', roots.filter((x) => x.type === 'Network')]]) {
      if (!list.length) continue; box.append(el('h3', '', title)); list.forEach((x) => node(box, x.path, x.name, x.icon, 0, active === x));
    }
  }
  const expandHere = async () => { if (!P().sidebar) await prefs({ sidebar: true }); branches.clear(); drawSide(); };
  async function saveSearch(q, remove = false) { X.searches = await call('x:savedSearch', q.dir, q.filter, remove); drawSide(); }
  function drawSide() {
    const s = $('#side'), at = s.scrollTop; s.replaceChildren(place(HOME, 'star', 'Inicio'), place(RECENT, 'history', 'Recientes'));
    const sh = place(SHELF, 'shelf', 'Repisa', X.shelf.length ? `<em>${X.shelf.length}</em>` : ''); dropTarget(sh, () => SHELF); s.append(sh);
    const bn = place(BIN, 'trash', 'Papelera'); dropTarget(bn, () => BIN); s.append(bn);
    if (X.favorites.length) { s.append(el('h3', '', 'Favoritos')); X.favorites.forEach((p) => s.append(place(p, 'heart', titleOf(p)))); }
    for (const x of X.searches || []) {
      const b = el('button', 'pl', I('search') + '<span>' + esc(x.q) + '</span>'); b.title = x.dir;
      b.onclick = async () => { await go(x.dir); const q = pane(); q.filter = x.q; drawPane(q); deep(q); };
      b.oncontextmenu = (e) => { e.preventDefault(); menuAt(b, [['Quitar búsqueda', 'x', () => saveSearch({ dir: x.dir, filter: x.q }, true)]]); }; s.append(b);
    }
    const t = el('div'); s.append(t); tree(t, pane().dir);
    s.append(el('h3', '', 'Etiquetas')); const w = el('div', 'dots'); for (const c of Object.keys(COLOR)) { const b = el('button', 'dot' + (pane().dir === 'label:' + c ? ' sel' : '')); b.style.setProperty('--c', COLOR[c]); b.title = COLOR_ES[c]; b.setAttribute('aria-label', 'Etiqueta ' + COLOR_ES[c]); b.onclick = () => go('label:' + c); w.append(b); } s.append(w); s.scrollTop = at;
  }
  function crumbs(q) {
    const c = el('div', 'crumbs'), parts = [q.dir];
    if (isReal(q.dir)) while (dirOf(parts[0]).length < parts[0].length) parts.unshift(dirOf(parts[0]));
    if (inZip(q)) { const [p, sub] = zipParts(q.dir); parts.length = 0; parts.push(dirOf(p), 'zip:' + p + '|'); if (sub) sub.split(SEP).forEach((_, i, a) => parts.push('zip:' + p + '|' + a.slice(0, i + 1).join(SEP))); }
    parts.forEach((p, i) => {
      if (parts.length > 4 && i > 0 && i < parts.length - 3) {
        if (i === 1) { const b = el('button', '', '…'); b.onclick = () => menuAt(b, parts.slice(1, -3).map((d) => [titleOf(d), 'folder', () => go(d)])); c.append(b); } return;
      }
      if (i) {
        const a = el('button', 'chev', I('chevron')), parent = parts[i - 1]; a.setAttribute('aria-label', 'Carpetas en ' + titleOf(parent));
        a.onclick = async () => { const names = isReal(parent) ? await call('x:folders', parent) : (await call('x:zipList', ...zipParts(parent))).filter((x) => x.dir).map((x) => x.path);
          if (names.length) menuAt(a, names.map((d) => [titleOf(d), 'folder', () => go(d), { sel: d === p }])); else toast('Sin subcarpetas'); }; c.append(a);
      }
      const b = el('button', '', esc(titleOf(p) + (/^[A-Z]:\\$/i.test(p) ? ' (' + p.slice(0, 2) + ')' : ''))); b.onclick = () => go(p); b.title = p; if (isReal(p)) dropTarget(b, () => p); c.append(b);
    });
    const u = el('u'); u.title = 'Escribir una ruta (Alt+D)'; u.onclick = () => editPath(q); c.append(u); return c;
  }
  function editPath(q) {
    const c = $('#nav .crumbs'), i = el('input'), list = el('datalist'); list.id = 'paths'; i.setAttribute('list', 'paths'); i.setAttribute('aria-label', 'Ruta');
    i.value = isReal(q.dir) ? q.dir : ''; i.placeholder = 'Ruta, lugar o página web'; c.replaceChildren(i, list); i.focus(); i.select();
    let timer; i.oninput = () => { clearTimeout(timer); const v = i.value; timer = setTimeout(async () => { const rows = await call('x:complete', v).catch(() => []); if (i.value === v) list.replaceChildren(...rows.map((p) => new Option(p, p + SEP))); }, 120); };
    i.onkeydown = async (e) => {
      e.stopPropagation(); if (e.key === 'Escape') return i.blur(); if (e.key !== 'Enter') return;
      const v = i.value.trim(), u = webOf(v);
      try { if (u && !isReal(v) && !v.startsWith('%')) web(u); else await go(await call('x:address', v), { pane: q }); if (i.isConnected) i.blur(); } catch (err) { fail(err); }
    }; i.onblur = () => { clearTimeout(timer); if (c.isConnected) c.replaceWith(crumbs(q)); };
  }
  function historyButton(q, b, dir) {
    let timer, held;
    const show = () => {
      const a = dir < 0 ? q.back : q.fwd, other = dir < 0 ? q.fwd : q.back;
      menuAt(b, [...a].reverse().map((p, i) => [titleOf(p), 'history', () => { other.push(q.dir); while (i--) other.push(a.pop()); go(a.pop(), { history: true }); }]));
    };
    b.oncontextmenu = (e) => { e.preventDefault(); show(); }; b.onpointerdown = (e) => { held = false; if (!e.button) timer = setTimeout(() => { held = true; show(); }, 500); };
    b.onpointerup = b.onpointerleave = () => clearTimeout(timer); b.onclick = () => { if (!held) hist(dir); held = false; };
  }
  function navigation(q) {
    const bar = el('div', 'bar');
    const B = (ic, t, fn, dis) => { const b = el('button', 'b', I(ic)); b.title = t; b.setAttribute('aria-label', t); b.disabled = !!dis; b.onclick = fn; bar.append(b); return b; };
    historyButton(q, B('chevronL', 'Atrás (Alt+←)', null, !q.back.length), -1); historyButton(q, B('chevron', 'Adelante (Alt+→)', null, !q.fwd.length), 1);
    B('up', 'Subir (Alt+↑)', up); B('repeat', 'Actualizar (F5)', reload);
    const fi = el('input', 'filter'); fi.placeholder = q.dir === HOME ? 'Buscar en la PC' : 'Buscar en ' + titleOf(q.dir); fi.value = q.filter; fi.setAttribute('aria-label', fi.placeholder); fi.title = 'Enter busca en subcarpetas. Usa ext:pdf, antes:2026-01-31 o después:2026-01-01';
    fi.oninput = () => { if (q.dir === HOME) { const s = fi.value; fi.value = ''; palette(); const i = $('.pal input'); i.value = s; i.oninput(); return; } stopSearch(q); q.filter = fi.value; q.found = null; drawBody(q); };
    fi.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') q.dir === HOME ? palette() : deep(q); else if (e.key === 'Escape') { stopSearch(q); q.filter = ''; q.found = null; drawPane(q); } else if (e.key === 'ArrowDown') { fi.blur(); move(1); } };
    const search = el('label', 'search', I('search')); search.append(fi); bar.append(crumbs(q), search); $('#nav').replaceChildren(bar);
  }
  // A folder comes in from where it is: deeper from the right, back or up from the left. Nothing waits for it to end.
  function arrive(q, body) {
    const from = q.was || '', deeper = q.dir.length >= from.length; q.was = q.dir;
    if (!from || document.body.classList.contains('still') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    body.animate([{ opacity: 0, transform: from === q.dir ? 'none' : `translateX(${deeper ? 14 : -14}px)` }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.22,.8,.2,1)' });
  }
  function drawPane(q) {
    const e = q.el; if (!e?.isConnected) return; const old = $('.bodyv', e), fresh = q.fresh, at = old && !fresh ? old.scrollTop : 0; q.fresh = false;
    e.classList.toggle('on', q === pane()); if (q === pane()) navigation(q); q.observer?.disconnect();
    if (q.dir === HOME) { q.list = []; e.replaceChildren(homeView(q)); e.firstChild.scrollTop = at; if (q === pane()) status(q); return; }
    const body = el('div', 'bodyv'); body.tabIndex = 0; body.setAttribute('aria-label', titleOf(q.dir));
    e.replaceChildren(el('div', 'chips'), body); drawBody(q); body.scrollTop = at; if (fresh) arrive(q, body);
  }
  function filterMenu(q, b) {
    const put = (t) => { const fi = $('#nav .filter'), k = t.split(':')[0]; q.filter = [fi.value.replace(new RegExp(`(^|\\s)${k}:("[^"]*"?|\\S*)`, 'gi'), ' ').trim(), t].filter(Boolean).join(' '); q.found = null; fi.value = q.filter; drawBody(q); fi.focus(); const at = t.endsWith('""') ? fi.value.length - 1 : fi.value.length; fi.setSelectionRange(at, at); };
    const real = isReal(q.dir), it = (l, ic, t) => [l, ic, () => put(t)];
    menuAt(b, [...[...(q.fams || [])].map(([k, n]) => [k + ' (' + n + ')', 'folder', () => { q.only = q.only === k ? '' : k; drawBody(q); }, { sel: q.only === k }]), '-', it('Extensión…', 'file', 'ext:'), it('Antes de…', 'calendar', 'antes:'), it('Después de…', 'calendar', 'después:'), real ? it('Que contengan un texto…', 'note', 'dentro:""') : null, '-', it('Solo imágenes', 'image', 'tipo:imagen'), it('Solo videos', 'video', 'tipo:video'), it('Solo PDF', 'file', 'tipo:pdf'), it('Solo carpetas', 'folder', 'tipo:carpeta'), '-', it('De hoy', 'clock', 'desde:hoy'), it('De esta semana', 'calendar', 'desde:semana'), it('De este mes', 'calendar', 'desde:mes'), '-', it('De más de 100 MB', 'disk', 'más:100mb'), it('De menos de 1 MB', 'disk', 'menos:1mb'), real ? '-' : null, real ? ['Buscar también en las subcarpetas', 'search', () => deep(q), { kbd: 'Enter' }] : null]);
  }
  const act = (q) => { const i = tab.panes.indexOf(q); if (i >= 0 && i !== tab.active) { tab.active = i; navigation(q); tab.panes.forEach((x) => x.el.classList.toggle('on', x === q)); drawSide(); drawSel(); } };
  function drawBody(q) {
    const e = q.el, box = $('.bodyv', e); if (!box) return; const v = mode(q), list = visible(q);
    if (q.foldKey !== q.dir + q.view.group) { q.foldKey = q.dir + q.view.group; q.fold = new Set(); }
    q.list = v !== 'gallery' && q.view.group !== 'none' && q.fold.size ? list.filter((i) => !q.fold.has(i.g)) : list;
    q.observer?.disconnect(); box.onscroll = null;
    // what the filter hides is no longer chosen: Supr must never reach a file you cannot see
    const shown = new Set(q.list.map((i) => i.path)), n0 = q.sel.size; q.sel = new Set([...q.sel].filter((p) => shown.has(p))); if (q.sel.size !== n0 && q === pane()) drawSel(); box.className = 'bodyv'; box.style.padding = '';
    if (q === pane()) status(q);
    const ch = $('.chips', e); ch.replaceChildren(); ch.hidden = !q.only && !q.searching && !q.found;
    if (q.only) { const b = el('button', '', esc(q.only) + ' ×'); b.onclick = () => { q.only = ''; drawBody(q); }; ch.append(b); }
    if (q.searching || q.found) {
      ch.append(el('span', '', (q.searching ? 'Buscando… ' + nf.format(q.checked || 0) + ' revisados · ' : '') + count(list.length, 'resultado', 'resultados') + (q.found?.length >= 10000 ? ' · Límite alcanzado' : '')));
      const b = el('button', '', q.searching ? 'Cancelar' : 'Guardar búsqueda'); b.onclick = () => q.searching ? stopSearch(q) : saveSearch(q); ch.append(b);
    }
    if (v === 'columns' && isReal(q.dir) && !q.found) { drawCols(q, box); return; }
    if (!list.length) { const can = isReal(q.dir); box.replaceChildren(el('div', 'empty', `${folderSvg(q.dir.startsWith('label:') ? COLOR[q.dir.slice(6)] : S.accent)}<b>${esc(q.error || (q.filter ? `Nada coincide con «${q.filter}»` : q.dir === SHELF ? 'La repisa está vacía' : q.dir.startsWith('label:') ? 'Nada tiene esta etiqueta' : q.dir === RECENT ? 'Aún no abres nada desde aquí' : q.dir === BIN ? 'La papelera está vacía' : 'Carpeta vacía'))}</b><span>${q.error ? '' : q.filter ? (can && !q.found ? 'Enter busca también en las subcarpetas' : '') : q.dir === SHELF ? 'Junta aquí archivos de varias carpetas y muévelos o cópialos todos de una vez' : can ? 'Arrastra algo aquí, o pulsa Ctrl+V' : ''}</span>`)); return; }
    if (v === 'gallery') { const g = el('div', 'gal'), big = el('div', 'big'), st = el('div', 'strip'); const cur = list.find((i) => i.path === q.cur) || list.find((i) => HAS_THUMB.has(i.kind)) || list[0]; if (cur && cur.path !== q.cur) { q.cur = cur.path; q.sel = new Set([cur.path]); if (q === pane()) drawSel(); } big.append(bigView(cur)); g.append(big, st); fill(q, st, list, 'gallery'); box.style.padding = '0'; box.replaceChildren(g); $$('.it', st).forEach((x) => { if (x.dataset.p === q.cur) x.scrollIntoView({ inline: 'center', block: 'nearest' }); }); paintSel(q); return; }
    const w = el('div', v === 'list' ? 'list' : 'grid ' + v); w.style.setProperty('--s', q.view.size + 'px'); w.setAttribute('role', 'listbox'); w.setAttribute('aria-multiselectable', 'true');
    if (v === 'list') details(q, w);
    const top = box.scrollTop; box.replaceChildren(w); fill(q, w, list, v); box.scrollTop = top; paintSel(q);
  }
  function fill(q, w, list, v) {
    const box = w.parentElement;
    if (list.length > 500 && q.view.group === 'none' && v !== 'gallery') {
      const before = el('div', 'pad'), after = el('div', 'pad'); w.append(before, after);
      let cols, height, first = -1, last = -1, nodes = new Map();
      const update = (index) => {
        if (!w.isConnected) return;
        if (index != null) box.scrollTop = Math.floor(index / cols) * height;
        const start = Math.max(0, Math.floor(box.scrollTop / height) - 5) * cols, end = Math.min(list.length, start + (Math.ceil(box.clientHeight / height) + 12) * cols);
        if (first === start && last === end) return; first = start; last = end;
        const gap = v === 'list' ? 0 : 4;
        before.style.height = Math.max(0, start / cols * height - gap) + 'px'; before.hidden = !start;
        after.style.height = Math.max(0, Math.ceil((list.length - end) / cols) * height - gap) + 'px'; after.hidden = end === list.length;
        for (const [i, e] of nodes) if (i < start || i >= end) { seen.unobserve($('.pic', e)); e.remove(); nodes.delete(i); }
        let next = after;
        for (let i = end - 1; i >= start; i--) { if (!nodes.has(i)) { const e = itemEl(q, list[i], v); nodes.set(i, e); w.insertBefore(e, next); } next = nodes.get(i); }
        paintSel(q);
      };
      const size = () => { cols = v === 'list' ? 1 : getComputedStyle(w).gridTemplateColumns.split(' ').length; height = ({ list: 32, compact: 32, tiles: 68, content: 76 })[v] || Math.round(q.view.size * .82) + 60; w.style.setProperty('--row', (height - (v === 'list' ? 0 : 4)) + 'px'); update(); };
      size(); box.onscroll = () => update(); w._until = update; q.observer = new ResizeObserver(size); q.observer.observe(box); return;
    }
    let i = 0, g; const more = el('div', 'more');
    const step = () => {
      const f = document.createDocumentFragment();
      for (const end = Math.min(list.length, i + 300); i < end; i++) {
        const it = list[i];
        if (q.view.group !== 'none' && v !== 'gallery' && it.g !== g) {
          g = it.g; const b = el('button', 'grp', I(q.fold.has(g) ? 'chevron' : 'chevronD') + esc(g)); b.setAttribute('aria-expanded', !q.fold.has(g));
          b.onclick = () => { if (q.fold.has(it.g)) q.fold.delete(it.g); else q.fold.add(it.g); drawBody(q); }; f.append(b);
        }
        if (v === 'gallery' || !q.fold.has(it.g)) f.append(itemEl(q, it, v));
      }
      more.remove(); w.append(f); if (i < list.length) { w.append(more); io.observe(more); }
    };
    const io = q.observer = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.unobserve(more); step(); paintSel(q); } }, { rootMargin: '600px' });
    w._until = (k) => { while (i <= k && i < list.length) step(); }; step();
  }
  async function drawCols(q, box) {
    const c = el('div', 'cols'); box.style.padding = '0'; box.replaceChildren(c); const n = q.seq;
    const all = await Promise.all(q.cols.map((k) => (k.dir === q.dir ? { items: q.items } : call('x:list', k.dir).catch(() => ({ items: [] }))))); if (n !== q.seq || !c.isConnected) return;
    q.cols.forEach((k, i) => { const col = el('div', 'col'); col._dir = k.dir; const l = k.dir === q.dir ? q.list : visible({ ...q, dir: k.dir, items: all[i].items, filter: '', only: '', found: null }); const next = q.cols[i + 1]; l.forEach((it) => { const e = itemEl(q, it, 'columns'); if (next && next.dir === it.path) e.classList.add('path'); col.append(e); }); if (!l.length) col.append(el('div', 'empty', '<span>Vacía</span>')); c.append(col); });
    c.scrollLeft = 1e6; paintSel(q);
  }
  function bigView(it) { if (it.kind === 'Imagen' && it.size < 6e7) { const i = new Image(); i.src = url(it.path); i.alt = it.name; i.draggable = false; i.onerror = () => { i.replaceWith(picOf(it)); }; return i; } if (it.kind === 'Video') { const v = el('video'); v.src = url(it.path); v.controls = true; v.preload = 'metadata'; return v; } return picOf(it); }
  function homeView(q) {
    const h = new Date().getHours(), e = el('div', 'bodyv home'), used = DRIVES.reduce((a, d) => a + d.free, 0); e.style.padding = '';
    e.append(el('h1', '', h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'), el('div', 'sub', `${esc(new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }))}${DRIVES.length ? ` · ${bytes(used)} libres en ${count(DRIVES.length, 'disco', 'discos')}` : ''}`));
    const sb = el('button', 'findall', `${I('search')}<span>Buscar un archivo de toda la PC, un lugar o una página</span><kbd>Ctrl+K</kbd>`); sb.onclick = () => palette(); e.append(sb);
    e.append(el('h2', '', 'Carpetas ancladas')); const sp = el('div', 'spots'); [...PLACES.filter((x) => x.key !== 'home').map((x) => [x.path, x.name]), ...X.favorites.map((p) => [p, titleOf(p)])].forEach(([p, n]) => { const b = el('button', 'spot', `${folderSvg(folderColor(p), p)}<span>${esc(n)}</span>`); b.onclick = () => go(p, { pane: q }); b.onauxclick = (ev) => { if (ev.button === 1) addTab(p); }; dropTarget(b, () => p); sp.append(b); }); e.append(sp);
    if (DRIVES.length) { e.append(el('h2', '', 'Discos')); const ds = el('div', 'disks'); DRIVES.forEach((d) => { const u = 1 - d.free / d.total, b = el('button', 'disk' + (u > .9 ? ' full' : ''), `${I("disk")}<span class="capacity"><span class="t">${esc(driveName(d))} (${d.path.slice(0, 2)})</span><meter min="0" max="1" value="${u}" aria-label="Espacio usado"></meter><span class="s">${bytes(d.free)} libres de ${bytes(d.total)}</span></span>`); b.onclick = () => go(d.path, { pane: q }); b.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); menuAt(b, [['Abrir', 'disk', b.onclick], ...driveMenu(d.path)]); }; ds.append(b); }); e.append(ds); }
    if (q.home && q.home.length) { const t = el('h2', '', 'Lo último que abriste'); const all = el('button', '', 'Ver todo'); all.onclick = () => go(RECENT, { pane: q }); t.append(all); e.append(t); const g = el('div', 'list recents'); q.home.slice(0, 8).forEach((it) => g.append(itemEl(q, it, 'list'))); q.items = q.list = q.home.slice(0, 8); e.append(g); }
    else if (!q.home) { q.home = []; call('x:recent').then((r) => { q.home = r; if (r.length && q.dir === HOME) drawPane(q); }).catch(() => {}); }
    return e;
  }

  // ---------------------------------------------------------------- selection
  const itemsOf = (q) => { const m = !q.found && q.dir !== HOME && q.byPath || new Map((q.found || q.items).map((i) => [i.path, i])); return [...q.sel].map((p) => m.get(p)).filter(Boolean); };
  const selected = () => itemsOf(pane());
  function paintSel(q) { $$('.it', q.el).forEach((e) => { const on = q.sel.has(e.dataset.p); e.classList.toggle('on', on); e.classList.toggle('cur', e.dataset.p === q.cur); e.setAttribute('aria-selected', on); const check = $('.pick', e); if (check) check.checked = on; }); }
  function setSel(q, paths, cur) { q.sel = new Set(paths); q.cur = cur !== undefined ? cur : paths[paths.length - 1] || ''; paintSel(q); drawSel(); if (mode(q) === 'gallery' && $('.gal .big', q.el)) { const it = q.list.find((i) => i.path === q.cur); if (it) $('.gal .big', q.el).replaceChildren(bigView(it)); } }
  function reveal(q, p) { const i = (q.list || []).findIndex((x) => x.path === p); if (i < 0) return; const w = $('.grid, .list, .strip', q.el); if (w && w._until) { w._until(i); paintSel(q); } const e = $$('.it', q.el).find((x) => x.dataset.p === p); if (e) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const selectPath = (q, p) => { setSel(q, [p]); reveal(q, p); };
  function move(d, ext, rows) {
    const q = pane(), l = q.list || []; if (!l.length) return; let i = l.findIndex((x) => x.path === q.cur);
    if (rows && mode(q) === 'grid') { const g = $('.grid', q.el), n = g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 1; d *= n; }
    i = i < 0 ? 0 : Math.max(0, Math.min(l.length - 1, i + d)); const p = l[i].path;
    if (ext) { if (!q.anchor || !l.some((x) => x.path === q.anchor)) q.anchor = q.cur || p; const a = l.findIndex((x) => x.path === q.anchor); setSel(q, l.slice(Math.min(a, i), Math.max(a, i) + 1).map((x) => x.path), p); } else { q.anchor = p; setSel(q, [p]); }
    reveal(q, p);
  }
  let infoSeq = 0;
  function status(q) {
    const a = itemsOf(q), d = DRIVES.find((v) => under(q.dir, v.path));
    $('#status span').textContent = count(q.list?.length || 0, 'elemento', 'elementos') + (a.length ? '  ·  ' + count(a.length, 'elegido', 'elegidos') + (a.some((i) => !i.dir) && !a.some((i) => i.lazy) ? '  ·  ' + bytes(a.reduce((n, i) => n + i.size, 0)) : '') : '');
    $('#status small').textContent = d ? bytes(d.free) + ' libres' : '';
    $$('#status button').forEach((b) => b.setAttribute('aria-pressed', mode(q) === b.dataset.mode)); const zoom = $('#status input'); zoom.value = q.view.size; zoom.style.setProperty('--p', (zoom.value - zoom.min) / (zoom.max - zoom.min) * 100 + '%');
  }
  for (const b of $$('#status button')) { b.innerHTML = I(b.dataset.mode === 'grid' ? 'icons' : 'list'); b.onclick = () => setView({ view: b.dataset.mode }); }
  $('#status input').oninput = (e) => setView({ view: 'grid', size: +e.target.value });
  function drawSel() {
    const q = pane(), its = selected(), n = its.length, real = isReal(q.dir), bin = q.dir === BIN, zip = inZip(q), c = $('#cmds'), locked = bin || zip;
    status(q); c.replaceChildren();
    if (n === 1 && !its[0].dir && !locked && its[0].print == null) { its[0].print = false; call('x:canPrint', its[0].path).then((v) => { its[0].print = !!v; }).catch(() => {}); }
    const B = (ic, t, fn, cls = '', disabled = false) => {
      const b = el('button', cls, I(ic) + (cls.includes('icon') ? '' : '<span>' + esc(t) + '</span>') + (cls.includes('dropMenu') ? I('chevron') : ''));
      b.title = t; b.setAttribute('aria-label', t); b.disabled = disabled; b.onclick = () => fn(b); c.append(b); return b;
    };
    const create = () => [['Carpeta nueva', 'folder', () => createUI(true)], ...newItems()];
    if (bin) {
      B('undo', 'Restaurar', () => restore(), '', !n); B('history', 'Restaurar todo', () => restore(true), '', !q.items.length); B('trash', 'Vaciar papelera', emptyBin);
    } else if (zip) B('zip', 'Extraer todo…', () => extractAll(zipParts(q.dir)[0]));
    else B('plus', 'Nuevo', (b) => menuAt(b, create()), 'dropMenu', !real);
    const l = its.map((i) => i.path);
    if (!bin) {
      B('cut', 'Cortar', () => copy(true), 'icon', !n || locked); B('copy', 'Copiar', () => copy(false), 'icon', !n);
      B('paste', 'Pegar', () => paste(), 'icon', !real); B('edit', 'Renombrar', () => n > 1 ? batch() : renameUI(its[0]), 'icon secondary', !n || locked);
      B('shelf', q.dir === SHELF ? 'Quitar de la repisa' : 'A la repisa', () => shelf(q.dir === SHELF ? 'remove' : 'add', l), 'icon secondary', !n || locked);
    }
    B('trash', bin ? 'Eliminar para siempre' : 'Mandar a la papelera', () => bin ? permanent() : trash(), 'icon', !n || zip);
    c.append(el('i')); B('repeat', 'Ordenar', sortMenu, 'dropMenu secondary'); B('icons', 'Ver', viewMenu, 'dropMenu secondary');
    B('toggle', 'Filtrar', (b) => filterMenu(q, b), 'dropMenu secondary', q.dir === HOME);
    B('dots', 'Más', (b) => menuAt(b, [
      ...($('button.secondary', c)?.offsetWidth === 0 ? [['Ordenar', 'repeat', () => sortMenu(b)], ['Ver', 'icons', () => viewMenu(b)], q.dir !== HOME && ['Filtrar', 'toggle', () => filterMenu(q, b)], '-'] : []),
      ...(q.dir === SHELF ? [['Copiar todo a…', 'copy', () => shelfTo(false)], ['Mover todo a…', 'external', () => shelfTo(true)], ['Vaciar repisa', 'x', () => shelf('clear')]] : []),
      ...(n ? itemMenu() : folderMenu()), '-', ['Dos paneles', 'dual', toggleDual, { sel: P().dual }], ['Atajos', 'note', shortcuts]
    ]), 'icon');
    B('eye', 'Vista previa', () => prefs({ preview: !P().preview }), 'preview').setAttribute('aria-pressed', P().preview);
    info(its);
  }
  async function info(its) {
    const box = $('#info'), n = ++infoSeq; if (!P().preview) return; const q = pane();
    if (its.length !== 1) { const real = isReal(q.dir); box.replaceChildren(el('div', 'pv', its.length ? `<div style="font:600 40px var(--display)">${its.length}</div>` : folderSvg(real ? folderColor(q.dir) : S.accent)), el('h2', '', its.length ? count(its.length, 'elemento', 'elementos') : esc(titleOf(q.dir)))); if (its.length) box.append(el('dl', '', `<dt>Archivos</dt><dd>${its.filter((i) => !i.dir).length}</dd><dt>Carpetas</dt><dd>${its.filter((i) => i.dir).length}</dd><dt>Tamaño</dt><dd>${bytes(its.reduce((a, b) => a + b.size, 0))}</dd>`)); else if (real) box.append(el('dl', '', `<dt>Ruta</dt><dd>${esc(q.dir)}</dd>`)); return; }
    const it = its[0], pv = el('div', 'pv'), dl = el('dl'); pv.append(picOf(it));
    const add = (k, v) => { dl.append(el('dt', '', k), typeof v === 'string' ? el('dd', '', esc(v)) : v); };
    add('Tipo', it.dir ? 'Carpeta' : [...new Set([it.kind, extOf(it.name).toUpperCase()])].filter(Boolean).join(' '));
    if (it.archive) { add('Archivo ZIP', base(it.archive)); } else if (it.dir) { const dd = el('dd'), b = el('button', 'link', 'Calcular'); b.onclick = async () => { b.replaceWith('Calculando…'); const r = await call('x:size', it.path).catch(() => null); dd.textContent = r && r.done ? `${bytes(r.bytes)} en ${count(r.files, 'archivo', 'archivos')}` : 'Sin terminar'; }; dd.append(b); add('Tamaño', dd); } else add('Tamaño', bytes(it.size));
    if (it.archive) { box.replaceChildren(pv, el('h2', '', esc(it.name)), dl); return; } if (it.from) { add('Borrado', day(it.mtime)); add('Estaba en', it.from); } else { add('Modificado', day(it.mtime)); add('Creado', day(it.btime)); add('Carpeta', base(dirOf(it.path))); }
    if (!it.archive && !it.dir && !it.from) call('x:origin', it.path).then((r) => { if (!r || n !== infoSeq) return; const dd = el('dd'), b = el('button', 'link', esc(r.host)); b.title = r.page; b.onclick = () => web(r.page); dd.append(b); add('Descargado de', dd); }).catch(() => {});
    const dots = el('div', 'dots'); for (const c of Object.keys(COLOR)) { const b = el('button', 'dot' + (X.labels[it.path] === c ? ' sel' : '')); b.style.setProperty('--c', COLOR[c]); b.title = COLOR_ES[c]; b.setAttribute('aria-label', 'Etiqueta ' + COLOR_ES[c]); b.onclick = () => setLabel(X.labels[it.path] === c ? '' : c); dots.append(b); }
    box.replaceChildren(pv, el('h2', '', esc(it.name)), dl, it.from || it.archive ? '' : dots); if (it.archive) return;
    if (it.kind === 'Imagen') { const v = bigView(it); if (v.tagName === 'IMG') v.onload = () => { if (n === infoSeq) { pv.replaceChildren(v); add('Medidas', `${v.naturalWidth} × ${v.naturalHeight}`); } }; }
    else if (it.kind === 'Video' || it.kind === 'Audio') { const m = el(it.kind === 'Video' ? 'video' : 'audio'); m.src = url(it.path); m.controls = true; m.preload = 'metadata'; m.onloadedmetadata = () => { if (n !== infoSeq) return; if (it.kind === 'Video') { pv.replaceChildren(m); if (m.videoWidth) add('Medidas', `${m.videoWidth} × ${m.videoHeight}`); } else pv.append(m); const s = Math.round(m.duration); if (isFinite(s)) add('Duración', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; }
    else if (isText(it)) { const t = await call('x:text', it.path).catch(() => null); if (t && n === infoSeq) pv.replaceChildren(el('pre', '', esc(t.slice(0, 1400)))); }
  }
  const isText = (it) => !it.dir && it.size < 2e7 && /^(txt|md|json|js|ts|jsx|tsx|css|scss|html?|xml|csv|log|ini|cfg|conf|ya?ml|toml|py|rb|php|java|kt|cs|c|h|cpp|hpp|rs|go|sh|ps1|bat|cmd|sql|srt|vtt|lua|env|gitignore|svg|tex)$/.test(extOf(it.name));

  // ---------------------------------------------------------------- actions
  // a web address typed where a path goes: «github.com», «https://…»
  const webOf = window.SurfCore.webAddress;
  const web = (u) => call('x:web', u).catch(fail);
  async function restore(all = false) { const l = (all === true ? pane().items : selected()).map((i) => i.path); if (!l.length) return; try { const r = await call('x:restore', l); await reload(); if (r.failed.length) toast(`No se pudo con «${r.failed[0].name}»: ${r.failed[0].why}`, { error: true }); else toast(`${count(r.items.length, 'elemento', 'elementos')} de vuelta en su lugar`, { action: 'Mostrar', run: () => go(dirOf(r.items[0]), { select: r.items[0] }) }); } catch (e) { fail(e); } }
  function openIt(it) { if (it.from) return binned(); if (it.dir) return go(it.path); if (it.archive) return zipFiles([it]).then(([p]) => call('x:open', p)).catch(fail); if (extOf(it.name) === 'zip') return go('zip:' + it.path + '|'); return call('x:open', it.path).then(() => { X.recent = [it.path, ...X.recent.filter((p) => p !== it.path)].slice(0, 30); }).catch(fail); }
  function openSel() { if (pane().dir === BIN) return restore(); const its = selected(); if (its.length === 1) return openIt(its[0]); const f = its.filter((i) => !i.dir); if (f.length > 15) return toast('Abre 15 archivos o menos a la vez', { error: true }); its.filter((i) => i.dir).forEach((d) => addTab(d.path, false)); f.forEach(openIt); drawTabs(); }
  async function copy(cut) { if ((!inZip(pane()) || cut) && binned()) return; if (!selected().length) return; const l = inZip(pane()) ? await zipFiles(selected()) : selected().map((i) => i.path); if (!l.length) return; clip = { files: l, cut }; await call('x:setClip', l, cut).catch(() => {}); $$('.it').forEach((e) => e.classList.toggle('cut', cut && l.includes(e.dataset.p))); toast(`${count(l.length, 'elemento', 'elementos')} ${cut ? 'para mover' : l.length === 1 ? 'copiado' : 'copiados'}. Ctrl+V donde quieras`); }
  async function paste() { const q = pane(); if (!isReal(q.dir)) return; const c = await call('x:clip').catch(() => clip); if (!c.files.length) { try { const n = await call('x:pasteNew', q.dir); if (!n) return toast('No hay nada copiado'); await load(q, { select: n.path }); undoable('Lo copiado se guardó como archivo'); } catch (e) { fail(e); } return; } const r = await transfer(c.files, q.dir, c.cut); if (c.cut && r && r.items.length) { clip = { files: [], cut: false }; call('x:setClip', [], false).catch(() => {}); } }
  function resolveConflict(row) {
    return new Promise((resolve) => {
      const describe = (label, it) => `<section><b>${label}</b><p>${esc(it.path)}</p>${it.dir ? 'Carpeta' : bytes(it.size)} · ${new Date(it.mtime).toLocaleString('es-MX')}</section>`;
      const pick = (action) => { resolve({ action, all: $('input', d.el).checked }); d.close(); };
      const choices = [['Cancelar', ''], ['Omitir', '', () => pick('skip')], ['Conservar ambos', 'p', () => pick('both')]];
      if (row.merge) choices.push(['Combinar', '', () => pick('merge')]);
      if (row.replace) choices.push(['Reemplazar', '', () => pick('replace')]);
      const d = dialog('Ya existe «' + row.source.name + '»', `<div class="conflict">${describe('Origen', row.source)}${describe('Destino', row.target)}</div><label><input type="checkbox"> Hacer lo mismo con los demás</label>`, choices);
      d.onclose = () => resolve(null); $('.ft button', d.el).focus();
    });
  }
  function permanent() {
    const q = pane(), bin = q.dir === BIN, items = selected(); if (!items.length || inZip(q)) return;
    const d = dialog('¿Eliminar ' + count(items.length, 'elemento', 'elementos') + ' para siempre?', `<p>${esc(items.slice(0, 4).map((i) => i.name).join(', '))}${items.length > 4 ? '…' : ''}</p><b>Esta acción no se puede deshacer.</b>`, [['Cancelar', ''], ['Eliminar para siempre', 'danger', async (btn) => {
      btn.disabled = true;
      try { const result = await call('x:permanent', items.map((i) => i.path), bin, true); d.close(); await reload(); if (result.failed.length) fail(result.failed[0].why); }
      catch (e) { d.msg(clean(e)); btn.disabled = false; }
    }]]);
    $('.ft button', d.el).focus();
  }
  async function emptyBin() { if (await call('sys:command', 'emptyTrash')) { await reload(); setTimeout(reload, 2000); } }
  const redo = () => call('x:redoLast').then((r) => { toast(r?.n ? 'Acción rehecha' : 'No hay nada que rehacer'); return reload(); }).catch(fail);
  async function transfer(files, dir, mv) {
    try {
      const rows = await call('x:conflicts', files, dir), choices = [], merge = new Set(), rules = {};
      for (const row of rows) {
        if (row.parent && !merge.has(row.parent)) continue;
        const kind = row.merge ? 'folder' : row.replace ? 'file' : 'mixed', pick = rules[kind] || await resolveConflict(row);
        if (!pick) return null; if (pick.all) rules[kind] = pick;
        if (pick.action === 'merge') merge.add(row.source.path);
        choices.push({ path: row.source.path, to: row.target.path, stamp: row.stamp, action: pick.action });
      }
      const r = await call('x:transfer', files, dir, mv, { choices }); await reload(); const q = pane(); if (dir === q.dir && r.items.length) { const visible = r.items.filter((p) => dirOf(p) === dir); setSel(q, visible); if (visible.length) reveal(q, visible[0]); }
      if (r.failed.length) toast(`No se pudo con «${r.failed[0].name}»: ${r.failed[0].why}${r.failed.length > 1 ? ` (y ${r.failed.length - 1} más)` : ''}`, { error: true }); else if (r.cancelled) toast('Cancelado'); else if (r.items.length) undoable(`${count(r.items.length, 'elemento', 'elementos')} ${mv ? (r.items.length === 1 ? 'movido' : 'movidos') : r.items.length === 1 ? 'copiado' : 'copiados'} a ${titleOf(dir)}`);
      return r;
    } catch (e) { fail(e); return null; }
  }
  async function trash(paths) { if (!paths && binned()) return; const l = paths || selected().map((i) => i.path); if (!l.length) return; const r = await call('x:trash', l); l.forEach((p) => { delete X.labels[p]; }); X.shelf = X.shelf.filter((p) => !l.includes(p)); reload(); if (r.failed.length) toast(`No se pudo mandar «${r.failed[0]}» a la papelera. Puede estar en uso.`, { error: true }); else undoable(`${count(r.n, 'elemento', 'elementos')} en la papelera`); }
  async function undo() { try { const r = await call('x:undo'); if (!r) return toast('No hay nada que deshacer'); toast(r.op === 'move' || r.op === 'trash' ? 'Deshecho: todo volvió a su lugar' : 'Deshecho: lo nuevo está en la papelera'); reload(); } catch (e) { fail(e); } }
  // inline name box over an item; `done` gets the new name
  function nameBox(e, value, pick, done, step) { const n = $('.nm', e), i = el('input', 'ren'); i.value = value; i.setAttribute('aria-label', 'Nombre'); n.replaceWith(i); e.draggable = false; i.focus(); i.setSelectionRange(0, pick); let over = false; const end = (ok) => { if (over) return; over = true; if (ok && i.value.trim() && i.value.trim() !== value) return done(i.value.trim()); drawPane(pane()); }; i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') end(true); else if (ev.key === 'Escape') end(false); else if (ev.key === 'Tab' && step) { ev.preventDefault(); Promise.resolve(end(true)).then((r) => { if (r !== false) step(ev.shiftKey ? -1 : 1); }); } }; i.onblur = () => end(true); i.onpointerdown = i.ondblclick = i.onclick = (ev) => ev.stopPropagation(); }
  function renameUI(it) { if (binned()) return; const q = pane(), order = (q.list || []).map((i) => i.path); reveal(q, it.path); const e = $$('.it', q.el).find((x) => x.dataset.p === it.path); if (!e || !$('.nm', e) || mode(q) === 'gallery') return batch(); const x = extOf(it.name); nameBox(e, it.name, it.dir || !x ? it.name.length : it.name.length - x.length - 1, async (n) => { try { const r = await call('x:rename', it.path, n); await load(q, { select: r.path }); moved(it.path, r.path); } catch (er) { fail(er); drawPane(q); return false; } },
    (n) => { const to = order[order.indexOf(it.path) + n], nx = to && pane() === q && q.list.find((i) => i.path === to); if (nx) { setSel(q, [nx.path]); renameUI(nx); } }); } // Tab: the next one, in the order you were seeing
  const moved = (a, b) => { if (X.labels[a]) { X.labels[b] = X.labels[a]; delete X.labels[a]; } X.favorites = X.favorites.map((p) => (p === a ? b : p)); drawSide(); };
  // what a new file starts with, so its app opens it ready to fill in. The mark at the start makes Excel read the accents
  const NEW = [['Texto', 'txt', ''], ['Nota con formato (Markdown)', 'md', '# Título\n\n'], ['Tabla para Excel (CSV)', 'csv', '\ufeffNombre,Cantidad\r\n'], ['Página web', 'html', '<!doctype html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<title>Página nueva</title>\n</head>\n<body>\n\n</body>\n</html>\n'], ['Datos (JSON)', 'json', '{\n}\n'], ['Script de PowerShell', 'ps1', '\ufeff']];
  const newItems = () => NEW.map(([t, x, c]) => [t, 'file', () => createUI(false, 'Archivo nuevo.' + x, c), { kbd: '.' + x }]);
  async function createUI(dir, name, text) { const q = pane(); if (!isReal(q.dir)) return; q.only = ''; try { const r = await call('x:create', q.dir, dir ? 'Carpeta nueva' : name, dir, text); await load(q, { select: r.path }); const it = q.items.find((i) => i.path === r.path); if (it) renameUI(it); } catch (e) { fail(e); } }
  async function setLabel(c, l = selected().map((i) => i.path)) { await call('x:label', l, c); l.forEach((p) => { if (c) X.labels[p] = c; else delete X.labels[p]; }); tab.panes.forEach((q) => { if (q.dir.startsWith('label:')) load(q); else drawPane(q); }); drawSel(); }
  const labelItems = () => [...Object.keys(COLOR).map((c) => { const e = el('button', '', `<i class="lb" style="--c:${COLOR[c]};width:12px;height:12px;margin:0 2px"></i><span>${COLOR_ES[c]}</span>`); e.onclick = () => { closeMenu(); setLabel(c); }; return e; }), '-', ['Sin etiqueta', 'x', () => setLabel('')]];
  async function fav(p, on) { X.favorites = await call('x:favorite', p, on); drawSide(); tab.panes.forEach((q) => { if (q.dir === HOME) drawPane(q); }); }
  async function shelf(op, l) { if (op === 'add' && l.some((p) => /^[a-z]:\\\$recycle\.bin\\/i.test(p))) return binned(); const r = await call('x:shelf', op, l || []); if (op === 'add') toast(`${count(r.length, 'elemento', 'elementos')} en la repisa`, { action: 'Verla', run: () => go(SHELF) }); }
  // if something stayed behind, the shelf keeps its list
  function shelfTo(mv) { const spots = [...PLACES.map((x) => [x.path, x.name]), ...X.favorites.map((p) => [p, titleOf(p)]), ...tabs.flatMap((t) => t.panes).map((q) => q.dir).filter(isReal).map((p) => [p, titleOf(p)])].filter(([p], i, a) => a.findIndex((y) => y[0] === p) === i); const d = dialog(mv ? 'Mover la repisa a…' : 'Copiar la repisa a…', spots.map(([p, n]) => `<button class="pl" data-p="${esc(p)}">${I('folder')}<span>${esc(n)}</span><em>${esc(p)}</em></button>`).join(''), [['Cancelar', '']]); $$('.pl', d.el).forEach((b) => { b.onclick = async () => { d.close(); const l = X.shelf.slice(); const r = await transfer(l, b.dataset.p, mv); await shelf(r && !r.failed.length && !r.skipped?.length && !r.cancelled && r.items.length ? 'clear' : 'list'); }; }); }
  async function prefs(p) { X.prefs = await call('x:prefs', p); chrome(); if ('dual' in p) { for (const t of tabs) { if (p.dual && !t.panes[1]) { t.panes.push(newPane(t.panes[0].dir)); load(t.panes[1]); } else if (!p.dual) { t.panes = [t.panes[t.active]]; t.active = 0; } } render(); } else { tab.panes.forEach(drawPane); drawSel(); } }
  const toggleDual = () => prefs({ dual: !P().dual });
  function chrome() { document.body.classList.toggle('noinfo', !P().preview); document.body.classList.toggle('noside', !P().sidebar); }
  async function setView(p, all) { const q = pane(); q.view = { ...q.view, ...p }; if (q.view.view === 'columns' && isReal(q.dir)) setCols(q); if (isReal(q.dir)) call('x:view', q.dir, q.view, !!all).catch(() => {}); q.fresh = 'view' in p; drawPane(q); if (q.cur) reveal(q, q.cur); status(q); }
  function sortMenu(b) {
    const v = pane().view;
    menuAt(b, [...Object.keys(headings).map((k) => [headings[k], '', () => setView({ sort: k }), { sel: v.sort === k }]), ['Al revés', 'repeat', () => setView({ desc: !v.desc }), { sel: v.desc }], '-',
      ...Object.entries({ none: 'Sin grupos', kind: 'Agrupar por tipo', date: 'Agrupar por fecha', letter: 'Agrupar por letra', size: 'Agrupar por tamaño' }).map(([k, l]) => [l, '', () => setView({ group: k }), { sel: v.group === k }])]);
  }
  const sizes = [64, 104, 152, 212];
  function viewMenu(b) {
    const q = pane(), v = q.view;
    menuAt(b, [...['pequeños', 'medianos', 'grandes', 'muy grandes'].map((t, i) => ['Iconos ' + t, 'icons', () => setView({ view: 'grid', size: sizes[i] }), { sel: v.view === 'grid' && v.size === sizes[i] }]).reverse(),
      ...Object.entries({ compact: 'Lista compacta', list: 'Detalles', tiles: 'Mosaicos', content: 'Contenido', columns: 'Columnas', gallery: 'Galería' }).filter(([k]) => k !== 'columns' || isReal(q.dir)).map(([k, t]) => [t, 'list', () => setView({ view: k }), { sel: k === v.view }]), '-',
      ...Object.entries({ checks: 'Casillas de selección', ext: 'Extensiones', hidden: 'Archivos ocultos', sidebar: 'Barra lateral', dual: 'Dos paneles' }).map(([k, t]) => [t, '', () => prefs({ [k]: !P()[k] }), { sel: P()[k] }]),
      ['Usar esta vista en todas las carpetas', 'check', () => setView({}, true)]]);
  }
  function askName(title, value, accept, run) {
    const d = dialog(title, '<label class="fld">Nombre<input value="' + esc(value) + '"></label>', [['Cancelar', ''], [accept, 'p', async (b) => {
      const n = $('input', d.el).value.trim(); if (!n) return d.msg('Escribe un nombre');
      b.disabled = true; try { await run(n); d.close(); } catch (e) { d.msg(clean(e)); b.disabled = false; }
    }]]); $('input', d.el).select();
  }
  function chooseFolder(title, run) {
    let dir = isReal(pane().dir) ? pane().dir : PLACES[0]?.path;
    const d = dialog(title, '<p class="dest"></p><div class="recent"></div><div class="picker"></div>', [
      ['Nueva carpeta', '', () => askName('Nueva carpeta', 'Carpeta nueva', 'Crear', async (n) => { const r = await call('x:create', dir, n, true); branches.delete(dir); select(r.path); renderTree(); })],
      ['Cancelar', ''], ['Elegir', 'p', async () => { d.close(); X.destinations = await call('x:destination', dir); await run(dir); }]
    ]);
    const box = $('.picker', d.el), select = (p) => { dir = p; $('.dest', d.el).textContent = p; $$('.pl', d.el).forEach((b) => b.classList.toggle('sel', b.dataset.path === dir)); };
    const renderTree = () => { box.replaceChildren(); tree(box, dir, select, new Set()); };
    for (const p of [...new Set([...(X.destinations || []), ...X.favorites, ...tabs.flatMap((t) => t.panes.map((q) => q.dir)).filter(isReal)])]) {
      const b = el('button', 'pl', I('history') + '<span>' + esc(p) + '</span>'); b.dataset.path = p; b.onclick = () => { select(p); renderTree(); }; $('.recent', d.el).append(b);
    }
    select(dir); renderTree();
  }
  function pickTransfer(its, mv) { chooseFolder(mv ? 'Mover a…' : 'Copiar a…', async (dir) => transfer(its[0].archive ? await zipFiles(its) : its.map((i) => i.path), dir, mv)); }
  function compress(its) {
    const q = pane(), first = its[0], baseName = its.length === 1 ? first.name.replace(first.dir ? /$^/ : /\.[^.]+$/, '') : base(dirOf(first.path));
    askName('Comprimir en ZIP', baseName + '.zip', 'Comprimir', async (name) => { const r = await call('x:zip', its.map((i) => i.path), name); await go(dirOf(r.path), { force: true, select: r.path, pane: q }); });
  }
  function extractAll(p) { chooseFolder('Extraer todo…', (dir) => busy('Extrayendo…', call('x:unzip', p, dir).then((r) => go(r.path)))); }
  async function shortcutsTo(files, dir) { for (const p of files) await call('x:shortcut', p, dir); await reload(); }
  async function pasteShortcut() { const dir = pane().dir, c = await call('x:clip').catch(() => clip); if (!c.files.length) return toast('Copia un archivo primero'); return shortcutsTo(c.files, dir); }
  function driveMenu(p) {
    const d = DRIVES.find((x) => x.path === p); if (!d) return [];
    return [d.type === 'Removable' && ['Expulsar', 'up', async () => { if (await call('x:eject', p)) { if (under(pane().dir, p)) go(HOME); drives(); } else toast('No se pudo expulsar el disco'); }],
      ['Fixed', 'Removable'].includes(d.type) && ['Cambiar nombre del disco…', 'edit', () => askName('Cambiar nombre del disco', d.label, 'Guardar', async (n) => { await call('x:volume', p, n); await drives(); })]];
  }
  function windowsMenu(i) {
    if (!i || i.dir) return [];
    const ext = extOf(i.name), verb = (v) => call('x:verb', i.path, v).catch(fail);
    return [/^(exe|bat|cmd|msi|ps1)$/.test(ext) && ['Ejecutar como administrador', 'lock', () => verb('runas')],
      ext === 'lnk' && ['Abrir ubicación del archivo', 'folder', async () => { const p = await call('x:target', i.path); if (p) go(dirOf(p), { select: p }); }],
      i.print && ['Imprimir', 'file', () => verb('print')]];
  }
  const turns = (i) => (/^(png|jpe?g|webp)$/.test(extOf(i.name)) ? [1, -1].map((n) => ['Girar a la ' + (n > 0 ? 'derecha' : 'izquierda'), 'repeat', () => rotate(i, n)]) : []);
  async function rotate(i, dir) {
    const im = await createImageBitmap(new Blob([await call('x:bytes', i.path)])), c = el('canvas'); c.width = im.height; c.height = im.width;
    const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(dir * Math.PI / 2); g.drawImage(im, -im.width / 2, -im.height / 2); im.close();
    const type = 'image/' + extOf(i.name).replace(/^jpg$/, 'jpeg'), data = await new Promise((r) => c.toBlob(r, type, .96));
    if (!data || data.type !== type) return toast('No se pudo girar la imagen');
    await call('x:rotate', i.path, new Uint8Array(await data.arrayBuffer()), i.mtime); await reload(); toast('La original está en la papelera');
  }
  async function properties(its) {
    if (!its.length || inZip(pane()) || pane().dir === BIN) return;
    const paths = its.map((i) => i.path), first = its[0], one = its.length === 1;
    const d = dialog('Propiedades', '<h3>' + esc(one ? first.name : count(its.length, 'elemento', 'elementos')) + '</h3><dl class="props"></dl><div class="attrs"></div>', [
      ['Propiedades de Windows', '', () => call('x:props', first.path).catch(fail)], ['Cancelar', ''], ['Aceptar', 'p', async (b) => {
        b.disabled = true;
        try {
          const change = Object.fromEntries($$('input:enabled', d.el).filter((i) => i.dataset.changed).map((i) => [i.name, i.checked]));
          if (Object.keys(change).length) await call('x:attributes', paths, change);
          const c = $('select', d.el).value; if (c !== 'same') await setLabel(c, paths); d.close(); reload();
        } catch (e) { b.disabled = false; d.msg(clean(e)); }
      }]
    ]);
    const add = (k, v) => { const dd = el('dd', '', esc(v)); $('.props', d.el).append(el('dt', '', k), dd); return dd; };
    add('Tipo', its.every((i) => i.kind === first.kind) ? first.kind : 'Varios'); add('Ubicación', paths.every((p) => dirOf(p) === dirOf(first.path)) ? dirOf(first.path) : 'Varias carpetas');
    const size = add('Tamaño', 'Calculando…'), attrs = $('.attrs', d.el);
    attrs.innerHTML = '<label>Etiqueta <select><option value="same">Sin cambios</option><option value="">Sin etiqueta</option>' + Object.entries(COLOR_ES).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('') + '</select></label>';
    if (one) {
      $('select', attrs).value = X.labels[first.path] || '';
      if (!first.dir) { const dd = add('SHA-256', ''), b = el('button', 'btn', 'Calcular'); b.onclick = async () => { dd.textContent = 'Calculando…'; dd.textContent = await call('x:hash', first.path).catch(clean); }; dd.append(b); }
      if (first.kind === 'Imagen') { const img = new Image(); img.onload = () => add('Medidas', img.naturalWidth + ' × ' + img.naturalHeight); img.src = url(first.path); }
      if (['Audio', 'Video'].includes(first.kind)) { const m = el(first.kind === 'Video' ? 'video' : 'audio'); m.preload = 'metadata'; m.onloadedmetadata = () => { if (m.videoWidth) add('Medidas', m.videoWidth + ' × ' + m.videoHeight); if (Number.isFinite(m.duration)) add('Duración', Math.round(m.duration) + ' s'); }; m.src = url(first.path); }
    }
    try {
      const r = await call('x:properties', paths); size.textContent = bytes(r.bytes) + ' (' + nf.format(r.bytes) + ' bytes)';
      add('En disco', r.disk >= 0 ? bytes(r.disk) : 'No disponible'); add('Contenido', count(r.files, 'archivo', 'archivos') + ' · ' + count(r.folders, 'carpeta', 'carpetas'));
      if (one) for (const [k, t] of [['Creado', r.created], ['Modificado', r.modified], ['Último acceso', r.accessed]]) add(k, new Date(t).toLocaleString('es-MX'));
      for (const [k, t] of [['readOnly', 'Solo lectura'], ['hidden', 'Oculto']]) {
        const label = el('label', '', '<input type="checkbox"> ' + t), input = $('input', label), values = [r[k]].flat();
        input.name = k; input.checked = !!values[0]; input.indeterminate = values.some((v) => v !== values[0]) || values[0] == null; input.onchange = () => { input.dataset.changed = 1; }; attrs.append(label);
      }
    } catch (e) { d.msg(clean(e)); }
  }
  function itemMenu() {
    const its = selected(), one = its.length === 1 ? its[0] : null, l = its.map((i) => i.path), q = pane(); if (!its.length) return [];
    if (inZip(q)) return [['Abrir', 'external', openSel], ['Copiar', 'copy', () => copy(false)], ['Copiar a…', 'folder', () => pickTransfer(its, false)], ['Extraer todo…', 'zip', () => extractAll(zipParts(q.dir)[0])]];
    if (q.dir === BIN) return [['Eliminar para siempre…', 'trash', permanent], ['Restaurar', 'undo', restore, { kbd: 'Enter' }], one ? ['Vista rápida', 'eye', () => quick(), { kbd: 'Espacio' }] : null, one ? ['Ir a la carpeta donde estaba', 'folder', () => go(one.from)] : null];
    const imgs = its.filter((i) => /^(png|jpe?g|jfif|bmp|webp|avif|gif)$/.test(extOf(i.name))), file = one && !one.dir, dir = one && one.dir, ext = one ? extOf(one.name) : '', other = tab.panes[1] && tab.panes[1 - tab.active].dir;
    return [['Abrir', 'external', openSel, { kbd: 'Enter' }],
      dir && ['Abrir en otra pestaña', 'plus', () => addTab(one.path)],
      file && ['Abrir con…', 'icons', () => call('x:with', one.path).catch(fail)],
      file && /^(html?|xhtml|svg|pdf|mht|mhtml)$/.test(ext) && ['Abrir en el navegador', 'globe', () => call('x:webFile', one.path).catch(fail)],
      ...windowsMenu(one),
      one && ['Vista rápida', 'eye', () => quick(), { kbd: 'Espacio' }],
      (q.found || !isReal(q.dir)) && ['Ir a su carpeta', 'folder', () => go(dirOf(l[0]), { select: l[0] })], '-',
      ['Cortar', 'cut', () => copy(true), { kbd: 'Ctrl+X' }], ['Copiar', 'copy', () => copy(false), { kbd: 'Ctrl+C' }],
      [one ? 'Renombrar' : 'Renombrar varios…', 'edit', () => (one ? renameUI(one) : batch()), { kbd: 'F2' }],
      ['Mover o copiar', 'folder', [
        ['Mover a…', 'folder', () => pickTransfer(its, true)], ['Copiar a…', 'copy', () => pickTransfer(its, false)],
        isReal(other || '') && ['Mover al otro panel', 'chevron', () => transfer(l, other, true)],
        ['Duplicar', 'copy', () => transfer(l, dirOf(l[0]), false), { kbd: 'Ctrl+D' }],
        ['Carpeta nueva con lo elegido', 'folder', gather],
        one && ['Crear acceso directo', 'external', () => call('x:shortcut', one.path, dirOf(one.path)).then((r) => { load(q, { select: r.path }); undoable('Acceso directo creado'); }).catch(fail)],
        ['Copiar la ruta', 'copy', () => call('x:copyText', l.join('\r\n')).then(() => toast('Ruta copiada')), { kbd: 'Ctrl+Mayús+C' }]]],
      ['Organizar', 'tag', [
        ['Etiqueta…', 'tag', () => menu(innerWidth / 2 - 110, innerHeight / 2 - 160, labelItems())], ['A la repisa', 'shelf', () => shelf('add', l), { kbd: 'Ctrl+R' }],
        dir && [X.favorites.includes(one.path) ? 'Quitar de favoritos' : 'Agregar a favoritos', 'heart', () => fav(one.path, !X.favorites.includes(one.path))],
        its.every((i) => i.dir) && ['Pintarla también en Windows…', 'brush', () => paintUI(l)]]],
      ext === 'zip' && ['Extraer todo…', 'zip', () => extractAll(one.path)],
      /^(zip|tar|gz|tgz|7z|rar)$/.test(ext) && ['Extraer aquí', 'external', () => busy('Extrayendo…', call('x:unzip', one.path).then((r) => load(q, { select: r.path })))],
      ['Comprimir en ZIP…', 'zip', () => compress(its)],
      imgs.length && ['Imagen', 'image', [
        ['Convertir o achicar…', 'image', () => imageUI(imgs)], ...(one ? turns(one) : []),
        one && ['Poner de fondo de pantalla', 'desktop', () => picture(one, 3840, 'jpg').then((r) => call('x:wallpaper', r.bytes)).then(() => toast('Listo, ya es tu fondo'), fail)]]],
      dir && ['Analizar y abrir en', 'disk', [
        ['Qué ocupa espacio', 'disk', () => spaceUI(one.path)], ['Buscar archivos repetidos', 'copy', () => dupUI(one.path)],
        ['Abrir PowershellSurf aquí', 'term', () => consoleAt(one.path)], ['Abrir en la Terminal de Windows', 'term', () => call('x:terminal', one.path).catch(fail)], ['Ver en el Explorador de Windows', 'desktop', () => call('x:windows', one.path)]]],
      file && ['Revisar', 'lock', [['Huella SHA-256', 'lock', () => hashUI(one)], ['Ver en el Explorador de Windows', 'desktop', () => call('x:windows', one.path)]]], '-',
      ['Más opciones de Windows', 'desktop', () => nativeMenu(l), { kbd: 'Mayús+F10' }], ['Propiedades', 'gear', () => properties(its), { kbd: 'Alt+Enter' }], '-',
      ['Mandar a la papelera', 'trash', () => trash(), { kbd: 'Supr' }]];
  }
  function folderMenu() {
    const q = pane(), r = isReal(q.dir), kept = X.favorites.includes(q.dir);
    return [...(r ? [['Carpeta nueva', 'folder', () => createUI(true), { kbd: 'Ctrl+Mayús+N' }], ['Archivo nuevo…', 'file', () => menu(innerWidth / 2 - 110, innerHeight / 2 - 110, newItems())], ['Pegar', 'paste', paste, { kbd: 'Ctrl+V' }], ['Pegar acceso directo', 'external', pasteShortcut], '-'] : []),
      ['Deshacer', 'undo', undo, { kbd: 'Ctrl+Z' }], ['Rehacer', 'repeat', redo, { kbd: 'Ctrl+Y' }], ['Actualizar', 'repeat', () => reload(), { kbd: 'F5' }], '-',
      ['Elegir', 'check', [['Elegir todo', 'check', all, { kbd: 'Ctrl+A' }], ['Invertir lo elegido', 'repeat', invert, { kbd: 'Ctrl+I' }], tab.panes[1] && ['Comparar los dos paneles', 'dual', compare]]],
      ...(r ? [['Ordenar y analizar', 'ruler', [['Ordenar por tipo en carpetas…', 'shelf', sortUI], ['Medir las carpetas', 'ruler', measure], ['Qué ocupa espacio', 'disk', () => spaceUI(q.dir)], ['Buscar archivos repetidos', 'copy', () => dupUI(q.dir)]]],
        ['Abrir esta carpeta en', 'external', [['Abrir PowershellSurf aquí', 'term', () => consoleAt(q.dir), { kbd: 'Ctrl+J' }], ['Abrir en la Terminal de Windows', 'term', () => call('x:terminal', q.dir).catch(fail)], ['Ver en el Explorador de Windows', 'desktop', () => call('x:windows', q.dir)]]],
        [kept ? 'Quitar de favoritos' : 'Agregar a favoritos', 'heart', () => fav(q.dir, !kept)], ['Copiar la ruta', 'copy', () => call('x:copyText', q.dir).then(() => toast('Ruta copiada'))], '-',
        ['Más opciones de Windows', 'desktop', () => nativeMenu([q.dir], true), { kbd: 'Mayús+F10' }], ['Propiedades', 'gear', () => call('x:props', q.dir).catch(fail)]] : [])];
  }
  // The menu Windows itself shows, with what your programs add to it. Deleting, renaming and the clipboard come back here,
  // so they keep Archivos' trash and undo.
  async function nativeMenu(l, background, extended) {
    if (!l.length) return; const its = selected(), one = its.length === 1 && its[0];
    try { const verb = await call('x:shellMenu', l, !!background, !!extended); const own = !background && { delete: trash, rename: () => (one ? renameUI(one) : batch()), cut: () => copy(true), copy: () => copy(false) }[verb]; if (own) return await own(); if (verb) await reload(); } catch (e) { fail(e); }
  }
  const nativeHere = (extended) => { const q = pane(), l = selected().map((i) => i.path); if (inZip(q) || q.dir === BIN) return; if (l.length) nativeMenu(l, false, extended); else if (isReal(q.dir)) nativeMenu([q.dir], true, extended); };
  const flat = (l) => l.flatMap((x) => (Array.isArray(x) ? Array.isArray(x[2]) ? flat(x[2]) : [x] : []));
  const all = () => { const q = pane(); setSel(q, (q.list || []).map((i) => i.path), q.cur); };
  const invert = () => { const q = pane(); setSel(q, (q.list || []).map((i) => i.path).filter((p) => !q.sel.has(p))); };
  function compare() {
    const a = pane(), b = tab.panes[1 - tab.active]; if (!b) return; if (!isReal(a.dir) || !isReal(b.dir)) return toast('Abre una carpeta en cada panel');
    if (a.dir === b.dir) return toast('Los dos paneles muestran la misma carpeta'); const show = (i) => P().hidden || !i.hidden, r = compareFolders(a.items.filter(show), b.items.filter(show));
    a.filter = a.only = ''; a.found = null; drawPane(a); setSel(a, [...r.missing, ...r.different]);
    toast(r.missing.length + r.different.length ? `Elegidos: ${count(r.missing.length, 'falta', 'faltan')} en ${titleOf(b.dir)} y ${count(r.different.length, 'es distinto', 'son distintos')}` : `Todo lo de aquí está igual en ${titleOf(b.dir)}`);
  }
  async function measure() { const q = pane(), d = q.dir; toast('Midiendo las carpetas…'); try { const r = await call('x:map', d); if (!r || q.dir !== d) return; q.sizes = new Map(r.map((x) => [x.path, x.bytes])); q.view = { ...q.view, view: 'list', sort: 'size', desc: false }; q.fresh = true; drawPane(q); toast(`${bytes(r.reduce((a, b) => a + b.bytes, 0))} en total. De mayor a menor`); } catch (e) { fail(e); } }
  async function gather() { const q = pane(), l = selected().map((i) => i.path); try { const r = await call('x:gather', l, 'Carpeta nueva'); await load(q, { select: r.folders[0] }); if (r.failed.length) return toast(`No se pudo con «${r.failed[0].name}»: ${r.failed[0].why}`, { error: true }); const it = selected()[0]; if (it) renameUI(it); undoable(`${count(r.n, 'elemento', 'elementos')} en la carpeta nueva`); } catch (e) { fail(e); } }
  async function sortUI() {
    const q = pane(), dir = q.dir, g = await call('x:sortPlan', dir); if (!g.length) return toast('Aquí no hay archivos sueltos que ordenar'); const n = g.reduce((a, b) => a + b.paths.length, 0);
    const d = dialog(`Ordenar ${titleOf(dir)} por tipo`, `<p style="margin:0 0 12px;color:var(--muted)">Los archivos sueltos se guardan en estas carpetas. Tus carpetas y accesos directos se quedan donde están.</p>${g.map((x) => `<div class="sorted">${folderSvg(S.accent)}<b>${esc(x.name)}</b><span>${count(x.paths.length, 'archivo', 'archivos')}</span></div>`).join('')}`, [['Cancelar', ''], [`Ordenar ${nf.format(n)}`, 'p', async (b) => { b.disabled = true; try { const r = await call('x:sort', dir); d.close(); await load(q); if (r.failed.length) toast(`No se pudo con «${r.failed[0].name}»: ${r.failed[0].why}${r.failed.length > 1 ? ` (y ${r.failed.length - 1} más)` : ''}`, { error: true }); else undoable(`${count(r.n, 'archivo ordenado', 'archivos ordenados')}`); } catch (e) { d.msg(clean(e)); b.disabled = false; } }]]);
  }
  async function hashUI(it) {
    let h = ''; const d = dialog('Huella SHA-256', `<p style="margin:0 0 10px;color:var(--muted)">Si coincide con la que publica quien hizo «${esc(it.name)}», el archivo llegó completo y sin cambios.</p><code class="hash">Calculando…</code><label class="fld">Compárala con<input placeholder="Pega aquí la otra huella" spellcheck="false"></label>`, [['Cerrar', ''], ['Copiar', 'p', () => { if (h) call('x:copyText', h).then(() => d.msg('Copiada')); }]]);
    const i = $('input', d.el), test = () => { const v = i.value.trim().toLowerCase().replace(/\s/g, ''); d.msg(!h || !v ? '' : v === h ? 'Son iguales' : 'No coinciden'); }; i.oninput = test;
    try { h = await call('x:hash', it.path); $('.hash', d.el).textContent = h; test(); } catch (e) { $('.hash', d.el).textContent = clean(e); }
  }
  // Ctrl+K: everything Archivos can do, a place, a file of this folder or a path, by typing part of it
  function palette() {
    const q = pane(), its = selected(), list = [], had = new Set(), add = (l) => flat(l).forEach(([t, ic, fn, o = {}]) => { if (!had.has(t)) { had.add(t); list.push({ t, ic: ic || 'chevron', fn, kbd: o.kbd || '' }); } });
    if (its.length) add(itemMenu()); add(folderMenu()); if (isReal(q.dir)) add(newItems().map(([t, ic, fn, o]) => ['Nuevo: ' + t, ic, fn, o]));
    add([['Cuadrícula', 'icons', () => setView({ view: 'grid' }), { kbd: 'Ctrl+1' }], ['Lista', 'list', () => setView({ view: 'list' }), { kbd: 'Ctrl+2' }], isReal(q.dir) && ['Columnas', 'signal', () => setView({ view: 'columns' }), { kbd: 'Ctrl+3' }], ['Galería', 'image', () => setView({ view: 'gallery' }), { kbd: 'Ctrl+4' }], [P().dual ? 'Un solo panel' : 'Dos paneles', 'dual', toggleDual, { kbd: 'F6' }], ['Vista previa', 'eye', () => prefs({ preview: !P().preview }), { kbd: 'Alt+P' }], ['Barra lateral', 'list', () => prefs({ sidebar: !P().sidebar }), { kbd: 'Ctrl+B' }], ['Archivos ocultos', 'eye', () => prefs({ hidden: !P().hidden }), { kbd: 'Ctrl+H' }], ['Pestaña nueva', 'plus', () => addTab(HOME), { kbd: 'Ctrl+T' }], ['Reabrir la pestaña cerrada', 'history', reopen, { kbd: 'Ctrl+Mayús+T' }], ['Ventana nueva', 'desktop', () => call('x:win', 'new'), { kbd: 'Ctrl+N' }], ['PowershellSurf', 'term', () => con.toggle(), { kbd: 'Ctrl+J' }], ['Limpiar la consola', 'brush', () => con.show().then(con.clean)],
      ...[[HOME, 'Inicio', 'star'], [RECENT, 'Recientes', 'history'], [SHELF, 'Repisa', 'shelf'], [BIN, 'Papelera', 'trash'], ...PLACES.map((x) => [x.path, x.name, x.icon]), ...X.favorites.map((p) => [p, titleOf(p), 'heart']), ...DRIVES.map((x) => [x.path, `${driveName(x)} (${x.path.slice(0, 2)})`, 'disk'])].map(([p, n, ic]) => ['Ir a ' + n, ic, () => go(p)])]);
    const d = dialog('Hacer algo', '', []); d.el.classList.add('pal'); d.el.innerHTML = '<input placeholder="Un archivo de toda la PC, un lugar, una acción, una ruta o una página" aria-label="Buscar una acción" spellcheck="false"><div class="sc" role="listbox"></div>'; const i = $('input', d.el), box = $('.sc', d.el); let at = 0, now = [], pcT = 0;
    const draw = () => { box.replaceChildren(...now.map((x, k) => { const b = el('button', k === at ? 'sel' : '', `${I(x.ic)}<span>${esc(x.t)}</span>${x.kbd ? `<kbd>${esc(x.kbd)}</kbd>` : ''}`); b.setAttribute('role', 'option'); b.setAttribute('aria-selected', k === at); b.tabIndex = -1; b.onclick = () => pick(x); return b; })); if (!now.length) box.append(el('div', 'empty', '<span>Nada con ese nombre</span>')); const s = $('.sel', box); if (s) s.scrollIntoView({ block: 'nearest' }); };
    const pick = (x) => { if (!x) return; d.close(); document.body.focus(); Promise.resolve(x.fn()).catch(fail); };
    const find = () => { const v = i.value.trim(), w = norm(v).split(/\s+/).filter(Boolean), p = v.replace(/^"|"$/g, '').replace(/\//g, SEP); at = 0;
      const rank = (t) => { const n = norm(t); return !w.every((k) => n.includes(k)) ? 9 : n.startsWith(w[0] || '') ? 0 : n.includes(' ' + (w[0] || '')) ? 1 : 2; };
      now = isReal(p) ? [{ t: 'Ir a ' + p, ic: 'folder', kbd: '', fn: () => go(p[0].toUpperCase() + p.slice(1)) }] : list.map((x) => [rank(x.t), x]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      if (w.length && !isReal(p)) now.push(...q.items.filter((x) => rank(x.name) < 9 && (P().hidden || !x.hidden)).slice(0, 8).map((x) => ({ t: x.name, ic: x.dir ? 'folder' : 'file', kbd: x.dir ? 'Abrir' : 'Mostrar', fn: () => (x.dir ? go(x.path) : (q.filter = q.only = '', q.found = null, drawPane(q), selectPath(q, x.path))) }))); const u = webOf(v); if (u) now.unshift({ t: 'Abrir ' + v, ic: 'globe', kbd: 'Navegador', fn: () => web(u) }); draw();
      clearTimeout(pcT); if (v.length > 1 && !isReal(p) && !u) pcT = setTimeout(async () => { const r = await call('x:find', v).catch(() => []); if (i.value.trim() !== v || !d.el.isConnected) return; const here = new Set(q.items.map((x) => x.path)); now.push(...r.filter((x) => !here.has(x.path)).map((x) => ({ t: x.name, ic: x.dir ? 'folder' : 'file', kbd: base(dirOf(x.path)), fn: () => (x.dir ? go(x.path) : go(dirOf(x.path), { select: x.path })) }))); draw(); }, 160); };
    i.oninput = find; i.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + now.length) % (now.length || 1); draw(); } else if (e.key === 'Enter') { e.stopPropagation(); pick(now[at]); } else return; e.preventDefault(); }; find(); i.focus();
  }

  // ---------------------------------------------------------------- PowershellSurf
  const con = window.createSurfTerm({ call, on: api.on, api, icon: I, zoom: Z, fail, dir: () => (isReal(pane().dir) ? pane().dir : (PLACES.find((x) => x.key === 'home') || {}).path || ''), chosen: () => selected().map((i) => i.path), focusFiles: () => { if (document.activeElement) document.activeElement.blur(); }, resized: (on) => $('#termbtn').classList.toggle('sel', on) });
  const consoleAt = (p) => { if (p === pane().dir || con.shown) return con.here(p); return go(p).then(() => con.here(p)); };
  $('#termbtn').innerHTML = I('term') + '<span>PowershellSurf</span>'; $('#termbtn').onclick = () => con.toggle();

  async function busy(t, p) { toast(t); try { await p; toast('Listo', { action: 'Deshacer', run: undo }); } catch (e) { fail(e); } }
  function stopSearch(q) { if (q.searching) { q.searching = ''; call('x:stop', 'search'); drawBody(q); } }
  api.on('x:results', ({ id, checked, rows }) => {
    const q = tabs.flatMap((t) => t.panes).find((v) => v.searching === id); if (!q) return;
    q.checked = checked; q.found.push(...rows); if (q.el?.isConnected) drawBody(q);
  });
  async function deep(q) {
    if (!isReal(q.dir) || !q.filter.trim()) return;
    const id = q.searching = crypto.randomUUID(); q.checked = 0; q.found = []; drawBody(q);
    try { const r = await call('x:search', q.dir, q.filter, 10000, id); if (q.searching === id && r) q.found = r; }
    finally { if (q.searching === id) { q.searching = ''; if (q.el?.isConnected) { drawBody(q); drawSel(); } } }
  }

  // ---------------------------------------------------------------- dialogs
  function batch() {
    if (binned()) return;
    const its = selected(); if (!its.length) return; const q = pane();
    const d = dialog(`Renombrar ${count(its.length, 'elemento', 'elementos')}`, `<div class="g2"><label class="fld">Buscar<input data-k="find"></label><label class="fld">Cambiar por<input data-k="replace"></label><label class="fld">Agregar antes<input data-k="prefix"></label><label class="fld">Agregar después<input data-k="suffix"></label><label class="fld">Nombre nuevo para todos<input data-k="base" placeholder="Vacío: conserva cada nombre"></label><label class="fld">Letras<select data-k="kase"><option value="">Como están</option><option value="lower">minúsculas</option><option value="upper">MAYÚSCULAS</option><option value="title">Cada Palabra</option></select></label></div><label class="fld" style="display:flex;align-items:center;margin-bottom:12px"><input type="checkbox" data-k="number" style="height:auto"> Numerar del 1 en adelante</label><div class="prevs"></div>`, [['Cancelar', ''], ['Renombrar', 'p', async (b) => { b.disabled = true; try { const n = await call('x:renameMany', its.map((i) => i.path), opts()); d.close(); await load(q); undoable(`${count(n, 'nombre cambiado', 'nombres cambiados')}`); } catch (e) { d.msg(clean(e)); b.disabled = false; } }]]);
    const opts = () => Object.fromEntries($$('[data-k]', d.el).map((i) => [i.dataset.k, i.type === 'checkbox' ? i.checked : i.value]));
    // the same rules as explorer.js batchNames, drawn as you type
    const show = () => { const o = opts(); let n = 1; const w = String(its.length).length; $('.prevs', d.el).innerHTML = its.slice(0, 60).map((it) => { const x = it.dir ? '' : extOf(it.name), e = x ? it.name.slice(-x.length - 1) : ''; let b = o.base || (e ? it.name.slice(0, -e.length) : it.name); if (o.find) b = b.split(o.find).join(o.replace); if (o.kase === 'upper') b = b.toUpperCase(); else if (o.kase === 'lower') b = b.toLowerCase(); else if (o.kase === 'title') b = b.toLowerCase().replace(/(^|[\s_\-(])(\p{L})/gu, (_, a, c) => a + c.toUpperCase()); b = o.prefix + b + o.suffix; if (o.number || o.base) b = `${b} ${String(n++).padStart(w, '0')}`; return `<div><span class="was">${esc(it.name)}</span>${I('chevron')}<span>${esc(b.trim() + e)}</span></div>`; }).join(''); };
    d.el.addEventListener('input', show); show();
  }
  // decoded here so any format Chromium reads works, phone photos the right way up
  async function picture(it, max, format) {
    let b; try { b = await createImageBitmap(new Blob([await call('x:bytes', it.path)])); } catch (e) { throw new Error(/demasiado/.test(e.message) ? clean(e) : `No se pudo leer «${it.name}»`); }
    const k = max && b.width > max ? max / b.width : 1, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.round(b.width * k); c.height = Math.max(1, Math.round(b.height * k));
    if (format !== 'png') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close();
    const out = await new Promise((r) => c.toBlob(r, format === 'png' ? 'image/png' : 'image/jpeg', .92)); if (!out) throw new Error('Esa imagen es demasiado grande'); return { bytes: new Uint8Array(await out.arrayBuffer()), width: k < 1 ? c.width : 0 };
  }
  function imageUI(imgs) {
    const d = dialog(imgs.length > 1 ? `Convertir ${imgs.length} imágenes` : 'Convertir o achicar imagen', '<div class="g2"><label class="fld">Formato<select data-k="format"><option value="jpg">JPG</option><option value="png">PNG</option></select></label><label class="fld">Ancho máximo<select data-k="width"><option value="0">El mismo</option><option value="3840">3840 px</option><option value="1920" selected>1920 px</option><option value="1280">1280 px</option><option value="640">640 px</option></select></label></div><p style="color:var(--muted);margin:0">Se guarda una copia junto a la original, que no se toca.</p>', [['Cancelar', ''], ['Guardar copia', 'p', async (b) => { b.disabled = true; const o = { format: $('[data-k=format]', d.el).value, width: +$('[data-k=width]', d.el).value }; try { let out = ''; for (const i of imgs) { const r = await picture(i, o.width, o.format); out = await call('x:image', i.path, { format: o.format, width: r.width }, r.bytes); } d.close(); await load(pane(), { select: out }); toast(imgs.length > 1 ? 'Copias guardadas' : 'Copia guardada'); } catch (e) { d.msg(clean(e)); b.disabled = false; } }]]);
  }
  async function spaceUI(dir) {
    const d = dialog(`Qué ocupa espacio en ${titleOf(dir)}`, '<div class="empty"><b>Midiendo…</b><span>Las carpetas grandes tardan un poco</span></div>', [['Cerrar', 'p']]); d.onclose = () => call('x:stop', 'map');
    const r = await call('x:map', dir).catch((e) => { d.msg(clean(e)); return null; }); if (!r || !d.el.isConnected) return; const t = r.reduce((a, b) => a + b.bytes, 0) || 1;
    $('.sc', d.el).innerHTML = r.length ? r.slice(0, 80).map((x, i) => `<button class="spc" data-i="${i}"><span>${esc(x.name)}</span><em>${bytes(x.bytes)} · ${Math.round(x.bytes / t * 100)}%</em><i style="--w:${(x.bytes / t * 100).toFixed(1)}%"></i></button>`).join('') : '<div class="empty"><b>Carpeta vacía</b></div>'; d.msg(`${bytes(t)} en total`);
    $$('.spc', d.el).forEach((b) => { b.onclick = () => { const x = r[+b.dataset.i]; d.close(); if (x.dir) spaceUI(x.path); else go(dirOf(x.path), { select: x.path }); }; });
  }
  async function dupUI(dir) {
    const d = dialog(`Archivos repetidos en ${titleOf(dir)}`, '<div class="empty"><b>Comparando…</b><span>Se compara el contenido, no el nombre</span></div>', [['Cerrar', '']]); d.onclose = () => call('x:stop', 'dup');
    const g = await call('x:dups', dir).catch((e) => { d.msg(clean(e)); return null; }); if (!g || !d.el.isConnected) return; if (!g.length) { $('.sc', d.el).innerHTML = '<div class="empty"><b>No hay copias</b><span>Cada archivo es único</span></div>'; return; }
    // the first of each group stays unchecked: one copy always remains
    $('.sc', d.el).innerHTML = g.map((x) => `<div class="dupg"><b>${bytes(x.size)}</b>, ${x.paths.length} copias iguales${x.paths.map((p, i) => `<label><input type="checkbox" value="${esc(p)}"${i ? ' checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div>`).join('');
    const b = el('button', 'btn p', 'Mandar las marcadas a la papelera'); $('.ft', d.el).append(b);
    const upd = () => { const full = $$('.dupg', d.el).some((x) => !$('input:not(:checked)', x)), c = $$('input:checked', d.el); b.disabled = full || !c.length; d.msg(full ? 'Deja al menos una copia de cada uno' : `${count(c.length, 'archivo', 'archivos')} de sobra`); }; d.el.addEventListener('change', upd); upd();
    b.onclick = async () => { b.disabled = true; const r = await call('x:trash', $$('input:checked', d.el).map((i) => i.value)); d.close(); reload(); toast(`${count(r.n, 'copia', 'copias')} en la papelera de reciclaje`); };
  }
  function paintUI(l) {
    const d = dialog('Color de la carpeta en Windows', `<p style="margin:0 0 12px;color:var(--muted)">El Explorador de Windows y el escritorio también la mostrarán con este color. Puedes quitarlo cuando quieras.</p><div class="dots">${Object.keys(COLOR).map((c) => `<button class="dot" data-c="${c}" style="--c:${COLOR[c]};width:36px;height:36px" aria-label="${COLOR_ES[c]}"></button>`).join('')}</div>`, [['Icono normal', '', () => run('')], ['Cancelar', '']]);
    const run = async (c) => { try { await call('x:paint', l, c, c ? await folderPng(COLOR[c]) : null); d.close(); if (c) { l.forEach((p) => { X.painted[p] = c; }); setLabel(c, l); } toast(c ? 'Pintada. Windows puede tardar unos segundos en mostrarlo' : 'Icono normal de vuelta'); } catch (e) { d.msg(clean(e)); } };
    $$('[data-c]', d.el).forEach((b) => { b.onclick = () => run(b.dataset.c); });
  }
  const folderPng = (c) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => { const v = document.createElement('canvas'); v.width = v.height = 256; const g = v.getContext('2d'); g.drawImage(i, 8, 30, 240, 195); v.toBlob(async (b) => resolve(new Uint8Array(await b.arrayBuffer())), 'image/png'); }; i.onerror = reject; i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(folderSvg(c).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="390" ')); });
  let ql = null, qlSeq = 0;
  async function quick() {
    let it = selected()[0] || (pane().list || [])[0], seq = ++qlSeq; if (!it) return; if (!pane().sel.size) setSel(pane(), [it.path]);
    if (it.archive && !it.dir) { const [path] = await zipFiles([it]); it = { ...it, path }; }
    if (!ql) { ql = el('div', 'veil dark'); ql.innerHTML = '<div class="ql"><div class="v"></div><div class="cap"></div></div>'; ql.onclick = (e) => { if (!e.target.closest('img,video,audio,iframe,pre')) closeQuick(); }; document.body.append(ql); }
    const v = $('.v', ql), pdf = it.kind === 'PDF'; $('.cap', ql).textContent = `${it.name}${it.dir ? '' : ' · ' + bytes(it.size)}`; let n;
    if (pdf) { n = el('iframe'); n.src = url(it.path) + '#toolbar=0'; } else if (it.kind === 'Audio') { n = el('audio'); n.src = url(it.path); n.controls = true; n.autoplay = true; } else if (isText(it) && extOf(it.name) !== 'svg') { const t = await call('x:text', it.path).catch(() => null); n = t == null ? picOf(it) : el('pre', '', esc(t)); } else { n = bigView(it); if (n.tagName === 'VIDEO') n.autoplay = true; }
    if (ql && seq === qlSeq) v.replaceChildren(n);
  }
  const closeQuick = () => { if (ql) { ql.remove(); ql = null; } };

  // ---------------------------------------------------------------- mouse
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const wantMove = (e, files, dir) => (e.ctrlKey ? false : e.shiftKey ? true : files.every((p) => p.slice(0, 2).toLowerCase() === dir.slice(0, 2).toLowerCase()));
  const hasLink = (e) => e.dataTransfer && !hasFiles(e) && [...e.dataTransfer.types].includes('text/uri-list');
  // a link or a tab's address dropped from the browser becomes a file that opens that page
  async function dropLink(e, dir) { const t = e.dataTransfer, u = t.getData('text/uri-list').split(/\r?\n/).find((x) => x && x[0] !== '#'), name = (t.getData('text/x-moz-url').split('\n')[1] || new DOMParser().parseFromString(t.getData('text/html'), 'text/html').body.textContent || '').trim(); if (!u || !isReal(dir)) return; try { const r = await call('x:link', dir, u, name); await reload(); if (pane().dir === dir) selectPath(pane(), r.path); undoable('Enlace guardado'); } catch (er) { fail(er); } }
  async function dropOn(e, dir) { if (hasLink(e)) return dropLink(e, dir); const files = [...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean); if (!files.length) return; if (dir === SHELF) return shelf('add', files); if (dir === BIN) return trash(files); if (files.includes(dir) || !isReal(dir)) return; if (e.altKey) return shortcutsTo(files, dir); const mv = wantMove(e, files, dir); if (mv && files.every((p) => dirOf(p).toLowerCase() === dir.replace(/(.)\\$/, (m, a) => (a === ':' ? m : a)).toLowerCase())) return; await transfer(files, dir, mv); }
  function hint(e, dir) {
    const b = $('#badge'), link = e.altKey || hasLink(e), move = !link && !e.ctrlKey && (e.shiftKey || selected().length && wantMove(e, selected().map((i) => i.path), dir));
    b.textContent = (link ? 'Crear acceso directo en ' : move ? 'Mover a ' : 'Copiar a ') + titleOf(dir);
    b.hidden = false; b.style.left = Math.min(e.clientX + 12, innerWidth - 220 * Z()) / Z() + 'px'; b.style.top = Math.min(e.clientY + 16, innerHeight - 44 * Z()) / Z() + 'px';
    clearTimeout(b.timer); b.timer = setTimeout(() => { b.hidden = true; }, 400);
    e.dataTransfer.dropEffect = link ? 'link' : move ? 'move' : 'copy';
  }
  addEventListener('drop', () => { $('#badge').hidden = true; }, true);
  function dropTarget(node, dir) { node.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); hint(e, dir()); node.classList.add('over'); $$('.pane.drop').forEach((x) => x.classList.remove('drop')); }); node.addEventListener('dragleave', () => node.classList.remove('over')); node.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); node.classList.remove('over'); dropOn(e, dir()); }); }
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); });
  const panes = $('#panes'), paneAt = (t) => { const p = t.closest('.pane'); return p && p._q; }, itAt = (t) => t.closest('.it');
  const dirItem = (e, q) => { const it = e && [...(q.found || q.items), ...(q.home || [])].find((i) => i.path === e.dataset.p); return it && it.dir ? it : null; };
  panes.addEventListener('dragstart', (e) => { const it = itAt(e.target), q = paneAt(e.target); if (!it) return; e.preventDefault(); act(q); if (binned()) return; if (!q.sel.has(it.dataset.p)) setSel(q, [it.dataset.p]); api.drag([...q.sel]); });
  panes.addEventListener('dragover', (e) => { const q = paneAt(e.target); if (!q || !(hasFiles(e) || hasLink(e) && isReal(q.dir))) return; e.preventDefault(); e.dataTransfer.dropEffect = hasLink(e) ? 'link' : 'copy'; const n = itAt(e.target), d = dirItem(n, q); $$('.it.over').forEach((x) => x !== n && x.classList.remove('over')); if (d) n.classList.add('over'); $$('.pane').forEach((x) => x.classList.toggle('drop', x === q.el && !d && isReal(q.dir))); if (d || isReal(q.dir)) hint(e, d ? d.path : q.dir); });
  panes.addEventListener('dragleave', (e) => { if (!panes.contains(e.relatedTarget)) $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); });
  panes.addEventListener('drop', (e) => { const q = paneAt(e.target); if (!q || inZip(q)) return; e.preventDefault(); const d = dirItem(itAt(e.target), q); $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); act(q); dropOn(e, d ? d.path : q.dir); });
  panes.addEventListener('pointerdown', (e) => {
    const q = paneAt(e.target); if (!q || e.target.closest('input,.th')) return; act(q); if (e.button > 1) return;
    const n = itAt(e.target);
    if (n) { const p = n.dataset.p, l = q.list || []; if (mode(q) === 'columns' && n.parentNode._dir && n.parentNode._dir !== q.dir) return; if (e.shiftKey && q.anchor) { const a = l.findIndex((x) => x.path === q.anchor), b = l.findIndex((x) => x.path === p); if (a >= 0 && b >= 0) return setSel(q, l.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.path), p); } q.anchor = p; if (e.ctrlKey) { const s = new Set(q.sel); if (s.has(p)) s.delete(p); else s.add(p); setSel(q, [...s], p); } else if (!q.sel.has(p)) setSel(q, [p]); return; }
    const box = e.target.closest('.bodyv'); if (!box || e.button || e.offsetX > box.clientWidth || e.target.closest('button')) return;
    // a rectangle over empty space picks what it touches
    if (!e.ctrlKey && q.sel.size) setSel(q, []); if (!['grid', 'list'].includes(mode(q)) || !q.list || !q.list.length) return;
    const z = Z(), r0 = box.getBoundingClientRect(), x0 = (e.clientX - r0.left) / z, y0 = (e.clientY - r0.top) / z + box.scrollTop, m = el('div', 'marq'), keep = new Set(q.sel); let drawn = false;
    const bounds = $$('.it', box).map((i) => { const b = i.getBoundingClientRect(); return [i.dataset.p, (b.left - r0.left) / z, (b.top - r0.top) / z + box.scrollTop, b.width / z, b.height / z]; });
    const mv = (ev) => { if (!ev.buttons) { upF(); return; } const x = (ev.clientX - r0.left) / z, y = Math.max(0, ev.clientY - r0.top) / z + box.scrollTop; if (!drawn && Math.hypot(x - x0, y - y0) < 5) return; if (!drawn) { box.append(m); drawn = true; } const L = Math.min(x, x0), T = Math.min(y, y0), W = Math.abs(x - x0), H = Math.abs(y - y0); Object.assign(m.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px' }); if (ev.clientY > r0.bottom - 24) box.scrollTop += 14; else if (ev.clientY < r0.top + 24) box.scrollTop -= 14; const hit = new Set(keep); for (const [p, l, t, w, h] of bounds) if (l < L + W && l + w > L && t < T + H && t + h > T) hit.add(p); q.sel = hit; paintSel(q); };
    const upF = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upF); m.remove(); if (drawn) { q.cur = [...q.sel].pop() || ''; drawSel(); } }; addEventListener('pointermove', mv); addEventListener('pointerup', upF);
  });
  panes.addEventListener('change', (e) => { if (!e.target.matches('.pick')) return; const q = paneAt(e.target), p = itAt(e.target).dataset.p; act(q); if (e.target.checked) q.sel.add(p); else q.sel.delete(p); setSel(q, [...q.sel]); });
  panes.addEventListener('click', (e) => { const n = itAt(e.target), q = paneAt(e.target); if (!n || e.target.closest('input')) return; if (mode(q) === 'columns' && q.dir !== HOME) { const dir = n.parentNode._dir, d = $('.go', n); if (e.ctrlKey || e.shiftKey) return; if (d) go(n.dataset.p, { pane: q }); else if (dir !== q.dir) go(dir, { pane: q, select: n.dataset.p }); return; } if (!e.ctrlKey && !e.shiftKey && q.sel.size > 1) setSel(q, [n.dataset.p]); });
  panes.addEventListener('dblclick', (e) => { const n = itAt(e.target), q = paneAt(e.target); if (!n || e.target.closest('input') || mode(q) === 'columns' && $('.go', n)) return; const it = [...(q.found || q.items), ...(q.home || [])].find((i) => i.path === n.dataset.p); if (it) openIt(it); });
  panes.addEventListener('auxclick', (e) => { const q = paneAt(e.target), d = e.button === 1 && dirItem(itAt(e.target), q); if (d) addTab(d.path); });
  panes.addEventListener('contextmenu', (e) => { const q = paneAt(e.target); if (!q || e.target.closest('input')) return; e.preventDefault(); act(q); const n = itAt(e.target); if (n && !q.sel.has(n.dataset.p)) setSel(q, [n.dataset.p]); if (!n && q.sel.size) setSel(q, []); if (e.shiftKey) return nativeHere(true); menu(e.clientX, e.clientY, n ? itemMenu() : folderMenu()); });
  panes.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return; e.preventDefault(); const q = paneAt(e.target); if (!q) return; act(q);
    const size = mode(q) === 'grid' ? q.view.size : 0;
    const next = e.deltaY < 0 ? sizes.find((n) => n > size) || 212 : sizes.filter((n) => n < size).pop();
    setView(next ? { view: 'grid', size: next } : { view: 'list' });
  }, { passive: false });

  // ---------------------------------------------------------------- keyboard
  function shortcuts() {
    const keys = [['Ruta', 'Alt+D · F4 · Ctrl+L'], ['Buscar', 'Ctrl+E · F3'], ['Acciones', 'Ctrl+K'], ['Expandir árbol', 'Ctrl+Mayús+E'], ['Nueva pestaña', 'Ctrl+T'], ['Cerrar pestaña', 'Ctrl+W'], ['Nueva ventana', 'Ctrl+N'], ['Reabrir pestaña', 'Ctrl+Mayús+T'], ['Deshacer', 'Ctrl+Z'], ['Rehacer', 'Ctrl+Y · Ctrl+Mayús+Z'], ['Eliminar para siempre', 'Mayús+Supr'], ['Menú de Windows', 'Mayús+F10 · Mayús+clic derecho'], ['Propiedades', 'Alt+Enter'], ['Renombrar', 'F2'], ['Vista rápida', 'Espacio'], ['Cambiar vista', 'Ctrl+1 a Ctrl+4'], ['Dos paneles', 'F6'], ['Consola', 'Ctrl+J'], ['Pantalla completa', 'F11']];
    dialog('Atajos', '<dl class="props">' + keys.map(([t, k]) => '<dt>' + t + '</dt><dd>' + k + '</dd>').join('') + '</dl>', [['Cerrar', 'p']]);
  }
  addEventListener('keydown', (e) => {
    if (dlg || !tab || e.target.closest('#term')) return;
    const k = e.key.toLowerCase(); let fn;
    if (k === 'f11') fn = () => call('x:win', 'full');
    else if (k === 'f10' && e.shiftKey) fn = () => nativeHere(false);
    else if (k === 'contextmenu') fn = () => { const n = $('.pane.act .it.on, .it.on'), r = (n || panes).getBoundingClientRect(); menu(r.left + 24, r.top + 24, n ? itemMenu() : folderMenu()); };
    else if (k === 'f1' || k === '?' && !e.target.closest('input')) fn = shortcuts;
    else if (k === 'f4' || e.altKey && k === 'd') fn = () => editPath(pane());
    else if (e.ctrlKey && e.shiftKey && k === 'e') fn = expandHere;
    else if (k === 'f3' || e.ctrlKey && k === 'e') fn = () => { const i = $('#nav .filter'); i.focus(); i.select(); };
    if (fn) { e.preventDefault(); e.stopPropagation(); fn(); }
  }, true);
  let typed = '', typedT = null;
  addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return; if (dlg) { if (e.key === 'Escape') dlg.close(); return; }
    if (e.key === ' ' && e.target.closest('button:focus-visible')) return; // the button you reached with Tab, not the quick look
    const k = e.key, c = e.ctrlKey, s = e.shiftKey, a = e.altKey, q = pane(), l = k.length === 1 ? k.toLowerCase() : k; let done = true;
    if (k === 'Escape') { if (ql) closeQuick(); else if (busyMenu) closeMenu(); else if (q.filter || q.found) { stopSearch(q); q.filter = ''; q.found = null; drawPane(q); } else if (q.sel.size) setSel(q, []); else done = false; }
    else if (ql && k === ' ') closeQuick(); else if (busyMenu) return;
    else if (k === ' ' && !typed) quick(); else if (a && k === 'ArrowLeft') hist(-1); else if (a && k === 'ArrowRight') hist(1); else if (a && k === 'ArrowUp' || k === 'Backspace') up();
    else if (a && k === 'Enter') { properties(selected()); } else if (a && l === 'p') prefs({ preview: !P().preview });
    else if (k === 'Enter') { if (e.target.closest('#cmds, #side, #top, .bar, .th, .grp, #status, .veil, .home button')) return; if (q.sel.size) openSel(); } else if (k === 'ArrowDown') move(1, s, true); else if (k === 'ArrowUp') move(-1, s, true); else if (k === 'ArrowRight') { if (mode(q) === 'columns') { const d = selected()[0]; if (d && d.dir) go(d.path); } else move(1, s); } else if (k === 'ArrowLeft') { if (mode(q) === 'columns') up(); else move(-1, s); }
    else if (k === 'Home') move(-1e6, s); else if (k === 'End') move(1e6, s); else if (k === 'PageDown') move(12, s); else if (k === 'PageUp') move(-12, s);
    else if (k === 'F2') { const i = selected(); if (i.length === 1) renameUI(i[0]); else if (i.length) batch(); } else if (k === 'F5' || c && l === 'r' && !q.sel.size) reload(); else if (k === 'F6') toggleDual(); else if (k === 'Delete') s || q.dir === BIN ? permanent() : trash();
    else if (k === 'Tab' && !c && tab.panes[1] && !e.target.closest('button')) act(tab.panes[1 - tab.active]);
    else if (c && k === 'Tab') { tab = tabs[(tabs.indexOf(tab) + (s ? tabs.length - 1 : 1)) % tabs.length]; render(); }
    else if (c && s && l === 't') reopen(); else if (c && s && l === 'n') createUI(true); else if (c && s && l === 'c') { const i = selected(); call('x:copyText', i.length ? i.map((x) => x.path).join('\r\n') : q.dir).then(() => toast('Ruta copiada')); }
    else if (c && !a) { const m = { k: palette, j: () => con.toggle(), i: invert, a: all, c: () => copy(false), x: () => copy(true), v: paste, y: redo, z: s ? redo : undo, d: () => { if (binned()) return; const i = selected().map((x) => x.path); if (i.length) transfer(i, dirOf(i[0]), false); }, t: () => addTab(q.dir), w: () => closeTab(tab), n: () => call('x:win', 'new'), r: () => shelf('add', selected().map((x) => x.path)), h: () => prefs({ hidden: !P().hidden }), b: () => prefs({ sidebar: !P().sidebar }), l: () => editPath(q), f: () => { const f = $('#nav .filter'); if (f) f.focus(); }, 1: () => setView({ view: 'grid' }), 2: () => setView({ view: 'list' }), 3: () => setView({ view: 'columns' }), 4: () => setView({ view: 'gallery' }) }[l]; if (m) m(); else done = false; }
    else if (k.length === 1 && !c && !a) { typed += norm(k); clearTimeout(typedT); typedT = setTimeout(() => { typed = ''; }, 700); const li = q.list || [], i = li.find((x) => norm(x.name).startsWith(typed)); if (i) selectPath(q, i.path); } // type a name to jump to it
    else done = false;
    if (done) { e.preventDefault(); if (ql && /^Arrow/.test(k)) quick(); }
  });

  // ---------------------------------------------------------------- live
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };
  function theme(s) { const changed = S.accent && S.accent !== s.accent; S = s; const r = document.documentElement.style; r.setProperty('--accent', s.accent); r.setProperty('--a', hex(s.accent)); r.setProperty('--ink', window.SurfOS.ink(s.accent)); r.setProperty('--r', Math.round(5 + 13 * s.radius / 100) + 'px'); r.setProperty('--z', Z()); document.body.style.zoom = Z(); con.size(); document.body.classList.toggle('light', s.theme === 'light' || (s.theme === 'auto' && !matchMedia('(prefers-color-scheme: dark)').matches)); document.body.classList.toggle('still', !!s.reduceMotion); document.body.classList.toggle('contrast', !!s.highContrast); if (changed && tab) { tab.panes.forEach(drawPane); drawSide(); } }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => theme(S));
  api.on('x:shelf', (l) => { X.shelf = l; drawSide(); tabs.flatMap((t) => t.panes).forEach((q) => { if (q.dir === SHELF && q.el?.isConnected) load(q); }); });
  api.on('settings', theme); api.on('x:nav', hist); api.on('x:max', (m) => { $('#wc [data-w=max]').innerHTML = m ? WI.restore : WI.max; }); api.on('x:goto', (g) => { const t = tabs.find((v) => v.panes[0].dir === g.path); if (t) { tab = t; t.active = 0; render(); load(pane(), { select: g.select }); } else if (tabs.length === 1 && pane().dir === HOME) go(g.path, { select: g.select }); else { const n = addTab(g.path); if (g.select) load(n.panes[0], { select: g.select }); } });
  api.on('x:job', (j) => {
    const box = $('#jobs'); let e = box.querySelector('[data-j="' + j.id + '"]');
    if (j.end) { e?.remove(); return; }
    if (!e) {
      e = el('div', 'job', '<div class="r"><span></span><button>Pausar</button><button>Cancelar</button></div><i></i><small></small>');
      e.dataset.j = j.id; e.start = performance.now(); e.bytes = 0; box.append(e);
      $('button:last-child', e).onclick = () => call('x:cancel', j.id);
    }
    if (j.paused || e.paused) { e.start = performance.now(); e.bytes = j.done; }
    e.paused = j.paused; const pause = $('button', e); pause.textContent = j.paused ? 'Reanudar' : 'Pausar'; pause.onclick = () => call('x:pause', j.id, !j.paused);
    const rate = (j.done - e.bytes) * 1000 / Math.max(1, performance.now() - e.start);
    $('span', e).textContent = (j.move ? 'Moviendo ' : 'Copiando ') + (j.name || titleOf(j.dir)); e.title = j.dir;
    $('i', e).style.setProperty('--w', (j.total ? Math.min(100, j.done / j.total * 100) : 0) + '%');
    $('small', e).textContent = j.count ? bytes(j.done) + ' de ' + bytes(j.total) + ' · ' + j.index + ' de ' + j.count + (rate > 0 && !j.paused && j.total > j.done ? ' · ' + bytes(rate) + '/s · ≈ ' + Math.ceil((j.total - j.done) / rate) + ' s' : '') : 'Preparando…';
  });
  const drives = () => call('x:drives').then((d) => { const s = JSON.stringify(d); if (s === JSON.stringify(DRIVES)) return; const first = !DRIVES.length; DRIVES = d; if (!tab) return; drawSide(); tab.panes.forEach((q) => { if (q.dir === HOME || first) drawPane(q); }); }) // first: now the path can show each drive's name
   .catch(() => {});
  // coming back to the window: another program may have changed the folder
  addEventListener('focus', () => { if (!tab || $('.ren, .veil, .menu')) return; drives(); tab.panes.forEach((q) => { if (isReal(q.dir) && !q.found && !document.activeElement.closest('input')) load(q); }); });
  // and while it stays in front: a download that lands shows up by itself. Asking for the folder's date, instead of
  // watching it, leaves no open handle that would stop you from renaming it or ejecting the drive
  setInterval(() => { if (!tab || document.hidden || $('.ren, .veil, .menu, .marq')) return; for (const q of tab.panes) if (isReal(q.dir) && !q.found && q.loaded && !q.error) { const s = q.stamp, n = q.seq; call('x:stamp', q.dir).then((v) => { if (v !== s && n === q.seq && !$('.ren, .veil, .menu, .marq')) load(q); }).catch(() => {}); } }, 2500);
  const line = (d) => `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.200"><path d="${d}"/></svg>`, WI = { min: line('M1.500 6h9'), max: line('M1.500 1.500h9v9h-9z'), restore: line('M3.500 3.500v-2h7v7h-2M1.500 3.500h7v7h-7z'), close: line('M1.500 1.500l9 9M10.500 1.500l-9 9') };
  $$('#wc button').forEach((b) => { b.innerHTML = WI[b.dataset.w]; b.onclick = () => call('x:win', b.dataset.w); }); $('#newtab').innerHTML = I('plus'); $('#newtab').onclick = () => addTab(HOME);
  $('#top').addEventListener('auxclick', (e) => e.preventDefault());

  (async () => {
    const r = await call('x:init'); X = { ...X, ...r.state }; PLACES = r.places; theme(r.settings); chrome(); const u = new URLSearchParams(location.search), p = u.get('path');
    if (p) { const t = addTab(p); if (u.get('select')) await load(t.panes[0], { select: u.get('select') }); } else { X.tabs.forEach((d) => addTab(d, false)); if (tabs.length) { tab = tabs[0]; render(); } else addTab(HOME); }
    await drives(); window.__ready = true;
  })().catch(fail);
  window.__files = { pane: () => pane(), go, call, quick, batch, spaceUI, dupUI, prefs, setView, setSel, itemMenu: () => flat(itemMenu()).map((x) => x[0]), nativeMenu, folderPng, COLOR, transfer, undo, addTab, tabs: () => tabs, deep, webOf, restore, con, consoleAt, palette, compare, measure, gather, sortUI, hashUI, reopen, selected, picture, batchOpen: () => !!dlg };
})();
