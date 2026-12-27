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

// What a patch cannot replace: Electron and the native console (node-pty). A patch only fits a copy that has the same of both;
// any other copy (3.0 and older, or one that lost the console) gets the full installer.
function runtimeOf(electron, loadVersion = () => require('node-pty/package.json').version) {
  try { return `${electron}+pty${loadVersion()}`; } catch { return electron; }
}
// A patch is usable when the release ships one for the same runtime and every file is listed with a hash.
function planPatch(manifest, release, running) {
  if (!manifest || manifest.app !== 'SurfBar' || manifest.version !== release.version) return null;
  if (manifest.electron !== running) return null;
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
// opts.marker: file written first thing, so SurfBar knows the script is alive before it quits.
// opts.task: scheduled task to delete once done. If SurfBar never exits, nothing is touched.
function swapScript(pid, moves, exe, opts = {}) {
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  // an ArrayList keeps each pair intact (a one-element @(@(a,b)) would flatten into two strings)
  return [
    `$ErrorActionPreference = 'SilentlyContinue'`,
    ...(opts.marker ? [`Set-Content -LiteralPath ${q(opts.marker)} -Value 'started' -Encoding ASCII`] : []),
    `$moves = New-Object System.Collections.ArrayList`,
    ...moves.map(([a, b]) => `[void]$moves.Add(@(${q(a)}, ${q(b)}))`),
    `Wait-Process -Id ${Number(pid)} -Timeout 60`,
    `$alive = [bool](Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue)`,
    `if (-not $alive) {`,
    `  Start-Sleep -Milliseconds 500`,
    `  foreach ($m in $moves) {`,
    `    if (-not (Test-Path -LiteralPath $m[0])) { continue }`,
    `    for ($i = 0; $i -lt 40; $i++) { try { Move-Item -LiteralPath $m[0] -Destination $m[1] -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 250 } }`,
    `  }`,
    // started through WMI: SurfBar gets no console and no parent, so closing a terminal can't take it down
    `  $cmd = '"' + ${q(exe)} + '" --updated'`,
    `  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }`,
    `  if (-not $r -or $r.ReturnValue -ne 0) { Start-Process -FilePath ${q(exe)} -ArgumentList '--updated' }`,
    `}`,
    ...(opts.task ? [`schtasks.exe /Delete /TN ${q(opts.task)} /F | Out-Null`] : []),
  ].join('\n');
}

// Starts the swap script outside SurfBar's process tree. A plain child process can be taken down together
// with SurfBar (job objects, security tools), which left SurfBar closed after an update. Task Scheduler
// runs it on its own; a detached PowerShell is the fallback. Returns 'task' or 'spawn'.
// conhost --headless: with Windows Terminal as the default terminal, -WindowStyle Hidden still opened a visible
// tab, and closing that tab closed SurfBar too.
function launchSwap({ spawnSync, spawn, scriptPath, task, powershell = 'powershell.exe' }) {
  const run = `conhost.exe --headless ${powershell} -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${scriptPath}"`;
  const opt = { windowsHide: true, stdio: 'ignore', timeout: 15000 };
  try {
    const made = spawnSync('schtasks.exe', ['/Create', '/F', '/TN', task, '/SC', 'ONCE', '/ST', '00:00', '/IT', '/TR', run], opt);
    if (made.status === 0) {
      const ran = spawnSync('schtasks.exe', ['/Run', '/TN', task], opt);
      if (ran.status === 0) return 'task';
      spawnSync('schtasks.exe', ['/Delete', '/TN', task, '/F'], opt);
    }
  } catch { /* fall back below */ }
  spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return 'spawn';
}

// Resolves true as soon as `file` exists, false after `ms`.
async function waitForFile(file, ms, every = 150) {
  const t0 = Date.now();
  for (;;) {
    if (fs.existsSync(file)) return true;
    if (Date.now() - t0 >= ms) return false;
    await new Promise((r) => setTimeout(r, every));
  }
}

// Staged files only exist between download and swap: any found at startup belong to an update that never finished.
const STAGED = ['app.asar.download', 'app.asar.unpacked/src/platform/helper.ps1.download'];
function cleanupStaged(resourcesDir) {
  const removed = [];
  for (const rel of STAGED) {
    const p = path.join(resourcesDir, ...rel.split('/'));
    try { if (fs.existsSync(p)) { fs.rmSync(p, { force: true }); removed.push(rel); } } catch { /* in use: try next time */ }
  }
  return removed;
}

// Script files must be UTF-8 with BOM, or Windows PowerShell 5.1 misreads non-ASCII paths (user names with accents).
function writeScript(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '﻿' + text, 'utf8');
}


// Changelog text for the "Novedades" panel: every version newer than `since` up to `current`
// (only `current` when `since` is unknown), newest first, one "### Versión x" heading each when several.
function changesSince(md, current, since) {
  const parts = String(md).replace(/\r\n/g, '\n').split(/\n(?=## \d)/).map((s) => s.match(/^## (\d+\.\d+\.\d+)\n([\s\S]*)$/)).filter(Boolean);
  const pick = parts.filter((m) => cmpVer(m[1], current) <= 0 && (since ? cmpVer(m[1], since) > 0 : m[1] === current));
  if (pick.length <= 1) return pick.length ? pick[0][2].trim() : '';
  return pick.map((m) => `### Versión ${m[1]}\n${m[2].trim().split('\n').filter((l) => !l.startsWith('### ')).join('\n')}`).join('\n');
}

module.exports = { runtimeOf, changesSince, cmpVer, pickRelease, download, planPatch, stagePatch, swapScript, launchSwap, waitForFile, cleanupStaged, writeScript, sha256File };
