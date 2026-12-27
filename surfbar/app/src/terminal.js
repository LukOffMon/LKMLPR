'use strict';
// PowershellSurf: a real Windows PowerShell inside an Archivos window (node-pty + xterm.js). One console per window,
// ended with it. What it starts with is platform/powershellsurf.ps1.
const path = require('path');
const fs = require('fs');

const PROFILE = path.join(__dirname, 'platform', 'powershellsurf.ps1');
const FULL = 1 << 20; // characters on their way to the window before PowerShell is made to wait
const clamp = (n, a, b) => Math.max(a, Math.min(b, Math.floor(+n) || a));

// `load` returns node-pty; passed in so the rules can be tested without a console
function createTerminals({ load = () => require('node-pty'), env = process.env } = {}) {
  const live = new Map(); // key -> console
  function open(key, dir, cols, rows, on) {
    const old = live.get(key); if (old) return false;
    let pty; try { pty = load(); } catch (e) { console.error('node-pty', e.message); throw new Error('Falta una pieza de PowershellSurf. Reinstala SurfBar desde el sitio'); }
    try { if (!fs.statSync(dir).isDirectory()) dir = ''; } catch { dir = ''; }
    const clean = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(ELECTRON_|NODE_OPTIONS$|PSModulePath$)/i.test(k)));
    // the script travels in a variable: PowerShell cannot read inside app.asar, and running it as text
    // needs no change to the user's execution policy
    clean.SURF_START = fs.readFileSync(PROFILE, 'utf8').replace(/^\ufeff/, '');
    const t = { waiting: 0, held: '', timer: null };
    t.pty = pty.spawn(path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo', '-NoExit', '-Command', '. ([scriptblock]::Create($env:SURF_START))'],
      { name: 'xterm-256color', cols: clamp(cols, 20, 500), rows: clamp(rows, 4, 200), cwd: dir || env.USERPROFILE || 'C:\\', env: clean });
    const flush = () => { clearTimeout(t.timer); t.timer = null; if (!t.held) return; const s = t.held; t.held = ''; t.waiting += s.length; if (t.waiting > FULL && !t.paused) { t.paused = true; t.pty.pause(); } on('data', s); };
    t.pty.onData((s) => { t.held += s; if (!t.timer) t.timer = setTimeout(flush, 8); });
    t.pty.onExit(() => { flush(); if (live.get(key) === t) { live.delete(key); on('exit'); } });
    live.set(key, t); return true;
  }
  const write = (key, s) => { const t = live.get(key); if (t) t.pty.write(String(s)); return !!t; };
  const seen = (key, n) => { const t = live.get(key); if (!t) return; t.waiting = Math.max(0, t.waiting - (+n || 0)); if (t.paused && t.waiting < FULL / 4) { t.paused = false; t.pty.resume(); } };
  const resize = (key, cols, rows) => { const t = live.get(key); if (t) try { t.pty.resize(clamp(cols, 20, 500), clamp(rows, 4, 200)); } catch { /* it just ended */ } };
  const close = (key) => { const t = live.get(key); if (!t) return; live.delete(key); clearTimeout(t.timer); try { t.pty.kill(); } catch { /* already gone */ } };
  return { open, write, seen, resize, close, closeAll: () => [...live.keys()].forEach(close), has: (key) => live.has(key) };
}
module.exports = { createTerminals, PROFILE };
