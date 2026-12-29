// System cleanup: only well-known, regenerable folders (temp files, crash dumps, Windows error reports).
// Only files older than `minAgeMs` are touched, symlinks/junctions are never followed, locked files are skipped.
'use strict';
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); }
const path = require('path');
const os = require('os');

const DAY = 24 * 3600 * 1000;

function targets(env = process.env, userData = '', downloads = '') {
  const home = env.USERPROFILE || os.homedir(), local = env.LOCALAPPDATA || path.join(home, 'AppData/Local');
  const roaming = env.APPDATA || path.join(home, 'AppData/Roaming');
  const L = p => path.join(local, p), R = p => path.join(roaming, p);
  const list = [], add = (id, label, dirs, desc, after, extra) => list.push({ id, label, dirs, desc, after, ...extra });
  const load = 'La primera carga puede tardar más.';
  add('temp', 'Archivos temporales', [env.TEMP || os.tmpdir()], 'Restos de apps e instaladores', 'Revisa que ya no necesites estos archivos.');
  add('crash', 'Volcados de errores', [L('CrashDumps')], 'Memoria de apps que fallaron', 'Pierdes estos datos de diagnóstico.');
  add('wer', 'Informes de errores', ['ReportArchive', 'ReportQueue'].map(p => L('Microsoft/Windows/WER/' + p)), 'Reportes de Windows', 'Ya no podrás consultar estos reportes.');
  if (userData) add('oldicons', 'Iconos antiguos', [path.join(userData, 'icons')], 'Caché anterior de SurfBar', 'Los iconos actuales se conservan.', { safe: true });
  const web = ['Cache', 'Code Cache', 'GPUCache'];
  const app = (id, label, apps, dirs, profiles = [], suffix = web) =>
    add(id, label, dirs, 'Caché de ' + label, load, { apps, profiles, suffix });
  for (const [id, name, base, exe] of [
    ['chrome', 'Chrome', 'Google/Chrome/User Data'], ['edge', 'Edge', 'Microsoft/Edge/User Data', 'msedge'],
    ['brave', 'Brave', 'BraveSoftware/Brave-Browser/User Data'], ['vivaldi', 'Vivaldi', 'Vivaldi/User Data'],
  ]) app(id, name, [exe || id], [], [L(base)]);
  const opera = ['Opera Stable', 'Opera GX Stable'].map(x => L('Opera Software/' + x));
  app('opera', 'Opera', ['opera'], opera.flatMap(p => web.map(s => path.join(p, s))), opera);
  app('firefox', 'Firefox', ['firefox'], [], [L('Mozilla/Firefox/Profiles')], ['cache2']);
  for (const [id, label, base, apps] of [
    ['discord', 'Discord', R('discord')], ['slack', 'Slack', R('Slack')], ['code', 'VS Code', R('Code')],
    ['teams', 'Teams', R('Microsoft/Teams'), ['teams', 'ms-teams']],
    ['steam', 'Steam', L('Steam/htmlcache'), ['steam', 'steamwebhelper']],
  ]) {
    const bases = [base];
    if (id === 'teams') bases.push(L('Packages/MSTeams_8wekyb3d8bbwe/LocalCache/Microsoft/MSTeams/EBWebView/Default'));
    if (id === 'steam') bases.push(path.join(base, 'Default'));
    app(id, label, apps || [id], bases.flatMap(b => web.map(s => path.join(b, s))));
  }
  app('spotify', 'Spotify', ['spotify'], [L('Spotify/Data'), L('Spotify/Browser/Cache')]);
  for (const [id, name, folders] of [['d3d', 'Direct3D', ['D3DSCache']], ['nvidia', 'NVIDIA', ['NVIDIA/DXCache', 'NVIDIA/GLCache', 'NVIDIA/ComputeCache']], ['amd', 'AMD', ['AMD/DxCache', 'AMD/GLCache', 'AMD/VkCache']]])
    add(id, name, folders.map(L), 'Sombreadores de juegos y apps', 'Pueden tardar en recompilarse.');
  add('thumbs', 'Miniaturas', [L('Microsoft/Windows/Explorer')], 'Vistas previas de Windows', 'Se vuelven a generar.', { match: /^thumbcache_.*\.db$/i, flat: true, safe: true });
  add('inet', 'Internet de Windows', [L('Microsoft/Windows/INetCache/IE')], 'Copias de páginas', load);
  if (env.SystemRoot) add('delivery', 'Optimización de distribución', [path.join(env.SystemRoot, 'ServiceProfiles/NetworkService/AppData/Local/Microsoft/Windows/DeliveryOptimization/Cache')], 'Fragmentos de actualizaciones', 'Windows puede descargarlos otra vez.');
  for (const [id, name, dir, apps] of [['npm', 'npm', 'npm-cache/_cacache', ['node']], ['pip', 'pip', 'pip/Cache', ['pip','python']], ['yarn', 'Yarn', 'Yarn/Cache', ['node','yarn']], ['nuget', 'NuGet', 'NuGet/v3-cache', ['nuget','dotnet','devenv']]])
    add(id, name, [L(dir)], 'Para desarrolladores · paquetes en caché', 'Puede ser necesario descargarlos otra vez.', { dev: true, apps });
  if (downloads) add('installers', 'Instaladores en Descargas', [downloads], 'Más de 30 días', 'Solo los que elijas van a la papelera.', { review: true, flat: true, match: /\.(exe|msi|msix|appx|msixbundle)$/i });
  return list;
}

// Compatibility for plain Node callers with temporary folders. App jobs use the streaming API below.
function plainDir(dir) {
  try { return path.isAbsolute(dir) && path.dirname(dir) !== dir && ancestors(dir).every(p => fs.lstatSync(p).isDirectory()); } catch { return false; }
}
function walk(dir, fn, depth = 0) {
  if (depth > 12 || !plainDir(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    let st;
    try { st = fs.lstatSync(p); } catch { continue; }
    if (st.isSymbolicLink()) continue; // never leave the folder
    if (st.isDirectory()) walk(p, fn, depth + 1);
    else if (st.isFile()) fn(p, st);
  }
}

function scan(list, { minAgeMs = DAY, now = Date.now() } = {}) {
  if (list.some(t => t.after) || arguments[1]?.signal) return scanAsync(list, arguments[1]);
  return list.map((t) => {
    let bytes = 0, files = 0;
    for (const d of t.dirs) walk(d, (p, st) => { if (now - st.mtimeMs >= minAgeMs) { bytes += st.size; files++; } });
    return { id: t.id, label: t.label, desc: t.desc, bytes, files };
  });
}

function removeEmptyDirs(dir, isRoot = true) {
  if (!plainDir(dir)) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    try { if (e.isDirectory() && !fs.lstatSync(p).isSymbolicLink()) removeEmptyDirs(p, false); } catch { /* skip */ }
  }
  if (!isRoot) { try { fs.rmdirSync(dir); } catch { /* not empty or in use */ } }
}

function clean(list, ids, { minAgeMs = DAY, now = Date.now() } = {}) {
  if (list.some(t => t.after) || arguments[2]?.signal) return cleanAsync(list, ids, arguments[2]);
  let freed = 0, removed = 0, skipped = 0;
  for (const t of list) {
    if (!ids.includes(t.id)) continue;
    for (const d of t.dirs) {
      walk(d, (p, st) => {
        if (now - st.mtimeMs < minAgeMs || !inside(d, p) || !plainDir(path.dirname(p)) || st.nlink !== 1) return;
        try { if (!same(st, fs.lstatSync(p))) return; fs.unlinkSync(p); freed += st.size; removed++; } catch { skipped++; }
      });
      removeEmptyDirs(d);
    }
  }
  return { freed, removed, skipped };
}

const io = fs.promises;
const inside = (root, p) => { const r = path.relative(root, p); return !!r && !path.isAbsolute(r) && r !== '..' && !r.startsWith('..' + path.sep); };
const same = (a, b) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs && a.birthtimeMs === b.birthtimeMs;
function ancestors(dir) {
  const parts = [];
  for (let p = path.resolve(dir); p !== path.dirname(p); p = path.dirname(p)) parts.unshift(p);
  return parts;
}
async function directory(dir) {
  if (!path.isAbsolute(dir) || path.dirname(dir) === dir) return false;
  try {
    for (const p of ancestors(dir)) {
      const s = await io.lstat(p);
      if (!s.isDirectory() || s.isSymbolicLink()) return false;
    }
    return true;
  } catch { return false; }
}
async function valid(root, file, st) {
  if (!inside(root, file) || !await directory(path.dirname(file))) return false;
  const cur = await io.lstat(file);
  return cur.isFile() && !cur.isSymbolicLink() && cur.nlink === 1 && same(cur, st);
}
async function locations(t, signal) {
  const dirs = new Set(t.dirs);
  for (const base of t.profiles || []) {
    if (!await directory(base)) continue;
    try {
      for await (const e of await io.opendir(base)) {
        if (signal?.aborted) break;
        if (e.isDirectory() && !e.isSymbolicLink()) for (const s of t.suffix) dirs.add(path.join(base, e.name, s));
      }
    } catch { /* inaccessible profile */ }
  }
  return dirs;
}
async function visit(root, dir, depth, t, ctx, fn) {
  if (ctx.signal?.aborted || depth > (t.depth ?? 12)) return;
  if ((!depth || ctx.strict) && !await directory(dir)) return; // only looking: the root is checked once. Before deleting, every folder is
  const batch = [];
  try {
    for await (const e of await io.opendir(dir)) {
      if (ctx.signal?.aborted) break;
      if (e.isSymbolicLink() || t.exclude?.test(e.name)) continue;
      const file = path.join(dir, e.name);
      if (e.isDirectory() && !t.flat) await visit(root, file, depth + 1, t, ctx, fn);
      else if (e.isFile() && (!t.match || t.match.test(e.name))) {
        batch.push(file);
        if (batch.length === 6) { await Promise.all(batch.splice(0).map(fn)); if (ctx.gentle && ++ctx.turns % 6 === 0) await new Promise(r => setTimeout(r, 20)); }
      }
    }
    if (!ctx.signal?.aborted) await Promise.all(batch.map(fn));
  } catch { ctx.skipped++; }
}
const excluded = /^(cookies(?:-journal)?|history(?:-journal)?|login data(?:-journal)?|passwords?|sessions?|session storage|local storage|indexeddb|storage|service worker|web data|network persistent state)$/i;
async function run(list, ids, opt = {}) {
  const { signal, progress, now = Date.now(), minAgeMs = DAY, running = [], review = new Map(), trash } = opt;
  const active = new Set(running.map(n => n.toLowerCase().replace(/\.exe$/, '')));
  const ctx = { signal, skipped: 0, strict: !!ids, gentle: !!opt.gentle, turns: 0 }, items = [], result = { removed: 0, freed: 0, recycled: 0, skipped: 0, blocked: [] };
  let checked = 0, at = 0;
  for (const t of list) {
    if (signal?.aborted) break;
    if (ids && (t.review ? !trash || !ids.some(k => review.has(k)) : !ids.includes(t.id))) continue;
    const item = { id: t.id, label: t.label, desc: t.desc, after: t.after, safe: !!t.safe, dev: !!t.dev, bytes: 0, files: 0 };
    const report = force => {
      if (progress && (force || Date.now() - at > 120)) { at = Date.now(); progress({ label: t.label, checked, freed: result.freed }); }
    };
    const busy = t.apps && (opt.unknownApps || t.apps.some(n => active.has(n)));
    let present = false;
    report(true);
    if (t.review) item.review = [];
    for (const root of await locations(t, signal)) {
      if (signal?.aborted || !await directory(root)) continue;
      present = true;
      if (busy) {
        item.note = opt.unknownApps ? 'No pude comprobar si está abierta.' : 'Cierra la app y vuelve a analizar.';
        result.blocked.push(t.label); break;
      }
      await visit(root, root, 0, { ...t, exclude: excluded }, ctx, async file => {
        if (signal?.aborted) return;
        checked++; report();
        try {
          const st = await io.lstat(file);
          if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || now - st.mtimeMs < (t.review ? Math.max(minAgeMs, 30 * DAY) : minAgeMs)) return;
          if (!ids) {
            item.bytes += st.size; item.files++;
            if (t.review) {
              const key = require('crypto').randomUUID();
              review.set(key, { file, st });
              item.review.push({ id: key, name: path.basename(file), bytes: st.size });
            }
            return;
          }
          if (t.review && !ids.some(k => { const v = review.get(k); return v && v.file === file && same(st, v.st); })) return;
          if (!await valid(root, file, st) || signal?.aborted) { ctx.skipped++; return; }
          if (t.review) { await trash(file); result.recycled++; }
          else { await io.unlink(file); result.freed += st.size; result.removed++; }
        } catch { ctx.skipped++; }
      });
    }
    if (present) items.push(item);
  }
  return ids ? { ...result, skipped: ctx.skipped, cancelled: !!signal?.aborted } : items;
}
const scanAsync = (list, opt) => run(list, null, opt);
const cleanAsync = (list, ids, opt) => run(list, Array.isArray(ids) ? ids : [], opt);
async function largest(roots, { signal, progress } = {}) {
  const top = [], ctx = { signal, skipped: 0 };
  let checked = 0, at = 0;
  for (const root of new Set(roots)) {
    await visit(root, root, 0, { depth: 48 }, ctx, async file => {
      if (signal?.aborted) return;
      checked++;
      if (progress && Date.now() - at > 150) { at = Date.now(); progress({ label: 'Archivos grandes', checked }); }
      try {
        const st = await io.lstat(file);
        if (!st.isFile() || (top.length === 50 && st.size <= top[49].bytes) || top.some(x => x.path === file)) return;
        top.push({ name: path.basename(file), path: file, bytes: st.size });
        top.sort((a, b) => b.bytes - a.bytes);
        if (top.length > 50) top.pop();
      } catch { /* gone */ }
    });
  }
  return top;
}

module.exports = { targets, scan, clean, walk, DAY, scanAsync, cleanAsync, largest, valid };
