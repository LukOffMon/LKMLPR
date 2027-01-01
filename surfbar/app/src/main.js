'use strict';
const electron = require('electron');
const { systemPreferences, app, BrowserWindow, ipcMain, screen, globalShortcut, Tray, Menu, nativeImage, shell, powerMonitor, powerSaveBlocker, Notification, dialog, clipboard, net, session } = electron;
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { createStore, turboController, cleanWork, cleanAlarms, DEFAULTS } = require('./store');
const layout = require('./layout');
const C = require('./renderer/core.js');
const X = require('./renderer/extras.js');
const O = require('./renderer/os.js');
const { createBackups } = require('./backups');
const { createPlatform, isWin } = require('./platform');
const { FileIndex } = require('./files');
const cleaner = require('./cleaner');
const organizer = require('./organizer');
const { createWeb } = require('./web');
const updater = require('./update');
const { createGadgets } = require('./gadgets');
const { createLiquid, SITE: LIQUID_SITE } = require('./liquid');
const { createSong } = require('./song');
const { createIsland } = require('./island');
const { createLiquidPlayer } = require('./liquid-player');
const { createLiquidAccount, PARTITION: LIQUID_PARTITION } = require('./liquid-account');
const { createClaudeUsage } = require('./claude-usage');
const claudeUsage = createClaudeUsage();
const { createBrowser } = require('./browser');
const { createOs, BAR_H } = require('./os');
const { watchDownloads } = require('./downloads');
let updating = false;

const REPO = 'LukOffMon/LKMLPR';
const ASSETS = path.join(__dirname, 'assets');
const argv = process.argv.slice(1);
const selfTestOut = (argv.find((a) => a.startsWith('--self-test=')) || '').split('=').slice(1).join('=');
const restoreOnly = argv.includes('--restore-taskbar');
let justUpdated = argv.includes('--updated');
let prevVersion = ''; // the version that ran before this one (for the "what's new" notice)

app.setAppUserModelId('com.lkmr.surfbar');
if (!isWin) app.commandLine.appendSwitch('enable-transparent-visuals');

let browser = null, osx = null; // osx: Archivos, top bar, full-screen views, tiling (os.js)
let store, backups, platform, win, tray, files, web, gadgets, liquid, player, account, liquidWin = null;
let quitting = false;
let awakeId = null;
let lastTick = null, lastMedia = null;
let cpuPrev = os.cpus();
const history = { cpu: [], mem: [], rx: [], tx: [] };
let netPrev = null;
let taskbarApplied = false;
let hotkeyRegistered = '';
let screenLocked = false;
let iconDir;
let space = null, spaceDisplay = null, peekUntil = 0, workCheckedAt = 0;
const clipHistory = [];
let lastClip = '';

let song = null, island = null; // up here: send() can run before the rest of the file

// ---------------------------------------------------------------- helpers
const BROADCAST = new Set(['tick', 'settings', 'media', 'liquid', 'song']);
const cleanErr = (e) => String((e && e.message) || e || '').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const send = (ch, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(ch, payload);
  if (gadgets && BROADCAST.has(ch)) gadgets.broadcast(ch, payload);
  if (osx && BROADCAST.has(ch)) osx.broadcast(ch, payload);
  if (island) island.send(ch, payload);
};
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const { barMetrics } = layout;
function barSpace() {
  const d = targetDisplay();
  return layout.spaces(d, d.id === spaceDisplay ? space : null, store.settings.position, osx?.barReserve() || 0);
}

function relayout() {
  layoutWindow(); osx?.layout(); island?.sync();
}

function targetDisplay() {
  const id = store && store.settings.displayId;
  return layout.target(id, screen.getAllDisplays(), screen.getPrimaryDisplay());
}

function layoutWindow() {
  if (!win || win.isDestroyed()) return;
  const s = store.settings;
  const d = targetDisplay();
  const area = isWin ? barSpace().dock : d.workArea;
  const want = layout.windowRect(s.position, area);
  const cur = win.getBounds();
  const outside = cur.x < area.x || cur.y < area.y || cur.x + cur.width > area.x + area.width || cur.y + cur.height > area.y + area.height;
  if (outside || Object.keys(want).some(k => Math.abs(cur[k] - want[k]) > 1)) win.setBounds(want);
}

// ---------------------------------------------------------------- Windows taskbar
let taskbarGap = false, gapAnnounced = false, dockReady = false;
function reportTaskbarGap(gap) {
  taskbarGap = gap;
  if (!dockReady) return;
  send('toast', { taskbarGap, announce: gap && !gapAnnounced });
  if (gap) gapAnnounced = true;
}
async function applyTaskbar() {
  if (!isWin || quitting) return;
  const s = store.settings;
  try {
    if (!s.hideTaskbar && store.data.taskbar) {
      await restoreTaskbar();
      if (quitting || store.settings.hideTaskbar || store.data.taskbar) return;
    }
    if (s.hideTaskbar || !s.autoHideDock) {
      if (s.hideTaskbar && !store.data.taskbar) {
        if (space) await platform.releaseBars();
        const st = await platform.taskbarGet();
        if (quitting || !store.settings.hideTaskbar || store.data.taskbar) return;
        store.data.taskbar = { state: st.state, work: st.work, primary: st.primary };
        store.saveData(true);
      }
      const d = targetDisplay();
      const b = d.bounds;
      const center = screen.dipToScreenPoint({ x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) });
      const work = { ...center, edges: layout.reservations(store.settings, d.scaleFactor, osx?.barReserve() || 0) };
      space = s.hideTaskbar ? await platform.taskbarHide(work, store.data.taskbar) : await platform.reserveBars(work);
      spaceDisplay = d.id;
      workCheckedAt = 0;
      taskbarApplied = s.hideTaskbar;
    } else if (space) {
      await platform.releaseBars();
      space = null;
    }
  } catch (e) { console.error('taskbar', e.message); }
  applyWinKey();
  relayout();
  if (!selfTestOut && !quitting) {
    const state = s.hideTaskbar ? await platform.taskbarGet().catch(() => null) : null;
    if (s.hideTaskbar === store.settings.hideTaskbar && (!s.hideTaskbar || state))
      reportTaskbarGap(O.taskbarRefused(s.hideTaskbar, state, selfTestOut));
  }
}

// Only real display changes (resolution, scaling, rotation) re-apply the taskbar setup. A pure work-area change is
// what SurfBar itself causes; reacting to it made a feedback loop that flooded Windows and made everything stutter.
let displayTimer = null, displayChanged = false;
function onDisplayChange(_e, _d, changed) {
  displayChanged = layout.refreshNeeded(displayChanged, changed);
  clearTimeout(displayTimer);
  displayTimer = setTimeout(() => {
    const real = displayChanged;
    displayChanged = false;
    if (real) { space = null; applyTaskbar(); }
    relayout();
  }, 600);
}
function watchDisplays() { screen.on('display-metrics-changed', onDisplayChange); }

// Re-reserving the work area notifies every window, so wait until the user stops dragging a slider.
let taskbarTimer = null;
function applyTaskbarSoon() { clearTimeout(taskbarTimer); taskbarTimer = setTimeout(applyTaskbar, 700); }

// The Windows key opens SurfBar's search only while SurfBar replaces the Windows taskbar.
// infinite desktop: on unless turned off; the offset is remembered so quitting can put windows back
let canvasMoved = false;
async function applyCanvas() {
  if (!isWin) return;
  try { await platform.canvas(store.settings.desktopCanvas !== false, process.pid); } catch (e) { console.error('canvas', e.message); }
}
async function applyWinKey() {
  if (!isWin) return;
  const s = store.settings;
  try { await platform.winKey(s.winKey && s.hideTaskbar, s.winNumbers !== false, s.os.winE ? 0x45 : 0); } catch (e) { console.error('winkey', e.message); }
}

// ---------------------------------------------------------------- notification area (tray icons of other apps)
// SurfBar hosts the icons only while its tray widget is in the dock; otherwise the Windows tray is left alone.
let trayOn = false, trayIcons = [], trayTimer = null;
const trayWanted = () => isWin && store.settings.trayHost !== false && store.settings.widgets.includes('tray');
async function applyTrayHost() {
  if (!isWin || !platform) return;
  const want = trayWanted();
  try {
    if (want) {
      const ok = await platform.trayStart();
      trayOn = !!ok;
      if (!ok) console.warn('tray host: window not created');
      refreshTray();
    } else if (trayOn) {
      trayOn = false; trayIcons = [];
      await platform.trayStop();
      send('tray', []);
    }
  } catch (e) { console.error('tray host', e.message); }
}
function refreshTray() {
  clearTimeout(trayTimer);
  trayTimer = setTimeout(async () => {
    if (!trayOn) return;
    try { trayIcons = (await platform.trayList()).map((i) => ({ key: i.key, tip: String(i.tip || ''), png: i.png ? 'data:image/png;base64,' + i.png : null, path: i.path || '', changed: i.changed })); }
    catch (e) { console.error('tray list', e.message); }
    send('tray', trayIcons);
  }, 120);
}

async function restoreTaskbar() {
  if (!isWin) return;
  const saved = store.data.taskbar;
  if (!saved) { await platform.releaseBars(); space = null; return; }
  // When Windows is closing it may stop our helper first. The original state is then kept, so the next start does
  // not take the hidden bar for the original one.
  try { await platform.taskbarRestore(saved.state ?? 2, saved.work, saved.primary); } catch (e) { console.error('restore taskbar', e.message); return; }
  store.data.taskbar = null; store.saveData(true);
  taskbarApplied = false;
  space = null;
}

// ---------------------------------------------------------------- window
function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 700, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false,
    alwaysOnTop: true, backgroundColor: '#00000000', title: 'SurfBar', icon: path.join(ASSETS, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.setIgnoreMouseEvents(true); // never { forward: true }: see pollMouse
  layoutWindow();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { win.showInactive(); });
  win.on('blur', () => send('win:blur'));
  let held; win.on('move', () => { clearTimeout(held); held = setTimeout(() => { if (win && !win.isDestroyed()) layoutWindow(); }, 30); }); // see holdBar in os.js
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) openWeb(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', () => { if (!quitting) setTimeout(() => win && !win.isDestroyed() && win.reload(), 800); });
}

// While SurfBar lets clicks through it still has to know when the pointer reaches the dock. Electron's
// { forward: true } does that with a mouse hook for ALL of Windows that runs on this thread: whenever this
// process was busy, every mouse movement on the PC waited up to 300 ms for it. Asking where the pointer is
// costs almost nothing and can never hold the mouse back.
let mouseThrough = true, mouseAt = '', areas = [], mouseTimer, lastX, lastY, bounds;
function nextMouse(delay) { clearTimeout(mouseTimer); mouseTimer = setTimeout(pollMouse, delay); }
function pollMouse() {
  if (!mouseThrough || screenLocked || suspended || !win || win.isDestroyed() || !win.isVisible()) return;
  const p = screen.getCursorScreenPoint(), b = bounds || (bounds = win.getBounds());
  const x = p.x - b.x, y = p.y - b.y, moved = x !== lastX || y !== lastY;
  lastX = x; lastY = y;
  const { hit, delay } = C.mousePoll(x, y, areas, moved);
  nextMouse(delay);
  const at = (hit || !areas.length) && x >= 0 && y >= 0 && x < b.width && y < b.height ? x + ',' + y : '';
  if (at === mouseAt) return;
  mouseAt = at; win.webContents.send('mouse:at', at ? { x, y } : null);
}

// ---------------------------------------------------------------- tray
function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('SurfBar');
  const rebuild = () => tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Buscar…', accelerator: store.settings.hotkey, click: () => openPanel('search') },
    { label: 'Archivos', accelerator: 'Control+Alt+F', click: () => osx.openFiles() },
    { label: 'Lanzador', accelerator: 'Control+Alt+A', click: () => osx.openStage('launcher') },
    { label: 'Ajustes de SurfBar', click: () => openPanel('settings') },
    { type: 'separator' },
    { label: 'Ocultar la barra de Windows', type: 'checkbox', checked: store.settings.hideTaskbar, enabled: isWin, click: (m) => updateSettings({ hideTaskbar: m.checked }) },
    { label: 'Mostrar / ocultar SurfBar', click: () => { if (win.isVisible()) win.hide(); else win.showInactive(); } },
    { label: 'Gadgets de escritorio', type: 'checkbox', checked: store.settings.gadgetsShown, accelerator: 'Control+Alt+G', click: (m) => updateSettings({ gadgetsShown: m.checked }) },
    { label: 'Agregar un gadget…', click: () => openPanel('settings', { tab: 'gadgets' }) },
    { label: 'Reiniciar SurfBar', click: () => { app.relaunch(); app.quit(); } },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() },
  ]));
  rebuild();
  tray.on('click', () => openPanel('search'));
  return rebuild;
}
let rebuildTray = () => {};

function openPanel(name, opts) {
  if (!win) return;
  if (!win.isVisible()) win.showInactive();
  win.focus();
  send('panel:open', opts ? { name, opts } : name);
}

// ---------------------------------------------------------------- settings
const windowsAccent = () => { try { const c = systemPreferences.getAccentColor(); return /^[0-9a-f]{6}/i.test(c) ? '#' + c.slice(0, 6).toLowerCase() : null; } catch { return null; } };
function updateSettings(patch, opts = {}) {
  const before = store.settings;
  if (!opts.automatic && !opts.restore) {
    patch = O.appearancePatch(before, patch);
    if (patch.accentFromWindows) {
      const accent = windowsAccent();
      if (accent) patch.accent = accent;
      else send('toast', { text: 'Windows no informa un color de acento', error: true });
    }
    if (patch.dailyAccent || patch.dayTheme) Object.assign(patch, X.timely({ ...before, ...patch }, new Date()));
    if (patch.wallColors) setTimeout(() => applyWallColors(true, true), 0);
  }
  // the top bar lives in the room SurfBar reserves, so it goes with replacing the Windows taskbar
  if (patch.os && patch.os.topbar && !before.os.topbar && patch.hideTaskbar !== true && !before.hideTaskbar) patch = { ...patch, hideTaskbar: true };
  if (patch.hideTaskbar === false && (patch.os || before.os).topbar) patch = { ...patch, os: { ...(patch.os || before.os), topbar: false } };
  const s = store.setSettings(patch);
  if ('autoClean' in patch && s.autoClean !== before.autoClean) { store.data.lastClean = Date.now(); store.saveData(); }
  if ('perfMode' in patch || 'reduceMotion' in patch) wallSettings();
  if (osx) osx.settingsChanged(patch);
  if ('os' in patch) { if (before.os.winE !== s.os.winE) applyWinKey(); if (before.os.tileKeys !== s.os.tileKeys) registerExtraShortcuts(); if (before.os.topbar !== s.os.topbar && s.hideTaskbar && !('hideTaskbar' in patch)) applyTaskbarSoon(); }
  if ('downloadNotices' in patch) applyDownloads();
  if ('attention' in patch) applyAttention();
  if (['altDrag', 'centerNew', 'shakeFind'].some((k) => k in patch)) applyHand();
  if (island && ['island', 'position', 'displayId', 'dockSize', 'dockGap', 'os', 'hideTaskbar'].some((k) => k in patch)) island.sync();
  if (song && (('lyrics' in patch && before.lyrics !== s.lyrics) || ('offline' in patch && before.offline && !s.offline))) song.again();
  if ('songScene' in patch) wallSong();
  if ('hotkey' in patch) registerHotkey();
  if ('launchAtLogin' in patch) applyLoginItem();
  if (patch.liquid === false && player) player.cmd('pause').catch(() => {});
  if ('winKey' in patch || 'winNumbers' in patch) applyWinKey();
  if ('desktopCanvas' in patch) { applyCanvas(); if (patch.desktopCanvas === false && canvasMoved) platform.canvasCenter(false).catch(() => {}); }
  if ('widgets' in patch || 'trayHost' in patch) applyTrayHost();
  if ('shortcuts' in patch) registerExtraShortcuts();
  if ('wallpaper' in patch) applyWallpaper();
  else if ('accent' in patch && s.wallpaper.enabled) wallSettings();
  if ('glass' in patch || 'displayId' in patch) sendGlass();
  if (gadgets && ('gadgetsShown' in patch || 'gadgetOpacity' in patch)) gadgets.applyVisibility();
  // move SurfBar's window together with the bar; re-reserving the work area can wait
  if ('position' in patch && before.position !== s.position) layoutWindow();
  if ('displayId' in patch) layoutWindow();
  if ('hideTaskbar' in patch) applyTaskbar();
  else if (['displayId', 'autoHideDock', 'dockStyle', 'position', 'dockSize', 'dockGap'].some(k => k in patch)) applyTaskbarSoon();
  rebuildTray();
  send('settings', s);
  return s;
}

const applyHand = () => { const s = store.settings; return platform.hand({ drag: s.altDrag, shake: s.shakeFind, center: s.centerNew }).catch((e) => console.warn('hand', e.message)); };
const applyAttention = () => platform.attention(store.settings.attention).catch((e) => console.warn('attention', e.message));

function applyLoginItem() {
  if (!app.isPackaged) return;
  try { app.setLoginItemSettings({ openAtLogin: store.settings.launchAtLogin, args: [] }); } catch { /* unsupported */ }
}

function registerHotkey() {
  if (hotkeyRegistered) { try { globalShortcut.unregister(hotkeyRegistered); } catch { /* ignore */ } hotkeyRegistered = ''; }
  const tryReg = (acc) => { try { return globalShortcut.register(acc, () => send('panel:toggle', 'search')) ? acc : ''; } catch { return ''; } };
  hotkeyRegistered = tryReg(store.settings.hotkey) || tryReg('Control+Alt+Space');
  send('hotkey', hotkeyRegistered);
  registerExtraShortcuts();
}

// Ctrl+Alt+1..9 pinned apps, Ctrl+Alt+H show/hide the dock, Ctrl+Alt+M microphone
let extraShortcuts = [];
function registerExtraShortcuts() {
  for (const a of extraShortcuts) { try { globalShortcut.unregister(a); } catch { /* ignore */ } }
  extraShortcuts = [];
  if (!store.settings.shortcuts) return;
  const reg = (acc, fn) => { try { if (globalShortcut.register(acc, fn)) extraShortcuts.push(acc); } catch { /* taken by another app */ } };
  for (let i = 1; i <= 9; i++) reg(`Control+Alt+${i}`, () => send('pinned:activate', i - 1));
  if (osx && isWin) for (const [k, fn] of osx.shortcuts()) reg(k, fn);
  reg('Control+Alt+Shift+R', async () => { await restoreTaskbar(); updateSettings({ hideTaskbar: false }); send('toast', { text: 'Barra de Windows restaurada' }); });
  reg('Control+Alt+G', () => { const v = !store.settings.gadgetsShown; updateSettings({ gadgetsShown: v }); send('toast', { text: v ? 'Gadgets visibles' : 'Gadgets ocultos · Ctrl+Alt+G para volver' }); });
  reg('Control+Alt+H', () => { if (win.isVisible()) { manualHidden = true; win.hide(); } else { manualHidden = false; win.showInactive(); } });
  reg('Control+Alt+M', async () => {
    try { const t = (await platform.toggles()) || {}; const on = !(t.mic === false); await platform.setToggle('mic', !on); send('toast', { text: on ? 'Micrófono silenciado' : 'Micrófono activado' }); }
    catch (e) { send('toast', { text: 'Micrófono: ' + e.message, error: true }); }
  });
}

// ---------------------------------------------------------------- live state
function cpuUsage() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => {
    const p = cpuPrev[i] || c;
    for (const k of Object.keys(c.times)) total += c.times[k] - p.times[k];
    idle += c.times.idle - p.times.idle;
  });
  cpuPrev = now;
  return total > 0 ? Math.round(100 * (1 - idle / total)) : 0;
}
const pushHist = (arr, v) => { arr.push(v); if (arr.length > 90) arr.shift(); };

// Never the Sync version: a sleeping or unreachable drive would stop everything until it answers.
const diskSpace = async (p) => { const st = await fs.promises.statfs(p); return { total: st.blocks * st.bsize, free: st.bavail * st.bsize }; };
let disk = null, diskAt = 0;
function diskInfo() {
  if (Date.now() - diskAt > 30000) { diskAt = Date.now(); diskSpace(isWin ? (process.env.SystemDrive || 'C:') + '\\' : '/').then((v) => { disk = v; }, () => { disk = null; }); }
  return disk;
}

let ticking = false, suspended = false, tickMs = [];
async function tick() {
  if (ticking) return; // never queue up helper calls if Windows answers slowly
  if (suspended || (screenLocked && !selfTestOut)) return; // nothing to show: don't poll
  ticking = true;
  const t0 = Date.now();
  try { await tickOnce(); } finally { ticking = false; tickMs.push(Date.now() - t0); if (tickMs.length > 30) tickMs.shift(); }
}
let fullSeen = 0, wantHistory = false, dockAsleep = false, dockSnapshot = false;
function pauseDesktop() {
  const blocked = suspended || screenLocked || !!turbo?.enabled;
  gadgets?.setPaused(blocked);
  files?.pause(blocked || !!lastTick?.saver);
  setWallPaused(blocked || !!lastTick?.fullscreen || !!lastTick?.covered || !!lastTick?.saver || (store.settings.wallpaper.battery && onBattery()));
}
function wallSettings() {
  const s = store.settings;
  if (wallWin && !wallWin.isDestroyed()) wallWin.webContents.send('wall:settings', { ...s.wallpaper, accent: s.accent, still: s.perfMode === 'light' || s.reduceMotion });
}
async function tickOnce() {
  let t = null;
  const keepHidden = store.settings.hideTaskbar && taskbarApplied && Date.now() > peekUntil;
  const now = Date.now();
  const bars = !!space || taskbarApplied;
  const check = bars && now - workCheckedAt >= 1000;
  if (check) workCheckedAt = now;
  try { t = await platform.tick({ bars, taskbar: keepHidden, check, own: osx ? osx.ownWindows() : [], using: store.settings.inUse, lang: store.settings.widgets.includes('lang') }); } catch (e) { t = null; }
  if (t?.space && String(t.space) !== String(space)) { space = t.space; relayout(); }
  pollClipboard();
  const cpu = cpuUsage();
  const mem = Math.round(100 * (1 - os.freemem() / os.totalmem()));
  pushHist(history.cpu, cpu); pushHist(history.mem, mem);
  let rxs = 0, txs = 0;
  if (t && t.net) {
    if (netPrev) { const dt = (Date.now() - netPrev.t) / 1000; rxs = Math.max(0, (t.net.rx - netPrev.rx) / dt); txs = Math.max(0, (t.net.tx - netPrev.tx) / dt); }
    netPrev = { ...t.net, t: Date.now() };
  }
  pushHist(history.rx, rxs); pushHist(history.tx, txs);
  // one reading is not enough: a window that flashes over the screen made the bar vanish and come back
  if (t) { fullSeen = t.fullscreen ? fullSeen + 1 : 0; t.fullscreen = fullSeen >= 2; }
  if (gadgets && t) gadgets.setFullscreen(!!t.fullscreen);
  if (island && t) island.setFullscreen(!!t.fullscreen);
  if (t && win) {
    const s = store.settings, area = barSpace(), depth = barMetrics(s).reserve;
    const unreserved = depth && area.floatDock && !layout.nearEdge(screen.getCursorScreenPoint(), area.dock, s.position, win.isVisible() ? depth : 2);
    if ((unreserved || (s.autoHideFullscreen && t.fullscreen)) && win.isVisible() && !win.isFocused()) win.hide();
    else if (!unreserved && !t.fullscreen && !win.isVisible() && !manualHidden) win.showInactive();
  }
  // a slow or failed tick keeps the last known windows and volume, so open apps don't blink out of the dock
  const prev = lastTick || {};
  lastTick = {
    windows: t ? (Array.isArray(t.windows) ? t.windows : t.windows ? [t.windows] : []) : (prev.windows || []),
    volume: t ? (typeof t.volume === 'number' ? t.volume : null) : (prev.volume ?? null), muted: t ? !!t.muted : !!prev.muted,
    cpu, mem, memTotal: os.totalmem(), rx: rxs, tx: txs, uptime: os.uptime(), awake: awakeId !== null,
    disk: diskInfo(), screen: screenToday(), covered: t ? !!t.covered : !!prev.covered,
    fullscreen: t ? !!t.fullscreen : !!prev.fullscreen, saver: t ? !!t.saver : !!prev.saver,
  };
  if (t) sense(t);
  pauseDesktop();
  if (t) appsOpened(lastTick.windows);
  if (osx && t) osx.onTick(lastTick);
  const delta = C.tickDiff(prev, lastTick);
  gadgets?.tick(delta, { ...lastTick, history });
  const bar = {};
  for (const k of ['windows','covered','volume','muted','cpu','mem']) if (k in delta) bar[k] = delta[k];
  if (Object.keys(bar).length) osx?.broadcast('tick', bar);
  if (win && !win.isDestroyed()) {
    const asleep = dockAsleep || !win.isVisible();
    if (asleep) dockSnapshot = true;
    const patch = asleep ? ('covered' in delta ? { covered: delta.covered } : {}) : dockSnapshot ? { ...lastTick } : delta;
    if (!asleep) dockSnapshot = false;
    if (wantHistory && !asleep) patch.history = history;
    if (Object.keys(patch).length) win.webContents.send('tick', patch);
  }
}
let manualHidden = false;

// who is using the microphone or the camera, and the keyboard language: told only when they change
let sensed = { using: [], lang: '' };
function sense(t) {
  const next = { using: C.usingNow(t.using), lang: typeof t.lang === 'string' ? t.lang : '' };
  if (JSON.stringify(next) !== JSON.stringify(sensed)) { sensed = next; send('sense', sensed); }
}

// the song (cover, colors, lyrics) for the dock and the wallpaper, whichever player it comes from
let wallSongSig = '';
function songNow() {
  const l = player && store.settings.liquid ? liquidState() : null, who = C.pickPlayer(l, lastMedia, store.settings.liquid);
  if (who === 'liquid' && l && l.track) return { source: 'liquid', title: l.track.t, artist: l.track.a, duration: l.duration, cover: l.track.c, playing: !!l.playing, position: l.time || 0, at: Date.now(), rate: 1 };
  return who === 'system' ? { source: 'system', ...lastMedia } : null;
}
function songTick() {
  if (!song) return;
  const m = songNow(); song.set(m); wallSong(m);
}
function wallSong(m = songNow()) {
  if (!wallWin || wallWin.isDestroyed()) return;
  const s = store.settings.songScene && m && m.playing ? song.now : null;
  // Liquid says its time every second: the wallpaper counts by itself and only hears about jumps
  const start = s ? Math.round(((m.at || 0) / 1000 - m.position) / 2) : 0, sig = s ? [s.key, !!s.art, s.lyric, start].join() : '';
  if (sig === wallSongSig) return;
  wallSongSig = sig; wallWin.webContents.send('wall:song', s && { ...s, playing: true, position: m.position, at: m.at, rate: m.rate, duration: m.duration });
}

let mediaSig = '', readingMedia = false;
async function mediaTick() {
  const wanted = store.settings.widgets.includes('media') || store.settings.os.barMusic || store.settings.lyricLine || store.settings.island || (store.settings.songScene && store.settings.wallpaper.enabled) || (!turbo.enabled && gadgets?.list().some(g => g.type === 'media' || g.type === 'buddy'));
  if (readingMedia || screenLocked || suspended || !wanted) return;
  readingMedia = true;
  try { lastMedia = await platform.media(); } catch { lastMedia = null; } finally { readingMedia = false; }
  // the same answer as last time (nothing playing, or paused) is not sent again
  const sig = JSON.stringify(lastMedia); if (sig === mediaSig) return;
  mediaSig = sig; send('media', lastMedia); songTick();
}

// screen time: count active (non-idle, unlocked) seconds per day and per hour
function screenToday() {
  const d = store.data.screen[todayKey()];
  return d ? { total: d.total, hours: d.hours.slice() } : { total: 0, hours: new Array(24).fill(0) };
}
function screenTick(step) {
  let idle = 0; try { idle = powerMonitor.getSystemIdleTime(); } catch { /* unsupported */ }
  if (screenLocked || idle > 180 || !store.settings.screenTime || store.settings.privateMode) return;
  const k = todayKey();
  const sc = store.data.screen;
  if (!sc[k]) sc[k] = { total: 0, hours: new Array(24).fill(0) };
  sc[k].total += step; sc[k].hours[new Date().getHours()] += step;
  const keys = Object.keys(sc).sort();
  while (keys.length > 31) delete sc[keys.shift()];
  store.saveData();
}

// clipboard history: text only, kept in memory (never written to disk), only when the user turned it on
function pollClipboard() {
  const keep = store.settings.clipboardHistory && !store.settings.privateMode;
  if (!(keep || store.settings.cleanLinks) || screenLocked) return;
  let t = '';
  try { t = clipboard.readText(); } catch { return; }
  if (!t || t === lastClip || t.length > 5000) return;
  try {
    const f = clipboard.availableFormats().join('|');
    if (/ExcludeClipboardContentFromMonitorProcessing|CanIncludeInClipboardHistory|Clipboard Viewer Ignore/i.test(f)) { lastClip = t; return; } // password managers
  } catch { /* formats unavailable: keep going */ }
  if (store.settings.cleanLinks) { const c = C.cleanLink(t); if (c !== t) { clipboard.writeText(c); t = c; } }
  lastClip = t;
  if (!keep) return;
  const i = clipHistory.indexOf(t); if (i >= 0) clipHistory.splice(i, 1);
  clipHistory.unshift(t);
  if (clipHistory.length > 30) clipHistory.pop();
  send('clip', clipHistory.length);
}
let holdFocus = false;

async function onWinKey() {
  if (!win) return;
  if (!win.isVisible()) win.showInactive();
  try { await platform.focus(Number(win.getNativeWindowHandle().readBigUInt64LE ? win.getNativeWindowHandle().readBigUInt64LE(0) : win.getNativeWindowHandle().readUInt32LE(0)), false); } catch { /* fall back to Electron focus */ }
  win.focus();
  send('panel:toggle', 'start');
}

// ---------------------------------------------------------------- apps & icons
let appsCache = null;
async function listApps(refresh) {
  if (appsCache && !refresh) return appsCache;
  let list = [];
  try { list = await platform.apps(); } catch (e) { console.error('apps', e.message); }
  if (!Array.isArray(list)) list = list ? [list] : [];
  list = list.filter((a) => a && a.name).map((a) => ({ name: a.name, appId: a.appId || '', lnk: a.lnk || '', target: a.target || '' }));
  list.sort((a, b) => a.name.localeCompare(b.name));
  appsCache = list;
  seedPinned(list);
  return list;
}

async function importTaskbarPins(merge) {
  let pins = [];
  try { pins = await platform.taskbarPins(); } catch (e) { console.error('pins', e.message); }
  if (!Array.isArray(pins)) pins = pins ? [pins] : [];
  pins = pins.filter((p) => p && p.name && (p.lnk || p.target)).map((p) => ({ name: p.name, appId: '', lnk: p.lnk || '', target: p.target || '' }));
  if (!pins.length) return 0;
  const cur = store.settings.pinned;
  const same = (a, b) => (a.lnk && a.lnk === b.lnk) || (a.target && b.target && a.target.toLowerCase() === b.target.toLowerCase()) || a.name.toLowerCase() === b.name.toLowerCase();
  const fresh = pins.filter((p) => !cur.some((c) => same(c, p)));
  const pinned = merge ? [...pins.filter((p) => fresh.includes(p)), ...cur] : pins;
  updateSettings({ pinned, pinnedSeeded: true, pinsImported: true });
  return merge ? fresh.length : pins.length;
}

async function seedPinned(list) {
  const s = store.settings;
  if (isWin && !s.pinsImported) {
    const n = await importTaskbarPins(s.pinnedSeeded);
    if (n) { send('toast', { text: `${n} ${n === 1 ? 'app anclada importada' : 'apps ancladas importadas'} de la barra de Windows` }); return; }
    updateSettings({ pinsImported: true });
  }
  if (store.settings.pinnedSeeded || !list.length) return;
  const wanted = [/^(file explorer|explorador de archivos)$/i, /^google chrome$/i, /^microsoft edge$/i, /^(visual studio code)$/i, /^spotify/i, /^discord$/i, /^telegram/i, /^whatsapp$/i, /^steam$/i, /^(notepad|bloc de notas)$/i, /^(settings|configuraci[oó]n)$/i];
  const pinned = [];
  for (const re of wanted) {
    const a = list.find((x) => re.test(x.name));
    if (a && pinned.length < 9 && !pinned.some((p) => p.name === a.name)) pinned.push(a);
  }
  updateSettings({ pinned, pinnedSeeded: true });
}

// The same app in the current Start menu list: by name, else by the exe's file name
async function findInstalled(a) {
  const list = await listApps().catch(() => []);
  const name = String(a.name || '').toLowerCase();
  const exe = path.basename(String(a.target || a.lnk || '')).toLowerCase();
  return list.find((x) => x.name.toLowerCase() === name)
    || (exe && list.find((x) => x.target && path.basename(x.target).toLowerCase() === exe))
    || (name && list.find((x) => x.name.toLowerCase().startsWith(name + ' ')))
    || null;
}
const stalePath = (a) => { const p = a.lnk || a.target; return !!p && !/^shell:/i.test(p) && !fs.existsSync(p); };
const storeExe = (a) => !a.lnk && /\\WindowsApps\\/i.test(a.target || '');

// Files dropped on an icon of the dock: that app opens them.
async function openWith(a, list) {
  const files = (Array.isArray(list) ? list : []).filter((p) => typeof p === 'string' && path.isAbsolute(p) && fs.existsSync(p)).slice(0, 50);
  if (!a || typeof a !== 'object' || !files.length) return false;
  let exe = a.target || '', args = '';
  if (isWin && a.lnk) { try { const l = shell.readShortcutLink(a.lnk); exe = l.target || exe; args = l.args || ''; } catch { /* the target it was pinned with */ } }
  if (!exe || (isWin && !/\.exe$/i.test(exe))) throw new Error(`${a.name} no abre archivos desde el dock. Usa «Abrir con…» en Archivos.`);
  if (!fs.existsSync(exe)) throw new Error(`${a.name} ya no está en esa ubicación.`);
  // like Windows does with a shortcut: its own arguments first, then the files
  const line = isWin ? [args, ...files.map((p) => `"${p.replace(/\\$/, '\\\\')}"`)].filter(Boolean) : files;
  // on Windows it outlives SurfBar anyway, and detached leaves a console program without its console
  await new Promise((ok, no) => { const c = spawn(exe, line, { detached: !isWin, stdio: 'ignore', cwd: path.dirname(files[0]), windowsVerbatimArguments: isWin }); c.once('error', () => no(new Error(`No se pudo abrir ${a.name}`))); c.once('spawn', () => { c.unref(); ok(); }); });
  return true;
}
let stopDownloads = null;
function applyDownloads() {
  if (stopDownloads) { stopDownloads(); stopDownloads = null; }
  if (!store.settings.downloadNotices) return;
  stopDownloads = watchDownloads(app.getPath('downloads'), (files) => {
    const f = BrowserWindow.getFocusedWindow();
    if (lastTick?.fullscreen || (f && f !== win)) return; // a game or a film, or you are already looking in Archivos
    send('download', files.slice(0, 20));
  });
}
async function launchApp(a, admin) {
  if (!a || typeof a !== 'object') return false;
  // Store apps (Spotify, WhatsApp...) live in a folder named after their version: after they update, the saved
  // path is gone. Open them through Windows (AppsFolder) and fix the pinned entry so it keeps working.
  if (isWin && !(a.appId && !a.lnk) && (stalePath(a) || storeExe(a))) {
    const found = await findInstalled(a);
    if (found && (found.appId || !stalePath(found))) {
      const fixed = { name: a.name, appId: found.appId || '', lnk: found.lnk || '', target: found.target || '' };
      const i = store.settings.pinned.findIndex((x) => x.name === a.name && (x.lnk || '') === (a.lnk || '') && (x.target || '') === (a.target || ''));
      if (i >= 0) { const pinned = store.settings.pinned.slice(); pinned[i] = fixed; updateSettings({ pinned }); console.warn('pinned app repaired:', a.name); }
      a = fixed;
    } else if (stalePath(a)) {
      send('toast', { text: `${a.name} ya no está instalada en esa ubicación. Quítala del dock y vuelve a anclarla.`, error: true });
      return false;
    }
  }
  if (admin && isWin) {
    let exe = a.target || ''; if (a.lnk) { try { exe = shell.readShortcutLink(a.lnk).target || exe; } catch { /* keep the target */ } }
    if (/\.(exe|bat|cmd|msi)$/i.test(exe)) return platform.fileVerb(exe, 'runas');
    send('toast', { text: `${a.name} no se puede abrir como administrador`, error: true }); return false;
  }
  if (a.appId && isWin && !a.lnk) { spawn('explorer.exe', [`shell:AppsFolder\\${a.appId}`], { detached: true, stdio: 'ignore' }).unref(); return true; }
  const p = a.lnk || a.target;
  if (!p) return false;
  if (!isWin && p.endsWith('.desktop')) { spawn('gtk-launch', [path.basename(p, '.desktop')], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return true; }
  shell.openPath(p).then((err) => { if (err) send('toast', { text: `No se pudo abrir ${a.name}`, error: true }); });
  return true;
}

async function iconFor(key) {
  const k = crypto.createHash('sha1').update(JSON.stringify(key)).digest('hex');
  const file = path.join(iconDir, k + '.png');
  try { return 'data:image/png;base64,' + (await fs.promises.readFile(file)).toString('base64'); } catch { /* not cached */ }
  let b64 = null;
  const cands = [];
  if (key.target && /\.(exe|ico)$/i.test(key.target)) cands.push(key.target);
  if (key.appId && isWin) cands.push(`shell:AppsFolder\\${key.appId}`);
  if (key.lnk) cands.push(key.lnk);
  if (key.path) cands.push(key.path);
  for (const c of cands) {
    try { b64 = await platform.icon(c, 256, 0x4); } catch { b64 = null; }
    if (b64) break;
  }
  if (!b64) {
    for (const c of cands) {
      if (c.startsWith('shell:')) continue;
      try { const img = await app.getFileIcon(c, { size: 'large' }); if (!img.isEmpty()) { b64 = img.toPNG().toString('base64'); break; } } catch { /* next */ }
    }
  }
  if (!b64) return null;
  try { await fs.promises.writeFile(file, Buffer.from(b64, 'base64'), { flag: 'wx' }); } catch { /* cache is optional */ }
  return 'data:image/png;base64,' + b64;
}

// most recently changed files in Desktop / Downloads / Documents (top level only: fast)
function recentFiles() {
  const out = [];
  for (const n of ['Desktop', 'Escritorio', 'Downloads', 'Descargas', 'Documents', 'Documentos']) {
    const dir = path.join(os.homedir(), n);
    let names = []; try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (name.startsWith('.') || /^desktop\.ini$/i.test(name) || /\.lnk$/i.test(name)) continue;
      try { const st = fs.statSync(path.join(dir, name)); out.push({ name, path: path.join(dir, name), dir: st.isDirectory(), mtime: st.mtimeMs, kind: require('./files').kindOf(name, st.isDirectory()) }); } catch { /* skip */ }
    }
  }
  const seen = new Set();
  return out.sort((a, b) => b.mtime - a.mtime).filter((f) => !seen.has(f.path) && seen.add(f.path)).slice(0, 8);
}

// ---------------------------------------------------------------- ICS import
function parseIcs(text) {
  const out = [];
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const get = (k) => { const m = block.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'm')); return m ? m[1].trim() : ''; };
    const dt = get('DTSTART');
    const m = dt.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?(Z)?/);
    if (!m) continue;
    let date = `${m[1]}-${m[2]}-${m[3]}`, time = m[4] ? `${m[4]}:${m[5]}` : null;
    if (m[6] && m[4]) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])); date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
    const title = get('SUMMARY').replace(/\\,/g, ',').replace(/\\n/g, ' ').replace(/\\;/g, ';') || 'Evento';
    out.push({ id: crypto.randomUUID(), date, time, title: title.slice(0, 120), color: 'blue', note: get('LOCATION').replace(/\\,/g, ',').slice(0, 120) });
  }
  return out;
}

// ---------------------------------------------------------------- graphics control panels (NVIDIA, AMD, Intel)
const GPU_TOOLS = [
  { id: 'nvcp', vendor: 'nvidia', name: 'Panel de control de NVIDIA', re: /^(nvidia control panel|panel de control de nvidia)$/i, exe: 'C:\\Program Files\\NVIDIA Corporation\\Control Panel Client\\nvcplui.exe', store: 'ms-windows-store://pdp/?ProductId=9NF8H0H7WMLT' },
  { id: 'nvapp', vendor: 'nvidia', name: 'NVIDIA App', re: /^nvidia app$/i, exe: 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA App\\CEF\\NVIDIA App.exe' },
  { id: 'gfe', vendor: 'nvidia', name: 'GeForce Experience', re: /geforce experience/i, exe: 'C:\\Program Files\\NVIDIA Corporation\\NVIDIA GeForce Experience\\NVIDIA GeForce Experience.exe' },
  { id: 'amd', vendor: 'amd', name: 'AMD Software: Adrenalin', re: /^(amd software|amd radeon software|radeon software|amd software: adrenalin edition)/i, exe: 'C:\\Program Files\\AMD\\CNext\\CNext\\RadeonSoftware.exe' },
  { id: 'igcc', vendor: 'intel', name: 'Centro de comandos de gráficos Intel', re: /intel.*(graphics command center|centro de comandos de gr)/i },
  { id: 'arc', vendor: 'intel', name: 'Intel Arc Control', re: /intel.*arc control/i },
];
async function gpuTools() {
  const apps = await listApps();
  const out = [];
  for (const t of GPU_TOOLS) {
    const a = apps.find((x) => t.re.test(x.name));
    if (a) out.push({ id: t.id, vendor: t.vendor, name: t.name, app: a });
    else if (t.exe && isWin && fs.existsSync(t.exe)) out.push({ id: t.id, vendor: t.vendor, name: t.name, app: { name: t.name, appId: '', lnk: '', target: t.exe } });
  }
  return out;
}
const run = (exe, args = []) => { try { spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false }).on('error', () => {}).unref(); return true; } catch { return false; } };
// Device instance ids are like PCI\VEN_10DE&DEV_2D83\4&1A2B: letters, digits and a few separators only.
const validDeviceId = (id) => typeof id === 'string' && id.length < 400 && /^[\w\\&.#{}\-~ ]+$/.test(id);

let turbo, careJob = null, review = new Map(), largeFiles = [];
function rememberCare(row) {
  const log = store.data.careHistory;
  log.unshift({ id: crypto.randomUUID(), time: Date.now(), ...row });
  log.splice(10); store.saveData();
}
async function withJob(work, quiet = false) {
  if (careJob?.quiet && !quiet) { careJob.abort(); while (careJob?.quiet) await new Promise((r) => setTimeout(r, 20)); } // what you ask for goes before the widget's own look
  if (careJob) throw new Error('Ya hay un análisis o una limpieza en curso.');
  const job = careJob = new AbortController(); job.quiet = quiet;
  const progress = quiet ? () => {} : p => send('care:progress', p);
  try { return await work({ signal: job.signal, progress }); }
  finally { careJob = null; }
}
const careTargets = () => cleaner.targets(process.env, app.getPath('userData'), app.getPath('downloads'));
async function runningApps() {
  try { const running = await platform.processNames(); if (running?.length) return { running }; } catch { /* fail closed */ }
  return { unknownApps: true };
}
async function scanCare(widget) {
  return withJob(async opt => {
    const entries = new Map();
    const bin = platform.recycleSize().catch(() => null);
    const items = await cleaner.scanAsync(careTargets().filter(t => !widget || !t.review), { ...opt, gentle: !!widget, review: entries, ...await runningApps() }); // nobody waits for the widget's number: slowly
    if (!widget && !opt.signal.aborted) review = entries;
    return { items, recycle: opt.signal.aborted ? null : await bin, cancelled: opt.signal.aborted };
  }, widget);
}
const freeSpace = () => diskSpace(app.getPath('downloads')).then(d => d.free, () => null);
async function cleanCare(selection, automatic = false) {
  return withJob(async opt => {
    const targets = careTargets().filter(t => !automatic || t.safe);
    const ids = automatic ? targets.map(t => t.id) : Array.isArray(selection) ? [...new Set(selection.filter(k => typeof k === 'string'))] : [];
    const labels = targets.filter(t => !t.review && ids.includes(t.id)).map(t => t.label);
    const installers = automatic ? [] : ids.filter(k => review.has(k));
    if (!labels.length && !installers.length) throw new Error('Elige qué limpiar.');
    if (!automatic) {
      const detail = [labels.length ? 'Se borrarán de forma permanente los archivos de más de 24 horas en ' + labels.join(', ') + '.' : '',
        installers.length ? 'A la papelera · ' + installers.map(k => path.basename(review.get(k).file)).join(', ') : ''].filter(Boolean).join('\n');
      const answer = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancelar', 'Confirmar limpieza'], cancelId: 0, defaultId: 0, message: '¿Quieres limpiar lo elegido?', detail });
      if (answer.response !== 1 || opt.signal.aborted) return { cancelled: true };
    }
    const before = await freeSpace();
    const r = await cleaner.cleanAsync(targets, ids, { ...opt, review, trash: file => shell.trashItem(file), ...(automatic ? {} : await runningApps()) });
    const after = await freeSpace();
    if (!automatic) review.clear();
    if (!r.cancelled || r.removed || r.recycled) rememberCare({ label: automatic ? 'Limpieza automática' : 'Limpieza', before, after, ...r });
    return { ...r, before, after };
  }, automatic);
}
async function automaticCare() {
  const freq = store.settings.autoClean;
  if (freq === 'off' || careJob || turbo.enabled || screenLocked || suspended || powerMonitor.getSystemIdleTime() < 300) return;
  if (Date.now() - (store.data.lastClean || 0) < (freq === 'weekly' ? 7 : 30) * cleaner.DAY) return;
  const r = await cleanCare([], true);
  if (!r.cancelled) { store.data.lastClean = Date.now(); store.saveData(); }
  if (r.removed) send('toast', { text: 'Limpieza automática · ' + r.freed.toLocaleString('es-MX') + ' bytes eliminados' });
}
async function activatePlan(key) {
  const guid = Object.hasOwn(PLANS, key) ? PLANS[key] : String(key);
  if (!/^[0-9a-f-]{36}$/i.test(guid) || !isWin) return false;
  await powercfg(['/setactive', guid]); return (await powerPlans()).active === guid;
}
const tweaks = { transparency: 'Transparencia', animations: 'Animaciones', gameMode: 'Modo de juego' };
async function careChange(kind, key, value, source, undo) {
  let read, write, label;
  if (kind === 'startup' && ['folder','user'].includes(source)) {
    label = String(key);
    read = async () => (await platform.startupList()).find(x => x.source === source && x.name === key && x.editable)?.enabled;
    write = () => platform.startupSet(source, key, value);
  } else if (kind === 'tweak' && Object.hasOwn(tweaks, key)) {
    label = tweaks[key]; read = async () => (await platform.tweaks())?.[key]; write = () => platform.setTweak(key, value);
  } else if (kind === 'plan' && !turbo.enabled) {
    label = 'Plan de energía'; read = async () => (await powerPlans()).active;
    write = () => activatePlan(value);
  } else if (kind === 'perf' && ['auto','light','full'].includes(value)) {
    label = 'Rendimiento de SurfBar'; read = () => store.settings.perfMode; write = () => updateSettings({ perfMode: value });
  } else if (kind === 'auto' && ['off','weekly','monthly'].includes(value)) {
    label = 'Limpieza automática'; read = () => store.settings.autoClean; write = () => updateSettings({ autoClean: value });
  } else return false;
  const before = await read();
  if (before == null || typeof before !== typeof value || (undo && before !== undo.after)) return false;
  if (before === value) return true;
  if (await write() === false || await read() !== value) return false;
  if (undo) { undo.undone = true; store.saveData(); }
  else rememberCare({ kind, key, source, label, before, after: value });
  return true;
}
function partMetrics() {
  const windows = new Map();
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    const file = path.basename(w.webContents.getURL().split('?')[0]);
    const name = w === win ? 'Dock' : w === wallWin ? 'Fondo' : w === liquidWin ? 'Liquid' : w.gadgetId ? 'Gadget' :
      ({ 'topbar.html': 'Barra superior', 'files.html': 'Archivos', 'stage.html': 'Vistas' })[file] || 'Ventana';
    windows.set(w.webContents.getOSProcessId(), name);
  }
  return app.getAppMetrics().map(m => ({ pid: m.pid, name: windows.get(m.pid) || ({ Browser: 'Principal', GPU: 'GPU', Utility: 'Servicio' })[m.type] || 'Otro',
    cpu: m.cpu?.percentCPUUsage, bytes: m.memory?.workingSetSize == null ? null : m.memory.workingSetSize * 1024 }));
}

// ---------------------------------------------------------------- IPC
function ipc() {
  const h = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => fn(...a));
  h('state:get', async () => ({ settings: store.settings, data: { events: store.data.events, notes: store.data.notes, todos: store.data.todos, water: store.data.water, focus: store.data.focus, work: store.data.work, alarms: store.data.alarms }, defaults: DEFAULTS, platform: { isWin, taskbarGap, os: process.platform, version: app.getVersion(), hotkey: hotkeyRegistered, justUpdated, user: (() => { try { return os.userInfo().username; } catch { return ''; } })() }, tick: lastTick, media: lastMedia, liquid: player ? liquidState() : null }));
  h('settings:set', (patch, restore) => updateSettings(patch || {}, { restore: restore === true }));
  h('settings:reset', () => { const s = store.resetAppearance(); send('settings', s); applyTaskbar(); return s; });
  ipcMain.handle('data:set', async (e, key, value) => {
    if (key === 'events' && Array.isArray(value)) store.data.events = value.slice(0, 5000);
    else if (key === 'notes' && typeof value === 'string') store.data.notes = value.slice(0, 100000);
    else if (key === 'todos' && Array.isArray(value)) store.data.todos = value.slice(0, 500);
    else if ((key === 'water' || key === 'focus') && value && typeof value === 'object') store.data[key] = { date: String(value.date || ''), count: Math.max(0, Math.min(99, +value.count || 0)) };
    else if (key === 'work') store.data.work = cleanWork(value);
    else if (key === 'alarms') store.data.alarms = cleanAlarms(value);
    else throw new Error('bad key');
    store.saveData();
    // keep the dock and every gadget showing the same tasks, notes, events, water…
    const payload = { key, value: store.data[key] };
    if (win && !win.isDestroyed() && e.sender !== win.webContents) win.webContents.send('data', payload);
    if (gadgets) gadgets.broadcast('data', payload);
    return true;
  });
  ipcMain.on('mouse:areas', (e, rects) => {
    if (e.sender !== win?.webContents || !Array.isArray(rects)) return;
    areas = rects.slice(0, 24); mouseAt = ''; nextMouse(0);
  });
  ipcMain.on('tick:view', (e, view) => {
    if (e.sender !== win?.webContents) return;
    const wake = dockAsleep && !view.asleep;
    dockAsleep = !!view.asleep; wantHistory = !!view.history;
    if (wake || wantHistory) { dockSnapshot = false; e.sender.send('tick', { ...lastTick, ...(wantHistory ? { history } : {}) }); }
  });
  ipcMain.on('mouse:ignore', (e, ignore) => {
    if (e.sender !== win?.webContents) return;
    mouseThrough = !!ignore; mouseAt = ''; win.setIgnoreMouseEvents(mouseThrough);
    if (mouseThrough) nextMouse(0);
  });
  ipcMain.on('win:focus', () => { if (win) { win.focus(); } });
  ipcMain.on('win:release', () => { if (win && win.isFocused() && isWin) win.blur(); });
  h('apps:list', (refresh) => listApps(refresh));
  h('apps:launch', (a, admin) => launchApp(a, admin === true));
  h('apps:openWith', (a, files) => openWith(a, files));
  h('apps:icon', (key) => iconFor(key || {}));
  h('apps:focus', (hwnd, toggle) => platform.focus(hwnd, toggle));
  h('apps:close', (hwnd) => platform.closeWindow(hwnd));
  h('apps:fromPath', (p) => {
    if (!p || !fs.existsSync(p)) return null;
    const ext = path.extname(p);
    return { name: path.basename(p, ext), appId: '', lnk: /\.lnk$/i.test(p) ? p : '', target: /\.lnk$/i.test(p) ? '' : p };
  });
  h('apps:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Anclar una app o archivo', properties: ['openFile'], filters: isWin ? [{ name: 'Apps', extensions: ['exe', 'lnk', 'url', 'bat'] }, { name: 'Todo', extensions: ['*'] }] : [] });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0], ext = path.extname(p);
    return { name: path.basename(p, ext), appId: '', lnk: /\.lnk$/i.test(p) ? p : '', target: /\.lnk$/i.test(p) ? '' : p };
  });
  // wallpaper gallery: pictures arrive already decoded and re-encoded as JPEG by SurfBar's own window
  h('gallery:mine', () => gallery.mine().map((x) => { const img = nativeImage.createFromPath(x.file); return { id: x.id, thumb: img.isEmpty() ? '' : 'data:image/jpeg;base64,' + img.resize({ width: 320, quality: 'good' }).toJPEG(80).toString('base64') }; }));
  h('gallery:add', (bytes) => gallery.addMine(bytes));
  h('gallery:art', (id, w, h2, bytes) => { gallery.saveArt(id, w, h2, bytes); if (store.settings.wallpaper.pic === 'art:' + id && O.background(store.settings.wallpaper) === 'gallery') applyWallpaper(); return true; });
  h('gallery:remove', (pic) => {
    const w = store.settings.wallpaper;
    if (w.pic === pic) updateSettings({ wallpaper: O.background(w) === 'gallery' ? O.chooseWall(w, { style: 'photo', pic: '' }) : { ...w, pic: '' } });
    return gallery.removeMine(pic);
  });
  h('files:search', (q) => files.search(q, 7));
  h('files:thumb', async (p, size) => {
    if (platform.isWin) { try { const b = await platform.icon(p, size || 320, 0); if (b) return 'data:image/png;base64,' + b; } catch { /* fallthrough */ } }
    if (/\.(png|jpe?g|gif|webp|bmp)$/i.test(p)) { try { const img = nativeImage.createFromPath(p); if (!img.isEmpty()) return img.resize({ width: Math.min(640, img.getSize().width) }).toDataURL(); } catch { /* none */ } }
    try { const img = await app.getFileIcon(p, { size: 'large' }); return img.toDataURL(); } catch { return null; }
  });
  h('files:recent', () => recentFiles());
  h('files:open', (p) => osx.openPath(p));
  h('files:reveal', (p) => osx.reveal(p));
  osx.ipc(h, ipcMain);
  h('sys:volume', (v) => platform.setVolume(Math.max(0, Math.min(100, Math.round(v)))));
  h('sys:mute', (m) => platform.setMute(!!m));
  // returns a plain value: handing back the timer made Electron fail with «An object could not be cloned»
  h('song:now', () => ({ song: song && song.now, sense: sensed }));
  h('song:retry', () => { if (song) song.again(); return true; });
  h('sys:seek', async (sec) => { if (!isFinite(+sec)) throw new Error('bad position'); mediaSig = ''; const r = await platform.mediaSeek(Math.max(0, +sec)); setTimeout(mediaTick, 300); return r !== false; });
  h('sys:nextLang', () => platform.nextLang());
  h('sys:media', async (cmd) => { mediaSig = ''; const r = await platform.mediaCmd(cmd); setTimeout(mediaTick, 350); return r !== false; });
  // Liquid: SurfBar's own music player
  const LCMD = ['play', 'pause', 'toggle', 'next', 'prev', 'seek', 'volume', 'shuffle', 'repeat', 'mix', 'eq'];
  h('liquid:state', () => liquidState());
  h('liquid:cmd', (c, arg) => { if (!LCMD.includes(c)) throw new Error('comando de Liquid desconocido'); return player.cmd(c, arg); });
  h('liquid:home', async () => {
    await liquid.ready().catch(() => null);
    const acc = account.connected ? account.data() : null;
    // playlists you hid in Liquid ("sys:id", "com:id", or "x:" in front when removed) stay hidden here
    const hidden = new Set(((acc && acc.hidden) || []).map((k) => k.replace(/^x:/, '').replace(/^sys:/, '')));
    const recentIds = acc ? liquid.resolve([...(acc.recent || []), ...(store.data.liquid.recent || [])]) : store.data.liquid.recent || [];
    return {
      ready: liquid.loaded,
      account: account.summary(),
      mine: acc ? accountPlaylists().map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, cover: p.cover, count: p.ids.length })) : [],
      outside: accountOutside(),
      playlists: liquid.playlists().filter((p) => !hidden.has(p.id)).map((p) => ({ id: p.id, name: p.name, desc: p.desc, cover: p.cover, count: p.ids.length })),
      recent: liquid.tracks(recentIds.slice(0, 12)).map((t) => ({ id: t.id, t: t.t, a: t.a, d: t.d, c: t.c })),
    };
  });
  h('liquid:playlist', async (id) => { await liquid.ready().catch(() => null); const p = findPlaylist(String(id)); return p ? { id: p.id, name: p.name, desc: p.desc || '', cover: p.cover, tracks: liquid.tracks(p.ids.slice(0, 2000)) } : null; });
  h('liquid:search', async (q) => { await liquid.ready().catch(() => null); return liquid.search(String(q || '').slice(0, 80), 60); });
  h('liquid:queue', () => player.queue());
  h('liquid:jump', (id) => player.jump(String(id)));
  h('liquid:playNext', (id) => player.playNext(String(id)));
  h('liquid:unqueue', (id) => player.unqueue(String(id)));
  h('liquid:favorite', (id, on) => { id = String(id || (player.state().track || {}).id || ''); if (!liquid.track(id)) throw new Error('Esa canción no está en Liquid'); return setFavorite(id, on == null ? !isFavorite(id) : !!on); });
  h('liquid:playTrack', (id, context) => player.playTrack(String(id), Array.isArray(context) ? context.map(String).slice(0, 1000) : null));
  h('liquid:playPlaylist', async (id, shuffle) => {
    await liquid.ready().catch(() => null);
    const p = findPlaylist(String(id));
    if (!p || !p.ids.length) throw new Error('Esa playlist ya no está en Liquid');
    return player.playIds(p.ids, 0, shuffle ? { shuffle: true, random: true } : {});
  });
  // your Liquid account: sign in on Liquid's page, then sync silently
  h('liquid:connect', () => account.connect());
  h('liquid:sync', () => account.sync());
  h('liquid:disconnect', () => account.disconnect());
  h('liquid:playSearch', async (q) => {
    await liquid.ready().catch(() => null);
    const found = liquid.search(String(q || '').slice(0, 80), 60);
    if (!found.length) return null;
    await player.playIds(found.map((t) => t.id), 0);
    return found[0];
  });
  // Liquid's page; with `here`, at the song and second playing in SurfBar (which pauses)
  h('liquid:open', (here) => {
    const s = player.state();
    if (!here || !s.track) return openWeb(LIQUID_SITE);
    player.cmd('pause').catch(() => {});
    return openWeb(`${LIQUID_SITE}?t=${encodeURIComponent(s.track.id)}#at=${Math.floor(s.time)}`);
  });
  h('sys:toggles', async () => {
    let t = {};
    try { t = (await platform.toggles()) || {}; } catch { t = {}; }
    t.awake = awakeId !== null;
    return t;
  });
  h('sys:toggle', async (id, value) => {
    if (id === 'awake') {
      if (value && awakeId === null) awakeId = powerSaveBlocker.start('prevent-display-sleep');
      if (!value && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
      return { ok: true, value: awakeId !== null };
    }
    const settingsUris = { dnd: 'ms-settings:notifications', nightLight: 'ms-settings:nightlight', hotspot: 'ms-settings:network-mobilehotspot', batterySaver: 'ms-settings:batterysaver', accessibility: 'ms-settings:easeofaccess', vpn: 'ms-settings:network-vpn' };
    if (settingsUris[id]) { if (isWin) shell.openExternal(settingsUris[id]); return { ok: true, opened: true }; }
    if (id === 'project' || id === 'cast') { if (isWin) await platform.key(id); return { ok: true, opened: true }; }
    await platform.setToggle(id, !!value);
    return { ok: true, value: !!value };
  });
  h('sys:command', async (cmd) => {
    const home = os.homedir();
    switch (cmd) {
      case 'start': return platform.key('start');
      case 'showDesktop': return platform.key('showDesktop');
      case 'screenshot': return isWin ? shell.openExternal('ms-screenclip:') : false;
      case 'lock': if (isWin) spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' }).unref(); return true;
      case 'winSettings': return isWin ? shell.openExternal('ms-settings:') : false;
      case 'trash': return isWin ? spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref() : false;
      case 'emptyTrash': {
        if (!isWin) return false;
        const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Vaciar', 'Cancelar'], defaultId: 1, cancelId: 1, message: '¿Vaciar la papelera?', detail: 'Los archivos se eliminarán para siempre.' });
        if (r.response === 0) spawn('powershell.exe', ['-NoProfile', '-Command', 'Clear-RecycleBin -Force -ErrorAction SilentlyContinue'], { windowsHide: true });
        return r.response === 0;
      }
      // audio bars on the desktop: your own wallpaper underneath, the bars along the bottom
      case 'wallViz': {
        const w = store.settings.wallpaper;
        updateSettings({ wallpaper: O.chooseWall(w, { viz: true }) });
        return true;
      }
      case 'downloads': return osx.openPath(app.getPath('downloads'));
      case 'documents': return osx.openPath(app.getPath('documents'));
      case 'desktop': return osx.openPath(app.getPath('desktop'));
      case 'pictures': return osx.openPath(app.getPath('pictures'));
      case 'taskmgr': return isWin ? spawn('taskmgr.exe', [], { detached: true, stdio: 'ignore' }).unref() : false;
      // Windows features the hidden taskbar used to give (1.6)
      case 'project': case 'taskView': case 'notifications': case 'quickSettings': case 'cast': case 'emoji': case 'widgets':
      case 'newDesktop': case 'nextDesktop': case 'prevDesktop': case 'closeDesktop':
        return isWin ? platform.key(cmd) : false;
      case 'winClipboard': return isWin ? platform.key('clipboard') : false;
      case 'osk': return isWin ? run('osk.exe') : false;
      case 'devmgmt': return isWin ? run('mmc.exe', ['devmgmt.msc']) : false;
      case 'controlPanel': return isWin ? run('control.exe') : false;
      case 'soundPanel': return isWin ? run('control.exe', ['mmsys.cpl']) : false;
      case 'netConnections': return isWin ? run('control.exe', ['ncpa.cpl']) : false;
      case 'safeRemove': return isWin ? run('rundll32.exe', ['shell32.dll,Control_RunDLL', 'hotplug.dll']) : false;
      case 'dxdiag': return isWin ? run('dxdiag.exe') : false;
      case 'msinfo': return isWin ? run('msinfo32.exe') : false;
      case 'terminal': return isWin ? run('explorer.exe', ['shell:AppsFolder\\Microsoft.WindowsTerminal_8wekyb3d8bbwe!App']) : false;
      case 'quit': setTimeout(() => app.quit(), 200); return true;
      case 'restart': setTimeout(() => { app.relaunch(); app.quit(); }, 200); return true;
      default: throw new Error('unknown command');
    }
  });
  h('net:weather', () => web.weather(store.settings.city, store.settings.units));
  h('net:geocode', (q) => web.geocode(q));
  h('net:rates', (base) => web.rates(base));
  h('net:update', async (fresh) => {
    const r = await web.latestRelease(REPO, !!fresh);
    const newer = !!(r && cmpVer(r.version, app.getVersion()) > 0);
    const plan = newer ? await patchPlan(r) : null;
    return { current: app.getVersion(), latest: r ? r.version : null, url: r ? r.url : `https://github.com/${REPO}/releases`, notes: r ? r.notes : '', size: plan ? plan.size : r ? r.asset.size : 0, quick: !!plan, newer, canInstall: isWin && app.isPackaged && !!r };
  });
  h('update:install', async () => {
    if (updating) throw new Error('Ya se está actualizando');
    const r = await web.latestRelease(REPO, true);
    if (!r || cmpVer(r.version, app.getVersion()) <= 0) throw new Error('Ya tienes la versión más reciente');
    if (!isWin || !app.isPackaged) { shell.openExternal(r.url); return { opened: true }; }
    updating = true;
    // 1) quick update: only SurfBar's own files (~0.6 MB), swapped after SurfBar exits
    const plan = await patchPlan(r);
    if (plan) {
      try {
        const moves = await updater.stagePatch((u, o) => goOnline(u, o), plan, process.resourcesPath, (p) => send('update:progress', p));
        send('update:progress', 1);
        const dir = path.join(app.getPath('temp'), 'SurfBar-Update');
        const marker = path.join(dir, 'swap.started'), scriptPath = path.join(dir, 'swap.ps1'), task = 'SurfBarUpdate';
        fs.rmSync(marker, { force: true });
        updater.writeScript(scriptPath, updater.swapScript(process.pid, moves, process.execPath, { marker, task }));
        const how = updater.launchSwap({ spawnSync, spawn, scriptPath, task });
        // only close once the script is alive: otherwise SurfBar would vanish with nothing to start it again
        if (!(await updater.waitForFile(marker, 15000))) {
          try { spawnSync('schtasks.exe', ['/Delete', '/TN', task, '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 }); } catch { /* ignore */ }
          updater.cleanupStaged(process.resourcesPath);
          updating = false;
          send('update:progress', 0);
          throw new Error('Windows no dejó arrancar el instalador de la actualización. SurfBar sigue abierto: reintenta o descárgala desde el sitio.');
        }
        console.log(`quick update ${r.version}: swap script started (${how}), quitting`);
        setTimeout(() => app.quit(), 300);
        return { installing: r.version, quick: true };
      } catch (e) {
        if (!updating) throw e;
        console.error('quick update failed, using the full installer', e.message);
        updater.cleanupStaged(process.resourcesPath);
        send('update:progress', 0);
      }
    }
    // 2) full installer (Electron changed, no patch published, or the patch failed)
    try {
      const dest = path.join(app.getPath('temp'), 'SurfBar-Update', r.asset.name);
      await updater.download((u, o) => goOnline(u, o), r.asset.url, dest, r.asset.size, (p) => send('update:progress', p));
      send('update:progress', 1);
      // the installer closes this copy, installs over it and starts the new version (see surfbar.nsi)
      spawn(dest, ['/S', '/UPDATE'], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => app.quit(), 600);
      return { installing: r.version };
    } catch (e) { updating = false; throw e; }
  });
  h('apps:importTaskbar', () => importTaskbarPins(true));
  // desktop + system care
  h('wall:preview', () => ({ accent: store.settings.accent }));
  h('clean:scan', widget => scanCare(widget === true));
  h('clean:run', ids => cleanCare(ids));
  h('care:cancel', () => { careJob?.abort(); });
  h('care:large', () => withJob(async opt => {
    const roots = await require('./files').roots();
    for (const key of ['downloads','desktop','documents','music','pictures','videos']) roots.push(app.getPath(key));
    largeFiles = await cleaner.largest(roots, opt);
    return { items: largeFiles, cancelled: opt.signal.aborted };
  }));
  h('care:show', file => { if (largeFiles.some(x => x.path === file)) osx.openFiles(path.dirname(file), file); });
  h('care:state', () => ({ turbo: turbo.enabled, history: store.data.careHistory }));
  h('care:metrics', partMetrics);
  h('care:turbo', on => !quitting && turbo.set(on === true));
  h('care:change', (kind, key, value, source) => careChange(kind, key, value, source));
  h('care:undo', id => {
    const log = store.data.careHistory.find(x => x.id === id && x.kind && !x.undone);
    return log ? careChange(log.kind, log.key, log.before, log.source, log) : false;
  });
  h('desk:plan', () => organizer.plan(app.getPath('desktop')));
  h('desk:organize', () => {
    const desktop = app.getPath('desktop');
    const log = organizer.apply(desktop, organizer.plan(desktop));
    store.data.organizeLog = log; store.saveData(true);
    return log.length;
  });
  h('desk:undo', () => { const n = organizer.undo(store.data.organizeLog || []); store.data.organizeLog = []; store.saveData(true); return n; });
  h('desk:canUndo', () => (store.data.organizeLog || []).length);
  // desktop icons view; the first time SurfBar changes it, the original is kept so "Volver a como estaba" works
  const { cleanView } = layout;
  h('canvas:list', async () => { const r = await platform.canvasList(); const d = targetDisplay(); return r ? { x: r.x | 0, y: r.y | 0, wins: Array.isArray(r.wins) ? r.wins : r.wins ? [r.wins] : [], screen: d.bounds } : null; });
  h('canvas:center', async () => platform.canvasCenter(false));
  h('canvas:go', async (dx, dy) => platform.canvasGo(Number(dx) || 0, Number(dy) || 0));
  h('desk:view', async () => { const v = await platform.deskView(); return v ? { ...cleanView(v), saved: !!store.data.deskViewOrig } : null; });
  h('desk:setView', async (v) => {
    if (!store.data.deskViewOrig) { const cur = await platform.deskView(); if (cur) { store.data.deskViewOrig = cleanView(cur); store.saveData(true); } }
    await platform.setDeskView(cleanView(v));
    return platform.deskView();
  });
  h('desk:resetView', async () => {
    const o = store.data.deskViewOrig; if (!o) return false;
    await platform.setDeskView(o); store.data.deskViewOrig = null; store.saveData(true); return true;
  });
  h('tweaks:get', () => platform.tweaks());
  h('tweaks:set', (id, value) => (['transparency', 'animations', 'gameMode'].includes(id) ? platform.setTweak(id, !!value) : false));
  h('fix:dns', () => platform.flushDns());
  // Explorer frozen or icons missing: restart it, then SurfBar sets the taskbar and the Windows key up again
  h('fix:explorer', async () => {
    if (!isWin) return false;
    await new Promise((res) => { const p = spawn('taskkill.exe', ['/F', '/IM', 'explorer.exe'], { windowsHide: true, stdio: 'ignore' }); p.on('exit', res); p.on('error', res); });
    await new Promise((r) => setTimeout(r, 1200));
    spawn('explorer.exe', [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => { if (store.settings.hideTaskbar) applyTaskbar(); else applyWinKey(); applyTrayHost(); }, 5000);
    return true;
  });
  h('startup:list', () => platform.startupList());
  h('startup:set', (source, name, enabled) => platform.startupSet(source, name, !!enabled));
  h('procs:top', () => platform.procsTop());
  h('procs:close', (name, force) => platform.procsClose(String(name), !!force));
  h('power:plans', () => powerPlans());
  h('power:set', key => !turbo.enabled && activatePlan(key));
  h('usb:list', () => platform.usbList());
  h('usb:eject', (letter) => platform.usbEject(String(letter)));
  h('disks:list', async () => {
    const roots = isWin ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => [`${l}:`, `${l}:\\`]) : [['/', '/']];
    const got = await Promise.all(roots.map(([letter, p]) => Promise.race([diskSpace(p), new Promise((r) => setTimeout(r, 4000))]).then((v) => v && { letter, ...v }, () => null)));
    return got.filter(Boolean);
  });
  h('usage:bump', (name) => { if (typeof name !== 'string' || !name || store.settings.privateMode) return false; const u = store.data.usage; u[name] = (u[name] || 0) + 1; store.saveData(); return u[name]; });
  h('usage:get', () => store.data.usage);
  h('snippets:set', (list) => { if (!Array.isArray(list)) return false; store.data.snippets = list.filter((x) => typeof x === 'string').map((x) => x.slice(0, 5000)).slice(0, 50); store.saveData(); return true; });
  h('sys:brightness', async (v) => (v == null ? platform.brightness() : platform.setBrightness(Math.max(0, Math.min(100, Math.round(v))))));
  h('sys:displays', () => screen.getAllDisplays().map((d, i) => ({ id: d.id, label: d.label || `Pantalla ${i + 1}`, primary: d.id === screen.getPrimaryDisplay().id, size: `${d.size.width}×${d.size.height}` })));
  h('sys:accent', windowsAccent);
  h('app:diagnostics', async () => {
    let mem = 0; try { for (const m of app.getAppMetrics()) mem += (m.memory && m.memory.workingSetSize) || 0; } catch { /* unsupported */ }
    const avg = tickMs.length ? Math.round(tickMs.reduce((a, b) => a + b, 0) / tickMs.length) : null;
    return { version: app.getVersion(), electron: process.versions.electron, helper: platform.helperAlive(), tickAvgMs: avg, tickMaxMs: tickMs.length ? Math.max(...tickMs) : null, memoryMB: Math.round(mem / 1024), uptimeMin: Math.round(process.uptime() / 60), taskbarHidden: taskbarApplied, logPath: logFile };
  });
  h('app:openLog', () => shell.showItemInFolder(logFile));
  h('app:changelog', () => {
    try {
      const md = fs.readFileSync(path.join(ASSETS, 'CHANGELOG.md'), 'utf8');
      return { version: app.getVersion(), since: prevVersion, text: updater.changesSince(md, app.getVersion(), prevVersion) };
    } catch { return { version: app.getVersion(), since: prevVersion, text: '' }; }
  });
  h('data:export', async () => {
    holdFocus = true;
    const r = await dialog.showSaveDialog(win, { title: 'Guardar copia de seguridad de SurfBar', defaultPath: path.join(app.getPath('documents'), `SurfBar-respaldo-${todayKey()}.json`), filters: [{ name: 'SurfBar', extensions: ['json'] }] });
    holdFocus = false;
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, backupText());
    return r.filePath;
  });
  h('data:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Restaurar copia de seguridad de SurfBar', properties: ['openFile'], filters: [{ name: 'SurfBar', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return restoreCopy(fs.readFileSync(r.filePaths[0], 'utf8'));
  });
  h('backup:list', () => backups.list());
  h('backup:now', () => backups.save(todayKey(), backupText()));
  h('backup:restore', (name) => restoreCopy(backups.read(String(name))));
  // what SurfBar has written down about you, and forgetting it. The renderer keeps what it removed to put it back on «Deshacer»
  h('known', () => ({ usage: Object.keys(store.data.usage).length, screen: Object.keys(store.data.screen).length, clip: clipHistory.length, sites: [...sites].map(([host, at]) => ({ host, at })).sort((a, b) => b.at - a.at) }));
  h('known:forget', (kind) => { if (!['usage', 'screen'].includes(kind)) throw new Error('bad key'); const was = store.data[kind]; store.data[kind] = {}; store.saveData(true); return was; });
  h('known:putBack', (kind, was) => { if (!['usage', 'screen'].includes(kind) || !was || typeof was !== 'object' || Array.isArray(was)) throw new Error('bad key'); store.data[kind] = { ...was, ...store.data[kind] }; store.saveData(true); return true; });
  h('power:in', (cmd, min) => powerIn(String(cmd || ''), +min));
  h('data:resetAll', async () => {
    backups.save(`${todayKey()} antes de restablecer ${Date.now()}`, backupText());
    store.data.work = cleanWork(null); store.data.alarms = [];
    const s = store.resetAll();
    store.data.events = []; store.data.todos = []; store.data.notes = ''; store.data.snippets = []; store.data.usage = {}; gadgets.clear(); store.saveData(true);
    await applyTaskbar(); registerHotkey(); send('settings', s);
    return s;
  });
  h('sys:peekTaskbar', async () => { if (!isWin) return false; peekUntil = Date.now() + 12000; await platform.taskbarPeek(true); return true; });
  h('sys:power', async (cmd) => {
    const labels = { sleep: 'Suspender', restart: 'Reiniciar', shutdown: 'Apagar', signout: 'Cerrar sesión' };
    if (!labels[cmd]) throw new Error('unknown power command');
    holdFocus = true;
    const r = await dialog.showMessageBox(win, { type: 'question', buttons: [labels[cmd], 'Cancelar'], defaultId: 1, cancelId: 1, title: 'SurfBar', message: `¿${labels[cmd]} la PC?`, detail: cmd === 'sleep' ? '' : 'Guarda tu trabajo antes de continuar.' });
    holdFocus = false;
    if (r.response !== 0 || !isWin) return false;
    runPower(cmd);
    return true;
  });
  h('clip:history', () => clipHistory.slice());
  h('clip:clear', () => { clipHistory.length = 0; clipboard.writeText(''); lastClip = ''; return true; });
  h('net:air', () => web.air(store.settings.city));
  h('net:ping', () => web.ping());
  h('net:ip', () => {
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
    return null;
  });
  h('open:url', (url) => { if (typeof url === 'string' && /^(https?:|ms-settings:|ms-settings-[a-z-]+:|ms-availablenetworks:|ms-windows-store:)/.test(url)) return openWeb(url); return false; });
  h('web:open', (url, o) => openWeb(url ? String(url) : '', o || {}));
  h('web:list', async () => ({ list: browser.list(), system: await browser.systemDefault() }));
  h('web:search', (q) => browser.search(String(q || '').slice(0, 200)));
  h('clip:read', () => clipboard.readText().slice(0, 200000));
  h('clip:write', (text) => { clipboard.writeText(String(text)); return true; });
  h('notify', (title, body) => { if (X.quietNow(store.settings, new Date())) return false; if (Notification.isSupported()) new Notification({ title, body, icon: path.join(ASSETS, 'icon.png'), silent: false }).show(); return true; });
  h('calendar:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Importar calendario (.ics)', properties: ['openFile'], filters: [{ name: 'iCalendar', extensions: ['ics'] }] });
    if (r.canceled || !r.filePaths[0]) return [];
    return parseIcs(fs.readFileSync(r.filePaths[0], 'utf8'));
  });
  h('menu:app', (info) => new Promise((resolve) => {
    const items = [];
    const wins = Array.isArray(info.windows) ? info.windows.slice(0, 12) : [];
    if (wins.length > 1) { for (const w of wins) items.push({ label: String(w.title || 'Ventana').slice(0, 60), click: () => resolve('win:' + w.hwnd) }); items.push({ type: 'separator' }); }
    else if (info.running) items.push({ label: 'Cambiar a la ventana', click: () => resolve('focus') });
    items.push({ label: info.running ? 'Abrir otra ventana' : 'Abrir', click: () => resolve('launch') });
    const web = browser.idOf(info.path) || (browser.list().find((b) => new RegExp(`\\b${b.name}\\b`, 'i').test(info.name || '')) || {}).id;
    if (web) for (const [label, mode] of [['Ventana nueva', 'window'], ['Ventana privada', 'private']]) items.push({ label, click: () => { resolve(null); openWeb('', { id: web, mode }).catch((e) => send('toast', { text: e.message, error: true })); } });
    items.push({ type: 'separator' });
    if (info.pinned) items.push({ label: 'Quitar del dock', click: () => resolve('unpin') });
    else items.push({ label: 'Anclar al dock', click: () => resolve('pin') });
    if (info.path) items.push({ label: 'Mostrar en la carpeta', click: () => resolve('reveal') });
    if (info.running) { items.push({ type: 'separator' }); items.push({ label: 'Cerrar ventana', click: () => resolve('close') }); }
    Menu.buildFromTemplate(items).popup({ window: win, callback: () => setTimeout(() => resolve(null), 50) });
  }));
  h('menu:widget', (info) => new Promise((resolve) => {
    Menu.buildFromTemplate([
      { label: `Quitar «${String(info.label).slice(0, 40)}» del dock`, click: () => resolve('remove') },
      { label: 'Mover a la izquierda', enabled: !info.first, click: () => resolve('left') },
      { label: 'Mover a la derecha', enabled: !info.last, click: () => resolve('right') },
      { type: 'separator' },
      { label: 'Elegir y ordenar widgets…', click: () => resolve('widgets') },
      { label: 'Ajustes de SurfBar…', click: () => resolve('settings') },
    ]).popup({ window: win, callback: () => setTimeout(() => resolve(null), 50) });
  }));
  h('menu:dock', () => new Promise((resolve) => {
    const s = store.settings;
    Menu.buildFromTemplate([
      { label: 'Ajustes de SurfBar…', click: () => resolve('settings') },
      { label: 'Widgets…', click: () => resolve('widgets') },
      { label: 'Anclar una app…', click: () => resolve('pick') },
      { type: 'separator' },
      { label: 'Ocultar la barra de Windows', type: 'checkbox', checked: s.hideTaskbar, enabled: isWin, click: (m) => { updateSettings({ hideTaskbar: m.checked }); resolve(null); } },
      { label: 'Dock arriba', type: 'checkbox', checked: s.position === 'top', click: (m) => { updateSettings({ position: m.checked ? 'top' : 'bottom' }); resolve(null); } },
      { type: 'separator' },
      { label: 'Restaurar la barra de Windows y salir', enabled: isWin && s.hideTaskbar, click: async () => { await restoreTaskbar(); updateSettings({ hideTaskbar: false }); app.quit(); } },
      { label: 'Salir de SurfBar', click: () => app.quit() },
    ]).popup({ window: win, callback: () => setTimeout(() => resolve(null), 50) });
  }));
  // desktop gadgets (1.5)
  h('gadgets:list', () => gadgets.list());
  h('gadget:add', (type, opts) => gadgets.add(String(type), opts));
  h('gadget:remove', (id) => gadgets.remove(String(id)));
  h('gadget:clear', () => { gadgets.clear(); return true; });
  // desktop themes (1.14): lay a theme out on the gadgets' screen; returns the gadgets that were there (undo)
  h('gadgets:theme', (name) => {
    if (!C.DESK_THEMES[name]) throw new Error('Ese tema de escritorio no existe');
    return gadgets.replaceAll(C.deskLayout(name, screen.getPrimaryDisplay().workArea));
  });
  h('gadgets:replace', (list) => { gadgets.replaceAll(list); return true; });
  // Claude Code usage (1.14): read from the local logs only, at most once a minute
  h('claude:usage', () => claudeUsage.get().catch(() => ({ available: false })));
  h('gadget:get', (id) => gadgets.record(String(id)));
  h('gadget:set', (id, patch) => gadgets.setOpts(String(id), patch));
  h('gadget:resize', (id, size) => { if (['s', 'm', 'l'].includes(size)) gadgets.resize(String(id), size); return true; });
  h('gadget:menu', async (id, extra) => { const r = await gadgets.menu(String(id), extra); if (r === 'settings') { openPanel('settings', { tab: 'gadgets' }); return null; } return r; });
  h('gadget:pickFolder', (id) => gadgets.pickFolder(String(id)));
  h('gadget:folder', (folder) => gadgets.folderList(typeof folder === 'string' ? folder : ''));
  h('gadget:reveal', (p) => { if (typeof p === 'string' && p) shell.openPath(p); return true; });
  h('gadget:photo', (folder, index, width) => gadgets.photoAt(typeof folder === 'string' ? folder : '', +index || 0, Math.max(120, Math.min(1600, +width || 600))));
  h('gadget:openPanel', (name) => { if (typeof name === 'string' && /^[a-z]{2,20}$/.test(name)) openPanel(name); return true; });
  // 1.6: tray icons, sound devices, devices, graphics, printers, network
  h('tray:list', () => trayIcons);
  h('tray:click', (key, button) => (trayOn ? platform.trayClick(String(key), ['left', 'right', 'double', 'middle'].includes(button) ? button : 'left') : false));
  h('audio:devices', () => platform.audioDevices());
  h('audio:default', async (id) => { if (typeof id !== 'string' || !id.startsWith('{')) throw new Error('Dispositivo no válido'); await platform.audioDefault(id); setTimeout(tick, 200); return true; });
  h('audio:mixer', () => platform.mixer());
  h('audio:mixerSet', (pid, patch) => platform.mixerSet(Math.round(+pid), { volume: patch && patch.volume != null ? Math.max(0, Math.min(100, Math.round(+patch.volume))) : null, mute: patch && patch.mute != null ? !!patch.mute : null }));
  h('mic:volume', (v) => (v == null ? platform.micVolume() : platform.setMicVolume(Math.max(0, Math.min(100, Math.round(+v))))));
  h('devices:list', () => platform.devices());
  h('devices:props', (id) => { if (!validDeviceId(id)) throw new Error('Dispositivo no válido'); return platform.deviceProps(id); });
  // the same Properties window Device Manager opens (driver, events, details)
  h('devices:open', (id) => { if (!isWin || !validDeviceId(id)) return false; return run('rundll32.exe', ['devmgr.dll,DeviceProperties_RunDLL', '/DeviceID', id]); });
  h('bt:list', () => platform.bluetooth());
  h('gpu:list', () => platform.gpus());
  h('gpu:tools', () => gpuTools());
  h('printers:list', () => platform.printers());
  h('printers:default', (name) => platform.setDefaultPrinter(String(name)));
  h('printers:queue', (name) => { if (!isWin || typeof name !== 'string' || /["\r\n]/.test(name)) return false; return run('rundll32.exe', ['printui.dll,PrintUIEntry', '/o', '/n', name]); });
  h('net:info', async () => {
    let info = null; try { info = await platform.netInfo(); } catch { info = null; }
    const ifaces = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (!a.internal && a.family === 'IPv4') ifaces.push({ name, ip: a.address, mac: a.mac });
    return { ...(info || {}), ifaces };
  });
  h('wifi:list', async () => { try { return { ok: true, list: await platform.wifiList() }; } catch (e) { return { ok: false, error: cleanErr(e), list: [] }; } });
  h('wifi:connect', async (ssid, password) => { const r = await platform.wifiConnect(String(ssid || ''), password ? String(password) : ''); return { ok: r === 'Success', status: r }; });
  h('wifi:disconnect', () => platform.wifiDisconnect());
  h('app:hide', () => { manualHidden = true; win.hide(); setTimeout(() => { manualHidden = false; }, 1000 * 60 * 60); return true; });
  ipcMain.on('renderer:ready', () => { rendererReady = true; });
  ipcMain.on('renderer:error', (_e, msg) => { rendererErrors.push(String(msg).slice(0, 500)); });
}
let rendererReady = false;

// ---------------------------------------------------------------- animated wallpaper (window behind the desktop icons)
let wallWin = null, wallPaused = false, gallery = null;
const wallSize = () => { const d = targetDisplay(), k = Math.min(1, 3840 / (d.bounds.width * d.scaleFactor)); return { w: Math.round(d.bounds.width * d.scaleFactor * k), h: Math.round(d.bounds.height * d.scaleFactor * k) }; };
// the picture picked in the gallery, or null when the desktop shows something else
function galleryPath() {
  const w = store.settings.wallpaper;
  if (!isWin || !gallery || !w.enabled || w.style !== 'gallery') return null;
  const z = wallSize(); return gallery.fileOf(w.pic, z.w, z.h);
}
const onBattery = () => { try { return powerMonitor.isOnBatteryPower(); } catch { return false; } };
function setWallPaused(v) {
  if (!wallWin || wallWin.isDestroyed() || v === wallPaused) return;
  wallPaused = v; wallWin.webContents.send('wall:pause', v);
}
function wallRect() {
  const d = targetDisplay();
  const phys = screen.dipToScreenRect(null, d.bounds);
  const all = screen.getAllDisplays().map((x) => screen.dipToScreenRect(null, x.bounds));
  const minX = Math.min(...all.map((r) => r.x)), minY = Math.min(...all.map((r) => r.y));
  return { x: phys.x - minX, y: phys.y - minY, w: phys.width, h: phys.height };
}
async function applyWallpaper() {
  const w = store.settings.wallpaper;
  if (!w.enabled || !isWin) {
    if (wallWin && !wallWin.isDestroyed()) {
      const hwnd = Number(wallWin.getNativeWindowHandle().readBigUInt64LE(0));
      wallWin.destroy(); wallWin = null;
      try { await platform.desktopDetach(hwnd); } catch { /* repaint best effort */ }
    }
    watchWallpaper(); // glass and colors go back to the Windows wallpaper
    if (w.enabled && !isWin) send('toast', { text: 'El fondo animado solo funciona en Windows', error: true });
    return;
  }
  // Wait for the final picture before showing a window or sending a fallback image.
  if (w.style === 'gallery' && w.pic.startsWith('art:') && !galleryPath()) {
    send('gallery:need', { id: w.pic.slice(4), ...wallSize() });
    return;
  }
  if (!wallWin || wallWin.isDestroyed()) {
    const d = targetDisplay();
    wallWin = new BrowserWindow({
      x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, show: false, frame: false, skipTaskbar: true, focusable: false,
      resizable: false, movable: false, hasShadow: false, backgroundColor: '#05081a', title: 'SurfBar Wallpaper',
      webPreferences: { preload: path.join(__dirname, 'preload-wall.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    wallWin.setIgnoreMouseEvents(true);
    await wallWin.loadFile(path.join(__dirname, 'renderer', 'wallpaper.html'));
    const hwnd = Number(wallWin.getNativeWindowHandle().readBigUInt64LE(0));
    let ok = false;
    try { ok = await platform.desktopAttach({ hwnd, ...wallRect() }); } catch (e) { console.error('wallpaper attach', e.message); }
    if (!ok) { wallWin.destroy(); wallWin = null; send('toast', { text: 'Windows no permitió poner el fondo animado detrás de los iconos', error: true }); updateSettings({ wallpaper: { ...w, enabled: false } }); return; }

    wallImageStamp = ''; wallSongSig = ''; // a new window has no picture yet
    wallPaused = false; pauseDesktop();
  }
  const now = store.settings.wallpaper; // it may have changed while the window was opening
  if (now.style === 'gallery' && !galleryPath()) {
    if (now.pic.startsWith('art:')) send('gallery:need', { id: now.pic.slice(4), ...wallSize() }); // drawn once per screen size, then kept
    else { send('toast', { text: 'Esa imagen ya no está en tu galería', error: true }); updateSettings({ wallpaper: O.chooseWall(now, { style: 'photo', pic: '' }) }); return; }
  }
  wallSettings(); wallSong();
  if (now.style === 'photo' || now.style === 'gallery') sendWallImage();
  if (!wallWin.isVisible()) wallWin.showInactive();
  watchWallpaper();
}

// "Tu fondo": the Windows wallpaper itself, drawn by the animated wallpaper (so the visualizer can go on top)
let wallImageStamp = '';
function sendWallImage(force, cached) {
  if (!wallWin || wallWin.isDestroyed()) return;
  const p = cached ? watchedPath : wallpaperPath(); if (!p) { wallWin.webContents.send('wall:image', null); return; }
  const stamp = p + '|' + (cached ? wallSeen : wallpaperStamp());
  if (!force && stamp === wallImageStamp) return;
  wallImageStamp = stamp;
  try {
    const img = cached || nativeImage.createFromPath(p);
    if (img.isEmpty()) { wallWin.webContents.send('wall:image', null); return; }
    const d = targetDisplay(), width = Math.min(img.getSize().width, Math.round(d.bounds.width * d.scaleFactor), 3840);
    wallWin.webContents.send('wall:image', img.resize({ width, quality: 'good' }).toJPEG(90).toString('base64'));
  } catch (e) { console.warn('wallpaper image', e.message); }
}
function wallpaperStamp() { try { const p = wallpaperPath(); return p ? fs.statSync(p).mtimeMs : 0; } catch { return 0; } }

// Colors from the wallpaper: one strong hue becomes the accent; the dock and panels take a dark tint of it.
let wallColorsStamp = 0;
function applyWallColors(force, announce, cached) {
  const s = store.settings;
  if (!s.wallColors) return null;
  const p = cached ? watchedPath : wallpaperPath();
  if (!p) { if (announce) send('toast', { text: 'No encontré tu fondo de pantalla de Windows', error: true }); return null; }
  const stamp = cached ? wallSeen : wallpaperStamp();
  if (!force && stamp === wallColorsStamp) return null;
  wallColorsStamp = stamp;
  let pal = null;
  try { const img = cached || nativeImage.createFromPath(p); if (!img.isEmpty()) pal = C.paletteFromPixels(img.resize({ width: 120, quality: 'good' }).toBitmap()); } catch (e) { console.warn('wallpaper colors', e.message); }
  if (!pal || !pal.accent) { if (announce) send('toast', { text: 'Tu fondo casi no tiene color: dejé el acento como estaba' }); return null; }
  const next = { accent: pal.accent, surface: pal.surface, panel: pal.panel };
  if (JSON.stringify(next) !== JSON.stringify(s.wallPalette) || s.accent !== pal.accent) updateSettings({ accent: pal.accent, wallPalette: next }, { automatic: true });
  return next;
}
let wallSeen = 0, watchedPath = '';
async function checkWallpaper() {
  if (!watchedPath || !isWin) return;
  const p = watchedPath;
  const stamp = await fs.promises.stat(p).then(s => s.mtimeMs, () => 0);
  if (p !== watchedPath || stamp === wallSeen) return;
  const data = await fs.promises.readFile(p).catch(() => null);
  if (p !== watchedPath || !data) return;
  wallSeen = stamp;
  const img = nativeImage.createFromBuffer(data);
  if (img.isEmpty()) return;
  sendGlass(img);
  applyWallColors(false, false, img);
  if (store.settings.wallpaper.enabled && ['photo','gallery'].includes(store.settings.wallpaper.style)) sendWallImage(true, img);
}
function watchWallpaper() {
  watchedPath = wallpaperPath() || (isWin ? path.join(process.env.APPDATA || '', 'Microsoft/Windows/Themes/TranscodedWallpaper') : '');
  const st = wallpaperStamp();
  if (st === wallSeen) return;
  wallSeen = st;
  sendGlass();
  applyWallColors();
  if (store.settings.wallpaper.enabled && ['photo', 'gallery'].includes(store.settings.wallpaper.style)) sendWallImage();
}

// ---------------------------------------------------------------- Liquid: music from lukoffmon.github.io/LiquidBrush
// The library comes from Liquid's public lists; songs play in a hidden window created on the first play.
function createLiquidWindow(onEvt) {
  let pending = [], ready = false;
  liquidWin = new BrowserWindow({
    show: false, width: 320, height: 200, skipTaskbar: true, focusable: false, title: 'SurfBar · Liquid',
    webPreferences: { preload: path.join(__dirname, 'preload-liquid.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  const wc = liquidWin.webContents;
  ipcMain.removeAllListeners('liquid:evt');
  ipcMain.on('liquid:evt', (e, v) => {
    if (!liquidWin || liquidWin.isDestroyed() || e.sender !== liquidWin.webContents) return;
    if (v && v.type === 'ready') { ready = true; for (const c of pending) wc.send('liquid:audio', c); pending = []; }
    onEvt(v);
  });
  wc.on('render-process-gone', (_e, d) => { if (d && d.reason === 'clean-exit') return; onEvt({ type: 'gone' }); }); // the player opens a new one and goes on
  liquidWin.loadFile(path.join(__dirname, 'renderer', 'liquid.html'));
  return {
    send: (c) => { if (!liquidWin || liquidWin.isDestroyed()) return; if (ready) wc.send('liquid:audio', c); else pending.push(c); },
    destroy: () => { try { if (liquidWin && !liquidWin.isDestroyed()) liquidWin.destroy(); } catch { /* ignore */ } liquidWin = null; },
  };
}

// Liquid state for the dock and gadgets: the player plus who is signed in (never any token)
const liquidState = () => { const s = player.state(); return { ...s, fav: !!(s.track && isFavorite(s.track.id)), account: account ? account.summary() : null }; };
// The account may keep a song under an older id: every id that means this song counts as the same one.
let favCache = { list: null, lib: null, set: new Set() };
function isFavorite(id) {
  const list = account && account.connected ? account.data().favorites || [] : [];
  if (favCache.list !== list || favCache.lib !== liquid.stamp()) favCache = { list, lib: liquid.stamp(), set: new Set([...list, ...liquid.resolve(list)]) };
  return favCache.set.has(id);
}
function setFavorite(id, on) {
  const same = on ? [id] : [id, ...(account.data().favorites || []).filter((x) => liquid.resolve([x])[0] === id)];
  return account.favorite([...new Set(same)], on);
}
// Songs of your account that are not in Liquid's public library (your laptop's, or found outside Liquid)
function accountOutside() {
  if (!account.connected || !liquid.loaded) return 0;
  const acc = account.data(), ids = new Set([...(acc.favorites || []), ...(acc.playlists || []).flatMap((p) => p.ids || [])]);
  let n = 0; for (const id of ids) if (!liquid.resolve([id]).length) n++;
  return n;
}

// Your account's playlists ("Favoritas" first), with ids resolved against the current library
function accountPlaylists() {
  const acc = account && account.connected ? account.data() : null;
  if (!acc) return [];
  const cover = (ids) => { const t = liquid.track(ids[0] || ''); return t ? t.c : ''; };
  const out = [];
  const fav = liquid.resolve(acc.favorites || []);
  if (fav.length) out.push({ id: 'acc:fav', name: 'Tus favoritas', emoji: '♥', color: '', ids: fav.slice().reverse(), cover: cover(fav.slice(-1)) });
  for (const p of acc.playlists || []) { const ids = liquid.resolve(p.ids); if (ids.length) out.push({ id: 'acc:' + p.id, name: p.name, emoji: p.emoji, color: p.color, ids, cover: cover(ids) }); }
  return out;
}
const findPlaylist = (id) => (id.startsWith('acc:') ? accountPlaylists().find((p) => p.id === id) : liquid.playlist(id)) || null;

function setupLiquid() {
  song = createSong({
    nativeImage, paletteFromPixels: C.paletteFromPixels, sysArt: () => platform.mediaArt(), fetchImpl: (u, o) => goOnline(u, o),
    wantLyrics: () => store.settings.lyrics, broadcast: (s) => { send('song', s); wallSong(); },
  });
  liquid = createLiquid({ fetchImpl: (u, o) => goOnline(u, o), dir: app.getPath('userData') });
  if (!store.data.liquid || typeof store.data.liquid !== 'object') store.data.liquid = {};
  player = createLiquidPlayer({
    liquid,
    data: store.data.liquid,
    save: (now) => store.saveData(now),
    broadcast: () => { send('liquid', liquidState()); songTick(); },
    online: () => net.isOnline(),
    log: (t) => console.warn('Liquid player:', t),
    createWindow: createLiquidWindow,
    // Liquid takes over: pause whatever else was playing (never SurfBar's own session)
    onPlayStart: () => { if (lastMedia && lastMedia.playing && !/surfbar/i.test(String(lastMedia.app || ''))) platform.mediaCmd('pause').catch(() => {}); },
  });
  if (!store.data.liquidAccount || typeof store.data.liquidAccount !== 'object') store.data.liquidAccount = {};
  // the hidden sync window: gives the preload the hearts to add, and skips pictures and audio it will not show
  let syncWc = 0, syncMarks = {};
  ipcMain.on('liquid:pending', (e) => { e.returnValue = e.sender.id === syncWc ? syncMarks : {}; });
  session.fromPartition(LIQUID_PARTITION).webRequest.onBeforeRequest((d, cb) => cb({ cancel: blockedOffline(d.url) || d.webContentsId === syncWc && ['image', 'media', 'font'].includes(d.resourceType) }));
  account = createLiquidAccount({
    BrowserWindow, session, shell, site: LIQUID_SITE, online: () => net.isOnline(), preload: path.join(__dirname, 'preload-liquid-web.js'),
    onHidden: (w, marks) => { syncWc = w.webContents.id; syncMarks = marks; },
    data: store.data.liquidAccount,
    save: () => store.saveData(),
    onChange: () => send('liquid', liquidState()),
    // "continúa donde lo dejaste" from your account when SurfBar has nothing loaded yet
    onSynced: async (acc) => {
      if (!acc || !acc.resume || player.state().track) return;
      await liquid.ready().catch(() => null);
      const [id] = liquid.resolve([acc.resume.id]);
      if (id) player.restore(liquid.track(id), acc.resume.time);
    },
  });
  setTimeout(() => account.autoSync(), 20000);
  setInterval(() => { if (store.settings.liquid) account.autoSync(); }, 2 * 60 * 1000); // it decides by itself whether it is time
  // library warm-up in the background, so the first search or play is instant
  setTimeout(() => { if (store.settings.liquid) liquid.ready().then(() => send('liquid', liquidState())).catch((e) => console.warn('Liquid library', e.message)); }, 5000);
}

// ---------------------------------------------------------------- glass: the wallpaper, blurred, behind the dock
const wallpaperPath = () => galleryPath() || windowsWallpaper();
function windowsWallpaper() {
  if (!isWin) return null;
  try {
    const p = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
    if (fs.existsSync(p)) return p;
  } catch { /* none */ }
  return null;
}
function sendGlass(cached) {
  if (!win || win.isDestroyed()) return;
  const s = store.settings;
  if (!s.glass) { send('glass', null); if (osx) osx.setGlass(null); return; }
  const p = cached ? watchedPath : wallpaperPath();
  let url = null;
  try {
    if (p) { const img = cached || nativeImage.createFromPath(p); if (!img.isEmpty()) url = 'data:image/jpeg;base64,' + img.resize({ width: 1280 }).toJPEG(82).toString('base64'); } // sharp enough for glass with little blur
  } catch { url = null; }
  let own = null;
  if (!cached && galleryPath()) { try { const q = windowsWallpaper(), img = q && nativeImage.createFromPath(q); own = img && !img.isEmpty() ? img.resize({ width: 240 }).toDataURL() : null; } catch { own = null; } }
  const d = targetDisplay(), b = win.getBounds();
  const g = { url, own, screenW: d.bounds.width, screenH: d.bounds.height, offsetX: b.x - d.bounds.x, offsetY: b.y - d.bounds.y };
  send('glass', g); if (osx) osx.setGlass(g);
}

// ---------------------------------------------------------------- power plans (powercfg)
const PLANS = { balanced: '381b4222-f694-41f0-9685-ff5bb260df2e', high: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', saver: 'a1841308-3334-4fc9-8f63-a17a2d0f9b03' };
function powercfg(args) {
  return new Promise((resolve) => {
    const p = spawn('powercfg.exe', args, { windowsHide: true });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('error', () => resolve('')); p.on('exit', () => resolve(out));
  });
}
async function powerPlans() {
  if (!isWin) return { active: null, plans: [] };
  const list = await powercfg(['/list']);
  const plans = [...list.matchAll(/([0-9a-f]{8}-[0-9a-f-]{27})\s+\(([^)]+)\)(\s*\*)?/gi)].map((m) => ({ guid: m[1].toLowerCase(), name: m[2].trim(), active: !!m[3] }));
  return { active: (plans.find((p) => p.active) || {}).guid || null, plans };
}

// ---------------------------------------------------------------- diagnostic log (userData/surfbar.log, rotated at 1 MB)
let logFile = '';
function setupLog() {
  logFile = path.join(app.getPath('userData'), 'surfbar.log');
  const write = (level, args) => {
    try {
      if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, logFile + '.1');
      fs.appendFileSync(logFile, `${new Date().toISOString()} ${level} ${args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`);
    } catch { /* logging must never break the app */ }
  };
  for (const [k, level] of [['error', 'ERROR'], ['warn', 'WARN']]) { const orig = console[k].bind(console); console[k] = (...a) => { write(level, a); orig(...a); }; }
  write('INFO', [`SurfBar ${app.getVersion()} start · Electron ${process.versions.electron} · ${process.platform}`]);
}
const rendererErrors = [];

function cmpVer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}

// Quick-update plan, or null when the full installer is needed. The portable build always uses the full path
// (its files live in a temporary folder that is recreated on every start).
async function patchPlan(r) {
  if (!isWin || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_DIR || !r.hasPatch) return null;
  try {
    const res = await goOnline(r.assets['surfbar-update.json'].url, { headers: { 'User-Agent': 'SurfBar-Updater' } });
    if (!res.ok) return null;
    return updater.planPatch(await res.json(), r, updater.runtimeOf(process.versions.electron));
  } catch { return null; }
}

// ---------------------------------------------------------------- self-test (CI on real Windows)
async function selfTest(outFile) {
  const report = { platform: process.platform, version: app.getVersion(), steps: {} };
  const step = async (name, fn) => {
    const t0 = Date.now();
    try { const v = await fn(); report.steps[name] = { ok: true, ms: Date.now() - t0, info: v }; } catch (e) { report.steps[name] = { ok: false, ms: Date.now() - t0, error: String(e && e.message || e) }; }
  };
  await step('helper.start', () => platform.start().then(() => 'started'));
  await step('tick', async () => { const t = await platform.tick({}); return { windows: Array.isArray(t.windows) ? t.windows.length : t.windows ? 1 : 0, volume: t.volume, fullscreen: t.fullscreen, net: !!t.net }; });
  await step('apps', async () => { const a = await listApps(true); if (!a.length) throw new Error('no apps'); return { count: a.length, sample: a.slice(0, 5).map((x) => x.name) }; });
  await step('icon', async () => { const a = (appsCache || []).find((x) => x.appId || x.lnk); const d = await iconFor(a || {}); if (!d) throw new Error('no icon'); return { app: a && a.name, bytes: d.length }; });
  await step('toggles', () => platform.toggles());
  await step('taskbar.get', () => platform.taskbarGet());
  await step('media', () => platform.media());
  await step('liquid', async () => {
    // Liquid's lists and catalog download and turn into a playable library (network: not a critical step)
    const l = await liquid.ready(true);
    if (!l || !l.tracks.length) throw new Error('Liquid sin canciones');
    const bad = l.tracks.slice(0, 50).filter((t) => !/^https:\/\//.test(t.u));
    if (bad.length) throw new Error(`${bad.length} canciones sin URL válida`);
    return `${l.tracks.length} canciones, ${l.playlists.length} playlists`;
  });
  await step('taskbar.pins', async () => { const p = await platform.taskbarPins(); return { count: Array.isArray(p) ? p.length : p ? 1 : 0 }; });
  await step('winkey', async () => { if (!isWin) return 'n/a'; const on = await platform.winKey(true); await platform.winKey(false); if (!on) throw new Error('hook not installed'); return 'hook ok'; });
  await step('taskbar.hide', async () => {
    if (!isWin) return 'n/a';
    const st = await platform.taskbarGet();
    if (!st || !st.visible) return 'no Windows taskbar in this session';
    // hide the real taskbar like a user would, run as normal for 6 s, count display events (the old loop flooded them)
    let events = 0;
    const count = () => { events++; };
    watchDisplays(); screen.on('display-metrics-changed', count);
    store.setSettings({ hideTaskbar: true });
    try {
      await applyTaskbar();
      const t0 = Date.now(); let ticks = 0, slowest = 0;
      while (Date.now() - t0 < 6000) { const a = Date.now(); await tick(); slowest = Math.max(slowest, Date.now() - a); ticks++; await new Promise((r) => setTimeout(r, 1000)); }
      const hidden = !(await platform.taskbarGet()).visible;
      if (events > 4) throw new Error(`feedback loop: ${events} display events in 6 s`);
      if (!hidden) throw new Error('Windows taskbar did not stay hidden');
      return { events, ticks, slowestTickMs: slowest };
    } finally {
      screen.removeListener('display-metrics-changed', count); screen.removeListener('display-metrics-changed', onDisplayChange);
      await restoreTaskbar(); store.setSettings({ hideTaskbar: false });
    }
  });
  // the bar stays at the edge and no window is left under it, whatever happens to the work area
  await step('nothing.cut', async () => {
    if (!isWin) return 'n/a';
    if (!(await platform.taskbarGet()).visible) return 'no Windows taskbar in this session';
    const nap = ms => new Promise(r => setTimeout(r, ms)), seen = [], frames = [];
    const start = fs.statSync(logFile).size;
    const script = `
      Add-Type -AssemblyName System.Windows.Forms
      $f = New-Object Windows.Forms.Form
      $f.StartPosition = 'Manual'
      $f.SetBounds(200, 0, 500, 300)
      $m = New-Object Windows.Forms.Form
      $m.StartPosition = 'Manual'
      $m.SetBounds(100, 50, 600, 400)
      $m.WindowState = 'Maximized'
      $t = New-Object Windows.Forms.Timer
      $t.Interval = 300
      $t.Add_Tick({ [Console]::WriteLine(('{0},{1}' -f $f.Top,$m.Handle.ToInt64())) })
      $f.Add_Shown({ $m.Show(); $t.Start() })
      [void]$f.ShowDialog()`;
    const probe = require('child_process').execFile('powershell.exe', ['-NoProfile', '-Command', script], { windowsHide: false });
    let title, hwnd;
    require('readline').createInterface({ input: probe.stdout }).on('line', line => {
      if (/^-?\d+,\d+$/.test(line)) [title, hwnd] = line.split(',').map(Number);
    });
    const was = store.settings.os;
    try {
      for (let i = 0; i < 60 && !hwnd; i++) await nap(250);
      if (!hwnd) throw new Error('missing maximized probe');
      store.setSettings({ hideTaskbar: true, os: { ...was, topbar: true } });
      await applyTaskbar();
      for (let i = 0; i < 6; i++) {
        if (i === 3) await platform.taskbarRecompute();
        workCheckedAt = 0; await tick(); await nap(900);
        const bar = osx.barBounds(), area = barSpace();
        seen.push(bar.y);
        if (bar.y !== area.outer.y || bar.y + BAR_H > area.work.y) throw new Error('bar overlaps work area ' + seen);
        if (i === 2 || i === 5) {
          const frame = await platform.taskbarProbe(hwnd);
          if (frame?.length !== 8 || frame.slice(0,4).some((v,j) => v !== frame[j+4]) || String(frame.slice(4)) !== String(space.slice(4,8))) throw new Error('frame / work mismatch ' + frame);
          frames.push(frame);
        }
      }
      if (title < barSpace().work.y) throw new Error('title under bar ' + title);
      if (/work area keeps being reset/i.test(fs.readFileSync(logFile).subarray(start).toString())) throw new Error('work area reset loop');
      return { bar: seen, frames, title };
    } finally { probe.kill(); await restoreTaskbar(); store.setSettings({ hideTaskbar: false, os: was }); osx.layout(); }
  });
  await step('tray', async () => {
    if (!isWin) return 'n/a';
    const ok = await platform.trayStart();
    if (!ok) throw new Error('tray window not created');
    await new Promise((r) => setTimeout(r, 3000));
    const list = await platform.trayList();
    await platform.trayStop();
    return { icons: list.length };
  });
  await step('audio.devices', async () => { const d = await platform.audioDevices(); return { out: d.out.length, in: d.in.length }; });
  await step('mixer', async () => ({ sessions: (await platform.mixer()).length }));
  await step('devices', async () => { const l = await platform.devices(); if (isWin && !l.length) throw new Error('no devices'); return { count: l.length, problems: l.filter((d) => d.problem).length }; });
  await step('gpu', async () => (await platform.gpus()).map((g) => g.name));
  await step('printers', async () => ({ count: (await platform.printers()).length }));
  await step('net.info', () => platform.netInfo());
  await step('files', async () => { await files.build(5000); return { indexed: files.items.length }; });
  await step('clean.scan', async () => { const r = await cleaner.scanAsync(cleaner.targets(process.env, app.getPath('userData'))); return r.map((x) => `${x.id}:${x.files}`).join(' '); });
  await step('desk.plan', async () => { const p = organizer.plan(app.getPath('desktop')); return { loose: p.moves.length }; });
  // PowershellSurf: the native console is really in this build and answers
  await step('console', async () => {
    if (!isWin) return 'n/a';
    const { createTerminals } = require('./terminal'), T = createTerminals(); let out = '';
    try {
      T.open('t', app.getPath('temp'), 100, 30, (ev, v) => { if (ev === 'data') { out += v; T.seen('t', v.length); } });
      for (let i = 0; i < 150 && !out.includes('limpiadns'); i++) await new Promise((r) => setTimeout(r, 200));
      if (!out.includes('limpiadns')) throw new Error('no banner: ' + out.slice(-200)); return { chars: out.length };
    } finally { T.closeAll(); }
  });
  // desktop view and quick tweaks are read only here: the self-test never changes the PC
  await step('desk.view', async () => { const v = await platform.deskView(); if (!v || !v.size) throw new Error('no desktop list view'); return v; }, false);
  await step('tweaks', async () => { const t = await platform.tweaks(); if (!t || typeof t.animations !== 'boolean') throw new Error('no tweaks'); return t; }, false);
  await step('fullscreen.rule', async () => { const t = await platform.tick({}); return { fullscreen: !!(t && t.fullscreen) }; }, false);
  await step('startup.list', async () => { const l = await platform.startupList(); return { count: Array.isArray(l) ? l.length : l ? 1 : 0 }; });
  await step('procs.top', async () => { const l = await platform.procsTop(); const n = Array.isArray(l) ? l.length : l ? 1 : 0; if (isWin && !n) throw new Error('no processes'); return { count: n }; });
  await step('wallpaper', async () => {
    if (!isWin) return 'n/a';
    store.setSettings({ wallpaper: { ...store.settings.wallpaper, enabled: true } });
    try { await applyWallpaper(); const ok = !!(wallWin && !wallWin.isDestroyed()); return ok ? 'attached behind the icons' : 'not available in this session'; }
    finally { store.setSettings({ wallpaper: { ...store.settings.wallpaper, enabled: false } }); await applyWallpaper(); }
  });
  await step('gadgets', async () => {
    const g = gadgets.add('clock');
    const t0 = Date.now();
    while (Date.now() - t0 < 10000 && !rendererErrors.length) { const r = gadgets.record(g.id); if (r) break; await new Promise((r) => setTimeout(r, 200)); }
    await new Promise((r) => setTimeout(r, 1500));
    const n = gadgets.count(); gadgets.remove(g.id);
    if (rendererErrors.length) throw new Error(rendererErrors.join(' | '));
    return { opened: n };
  });
  await step('update.swap', async () => {
    if (!isWin) return 'n/a';
    // runs the real quick-update swap script against a throwaway folder
    const rfs = require('original-fs'); // real files, even when the name ends in .asar
    const dir = rfs.mkdtempSync(path.join(os.tmpdir(), 'surf-swap-'));
    const target = path.join(dir, "app's.asar"), staged = target + '.download';
    rfs.writeFileSync(target, 'OLD'); rfs.writeFileSync(staged, 'NEW');
    const waiter = spawn('ping.exe', ['-n', '2', '127.0.0.1'], { stdio: 'ignore', windowsHide: true });
    // same path as a real update: script file, launched outside our process tree, handshake through a marker
    const marker = path.join(dir, 'swap.started'), scriptPath = path.join(dir, 'swap.ps1'), task = 'SurfBarSelfTestSwap';
    updater.writeScript(scriptPath, updater.swapScript(waiter.pid, [[staged, target]], path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe'), { marker, task }));
    const how = updater.launchSwap({ spawnSync, spawn, scriptPath, task });
    if (!(await updater.waitForFile(marker, 20000))) throw new Error(`swap script never started (${how})`);
    const t0 = Date.now();
    while ((rfs.readFileSync(target, 'utf8') !== 'NEW' || rfs.existsSync(staged)) && Date.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 200));
    const now = rfs.readFileSync(target, 'utf8');
    const left = rfs.existsSync(staged);
    await new Promise((r) => setTimeout(r, 1500)); // let the script delete its task
    rfs.rmSync(dir, { recursive: true, force: true });
    if (now !== 'NEW' || left) throw new Error(`swap failed via ${how} (content ${now}, staged left: ${left})`);
    return `swapped (${how})`;
  });
  await step('renderer', async () => {
    const t0 = Date.now();
    while (!rendererReady && Date.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200));
    if (!rendererReady) throw new Error('renderer not ready');
    if (rendererErrors.length) throw new Error(rendererErrors.join(' | '));
    return 'ready';
  });
  await step('capture', async () => {
    await new Promise((r) => setTimeout(r, 2500));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(outFile.replace(/\.json$/i, '') + '.png', img.toPNG());
    if (rendererErrors.length) throw new Error(rendererErrors.join(' | '));
    return img.getSize();
  });
  const critical = ['helper.start', 'tick', 'apps', 'icon', 'renderer', 'gadgets', 'taskbar.pins', 'winkey', 'update.swap', 'taskbar.hide', 'nothing.cut', 'clean.scan', 'desk.plan', 'procs.top', 'tray', 'devices'];
  report.ok = critical.every((k) => report.steps[k] && report.steps[k].ok);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  quitting = true;
  app.exit(report.ok ? 0 : 1);
}

// ---------------------------------------------------------------- boot
// Remembers which version ran last: any update (quick, full installer or by hand) is noticed on the next start
function checkVersionChange() {
  const f = path.join(app.getPath('userData'), 'last-version.txt');
  let prev = ''; try { prev = fs.readFileSync(f, 'utf8').trim(); } catch { /* first start with this file */ }
  const cur = app.getVersion();
  if (/^\d+\.\d+\.\d+$/.test(prev) && updater.cmpVer(prev, cur) < 0) { justUpdated = true; prevVersion = prev; }
  if (prev !== cur) { try { fs.writeFileSync(f, cur); } catch { /* read-only profile */ } }
}

// A Windows notification on top of the "Novedades" panel, so the update never goes unnoticed
function announceUpdate() {
  if (!justUpdated || selfTestOut || !Notification.isSupported()) return;
  const n = new Notification({ title: `SurfBar se actualizó a ${app.getVersion()}`, body: prevVersion ? `Antes tenías la ${prevVersion}. Toca para ver las novedades.` : 'Toca para ver las novedades.', icon: path.join(ASSETS, 'icon.png') });
  n.on('click', () => { if (win && !win.isDestroyed()) { win.show(); send('panel:open', 'whatsnew'); } });
  n.show();
}

// Web links open in the browser you chose, or in Windows' default when it is not installed. Without a url: a new window.
// «Sin internet» stops every request SurfBar itself makes; the hosts it did reach are kept in memory for Ajustes, Privacidad
const sites = new Map();
const NET = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };
function blockedOffline(url) {
  if (!/^(https?|wss?):/.test(url)) return false;
  if (store.settings.offline) return true;
  try { sites.set(new URL(url).hostname, Date.now()); } catch { /* not an address */ }
  return false;
}
const goOnline = (url, o) => (blockedOffline(url) ? Promise.reject(new Error('Modo sin internet encendido')) : net.fetch(url, o));

const backupText = () => {
  const { events, notes, todos, snippets, usage, gadgets: gl, work, alarms } = store.data;
  return JSON.stringify({ app: 'SurfBar', version: app.getVersion(), exported: new Date().toISOString(), settings: store.settings, data: { events, notes, todos, snippets, usage, gadgets: gl, work, alarms } }, null, 1);
};
function restoreCopy(text) {
  let j = null; try { j = JSON.parse(text); } catch { /* told below */ }
  if (!j || j.app !== 'SurfBar' || !j.settings || typeof j.settings !== 'object') throw new Error('Ese archivo no es una copia de SurfBar');
  backups.save(`${todayKey()} antes de restaurar ${Date.now()}`, backupText());
  const s = store.replaceAll(j.settings, j.data);
  applyTaskbar(); registerHotkey(); send('settings', s); gadgets.sync();
  const { events, notes, todos, snippets, work, alarms } = store.data;
  return { settings: s, data: { events, notes, todos, snippets, work, alarms } };
}

function runPower(cmd) {
  const args = { sleep: ['powrprof.dll,SetSuspendState', '0,1,0'], restart: ['/r', '/t', '0'], shutdown: ['/s', '/t', '0'], signout: ['/l'] }[cmd];
  spawn(cmd === 'sleep' ? 'rundll32.exe' : 'shutdown.exe', args, { detached: true, stdio: 'ignore' }).unref();
}
let powerJob = null;
function powerIn(cmd, min) {
  const had = !!powerJob;
  if (powerJob) { clearTimeout(powerJob.soon); clearTimeout(powerJob.go); powerJob = null; }
  if (!cmd) return had;
  if (!['sleep', 'restart', 'shutdown'].includes(cmd) || !(min >= 1 && min <= 6000)) throw new Error('Tiempo no válido');
  const ms = min * 60000;
  powerJob = { soon: setTimeout(() => send('power:soon', cmd), Math.max(0, ms - 60000)), go: setTimeout(() => { powerJob = null; if (isWin) runPower(cmd); }, ms) };
  return true;
}

// routines, the clock's own changes and the daily copy. Looked at every few seconds so a phrase runs on its minute
let clockAt = '', openApps = null;
const runRoutines = (ev) => { for (const text of X.dueRoutines(store.settings.routines, ev)) send('cli:run', text); };
function onClock() {
  const now = new Date(), at = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (at === clockAt) return;
  clockAt = at;
  const p = X.timely(store.settings, now) || {};
  const accent = store.settings.accentFromWindows && windowsAccent();
  if (accent && accent !== store.settings.accent) p.accent = accent;
  if (Object.keys(p).length) updateSettings(p, { automatic: true });
  runRoutines({ kind: 'time', at, day: now.getDay() || 7 });
  if (store.settings.autoBackup && !backups.has(todayKey())) { try { backups.save(todayKey(), backupText()); } catch (e) { console.error('backup', e.message); } }
}
function appsOpened(windows) {
  const now = new Set(windows.map((w) => String(w.path || '').toLowerCase()).filter(Boolean));
  if (openApps && store.settings.routines.some((r) => r.when === 'app')) { const fresh = [...now].filter((p) => !openApps.has(p)); if (fresh.length) runRoutines({ kind: 'app', apps: fresh }); }
  openApps = now;
}

async function openWeb(url, o = {}) {
  const site = /^https?:/i.test(url);
  if (browser && (site || !url) && await browser.open(url, o)) return true;
  return url ? shell.openExternal(url).then(() => true) : false;
}

async function boot() {
  store = createStore(app.getPath('userData'));
  backups = createBackups(path.join(app.getPath('userData'), 'copias'));
  session.defaultSession.webRequest.onBeforeRequest(NET, (d, cb) => cb({ cancel: blockedOffline(d.url) }));
  gallery = require('./gallery-store').createGallery(path.join(app.getPath('userData'), 'gallery'));
  setupLog();
  if (!selfTestOut && !restoreOnly) checkVersionChange();
  iconDir = path.join(app.getPath('userData'), 'icons-256');
  fs.mkdirSync(iconDir, { recursive: true });
  platform = createPlatform();
  files = new FileIndex();
  turbo = turboController(store, powerPlans, activatePlan, PLANS.high, pauseDesktop);
  if (!selfTestOut && store.data.turboPlan && !await turbo.set(false)) console.warn('pending power plan restore');
  web = createWeb((url, opts) => goOnline(url, opts));

  if (restoreOnly) {
    // Only undo what SurfBar did: if it never hid the taskbar there is nothing to restore.
    if (isWin && store.data.taskbar) { await platform.start().catch(() => {}); await restoreTaskbar(); platform.stop(); }
    app.exit(0); return;
  }

  setupLiquid();
  browser = createBrowser({ isWin, userData: app.getPath('userData'), settings: () => store.settings, sqlite: (f, q) => platform.sqlite(f, q) });
  if (!selfTestOut) browser.forgetMarea().then((done) => { if (done) console.log('Marea: connection with Firefox removed'); }).catch((e) => console.error('marea', e.message));

  if (isWin && app.isPackaged) {
    const left = updater.cleanupStaged(process.resourcesPath);
    if (left.length) console.warn('an earlier quick update did not finish; removed', left.join(', '));
  }

  osx = createOs({
    electron, store, platform, isWin, assets: ASSETS, send, updateSettings, openPanel, listApps, targetDisplay, barSpace, wallpaperPath, gallery: () => gallery, openWeb, browser, findFiles: (q, n) => files.search(q, n),
    isAwake: () => awakeId !== null, isLocked: () => screenLocked, lock: () => spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { detached: true, stdio: 'ignore' }).unref(),
  });
  ipc();
  createWindow();
  island = createIsland({ BrowserWindow, ipcMain, screen, store, isWin, targetDisplay: () => ({ bounds: barSpace().dock }), topRoom: () => store.settings.position === 'top' ? barMetrics(store.settings).bar + 7 + store.settings.dockGap : 0 });
  gadgets = createGadgets({ BrowserWindow, screen, Menu, dialog, nativeImage, store, isWin, onChange: () => rebuildTray(), toBottom: (hwnds) => platform.toBottom(hwnds).catch(() => {}) });
  gadgets.setSettingsHandler((patch) => updateSettings(patch));
  if (selfTestOut) { selfTest(selfTestOut); return; }

  rebuildTray = createTray();
  setTimeout(() => gadgets.sync(), 1500);
  registerHotkey();
  applyLoginItem();
  applyDownloads();
  platform.onEvent((ev, msg) => {
    if (ev === 'winkey') onWinKey();
    else if (ev === 'wincombo') osx.openFiles();
    else if (ev === 'winnum' && msg && msg.n >= 1 && msg.n <= 9) send('pinned:activate', msg.n - 1);
    else if (ev === 'flash' && msg) send('flash', msg.hwnd);
    else if (ev === 'tray') refreshTray();
    else if (ev === 'canvas' && msg) {
      canvasMoved = !!(msg.x || msg.y);
      const m = { x: msg.x | 0, y: msg.y | 0 };
      send('canvas', m);
      if (wallWin && !wallWin.isDestroyed()) wallWin.webContents.send('wall:pan', m);
    }
    else if (ev === 'helper:restart') { console.warn('helper restarted: setting up the Windows key and the tray again'); trayOn = false; applyWinKey(); applyTrayHost(); applyCanvas(); applyAttention(); applyHand(); applyTaskbar(); }
  });
  win.webContents.once('did-finish-load', () => { dockReady = true; if (taskbarGap) reportTaskbarGap(true); });
  win.webContents.on('did-finish-load', () => setTimeout(sendGlass, 300));
  win.webContents.once('did-finish-load', () => setTimeout(announceUpdate, 3000));
  { const t = C.cliRunText(argv); if (t) win.webContents.once('did-finish-load', () => setTimeout(() => send('cli:run', t), 2500)); }
  watchWallpaper();
  // room first, bar after: the other way round it opened on top of your maximized windows and they jumped a moment later
  platform.start().then(async () => { if (store.settings.os.splash) osx.openStage('boot').catch((e) => console.error('splash', e.message)); await applyTaskbar(); osx.start(); listApps(); applyWallpaper(); applyTrayHost(); applyCanvas(); applyAttention(); applyHand(); island.sync(); }).catch((e) => { console.error('helper', e.message); listApps(); });
  let mediaAt = 0, screenAt = Date.now(), autoAt = 0, wallAt = 0;
  function heartbeat() {
    if (quitting) return;
    const now = Date.now();
    if (!suspended && !screenLocked) {
      tick();
      if (now >= mediaAt) { mediaAt = now + (lastMedia?.playing ? 2000 : 5000); mediaTick(); }
      if (now - screenAt >= 30000) { screenTick(Math.min(30, Math.round((now - screenAt) / 1000))); screenAt = now; }
      if (now >= autoAt) { autoAt = now + 60000; automaticCare().catch(() => {}); }
      if (now >= wallAt && !turbo.enabled) { wallAt = now + 60000; checkWallpaper(); }
    } else screenAt = now;
    setTimeout(heartbeat, store.settings.perfMode === 'light' ? 2000 : 1000);
  }
  setTimeout(heartbeat, 1000);
  if (!selfTestOut) win.webContents.once('did-finish-load', () => setTimeout(() => { runRoutines({ kind: 'start' }); onClock(); setInterval(onClock, 5000); }, 4000));
  powerMonitor.on('on-ac', () => runRoutines({ kind: 'power' }));
  powerMonitor.on('on-battery', () => runRoutines({ kind: 'battery' }));
  const moved = () => { bounds = null; mouseAt = ''; nextMouse(0); };
  for (const event of ['show','move','resize']) win.on(event, moved);
  moved();
  setTimeout(() => files.refresh(), 4000);
  powerMonitor.on('lock-screen', () => { screenLocked = true; pauseDesktop(); });
  powerMonitor.on('unlock-screen', () => { screenLocked = false; moved(); pauseDesktop(); runRoutines({ kind: 'unlock' }); });
  powerMonitor.on('suspend', () => { suspended = true; pauseDesktop(); });
  powerMonitor.on('resume', () => { suspended = false; moved(); pauseDesktop(); onDisplayChange(); });
  // log off / shut down: give the Windows taskbar back before Windows closes us
  win.on('query-session-end', () => { turbo.set(false); if (taskbarApplied) restoreTaskbar(); });
  win.on('session-end', () => { if (taskbarApplied) restoreTaskbar(); store.flush(); });
  watchDisplays();
  screen.on('display-added', onDisplayChange);
  screen.on('display-removed', onDisplayChange);
}

if (!restoreOnly && !selfTestOut && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // `SurfBar.exe --run "perfil noche"` while SurfBar runs: do it; a plain second launch opens the search
  // `SurfBar.exe --files="D:\Fotos"` opens a folder in Archivos
  app.on('second-instance', (_e, args) => { const t = C.cliRunText(args), f = args.find((a) => /^--files(=|$)/.test(a)); if (f) osx.openFiles(f.slice(8)); else if (t) send('cli:run', t); else openPanel('search'); });
  app.whenReady().then(boot);
  app.on('window-all-closed', () => { /* the dock lives in the tray */ });
  app.on('before-quit', async (e) => {
    if (quitting) return;
    e.preventDefault();
    quitting = true;
    careJob?.abort();
    if (turbo) await turbo.set(false).catch(() => false);
    try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
    try { if (store?.data.taskbar || space) await Promise.race([restoreTaskbar(), new Promise((r) => setTimeout(r, 3000))]); } catch { /* ignore */ }
    try { if (trayOn) await Promise.race([platform.trayStop(), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignore */ }
    // borders, transparency and windows kept on top go back to how each app had them
    try { if (osx) await Promise.race([osx.stop(), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignore */ }
    // never leave windows slid off the screen
    try { if (canvasMoved) await Promise.race([platform.canvasCenter(true), new Promise((r) => setTimeout(r, 2500))]); } catch { /* ignore */ }
    try { if (player) player.destroy(); } catch { /* ignore */ }
    if (store) store.flush();
    if (platform) platform.stop();
    app.exit(0);
  });
  process.on('uncaughtException', (e) => { console.error('uncaught', e); });
}
