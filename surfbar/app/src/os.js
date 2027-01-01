'use strict';
// SurfBar 3.0, main-process side: Archivos windows, the top bar, the full-screen views (launcher, overview, rest,
// welcome), window tiling, complete looks and hot corners. What it changes in other apps is undone on quit.
const path = require('path');
const fs = require('fs');
const layout = require('./layout');
const O = require('./renderer/os.js');
const { createExplorer, LABELS } = require('./explorer');
const { PARTIAL, HIDDEN } = require('./downloads');
const { createTerminals } = require('./terminal');

const BAR_H = 32; // DIP
const hwndOf = (w) => { const b = w.getNativeWindowHandle(); return Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0)); };

function createOs(d) {
  const { electron: E, store, platform, isWin } = d;
  const { BrowserWindow, screen, shell, clipboard, dialog, nativeImage, desktopCapturer, powerMonitor, app } = E;
  const S = () => store.settings, OS = () => store.settings.os;
  const page = (name) => path.join(__dirname, 'renderer', name);
  const prefs = () => ({ preload: path.join(__dirname, 'preload-shell.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false });
  const guard = (w) => { w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault()); };
  const alive = (w) => w && !w.isDestroyed();
  const toast = (text, error) => d.send('toast', { text, error: !!error });

  const x = createExplorer({
    userData: app.getPath('userData'), trash: (p) => shell.trashItem(p), execFile: require('child_process').execFile, shellChanged: (p) => platform.shellChanged(p).catch(() => {}),
    paths: Object.fromEntries(['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos'].map((k) => { try { return [k, app.getPath(k)]; } catch { return [k, '']; } })),
    emit: (ev, v) => { files.forEach((w) => alive(w) && w.webContents.send('x:' + ev, v)); if (ev === 'shelf') d.send('shelf', v); },
  });

  x.zipSweep();

  // ---------------------------------------------------------------- Archivos
  const files = new Set();
  const consoles = createTerminals(); // PowershellSurf, one per window
  function openFiles(target, select, fresh) {
    // a folder that is already on screen in a window: that window opens it as a tab
    const cur = [...files].filter(alive).pop();
    if (cur && !fresh && (target || cur.isMinimized() || !cur.isFocused())) { if (cur.isMinimized()) cur.restore(); cur.show(); cur.focus(); if (target) { const go = () => cur.webContents.send('x:goto', { path: target, select: select || '' }); if (cur.webContents.isLoading()) cur.webContents.once('did-finish-load', go); else go(); } return cur; }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const w = new BrowserWindow({
      ...layout.filesRect(area, files.size), minWidth: Math.min(620, area.width), minHeight: Math.min(420, area.height), show: false, frame: false, backgroundColor: S().theme === 'light' ? '#eef0f4' : '#0d1017', title: 'Archivos',
      icon: path.join(d.assets, 'icon.png'), webPreferences: { ...prefs(), plugins: true },
    });
    guard(w); files.add(w);
    w.on('close', (e) => {
      if (x.running() && dialog.showMessageBoxSync(w, { type: 'warning', buttons: ['Cancelar', 'Cerrar'], defaultId: 0, cancelId: 0, message: 'Hay transferencias en curso. ¿Cerrar Archivos?' }) !== 1) e.preventDefault();
    });
    w.on('closed', () => { files.delete(w); consoles.close(w); x.flush(); });
    w.webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) consoles.close(w); }); // a reloaded page starts over
    for (const ev of ['maximize', 'unmaximize']) w.on(ev, () => w.webContents.send('x:max', w.isMaximized()));
    // the side buttons of the mouse
    w.on('app-command', (_e, c) => { if (c === 'browser-backward') w.webContents.send('x:nav', -1); else if (c === 'browser-forward') w.webContents.send('x:nav', 1); });
    w.once('ready-to-show', () => { w.show(); w.focus(); });
    w.loadFile(page('files.html'), { query: { path: target || '', select: select || '' } });
    return w;
  }
  // a path from SurfBar: folders open in Archivos, unless the user prefers Windows' Explorer
  async function openPath(p) {
    try { if (isWin && OS().filesHere && fs.statSync(p).isDirectory()) { openFiles(p); return ''; } } catch { /* let Windows say what is wrong */ }
    return shell.openPath(p);
  }
  function reveal(p) { if (isWin && OS().filesHere) openFiles(path.dirname(p), p); else shell.showItemInFolder(p); return true; }
  const ownWindows = () => [...files].filter(alive).map(hwndOf);

  // ---------------------------------------------------------------- top bar
  let bar = null, barOpen = false, fullscreen = false, lastGlass = null;
  const barOn = () => isWin && OS().topbar && S().hideTaskbar && S().position !== 'top';
  const barReserve = () => (barOn() ? BAR_H : 0);
  function barBounds() { const b = d.barSpace().outer; return { ...b, height: Math.min(barOpen ? 560 : BAR_H, b.height) }; }
  // Windows makes a transparent window at least 64 px tall, so the bar's lower half was invisible and still took
  // the clicks meant for the app below. Cutting the window to its shape gives that strip back.
  // Chromium pushes its windows inside the work area whenever that area changes, and SurfBar's own reserve changes it:
  // the bar ended up one bar lower, over the tabs and title of the window under it.
  let holding = null;
  function holdBar() {
    if (!alive(bar)) return;
    const is = bar.getBounds(), want = barBounds();
    if (Math.abs(is.x - want.x) > 1 || Math.abs(is.y - want.y) > 1 || Math.abs(is.width - want.width) > 2) placeBar();
  }
  function placeBar() { const b = barBounds(); bar.setBounds(b); bar.setShape([{ x: 0, y: 0, width: b.width, height: b.height }]); }
  function applyBar() {
    if (!barOn()) { if (alive(bar)) bar.destroy(); bar = null; return; }
    if (!alive(bar)) {
      bar = new BrowserWindow({ ...barBounds(), show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000', title: 'SurfBar · barra superior', webPreferences: { ...prefs(), backgroundThrottling: false } });
      const w = bar; w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true); guard(w);
      w.on('move', () => { clearTimeout(holding); holding = setTimeout(holdBar, 30); });
      w.on('blur', () => { if (barOpen && alive(w)) w.webContents.send('x:barclose'); });
      w.once('ready-to-show', () => { if (!fullscreen) w.showInactive(); });
      w.webContents.on('did-finish-load', () => { w.webContents.send('x:glass', lastGlass); });
      w.loadFile(page('topbar.html'));
    }
    placeBar();
  }
  function setGlass(g) { lastGlass = g; if (alive(bar)) bar.webContents.send('x:glass', g); }

  // ---------------------------------------------------------------- full-screen views
  let stage = null, stageMode = '', stageReady = null;
  function stageWindow() {
    if (alive(stage)) return stage;
    const w = stage = new BrowserWindow({ width: 800, height: 600, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, backgroundColor: '#00000000', title: 'SurfBar', webPreferences: { ...prefs(), autoplayPolicy: 'no-user-gesture-required' } });
    w.setAlwaysOnTop(true, 'screen-saver'); guard(w);
    stageReady = new Promise((r) => w.webContents.once('did-finish-load', r));
    w.on('blur', () => { if (stageMode && stageMode !== 'boot') closeStage(); });
    w.on('closed', () => { if (stage === w) { stage = null; stageMode = ''; } });
    w.loadFile(page('stage.html'));
    return w;
  }
  async function openStage(mode, opts = {}) {
    if (stageMode === mode) { closeStage(); return true; } // the same shortcut closes it
    const w = stageWindow(); stageMode = mode;
    await stageReady; if (!alive(w) || stageMode !== mode) return false;
    w.setBounds((mode === 'boot' ? d.targetDisplay() : screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).bounds);
    w.webContents.send('x:stage', { mode, settings: S(), glass: lastGlass, picture: mode === 'rest' || mode === 'boot' ? picture() : null, ...opts });
    if (mode === 'boot') w.showInactive(); else { w.show(); platform.focus(hwndOf(w), false).catch(() => {}); w.focus(); }
    return true;
  }
  function closeStage() {
    if (!stageMode) return;
    stageMode = ''; if (!alive(stage)) return;
    stage.webContents.send('x:stage', { mode: '' });
    setTimeout(() => { if (alive(stage) && !stageMode) stage.hide(); }, 190);
  }
  function picture() { const p = d.wallpaperPath(); if (!p) return null; try { const i = nativeImage.createFromPath(p); return i.isEmpty() ? null : 'data:image/jpeg;base64,' + i.resize({ width: Math.min(i.getSize().width, 1920), quality: 'good' }).toJPEG(86).toString('base64'); } catch { return null; } }
  // the open windows with a picture of each (Windows gives none for a minimized one)
  async function overview() {
    const [wins, shots] = await Promise.all([platform.winList(ownWindows()), desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 560, height: 360 } }).catch(() => [])]);
    const by = new Map(shots.map((s) => [Number(s.id.split(':')[1]), s.thumbnail]));
    return wins.map((w) => { const t = by.get(w.hwnd); return { hwnd: w.hwnd, title: w.title, path: w.path, min: w.min, w: w.w, h: w.h, shot: t && !t.isEmpty() && !w.min ? 'data:image/jpeg;base64,' + t.toJPEG(80).toString('base64') : '' }; });
  }

  // 3.3: small pictures of some windows, for the previews over the dock
  let shotsAt = 0, shotsJob = null;
  async function shots(hwnds) {
    if (!shotsJob || Date.now() - shotsAt > 1500) { shotsAt = Date.now(); shotsJob = desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 400, height: 240 } }).catch(() => []); }
    const want = new Set((Array.isArray(hwnds) ? hwnds : []).map(Number)), out = {};
    for (const s of await shotsJob) { const id = Number(s.id.split(':')[1]); if (want.has(id) && !s.thumbnail.isEmpty()) out[id] = 'data:image/jpeg;base64,' + s.thumbnail.toJPEG(80).toString('base64'); }
    return out;
  }

  // ---------------------------------------------------------------- tiling
  const undoRects = [];
  const pinned = new Set();
  const tileable = (w) => !!w && w.w > 0;
  let lastActive = 0; // the last app window in front: SurfBar itself may have the focus when a command runs
  async function current() {
    const l = (await platform.winList(ownWindows())).filter(tileable), w = l.find((v) => v.active) || l.find((v) => v.hwnd === lastActive && !v.min);
    if (!w) throw new Error('No hay ninguna ventana activa que acomodar');
    return { w, all: l };
  }
  const workOf = (w) => ({ x: w.wx, y: w.wy, w: w.ww, h: w.wh });
  const keepUndo = (ws) => { undoRects.push(ws.filter((w) => !w.min).map((w) => ({ hwnd: w.hwnd, x: w.x, y: w.y, w: w.w, h: w.h, max: w.max }))); if (undoRects.length > 20) undoRects.shift(); };
  async function tile(id) {
    const { w } = await current(), r = O.tileRect(id, workOf(w), OS().gap, w.max ? null : w);
    if (!r) throw new Error('Esa posición no existe');
    keepUndo([w]); return !!(await platform.winPlace([{ hwnd: w.hwnd, ...r }]));
  }
  async function arrange(kind) {
    const { w, all } = await current(), here = all.filter((v) => !v.min && v.wx === w.wx && v.wy === w.wy);
    const order = [w, ...here.filter((v) => v !== w)].slice(0, 12), rects = O.arrange(O.ARRANGE[kind] ? kind : 'grid', order.length, workOf(w), OS().gap);
    keepUndo(order); return platform.winPlace(order.map((v, i) => ({ hwnd: v.hwnd, ...rects[i] })));
  }
  async function untile() {
    const last = undoRects.pop(); if (!last) throw new Error('No hay ningún acomodo que deshacer');
    await platform.winPlace(last); const mx = last.filter((v) => v.max).map((v) => v.hwnd); if (mx.length) await platform.winShow(mx, 3); return true;
  }
  async function only() { const { w, all } = await current(); await platform.winShow(all.filter((v) => v !== w && !v.min).map((v) => v.hwnd), 6); return true; }
  async function pin() { const { w } = await current(); const on = !w.top; await platform.winPin(w.hwnd, on); if (on) pinned.add(w.hwnd); else pinned.delete(w.hwnd); toast(on ? `«${w.title.slice(0, 40)}» se queda encima` : 'La ventana ya no está fija'); return on; }
  async function fade(pct) { const { w } = await current(); if (!(await platform.winFade([w.hwnd], pct))) throw new Error('Esa app maneja su propia transparencia'); return true; }
  async function monitor() {
    const { w } = await current(), ds = screen.getAllDisplays(); if (ds.length < 2) throw new Error('Solo hay una pantalla conectada');
    const works = ds.map((v) => { const p = screen.dipToScreenRect(null, v.workArea); return { x: p.x, y: p.y, w: p.width, h: p.height }; });
    const cx = w.x + w.w / 2, cy = w.y + w.h / 2, i = Math.max(0, works.findIndex((k) => cx >= k.x && cx < k.x + k.w && cy >= k.y && cy < k.y + k.h));
    keepUndo([w]); await platform.winPlace([{ hwnd: w.hwnd, ...O.moveToWork(w, works[i], works[(i + 1) % works.length]) }]); if (w.max) await platform.winShow([w.hwnd], 3); return true;
  }
  const scenes = () => (Array.isArray(store.data.scenes) ? store.data.scenes : (store.data.scenes = []));
  async function sceneSave(name) {
    name = String(name || '').trim().slice(0, 30); if (!name) throw new Error('Ponle un nombre a la escena');
    const wins = (await platform.winList([])).filter((w) => !w.min && w.path).map((w) => ({ path: w.path, title: w.title.slice(0, 120), x: w.x, y: w.y, w: w.w, h: w.h, max: w.max }));
    if (!wins.length) throw new Error('No hay ventanas abiertas que guardar');
    store.data.scenes = [...scenes().filter((s) => s.name.toLowerCase() !== name.toLowerCase()), { name, wins }].slice(-12); store.saveData(); return wins.length;
  }
  async function sceneApply(name) {
    const s = scenes().find((v) => v.name.toLowerCase() === String(name).toLowerCase()); if (!s) throw new Error(`No hay una escena llamada «${name}»`);
    const open = (await platform.winList([])).filter((w) => w.path), m = O.matchScene(s.wins, open);
    keepUndo(m.map((v) => v.win)); await platform.winPlace(m.map((v) => ({ hwnd: v.win.hwnd, x: v.saved.x, y: v.saved.y, w: v.saved.w, h: v.saved.h })));
    const mx = m.filter((v) => v.saved.max).map((v) => v.win.hwnd); if (mx.length) await platform.winShow(mx, 3);
    const gone = s.wins.length - m.length; toast(`Escena «${s.name}»: ${m.length} en su lugar${gone ? `, ${gone} no están abiertas` : ''}`); return m.length;
  }

  // ---------------------------------------------------------------- borders, title bars, corners, glass Explorer
  let styleSig = '', styledAny = false, faded = new Map(), styling = false;
  const wantsStyle = () => { const o = OS(); return o.borders || o.noBorder || o.titlebars || o.corners !== 'default'; };
  async function restyle(wins) {
    if (!isWin || styling || !wins) return; styling = true;
    try {
      const o = OS();
      if (wantsStyle()) {
        const sig = JSON.stringify([o.borders, o.noBorder, o.borderQuiet, o.titlebars, o.corners, S().accent, wins.map((w) => [w.hwnd, w.active])]);
        if (sig !== styleSig) { styleSig = sig; styledAny = true; await platform.winStyle(wins.map((w) => ({ hwnd: w.hwnd, ...O.windowStyle(o, S().accent, w.active) })), O.CORNER_ID[o.corners]); }
      } else if (styledAny) { styledAny = false; styleSig = ''; await platform.winStyle(wins.map((w) => ({ hwnd: w.hwnd, border: -1, caption: -1, text: -1 })), 0); }
      const level = (w) => Math.min(w.active ? 100 : o.backGlass, /\\explorer\.exe$/i.test(w.path || '') ? o.exGlass : 100), next = new Map(), change = {};
      for (const w of wins) { const p = level(w); if (p < 100) next.set(w.hwnd, p); if (p !== (faded.get(w.hwnd) || 100)) (change[p] = change[p] || []).push(w.hwnd); }
      for (const p of Object.keys(change)) await platform.winFade(change[p], +p);
      faded = next;
    } catch (e) { styleSig = ''; console.warn('window style', e.message); } finally { styling = false; }
  }

  // ---------------------------------------------------------------- looks
  function applyLook(id) {
    const p = O.lookPatch(id, S()); if (!p) throw new Error('Ese sistema no existe');
    if (!store.data.lookBefore) { store.data.lookBefore = O.lookSnapshot(S()); store.saveData(); } // only the user's own look is kept, not the previous system
    d.updateSettings(p); return true;
  }
  function undoLook() {
    const b = store.data.lookBefore; if (!b) throw new Error('Ya tienes tu propio aspecto');
    store.data.lookBefore = null; store.saveData(); d.updateSettings(O.lookRestore(b, S())); return true;
  }

  // ---------------------------------------------------------------- hot corners and rest
  let inCorner = '', armed = true, cornerTimer = null, restTimer = null;
  const doAction = (a) => { if (a === 'files') openFiles(); else if (a === 'desktop') platform.key('showDesktop').catch(() => {}); else if (a === 'lock') d.lock(); else if (a) openStage(a).catch((e) => console.error('stage', e.message)); };
  function cornerAt(p, b) { const l = p.x <= b.x + 1, r = p.x >= b.x + b.width - 2, t = p.y <= b.y + 1, m = p.y >= b.y + b.height - 2; return t && l ? 'tl' : t && r ? 'tr' : m && l ? 'bl' : m && r ? 'br' : ''; }
  function watchCorners() {
    clearInterval(cornerTimer); cornerTimer = null;
    if (!isWin || !Object.values(OS().corner).some(Boolean)) return;
    cornerTimer = setInterval(() => {
      const p = screen.getCursorScreenPoint(), c = cornerAt(p, screen.getDisplayNearestPoint(p).bounds);
      if (!c) { armed = true; inCorner = ''; return; }
      if (c !== inCorner) { inCorner = c; return; } // has to stay a moment
      if (armed && !fullscreen) { armed = false; doAction(OS().corner[c]); }
    }, 150);
  }
  function watchRest() {
    clearInterval(restTimer); restTimer = null;
    if (!isWin || !OS().rest) return;
    restTimer = setInterval(() => { let idle = 0; try { idle = powerMonitor.getSystemIdleTime(); } catch { return; } if (idle >= OS().rest * 60 && !fullscreen && !stageMode && !d.isAwake() && !d.isLocked()) openStage('rest').catch(() => {}); }, 10000);
  }

  // ---------------------------------------------------------------- shortcuts
  // AltGr is Ctrl+Alt on Spanish keyboards: only arrows, and letters that type nothing with it
  const KEYS = [['Control+Alt+Left', () => tile('left')], ['Control+Alt+Right', () => tile('right')], ['Control+Alt+Up', () => tile('full')], ['Control+Alt+Down', () => tile('center')], ['Control+Alt+Backspace', () => untile()], ['Control+Alt+T', () => pin()]];
  const VIEWS = [['Control+Alt+F', () => openFiles()], ['Control+Alt+A', () => openStage('launcher')], ['Control+Alt+O', () => openStage('overview')]];
  const shortcuts = () => (OS().tileKeys ? [...KEYS, ...VIEWS] : VIEWS).map(([k, fn]) => [k, () => Promise.resolve().then(fn).catch((e) => toast(e.message, true))]);

  const strs = (l) => (Array.isArray(l) ? l.filter((p) => typeof p === 'string' && path.isAbsolute(p)) : []);
  const ops = {
    files: (p) => { openFiles(typeof p === 'string' ? p : ''); return true; }, launcher: () => openStage('launcher'), overview: () => openStage('overview'), rest: () => openStage('rest'), boot: () => openStage('boot'),
    look: applyLook, lookUndo: undoLook, set: (p) => { d.updateSettings({ os: { ...OS(), ...p } }); return true; },
    tile, arrange, untile, only, pin, fade, monitor, sceneSave, sceneApply, sceneDelete: (n) => { store.data.scenes = scenes().filter((s) => s.name !== n); store.saveData(); return true; },
    shots,
    shelf: (op, l) => x.shelf(['add', 'remove', 'clear'].includes(op) ? op : '', strs(l)),
    // what arrived last in Descargas or the desktop, for the panel in the dock
    folder: async (key) => {
      const dir = app.getPath(key === 'desktop' ? 'desktop' : 'downloads'), r = await x.list(dir);
      return { dir, total: r.items.length, items: r.items.filter((i) => !i.hidden && !HIDDEN.test(i.name) && !PARTIAL.test(i.name)).sort((a, b) => b.mtime - a.mtime).slice(0, 40) };
    },
    state: () => ({ scenes: scenes().map((s) => ({ name: s.name, n: s.wins.length })), canUndoLook: !!store.data.lookBefore, displays: screen.getAllDisplays().length }),
    exTweaks: () => platform.explorerTweaks(), exTweak: (id, v) => platform.setExplorerTweak(id, v),
  };

  function ipc(h, ipcMain) {
    h('os:do', (op, ...a) => { if (!Object.prototype.hasOwnProperty.call(ops, op)) throw new Error('acción desconocida'); return ops[op](...a); });
    h('x:do', (op, arg) => { if (!['files', 'launcher', 'overview', 'rest', 'tile', 'arrange', 'untile', 'only', 'pin'].includes(op)) throw new Error('acción desconocida'); return ops[op](arg); });
    const one = (p) => { if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error('Esa ruta no es válida'); return p; };
    h('x:init', () => ({ settings: S(), places: x.places(), state: { ...x.state, views: undefined }, labels: LABELS, isWin }));
    h('x:drives', () => platform.drives());
    h('x:list', (p, lazy) => x.list(one(p), !!lazy));
    h('x:folders', (p) => x.folders(one(p)));
    h('x:complete', (p) => x.complete(String(p)));
    h('x:address', (p) => x.address(String(p)));
    h('x:reorder', (p, n) => x.reorder(one(p), n | 0));
    h('x:destination', (p) => x.destination(one(p)));
    h('x:savedSearch', (p, q, remove) => x.savedSearch(one(p), String(q).slice(0, 512), !!remove));
    h('x:stamp', async (p) => { try { return (await fs.promises.stat(one(p))).mtimeMs; } catch { return 0; } }); // changes when something is added, removed or renamed
    h('x:many', (l) => x.many(strs(l)));
    const fixed = async () => (await platform.drives()).filter((v) => v.type === 'Fixed').map((v) => v.path);
    h('x:bin', async () => x.bin(await fixed()));
    h('x:restore', (l) => x.restore(strs(l)));
    h('x:web', (url, o) => d.openWeb(url ? String(url) : '', o || {}));
    h('x:webFile', async (p) => (await d.browser.openFile(one(p))) || shell.openPath(p).then((e) => { if (e) throw new Error('Windows no pudo abrirlo: ' + e); return true; }));
    h('x:origin', (p) => x.origin(one(p)));
    h('x:link', (dir, url, title) => x.link(one(dir), String(url), String(title || '')));
    h('x:find', (q) => d.findFiles(String(q).slice(0, 120), 10));
    h('x:recent', () => x.many(x.state.recent));
    h('x:labeled', (c) => x.labeled(c));
    h('x:search', (p, q, limit, id) => x.search(one(p), String(q).slice(0, 512), Math.min(10000, limit || 400), id));
    h('x:size', (p) => x.folderSize(one(p)));
    h('x:map', (p) => x.spaceMap(one(p)));
    h('x:dups', (p) => x.duplicates(one(p)));
    h('x:stop', (k) => { x.stop(String(k)); return true; });
    h('x:text', (p) => x.textPreview(one(p)));
    h('x:create', (p, n, dir, text) => x.create(one(p), String(n), !!dir, String(text || '')));
    h('x:gather', (l, n) => { const ps = strs(l); if (!ps.length) throw new Error('No elegiste nada'); return x.gather(ps, String(n)); });
    h('x:sortPlan', (p) => x.sortPlan(one(p))); h('x:sort', async (p) => x.sortInto(one(p), await x.sortPlan(p)));
    h('x:hash', (p) => x.hashFile(one(p)).catch(() => { throw new Error('No se pudo leer: puede estar en uso'); }));
    h('x:shortcut', (p, dir) => x.create(one(dir), path.basename(one(p)).slice(0, 200) + ' - Acceso directo.lnk', false, (to) => { if (!shell.writeShortcutLink(to, 'create', { target: p })) throw new Error('Windows no lo permitió'); }));
    // a screenshot or a text you copied becomes a file here
    h('x:pasteNew', async (dir) => {
      const when = new Date().toLocaleString('sv-SE').replace(/:/g, '.'), i = clipboard.readImage(); if (!i.isEmpty()) return x.create(one(dir), `Imagen ${when}.png`, false, i.toPNG());
      const t = clipboard.readText(); if (/^https?:\/\/\S+$/i.test(t.trim())) return x.link(one(dir), t.trim(), ''); // a copied address: a shortcut to it
      return t ? x.create(one(dir), `Texto ${when}.txt`, false, t) : null;
    });
    h('x:clipText', () => clipboard.readText());
    h('x:rename', (p, n) => x.rename(one(p), String(n)));
    h('x:renameMany', (l, o) => x.renameMany(strs(l), o || {}));
    h('x:conflicts', (l, dir) => x.conflicts(strs(l), one(dir)));
    h('x:transfer', (l, dir, move, opts) => x.transfer(strs(l), one(dir), !!move, { choices: opts?.choices || [] }));
    h('x:pause', (id, pause) => x.pause(id, pause));
    h('x:cancel', (id) => x.cancel(id));
    h('x:trash', (l) => x.trash(strs(l)));
    h('x:undo', () => x.undoLast());
    h('x:redoLast', () => x.redoLast());
    h('x:zip', (l, n) => x.zip(strs(l), n)); h('x:unzip', (p, dest) => x.unzip(one(p), dest && one(dest)));
    h('x:zipList', (p, sub) => x.zipList(one(p), sub));
    h('x:zipOut', (p, rels) => x.zipOut(one(p), rels));
    h('x:properties', async (l) => ({ ...await x.properties(strs(l)), ...await platform.fileDetails(strs(l)).catch(() => ({})) }));
    h('x:target', (p) => shell.readShortcutLink(one(p)).target);
    h('x:canPrint', (p) => platform.fileVerb(one(p), 'canPrint'));
    h('x:label', (l, c) => x.label(strs(l), c));
    h('x:favorite', (p, on) => x.favorite(one(p), !!on));
    h('x:shelf', (op, l) => x.shelf(op, strs(l)));
    h('x:view', (p, v, all) => x.setView(String(p), v || {}, !!all));
    h('x:prefs', (p) => x.setPrefs(p || {}));
    h('x:tabs', (t) => x.setTabs(strs(t)));
    h('x:open', async (p) => { x.touchRecent(one(p)); if (/\.url$/i.test(p)) { const u = await x.linkTarget(p); if (u) return d.openWeb(u); } const e = await shell.openPath(p); if (e) throw new Error('Windows no pudo abrirlo: ' + e); return true; });
    h('x:thumb', async (p, size, icon) => { const b = await platform.icon(one(p), Math.min(512, Math.max(32, size | 0)), icon ? 0x4 : 0); return b ? 'data:image/png;base64,' + b : null; });
    h('x:clip', () => platform.clipFiles());
    h('x:setClip', (l, cut) => platform.setClipFiles(strs(l), !!cut));
    h('x:copyText', (t) => { clipboard.writeText(String(t)); return true; });
    h('x:props', (p) => platform.fileProps(one(p)));
    h('x:windows', (p) => { shell.showItemInFolder(one(p)); return true; });
    h('x:with', (p) => { require('child_process').spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', one(p)], { detached: true, stdio: 'ignore' }).unref(); return true; });
    h('x:terminal', (p) => { const dir = one(p); if (!fs.statSync(dir).isDirectory()) throw new Error('No es una carpeta'); const cp = require('child_process'); const c = cp.spawn('wt.exe', ['-d', dir], { detached: true, stdio: 'ignore' }); c.on('error', () => cp.spawn('cmd.exe', ['/c', 'start', 'powershell.exe'], { cwd: dir, detached: true, stdio: 'ignore', windowsHide: true }).unref()); c.unref(); return true; });
    // pictures are decoded in the window (it knows WebP, BMP and which side is up in a phone photo); here they are only read and saved
    h('x:bytes', async (p) => { if ((await fs.promises.stat(one(p))).size > 2e8) throw new Error('Esa imagen es demasiado grande'); return fs.promises.readFile(p); });
    h('x:wallpaper', (jpg) => { d.updateSettings({ wallpaper: { ...S().wallpaper, enabled: true, style: 'gallery', pic: d.gallery().addMine(jpg) } }); return true; });
    // a smaller or converted copy, next to the original, which is never touched
    h('x:image', (p, o, bytes) => x.saveCopy(one(p), (o.width ? ` ${o.width | 0}px` : '') + (o.format === 'png' ? '.png' : '.jpg'), Buffer.from(bytes)));
    h('x:paint', (l, c, png) => { const ps = strs(l); return (async () => { for (const p of ps) await x.paint(p, c, png); return ps.length; })(); });
    h('x:apps', () => d.listApps());
    h('x:overview', () => overview());
    h('x:close', () => { closeStage(); return true; });
    h('x:minwin', (hwnd) => platform.winShow([hwnd], 6)); h('x:maxwin', async (hwnd) => { const w = (await platform.winList(ownWindows())).find((v) => v.hwnd === hwnd); return w ? platform.winShow([hwnd], w.max ? 9 : 3) : false; });
    h('x:baropen', (on) => { barOpen = !!on; if (alive(bar)) { placeBar(); if (on) bar.focus(); } return true; });
    h('x:panel', (name, opts) => { d.openPanel(String(name), opts); return true; });
    h('x:brightness', (v) => (v == null ? platform.brightness() : platform.setBrightness(Math.max(0, Math.min(100, Math.round(v))))));
    h('x:battery', () => { try { return { on: powerMonitor.isOnBatteryPower() }; } catch { return null; } });
    ipcMain.handle('x:win', (e, op, target) => { const w = BrowserWindow.fromWebContents(e.sender); if (!w || !files.has(w)) return false; if (op === 'min') w.minimize(); else if (op === 'max') { if (w.isMaximized()) w.unmaximize(); else w.maximize(); } else if (op === 'close') w.close(); else if (op === 'new') openFiles(typeof target === 'string' ? target : '', '', true); else if (op === 'full') w.setFullScreen(!w.isFullScreen()); return true; });
    // only an Archivos window has a console, and only its own
    const mine = (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (!w || !files.has(w) || e.senderFrame !== e.sender.mainFrame) throw new Error('acción desconocida'); return w; };
    ipcMain.handle('x:permanent', (e, l, bin, confirmed) => { mine(e); return x.permanent(strs(l), !!bin, confirmed); });
    ipcMain.handle('x:attributes', (e, l, change) => { mine(e); return x.attributes(strs(l), change); });
    ipcMain.handle('x:rotate', (e, p, bytes, stamp) => { mine(e); return x.rotate(one(p), Buffer.from(bytes), stamp); });
    ipcMain.handle('x:verb', (e, p, verb) => { mine(e); return platform.fileVerb(one(p), String(verb)); });
    // the full Windows menu, at the mouse; returns the action that was chosen so Archivos can do its own ones
    ipcMain.handle('x:shellMenu', async (e, l, background, extended) => {
      const w = mine(e), ps = strs(l), p = screen.dipToScreenPoint(screen.getCursorScreenPoint());
      if (!ps.length || (!background && ps.some((f) => path.dirname(f) !== path.dirname(ps[0])))) throw new Error('Elige archivos de una sola carpeta');
      const verb = await platform.shellMenu(ps, { background: !!background, extended: !!extended, x: p.x, y: p.y });
      if (!verb && alive(w)) w.focus();
      return verb;
    });
    ipcMain.handle('x:volume', (e, p, label) => { mine(e); return platform.fileVolume(one(p), String(label)); });
    ipcMain.handle('x:eject', (e, p) => { mine(e); return platform.usbEject(one(p).slice(0, 2)); });
    ipcMain.handle('x:termOpen', (e, dir, cols, rows) => { const w = mine(e); return consoles.open(w, typeof dir === 'string' && path.isAbsolute(dir) ? dir : app.getPath('home'), cols, rows, (ev, v) => { if (alive(w)) w.webContents.send(ev === 'data' ? 'x:termData' : 'x:termExit', v); }); });
    ipcMain.handle('x:termWrite', (e, s) => consoles.write(mine(e), s)); ipcMain.handle('x:termSize', (e, c, r) => { consoles.resize(mine(e), c, r); }); ipcMain.handle('x:termSeen', (e, n) => { consoles.seen(mine(e), n); }); ipcMain.handle('x:termClose', (e) => { consoles.close(mine(e)); });
    const dragOut = async (e, l) => {
      const ps = strs(l).filter((p) => fs.existsSync(p)); if (!ps.length) return;
      let icon = nativeImage.createFromPath(path.join(d.assets, 'icon.png')).resize({ width: 40 });
      try { const i = await app.getFileIcon(ps[0], { size: 'large' }); if (!i.isEmpty()) icon = i; } catch { /* SurfBar's own */ }
      try { e.sender.startDrag({ file: ps[0], files: ps, icon }); } catch (err) { console.warn('drag', err.message); }
    };
    ipcMain.on('x:drag', dragOut); ipcMain.handle('x:dragOut', dragOut); // the second one answers when you let go
    void dialog;
  }

  // ---------------------------------------------------------------- called by main
  return {
    barBounds: () => (alive(bar) ? bar.getBounds() : null), ipc, openFiles, openPath, reveal, openStage, closeStage, setGlass, barReserve, ownWindows, shortcuts, ops, explorer: x,
    broadcast(ch, v) { for (const w of [bar, stage, ...files]) if (alive(w)) w.webContents.send(ch, v); },
    onTick(t) {
      fullscreen = !!t.fullscreen; const a = (t.windows || []).find((w) => w.active); if (a) lastActive = a.hwnd;
      if (alive(bar)) { const space = d.barSpace(), hide = fullscreen || (space.floatTop && !barOpen && !layout.nearEdge(screen.getCursorScreenPoint(), space.outer, 'top', bar.isVisible() ? BAR_H : 2)); if (hide && bar.isVisible()) bar.hide(); else if (!hide && !bar.isVisible()) bar.showInactive(); holdBar(); }
      restyle(t.windows || []);
    },
    settingsChanged(patch) { if ('os' in patch || 'hideTaskbar' in patch || 'position' in patch || 'displayId' in patch) { applyBar(); } if ('os' in patch) { watchCorners(); watchRest(); } },
    layout() {
      applyBar();
      if (alive(stage) && stageMode) stage.setBounds((stageMode === 'boot' ? d.targetDisplay() : screen.getDisplayMatching(stage.getBounds())).bounds);
      for (const w of files) {
        if (!alive(w) || w.isMinimized()) continue;
        const b = w.getBounds(), area = screen.getDisplayMatching(b).workArea;
        w.setMinimumSize(Math.min(620, area.width), Math.min(420, area.height));
        const fit = layout.inside(b, area);
        if (!w.isFullScreen() && !w.isMaximized() && Object.keys(fit).some(k => fit[k] !== b[k])) w.setBounds(fit);
      }
    },
    start() { applyBar(); watchCorners(); watchRest(); },
    async stop() { clearInterval(cornerTimer); clearInterval(restTimer); consoles.closeAll(); x.flush(); if (isWin && (styledAny || faded.size || pinned.size)) await platform.winRestore(); },
    cornerAt, get stageMode() { return stageMode; },
  };
}
module.exports = { createOs, BAR_H };
