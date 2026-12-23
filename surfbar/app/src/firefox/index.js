'use strict';
// Firefox for SurfBar: opens links in it, and talks to Marea (our extension) over a local pipe.
// Nothing here uses the network or reads Firefox's profile.
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { lineReader } = require('./wire');

const HOST = 'com.lkmr.surfbar';
const EXT_ID = 'marea@surfbar.lkmr';
const CMDS = ['activate', 'close', 'mute', 'muteAll', 'open', 'search', 'dedupe', 'sleepNow', 'undo', 'focus', 'space', 'capture'];
const str = (v, n) => String(v == null ? '' : v).slice(0, n);

function candidates(env) {
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Mozilla Firefox', 'firefox.exe'))
    .concat(env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'firefox.exe')] : []);
}
// What Marea sends is written by web pages: keep only the fields we know, with sizes and types checked.
function cleanTabs(m) {
  const tabs = (Array.isArray(m.tabs) ? m.tabs : []).filter((t) => t && Number.isInteger(t.id) && /^https?:/i.test(t.url)).slice(0, 300)
    .map((t) => ({ id: t.id, title: str(t.title || t.url, 200), url: str(t.url, 1000), active: !!t.active, audible: !!t.audible, muted: !!t.muted, discarded: !!t.discarded, space: str(t.space, 40) }));
  const spaces = (Array.isArray(m.spaces) ? m.spaces : []).filter((s) => s && s.id).slice(0, 30).map((s) => ({ id: str(s.id, 40), name: str(s.name, 24), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#3d8bff' }));
  return { tabs, spaces, focusUntil: Number(m.focusUntil) || 0 };
}
const batText = (exe, script, session) => {
  const q = (p) => `"${p.replace(/%/g, '%%')}"`;
  return ['@echo off', 'chcp 65001 >nul', 'set ELECTRON_RUN_AS_NODE=1', `${q(exe)} ${q(script)} ${q(session)}`, ''].join('\r\n');
};

function createFirefox(deps) {
  const dir = path.join(deps.userData, 'marea'), session = path.join(dir, 'sesion.json'), signed = path.join(__dirname, 'marea-firmada.xpi');
  const isWin = deps.isWin, run = deps.execFile || execFile;
  let exe = null, server = null, peer = null, seq = 0, pushTimer = 0;
  let live = { tabs: [], spaces: [], focusUntil: 0 };
  const waiting = new Map();
  const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };

  function find() {
    if (!isWin) return null;
    if (exe && exists(exe)) return exe;
    exe = candidates(deps.env || process.env).find(exists) || null;
    return exe;
  }
  // true when Firefox took it; false when the caller should use the system browser
  function open(url) {
    let u; try { u = new URL(url); } catch { return false; }
    if (!/^https?:$/.test(u.protocol) || !find()) return false;
    return launch([u.href]);
  }
  function launch(args) {
    try { const p = (deps.spawn || spawn)(exe, args, { detached: true, stdio: 'ignore' }); p.on('error', (e) => console.error('firefox', e.message)); p.unref(); return true; } catch (e) { console.error('firefox', e.message); return false; }
  }
  const state = () => ({ installed: !!find(), connected: !!peer, signed: fs.existsSync(signed), ...live });
  const changed = () => deps.onChange(state());

  // ---------- the pipe. Its name and its key are new on every start and live in the user's own folder.
  function listen() {
    if (server || !isWin) return Promise.resolve();
    fs.mkdirSync(dir, { recursive: true });
    const token = crypto.randomBytes(32).toString('hex'), pipe = `\\\\.\\pipe\\surfbar-marea-${crypto.randomBytes(12).toString('hex')}`;
    server = net.createServer((sock) => {
      let ok = false;
      const timer = setTimeout(() => { if (!ok) sock.destroy(); }, 5000);
      sock.on('error', () => {});
      sock.on('data', lineReader((m) => {
        if (!ok) {
          const given = Buffer.from(str(m && m.token, 200)), want = Buffer.from(token);
          if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) { sock.destroy(); return; }
          ok = true; clearTimeout(timer);
          if (peer) peer.destroy(); // the newest Firefox wins
          peer = sock; say({ type: 'online' }); push(); changed(); return;
        }
        if (peer === sock) receive(m);
      }, () => sock.destroy()));
      sock.on('close', () => {
        clearTimeout(timer); if (peer !== sock) return;
        peer = null; live = { tabs: [], spaces: [], focusUntil: 0 };
        for (const w of waiting.values()) w.reject(new Error('Firefox se desconectó')); waiting.clear();
        changed();
      });
    });
    return new Promise((resolve, reject) => {
      server.once('error', (e) => { server = null; reject(e); });
      server.listen(pipe, () => { fs.writeFileSync(session, JSON.stringify({ pipe, token }), { mode: 0o600 }); resolve(); });
    });
  }
  const say = (m) => { if (!peer) return false; peer.write(JSON.stringify(m) + '\n'); return true; };
  function receive(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'tabs') { live = cleanTabs(m); changed(); }
    if (m.type === 'result' && waiting.has(m.id)) {
      const w = waiting.get(m.id); waiting.delete(m.id);
      if (m.result && m.result.error) w.reject(new Error(str(m.result.error, 200))); else w.resolve(typeof m.result === 'string' ? str(m.result, 200) : true);
    }
    if (m.type === 'music' && ['toggle', 'next', 'prev'].includes(m.cmd) && deps.onMusic) deps.onMusic(m.cmd);
    if (m.type === 'task' && str(m.text, 200).trim()) deps.onTask(str(m.text, 200).trim(), /^https?:/i.test(m.url || '') ? str(m.url, 500) : '');
  }
  function command(cmd, args) {
    if (!CMDS.includes(cmd)) return Promise.reject(new Error('orden desconocida'));
    if (!peer) return Promise.reject(new Error('Firefox no está conectado con SurfBar'));
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { waiting.delete(id); reject(new Error('Firefox no respondió')); }, 15000);
      waiting.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      say({ type: 'cmd', id, cmd, args: args && typeof args === 'object' ? args : {} });
    });
  }
  function push() { clearTimeout(pushTimer); pushTimer = setTimeout(() => say({ type: 'state', state: deps.getState() }), 150); }

  // ---------- setup: files in SurfBar's folder plus one registry key of this user (the uninstaller removes it)
  function writeHost() {
    fs.mkdirSync(dir, { recursive: true });
    const bat = path.join(dir, 'marea-host.bat'), manifest = path.join(dir, `${HOST}.json`);
    fs.writeFileSync(bat, batText(deps.exePath, path.join(__dirname, 'host.js'), session));
    fs.writeFileSync(manifest, JSON.stringify({ name: HOST, description: 'SurfBar', path: bat, type: 'stdio', allowed_extensions: [EXT_ID] }, null, 1));
    return manifest;
  }
  async function setup() {
    if (!isWin) throw new Error('Solo en Windows');
    const manifest = writeHost();
    await new Promise((resolve, reject) => run('reg.exe', ['add', `HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${HOST}`, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { windowsHide: true }, (e) => (e ? reject(new Error('Windows no dejó registrar la conexión')) : resolve())));
    await listen();
    return state();
  }
  // On start, when it was set up before: SurfBar may have moved or been updated
  async function resume() { writeHost(); await listen(); }

  // Copies Marea out of the app package and opens the right Firefox page to load it.
  function exportMarea() {
    const from = path.join(__dirname, 'marea'), to = path.join(dir, 'extension');
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) fs.writeFileSync(path.join(to, f), fs.readFileSync(path.join(from, f)));
    return path.join(to, 'manifest.json');
  }
  function install() {
    if (!find()) throw new Error('No encontré Firefox en esta PC');
    if (fs.existsSync(signed)) { const out = path.join(dir, 'marea.xpi'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(out, fs.readFileSync(signed)); launch([out]); return { signed: true }; }
    const manifest = exportMarea();
    launch(['about:debugging#/runtime/this-firefox']);
    return { signed: false, manifest };
  }
  function stop() { if (peer) peer.destroy(); if (server) server.close(); server = null; try { fs.rmSync(session, { force: true }); } catch { /* gone */ } }
  return { find, open, state, command, push, setup, resume, install, exportMarea, stop, listen };
}
module.exports = { createFirefox, candidates, cleanTabs, batText, HOST, EXT_ID, CMDS };
