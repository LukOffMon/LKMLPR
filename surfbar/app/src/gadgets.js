// Desktop gadgets: one small frameless window per gadget, placed on the desktop and remembered between starts.
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const C = require('./renderer/core.js');

const IMG = /\.(png|jpe?g|gif|webp|bmp)$/i;

const WANTS = { tick: new Set(['system', 'network', 'buddy', 'screentime']), media: new Set(['media', 'buddy']), liquid: new Set(['media', 'buddy']), song: new Set(['media']) };

function createGadgets({ BrowserWindow, screen, Menu, dialog, nativeImage, store, onChange, isWin, toBottom }) {
  const wins = new Map(); // id -> BrowserWindow
  let hiddenByFullscreen = false, paused = false;
  let hiddenOnce = false; // back from a full-screen app: gadgets return behind the open windows

  const list = () => store.data.gadgets;
  const find = (id) => list().find((g) => g.id === id);
  const save = () => { store.saveData(); if (onChange) onChange(list()); };
  const areaFor = (x, y) => screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
  const visible = () => store.settings.gadgetsShown && !hiddenByFullscreen && !paused;

  function bounds(g) {
    const size = C.gadgetSize(g.type, g.size);
    return C.placeGadget({ x: g.x, y: g.y, width: size.w, height: size.h }, areaFor(g.x + size.w / 2, g.y + size.h / 2), 0);
  }

  function open(g) {
    const b = bounds(g);
    const w = new BrowserWindow({
      ...b, show: false, frame: false, transparent: true, resizable: false, movable: true, minimizable: false, maximizable: false,
      ...(isWin ? { type: 'toolbar' } : {}), // a tool window: part of the desktop, never listed in Alt+Tab
      fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: !!g.top, backgroundColor: '#00000000', title: `SurfBar · ${C.GADGETS[g.type].label}`,
      webPreferences: { preload: path.join(__dirname, 'preload-gadget.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: g.type === 'note', backgroundThrottling: true },
    });
    w.gadgetId = g.id;
    w.setOpacity(store.settings.gadgetOpacity / 100);
    w.loadFile(path.join(__dirname, 'renderer', 'gadget.html'), { query: { id: g.id, type: g.type } });
    w.once('ready-to-show', () => { if (visible()) w.showInactive(); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    let moveTimer = null;
    w.on('moved', () => {
      clearTimeout(moveTimer);
      moveTimer = setTimeout(() => {
        const cur = find(g.id); if (!cur || w.isDestroyed()) return;
        const r = w.getBounds();
        const p = C.placeGadget(r, areaFor(r.x + r.width / 2, r.y + r.height / 2), store.settings.gadgetSnap ? 16 : 0);
        if (p.x !== r.x || p.y !== r.y) w.setBounds(p);
        cur.x = p.x; cur.y = p.y; save();
      }, 120);
    });
    w.on('closed', () => { wins.delete(g.id); });
    wins.set(g.id, w);
    return w;
  }

  function sync() {
    const ids = new Set(list().map((g) => g.id));
    for (const [id, w] of wins) if (!ids.has(id) && !w.isDestroyed()) w.destroy();
    for (const g of list()) if (!wins.has(g.id)) open(g);
    applyVisibility();
  }

  // Showing a window lifts it over the others; gadgets live on the desktop, so send them back under the apps.
  function sink(ws) {
    if (!toBottom) return;
    const hwnds = ws.filter((w) => !w.isDestroyed() && !w.isAlwaysOnTop()).map((w) => Number(w.getNativeWindowHandle().readBigUInt64LE(0)));
    if (hwnds.length) toBottom(hwnds);
  }

  function applyVisibility() {
    const v = visible(), shown = [];
    for (const w of wins.values()) {
      if (w.isDestroyed()) continue;
      w.setOpacity(store.settings.gadgetOpacity / 100);
      if (v && !w.isVisible()) { w.showInactive(); shown.push(w); }
      if (!v && w.isVisible()) w.hide();
    }
    if (hiddenOnce) sink(shown);
  }

  function add(type, opts) {
    if (!C.GADGETS[type]) throw new Error('Ese gadget no existe');
    if (!C.GADGETS[type].multi) {
      const ex = list().find((g) => g.type === type);
      if (ex) { const w = wins.get(ex.id); if (visible() && w && !w.isDestroyed()) { w.showInactive(); w.flashFrame(false); } if (opts) { ex.opts = { ...ex.opts, ...opts }; save(); send(ex.id); } return ex; }
    }
    const size = C.gadgetSize(type, 'm');
    const d = screen.getPrimaryDisplay();
    const taken = list().map((g) => { const s = C.gadgetSize(g.type, g.size); return { x: g.x, y: g.y, width: s.w, height: s.h }; });
    const pos = C.freeSpot(size, taken, d.workArea);
    const g = { id: crypto.randomUUID().slice(0, 8), type, x: pos.x, y: pos.y, size: 'm', top: false, opts: opts && typeof opts === 'object' ? opts : {} };
    list().push(g);
    save();
    if (!store.settings.gadgetsShown) store.setSettings({ gadgetsShown: true });
    open(g);
    return g;
  }

  function remove(id) {
    const i = list().findIndex((g) => g.id === id);
    if (i < 0) return false;
    list().splice(i, 1);
    save();
    const w = wins.get(id); if (w && !w.isDestroyed()) w.destroy();
    return true;
  }

  function clear() { for (const g of list().slice()) remove(g.id); }

  // Desktop themes (1.14): swap the gadgets for `records` ({ type, size, x, y, opts? }) in one step. Gadgets
  // that hold something you wrote or chose (notes, photos) stay where they are. Returns what was there, so
  // the caller can undo by handing that list back.
  const KEEP = new Set(['note', 'photo']);
  function replaceAll(records, keepOwn = true) {
    const before = list().map((g) => ({ ...g, opts: { ...g.opts } }));
    for (const g of list().slice()) if (!(keepOwn && KEEP.has(g.type))) remove(g.id);
    for (const r of Array.isArray(records) ? records.slice(0, 40) : []) {
      if (!r || !C.GADGETS[r.type]) continue;
      if (keepOwn && KEEP.has(r.type) && list().some((g) => g.id === r.id)) continue;
      const g = {
        id: typeof r.id === 'string' && /^[\w-]{1,40}$/.test(r.id) && !list().some((x) => x.id === r.id) ? r.id : crypto.randomUUID().slice(0, 8),
        type: r.type, size: ['s', 'm', 'l'].includes(r.size) ? r.size : 'm',
        x: Math.round(+r.x || 0), y: Math.round(+r.y || 0), top: !!r.top,
        opts: r.opts && typeof r.opts === 'object' && !Array.isArray(r.opts) ? r.opts : {},
      };
      list().push(g);
      open(g);
    }
    save();
    if (!store.settings.gadgetsShown) store.setSettings({ gadgetsShown: true });
    return before;
  }

  function send(id) {
    const w = wins.get(id), g = find(id);
    if (w && !w.isDestroyed() && g) w.webContents.send('gadget:record', g);
  }

  function setOpts(id, patch) {
    const g = find(id); if (!g || !patch || typeof patch !== 'object') return null;
    g.opts = { ...g.opts, ...patch };
    try { if (JSON.stringify(g.opts).length > 20000) throw new Error('too big'); } catch { return g; }
    save();
    return g;
  }

  function resize(id, size) {
    const g = find(id); if (!g) return;
    g.size = size; save();
    const w = wins.get(id);
    if (w && !w.isDestroyed()) { w.setBounds(bounds(g)); send(id); }
  }

  function setTop(id, top) {
    const g = find(id); if (!g) return;
    g.top = !!top; save();
    const w = wins.get(id); if (w && !w.isDestroyed()) w.setAlwaysOnTop(g.top);
  }

  // Right-click menu shared by every gadget; the renderer adds its own extra items (e.g. note colors).
  function menu(id, extra) {
    const g = find(id), w = wins.get(id);
    if (!g || !w) return Promise.resolve(null);
    return new Promise((resolve) => {
      const items = [];
      if (Array.isArray(extra) && extra.length) {
        for (const x of extra.slice(0, 12)) items.push(x === '-' ? { type: 'separator' } : { label: String(x.label).slice(0, 50), type: x.checked != null ? 'checkbox' : 'normal', checked: !!x.checked, click: () => resolve(x.id) });
        items.push({ type: 'separator' });
      }
      items.push({ label: 'Tamaño', submenu: [['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']].map(([k, label]) => ({ label, type: 'radio', checked: g.size === k, click: () => { resize(id, k); resolve(null); } })) });
      items.push({ label: 'Siempre visible', type: 'checkbox', checked: g.top, click: (m) => { setTop(id, m.checked); resolve(null); } });
      items.push({ label: 'Bloquear posiciones', type: 'checkbox', checked: store.settings.gadgetLock, click: (m) => { onSettings({ gadgetLock: m.checked }); resolve(null); } });
      if (C.GADGETS[g.type].multi) items.push({ label: 'Duplicar', click: () => { add(g.type, JSON.parse(JSON.stringify(g.opts))); resolve(null); } });
      items.push({ type: 'separator' });
      items.push({ label: 'Gadgets de escritorio…', click: () => resolve('settings') });
      items.push({ label: 'Ocultar todos los gadgets', click: () => { onSettings({ gadgetsShown: false }); resolve(null); } });
      items.push({ label: `Quitar «${C.GADGETS[g.type].label}»`, click: () => { remove(id); resolve(null); } });
      Menu.buildFromTemplate(items).popup({ window: w, callback: () => setTimeout(() => resolve(null), 50) });
    });
  }

  // Photo frame: pick a folder, then serve one resized image at a time.
  async function pickFolder(id) {
    const w = wins.get(id);
    const g = list().find((x) => x.id === id);
    const r = await dialog.showOpenDialog(w, { title: g && g.type === 'zone' ? 'Elige la carpeta de esta zona' : 'Elige una carpeta de fotos', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    setOpts(id, { folder: r.filePaths[0], index: 0 });
    return r.filePaths[0];
  }
  // A zone's folder: folders first, then files by name; hidden and system files left out
  function folderList(folder) {
    if (!folder) return { error: 'Elige una carpeta' };
    let ents = [];
    try { ents = fs.readdirSync(folder, { withFileTypes: true }); } catch { return { error: 'No se pudo abrir la carpeta' }; }
    const items = ents.filter((e) => !/^(desktop\.ini|thumbs\.db|~\$)/i.test(e.name) && !e.name.startsWith('.'))
      .map((e) => ({ name: e.name.replace(/\.(lnk|url)$/i, ''), path: path.join(folder, e.name), dir: e.isDirectory() }))
      .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'es', { numeric: true }) : a.dir ? -1 : 1));
    return { name: path.basename(folder) || folder, count: items.length, items: items.slice(0, 80) };
  }
  function photoAt(folder, index, width) {
    if (!folder) return null;
    let names = [];
    try { names = fs.readdirSync(folder).filter((n) => IMG.test(n)).sort(); } catch { return { error: 'No se pudo abrir la carpeta' }; }
    if (!names.length) return { error: 'La carpeta no tiene fotos' };
    const i = ((index % names.length) + names.length) % names.length;
    try {
      const img = nativeImage.createFromPath(path.join(folder, names[i]));
      if (img.isEmpty()) return { index: i, count: names.length, name: names[i], url: null };
      const sz = img.getSize();
      const out = sz.width > width ? img.resize({ width: Math.round(width), quality: 'good' }) : img;
      return { index: i, count: names.length, name: names[i], url: out.toDataURL() };
    } catch { return { index: i, count: names.length, name: names[i], url: null }; }
  }

  let onSettings = () => {};
  return {
    sync, add, remove, clear, replaceAll, setOpts, resize, setTop, menu, pickFolder, photoAt, folderList, applyVisibility, send,
    setSettingsHandler(fn) { onSettings = fn; },
    list: () => list().slice(),
    record: (id) => find(id) || null,
    // the once-a-second state goes only to the gadgets that show it
    setPaused(v) { if (paused !== v) { paused = v; applyVisibility(); } },
    tick(delta, full) {
      if (!visible()) return;
      for (const [id, w] of wins) {
        const type = find(id)?.type;
        if (w.isDestroyed() || !WANTS.tick.has(type)) continue;
        const keys = { system: ['cpu','mem','memTotal','disk','uptime'], network: ['rx','tx'], buddy: ['cpu'], screentime: ['screen'] }[type];
        const data = {};
        for (const key of keys) if (key in delta || !w.gotTick) data[key] = full[key];
        const { cpu, mem, rx, tx } = full.history;
        if (type === 'system') data.history = { cpu, mem };
        if (type === 'network') data.history = { rx, tx };
        if (Object.keys(data).length) w.webContents.send('tick', data);
        w.gotTick = true;
      }
    },
    broadcast(ch, payload) { for (const [id, w] of wins) { if (w.isDestroyed()) continue; const g = WANTS[ch] && find(id); if (g && !WANTS[ch].has(g.type)) continue; w.webContents.send(ch, payload); } },
    windowFor: (sender) => { for (const w of wins.values()) if (!w.isDestroyed() && w.webContents === sender) return w; return null; },
    setFullscreen(v) { if (v === hiddenByFullscreen) return; hiddenByFullscreen = v; if (v) for (const w of wins.values()) w.gotTick = false; hiddenOnce = !v; applyVisibility(); hiddenOnce = false; },
    count: () => list().length,
    destroyAll() { for (const w of wins.values()) if (!w.isDestroyed()) w.destroy(); wins.clear(); },
    isWin,
  };
}

module.exports = { createGadgets };
