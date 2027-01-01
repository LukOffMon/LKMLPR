// Platform bridge. On Windows it drives helper.ps1 (Core Audio, radios, windows, shell icons).
// Elsewhere it degrades gracefully so the UI still runs (used for development and tests).
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const isWin = process.platform === 'win32';

function helperPath() {
  // Inside the packaged app, PowerShell can't read from app.asar: use the unpacked copy.
  return path.join(__dirname, 'helper.ps1').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
}

class WinHelper {
  constructor() { this.seq = 0; this.pending = new Map(); this.proc = null; this.ready = null; this.buf = ''; this.restarts = 0; this.onEvent = () => {}; }

  start() {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const proc = spawn(fs.existsSync(ps) ? ps : 'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', helperPath()],
        { windowsHide: true, env: { ...process.env, SURFBAR_PID: String(process.pid) }, stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc = proc;
      // a helper that died mid-write must not take SurfBar down with it (EPIPE)
      proc.stdin.on('error', () => {});
      let started = false;
      const timer = setTimeout(() => { if (!started) reject(new Error('helper timeout')); }, 30000);
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        this.buf += chunk;
        let i;
        while ((i = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, i).trim();
          this.buf = this.buf.slice(i + 1);
          if (!line) continue;
          let msg; try { msg = JSON.parse(line); } catch { continue; }
          if (msg.ready) {
            started = true; clearTimeout(timer); this.starts = (this.starts || 0) + 1; resolve();
            // a restarted helper lost its keyboard hook and tray window: let the app set them up again
            if (this.starts > 1) setTimeout(() => { try { this.onEvent('helper:restart', {}); } catch { /* listener errors stay local */ } }, 0);
            continue;
          }
          if (msg.event) { try { this.onEvent(msg.event, msg); } catch { /* listener errors stay local */ } continue; }
          const p = this.pending.get(msg.id);
          if (!p) continue;
          this.pending.delete(msg.id); clearTimeout(p.timer);
          msg.ok ? p.resolve(msg.data) : p.reject(new Error(msg.error || 'helper error'));
        }
      });
      proc.stderr.on('data', (d) => { this.lastErr = String(d).slice(-2000); });
      proc.on('exit', () => {
        clearTimeout(timer);
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('helper exited')); }
        this.pending.clear(); this.proc = null; this.ready = null;
        if (!started) reject(new Error('helper failed to start: ' + (this.lastErr || '')));
      });
    });
    return this.ready;
  }

  async call(cmd, args = {}, timeoutMs = 8000) {
    if (!this.proc) {
      // restart freely, but not more than 10 times in 5 minutes (a broken helper must not spin)
      const now = Date.now(); this.restartTimes = (this.restartTimes || []).filter((t) => now - t < 300000); this.restartTimes.push(now);
      if (this.restartTimes.length > 10) throw new Error('helper unavailable');
      await this.start();
    } else await this.ready;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`helper timeout: ${cmd}`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const fail = (err) => { if (!this.pending.has(id)) return; this.pending.delete(id); clearTimeout(timer); reject(err); };
      const proc = this.proc;
      if (!proc || !proc.stdin.writable) { fail(new Error('helper exited')); return; }
      try { proc.stdin.write(JSON.stringify({ id, cmd, args }) + '\n', (err) => { if (err) fail(new Error('helper exited')); }); } catch (e) { fail(new Error('helper exited')); }
    });
  }

  stop() { try { this.proc && this.proc.stdin.end(); } catch { /* already gone */ } }
}

// The helper answers one command at a time. Slow scans (installed apps, Wi-Fi, devices…) and the flood of
// icon requests at start-up get their own helper process, so a click on the dock never waits behind them.
// Only stateless commands go to the side lanes; hooks, tray, taskbar and audio stay on the main helper.
const LANES = {
  slow: new Set(['apps', 'taskbar.pins', 'recycle.size', 'file.details', 'file.verb', 'startup.list', 'procs.top', 'procs.names', 'usb.list', 'usb.eject', 'devices.list', 'device.props', 'bt.list', 'gpu.list', 'printers.list', 'printer.default', 'wifi.list', 'dns.flush', 'drives', 'db.read']),
  icon: new Set(['icon']),
  menu: new Set(['shell.menu', 'shell.busy']), // other programs' menu entries run inside it: alone, so a bad one can't take the dock's helper down
};
function laneOf(cmd) { for (const [k, set] of Object.entries(LANES)) if (set.has(cmd)) return k; return 'main'; }

class HelperPool {
  constructor() { this.main = new WinHelper(); this.side = {}; this.idle = {}; }
  set onEvent(fn) { this.main.onEvent = fn; }
  get onEvent() { return this.main.onEvent; }
  get proc() { return this.main.proc; }
  start() { return this.main.start(); }
  call(cmd, args, timeoutMs) {
    const lane = laneOf(cmd);
    if (lane === 'main') return this.main.call(cmd, args, timeoutMs);
    const h = this.side[lane] || (this.side[lane] = new WinHelper());
    // a side helper that sits idle for 2 minutes is closed; the next request starts it again
    clearTimeout(this.idle[lane]);
    const done = () => { clearTimeout(this.idle[lane]); this.idle[lane] = setTimeout(async () => { if (h.pending.size) return; if (lane === 'menu' && await h.call('shell.busy').catch(() => false)) return done(); h.stop(); }, 120000); };
    return h.call(cmd, args, timeoutMs).finally(done);
  }
  stop() { this.main.stop(); for (const h of Object.values(this.side)) h.stop(); for (const t of Object.values(this.idle)) clearTimeout(t); }
}

// PowerShell turns a one-item list into a bare object and an empty one into {} or null: always hand back an array.
function arr(x) {
  if (Array.isArray(x)) return x;
  if (x == null) return [];
  if (typeof x === 'object' && !Object.keys(x).length) return [];
  return [x];
}

// ---- generic (non-Windows) fallbacks ----
function linuxApps() {
  const dirs = ['/usr/share/applications', path.join(os.homedir(), '.local/share/applications')];
  const out = [];
  for (const d of dirs) {
    let files = []; try { files = fs.readdirSync(d); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.desktop')) continue;
      try {
        const t = fs.readFileSync(path.join(d, f), 'utf8');
        if (/^NoDisplay=true/m.test(t)) continue;
        const name = (t.match(/^Name=(.+)$/m) || [])[1];
        const exec = (t.match(/^Exec=(.+)$/m) || [])[1];
        if (name && exec) out.push({ name, appId: '', lnk: path.join(d, f), target: exec.split(' ')[0] });
      } catch { /* unreadable */ }
    }
  }
  return out;
}

function createPlatform() {
  const helper = isWin ? new HelperPool() : null;
  let fakeVolume = 62, fakeMuted = false;
  const call = (cmd, args, t) => helper.call(cmd, args, t);
  let lastNet = null;
  function linuxNet() {
    try {
      const lines = fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2);
      let rx = 0, tx = 0;
      for (const l of lines) { const p = l.trim().split(/[:\s]+/); if (p.length > 9 && p[0] !== 'lo') { rx += +p[1]; tx += +p[9]; } }
      return { rx, tx };
    } catch { return { rx: 0, tx: 0 }; }
  }
  return {
    isWin,
    helper,
    async start() { if (helper) await helper.start(); },
    stop() { helper && helper.stop(); },
    async tick(opts) {
      if (helper) return call('tick', opts || {}, 6000);
      return { windows: [], fullscreen: false, volume: fakeVolume, muted: fakeMuted, net: linuxNet() };
    },
    async apps() { return helper ? arr(await call('apps', {}, 60000)) : linuxApps(); },
    async icon(p, size = 96, flags = 0) { return helper ? call('icon', { path: p, size, flags }, 8000) : null; },
    async toBottom(hwnds) { return helper ? call('win.bottom', { hwnds }) : false; },
    async focus(hwnd, toggle) { return helper ? call('focus', { hwnd, toggle }) : 'unsupported'; },
    async closeWindow(hwnd) { return helper ? call('close', { hwnd }) : false; },
    async key(name) { return helper ? call('key', { name }) : false; },
    async setVolume(v) { if (helper) return call('volume.set', { value: v }); fakeVolume = v; return true; },
    async setMute(m) { if (helper) return call('mute.set', { value: !!m }); fakeMuted = !!m; return true; },
    async media() { return helper ? call('media.get', {}, 6000) : null; },
    async mediaArt() { return helper ? call('media.art', {}, 9000) : null; },
    async mediaSeek(sec) { return helper ? call('media.seek', { sec }) : false; },
    async attention(on) { return helper ? call('attention', { on: !!on }) : false; },
    async hand(o) { return helper ? call('hand', o) : false; },
    async nextLang() { return helper ? call('lang.next', {}) : false; },
    async mediaCmd(cmd) { return helper ? call('media.cmd', { cmd }) : false; },
    async toggles() { return helper ? call('toggles.get', {}, 10000) : { mute: fakeMuted }; },
    async setToggle(id, value) {
      if (helper) return call('toggle.set', { id, value }, 10000);
      if (id === 'mute') { fakeMuted = value; return true; }
      throw new Error('No disponible en este sistema');
    },
    // quick tweaks (transparency, animations, game mode) and one-off fixes
    async tweaks() { return helper ? call('tweaks.get', {}, 8000) : null; },
    async setTweak(id, value) { return helper ? call('tweak.set', { id, value: !!value }, 8000) : false; },
    async flushDns() { return helper ? call('dns.flush', {}, 15000) : false; },
    // desktop icons: { size: 's'|'m'|'l'|'xl', autoArrange, grid }
    async deskView() { return helper ? call('desk.view.get', {}, 6000) : null; },
    async setDeskView(v) { return helper ? call('desk.view.set', v || {}, 6000) : false; },
    onEvent(fn) { if (helper) helper.onEvent = fn; },
    async winKey(on, numbers, combo) { return helper ? call('winkey', { on: !!on, numbers: !!numbers, combo: combo || 0 }) : false; },
    // infinite desktop: the wheel over the empty desktop slides the windows; center brings them back
    async canvas(on, pid) { return helper ? call('canvas.enable', { on: !!on, pid }) : false; },
    async canvasList() { return helper ? call('canvas.list', {}) : null; },
    async canvasCenter(now) { return helper ? call('canvas.center', { now: !!now }) : false; },
    async canvasGo(dx, dy) { return helper ? call('canvas.go', { dx: Math.round(dx) || 0, dy: Math.round(dy) || 0 }) : false; },
    async taskbarPeek(show) { return helper ? call('taskbar.peek', { show: !!show }) : false; },
    async taskbarPins() { return helper ? arr(await call('taskbar.pins', {}, 20000)) : []; },
    async desktopAttach(r) { return helper ? call('desktop.attach', r) : false; },
    async desktopDetach(hwnd) { return helper ? call('desktop.detach', { hwnd }) : false; },
    async recycleSize() { return helper ? call('recycle.size', {}, 30000) : null; },
    async startupList() { return helper ? arr(await call('startup.list', {}, 15000)) : []; },
    async startupSet(source, name, enabled) { if (!helper) throw new Error('Solo en Windows'); return call('startup.set', { source, name, enabled }); },
    async processNames() { return helper ? arr(await call('procs.names', {}, 10000)) : null; },
    async procsTop() { return helper ? arr(await call('procs.top', {}, 15000)) : []; },
    async procsClose(name, force) { if (!helper) throw new Error('Solo en Windows'); return call('procs.close', { name, force: !!force }); },
    async usbList() { return helper ? arr(await call('usb.list', {}, 20000)) : []; },
    async usbEject(letter) { if (!helper) throw new Error('Solo en Windows'); return call('usb.eject', { letter }, 30000); },
    async brightness() { return helper ? call('brightness.get', {}, 8000) : null; },
    async setBrightness(v) { if (helper) return call('brightness.set', { value: v }, 8000); throw new Error('No disponible en este sistema'); },
    helperAlive() { return helper ? !!helper.proc : false; },
    // notification-area icons of other apps (1.6)
    async trayStart() { return helper ? call('tray.start', {}, 8000) : false; },
    async trayStop() { return helper ? call('tray.stop', {}, 4000) : false; },
    async trayList() { return helper ? arr(await call('tray.list', {}, 6000)) : []; },
    async trayClick(key, button) { return helper ? call('tray.click', { key: String(key), button: String(button || 'left') }) : false; },
    // sound devices and the volume mixer
    async audioDevices() { if (!helper) return { out: [], in: [] }; const d = (await call('audio.devices', {}, 8000)) || {}; return { out: arr(d.out), in: arr(d.in) }; },
    async audioDefault(id) { if (!helper) throw new Error('Solo en Windows'); return call('audio.default', { id: String(id) }); },
    async mixer() { return helper ? arr(await call('audio.mixer', {}, 8000)) : []; },
    async mixerSet(pid, patch) { if (!helper) throw new Error('Solo en Windows'); return call('audio.app', { pid: +pid, volume: patch.volume, mute: patch.mute }); },
    async micVolume() { return helper ? call('mic.get', {}, 6000) : null; },
    async setMicVolume(v) { if (!helper) throw new Error('Solo en Windows'); return call('mic.set', { value: v }); },
    // devices
    async devices() { return helper ? arr(await call('devices.list', {}, 30000)) : []; },
    async deviceProps(id) { if (!helper) throw new Error('Solo en Windows'); return call('device.props', { id: String(id) }, 20000); },
    async bluetooth() { return helper ? arr(await call('bt.list', {}, 30000)) : []; },
    async gpus() { return helper ? arr(await call('gpu.list', {}, 20000)) : []; },
    async printers() { return helper ? arr(await call('printers.list', {}, 20000)) : []; },
    async setDefaultPrinter(name) { if (!helper) throw new Error('Solo en Windows'); return call('printer.default', { name: String(name) }, 20000); },
    // network
    async netInfo() { return helper ? call('net.info', {}, 8000) : null; },
    async wifiList() { if (!helper) throw new Error('Solo en Windows'); return arr(await call('wifi.list', {}, 30000)); },
    async wifiConnect(ssid, password) { if (!helper) throw new Error('Solo en Windows'); return call('wifi.connect', { ssid: String(ssid), password: password ? String(password) : '' }, 45000); },
    async wifiDisconnect() { if (!helper) throw new Error('Solo en Windows'); return call('wifi.disconnect', {}, 10000); },
    // 3.0: other apps' windows, Windows' own Explorer and the file clipboard
    async winList(own) { return helper ? arr(await call('winx.list', { own: own || [] })) : []; },
    async winPlace(rects) { return helper ? call('winx.place', { rects }) : 0; },
    async winShow(hwnds, cmd) { return helper ? call('winx.show', { hwnds, cmd }) : false; },
    async winPin(hwnd, on) { return helper ? call('winx.pin', { hwnd, on: !!on }) : false; },
    async winFade(hwnds, pct) { return helper ? call('winx.fade', { hwnds, pct }) : 0; },
    async winStyle(wins, corner) { return helper ? call('winx.style', { wins, corner }) : 0; },
    async winRestore() { return helper ? call('winx.restore', {}, 4000) : false; },
    async explorerTweaks() { return helper ? call('explorer.tweaks', {}) : null; },
    async setExplorerTweak(id, value) { if (!helper) throw new Error('Solo en Windows'); return call('explorer.tweak', { id: String(id), value: !!value }, 12000); },
    async shellChanged(p) { return helper ? call('shell.changed', { path: p }) : false; },
    async drives() { return helper ? arr(await call('drives', {}, 15000)) : []; },
    async sqlite(file, sql) { return helper ? String((await call('db.read', { path: file, sql }, 30000)) || '').split('\x1e').slice(0, -1).map((r) => r.split('\x1f').slice(0, -1)) : []; },
    async clipFiles() { const r = helper ? (await call('clip.files', {})) || {} : {}; return { files: arr(r.files).map(String), cut: !!r.cut }; },
    async setClipFiles(files, cut) { return helper ? call('clip.setfiles', { files, cut: !!cut }) : false; },
    async fileVerb(path, verb) { return helper ? call('file.verb', { path, verb }, 60000) : false; },
    async shellMenu(paths, o = {}) { return helper ? call('shell.menu', { paths, ...o }, 600000) : ''; },
    async fileDetails(paths) { return helper ? call('file.details', { paths }, 60000) : {}; },
    async fileVolume(path, label) { return helper ? call('file.volume', { path, label }) : false; },
    async fileProps(p) { return helper ? call('file.props', { path: p }) : false; },
    async taskbarGet() { return helper ? call('taskbar.get') : null; },
    async taskbarHide(work, saved) { return helper ? call('taskbar.hide', { work, saved: saved || null }) : false; },
    async reserveBars(work) { return call('bars.reserve', { work }); },
    async releaseBars() { return call('bars.release'); },
    async taskbarProbe(hwnd) { return call('taskbar.probe', { hwnd }); },
    async taskbarRecompute() { return call('taskbar.recompute'); },
    async taskbarRestore(state, work, primary) { return helper ? call('taskbar.restore', { state, work, primary }) : false; },
    lastNet,
  };
}

module.exports = { createPlatform, isWin, arr, laneOf, WinHelper, HelperPool };
