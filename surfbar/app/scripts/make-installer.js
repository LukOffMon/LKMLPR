// Builds dist/SurfBar-Setup-<version>.exe from dist/win-unpacked with makensis (Linux or Windows; no Wine needed).
// Run after `electron-builder --win dir portable` (which also downloads NSIS into electron-builder's cache).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const appDir = path.join(root, 'dist', 'win-unpacked');
if (!fs.existsSync(path.join(appDir, 'SurfBar.exe'))) throw new Error('dist/win-unpacked/SurfBar.exe not found: run electron-builder --win dir first');

function findNsis() {
  const caches = [process.env.ELECTRON_BUILDER_CACHE, path.join(os.homedir(), '.cache', 'electron-builder'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache'), path.join(os.homedir(), 'Library', 'Caches', 'electron-builder')].filter(Boolean);
  for (const c of caches) {
    const base = path.join(c, 'nsis');
    let dirs = []; try { dirs = fs.readdirSync(base).filter((d) => /^nsis-\d/.test(d)); } catch { continue; }
    for (const d of dirs.sort().reverse()) {
      const dir = path.join(base, d);
      const bin = process.platform === 'win32' ? path.join(dir, 'makensis.exe') : path.join(dir, process.platform === 'darwin' ? 'mac' : 'linux', 'makensis');
      if (fs.existsSync(bin)) return { dir, bin };
    }
  }
  throw new Error('makensis not found in the electron-builder cache: run electron-builder --win portable first');
}

const { dir, bin } = findNsis();
if (process.platform !== 'win32') fs.chmodSync(bin, 0o755);
const out = path.join(root, 'dist', `SurfBar-Setup-${version}.exe`);
const sep = process.platform === 'win32' ? '/' : '-';
execFileSync(bin, [`${sep}V2`, `${sep}DVERSION=${version}`, `${sep}DAPPDIR=${appDir}`, `${sep}DBUILD=${path.join(root, 'build')}`, `${sep}DOUTFILE=${out}`, path.join(root, 'build', 'installer', 'surfbar.nsi')], { stdio: 'inherit', env: { ...process.env, NSISDIR: dir } });
console.log(`installer: ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
