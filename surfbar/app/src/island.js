// The island: a small window at the top of the screen that exists only while it is on and shows only while it has something to say.
'use strict';
const path = require('path');
const { inside } = require('./layout');
const W = 440, H = 96;

function createIsland({ BrowserWindow, ipcMain, screen, store, isWin, targetDisplay, topRoom }) {
  let win = null, full = false, pill = null, timer = null, poll = 0, over = false;
  const alive = () => win && !win.isDestroyed();
  const mine = (e) => alive() && e.sender === win.webContents;
  function place() { const b = targetDisplay().bounds; win.setBounds(inside({ x: Math.round(b.x + (b.width - W) / 2), y: b.y + topRoom(), width: W, height: H }, b)); }
  // Clicks beside the pill belong to the window underneath. The pointer is looked at only while the pill is up:
  // Electron's own way of forwarding movement hooks the mouse of the whole PC.
  function look() {
    if (!alive()) return; const p = screen.getCursorScreenPoint(), b = win.getBounds(), x = p.x - b.x, y = p.y - b.y;
    const now = !!pill && x >= pill.l && x <= pill.r && y >= pill.t && y <= pill.b;
    if (now !== over) { over = now; win.setIgnoreMouseEvents(!now); win.webContents.send('island:over', now); }
  }
  function show() {
    if (!alive()) return; const up = !!pill && !full;
    if (up && !win.isVisible()) win.showInactive(); else if (!up && win.isVisible()) win.hide();
    if (up && !poll) poll = setInterval(look, 80); else if (!up) { clearInterval(poll); poll = 0; if (over) { over = false; win.setIgnoreMouseEvents(true); win.webContents.send('island:over', false); } }
  }
  function sync() {
    if (!store.settings.island) { clearInterval(poll); poll = 0; over = false; if (alive()) win.destroy(); win = null; pill = null; return; }
    if (alive()) { place(); return; }
    win = new BrowserWindow({
      width: W, height: H, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, focusable: false,
      ...(isWin ? { type: 'toolbar' } : {}), fullscreenable: false, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000', title: 'SurfBar · Isla',
      webPreferences: { preload: path.join(__dirname, 'preload-gadget.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver'); win.setIgnoreMouseEvents(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('did-finish-load', () => { if (timer) win.webContents.send('island:timer', timer); });
    place(); win.loadFile(path.join(__dirname, 'renderer', 'island.html'));
  }
  ipcMain.on('island:pill', (e, r) => { if (mine(e)) { pill = r && ['l', 't', 'r', 'b'].every((k) => isFinite(r[k])) ? r : null; show(); } });
  ipcMain.on('island:timer', (_e, v) => { timer = v && isFinite(v.end) ? { label: String(v.label || '').slice(0, 40), end: +v.end, total: +v.total || 1 } : null; if (alive()) win.webContents.send('island:timer', timer); });
  const CH = new Set(['settings', 'media', 'liquid', 'song', 'sense']);
  return { sync, send(ch, v) { if (CH.has(ch) && alive()) win.webContents.send(ch, v); }, setFullscreen(v) { if (v !== full) { full = v; show(); } } };
}
module.exports = { createIsland };
