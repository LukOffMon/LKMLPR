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
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // ------------------------------------------------------------------ state
  let S = null;            // settings
  let D = { events: [], notes: '' };
  let P = {};              // platform info
  let T = { windows: [], volume: null, muted: false, cpu: 0, mem: 0, rx: 0, tx: 0, history: { cpu: [], mem: [], rx: [], tx: [] }, screen: { total: 0, hours: [] } };
  let M = null;            // media
  let TOG = {};            // toggle states
  let APPS = [];
  let WX = null;
  let holdBlur = 0;
  const iconCache = new Map();

  const dock = $('#dock');
  const layer = $('#layer');
  const toasts = $('#toasts');

  // ------------------------------------------------------------------ click-through
  let ignoring = true, dragLock = false;
  function setIgnore(v) { if (v === ignoring) return; ignoring = v; api.ignoreMouse(v); }
  document.addEventListener('mousemove', (e) => {
    if (dragLock) return;
    setIgnore(!e.target.closest('#dock, .panel, .toast'));
  });
  document.addEventListener('mouseleave', () => { if (!dragLock && !current) setIgnore(true); });

  // ------------------------------------------------------------------ toasts
  function toast(text, opts = {}) {
    const t = el('div', 'toast' + (opts.error ? ' err' : ''), `${I(opts.error ? 'x' : (opts.icon || 'check'))}<span>${esc(text)}</span>`);
    toasts.append(t);
    while (toasts.children.length > 3) toasts.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, opts.ms || 2600);
  }

  // ------------------------------------------------------------------ icons for apps/files
  function appKey(a) { return { name: a.name, appId: a.appId || '', lnk: a.lnk || '', target: a.target || '', path: a.path || '' }; }
  function getIcon(a) {
    const k = JSON.stringify(appKey(a));
    if (!iconCache.has(k)) iconCache.set(k, api.apps.icon(appKey(a)).catch(() => null));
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
  let lastStructure = '';
  function applySettings(next) {
    S = next;
    const bar = Math.round(30 + 34 * S.dockSize / 100);
    const root = document.documentElement.style;
    root.setProperty('--accent', S.accent);
    root.setProperty('--accent-rgb', hexRgb(S.accent));
    root.setProperty('--bar', bar + 'px');
    root.setProperty('--icon', bar - 16 + 'px');
    root.setProperty('--r', Math.round(6 + (bar / 2 - 6) * S.radius / 100) + 'px');
    root.setProperty('--pr', Math.round(8 + 14 * S.radius / 100) + 'px');
    root.setProperty('--op', String(S.opacity / 100));
    root.setProperty('--gap', Math.round(bar * 0.1) + 'px');
    document.body.classList.toggle('theme-light', S.theme === 'light');
    document.body.classList.toggle('pos-top', S.position === 'top');
    const structure = JSON.stringify([S.widgets, S.dockToggles, S.pinned.map((p) => p.name), S.showRunning]);
    if (structure !== lastStructure) { lastStructure = structure; buildDock(); }
    else { for (const s of Object.values(segs)) s.update && s.update(); requestAnimationFrame(fitDock); }
    if (current && current.onSettings) current.onSettings();
  }
  async function setSettings(patch) {
    applySettings({ ...S, ...patch }); // optimistic
    try { applySettings(await api.setSettings(patch)); } catch (e) { toast('No se pudo guardar el ajuste', { error: true }); }
  }

  // ------------------------------------------------------------------ dock
  const segs = {};
  function buildDock() {
    for (const k of Object.keys(segs)) { segs[k].destroy && segs[k].destroy(); delete segs[k]; }
    dock.innerHTML = '';
    let i = 0;
    for (const w of S.widgets) {
      const impl = WIDGET_IMPL[w];
      if (!impl) continue;
      const seg = impl();
      seg.el.dataset.w = w;
      seg.el.classList.add('seg', w, 'pop');
      seg.el.style.animationDelay = `${i++ * 35}ms`;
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
  function fitDock() {
    if (dock.matches(':hover')) return;
    dock.style.setProperty('--fit', '1');
    const avail = window.innerWidth - 16, w = dock.offsetWidth;
    dock.style.setProperty('--fit', String(w > avail ? Math.max(0.25, avail / w) : 1));
  }
  window.addEventListener('resize', () => requestAnimationFrame(fitDock));
  dock.addEventListener('mouseleave', () => setTimeout(fitDock, 400));

  dock.addEventListener('contextmenu', async (e) => {
    if (e.target.closest('.app')) return;
    e.preventDefault();
    const r = await api.menuDock();
    if (r === 'settings') openPanel('settings', null, { tab: 'appearance' });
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
  ];
  const tdef = (id) => TOGGLE_DEFS.find((t) => t.id === id);
  async function refreshToggles() {
    try { TOG = { ...TOG, ...(await api.sys.toggles()) }; } catch { /* keep last */ }
    if (T.muted !== undefined) TOG.mute = !!T.muted;
    segs.toggles && segs.toggles.update();
    if (current && current.name === 'toggles') current.refresh();
  }
  async function setToggle(id, value) {
    const def = tdef(id);
    if (def && def.ext) { await api.sys.toggle(id, true); toast(`${def.label}: abierto en Configuración`, { icon: 'external' }); return; }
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
  const W_volume = () => {
    const e = el('div', '', `<div class="row"><span class="vi"></span><span class="name">Altavoces</span><span class="pct tabnum"></span></div><div class="bar"><i></i></div>`);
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
    function upd() {
      const v = T.volume;
      $('.vi', e).innerHTML = I(T.muted || v === 0 ? 'mute' : 'vol');
      $('.pct', e).textContent = v == null ? '—' : `${v}%`;
      $('.bar i', e).style.width = `${v ?? 0}%`;
      e.classList.toggle('muted', !!T.muted);
    }
    return { el: e, update() { if (!dragging) upd(); } };
  };

  // ---------- start button
  const W_start = () => {
    const e = el('button', 'click', I('start'));
    e.title = 'Inicio';
    e.onclick = () => api.sys.command('start');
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
    return (T.windows || []).filter((w) => {
      const p = (w.path || '').toLowerCase();
      if (!p) return false;
      if (tgt && p === tgt) return true;
      if (exe && p.endsWith('\\' + exe)) return true;
      if (/applicationframehost\.exe$/.test(p) && a.name && (w.title || '').toLowerCase().includes(a.name.toLowerCase())) return true;
      return false;
    });
  }
  const W_apps = () => {
    const e = el('div', 'hit');
    let items = [];       // [{app, pinned, el}]
    let runningSig = '';
    let baseCenters = null, raf = 0, mx = null;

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
      b.addEventListener('click', () => activate(a, b));
      b.addEventListener('contextmenu', async (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const wins = windowsFor(a);
        const r = await api.menuApp({ pinned, running: wins.length > 0, path: a.target || a.lnk || '', name: a.name });
        if (r === 'focus' && wins[0]) api.apps.focus(wins[0].hwnd, false);
        if (r === 'launch') launch(a, b);
        if (r === 'pin') pin(a);
        if (r === 'unpin') unpin(a);
        if (r === 'reveal') api.files.reveal(a.target || a.lnk);
        if (r === 'close') wins.forEach((w) => api.apps.close(w.hwnd));
      });
      if (pinned) {
        b.addEventListener('dragstart', (ev) => { dragIdx = idx; b.classList.add('dragging'); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/surf-app', String(idx)); resetMag(); });
        b.addEventListener('dragend', () => { b.classList.remove('dragging'); dragIdx = -1; });
      }
      e.append(b);
      return { app: a, pinned, el: b };
    }
    let dragIdx = -1;
    e.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      dragLock = true;
      if (dragIdx < 0) { e.classList.add('dropping'); return; }
      const over = ev.target.closest('.app');
      if (!over || over.dataset.idx === '-1') return;
      const to = +over.dataset.idx;
      if (to === dragIdx || isNaN(to)) return;
      const list = S.pinned.slice();
      const [moved] = list.splice(dragIdx, 1);
      list.splice(to, 0, moved);
      dragIdx = to;
      setSettings({ pinned: list });
    });
    e.addEventListener('dragleave', () => { e.classList.remove('dropping'); dragLock = false; });
    e.addEventListener('drop', async (ev) => {
      ev.preventDefault(); e.classList.remove('dropping'); dragLock = false;
      for (const f of ev.dataTransfer.files || []) {
        const p = api.files.pathOf(f);
        const a = p && await api.apps.fromPath(p);
        if (a) pin(a);
      }
    });

    function updRun() {
      for (const it of items) {
        const wins = it.pinned ? windowsFor(it.app) : (T.windows || []).filter((w) => (w.path || '').toLowerCase() === it.app.target.toLowerCase());
        it.el.classList.toggle('run', wins.length > 0);
        it.el.classList.toggle('active', wins.some((w) => w.active));
        if (wins.length) it.el.classList.remove('bounce');
      }
    }
    // magnification (Gaussian falloff, neighbours make room)
    function recordCenters() {
      const apps = $$('.app', e);
      baseCenters = apps.map((a) => { const r = a.getBoundingClientRect(); return r.left + r.width / 2; });
    }
    function magFrame() {
      raf = 0;
      if (mx == null || !baseCenters) return;
      const m = S.magnification;
      const base = Math.round(30 + 34 * S.dockSize / 100) - 16;
      const apps = $$('.app', e);
      const sigma = base * 1.25;
      apps.forEach((a, i) => {
        const d = mx - baseCenters[i];
        const s = 1 + (m - 1) * Math.exp(-(d * d) / (2 * sigma * sigma));
        const px = Math.round(base * s * 10) / 10;
        a.style.width = a.style.height = px + 'px';
      });
    }
    function resetMag() {
      mx = null; e.classList.remove('mag');
      $$('.app', e).forEach((a) => { a.style.width = a.style.height = ''; });
      baseCenters = null;
    }
    e.addEventListener('mouseenter', () => { if (S.magnification > 1.01) { recordCenters(); e.classList.add('mag'); } });
    e.addEventListener('mousemove', (ev) => {
      if (S.magnification <= 1.01 || dragIdx >= 0) return;
      if (!baseCenters) { recordCenters(); e.classList.add('mag'); }
      mx = ev.clientX;
      if (!raf) raf = requestAnimationFrame(magFrame);
    });
    e.addEventListener('mouseleave', resetMag);

    render();
    return {
      el: e,
      update() {
        const sig = groupsUnpinned().map((a) => a.target).join('|');
        if (sig !== runningSig && mx == null) render(); else updRun();
      },
      rerender: render,
    };
  };
  async function activate(a, node) {
    const wins = windowsFor(a).length ? windowsFor(a) : (a.running ? (T.windows || []).filter((w) => (w.path || '').toLowerCase() === (a.target || '').toLowerCase()) : []);
    if (wins.length) {
      const activeIdx = wins.findIndex((w) => w.active);
      if (activeIdx >= 0 && wins.length > 1) { api.apps.focus(wins[(activeIdx + 1) % wins.length].hwnd, false); return; }
      api.apps.focus((activeIdx >= 0 ? wins[activeIdx] : wins[0]).hwnd, true);
      return;
    }
    launch(a, node);
  }
  function launch(a, node) {
    if (node) { node.classList.remove('bounce'); void node.offsetWidth; node.classList.add('bounce'); setTimeout(() => node.classList.remove('bounce'), 1900); }
    api.apps.launch(appKey(a));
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
    let last = '';
    function upd() {
      const d = new Date();
      let h = d.getHours(); const ap = h >= 12 ? 'pm' : 'am';
      if (!S.clock24) { h = h % 12 || 12; }
      const hm = `${S.clock24 ? pad(h) : h}:${pad(d.getMinutes())}`;
      if (hm !== last) {
        const box = $('.hm', e);
        box.innerHTML = [...hm].map((c, i) => `<span class="digit${last && last[i] !== c ? ' roll' : ''}">${c}</span>`).join('');
        last = hm;
        $('.date', e).textContent = cap(`${WD[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`);
      }
      $('.s', e).textContent = S.showSeconds ? pad(d.getSeconds()) : '';
      $('.s', e).style.display = S.showSeconds ? '' : 'none';
      $('.ap', e).textContent = S.clock24 ? '' : ap;
    }
    upd();
    const iv = setInterval(upd, 1000);
    return { el: e, update: () => { last = ''; upd(); }, destroy: () => clearInterval(iv) };
  };

  // ---------- system (cpu/ram)
  const W_system = () => {
    const e = el('button', 'click', `<div class="mini"><span class="k">CPU</span><div class="bar c"><i></i></div><span class="v c tabnum"></span><span class="k">RAM</span><div class="bar m"><i></i></div><span class="v m tabnum"></span></div>`);
    e.onclick = () => openPanel('system', e);
    const lvl = (b, v) => { b.classList.toggle('hot', v >= 70 && v < 90); b.classList.toggle('crit', v >= 90); };
    return {
      el: e,
      update() {
        $('.bar.c i', e).style.width = T.cpu + '%'; $('.v.c', e).textContent = T.cpu + '%'; lvl($('.bar.c', e), T.cpu);
        $('.bar.m i', e).style.width = T.mem + '%'; $('.v.m', e).textContent = T.mem + '%'; lvl($('.bar.m', e), T.mem);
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
        $('.val', e).textContent = fmtDur(sc.total || 0);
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
    segs.weather && segs.weather.update();
    if (current && current.name === 'weather') current.refresh();
  }
  const W_weather = () => {
    const e = el('button', 'click', `<div class="stack"><span class="val l"></span><span class="lbl c"></span></div><span class="t tabnum"></span><span class="wi"></span>`);
    e.onclick = () => openPanel('weather', e);
    return {
      el: e,
      update() {
        if (!WX) { $('.l', e).textContent = 'Clima'; $('.c', e).textContent = S.city.name; $('.t', e).textContent = '—'; $('.wi', e).innerHTML = I('cloud'); return; }
        $('.l', e).textContent = WX.label; $('.c', e).textContent = WX.city; $('.t', e).textContent = `${WX.temp}°`;
        const ic = !WX.isDay && (WX.icon === 'sun' || WX.icon === 'partly') ? 'moon' : WX.icon;
        $('.wi', e).innerHTML = I(ic);
        e.style.setProperty('--wx', WX_COLORS[WX.icon] || WX_COLORS.partly);
      },
    };
  };

  // ---------- media
  const W_media = () => {
    const e = el('div', '', `<button class="art">${I('music')}</button><button class="stack info"><span class="ttl"></span><span class="art2"></span></button><div class="ctl"><button class="pv" title="Anterior">${I('prev')}</button><button class="pp" title="Reproducir / pausar"></button><button class="nx" title="Siguiente">${I('next')}</button></div>`);
    $('.pv', e).onclick = () => mediaCmd('prev');
    $('.nx', e).onclick = () => mediaCmd('next');
    $('.pp', e).onclick = () => mediaCmd('toggle');
    $('.info', e).onclick = () => openPanel('media', e);
    $('.art', e).onclick = () => openPanel('media', e);
    return {
      el: e,
      update() {
        const m = M;
        $('.ttl', e).textContent = m && m.title ? m.title : 'Nada sonando';
        $('.art2', e).textContent = m && m.title ? (m.artist || appLabel(m.app)) : 'Pon música en cualquier app';
        $('.pp', e).innerHTML = I(m && m.playing ? 'pause' : 'play');
        $('.art', e).classList.toggle('playing', !!(m && m.playing));
        e.style.setProperty('--mh', m && m.title ? hash(m.title + m.artist) % 360 : 350);
      },
    };
  };
  const appLabel = (id) => { const s = String(id || ''); if (/spotify/i.test(s)) return 'Spotify'; if (/chrome/i.test(s)) return 'Chrome'; if (/edge/i.test(s)) return 'Edge'; if (/firefox/i.test(s)) return 'Firefox'; return s.split(/[!.\\]/)[0] || ''; };
  async function mediaCmd(cmd) {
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
        beep(); toast(`${timer.label}: ¡tiempo!`, { icon: 'timer', ms: 6000 });
        api.notify('SurfBar', `${timer.label}: ¡tiempo!`);
      }
    }
    segs.pomodoro && segs.pomodoro.update();
    if (current && current.name === 'timer') current.refresh();
  }
  setInterval(() => { if (timer.running) updTimer(); }, 250);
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
    const e = el('button', 'click', `<div class="mini" style="grid-template-columns:auto auto"><span class="k" style="display:flex;gap:4px;align-items:center">${I('netdown')}</span><span class="v d tabnum" style="text-align:left"></span><span class="k" style="display:flex;gap:4px;align-items:center">${I('netup')}</span><span class="v u tabnum" style="text-align:left"></span></div>`);
    $$('.ic', e).forEach((i) => { i.style.width = i.style.height = '13px'; });
    e.onclick = () => openPanel('system', e);
    return { el: e, update() { $('.d', e).textContent = fmtRate(T.rx || 0); $('.u', e).textContent = fmtRate(T.tx || 0); } };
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
    const iv = setInterval(upd, 60000);
    return { el: e, update: upd, destroy: () => clearInterval(iv) };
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
    const iv = setInterval(upd, 15000);
    return { el: e, update: upd, destroy: () => clearInterval(iv) };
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
      $('.w', e).textContent = next ? `${next.date === today ? 'Hoy' : relDay(next.date)}${next.time ? ' · ' + next.time : ''}` : 'Agenda libre';
    };
    upd();
    const iv = setInterval(upd, 60000);
    return { el: e, update: upd, destroy: () => clearInterval(iv) };
  };
  const relDay = (date) => { const d = new Date(date + 'T12:00:00'); const diff = Math.round((d - new Date(ymd(new Date()) + 'T12:00:00')) / 86400000); return diff === 1 ? 'Mañana' : diff > 1 && diff < 7 ? cap(d.toLocaleDateString('es-MX', { weekday: 'long' })) : `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };

  const WIDGET_IMPL = { search: W_search, toggles: W_toggles, volume: W_volume, start: W_start, apps: W_apps, clock: W_clock, system: W_system, screentime: W_screentime, weather: W_weather, media: W_media, pomodoro: W_pomodoro, network: W_network, battery: W_battery, date: W_date, worldclock: W_worldclock, disk: W_disk, notes: W_notes, calendar: W_calendar };
  const WIDGET_ICON = { search: 'search', toggles: 'toggle', volume: 'vol', start: 'start', apps: 'icons', clock: 'clock', system: 'chip', screentime: 'hourglass', weather: 'partly', media: 'music', pomodoro: 'timer', network: 'netdown', battery: 'battery', date: 'calendar', worldclock: 'globe', disk: 'disk', notes: 'note', calendar: 'calendar' };

  // ------------------------------------------------------------------ panels
  let current = null;
  function openPanel(name, anchor, opts = {}) {
    if (current && current.name === name && !opts.force) { closePanel(); return; }
    closePanel(true);
    const builder = PANELS[name];
    if (!builder) return;
    const p = builder(opts);
    p.el.classList.add('panel');
    layer.append(p.el);
    current = { name, anchor: anchor || (segs[name] && segs[name].el) || null, ...p };
    positionPanel();
    setIgnore(false);
    api.focus();
    requestAnimationFrame(() => p.focus && p.focus());
  }
  function positionPanel() {
    if (!current) return;
    const e = current.el;
    const dr = dock.getBoundingClientRect();
    const ar = current.anchor && current.anchor.isConnected ? current.anchor.getBoundingClientRect() : dr;
    const w = e.offsetWidth;
    const cx = ar.left + ar.width / 2;
    const left = clamp(cx - w / 2, 10, window.innerWidth - w - 10);
    e.style.left = left + 'px';
    e.style.setProperty('--ox', `${clamp(cx - left, 20, w - 20)}px`);
    if (S.position === 'top') { e.style.top = dr.bottom + 10 + 'px'; e.style.bottom = ''; e.style.maxHeight = `${window.innerHeight - dr.bottom - 20}px`; }
    else { e.style.bottom = window.innerHeight - dr.top + 10 + 'px'; e.style.top = ''; e.style.maxHeight = `${dr.top - 20}px`; }
  }
  function closePanel(instant) {
    if (!current) return;
    const c = current; current = null;
    c.cleanup && c.cleanup();
    if (instant) c.el.remove();
    else { c.el.classList.add('out'); setTimeout(() => c.el.remove(), 200); }
    api.release();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current && !(current.onEscape && current.onEscape())) { e.preventDefault(); closePanel(); }
  });
  api.onBlur(() => { if (holdBlur > 0) return; setTimeout(() => { if (!document.hasFocus() && holdBlur <= 0) closePanel(); }, 80); });
  window.addEventListener('resize', positionPanel);

  const head = (title, sub, extra = '') => `<div class="phead"><div style="flex:1"><h3>${esc(title)}</h3>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>${extra}<button class="iconbtn x" title="Cerrar">${I('x')}</button></div>`;
  const wireClose = (e) => { const x = $('.phead .x', e); if (x) x.onclick = () => closePanel(); };

  // ---------- search
  const recentAdd = (q) => { const r = [q, ...S.recent.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6); setSettings({ recent: r }); };
  const rateCache = new Map();
  function engineUrl(q) { const e = encodeURIComponent(q); return S.searchEngine === 'bing' ? `https://www.bing.com/search?q=${e}` : S.searchEngine === 'duckduckgo' ? `https://duckduckgo.com/?q=${e}` : `https://www.google.com/search?q=${e}`; }

  async function runAction(a, q) {
    switch (a.type) {
      case 'setting': await setSettings({ [a.setting]: a.value }); break;
      case 'volume': T.volume = a.value; T.muted = false; segs.volume && segs.volume.update(); await api.sys.volume(a.value); break;
      case 'toggle': if (!(await setToggle(a.toggle, a.value))) return false; break;
      case 'media': await mediaCmd(a.cmd); break;
      case 'widget': await setSettings({ widgets: a.value ? [...S.widgets.filter((w) => w !== a.widget), a.widget] : S.widgets.filter((w) => w !== a.widget) }); break;
      case 'panel': openPanel(a.panel, segs[a.panel] && segs[a.panel].el, { force: true }); return 'panel';
      case 'timer': startTimer(a.seconds, a.pomodoro ? 'Pomodoro' : 'Temporizador'); break;
      case 'note': D.notes = (D.notes ? D.notes.replace(/\s+$/, '') + '\n' : '') + a.text; await api.setData('notes', D.notes); segs.notes && segs.notes.update(); break;
      case 'event': D.events.push({ id: crypto.randomUUID(), ...a.event, color: 'blue', note: '' }); await api.setData('events', D.events); segs.calendar && segs.calendar.update(); break;
      case 'reset': applySettings(await api.resetSettings()); break;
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
    const e = el('section', 'search', `<div class="results"></div><div class="inputbox"><input type="text" spellcheck="false" placeholder="Apps, archivos, widgets, cuentas… o dile al dock qué hacer"><div class="foot"><div class="hints"></div><button class="btn pri sm go"></button></div></div>`);
    const input = $('input', e), list = $('.results', e), hints = $('.hints', e), go = $('.go', e);
    let userMoved = false, rows = [], sel = 0, q = '', seq = 0, filesRes = [], filesFor = '', moreEl = null, confirm = '';

    const ctx = () => ({ settings: S, toggles: TOG, volume: T.volume });
    function appRows(query) {
      const scored = APPS.map((a) => [C.fuzzy(query, a.name), a]).filter(([s]) => s >= 0.5).sort((x, y) => y[0] - x[0]).slice(0, 5);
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
    function actionRow(a) {
      return {
        key: 'act:' + a.key, kind: 'action', primary: a.primary || 'Ejecutar',
        html: () => `<div class="ico">${I(a.icon === 'toggle' ? 'toggle' : a.icon || 'spark')}</div><div class="tx"><div class="t">${esc(a.title)}</div><div class="s">${esc(a.sub || '')}</div></div>${a.swatch ? `<span class="sw" style="background:${a.swatch}"></span>` : ''}`,
        run: async () => {
          const r = await runAction(a, q);
          if (r === true && ['setting', 'volume', 'toggle', 'widget', 'reset', 'media'].includes(a.type)) { confirm = a.done || ''; draw(); }
          else if (r === true && a.type !== 'system') closePanel();
          return r;
        },
        hints: [['↵', a.primary || 'Ejecutar'], ['↑↓', 'Elegir']],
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
      if (ans.pending) {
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
      const fr = fileRows();
      if (fr.length) sections.push(['Archivos', fr]);
      sections.push(['', [{
        key: 'web', kind: 'web', primary: 'Buscar',
        html: () => `<div class="ico">${I('globe')}</div><div class="tx"><div class="t">Buscar «${esc(q)}» en la web</div><div class="s">${S.searchEngine === 'bing' ? 'Bing' : S.searchEngine === 'duckduckgo' ? 'DuckDuckGo' : 'Google'} · Ctrl + ↵ desde cualquier resultado</div></div>`,
        run: () => { closePanel(); recentAdd(q); api.openUrl(engineUrl(q)); return true; },
        hints: [['↵', 'Buscar']],
      }]]);
      return sections;
    }

    function draw(keepScroll) {
      closeMore();
      const prevKey = rows[sel] && rows[sel].key;
      const st = list.scrollTop;
      list.innerHTML = '';
      rows = [];
      if (!q) {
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
        const sections = compute();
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
    function onInput() {
      q = input.value.trim(); confirm = ''; userMoved = false;
      const my = ++seq;
      if (filesFor && !q.toLowerCase().startsWith(filesFor.toLowerCase())) filesRes = [];
      draw();
      if (q.length >= 2 && !C.looksLikeMath(q)) fetchFiles(q, my); else { filesRes = []; filesFor = ''; }
    }
    input.addEventListener('input', onInput);
    input.addEventListener('keydown', (ev) => {
      if (moreEl) {
        const bs = $$('button', moreEl); let i = bs.findIndex((b) => b.classList.contains('sel'));
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); bs[i].classList.remove('sel'); i = (i + (ev.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length; bs[i].classList.add('sel'); return; }
        if (ev.key === 'Enter') { ev.preventDefault(); bs[i].click(); return; }
        if (ev.key === 'Tab' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMore(); return; }
      }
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

  // ---------- toggles panel
  function TogglesPanel() {
    const e = el('section', 'togglesp', head('Interruptores rápidos', 'La estrella los pone en tu dock') + '<div class="pbody"></div>');
    wireClose(e);
    const body = $('.pbody', e);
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
    return { el: e, refresh: () => { const st = body.scrollTop; draw(); body.scrollTop = st; $$('.trow', body).forEach((r) => { r.style.animation = 'none'; }); }, cleanup: () => clearInterval(iv) };
  }

  // ---------- calendar
  const EV_COLORS = { blue: '#3d8bff', red: '#ff4d5e', green: '#22c55e', purple: '#8b5cf6', orange: '#ff8a1f', pink: '#ff3d7f', teal: '#14b8a6' };
  function CalendarPanel() {
    const now = new Date();
    let view = new Date(now.getFullYear(), now.getMonth(), 1);
    let selDay = ymd(now);
    let color = 'blue';
    const e = el('section', 'cal', `<div class="phead"><span style="color:var(--accent)">${I('calendar')}</span><h3 class="mt"></h3><button class="btn sm today">Hoy</button><button class="iconbtn prev">${I('chevronL')}</button><button class="iconbtn next">${I('chevron')}</button><button class="iconbtn imp" title="Importar .ics">${I('import')}</button><button class="iconbtn x">${I('x')}</button></div><div class="body"><div class="grid7"></div><div class="agenda"><div class="sect ah"></div><div class="list"></div><form class="addform"><input class="field ti" placeholder="Nuevo evento… (ej. Dentista)" maxlength="120"><div class="row"><input class="field tm" type="time" style="width:120px"><button class="btn pri sm" type="submit" style="margin-left:auto">${I('plus')}Agregar</button></div><div class="colors"></div></form></div></div>`);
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
      if (dir) grid.animate([{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,.8,.2,1)' });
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
    const g = canvas.getContext('2d'); g.scale(dpr, dpr);
    const max = opts.max || Math.max(1, ...series.flatMap((s) => s.data));
    series.forEach((s) => {
      const n = s.data.length; if (n < 2) return;
      const pts = s.data.map((v, i) => [(i / (90 - 1)) * w + (w - ((n - 1) / (90 - 1)) * w), h - 4 - (v / max) * (h - 8)]);
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.strokeStyle = s.color; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      g.lineTo(pts[n - 1][0], h); g.lineTo(pts[0][0], h); g.closePath();
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, s.color + '55'); grd.addColorStop(1, s.color + '00');
      g.fillStyle = grd; g.fill();
    });
  }
  function SystemPanel() {
    const e = el('section', 'data', head('Rendimiento', 'En vivo · último minuto y medio') + `<div class="pbody"><div class="kpis"><div class="kpi"><div class="k">CPU</div><div class="v c tabnum"></div></div><div class="kpi"><div class="k">Memoria</div><div class="v m tabnum"></div></div></div><div class="chartbox"><div class="h"><span>CPU y memoria</span><span><b style="color:${'#3d8bff'}">●</b> CPU <b style="color:#31d07c">●</b> RAM</span></div><canvas class="chart c1"></canvas></div><div class="chartbox"><div class="h"><span>Red</span><span class="nr tabnum"></span></div><canvas class="chart c2"></canvas></div><div class="kpis"><div class="kpi"><div class="k">Disco</div><div class="v dk tabnum"></div></div><div class="kpi"><div class="k">Encendida desde hace</div><div class="v up tabnum"></div></div></div></div>`);
    wireClose(e);
    const upd = () => {
      $('.c', e).innerHTML = `${T.cpu}<small>%</small>`;
      $('.m', e).innerHTML = `${T.mem}<small>% de ${fmtBytes(T.memTotal || 0)}</small>`;
      $('.nr', e).textContent = `↓ ${fmtRate(T.rx || 0)}  ↑ ${fmtRate(T.tx || 0)}`;
      $('.dk', e).innerHTML = T.disk ? `${fmtBytes(T.disk.free)}<small> libres de ${fmtBytes(T.disk.total)}</small>` : '—';
      $('.up', e).textContent = fmtDur(T.uptime || 0);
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
      body.innerHTML = `<div class="wxhero"><span class="t tabnum">${w.temp}°</span>${I(!w.isDay && (w.icon === 'sun' || w.icon === 'partly') ? 'moon' : w.icon)}<div class="stack"><b>${esc(w.label)}</b><span class="muted">Máx ${w.hi}° · Mín ${w.lo}°</span><span class="muted">Sensación ${w.feels}° · Humedad ${w.humidity}% · Viento ${w.wind} ${w.units === 'f' ? 'mph' : 'km/h'}</span></div></div>
        <div class="hourly">${w.hourly.map((h, i) => `<div style="--i:${i}"><span class="muted">${i === 0 ? 'Ahora' : new Date(h.t).getHours() + ':00'}</span>${I(h.icon)}<b class="tabnum">${h.temp}°</b><span class="muted" style="font-size:10px">${h.pop ? h.pop + '%' : ''}</span></div>`).join('')}</div>
        <div class="daily">${w.daily.map((d, i) => { const dd = new Date(d.t + 'T12:00:00'); const l = ((d.lo - lo) / Math.max(1, hi - lo)) * 100, r = ((d.hi - lo) / Math.max(1, hi - lo)) * 100; return `<div><span>${i === 0 ? 'Hoy' : cap(dd.toLocaleDateString('es-MX', { weekday: 'short' }))}</span>${I(d.icon)}<span class="rng"><i style="left:${l}%;right:${100 - r}%"></i></span><span class="muted tabnum">${d.lo}°</span><b class="tabnum">${d.hi}°</b></div>`; }).join('')}</div>`;
    }
    draw();
    loadWeather();
    return { el: e, refresh: draw };
  }
  function MediaPanel() {
    const e = el('section', 'data', '');
    function draw() {
      const m = M;
      e.innerHTML = head('Reproduciendo', m && m.app ? appLabel(m.app) : 'Controla cualquier app de música o video') + `<div class="mediabig"><div class="cover">${I('music')}</div><div><div style="font-weight:700;font-size:15px">${esc(m && m.title ? m.title : 'Nada sonando')}</div><div class="muted">${esc(m && m.title ? [m.artist, m.album].filter(Boolean).join(' · ') : 'Reproduce algo en Spotify, YouTube o cualquier reproductor')}</div></div>${m && m.duration ? `<div class="prog"><i style="width:${Math.min(100, (m.position / m.duration) * 100)}%"></i></div>` : ''}<div class="ctl"><button class="pv">${I('prev')}</button><button class="pp">${I(m && m.playing ? 'pause' : 'play')}</button><button class="nx">${I('next')}</button></div></div>`;
      e.style.setProperty('--mh', m && m.title ? hash(m.title + m.artist) % 360 : 350);
      wireClose(e);
      $('.pv', e).onclick = () => mediaCmd('prev'); $('.nx', e).onclick = () => mediaCmd('next'); $('.pp', e).onclick = () => mediaCmd('toggle');
    }
    draw();
    return { el: e, refresh: draw };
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
    const e = el('section', 'data', head('Temporizador', 'Pomodoro y cuentas regresivas') + `<div class="timerbig"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" cx="60" cy="60" r="52" stroke-dasharray="326.7"/></svg><div class="tt tabnum"></div><div class="presets"></div><div class="presets"><button class="btn pri go"></button><button class="btn rs">${I('undo')}Reiniciar</button></div></div>`);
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
    let tab = opts.tab || 'appearance';
    const e = el('section', 'settings', head('Ajustes de SurfBar', `Versión ${P.version || ''}`) + `<div class="body"><nav class="tabs"></nav><div class="tabpane"></div></div>`);
    wireClose(e);
    const tabs = [['appearance', 'Apariencia', 'spark'], ['widgets', 'Widgets', 'widget'], ['apps', 'Apps del dock', 'icons'], ['system', 'Sistema', 'gear'], ['about', 'Acerca de', 'wave']];
    const nav = $('.tabs', e), pane = $('.tabpane', e);
    tabs.forEach(([k, l, ic]) => { const b = el('button', k === tab ? 'sel' : '', `${I(ic)}${l}`); b.onclick = () => { tab = k; $$('button', nav).forEach((x) => x.classList.toggle('sel', x === b)); draw(); }; nav.append(b); });
    const row = (t, s, ctl, id) => `<div class="srow"${id ? ` data-id="${id}"` : ''}><div class="tx"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>${ctl}</div>`;
    const sw = (k, v) => `<button class="sw2${v ? ' on' : ''}" data-k="${k}"></button>`;
    const slider = (k, min, max, step, v, fmt) => `<div class="slider"><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${((v - min) / (max - min)) * 100}%"><span class="v">${fmt(v)}</span></div>`;
    const segc = (k, opts2, v) => `<div class="segctl" data-k="${k}">${opts2.map(([val, l]) => `<button data-v="${val}" class="${String(v) === String(val) ? 'sel' : ''}">${l}</button>`).join('')}</div>`;
    const FMT = { radius: (v) => `${v}%`, dockSize: (v) => `${v}%`, magnification: (v) => `${(+v).toFixed(1)}×`, opacity: (v) => `${v}%` };

    function draw() {
      pane.innerHTML = '';
      pane.style.animation = 'none'; void pane.offsetWidth; pane.style.animation = '';
      if (tab === 'appearance') {
        pane.innerHTML =
          row('Color de acento', 'O dilo: «ponlo rosa»', `<div class="swatches">${ACCENTS.map((c) => `<button data-c="${c}" class="${c === S.accent ? 'sel' : ''}" style="background:${c};color:${c}"></button>`).join('')}<input type="color" value="${S.accent}" title="Otro color"></div>`, 'accent') +
          row('Radio de esquinas', 'De recto a píldora', slider('radius', 0, 100, 1, S.radius, FMT.radius), 'radius') +
          row('Tamaño del dock', 'Altura de la barra y sus iconos', slider('dockSize', 40, 100, 1, S.dockSize, FMT.dockSize), 'dockSize') +
          row('Magnificación', 'Cuánto crecen las apps al pasar el ratón', slider('magnification', 1, 3, 0.1, S.magnification, FMT.magnification), 'magnification') +
          row('Opacidad', 'Qué tanto se ve el fondo a través del dock', slider('opacity', 30, 100, 1, S.opacity, FMT.opacity), 'opacity') +
          row('Tema', '', segc('theme', [['dark', 'Oscuro'], ['light', 'Claro']], S.theme)) +
          row('Posición', '', segc('position', [['bottom', 'Abajo'], ['top', 'Arriba']], S.position)) +
          row('Segundos en el reloj', '', sw('showSeconds', S.showSeconds)) +
          row('Reloj de 24 horas', '', sw('clock24', S.clock24)) +
          row('Restablecer aspecto', 'Vuelve a los valores de fábrica', `<button class="btn sm rst">${I('undo')}Restablecer</button>`);
        $$('.swatches button', pane).forEach((b) => { b.onclick = () => setSettings({ accent: b.dataset.c }).then(draw); });
        $('.swatches input', pane).addEventListener('input', debounce((ev) => setSettings({ accent: ev.target.value }), 60));
        $('.rst', pane).onclick = async () => { applySettings(await api.resetSettings()); draw(); toast('Aspecto restablecido', { icon: 'undo' }); };
      } else if (tab === 'widgets') {
        const off = Object.keys(WIDGET_IMPL).filter((w) => !S.widgets.includes(w));
        pane.innerHTML = `<div class="sect">En tu dock · arrastra para ordenar</div><div class="wlist"></div><div class="sect">Galería</div><div class="gallery">${off.map((w) => `<div class="gcard"><div class="witem" style="background:none;padding:0"><div class="ico">${I(WIDGET_ICON[w])}</div></div><div class="tx"><div class="t">${esc(C.WIDGETS[w].label)}</div><div class="s muted" style="font-size:11px">${esc(C.WIDGETS[w].desc)}</div></div><button class="iconbtn add" data-w="${w}" title="Agregar">${I('plus')}</button></div>`).join('') || '<div class="empty">Ya tienes todos los widgets.</div>'}</div>`;
        const wl = $('.wlist', pane);
        S.widgets.forEach((w) => {
          if (!C.WIDGETS[w]) return;
          const it = el('div', 'witem', `<span class="handle">${I('drag')}</span><div class="ico">${I(WIDGET_ICON[w])}</div><div class="tx"><div class="t">${esc(C.WIDGETS[w].label)}</div><div class="s">${esc(C.WIDGETS[w].desc)}</div></div><button class="iconbtn rm" title="Quitar">${I('x')}</button>`);
          it.dataset.w = w;
          $('.rm', it).onclick = () => setSettings({ widgets: S.widgets.filter((x) => x !== w) }).then(draw);
          wl.append(it);
        });
        sortable(wl, '.witem', (order) => setSettings({ widgets: order }));
        $$('.add', pane).forEach((b) => { b.onclick = () => setSettings({ widgets: [...S.widgets, b.dataset.w] }).then(draw); });
      } else if (tab === 'apps') {
        pane.innerHTML = `<div class="sect">Ancladas · arrastra para ordenar</div><div class="wlist"></div><div style="display:flex;gap:8px;padding:10px 0"><button class="btn sm pk">${I('plus')}Anclar una app o archivo…</button><button class="btn sm sr">${I('search')}Buscar una app</button></div>` +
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
        $('.sr', pane).onclick = () => openPanel('search', segs.search && segs.search.el, { force: true });
      } else if (tab === 'system') {
        pane.innerHTML =
          row('Ocultar la barra de Windows', P.isWin ? 'SurfBar ocupa su lugar. Se restaura al salir.' : 'Solo en Windows', `<button class="sw2${S.hideTaskbar ? ' on' : ''}" data-k="hideTaskbar"${P.isWin ? '' : ' disabled style="opacity:.4"'}></button>`) +
          row('Abrir al iniciar sesión', '', sw('launchAtLogin', S.launchAtLogin)) +
          row('Ocultar en pantalla completa', 'Juegos y videos sin distracciones', sw('autoHideFullscreen', S.autoHideFullscreen)) +
          row('Atajo de búsqueda', `Actual: ${esc(P.hotkey || 'ninguno')}`, `<button class="btn sm hotkey">${esc(S.hotkey.replace('Control', 'Ctrl'))}</button>`) +
          row('Buscador web', '', segc('searchEngine', [['google', 'Google'], ['bing', 'Bing'], ['duckduckgo', 'DuckDuckGo']], S.searchEngine)) +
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
      } else if (tab === 'about') {
        pane.innerHTML = `<div class="about"><img class="logo" src="logo.svg" alt=""><h2>SurfBar</h2><p>Tu barra de tareas, reinventada.<br>Versión ${esc(P.version || '')} · ${esc(P.os || '')}</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn pri up">${I('undo')}Buscar actualizaciones</button><button class="btn site">${I('globe')}Sitio web</button></div><p class="ust" style="margin-top:14px"></p></div>`;
        $('.site', pane).onclick = () => api.openUrl('https://lukoffmon.github.io/LKMLPR/surfbar/');
        $('.up', pane).onclick = async () => {
          const st = $('.ust', pane); st.textContent = 'Buscando…';
          try { const r = await api.net.update(); st.innerHTML = r.newer ? `Hay una versión nueva: <b>${esc(r.latest)}</b> ` : `Tienes la versión más reciente (${esc(r.current)}).`; if (r.newer) { const b = el('button', 'btn sm pri', 'Descargar'); b.onclick = () => api.openUrl(r.url); st.append(b); } } catch { st.textContent = 'No se pudo comprobar (¿sin conexión?).'; }
        };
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
      $$('.segctl', pane).forEach((sc) => { $$('button', sc).forEach((b) => { b.onclick = () => { $$('button', sc).forEach((x) => x.classList.toggle('sel', x === b)); setSettings({ [sc.dataset.k]: b.dataset.v }); if (sc.dataset.k === 'units') { WX = null; loadWeather(true); } }; }); });
      if (opts.focus) { const r = $(`.srow[data-id="${opts.focus}"]`, pane); if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); } opts.focus = null; }
    }
    draw();
    return { el: e, onSettings: () => { if (tab === 'appearance' && !dragLock) { /* keep sliders in sync with voice commands */ $$('input[type=range]', pane).forEach((r) => { const v = S[r.dataset.k]; if (+r.value !== v) { r.value = v; r.style.setProperty('--p', `${((v - r.min) / (r.max - r.min)) * 100}%`); r.nextElementSibling.textContent = FMT[r.dataset.k](v); } }); } } };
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

  const PANELS = { search: SearchPanel, toggles: TogglesPanel, calendar: CalendarPanel, system: SystemPanel, screentime: ScreenPanel, weather: WeatherPanel, media: MediaPanel, notes: NotesPanel, timer: TimerPanel, settings: SettingsPanel, welcome: WelcomePanel };

  // ------------------------------------------------------------------ live updates
  api.onSettings((s) => applySettings(s));
  api.onTick((t) => {
    T = { ...T, ...t };
    if (t.muted !== undefined) TOG.mute = !!t.muted;
    for (const k of ['volume', 'system', 'screentime', 'network', 'disk', 'apps']) segs[k] && segs[k].update();
    if (segs.toggles && t.muted !== undefined) segs.toggles.update();
    if (current && current.tick) current.tick();
  });
  api.onMedia((m) => { M = m; segs.media && segs.media.update(); if (current && current.name === 'media') current.refresh(); });
  api.onPanel((name) => openPanel(name, segs[name] && segs[name].el, { force: true }));
  api.onPanelToggle((name) => openPanel(name, segs[name] && segs[name].el));
  api.onToast((t) => toast(t.text, { error: t.error }));
  api.onHotkey((hk) => { P.hotkey = hk; segs.search && segs.search.update(); });

  // ------------------------------------------------------------------ boot
  (async function boot() {
    const st = await api.getState();
    P = st.platform || {};
    D = st.data || D;
    if (st.tick) T = { ...T, ...st.tick };
    M = st.media || null;
    dock.classList.add('enter');
    applySettings(st.settings);
    requestAnimationFrame(() => requestAnimationFrame(() => dock.classList.remove('enter')));
    api.apps.list().then((a) => { APPS = a || []; if (current && current.refreshApps) current.refreshApps(); });
    setTimeout(() => api.apps.list(true).then((a) => { APPS = a || APPS; }), 30000);
    refreshToggles(); setInterval(refreshToggles, 15000);
    loadWeather(); setInterval(loadWeather, 15 * 60 * 1000);
    if (S.firstRun && !api.demo) setTimeout(() => openPanel('welcome', null), 900);
    api.ready();
  })();

  // expose for the website demo
  window.SurfUI = { openPanel, closePanel, runAction, setSettings, get settings() { return S; } };
})();
