/* SurfBar renderer: the dock, its widgets and panels. */
(() => {
  'use strict';
  const api = window.surf;
  const C = window.SurfCore;
  const I = window.ICON;

  window.addEventListener('error', (e) => api.reportError && api.reportError(`${e.message} @${e.filename}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => api.reportError && api.reportError(`promise: ${e.reason && (e.reason.message || e.reason)}`));

  // ------------------------------------------------------------------ utils
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };
  const hash = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
  const fmtBytes = (b) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`; };
  const fmtRate = (b) => `${fmtBytes(b)}/s`;
  const fmtDur = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h ? `${h}h ${m}m` : `${m}m`; };
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const WD = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const cleanErr = (err) => String((err && err.message) || err || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // ------------------------------------------------------------------ state
  let S = null;            // settings
  let D = { events: [], notes: '' };
  let P = {};              // platform info
  let T = { windows: [], volume: null, muted: false, cpu: 0, mem: 0, rx: 0, tx: 0, history: { cpu: [], mem: [], rx: [], tx: [] }, screen: { total: 0, hours: [] } };
  let M = null;            // media
  let L = null;            // Liquid player state
  let TOG = {};            // toggle states
  let APPS = [];
  let WX = null;
  let holdBlur = 0;
  const iconCache = new Map();

  const dock = $('#dock');
  const layer = $('#layer');
  const toasts = $('#toasts');

  let sleeping = false, areaFrame = 0;
  const visualTimers = new Set();
  function visualTimer(fn, ms) {
    const rec = { fn, ms, id: sleeping ? 0 : setInterval(fn, ms) };
    visualTimers.add(rec);
    return () => { clearInterval(rec.id); visualTimers.delete(rec); };
  }
  function put(node, value, html = false) {
    if (html) { if (node._markup !== value) node.innerHTML = node._markup = value; }
    else if (node.textContent !== String(value)) node.textContent = value;
  }
  function reportAreas() {
    if (!api.mouseAreas || areaFrame) return;
    areaFrame = requestAnimationFrame(() => {
      areaFrame = 0;
      const rects = $$('#dock,.panel:not(.warm),.toast,.wprev').map(node => {
        const r = node.getBoundingClientRect(), pad = node === dock ? 24 : 8;
        return { left: r.left - pad, right: r.right + pad, top: r.top - pad, bottom: r.bottom + pad };
      });
      if (S?.autoHideDock) {
        const r = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
        if (S.position === 'top') r.bottom = 7; else if (S.position === 'left') r.right = 7;
        else if (S.position === 'right') r.left = innerWidth - 7; else r.top = innerHeight - 7;
        rects.push(r);
      }
      api.mouseAreas(rects);
    });
  }
  const areaSize = new ResizeObserver(reportAreas);
  areaSize.observe(dock);
  const overlays = new MutationObserver(changes => {
    for (const change of changes) {
      for (const n of change.addedNodes) if (n.nodeType === 1) areaSize.observe(n);
      for (const n of change.removedNodes) if (n.nodeType === 1) areaSize.unobserve(n);
    }
    reportAreas();
  });
  for (const node of [layer, toasts, document.body]) overlays.observe(node, { childList: true });
  window.addEventListener('resize', reportAreas);
  dock.addEventListener('transitionend', e => { if (e.target === dock) reportAreas(); });
  function syncView() {
    const asleep = document.hidden || (!current && (dock.classList.contains('tucked') || (T.covered && S?.autoHideDock && !dock.matches(':hover'))));
    api.tickView?.({ asleep, history: current?.name === 'system' });
    if (!!asleep === sleeping) return;
    sleeping = !!asleep;
    document.body.classList.toggle('idle-view', sleeping);
    for (const t of visualTimers) { clearInterval(t.id); if (!sleeping) { t.id = setInterval(t.fn, t.ms); t.fn(); } }
    if (!sleeping) {
      for (const k of ['volume','system','screentime','network','disk','apps','media','toggles','uptime','date','worldclock','calendar','pomodoro','stopwatch','clock']) segs[k]?.update?.();
      reportAreas();
    }
  }
  document.addEventListener('visibilitychange', syncView);
  dock.addEventListener('mouseenter', () => { if (sleeping) syncView(); });
  const jobs = new Map();
  function syncJobs() {
    const has = (...names) => names.some(k => segs[k]);
    const job = (fn, ms, on) => {
      if (!on) { clearInterval(jobs.get(fn)); jobs.delete(fn); }
      else if (!jobs.has(fn)) jobs.set(fn, setInterval(() => { if (!sleeping || fn === remind) fn(); }, ms));
    };
    job(refreshOutName, 30000, has('volume'));
    job(refreshToggles, 15000, has('toggles'));
    job(loadNet, 30000, has('ip','ping'));
    job(loadFx, 1800000, has('fx','crypto'));
    job(loadAir, 1800000, has('air','uv'));
    job(loadClean, 1800000, has('cleaner'));
    job(loadWeather, 900000, has('weather','sun','wind') || current?.name === 'weather');
    job(remind, 60000, S.remindBreaks || S.remindWater || has('breaks'));
  }

  // ------------------------------------------------------------------ click-through
  let ignoring = true, dragLock = false;
  function setIgnore(v) { if (v === ignoring) return; ignoring = v; api.ignoreMouse(v); }
  document.addEventListener('mousemove', (e) => {
    if (dragLock) return;
    setIgnore(!e.target.closest('#dock, .panel, .toast, .wprev'));
  });
  document.addEventListener('mouseleave', () => { if (!dragLock && !current) setIgnore(true); });
  // while clicks go through, the main process says where the pointer is; everything else keeps listening to mousemove
  api.onMouseAt((p) => {
    if (!ignoring) return;
    if (!p) { document.dispatchEvent(new MouseEvent('mouseleave')); return; }
    (document.elementFromPoint(p.x, p.y) || document.documentElement).dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: p.x, clientY: p.y }));
  });

  // ------------------------------------------------------------------ toasts
  function toast(text, opts = {}) {
    // the same notice twice in a row (two windows reported it) shows once
    for (const old of toasts.querySelectorAll('.toast:not(.mchip):not(.out)')) if (old.dataset.text === String(text)) return;
    const t = el('div', 'toast' + (opts.error ? ' err' : ''), `${I(opts.error ? 'x' : (opts.icon || 'check'))}<span>${esc(text)}</span>`);
    t.dataset.text = String(text);
    if (opts.onClick) { t.style.cursor = 'pointer'; t.onclick = () => { t.remove(); opts.onClick(); }; }
    for (const [label, fn] of opts.actions || []) { const b = el('button', 'btn sm', label); b.onclick = () => { t.remove(); fn(); }; t.append(b); }
    toasts.append(t);
    while (toasts.querySelectorAll('.toast:not(.mchip)').length > 3) toasts.querySelector('.toast:not(.mchip)').remove();
    const leave = () => { if (t.matches(':hover, :focus-within')) return setTimeout(leave, 1200); t.classList.add('out'); setTimeout(() => t.remove(), 300); };
    setTimeout(leave, opts.ms || 2600);
  }

  // ------------------------------------------------------------------ icons for apps/files
  function appKey(a) { return { name: a.name, appId: a.appId || '', lnk: a.lnk || '', target: a.target || '', path: a.path || '' }; }
  function getIcon(a) {
    const k = JSON.stringify(appKey(a));
    if (!iconCache.has(k)) iconCache.set(k, api.apps.icon(appKey(a)).catch(() => null));
    if (iconCache.size > 192) iconCache.delete(iconCache.keys().next().value);
    return iconCache.get(k);
  }
  function iconInto(container, a) {
    const ph = el('div', 'ph', esc((a.name || '?').trim().charAt(0).toUpperCase()));
    ph.style.setProperty('--h', hash(a.name) % 360);
    container.append(ph);
    getIcon(a).then((src) => {
      if (!src) return;
      const img = new Image(); img.alt = ''; img.draggable = false;
      img.onload = () => { ph.replaceWith(img); };
      img.src = src;
    });
  }

  // ------------------------------------------------------------------ settings -> CSS
  let lastPins = '', lastStructure = '';
  let lastPlace = '';
  const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
  darkMQ.addEventListener('change', () => { if (S && S.theme === 'auto') applySettings(S); });
  const isDark = (s) => (s.theme === 'auto' ? darkMQ.matches : s.theme !== 'light');
  const still = () => document.hidden || !S || S.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // something that was swapped (a tab, a list) comes in from where it was asked; a new swap replaces the one still running
  function swap(node, x = 0, y = 6) {
    node.getAnimations().forEach((a) => a.cancel());
    if (!still()) node.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.22,.8,.2,1)' });
  }
  function applySettings(next) {
    const flip = S && document.body.classList.contains('theme-light') === isDark(next);
    S = next;
    if (flip && document.startViewTransition && !still()) document.startViewTransition(paintSettings).ready.catch(() => {}); else paintSettings();
  }
  function paintSettings() {
    document.body.classList.toggle('light-perf', S.perfMode === 'light');
    const bar = Math.round(30 + 34 * S.dockSize / 100);
    const root = document.documentElement.style;
    root.setProperty('--accent', S.accent);
    root.setProperty('--accent-rgb', hexRgb(S.accent));
    root.setProperty('--bar', bar + 'px');
    root.setProperty('--icon', bar - 16 + 'px');
    root.setProperty('--r', Math.round(6 + (bar / 2 - 6) * S.radius / 100) + 'px');
    root.setProperty('--pr', Math.round(8 + 14 * S.radius / 100) + 'px');
    root.setProperty('--op', String(S.opacity / 100)); root.setProperty('--op0', String(S.opacity / 100));
    root.setProperty('--shine', String((S.glassShine ?? 30) / 100));
    for (const k of ['glass', 'tint', 'dark']) document.body.classList.toggle('icons-' + k, S.iconStyle === k);
    root.setProperty('--gap', Math.round(bar * 0.1) + 'px');
    const dark = isDark(S);
    document.body.classList.toggle('theme-light', !dark);
    // colors from the wallpaper: dock and panels take a dark tint of its main hue (dark theme only)
    const pal = dark && S.wallColors && S.wallPalette;
    if (pal) { root.setProperty('--surface', pal.surface.join(', ')); root.setProperty('--panel', pal.panel.join(', ')); }
    else { root.removeProperty('--surface'); root.removeProperty('--panel'); }
    document.body.classList.toggle('tinted', !!pal);
    document.body.classList.toggle('reduce-motion', !!S.reduceMotion);
    document.body.classList.toggle('docked', S.dockStyle === 'docked');
    document.body.classList.toggle('compact', !!S.compact);
    document.body.classList.toggle('contrast', !!S.highContrast || matchMedia('(forced-colors: active), (prefers-contrast: more)').matches);
    root.setProperty('--ts', String((S.textScale || 100) / 100));
    document.body.classList.toggle('autohide', !!S.autoHideDock);
    document.body.classList.toggle('pos-top', S.position === 'top');
    document.body.classList.toggle('pos-left', S.position === 'left');
    document.body.classList.toggle('pos-right', S.position === 'right');
    document.body.classList.toggle('vert', S.position === 'left' || S.position === 'right');
    // the bar moved to another side: measure it again there and bring the open panel along
    const place = [S.position, S.dockStyle, S.dockSize].join();
    if (place !== lastPlace) { const again = () => { fitDock(true); positionPanel(); }; if (lastPlace) { requestAnimationFrame(again); setTimeout(again, 700); } lastPlace = place; } // and once more when its animation ends
    const structure = JSON.stringify([S.widgets, S.dockToggles, S.showRunning]), pins = JSON.stringify(S.pinned);
    if (structure !== lastStructure) { lastStructure = structure; buildDock(); }
    else { if (pins !== lastPins && segs.apps) segs.apps.rerender(); for (const s of Object.values(segs)) s.update && s.update(); requestAnimationFrame(fitDock); }
    lastPins = pins;
    if (typeof paintGlass === 'function') requestAnimationFrame(() => paintGlass());
    syncJobs(); reportAreas(); syncView();
    if (current && current.onSettings) current.onSettings();
  }
  // one change arrives three times (ours, the answer and the notice to every window): only what is new is painted
  const newSettings = (s) => { if (JSON.stringify(s) !== JSON.stringify(S)) applySettings(s); };
  async function setSettings(patch) {
    applySettings({ ...S, ...patch }); // optimistic
    try { newSettings(await api.setSettings(patch)); } catch (e) { toast('No se pudo guardar el ajuste', { error: true }); }
  }

  // ------------------------------------------------------------------ dock
  const segs = {};
  function buildDock() {
    for (const k of Object.keys(segs)) { segs[k].destroy && segs[k].destroy(); delete segs[k]; }
    dock.innerHTML = '<i class="plate"></i>'; // the bar's background: it can stretch without moving what is on it
    for (const w of S.widgets) {
      const impl = WIDGET_IMPL[w];
      if (!impl) continue;
      const seg = impl();
      seg.el.dataset.w = w;
      seg.el.classList.add('seg', w, 'pop');
      dock.append(seg.el);
      segs[w] = seg;
      seg.update && seg.update();
    }
    requestAnimationFrame(fitDock);
    if (!S.widgets.length) {
      const e = el('button', 'seg click', `${I('plus')}<span class="lbl">Agregar widgets</span>`);
      e.onclick = () => openPanel('settings', e, { tab: 'widgets' });
      dock.append(e);
    }
  }
  // Shrink the whole dock if it doesn't fit the screen (small laptops, many widgets).
  function fitDock(force) {
    if (force !== true && dock.matches(':hover')) return;
    dock.style.setProperty('--fit', '1');
    const parts = $$(':scope > .seg', dock);
    const docked = document.body.classList.contains('docked');
    if (document.body.classList.contains('vert')) {
      const availH = window.innerHeight - (docked ? 0 : 16);
      const hgt = docked ? parts.reduce((n, c) => n + c.offsetHeight, 0) + (parts.length - 1) * parseFloat(getComputedStyle(dock).gap || 0) + 12 : dock.offsetHeight;
      dock.style.setProperty('--fit', String(hgt > availH ? Math.max(0.25, availH / hgt) : 1));
      return;
    }
    const avail = window.innerWidth - (docked ? 0 : 16);
    // docked bars span the screen, so measure their contents instead of the bar itself
    const w = docked ? parts.reduce((n, c) => n + c.offsetWidth, 0) + (parts.length - 1) * parseFloat(getComputedStyle(dock).gap || 0) + 12 : dock.offsetWidth;
    dock.style.setProperty('--fit', String(w > avail ? Math.max(0.25, avail / w) : 1));
  }
  window.addEventListener('resize', () => requestAnimationFrame(fitDock));
  dock.addEventListener('mouseleave', () => setTimeout(fitDock, 400));

  dock.addEventListener('contextmenu', async (e) => {
    if (e.target.closest('.app')) return;
    e.preventDefault();
    const seg = e.target.closest('.seg');
    const w = seg && seg.dataset.w;
    if (w && C.WIDGETS[w] && api.menuWidget) {
      const i = S.widgets.indexOf(w);
      const r = await api.menuWidget({ label: C.WIDGETS[w].label, first: i === 0, last: i === S.widgets.length - 1 });
      const list = S.widgets.slice();
      if (r === 'remove') { setSettings({ widgets: list.filter((x) => x !== w) }); toast(`${C.WIDGETS[w].label} quitado · Ajustes → Widgets para volver a agregarlo`, { icon: 'widget' }); }
      if (r === 'left' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; setSettings({ widgets: list }); }
      if (r === 'right' && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; setSettings({ widgets: list }); }
      if (r === 'widgets') openPanel('settings', null, { tab: 'widgets', force: true });
      if (r === 'settings') openPanel('settings', null, { tab: 'home', force: true });
      return;
    }
    const r = await api.menuDock();
    if (r === 'settings') openPanel('settings', null, { tab: 'home' });
    if (r === 'widgets') openPanel('settings', null, { tab: 'widgets' });
    if (r === 'pick') pickAndPin();
  });

  // ---------- search pill
  let doneTimer = null;
  function showDone(text) {
    if (!segs.search) { toast(text); return; }
    const t = $('.txt', segs.search.el);
    t.innerHTML = `<span class="ok">${I('check')}${esc(text)}</span>`;
    clearTimeout(doneTimer);
    doneTimer = setTimeout(() => segs.search && segs.search.update(), 4000);
    if (!current) toast(text);
  }
  const W_search = () => {
    const e = el('button', 'click', `${I('search')}<span class="txt"></span><span class="kbd"></span>`);
    e.onclick = () => openPanel('search', e);
    return { el: e, update() { $('.txt', e).textContent = 'Busca o dile algo al dock'; $('.kbd', e).textContent = (P.hotkey || S.hotkey || '').replace('Control', 'Ctrl').replace('Space', 'Espacio').replace(/\+/g, ' '); } };
  };

  // ---------- quick toggles
  const TOGGLE_DEFS = [
    { id: 'wifi', icon: 'wifi', label: 'Wi-Fi', sub: 'Radio inalámbrica' },
    { id: 'bluetooth', icon: 'bluetooth', label: 'Bluetooth', sub: 'Radio Bluetooth' },
    { id: 'hotspot', icon: 'hotspot', label: 'Zona con cobertura', sub: 'Abre la configuración', ext: true },
    { id: 'airplane', icon: 'airplane', label: 'Modo avión', sub: 'Apaga todas las radios' },
    { id: 'mic', icon: 'mic', label: 'Micrófono', sub: 'Micrófono predeterminado' },
    { id: 'mute', icon: 'mute', label: 'Silencio', sub: 'Altavoces en silencio' },
    { id: 'awake', icon: 'coffee', label: 'Mantener despierto', sub: 'La pantalla no se apaga' },
    { id: 'desktopIcons', icon: 'icons', label: 'Iconos del escritorio', sub: 'Mostrar u ocultar' },
    { id: 'darkMode', icon: 'contrast', label: 'Modo oscuro de Windows', sub: 'Apps y sistema' },
    { id: 'nightLight', icon: 'night', label: 'Luz nocturna', sub: 'Abre la configuración', ext: true },
    { id: 'dnd', icon: 'moon', label: 'No molestar', sub: 'Abre la configuración', ext: true },
    { id: 'project', icon: 'desktop', label: 'Proyectar', sub: 'Duplicar o extender pantalla (Win+P)', ext: true },
    { id: 'cast', icon: 'desktop', label: 'Transmitir', sub: 'A una pantalla inalámbrica (Win+K)', ext: true },
    { id: 'batterySaver', icon: 'battery', label: 'Ahorro de energía', sub: 'Abre la configuración', ext: true },
    { id: 'accessibility', icon: 'contrast', label: 'Accesibilidad', sub: 'Lupa, narrador, subtítulos…', ext: true },
    { id: 'vpn', icon: 'lock', label: 'VPN', sub: 'Abre la configuración', ext: true },
  ];
  const tdef = (id) => TOGGLE_DEFS.find((t) => t.id === id);
  async function refreshToggles() {
    const was = JSON.stringify(TOG);
    try { TOG = { ...TOG, ...(await api.sys.toggles()) }; } catch { /* keep last */ }
    if (T.muted !== undefined) TOG.mute = !!T.muted;
    if (was === JSON.stringify(TOG)) return;
    segs.toggles && segs.toggles.update();
    if (current && current.name === 'toggles') current.refresh();
  }
  async function setToggle(id, value) {
    const def = tdef(id);
    if (def && def.ext) { await api.sys.toggle(id, true); if (!/Win\+/.test(def.sub)) toast(`${def.label}: abierto en Configuración`, { icon: 'external' }); return; }
    const prev = TOG[id];
    TOG[id] = value;
    segs.toggles && segs.toggles.update();
    if (current && current.name === 'toggles') current.refresh();
    try {
      await api.sys.toggle(id, value);
      if (id === 'mute') T.muted = value;
      setTimeout(refreshToggles, 900);
      return true;
    } catch (e) {
      TOG[id] = prev;
      segs.toggles && segs.toggles.update();
      if (current && current.name === 'toggles') current.refresh();
      toast(`${def ? def.label : id}: ${e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') || 'no disponible'}`, { error: true });
      return false;
    }
  }
  const W_toggles = () => {
    const e = el('div', '');
    const draw = () => {
      e.innerHTML = '';
      for (const id of S.dockToggles) {
        const d = tdef(id); if (!d) continue;
        const b = el('button', 'tg' + (TOG[id] ? ' on' : ''), I(d.icon));
        b.title = d.label;
        b.onclick = () => setToggle(id, !TOG[id]);
        e.append(b);
      }
      const more = el('button', 'tg more', I('chevron'));
      more.title = 'Interruptores rápidos';
      more.onclick = () => openPanel('toggles', e);
      e.append(more);
    };
    draw();
    return { el: e, update() { $$('.tg', e).forEach((b, i) => { const id = S.dockToggles[i]; if (id) b.classList.toggle('on', !!TOG[id]); }); } };
  };

  // ---------- volume
  let OUT_NAME = '';
  async function refreshOutName() {
    if (!api.audio) return;
    try { const d = await api.audio.devices(); const def = d.out.find((x) => x.isDefault); OUT_NAME = def ? shortDev(def.name, def.adapter) : ''; } catch { /* keep */ }
    segs.volume && segs.volume.update();
  }
  // "Speakers" alone says little: use the adapter name when the device name is generic
  function shortDev(name, adapter) {
    const generic = /^(altavoces|speakers|auriculares|headphones|aud[ií]fonos?|micr[oó]fono|microphone|headset|digital audio|salida digital)$/i;
    return (generic.test(String(name).trim()) && adapter ? adapter.replace(/\s*\(R\)/gi, '') : String(name)).slice(0, 28);
  }
  setTimeout(() => { if (segs.volume && !sleeping) refreshOutName(); }, 1500);
  const W_volume = () => {
    const e = el('div', '', `<div class="row"><button class="vi" aria-label="Silenciar o activar sonido"></button><button class="name" aria-label="Abrir Sonido">Altavoces</button><span class="pct tabnum"></span></div><div class="bar"><i></i></div>`);
    let dragging = false, lastSend = 0, pending = null;
    const setFromX = (x) => {
      const r = $('.bar', e).getBoundingClientRect();
      const v = Math.round(clamp((x - r.left) / r.width, 0, 1) * 100);
      T.volume = v; T.muted = false; upd();
      const now = Date.now();
      pending = v;
      if (now - lastSend > 60) { lastSend = now; api.sys.volume(v); pending = null; }
    };
    e.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('.vi')) return;
      dragging = true; dragLock = true; e.classList.add('drag'); e.setPointerCapture(ev.pointerId); setFromX(ev.clientX);
    });
    e.addEventListener('pointermove', (ev) => { if (dragging) setFromX(ev.clientX); });
    const end = () => { if (!dragging) return; dragging = false; dragLock = false; e.classList.remove('drag'); if (pending != null) { api.sys.volume(pending); pending = null; } };
    e.addEventListener('pointerup', end); e.addEventListener('pointercancel', end);
    e.addEventListener('wheel', (ev) => { ev.preventDefault(); const v = clamp((T.volume ?? 50) + (ev.deltaY < 0 ? 2 : -2), 0, 100); T.volume = v; T.muted = false; upd(); api.sys.volume(v); }, { passive: false });
    $('.vi', e).addEventListener('click', () => { const m = !T.muted; T.muted = m; TOG.mute = m; upd(); api.sys.mute(m); });
    $('.name', e).addEventListener('pointerdown', (ev) => ev.stopPropagation());
    $('.name', e).addEventListener('click', (ev) => { ev.stopPropagation(); openPanel('sound', e); });
    $('.name', e).title = 'Salida de audio y mezclador';
    e.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); openPanel('sound', e); });
    function upd() {
      const v = T.volume;
      put($('.vi', e), I(T.muted || v === 0 ? 'mute' : 'vol'), true);
      put($('.pct', e), v == null ? '—' : `${v}%`);
      put($('.name', e), OUT_NAME || 'Altavoces');
      $('.bar i', e).style.width = `${v ?? 0}%`;
      e.classList.toggle('muted', !!T.muted);
    }
    return { el: e, update() { if (!dragging) upd(); } };
  };

  // ---------- start button
  const W_start = () => {
    const e = el('button', 'click', I('start'));
    e.title = 'Inicio (clic derecho: Inicio de Windows)';
    e.onclick = () => openPanel('start', e);
    e.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); api.sys.command('start'); };
    return { el: e };
  };

  // ---------- apps with magnification
  const exeOf = (a) => {
    const t = (a.target || '').toLowerCase();
    if (t.endsWith('.exe')) return t.split(/[\\/]/).pop();
    const id = (a.appId || '').toLowerCase();
    if (id.endsWith('.exe')) return id.split(/[\\/]/).pop();
    if (/explorer$/.test(id) || /^(file explorer|explorador de archivos)$/i.test(a.name)) return 'explorer.exe';
    return '';
  };
  function windowsFor(a) {
    const exe = exeOf(a);
    const tgt = (a.target || '').toLowerCase();
    const pkg = C.storePackage(a.appId);
    return (T.windows || []).filter((w) => {
      const p = (w.path || '').toLowerCase();
      if (!p) return false;
      if (tgt && p === tgt) return true;
      if (exe && p.endsWith('\\' + exe)) return true;
      // Store apps (Claude, Spotify…): pinned by their app id, they run from WindowsApps\<name>_<version>__<publisher>\
      if (pkg && C.inStorePackage(p, pkg)) return true;
      if (/applicationframehost\.exe$/.test(p) && a.name && (w.title || '').toLowerCase().includes(a.name.toLowerCase())) return true;
      return false;
    });
  }
  // 3.3: resting on an open app shows its windows; a click goes to one, the x closes it
  let pv = null, pvTimer = 0;
  function hidePreview() {
    clearTimeout(pvTimer);
    if (!pv) return;
    const p = pv; pv = null;
    p.host.classList.remove('peeked'); p.box.classList.add('out'); setTimeout(() => p.box.remove(), 160);
    scheduleTuck();
  }
  const leavePreview = () => { clearTimeout(pvTimer); pvTimer = setTimeout(hidePreview, 260); };
  function hoverPreview(host, a, winsOf) {
    clearTimeout(pvTimer);
    if (pv && pv.host === host) return;
    if (!S.windowPreviews || current || dragLock || !winsOf().length) { hidePreview(); return; }
    pvTimer = setTimeout(() => showPreview(host, a, winsOf), pv ? 120 : 420);
  }
  function placePreview() {
    const d = dock.getBoundingClientRect(), h = pv.host.getBoundingClientRect(), st = pv.box.style, w = pv.box.offsetWidth, t = pv.box.offsetHeight;
    if (S.position === 'left' || S.position === 'right') {
      st.top = `${clamp(h.top + h.height / 2 - t / 2, 10, window.innerHeight - t - 10)}px`;
      if (S.position === 'left') st.left = `${Math.max(d.right, h.right) + 10}px`; else st.right = `${window.innerWidth - Math.min(d.left, h.left) + 10}px`;
      return;
    }
    st.left = `${clamp(h.left + h.width / 2 - w / 2, 10, Math.max(10, window.innerWidth - w - 10))}px`;
    if (S.position === 'top') st.top = `${Math.max(d.bottom, h.bottom) + 10}px`; else st.bottom = `${window.innerHeight - Math.min(d.top, h.top) + 10}px`;
  }
  async function showPreview(host, a, winsOf) {
    const wins = winsOf().slice(0, 6);
    if (!wins.length || !host.isConnected || current || dragLock) return;
    hidePreview();
    const box = el('div', 'wprev');
    wins.forEach((w) => {
      const c = el('div', 'wpc' + (w.active ? ' act' : ''), `<button class="wpgo" title="${esc(w.title)}"><span class="wps"></span><span class="wpt">${esc(w.title || a.name)}</span></button><button class="wpx" title="Cerrar" aria-label="Cerrar ${esc(w.title || a.name)}">${I('x')}</button>`);
      c.dataset.hwnd = w.hwnd;
      iconInto($('.wps', c), a);
      $('.wpgo', c).onclick = () => { hidePreview(); api.apps.focus(w.hwnd, false); };
      $('.wpx', c).onclick = () => { api.apps.close(w.hwnd); c.remove(); if (!box.children.length) hidePreview(); };
      box.append(c);
    });
    box.addEventListener('mouseenter', () => clearTimeout(pvTimer));
    box.addEventListener('mouseleave', leavePreview);
    layer.append(box); pv = { host, box }; host.classList.add('peeked'); placePreview();
    const shots = await api.os('shots', wins.map((w) => w.hwnd)).catch(() => null);
    if (!pv || pv.box !== box || !shots) return;
    $$('.wpc', box).forEach((c) => { const src = shots[c.dataset.hwnd]; if (src) { const s = $('.wps', c); s.classList.add('shot'); s.innerHTML = `<img alt="" src="${src}">`; } }); // none for a minimized window: its icon stays
  }

  const W_apps = () => {
    const e = el('div', 'hit');
    let items = [];       // [{app, pinned, el}]
    let runningSig = '';
    let base = null, raf = 0, mx = null;

    function groupsUnpinned() {
      if (!S.showRunning) return [];
      const claimed = new Set();
      for (const p of S.pinned) for (const w of windowsFor(p)) claimed.add(w.hwnd);
      const g = new Map();
      for (const w of T.windows || []) {
        if (claimed.has(w.hwnd) || !w.path) continue;
        const k = w.path.toLowerCase();
        if (!g.has(k)) {
          const exe = w.path.split(/[\\/]/).pop().replace(/\.exe$/i, '');
          const known = APPS.find((a) => (a.target || '').toLowerCase() === k);
          g.set(k, { name: known ? known.name : (w.title.split(' - ').pop() || exe), target: w.path, appId: '', lnk: known ? known.lnk : '', running: true });
        }
      }
      return [...g.values()].slice(0, 12);
    }
    function render() {
      hidePreview();
      e.innerHTML = '';
      items = [];
      const unp = groupsUnpinned();
      runningSig = unp.map((a) => a.target).join('|');
      S.pinned.forEach((a, i) => items.push(makeItem(a, true, i)));
      if (unp.length) { e.append(el('div', 'sep')); unp.forEach((a) => items.push(makeItem(a, false, -1))); }
      if (!items.length) {
        const add = el('button', 'app', `<div class="ph" style="--h:210">${I('plus')}</div><span class="tip">Anclar una app</span>`);
        add.onclick = pickAndPin; e.append(add);
      }
      updRun();
    }
    function makeItem(a, pinned, idx) {
      const b = el('div', 'app');
      b.dataset.idx = idx;
      b.append(el('span', 'tip', esc(a.name)));
      iconInto(b, a);
      b.draggable = pinned;
      // like the Windows taskbar: Mayús opens another window, Ctrl+Mayús opens it as administrator
      b.addEventListener('click', (ev) => { hidePreview(); if (ev.shiftKey) launch(a, b, ev.ctrlKey); else activate(a, b); });
      const winsOf = () => (pinned ? windowsFor(a) : (T.windows || []).filter((w) => (w.path || '').toLowerCase() === (a.target || '').toLowerCase()));
      b.addEventListener('mouseenter', () => hoverPreview(b, a, winsOf));
      b.addEventListener('mouseleave', leavePreview);
      b.addEventListener('auxclick', (ev) => { if (ev.button === 1) { ev.preventDefault(); launch(a, b); } });
      b.addEventListener('wheel', (ev) => {
        const wins = winsOf(); if (wins.length < 2) return;
        ev.preventDefault();
        const i = Math.max(0, wins.findIndex((w) => w.active));
        api.apps.focus(wins[(i + (ev.deltaY > 0 ? 1 : wins.length - 1)) % wins.length].hwnd, false);
      }, { passive: false });
      b.addEventListener('contextmenu', async (ev) => {
        ev.preventDefault(); ev.stopPropagation(); hidePreview();
        const wins = winsOf();
        const r = await api.menuApp({ pinned, running: wins.length > 0, path: a.target || a.lnk || '', name: a.name, windows: wins.map((w) => ({ hwnd: w.hwnd, title: w.title })) });
        if (typeof r === 'string' && r.startsWith('win:')) api.apps.focus(Number(r.slice(4)), false);
        if (r === 'focus' && wins[0]) api.apps.focus(wins[0].hwnd, false);
        if (r === 'launch') launch(a, b);
        if (r === 'pin') pin(a);
        if (r === 'unpin') unpin(a);
        if (r === 'reveal') api.files.reveal(a.target || a.lnk);
        if (r === 'close') wins.forEach((w) => api.apps.close(w.hwnd));
      });
      if (pinned) {
        b.addEventListener('dragstart', (ev) => { hidePreview(); dragIdx = idx; b.classList.add('dragging'); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/surf-app', String(idx)); resetMag(); });
        b.addEventListener('dragend', () => { b.classList.remove('dragging'); if (dragIdx < 0) return; dragIdx = -1; dragLock = false; const list = items.filter((x) => x.pinned).map((x) => x.app); if (list.some((x, i) => x !== S.pinned[i])) setSettings({ pinned: list }); });
      }
      e.append(b);
      return { app: a, pinned, el: b };
    }
    let dragIdx = -1;
    e.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      dragLock = true;
      const over = ev.target.closest('.app');
      if (dragIdx < 0) { // files from outside: on an icon they open with that app, between icons they are pinned
        $$('.into', e).forEach((x) => x !== over && x.classList.remove('into'));
        if (over && over.dataset.idx) over.classList.add('into');
        e.classList.toggle('dropping', !over); return;
      }
      const to = items.findIndex((x) => x.el === over);
      if (to < 0 || to === dragIdx || !items[to].pinned || over.getAnimations().some((x) => x.id === 'slide')) return;
      const at = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top]; }, before = items.map((x) => at(x.el));
      const was = items.slice(), [moved] = items.splice(dragIdx, 1);
      items.splice(to, 0, moved);
      over[to > dragIdx ? 'after' : 'before'](moved.el); dragIdx = to;
      if (!still()) was.forEach((x, i) => { const [l, t] = at(x.el), dx = before[i][0] - l, dy = before[i][1] - t; if (dx || dy) x.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.22,.8,.2,1)', id: 'slide' }); });
    });
    const dropEnd = () => { e.classList.remove('dropping'); $$('.into', e).forEach((x) => x.classList.remove('into')); dragLock = false; };
    e.addEventListener('dragleave', (ev) => { if (!e.contains(ev.relatedTarget)) dropEnd(); });
    e.addEventListener('drop', async (ev) => {
      ev.preventDefault(); dropEnd();
      const over = ev.target.closest('.app'), hit = items.find((x) => x.el === over);
      const paths = [...ev.dataTransfer.files || []].map((f) => api.files.pathOf(f)).filter(Boolean);
      const docs = hit ? paths.filter((p) => !/\.(exe|lnk|url|bat)$/i.test(p)) : [];
      if (docs.length) { try { await api.apps.openWith(appKey(hit.app), docs); } catch (err) { toast(cleanErr(err), { error: true }); } }
      for (const p of paths) { const a = !docs.includes(p) && await api.apps.fromPath(p); if (a) pin(a); }
    });

    function updRun() {
      for (const it of items) {
        const wins = it.pinned ? windowsFor(it.app) : (T.windows || []).filter((w) => (w.path || '').toLowerCase() === it.app.target.toLowerCase());
        it.el.classList.toggle('run', wins.length > 0);
        it.el.classList.toggle('active', wins.some((w) => w.active));
        let badge = it.el.querySelector('.badge');
        if (wins.length > 1) { if (!badge) { badge = el('span', 'badge'); it.el.append(badge); } put(badge, wins.length); } else if (badge) badge.remove();
        if (wins.length) it.el.classList.remove('bounce');
      }
    }
    // magnification: icons grow from the edge of the screen, their neighbours make room and the bar stretches with them.
    // Only transforms change (no layout per frame), so the numbers below are worked out from the resting positions.
    // The place and the size both chase the mouse instead of jumping to it: fast sweeps, coming in and leaving are one movement.
    let at = 0, level = 0, last = 0;
    function recordCenters() {
      const v = document.body.classList.contains('vert'), fit = parseFloat(dock.style.getPropertyValue('--fit')) || 1, r = restingRect(dock);
      const kids = [...e.children].map((n) => { const size = v ? n.offsetHeight : n.offsetWidth; return { n, app: n.matches('.app'), size, c: (v ? r.top + (dock.clientTop + e.offsetTop + n.offsetTop + size / 2) * fit : r.left + (dock.clientLeft + e.offsetLeft + n.offsetLeft + size / 2) * fit) }; });
      const segsNow = $$(':scope > .seg', dock), me = segsNow.indexOf(e);
      const room = (v ? [r.top, innerHeight - r.bottom] : [r.left, innerWidth - r.right]).map((x) => Math.max(0, x - 4) / fit);
      base = { v, fit, kids, room, len: v ? dock.offsetHeight : dock.offsetWidth, before: segsNow.slice(0, me).reverse(), after: segsNow.slice(me + 1), plate: S.dockStyle === 'docked' ? null : $('.plate', dock) };
      dock.classList.add('mag');
    }
    function magFrame(now) {
      raf = 0;
      if (!base) return;
      const dt = last ? Math.min(40, now - last) : 8, goal = mx == null ? 0 : 1; last = now;
      if (mx != null) at += (mx - at) * (1 - Math.exp(-dt / 26));
      level += (goal - level) * (1 - Math.exp(-dt / (goal ? 60 : 75)));
      if (Math.abs(goal - level) < 0.004) level = goal;
      if (!goal && !level) { resetMag(); return; }
      const { v, fit, kids, room } = base, amp = (S.magnification - 1) * level;
      const move = (px) => (px ? (v ? `translateY(${px.toFixed(2)}px)` : `translateX(${px.toFixed(2)}px)`) : '');
      const grow = kids.map((k) => { if (!k.app) return 0; const d = (at - k.c) / fit, sigma = k.size * 1.25; return k.size * amp * Math.exp(-(d * d) / (2 * sigma * sigma)); });
      const all = grow.reduce((a, b) => a + b, 0), half = all / 2; let x = -half;
      kids.forEach((k, i) => { const s = k.app ? 1 + grow[i] / k.size : 1; k.n.style.transform = `${move(x + grow[i] / 2)} scale(${s.toFixed(4)})`; if (k.app) k.n.style.setProperty('--s', s.toFixed(4)); x += grow[i]; });
      // a bar as wide as the screen has nowhere to stretch: its widgets close ranks (they have 22 px between them) so nothing leaves the screen
      const push = (list, side, sign) => { const give = list.length ? Math.min(16, Math.max(0, half - side) / list.length) : 0; list.forEach((n, i) => { n.style.transform = move(sign * (half - give * (i + 1))); }); return half - give * list.length; };
      const a = push(base.before, room[0], -1), b = push(base.after, room[1], 1);
      if (base.plate) base.plate.style.transform = `${move((b - a) / 2)} scale${v ? 'Y' : 'X'}(${(1 + (a + b) / base.len).toFixed(5)})`;
      if (level !== goal || (mx != null && Math.abs(mx - at) > 0.2)) raf = requestAnimationFrame(magFrame); else last = 0;
    }
    function resetMag() {
      mx = null; level = 0; last = 0; dock.classList.remove('mag');
      if (!base) return;
      for (const n of [...base.kids.map((k) => k.n), ...base.before, ...base.after, base.plate]) if (n) { n.style.transform = ''; n.style.removeProperty('--s'); }
      base = null;
    }
    e.addEventListener('mousemove', (ev) => {
      if (S.perfMode === 'light' || S.magnification <= 1.01 || dragIdx >= 0 || still()) return;
      const to = document.body.classList.contains('vert') ? ev.clientY : ev.clientX;
      if (!base) { recordCenters(); at = to; }
      mx = to;
      if (!raf) raf = requestAnimationFrame(magFrame);
    });
    e.addEventListener('mouseleave', () => { mx = null; if (base && !raf) raf = requestAnimationFrame(magFrame); });

    render();
    return {
      el: e,
      update() {
        const sig = groupsUnpinned().map((a) => a.target).join('|');
        if (sig !== runningSig && !base) render(); else updRun();
      },
      rerender() { resetMag(); render(); },
      destroy: resetMag,
    };
  };
  const USAGE = {};
  const bumpUsage = (a) => { if (!a || !a.name) return; USAGE[a.name] = (USAGE[a.name] || 0) + 1; if (api.usageBump) api.usageBump(a.name); };
  async function activate(a, node) {
    bumpUsage(a);
    const wins = windowsFor(a).length ? windowsFor(a) : (a.running ? (T.windows || []).filter((w) => (w.path || '').toLowerCase() === (a.target || '').toLowerCase()) : []);
    if (wins.length) {
      const activeIdx = wins.findIndex((w) => w.active);
      if (activeIdx >= 0 && wins.length > 1) { api.apps.focus(wins[(activeIdx + 1) % wins.length].hwnd, false); return; }
      api.apps.focus((activeIdx >= 0 ? wins[activeIdx] : wins[0]).hwnd, true);
      return;
    }
    launch(a, node);
  }
  function launch(a, node, admin) {
    if (node) { node.classList.remove('bounce'); void node.offsetWidth; node.classList.add('bounce'); setTimeout(() => node.classList.remove('bounce'), 1900); }
    api.apps.launch(appKey(a), !!admin);
  }
  function pin(a) {
    if (S.pinned.some((p) => (p.lnk && p.lnk === a.lnk) || (p.appId && p.appId === a.appId) || (p.target && p.target === a.target && !p.lnk && !a.lnk))) { toast(`${a.name} ya está en el dock`, { icon: 'pin' }); return; }
    const entry = { name: a.name, appId: a.appId || '', lnk: a.lnk || '', target: a.target || '' };
    setSettings({ pinned: [...S.pinned, entry] });
    if (!S.widgets.includes('apps')) setSettings({ widgets: [...S.widgets, 'apps'] });
    toast(`${a.name} anclada al dock`, { icon: 'pin' });
  }
  function unpin(a) {
    setSettings({ pinned: S.pinned.filter((p) => !(p.name === a.name && p.lnk === (a.lnk || '') && p.appId === (a.appId || ''))) });
    toast(`${a.name} quitada del dock`, { icon: 'pin' });
  }
  async function pickAndPin() {
    holdBlur++;
    try { const a = await api.apps.pick(); if (a) pin(a); } finally { setTimeout(() => holdBlur--, 300); }
  }

  // ---------- clock
  const W_clock = () => {
    const e = el('button', 'click stack', `<div class="time tabnum"><span class="hm"></span><span class="s"></span><span class="ap"></span></div><div class="date"></div>`);
    e.onclick = () => openPanel('calendar', e);
    let last = '', clockTimer;
    function upd() {
      clearTimeout(clockTimer);
      if (sleeping) return;
      const d = new Date(), period = S.showSeconds ? 1000 : 60000;
      clockTimer = setTimeout(upd, period - d.getTime() % period + 10);
      let h = d.getHours(); const ap = h >= 12 ? 'pm' : 'am';
      if (!S.clock24) { h = h % 12 || 12; }
      const hm = `${S.clock24 ? pad(h) : h}:${pad(d.getMinutes())}`;
      if (hm !== last) {
        const box = $('.hm', e);
        box.innerHTML = [...hm].map((c, i) => `<span class="digit${last && last[i] !== c ? ' roll' : ''}">${c}</span>`).join('');
        last = hm;
        put($('.date', e), cap(`${WD[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`));
      }
      put($('.s', e), S.showSeconds ? pad(d.getSeconds()) : '');
      $('.s', e).style.display = S.showSeconds ? '' : 'none';
      put($('.ap', e), S.clock24 ? '' : ap);
    }
    upd();
    return { el: e, update: upd, destroy: () => clearTimeout(clockTimer) };
  };

  // ---------- system (cpu/ram)
  const W_system = () => {
    const e = el('button', 'click', `<div class="mini"><span class="k">CPU</span><div class="bar c"><i></i></div><span class="v c tabnum"></span><span class="k">RAM</span><div class="bar m"><i></i></div><span class="v m tabnum"></span></div>`);
    e.onclick = () => openPanel('system', e);
    const lvl = (b, v) => { b.classList.toggle('hot', v >= 70 && v < 90); b.classList.toggle('crit', v >= 90); };
    return {
      el: e,
      update() {
        if ($('.v.c', e).textContent !== T.cpu + '%') { $('.bar.c i', e).style.width = T.cpu + '%'; $('.v.c', e).textContent = T.cpu + '%'; lvl($('.bar.c', e), T.cpu); }
        if ($('.v.m', e).textContent !== T.mem + '%') { $('.bar.m i', e).style.width = T.mem + '%'; $('.v.m', e).textContent = T.mem + '%'; lvl($('.bar.m', e), T.mem); }
      },
    };
  };

  // ---------- screen time
  const W_screentime = () => {
    const e = el('button', 'click', `${I('hourglass')}<div class="stack"><span class="lbl">Tiempo en pantalla</span><span class="val tabnum"></span></div><div class="sparkbars"></div>`);
    e.onclick = () => openPanel('screentime', e);
    return {
      el: e,
      update() {
        const sc = T.screen || { total: 0, hours: [] };
        put($('.val', e), fmtDur(sc.total || 0));
        const h = new Date().getHours();
        const hrs = sc.hours || [];
        const slice = []; for (let i = h - 7; i <= h; i++) slice.push(hrs[(i + 24) % 24] || 0);
        const box = $('.sparkbars', e);
        if (box.children.length !== slice.length) box.innerHTML = slice.map(() => '<i></i>').join('');
        slice.forEach((v, i) => { box.children[i].style.height = `${Math.max(8, (v / 3600) * 100)}%`; });
      },
    };
  };

  // ---------- weather
  const WX_COLORS = { sun: '255, 168, 38', partly: '66, 133, 244', cloud: '110, 125, 150', rain: '60, 105, 210', drizzle: '80, 130, 200', storm: '110, 80, 190', snow: '140, 185, 230', fog: '125, 135, 150' };
  async function loadWeather(force) {
    try { WX = await api.net.weather(force); } catch { /* offline: keep last */ }
    for (const k of ['weather', 'sun', 'wind']) segs[k] && segs[k].update();
    if (current && current.name === 'weather') current.refresh();
  }
  const W_weather = () => {
    const e = el('button', 'click', `<div class="stack"><span class="val l"></span><span class="lbl c"></span></div><span class="t tabnum"></span><span class="wi"></span>`);
    e.onclick = () => openPanel('weather', e);
    return {
      el: e,
      update() {
        if (!WX) { put($('.l', e), 'Clima'); put($('.c', e), S.city.name); put($('.t', e), '—'); put($('.wi', e), I('cloud'), true); return; }
        put($('.l', e), WX.label); put($('.c', e), WX.city); put($('.t', e), `${WX.temp}°`);
        const ic = !WX.isDay && (WX.icon === 'sun' || WX.icon === 'partly') ? 'moon' : WX.icon;
        put($('.wi', e), I(ic), true);
        e.style.setProperty('--wx', WX_COLORS[WX.icon] || WX_COLORS.partly);
        e.title = `${WX.city} · ${WX.label} · sensación ${WX.feels}°\n` + (WX.hourly || []).slice(1, 7).map((h) => `${new Date(h.t).getHours()}:00  ${h.temp}°${h.pop ? `  lluvia ${h.pop}%` : ''}`).join('\n');
      },
    };
  };

  // ---------- media
  // Which player is "the" player right now (see core.pickPlayer): Liquid, or whatever Windows is playing.
  const which = () => C.pickPlayer(L, M, S.liquid);
  // { title, sub, playing, cover, hue, liquid, time, duration } for whichever player shows
  function nowInfo() {
    if (which() === 'liquid') {
      const t = L && L.track;
      return { liquid: true, title: t ? t.t : 'Liquid', sub: t ? t.a || 'Liquid' : (L && L.error) || 'Toca play: suena una mezcla de tu música', playing: !!(L && L.playing), cover: t ? t.c : '', hue: t ? hash(t.t + t.a) % 360 : 200, time: L ? L.time : 0, duration: L ? L.duration : 0, loading: !!(L && L.loading) };
    }
    const m = M && M.title && !/surfbar/i.test(String(M.app || '')) ? M : null;
    return { liquid: false, title: m ? m.title : 'Nada sonando', sub: m ? m.artist || appLabel(m.app) : 'Pon música en cualquier app', playing: !!(m && m.playing), cover: '', hue: m ? hash(m.title + m.artist) % 360 : 350, time: m ? m.position : 0, duration: m ? m.duration : 0, app: m ? appLabel(m.app) : '' };
  }
  const W_media = () => {
    const e = el('div', '', `<button class="art" aria-label="Abrir reproductor">${I('music')}</button><button class="stack info"><span class="ttl"></span><span class="art2"></span></button><div class="ctl"><button class="pv" title="Anterior">${I('prev')}</button><button class="pp" title="Reproducir / pausar"></button><button class="nx" title="Siguiente">${I('next')}</button></div>`);
    e.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (which() === 'liquid' && L && L.track) { const v = clamp((L.volume ?? 80) + (ev.deltaY < 0 ? 4 : -4), 0, 100); L.volume = v; api.liquid.cmd('volume', v); showDone(`Volumen de Liquid ${v}%`); return; }
      const v = clamp((T.volume ?? 50) + (ev.deltaY < 0 ? 4 : -4), 0, 100); T.volume = v; lastVol = v; segs.volume && segs.volume.update(); api.sys.volume(v); showDone(`Volumen ${v}%`);
    }, { passive: false });
    $('.pv', e).onclick = () => mediaCmd('prev');
    $('.nx', e).onclick = () => mediaCmd('next');
    $('.pp', e).onclick = () => mediaCmd('toggle');
    $('.info', e).onclick = () => openPanel('media', e);
    $('.art', e).onclick = () => openPanel('media', e);
    let coverShown = '', shown = '';
    return {
      el: e,
      update() {
        const n = nowInfo();
        const sig = JSON.stringify([n.title, n.sub, n.playing, n.liquid, n.cover, n.hue]);
        if (sig === shown) return; // the time moves every second, but the dock does not show it
        shown = sig;
        $('.ttl', e).textContent = n.title;
        $('.art2', e).textContent = n.liquid && n.title !== 'Liquid' ? `${n.sub} · Liquid` : n.sub;
        $('.pp', e).innerHTML = I(n.playing ? 'pause' : 'play');
        $('.pp', e).title = n.playing ? 'Pausar' : n.liquid ? 'Reproducir en Liquid' : 'Reproducir';
        const art = $('.art', e);
        art.classList.toggle('playing', n.playing);
        art.classList.toggle('liq', n.liquid);
        if (n.cover !== coverShown) { coverShown = n.cover; art.style.backgroundImage = n.cover ? `url("${n.cover.replace(/"/g, '%22')}")` : ''; art.innerHTML = n.cover ? '' : I(n.liquid ? 'liquid' : 'music'); }
        e.style.setProperty('--mh', n.hue);
      },
    };
  };
  const appLabel = (id) => { const s = String(id || ''); if (/spotify/i.test(s)) return 'Spotify'; if (/chrome/i.test(s)) return 'Chrome'; if (/edge/i.test(s)) return 'Edge'; if (/firefox/i.test(s)) return 'Firefox'; return s.split(/[!.\\]/)[0] || ''; };
  async function mediaCmd(cmd) {
    if (which() === 'liquid') {
      if (L) { L.playing = cmd === 'toggle' ? !L.playing : cmd === 'play' ? true : cmd === 'pause' ? false : L.playing; segs.media && segs.media.update(); }
      try { await api.liquid.cmd(cmd); } catch (err) { toast(cleanErr(err), { error: true }); }
      return;
    }
    if (M) { M.playing = cmd === 'toggle' ? !M.playing : cmd === 'play' ? true : cmd === 'pause' ? false : M.playing; segs.media && segs.media.update(); }
    try { await api.sys.media(cmd); } catch { /* ignore */ }
  }

  // ---------- pomodoro / timer
  const timer = { total: 1500, remaining: 1500, end: 0, running: false, label: 'Pomodoro' };
  function startTimer(seconds, label) {
    timer.total = seconds; timer.remaining = seconds; timer.end = Date.now() + seconds * 1000; timer.running = true; timer.label = label || 'Temporizador';
    if (!S.widgets.includes('pomodoro')) setSettings({ widgets: [...S.widgets, 'pomodoro'] });
    updTimer();
  }
  function pauseTimer() {
    if (timer.running) { timer.remaining = Math.max(0, (timer.end - Date.now()) / 1000); timer.running = false; }
    else if (timer.remaining > 0) { timer.end = Date.now() + timer.remaining * 1000; timer.running = true; }
    updTimer();
  }
  function resetTimer() { timer.running = false; timer.remaining = timer.total; updTimer(); }
  function beep() {
    try {
      const ac = new AudioContext();
      [0, 0.22, 0.44].forEach((t, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = [880, 1046, 1318][i]; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.35);
        o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.4);
      });
      setTimeout(() => ac.close(), 1500);
    } catch { /* no audio */ }
  }
  function updTimer() {
    if (timer.running) {
      timer.remaining = Math.max(0, (timer.end - Date.now()) / 1000);
      if (timer.remaining <= 0) {
        timer.running = false; timer.remaining = timer.total;
        beep();
        if (timer.label === 'Pomodoro') {
          const k = ymd(new Date()); if (D.focus.date !== k) D.focus = { date: k, count: 0 };
          D.focus.count++; api.setData('focus', D.focus);
          toast(`Pomodoro terminado (${D.focus.count} hoy) · clic para una pausa de 5 min`, { icon: 'timer', ms: 12000, onClick: () => startTimer(300, 'Pausa activa') });
        } else toast(`${timer.label}: ¡tiempo!`, { icon: 'timer', ms: 6000 });
        api.notify('SurfBar', `${timer.label}: ¡tiempo!`);
      }
    }
    clearTimeout(timerJob);
    if (timer.running) timerJob = setTimeout(updTimer, sleeping ? Math.min(2147483647, timer.remaining * 1000) : 250);
    if (!sleeping) segs.pomodoro?.update();
    if (current?.name === 'timer') current.refresh();
    current?.drawTimer?.();
  }
  let timerJob;
  const fmtClock = (s) => { s = Math.ceil(s); const h = Math.floor(s / 3600); return h ? `${h}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
  const ringSvg = () => `<svg class="ring" viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15"/><circle class="fg" cx="18" cy="18" r="15" stroke-dasharray="94.25" stroke-dashoffset="0"/></svg>`;
  const W_pomodoro = () => {
    const e = el('button', 'click', `${ringSvg()}<div class="stack"><span class="lbl">Enfoque</span><span class="bigtime tabnum"></span></div>`);
    e.onclick = () => openPanel('timer', e);
    e.addEventListener('auxclick', (ev) => { if (ev.button === 1) pauseTimer(); });
    return {
      el: e,
      update() {
        $('.bigtime', e).textContent = fmtClock(timer.remaining);
        $('.lbl', e).textContent = timer.running ? timer.label : (timer.remaining < timer.total ? 'En pausa' : 'Enfoque');
        $('.fg', e).style.strokeDashoffset = String(94.25 * (1 - timer.remaining / timer.total));
        e.classList.toggle('running', timer.running);
      },
    };
  };

  // ---------- small widgets
  const W_network = () => {
    const e = el('button', 'click', `<div class="mini" style="grid-template-columns:auto auto"><span class="k" style="display:flex;gap:4px;align-items:center">${I('netdown')}</span><span class="v d tabnum"></span><span class="k" style="display:flex;gap:4px;align-items:center">${I('netup')}</span><span class="v u tabnum"></span></div>`);
    $$('.ic', e).forEach((i) => { i.style.width = i.style.height = '13px'; });
    e.onclick = () => openPanel('system', e);
    return { el: e, update() { put($('.d', e), fmtRate(T.rx || 0)); put($('.u', e), fmtRate(T.tx || 0)); } };
  };
  const W_battery = () => {
    const e = el('div', '', `<span class="bi">${I('battery')}</span><div class="stack"><span class="val tabnum">—</span><span class="lbl">Batería</span></div>`);
    let bat = null;
    const upd = () => {
      if (!bat) return;
      $('.val', e).textContent = `${Math.round(bat.level * 100)}%`;
      $('.lbl', e).textContent = bat.charging ? 'Cargando' : (bat.dischargingTime && isFinite(bat.dischargingTime) ? `${fmtDur(bat.dischargingTime)} restantes` : 'Batería');
      $('.bi', e).innerHTML = I(bat.charging ? 'bolt' : 'battery');
    };
    if (navigator.getBattery) navigator.getBattery().then((b) => { bat = b; ['levelchange', 'chargingchange', 'dischargingtimechange'].forEach((ev) => b.addEventListener(ev, upd)); upd(); }).catch(() => {});
    return { el: e, update: upd };
  };
  const W_date = () => {
    const e = el('button', 'click', `<span class="day tabnum"></span><div class="stack"><span class="val w"></span><span class="lbl m"></span></div>`);
    e.onclick = () => openPanel('calendar', e);
    const upd = () => { const d = new Date(); $('.day', e).textContent = d.getDate(); $('.w', e).textContent = cap(d.toLocaleDateString('es-MX', { weekday: 'long' })); $('.m', e).textContent = cap(MONTHS[d.getMonth()]) + ' ' + d.getFullYear(); };
    upd();
    const iv = visualTimer(upd, 60000);
    return { el: e, update: upd, destroy: iv };
  };
  const W_worldclock = () => {
    const e = el('div', '', `${I('globe')}<div class="stack"><span class="val t tabnum"></span><span class="lbl c"></span></div>`);
    const upd = () => {
      const c = C.CITIES[S.worldCity] || C.CITIES.tokio;
      const t = C.timeIn(c[0], new Date(), !S.clock24);
      $('.t', e).textContent = t.time; $('.c', e).textContent = c[1];
      e.title = `${c[1]} · ${t.day} · ${t.rel}`;
    };
    upd();
    const iv = visualTimer(upd, 15000);
    return { el: e, update: upd, destroy: iv };
  };
  const W_disk = () => {
    const e = el('button', 'click', `${I('disk')}<div class="stack" style="width:92px;gap:4px"><span class="lbl t"></span><div class="bar"><i></i></div></div>`);
    e.onclick = () => openPanel('system', e);
    return { el: e, update() { const d = T.disk; if (!d) return; const used = 100 - (d.free / d.total) * 100; $('.t', e).textContent = `${fmtBytes(d.free)} libres`; $('.bar i', e).style.width = used + '%'; } };
  };
  const W_notes = () => {
    const e = el('button', 'click', `${I('note')}<div class="stack" style="max-width:140px"><span class="val">Notas</span><span class="lbl p" style="overflow:hidden;text-overflow:ellipsis"></span></div>`);
    e.onclick = () => openPanel('notes', e);
    return { el: e, update() { $('.p', e).textContent = (D.notes || '').split('\n').find((l) => l.trim()) || 'Escribe algo…'; } };
  };
  const W_calendar = () => {
    const e = el('button', 'click', `${I('calendar')}<div class="stack" style="max-width:170px"><span class="val t" style="overflow:hidden;text-overflow:ellipsis"></span><span class="lbl w"></span></div>`);
    e.onclick = () => openPanel('calendar', e);
    const upd = () => {
      const now = new Date(), today = ymd(now), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const next = D.events.filter((ev) => ev.date > today || (ev.date === today && (!ev.time || ev.time >= hm))).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))[0];
      $('.t', e).textContent = next ? next.title : 'Sin eventos';
      let soon = '';
      if (next && next.date === today && next.time) { const [hh, mm] = next.time.split(':').map(Number); const mins = hh * 60 + mm - (now.getHours() * 60 + now.getMinutes()); if (mins >= 0 && mins < 120) soon = mins === 0 ? 'ahora' : `en ${mins} min`; }
      $('.w', e).textContent = next ? (soon ? `Hoy · ${soon}` : `${next.date === today ? 'Hoy' : relDay(next.date)}${next.time ? ' · ' + next.time : ''}`) : 'Agenda libre';
    };
    upd();
    const iv = visualTimer(upd, 60000);
    return { el: e, update: upd, destroy: iv };
  };
  const relDay = (date) => { const d = new Date(date + 'T12:00:00'); const diff = Math.round((d - new Date(ymd(new Date()) + 'T12:00:00')) / 86400000); return diff === 1 ? 'Mañana' : diff > 1 && diff < 7 ? cap(d.toLocaleDateString('es-MX', { weekday: 'long' })) : `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };


  // ================================================================== v1.1 widgets
  const dayPct = () => { const n = new Date(); return ((n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds()) / 86400) * 100; };
  const yearPct = () => { const n = new Date(), a = new Date(n.getFullYear(), 0, 1), b = new Date(n.getFullYear() + 1, 0, 1); return ((n - a) / (b - a)) * 100; };
  const ticker = (fn, ms) => { fn(); return visualTimer(fn, ms); };
  const btnW = (icon, title, onClick) => () => { const e = el('button', 'click', I(icon)); e.title = title; e.style.padding = '0'; e.style.width = 'calc(var(--bar) - 10px)'; e.style.justifyContent = 'center'; e.onclick = () => onClick(e); return { el: e }; };
  const infoW = (icon, render, ms, onClick) => () => {
    const e = el(onClick ? 'button' : 'div', onClick ? 'click' : '', `<span class="wi">${I(icon)}</span><div class="stack"><span class="val v"></span><span class="lbl l"></span></div>`);
    if (onClick) e.onclick = () => onClick(e);
    const upd = () => { const r = render(); if (!r) return; put($('.v', e), r[0]); put($('.l', e), r[1]); if (r[2]) put($('.wi', e), I(r[2]), true); if (r[3]) e.title = r[3]; };
    const stop = ms ? ticker(upd, ms) : (upd(), null);
    return { el: e, update: upd, destroy: () => stop && stop() };
  };
  const barW = (label, pctFn, ms) => () => {
    const e = el('div', '', `<span class="pv tabnum"></span><div class="stack" style="width:110px;gap:4px"><span class="lbl t"></span><div class="bar"><i></i></div></div>`);
    const upd = () => { const p = pctFn(); $('.t', e).textContent = `${label} · ${p.toFixed(0)}%`; $('.bar i', e).style.width = p + '%'; $('.pv', e).textContent = `${p.toFixed(0)}%`; e.title = `${label} · ${p.toFixed(0)}%`; };
    return { el: e, update: upd, destroy: ticker(upd, ms) };
  };

  // stopwatch
  const stopwatch = { t0: 0, acc: 0, running: false,
    start() { if (!this.running) { this.t0 = Date.now(); this.running = true; } swUpd(); },
    pause() { if (this.running) { this.acc += Date.now() - this.t0; this.running = false; } swUpd(); },
    reset() { this.acc = 0; this.running = false; swUpd(); },
    ms() { return this.acc + (this.running ? Date.now() - this.t0 : 0); } };
  const fmtSw = (ms) => { const s = Math.floor(ms / 1000); return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}.${Math.floor(ms % 1000 / 100)}`; };
  let stopwatchJob;
  function swUpd() {
    clearTimeout(stopwatchJob);
    if (!sleeping && segs.stopwatch) {
      segs.stopwatch.update();
      if (stopwatch.running) stopwatchJob = setTimeout(swUpd, 100);
    }
  }
  const W_stopwatch = () => {
    const e = el('button', 'click', `${I('timer')}<div class="stack"><span class="lbl">Cronómetro</span><span class="bigtime tabnum t"></span></div>`);
    e.title = 'Clic: iniciar/pausar · clic derecho: reiniciar';
    e.onclick = () => (stopwatch.running ? stopwatch.pause() : stopwatch.start());
    e.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); stopwatch.reset(); };
    return { el: e, update() { $('.t', e).textContent = fmtSw(stopwatch.ms()); e.style.color = stopwatch.running ? 'var(--accent)' : ''; } };
  };
  // countdown to a date
  function countdownTarget() {
    if (S.countdown.date) return { title: S.countdown.title || 'Mi fecha', date: new Date(S.countdown.date + 'T00:00:00') };
    const y = new Date().getFullYear() + 1; return { title: 'Año nuevo', date: new Date(y, 0, 1) };
  }
  const W_countdown = infoW('calendar', () => { const c = countdownTarget(); const n = Math.ceil((c.date - new Date()) / 86400000); return [n > 0 ? `${n} ${n === 1 ? 'día' : 'días'}` : n === 0 ? '¡Hoy!' : `Hace ${-n} días`, c.title]; }, 60000, () => openPanel('settings', null, { tab: 'system', focus: 'countdown' }));
  // clipboard
  let clipCount = 0;
  const W_clipboard = () => {
    const e = el('button', 'click', `${I('copy')}<div class="stack"><span class="val">Portapapeles</span><span class="lbl n"></span></div>`);
    e.onclick = () => openPanel('clipboard', e);
    return { el: e, update() { $('.n', e).textContent = S.clipboardHistory ? `${clipCount} recientes` : 'Activar historial'; } };
  };
  // todo
  const W_todo = () => {
    const e = el('button', 'click', `${I('check')}<div class="stack"><span class="val t"></span><span class="lbl n"></span></div>`);
    e.onclick = () => openPanel('todo', e);
    return { el: e, update() { const p = D.todos.filter((x) => !x.done); $('.t', e).textContent = p.length ? (p[0].text.length > 22 ? p[0].text.slice(0, 21) + '…' : p[0].text) : 'Tareas'; $('.n', e).textContent = p.length ? `${p.length} pendiente${p.length === 1 ? '' : 's'}` : 'Todo listo ✓'; } };
  };
  // water
  function waterToday() { const k = ymd(new Date()); if (D.water.date !== k) D.water = { date: k, count: 0 }; return D.water; }
  function addWater(n) { const w = waterToday(); w.count = clamp(w.count + n, 0, 30); api.setData('water', w); segs.water && segs.water.update(); showDone(`Agua: ${w.count} de ${S.waterGoal} vasos`); }
  const W_water = () => {
    const e = el('button', 'click', `${I('drop')}<div class="stack"><span class="val n tabnum"></span><span class="lbl">Clic: +1 vaso</span></div>`);
    e.onclick = () => addWater(1);
    e.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); addWater(-1); };
    return { el: e, update() { const w = waterToday(); $('.n', e).textContent = `${w.count} / ${S.waterGoal} vasos`; e.style.color = w.count >= S.waterGoal ? 'var(--accent)' : ''; } };
  };
  // breaks
  let lastBreak = Date.now();
  const W_breaks = infoW('coffee', () => { const left = Math.max(0, S.breakEvery * 60000 - (Date.now() - lastBreak)); return [left ? `${Math.ceil(left / 60000)} min` : '¡Ahora!', 'Próxima pausa']; }, 30000, () => { lastBreak = Date.now(); startTimer(300, 'Pausa activa'); });
  // quote of the day
  const QUOTES = [['La simplicidad es la máxima sofisticación.', 'Leonardo da Vinci'], ['Hecho es mejor que perfecto.', 'Anónimo'], ['No cuentes los días, haz que los días cuenten.', 'Muhammad Ali'], ['El secreto para avanzar es empezar.', 'Mark Twain'], ['La mejor forma de predecir el futuro es crearlo.', 'Peter Drucker'], ['Lo que no se mide no se puede mejorar.', 'Peter Drucker'], ['Un viaje de mil millas comienza con un paso.', 'Lao Tsé'], ['Haz hoy lo que otros no quieren, mañana vivirás como otros no pueden.', 'Jerry Rice'], ['La disciplina es el puente entre metas y logros.', 'Jim Rohn'], ['Si puedes soñarlo, puedes hacerlo.', 'Walt Disney'], ['La creatividad es la inteligencia divirtiéndose.', 'Albert Einstein'], ['Cae siete veces, levántate ocho.', 'Proverbio japonés'], ['El tiempo es lo más valioso que puedes gastar.', 'Theophrastus'], ['La suerte es lo que sucede cuando la preparación se encuentra con la oportunidad.', 'Séneca'], ['Menos, pero mejor.', 'Dieter Rams'], ['Sé el cambio que quieres ver en el mundo.', 'Gandhi'], ['El éxito es la suma de pequeños esfuerzos repetidos día tras día.', 'Robert Collier'], ['Todo parece imposible hasta que se hace.', 'Nelson Mandela'], ['Enfócate en el progreso, no en la perfección.', 'Anónimo'], ['Las olas no se detienen, pero puedes aprender a surfear.', 'Jon Kabat-Zinn']];
  const quoteToday = () => { const d = new Date(); return QUOTES[(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % QUOTES.length]; };
  const W_quote = () => {
    const e = el('div', '', `${I('note')}<div class="stack" style="max-width:260px"><span class="val q" style="overflow:hidden;text-overflow:ellipsis;font-weight:600"></span><span class="lbl a"></span></div>`);
    const upd = () => { const [q, a] = quoteToday(); $('.q', e).textContent = q; $('.a', e).textContent = a; e.title = `${q} — ${a}`; };
    return { el: e, update: upd, destroy: ticker(upd, 3600000) };
  };
  // exchange rate & bitcoin
  let fxVal = null, btcVal = null;
  async function loadFx() {
    const [a, b] = S.fxPair.split('-');
    try { const r = await api.net.rates(a); fxVal = r.rates[b] || null; } catch { /* offline */ }
    try { const r = await api.net.rates('BTC'); btcVal = r.rates.USD || null; } catch { /* offline */ }
    segs.fx && segs.fx.update(); segs.crypto && segs.crypto.update();
  }
  const W_fx = infoW('money', () => { const [a, b] = S.fxPair.split('-'); return [fxVal ? `$${C.fmtNum(fxVal, 2)}` : '—', `1 ${a} en ${b}`]; }, 0, () => openPanel('search', segs.search && segs.search.el, { force: true, query: `100 ${S.fxPair.split('-')[0].toLowerCase()} a ${S.fxPair.split('-')[1].toLowerCase()}` }));
  const W_crypto = infoW('bitcoin', () => [btcVal ? `$${Math.round(btcVal).toLocaleString('en-US')}` : '—', 'Bitcoin · USD'], 0);
  // calendar-ish
  const W_weeknum = infoW('calendar', () => [`Semana ${C.isoWeek(new Date())}`, `de ${new Date().getFullYear()}`], 3600000);
  const W_dayprogress = barW('Día', dayPct, 30000);
  const W_yearprogress = barW(String(new Date().getFullYear()), yearPct, 600000);
  const W_weekend = infoW('sun', () => {
    const n = new Date(), d = n.getDay();
    if (d === 0 || d === 6 || (d === 5 && n.getHours() >= 18)) return ['¡Es fin de semana!', 'Disfruta'];
    const fri = new Date(n); fri.setDate(n.getDate() + (5 - d)); fri.setHours(18, 0, 0, 0);
    const h = Math.round((fri - n) / 3600000);
    return [h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${h} h`, 'para el fin de semana'];
  }, 600000);
  // moon phase (synodic month from a known new moon)
  function moonPhase(d = new Date()) {
    const p = (((d - new Date(Date.UTC(2000, 0, 6, 18, 14))) / 86400000) % 29.530588853 + 29.530588853) % 29.530588853;
    const names = [[1.84, 'Luna nueva', '🌑'], [5.53, 'Creciente', '🌒'], [9.22, 'Cuarto creciente', '🌓'], [12.91, 'Gibosa creciente', '🌔'], [16.61, 'Luna llena', '🌕'], [20.3, 'Gibosa menguante', '🌖'], [23.99, 'Cuarto menguante', '🌗'], [27.68, 'Menguante', '🌘'], [29.6, 'Luna nueva', '🌑']];
    const n = names.find(([lim]) => p < lim);
    return { name: n[1], emoji: n[2], illum: Math.round((1 - Math.cos((2 * Math.PI * p) / 29.53)) / 2 * 100) };
  }
  const W_moon = () => {
    const e = el('div', '', `<span class="mo"></span><div class="stack"><span class="val n"></span><span class="lbl i"></span></div>`);
    const upd = () => { const m = moonPhase(); $('.mo', e).textContent = m.emoji; $('.n', e).textContent = m.name; $('.i', e).textContent = `${m.illum}% iluminada`; };
    return { el: e, update: upd, destroy: ticker(upd, 3600000) };
  };
  // weather extras
  const hm = (iso) => { const d = new Date(iso); return fmtTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`); };
  const W_sun = infoW('sun', () => (WX && WX.sunrise ? [`↑ ${hm(WX.sunrise)}  ↓ ${hm(WX.sunset)}`, 'Amanecer · atardecer'] : ['—', 'Amanecer · atardecer']), 600000, (e) => openPanel('weather', e));
  const W_wind = infoW('wind', () => (WX ? [`${WX.wind} ${WX.units === 'f' ? 'mph' : 'km/h'}`, `Humedad ${WX.humidity}%`] : ['—', 'Viento']), 600000, (e) => openPanel('weather', e));
  let AIR = null;
  async function loadAir() { try { AIR = await api.net.air(); } catch { AIR = null; } segs.air && segs.air.update(); segs.uv && segs.uv.update(); }
  const uvLabel = (u) => (u < 3 ? 'Bajo' : u < 6 ? 'Moderado' : u < 8 ? 'Alto' : u < 11 ? 'Muy alto' : 'Extremo');
  const W_uv = infoW('sun', () => (AIR && AIR.uv != null ? [`UV ${Math.round(AIR.uv)}`, uvLabel(AIR.uv)] : ['UV —', 'Índice UV']), 0);
  const W_air = infoW('leaf', () => (AIR ? [`AQI ${AIR.aqi}`, AIR.label] : ['AQI —', 'Calidad del aire']), 0);
  // network
  let IP = null, PING = null;
  async function loadNet() { try { IP = await api.net.ip(); } catch { IP = null; } try { PING = await api.net.ping(); } catch { PING = null; } segs.ip && segs.ip.update(); segs.ping && segs.ping.update(); }
  const W_ip = infoW('globe', () => [IP || '—', 'IP local'], 0, () => { if (IP) { api.copy(IP); toast('IP copiada', { icon: 'copy' }); } });
  const W_ping = infoW('signal', () => [PING == null ? 'Sin conexión' : `${PING} ms`, 'Latencia'], 0, () => loadNet());
  const W_uptime = infoW('power', () => [fmtDur(T.uptime || 0), 'Encendida'], 60000);
  // one-click buttons
  const W_screenshot = btnW('camera', 'Captura de pantalla', () => api.sys.command('screenshot'));
  const W_map = btnW('map', 'Mapa del escritorio', (e) => openPanel('map', e));
  const W_settings = btnW('gear', 'Ajustes de SurfBar', () => openPanel('settings', null, { tab: 'home' }));
  const W_showdesktop = btnW('desktop', 'Mostrar el escritorio', () => api.sys.command('showDesktop'));
  const W_lock = btnW('lock', 'Bloquear la PC', () => api.sys.command('lock'));
  const W_trash = btnW('trash', 'Papelera (clic derecho: vaciar)', () => api.sys.command('trash'));
  const openStack = (e, tab) => (current && current.name === 'stack' && current.tab() === tab ? closePanel() : openPanel('stack', e, { force: true, tab }));
  const pathsOf = (ev) => [...ev.dataTransfer.files || []].map((f) => api.files.pathOf(f)).filter(Boolean);
  const toShelf = (l) => api.os('shelf', 'add', l).then(() => toast(l.length === 1 ? 'Guardado en la repisa' : `${l.length} guardados en la repisa`, { icon: 'shelf' })).catch((er) => toast(cleanErr(er), { error: true }));
  // files from outside dropped on a node
  function takesFiles(node, cls, onFiles) {
    node.addEventListener('dragover', (ev) => { if (![...ev.dataTransfer.types].includes('Files')) return; ev.preventDefault(); dragLock = true; node.classList.add(cls); });
    const end = () => { node.classList.remove(cls); dragLock = false; };
    node.addEventListener('dragleave', (ev) => { if (!node.contains(ev.relatedTarget)) end(); });
    node.addEventListener('drop', (ev) => { ev.preventDefault(); end(); const l = pathsOf(ev); if (l.length) onFiles(l); });
  }
  const W_downloads = btnW('import', 'Descargas', (e) => openStack(e, 'downloads'));
  let SHELF = [];
  const W_shelf = () => {
    const e = el('button', 'click', `${I('shelf')}<span class="cnt tabnum"></span>`); e.style.cssText = 'padding:0 8px;gap:5px;min-width:calc(var(--bar) - 10px);justify-content:center';
    e.onclick = () => openStack(e, 'shelf'); takesFiles(e, 'dropping', toShelf);
    return { el: e, update() { put($('.cnt', e), SHELF.length || ''); e.title = SHELF.length ? `Repisa: ${SHELF.length === 1 ? '1 elemento' : SHELF.length + ' elementos'}` : 'Repisa: suelta archivos aquí'; } };
  };
  const W_power = btnW('power', 'Energía', (e) => openPanel('power', e));
  const W_darkmode = btnW('contrast', 'Modo oscuro de Windows', () => setToggle('darkMode', !TOG.darkMode));
  const W_wintray = btnW('chevronUp', 'Mostrar la barra de Windows y su bandeja un momento', async () => { const ok = await api.sys.peekTaskbar(); if (!ok) toast('Solo en Windows con la barra oculta', { icon: 'desktop' }); });
  // system care widgets
  let CLEAN = null;
  async function loadClean() { try { CLEAN = await api.care.scan(true); } catch { CLEAN = null; } segs.cleaner && segs.cleaner.update(); }
  const totalClean = () => (CLEAN ? CLEAN.items.reduce((n, i) => n + (i.review ? 0 : i.bytes), 0) + ((CLEAN.recycle && CLEAN.recycle.bytes) || 0) : 0);
  const W_cleaner = infoW('spark', () => [CLEAN ? fmtBytes(totalClean()) : '—', 'para liberar'], 0, (e) => openPanel('optimize', e, { tab: 'clean' }));
  const W_usb = btnW('usb', 'Expulsar una memoria USB', (e) => openPanel('usb', e));
  // 1.14 · Claude Code usage, read from this PC's own logs (idea from Norbanner and Lucent)
  let CLAUDE = null;
  const loadClaude = async () => { try { CLAUDE = await api.claude.usage(); } catch { CLAUDE = null; } return CLAUDE; };
  const W_claude = () => {
    const w = infoW('spark', () => {
      const u = CLAUDE;
      if (!u || !u.available) return ['—', 'Claude Code', null, 'Aún no hay registros de Claude Code en esta PC'];
      return [C.fmtTokens(u.today), 'Claude hoy', null, `Hoy: ${C.fmtTokens(u.today)} tokens en ${u.todayReplies} respuestas · últimas 5 h: ${C.fmtTokens(u.last5h)} · leído de tu PC, no se envía nada`];
    }, 0, (e) => openPanel('claude', e))();
    const stop = ticker(() => { loadClaude().then(w.update); }, 90000);
    return { ...w, destroy: () => { stop(); w.destroy(); } };
  };
  // 1.14 · the app using the most memory right now (idea from Lucent's "Top RAM")
  let TOPMEM = null;
  const memTxt = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`);
  const W_topmem = () => {
    const w = infoW('chip', () => {
      const p = TOPMEM;
      if (!p) return ['—', 'Más memoria'];
      return [memTxt(p.memMB), p.name, null, `${p.title || p.name} usa ${memTxt(p.memMB)}${p.count > 1 ? ` en ${p.count} procesos` : ''} · clic para ver los procesos`];
    }, 0, () => openPanel('optimize', null, { force: true, tab: 'procs' }))();
    const load = async () => {
      try { const l = await api.care.procs(); TOPMEM = (Array.isArray(l) ? l : []).filter((x) => x && !x.protected).sort((a, b) => b.memMB - a.memMB)[0] || null; } catch { /* keep the last one */ }
      w.update();
    };
    const stop = ticker(load, 30000);
    return { ...w, destroy: () => { stop(); w.destroy(); } };
  };
  function ClaudePanel() {
    const e = el('section', 'data claudep', head('Claude Code', 'Tu uso, leído de esta PC · no se envía nada') + '<div class="pbody"><div class="empty">Leyendo tus registros…</div></div>');
    wireClose(e);
    const body = $('.pbody', e);
    loadClaude().then((u) => {
      if (!u || !u.available) { body.innerHTML = '<div class="empty">No encontré registros de Claude Code en esta PC. Aparecen en cuanto lo usas.</div>'; return; }
      const max = Math.max(1, ...u.days);
      const dayName = (i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return i === 6 ? 'Hoy' : new Intl.DateTimeFormat('es-MX', { weekday: 'short' }).format(d).replace('.', ''); };
      const ago = u.lastAt ? Math.max(0, Math.round((Date.now() - u.lastAt) / 60000)) : null;
      body.innerHTML = `<div class="cstats"><div><span>Hoy</span><b class="tabnum">${C.fmtTokens(u.today)}</b></div><div><span>Últimas 5 h</span><b class="tabnum">${C.fmtTokens(u.last5h)}</b></div><div><span>Respuestas hoy</span><b class="tabnum">${u.todayReplies}</b></div></div>` +
        `<div class="sect">Últimos 7 días</div><div class="cbars">${u.days.map((v, i) => `<div class="cb${i === 6 ? ' now' : ''}" title="${esc(C.fmtTokens(v))} tokens"><i style="height:${Math.max(3, Math.round(v / max * 100))}%"></i><span>${esc(dayName(i))}</span></div>`).join('')}</div>` +
        (u.models.length ? `<div class="sect">Modelos de hoy</div>${u.models.map((m) => `<div class="trow"><div class="tic">${I('spark')}</div><div class="tx"><div class="t">${esc(m.name)}</div></div><b class="tabnum">${C.fmtTokens(m.tokens)}</b></div>`).join('')}` : '') +
        `<div class="tip-line">${I('spark')} Cuenta entrada, salida y escritura en caché. Además leyó ${C.fmtTokens(u.todayCacheRead)} de caché hoy.${ago != null ? ` Última respuesta hace ${ago < 1 ? 'menos de un minuto' : ago + ' min'}.` : ''}</div>`;
    });
    return { el: e };
  }
  // 1.14 · desktop themes, with undo (ideas from Norbanner's desktop themes and Serpantinum's widget presets)
  async function applyDeskTheme(k) {
    const th = C.DESK_THEMES[k]; if (!th) return false;
    let before;
    try { before = await api.gadgets.theme(k); } catch (err) { toast(String((err && err.message) || err), { error: true }); return false; }
    toast(`Escritorio «${th.label}» · toca aquí para deshacer`, { icon: 'desktop', ms: 8000, onClick: async () => { await api.gadgets.replace(before); toast('Tu escritorio quedó como estaba', { icon: 'undo' }); } });
    return true;
  }
  // 1.6: the real notification area. Left click, right click (the app's own menu), double and middle click
  // reach the app exactly as from the Windows tray.
  let TRAY = [];
  const TRAY_INLINE = 6;
  const trayErr = (err) => toast(String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), { error: true });
  const trayName = (ic) => (ic.tip || '').split('\n')[0] || (ic.path || '').split(/[\\/]/).pop() || 'App';
  function trayButton(ic, big) {
    const b = el('button', 'trayic' + (big ? ' big' : ''));
    b.title = trayName(ic);
    b.setAttribute('aria-label', b.title);
    if (ic.png) { const img = new Image(); img.alt = ''; img.draggable = false; img.src = ic.png; b.append(img); } else b.innerHTML = I('spark');
    const fire = (button) => api.tray.click(ic.key, button).then((ok) => { if (!ok) toast('Esa app ya no responde en la bandeja', { error: true }); }).catch(trayErr);
    b.onclick = (ev) => { ev.stopPropagation(); fire('left'); };
    b.ondblclick = (ev) => { ev.stopPropagation(); fire('double'); };
    b.oncontextmenu = (ev) => { ev.preventDefault(); ev.stopPropagation(); fire('right'); };
    b.onauxclick = (ev) => { if (ev.button === 1) { ev.preventDefault(); fire('middle'); } };
    return b;
  }
  const W_tray = () => {
    const e = el('div', 'traybox');
    const draw = () => {
      e.innerHTML = '';
      if (!P.isWin) { e.append(el('span', 'muted', 'Bandeja')); return; }
      TRAY.slice(0, TRAY_INLINE).forEach((ic) => e.append(trayButton(ic)));
      const more = el('button', 'trayic more', I('chevronUp'));
      more.title = TRAY.length > TRAY_INLINE ? `${TRAY.length - TRAY_INLINE} iconos más` : 'Bandeja del sistema';
      more.onclick = (ev) => { ev.stopPropagation(); openPanel('tray', e); };
      e.append(more);
      requestAnimationFrame(fitDock);
    };
    draw();
    return { el: e, update: draw };
  };
  if (api.onTray) api.onTray((list) => { const next = Array.isArray(list) ? list : []; const changed = JSON.stringify(next.map((i) => [i.key, i.changed])) !== JSON.stringify(TRAY.map((i) => [i.key, i.changed])); TRAY = next; if (!changed) return; segs.tray && segs.tray.update(); if (current && current.name === 'tray') current.refresh(); });
  if (api.tray) api.tray.list().then((l) => { TRAY = Array.isArray(l) ? l : []; segs.tray && segs.tray.update(); }).catch(() => {});
  const W_devices = btnW('chip', 'Dispositivos: Bluetooth, sonido, gráficos, impresoras', (e) => openPanel('devices', e));
  const W_notifications = btnW('spark', 'Centro de notificaciones de Windows (Win+N)', () => api.sys.command('notifications'));
  const W_taskview = btnW('icons', 'Vista de tareas y escritorios virtuales (Win+Tab)', () => api.sys.command('taskView'));
  const W_spacer = () => { const e = el('div', ''); e.style.cssText = 'width:calc(var(--bar)*.6);background:transparent;padding:0'; return { el: e }; };
  const W_separator = () => { const e = el('div', ''); e.style.cssText = 'width:1px;padding:0;margin:0 2px;height:55%;align-self:center;background:var(--line)'; return { el: e }; };
  // reminders
  function remind() {
    if (!S) return;
    if (S.remindWater) { const last = +(sessionStorage.getItem('surf-water-at') || 0); if (Date.now() - last > S.waterEvery * 60000) { sessionStorage.setItem('surf-water-at', String(Date.now())); if (last) { toast('Hora de un vaso de agua 💧', { icon: 'drop', ms: 6000 }); api.notify('SurfBar', 'Hora de un vaso de agua 💧'); } } }
    if ((S.remindBreaks || S.widgets.includes('breaks')) && Date.now() - lastBreak > S.breakEvery * 60000) { lastBreak = Date.now(); toast('Pausa activa: estira y mira lejos 20 s', { icon: 'coffee', ms: 8000 }); api.notify('SurfBar', 'Pausa activa: estira y mira lejos 20 segundos'); }
  }

  // ================================================================== v1.1 panels
  function ClipboardPanel() {
    const e = el('section', 'data', head('Portapapeles', 'Solo texto · se guarda en memoria, nunca en disco') + '<div class="pbody"></div>');
    wireClose(e);
    const body = $('.pbody', e);
    async function draw() {
      if (!S.clipboardHistory) {
        body.innerHTML = `<div class="empty">El historial está apagado.<br><br><button class="btn pri on">${I('copy')}Activar historial</button></div>`;
        $('.on', body).onclick = () => setSettings({ clipboardHistory: true }).then(draw);
        return;
      }
      const list = await api.clipHistory();
      clipCount = list.length; segs.clipboard && segs.clipboard.update();
      body.innerHTML = '';
      const saveSnips = () => { if (api.snippetsSet) api.snippetsSet(D.snippets); };
      const item = (t, i, pinnedSnip) => {
        const r = el('div', 'res', `<div class="ico">${I(pinnedSnip ? 'pin' : 'copy')}</div><div class="tx"><div class="t">${esc(t.replace(/\s+/g, ' ').slice(0, 120))}</div><div class="s">${t.length} caracteres · clic para copiar</div></div><button class="iconbtn pn" title="${pinnedSnip ? 'Quitar de fijados' : 'Fijar'}">${I(pinnedSnip ? 'x' : 'pin')}</button>`);
        r.style.setProperty('--i', i); r.style.cursor = 'pointer';
        r.onclick = () => { api.copy(t); toast('Copiado', { icon: 'copy' }); closePanel(); };
        $('.pn', r).onclick = (ev) => { ev.stopPropagation(); D.snippets = pinnedSnip ? D.snippets.filter((x) => x !== t) : [t, ...D.snippets.filter((x) => x !== t)].slice(0, 50); saveSnips(); draw(); };
        body.append(r);
      };
      if (D.snippets.length) { body.append(el('div', 'sect', 'Fijados')); D.snippets.forEach((t, i) => item(t, i, true)); }
      body.append(el('div', 'sect', 'Recientes'));
      if (!list.length) body.append(el('div', 'empty', 'Copia algo y aparecerá aquí.'));
      list.forEach((t, i) => item(t, i, false));
      if (list.length) { const c = el('button', 'btn sm', `${I('trash')}Vaciar`); c.style.margin = '8px'; c.onclick = async () => { await api.clipClear(); draw(); }; body.append(c); }
    }
    draw();
    return { el: e };
  }
  function TodoPanel() {
    const e = el('section', 'data', head('Tareas', 'También: «tarea pagar la luz»') + `<div class="pbody"><form class="addform" style="border:0;padding:4px 6px 8px"><div class="row"><input class="field ti" placeholder="Nueva tarea…" maxlength="140"><button class="btn pri sm">${I('plus')}</button></div></form><div class="tl"></div></div>`);
    wireClose(e);
    const tl = $('.tl', e), input = $('.ti', e);
    const save = () => { api.setData('todos', D.todos); segs.todo && segs.todo.update(); };
    function draw() {
      tl.innerHTML = D.todos.length ? '' : '<div class="empty">Nada pendiente. ✨</div>';
      [...D.todos.filter((x) => !x.done), ...D.todos.filter((x) => x.done)].forEach((t, i) => {
        const r = el('div', 'trow' + (t.done ? '' : ' on'), `<button class="sw2${t.done ? ' on' : ''}" style="width:22px;height:22px;border-radius:7px" title="Hecha"></button><div class="tx"><div class="t" style="${t.done ? 'text-decoration:line-through;opacity:.5' : ''}">${esc(t.text)}</div>${t.due ? `<div class="s">${t.due === ymd(new Date()) ? 'Hoy' : t.due < ymd(new Date()) ? 'Vencida · ' + relDay(t.due) : relDay(t.due)}</div>` : ''}</div><button class="iconbtn del">${I('x')}</button>`);
        r.style.setProperty('--i', i);
        const sw2 = $('.sw2', r); sw2.style.setProperty('--x', '0'); sw2.classList.add('chk');
        sw2.onclick = () => { t.done = !t.done; save(); draw(); };
        $('.del', r).onclick = () => { D.todos = D.todos.filter((x) => x !== t); save(); draw(); };
        tl.append(r);
      });
    }
    $('form', e).onsubmit = (ev) => { ev.preventDefault(); const v = input.value.trim(); if (!v) return; D.todos.unshift({ id: crypto.randomUUID(), text: v, done: false, at: Date.now() }); input.value = ''; save(); draw(); };
    draw();
    return { el: e, focus: () => input.focus() };
  }
  function PowerPanel() {
    const e = el('section', 'data', head('Energía', 'Te pide confirmación') + '<div class="pbody"><div class="kpis pw"></div></div>');
    wireClose(e);
    [['sleep', 'moon', 'Suspender'], ['restart', 'undo', 'Reiniciar'], ['shutdown', 'power', 'Apagar'], ['signout', 'lock', 'Cerrar sesión']].forEach(([cmd, ic, label]) => {
      const b = el('button', 'kpi', `<div style="color:var(--accent)">${I(ic)}</div><div class="v" style="font-size:15px;margin-top:8px">${label}</div>`);
      b.style.textAlign = 'left';
      b.onclick = () => runAction({ type: 'power', cmd });
      $('.pw', e).append(b);
    });
    return { el: e };
  }
  function HelpPanel() {
    const groups = [
      ['Ajustes del dock', ['ponlo rosa', 'radio de esquinas 100', 'dock size 70', 'lupa 2.5x', 'opacidad 60', 'tema claro', 'dock arriba', 'reset']],
      ['Perfiles', ['guarda perfil trabajo', 'perfil trabajo', 'perfiles', 'borra perfil trabajo']],
      ['Sistema nuevo', ['sistemas', 'sistema violeta', 'sistema lino', 'mi aspecto', 'barra superior', 'archivos', 'lanzador', 'vista general', 'pantalla de descanso']],
      ['Ventanas', ['ventanas', 'mitad izquierda', 'dos tercios', 'columna de lectura', 'acomodar ventanas', 'deshacer ventanas', 'solo esta ventana', 'siempre encima', 'transparencia ventana 80', 'guarda ventanas como trabajo', 'escena trabajo']],
      ['Escritorio y Claude', ['escritorio enfoque', 'tema de escritorio panel', 'temas de escritorio', 'uso de claude']],
      ['Sistema', ['brillo 60', 'volumen 30', 'wifi off', 'apaga el bluetooth', 'mute', 'modo oscuro', 'bloquear', 'captura', 'apagar', 'reiniciar', 'suspender', 'bandeja', 'importar barra']],
      ['Configuración de Windows', ['pantalla', 'sonido', 'windows update', 'fondo de pantalla', 'impresoras', 'almacenamiento', 'apps de inicio', 'privacidad']],
      ['Respuestas', ['12*8.5', '15% de 200', '30% de descuento en 500', '100 usd a mxn', '10 km a millas', 'hora en tokio', 'días hasta navidad', 'hoy + 30 dias', 'edad 15/06/1990', 'propina 15% de 480', 'dividir 900 entre 4', 'de 80 a 100', '#ff0080 a rgb']],
      ['Herramientas', ['contraseña 20', 'uuid', 'volado', 'dado', 'aleatorio entre 1 y 50', 'base64 hola', 'mayúsculas hola', 'contar palabras …', 'mi ip', 'ping']],
      ['Web', ['youtube lofi', 'mapa cafeterías', 'wiki surf', 'traduce hola al ingles', 'github electron', 'noticias tecnología', 'amazon audífonos', 'spotify jazz']],
      ['Productividad', ['tarea mañana pagar la luz', 'nota comprar leche', 'evento mañana 5pm dentista', 'temporizador 10', 'pomodoro', 'cronómetro', 'agua', 'pausa activa', 'portapapeles']],
      ['Escritorio y optimización', ['ordenar escritorio', 'deshacer orden', 'fondo olas', 'fondo aurora', 'quitar fondo animado', 'limpiar', 'procesos', 'apps al iniciar', 'alto rendimiento', 'expulsar usb']],
      ['Liquid · tu música', ['conectar mi cuenta de liquid', 'sincroniza liquid', 'liquid', 'liquid tame impala', 'escucha bad bunny', 'pon after dark en liquid', 'música aleatoria', 'siguiente canción', 'pausa']],
      ['Gadgets de escritorio', ['gadget reloj grande', 'gadget clima', 'pon una nota en el escritorio', 'post-it llamar a Ana', 'gadget hábitos', 'gadget fotos', 'oculta los gadgets', 'gadgets']],
      ['Números y dinero (1.5)', ['255 a hex', '0xff', '2026 a romano', 'MCMXC', 'es primo 97', 'factoriza 360', 'promedio 4 8 15', 'mcd 12 18', 'prestamo 100000 12% 24 meses', 'interes compuesto 1000 8% 10 anos', 'imc 70 1.75']],
      ['Tiempo y texto (1.5)', ['3:45 + 1:30', 'de 9:00 a 17:30', 'dias entre 1/3 y 15/4', 'timestamp', 'lorem 40', 'al reves hola', 'titulo el gran viaje', 'slug Hola Mundo', 'elige pizza, tacos o sushi', 'tiempo de lectura …']],
      ['Accesibilidad', ['texto más grande', 'texto más pequeño', 'alto contraste', 'atajos']],
      ['Apps y archivos', ['vsc', 'chrome', 'vacaciones', 'descargas', 'papelera']],
    ];
    const e = el('section', 'settings', head('Qué puedes pedirle a SurfBar', 'Haz clic en un ejemplo para probarlo') + `<div class="pbody" style="padding:4px 16px 16px">${groups.map(([g, xs]) => `<div class="sect">${esc(g)}</div><div class="chips">${xs.map((x) => `<button class="chip-btn" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`).join('')}</div>`);
    wireClose(e);
    $$('.chip-btn', e).forEach((b) => { b.onclick = () => openPanel('search', segs.search && segs.search.el, { force: true, query: b.dataset.q.replace(' …', '') }); });
    return { el: e };
  }
  function KeysPanel() {
    const hk = (P.hotkey || S.hotkey || 'Alt+Space').replace('Control', 'Ctrl');
    const keys = [
      ['En cualquier lugar', [[hk, 'Abrir la búsqueda'], ['Ctrl+Alt+1…9', 'Abrir la app anclada 1…9'], ['Ctrl+Alt+G', 'Mostrar u ocultar los gadgets'], ['Ctrl+Alt+H', 'Mostrar u ocultar el dock'], ['Ctrl+Alt+M', 'Silenciar el micrófono'], ['Ctrl+Alt+Shift+R', 'Devolver la barra de Windows'], ['Windows', 'Inicio de SurfBar (si reemplaza la barra)']]],
      ['Ventanas y vistas', [['Ctrl+Alt+F', 'Archivos'], ['Ctrl+Alt+A', 'Lanzador'], ['Ctrl+Alt+O', 'Vista general'], ['Ctrl+Alt+← →', 'Mitad, tercio y dos tercios'], ['Ctrl+Alt+↑ ↓', 'Llenar o centrar'], ['Ctrl+Alt+Retroceso', 'Deshacer el acomodo'], ['Ctrl+Alt+T', 'Fijar encima']]],
      ['En Archivos', [['Ctrl+K', 'Hacer cualquier cosa escribiéndola'], ['Ctrl+J', 'PowershellSurf'], ['Espacio', 'Vista rápida'], ['Ctrl+1…4', 'Cuadrícula, lista, columnas, galería'], ['F2', 'Renombrar uno o varios'], ['F6', 'Dos paneles'], ['Ctrl+T / Ctrl+W', 'Abrir o cerrar pestaña'], ['Ctrl+Mayús+T', 'Reabrir la pestaña cerrada'], ['Ctrl+I', 'Invertir lo elegido'], ['Ctrl+L', 'Escribir una ruta'], ['Ctrl+Z', 'Deshacer']]],
      ['En la búsqueda', [['↑ ↓', 'Moverte por los resultados'], ['Enter', 'Ejecutar el resultado'], ['Ctrl+1…9', 'Ejecutar el resultado 1…9'], ['↑ con la caja vacía', 'Repetir lo último'], ['Esc', 'Cerrar']]],
      ['En el Inicio', [['Flechas', 'Moverte por las apps'], ['Enter', 'Abrir'], ['Escribir', 'Buscar directo']]],
      ['En los gadgets', [['Arrastrar', 'Moverlo (se alinea solo)'], ['Clic derecho', 'Tamaño, siempre visible, colores, quitar'], ['Doble clic', 'Abrir el panel completo (sistema, tiempo en pantalla)'], ['Teclas', 'La calculadora acepta el teclado y Ctrl+C']]],
    ];
    const e = el('section', 'settings', head('Atajos de teclado', 'SurfBar se puede usar sin ratón') + `<div class="pbody" style="padding:4px 16px 16px">${keys.map(([g, xs]) => `<div class="sect">${esc(g)}</div>${xs.map(([k, d]) => `<div class="srow"><div class="tx"><div class="t">${esc(d)}</div></div><kbd class="kbd">${esc(k)}</kbd></div>`).join('')}`).join('')}</div>`);
    wireClose(e);
    return { el: e };
  }
  function ReplacePanel() {
    const e = el('section', 'welcome', `<img class="logo" src="logo.svg" alt=""><h2>¿Una sola barra?</h2><p>Ahora mismo ves la barra de Windows y SurfBar. SurfBar puede ocupar su lugar: las ventanas maximizadas y el escritorio se acomodan encima del dock, y la tecla Windows abre el Inicio de SurfBar.</p><ul>
      <li style="--i:0">${I('desktop')}<span>La barra de Windows vuelve al instante si sales de SurfBar o lo desinstalas</span></li>
      <li style="--i:1">${I('start')}<span>El Inicio original sigue a un clic dentro del Inicio de SurfBar</span></li>
      <li style="--i:2">${I('chevronUp')}<span>¿Necesitas la bandeja de iconos? Escribe <b>bandeja</b> o usa el widget «Bandeja de Windows»</span></li></ul>
      <div style="display:flex;gap:8px;justify-content:center"><button class="btn pri yes">${I('check')}Sí, una sola barra</button><button class="btn no">Mantener las dos</button></div>`);
    $('.yes', e).onclick = () => { setSettings({ hideTaskbar: true, taskbarAsked: true }); closePanel(); toast('Listo: una sola barra · se restaura al salir', { icon: 'desktop', ms: 4000 }); };
    $('.no', e).onclick = () => { setSettings({ taskbarAsked: true }); closePanel(); toast('Puedes cambiarlo en Ajustes → Sistema', { icon: 'gear' }); };
    return { el: e, cleanup: () => { if (!S.taskbarAsked) setSettings({ taskbarAsked: true }); } };
  }

  // Wallpaper style cards (.wcard2): live previews; «Tu fondo» shows your own wallpaper picture.
  const wallCardsHtml = (w) => `<div class="wgrid">${SurfWall.STYLES.map(([k, l]) => `<button class="wcard2${w.enabled && w.style === k ? ' sel' : ''}" data-s="${k}" aria-pressed="${w.enabled && w.style === k}"><canvas></canvas><span>${l}</span></button>`).join('')}</div>`;
  function wireWallCards(box, previews, redraw) {
    $$('.wcard2', box).forEach((b) => {
      const cv = $('canvas', b);
      if (b.dataset.s === 'photo') { const own = GLASS && (GLASS.own || (S.wallpaper.style !== 'gallery' && GLASS.url)); if (own) cv.style.background = `center/cover no-repeat url("${own}")`; else cv.classList.add('nophoto'); }
      else previews.push(SurfWall.create(cv, { style: b.dataset.s, accent: S.accent, scale: 1, clock: false }));
      b.onclick = () => setSettings({ wallpaper: { ...S.wallpaper, style: b.dataset.s, enabled: true } }).then(redraw);
    });
  }

  // ---------- Galería: 35 drawn wallpapers + your own pictures
  const galThumbs = new Map(); // id -> data URL, drawn once per session
  let galMine = [];
  const setPic = (pic) => setSettings({ wallpaper: { ...S.wallpaper, enabled: true, style: 'gallery', pic } });
  const toJpeg = async (cv) => new Uint8Array(await (await new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('No se pudo guardar la imagen'))), 'image/jpeg', 0.93))).arrayBuffer());
  const galCard = (id, name, sel, mine) => `<div class="gitem${sel ? ' sel' : ''}" data-pic="${id}"><button class="gpick" title="${esc(name)}" aria-label="${esc(name)}" aria-pressed="${sel}"><img alt="" draggable="false"><span>${esc(name)}</span></button>${mine ? `<button class="iconbtn gdel" title="Quitar de la galería" aria-label="Quitar ${esc(name)} de la galería">${I('trash')}</button>` : ''}</div>`;
  const galleryHtml = (w) => {
    const on = (id) => w.enabled && w.style === 'gallery' && w.pic === id;
    return `<div class="ggrid"><button class="gadd">${I('plus')}<span>Agregar imágenes</span></button><input type="file" class="gfile" accept="image/*" multiple hidden>` +
      galMine.map((x, i) => galCard(x.id, `Tu imagen ${i + 1}`, on(x.id), true)).join('') +
      SurfGallery.LIST.map((x) => galCard('art:' + x.id, x.name, on('art:' + x.id))).join('') + '</div>';
  };
  async function addPictures(list) { // big pictures are scaled to 4K at most; the originals are not touched
    let last = null, bad = 0;
    for (const file of list) {
      try {
        const bmp = await createImageBitmap(file), k = Math.min(1, 3840 / bmp.width, 3840 / bmp.height), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
        const g = cv.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
        last = await api.gallery.add(await toJpeg(cv));
      } catch (e) { console.warn('gallery', e.message); bad++; }
    }
    if (bad) toast(bad === 1 ? 'Una imagen no se pudo agregar' : `${bad} imágenes no se pudieron agregar`, { error: true });
    return last;
  }
  function wireGallery(box, redraw) {
    const items = $$('.gitem', box), img = (it) => $('img', it);
    items.forEach((it) => {
      const id = it.dataset.pic, m = galMine.find((x) => x.id === id);
      if (m) img(it).src = m.thumb; else if (galThumbs.has(id)) img(it).src = galThumbs.get(id);
      $('.gpick', it).onclick = () => setPic(id).then(redraw);
      const del = $('.gdel', it);
      if (del) del.onclick = async () => { await api.gallery.remove(id); galMine = galMine.filter((x) => x.id !== id); toast('Imagen quitada de la galería', { icon: 'trash' }); redraw(); };
    });
    const todo = items.filter((it) => !img(it).getAttribute('src')), cv = document.createElement('canvas');
    const step = () => { // a few per frame, so Ajustes opens at once
      if (!box.isConnected) return;
      todo.splice(0, 3).forEach((it) => { const id = it.dataset.pic; if (SurfGallery.draw(cv, id.slice(4), 320, 200)) { galThumbs.set(id, cv.toDataURL('image/jpeg', 0.86)); img(it).src = galThumbs.get(id); } });
      if (todo.length) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    const inp = $('.gfile', box);
    let held = false;
    const free = () => { if (held) { held = false; setTimeout(() => holdBlur--, 400); } };
    $('.gadd', box).onclick = () => { if (!held) { held = true; holdBlur++; } inp.click(); }; // the file window must not close Ajustes
    inp.addEventListener('cancel', free);
    inp.onchange = async () => { const files = [...inp.files]; free(); const last = await addPictures(files); if (last) { await loadMine(); await setPic(last); redraw(); } };
  }
  async function loadMine() { try { galMine = await api.gallery.mine(); } catch (e) { console.warn('gallery', e.message); } return galMine.length; }
  // the desktop asks for a drawn wallpaper at its real size
  if (api.onGalleryNeed) api.onGalleryNeed(async ({ id, w, h }) => {
    try { const cv = document.createElement('canvas'); if (SurfGallery.draw(cv, id, w, h)) await api.gallery.art(id, w, h, await toJpeg(cv)); } catch (e) { api.reportError('gallery ' + e.message); }
  });

  // ---------- Escritorio: animated wallpaper + tidy desktop
  function DesktopPanel(opts) {
    const e = el('section', 'settings deskp', head('Escritorio', 'Iconos, zonas, orden y fondo animado') + '<div class="pbody"></div>');
    wireClose(e);
    const body = $('.pbody', e);
    const previews = [];
    function draw() {
      previews.splice(0).forEach((p) => p.destroy());
      const w = S.wallpaper;
      body.innerHTML = `<div class="sect">Fondo animado</div>
        <div class="srow"><div class="tx"><div class="t">Activar el fondo animado</div><div class="s">${P.isWin ? 'No cambia tu fondo de pantalla: se dibuja detrás de los iconos y se pausa cuando una ventana lo tapa' : 'Solo en Windows'}</div></div><button class="sw2 wpon${w.enabled ? ' on' : ''}"></button></div>
        ${wallCardsHtml(w)}
        <div class="srow"><div class="tx"><div class="t">Galería de fondos</div><div class="s">35 fondos minimalistas y tus propias imágenes</div></div><button class="btn sm dgal">${I('image')}Abrir</button></div>
        <div class="srow"><div class="tx"><div class="t">Visualizador de audio</div><div class="s">Barras abajo de la pantalla que bailan con lo que suena</div></div><button class="sw2 wpviz${w.viz ? ' on' : ''}"></button></div>
        <div class="srow"><div class="tx"><div class="t">Reloj grande en el escritorio</div></div><button class="sw2 wpclock${w.clock ? ' on' : ''}"></button></div>
        <div class="srow"><div class="tx"><div class="t">Pausar con batería</div><div class="s">Ahorra energía en portátiles</div></div><button class="sw2 wpbat${w.battery ? ' on' : ''}"></button></div>
        <div class="srow"><div class="tx"><div class="t">Velocidad</div></div><div class="slider"><input type="range" class="wpspd" min="0.25" max="3" step="0.25" value="${w.speed}" style="--p:${((w.speed - 0.25) / 2.75) * 100}%"><span class="v">${w.speed}×</span></div></div>
        <div class="srow"><div class="tx"><div class="t">Efecto vidrio del dock</div><div class="s">Tu fondo, desenfocado, detrás de la barra</div></div><button class="sw2 glassw${S.glass ? ' on' : ''}"></button></div>
        <div class="sect" data-id="organize">Ordenar el escritorio</div>
        <div class="orgbox"><div class="empty" style="padding:12px">Calculando…</div></div>
        <div class="sect" data-id="icons">Iconos del escritorio</div>
        <div class="srow"><div class="tx"><div class="t">Mostrar los iconos</div><div class="s">Oculta todos para un escritorio limpio; tus archivos no se mueven</div></div><button class="sw2 dicons${TOG.desktopIcons !== false ? ' on' : ''}"></button></div>
        <div class="dview"><div class="empty" style="padding:10px">Leyendo el escritorio…</div></div>`;
      wireWallCards(body, previews, draw);
      $('.dgal', body).onclick = () => openPanel('settings', null, { tab: 'look', focus: 'gallery', force: true });
      const tog = (cls, key) => { $(cls, body).onclick = () => setSettings({ wallpaper: { ...S.wallpaper, [key]: !S.wallpaper[key] } }).then(draw); };
      tog('.wpon', 'enabled'); tog('.wpclock', 'clock'); tog('.wpbat', 'battery');
      $('.wpviz', body).onclick = () => setSettings({ wallpaper: { ...S.wallpaper, viz: !S.wallpaper.viz, ...(S.wallpaper.viz ? {} : { enabled: true, style: S.wallpaper.enabled ? S.wallpaper.style : 'photo' }) } }).then(draw);
      const spd = $('.wpspd', body);
      spd.oninput = () => { spd.style.setProperty('--p', ((spd.value - 0.25) / 2.75) * 100 + '%'); spd.nextElementSibling.textContent = spd.value + '×'; };
      spd.onchange = () => setSettings({ wallpaper: { ...S.wallpaper, speed: +spd.value } });
      $('.glassw', body).onclick = () => setSettings({ glass: !S.glass }).then(draw);
      $('.dicons', body).onclick = () => setToggle('desktopIcons', TOG.desktopIcons === false).then(() => setTimeout(draw, 300));
      drawOrganize(); drawView();
      if (opts.focus === 'organize') { const s2 = $('[data-id="organize"]', body); if (s2) s2.scrollIntoView({ block: 'start' }); opts.focus = null; }
    }
    // icon size, auto arrange and grid: the same options as right-click > View on the desktop
    async function drawView() {
      const box = $('.dview', body); if (!box) return;
      let v = null; try { v = await api.desk.view(); } catch { /* not on Windows */ }
      if (!v) { box.innerHTML = '<div class="s muted" style="padding:4px 6px;font-size:12px">Tamaño y orden de los iconos: solo en Windows.</div>'; return; }
      const sizes = [['s', 'Pequeños'], ['m', 'Medianos'], ['l', 'Grandes'], ['xl', 'Enormes']];
      box.innerHTML = `<div class="srow"><div class="tx"><div class="t">Tamaño de los iconos</div></div><div class="segctl dsz">${sizes.map(([k, l]) => `<button data-v="${k}" class="${v.size === k ? 'sel' : ''}">${l}</button>`).join('')}</div></div>
        <div class="srow"><div class="tx"><div class="t">Organizar automáticamente</div><div class="s">Windows los acomoda en columnas y no deja huecos</div></div><button class="sw2 daa${v.autoArrange ? ' on' : ''}"></button></div>
        <div class="srow"><div class="tx"><div class="t">Alinear a la cuadrícula</div><div class="s">Al soltar un icono, cae en su casilla</div></div><button class="sw2 dgr${v.grid ? ' on' : ''}"></button></div>
        <div class="srow"><div class="tx"><div class="t">Zonas</div><div class="s">Un recuadro en el escritorio con el contenido de una carpeta: tus accesos agrupados, a un clic (o doble clic, como prefieras)</div></div><button class="btn sm dzn">${I('folder')}Agregar zona</button></div>
        ${v.saved ? `<div style="padding:4px 2px 2px"><button class="btn sm drs">${I('undo')}Volver a como estaba</button></div>` : ''}`;
      $('.dzn', box).onclick = async () => { try { await api.gadgets.add('zone'); toast('Zona en el escritorio: elige su carpeta', { icon: 'folder' }); } catch (err) { toast(cleanErr(err), { error: true }); } };
      const set = async (patch) => { try { await api.desk.setView(patch); } catch (err) { toast(cleanErr(err), { error: true }); } setTimeout(drawView, 250); };
      $$('.dsz button', box).forEach((b) => { b.onclick = () => set({ size: b.dataset.v }); });
      $('.daa', box).onclick = () => set({ autoArrange: !v.autoArrange });
      $('.dgr', box).onclick = () => set({ grid: !v.grid });
      const rs = $('.drs', box); if (rs) rs.onclick = async () => { await api.desk.resetView(); toast('Iconos del escritorio como estaban', { icon: 'undo' }); drawView(); };
    }
    async function drawOrganize() {
      const box = $('.orgbox', body);
      let p, undoN = 0;
      try { [p, undoN] = await Promise.all([api.desk.plan(), api.desk.canUndo()]); } catch { box.innerHTML = '<div class="empty">No pude leer el escritorio.</div>'; return; }
      const groups = Object.entries(p.groups || {});
      box.innerHTML = `<div class="s muted" style="padding:2px 4px 8px;font-size:12px">${p.moves.length ? `${p.moves.length} archivos sueltos se moverían a carpetas por tipo. Los accesos directos y las carpetas no se tocan.` : 'Tu escritorio ya está ordenado ✨'}</div>
        ${groups.length ? `<div class="chips" style="padding:0 2px 10px">${groups.map(([k, n]) => `<span class="chip-btn" style="cursor:default">${esc(k)} · ${n}</span>`).join('')}</div>` : ''}
        <div style="display:flex;gap:8px">${p.moves.length ? `<button class="btn pri sm org">${I('desktop')}Ordenar ahora</button>` : ''}${undoN ? `<button class="btn sm und">${I('undo')}Deshacer el último orden (${undoN})</button>` : ''}</div>`;
      const org = $('.org', box); if (org) org.onclick = async () => { const n = await api.desk.organize(); toast(`${n} archivos ordenados en carpetas`, { icon: 'desktop' }); drawOrganize(); };
      const und = $('.und', box); if (und) und.onclick = async () => { const n = await api.desk.undo(); toast(`${n} archivos regresaron a su lugar`, { icon: 'undo' }); drawOrganize(); };
    }
    draw();
    return { el: e, cleanup: () => previews.forEach((p) => p.destroy()), onSettings: () => {} };
  }

  // ---------- Optimizar: what can be freed, what opens with Windows, what is heavy now, and what SurfBar itself costs
  function OptimizePanel(opts) {
    let tab = opts.tab || 'summary', turn = 0, stop = null, job = false, sort = 'memMB';
    const e = el('section', 'settings optp', head('Optimizar', 'Todo lo que ves aquí está medido en tu PC') + '<div class="otabs segctl" role="tablist"></div><div class="pbody"></div>');
    wireClose(e);
    const tabsEl = $('.otabs', e), body = $('.pbody', e), care = api.care;
    const TABS = [['summary', 'Resumen'], ['clean', 'Limpieza'], ['startup', 'Al iniciar'], ['procs', 'Procesos'], ['tweaks', 'Ajustes'], ['power', 'Energía'], ['disks', 'Discos'], ['surf', 'SurfBar']];
    tabsEl.innerHTML = TABS.map(([k, l]) => `<button role="tab" data-t="${k}">${l}</button>`).join('');
    const open = (t) => { tab = t; draw(); };
    $$('button', tabsEl).forEach((b) => { b.onclick = () => open(b.dataset.t); });
    const note = (t) => `<div class="onote">${t}</div>`, wait = (t) => { body.innerHTML = `<div class="empty">${t}</div>`; };
    const row = (t, s, end, cls = '') => `<div class="srow ${cls}"><div class="tx"><div class="t">${t}</div><div class="s">${s}</div></div>${end}</div>`;
    const sw = (on, attrs, label) => `<button class="sw2${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" ${attrs}></button>`;
    const flip = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-checked', on); };
    const oops = (err) => toast(cleanErr(err), { error: true });
    const n1 = (n, one, many) => `${n.toLocaleString('es-MX')} ${n === 1 ? one : many}`;
    // Windows' own questions take the focus: they must not close this panel
    const held = async (fn) => { holdBlur++; try { return await fn(); } finally { setTimeout(() => holdBlur--, 400); } };
    const change = async (...a) => { try { if (await care.change(...a)) return true; toast('Windows no aceptó el cambio', { error: true }); } catch (err) { oops(err); } return false; };
    const off = care.progress((p) => { const s = $('.prog', body); if (s) s.textContent = `${p.label} · ${n1(p.checked || 0, 'archivo revisado', 'archivos revisados')}`; });
    // a long read: says where it is and can be cancelled
    async function reading(title, fn) {
      body.innerHTML = `<div class="empty"><b>${title}</b><span class="prog">Solo lee, no borra nada</span><button class="btn sm">Cancelar</button></div>`; $('.btn', body).onclick = () => care.cancel();
      job = true; try { return await fn(); } finally { job = false; }
    }
    const cleaned = (r) => { if (r.cancelled && !r.removed && !r.recycled) return toast('No se borró nada'); toast([r.removed ? `Liberaste ${fmtBytes(r.freed)}` : '', r.recycled ? `${n1(r.recycled, 'instalador', 'instaladores')} en la papelera` : '', r.skipped ? `${n1(r.skipped, 'archivo en uso se dejó', 'archivos en uso se dejaron')}` : ''].filter(Boolean).join(' · ') || 'No había nada que borrar', { icon: 'spark', ms: 6000 }); };

    const views = {
      async summary(live) {
        const log = async () => {
          const h = (await care.state()).history || [], box = $('.olog', body); if (!live() || !box) return;
          const val = (v) => v === true ? 'activado' : v === false ? 'desactivado' : ({ auto: 'automático', light: 'ligero', full: 'completo', off: 'nunca', weekly: 'cada semana', monthly: 'cada mes' })[v] || 'cambiado';
          box.innerHTML = h.length ? '<div class="sect">Lo último que hiciste</div>' + h.map((x) => row(esc(x.label), `${new Date(x.time).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })} · ${x.kind ? `${x.kind === 'plan' ? 'cambiado' : `antes ${val(x.before)}, ahora ${val(x.after)}`}${x.undone ? ' · deshecho' : ''}` : `${fmtBytes(x.freed || 0)} borrados${x.before != null && x.after != null ? ` · disco: ${fmtBytes(x.before)} libres antes, ${fmtBytes(x.after)} después` : ''}`}`, x.kind && !x.undone ? `<button class="btn sm un" data-id="${esc(x.id)}">${I('undo')}Deshacer</button>` : '')).join('') : '';
          $$('.un', box).forEach((b) => { b.onclick = async () => { b.disabled = true; if (!await care.undo(b.dataset.id).catch(() => false)) toast('Ya cambió desde entonces: no lo toqué', { error: true }); log(); }; });
        };
        body.innerHTML = `<div class="empty"><b>Mira qué ocupa y qué frena tu PC</b><span>Analizar solo lee. Tú eliges qué hacer con lo que encuentre.</span><button class="btn pri an">${I('spark')}Analizar</button></div><div class="olog"></div>`; log();
        $('.an', body).onclick = async () => {
          const safe = (p) => p.catch(() => null);
          const [scan, start, procs, disks, tw] = await reading('Analizando…', () => Promise.all([safe(care.scan()), safe(care.startup()), safe(care.procs()), safe(care.disks()), safe(care.tweaks())])); if (!live()) return;
          if (scan?.cancelled) return draw();
          const found = [], add = (weight, t, s, o) => found.push({ weight, t, s, ...o });
          for (const d of disks || []) if (d.total && d.free / d.total < .1) add(1e15, `Al disco ${esc(d.letter)} le quedan ${fmtBytes(d.free)}`, `${Math.round(100 - d.free / d.total * 100)}% ocupado. Los archivos grandes son lo que más libera.`, { go: 'disks' });
          const ids = (scan?.items || []).filter((i) => !i.review && !i.dev && i.bytes > 0), total = ids.reduce((n, i) => n + i.bytes, 0);
          if (total) add(total, `${fmtBytes(total)} en temporales y cachés`, esc(ids.slice().sort((a, b) => b.bytes - a.bytes).slice(0, 4).map((i) => i.label).join(', ')) + '. Restos de más de un día y cachés que se crean otra vez.', { act: 'clean', on: true });
          if (scan?.recycle?.items) add(scan.recycle.bytes || 0, `${fmtBytes(scan.recycle.bytes || 0)} en la papelera`, n1(scan.recycle.items, 'elemento', 'elementos'), { go: 'clean' });
          const heavy = (procs || []).filter((p) => !p.protected && (p.cpu >= 20 || p.memMB >= 1500)).sort((a, b) => (b.cpu || 0) - (a.cpu || 0) || b.memMB - a.memMB)[0];
          if (heavy) add(5e8, `${esc(heavy.title || heavy.name)} usa ${fmtBytes(heavy.memMB * 1048576)} de memoria${heavy.cpu != null ? ` y ${heavy.cpu}% del procesador` : ''}`, 'Es la app más pesada en este momento.', { go: 'procs' });
          const auto = (start || []).filter((x) => x.enabled && x.editable); if (auto.length) add(4e8, `${n1(auto.length, 'app abre', 'apps abren')} junto con Windows`, esc(auto.slice(0, 5).map((x) => x.name).join(', ')), { go: 'startup' });
          if (tw?.transparency) add(3, 'Transparencias de Windows encendidas', 'Apagarlas le quita trabajo a la tarjeta gráfica.', { act: 'transparency' });
          if (tw?.animations) add(2, 'Animaciones de Windows encendidas', 'Sin ellas las ventanas aparecen al instante.', { act: 'animations' });
          if (tw && tw.gameMode === false) add(1, 'Modo de juego apagado', 'Encendido, Windows da prioridad al juego.', { act: 'gameMode' });
          found.sort((a, b) => b.weight - a.weight);
          body.innerHTML = (found.length ? found.map((f, i) => row(f.t, f.s, f.go ? `<button class="btn sm" data-go="${f.go}">Ver</button>` : sw(f.on, `data-f="${i}"`, 'Elegir: ' + f.t))).join('') : '<div class="empty"><b>Todo en orden</b><span>No encontré nada que valga la pena cambiar.</span></div>')
            + `<div class="ogo">${found.some((f) => f.act) ? `<button class="btn pri ap">${I('check')}Aplicar lo elegido</button>` : ''}<button class="btn re">Analizar otra vez</button></div><div class="olog"></div>`; log();
          const paint = () => { const b = $('.ap', body); if (b) b.disabled = !found.some((f) => f.act && f.on); }; paint();
          $$('[data-go]', body).forEach((b) => { b.onclick = () => open(b.dataset.go); });
          $$('[data-f]', body).forEach((b) => { b.onclick = () => { const f = found[+b.dataset.f]; f.on = !f.on; flip(b, f.on); paint(); }; });
          $('.re', body).onclick = () => { draw(); $('.an', body)?.click(); };
          const ap = $('.ap', body); if (ap) ap.onclick = async () => {
            ap.disabled = true; ap.textContent = 'Aplicando…';
            for (const f of found.filter((x) => x.act && x.on)) if (f.act === 'clean') { try { cleaned(await held(() => care.clean(ids.map((i) => i.id)))); } catch (err) { oops(err); } } else if (await change('tweak', f.act, f.act === 'gameMode')) toast('Listo. Puedes deshacerlo aquí abajo.', { icon: 'check' });
            loadClean(); if (live()) draw();
          };
        };
      },
      async clean(live) {
        let r; try { r = await reading('Analizando…', () => care.scan()); } catch (err) { if (live()) wait(esc(cleanErr(err))); return; } if (!live()) return;
        if (r.cancelled) { body.innerHTML = '<div class="empty"><b>Análisis cancelado</b><button class="btn sm">Analizar otra vez</button></div>'; $('.btn', body).onclick = draw; return; }
        CLEAN = r; segs.cleaner && segs.cleaner.update();
        // developer caches and installers are never chosen for you
        const sel = new Set(r.items.filter((i) => i.bytes > 0 && !i.dev && !i.review).map((i) => i.id)), size = new Map(r.items.flatMap((i) => i.review ? i.review.map((f) => [f.id, f.bytes]) : [[i.id, i.bytes]]));
        const main = r.items.filter((i) => !i.review && !i.dev).sort((a, b) => b.bytes - a.bytes), dev = r.items.filter((i) => i.dev), rev = r.items.flatMap((i) => i.review || []).sort((a, b) => b.bytes - a.bytes);
        const line = (i) => row(esc(i.label), esc(i.note || `${i.desc} · ${n1(i.files, 'archivo', 'archivos')} de más de 1 día · ${i.after || ''}`), `<b class="tabnum">${i.note ? '' : fmtBytes(i.bytes)}</b>${sw(sel.has(i.id), `data-id="${esc(i.id)}"${i.bytes ? '' : ' disabled'}`, i.label)}`, i.bytes ? '' : 'off');
        body.innerHTML = main.map(line).join('')
          + (r.recycle ? row('Papelera de reciclaje', `${n1(r.recycle.items, 'elemento', 'elementos')} · Windows te pregunta antes de vaciarla`, `<b class="tabnum">${fmtBytes(r.recycle.bytes || 0)}</b><button class="btn sm bin"${r.recycle.items ? '' : ' disabled'}>${I('trash')}Vaciar</button>`) : '')
          + (dev.length ? '<div class="sect">Para desarrolladores</div>' + dev.map(line).join('') : '')
          + (rev.length ? '<div class="sect">Instaladores viejos en Descargas · van a la papelera</div>' + rev.map((f) => row(esc(f.name), 'De hace más de 30 días', `<b class="tabnum">${fmtBytes(f.bytes)}</b>${sw(false, `data-id="${esc(f.id)}"`, f.name)}`)).join('') : '')
          + `<div class="sect">Limpieza automática</div>${row('Limpiar sin preguntar', 'Solo miniaturas e iconos viejos, cuando no estés usando la PC', `<div class="segctl au">${[['off', 'Nunca'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes']].map(([k, l]) => `<button data-k="${k}" class="${S.autoClean === k ? 'sel' : ''}">${l}</button>`).join('')}</div>`)}
          <div class="ogo stick"><button class="btn pri go">${I('spark')}<span></span></button><span class="onote">No toca contraseñas, historial ni sesiones. Lo que esté en uso se salta.</span></div>`;
        const go = $('.go', body), paint = () => { const t = [...sel].reduce((n, k) => n + (size.get(k) || 0), 0); $('span', go).textContent = `Limpiar ${fmtBytes(t)}`; go.disabled = !t; }; paint();
        $$('.sw2[data-id]', body).forEach((b) => { b.onclick = () => { const k = b.dataset.id, on = !sel.has(k); if (on) sel.add(k); else sel.delete(k); flip(b, on); paint(); }; });
        $$('.au button', body).forEach((b) => { b.onclick = async () => { if (await change('auto', 'autoClean', b.dataset.k)) $$('.au button', body).forEach((x) => x.classList.toggle('sel', x === b)); }; });
        const bin = $('.bin', body); if (bin) bin.onclick = async () => { await held(() => api.sys.command('emptyTrash')); setTimeout(() => live() && draw(), 1500); };
        go.onclick = async () => { go.disabled = true; $('span', go).textContent = 'Limpiando…'; try { cleaned(await held(() => care.clean([...sel]))); } catch (err) { oops(err); } if (live()) draw(); };
      },
      async startup(live) {
        wait('Leyendo las apps que abren con Windows…');
        const list = (await care.startup().catch(() => [])).sort((a, b) => b.enabled - a.enabled || b.editable - a.editable || a.name.localeCompare(b.name)); if (!live()) return;
        if (!list.length) return wait(P.isWin ? 'No hay apps configuradas para abrir al iniciar.' : 'Solo en Windows.');
        body.innerHTML = note('Desactivar no desinstala nada: es el mismo interruptor del Administrador de tareas.') + list.map((a, i) => row(esc(a.name), `<span title="${esc(a.command)}">${a.source === 'machine' ? 'Para todos los usuarios · requiere administrador' : a.source === 'folder' ? 'Carpeta de inicio' : 'Tu usuario'} · ${esc(String(a.command).slice(0, 90))}</span>`, a.editable ? sw(a.enabled, `data-i="${i}"`, a.name) : `<span class="muted" title="Requiere administrador">${I('lock')}</span>`)).join('');
        $$('.sw2[data-i]', body).forEach((b) => { b.onclick = async () => { const a = list[+b.dataset.i]; b.disabled = true; if (await change('startup', a.name, !a.enabled, a.source)) { a.enabled = !a.enabled; flip(b, a.enabled); toast(`${a.name}: ${a.enabled ? 'abrirá' : 'ya no abrirá'} al iniciar Windows`, { icon: 'power' }); } b.disabled = false; }; });
      },
      async procs(live) {
        wait('Midiendo…'); const forced = new Set(); let list = [], hover = false, busy = false;
        const paint = () => {
          const l = list.slice().sort((a, b) => (b[sort] || 0) - (a[sort] || 0) || b.memMB - a.memMB).slice(0, 20), at = body.scrollTop;
          body.innerHTML = `<div class="ohead">${note('Windows ya usa la memoria libre para que todo abra más rápido: «liberar RAM» a la fuerza lo haría más lento. Cerrar lo que no usas sí ayuda.')}<div class="segctl so"><button data-k="memMB">Memoria</button><button data-k="cpu">Procesador</button></div></div>`
            + l.map((p) => row(`${esc(p.title || p.name)}${p.count > 1 ? ` <span class="muted">×${p.count}</span>` : ''}`, esc(p.name), `<span class="tabnum num">${p.cpu == null ? '—' : p.cpu + '%'}</span><b class="tabnum num">${fmtBytes(p.memMB * 1048576)}</b>${p.protected ? `<span class="muted lk" title="Proceso protegido">${I('lock')}</span>` : `<button class="btn sm cl${forced.has(p.name) ? ' danger' : ''}" data-n="${esc(p.name)}">${forced.has(p.name) ? 'Forzar' : 'Cerrar'}</button>`}`)).join('');
          body.scrollTop = at; $$('.so button', body).forEach((b) => { b.classList.toggle('sel', b.dataset.k === sort); b.onclick = () => { sort = b.dataset.k; paint(); }; });
          $$('.cl', body).forEach((b) => { b.onclick = async () => { const n = b.dataset.n, force = forced.has(n); b.disabled = true;
            try { if (await care.closeProc(n, force)) { forced.delete(n); toast(`${n} cerrado`, { icon: 'check' }); } else { forced.add(n); toast(`${n} no se cerró solo. «Forzar» lo cierra ya, y pierdes lo que no hayas guardado.`, { icon: 'chip', ms: 7000 }); } } catch (err) { oops(err); } if (live()) load(); }; });
        };
        // the list never moves under the pointer
        const load = async (quiet) => { if (busy || quiet && hover) return; busy = true; const l = await care.procs().catch(() => []); busy = false; if (!live() || quiet && hover) return; list = Array.isArray(l) ? l : []; if (list.length) paint(); else wait(P.isWin ? 'No pude leer los procesos.' : 'Solo en Windows.'); };
        body.onpointerenter = () => { hover = true; }; body.onpointerleave = () => { hover = false; };
        await load(); if (live()) stop = visualTimer(() => load(true), 4000);
      },
      async tweaks(live) {
        wait('Leyendo ajustes…'); const t = await care.tweaks().catch(() => null); if (!live()) return; if (!t) return wait('Solo en Windows.');
        const SW = [['transparency', 'Efectos de transparencia', 'El vidrio de Inicio, la barra y las ventanas. Apagado, la tarjeta gráfica trabaja menos.'], ['animations', 'Animaciones de Windows', 'Ventanas que crecen al abrir y se encogen al minimizar. Apagadas, todo aparece al instante.'], ['gameMode', 'Modo de juego', 'Cuando juegas, Windows da prioridad al juego y pospone tareas de fondo.']];
        body.innerHTML = note('Son los mismos ajustes de Configuración de Windows. Se deshacen desde Resumen.') + SW.map(([k, n, d]) => row(n, d, sw(t[k], `data-k="${k}"`, n))).join('')
          + '<div class="sect">Arreglos de un clic</div>' + row('Vaciar la caché de DNS', 'Si una página no carga o carga una versión vieja.', `<button class="btn sm fdns">${I('globe')}Vaciar</button>`) + row('Reiniciar el Explorador de Windows', 'Si el escritorio o los iconos se traban. Las carpetas abiertas se cierran; tus apps siguen abiertas.', `<button class="btn sm fexp">${I('undo')}Reiniciar</button>`);
        $$('[data-k]', body).forEach((b) => { b.onclick = async () => { const k = b.dataset.k; b.disabled = true; if (await change('tweak', k, !t[k])) { t[k] = !t[k]; flip(b, t[k]); } b.disabled = false; }; });
        $('.fdns', body).onclick = async () => { const ok = await care.flushDns().catch(() => false); toast(ok ? 'Caché de DNS vaciada' : 'No se pudo vaciar la caché', { error: !ok, icon: 'globe' }); };
        $('.fexp', body).onclick = async () => { if (!confirm('¿Reiniciar el Explorador de Windows? Las carpetas abiertas se cerrarán; tus apps no.')) return; await care.restartExplorer(); toast('Explorador reiniciado', { icon: 'undo' }); };
      },
      async power(live) {
        wait('Leyendo planes…'); const [r, st] = await Promise.all([care.plans().catch(() => ({ plans: [] })), care.state().catch(() => ({}))]); if (!live()) return;
        const KNOWN = [['381b4222-f694-41f0-9685-ff5bb260df2e', 'Equilibrado', 'Lo que recomienda Windows'], ['8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', 'Alto rendimiento', 'Más velocidad, más consumo y calor'], ['a1841308-3334-4fc9-8f63-a17a2d0f9b03', 'Economizador', 'Más batería, menos velocidad']].filter(([g]) => r.plans.some((p) => p.guid === g));
        if (!KNOWN.length) return wait(P.isWin ? 'Este equipo usa los modos de energía de Configuración.' : 'Solo en Windows.');
        body.innerHTML = (st.turbo ? note('El modo turbo está encendido y ya eligió el plan. Apágalo en SurfBar para cambiarlo.') : '') + KNOWN.map(([g, n, d]) => row(n, d, r.active === g ? `<span class="muted">En uso</span>${I('check')}` : `<button class="btn sm pl" data-g="${g}"${st.turbo ? ' disabled' : ''}>Usar</button>`)).join('');
        $$('.pl', body).forEach((b) => { b.onclick = async () => { b.disabled = true; if (await change('plan', 'plan', b.dataset.g)) toast('Plan de energía cambiado', { icon: 'bolt' }); if (live()) draw(); }; });
      },
      async disks(live) {
        const ds = await care.disks().catch(() => []); if (!live()) return;
        body.innerHTML = (ds.map((d) => { const used = d.total ? 100 - d.free / d.total * 100 : 0; return `<div class="srow"><div class="tx"><div class="t">${esc(d.letter)} · ${fmtBytes(d.free)} libres de ${fmtBytes(d.total)}</div><div class="bar${used > 90 ? ' crit' : ''}"><i style="width:${used}%"></i></div></div><b class="tabnum">${Math.round(used)}%</b></div>`; }).join('') || '<div class="empty">Sin discos.</div>')
          + `<div class="sect">Archivos grandes</div><div class="big">${note('Busca los 50 más pesados en tus carpetas. Aquí no se borra nada: te lleva a donde están.')}<button class="btn sm find">${I('search')}Buscar</button></div>`;
        $('.find', body).onclick = async () => {
          let r; try { r = await reading('Buscando los archivos más grandes…', () => care.large()); } catch (err) { oops(err); if (live()) draw(); return; } if (!live()) return;
          body.innerHTML = r.items.length ? r.items.map((f, i) => row(esc(f.name), `<span title="${esc(f.path)}">${esc(f.path)}</span>`, `<b class="tabnum">${fmtBytes(f.bytes)}</b><button class="btn sm" data-i="${i}">Mostrar</button>`)).join('') : '<div class="empty">No encontré archivos.</div>';
          $$('[data-i]', body).forEach((b) => { b.onclick = () => care.show(r.items[+b.dataset.i].path); });
        };
      },
      async surf(live) {
        const st = await care.state().catch(() => ({})); if (!live()) return;
        body.innerHTML = row('Modo turbo', 'Para jugar o trabajo pesado: pausa el fondo animado, el visualizador, los gadgets y la búsqueda de archivos de SurfBar, y usa el plan de alto rendimiento si tu PC lo tiene. Al apagarlo todo vuelve a como estaba. No toca tus otras apps.', sw(st.turbo, 'data-tb', 'Modo turbo'))
          + row('Rendimiento de SurfBar', 'Ligero quita el visualizador, el movimiento del fondo y el aumento de los iconos, y mide cada 2 segundos.', `<div class="segctl pf">${[['auto', 'Automático'], ['light', 'Ligero'], ['full', 'Completo']].map(([k, l]) => `<button data-k="${k}" class="${S.perfMode === k ? 'sel' : ''}">${l}</button>`).join('')}</div>`)
          + '<div class="sect">Lo que SurfBar usa ahora mismo</div><div class="use"></div>';
        $('[data-tb]', body).onclick = async (ev) => { const b = ev.currentTarget, on = !b.classList.contains('on'); b.disabled = true; try { if (await care.turbo(on)) { flip(b, on); toast(on ? 'Modo turbo encendido' : 'Modo turbo apagado: todo como estaba', { icon: 'bolt' }); } else toast('No se pudo cambiar el plan de energía', { error: true }); } catch (err) { oops(err); } b.disabled = false; };
        $$('.pf button', body).forEach((b) => { b.onclick = async () => { if (await change('perf', 'perfMode', b.dataset.k)) $$('.pf button', body).forEach((x) => x.classList.toggle('sel', x === b)); }; });
        const load = async () => {
          const by = new Map(); for (const m of await care.metrics().catch(() => [])) { const o = by.get(m.name) || { cpu: 0, bytes: 0 }; o.cpu += m.cpu || 0; o.bytes += m.bytes || 0; by.set(m.name, o); } if (!live()) return;
          const l = [...by].sort((a, b) => b[1].cpu - a[1].cpu || b[1].bytes - a[1].bytes), t = l.reduce((a, [, o]) => ({ cpu: a.cpu + o.cpu, bytes: a.bytes + o.bytes }), { cpu: 0, bytes: 0 });
          const cell = (n, o, c = '') => `<div class="orow ${c}"><span>${esc(n)}</span><span>${o.cpu.toFixed(1)}%</span><span>${fmtBytes(o.bytes)}</span></div>`;
          put($('.use', body), l.length ? '<div class="orow muted"><span>Parte</span><span>Procesador</span><span>Memoria</span></div>' + l.map(([n, o]) => cell(n, o)).join('') + cell('Total', t, 'tot') : '<div class="empty">Sin datos.</div>', true);
        };
        await load(); if (live()) stop = visualTimer(load, 2000);
      },
    };
    function leave() { turn++; if (stop) { stop(); stop = null; } if (job) care.cancel(); body.onpointerenter = body.onpointerleave = null; }
    function draw() {
      leave(); const me = turn; $$('button', tabsEl).forEach((b) => { b.classList.toggle('sel', b.dataset.t === tab); b.setAttribute('aria-selected', b.dataset.t === tab); }); body.scrollTop = 0; swap(body);
      (views[tab] || views.summary)(() => me === turn).catch((err) => { if (me === turn) wait(esc(cleanErr(err))); });
    }
    draw();
    return { el: e, cleanup: () => { leave(); off?.(); } };
  }

  function UsbPanel() {
    const e = el('section', 'data', head('Memorias USB', 'Quitar hardware de forma segura') + '<div class="pbody"><div class="empty">Buscando…</div></div>');
    wireClose(e);
    const body = $('.pbody', e);
    async function draw() {
      let ds = []; try { ds = await api.care.usb(); } catch { ds = []; }
      const safe = `<div class="links"><button class="btn sm sr">${I('external')}Quitar hardware de forma segura (Windows)</button></div>`;
      if (!ds.length) { body.innerHTML = '<div class="empty">No hay memorias ni discos USB conectados.</div>' + safe; $('.sr', body).onclick = () => api.sys.command('safeRemove'); return; }
      body.innerHTML = ds.map((d, i) => `<div class="trow"><div class="tic">${I(d.fixed ? 'disk' : 'usb')}</div><div class="tx"><div class="t">${esc(d.label || (d.fixed ? 'Disco USB' : 'Memoria USB'))} (${esc(d.letter)})</div><div class="s">${fmtBytes(d.free)} libres de ${fmtBytes(d.size)}</div></div><button class="btn sm pri ej" data-i="${i}">Expulsar</button></div>`).join('') + safe;
      $('.sr', body).onclick = () => api.sys.command('safeRemove');
      $$('.ej', body).forEach((b) => { b.onclick = async () => { const d = ds[+b.dataset.i]; b.disabled = true; b.textContent = 'Expulsando…'; try { const ok = await api.care.eject(d.letter); toast(ok ? `Ya puedes quitar ${d.label || d.letter}` : `${d.letter} sigue en uso o Windows no la deja expulsar aquí: cierra lo que la use o usa «Quitar hardware de forma segura»`, { icon: 'usb', error: !ok, ms: ok ? 2600 : 7000 }); } catch (err) { toast(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), { error: true }); } draw(); }; });
    }
    draw();
    return { el: e };
  }

  // ================================================================== 1.6 panels
  const errText = (err) => String((err && err.message) || err || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const winOnly = (body) => { if (P.isWin) return false; body.innerHTML = '<div class="empty">Solo en Windows.</div>'; return true; };
  const linkRow = (items) => `<div class="links">${items.map(([kind, val, icon, label]) => `<button class="btn sm" data-${kind}="${esc(val)}">${I(icon)}${esc(label)}</button>`).join('')}</div>`;
  function wireLinks(root, go) {
    $$('[data-c]', root).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); api.sys.command(b.dataset.c); }; });
    $$('[data-u]', root).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); api.openUrl(b.dataset.u); }; });
    $$('[data-dev]', root).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); api.devices.open(b.dataset.dev); }; });
    if (go) $$('[data-goto]', root).forEach((b) => { b.onclick = () => go(b.dataset.goto); });
  }
  const slider = (r, lab) => { r.style.setProperty('--p', r.value + '%'); if (lab) lab.textContent = r.value + '%'; };
  const holdDrag = (r) => { r.addEventListener('pointerdown', () => { dragLock = true; }); r.addEventListener('pointerup', () => { dragLock = false; }); };

  // ---------- system tray (all icons)
  function TrayPanel() {
    const e = el('section', 'data trayp', head('Bandeja del sistema', 'Clic: abrir · clic derecho: el menú de la app') + '<div class="pbody"><div class="traygrid"></div><div class="s muted note hint"></div></div>');
    wireClose(e);
    const grid = $('.traygrid', e);
    function draw() {
      grid.innerHTML = '';
      if (!P.isWin) { grid.innerHTML = '<div class="empty">Solo en Windows.</div>'; return; }
      if (!TRAY.length) grid.innerHTML = '<div class="empty">Aún no hay iconos.<br>Las apps los agregan unos segundos después de que SurfBar arranca.</div>';
      TRAY.forEach((ic, i) => {
        const r = el('div', 'trow');
        r.style.setProperty('--i', i);
        r.append(trayButton(ic, true));
        const tx = el('div', 'tx', `<div class="t">${esc(trayName(ic))}</div><div class="s">${esc((ic.path || '').split(/[\\/]/).pop())}</div>`);
        tx.style.cursor = 'pointer';
        tx.onclick = () => api.tray.click(ic.key, 'left').catch(trayErr);
        tx.oncontextmenu = (ev) => { ev.preventDefault(); api.tray.click(ic.key, 'right').catch(trayErr); };
        r.append(tx);
        grid.append(r);
      });
      $('.hint', e).textContent = S.widgets.includes('tray') ? '' : 'Pon el widget «Bandeja del sistema» en el dock para tener estos iconos siempre a mano.';
    }
    draw();
    return { el: e, refresh: draw };
  }

  // ---------- sound: output, input, per-app volume
  function SoundPanel() {
    const e = el('section', 'settings optp soundp', head('Sonido', 'Salida, micrófono y volumen de cada app') + '<div class="pbody"><div class="empty">Leyendo dispositivos…</div></div>');
    wireClose(e);
    const body = $('.pbody', e);
    if (winOnly(body)) return { el: e };
    let devs = { out: [], in: [] }, mix = [], mic = null;
    const devRow = (d) => `<button class="srow devpick${d.isDefault ? ' cur' : ''}" data-id="${esc(d.id)}"><span class="radio${d.isDefault ? ' on' : ''}"></span><div class="tx"><div class="t">${esc(d.name)}</div><div class="s">${esc(d.adapter || '')}</div></div></button>`;
    async function load() {
      [devs, mix, mic] = await Promise.all([api.audio.devices().catch(() => ({ out: [], in: [] })), api.audio.mixer().catch(() => []), api.audio.mic().catch(() => null)]);
      draw();
    }
    function draw() {
      const st = body.scrollTop;
      body.innerHTML = `<div class="sect">Salida</div>${devs.out.map(devRow).join('') || '<div class="empty">No hay salidas de audio activas.</div>'}
        <div class="sliders"><label>${I('vol')}<input type="range" class="mv" min="0" max="100" step="1" aria-label="Volumen general"><b class="tabnum mvp"></b></label></div>
        <div class="sect">Micrófono</div>${devs.in.map(devRow).join('') || '<div class="empty">No hay micrófonos activos.</div>'}
        ${mic != null ? `<div class="sliders"><label>${I('mic')}<input type="range" class="micv" min="0" max="100" step="1" aria-label="Nivel del micrófono"><b class="tabnum micp"></b></label></div>` : ''}
        <div class="sect">Volumen por app</div><div class="mixer"></div>
        ${linkRow([['c', 'soundPanel', 'external', 'Panel de sonido clásico'], ['u', 'ms-settings:apps-volume', 'gear', 'Mezclador de Windows'], ['u', 'ms-settings:sound', 'gear', 'Configuración de sonido']])}`;
      $$('.devpick', body).forEach((b) => { b.onclick = async () => { if (b.classList.contains('cur')) return; try { await api.audio.setDefault(b.dataset.id); toast('Dispositivo de audio cambiado', { icon: 'vol' }); } catch (err) { toast(errText(err), { error: true }); } await load(); refreshOutName(); }; });
      const mv = $('.mv', body), mvp = $('.mvp', body);
      mv.value = T.volume ?? 50; slider(mv, mvp); holdDrag(mv);
      mv.addEventListener('input', debounce(() => { slider(mv, mvp); T.volume = +mv.value; T.muted = false; segs.volume && segs.volume.update(); api.sys.volume(+mv.value); }, 30));
      const micv = $('.micv', body);
      if (micv) {
        const micp = $('.micp', body); micv.value = mic; slider(micv, micp); holdDrag(micv);
        micv.addEventListener('input', () => slider(micv, micp));
        micv.addEventListener('change', () => { mic = +micv.value; api.audio.mic(mic).catch((err) => toast(errText(err), { error: true })); });
      }
      drawMixer();
      wireLinks(body);
      body.scrollTop = st;
    }
    function drawMixer() {
      const box = $('.mixer', body); if (!box) return;
      box.innerHTML = mix.length ? '' : '<div class="empty" style="padding:14px">Ninguna app está usando el sonido.</div>';
      mix.forEach((m) => {
        const r = el('div', 'srow mixrow' + (m.active ? ' on' : ''));
        const ic = el('div', 'mixic');
        if (m.system) ic.innerHTML = I('vol'); else iconInto(ic, { name: m.name, path: m.path, target: m.path });
        r.append(ic);
        const tx = el('div', 'tx', `<div class="t">${esc(m.name)}${m.active ? ' <span class="live" title="Sonando ahora"></span>' : ''}</div><div class="rr"><input type="range" min="0" max="100" step="1" aria-label="Volumen de ${esc(m.name)}"><b class="tabnum"></b></div>`);
        r.append(tx);
        const mb = el('button', 'iconbtn' + (m.muted ? ' on' : ''), I(m.muted ? 'mute' : 'vol'));
        mb.title = m.muted ? 'Activar sonido' : 'Silenciar';
        r.append(mb);
        const rg = $('input', tx), lab = $('b', tx);
        rg.value = m.volume; slider(rg, lab); holdDrag(rg);
        const push = debounce(() => api.audio.mixerSet(m.pid, { volume: +rg.value }).catch(() => {}), 40);
        rg.addEventListener('input', () => { slider(rg, lab); m.volume = +rg.value; push(); });
        mb.onclick = async () => { m.muted = !m.muted; try { await api.audio.mixerSet(m.pid, { mute: m.muted }); } catch (err) { toast(errText(err), { error: true }); } drawMixer(); };
        box.append(r);
      });
    }
    load();
    // apps start and stop playing: refresh the mixer while the panel is open (never while dragging)
    const sig = (l) => JSON.stringify(l.map((x) => [x.pid, x.active, x.muted]));
    const iv = setInterval(async () => { if (dragLock) return; try { const m2 = await api.audio.mixer(); if (sig(m2) !== sig(mix)) { mix = m2; drawMixer(); } } catch { /* keep */ } }, 3000);
    return { el: e, cleanup: () => clearInterval(iv) };
  }

  // ---------- devices: what Device Manager and Settings → Bluetooth & devices show
  const CLASS_ES = { AudioEndpoint: 'Entradas y salidas de audio', Battery: 'Baterías', Biometric: 'Biométricos', Bluetooth: 'Bluetooth', Camera: 'Cámaras', Image: 'Cámaras y escáneres', Computer: 'Equipo', DiskDrive: 'Unidades de disco', Display: 'Adaptadores de pantalla', Firmware: 'Firmware', HIDClass: 'Dispositivos de interfaz humana', Keyboard: 'Teclados', MEDIA: 'Sonido, video y juegos', Monitor: 'Monitores', Mouse: 'Mouse y dispositivos señaladores', Net: 'Adaptadores de red', Ports: 'Puertos (COM y LPT)', PrintQueue: 'Colas de impresión', Printer: 'Impresoras', Processor: 'Procesadores', SCSIAdapter: 'Controladoras de almacenamiento', SecurityDevices: 'Dispositivos de seguridad', SoftwareComponent: 'Componentes de software', SoftwareDevice: 'Dispositivos de software', System: 'Dispositivos del sistema', USB: 'Controladoras USB', USBDevice: 'Dispositivos USB', Volume: 'Volúmenes de almacenamiento', WPD: 'Dispositivos portátiles', HDC: 'Controladoras IDE ATA/ATAPI', SmartCardReader: 'Lectores de tarjetas inteligentes', Sensor: 'Sensores', Extension: 'Extensiones', VolumeSnapshot: 'Instantáneas de volumen', XboxComposite: 'Periféricos Xbox' };
  const PROBLEM_ES = { 1: 'no está bien configurado', 3: 'el controlador está dañado o falta memoria', 10: 'no puede iniciar', 12: 'no hay recursos libres', 14: 'necesita reiniciar la PC', 18: 'hay que reinstalar el controlador', 19: 'el registro tiene datos dañados', 21: 'Windows lo está quitando', 22: 'está deshabilitado', 24: 'no está presente o falta el controlador', 28: 'no tiene controlador instalado', 29: 'el firmware lo deshabilitó', 31: 'Windows no pudo cargar el controlador', 32: 'su servicio está deshabilitado', 37: 'el controlador no se pudo iniciar', 39: 'el controlador está dañado o falta', 41: 'el controlador cargó pero no encuentra el hardware', 43: 'Windows lo detuvo porque reportó problemas', 45: 'no está conectado', 47: 'está preparado para quitarse', 48: 'el controlador fue bloqueado por incompatible', 52: 'no se pudo verificar la firma del controlador' };
  const problemText = (code) => (PROBLEM_ES[code] ? `Error ${code}: ${PROBLEM_ES[code]}` : `Error ${code}`);
  const VENDOR = { nvidia: 'NVIDIA', amd: 'AMD', intel: 'Intel' };
  function DevicesPanel(opts) {
    let tab = opts.tab || 'summary';
    const e = el('section', 'settings optp devp', head('Dispositivos', 'Bluetooth, sonido, gráficos, impresoras y el Administrador de dispositivos') + '<div class="otabs segctl"></div><div class="pbody"></div>');
    wireClose(e);
    const tabsEl = $('.otabs', e), body = $('.pbody', e);
    const TABS = [['summary', 'Resumen'], ['bt', 'Bluetooth'], ['gpu', 'Gráficos'], ['print', 'Impresoras'], ['all', 'Todos']];
    tabsEl.innerHTML = TABS.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'sel' : ''}">${l}</button>`).join('');
    const go = (t) => { tab = t; $$('button', tabsEl).forEach((x) => x.classList.toggle('sel', x.dataset.t === t)); draw(); swap(body); };
    $$('button', tabsEl).forEach((b) => { b.onclick = () => go(b.dataset.t); });
    const wait = (t) => { body.innerHTML = `<div class="empty">${t}</div>`; };
    let onlyProblems = !!opts.problems, filter = '';
    const card = (t, icon, title, sub, warn) => `<button class="srow sumrow${warn ? ' warn' : ''}" data-goto="${t}"><div class="tic">${I(icon)}</div><div class="tx"><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div></div>${I('chevron')}</button>`;
    async function draw() {
      if (winOnly(body)) return;
      const want = tab;
      if (tab === 'summary') {
        wait('Revisando tu equipo…');
        const [all, gpus, bt, prn, usb] = await Promise.all([api.devices.list().catch(() => []), api.devices.gpus().catch(() => []), api.devices.bluetooth().catch(() => []), api.devices.printers().catch(() => []), api.care.usb().catch(() => [])]);
        if (tab !== want) return;
        const probs = all.filter((d) => d.problem), btOn = bt.filter((d) => d.connected), defP = prn.find((p) => p.isDefault), g = gpus[0];
        body.innerHTML = (probs.length ? card('problems', 'x', `${probs.length} ${probs.length === 1 ? 'dispositivo con problemas' : 'dispositivos con problemas'}`, probs.slice(0, 2).map((d) => d.name).join(' · '), true) : '')
          + card('bt', 'bluetooth', 'Bluetooth', bt.length ? `${btOn.length} conectados de ${bt.length} emparejados${btOn.filter((d) => d.battery != null).map((d) => ` · ${d.name} ${d.battery}%`).join('')}` : 'Sin dispositivos emparejados')
          + card('sound', 'vol', 'Sonido', OUT_NAME ? `Salida: ${OUT_NAME} · micrófono y mezclador` : 'Salida, micrófono y mezclador')
          + card('gpu', 'chip', gpus.length ? gpus.map((x) => x.name).join(' + ') : 'Gráficos', g ? `Driver ${g.driver}${g.vram ? ` · ${fmtBytes(g.vram)}` : ''}${g.refresh ? ` · ${g.refresh} Hz` : ''} · panel de control` : 'Tarjeta de video')
          + card('print', 'file', 'Impresoras', defP ? `Predeterminada: ${defP.name}` : `${prn.length} impresoras`)
          + card('usb', 'usb', 'USB', usb.length ? usb.map((u) => `${u.label || 'Unidad'} (${u.letter})`).join(' · ') : 'Ninguna unidad USB conectada')
          + card('all', 'icons', 'Todos los dispositivos', `${all.length} dispositivos · como el Administrador de dispositivos`)
          + linkRow([['c', 'devmgmt', 'external', 'Administrador de dispositivos'], ['u', 'ms-settings:bluetooth', 'plus', 'Agregar un dispositivo'], ['c', 'msinfo', 'chip', 'Información del sistema']]);
        wireLinks(body, (t) => { if (t === 'sound' || t === 'usb') openPanel(t, null, { force: true }); else if (t === 'problems') { onlyProblems = true; go('all'); } else go(t); });
      } else if (tab === 'bt') {
        wait('Buscando dispositivos Bluetooth…');
        const [bt, tg] = await Promise.all([api.devices.bluetooth().catch((err) => ({ err })), api.sys.toggles().catch(() => ({}))]);
        if (tab !== want) return;
        const radio = tg.bluetooth;
        let html = radio == null ? '' : `<div class="srow"><div class="tx"><div class="t">Bluetooth</div><div class="s">${radio ? 'Activado' : 'Desactivado'}</div></div><button class="sw2 btr${radio ? ' on' : ''}" aria-label="Bluetooth"></button></div>`;
        if (bt.err) html += `<div class="empty">No pude leer Bluetooth: ${esc(errText(bt.err))}</div>`;
        else if (!bt.length) html += `<div class="empty">${radio == null ? 'Este equipo no tiene Bluetooth o está apagado.' : 'No hay dispositivos emparejados.'}</div>`;
        else html += bt.sort((a, b) => (b.connected - a.connected) || a.name.localeCompare(b.name)).map((d) => `<div class="srow"><div class="tic${d.connected ? ' on' : ''}">${I('bluetooth')}</div><div class="tx"><div class="t">${esc(d.name)}</div><div class="s">${d.connected ? 'Conectado' : 'Emparejado · sin conectar'}${d.le ? ' · Bluetooth LE' : ''}</div></div>${d.battery != null ? `<span class="batt${d.battery <= 20 ? ' low' : ''}" title="Batería">${I('battery')}${d.battery}%</span>` : ''}${d.id ? `<button class="iconbtn" data-dev="${esc(d.id)}" title="Propiedades del dispositivo">${I('gear')}</button>` : ''}</div>`).join('');
        html += '<div class="s muted note">Para conectar, desconectar o emparejar uno nuevo, Windows pide hacerlo desde su configuración.</div>' + linkRow([['u', 'ms-settings:bluetooth', 'plus', 'Agregar o conectar'], ['u', 'ms-settings:connecteddevices', 'gear', 'Todos los dispositivos']]);
        body.innerHTML = html;
        const sw = $('.btr', body); if (sw) sw.onclick = async () => { const ok = await setToggle('bluetooth', !radio); if (ok) setTimeout(draw, 1200); };
        wireLinks(body);
      } else if (tab === 'gpu') {
        wait('Leyendo tu tarjeta de video…');
        const [gpus, tools] = await Promise.all([api.devices.gpus().catch(() => []), api.devices.gpuTools().catch(() => [])]);
        if (tab !== want) return;
        const hasNvidia = gpus.some((g) => /nvidia|geforce|rtx|gtx|quadro/i.test(g.name));
        let html = gpus.map((g) => `<div class="srow"><div class="tic">${I('chip')}</div><div class="tx"><div class="t">${esc(g.name)}</div><div class="s">Driver ${esc(g.driver || '—')}${g.date ? ` del ${esc(g.date)}` : ''}${g.vram ? ` · ${fmtBytes(g.vram)} de memoria` : ''}${g.refresh ? ` · ${g.refresh} Hz` : ''}${g.status && g.status !== 'OK' ? ` · Estado: ${esc(g.status)}` : ''}</div></div>${g.id ? `<button class="iconbtn" data-dev="${esc(g.id)}" title="Propiedades del controlador">${I('gear')}</button>` : ''}</div>`).join('') || '<div class="empty">No pude leer la tarjeta de video.</div>';
        html += '<div class="sect">Paneles de control</div>';
        html += tools.map((t, i) => `<button class="srow tool" data-i="${i}"><div class="tic vend ${t.vendor}">${esc(VENDOR[t.vendor] || '')}</div><div class="tx"><div class="t">${esc(t.name)}</div><div class="s">${esc(t.app.name)}</div></div><span class="btn sm pri">Abrir</span></button>`).join('');
        if (hasNvidia && !tools.some((t) => t.id === 'nvcp')) html += `<div class="srow"><div class="tx"><div class="t">Panel de control de NVIDIA</div><div class="s">No está instalado: es gratis en Microsoft Store</div></div><button class="btn sm" data-u="ms-windows-store://pdp/?ProductId=9NF8H0H7WMLT">${I('import')}Instalar</button></div>`;
        if (!tools.length && !hasNvidia) html += '<div class="empty" style="padding:12px">No encontré el panel del fabricante de tu tarjeta.</div>';
        html += linkRow([['u', 'ms-settings:display-advancedgraphics', 'gear', 'Gráficos por app (Windows)'], ['u', 'ms-settings:display', 'desktop', 'Pantalla'], ['c', 'dxdiag', 'chip', 'DxDiag']]);
        body.innerHTML = html;
        $$('.tool', body).forEach((b) => { b.onclick = async () => { const t = tools[+b.dataset.i]; await api.apps.launch(t.app); toast(`Abriendo ${t.name}…`, { icon: 'chip' }); closePanel(); }; });
        wireLinks(body);
      } else if (tab === 'print') {
        wait('Buscando impresoras…');
        const prn = await api.devices.printers().catch(() => []);
        if (tab !== want) return;
        body.innerHTML = (prn.map((p, i) => `<div class="srow"><div class="tic${p.isDefault ? ' on' : ''}">${I('file')}</div><div class="tx"><div class="t">${esc(p.name)}</div><div class="s">${p.isDefault ? 'Predeterminada · ' : ''}${p.offline ? 'Sin conexión' : 'Lista'}${p.network ? ' · en red' : ''}</div></div><button class="btn sm q" data-i="${i}">Cola</button>${p.isDefault ? '' : `<button class="btn sm df" data-i="${i}">Predeterminada</button>`}</div>`).join('') || '<div class="empty">No hay impresoras instaladas.</div>')
          + linkRow([['u', 'ms-settings:printers', 'plus', 'Agregar impresora o escáner']]);
        $$('.q', body).forEach((b) => { b.onclick = () => api.devices.printerQueue(prn[+b.dataset.i].name); });
        $$('.df', body).forEach((b) => { b.onclick = async () => { try { await api.devices.setPrinter(prn[+b.dataset.i].name); toast('Impresora predeterminada cambiada', { icon: 'check' }); } catch (err) { toast(errText(err), { error: true }); } draw(); }; });
        wireLinks(body);
      } else if (tab === 'all') {
        wait('Leyendo todos los dispositivos…');
        let all = []; try { all = await api.devices.list(); } catch (err) { wait(`No pude leer los dispositivos: ${esc(errText(err))}`); return; }
        if (tab !== want) return;
        const probs = all.filter((d) => d.problem).length;
        body.innerHTML = `<div class="devtools"><input class="field dfl" placeholder="Filtrar por nombre o tipo…" value="${esc(filter)}" aria-label="Filtrar dispositivos"><button class="btn sm pb${onlyProblems ? ' pri' : ''}">${probs} con problemas</button><button class="btn sm" data-c="devmgmt">${I('external')}Administrador</button></div><div class="devlist"></div>`;
        const list = $('.devlist', body);
        const paint = () => {
          const f = filter.trim().toLowerCase();
          const rows = all.filter((d) => (!onlyProblems || d.problem) && (!f || d.name.toLowerCase().includes(f) || (CLASS_ES[d.cls] || d.cls || '').toLowerCase().includes(f)));
          const groups = {};
          for (const d of rows) (groups[d.cls || 'Otros'] = groups[d.cls || 'Otros'] || []).push(d);
          const bad = (k) => (groups[k].some((d) => d.problem) ? 1 : 0);
          const keys = Object.keys(groups).sort((a, b) => (bad(b) - bad(a)) || (CLASS_ES[a] || a).localeCompare(CLASS_ES[b] || b));
          list.innerHTML = keys.map((k) => `<details${f || onlyProblems || bad(k) ? ' open' : ''}><summary>${esc(CLASS_ES[k] || k)} <span class="muted">${groups[k].length}</span></summary>${groups[k].sort((a, b) => a.name.localeCompare(b.name)).map((d) => `<div class="devrow${d.problem ? ' bad' : ''}" data-id="${esc(d.id)}" tabindex="0"><div class="tx"><div class="t">${esc(d.name)}</div>${d.problem ? `<div class="s err">${esc(problemText(d.problem))}</div>` : ''}<div class="props"></div></div><button class="iconbtn" data-dev="${esc(d.id)}" title="Propiedades de Windows">${I('gear')}</button></div>`).join('')}</details>`).join('') || '<div class="empty">Nada coincide.</div>';
          $$('.devrow', list).forEach((r) => { r.onclick = () => toggleProps(r); r.onkeydown = (ev) => { if (ev.key === 'Enter') toggleProps(r); }; });
          wireLinks(list);
        };
        $('.dfl', body).addEventListener('input', debounce((ev) => { filter = ev.target.value; paint(); }, 150));
        $('.pb', body).onclick = (ev) => { onlyProblems = !onlyProblems; ev.currentTarget.classList.toggle('pri', onlyProblems); paint(); };
        paint();
        wireLinks($('.devtools', body));
      }
    }
    async function toggleProps(r) {
      const box = $('.props', r);
      if (box.innerHTML) { box.innerHTML = ''; return; }
      box.innerHTML = '<span class="muted">Leyendo…</span>';
      let p; try { p = await api.devices.props(r.dataset.id); } catch (err) { box.innerHTML = `<span class="err">${esc(errText(err))}</span>`; return; }
      const rows = [['Fabricante', p.Manufacturer], ['Controlador', p.DriverVersion && `${p.DriverVersion}${p.DriverDate ? ` (${p.DriverDate})` : ''}${p.DriverProvider ? ` · ${p.DriverProvider}` : ''}`], ['Ubicación', p.LocationInfo], ['Servicio', p.Service], ['Nombre en el bus', p.BusReportedDeviceDesc], ['Id. de hardware', Array.isArray(p.HardwareIds) ? p.HardwareIds[0] : p.HardwareIds], ['Id. de instancia', p.id]].filter(([, v]) => v);
      box.innerHTML = `<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl><button class="btn sm cp">${I('copy')}Copiar</button>`;
      $('.cp', box).onclick = (ev) => { ev.stopPropagation(); api.copy(rows.map(([k, v]) => `${k}: ${v}`).join('\n')); toast('Detalles copiados', { icon: 'copy' }); };
      box.onclick = (ev) => ev.stopPropagation();
    }
    draw();
    return { el: e };
  }

  // ---------- network: connection, Wi-Fi networks, IP
  function NetworkPanel() {
    const e = el('section', 'settings optp netp', head('Red e internet', 'Tu conexión y las redes Wi-Fi cercanas') + '<div class="pbody"><div class="empty">Leyendo la conexión…</div></div>');
    wireClose(e);
    const body = $('.pbody', e);
    if (winOnly(body)) return { el: e };
    const LEVEL = { InternetAccess: 'Conectado a internet', LocalAccess: 'Solo red local (sin internet)', ConstrainedInternetAccess: 'Internet limitado (¿falta iniciar sesión en la red?)', None: 'Sin conexión' };
    const barsOf = (n) => { const k = clamp(n || 0, 1, 4); return `<span class="sig" role="img" aria-label="Señal ${k} de 4">${[1, 2, 3, 4].map((i) => `<i${i <= k ? ' class="on"' : ''}></i>`).join('')}</span>`; };
    let wifi = null, asking = '';
    async function draw() {
      const info = await api.network.info().catch(() => ({ ifaces: [] }));
      let html = `<div class="srow"><div class="tic on">${I(info.wifi ? 'wifi' : 'globe')}</div><div class="tx"><div class="t">${esc(info.name || 'Sin conexión')} ${info.wifi && info.bars != null ? `<span class="muted">${barsOf(info.bars)}</span>` : ''}</div><div class="s">${esc(LEVEL[info.level] || info.level || '')}${info.metered ? ' · conexión de uso medido' : ''}</div></div></div>`;
      html += (info.ifaces || []).map((i) => `<div class="srow"><div class="tic">${I('chip')}</div><div class="tx"><div class="t">${esc(i.name)}</div><div class="s">IP ${esc(i.ip)} · MAC ${esc(i.mac)}</div></div><button class="iconbtn cpip" data-ip="${esc(i.ip)}" title="Copiar IP">${I('copy')}</button></div>`).join('');
      html += `<div class="sect">Wi-Fi</div><div class="wifibox">${wifi ? '' : '<div class="empty" style="padding:12px">Buscando redes…</div>'}</div>`;
      html += linkRow([['u', 'ms-availablenetworks:', 'wifi', 'Redes de Windows'], ['u', 'ms-settings:network-vpn', 'lock', 'VPN'], ['u', 'ms-settings:network-mobilehotspot', 'hotspot', 'Zona con cobertura'], ['c', 'netConnections', 'external', 'Adaptadores'], ['u', 'ms-settings:network', 'gear', 'Configuración']]);
      body.innerHTML = html;
      $$('.cpip', body).forEach((b) => { b.onclick = () => { api.copy(b.dataset.ip); toast('IP copiada', { icon: 'copy' }); }; });
      wireLinks(body);
      drawWifi();
    }
    function drawWifi() {
      const box = $('.wifibox', body); if (!box || !wifi) return;
      if (!wifi.ok) { box.innerHTML = `<div class="s muted note">${esc(wifi.error || 'Wi-Fi no disponible')}</div>`; return; }
      if (!wifi.list.length) { box.innerHTML = '<div class="empty" style="padding:12px">No hay redes Wi-Fi a la vista.</div>'; return; }
      box.innerHTML = wifi.list.map((n, i) => `<div class="srow wrow${n.connected ? ' on' : ''}" data-i="${i}"><div class="tic${n.connected ? ' on' : ''}">${I('wifi')}</div><div class="tx"><div class="t">${esc(n.ssid)} ${n.secure ? I('lock') : ''}</div><div class="s">${barsOf(n.bars)} · ${n.ghz} GHz${n.connected ? ' · conectada' : n.secure ? '' : ' · abierta'}</div>${asking === n.ssid ? `<form class="pw"><input class="field" type="password" placeholder="Contraseña de ${esc(n.ssid)}" autocomplete="off" aria-label="Contraseña"><button class="btn sm pri" type="submit">Conectar</button></form>` : ''}</div>${n.connected ? '<button class="btn sm dc">Desconectar</button>' : asking === n.ssid ? '' : '<button class="btn sm pri cn">Conectar</button>'}</div>`).join('');
      $$('.wrow', box).forEach((r) => {
        const n = wifi.list[+r.dataset.i];
        const cn = $('.cn', r), dc = $('.dc', r), f = $('form.pw', r);
        if (cn) cn.onclick = async () => { if (n.secure) { asking = n.ssid; drawWifi(); return; } await connect(n.ssid, ''); };
        if (dc) dc.onclick = async () => { try { await api.network.disconnect(); toast('Wi-Fi desconectado', { icon: 'wifi' }); } catch (err) { toast(errText(err), { error: true }); } setTimeout(scan, 1500); };
        if (f) { const inp = $('input', f); setTimeout(() => inp.focus(), 50); f.onsubmit = async (ev) => { ev.preventDefault(); const pw = inp.value; inp.value = ''; asking = ''; await connect(n.ssid, pw); }; }
      });
    }
    async function connect(ssid, pw) {
      toast(`Conectando a ${ssid}…`, { icon: 'wifi' });
      try { const r = await api.network.connect(ssid, pw); toast(r.ok ? `Conectado a ${ssid}` : `No se pudo conectar (${r.status === 'InvalidCredential' ? 'contraseña incorrecta' : r.status})`, { icon: 'wifi', error: !r.ok }); }
      catch (err) { toast(errText(err), { error: true }); }
      setTimeout(scan, 1500);
    }
    async function scan() { wifi = await api.network.wifi().catch((err) => ({ ok: false, error: errText(err), list: [] })); draw(); }
    draw(); scan();
    return { el: e, onEscape: () => { if (asking) { asking = ''; drawWifi(); return true; } return false; } };
  }

  // ---------- what's new after an update
  // 3.0: windows, one by one or all at once, and the scenes you saved
  function TilesPanel() {
    const e = el('section', 'settings', head('Acomodar ventanas', 'La última ventana que usaste, o todas a la vez') + '<div class="pbody" style="padding:4px 16px 16px"></div>'), body = $('.pbody', e); wireClose(e);
    const op = (n, x, keep) => { if (!keep) closePanel(); return api.os(n, x).catch((er) => toast(osErr(er), { error: true })); }, mini = (f) => `<span class="tmini">${f.map((r) => `<i style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%"></i>`).join('')}</span>`;
    const ALL = { grid: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]], main: [[0, 0, .6, 1], [.6, 0, .4, .5], [.6, .5, .4, .5]], cols: [[0, 0, .333, 1], [.333, 0, .333, 1], [.666, 0, .334, 1]] };
    async function draw() {
      const st = await api.os('state').catch(() => ({ scenes: [], displays: 1 }));
      body.innerHTML = `<div class="sect">Esta ventana</div><div class="tgrid">${Object.entries(SurfOS.TILES).map(([id, [l, f]]) => `<button data-t="${id}" title="${l}" aria-label="${l}">${mini([f])}</button>`).join('')}</div><div class="chips" style="margin-top:10px"><button class="chip-btn" data-op="pin">Fijar o soltar encima</button><button class="chip-btn" data-op="only">Dejar solo esta</button>${st.displays > 1 ? '<button class="chip-btn" data-op="monitor">A la otra pantalla</button>' : ''}<button class="chip-btn" data-op="untile">Deshacer</button></div>
        <div class="sect">Todas las de esta pantalla</div><div class="tgrid big">${Object.entries(SurfOS.ARRANGE).map(([k, l]) => `<button data-a="${k}">${mini(ALL[k])}<b>${l}</b></button>`).join('')}</div>
        <div class="sect">Escenas · qué app va en cada lugar</div><div class="srow"><div class="tx"><input class="field scn" maxlength="30" placeholder="Trabajo, Clases, Edición…" aria-label="Nombre de la escena"></div><button class="btn sm scs">${I('import')}Guardar</button></div>${st.scenes.map((s, i) => `<div class="srow"><div class="tx"><div class="t">${esc(s.name)}</div><div class="s">${s.n} ${s.n === 1 ? 'ventana' : 'ventanas'}</div></div><button class="btn sm" data-s="${i}">Restaurar</button><button class="iconbtn" data-d="${i}" title="Borrar" aria-label="Borrar ${esc(s.name)}">${I('trash')}</button></div>`).join('')}`;
      $$('[data-t]', body).forEach((b) => { b.onclick = () => op('tile', b.dataset.t); }); $$('[data-op]', body).forEach((b) => { b.onclick = () => op(b.dataset.op); }); $$('[data-a]', body).forEach((b) => { b.onclick = () => op('arrange', b.dataset.a); });
      const n = $('.scn', body), save = async () => { if (!n.value.trim()) { n.focus(); return; } await op('sceneSave', n.value.trim(), true); draw(); }; $('.scs', body).onclick = save; n.onkeydown = (ev) => { if (ev.key === 'Enter') save(); };
      $$('[data-s]', body).forEach((b) => { b.onclick = () => op('sceneApply', st.scenes[+b.dataset.s].name); }); $$('[data-d]', body).forEach((b) => { b.onclick = async () => { await op('sceneDelete', st.scenes[+b.dataset.d].name, true); draw(); }; });
    }
    draw(); return { el: e };
  }
  function WhatsNewPanel() {
    const e = el('section', 'data', head(`Novedades de SurfBar ${C.versionName(P.version)}`, 'Lo que cambió en esta versión') + '<div class="pbody"><div class="empty">Cargando…</div></div>');
    wireClose(e);
    api.changelog().then((c) => {
      const sub = $('.phead .sub', e); if (sub && c.since) sub.textContent = `Todo lo nuevo desde la ${C.versionName(c.since)}, la versión que tenías`;
      const lines = String(c.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const html = lines.map((l) => l.startsWith('### ') ? `<div class="sect">${esc(l.slice(4))}</div>` : /^[-*]\s/.test(l) ? `<div class="trow" style="align-items:flex-start"><span style="color:var(--accent)">${I('check')}</span><div class="tx"><div class="s" style="color:var(--text);font-size:12.5px">${esc(l.slice(2)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</div></div></div>` : `<p class="muted" style="margin:6px 8px">${esc(l)}</p>`).join('');
      $('.pbody', e).innerHTML = (/^3\./.test(P.version || '') ? `<div class="srow"><div class="tx"><div class="t">Cambia todo Windows de una vez</div><div class="s">10 sistemas: fondo, colores, barra superior y ventanas. Puedes volver al tuyo</div></div><button class="btn sm pri nwos">${I('brush')}Elegir</button></div>` : '') + (html || '<div class="empty">Esta versión trae mejoras y correcciones.</div>');
      const nw = $('.nwos', e); if (nw) nw.onclick = () => openPanel('settings', null, { force: true, tab: 'os' });
    }).catch(() => {});
    return { el: e };
  }

  // ---------- reminders: events 10 min before, tasks due today
  const reminded = new Set();
  function checkReminders() {
    if (!S) return;
    const now = new Date(), today = ymd(now), mins = now.getHours() * 60 + now.getMinutes();
    for (const ev of D.events) {
      if (ev.date !== today || !ev.time || reminded.has(ev.id)) continue;
      const [h, m] = ev.time.split(':').map(Number);
      const left = h * 60 + m - mins;
      if (left >= 0 && left <= 10) { reminded.add(ev.id); const txt = `${ev.title} ${left ? `en ${left} min` : 'ahora'}`; toast(txt, { icon: 'calendar', ms: 10000, onClick: () => openPanel('calendar', segs.clock && segs.clock.el, { force: true }) }); api.notify('SurfBar · Calendario', txt); }
    }
    const dueKey = 'due:' + today;
    if (!reminded.has(dueKey) && mins >= 9 * 60) {
      const due = D.todos.filter((t) => !t.done && t.due && t.due <= today);
      if (due.length) { reminded.add(dueKey); const txt = due.length === 1 ? `Tarea para hoy: ${due[0].text}` : `${due.length} tareas para hoy`; toast(txt, { icon: 'check', ms: 10000, onClick: () => openPanel('todo', null, { force: true }) }); api.notify('SurfBar · Tareas', txt); }
    }
  }
  setInterval(checkReminders, 30000); setTimeout(checkReminders, 8000);

  // ---------- auto-hide dock: tuck it away, reveal at the screen edge
  // The tuck timer starts once when the pointer leaves and is never pushed back by more movement (before, every
  // mouse move restarted it, so the dock stayed up while you kept moving). A panel open keeps the dock up.
  var tuckTimer = null; // var: settings can be applied before this line runs
  var TUCK_MS = 650;
  function setTucked(v) {
    if (v === dock.classList.contains('tucked')) return;
    dock.classList.toggle('tucked', v); syncView(); reportAreas();
    if (timer.running) updTimer();
    if (stopwatch.running) swUpd();
  }
  function cancelTuck() { clearTimeout(tuckTimer); tuckTimer = null; }
  function scheduleTuck(ms = TUCK_MS) {
    if (!S || !S.autoHideDock || current || dragLock || tuckTimer || dock.classList.contains('tucked')) return;
    tuckTimer = setTimeout(() => { tuckTimer = null; if (S.autoHideDock && !current && !pv && !dragLock && !dock.matches(':hover')) setTucked(true); }, ms);
  }
  const atEdge = (ev) => {
    const p = S.position || 'bottom';
    return p === 'top' ? ev.clientY < 6 : p === 'left' ? ev.clientX < 6 : p === 'right' ? ev.clientX > window.innerWidth - 6 : ev.clientY > window.innerHeight - 6;
  };
  document.addEventListener('mousemove', (ev) => {
    if (!S || !S.autoHideDock) { cancelTuck(); setTucked(false); return; }
    const r = dock.getBoundingClientRect();
    const near = ev.clientY >= r.top - 24 && ev.clientY <= r.bottom + 24 && ev.clientX >= r.left - 24 && ev.clientX <= r.right + 24;
    if (atEdge(ev)) { cancelTuck(); setTucked(false); setIgnore(false); }
    else if (near && !dock.classList.contains('tucked')) cancelTuck();
    else scheduleTuck();
  });
  document.addEventListener('mouseleave', () => scheduleTuck());

  // ---------- in-app update
  let updState = { busy: false, progress: 0, info: null, error: '' };
  function UpdatePanel() {
    const e = el('section', 'data', head('Actualizar SurfBar', `Tienes la versión ${C.versionName(P.version)}`) + '<div class="pbody"><div class="ub"></div></div>');
    wireClose(e);
    const box = $('.ub', e);
    function draw() {
      const u = updState, i = u.info;
      if (u.busy) {
        const pct = Math.round(u.progress * 100);
        box.innerHTML = `<div class="kpi"><div class="k">${pct < 100 ? 'Descargando' : 'Instalando'} SurfBar ${esc(C.versionName(i && i.latest))}</div><div class="v tabnum">${pct}%</div><div class="bar" style="margin-top:10px;height:8px"><i style="width:${pct}%"></i></div><div class="s muted" style="margin-top:10px;font-size:12px">${pct < 100 ? 'No cierres SurfBar.' : i && i.quick ? 'SurfBar se reiniciará en un momento con la versión nueva.' : 'SurfBar se cerrará y se abrirá solo con la versión nueva.'}</div></div>`;
        return;
      }
      if (!i) { box.innerHTML = '<div class="empty">Buscando actualizaciones…</div>'; return; }
      if (u.error) {
        box.innerHTML = `<div class="kpi"><div class="k" style="color:#ff5a6e">No se pudo actualizar</div><div class="s" style="margin:6px 0 12px">${esc(u.error)}</div><button class="btn pri sm web">${I('globe')}Descargar desde el sitio</button> <button class="btn sm retry">${I('undo')}Reintentar</button></div>`;
        $('.web', box).onclick = () => api.openUrl(i.url || 'https://lukoffmon.github.io/LKMLPR/surfbar/');
        $('.retry', box).onclick = () => { u.error = ''; install(); };
        return;
      }
      if (!i.newer) { box.innerHTML = `<div class="empty">${I('check')}<br>Tienes la versión más reciente (${esc(i.current)}).</div>`; return; }
      const notes = String(i.notes || '').split('\n').map((l) => l.trim()).filter((l) => /^[-*•]/.test(l)).slice(0, 6).map((l) => `<li>${esc(l.replace(/^[-*•]\s*/, '').replace(/\*\*/g, ''))}</li>`).join('');
      box.innerHTML = `<div class="kpi"><div class="k">Versión nueva disponible</div><div class="v">SurfBar ${esc(C.versionName(i.latest))}</div>${i.size ? `<div class="s muted" style="font-size:12px">${i.quick ? `Actualización rápida · solo ${fmtBytes(i.size)} · sin reinstalar` : `${fmtBytes(i.size)} · se instala sola`} · conserva tus ajustes</div>` : ''}${notes ? `<ul style="margin:10px 0 0;padding-left:18px;color:var(--muted);font-size:12.5px;line-height:1.5">${notes}</ul>` : ''}<div style="margin-top:14px;display:flex;gap:8px"><button class="btn pri go">${I('import')}${i.canInstall ? 'Instalar ahora' : 'Descargar'}</button></div></div>`;
      $('.go', box).onclick = install;
    }
    async function install() {
      if (!updState.info || !updState.info.canInstall) { api.openUrl(updState.info ? updState.info.url : 'https://lukoffmon.github.io/LKMLPR/surfbar/'); return; }
      updState.busy = true; updState.progress = 0; draw();
      try { await api.installUpdate(); } catch (err) { updState.busy = false; updState.error = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); draw(); }
    }
    draw();
    if (!updState.busy) api.net.update(true).then((r) => { updState.info = r; draw(); }).catch((err) => { updState.info = { url: '', newer: false }; updState.error = 'Sin conexión: ' + (err.message || ''); draw(); });
    return { el: e, refresh: draw };
  }
  if (api.onUpdateProgress) api.onUpdateProgress((p) => { updState.progress = p; if (current && current.name === 'update') current.refresh(); });
  async function autoCheckUpdate() {
    if (api.demo) return;
    try {
      const r = await api.net.update(false);
      if (r && r.newer) { updState.info = r; toast(`SurfBar ${C.versionName(r.latest)} está disponible · clic para actualizar`, { icon: 'import', ms: 15000, onClick: () => openPanel('update', null, { force: true }) }); }
    } catch { /* offline: try later */ }
  }

  // ---------- SurfBar Start (opens with the Windows key)
  function StartPanel() {
    let showAll = false;
    const user = P.user || 'tú';
    const e = el('section', 'startp', `<div class="sbox"><span>${I('search')}</span><input type="text" spellcheck="false" placeholder="Escribe para buscar apps, archivos, ajustes… o dile algo al dock"></div><div class="sbody"></div><div class="sfoot"><div class="me"><span class="av"></span><b></b></div><button class="iconbtn win" title="Inicio de Windows">${I('start')}</button><button class="iconbtn set" title="Ajustes de SurfBar">${I('gear')}</button><button class="iconbtn pw" title="Energía">${I('power')}</button></div>`);
    const input = $('input', e), body = $('.sbody', e);
    $('.me b', e).textContent = user; $('.av', e).textContent = (user[0] || '?').toUpperCase();
    $('.win', e).onclick = () => { closePanel(); api.sys.command('start'); };
    $('.set', e).onclick = () => openPanel('settings', null, { force: true });
    $('.pw', e).onclick = () => openPanel('power', $('.pw', e), { force: true });
    input.addEventListener('input', () => { const v = input.value; if (v.trim()) openPanel('search', segs.search && segs.search.el, { force: true, query: v }); });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closePanel();
      if (ev.key === 'ArrowDown') { ev.preventDefault(); const t = $('.tile', body); if (t) t.focus(); }
    });
    // arrows move between tiles (6 per row); typing anywhere goes to the search box
    body.addEventListener('keydown', (ev) => {
      const tiles = $$('.tile', body); const i = tiles.indexOf(document.activeElement);
      if (i < 0) return;
      const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }[ev.key];
      if (move) { ev.preventDefault(); const n = i + move; if (n < 0) input.focus(); else if (tiles[n]) tiles[n].focus(); return; }
      if (ev.key.length === 1 && !ev.ctrlKey && !ev.altKey) { input.focus(); }
    });
    function appTile(a) {
      const b = el('button', 'tile', `<div class="ti"></div><span>${esc(a.name)}</span>`);
      iconInto($('.ti', b), a);
      b.title = a.name;
      b.onclick = () => { closePanel(); activate(a, null); };
      b.oncontextmenu = async (ev) => { ev.preventDefault(); const pinned = S.pinned.some((p) => p.name === a.name); const r = await api.menuApp({ pinned, running: windowsFor(a).length > 0, path: a.target || a.lnk || '', name: a.name }); if (r === 'pin') pin(a); if (r === 'unpin') unpin(a); if (r === 'launch') { closePanel(); launch(a); } if (r === 'reveal') api.files.reveal(a.target || a.lnk); };
      return b;
    }
    async function draw() {
      body.innerHTML = '';
      if (showAll) {
        const h = el('div', 'shead', `<b>Todas las apps</b><button class="btn sm back">${I('chevronL')}Volver</button>`);
        $('.back', h).onclick = () => { showAll = false; draw(); };
        body.append(h);
        const list = el('div', 'alist');
        let letter = '';
        APPS.forEach((a, i) => {
          const L = (a.name[0] || '#').toUpperCase();
          if (L !== letter) { letter = L; list.append(el('div', 'sect', esc(L))); }
          const r = el('button', 'res', `<div class="ico ai"></div><div class="tx"><div class="t">${esc(a.name)}</div></div>`);
          r.style.setProperty('--i', Math.min(i, 20)); r.style.width = '100%'; r.style.textAlign = 'left';
          iconInto($('.ai', r), a);
          r.onclick = () => { closePanel(); activate(a, null); };
          list.append(r);
        });
        body.append(list);
        return;
      }
      const hour = new Date().getHours();
      const hi = hour < 6 ? 'Buenas noches' : hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
      body.append(el('div', 'greet', `<b>${hi}${user && user !== 'tú' ? ', ' + esc(user) : ''}</b><span>${esc(cap(new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })))}</span>`));
      const quick = el('div', 'quick');
      [['documents', 'folder', 'Documentos'], ['downloads', 'import', 'Descargas'], ['pictures', 'image', 'Imágenes'], ['desktop', 'desktop', 'Escritorio'], ['winSettings', 'gear', 'Configuración']].forEach(([cmd, ic, label]) => {
        const b = el('button', 'qbtn', `${I(ic)}<span>${label}</span>`); b.onclick = () => { closePanel(); api.sys.command(cmd); }; quick.append(b);
      });
      [['optimize', 'spark', 'Optimizar'], ['desktop', 'wave', 'Fondo animado']].forEach(([panel, ic, label]) => {
        const b = el('button', 'qbtn', `${I(ic)}<span>${label}</span>`); b.onclick = () => openPanel(panel, null, { force: true }); quick.append(b);
      });
      body.append(quick);
      const top = APPS.filter((a) => USAGE[a.name]).sort((x, y) => USAGE[y.name] - USAGE[x.name]).slice(0, 6);
      if (top.length >= 2) {
        body.append(el('div', 'shead', '<b>Más usadas</b>'));
        const g2 = el('div', 'tiles');
        top.forEach((a, i) => { const t = appTile(a); t.style.setProperty('--i', i); g2.append(t); });
        body.append(g2);
      }
      const h = el('div', 'shead', `<b>Ancladas</b><button class="btn sm all">Todas las apps${I('chevron')}</button>`);
      $('.all', h).onclick = () => { showAll = true; draw(); };
      body.append(h);
      const grid = el('div', 'tiles');
      const seen = new Set();
      const pins = [...S.pinned, ...APPS.filter((a) => /^(configuraci[oó]n|settings|calculadora|calculator|bloc de notas|notepad|fotos|photos|paint|microsoft store|terminal)$/i.test(a.name))].filter((a) => !seen.has(a.name) && seen.add(a.name)).slice(0, 18);
      pins.forEach((a, i) => { const t = appTile(a); t.style.setProperty('--i', i); grid.append(t); });
      body.append(grid);
      const rh = el('div', 'shead', '<b>Recomendado</b>');
      body.append(rh);
      const rec = el('div', 'recs');
      body.append(rec);
      let recent = [];
      try { recent = await api.files.recent(); } catch { recent = []; }
      if (!recent.length) rec.innerHTML = '<div class="empty" style="padding:14px">Tus archivos recientes aparecerán aquí.</div>';
      recent.slice(0, 6).forEach((f, i) => {
        const r = el('button', 'res', `<div class="ico">${I(f.kind === 'Video' ? 'video' : f.kind === 'Imagen' ? 'image' : f.dir ? 'folder' : 'file')}</div><div class="tx"><div class="t">${esc(f.name)}</div><div class="s">${esc(relTime(f.mtime))}</div></div>`);
        r.style.setProperty('--i', i); r.style.textAlign = 'left';
        r.onclick = () => { closePanel(); api.files.open(f.path); };
        rec.append(r);
      });
    }
    draw();
    return { el: e, focus: () => input.focus(), refreshApps: () => draw() };
  }
  const relTime = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'Ahora' : m < 60 ? `Hace ${m} min` : m < 1440 ? `Hace ${Math.round(m / 60)} h` : `Hace ${Math.round(m / 1440)} días`; };

  const WIDGET_IMPL = { search: W_search, toggles: W_toggles, volume: W_volume, start: W_start, apps: W_apps, clock: W_clock, system: W_system, screentime: W_screentime, weather: W_weather, media: W_media, pomodoro: W_pomodoro, network: W_network, battery: W_battery, date: W_date, worldclock: W_worldclock, disk: W_disk, notes: W_notes, calendar: W_calendar,
    stopwatch: W_stopwatch, countdown: W_countdown, clipboard: W_clipboard, todo: W_todo, water: W_water, breaks: W_breaks, quote: W_quote, fx: W_fx, crypto: W_crypto, weeknum: W_weeknum, dayprogress: W_dayprogress, yearprogress: W_yearprogress, weekend: W_weekend, moon: W_moon, sun: W_sun, wind: W_wind, uv: W_uv, air: W_air, ip: W_ip, ping: W_ping, uptime: W_uptime, screenshot: W_screenshot, showdesktop: W_showdesktop, settings: W_settings, map: W_map, lock: W_lock, trash: W_trash, downloads: W_downloads, shelf: W_shelf, power: W_power, darkmode: W_darkmode, wintray: W_wintray, cleaner: W_cleaner, usb: W_usb, claude: W_claude, topmem: W_topmem, tray: W_tray, devices: W_devices, notifications: W_notifications, taskview: W_taskview, spacer: W_spacer, separator: W_separator };
  const WIDGET_ICON = { claude: 'spark', topmem: 'chip', search: 'search', toggles: 'toggle', volume: 'vol', start: 'start', apps: 'icons', clock: 'clock', system: 'chip', screentime: 'hourglass', weather: 'partly', media: 'music', pomodoro: 'timer', network: 'netdown', battery: 'battery', date: 'calendar', worldclock: 'globe', disk: 'disk', notes: 'note', calendar: 'calendar',
    stopwatch: 'timer', countdown: 'calendar', clipboard: 'copy', todo: 'check', water: 'drop', breaks: 'coffee', quote: 'note', fx: 'money', crypto: 'bitcoin', weeknum: 'calendar', dayprogress: 'clock', yearprogress: 'calendar', weekend: 'sun', moon: 'moon', sun: 'sun', wind: 'wind', uv: 'sun', air: 'leaf', ip: 'globe', ping: 'signal', uptime: 'power', screenshot: 'camera', showdesktop: 'desktop', settings: 'gear', map: 'map', lock: 'lock', trash: 'trash', downloads: 'import', shelf: 'shelf', power: 'power', darkmode: 'contrast', wintray: 'chevronUp', cleaner: 'spark', usb: 'usb', tray: 'chevronUp', devices: 'chip', notifications: 'spark', taskview: 'icons', spacer: 'drag', separator: 'drag' };

  const GADGET_ICON = { clock: 'clock', bigclock: 'clock', calendar: 'calendar', weather: 'partly', system: 'chip', network: 'netdown', note: 'note', todo: 'check', pomodoro: 'timer', countdown: 'hourglass', worldclock: 'globe', quote: 'star', photo: 'image', disks: 'disk', progress: 'hourglass', moon: 'moon', media: 'music', cassette: 'music', calc: 'calc', habits: 'star', stopwatch: 'timer', battery: 'battery', screentime: 'hourglass', water: 'drop', launcher: 'icons', zone: 'folder' };

  // ------------------------------------------------------------------ panels
  let current = null;
  // panels that fill in after opening grow: place them again so they never run off the screen
  const panelSize = new ResizeObserver(() => positionPanel());
  function openPanel(name, anchor, opts = {}) {
    if (current && current.name === name && !opts.force) { closePanel(); return; }
    closePanel(!!current && current.name === name);
    if (typeof cancelTuck === 'function') { cancelTuck(); setTucked(false); }
    const builder = PANELS[name];
    if (!builder) return;
    hidePreview();
    const p = builder(opts);
    p.el.classList.add('panel', 'pre');
    layer.append(p.el);
    panelSize.disconnect(); panelSize.observe(p.el);
    current = { name, anchor: anchor || (segs[name] && segs[name].el) || null, ...p };
    syncView(); syncJobs(); reportAreas();
    positionPanel();
    setIgnore(false);
    api.focus();
    requestAnimationFrame(() => { p.focus && p.focus(); requestAnimationFrame(() => p.el.classList.remove('pre')); });
  }
  // The first time a panel opens Chromium has to load its fonts, styles and icons (up to a tenth of a second for Inicio).
  // Done once here, unseen and while nothing else happens, so that wait never lands on a click.
  function warmPanels(names) {
    if (!names.length) return;
    requestIdleCallback(() => {
      if (current || dragLock || document.hidden) { setTimeout(() => warmPanels(names), 4000); return; }
      const p = PANELS[names[0]]({}); p.el.classList.add('panel', 'pre', 'warm'); p.el.inert = true; $('#stage').append(p.el);
      requestAnimationFrame(() => requestAnimationFrame(() => { p.cleanup && p.cleanup(); p.el.remove(); setTimeout(() => warmPanels(names.slice(1)), 250); }));
    });
  }
  // Where the dock sits when it is shown. Measuring it mid-animation, or while tucked away (auto-hide), put
  // panels below the screen edge: their bottom was cut off.
  function restingRect(node) {
    const moving = dock.classList.contains('tucked') || dock.classList.contains('enter') || dock.getAnimations().length > 0;
    if (!moving) return node.getBoundingClientRect();
    const had = ['tucked', 'enter'].filter((c) => dock.classList.contains(c));
    const tr = dock.style.transition;
    dock.style.transition = 'none';
    dock.classList.remove('tucked', 'enter');
    const r = node.getBoundingClientRect();
    had.forEach((c) => dock.classList.add(c));
    void dock.offsetWidth;
    dock.style.transition = tr;
    return r;
  }
  function positionPanel() {
    if (!current) return;
    const e = current.el;
    const dr = restingRect(dock);
    const ar = current.anchor && current.anchor.isConnected && dock.contains(current.anchor) ? restingRect(current.anchor) : current.anchor && current.anchor.isConnected ? current.anchor.getBoundingClientRect() : dr;
    const side = S.position === 'left' || S.position === 'right';
    const setGlassAt = (x, y) => { e.style.setProperty('--px', Math.round(x) + 'px'); e.style.setProperty('--py', Math.round(y) + 'px'); }; // which part of the wallpaper is behind
    // the panel is zoomed by the text size: its own lengths are in unzoomed px, the screen's are not
    const z = (S.textScale || 100) / 100, own = (px) => `${px / z}px`;
    e.style.maxWidth = side ? own(Math.round(window.innerWidth - dr.width - 27)) : '';
    const cs = getComputedStyle(e), w = parseFloat(cs.width) * z;
    if (side) {
      // next to the bar, centred on what opened it, inside the screen
      const h = Math.min(parseFloat(cs.height) * z || 560, window.innerHeight - 20);
      const cy = ar.top + ar.height / 2;
      const top = clamp(cy - h / 2, 10, window.innerHeight - h - 10);
      e.style.top = own(top); e.style.bottom = ''; e.style.maxHeight = own(window.innerHeight - 20);
      if (S.position === 'left') { e.style.left = own(dr.right + 10); e.style.right = 'auto'; }
      else { e.style.right = own(Math.round(window.innerWidth - dr.left + 10)); e.style.left = ''; } // anchored by its right edge: width can change as it fills
      e.style.setProperty('--ox', S.position === 'left' ? '0px' : own(w));
      e.style.setProperty('--oy', own(clamp(cy - top, 20, h - 20)));
      setGlassAt(S.position === 'left' ? dr.right + 10 : dr.left - 10 - w, top);
      return;
    }
    const cx = ar.left + ar.width / 2;
    const left = clamp(cx - w / 2, 10, window.innerWidth - w - 10);
    setGlassAt(left, S.position === 'top' ? dr.bottom + 10 : dr.top - 10 - parseFloat(cs.height) * z);
    e.style.left = own(left); e.style.right = '';
    e.style.setProperty('--ox', own(clamp(cx - left, 20, w - 20)));
    if (S.position === 'top') { e.style.top = own(dr.bottom + 10); e.style.bottom = ''; e.style.maxHeight = own(window.innerHeight - dr.bottom - 20); }
    else { const gap = Math.max(10, window.innerHeight - dr.top + 10); e.style.bottom = own(gap); e.style.top = ''; e.style.maxHeight = own(window.innerHeight - gap - 10); } // never below the screen edge
  }
  function closePanel(instant) {
    if (!current) return;
    const c = current; current = null;
    syncView(); syncJobs(); reportAreas();
    c.cleanup && c.cleanup();
    if (instant) c.el.remove();
    else { c.el.classList.add('out'); setTimeout(() => c.el.remove(), 220); }
    api.release();
    if (typeof scheduleTuck === 'function') scheduleTuck(900);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current && !(current.onEscape && current.onEscape())) { e.preventDefault(); closePanel(); }
  });
  api.onBlur(() => { if (holdBlur > 0) return; setTimeout(() => { if (!document.hasFocus() && holdBlur <= 0) closePanel(); }, 80); });
  window.addEventListener('resize', positionPanel);

  const head = (title, sub, extra = '') => `<div class="phead"><div style="flex:1"><h3>${esc(title)}</h3>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>${extra}<button class="iconbtn x" title="Cerrar" aria-label="Cerrar">${I('x')}</button></div>`;
  const wireClose = (e) => { const x = $('.phead .x', e); if (x) x.onclick = () => closePanel(); };

  // ---------- search
  const recentAdd = (q) => { const r = [q, ...S.recent.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6); setSettings({ recent: r }); };
  const rateCache = new Map();
  const netCache = new Map();
  const engineUrl = (q) => C.engineUrl(S.searchEngine, q);
  let WEB = { list: [], system: null }; // installed browsers and Windows' default
  const loadWeb = () => api.web.list().then((r) => { WEB = r; }).catch(() => {});
  const webName = (id) => (WEB.list.find((b) => b.id === id) || {}).name || '';
  const browserName = () => webName(S.browser) || webName(WEB.system) || 'el navegador de Windows';
  const openWeb = (url, o) => { closePanel(); return api.web.open(url, o).catch((err) => toast(osErr(err), { error: true, icon: 'globe' })); };
  // what else can be done with an address: the Tab menu of the search
  function webMore(url) {
    const mine = webName(S.browser) ? S.browser : WEB.system;
    return [['Abrir', 'external', () => openWeb(url, {})], ['Ventana privada', 'lock', () => openWeb(url, { mode: 'private' })], ['Ventana nueva', 'desktop', () => openWeb(url, { mode: 'window' })],
      ...WEB.list.filter((b) => b.id !== mine).map((b) => [`Abrir con ${b.name}`, 'globe', () => openWeb(url, { id: b.id })]),
      ['Copiar enlace', 'copy', () => { api.copy(url); toast('Enlace copiado', { icon: 'copy' }); }]];
  }

  const osErr = (err) => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  async function runAction(a, q) {
    switch (a.type) {
      case 'setting': await setSettings({ [a.setting]: a.value }); break;
      case 'os': closePanel(); try { const r = await api.os(a.op, a.arg); if (r === false) return false; } catch (err) { toast(osErr(err), { error: true }); return true; } if (a.done) toast(a.done); if (q) recentAdd(q); return true;
      case 'deskTheme': if (!(await applyDeskTheme(a.theme))) return false; if (q) recentAdd(q); return true;
      case 'profileSave': await setSettings({ profiles: C.saveProfile(S.profiles, a.name, S) }); break;
      case 'profileApply': { const p = C.findProfile(S.profiles, a.name); if (!p) return false; await setSettings({ ...p.s }); break; }
      case 'profileDelete': await setSettings({ profiles: (S.profiles || []).filter((p) => p.name !== a.name) }); break;
      case 'volume': T.volume = a.value; T.muted = false; segs.volume && segs.volume.update(); await api.sys.volume(a.value); break;
      case 'toggle': if (!(await setToggle(a.toggle, a.value))) return false; break;
      case 'media': await mediaCmd(a.cmd); break;
      case 'liquidAccount': {
        if (a.op === 'connect') { toast('Inicia sesión en la ventana de Liquid', { icon: 'liquid' }); const r = await api.liquid.connect(); toast(r.connected ? `Cuenta de Liquid conectada${r.name ? ' · ' + r.name : ''}` : 'No se conectó la cuenta', { icon: 'liquid', error: !r.connected }); }
        else { const r = await api.liquid.sync(); toast(r.connected ? (r.error || 'Liquid sincronizado') : 'Primero conecta tu cuenta de Liquid', { icon: 'liquid', error: !!r.error || !r.connected }); }
        break;
      }
      case 'liquid': {
        if (a.mix) { await api.liquid.cmd('mix'); break; }
        if (a.here) { closePanel(); await api.liquid.open(true); break; }
        if (typeof a.fav === 'boolean') { if (!L || !L.track) { toast('No hay ninguna canción de Liquid puesta', { error: true, icon: 'liquid' }); return false; } await api.liquid.favorite(L.track.id, a.fav); toast(a.fav ? 'En tus favoritas de Liquid' : 'Fuera de tus favoritas', { icon: 'heart' }); break; }
        const t = await api.liquid.playSearch(a.query);
        if (!t) { toast(`No encontré «${a.query}» en Liquid`, { error: true, icon: 'music' }); return false; }
        toast(`Sonando: ${t.t}${t.a ? ' · ' + t.a : ''}`, { icon: 'music' });
        break;
      }
      case 'widget': await setSettings({ widgets: a.value ? [...S.widgets.filter((w) => w !== a.widget), a.widget] : S.widgets.filter((w) => w !== a.widget) }); break;
      case 'panel': openPanel(a.panel, segs[a.panel] && segs[a.panel].el, { force: true, ...(a.opts || {}) }); return 'panel';
      case 'timer': startTimer(a.seconds, a.label || (a.pomodoro ? 'Pomodoro' : 'Temporizador')); break;
      case 'url': closePanel(); await api.openUrl(a.url); break;
      case 'web': closePanel(); try { await api.web.open(a.url || '', { mode: a.mode, id: a.id }); } catch (err) { toast(osErr(err), { error: true, icon: 'globe' }); return true; } if (a.mode === 'private') return true; break; // a private search is not remembered here either
      case 'power': closePanel(); holdBlur++; try { await api.sys.power(a.cmd); } finally { setTimeout(() => holdBlur--, 300); } return true;
      case 'peek': closePanel(); await api.sys.peekTaskbar(); break;
      case 'importpins': { const n = await api.apps.importTaskbar(); toast(n ? `${n} apps importadas de la barra de Windows` : 'No hay apps nuevas que importar', { icon: 'pin' }); break; }
      case 'clipclear': await api.clipClear(); break;
      case 'todo': D.todos.unshift({ id: crypto.randomUUID(), text: a.text, due: a.due || null, done: false, at: Date.now() }); await api.setData('todos', D.todos); segs.todo && segs.todo.update(); if (!S.widgets.includes('todo')) setSettings({ widgets: [...S.widgets, 'todo'] }); break;
      case 'stopwatch': stopwatch.start(); if (!S.widgets.includes('stopwatch')) setSettings({ widgets: [...S.widgets, 'stopwatch'] }); break;
      case 'water': addWater(1); break;
      case 'wallpaper': await setSettings({ wallpaper: { ...S.wallpaper, enabled: a.enabled !== false, ...(a.style ? { style: a.style } : {}), ...(a.pic ? { pic: a.pic } : {}) } }); break;
      case 'canvascenter': await api.canvas.center(); toast('Ventanas de vuelta al centro', { icon: 'target' }); break;
      case 'deskundo': { const n = await api.desk.undo(); toast(n ? `${n} archivos regresaron a su lugar` : 'No hay nada que deshacer', { icon: 'undo' }); break; }
      case 'powerplan': { const ok = await api.care.setPlan(a.plan); if (!ok) { toast('Ese plan de energía no está disponible en este equipo', { error: true }); return false; } break; }
      case 'brightness': {
        let v = a.value;
        if (v == null) { const cur = await api.sys.brightness(); if (cur == null) { toast('Esta pantalla no permite cambiar el brillo desde Windows', { error: true }); return false; } v = Math.max(0, Math.min(100, cur + a.step)); }
        try { await api.sys.brightness(v); } catch { toast('Esta pantalla no permite cambiar el brillo desde Windows', { error: true }); return false; }
        a = { ...a, done: `Brillo ${v}%` }; break;
      }
      case 'note': D.notes = (D.notes ? D.notes.replace(/\s+$/, '') + '\n' : '') + `[${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}] ` + a.text; await api.setData('notes', D.notes); segs.notes && segs.notes.update(); break;
      case 'event': D.events.push({ id: crypto.randomUUID(), ...a.event, color: 'blue', note: '' }); await api.setData('events', D.events); segs.calendar && segs.calendar.update(); break;
      case 'reset': applySettings(await api.resetSettings()); break;
      case 'gadget': closePanel(); try { await api.gadgets.add(a.gadget, a.opts); } catch (err) { toast(String(err.message || err), { error: true }); return false; } break;
      case 'gadgets': if (a.clear) await api.gadgets.clear(); else await setSettings({ gadgetsShown: !!a.visible }); break;
      case 'textScale': { const v = clamp((S.textScale || 100) + a.step, 80, 150); await setSettings({ textScale: v }); a = { ...a, done: `Texto al ${v}%` }; break; }
      case 'openSettings': openPanel('settings', null, { tab: a.section, focus: a.focus, force: true }); return 'panel';
      case 'system':
        if (a.cmd === 'surfSettings') { openPanel('settings', null, { force: true }); return 'panel'; }
        if (a.cmd === 'calendar') { openPanel('calendar', segs.clock && segs.clock.el, { force: true }); return 'panel'; }
        if (a.cmd === 'toggles') { openPanel('toggles', segs.toggles && segs.toggles.el, { force: true }); return 'panel'; }
        closePanel();
        await api.sys.command(a.cmd);
        break;
      default: return false;
    }
    if (q) recentAdd(q);
    if (a.done) showDone(a.done);
    return true;
  }

  function SearchPanel(opts) {
    const e = el('section', 'search', `<div class="results"></div><div class="cats" role="group" aria-label="Categorías" hidden></div><div class="inputbox"><input type="text" spellcheck="false" placeholder="Apps, archivos, widgets, cuentas… o dile al dock qué hacer"><div class="foot"><div class="hints"></div><button class="btn pri sm go"></button></div></div>`);
    const input = $('input', e), list = $('.results', e), hints = $('.hints', e), go = $('.go', e);
    let histIdx = -1, userMoved = false, rows = [], sel = 0, q = '', seq = 0, filesRes = [], filesFor = '', sitesRes = [], moreEl = null, confirm = '', cat = '', cats = [];

    const ctx = () => ({ settings: S, toggles: TOG, volume: T.volume, browsers: WEB.list });
    loadWeb(); api.web.search('').catch(() => {}); // bookmarks are ready by the time you type
    function appRows(query) {
      const boost = (a) => Math.min(0.15, Math.log2((USAGE[a.name] || 0) + 1) * 0.04);
      const scored = APPS.map((a) => { const s = C.fuzzyTypo(query, a.name); return [s, a, s ? s + boost(a) : 0]; }).filter(([s]) => s >= 0.5).sort((x, y) => y[2] - x[2]).slice(0, 5);
      return scored.map(([score, a]) => {
        const wins = windowsFor(a);
        const pinned = S.pinned.some((p) => p.name === a.name);
        return {
          key: 'app:' + a.name, score, kind: 'app', primary: wins.length ? 'Cambiar a' : 'Abrir',
          html: () => `<div class="ico appico"></div><div class="tx"><div class="t">${esc(a.name)}</div><div class="s">${wins.length ? 'En ejecución · ' + esc(wins[0].title) : 'App'}${pinned ? ' · en el dock' : ''}</div></div>`,
          mount: (r) => iconInto($('.appico', r), a),
          run: () => { closePanel(); recentAdd(a.name); activate(a, null); return true; },
          hints: [['↵', wins.length ? 'Cambiar a' : 'Abrir'], ['Tab', 'Más']],
          more: [
            ['Abrir', 'external', () => { closePanel(); launch(a); }],
            pinned ? ['Quitar del dock', 'pin', () => unpin(a)] : ['Anclar al dock', 'pin', () => pin(a)],
            ...(a.target || a.lnk ? [['Mostrar en la carpeta', 'folder', () => { closePanel(); api.files.reveal(a.target || a.lnk); }]] : []),
          ],
        };
      });
    }
    function fileRows() {
      return filesRes.map((f) => ({
        key: 'file:' + f.path, kind: 'file', file: f, primary: 'Abrir',
        html: () => `<div class="ico fthumb">${I(f.dir ? 'folder' : f.kind === 'Video' ? 'video' : f.kind === 'Imagen' ? 'image' : f.kind === 'Audio' ? 'music' : 'file')}</div><div class="tx"><div class="t">${esc(f.name)}</div><div class="s">${esc(f.kind)} · ${esc(f.folder.replace(/^([A-Z]:)?\\Users\\[^\\]+/i, '~'))}</div></div>`,
        mount: (r) => {
          if (f.kind === 'Imagen' || f.kind === 'Video' || f.kind === 'Programa') {
            api.files.thumb(f.path, 96).then((src) => { if (src && r.isConnected) { const box = $('.fthumb', r); box.classList.add('thumb'); box.innerHTML = `<img src="${src}" alt="">`; } }).catch(() => {});
          }
        },
        run: (alt) => { closePanel(); recentAdd(q); alt ? api.files.reveal(f.path) : api.files.open(f.path); return true; },
        hints: [['↵', 'Abrir'], ['Ctrl ↵', 'Carpeta'], ['Tab', 'Más']],
        more: [
          ['Abrir', 'external', () => { closePanel(); api.files.open(f.path); }],
          ['Mostrar en la carpeta', 'folder', () => { closePanel(); api.files.reveal(f.path); }],
          ['Copiar ruta', 'copy', () => { api.copy(f.path); toast('Ruta copiada', { icon: 'copy' }); }],
          ...(/\.(exe|lnk)$/i.test(f.name) ? [['Anclar al dock', 'pin', async () => { const a = await api.apps.fromPath(f.path); if (a) pin(a); }]] : []),
        ],
      }));
    }
    function siteRows() {
      return sitesRes.map((s) => ({
        key: 'site:' + s.url, kind: 'site', primary: 'Abrir',
        html: () => `<div class="ico">${I(s.mark ? 'star' : 'history')}</div><div class="tx"><div class="t">${esc(s.title)}</div><div class="s">${s.mark ? 'Marcador' : 'Historial'} · ${esc(s.host)}</div></div>`,
        run: () => { openWeb(s.url, {}); return true; },
        hints: [['↵', 'Abrir'], ['Tab', 'Más']], more: webMore(s.url),
      }));
    }
    function actionRow(a) {
      const site = (a.type === 'url' && /^https?:/.test(a.url)) || (a.type === 'web' && a.url);
      return {
        key: 'act:' + a.key, kind: 'action', primary: a.primary || 'Ejecutar',
        html: () => `<div class="ico">${I(a.icon === 'toggle' ? 'toggle' : a.icon || 'spark')}</div><div class="tx"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.sub || '')}</div></div>${a.swatch ? `<span class="sw" style="background:${a.swatch}"></span>` : ''}`,
        run: async () => {
          const r = await runAction(a, q);
          if (r === true && ['setting', 'volume', 'toggle', 'widget', 'reset', 'media'].includes(a.type)) { confirm = a.done || ''; draw(); }
          else if (r === true && a.type !== 'system') closePanel();
          return r;
        },
        hints: [['↵', a.primary || 'Ejecutar'], site ? ['Tab', 'Más'] : ['↑↓', 'Elegir']], more: site ? webMore(a.url) : undefined,
      };
    }
    function answerRow(ans) {
      const row = {
        key: 'ans', kind: 'answer', primary: 'Copiar',
        html: () => `<div class="ico">${I(ans.icon)}</div><div class="tx"><div class="big tabnum">${esc(ans.text || '…')}</div><div class="s">${esc(ans.sub || '')}</div></div>`,
        run: () => { if (!ans.copy) return false; api.copy(ans.copy); recentAdd(q); showDone(`Copiado: ${ans.copy}`); return true; },
        hints: [['↵', 'Copiar'], ['Tab', 'Más']],
        more: [['Copiar resultado', 'copy', () => { api.copy(ans.copy); toast('Copiado', { icon: 'copy' }); }], ['Buscar en la web', 'globe', () => { closePanel(); api.openUrl(engineUrl(q)); }]],
        answer: true,
      };
      if (ans.pending && (ans.type === 'ip' || ans.type === 'ping')) {
        // results are cached for 15 s so a redraw never re-triggers the lookup (no redraw loop)
        const fill = (v) => {
          ans.pending = false;
          if (ans.type === 'ip') { ans.text = v || 'Sin red'; ans.sub = 'Tu IP en la red local'; ans.copy = v || ''; }
          else { ans.text = v == null ? 'Sin conexión' : `${v} ms`; ans.sub = v == null ? 'No respondió internet' : v < 60 ? 'Conexión rápida' : v < 150 ? 'Conexión normal' : 'Conexión lenta'; ans.copy = v == null ? '' : String(v); }
        };
        const hit = netCache.get(ans.type);
        if (hit && Date.now() - hit.t < 15000) fill(hit.v);
        else {
          const myQ = q;
          ans.text = ans.type === 'ip' ? 'Buscando…' : 'Midiendo…'; ans.sub = '';
          (ans.type === 'ip' ? api.net.ip() : api.net.ping()).then((v) => v, () => null).then((v) => { netCache.set(ans.type, { t: Date.now(), v }); if (q === myQ) setTimeout(() => draw(true), 0); });
        }
      } else if (ans.pending) {
        const k = ans.from;
        const fill = (r) => {
          const rate = r && r.rates && r.rates[ans.to];
          if (!rate) { ans.text = 'Sin conexión'; ans.sub = 'No pude obtener el tipo de cambio'; ans.copy = ''; }
          else { const v = ans.amount * rate; ans.text = C.fmtMoney(v, ans.to); ans.sub = `${C.fmtNum(ans.amount)} ${ans.from} · 1 ${ans.from} = ${C.fmtNum(rate, 4)} ${ans.to}${r.date ? ' · ' + r.date : ''}`; ans.copy = v.toFixed(2); }
          ans.pending = false;
        };
        if (rateCache.has(k)) fill(rateCache.get(k));
        else {
          ans.text = 'Convirtiendo…'; ans.sub = `${C.fmtNum(ans.amount)} ${ans.from} → ${ans.to}`;
          const myQ = q;
          api.net.rates(k).then((r) => r, () => null).then((r) => { rateCache.set(k, r); if (!r) setTimeout(() => rateCache.delete(k), 30000); if (q === myQ) draw(true); });
        }
      }
      return row;
    }
    function widgetCards(key) {
      return (key ? [key] : []).map((w) => {
        const on = S.widgets.includes(w);
        const label = C.WIDGETS[w].label;
        const done = on ? `${label} quitado` : `${label} en el dock`;
        const r = {
          key: 'w:' + w, kind: 'widget', primary: on ? 'Quitar' : 'Agregar al dock',
          html: () => `<div class="wcard" style="flex:1;padding:0;min-width:0"><div class="demo">${I(WIDGET_ICON[w] || 'widget')}<span>${esc(label)}</span></div><div class="tx" style="flex:1;min-width:0"><div class="t">${esc(label)}</div><div class="s">${on ? 'En tu dock' : 'Funciona aquí mismo'}</div></div></div><button class="btn sm ${on ? '' : 'pri'} wbtn">${on ? 'Quitar' : 'Agregar al dock'}</button>`,
          run: async () => { await runAction({ type: 'widget', widget: w, value: !on, done }, q); confirm = done; draw(); return true; },
          hints: [['↵', on ? 'Quitar' : 'Agregar al dock']],
        };
        r.mount = (node) => { $('.wbtn', node).onclick = (ev) => { ev.stopPropagation(); r.run(); }; };
        return r;
      });
    }

    function compute() {
      const out = [];
      if (!q) return out;
      const it = C.interpret(q, ctx());
      const apps = appRows(q);
      const sections = [];
      if (it.answer) sections.push(['', [answerRow(it.answer)]]);
      if (apps.length && apps[0].score >= 0.9 && !it.actions.length) sections.push(['Apps', apps]);
      if (it.actions.length) sections.push(['Acciones', it.actions.slice(0, 6).map(actionRow)]);
      if (it.widget) sections.push(['Widgets', widgetCards(it.widget)]);
      if (apps.length && !(apps[0].score >= 0.9 && !it.actions.length)) sections.push(['Apps', apps]);
      if (sitesRes.length) sections.push([`En ${browserName()}`, siteRows()]);
      const fr = fileRows();
      if (fr.length) sections.push(['Archivos', fr]);
      sections.push(['', [{
        key: 'web', kind: 'web', primary: 'Buscar',
        html: () => `<div class="ico">${I('globe')}</div><div class="tx"><div class="t">Buscar «${esc(q)}» en la web</div><div class="s">${esc(C.engineOf(S.searchEngine)[0])} · Ctrl + ↵ desde cualquier resultado</div></div>`,
        run: () => { closePanel(); recentAdd(q); api.openUrl(engineUrl(q)); return true; },
        hints: [['↵', 'Buscar'], ['Tab', 'Más']], more: webMore(engineUrl(q)),
      }]]);
      return sections;
    }

    // 3.3: one button per kind of result; it stays chosen while you keep typing
    function pickCat(c) { cat = c; userMoved = false; draw(); list.scrollTop = 0; }
    function onlyCat(sections) {
      const name = ([t, items]) => t || (items[0] && items[0].key === 'web' ? 'Web' : '');
      cats = [...new Set(sections.filter((s) => s[1].length).map(name).filter(Boolean))];
      if (!cats.includes(cat)) cat = '';
      const bar = $('.cats', e); bar.hidden = cats.length < 2; bar.innerHTML = '';
      ['', ...cats].forEach((c) => { const b = el('button', 'chip-btn' + (c === cat ? ' sel' : ''), esc(c || 'Todo')); b.setAttribute('aria-pressed', String(c === cat)); b.onmousedown = (ev) => ev.preventDefault(); b.onclick = () => pickCat(c); bar.append(b); });
      return cat ? sections.filter((s) => name(s) === cat) : sections;
    }
    function draw(keepScroll) {
      closeMore();
      const prevKey = rows[sel] && rows[sel].key;
      const st = list.scrollTop;
      list.innerHTML = '';
      rows = [];
      if (!q) {
        cat = ''; $('.cats', e).hidden = true;
        if (S.recent.length) {
          list.append(el('div', 'sect', 'Pedido recientemente'));
          S.recent.forEach((r) => {
            const row = { key: 'rec:' + r, kind: 'recent', primary: 'Repetir', html: () => `<div class="ico">${I('history')}</div><div class="tx"><div class="t">${esc(r)}</div><div class="s">Pedido</div></div>`, run: () => { input.value = r; onInput(); return 'stay'; }, hints: [['↵', 'Repetir']] };
            rows.push(row);
          });
        }
        drawRows(0);
        list.append(el('div', 'sect', 'Prueba'));
        const chips = el('div', 'chips');
        C.TRY.forEach((t) => { const b = el('button', 'chip-btn', esc(t)); b.onclick = () => { input.value = t; onInput(); input.focus(); }; chips.append(b); });
        list.append(chips);
        list.append(el('div', 'tip-line', `${I('spark')} Abre la búsqueda desde cualquier app con <span class="kbd">${esc((P.hotkey || S.hotkey).replace('Control', 'Ctrl').replace('Space', 'Espacio'))}</span>`));
      } else {
        const sections = onlyCat(compute());
        let idx = 0;
        for (const [title, items] of sections) {
          if (!items.length) continue;
          if (title) list.append(el('div', 'sect', esc(title)));
          for (const r of items) { rows.push(r); }
          drawRows(idx); idx = rows.length;
        }
      }
      const ni = rows.findIndex((r) => r.key === prevKey);
      sel = ni >= 0 && keepScroll && userMoved ? ni : 0;
      paintSel();
      if (keepScroll) list.scrollTop = st;
      if (confirm) { const c = el('div', 'tip-line', `${I('check')}<b style="color:var(--text)">${esc(confirm)}</b>`); $('.ic', c).style.color = 'var(--accent)'; list.append(c); }
    }
    function drawRows(from) {
      for (let i = from; i < rows.length; i++) {
        const r = rows[i];
        const node = el('div', r.answer ? 'res answer' : 'res', r.html());
        node.style.setProperty('--i', i);
        node.addEventListener('mousemove', () => { if (sel !== i) { sel = i; userMoved = true; paintSel(true); } });
        node.addEventListener('click', () => execute(i, false));
        r.node = node;
        list.append(node);
        r.mount && r.mount(node);
      }
    }
    let previewFor = '';
    function paintSel(fromMouse) {
      rows.forEach((r, i) => r.node && r.node.classList.toggle('sel', i === sel));
      const r = rows[sel];
      go.textContent = r ? r.primary : 'Ejecutar';
      go.style.visibility = r ? '' : 'hidden';
      hints.innerHTML = (r ? r.hints || [] : [['↑↓', 'Navegar'], ['↵', 'Ejecutar']]).map(([k, t]) => `<span><span class="kbd">${esc(k)}</span>${esc(t)}</span>`).join('');
      if (r && r.node && !fromMouse) r.node.scrollIntoView({ block: 'nearest' });
      // big preview for images/videos (as you move through files)
      const f = r && r.file;
      const old = $('.preview', list);
      if (!f || !/Imagen|Video/.test(f.kind)) { if (old) old.remove(); previewFor = ''; return; }
      if (previewFor === f.path && old) return;
      previewFor = f.path;
      if (old) old.remove();
      const pv = el('div', 'preview', `<div class="cap">${esc(f.name)}</div>${f.kind === 'Video' ? `<div class="play">${I('play')}</div>` : ''}`);
      list.insertBefore(pv, list.firstChild);
      api.files.thumb(f.path, 640).then((src) => { if (src && pv.isConnected) { const img = new Image(); img.src = src; img.alt = ''; pv.insertBefore(img, pv.firstChild); } });
    }
    async function execute(i, alt) {
      const r = rows[i];
      if (!r) return;
      if (alt && r.kind !== 'file') { closePanel(); recentAdd(q); api.openUrl(engineUrl(q)); return; }
      const res = await r.run(alt);
      if (res === false) toast('No disponible', { error: true });
    }
    function closeMore() { if (moreEl) { moreEl.remove(); moreEl = null; } }
    function openMore() {
      const r = rows[sel];
      if (!r || !r.more) return;
      if (moreEl) { closeMore(); return; }
      moreEl = el('div', 'morelist');
      r.more.forEach(([label, icon, fn], i) => {
        const b = el('button', i === 0 ? 'sel' : '', `${I(icon)}${esc(label)}`);
        b.onclick = () => { closeMore(); fn(); };
        moreEl.append(b);
      });
      e.append(moreEl);
    }
    const fetchFiles = debounce(async (query, my) => {
      let res = [];
      try { res = await api.files.search(query); } catch { res = []; }
      if (my !== seq) return;
      filesRes = res; filesFor = query; draw(true);
    }, 110);
    const fetchSites = debounce(async (query, my) => {
      const res = await api.web.search(query).catch(() => []);
      if (my !== seq || (!res.length && !sitesRes.length)) return;
      sitesRes = res; draw(true);
    }, 90);
    function onInput(fromHistory) {
      if (fromHistory !== true) histIdx = -1;
      q = input.value.trim(); confirm = ''; userMoved = false;
      const my = ++seq;
      if (filesFor && !q.toLowerCase().startsWith(filesFor.toLowerCase())) filesRes = [];
      draw();
      if (q.length >= 2 && !C.looksLikeMath(q)) { fetchFiles(q, my); fetchSites(q, my); } else { filesRes = []; filesFor = ''; sitesRes = []; }
    }
    input.addEventListener('input', onInput);
    input.addEventListener('keydown', (ev) => {
      if (moreEl) {
        const bs = $$('button', moreEl); let i = bs.findIndex((b) => b.classList.contains('sel'));
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); bs[i].classList.remove('sel'); i = (i + (ev.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length; bs[i].classList.add('sel'); return; }
        if (ev.key === 'Enter') { ev.preventDefault(); bs[i].click(); return; }
        if (ev.key === 'Tab' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMore(); return; }
      }
      if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !$('.cats', e).hidden) { ev.preventDefault(); const l = ['', ...cats]; pickCat(l[(l.indexOf(cat) + (ev.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]); return; }
      if (ev.ctrlKey && /^[1-9]$/.test(ev.key)) { ev.preventDefault(); const i = +ev.key - 1; if (rows[i]) { sel = i; paintSel(); execute(i, false); } return; }
      if (ev.key === 'ArrowUp' && (!input.value || histIdx >= 0) && S.recent.length) { ev.preventDefault(); histIdx = Math.min(S.recent.length - 1, histIdx + 1); input.value = S.recent[histIdx]; onInput(true); input.setSelectionRange(input.value.length, input.value.length); return; }
      if (ev.key === 'ArrowDown' && histIdx >= 0) { ev.preventDefault(); histIdx--; input.value = histIdx >= 0 ? S.recent[histIdx] : ''; onInput(true); return; }
      if (ev.key === 'ArrowDown') { ev.preventDefault(); userMoved = true; sel = Math.min(rows.length - 1, sel + 1); paintSel(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); userMoved = true; sel = Math.max(0, sel - 1); paintSel(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); execute(sel, ev.ctrlKey); }
      else if (ev.key === 'Tab') { ev.preventDefault(); openMore(); }
    });
    go.onclick = () => execute(sel, false);
    draw();
    if (opts.query) { input.value = opts.query; onInput(); }
    return {
      el: e,
      focus: () => input.focus(),
      onEscape: () => { if (moreEl) { closeMore(); return true; } if (input.value) { input.value = ''; onInput(); return true; } return false; },
      onSettings: () => { if (!q) draw(true); },
      refreshApps: () => draw(true),
    };
  }

  const coverCss = (url, hue) => (url ? `background-image:url('${String(url).replace(/['"()\\]/g, (c) => '%' + c.charCodeAt(0).toString(16))}')` : `background:linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${(hue + 60) % 360} 70% 35%))`);

  // ---------- 3.3: calculator (the same arithmetic as the search)
  function CalcPanel() {
    const KEYS = ['C', '⌫', '%', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '(', '0', ')', '.', '='];
    const SAY = { C: 'Borrar todo', '⌫': 'Borrar', '/': 'Entre', '*': 'Por', '-': 'Menos', '+': 'Más', '=': 'Igual', '%': 'Por ciento', '.': 'Punto' };
    const e = el('section', 'calcp', head('Calculadora', 'Clic en el resultado para copiarlo') + `<div class="cin tabnum"></div><button class="cout tabnum" title="Copiar"></button><div class="ckeys">${KEYS.map((k) => `<button data-k="${k}" class="${'/*-+'.includes(k) ? 'op' : k === '=' ? 'eq' : ''}" aria-label="${SAY[k] || k}">${{ '*': '×', '/': '÷', '-': '−' }[k] || k}</button>`).join('')}</div>`);
    wireClose(e);
    let expr = '', last = '', done = false;
    const value = () => (expr ? C.evalMath(expr) : null);
    const draw = () => { const v = value(); $('.cin', e).textContent = done ? last : expr.replace(/\*/g, '×').replace(/\//g, '÷'); $('.cout', e).textContent = v != null ? C.fmtNum(v) : expr ? '…' : '0'; };
    const press = (k) => {
      if (k === 'C') { expr = ''; done = false; }
      else if (k === '⌫') { expr = done ? '' : expr.slice(0, -1); done = false; }
      else if (k === '=') { const v = value(); if (v != null) { last = `${expr.replace(/\*/g, '×').replace(/\//g, '÷')} =`; expr = String(+v.toPrecision(12)); done = true; } }
      else { if (done && /[\d.(]/.test(k)) expr = ''; done = false; if (expr.length < 60) expr += k; }
      draw();
    };
    $$('.ckeys button', e).forEach((b) => { b.onclick = () => press(b.dataset.k); });
    $('.cout', e).onclick = () => { const v = value(); if (v == null) return; api.copy(String(+v.toPrecision(12))); toast('Copiado', { icon: 'copy' }); };
    const onKey = (ev) => {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      const k = ev.key === 'Enter' ? '=' : ev.key === 'Backspace' ? '⌫' : ev.key === 'Delete' ? 'C' : ev.key === ',' ? '.' : ev.key;
      if (!KEYS.includes(k)) return;
      ev.preventDefault(); press(k);
    };
    document.addEventListener('keydown', onKey);
    draw();
    return { el: e, cleanup: () => document.removeEventListener('keydown', onKey) };
  }

  // ---------- control center (3.3: it was only the quick toggles)
  function TogglesPanel() {
    const e = el('section', 'togglesp', head('Centro de control', '') + `<div class="ccnow"></div><div class="qlinks"><button data-p="network">${I('wifi')}Redes</button><button data-p="sound">${I('vol')}Sonido</button><button data-p="devices" data-t="bt">${I('bluetooth')}Bluetooth</button><button data-p="devices">${I('chip')}Dispositivos</button></div><div class="sliders"><label>${I('vol')}<input type="range" class="sv" min="0" max="100" step="1"></label><label class="brow" hidden>${I('sun')}<input type="range" class="sb" min="0" max="100" step="1"></label></div><div class="cctimer"></div><div class="cctools">${[['camera', 'Captura', 'shot'], ['calc', 'Calculadora', 'calc'], ['wave', 'Ecualizador', 'eq'], ['gear', 'Ajustes', 'set']].map(([ic, l, k]) => `<button data-k="${k}">${I(ic)}${l}</button>`).join('')}</div><div class="sect ccsect">Interruptores · la estrella los pone en tu dock</div><div class="pbody"></div><div class="ccpow">${[['lock', 'lock', 'Bloquear'], ['sleep', 'moon', 'Suspender'], ['restart', 'undo', 'Reiniciar'], ['shutdown', 'power', 'Apagar']].map(([k, ic, l]) => `<button data-k="${k}">${I(ic)}${l}</button>`).join('')}</div>`);
    wireClose(e);
    const TOOLS = { shot: () => { closePanel(); api.sys.command('screenshot'); }, calc: () => openPanel('calc', null, { force: true }), eq: () => openPanel('media', null, { force: true, tab: 'eq' }), set: () => openPanel('settings', null, { force: true }) };
    $$('.cctools button', e).forEach((b) => { b.onclick = TOOLS[b.dataset.k]; });
    $$('.ccpow button', e).forEach((b) => { b.onclick = () => runAction(b.dataset.k === 'lock' ? { type: 'system', cmd: 'lock' } : { type: 'power', cmd: b.dataset.k }); });
    let nowSig = '', timerSig = '';
    function drawMusic() {
      const n = nowInfo(), sig = JSON.stringify([n.title, n.sub, n.playing, n.cover]);
      if (sig === nowSig) return; // time moved, nothing to repaint: the focus stays on the button
      nowSig = sig;
      const box = $('.ccnow', e);
      box.innerHTML = `<button class="cv" style="${coverCss(n.cover, n.hue)}" title="Abrir el reproductor">${n.cover ? '' : I(n.liquid ? 'liquid' : 'music')}</button><div class="tx"><div class="t">${esc(n.title)}</div><div class="s">${esc(n.sub)}</div></div><button class="iconbtn" data-c="prev" title="Anterior">${I('prev')}</button><button class="iconbtn" data-c="toggle" title="${n.playing ? 'Pausar' : 'Reproducir'}">${I(n.playing ? 'pause' : 'play')}</button><button class="iconbtn" data-c="next" title="Siguiente">${I('next')}</button>`;
      $('.cv', box).onclick = () => openPanel('media', null, { force: true });
      $$('[data-c]', box).forEach((b) => { b.onclick = () => { mediaCmd(b.dataset.c); drawMusic(); }; });
    }
    function drawTimer() {
      const box = $('.cctimer', e), busy = timer.running || timer.remaining < timer.total, sig = `${busy}:${timer.running}`;
      if (sig !== timerSig) {
        timerSig = sig;
        box.innerHTML = `<div class="tl">${I('timer')}<b>${busy ? esc(timer.label) : 'Minutos'}</b><span class="tabnum left"></span></div>` + (busy
          ? `<button class="iconbtn tp" title="${timer.running ? 'Pausar' : 'Continuar'}">${I(timer.running ? 'pause' : 'play')}</button><button class="iconbtn ts" title="Cancelar">${I('x')}</button>`
          : [1, 5, 10, 15, 30, 60].map((m) => `<button class="chip-btn" data-m="${m}" aria-label="${m} minutos">${m}</button>`).join(''));
        $$('[data-m]', box).forEach((b) => { b.onclick = () => { startTimer(b.dataset.m * 60, 'Temporizador'); drawTimer(); }; });
        if (busy) { $('.tp', box).onclick = () => { pauseTimer(); drawTimer(); }; $('.ts', box).onclick = () => { resetTimer(); drawTimer(); }; }
      }
      put($('.left', box), busy ? fmtClock(timer.remaining) : '');
    }
    drawMusic(); drawTimer();
    $$('.qlinks button', e).forEach((b) => { b.onclick = () => openPanel(b.dataset.p, null, { force: true, tab: b.dataset.t }); });
    const body = $('.pbody', e);
    const sv = $('.sv', e), sb = $('.sb', e);
    const paintR = (r) => r.style.setProperty('--p', r.value + '%');
    sv.value = T.volume ?? 50; paintR(sv);
    sv.addEventListener('pointerdown', () => { dragLock = true; }); sv.addEventListener('pointerup', () => { dragLock = false; });
    sv.addEventListener('input', debounce(() => { paintR(sv); const v = +sv.value; T.volume = v; lastVol = v; segs.volume && segs.volume.update(); api.sys.volume(v); }, 30));
    api.sys.brightness().then((b) => { if (b == null) return; $('.brow', e).hidden = false; sb.value = b; paintR(sb); }).catch(() => {});
    sb.addEventListener('pointerdown', () => { dragLock = true; }); sb.addEventListener('pointerup', () => { dragLock = false; });
    sb.addEventListener('input', () => paintR(sb));
    sb.addEventListener('change', () => api.sys.brightness(+sb.value).catch(() => toast('Esta pantalla no permite cambiar el brillo', { error: true })));
    function draw() {
      body.innerHTML = '';
      TOGGLE_DEFS.forEach((d, i) => {
        const on = !!TOG[d.id];
        const pinned = S.dockToggles.includes(d.id);
        const r = el('div', 'trow' + (on && !d.ext ? ' on' : ''), `<div class="tic">${I(d.icon)}</div><div class="tx"><div class="t">${esc(d.label)}</div><div class="s">${esc(d.ext ? d.sub : (TOG[d.id] == null ? d.sub : on ? 'Activado' : 'Desactivado'))}</div></div><button class="iconbtn star${pinned ? ' on' : ''}" title="${pinned ? 'Quitar del dock' : 'Poner en el dock'}">${I('star')}</button><button class="sw2${d.ext ? ' ext' : on ? ' on' : ''}" title="${esc(d.label)}">${d.ext ? I('external') : ''}</button>`);
        r.style.setProperty('--i', i);
        if (d.ext) { const ic = $('.sw2 .ic', r); ic.style.cssText = 'width:14px;height:14px;margin:4px auto;color:var(--muted)'; }
        $('.sw2', r).onclick = () => setToggle(d.id, !on);
        $('.star', r).onclick = () => setSettings({ dockToggles: pinned ? S.dockToggles.filter((x) => x !== d.id) : [...S.dockToggles, d.id].slice(0, 8) }).then(draw);
        body.append(r);
      });
    }
    draw();
    refreshToggles();
    const iv = setInterval(refreshToggles, 5000);
    return { el: e, drawMusic, drawTimer, refresh: () => { const st = body.scrollTop; draw(); body.scrollTop = st; $$('.trow', body).forEach((r) => { r.style.animation = 'none'; }); }, cleanup: () => { clearInterval(iv); } };
  }

  // ---------- calendar
  const EV_COLORS = { blue: '#3d8bff', red: '#ff4d5e', green: '#22c55e', purple: '#8b5cf6', orange: '#ff8a1f', pink: '#ff3d7f', teal: '#14b8a6' };
  function CalendarPanel() {
    const now = new Date();
    let view = new Date(now.getFullYear(), now.getMonth(), 1);
    let selDay = ymd(now);
    let color = 'blue';
    const e = el('section', 'cal', `<div class="phead"><span style="color:var(--accent)">${I('calendar')}</span><h3 class="mt"></h3><button class="btn sm today">Hoy</button><button class="iconbtn prev" aria-label="Mes anterior">${I('chevronL')}</button><button class="iconbtn next" aria-label="Mes siguiente">${I('chevron')}</button><button class="iconbtn imp" title="Importar .ics">${I('import')}</button><button class="iconbtn x" aria-label="Cerrar">${I('x')}</button></div><div class="body"><div class="grid7"></div><div class="agenda"><div class="sect ah"></div><div class="list"></div><form class="addform"><input class="field ti" placeholder="Nuevo evento… (ej. Dentista)" maxlength="120"><div class="row"><input class="field tm" type="time" style="width:120px"><button class="btn pri sm" type="submit" style="margin-left:auto">${I('plus')}Agregar</button></div><div class="colors"></div></form></div></div>`);
    wireClose(e);
    const grid = $('.grid7', e), lst = $('.list', e);
    $('.colors', e).innerHTML = Object.entries(EV_COLORS).map(([k, v]) => `<button type="button" data-c="${k}" style="background:${v};color:${v}" class="${k === color ? 'sel' : ''}"></button>`).join('');
    $$('.colors button', e).forEach((b) => { b.onclick = () => { color = b.dataset.c; $$('.colors button', e).forEach((x) => x.classList.toggle('sel', x === b)); }; });
    $('.prev', e).onclick = () => { view = new Date(view.getFullYear(), view.getMonth() - 1, 1); drawGrid(-1); };
    $('.next', e).onclick = () => { view = new Date(view.getFullYear(), view.getMonth() + 1, 1); drawGrid(1); };
    $('.today', e).onclick = () => { view = new Date(now.getFullYear(), now.getMonth(), 1); selDay = ymd(new Date()); drawGrid(0); drawAgenda(); };
    $('.imp', e).onclick = async () => {
      holdBlur++;
      try {
        const evs = await api.importCalendar();
        if (evs && evs.length) { D.events.push(...evs); await api.setData('events', D.events); toast(`${evs.length} eventos importados`, { icon: 'calendar' }); drawGrid(0); drawAgenda(); }
      } finally { setTimeout(() => holdBlur--, 300); }
    };
    $('form', e).onsubmit = async (ev) => {
      ev.preventDefault();
      const title = $('.ti', e).value.trim();
      if (!title) { $('.ti', e).focus(); return; }
      D.events.push({ id: crypto.randomUUID(), date: selDay, time: $('.tm', e).value || null, title, color, note: '' });
      await api.setData('events', D.events);
      $('.ti', e).value = ''; $('.tm', e).value = '';
      drawGrid(0); drawAgenda(); segs.calendar && segs.calendar.update();
    };
    function drawGrid(dir) {
      $('.mt', e).textContent = `${cap(MONTHS[view.getMonth()])} ${view.getFullYear()}`;
      const start = new Date(view); start.setDate(1 - ((view.getDay() + 6) % 7));
      const today = ymd(new Date());
      const byDay = {};
      for (const ev of D.events) (byDay[ev.date] = byDay[ev.date] || []).push(ev);
      let html = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => `<div class="wd">${d}</div>`).join('');
      for (let i = 0; i < 42; i++) {
        const d = new Date(start); d.setDate(start.getDate() + i);
        const k = ymd(d);
        const evs = byDay[k] || [];
        html += `<button class="day${d.getMonth() !== view.getMonth() ? ' other' : ''}${k === today ? ' today' : ''}${k === selDay ? ' sel' : ''}" data-d="${k}"><span class="n">${d.getDate()}</span><span class="dots">${evs.slice(0, 4).map((x) => `<i style="background:${EV_COLORS[x.color] || EV_COLORS.blue}"></i>`).join('')}</span></button>`;
      }
      grid.innerHTML = html;
      if (dir) swap(grid, dir * 24, 0);
      $$('.day', grid).forEach((b) => { b.onclick = () => { selDay = b.dataset.d; $$('.day', grid).forEach((x) => x.classList.toggle('sel', x === b)); drawAgenda(); }; });
    }
    function drawAgenda() {
      const d = new Date(selDay + 'T12:00:00');
      const evs = D.events.filter((x) => x.date === selDay).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      $('.ah', e).textContent = `${selDay === ymd(new Date()) ? 'Hoy · ' : ''}${d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })} · ${evs.length} ${evs.length === 1 ? 'evento' : 'eventos'}`;
      lst.innerHTML = evs.length ? '' : `<div class="empty">Nada agendado.<br>Escribe abajo o en la búsqueda: <b>evento mañana 5pm dentista</b></div>`;
      evs.forEach((x, i) => {
        const r = el('div', 'ev', `<div class="tm tabnum">${x.time ? esc(fmtTime(x.time)) : 'Todo el día'}</div><div class="bar2" style="background:${EV_COLORS[x.color] || EV_COLORS.blue}"></div><div style="flex:1;min-width:0"><div class="t">${esc(x.title)}</div>${x.note ? `<div class="s">${esc(x.note)}</div>` : ''}</div><button class="iconbtn del" title="Eliminar">${I('trash')}</button>`);
        r.style.setProperty('--i', i);
        $('.del', r).onclick = async () => { D.events = D.events.filter((y) => y.id !== x.id); await api.setData('events', D.events); drawGrid(0); drawAgenda(); segs.calendar && segs.calendar.update(); };
        lst.append(r);
      });
    }
    drawGrid(0); drawAgenda();
    return { el: e };
  }
  const fmtTime = (t) => { if (S.clock24) return t; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'pm' : 'am'}`; };

  // ---------- charts
  function drawChart(canvas, series, opts = {}) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d', { willReadFrequently: true }); // drawn by the processor: waking the graphics card for two small charts froze the opening
    g.scale(dpr, dpr);
    const max = opts.max || Math.max(1, ...series.flatMap((s) => s.data));
    series.forEach((s) => {
      const n = s.data.length; if (n < 2) return;
      const pts = s.data.map((v, i) => [(i / (n - 1)) * w, h - 4 - (v / max) * (h - 8)]);
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = s.color; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      g.lineTo(pts[n - 1][0], h); g.lineTo(pts[0][0], h); g.closePath();
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, s.color + '55'); grd.addColorStop(1, s.color + '00');
      g.fillStyle = grd; g.fill();
    });
  }
  function SystemPanel() {
    const e = el('section', 'data', head('Rendimiento', 'En vivo') + `<div class="pbody"><div class="kpis"><div class="kpi"><div class="k">CPU</div><div class="v c tabnum"></div></div><div class="kpi"><div class="k">Memoria</div><div class="v m tabnum"></div></div></div><div class="chartbox"><div class="h"><span>CPU y memoria</span><span><b style="color:${'#3d8bff'}">●</b> CPU <b style="color:#31d07c">●</b> RAM</span></div><canvas class="chart c1"></canvas></div><div class="chartbox"><div class="h"><span>Red</span><span class="nr tabnum"></span></div><canvas class="chart c2"></canvas></div><div class="kpis"><div class="kpi"><div class="k">Disco</div><div class="v dk tabnum"></div></div><div class="kpi"><div class="k">Encendida desde hace</div><div class="v up tabnum"></div></div></div></div>`);
    wireClose(e);
    const upd = () => {
      put($('.c', e), `${T.cpu}<small>%</small>`, true);
      put($('.m', e), `${T.mem}<small>% de ${fmtBytes(T.memTotal || 0)}</small>`, true);
      put($('.nr', e), `↓ ${fmtRate(T.rx || 0)}  ↑ ${fmtRate(T.tx || 0)}`);
      put($('.dk', e), T.disk ? `${fmtBytes(T.disk.free)}<small> libres de ${fmtBytes(T.disk.total)}</small>` : '—', true);
      put($('.up', e), fmtDur(T.uptime || 0));
      const h = T.history || {};
      drawChart($('.c1', e), [{ data: h.cpu || [], color: '#3d8bff' }, { data: h.mem || [], color: '#31d07c' }], { max: 100 });
      drawChart($('.c2', e), [{ data: h.rx || [], color: '#22d3ee' }, { data: h.tx || [], color: '#ff8a1f' }]);
    };
    requestAnimationFrame(upd);
    return { el: e, tick: upd };
  }
  function ScreenPanel() {
    const sc = T.screen || { total: 0, hours: [] };
    const hrs = Array.from({ length: 24 }, (_, i) => sc.hours[i] || 0);
    const max = Math.max(600, ...hrs);
    const nowH = new Date().getHours();
    const e = el('section', 'data', head('Tiempo en pantalla', 'Hoy, sin contar inactividad ni pantalla bloqueada') + `<div class="pbody"><div class="kpis"><div class="kpi"><div class="k">Hoy</div><div class="v tabnum">${fmtDur(sc.total)}</div></div><div class="kpi"><div class="k">Hora más activa</div><div class="v tabnum">${sc.total ? `${hrs.indexOf(Math.max(...hrs))}:00` : '—'}</div></div></div><div class="chartbox"><div class="h"><span>Por hora</span><span>minutos</span></div><div class="hbars">${hrs.map((v, i) => `<div><i class="${i > nowH ? 'dim' : ''}" style="height:${Math.max(2, (v / max) * 100)}%;--i:${i}" title="${i}:00 · ${Math.round(v / 60)} min"></i><span>${i % 6 === 0 ? i : ''}</span></div>`).join('')}</div></div></div>`);
    wireClose(e);
    return { el: e };
  }
  function WeatherPanel() {
    const e = el('section', 'data', '');
    function draw() {
      const w = WX;
      e.innerHTML = head(w ? w.city : S.city.name, w ? `Actualizado ${new Date(w.at).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}` : 'Cargando…', `<button class="iconbtn rf" title="Actualizar">${I('undo')}</button>`) + '<div class="pbody"></div>';
      wireClose(e);
      $('.rf', e).onclick = () => loadWeather(true);
      const body = $('.pbody', e);
      if (!w) { body.innerHTML = '<div class="empty">Sin datos del clima. Revisa tu conexión o cambia la ciudad en Ajustes → Sistema.</div>'; return; }
      const lo = Math.min(...w.daily.map((d) => d.lo)), hi = Math.max(...w.daily.map((d) => d.hi));
      body.innerHTML = `<div class="wxhero"><span class="t tabnum">${w.temp}°</span>${I(!w.isDay && (w.icon === 'sun' || w.icon === 'partly') ? 'moon' : w.icon)}<div class="stack"><b>${esc(w.label)}</b><span class="muted">Máx ${w.hi}° · Mín ${w.lo}°</span><span class="muted">Se siente ${w.feels}° · Viento ${w.wind} ${w.units === 'f' ? 'mph' : 'km/h'}</span><span class="muted">Humedad ${w.humidity}%</span></div></div>
        <div class="hourly">${w.hourly.map((h, i) => `<div style="--i:${i}"><span class="muted">${i === 0 ? 'Ahora' : new Date(h.t).getHours() + ':00'}</span>${I(h.icon)}<b class="tabnum">${h.temp}°</b><span class="muted" style="font-size:10px">${h.pop ? h.pop + '%' : ''}</span></div>`).join('')}</div>
        <div class="daily">${w.daily.map((d, i) => { const dd = new Date(d.t + 'T12:00:00'); const l = ((d.lo - lo) / Math.max(1, hi - lo)) * 100, r = ((d.hi - lo) / Math.max(1, hi - lo)) * 100; return `<div><span>${i === 0 ? 'Hoy' : cap(dd.toLocaleDateString('es-MX', { weekday: 'short' }))}</span>${I(d.icon)}<span class="rng"><i style="left:${l}%;right:${100 - r}%"></i></span><span class="muted tabnum">${d.lo}°</span><b class="tabnum">${d.hi}°</b></div>`; }).join('')}</div>`;
    }
    draw();
    loadWeather();
    return { el: e, refresh: draw };
  }
  // Reproductor: Liquid (playlists, search, queue) with the system player on top when another app is the one playing.
  function MediaPanel(opts = {}) {
    const e = el('section', 'data liquidp', '');
    let tab = opts.tab || 'home', home = null, query = opts.q || '', results = null, plOpen = null, seeking = false, searchTimer = 0, nowSig = '', queueSig = '';
    const mmss = (sec) => { sec = Math.max(0, Math.floor(sec || 0)); return `${Math.floor(sec / 60)}:${pad(sec % 60)}`; };
    const trackRow = (t, i) => `<button class="lrow${L && L.track && L.track.id === t.id ? ' cur' : ''}" data-i="${i}"><span class="lcv" style="${coverCss(t.c, hash(t.t + t.a) % 360)}"></span><span class="ltx"><span class="lt">${esc(t.t)}</span><span class="la">${esc(t.a || '')}</span></span><span class="ld tabnum">${t.d ? mmss(t.d) : ''}</span></button>`;
    // Liquid names its playlist icons "ic:heart"; these are the closest ones here
    const EMOJI = { heart: 'heart', spark: 'spark', moon: 'moon', star: 'star', bolt: 'bolt', flame: 'bolt', wave: 'wave', mic: 'mic', radio: 'signal', clock: 'clock', trophy: 'star', gem: 'star', gift: 'spark', inbox: 'import', flask: 'spark' };
    const emblem = (x) => { const m = /^ic:([a-z]+)$/.exec(x || ''); return m ? `<i class="lem ico">${I(EMOJI[m[1]] || 'music')}</i>` : x ? `<i class="lem">${esc(x)}</i>` : ''; };

    const ago = (sec) => { if (!sec) return 'sin sincronizar'; const m = Math.round((Date.now() / 1000 - sec) / 60); return m < 1 ? 'sincronizado ahora' : m < 60 ? `sincronizado hace ${m} min` : m < 1440 ? `sincronizado hace ${Math.round(m / 60)} h` : `sincronizado hace ${Math.round(m / 1440)} d`; };
    function accountCard(a) {
      if (!a || !a.connected) return `<div class="lacc off"><div class="lav">${I('liquid')}</div><div class="ltx2"><b>Conecta tu cuenta de Liquid</b><span class="muted">Tus favoritas, tus playlists y lo que escuchaste, aquí. Inicias sesión en la página de Liquid, como siempre.</span>${a && a.error ? `<span class="lerr">${esc(a.error)}</span>` : ''}</div><button class="btn sm pri lcon">${a && a.syncing ? 'Conectando…' : 'Conectar'}</button></div>`;
      return `<div class="lacc"><div class="lav">${esc((a.name || 'L').slice(0, 1).toUpperCase())}</div><div class="ltx2"><b>${a.name ? 'Hola, ' + esc(a.name) : 'Tu cuenta de Liquid'}</b><span class="muted">${a.syncing ? 'Sincronizando…' : esc(ago(a.lastSync))} · ${a.favorites} favoritas · ${a.playlists} playlists</span>${a.error ? `<span class="lerr">${esc(a.error)}</span>` : ''}</div><button class="iconbtn lsy" title="Sincronizar ahora"${a.syncing ? ' disabled' : ''}>${I('undo')}</button><button class="iconbtn lout" title="Desconectar la cuenta">${I('x')}</button></div>`;
    }
    function wireAccount(box) {
      const con = $('.lcon', box); if (con) con.onclick = async () => { con.textContent = 'Esperando…'; const r = await api.liquid.connect(); home = null; if (r.connected) toast(`Cuenta de Liquid conectada${r.name ? ' · ' + r.name : ''}`, { icon: 'liquid' }); drawBody(); };
      const sy = $('.lsy', box); if (sy) sy.onclick = async () => { sy.disabled = true; sy.classList.add('spin'); await api.liquid.sync(); home = null; drawBody(); };
      const out = $('.lout', box); if (out) out.onclick = async () => { if (!confirm('¿Desconectar tu cuenta de Liquid de SurfBar? Tu cuenta y tus datos en Liquid no se tocan.')) return; await api.liquid.disconnect(); home = null; drawBody(); toast('Cuenta de Liquid desconectada', { icon: 'liquid' }); };
    }
    function nowCard() {
      const n = nowInfo();
      const lq = n.liquid;
      const pct = n.duration ? Math.min(100, (n.time / n.duration) * 100) : 0;
      return `<div class="lnow${n.playing ? ' on' : ''}"><div class="lbig" style="${coverCss(n.cover, n.hue)}">${n.cover ? '' : I(lq ? 'liquid' : 'music')}</div><div class="lmeta"><div class="lsrc">${lq ? `${I('liquid')}Liquid` : esc(n.app || 'Windows')}</div><div class="lt2">${esc(n.title)}</div><div class="la2 muted">${esc(n.sub)}</div>${lq && L && L.track && L.error ? `<div class="lerr" role="status">${esc(L.error)}</div>` : lq && n.loading && !n.playing ? '<div class="la2 muted" role="status">Cargando…</div>' : ''}
        ${lq && L && L.track ? `<input class="lseek" type="range" min="0" max="${Math.max(1, Math.round(n.duration))}" step="1" value="${Math.round(n.time)}" style="--p:${pct}%" aria-label="Posición"><div class="ltimes tabnum muted"><span class="tc">${mmss(n.time)}</span><span>${mmss(n.duration)}</span></div>` : n.duration ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}
        <div class="lctl">${lq ? `<button class="lsh${L && L.shuffle ? ' on' : ''}" title="Aleatorio">${I('shuffle')}</button>` : ''}<button class="pv" title="Anterior">${I('prev')}</button><button class="pp big" title="${n.playing ? 'Pausar' : 'Reproducir'}">${I(n.playing ? 'pause' : 'play')}</button><button class="nx" title="Siguiente">${I('next')}</button>${lq && L && L.track && L.account && L.account.connected ? `<button class="lfv${L.fav ? ' on' : ''}" title="${L.fav ? 'Quitar de favoritas' : 'Guardar en favoritas'}" aria-pressed="${!!L.fav}">${I('heart')}</button>` : ''}${lq ? `<button class="lrp${L && L.repeat !== 'off' ? ' on' : ''}" title="${{ off: 'Repetir: no', all: 'Repetir todo', one: 'Repetir esta' }[(L && L.repeat) || 'off']}">${I(L && L.repeat === 'one' ? 'repeat1' : 'repeat')}</button>` : ''}</div>
        ${lq && L ? `<div class="lvol">${I('vol')}<input type="range" min="0" max="100" step="1" value="${L.volume ?? 80}" style="--p:${L.volume ?? 80}%" aria-label="Volumen de Liquid"></div>` : ''}</div></div>`;
    }
    function wireNow(box) {
      $('.pv', box).onclick = () => mediaCmd('prev'); $('.nx', box).onclick = () => mediaCmd('next'); $('.pp', box).onclick = () => mediaCmd('toggle');
      const sh = $('.lsh', box); if (sh) sh.onclick = () => api.liquid.cmd('shuffle');
      const fv = $('.lfv', box); if (fv) fv.onclick = () => api.liquid.favorite(L.track.id, !L.fav).catch((err) => toast(cleanErr(err), { error: true }));
      const rp = $('.lrp', box); if (rp) rp.onclick = () => api.liquid.cmd('repeat');
      const sk = $('.lseek', box);
      if (sk) {
        sk.oninput = () => { seeking = true; sk.style.setProperty('--p', `${(sk.value / sk.max) * 100}%`); $('.tc', box).textContent = mmss(+sk.value); };
        sk.onchange = () => { seeking = false; api.liquid.cmd('seek', +sk.value); };
      }
      const vol = $('.lvol input', box);
      if (vol) vol.oninput = debounce(() => { vol.style.setProperty('--p', `${vol.value}%`); api.liquid.cmd('volume', +vol.value); }, 40);
    }
    function drawNow() {
      if (seeking) return;
      const box = $('.nowbox', e); if (!box) return;
      // only the time moved: move the slider and leave the buttons alone (focus and volume drags survive)
      const n = nowInfo(), sig = JSON.stringify([n.title, n.sub, n.playing, n.liquid, n.cover, n.duration, n.loading, n.liquid && L ? [L.shuffle, L.repeat, L.fav, L.error, L.account && L.account.connected] : 0]);
      if (sig === nowSig && box.firstChild) {
        const pct = n.duration ? Math.min(100, (n.time / n.duration) * 100) : 0, sk = $('.lseek', box), vol = $('.lvol input', box), bar = $('.prog i', box);
        if (sk) { sk.value = Math.round(n.time); sk.style.setProperty('--p', `${pct}%`); $('.tc', box).textContent = mmss(n.time); }
        if (vol && L && !vol.matches(':active')) { vol.value = L.volume ?? 80; vol.style.setProperty('--p', `${vol.value}%`); }
        if (bar) bar.style.width = `${pct}%`;
        return;
      }
      nowSig = sig;
      box.innerHTML = nowCard(); wireNow(box);
      // the system player is on top but Liquid has something loaded: a small line to switch back
      const alt = $('.lalt', e);
      if (alt) {
        const showAlt = which() === 'system' && S.liquid && L && L.track;
        alt.hidden = !showAlt;
        if (showAlt) { alt.innerHTML = `${I('liquid')}<span>En pausa en Liquid: <b>${esc(L.track.t)}</b></span><button class="btn sm">${I('play')}Seguir</button>`; $('button', alt).onclick = () => api.liquid.cmd('play'); }
      }
      $$('.lrow', e).forEach((r) => r.classList.toggle('cur', !!(L && L.track && r.dataset.id === L.track.id)));
    }

    function draw() {
      nowSig = '';
      e.innerHTML = head('Reproductor', S.liquid ? 'Liquid · tu música, o la app que esté sonando' : 'Controla la música de cualquier app', S.liquid ? `<button class="iconbtn lweb" title="${L && L.track ? 'Seguir en la página de Liquid' : 'Abrir Liquid en el navegador'}">${I('external')}</button>` : '') +
        `<div class="pbody"><div class="nowbox"></div><div class="lalt" hidden></div>${S.liquid ? `<div class="otabs segctl ltabs">${[['home', 'Playlists'], ['search', 'Buscar'], ['queue', 'A continuación'], ['eq', 'Ecualizador']].map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'sel' : ''}">${l}</button>`).join('')}</div><div class="lbody"></div>` : `<div class="tip-line">${I('liquid')} Activa Liquid en Ajustes → Widgets para escuchar tu música aquí.</div>`}</div>`;
      wireClose(e);
      const web = $('.lweb', e); if (web) web.onclick = () => api.liquid.open(true);
      $$('.ltabs button', e).forEach((b) => { b.onclick = () => { tab = b.dataset.t; plOpen = null; $$('.ltabs button', e).forEach((x) => x.classList.toggle('sel', x === b)); drawBody(); swap($('.lbody', e)); }; });
      drawNow();
      if (S.liquid) drawBody();
    }
    // inQueue: the list is what comes next (a click jumps there, the button takes the song out)
    function listInto(box, tracks, ctxIds, inQueue) {
      const act = inQueue ? ['x', 'Quitar de la cola'] : ['plus', 'Que suene después'];
      box.innerHTML = tracks.map((t, i) => `<div class="lrw">${trackRow(t, i)}<button class="iconbtn lact" data-i="${i}" title="${act[1]}" aria-label="${act[1]}: ${esc(t.t)}">${I(act[0])}</button></div>`).join('') || '<div class="empty">Nada por aquí</div>';
      $$('.lact', box).forEach((x) => { x.onclick = async () => { const t = tracks[+x.dataset.i]; try { if (inQueue) await api.liquid.unqueue(t.id); else if (await api.liquid.playNext(t.id)) toast(`Después suena: ${t.t}`, { icon: 'music' }); } catch (err) { toast(cleanErr(err), { error: true }); } }; });
      $$('.lrow', box).forEach((r) => { const t = tracks[+r.dataset.i]; r.dataset.id = t.id; r.onclick = () => { (inQueue ? api.liquid.jump(t.id) : api.liquid.playTrack(t.id, ctxIds || tracks.map((x) => x.id))).catch((err) => toast(cleanErr(err), { error: true })); }; });
    }
    function drawEq(b) {
      const HZ = ['31', '62', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
      const PRE = [['Plano', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ['Graves', [7, 6, 5, 3, 1, 0, 0, 0, 0, 0]], ['Agudos', [0, 0, 0, 0, 0, 1, 3, 5, 6, 7]], ['Voz', [-3, -2, -1, 1, 3, 4, 4, 3, 1, 0]], ['Pop', [-1, 0, 2, 3, 4, 3, 1, 0, 0, -1]], ['Rock', [5, 4, 3, 1, -1, -1, 1, 3, 4, 5]], ['Jazz', [3, 2, 1, 2, -1, -1, 0, 1, 3, 4]], ['Clásica', [4, 3, 2, 1, -1, -1, 0, 2, 3, 4]]];
      let q = (L && L.eq) || { on: false, gains: PRE[0][1] };
      b.innerHTML = `<div class="srow"><div class="tx"><div class="t">Ecualizador</div><div class="s">Cambia el sonido de Liquid. Otras apps no se tocan.</div></div><button class="sw2 eqon" aria-label="Ecualizador"></button></div><div class="chips eqpre">${PRE.map(([n], i) => `<button class="chip-btn" data-i="${i}">${n}</button>`).join('')}</div><div class="eqb">${HZ.map((h, i) => `<label><b class="tabnum"></b><input type="range" min="-12" max="12" step="1" data-i="${i}" aria-label="${h} Hz"><span>${h}</span></label>`).join('')}</div>`;
      const paint = () => {
        $('.eqon', b).classList.toggle('on', q.on); $('.eqb', b).classList.toggle('off', !q.on);
        $$('.eqb label', b).forEach((l, i) => { const v = Math.round(q.gains[i]), r = $('input', l); r.value = v; r.style.setProperty('--p', `${((v + 12) / 24) * 100}%`); $('b', l).textContent = (v > 0 ? '+' : '') + v; });
        $$('.eqpre button', b).forEach((x, i) => x.classList.toggle('sel', q.on && PRE[i][1].every((v, k) => v === q.gains[k])));
      };
      const send = debounce(() => api.liquid.cmd('eq', q).catch((err) => toast(cleanErr(err), { error: true })), 60);
      const set = (n) => { q = { ...q, ...n }; paint(); send(); };
      $('.eqon', b).onclick = () => set({ on: !q.on });
      $$('.eqpre button', b).forEach((x) => { x.onclick = () => set({ on: true, gains: PRE[+x.dataset.i][1].slice() }); });
      $$('.eqb input', b).forEach((r) => {
        r.oninput = () => { const g = q.gains.slice(); g[+r.dataset.i] = +r.value; set({ on: true, gains: g }); };
        r.onpointerdown = () => { dragLock = true; }; r.onpointerup = r.onpointercancel = () => { dragLock = false; };
      });
      paint();
    }
    async function drawBody() {
      const b = $('.lbody', e); if (!b) return;
      if (tab === 'home') {
        if (plOpen) {
          b.innerHTML = `<div class="lplhead"><button class="iconbtn back" title="Volver">${I('prev')}</button><div style="flex:1;min-width:0"><div class="t">${esc(plOpen.name)}</div><div class="s muted">${plOpen.tracks.length} canciones</div></div><button class="btn sm pri pla">${I('play')}Reproducir</button><button class="btn sm shf" title="Aleatorio">${I('shuffle')}</button></div><div class="llist"></div>`;
          $('.back', b).onclick = () => { plOpen = null; drawBody(); };
          $('.pla', b).onclick = () => api.liquid.playPlaylist(plOpen.id, false);
          $('.shf', b).onclick = () => api.liquid.playPlaylist(plOpen.id, true);
          listInto($('.llist', b), plOpen.tracks);
          return;
        }
        if (!home) { b.innerHTML = '<div class="empty">Cargando Liquid…</div>'; try { home = await api.liquid.home(); } catch { home = { ready: false, playlists: [], recent: [] }; } if (tab !== 'home' || plOpen) return; }
        if (!home.ready && !home.playlists.length) { b.innerHTML = `<div class="empty">${I('liquid')}<br>No se pudo cargar Liquid. Revisa tu internet.<br><button class="btn sm retry" style="margin-top:8px">${I('undo')}Reintentar</button></div>`; $('.retry', b).onclick = () => { home = null; drawBody(); }; return; }
        const card = (p, i, group) => `<button class="lpl" data-g="${group}" data-i="${i}" title="${esc(p.desc || '')}"><span class="lpc" style="${coverCss(p.cover, hash(p.name) % 360)}">${emblem(p.emoji)}</span><span class="lpn">${esc(p.name)}</span><span class="lpk muted">${p.count} canciones</span></button>`;
        b.innerHTML = `${accountCard(home.account)}<button class="lmix">${I('shuffle')}<span><b>Mezcla aleatoria</b><span class="muted">100 canciones de toda tu biblioteca</span></span></button>${home.mine && home.mine.length ? `<div class="sect">Tus playlists</div><div class="lgrid">${home.mine.map((p, i) => card(p, i, 'mine')).join('')}</div>` : ''}${home.recent.length ? `<div class="sect">Escuchaste hace poco</div><div class="llist rec"></div>` : ''}${home.outside ? `<div class="tip-line">${I('liquid')}<span>${home.outside === 1 ? '1 canción de tu cuenta solo suena' : home.outside + ' canciones de tu cuenta solo suenan'} en la página de Liquid: no ${home.outside === 1 ? 'está' : 'están'} en su biblioteca pública.</span></div>` : ''}<div class="sect">Playlists de Liquid</div><div class="lgrid">${home.playlists.map((p, i) => card(p, i, 'all')).join('')}</div>`;
        wireAccount(b);
        $('.lmix', b).onclick = () => api.liquid.cmd('mix');
        const rec = $('.llist.rec', b); if (rec) listInto(rec, home.recent.slice(0, 5));
        $$('.lpl', b).forEach((x) => { x.onclick = async () => { const p = (x.dataset.g === 'mine' ? home.mine : home.playlists)[+x.dataset.i]; b.innerHTML = '<div class="empty">Abriendo…</div>'; plOpen = await api.liquid.playlist(p.id); if (!plOpen) { toast('Esa playlist ya no está en Liquid', { error: true }); } drawBody(); }; });
      } else if (tab === 'search') {
        b.innerHTML = `<input class="field lq" placeholder="Canción o artista…" value="${esc(query)}" spellcheck="false"><div class="llist res"></div>`;
        const inp = $('.lq', b), res = $('.res', b);
        const run = async () => { query = inp.value.trim(); if (!query) { res.innerHTML = '<div class="empty">Escribe para buscar entre toda tu música de Liquid</div>'; return; } results = await api.liquid.search(query); if (inp.value.trim() !== query) return; listInto(res, results); if (!results.length) res.innerHTML = `<div class="empty">No encontré «${esc(query)}»</div>`; };
        inp.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(run, 160); };
        inp.onkeydown = (ev) => { if (ev.key === 'Enter' && results && results.length) api.liquid.playTrack(results[0].id, results.map((t) => t.id)); };
        run(); setTimeout(() => inp.focus(), 30);
      } else if (tab === 'eq') drawEq(b);
      else {
        queueSig = L && L.q;
        const q = await api.liquid.queue();
        if (tab !== 'queue') return;
        b.innerHTML = '<div class="llist"></div>';
        listInto($('.llist', b), q, null, true);
        if (!q.length) $('.llist', b).innerHTML = '<div class="empty">La cola está vacía. Cuando se acabe, Liquid sigue con una mezcla.</div>';
      }
    }
    draw();
    let liqOn = S.liquid;
    let accSig = JSON.stringify(L && L.account);
    return { el: e, refresh: () => { drawNow(); const sig = JSON.stringify(L && L.account); if (sig !== accSig) { accSig = sig; if (tab === 'home' && !plOpen) { home = null; drawBody(); } } if (tab === 'queue' && S.liquid && queueSig !== (L && L.q)) drawBody(); }, onSettings: () => { if (S.liquid !== liqOn) { liqOn = S.liquid; draw(); } } };
  }
  function NotesPanel() {
    const e = el('section', 'notes', head('Notas', 'Se guardan solas') + `<div class="pbody"><textarea class="field" spellcheck="true" placeholder="Escribe una idea, una lista, un número…"></textarea><div class="tip-line">${I('spark')} También desde la búsqueda: <b>nota comprar leche</b></div></div>`);
    wireClose(e);
    const ta = $('textarea', e);
    ta.value = D.notes || '';
    const save = debounce(() => { api.setData('notes', ta.value); segs.notes && segs.notes.update(); }, 400);
    ta.addEventListener('input', () => { D.notes = ta.value; save(); });
    return { el: e, focus: () => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, cleanup: () => { api.setData('notes', ta.value); } };
  }
  function TimerPanel() {
    const pomos = D.focus.date === ymd(new Date()) ? D.focus.count : 0;
    const e = el('section', 'data', head('Temporizador', `Pomodoro y cuentas regresivas · ${pomos} pomodoro${pomos === 1 ? '' : 's'} hoy`) + `<div class="timerbig"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" cx="60" cy="60" r="52" stroke-dasharray="326.7"/></svg><div class="tt tabnum"></div><div class="presets"></div><div class="presets"><button class="btn pri go"></button><button class="btn rs">${I('undo')}Reiniciar</button></div></div>`);
    wireClose(e);
    [[5, '5 min'], [15, '15 min'], [25, 'Pomodoro 25'], [50, '50 min']].forEach(([m, l]) => {
      const b = el('button', 'chip-btn', l); b.onclick = () => startTimer(m * 60, m === 25 ? 'Pomodoro' : 'Temporizador'); $('.presets', e).append(b);
    });
    $('.go', e).onclick = () => pauseTimer();
    $('.rs', e).onclick = () => resetTimer();
    const upd = () => {
      $('.tt', e).textContent = fmtClock(timer.remaining);
      $('.fg', e).style.strokeDashoffset = String(326.7 * (1 - timer.remaining / timer.total));
      $('.go', e).innerHTML = `${I(timer.running ? 'pause' : 'play')}${timer.running ? 'Pausar' : timer.remaining < timer.total ? 'Continuar' : 'Iniciar'}`;
    };
    upd();
    return { el: e, refresh: upd };
  }

  // ---------- settings
  const ACCENTS = ['#3d8bff', '#ff3d7f', '#ff3b3b', '#ff8a1f', '#ffcc1f', '#22c55e', '#14b8a6', '#22d3ee', '#8b5cf6', '#e8edf5'];
  function SettingsPanel(opts) {
    let exTw = null, osState = null; let tab = opts.tab || 'home', mineAsked = false, webOk = false; // webOk: the installed browsers are known, asked when the tab opens
    const e = el('section', 'settings', head('Ajustes de SurfBar', `Versión ${C.versionName(P.version)}`) + `<div class="body"><nav class="tabs" aria-label="Secciones de ajustes"><input class="field ssq" placeholder="Buscar ajuste…" aria-label="Buscar en Ajustes (Ctrl+K)" title="Ctrl+K"></nav><div class="tabpane"></div></div>`);
    wireClose(e);
    const previews = [];
    const tabs = [['home', 'Inicio', 'star'], ['look', 'Fondo y color', 'image'], ['os', 'Sistema nuevo', 'brush'], ['appearance', 'Apariencia', 'spark'], ['widgets', 'Widgets', 'widget'], ['gadgets', 'Gadgets', 'desktop'], ['access', 'Accesibilidad', 'contrast'], ['apps', 'Apps del dock', 'icons'], ['browser', 'Navegador', 'globe'], ['system', 'Sistema', 'gear'], ['data', 'Datos', 'disk'], ['about', 'Acerca de', 'wave']];
    const nav = $('.tabs', e);
    let pane = $('.tabpane', e);
    tabs.forEach(([k, l, ic]) => { const b = el('button', k === tab ? 'sel' : '', `${I(ic)}${l}`); b.dataset.k = k; b.onclick = () => { tab = k; $$('button', nav).forEach((x) => x.classList.toggle('sel', x === b)); draw(); }; nav.append(b); });
    const row = (t, s, ctl, id) => `<div class="srow"${id ? ` data-id="${id}"` : ''}><div class="tx"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>${ctl.replace('data-k=', () => `aria-label="${esc(t)}" data-k=`)}</div>`;
    const sw = (k, v) => `<button class="sw2${v ? ' on' : ''}" data-k="${k}"></button>`;
    const slider = (k, min, max, step, v, fmt) => `<div class="slider"><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${((v - min) / (max - min)) * 100}%"><span class="v">${fmt(v)}</span></div>`;
    const segc = (k, opts2, v) => `<div class="segctl" data-k="${k}">${opts2.map(([val, l]) => `<button data-v="${val}" class="${String(v) === String(val) ? 'sel' : ''}">${l}</button>`).join('')}</div>`;
    const FMT = { radius: (v) => `${v}%`, dockSize: (v) => `${v}%`, magnification: (v) => `${(+v).toFixed(1)}×`, opacity: (v) => `${v}%`, glassBlur: (v) => `${v}%`, glassShine: (v) => `${v}%`, gadgetOpacity: (v) => `${v}%`, textScale: (v) => `${v}%` };

    // Ctrl+K: find a setting in any tab. Each tab is drawn once into a hidden pane to read its rows.
    let sIndex = null;
    const buildIndex = () => {
      const keep = { tab, pane }, out = [];
      for (const [k, label] of tabs) {
        const ghost = document.createElement('div');
        pane = ghost; tab = k;
        try { draw(); } catch { /* a tab that needs the live window */ }
        $$('.srow', ghost).forEach((r) => { const t = $('.t', r); if (t) out.push({ tab: k, tabLabel: label, title: t.textContent.trim(), sub: ($('.s', r) || {}).textContent || '' }); });
        $$('.sect', ghost).forEach((x) => out.push({ tab: k, tabLabel: label, title: x.textContent.trim(), sub: '', sect: true }));
      }
      tab = keep.tab; pane = keep.pane;
      return out;
    };
    const sq = $('.ssq', e);
    const showResults = () => {
      const q = C.norm(sq.value);
      if (q.length < 2) { draw(); return; }
      if (!sIndex) { sIndex = buildIndex(); previews.splice(0).forEach((x) => x.destroy()); } // the ghost tabs' animated previews
      const hits = sIndex.map((r) => ({ r, s: C.norm(r.title).includes(q) ? 3 : C.norm(r.sub).includes(q) ? 1 : C.norm(r.tabLabel).includes(q) ? 0.5 : 0 })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 30);
      pane.innerHTML = `<div class="sect">${hits.length ? `Resultados para «${esc(sq.value.trim())}»` : `Nada coincide con «${esc(sq.value.trim())}»`}</div>` +
        hits.map(({ r }, i) => `<button class="sres" data-i="${i}"><b>${esc(r.title)}</b><span>${esc(r.tabLabel)}${r.sub ? ' · ' + esc(r.sub.slice(0, 90)) : ''}</span></button>`).join('');
      $$('.sres', pane).forEach((b) => { b.onclick = () => {
        const r = hits[+b.dataset.i].r;
        sq.value = ''; tab = r.tab; $$('button', nav).forEach((x) => x.classList.toggle('sel', x.dataset.k === tab)); draw();
        const row = [...pane.querySelectorAll(r.sect ? '.sect' : '.srow .t')].find((x) => x.textContent.trim() === r.title);
        const target = row && (r.sect ? row : row.closest('.srow'));
        if (target) { target.scrollIntoView({ block: 'center' }); target.classList.add('sflash'); setTimeout(() => target.classList.remove('sflash'), 1600); }
      }; });
    };
    sq.addEventListener('input', debounce(showResults, 120));
    sq.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && sq.value) { ev.stopPropagation(); sq.value = ''; draw(); } if (ev.key === 'Enter') { const b = $('.sres', pane); if (b) b.click(); } });
    e.addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); sq.focus(); sq.select(); } });

    let drawn = '';
    function draw() { // choosing something redraws the tab: stay where you were
      const at = drawn === tab ? pane.scrollTop : 0, p = pane, other = drawn && drawn !== tab; drawn = tab;
      drawTab();
      p.scrollTop = at; if (other) swap(p);
    }
    function drawTab() {
      previews.splice(0).forEach((p) => p.destroy());
      pane.innerHTML = '';
      if (tab === 'home') {
        const now = new Date(), hr = now.getHours();
        const hi = hr < 6 ? 'Buenas noches' : hr < 12 ? 'Buenos días' : hr < 20 ? 'Buenas tardes' : 'Buenas noches';
        const night = hr < 7 || hr >= 19;
        const w = S.wallpaper;
        const up = T.uptime ? `${Math.floor(T.uptime / 3600)} h ${Math.floor((T.uptime % 3600) / 60)} min` : '—';
        const card = (go, ic, t, s) => `<button class="hcard" data-go="${go}">${I(ic)}<b>${t}</b><span>${s}</span></button>`;
        pane.innerHTML = `<div class="hero${night ? ' night' : ''}"><div class="hx"><div class="hk">${esc(cap(new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)))}</div><h2>${hi}${P.user ? ', ' + esc(P.user) : ''}</h2><p>SurfBar ${esc(C.versionName(P.version))} · todo lo de tu barra, en un lugar</p></div><div class="orb" aria-hidden="true"></div></div>
          ${row('Colores de tu fondo', 'El acento y el tono de la barra salen de tu fondo de pantalla, y cambian con él', sw('wallColors', S.wallColors))}
          ${row('Visualizador en el escritorio', 'Barras abajo de la pantalla que bailan con tu música', `<button class="sw2 hviz${w.enabled && w.viz ? ' on' : ''}"></button>`)}
          <div class="sect">Tu equipo</div>
          <div class="hstats"><div><span>CPU</span><b class="tabnum">${T.cpu ?? 0}%</b></div><div><span>Memoria</span><b class="tabnum">${T.mem ?? 0}%</b></div><div><span>Encendida</span><b class="tabnum">${up}</b></div><div><span>Sistema</span><b>${esc(P.os === 'win32' ? 'Windows' : P.os || '—')}</b></div></div>
          <div class="sect">Ir a</div>
          <div class="hgrid">${card('look', 'image', 'Fondo y color', 'Fondo animado y barras')}${card('widgets', 'widget', 'Widgets', 'Lo que ves en la barra')}${card('gadgets', 'desktop', 'Gadgets', 'Tarjetas en el escritorio')}${card('p:optimize', 'bolt', 'Optimizar', 'Libera espacio')}${card('appearance', 'spark', 'Apariencia', 'Tamaño y posición')}${card('p:keys', 'icons', 'Atajos', 'Todo sin ratón')}</div>`;
        $('.hviz', pane).onclick = () => setSettings({ wallpaper: { ...S.wallpaper, viz: !(w.enabled && w.viz), ...(w.enabled && w.viz ? {} : { enabled: true, style: w.enabled ? w.style : 'photo' }) } }).then(draw);
        $$('.hcard', pane).forEach((b) => { b.onclick = () => { const g = b.dataset.go; if (g.startsWith('p:')) { openPanel(g.slice(2), null, { force: true }); return; } tab = g; $$('button', nav).forEach((x) => x.classList.toggle('sel', x.dataset.k === g)); draw(); }; });
      } else if (tab === 'look') {
        const w = S.wallpaper, pal = S.wallColors && S.wallPalette;
        pane.innerHTML =
          row('Colores de tu fondo', pal ? `Tomados de tu fondo <span class="palx"><i style="background:${pal.accent}"></i><i style="background:rgb(${pal.panel.join(',')})"></i><i style="background:rgb(${pal.surface.join(',')})"></i></span>` : 'El acento y el tono de la barra, los paneles y los gadgets salen de tu fondo de pantalla', sw('wallColors', S.wallColors), 'wallColors') +
          `<div class="sect">Fondo del escritorio</div>` +
          row('Fondo animado', P.isWin ? 'Se dibuja detrás de los iconos y se pausa cuando una ventana lo tapa' : 'Solo en Windows', `<button class="sw2 lwp${w.enabled ? ' on' : ''}"></button>`) +
          wallCardsHtml(w) +
          row('Galería', 'Fondos minimalistas hechos para SurfBar y tus propias imágenes. Tu fondo de Windows no cambia', `<button class="btn sm grand">${I('spark')}Sorpréndeme</button>`, 'gallery') +
          galleryHtml(w) +
          row('Visualizador de audio', 'Barras abajo de la pantalla que bailan con lo que suena', `<button class="sw2 lviz${w.viz ? ' on' : ''}"></button>`, 'viz') +
          row('Estilo de las barras', '', `<div class="segctl lvs">${SurfViz.STYLES.map(([k, l]) => `<button data-v="${k}" class="${w.vizStyle === k ? 'sel' : ''}">${l}</button>`).join('')}</div>`) +
          row('Reloj grande en el escritorio', '', `<button class="sw2 lclk${w.clock ? ' on' : ''}"></button>`) +
          `<div class="sect">Escritorio infinito</div>` +
          row('Moverte con la rueda', 'La rueda del ratón sobre el escritorio desliza tus ventanas a los lados; con Mayús, arriba y abajo', sw('desktopCanvas', S.desktopCanvas !== false)) +
          row('Mapa del escritorio', 'Mira dónde quedó cada ventana y vuelve al centro', `<button class="btn sm lmap">${I('map')}Abrir</button>`) +
          row('Gadget «Visualizador»', 'Las mismas barras en una tarjeta que puedes mover', `<button class="btn sm lgad">${I('plus')}Agregar</button>`) +
          row('Más opciones del escritorio', 'Velocidad, batería, iconos y orden', `<button class="btn sm ldesk">${I('desktop')}Abrir</button>`) +
          `<div class="sect">Perfiles</div>` +
          row('Guardar cómo se ve ahora', 'Colores, barra, widgets y fondo en un perfil. Cámbialo aquí o escribe su nombre en la búsqueda', `<span class="pfnew"><input class="field pfname" maxlength="24" placeholder="Trabajo, Noche…" aria-label="Nombre del perfil"><button class="btn sm pfsave">${I('plus')}Guardar</button></span>`) +
          ((S.profiles || []).length ? `<div class="pflist">${S.profiles.map((p, i) => `<div class="pfitem" data-i="${i}"><span class="pfdot" style="background:${esc(p.s.accent || S.accent)}"></span><span class="pft">${esc(p.name)}</span><button class="btn sm pfuse">Usar</button><button class="iconbtn pfdel" title="Borrar el perfil" aria-label="Borrar el perfil ${esc(p.name)}">${I('trash')}</button></div>`).join('')}</div>` : '');
        wireWallCards(pane, previews, draw);
        wireGallery(pane, draw);
        if (!mineAsked) { mineAsked = true; loadMine().then((n) => { if (n && tab === 'look' && pane.isConnected) draw(); }); }
        $('.grand', pane).onclick = () => setPic(C.randomPic(SurfGallery.LIST, S.wallpaper.pic)).then(draw);
        const pfIn = $('.pfname', pane);
        const pfSave = async () => {
          const nm = C.profileName(pfIn.value);
          if (!nm) { pfIn.focus(); return; }
          await setSettings({ profiles: C.saveProfile(S.profiles, nm, S) }); toast(`Perfil «${nm}» guardado`); draw();
        };
        $('.pfsave', pane).onclick = pfSave;
        pfIn.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') pfSave(); });
        $$('.pfitem', pane).forEach((it) => {
          const p = S.profiles[+it.dataset.i];
          $('.pfuse', it).onclick = async () => { await setSettings({ ...p.s }); toast(`Perfil «${p.name}»`); draw(); };
          $('.pfdel', it).onclick = async () => { await setSettings({ profiles: S.profiles.filter((x) => x !== p) }); toast(`Perfil «${p.name}» borrado`, { icon: 'trash' }); draw(); };
        });
        const wp = (patch) => setSettings({ wallpaper: { ...S.wallpaper, ...patch } }).then(draw);
        $('.lwp', pane).onclick = () => wp({ enabled: !w.enabled });
        $('.lviz', pane).onclick = () => wp(w.viz ? { viz: false } : { viz: true, enabled: true, style: w.enabled ? w.style : 'photo' });
        $('.lclk', pane).onclick = () => wp({ clock: !w.clock });
        $$('.lvs button', pane).forEach((b) => { b.onclick = () => wp({ vizStyle: b.dataset.v }); });
        $('.lgad', pane).onclick = async () => { await api.gadgets.add('visualizer'); toast('Gadget «Visualizador» en tu escritorio', { icon: 'wave' }); };
        $('.ldesk', pane).onclick = () => openPanel('desktop', null, { force: true });
        $('.lmap', pane).onclick = () => openPanel('map', null, { force: true });
      } else if (tab === 'os') {
        const o = S.os, act = SurfOS.CORNER_ACTIONS, osw = (k) => `<button class="sw2 osw${o[k] ? ' on' : ''}" data-o="${k}" aria-label="${k}"></button>`;
        const osg = (k, l) => `<div class="segctl osg" data-o="${k}">${l.map(([v, t]) => `<button data-v="${v}" class="${String(o[k]) === String(v) ? 'sel' : ''}">${t}</button>`).join('')}</div>`;
        const oss = (k, min, max, step, u) => `<div class="slider"><input type="range" data-o="${k}" data-u="${u}" min="${min}" max="${max}" step="${step}" value="${o[k]}" style="--p:${((o[k] - min) / (max - min)) * 100}%"><span class="v">${o[k]}${u}</span></div>`;
        const corner = (k, t) => `<label class="oscorner">${t}<select class="field" data-c="${k}">${Object.entries(act).map(([v, l]) => `<option value="${v}"${o.corner[k] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
        const ext = [['ext', 'Mostrar las extensiones', 'portada.png en vez de portada'], ['hidden', 'Mostrar archivos ocultos', ''], ['thispc', 'Abrir en «Este equipo»', 'En vez de Inicio'], ['compact', 'Vista compacta', 'Menos espacio entre renglones'], ['checks', 'Casillas para elegir', ''], ['fullpath', 'Ruta completa en el título', ''], ['recent', 'Archivos recientes en Inicio', ''], ['frequent', 'Carpetas frecuentes en Inicio', ''], ['classicmenu', 'Menú de clic derecho completo', 'Sin «Mostrar más opciones». Se aplica al reiniciar el Explorador']];
        pane.innerHTML = `<div class="sect">Elige un sistema · cambia fondo, colores, barra y ventanas de una vez</div><div class="oslooks">${Object.entries(SurfOS.LOOKS).map(([id, l]) => `<button class="osl${o.look === id ? ' sel' : ''}" data-l="${id}"><canvas data-pic="${l.pic.slice(4)}"></canvas><i style="background:${l.s.accent}"></i><b>${esc(l.name)}</b><span>${esc(l.desc)}</span></button>`).join('')}</div>
          ${osState && osState.canUndoLook ? row('Volver a mi aspecto', 'Como estaba antes de elegir un sistema', `<button class="btn sm osundo">${I('undo')}Volver</button>`) : ''}
          <div class="sect">Barra superior</div>
          ${row('Barra superior', S.position === 'top' ? 'No se muestra mientras SurfBar esté arriba' : S.hideTaskbar ? 'App activa, hora, música y volumen, arriba de la pantalla' : 'También oculta la barra de Windows', osw('topbar'))}
          ${row('Material', '', osg('bar', [['glass', 'Cristal'], ['solid', 'Sólida'], ['clear', 'Transparente']]))}
          ${row('Título de la ventana', '', osw('barTitle'))}${row('Lo que suena', '', osw('barMusic'))}${row('CPU y memoria', '', osw('barStats'))}${row('Botones de la ventana', 'Minimizar, maximizar y cerrar, siempre en el mismo sitio', osw('barButtons'))}
          <div class="sect">Ventanas de todas las apps</div>
          ${row('Borde con tu color', 'En la ventana activa. Al cerrar SurfBar todo vuelve a la normalidad', osw('borders'))}${row('Borde discreto en las demás', '', osw('borderQuiet'))}${row('Barra de título con tu color', 'En las apps que usan la de Windows', osw('titlebars'))}
          ${row('Esquinas', '', osg('corners', [['default', 'De Windows'], ['round', 'Redondas'], ['small', 'Suaves'], ['square', 'Rectas']]))}
          ${row('Espacio entre ventanas', 'Al acomodarlas', oss('gap', 0, 40, 2, ' px'))}
          ${row('Atajos para acomodar', 'Ctrl+Alt con las flechas, Retroceso para deshacer, T para fijar encima', osw('tileKeys'))}
          ${row('Acomodar ventanas', 'Mitades, tercios, cuadrícula y escenas', `<button class="btn sm ostiles">${I('widget')}Abrir</button>`)}
          <div class="sect">Archivos</div>
          ${row('Archivos', 'El explorador de SurfBar · Ctrl+Alt+F', `<button class="btn sm osfiles">${I('folder')}Abrir</button>`)}
          ${row('Win+E abre Archivos', 'En vez del Explorador de Windows', osw('winE'))}${row('Carpetas de SurfBar en Archivos', 'Las que abres desde la barra, la búsqueda y los paneles', osw('filesHere'))}
          <div class="sect">Explorador de Windows</div>
          ${row('Transparencia de sus ventanas', '100 % es opaca, como siempre', oss('exGlass', 60, 100, 2, ' %'))}
          ${ext.map(([k, t, s]) => row(t, s, `<button class="sw2 osx${exTw && exTw[k] ? ' on' : ''}" data-x="${k}"${exTw ? '' : ' disabled'} aria-label="${t}"></button>`)).join('')}
          ${row('Reiniciar el Explorador', 'Aplica los cambios de arriba. Cierra sus ventanas un momento', `<button class="btn sm osre">${I('repeat')}Reiniciar</button>`)}
          <div class="sect">Vistas a pantalla completa</div>
          ${row('Lanzador', 'Todas tus apps por tipo · Ctrl+Alt+A', `<button class="btn sm" data-op="launcher">${I('icons')}Abrir</button>`)}${row('Vista general', 'Todas tus ventanas a la vista · Ctrl+Alt+O', `<button class="btn sm" data-op="overview">${I('desktop')}Abrir</button>`)}${row('Pantalla de descanso', 'La hora sobre tu fondo', `<button class="btn sm" data-op="rest">${I('moon')}Ver</button>`)}
          ${row('Descanso automático', 'Sin tocar el equipo. No aparece con juegos o videos a pantalla completa', osg('rest', [[0, 'Nunca'], [3, '3 min'], [10, '10 min'], [30, '30 min']]))}${row('Mostrar la música en el descanso', '', osw('restMusic'))}
          ${row('Bienvenida al encender', 'Una animación corta cuando inicia SurfBar', osw('splash'))}${row('Sonido de bienvenida', 'Tres notas suaves', osw('chime'))}
          <div class="sect">Esquinas activas · lleva el ratón a una esquina</div><div class="oscorners">${corner('tl', 'Arriba a la izquierda')}${corner('tr', 'Arriba a la derecha')}${corner('bl', 'Abajo a la izquierda')}${corner('br', 'Abajo a la derecha')}</div>`;
        const here = () => tab === 'os' && pane.isConnected, set = (p) => setSettings({ os: { ...S.os, ...p } }), op = (n, a1, a2) => api.os(n, a1, a2).catch((x) => toast(osErr(x), { error: true }));
        const cvs = $$('.osl canvas', pane), paint = () => { if (!pane.isConnected) return; const c = cvs.shift(); if (c) { SurfGallery.draw(c, c.dataset.pic, 260, 150); requestAnimationFrame(paint); } }; requestAnimationFrame(paint);
        const again = () => api.os('state').then((s) => { osState = s; if (here()) draw(); }).catch(() => {});
        $$('.osl', pane).forEach((b) => { b.onclick = async () => { if ((await op('look', b.dataset.l)) === true) toast(`Sistema «${SurfOS.LOOKS[b.dataset.l].name}»`); again(); }; });
        const un = $('.osundo', pane); if (un) un.onclick = async () => { await op('lookUndo'); again(); };
        $$('.osw, .osx', pane).forEach((b) => { b.setAttribute('aria-label', $('.t', b.closest('.srow')).textContent); b.setAttribute('aria-pressed', b.classList.contains('on')); });
        $$('.osw', pane).forEach((b) => { b.onclick = () => set({ [b.dataset.o]: !S.os[b.dataset.o] }).then(draw); });
        $$('.osg', pane).forEach((g) => $$('button', g).forEach((b) => { b.onclick = () => set({ [g.dataset.o]: g.dataset.o === 'rest' ? +b.dataset.v : b.dataset.v }).then(draw); }));
        $$('input[data-o]', pane).forEach((r) => { const send = debounce((v) => set({ [r.dataset.o]: v }), 60); r.oninput = () => { r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min)) * 100}%`); r.nextElementSibling.textContent = r.value + r.dataset.u; send(+r.value); }; });
        $$('select[data-c]', pane).forEach((s) => { s.onchange = () => set({ corner: { ...S.os.corner, [s.dataset.c]: s.value } }); });
        $$('.osx', pane).forEach((b) => { b.onclick = async () => { const v = !exTw[b.dataset.x]; await op('exTweak', b.dataset.x, v); exTw = await api.os('exTweaks').catch(() => exTw); if (here()) draw(); }; });
        $$('[data-op]', pane).forEach((b) => { b.onclick = () => { closePanel(); op(b.dataset.op); }; });
        $('.osfiles', pane).onclick = () => { closePanel(); op('files'); }; $('.ostiles', pane).onclick = () => openPanel('tiles', null, { force: true }); $('.osre', pane).onclick = () => api.sys.restartExplorer().then(() => toast('Explorador reiniciado')).catch((x) => toast(osErr(x), { error: true }));
        if (!osState) again(); if (!exTw && pane.isConnected) api.os('exTweaks').then((t) => { exTw = t || null; if (t && here()) draw(); }).catch(() => {});
      } else if (tab === 'appearance') {
        pane.innerHTML =
          row('Color de acento', 'O dilo: «ponlo rosa» · <a href="#" class="wacc">usar el de Windows</a>', `<div class="swatches">${ACCENTS.map((c) => `<button data-c="${c}" class="${c === S.accent ? 'sel' : ''}" style="background:${c};color:${c}"></button>`).join('')}<input type="color" value="${S.accent}" title="Otro color"></div>`, 'accent') +
          row('Radio de esquinas', 'De recto a píldora', slider('radius', 0, 100, 1, S.radius, FMT.radius), 'radius') +
          row('Tamaño del dock', 'Altura de la barra y sus iconos', slider('dockSize', 40, 100, 1, S.dockSize, FMT.dockSize), 'dockSize') +
          row('Magnificación', 'Cuánto crecen las apps al pasar el ratón', slider('magnification', 1, 3, 0.1, S.magnification, FMT.magnification), 'magnification') +
          row('Opacidad', 'Qué tanto se ve el fondo a través del dock', slider('opacity', 30, 100, 1, S.opacity, FMT.opacity), 'opacity') +
          row('Estilo de los iconos', 'Cómo se ven tus apps en el dock', segc('iconStyle', [['normal', 'Normal'], ['glass', 'Vidrio'], ['tint', 'Teñido'], ['dark', 'Oscuro']], S.iconStyle)) +
          row('Efecto vidrio', 'Tu fondo de pantalla detrás de la barra', sw('glass', S.glass)) +
          row('Desenfoque del vidrio', 'Menos deja ver mejor el fondo', slider('glassBlur', 0, 100, 1, S.glassBlur, FMT.glassBlur)) +
          row('Brillo del vidrio', 'La luz en el borde de la barra', slider('glassShine', 0, 100, 1, S.glassShine, FMT.glassShine)) +
          row('Vista previa de las ventanas', 'Al dejar el ratón sobre una app abierta', sw('windowPreviews', S.windowPreviews)) +
          row('Tema', 'Automático sigue el modo de Windows', segc('theme', [['auto', 'Auto'], ['dark', 'Oscuro'], ['light', 'Claro']], S.theme)) +
          row('Estilo del dock', 'Flotante o pegado al borde como una barra clásica', segc('dockStyle', [['floating', 'Flotante'], ['docked', 'Pegado']], S.dockStyle)) +
          row('Ocultar el dock automáticamente', 'Aparece al llevar el ratón al borde', sw('autoHideDock', S.autoHideDock)) +
          row('Widgets compactos', 'Oculta los textos secundarios', sw('compact', S.compact)) +
          row('Reducir animaciones', '', sw('reduceMotion', S.reduceMotion)) +
          row('Posición', '', segc('position', [['bottom', 'Abajo'], ['top', 'Arriba'], ['left', 'Izquierda'], ['right', 'Derecha']], S.position)) +
          row('Segundos en el reloj', '', sw('showSeconds', S.showSeconds)) +
          row('Reloj de 24 horas', '', sw('clock24', S.clock24)) +
          row('Restablecer aspecto', 'Vuelve a los valores de fábrica', `<button class="btn sm rst">${I('undo')}Restablecer</button>`);
        $$('.swatches button', pane).forEach((b) => { b.onclick = () => setSettings({ accent: b.dataset.c }).then(draw); });
        $('.swatches input', pane).addEventListener('input', debounce((ev) => setSettings({ accent: ev.target.value }), 60));
        $('.wacc', pane).onclick = async (ev) => { ev.preventDefault(); const c = await api.sys.accent(); if (c) { await setSettings({ accent: c }); draw(); toast('Color de Windows aplicado'); } else toast('Windows no informa un color de acento', { error: true }); };
        $('.rst', pane).onclick = async () => { applySettings(await api.resetSettings()); draw(); toast('Aspecto restablecido', { icon: 'undo' }); };
      } else if (tab === 'widgets') {
        const off = Object.keys(WIDGET_IMPL).filter((w) => !S.widgets.includes(w));
        const acc = L && L.account;
        pane.innerHTML = row('Liquid en el reproductor', 'Tu música de Liquid en el dock y en el gadget. Si suena otra app, el reproductor la controla a ella', sw('liquid', S.liquid)) +
          row('Cuenta de Liquid', acc && acc.connected ? `Conectada${acc.name ? ' como ' + esc(acc.name) : ''} · favoritas, playlists y lo que escuchaste` : 'Inicia sesión para traer tus favoritas y tus playlists', acc && acc.connected ? `<button class="btn sm lout">${I('x')}Desconectar</button>` : `<button class="btn sm pri lcon">${I('liquid')}Conectar</button>`) + `<div class="sect">En tu dock · arrastra para ordenar</div><div class="wlist"></div><div class="sect">Galería</div><div class="gallery">${off.map((w) => `<div class="gcard"><div class="witem" style="background:none;padding:0"><div class="ico">${I(WIDGET_ICON[w])}</div></div><div class="tx"><div class="t">${esc(C.WIDGETS[w].label)}</div><div class="s muted" style="font-size:11px">${esc(C.WIDGETS[w].desc)}</div></div><button class="iconbtn add" data-w="${w}" title="Agregar">${I('plus')}</button></div>`).join('') || '<div class="empty">Ya tienes todos los widgets.</div>'}</div>`;
        const wl = $('.wlist', pane);
        S.widgets.forEach((w) => {
          if (!C.WIDGETS[w]) return;
          const it = el('div', 'witem', `<span class="handle">${I('drag')}</span><div class="ico">${I(WIDGET_ICON[w])}</div><div class="tx"><div class="t">${esc(C.WIDGETS[w].label)}</div><div class="s">${esc(C.WIDGETS[w].desc)}</div></div><button class="iconbtn rm" title="Quitar">${I('x')}</button>`);
          it.dataset.w = w;
          $('.rm', it).onclick = () => setSettings({ widgets: S.widgets.filter((x) => x !== w) }).then(draw);
          wl.append(it);
        });
        sortable(wl, '.witem', (order) => setSettings({ widgets: order }));
        const lc = $('.lcon', pane); if (lc) lc.onclick = async () => { lc.textContent = 'Esperando…'; await api.liquid.connect(); draw(); };
        const lo = $('.lout', pane); if (lo) lo.onclick = async () => { await api.liquid.disconnect(); draw(); };
        $$('.add', pane).forEach((b) => { b.onclick = () => setSettings({ widgets: [...S.widgets, b.dataset.w] }).then(draw); });
      } else if (tab === 'gadgets') {
        pane.innerHTML =
          row('Mostrar gadgets en el escritorio', 'Ctrl+Alt+G los muestra u oculta · se apartan solos en pantalla completa', sw('gadgetsShown', S.gadgetsShown)) +
          row('Bloquear posiciones', 'Evita moverlos sin querer; clic derecho en un gadget para cambiarlo', sw('gadgetLock', S.gadgetLock)) +
          row('Alinear a una cuadrícula', 'Al soltarlos quedan alineados', sw('gadgetSnap', S.gadgetSnap)) +
          row('Opacidad de los gadgets', '', slider('gadgetOpacity', 40, 100, 1, S.gadgetOpacity, FMT.gadgetOpacity)) +
          `<div class="sect">Temas de escritorio · un clic acomoda varios gadgets</div><div class="dthemes">${Object.entries(C.DESK_THEMES).map(([k, t]) => `<button class="dtheme" data-k="${k}"><b>${esc(t.label)}</b><span>${esc(t.desc)}</span></button>`).join('')}</div>` +
          `<div class="tip-line">${I('spark')} Un tema cambia tus gadgets por los suyos; tus notas y fotos se quedan. Puedes deshacerlo desde el aviso, o escribir «escritorio enfoque».</div>` +
          `<div class="sect">En tu escritorio</div><div class="wlist gl"><div class="empty">Cargando…</div></div><div class="sect">Galería · clic para ponerlo en el escritorio</div><div class="gallery">${Object.entries(C.GADGETS).map(([k, g]) => `<div class="gcard"><div class="witem" style="background:none;padding:0"><div class="ico">${I(GADGET_ICON[k] || 'widget')}</div></div><div class="tx"><div class="t">${esc(g.label)}</div><div class="s muted" style="font-size:11px">${esc(g.desc)}</div></div><button class="iconbtn add" data-g="${k}" title="Poner en el escritorio" aria-label="Poner ${esc(g.label)} en el escritorio">${I('plus')}</button></div>`).join('')}</div>` +
          `<div class="tip-line">${I('spark')} Arrastra un gadget para moverlo · clic derecho para tamaño, siempre visible o quitarlo · también puedes escribir «gadget reloj» o «post-it llamar a Ana».</div>`;
        const drawList = async () => {
          const list = await api.gadgets.list().catch(() => []);
          const gl = $('.gl', pane); if (!gl) return;
          gl.innerHTML = list.length ? '' : '<div class="empty">Aún no hay gadgets. Elige uno de la galería.</div>';
          list.forEach((g) => {
            const def = C.GADGETS[g.type]; if (!def) return;
            const extra = g.type === 'note' && g.opts.text ? ` · «${esc(String(g.opts.text).slice(0, 30))}»` : g.type === 'countdown' && g.opts.title ? ` · ${esc(g.opts.title)}` : '';
            const it = el('div', 'witem', `<div class="ico">${I(GADGET_ICON[g.type] || 'widget')}</div><div class="tx"><div class="t">${esc(def.label)}${extra}</div><div class="s">${{ s: 'Pequeño', m: 'Mediano', l: 'Grande' }[g.size]}${g.top ? ' · siempre visible' : ''}</div></div><div class="segctl sz">${[['s', 'S'], ['m', 'M'], ['l', 'L']].map(([v, l]) => `<button data-v="${v}" class="${g.size === v ? 'sel' : ''}" aria-label="Tamaño ${l}">${l}</button>`).join('')}</div><button class="iconbtn rm" title="Quitar" aria-label="Quitar ${esc(def.label)}">${I('x')}</button>`);
            $$('.sz button', it).forEach((b) => { b.onclick = async () => { await api.gadgets.resize(g.id, b.dataset.v); drawList(); }; });
            $('.rm', it).onclick = async () => { await api.gadgets.remove(g.id); drawList(); };
            gl.append(it);
          });
        };
        drawList();
        $$('.dtheme', pane).forEach((b) => { b.onclick = async () => { if (await applyDeskTheme(b.dataset.k)) setTimeout(drawList, 400); }; });
        $$('.add[data-g]', pane).forEach((b) => { b.onclick = async () => { try { await api.gadgets.add(b.dataset.g); toast(`${C.GADGETS[b.dataset.g].label} en el escritorio`, { icon: 'desktop' }); drawList(); } catch (err) { toast(String(err.message || err), { error: true }); } }; });
      } else if (tab === 'access') {
        pane.innerHTML =
          row('Tamaño del texto', 'Paneles, búsqueda y gadgets · también «texto más grande»', slider('textScale', 80, 150, 5, S.textScale, FMT.textScale), 'textScale') +
          row('Alto contraste', 'Bordes y textos más marcados, fondos más sólidos', sw('highContrast', S.highContrast)) +
          row('Reducir animaciones', 'Sin rebotes ni transiciones largas', sw('reduceMotion', S.reduceMotion)) +
          row('Atajos de teclado', 'Todo SurfBar se puede usar sin ratón', `<button class="btn sm keys">${I('spark')}Ver atajos</button>`) +
          `<div class="tip-line">${I('spark')} SurfBar respeta «Reducir movimiento» y el modo de contraste de Windows. Los avisos se leen en voz alta con Narrador.</div>`;
        $('.keys', pane).onclick = () => openPanel('keys', null, { force: true });
      } else if (tab === 'apps') {
        pane.innerHTML = `<div class="sect">Ancladas · arrastra para ordenar</div><div class="wlist"></div><div style="display:flex;gap:8px;padding:10px 0"><button class="btn sm pk">${I('plus')}Anclar una app o archivo…</button><button class="btn sm sr">${I('search')}Buscar una app</button><button class="btn sm imp2">${I('pin')}Importar de la barra de Windows</button></div>` +
          row('Mostrar apps abiertas', 'Las apps sin anclar aparecen tras un separador', sw('showRunning', S.showRunning)) +
          `<div class="tip-line">${I('spark')} También puedes arrastrar un .exe o acceso directo al dock.</div>`;
        const wl = $('.wlist', pane);
        if (!S.pinned.length) wl.innerHTML = '<div class="empty">No hay apps ancladas.</div>';
        S.pinned.forEach((a, i) => {
          const it = el('div', 'witem', `<span class="handle">${I('drag')}</span><div class="ico ai"></div><div class="tx"><div class="t">${esc(a.name)}</div><div class="s">${esc(a.target || a.lnk || a.appId)}</div></div><button class="iconbtn rm" title="Quitar">${I('x')}</button>`);
          it.dataset.w = String(i);
          iconInto($('.ai', it), a);
          $('.rm', it).onclick = () => { unpin(a); setTimeout(draw, 50); };
          wl.append(it);
        });
        sortable(wl, '.witem', (order) => setSettings({ pinned: order.map((i) => S.pinned[+i]) }).then(draw));
        $('.pk', pane).onclick = () => pickAndPin().then(draw);
        $('.imp2', pane).onclick = () => runAction({ type: 'importpins' }).then(() => setTimeout(draw, 300));
        $('.sr', pane).onclick = () => openPanel('search', segs.search && segs.search.el, { force: true });
      } else if (tab === 'browser') {
        pane.innerHTML =
          row('Abrir los enlaces en', S.browser !== 'system' && webOk && !webName(S.browser) ? `Ese navegador no está en esta PC: por ahora uso ${esc(browserName())}` : 'Lo que abres desde SurfBar: búsquedas, sitios y enlaces', `<select class="field webb" style="width:200px">${[...WEB.list.map((b) => [b.id, b.name]), ...(S.browser !== 'system' && !webName(S.browser) ? [[S.browser, S.browser[0].toUpperCase() + S.browser.slice(1)]] : []), ['system', `El de Windows${webName(WEB.system) ? ` (${webName(WEB.system)})` : ''}`]].map(([v, l]) => `<option value="${v}"${v === S.browser ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`) +
          row('Buscador', 'Para lo que buscas en la web desde SurfBar', `<select class="field webe" style="width:200px">${Object.entries(C.ENGINES).map(([v, [l]]) => `<option value="${v}"${v === S.searchEngine ? ' selected' : ''}>${l}</option>`).join('')}</select>`) +
          row('Buscar en tus marcadores', `Los de ${esc(browserName())}, al escribir en la búsqueda. Solo se leen y no salen de tu PC.`, sw('webBookmarks', S.webBookmarks)) +
          row('Buscar en tu historial', 'También las páginas que has visitado. Apagado, SurfBar no lo lee.', sw('webHistory', S.webHistory)) +
          row('Predeterminado de Windows', 'Para los enlaces de tus otras apps. Windows pide que lo elijas tú: busca tu navegador y pulsa «Establecer valor predeterminado».', '<button class="btn sm fxdef">Abrir en Windows</button>');
        $('.webb', pane).onchange = (ev) => setSettings({ browser: ev.target.value }).then(draw);
        $('.webe', pane).onchange = (ev) => setSettings({ searchEngine: ev.target.value });
        $('.fxdef', pane).onclick = () => api.openUrl('ms-settings:defaultapps');
        if (!webOk) loadWeb().then(() => { webOk = true; if (tab === 'browser' && pane.isConnected) draw(); });
      } else if (tab === 'system') {
        pane.innerHTML =
          row('Ocultar la barra de Windows', P.isWin ? 'SurfBar ocupa su lugar. Se restaura al salir.' : 'Solo en Windows', `<button class="sw2${S.hideTaskbar ? ' on' : ''}" data-k="hideTaskbar"${P.isWin ? '' : ' disabled style="opacity:.4"'}></button>`) +
          row('La tecla Windows abre el Inicio de SurfBar', 'Solo mientras SurfBar reemplaza la barra de Windows. Win+E, Win+D… siguen igual.', sw('winKey', S.winKey)) +
          row('Win+1…9 abre tus apps fijadas', 'En el orden del dock, como en la barra de Windows', sw('winNumbers', S.winNumbers !== false)) +
          row('Iconos de la bandeja en el dock', 'NVIDIA, Discord, Steam… con su clic y su menú. Usa el widget «Bandeja del sistema».', sw('trayHost', S.trayHost !== false)) +
          row('Apps ancladas de Windows', 'Copia al dock las apps de tu barra de Windows', `<button class="btn sm imp">${I('pin')}Importar</button>`) +
          row('Pantalla del dock', 'Con varios monitores', '<select class="field dsp" style="width:200px"><option value="0">Principal</option></select>') +
          row('Atajos globales', 'Ctrl+Alt+1…9 apps ancladas · Ctrl+Alt+H mostrar/ocultar · Ctrl+Alt+M micrófono', sw('shortcuts', S.shortcuts)) +
          row('Abrir al iniciar sesión', '', sw('launchAtLogin', S.launchAtLogin)) +
          row('Historial del portapapeles', 'Solo texto, en memoria; se borra al cerrar SurfBar', sw('clipboardHistory', S.clipboardHistory)) +
          row('Recordatorio de agua', `Cada ${S.waterEvery} min · meta ${S.waterGoal} vasos`, sw('remindWater', S.remindWater)) +
          row('Avisar al terminar una descarga', 'Con botones para abrirla o ver dónde quedó', sw('downloadNotices', S.downloadNotices)) +
          row('Recordatorio de pausas activas', `Cada ${S.breakEvery} min frente a la pantalla`, sw('remindBreaks', S.remindBreaks)) +
          row('Cuenta regresiva', 'Para el widget Cuenta regresiva', `<div style="display:flex;gap:6px"><input class="field cdt" style="width:130px" maxlength="40" placeholder="Título" value="${esc(S.countdown.title)}"><input class="field cdd" type="date" style="width:150px" value="${esc(S.countdown.date)}"></div>`, 'countdown') +
          row('Tipo de cambio', 'Para el widget Tipo de cambio', `<select class="field fxp" style="width:160px">${['USD-MXN', 'USD-EUR', 'EUR-MXN', 'USD-COP', 'USD-ARS', 'USD-CLP', 'USD-PEN', 'EUR-USD', 'USD-GBP', 'USD-JPY'].map((x) => `<option${x === S.fxPair ? ' selected' : ''}>${x}</option>`).join('')}</select>`) +
          row('Ocultar en pantalla completa', 'Juegos y videos sin distracciones', sw('autoHideFullscreen', S.autoHideFullscreen)) +
          row('Atajo de búsqueda', `Actual: ${esc(P.hotkey || 'ninguno')}`, `<button class="btn sm hotkey">${esc(S.hotkey.replace('Control', 'Ctrl'))}</button>`) +
          row('Ciudad del clima', `Ahora: ${esc(S.city.name)}`, `<input class="field city" style="width:200px" placeholder="Busca tu ciudad…">`) +
          `<div class="geo"></div>` +
          row('Unidades', '', segc('units', [['c', '°C'], ['f', '°F']], S.units)) +
          row('Reloj mundial', 'Para el widget Reloj mundial', `<select class="field wc" style="width:200px">${[...new Map(Object.entries(C.CITIES).map(([k, v]) => [v[1], k])).entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([label, k]) => `<option value="${k}"${(C.CITIES[S.worldCity] || [])[1] === label ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select>`);
        const city = $('.city', pane), geo = $('.geo', pane);
        city.addEventListener('input', debounce(async () => {
          const v = city.value.trim();
          if (v.length < 2) { geo.innerHTML = ''; return; }
          let res = []; try { res = await api.net.geocode(v); } catch { geo.innerHTML = '<div class="muted" style="padding:6px">Sin conexión</div>'; return; }
          geo.innerHTML = '';
          res.forEach((r) => { const b = el('button', '', `<b>${esc(r.name)}</b> <span class="muted">${esc(r.region)}</span>`); b.onclick = async () => { await setSettings({ city: { name: r.name, lat: r.lat, lon: r.lon } }); WX = null; loadWeather(true); draw(); toast(`Clima de ${r.name}`, { icon: 'partly' }); }; geo.append(b); });
        }, 300));
        $('.wc', pane).onchange = (ev) => setSettings({ worldCity: ev.target.value });
        $('.imp', pane).onclick = () => runAction({ type: 'importpins' });
        api.sys.displays().then((ds) => { const sel = $('.dsp', pane); if (!sel) return; sel.innerHTML = '<option value="0">Principal</option>' + ds.map((d) => `<option value="${d.id}"${d.id === S.displayId ? ' selected' : ''}>${esc(d.label)} · ${esc(d.size)}${d.primary ? ' (principal)' : ''}</option>`).join(''); sel.onchange = () => setSettings({ displayId: +sel.value }); }).catch(() => {});
        const cd = () => setSettings({ countdown: { title: $('.cdt', pane).value.trim() || 'Mi fecha', date: $('.cdd', pane).value } }).then(() => segs.countdown && segs.countdown.update());
        $('.cdt', pane).onchange = cd; $('.cdd', pane).onchange = cd;
        $('.fxp', pane).onchange = (ev) => setSettings({ fxPair: ev.target.value }).then(loadFx);
        const hk = $('.hotkey', pane);
        hk.onclick = () => {
          hk.classList.add('rec'); hk.textContent = 'Pulsa la combinación…';
          const onKey = (ev) => {
            ev.preventDefault(); ev.stopPropagation();
            if (['Control', 'Alt', 'Shift', 'Meta'].includes(ev.key)) return;
            if (ev.key === 'Escape') { finish(); return; }
            const mods = [ev.ctrlKey && 'Control', ev.altKey && 'Alt', ev.shiftKey && 'Shift', ev.metaKey && 'Super'].filter(Boolean);
            if (!mods.length) return;
            const key = ev.code === 'Space' ? 'Space' : ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
            finish(); setSettings({ hotkey: [...mods, key].join('+') }).then(() => setTimeout(draw, 150));
          };
          const finish = () => { window.removeEventListener('keydown', onKey, true); hk.classList.remove('rec'); hk.textContent = S.hotkey.replace('Control', 'Ctrl'); };
          window.addEventListener('keydown', onKey, true);
        };
      } else if (tab === 'data') {
        pane.innerHTML =
          row('Copia de seguridad', 'Ajustes, apps ancladas, eventos, tareas, notas y fijados', `<div style="display:flex;gap:6px"><button class="btn sm exp">${I('import')}Exportar</button><button class="btn sm imp">${I('undo')}Importar</button></div>`) +
          row('Historial de búsqueda', `${S.recent.length} búsquedas recientes`, `<button class="btn sm clr">${I('trash')}Borrar</button>`) +
          row('Restablecer todo', 'Vuelve a los valores de fábrica y borra eventos, tareas y notas', `<button class="btn sm rall">${I('undo')}Restablecer…</button>`) +
          `<div class="sect">Diagnóstico</div><div class="kpis diag"><div class="kpi"><div class="k">Cargando…</div></div></div><div style="padding:6px 0"><button class="btn sm log">${I('file')}Abrir el registro</button></div>`;
        $('.exp', pane).onclick = async () => { holdBlur++; try { const f = await api.dataExport(); if (f) toast('Copia guardada'); } catch (e) { toast('No se pudo guardar: ' + e.message, { error: true }); } finally { setTimeout(() => holdBlur--, 300); } };
        $('.imp', pane).onclick = async () => { holdBlur++; try { const r = await api.dataImport(); if (r) { D = { ...D, ...r.data }; applySettings(r.settings); toast('Copia restaurada'); draw(); } } catch (e) { toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), { error: true }); } finally { setTimeout(() => holdBlur--, 300); } };
        $('.clr', pane).onclick = () => setSettings({ recent: [] }).then(() => { toast('Historial borrado'); draw(); });
        const rall = $('.rall', pane);
        rall.onclick = async () => {
          if (!rall.classList.contains('pri')) { rall.classList.add('pri'); rall.innerHTML = `${I('undo')}¿Seguro? Clic otra vez`; setTimeout(() => { if (rall.isConnected) { rall.classList.remove('pri'); rall.innerHTML = `${I('undo')}Restablecer…`; } }, 4000); return; }
          const s = await api.dataResetAll(); D = { ...D, events: [], todos: [], notes: '', snippets: [] }; applySettings(s); toast('SurfBar restablecido'); draw();
        };
        $('.log', pane).onclick = () => api.openLog();
        api.diagnostics().then((d) => {
          const k = (label, v) => `<div class="kpi"><div class="k">${label}</div><div class="v" style="font-size:16px">${v}</div></div>`;
          $('.diag', pane).innerHTML = k('Puente con Windows', d.helper ? 'Activo' : P.isWin ? 'Detenido' : 'No aplica') + k('Respuesta media', d.tickAvgMs == null ? '—' : `${d.tickAvgMs} ms (máx ${d.tickMaxMs})`) + k('Memoria', `${d.memoryMB} MB`) + k('Barra de Windows', d.taskbarHidden ? 'Reemplazada' : 'Visible') + k('Versión', `${esc(d.version)} · Electron ${esc(d.electron)}`) + k('Abierto hace', `${d.uptimeMin} min`);
        }).catch(() => {});
      } else if (tab === 'about') {
        pane.innerHTML = `<div class="about"><img class="logo" src="logo.svg" alt=""><h2>SurfBar</h2><p>Tu barra de tareas, reinventada.<br>Versión ${esc(C.versionName(P.version))} · ${esc(P.os || '')}</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn pri up">${I('undo')}Buscar actualizaciones</button><button class="btn site">${I('globe')}Sitio web</button></div><p class="ust" style="margin-top:14px"></p></div>`;
        $('.site', pane).onclick = () => api.openUrl('https://lukoffmon.github.io/LKMLPR/surfbar/');
        $('.up', pane).onclick = () => openPanel('update', null, { force: true });
      }
      // generic controls
      $$('input[type=range]', pane).forEach((r) => {
        const k = r.dataset.k;
        const send = debounce((v) => setSettings({ [k]: v }), 40);
        r.addEventListener('pointerdown', () => { dragLock = true; });
        r.addEventListener('pointerup', () => { dragLock = false; });
        r.addEventListener('input', () => { const v = +r.value; r.style.setProperty('--p', `${((v - r.min) / (r.max - r.min)) * 100}%`); r.nextElementSibling.textContent = FMT[k](v); send(v); });
      });
      $$('.sw2[data-k]', pane).forEach((b) => { if (b.disabled) return; b.onclick = () => { const k = b.dataset.k; const v = !S[k]; b.classList.toggle('on', v); setSettings({ [k]: v }); }; });
      $$('.segctl[data-k]', pane).forEach((sc) => { $$('button', sc).forEach((b) => { b.onclick = () => { $$('button', sc).forEach((x) => x.classList.toggle('sel', x === b)); setSettings({ [sc.dataset.k]: b.dataset.v }); if (sc.dataset.k === 'units') { WX = null; loadWeather(true); } }; }); });
      if (opts.focus) { const r = $(`.srow[data-id="${opts.focus}"]`, pane); if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); } opts.focus = null; }
    }
    draw();
    let lastLook = '';
    return { el: e, onSettings: () => {
      // «Fondo y color»: redraw when the palette from the wallpaper arrives or the wallpaper changes elsewhere
      if (tab === 'look' || tab === 'home') { const k = JSON.stringify([S.wallColors, S.wallPalette, S.wallpaper]); if (k !== lastLook) { if (lastLook) draw(); lastLook = k; } }
      if (tab === 'appearance' && !dragLock) { /* keep sliders in sync with voice commands */ $$('input[type=range]', pane).forEach((r) => { const v = S[r.dataset.k]; if (+r.value !== v) { r.value = v; r.style.setProperty('--p', `${((v - r.min) / (r.max - r.min)) * 100}%`); r.nextElementSibling.textContent = FMT[r.dataset.k](v); } }); } } };
  }

  // pointer-driven sortable list (FLIP animated)
  function sortable(list, sel, onDone) {
    let drag = null;
    list.addEventListener('pointerdown', (ev) => {
      const h = ev.target.closest('.handle'); if (!h) return;
      const item = h.closest(sel);
      ev.preventDefault();
      drag = { item, startY: ev.clientY, moved: false };
      item.classList.add('dragging'); dragLock = true;
      list.setPointerCapture(ev.pointerId);
    });
    list.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dy = ev.clientY - drag.startY;
      drag.item.style.transform = `translateY(${dy}px)`;
      const items = $$(sel, list).filter((x) => x !== drag.item);
      const mid = drag.item.getBoundingClientRect(); const cy = mid.top + mid.height / 2;
      for (const other of items) {
        const r = other.getBoundingClientRect();
        const before = drag.item.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING;
        if (before && cy < r.top + r.height / 2) { flip(() => list.insertBefore(drag.item, other)); drag.startY -= r.height + 4; drag.item.style.transform = `translateY(${ev.clientY - drag.startY}px)`; drag.moved = true; break; }
        if (!before && cy > r.top + r.height / 2) { flip(() => list.insertBefore(drag.item, other.nextSibling)); drag.startY += r.height + 4; drag.item.style.transform = `translateY(${ev.clientY - drag.startY}px)`; drag.moved = true; break; }
      }
    });
    const end = () => {
      if (!drag) return;
      const { item, moved } = drag; drag = null; dragLock = false;
      item.classList.remove('dragging'); item.style.transform = '';
      if (moved) onDone($$(sel, list).map((x) => x.dataset.w));
    };
    list.addEventListener('pointerup', end); list.addEventListener('pointercancel', end);
    function flip(mutate) {
      const items = $$(sel, list).filter((x) => !drag || x !== drag.item);
      const before = new Map(items.map((x) => [x, x.getBoundingClientRect().top]));
      mutate();
      for (const x of items) { const d = before.get(x) - x.getBoundingClientRect().top; if (d) x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,.8,.2,1)' }); }
    }
  }

  function WelcomePanel() {
    const e = el('section', 'welcome', `<img class="logo" src="logo.svg" alt=""><h2>Bienvenido a SurfBar</h2><p>Tu barra de tareas, reinventada. Esto es lo que puedes hacer:</p><ul>
      <li style="--i:0">${I('search')}<span><b>${esc((P.hotkey || S.hotkey).replace('Control', 'Ctrl').replace('Space', 'Espacio'))}</b> abre la búsqueda desde cualquier app</span></li>
      <li style="--i:1">${I('spark')}<span>Dile lo que quieres: <b>ponlo rosa</b>, <b>volumen 30</b>, <b>hora en tokio</b></span></li>
      <li style="--i:2">${I('icons')}<span>Arrastra apps al dock y pasa el ratón para la magnificación</span></li>
      <li style="--i:3">${I('widget')}<span>Clic derecho en el dock → <b>Widgets</b> para elegir y ordenar</span></li></ul>
      <div style="display:flex;gap:8px;justify-content:center"><button class="btn pri go">${I('check')}Empezar</button>${P.isWin ? `<button class="btn tb">${I('desktop')}Reemplazar la barra de Windows</button>` : ''}</div>`);
    $('.go', e).onclick = () => { setSettings({ firstRun: false }); closePanel(); setTimeout(() => openPanel('search', segs.search && segs.search.el), 250); };
    const tb = $('.tb', e); if (tb) tb.onclick = () => { setSettings({ firstRun: false, hideTaskbar: true }); closePanel(); toast('Barra de Windows oculta · se restaura al salir', { icon: 'desktop', ms: 4000 }); };
    return { el: e, cleanup: () => { if (S.firstRun) setSettings({ firstRun: false }); } };
  }

  // ------------------------------------------------------------------ infinite desktop: map + "off center" chip
  // The wheel over the empty desktop slides the windows (the helper does it). The map shows the screen and
  // every window around it; click one to bring it to the middle, or Centrar to put everything back.
  function drawCanvasMap(cv, d, hover) {
    const g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const s = d.screen, scr = { x: s.x, y: s.y, w: s.width, h: s.height }, all = [scr, ...d.wins];
    let x0 = Math.min(...all.map((r) => r.x)), y0 = Math.min(...all.map((r) => r.y)), x1 = Math.max(...all.map((r) => r.x + r.w)), y1 = Math.max(...all.map((r) => r.y + r.h));
    const pad = Math.max(x1 - x0, y1 - y0) * 0.05; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const k = Math.min(W / (x1 - x0), H / (y1 - y0)), ox = (W - (x1 - x0) * k) / 2 - x0 * k, oy = (H - (y1 - y0) * k) / 2 - y0 * k;
    const T = (r) => ({ x: ox + r.x * k, y: oy + r.y * k, w: Math.max(3, r.w * k), h: Math.max(3, r.h * k) });
    const acc = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#3d8bff';
    const box = (r, fill, stroke, lw) => { g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, Math.min(6, r.w / 4, r.h / 4)); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); } };
    const sr = T(scr);
    box(sr, 'rgba(255,255,255,.06)', acc, 2);
    const hits = [];
    d.wins.forEach((w, i) => {
      const r = T(w);
      box(r, i === hover ? acc : 'rgba(255,255,255,.18)', 'rgba(255,255,255,.35)', 1);
      if (r.w > 46 && r.h > 16) {
        g.save(); g.beginPath(); g.rect(r.x + 4, r.y, r.w - 8, r.h); g.clip();
        g.fillStyle = i === hover ? '#fff' : 'rgba(255,255,255,.85)'; g.font = '600 11px Segoe UI, sans-serif'; g.textBaseline = 'top';
        g.fillText(w.t, r.x + 5, r.y + 4); g.restore();
      }
      hits.push(r);
    });
    g.fillStyle = acc; g.font = '700 10px Segoe UI, sans-serif'; g.textBaseline = 'bottom'; g.fillText('TU PANTALLA', sr.x + 6, sr.y + sr.h - 4);
    return hits;
  }
  function MapPanel() {
    const e = el('section', 'mapp', head('Mapa del escritorio', 'Rueda sobre el escritorio para moverte · Mayús + rueda: arriba y abajo') +
      `<div class="pbody"><canvas class="cmap" aria-label="Mapa de tus ventanas"></canvas><div class="mrow"><span class="mof"></span><button class="btn sm mctr">${I('target')}Centrar</button></div></div>`);
    wireClose(e);
    const cv = $('.cmap', e);
    let data = null, hits = [], hover = -1, alive = true;
    const draw = () => {
      if (!data) return;
      hits = drawCanvasMap(cv, data, hover);
      const off = Math.round(Math.hypot(data.x, data.y));
      $('.mof', e).textContent = off ? `Te moviste ${off.toLocaleString('es-MX')} px del centro` : (data.wins.length ? 'Todo está en su lugar' : 'No hay ventanas abiertas');
      $('.mctr', e).disabled = !off;
    };
    const load = async () => {
      if (!alive) return;
      const d = await api.canvas.list().catch(() => null);
      if (!d) { $('.mof', e).textContent = P.isWin ? 'El mapa necesita el ayudante de Windows' : 'Solo en Windows'; return; }
      data = d; draw();
    };
    load();
    const t = setInterval(load, 700);
    cv.onmousemove = (ev) => {
      const b = cv.getBoundingClientRect(), z = b.width / cv.clientWidth || 1, x = (ev.clientX - b.left) / z, y = (ev.clientY - b.top) / z; // the panel may be zoomed by the text size
      let h = -1; for (let i = hits.length - 1; i >= 0; i--) { const r = hits[i]; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { h = i; break; } }
      if (h !== hover) { hover = h; cv.style.cursor = h >= 0 ? 'pointer' : ''; draw(); }
    };
    cv.onmouseleave = () => { if (hover !== -1) { hover = -1; draw(); } };
    cv.onclick = async () => {
      if (hover < 0 || !data) return;
      const w = data.wins[hover], s = data.screen;
      await api.canvas.go(s.x + s.width / 2 - (w.x + w.w / 2), s.y + s.height / 2 - (w.y + w.h / 2));
      setTimeout(load, 350);
    };
    $('.mctr', e).onclick = async () => { await api.canvas.center(); setTimeout(load, 350); };
    return { el: e, cleanup: () => { alive = false; clearInterval(t); } };
  }
  let mchip = null, mchipTimer = 0;
  function hideChip() { clearTimeout(mchipTimer); if (mchip) { const c = mchip; mchip = null; c.classList.add('out'); setTimeout(() => c.remove(), 300); } }
  function onCanvasMove(m) {
    const off = m && (m.x || m.y);
    if (segs.map) segs.map.el.classList.toggle('moved', !!off);
    if (!off || S.desktopCanvas === false) { hideChip(); return; }
    if (!mchip) {
      mchip = el('div', 'toast mchip', `${I('map')}<span></span><button class="btn sm">${I('target')}Centrar</button>`);
      mchip.title = 'Abre el mapa del escritorio';
      mchip.onclick = (ev) => { hideChip(); if (ev.target.closest('button')) api.canvas.center(); else openPanel('map', null, { force: true }); };
      toasts.append(mchip);
    }
    $('span', mchip).textContent = `${Math.round(Math.hypot(m.x, m.y)).toLocaleString('es-MX')} px del centro`;
    clearTimeout(mchipTimer);
    mchipTimer = setTimeout(hideChip, 4000);
  }
  if (api.onCanvas) api.onCanvas(onCanvasMove);

  // ---------- Descargas, Escritorio y Repisa
  function StackPanel(opts = {}) {
    const NAMES = { downloads: 'Descargas', desktop: 'Escritorio', shelf: 'Repisa' };
    let tab = NAMES[opts.tab] ? opts.tab : 'downloads', turn = 0, dir = '';
    const e = el('section', 'stackp', head('Tus archivos', 'Arrástralos a cualquier app') + `<div class="otabs segctl">${Object.entries(NAMES).map(([k, l]) => `<button data-t="${k}">${l}</button>`).join('')}</div><div class="pbody"></div><div class="sfooter"><span class="sub"></span><button class="btn sm emp">Vaciar</button><button class="btn sm all">${I('folder')}Abrir carpeta</button></div>`);
    wireClose(e);
    const body = $('.pbody', e);
    const row = (f) => {
      const r = el('div', 'fitem', `<button class="fgo" title="${esc(f.name)}"><span class="fth">${I(f.dir ? 'folder' : f.kind === 'Video' ? 'video' : f.kind === 'Imagen' ? 'image' : 'file')}</span><span class="tx"><div class="t">${esc(f.name)}</div><div class="s">${f.dir ? 'Carpeta' : f.size ? fmtBytes(f.size) : esc(f.kind || 'Archivo')}${f.mtime ? ` · ${relTime(f.mtime)}` : ''}</div></span></button><button class="iconbtn sh" title="Mostrar en su carpeta" aria-label="Mostrar ${esc(f.name)} en su carpeta">${I('folder')}</button>${tab === 'shelf' ? `<button class="iconbtn rm" title="Quitar de la repisa" aria-label="Quitar ${esc(f.name)} de la repisa">${I('x')}</button>` : ''}`);
      r.draggable = true; r.path = f.path;
      // Windows takes over the drag and answers when you let go; the panel stays open until then
      r.ondragstart = async (ev) => { ev.preventDefault(); holdBlur++; dragLock = true; r.classList.add('dragging'); try { await api.files.drag([f.path]); } finally { r.classList.remove('dragging'); dragLock = false; setTimeout(() => holdBlur--, 300); } };
      $('.fgo', r).onclick = async () => { closePanel(); const er = await api.files.open(f.path); if (er) toast(`No se pudo abrir ${f.name}`, { error: true }); };
      $('.sh', r).onclick = () => { closePanel(); api.files.reveal(f.path); };
      if ($('.rm', r)) $('.rm', r).onclick = () => api.os('shelf', 'remove', [f.path]);
      return r;
    };
    async function draw() {
      const me = ++turn; $$('.otabs button', e).forEach((b) => { b.classList.toggle('sel', b.dataset.t === tab); b.setAttribute('aria-pressed', b.dataset.t === tab); });
      let items, total;
      try { if (tab === 'shelf') { items = await api.os('shelf', ''); total = items.length; dir = ''; } else ({ items, total, dir } = await api.os('folder', tab)); }
      catch (er) { if (me === turn) body.innerHTML = `<div class="empty">${esc(cleanErr(er))}</div>`; return; }
      if (me !== turn) return;
      if (!items.length) body.innerHTML = `<div class="empty">${I(tab === 'shelf' ? 'shelf' : 'import')}<div>${tab === 'shelf' ? 'Suelta aquí archivos de cualquier carpeta y llévatelos después todos juntos.' : `No hay nada en ${NAMES[tab]}.`}</div></div>`;
      else body.replaceChildren(...items.map(row));
      $('.sfooter .sub', e).textContent = tab === 'shelf' ? (total ? 'Los originales siguen en su carpeta' : '') : total > items.length ? `Los ${items.length} más recientes de ${total}` : '';
      $('.emp', e).hidden = tab !== 'shelf' || !total; $('.all', e).lastChild.textContent = tab === 'shelf' ? 'Abrir en Archivos' : 'Abrir carpeta';
      for (const r of $$('.fitem', body)) { if (me !== turn || !e.isConnected) return; const src = await api.files.thumb(r.path, 96).catch(() => null); if (src) $('.fth', r).innerHTML = `<img alt="" src="${src}">`; }
    }
    $$('.otabs button', e).forEach((b) => { b.onclick = () => { if (tab === b.dataset.t) return; tab = b.dataset.t; draw().then(() => {}); swap(body); }; });
    $('.all', e).onclick = () => { closePanel(); if (tab === 'shelf') api.os('files', 'shelf:'); else api.files.open(dir); };
    $('.emp', e).onclick = () => { const was = SHELF; api.os('shelf', 'clear'); toast('Repisa vacía', { ms: 6000, actions: [['Deshacer', () => api.os('shelf', 'add', was)]] }); };
    takesFiles(e, 'over', (l) => { tab = 'shelf'; toShelf(l); draw(); });
    draw();
    return { el: e, tab: () => tab, refresh: (t) => { if (t === tab) draw(); }, cleanup: () => { turn++; } };
  }
  api.onShelf((l) => { SHELF = l; if (segs.shelf) segs.shelf.update(); if (current && current.name === 'stack') current.refresh('shelf'); });
  api.onDownload((l) => {
    if (current && current.name === 'stack') current.refresh('downloads');
    const name = l[0].split(/[\\/]/).pop(), one = l.length === 1;
    toast(one ? `Ya está en Descargas: ${name}` : `${l.length} archivos nuevos en Descargas`, { icon: 'import', ms: 8000, actions: one ? [['Abrir', () => api.files.open(l[0])], ['Mostrar', () => api.files.reveal(l[0])]] : [['Ver', () => openPanel('stack', null, { force: true, tab: 'downloads' })]] });
  });

  const PANELS = { stack: StackPanel, calc: CalcPanel, claude: ClaudePanel, map: MapPanel, search: SearchPanel, keys: KeysPanel, toggles: TogglesPanel, calendar: CalendarPanel, system: SystemPanel, screentime: ScreenPanel, weather: WeatherPanel, media: MediaPanel, notes: NotesPanel, timer: TimerPanel, settings: SettingsPanel, welcome: WelcomePanel, clipboard: ClipboardPanel, todo: TodoPanel, power: PowerPanel, help: HelpPanel, replace: ReplacePanel, start: StartPanel, update: UpdatePanel, whatsnew: WhatsNewPanel, tiles: TilesPanel, desktop: DesktopPanel, optimize: OptimizePanel, usb: UsbPanel, tray: TrayPanel, sound: SoundPanel, devices: DevicesPanel, network: NetworkPanel };

  // ------------------------------------------------------------------ live updates
  api.onSettings((s) => newSettings(s));
  // glass: the wallpaper, blurred, behind the dock (aligned with where the dock sits on screen)
  let GLASS = null, softKey = '', softUrl = '';
  // Blurs the wallpaper once, small, and keeps the picture: stretching it back costs nothing while the bar or a panel moves.
  function softWall(css) {
    const root = document.documentElement.style, src = /^url\("(.+)"\)$/.exec(css), px = (S.glassBlur ?? 50) * 0.44, key = css + px;
    if (key === softKey) return; softKey = key;
    if (!src) { root.setProperty('--soft-wall', css); return; }
    const im = new Image();
    im.onload = () => {
      if (key !== softKey) return;
      const c = document.createElement('canvas'), w = c.width = px > 9 ? 384 : 1280, h = c.height = Math.round(w * GLASS.screenH / GLASS.screenW), g = c.getContext('2d');
      const b = px * w / GLASS.screenW, m = b * 2, k = Math.max((w + 2 * m) / im.width, (h + 2 * m) / im.height); // a little larger, so the blur never pulls in the empty edge
      g.filter = `blur(${b.toFixed(2)}px) saturate(1.25)`; g.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k);
      c.toBlob((blob) => { if (!blob || key !== softKey) return; const old = softUrl; softUrl = URL.createObjectURL(blob); root.setProperty('--soft-wall', `url("${softUrl}")`); if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); });
    };
    im.src = src[1];
  }
  function paintGlass() {
    const root = document.documentElement.style;
    const on = S && S.glass && GLASS;
    document.body.classList.toggle('glass', !!on);
    if (!on) return;
    const a = hexRgb(S.accent);
    const img = S.wallpaper && S.wallpaper.enabled && !['photo', 'gallery'].includes(S.wallpaper.style) ? `radial-gradient(60% 120% at 30% 0%, rgba(${a}, .9), transparent 70%), linear-gradient(120deg, #0b1440, rgba(${a}, .6), #120a3a)` : GLASS.url ? `url("${GLASS.url}")` : `linear-gradient(120deg, #0b1440, rgba(${a}, .5), #120a3a)`;
    softWall(img);
    const r = restingRect(dock);
    root.setProperty('--wall-w', GLASS.screenW + 'px'); root.setProperty('--wall-h', GLASS.screenH + 'px');
    root.setProperty('--wall-x', -(r.left + GLASS.offsetX) + 'px'); root.setProperty('--wall-y', -(r.top + GLASS.offsetY) + 'px');
  }
  if (api.onGlass) api.onGlass((g) => { GLASS = g; paintGlass(); });
  window.addEventListener('resize', () => requestAnimationFrame(paintGlass));
  let lastVol = null;
  // The wheel anywhere on the bar changes the volume; with Ctrl, the screen brightness. Widgets with their own
  // wheel (volume, music, an app with several windows) keep it: they call preventDefault first. App icons are
  // left alone so a slip of the wheel over the apps never jumps the volume.
  // Brightness is slow to read and set (WMI): read it once per burst of notches, set it once the wheel rests.
  let bri = null, briAt = 0, briRead = null, briTimer = null;
  const noBri = () => toast('Esta pantalla no permite cambiar el brillo desde Windows', { error: true });
  async function wheelBrightness(step) {
    if (bri == null || Date.now() - briAt > 5000) {
      briRead = briRead || api.sys.brightness().catch(() => null);
      const cur = await briRead; briRead = null;
      if (cur == null) { bri = null; noBri(); return; }
      if (bri == null || Date.now() - briAt > 5000) bri = cur;
    }
    bri = clamp(bri + step, 0, 100); briAt = Date.now();
    showDone(`Brillo ${bri}%`);
    clearTimeout(briTimer);
    briTimer = setTimeout(() => api.sys.brightness(bri).catch(() => { bri = null; noBri(); }), 150);
  }
  dock.addEventListener('wheel', (ev) => {
    if (ev.defaultPrevented || ev.target.closest('.app, input, textarea, select')) return;
    ev.preventDefault();
    const up = ev.deltaY < 0;
    if (ev.ctrlKey) { wheelBrightness(up ? 5 : -5); return; }
    const v = clamp((T.volume ?? 50) + (up ? 2 : -2), 0, 100);
    T.volume = v; T.muted = false; lastVol = v; segs.volume && segs.volume.update(); api.sys.volume(v); showDone(`Volumen ${v}%`);
  }, { passive: false });
  api.onTick((t) => {
    t = C.tickDiff(T, t);
    if (sleeping || 'covered' in t) { Object.assign(T, t); syncView(); if (sleeping) return; }
    if (t.volume != null && lastVol != null && t.volume !== lastVol && segs.volume && !segs.volume.el.classList.contains('drag')) { const v = segs.volume.el; v.classList.remove('flash'); void v.offsetWidth; v.classList.add('flash'); }
    if (t.volume != null) lastVol = t.volume;
    T = { ...T, ...t };
    if (t.muted !== undefined) TOG.mute = !!t.muted;
    if ('volume' in t || 'muted' in t) segs.volume?.update();
    if ('cpu' in t || 'mem' in t) segs.system?.update();
    if ('screen' in t) segs.screentime?.update();
    if ('rx' in t || 'tx' in t) segs.network?.update();
    if ('disk' in t) segs.disk?.update();
    if ('windows' in t) segs.apps?.update();
    if ('muted' in t) segs.toggles?.update();
    if (current && current.tick) current.tick();
  });
  api.onMedia((m) => { M = m; if (sleeping) return; segs.media?.update(); current?.drawMusic?.(); if (current && current.name === 'media') current.refresh(); });
  if (api.onLiquid) api.onLiquid((l) => { L = l; if (sleeping) return; segs.media?.update(); current?.drawMusic?.(); if (current && current.name === 'media') current.refresh(); });
  // `SurfBar.exe --run "…"`: the same as typing it in the search and pressing Enter (1.14)
  if (api.onCliRun) api.onCliRun(async (text) => {
    const it = C.interpret(String(text || ''), { settings: S, toggles: TOG, volume: T.volume });
    const a = it.actions[0];
    if (a) { if (!(await runAction(a, text))) toast(`No se pudo: «${text}»`, { error: true }); return; }
    if (it.answer) { toast(`${text} = ${it.answer.text}`); return; }
    toast(`SurfBar no entendió «${text}»`, { error: true });
  });
  api.onPanel((p) => { const name = typeof p === 'string' ? p : p.name; openPanel(name, segs[name] && segs[name].el, { force: true, ...(p && p.opts ? p.opts : {}) }); });
  if (api.onData) api.onData(({ key, value }) => {
    D[key] = value;
    const seg = { todos: 'todo', notes: 'notes', events: 'calendar', water: 'water', focus: 'pomodoro' }[key];
    if (seg && segs[seg]) segs[seg].update();
  });
  api.onPanelToggle((name) => openPanel(name, (segs[name] && segs[name].el) || (name === 'start' && segs.search && segs.search.el) || null));
  api.onToast((t) => toast(t.text, { error: t.error }));
  api.onHotkey((hk) => { P.hotkey = hk; segs.search && segs.search.update(); });

  // ------------------------------------------------------------------ boot
  (async function boot() {
    const st = await api.getState();
    P = st.platform || {};
    D = { events: [], notes: '', todos: [], snippets: [], water: { date: '', count: 0 }, focus: { date: '', count: 0 }, ...(st.data || {}) };
    if (st.tick) T = { ...T, ...st.tick };
    M = st.media || null;
    L = st.liquid || null;
    dock.classList.add('enter');
    applySettings(st.settings);
    api.os('shelf', '').then((l) => { SHELF = (l || []).map((f) => f.path); if (segs.shelf) segs.shelf.update(); }).catch(() => {});
    requestAnimationFrame(() => requestAnimationFrame(() => dock.classList.remove('enter')));
    api.apps.list().then((a) => { APPS = a || []; if (current && current.refreshApps) current.refreshApps(); });
    setTimeout(() => api.apps.list(true).then((a) => { APPS = a || APPS; }), 30000);
    if (segs.toggles) refreshToggles();
    const uses = (...w) => w.some((x) => S.widgets.includes(x));
    if (uses('weather', 'sun', 'wind')) loadWeather();
    if (S.firstRun && !api.demo) setTimeout(() => openPanel('welcome', null), 900);
    else if (P.isWin && !api.demo && !S.hideTaskbar && !S.taskbarAsked) setTimeout(() => openPanel('replace', null), 1200);
    if (uses('cleaner')) setTimeout(loadClean, 20000);
    if (uses('fx', 'crypto')) loadFx(); if (uses('air', 'uv')) loadAir(); if (uses('ip', 'ping')) loadNet();
    if (api.usageGet) api.usageGet().then((u) => Object.assign(USAGE, u || {})).catch(() => {});
    if (api.onPinnedActivate) api.onPinnedActivate((i) => { const a = S.pinned[i]; if (a) activate(a, null); });
    if (P.justUpdated) setTimeout(() => openPanel('whatsnew', null, { force: true }), 2500);
    setTimeout(() => warmPanels(['start', 'search', 'toggles', 'settings', 'stack', 'system']), 2500);
    setTimeout(autoCheckUpdate, 45000); setInterval(autoCheckUpdate, 6 * 3600 * 1000);
    if (api.onClip) api.onClip((n) => { clipCount = n; segs.clipboard && segs.clipboard.update(); });
    api.ready();
  })();

  // expose for the website demo
  window.SurfUI = { openPanel, closePanel, runAction, setSettings, get settings() { return S; } };
})();
