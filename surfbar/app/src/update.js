// In-app updates: find the newest SurfBar release, download its installer, verify it, run it silently.
'use strict';
// Inside Electron, plain `fs` treats any *.asar path as an archive; `original-fs` sees real files.
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); }
const path = require('path');

function cmpVer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0), pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

// From the GitHub releases list, pick the highest surfbar-v* version that has a Setup .exe.
function pickRelease(list) {
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || r.draft || !/^surfbar-v\d+\.\d+\.\d+$/.test(r.tag_name || '')) continue;
    const asset = (r.assets || []).find((a) => /^SurfBar-Setup-[\d.]+\.exe$/.test(a.name));
    if (!asset) continue;
    const version = r.tag_name.replace('surfbar-v', '');
    if (!best || cmpVer(version, best.version) > 0) {
      const assets = {};
      for (const a of r.assets || []) assets[a.name] = { url: a.browser_download_url, size: a.size };
      best = { version, url: r.html_url, notes: String(r.body || '').slice(0, 2000), asset: { name: asset.name, url: asset.browser_download_url, size: asset.size }, assets, hasPatch: !!assets['surfbar-update.json'] };
    }
  }
  return best;
}

// Streams `url` to `dest` (via a .part file), reporting progress 0..1; checks the final size.
async function download(fetchImpl, url, dest, expectedSize, onProgress) {
  const res = await fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': 'SurfBar-Updater' } });
  if (!res.ok || !res.body) throw new Error(`descarga fallida (HTTP ${res.status})`);
  const total = expectedSize || Number(res.headers.get('content-length')) || 0;
  const part = dest + '.part';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const out = fs.createWriteStream(part);
  let got = 0, lastReport = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      const now = Date.now();
      if (onProgress && total && now - lastReport > 150) { lastReport = now; onProgress(Math.min(1, got / total)); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (expectedSize && got !== expectedSize) { fs.rmSync(part, { force: true }); throw new Error(`descarga incompleta (${got} de ${expectedSize} bytes)`); }
  fs.renameSync(part, dest);
  if (onProgress) onProgress(1);
  return dest;
}

// ---------- small "patch" updates (only SurfBar's own files) ----------
const crypto = require('crypto');

// A patch is usable when the release ships one for the same Electron we run and every file is listed with a hash.
function planPatch(manifest, release, runningElectron) {
  if (!manifest || manifest.app !== 'SurfBar' || manifest.version !== release.version) return null;
  if (manifest.electron !== runningElectron) return null;
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  if (!files.length) return null;
  const plan = [];
  for (const f of files) {
    const a = release.assets && release.assets[f.asset];
    // only these two files may ever be replaced, and only inside resources/
    if (!a || !/^[0-9a-f]{64}$/.test(f.sha256 || '') || !['app.asar', 'app.asar.unpacked/src/platform/helper.ps1'].includes(f.path)) return null;
    plan.push({ url: a.url, path: f.path, size: f.size, sha256: f.sha256 });
  }
  return { version: release.version, files: plan, size: plan.reduce((n, f) => n + f.size, 0) };
}

const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

// Downloads every file of the plan next to its target as "<target>.download" and checks size + SHA-256.
// Returns the moves to perform once SurfBar has exited. Nothing in the running app is touched.
async function stagePatch(fetchImpl, plan, resourcesDir, onProgress) {
  const moves = [];
  let done = 0;
  try {
    for (const f of plan.files) {
      const target = path.join(resourcesDir, ...f.path.split('/'));
      const staged = target + '.download';
      await download(fetchImpl, f.url, staged, f.size, (p) => onProgress && onProgress((done + p * f.size) / plan.size));
      if (sha256File(staged) !== f.sha256) { fs.rmSync(staged, { force: true }); throw new Error(`el archivo ${path.basename(f.path)} no coincide con su huella SHA-256`); }
      done += f.size;
      moves.push([staged, target]);
    }
  } catch (e) {
    for (const [staged] of moves) fs.rmSync(staged, { force: true });
    throw e;
  }
  return moves;
}

// PowerShell run after SurfBar exits: wait for the process, swap the files (retrying while Windows releases them),
// then start SurfBar again. If a file can't be swapped, the old copy stays and SurfBar still starts.
function swapScript(pid, moves, exe) {
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  // an ArrayList keeps each pair intact (a one-element @(@(a,b)) would flatten into two strings)
  return [
    `$ErrorActionPreference = 'SilentlyContinue'`,
    `$moves = New-Object System.Collections.ArrayList`,
    ...moves.map(([a, b]) => `[void]$moves.Add(@(${q(a)}, ${q(b)}))`),
    `Wait-Process -Id ${Number(pid)} -Timeout 30`,
    `Start-Sleep -Milliseconds 500`,
    `foreach ($m in $moves) {`,
    `  for ($i = 0; $i -lt 40; $i++) { try { Move-Item -LiteralPath $m[0] -Destination $m[1] -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 250 } }`,
    `}`,
    `Start-Process -FilePath ${q(exe)} -ArgumentList '--updated'`,
  ].join('\n');
}

module.exports = { cmpVer, pickRelease, download, planPatch, stagePatch, swapScript, sha256File };
