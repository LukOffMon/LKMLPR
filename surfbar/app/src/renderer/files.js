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
  const day = (t) => { const d = new Date(t), n = new Date(), k = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); const hm = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); return k === 0 ? `Hoy, ${hm}` : k === 1 ? `Ayer, ${hm}` : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); };
  const count = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
  const SEP = '\\', base = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p, dirOf = (p) => { const i = p.lastIndexOf(SEP); return i <= 2 ? p.slice(0, 3) : p.slice(0, i); };
  const url = (p) => 'file:///' + p.split(SEP).map((x, i) => (i === 0 ? x : encodeURIComponent(x))).join('/');
  const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };

  let S = {}, X = { favorites: [], recent: [], shelf: [], labels: {}, prefs: {}, painted: {} }, PLACES = [], DRIVES = [];
  let tabs = [], tab = null, clip = { files: [], cut: false }, busyMenu = null;
  const P = () => X.prefs, pane = () => tab.panes[tab.active];

  // ---------------------------------------------------------------- pictures
  // A folder with a sheet of paper peeking out: the color is the accent, or the folder's own label.
  const folderSvg = (c) => `<svg class="fo" viewBox="0 0 96 78" aria-hidden="true"><path d="M6 14a8 8 0 0 1 8-8h20a8 8 0 0 1 6 2.700l5 5.600h37a8 8 0 0 1 8 8v44H6z" fill="${c}" opacity=".62"/><rect x="15" y="17" width="66" height="40" rx="4" fill="#fff" opacity=".9"/><path d="M3.200 34.500A7 7 0 0 1 10 26h76a7 7 0 0 1 6.900 8.300l-5.200 32A8 8 0 0 1 79.800 73H16.300a8 8 0 0 1-7.900-6.700z" fill="${c}"/><path d="M4 32a7 7 0 0 1 6-4.500h76a7 7 0 0 1 6 4.500" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1.600"/></svg>`;
  const KC = { Video: '#e0567a', Imagen: '#4fcf8b', Audio: '#a78bfa', PDF: '#ff6b5e', Documento: '#4d9dff', 'Hoja de cálculo': '#3fb57f', 'Presentación': '#ff9f43', 'Archivo comprimido': '#c9a24b', Programa: '#7d89a1', Archivo: '#8a94a8' };
  const paperSvg = (it) => { const x = extOf(it.name).slice(0, 4).toUpperCase(), c = KC[it.kind] || KC.Archivo; return `<svg class="pa" viewBox="0 0 62 78" aria-hidden="true"><path d="M8 2h32l18 18v48a8 8 0 0 1-8 8H8a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6z" fill="#f4f6fa"/><path d="M40 2l18 18H46a6 6 0 0 1-6-6z" fill="#cfd6e2"/><path d="M2 52h56v16a8 8 0 0 1-8 8H8a6 6 0 0 1-6-6z" fill="${c}"/><g stroke="#cfd6e2" stroke-width="3" stroke-linecap="round"><path d="M11 18h18M11 28h36M11 38h28"/></g><text x="30" y="69.500" font-family="Segoe UI, sans-serif" font-weight="700" font-size="13" text-anchor="middle" fill="#fff">${esc(x)}</text></svg>`; };
  const folderColor = (p) => COLOR[X.labels[p]] || S.accent || '#3d8bff';
  const THUMB = new Map(), HAS_THUMB = new Set(['Imagen', 'Video', 'PDF']);
  const wantsIcon = (it) => /^(exe|lnk|msi|ico|url|appref-ms)$/.test(extOf(it.name));
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); loadThumb(e.target); } }), { rootMargin: '250px' });
  async function loadThumb(node) {
    const it = node._it, icon = wantsIcon(it), k = `${it.path}|${it.mtime}`;
    let src = THUMB.get(k);
    if (src === undefined) { src = await call('x:thumb', it.path, 256, icon).catch(() => null); if (THUMB.size > 1500) THUMB.clear(); THUMB.set(k, src); }
    if (!src || !node.isConnected) return;
    const im = new Image(); im.alt = ''; im.draggable = false; im.src = src; if (!icon) im.className = 'ph';
    node.replaceChildren(im); if (it.kind === 'Video') node.append(el('span', 'play', I('play')));
  }
  function picOf(it) { const p = el('div', 'pic'); if (it.dir) p.innerHTML = folderSvg(folderColor(it.path)); else { p.innerHTML = paperSvg(it); if (HAS_THUMB.has(it.kind) || wantsIcon(it)) { p._it = it; seen.observe(p); } } return p; }
  const ring = (used) => `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="t" cx="20" cy="20" r="16"/><circle class="v" cx="20" cy="20" r="16" stroke-dasharray="${(used * 100.530).toFixed(1)} 101"/></svg>`;

  // ---------------------------------------------------------------- small UI
  let toastT = null;
  function toast(text, o = {}) { const t = $('#toast'); clearTimeout(toastT); const d = el('div', o.error ? 'err' : '', `<span>${esc(text)}</span>`); if (o.action) { const b = el('button', '', esc(o.action)); b.onclick = () => { t.replaceChildren(); o.run(); }; d.append(b); } t.replaceChildren(d); toastT = setTimeout(() => t.replaceChildren(), o.error ? 6000 : 4200); }
  const fail = (e) => { toast(clean(e), { error: true }); };
  const undoable = (text) => toast(text, { action: 'Deshacer', run: undo });
  function closeMenu() { if (busyMenu) { busyMenu.remove(); busyMenu = null; } }
  // items: [label, icon, fn, {kbd, sel}] | '-' | Element
  function menu(x, y, items) {
    closeMenu(); const m = busyMenu = el('div', 'menu'); m.setAttribute('role', 'menu');
    for (const it of items) { if (!it) continue; if (it === '-') { if (m.lastChild && m.lastChild.tagName !== 'HR') m.append(el('hr')); continue; } if (it instanceof Element) { m.append(it); continue; } const [l, ic, fn, o = {}] = it; const b = el('button', o.sel ? 'sel' : '', `${I(o.sel ? 'check' : ic || 'chevron')}<span>${esc(l)}</span>${o.kbd ? `<kbd>${o.kbd}</kbd>` : ''}`); b.setAttribute('role', 'menuitem'); b.onclick = () => { closeMenu(); fn(); }; m.append(b); }
    document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    m.addEventListener('keydown', (e) => { const bs = $$('button', m), i = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') bs[(i + 1) % bs.length].focus(); else if (e.key === 'ArrowUp') bs[(i - 1 + bs.length) % bs.length].focus(); else return; e.preventDefault(); e.stopPropagation(); });
    const f = $('button', m); if (f) f.focus({ focusVisible: false });
  }
  addEventListener('pointerdown', (e) => { if (busyMenu && !busyMenu.contains(e.target)) closeMenu(); }, true); addEventListener('blur', closeMenu);
  const menuAt = (b, items) => { const r = b.getBoundingClientRect(); menu(r.left, r.bottom + 6, items); };
  function dialog(title, html, buttons) {
    const v = el('div', 'veil'), d = el('div', 'dlg', `<h2>${esc(title)}</h2><div class="sc">${html}</div><div class="ft"><span class="msg"></span></div>`); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', title);
    const close = () => { v.remove(); if (o.onclose) o.onclose(); }, o = { el: d, close, msg: (t) => { $('.msg', d).textContent = t; } };
    for (const [l, cls, fn] of buttons) { const b = el('button', 'btn ' + cls, esc(l)); b.onclick = () => (fn ? fn(b) : close()); $('.ft', d).append(b); }
    v.append(d); v.addEventListener('pointerdown', (e) => { if (e.target === v) close(); }); v.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }); document.body.append(v);
    const f = $('input, button', d); if (f) f.focus(); return o;
  }

  // ---------------------------------------------------------------- tabs, panes, navigation
  const HOME = 'home:', RECENT = 'recent:', SHELF = 'shelf:', isReal = (p) => /^([a-z]:\\|\\\\)/i.test(p);
  const newPane = (p) => ({ dir: p || HOME, back: [], fwd: [], items: [], sel: new Set(), cur: '', filter: '', view: { view: 'grid', size: 104, sort: 'name', desc: false, group: 'none' }, cols: [], found: null, seq: 0, shown: 300 });
  function titleOf(p) { if (p === HOME) return 'Inicio'; if (p === RECENT) return 'Recientes'; if (p === SHELF) return 'Repisa'; if (p.startsWith('label:')) return COLOR_ES[p.slice(6)]; const pl = PLACES.find((x) => x.path.toLowerCase() === p.toLowerCase()); if (pl) return pl.name; const d = DRIVES.find((x) => x.path.toLowerCase() === p.toLowerCase()); return d ? driveName(d) : base(p); }
  const driveName = (d) => d.label || (d.type === 'Removable' ? 'Memoria USB' : d.type === 'Network' ? 'Red' : 'Disco local');
  function addTab(p, focus = true) { const t = { panes: [newPane(p)], active: 0 }; if (P().dual) t.panes.push(newPane(p)); tabs.push(t); if (focus) { tab = t; render(); } t.panes.forEach((x) => load(x)); return t; }
  function closeTab(t) { if (tabs.length === 1) { call('x:win', 'close'); return; } const i = tabs.indexOf(t); tabs.splice(i, 1); if (tab === t) tab = tabs[Math.min(i, tabs.length - 1)]; saveTabs(); render(); }
  const saveTabs = () => call('x:tabs', tabs.map((t) => t.panes[0].dir).filter(isReal)).catch(() => {});
  function go(p, o = {}) {
    const q = o.pane || pane(); if (p === q.dir && !o.force) { if (o.select) selectPath(q, o.select); return Promise.resolve(); }
    if (!o.history && p !== q.dir) { q.back.push(q.dir); if (q.back.length > 60) q.back.shift(); q.fwd = []; }
    const from = q.dir; q.dir = p; q.filter = ''; q.found = null; q.sel.clear(); q.cur = ''; q.shown = 300; call('x:stop', 'search');
    return load(q, { select: o.select || (from.startsWith(p) && isReal(from) ? childOf(p, from) : ''), enter: true });
  }
  const childOf = (dir, deep) => { const d = dir.endsWith(SEP) ? dir : dir + SEP; return deep.startsWith(d) ? d + deep.slice(d.length).split(SEP)[0] : ''; };
  function hist(n) { const q = pane(), a = n < 0 ? q.back : q.fwd, b = n < 0 ? q.fwd : q.back; if (!a.length) return; b.push(q.dir); go(a.pop(), { history: true }); }
  const up = () => { const q = pane(); if (isReal(q.dir)) { const u = dirOf(q.dir); go(u.length < q.dir.length ? u : HOME); } else go(HOME); };
  async function load(q, o = {}) {
    const n = ++q.seq, d = q.dir;
    try {
      let items = [];
      if (d === RECENT) items = await call('x:recent'); else if (d === SHELF) items = await call('x:shelf'); else if (d.startsWith('label:')) items = await call('x:labeled', d.slice(6));
      else if (isReal(d)) { const r = await call('x:list', d); if (n !== q.seq) return; items = r.items; if ((o.enter || !q.loaded) && (r.own || !q.loaded)) q.view = r.view; q.dir = r.dir; if (q.view.view === 'columns') setCols(q); }
      if (n !== q.seq) return;
      q.items = items; q.error = ''; q.loaded = true; q.items.forEach((it) => { if (it.label) X.labels[it.path] = it.label; });
    } catch (e) { if (n !== q.seq) return; q.items = []; q.error = clean(e); q.loaded = true; }
    const still = new Set(q.items.map((i) => i.path)); for (const p of [...q.sel]) if (!still.has(p)) q.sel.delete(p); if (!still.has(q.cur)) q.cur = '';
    q.fresh = !!o.enter; if (o.select) { q.sel = new Set([o.select]); q.cur = o.select; }
    if (tabs.some((t) => t.panes.includes(q))) { if (tab.panes.includes(q)) { drawPane(q); if (o.select) reveal(q, o.select); drawSide(); if (q === pane()) drawSel(); } drawTabs(); saveTabs(); }
  }
  const reload = (keep) => { for (const q of tab.panes) load(q, keep || {}); };
  function setCols(q) { const i = q.cols.findIndex((c) => c.dir === dirOf(q.dir)), at = q.cols.findIndex((c) => c.dir === q.dir); if (at >= 0) q.cols = q.cols.slice(0, at + 1); else if (i >= 0) q.cols = [...q.cols.slice(0, i + 1), { dir: q.dir }]; else q.cols = [{ dir: q.dir }]; }

  // ---------------------------------------------------------------- what is listed, and in which order
  const RANGE = (t) => { const d = (Date.now() - t) / 864e5; return d < 1 ? 'Hoy' : d < 7 ? 'Esta semana' : d < 31 ? 'Este mes' : d < 366 ? 'Este año' : 'Más antiguos'; };
  function visible(q) {
    const v = q.view, f = norm(q.filter);
    const list = (q.found || q.items).filter((i) => (P().hidden || !i.hidden) && (q.found || !f || norm(i.name).includes(f)));
    if (q.dir === RECENT && !q.found) return list;
    const by = { name: (a, b) => coll.compare(a.name, b.name), date: (a, b) => b.mtime - a.mtime, size: (a, b) => b.size - a.size, kind: (a, b) => coll.compare(a.kind, b.kind) || coll.compare(a.name, b.name) }[v.sort];
    list.sort((a, b) => (b.dir - a.dir) || (v.desc ? -by(a, b) : by(a, b)) || coll.compare(a.name, b.name));
    if (v.group !== 'none') { const g = (i) => (i.g = v.group === 'kind' ? i.kind : v.group === 'date' ? RANGE(i.mtime) : (norm(i.name)[0] || '#').toUpperCase().replace(/[^A-Z]/, '#')); list.forEach(g); const order = [...new Set(list.map((i) => i.g))]; if (v.group === 'date') { const o = ['Hoy', 'Esta semana', 'Este mes', 'Este año', 'Más antiguos']; order.sort((a, b) => o.indexOf(a) - o.indexOf(b)); } else order.sort(coll.compare); list.sort((a, b) => order.indexOf(a.g) - order.indexOf(b.g)); }
    return list;
  }
  const nameHtml = (it) => { const l = X.labels[it.path], x = P().ext || it.dir ? '' : extOf(it.name); return `${l && !it.dir ? `<i class="lb" style="--c:${COLOR[l]}"></i>` : ''}${esc(x ? it.name.slice(0, -x.length - 1) : it.name)}`; };
  function itemEl(q, it, v) {
    const e = el('div', 'it' + (it.hidden ? ' hid' : '') + (clip.cut && clip.files.includes(it.path) ? ' cut' : '')); e.dataset.p = it.path; e.draggable = true; e.setAttribute('role', 'option'); e.setAttribute('aria-label', it.name);
    const nm = el('div', 'nm', nameHtml(it)); nm.title = it.name;
    if (v === 'list') { const c = el('div', 'c1'); c.append(picOf(it), nm); e.append(c, el('div', 'd', q.found || !isReal(q.dir) ? esc(base(dirOf(it.path))) : esc(it.kind)), el('div', 'd', day(it.mtime)), el('div', 'd', it.dir ? '' : bytes(it.size))); }
    else { e.append(picOf(it), nm); if (v === 'columns' && it.dir) e.append(el('span', 'go', I('chevron', 'go'))); }
    return e;
  }

  // ---------------------------------------------------------------- drawing
  function render() { document.body.classList.toggle('dual', tab.panes.length > 1); const box = $('#panes'); box.replaceChildren(); tab.panes.forEach((q) => { q.el = el('section', 'pane'); q.el._q = q; box.append(q.el); drawPane(q); }); drawTabs(); drawSide(); drawSel(); }
  function drawTabs() {
    const n = $('#tabs'); n.replaceChildren();
    for (const t of tabs) { const p = t.panes[0].dir, b = el('button', 'tab' + (t === tab ? ' sel' : ''), `${I(p === HOME ? 'star' : 'folder')}<span>${esc(titleOf(p))}${t.panes[1] ? ' · ' + esc(titleOf(t.panes[1].dir)) : ''}</span><i title="Cerrar">${I('x')}</i>`); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t === tab); b.onclick = (e) => { if (e.target.closest('i')) closeTab(t); else if (t !== tab) { tab = t; render(); } }; b.onauxclick = (e) => { if (e.button === 1) closeTab(t); }; b.ondragover = (e) => { if (t !== tab && hasFiles(e)) { clearTimeout(b._t); b._t = setTimeout(() => { tab = t; render(); }, 500); } }; b.ondragleave = () => clearTimeout(b._t); n.append(b); }
    document.title = `${titleOf(tab.panes[0].dir)} - Archivos`;
  }
  function place(p, ic, name, extra = '') { const b = el('button', 'pl' + (pane().dir === p ? ' sel' : ''), `${I(ic)}<span>${esc(name)}</span>${extra}`); b.onclick = () => go(p); b.onauxclick = (e) => { if (e.button === 1) addTab(p); }; if (isReal(p)) { dropTarget(b, () => p); b.title = p; b.oncontextmenu = (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [['Abrir', 'folder', () => go(p)], ['Abrir en otra pestaña', 'plus', () => addTab(p)], X.favorites.includes(p) ? ['Quitar de favoritos', 'star', () => fav(p, false)] : ['Agregar a favoritos', 'star', () => fav(p, true)], ['Abrir una terminal aquí', 'term', () => call('x:terminal', p).catch(fail)]]); }; } return b; }
  function drawSide() {
    const s = $('#side'), at = s.scrollTop; s.replaceChildren(place(HOME, 'star', 'Inicio'), place(RECENT, 'history', 'Recientes'));
    const sh = place(SHELF, 'shelf', 'Repisa', X.shelf.length ? `<em>${X.shelf.length}</em>` : ''); dropTarget(sh, () => SHELF); s.append(sh);
    if (X.favorites.length) { s.append(el('h3', '', 'Favoritos')); X.favorites.forEach((p) => s.append(place(p, 'heart', titleOf(p)))); }
    s.append(el('h3', '', 'Lugares')); PLACES.forEach((x) => s.append(place(x.path, x.icon, x.name)));
    s.append(el('h3', '', 'Discos'));
    DRIVES.forEach((d) => { const u = 1 - d.free / d.total, b = place(d.path, 'disk', ''); b.classList.add('drive'); if (u > .9) b.classList.add('full'); b.innerHTML = `${ring(u)}<span>${esc(driveName(d))} (${d.path.slice(0, 2)})<small>${bytes(d.free)} libres</small></span>`; s.append(b); });
    s.append(el('h3', '', 'Etiquetas')); const w = el('div', 'dots'); for (const c of Object.keys(COLOR)) { const b = el('button', 'dot' + (pane().dir === 'label:' + c ? ' sel' : '')); b.style.setProperty('--c', COLOR[c]); b.title = COLOR_ES[c]; b.setAttribute('aria-label', 'Etiqueta ' + COLOR_ES[c]); b.onclick = () => go('label:' + c); w.append(b); } s.append(w); s.scrollTop = at;
  }
  function crumbs(q) {
    const c = el('div', 'crumbs'), add = (t, p) => { const b = el('button', '', esc(t)); b.onclick = () => go(p, { pane: q }); if (isReal(p)) dropTarget(b, () => p); c.append(b); };
    if (isReal(q.dir)) { const parts = q.dir.split(SEP).filter(Boolean), unc = q.dir.startsWith('\\\\'); const mid = parts.length > 4 ? [1, parts.length - 3] : [0, -1]; parts.forEach((t, i) => { if (i > mid[0] && i <= mid[1]) return; if (i && i === mid[0]) { c.append(el('span', '', I('chevron'))); const b = el('button', '', '…'); b.title = 'Carpetas de en medio'; b.onclick = () => menuAt(b, parts.slice(mid[0], mid[1] + 1).map((n, j) => [n, 'folder', () => go(parts.slice(0, mid[0] + j + 1).join(SEP), { pane: q })])); c.append(b); return; } if (i) c.append(el('span', '', I('chevron'))); add(i === 0 && !unc ? titleOf(t + SEP) + ` (${t})` : t, (unc ? '\\\\' : '') + parts.slice(0, i + 1).join(SEP) + (i === 0 && !unc ? SEP : '')); }); } else add(titleOf(q.dir), q.dir);
    const u = el('u'); u.title = 'Escribir una ruta (Ctrl+L)'; u.onclick = () => editPath(q, c); c.append(u); return c;
  }
  function editPath(q, c) { c = c || $('.crumbs', q.el); if (!c) { const h = $('.home', q.el); if (!h) return; const b = el('div', 'bar'); c = el('div', 'crumbs'); b.append(c); q.el.prepend(b); } const i = el('input'); i.value = isReal(q.dir) ? q.dir : ''; i.placeholder = 'C:\\…'; i.setAttribute('aria-label', 'Ruta'); c.replaceChildren(i); i.focus(); i.select(); i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { const p = i.value.trim().replace(/^"|"$/g, '').replace(/\//g, SEP); if (isReal(p)) go(/^[a-z]:$/i.test(p) ? p + SEP : p, { pane: q }); else toast('Escribe una ruta completa, por ejemplo C:\\Users', { error: true }); } else if (e.key === 'Escape') drawPane(q); }; i.onblur = () => { if (i.isConnected) drawPane(q); }; }
  function drawPane(q) {
    const e = q.el; if (!e || !e.isConnected) return; const old = $('.bodyv, .home', e), at = old && !q.fresh ? old.scrollTop : 0; q.fresh = false;
    e.classList.toggle('on', q === pane());
    if (q.dir === HOME) { e.replaceChildren(homeView(q)); e.firstChild.scrollTop = at; return; }
    const v = q.view, bar = el('div', 'bar');
    const B = (ic, t, fn, dis) => { const b = el('button', 'b', I(ic)); b.title = t; b.setAttribute('aria-label', t); b.disabled = !!dis; b.onclick = fn; return b; };
    const fi = el('input', 'filter'); fi.placeholder = isReal(q.dir) ? 'Filtrar o buscar' : 'Filtrar'; fi.value = q.filter; fi.title = 'Escribe para filtrar; Enter busca también en las subcarpetas'; fi.setAttribute('aria-label', fi.placeholder);
    fi.oninput = () => { q.filter = fi.value; q.found = null; q.shown = 300; drawBody(q); }; fi.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') deep(q); else if (ev.key === 'Escape') { q.filter = ''; q.found = null; drawPane(q); } else if (ev.key === 'ArrowDown') { fi.blur(); move(1); } };
    bar.append(B('chevronL', 'Atrás (Alt+←)', () => { act(q); hist(-1); }, !q.back.length), B('chevron', 'Adelante (Alt+→)', () => { act(q); hist(1); }, !q.fwd.length), B('up', 'Subir (Alt+↑)', () => { act(q); up(); }), crumbs(q), fi);
    const hd = el('div', 'hd', `<h1 title="${esc(q.dir)}">${esc(titleOf(q.dir))}</h1><span class="n"></span>`), vs = el('div', 'views');
    for (const [k, ic, t] of [['grid', 'icons', 'Cuadrícula'], ['list', 'list', 'Lista'], ['columns', 'signal', 'Columnas'], ['gallery', 'image', 'Galería']]) { const b = B(ic, t, () => { act(q); setView({ view: k }); }); if (v.view === k) b.classList.add('sel'); if (k === 'columns') b.firstChild.style.transform = 'rotate(180deg)'; if (k !== 'columns' || isReal(q.dir)) vs.append(b); }
    vs.append(B('toggle', 'Orden y opciones', (ev) => { act(q); viewMenu(ev.currentTarget); })); hd.append(vs);
    const body = el('div', 'bodyv'); e.replaceChildren(bar, hd, body); drawBody(q); const b2 = $('.bodyv', e); if (b2) b2.scrollTop = at;
  }
  const act = (q) => { const i = tab.panes.indexOf(q); if (i >= 0 && i !== tab.active) { tab.active = i; tab.panes.forEach((x) => x.el.classList.toggle('on', x === q)); drawSide(); drawSel(); } };
  function drawBody(q) {
    const e = q.el, box = $('.bodyv', e); if (!box) return; const list = q.list = visible(q), v = q.view.view; box.className = 'bodyv'; box.style.padding = '';
    const files = list.filter((i) => !i.dir), n = $('.hd .n', e); n.textContent = q.found ? `${count(list.length, 'resultado', 'resultados')} dentro de esta carpeta` : `${count(list.length, 'elemento', 'elementos')}${files.length ? ' · ' + bytes(files.reduce((a, b) => a + b.size, 0)) : ''}`;
    if (v === 'columns' && isReal(q.dir) && !q.found) { drawCols(q, box); return; }
    if (!list.length) { const can = isReal(q.dir); box.replaceChildren(el('div', 'empty', `${folderSvg(q.dir.startsWith('label:') ? COLOR[q.dir.slice(6)] : S.accent)}<b>${esc(q.error || (q.filter ? `Nada coincide con «${q.filter}»` : q.dir === SHELF ? 'La repisa está vacía' : q.dir.startsWith('label:') ? 'Nada tiene esta etiqueta' : q.dir === RECENT ? 'Aún no abres nada desde aquí' : 'Carpeta vacía'))}</b><span>${q.error ? '' : q.filter ? (can && !q.found ? 'Enter busca también en las subcarpetas' : '') : q.dir === SHELF ? 'Junta aquí archivos de varias carpetas y muévelos o cópialos todos de una vez' : can ? 'Arrastra algo aquí, o pulsa Ctrl+V' : ''}</span>`)); return; }
    if (v === 'gallery') { const g = el('div', 'gal'), big = el('div', 'big'), st = el('div', 'strip'); const cur = list.find((i) => i.path === q.cur) || list.find((i) => HAS_THUMB.has(i.kind)) || list[0]; if (cur && cur.path !== q.cur) { q.cur = cur.path; q.sel = new Set([cur.path]); if (q === pane()) drawSel(); } big.append(bigView(cur)); g.append(big, st); fill(q, st, list, 'gallery'); box.style.padding = '0'; box.replaceChildren(g); $$('.it', st).forEach((x) => { if (x.dataset.p === q.cur) x.scrollIntoView({ inline: 'center', block: 'nearest' }); }); paintSel(q); return; }
    const w = el('div', v === 'list' ? 'list' : 'grid'); w.style.setProperty('--s', q.view.size + 'px'); w.setAttribute('role', 'listbox'); w.setAttribute('aria-multiselectable', 'true');
    if (v === 'list') { const th = el('div', 'th'); for (const [k, t] of [['name', 'Nombre'], ['kind', q.found || !isReal(q.dir) ? 'Carpeta' : 'Tipo'], ['date', 'Modificado'], ['size', 'Tamaño']]) { const b = el('button', q.view.sort === k ? 'sel' : '', t + (q.view.sort === k ? (q.view.desc ? ' ↑' : ' ↓') : '')); b.onclick = () => { act(q); setView(q.view.sort === k ? { desc: !q.view.desc } : { sort: k, desc: false }); }; th.append(b); } w.append(th); }
    fill(q, w, list, v); box.replaceChildren(w); paintSel(q);
  }
  // long folders are drawn in pieces as you scroll
  function fill(q, w, list, v) {
    let i = 0, g = null; const more = el('div', 'more'); const step = (n) => { const f = document.createDocumentFragment(); for (const end = Math.min(list.length, i + n); i < end; i++) { const it = list[i]; if (q.view.group !== 'none' && v !== 'gallery' && it.g !== g) { g = it.g; f.append(el('div', 'grp', esc(g))); } f.append(itemEl(q, it, v)); } more.remove(); w.append(f); if (i < list.length) { w.append(more); io.observe(more); } };
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.unobserve(more); step(300); paintSel(q); } }, { rootMargin: '600px' }); w._until = (k) => { while (i <= k && i < list.length) step(300); }; step(q.shown);
  }
  async function drawCols(q, box) {
    const c = el('div', 'cols'); box.style.padding = '0'; box.replaceChildren(c); const n = q.seq;
    const all = await Promise.all(q.cols.map((k) => (k.dir === q.dir ? { items: q.items } : call('x:list', k.dir).catch(() => ({ items: [] }))))); if (n !== q.seq || !c.isConnected) return;
    q.cols.forEach((k, i) => { const col = el('div', 'col'); col._dir = k.dir; const l = k.dir === q.dir ? q.list : visible({ ...q, dir: k.dir, items: all[i].items, filter: '', found: null }); const next = q.cols[i + 1]; l.forEach((it) => { const e = itemEl(q, it, 'columns'); if (next && next.dir === it.path) e.classList.add('path'); col.append(e); }); if (!l.length) col.append(el('div', 'empty', '<span>Vacía</span>')); c.append(col); });
    c.scrollLeft = 1e6; paintSel(q);
  }
  function bigView(it) { if (it.kind === 'Imagen' && it.size < 6e7) { const i = new Image(); i.src = url(it.path); i.alt = it.name; i.draggable = false; i.onerror = () => { i.replaceWith(picOf(it)); }; return i; } if (it.kind === 'Video') { const v = el('video'); v.src = url(it.path); v.controls = true; v.preload = 'metadata'; return v; } return picOf(it); }
  function homeView(q) {
    const h = new Date().getHours(), e = el('div', 'bodyv home'), used = DRIVES.reduce((a, d) => a + d.free, 0); e.style.padding = '';
    e.append(el('h1', '', h < 6 ? 'Buenas noches' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'), el('div', 'sub', `${esc(new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }))}${DRIVES.length ? ` · ${bytes(used)} libres en ${count(DRIVES.length, 'disco', 'discos')}` : ''}`));
    const sp = el('div', 'spots'); [...PLACES.filter((x) => x.key !== 'home').map((x) => [x.path, x.name]), ...X.favorites.map((p) => [p, titleOf(p)])].forEach(([p, n]) => { const b = el('button', 'spot', `${folderSvg(folderColor(p))}<span>${esc(n)}</span>`); b.onclick = () => go(p, { pane: q }); b.onauxclick = (ev) => { if (ev.button === 1) addTab(p); }; dropTarget(b, () => p); sp.append(b); }); e.append(sp);
    if (DRIVES.length) { e.append(el('h2', '', 'Discos')); const ds = el('div', 'disks'); DRIVES.forEach((d) => { const u = 1 - d.free / d.total, b = el('button', 'disk' + (u > .9 ? ' full' : ''), `<span class="rw">${ring(u)}<b>${Math.round(u * 100)}%</b></span><span><span class="t">${esc(driveName(d))} (${d.path.slice(0, 2)})</span><br><span class="s">${bytes(d.free)} libres de ${bytes(d.total)}</span></span>`); b.onclick = () => go(d.path, { pane: q }); ds.append(b); }); e.append(ds); }
    if (q.home && q.home.length) { const t = el('h2', '', 'Lo último que abriste'); const all = el('button', '', 'Ver todo'); all.onclick = () => go(RECENT, { pane: q }); t.append(all); e.append(t); const g = el('div', 'grid'); g.style.setProperty('--s', '92px'); q.home.slice(0, 8).forEach((it) => g.append(itemEl(q, it, 'grid'))); q.items = q.list = q.home.slice(0, 8); e.append(g); }
    else if (!q.home) { q.home = []; call('x:recent').then((r) => { q.home = r; if (r.length && q.dir === HOME) drawPane(q); }).catch(() => {}); }
    return e;
  }

  // ---------------------------------------------------------------- selection
  const itemsOf = (q) => { const m = new Map((q.found || q.items).map((i) => [i.path, i])); return [...q.sel].map((p) => m.get(p)).filter(Boolean); };
  const selected = () => itemsOf(pane());
  function paintSel(q) { $$('.it', q.el).forEach((e) => { const on = q.sel.has(e.dataset.p); e.classList.toggle('on', on); e.classList.toggle('cur', e.dataset.p === q.cur); e.setAttribute('aria-selected', on); }); }
  function setSel(q, paths, cur) { q.sel = new Set(paths); q.cur = cur !== undefined ? cur : paths[paths.length - 1] || ''; paintSel(q); drawSel(); if (q.view.view === 'gallery' && $('.gal .big', q.el)) { const it = q.list.find((i) => i.path === q.cur); if (it) $('.gal .big', q.el).replaceChildren(bigView(it)); } }
  function reveal(q, p) { const i = (q.list || []).findIndex((x) => x.path === p); if (i < 0) return; const w = $('.grid, .list, .strip', q.el); if (w && w._until) { w._until(i); paintSel(q); } const e = $$('.it', q.el).find((x) => x.dataset.p === p); if (e) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const selectPath = (q, p) => { setSel(q, [p]); reveal(q, p); };
  function move(d, ext, rows) {
    const q = pane(), l = q.list || []; if (!l.length) return; let i = l.findIndex((x) => x.path === q.cur);
    if (rows && q.view.view === 'grid') { const g = $('.grid', q.el), n = g ? getComputedStyle(g).gridTemplateColumns.split(' ').length : 1; d *= n; }
    i = i < 0 ? 0 : Math.max(0, Math.min(l.length - 1, i + d)); const p = l[i].path;
    if (ext) { if (!q.anchor || !l.some((x) => x.path === q.anchor)) q.anchor = q.cur || p; const a = l.findIndex((x) => x.path === q.anchor); setSel(q, l.slice(Math.min(a, i), Math.max(a, i) + 1).map((x) => x.path), p); } else { q.anchor = p; setSel(q, [p]); }
    reveal(q, p);
  }
  let infoSeq = 0;
  function drawSel() {
    const q = pane(), its = selected(), n = its.length, real = isReal(q.dir), c = $('#cmds'); c.replaceChildren();
    const B = (ic, t, fn, o = {}) => { const b = el('button', (o.k ? 'k ' : '') + (o.warn ? 'warn' : ''), `${I(ic)}${o.k ? '' : `<span class="l">${esc(t)}</span>`}`); b.title = t + (o.kbd ? ` (${o.kbd})` : ''); b.setAttribute('aria-label', t); b.disabled = !!o.dis; b.onclick = (e) => fn(e.currentTarget); c.append(b); };
    if (n) {
      c.append(el('span', 'cnt', `${count(n, 'elegido', 'elegidos')}${its.some((i) => !i.dir) ? ' · ' + bytes(its.reduce((a, b) => a + b.size, 0)) : ''}`));
      B('external', 'Abrir', () => openSel()); B('copy', 'Copiar', () => copy(false), { kbd: 'Ctrl+C', k: 1 }); B('edit', 'Renombrar', () => (n > 1 ? batch() : renameUI(its[0])), { kbd: 'F2', k: 1 }); B('tag', 'Etiqueta', labelMenu, { k: 1 });
      if (q.dir === SHELF) B('x', 'Quitar de la repisa', () => shelf('remove', its.map((i) => i.path))); else B('shelf', 'A la repisa', () => shelf('add', its.map((i) => i.path)), { kbd: 'Ctrl+R', k: 1 });
      B('trash', 'A la papelera', trash, { kbd: 'Supr', k: 1, warn: 1 }); B('dots', 'Más', (b) => { const r = b.getBoundingClientRect(); menu(r.left, 0, itemMenu()); if (busyMenu) busyMenu.style.top = Math.max(8, r.top - busyMenu.offsetHeight - 12) + 'px'; });
    } else {
      if (q.dir === SHELF && X.shelf.length) { B('copy', 'Copiar todo a…', () => shelfTo(false)); B('external', 'Mover todo a…', () => shelfTo(true)); B('x', 'Vaciar', () => shelf('clear')); }
      if (real) { B('folder', 'Carpeta nueva', () => createUI(true), { kbd: 'Ctrl+Mayús+N' }); B('file', 'Archivo nuevo', () => createUI(false), { k: 1 }); }
      B('paste', 'Pegar', paste, { kbd: 'Ctrl+V', k: 1, dis: !real }); B('undo', 'Deshacer', undo, { kbd: 'Ctrl+Z', k: 1 });
      if (real) B('disk', 'Qué ocupa espacio', () => spaceUI(q.dir), { k: 1 });
      B('dual', P().dual ? 'Un solo panel' : 'Dos paneles', toggleDual, { kbd: 'F6', k: 1 }); B('eye', P().preview ? 'Ocultar la vista previa' : 'Mostrar la vista previa', () => prefs({ preview: !P().preview }), { kbd: 'Alt+P', k: 1 });
    }
    info(its);
  }
  async function info(its) {
    const box = $('#info'), n = ++infoSeq; if (!P().preview) return; const q = pane();
    if (its.length !== 1) { const real = isReal(q.dir); box.replaceChildren(el('div', 'pv', its.length ? `<div style="font:600 40px var(--display)">${its.length}</div>` : folderSvg(real ? folderColor(q.dir) : S.accent)), el('h2', '', its.length ? count(its.length, 'elemento', 'elementos') : esc(titleOf(q.dir)))); if (its.length) box.append(el('dl', '', `<dt>Archivos</dt><dd>${its.filter((i) => !i.dir).length}</dd><dt>Carpetas</dt><dd>${its.filter((i) => i.dir).length}</dd><dt>Tamaño</dt><dd>${bytes(its.reduce((a, b) => a + b.size, 0))}</dd>`)); else if (real) box.append(el('dl', '', `<dt>Ruta</dt><dd>${esc(q.dir)}</dd>`)); return; }
    const it = its[0], pv = el('div', 'pv'), dl = el('dl'); pv.append(picOf(it));
    const add = (k, v) => { dl.append(el('dt', '', k), typeof v === 'string' ? el('dd', '', esc(v)) : v); };
    add('Tipo', it.dir ? 'Carpeta' : `${it.kind}${extOf(it.name) ? ' ' + extOf(it.name).toUpperCase() : ''}`);
    if (it.dir) { const dd = el('dd'), b = el('button', 'link', 'Calcular'); b.onclick = async () => { b.replaceWith('Calculando…'); const r = await call('x:size', it.path).catch(() => null); dd.textContent = r && r.done ? `${bytes(r.bytes)} en ${count(r.files, 'archivo', 'archivos')}` : 'Sin terminar'; }; dd.append(b); add('Tamaño', dd); } else add('Tamaño', bytes(it.size));
    add('Modificado', day(it.mtime)); add('Creado', day(it.btime)); add('Carpeta', base(dirOf(it.path)));
    const dots = el('div', 'dots'); for (const c of Object.keys(COLOR)) { const b = el('button', 'dot' + (X.labels[it.path] === c ? ' sel' : '')); b.style.setProperty('--c', COLOR[c]); b.title = COLOR_ES[c]; b.setAttribute('aria-label', 'Etiqueta ' + COLOR_ES[c]); b.onclick = () => setLabel(X.labels[it.path] === c ? '' : c); dots.append(b); }
    box.replaceChildren(pv, el('h2', '', esc(it.name)), dl, dots);
    if (it.kind === 'Imagen') { const v = bigView(it); if (v.tagName === 'IMG') v.onload = () => { if (n === infoSeq) { pv.replaceChildren(v); add('Medidas', `${v.naturalWidth} × ${v.naturalHeight}`); } }; }
    else if (it.kind === 'Video' || it.kind === 'Audio') { const m = el(it.kind === 'Video' ? 'video' : 'audio'); m.src = url(it.path); m.controls = true; m.preload = 'metadata'; m.onloadedmetadata = () => { if (n !== infoSeq) return; if (it.kind === 'Video') { pv.replaceChildren(m); if (m.videoWidth) add('Medidas', `${m.videoWidth} × ${m.videoHeight}`); } else pv.append(m); const s = Math.round(m.duration); if (isFinite(s)) add('Duración', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); }; }
    else if (isText(it)) { const t = await call('x:text', it.path).catch(() => null); if (t && n === infoSeq) pv.replaceChildren(el('pre', '', esc(t.slice(0, 1400)))); }
  }
  const isText = (it) => !it.dir && it.size < 2e7 && /^(txt|md|json|js|ts|jsx|tsx|css|scss|html?|xml|csv|log|ini|cfg|conf|ya?ml|toml|py|rb|php|java|kt|cs|c|h|cpp|hpp|rs|go|sh|ps1|bat|cmd|sql|srt|vtt|lua|env|gitignore|svg|tex)$/.test(extOf(it.name));

  // ---------------------------------------------------------------- actions
  function openIt(it) { if (it.dir) return go(it.path); return call('x:open', it.path).then(() => { X.recent = [it.path, ...X.recent.filter((p) => p !== it.path)].slice(0, 30); }).catch(fail); }
  function openSel() { const its = selected(); if (its.length === 1) return openIt(its[0]); const f = its.filter((i) => !i.dir); if (f.length > 15) return toast('Abre 15 archivos o menos a la vez', { error: true }); its.filter((i) => i.dir).forEach((d) => addTab(d.path, false)); f.forEach(openIt); drawTabs(); }
  async function copy(cut) { const l = selected().map((i) => i.path); if (!l.length) return; clip = { files: l, cut }; await call('x:setClip', l, cut).catch(() => {}); $$('.it').forEach((e) => e.classList.toggle('cut', cut && l.includes(e.dataset.p))); toast(`${count(l.length, 'elemento', 'elementos')} ${cut ? 'para mover' : l.length === 1 ? 'copiado' : 'copiados'}. Ctrl+V donde quieras`); }
  async function paste() { const q = pane(); if (!isReal(q.dir)) return; const c = await call('x:clip').catch(() => clip); if (!c.files.length) return toast('No hay archivos copiados'); await transfer(c.files, q.dir, c.cut); if (c.cut) { clip = { files: [], cut: false }; call('x:setClip', [], false).catch(() => {}); } }
  async function transfer(files, dir, mv) {
    try { const r = await call('x:transfer', files, dir, mv); reload(); if (dir === pane().dir && r.items.length) setTimeout(() => { const q = pane(); setSel(q, r.items); reveal(q, r.items[0]); }, 60);
      if (r.failed.length) toast(`No se pudo con «${r.failed[0].name}»: ${r.failed[0].why}${r.failed.length > 1 ? ` (y ${r.failed.length - 1} más)` : ''}`, { error: true }); else if (r.cancelled) toast('Cancelado'); else if (r.items.length) undoable(`${count(r.items.length, 'elemento', 'elementos')} ${mv ? (r.items.length === 1 ? 'movido' : 'movidos') : r.items.length === 1 ? 'copiado' : 'copiados'} a ${titleOf(dir)}`);
    } catch (e) { fail(e); }
  }
  async function trash() { const l = selected().map((i) => i.path); if (!l.length) return; const r = await call('x:trash', l); l.forEach((p) => { delete X.labels[p]; }); X.shelf = X.shelf.filter((p) => !l.includes(p)); reload(); if (r.failed.length) toast(`No se pudo mandar «${r.failed[0]}» a la papelera. Puede estar en uso.`, { error: true }); else toast(`${count(r.n, 'elemento', 'elementos')} en la papelera de reciclaje`); }
  async function undo() { try { const r = await call('x:undo'); if (!r) return toast('No hay nada que deshacer'); toast(r.op === 'move' ? 'Deshecho: todo volvió a su lugar' : 'Deshecho: lo nuevo está en la papelera'); reload(); } catch (e) { fail(e); } }
  // inline name box over an item; `done` gets the new name
  function nameBox(e, value, pick, done) { const n = $('.nm', e), i = el('input', 'ren'); i.value = value; i.setAttribute('aria-label', 'Nombre'); n.replaceWith(i); e.draggable = false; i.focus(); i.setSelectionRange(0, pick); let over = false; const end = (ok) => { if (over) return; over = true; if (ok && i.value.trim() && i.value.trim() !== value) done(i.value.trim()); else drawPane(pane()); }; i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') end(true); else if (ev.key === 'Escape') end(false); }; i.onblur = () => end(true); i.onpointerdown = i.ondblclick = i.onclick = (ev) => ev.stopPropagation(); }
  function renameUI(it) { const q = pane(); reveal(q, it.path); const e = $$('.it', q.el).find((x) => x.dataset.p === it.path); if (!e || !$('.nm', e) || q.view.view === 'gallery') return batch(); const x = extOf(it.name); nameBox(e, it.name, it.dir || !x ? it.name.length : it.name.length - x.length - 1, async (n) => { try { const r = await call('x:rename', it.path, n); await load(q, { select: r.path }); moved(it.path, r.path); } catch (er) { fail(er); drawPane(q); } }); }
  const moved = (a, b) => { if (X.labels[a]) { X.labels[b] = X.labels[a]; delete X.labels[a]; } X.favorites = X.favorites.map((p) => (p === a ? b : p)); drawSide(); };
  async function createUI(dir) { const q = pane(); if (!isReal(q.dir)) return; try { const r = await call('x:create', q.dir, dir ? 'Carpeta nueva' : 'Archivo nuevo.txt', dir); await load(q, { select: r.path }); const it = q.items.find((i) => i.path === r.path); if (it) renameUI(it); } catch (e) { fail(e); } }
  async function setLabel(c, l = selected().map((i) => i.path)) { await call('x:label', l, c); l.forEach((p) => { if (c) X.labels[p] = c; else delete X.labels[p]; }); tab.panes.forEach((q) => { if (q.dir.startsWith('label:')) load(q); else drawPane(q); }); drawSel(); }
  function labelMenu(b) { const r = b.getBoundingClientRect(); menu(r.left, r.top - 316, labelItems()); }
  const labelItems = () => [...Object.keys(COLOR).map((c) => { const e = el('button', '', `<i class="lb" style="--c:${COLOR[c]};width:12px;height:12px;margin:0 2px"></i><span>${COLOR_ES[c]}</span>`); e.onclick = () => { closeMenu(); setLabel(c); }; return e; }), '-', ['Sin etiqueta', 'x', () => setLabel('')]];
  async function fav(p, on) { X.favorites = await call('x:favorite', p, on); drawSide(); tab.panes.forEach((q) => { if (q.dir === HOME) drawPane(q); }); }
  async function shelf(op, l) { const r = await call('x:shelf', op, l || []); X.shelf = r.map((i) => i.path); drawSide(); if (pane().dir === SHELF) load(pane()); if (op === 'add') toast(`${count(r.length, 'elemento', 'elementos')} en la repisa`, { action: 'Verla', run: () => go(SHELF) }); }
  function shelfTo(mv) { const spots = [...PLACES.map((x) => [x.path, x.name]), ...X.favorites.map((p) => [p, titleOf(p)]), ...tabs.flatMap((t) => t.panes).map((q) => q.dir).filter(isReal).map((p) => [p, titleOf(p)])].filter(([p], i, a) => a.findIndex((y) => y[0] === p) === i); const d = dialog(mv ? 'Mover la repisa a…' : 'Copiar la repisa a…', spots.map(([p, n]) => `<button class="pl" data-p="${esc(p)}">${I('folder')}<span>${esc(n)}</span><em>${esc(p)}</em></button>`).join(''), [['Cancelar', '']]); $$('.pl', d.el).forEach((b) => { b.onclick = async () => { d.close(); const l = X.shelf.slice(); await transfer(l, b.dataset.p, mv); await shelf('clear'); }; }); }
  async function prefs(p) { X.prefs = await call('x:prefs', p); chrome(); if ('dual' in p) { for (const t of tabs) { if (p.dual && !t.panes[1]) { t.panes.push(newPane(t.panes[0].dir)); load(t.panes[1]); } else if (!p.dual) { t.panes = [t.panes[t.active]]; t.active = 0; } } render(); } else { tab.panes.forEach(drawPane); drawSel(); } }
  const toggleDual = () => prefs({ dual: !P().dual });
  function chrome() { document.body.classList.toggle('noinfo', !P().preview); document.body.classList.toggle('noside', !P().sidebar); }
  async function setView(p, all) { const q = pane(); q.view = { ...q.view, ...p }; if (q.view.view === 'columns' && isReal(q.dir)) setCols(q); if (isReal(q.dir)) call('x:view', q.dir, q.view, !!all).catch(() => {}); q.fresh = 'view' in p; drawPane(q); if (q.cur) reveal(q, q.cur); }
  function viewMenu(b) {
    const q = pane(), v = q.view, s = (k, l) => [l, '', () => setView({ sort: k }), { sel: v.sort === k }], g = (k, l) => [l, '', () => setView({ group: k }), { sel: v.group === k }];
    const sz = el('label', '', `<span>Tamaño</span><input type="range" min="64" max="220" step="4" value="${v.size}" aria-label="Tamaño de los iconos">`); $('input', sz).oninput = (e) => { v.size = +e.target.value; const w = $('.grid', q.el); if (w) w.style.setProperty('--s', v.size + 'px'); }; $('input', sz).onchange = () => call('x:view', q.dir, v, false).catch(() => {});
    menuAt(b, [s('name', 'Por nombre'), s('date', 'Por fecha'), s('size', 'Por tamaño'), s('kind', 'Por tipo'), ['Al revés', '', () => setView({ desc: !v.desc }), { sel: v.desc }], '-', g('none', 'Sin grupos'), g('kind', 'Agrupar por tipo'), g('date', 'Agrupar por fecha'), g('letter', 'Agrupar por letra'), '-', v.view === 'grid' ? sz : null, ['Archivos ocultos', '', () => prefs({ hidden: !P().hidden }), { sel: P().hidden, kbd: 'Ctrl+H' }], ['Extensiones', '', () => prefs({ ext: !P().ext }), { sel: P().ext }], ['Barra lateral', '', () => prefs({ sidebar: !P().sidebar }), { sel: P().sidebar, kbd: 'Ctrl+B' }], '-', ['Usar esta vista en todas las carpetas', 'check', () => { setView({}, true); toast('Todas las carpetas usarán esta vista'); }]]);
  }
  function itemMenu() {
    const its = selected(), one = its.length === 1 ? its[0] : null, l = its.map((i) => i.path), q = pane(); if (!its.length) return [];
    const imgs = its.filter((i) => /^(png|jpe?g|bmp|webp)$/.test(extOf(i.name)));
    return [['Abrir', 'external', openSel, { kbd: 'Enter' }], one && one.dir ? ['Abrir en otra pestaña', 'plus', () => addTab(one.path)] : null, one && !one.dir ? ['Abrir con…', 'icons', () => call('x:with', one.path).catch(fail)] : null, one ? ['Vista rápida', 'eye', () => quick(), { kbd: 'Espacio' }] : null, q.found || !isReal(q.dir) ? ['Ir a su carpeta', 'folder', () => go(dirOf(l[0]), { select: l[0] })] : null, '-',
      ['Cortar', 'cut', () => copy(true), { kbd: 'Ctrl+X' }], ['Copiar', 'copy', () => copy(false), { kbd: 'Ctrl+C' }], ['Duplicar', 'copy', () => transfer(l, dirOf(l[0]), false), { kbd: 'Ctrl+D' }], tab.panes[1] && isReal(tab.panes[1 - tab.active].dir) ? ['Mover al otro panel', 'chevron', () => transfer(l, tab.panes[1 - tab.active].dir, true)] : null, ['A la repisa', 'shelf', () => shelf('add', l), { kbd: 'Ctrl+R' }], '-',
      [one ? 'Renombrar' : 'Renombrar varios…', 'edit', () => (one ? renameUI(one) : batch()), { kbd: 'F2' }], ['Etiqueta…', 'tag', () => menu(innerWidth / 2 - 110, innerHeight / 2 - 160, labelItems())], one && one.dir ? (X.favorites.includes(one.path) ? ['Quitar de favoritos', 'heart', () => fav(one.path, false)] : ['Agregar a favoritos', 'heart', () => fav(one.path, true)]) : null, its.every((i) => i.dir) ? ['Pintarla también en Windows…', 'brush', () => paintUI(l)] : null, '-',
      ['Comprimir en ZIP', 'zip', () => busy('Comprimiendo…', call('x:zip', l).then((r) => load(q, { select: r.path })))], one && /^(zip|tar|gz|tgz|7z|rar)$/.test(extOf(one.name)) ? ['Extraer aquí', 'external', () => busy('Extrayendo…', call('x:unzip', one.path).then((r) => load(q, { select: r.path })))] : null, imgs.length ? ['Convertir o achicar imagen…', 'image', () => imageUI(imgs)] : null, one && imgs.length ? ['Poner de fondo de pantalla', 'desktop', () => call('x:wallpaper', one.path).then(() => toast('Listo, ya es tu fondo'), fail)] : null, one && one.dir ? ['Qué ocupa espacio', 'disk', () => spaceUI(one.path)] : null, one && one.dir ? ['Buscar archivos repetidos', 'copy', () => dupUI(one.path)] : null, '-',
      ['Copiar la ruta', 'copy', () => call('x:copyText', l.join('\r\n')).then(() => toast('Ruta copiada')), { kbd: 'Ctrl+Mayús+C' }], one && one.dir ? ['Abrir una terminal aquí', 'term', () => call('x:terminal', one.path).catch(fail)] : null, one ? ['Ver en el Explorador de Windows', 'desktop', () => call('x:windows', one.path)] : null, one ? ['Propiedades', 'gear', () => call('x:props', one.path).catch(fail), { kbd: 'Alt+Enter' }] : null, '-', ['Mandar a la papelera', 'trash', trash, { kbd: 'Supr' }]];
  }
  const folderMenu = () => { const q = pane(), r = isReal(q.dir); return [r ? ['Carpeta nueva', 'folder', () => createUI(true), { kbd: 'Ctrl+Mayús+N' }] : null, r ? ['Archivo de texto nuevo', 'file', () => createUI(false)] : null, r ? ['Pegar', 'paste', paste, { kbd: 'Ctrl+V' }] : null, ['Deshacer', 'undo', undo, { kbd: 'Ctrl+Z' }], '-', ['Elegir todo', 'check', all, { kbd: 'Ctrl+A' }], ['Actualizar', 'repeat', () => reload(), { kbd: 'F5' }], '-', r ? ['Qué ocupa espacio', 'disk', () => spaceUI(q.dir)] : null, r ? ['Buscar archivos repetidos', 'copy', () => dupUI(q.dir)] : null, r ? [X.favorites.includes(q.dir) ? 'Quitar de favoritos' : 'Agregar a favoritos', 'heart', () => fav(q.dir, !X.favorites.includes(q.dir))] : null, r ? ['Abrir una terminal aquí', 'term', () => call('x:terminal', q.dir).catch(fail)] : null, r ? ['Copiar la ruta', 'copy', () => call('x:copyText', q.dir).then(() => toast('Ruta copiada'))] : null, r ? ['Ver en el Explorador de Windows', 'desktop', () => call('x:windows', q.dir)] : null]; };
  const all = () => { const q = pane(); setSel(q, (q.list || []).map((i) => i.path), q.cur); };
  async function busy(t, p) { toast(t); try { await p; toast('Listo', { action: 'Deshacer', run: undo }); } catch (e) { fail(e); } }
  async function deep(q) { if (!isReal(q.dir) || !q.filter.trim()) return; const t = q.filter; $('.hd .n', q.el).textContent = 'Buscando en las subcarpetas…'; const r = await call('x:search', q.dir, t); if (!r || q.filter !== t) return; q.found = r; drawBody(q); drawSel(); }

  // ---------------------------------------------------------------- dialogs
  function batch() {
    const its = selected(); if (!its.length) return; const q = pane();
    const d = dialog(`Renombrar ${count(its.length, 'elemento', 'elementos')}`, `<div class="g2"><label class="fld">Buscar<input data-k="find"></label><label class="fld">Cambiar por<input data-k="replace"></label><label class="fld">Agregar antes<input data-k="prefix"></label><label class="fld">Agregar después<input data-k="suffix"></label><label class="fld">Nombre nuevo para todos<input data-k="base" placeholder="Vacío: conserva cada nombre"></label><label class="fld">Letras<select data-k="kase"><option value="">Como están</option><option value="lower">minúsculas</option><option value="upper">MAYÚSCULAS</option><option value="title">Cada Palabra</option></select></label></div><label class="fld" style="display:flex;align-items:center;margin-bottom:12px"><input type="checkbox" data-k="number" style="height:auto"> Numerar del 1 en adelante</label><div class="prevs"></div>`, [['Cancelar', ''], ['Renombrar', 'p', async (b) => { b.disabled = true; try { const n = await call('x:renameMany', its.map((i) => i.path), opts()); d.close(); await load(q); undoable(`${count(n, 'nombre cambiado', 'nombres cambiados')}`); } catch (e) { d.msg(clean(e)); b.disabled = false; } }]]);
    const opts = () => Object.fromEntries($$('[data-k]', d.el).map((i) => [i.dataset.k, i.type === 'checkbox' ? i.checked : i.value]));
    // the same rules as explorer.js batchNames, drawn as you type
    const show = () => { const o = opts(); let n = 1; const w = String(its.length).length; $('.prevs', d.el).innerHTML = its.slice(0, 60).map((it) => { const x = it.dir ? '' : extOf(it.name), e = x ? it.name.slice(-x.length - 1) : ''; let b = o.base || (e ? it.name.slice(0, -e.length) : it.name); if (o.find) b = b.split(o.find).join(o.replace); if (o.kase === 'upper') b = b.toUpperCase(); else if (o.kase === 'lower') b = b.toLowerCase(); else if (o.kase === 'title') b = b.toLowerCase().replace(/(^|[\s_\-(])(\p{L})/gu, (_, a, c) => a + c.toUpperCase()); b = o.prefix + b + o.suffix; if (o.number || o.base) b = `${b} ${String(n++).padStart(w, '0')}`; return `<div><span class="was">${esc(it.name)}</span>${I('chevron')}<span>${esc(b.trim() + e)}</span></div>`; }).join(''); };
    d.el.addEventListener('input', show); show();
  }
  function imageUI(imgs) {
    const d = dialog(imgs.length > 1 ? `Convertir ${imgs.length} imágenes` : 'Convertir o achicar imagen', '<div class="g2"><label class="fld">Formato<select data-k="format"><option value="jpg">JPG</option><option value="png">PNG</option></select></label><label class="fld">Ancho máximo<select data-k="width"><option value="0">El mismo</option><option value="3840">3840 px</option><option value="1920" selected>1920 px</option><option value="1280">1280 px</option><option value="640">640 px</option></select></label></div><p style="color:var(--muted);margin:0">Se guarda una copia junto a la original, que no se toca.</p>', [['Cancelar', ''], ['Guardar copia', 'p', async (b) => { b.disabled = true; const o = { format: $('[data-k=format]', d.el).value, width: +$('[data-k=width]', d.el).value }; try { let out = ''; for (const i of imgs) out = await call('x:image', i.path, o); d.close(); await load(pane(), { select: out }); toast(imgs.length > 1 ? 'Copias guardadas' : 'Copia guardada'); } catch (e) { d.msg(clean(e)); b.disabled = false; } }]]);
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
  let ql = null;
  async function quick() {
    const it = selected()[0] || (pane().list || [])[0]; if (!it) return; if (!pane().sel.size) setSel(pane(), [it.path]);
    if (!ql) { ql = el('div', 'veil'); ql.innerHTML = '<div class="ql"><div class="v"></div><div class="cap"></div></div>'; ql.onclick = (e) => { if (!e.target.closest('img,video,audio,iframe,pre')) closeQuick(); }; document.body.append(ql); }
    const v = $('.v', ql), pdf = it.kind === 'PDF'; $('.cap', ql).textContent = `${it.name}${it.dir ? '' : ' · ' + bytes(it.size)}`; let n;
    if (pdf) { n = el('iframe'); n.src = url(it.path) + '#toolbar=0'; } else if (it.kind === 'Audio') { n = el('audio'); n.src = url(it.path); n.controls = true; n.autoplay = true; } else if (isText(it) && extOf(it.name) !== 'svg') { const t = await call('x:text', it.path).catch(() => null); n = t == null ? picOf(it) : el('pre', '', esc(t)); } else { n = bigView(it); if (n.tagName === 'VIDEO') n.autoplay = true; }
    if (ql) v.replaceChildren(n);
  }
  const closeQuick = () => { if (ql) { ql.remove(); ql = null; } };

  // ---------------------------------------------------------------- mouse
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const wantMove = (e, files, dir) => (e.ctrlKey ? false : e.shiftKey ? true : files.every((p) => p.slice(0, 2).toLowerCase() === dir.slice(0, 2).toLowerCase()));
  async function dropOn(e, dir) { const files = [...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean); if (!files.length) return; if (dir === SHELF) return shelf('add', files); if (files.includes(dir) || !isReal(dir)) return; const mv = wantMove(e, files, dir); if (mv && files.every((p) => dirOf(p).toLowerCase() === dir.replace(/(.)\\$/, (m, a) => (a === ':' ? m : a)).toLowerCase())) return; await transfer(files, dir, mv); }
  function dropTarget(node, dir) { node.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; node.classList.add('over'); $$('.pane.drop').forEach((x) => x.classList.remove('drop')); }); node.addEventListener('dragleave', () => node.classList.remove('over')); node.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); node.classList.remove('over'); dropOn(e, dir()); }); }
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); });
  const panes = $('#panes'), paneAt = (t) => { const p = t.closest('.pane'); return p && p._q; }, itAt = (t) => t.closest('.it');
  const dirItem = (e, q) => { const it = e && [...(q.found || q.items), ...(q.home || [])].find((i) => i.path === e.dataset.p); return it && it.dir ? it : null; };
  panes.addEventListener('dragstart', (e) => { const it = itAt(e.target), q = paneAt(e.target); if (!it) return; e.preventDefault(); act(q); if (!q.sel.has(it.dataset.p)) setSel(q, [it.dataset.p]); api.drag([...q.sel]); });
  panes.addEventListener('dragover', (e) => { const q = paneAt(e.target); if (!q || !hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; const n = itAt(e.target), d = dirItem(n, q); $$('.it.over').forEach((x) => x !== n && x.classList.remove('over')); if (d) n.classList.add('over'); $$('.pane').forEach((x) => x.classList.toggle('drop', x === q.el && !d && isReal(q.dir))); q.el.dataset.drop = `Soltar en ${titleOf(q.dir)}`; });
  panes.addEventListener('dragleave', (e) => { if (!panes.contains(e.relatedTarget)) $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); });
  panes.addEventListener('drop', (e) => { const q = paneAt(e.target); if (!q) return; e.preventDefault(); const d = dirItem(itAt(e.target), q); $$('.drop, .over').forEach((x) => x.classList.remove('drop', 'over')); act(q); dropOn(e, d ? d.path : q.dir); });
  panes.addEventListener('pointerdown', (e) => {
    const q = paneAt(e.target); if (!q || e.target.closest('input')) return; act(q); if (e.button > 1) return;
    const n = itAt(e.target);
    if (n) { const p = n.dataset.p, l = q.list || []; if (q.view.view === 'columns' && n.parentNode._dir && n.parentNode._dir !== q.dir) return; if (e.shiftKey && q.anchor) { const a = l.findIndex((x) => x.path === q.anchor), b = l.findIndex((x) => x.path === p); if (a >= 0 && b >= 0) return setSel(q, l.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.path), p); } q.anchor = p; if (e.ctrlKey) { const s = new Set(q.sel); if (s.has(p)) s.delete(p); else s.add(p); setSel(q, [...s], p); } else if (!q.sel.has(p)) setSel(q, [p]); return; }
    const box = e.target.closest('.bodyv'); if (!box || e.button || e.offsetX > box.clientWidth || e.target.closest('button')) return;
    // a rectangle over empty space picks what it touches
    if (!e.ctrlKey && q.sel.size) setSel(q, []); if (!['grid', 'list'].includes(q.view.view) || !q.list || !q.list.length) return;
    const r0 = box.getBoundingClientRect(), x0 = e.clientX - r0.left, y0 = e.clientY - r0.top + box.scrollTop, m = el('div', 'marq'), keep = new Set(q.sel); let drawn = false;
    const mv = (ev) => { const x = ev.clientX - r0.left, y = Math.max(0, ev.clientY - r0.top) + box.scrollTop; if (!drawn && Math.hypot(x - x0, y - y0) < 5) return; if (!drawn) { box.append(m); drawn = true; } const L = Math.min(x, x0), T = Math.min(y, y0), W = Math.abs(x - x0), H = Math.abs(y - y0); Object.assign(m.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px' }); if (ev.clientY > r0.bottom - 24) box.scrollTop += 14; else if (ev.clientY < r0.top + 24) box.scrollTop -= 14; const hit = new Set(keep); $$('.it', box).forEach((i) => { const b = i.getBoundingClientRect(), t = b.top - r0.top + box.scrollTop, l = b.left - r0.left; if (l < L + W && l + b.width > L && t < T + H && t + b.height > T) hit.add(i.dataset.p); }); q.sel = hit; paintSel(q); };
    const upF = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upF); m.remove(); if (drawn) { q.cur = [...q.sel].pop() || ''; drawSel(); } }; addEventListener('pointermove', mv); addEventListener('pointerup', upF);
  });
  panes.addEventListener('click', (e) => { const n = itAt(e.target), q = paneAt(e.target); if (!n || e.target.closest('input')) return; if (q.view.view === 'columns' && q.dir !== HOME) { const dir = n.parentNode._dir, d = $('.go', n); if (e.ctrlKey || e.shiftKey) return; if (d) go(n.dataset.p, { pane: q }); else if (dir !== q.dir) go(dir, { pane: q, select: n.dataset.p }); return; } if (!e.ctrlKey && !e.shiftKey && q.sel.size > 1) setSel(q, [n.dataset.p]); });
  panes.addEventListener('dblclick', (e) => { const n = itAt(e.target), q = paneAt(e.target); if (!n || q.view.view === 'columns' && $('.go', n)) return; const it = [...(q.found || q.items), ...(q.home || [])].find((i) => i.path === n.dataset.p); if (it) openIt(it); });
  panes.addEventListener('auxclick', (e) => { const q = paneAt(e.target), d = e.button === 1 && dirItem(itAt(e.target), q); if (d) addTab(d.path); });
  panes.addEventListener('contextmenu', (e) => { const q = paneAt(e.target); if (!q || e.target.closest('input')) return; e.preventDefault(); act(q); const n = itAt(e.target); if (n && !q.sel.has(n.dataset.p)) setSel(q, [n.dataset.p]); if (!n && q.sel.size) setSel(q, []); menu(e.clientX, e.clientY, n ? itemMenu() : folderMenu()); });
  panes.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); const q = paneAt(e.target); if (!q || q.view.view !== 'grid') return; act(q); q.view.size = Math.max(64, Math.min(220, q.view.size - Math.sign(e.deltaY) * 12)); const w = $('.grid', q.el); if (w) w.style.setProperty('--s', q.view.size + 'px'); clearTimeout(q.zt); q.zt = setTimeout(() => isReal(q.dir) && call('x:view', q.dir, q.view, false), 400); }, { passive: false });

  // ---------------------------------------------------------------- keyboard
  let typed = '', typedT = null;
  addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return; const k = e.key, c = e.ctrlKey, s = e.shiftKey, a = e.altKey, q = pane(), l = k.length === 1 ? k.toLowerCase() : k; let done = true;
    if (k === 'Escape') { if (ql) closeQuick(); else if (busyMenu) closeMenu(); else if (q.filter || q.found) { q.filter = ''; q.found = null; drawPane(q); } else if (q.sel.size) setSel(q, []); else done = false; }
    else if (ql && k === ' ') closeQuick(); else if (busyMenu) return;
    else if (k === ' ' && !typed) quick(); else if (a && k === 'ArrowLeft') hist(-1); else if (a && k === 'ArrowRight') hist(1); else if (a && k === 'ArrowUp' || k === 'Backspace') up();
    else if (a && k === 'Enter') { if (selected()[0]) call('x:props', selected()[0].path).catch(fail); } else if (a && l === 'p') prefs({ preview: !P().preview });
    else if (k === 'Enter') { if (e.target.closest('#cmds, #side, #top, .bar, .hd, .veil, .home button')) return; if (q.sel.size) openSel(); } else if (k === 'ArrowDown') move(1, s, true); else if (k === 'ArrowUp') move(-1, s, true); else if (k === 'ArrowRight') { if (q.view.view === 'columns') { const d = selected()[0]; if (d && d.dir) go(d.path); } else move(1, s); } else if (k === 'ArrowLeft') { if (q.view.view === 'columns') up(); else move(-1, s); }
    else if (k === 'Home') move(-1e6, s); else if (k === 'End') move(1e6, s); else if (k === 'PageDown') move(12, s); else if (k === 'PageUp') move(-12, s);
    else if (k === 'F2') { const i = selected(); if (i.length === 1) renameUI(i[0]); else if (i.length) batch(); } else if (k === 'F5' || c && l === 'r' && !q.sel.size) reload(); else if (k === 'F6') toggleDual(); else if (k === 'Delete') trash();
    else if (k === 'Tab' && !c && tab.panes[1] && !e.target.closest('button')) act(tab.panes[1 - tab.active]);
    else if (c && k === 'Tab') { tab = tabs[(tabs.indexOf(tab) + (s ? tabs.length - 1 : 1)) % tabs.length]; render(); }
    else if (c && s && l === 'n') createUI(true); else if (c && s && l === 'c') { const i = selected(); call('x:copyText', i.length ? i.map((x) => x.path).join('\r\n') : q.dir).then(() => toast('Ruta copiada')); }
    else if (c && !a) { const m = { a: all, c: () => copy(false), x: () => copy(true), v: paste, z: undo, d: () => { const i = selected().map((x) => x.path); if (i.length) transfer(i, dirOf(i[0]), false); }, t: () => addTab(q.dir), w: () => closeTab(tab), n: () => call('x:win', 'new'), r: () => shelf('add', selected().map((x) => x.path)), h: () => prefs({ hidden: !P().hidden }), b: () => prefs({ sidebar: !P().sidebar }), l: () => editPath(q), f: () => { const f = $('.filter', q.el); if (f) f.focus(); }, 1: () => setView({ view: 'grid' }), 2: () => setView({ view: 'list' }), 3: () => setView({ view: 'columns' }), 4: () => setView({ view: 'gallery' }) }[l]; if (m) m(); else done = false; }
    else if (k.length === 1 && !c && !a) { typed += norm(k); clearTimeout(typedT); typedT = setTimeout(() => { typed = ''; }, 700); const li = q.list || [], i = li.find((x) => norm(x.name).startsWith(typed)); if (i) selectPath(q, i.path); } // type a name to jump to it
    else done = false;
    if (done) { e.preventDefault(); if (ql && /^Arrow/.test(k)) quick(); }
  });

  // ---------------------------------------------------------------- live
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };
  function theme(s) { const changed = S.accent && S.accent !== s.accent; S = s; const r = document.documentElement.style; r.setProperty('--accent', s.accent); r.setProperty('--a', hex(s.accent)); r.setProperty('--ink', window.SurfOS.ink(s.accent)); r.setProperty('--r', Math.round(5 + 13 * s.radius / 100) + 'px'); document.body.classList.toggle('light', s.theme === 'light' || (s.theme === 'auto' && !matchMedia('(prefers-color-scheme: dark)').matches)); document.body.classList.toggle('still', !!s.reduceMotion); document.body.style.zoom = (s.textScale || 100) / 100; if (changed && tab) { tab.panes.forEach(drawPane); drawSide(); } }
  api.on('settings', theme); api.on('x:nav', hist); api.on('x:max', (m) => { $('#wc [data-w=max]').innerHTML = m ? WI.restore : WI.max; }); api.on('x:goto', (g) => { const t = tabs.find((v) => v.panes[0].dir === g.path); if (t) { tab = t; render(); if (g.select) selectPath(pane(), g.select); else reload(); } else if (tabs.length === 1 && pane().dir === HOME) go(g.path, { select: g.select }); else { const n = addTab(g.path); if (g.select) load(n.panes[0], { select: g.select }); } });
  api.on('x:job', (j) => { const b = $('#jobs'); let e = b.querySelector(`[data-j="${j.id}"]`); if (j.end) { if (e) e.remove(); return; } if (!e) { if (j.total < 3e7) return; e = el('div', 'job', '<div class="r"><span></span><button>Cancelar</button></div><i></i>'); e.dataset.j = j.id; $('button', e).onclick = () => call('x:cancel', j.id); b.append(e); } const p = j.total ? j.done / j.total * 100 : 0; $('span', e).textContent = `${j.move ? 'Moviendo' : 'Copiando'} ${j.name || ''}`; e.title = `${bytes(j.done)} de ${bytes(j.total)}`; $('i', e).style.setProperty('--w', p.toFixed(1) + '%'); });
  const drives = () => call('x:drives').then((d) => { const s = JSON.stringify(d); if (s === JSON.stringify(DRIVES)) return; DRIVES = d; if (!tab) return; drawSide(); tab.panes.forEach((q) => { if (q.dir === HOME) drawPane(q); }); }).catch(() => {});
  // coming back to the window: another program may have changed the folder
  addEventListener('focus', () => { if (!tab || $('.ren, .veil, .menu')) return; drives(); tab.panes.forEach((q) => { if (isReal(q.dir) && !q.found && !document.activeElement.closest('input')) load(q); }); });
  const line = (d) => `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.200"><path d="${d}"/></svg>`, WI = { min: line('M1.500 6h9'), max: line('M1.500 1.500h9v9h-9z'), restore: line('M3.500 3.500v-2h7v7h-2M1.500 3.500h7v7h-7z'), close: line('M1.500 1.500l9 9M10.500 1.500l-9 9') };
  $$('#wc button').forEach((b) => { b.innerHTML = WI[b.dataset.w]; b.onclick = () => call('x:win', b.dataset.w); }); $('#newtab').innerHTML = I('plus'); $('#newtab').onclick = () => addTab(HOME);
  $('#top').addEventListener('auxclick', (e) => e.preventDefault());

  (async () => {
    const r = await call('x:init'); X = { ...X, ...r.state }; PLACES = r.places; theme(r.settings); chrome(); const u = new URLSearchParams(location.search), p = u.get('path');
    if (p) { const t = addTab(p); if (u.get('select')) await load(t.panes[0], { select: u.get('select') }); } else { X.tabs.forEach((d) => addTab(d, false)); if (tabs.length) { tab = tabs[0]; render(); } else addTab(HOME); }
    await drives(); window.__ready = true;
  })().catch(fail);
  window.__files = { pane: () => pane(), go, call, quick, batch, spaceUI, dupUI, prefs, setView, setSel, itemMenu: () => itemMenu().filter(Array.isArray).map((x) => x[0]), folderPng, COLOR, transfer, undo, addTab, tabs: () => tabs, deep };
})();
