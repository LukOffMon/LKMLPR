'use strict';
// Opens web links in Firefox. Until 2.2 SurfBar also talked to an extension (Marea); forgetMarea() removes
// what that connection left on this PC.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const HOST_KEY = 'HKCU\\Software\\Mozilla\\NativeMessagingHosts\\com.lkmr.surfbar';

function candidates(env) {
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Mozilla Firefox', 'firefox.exe'))
    .concat(env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'firefox.exe')] : []);
}

function createBrowser(deps) {
  let exe = null;
  const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
  function find() {
    if (!deps.isWin) return null;
    if (!exe || !exists(exe)) exe = candidates(deps.env || process.env).find(exists) || null;
    return exe;
  }
  // true when Firefox took it; false when the caller should use the system browser
  function open(url) {
    let u; try { u = new URL(url); } catch { return false; }
    if (!/^https?:$/.test(u.protocol) || !find()) return false;
    try { const p = (deps.spawn || spawn)(exe, [u.href], { detached: true, stdio: 'ignore' }); p.on('error', (e) => console.error('firefox', e.message)); p.unref(); return true; } catch (e) { console.error('firefox', e.message); return false; }
  }
  // Runs once: the folder only exists where Marea was set up. The registry key goes first, so that if it
  // fails the folder stays and the next start tries again.
  function forgetMarea() {
    const dir = path.join(deps.userData, 'marea');
    if (!deps.isWin || !fs.existsSync(dir)) return Promise.resolve(false);
    const reg = (args) => new Promise((resolve) => (deps.execFile || execFile)('reg.exe', args, { windowsHide: true }, (e) => resolve(!e)));
    return reg(['delete', HOST_KEY, '/f']).then(async (gone) => {
      if (!gone && await reg(['query', HOST_KEY])) throw new Error('Windows no dejó quitar la conexión con Firefox');
      fs.rmSync(dir, { recursive: true, force: true });
      return true;
    });
  }
  return { find, open, forgetMarea };
}
module.exports = { createBrowser, candidates, HOST_KEY };
