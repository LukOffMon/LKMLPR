// After `electron-builder --win dir`, writes the small "patch" files for in-app updates next to the installer:
//   dist/SurfBar-app-<v>.asar, dist/SurfBar-helper-<v>.ps1 and dist/surfbar-update.json (versions + SHA-256).
// SurfBar downloads these (~0.6 MB) instead of the full installer when its Electron version matches.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const { version, devDependencies } = require(path.join(root, 'package.json'));
const electron = require(path.join(root, 'node_modules', 'electron', 'package.json')).version;
const res = path.join(root, 'dist', 'win-unpacked', 'resources');
const files = [
  { src: path.join(res, 'app.asar'), asset: `SurfBar-app-${version}.asar`, path: 'app.asar' },
  { src: path.join(res, 'app.asar.unpacked', 'src', 'platform', 'helper.ps1'), asset: `SurfBar-helper-${version}.ps1`, path: 'app.asar.unpacked/src/platform/helper.ps1' },
];
const { runtimeOf } = require('../src/update');
const manifest = { app: 'SurfBar', version, electron: runtimeOf(electron), files: [] };
for (const f of files) {
  const buf = fs.readFileSync(f.src);
  fs.writeFileSync(path.join(root, 'dist', f.asset), buf);
  manifest.files.push({ asset: f.asset, path: f.path, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
}
fs.writeFileSync(path.join(root, 'dist', 'surfbar-update.json'), JSON.stringify(manifest, null, 2));
void devDependencies;
console.log(`update patch: ${manifest.files.map((f) => `${f.asset} (${(f.size / 1024).toFixed(0)} KB)`).join(', ')} · electron ${electron}`);
