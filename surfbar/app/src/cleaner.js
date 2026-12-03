// System cleanup: only well-known, regenerable folders (temp files, crash dumps, Windows error reports).
// Only files older than `minAgeMs` are touched, symlinks/junctions are never followed, locked files are skipped.
'use strict';
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); }
const path = require('path');
const os = require('os');

const DAY = 24 * 3600 * 1000;

function targets(env = process.env, userData = '') {
  const local = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [
    { id: 'temp', label: 'Archivos temporales', desc: 'Lo que dejan instaladores y apps en tu carpeta Temp', dirs: [os.tmpdir()] },
    { id: 'crash', label: 'Volcados de errores', desc: 'Copias de memoria de apps que se cerraron solas', dirs: [path.join(local, 'CrashDumps')] },
    { id: 'wer', label: 'Informes de errores de Windows', desc: 'Reportes ya enviados o en cola', dirs: [path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportArchive'), path.join(local, 'Microsoft', 'Windows', 'WER', 'ReportQueue')] },
    ...(userData ? [{ id: 'oldicons', label: 'Caché antigua de SurfBar', desc: 'Iconos guardados por versiones anteriores', dirs: [path.join(userData, 'icons')] }] : []),
  ];
}

// Walks a directory without following links; calls fn(file, stat) for regular files.
function walk(dir, fn, depth = 0) {
  if (depth > 12) return;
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
  return list.map((t) => {
    let bytes = 0, files = 0;
    for (const d of t.dirs) walk(d, (p, st) => { if (now - st.mtimeMs >= minAgeMs) { bytes += st.size; files++; } });
    return { id: t.id, label: t.label, desc: t.desc, bytes, files };
  });
}

function removeEmptyDirs(dir, isRoot = true) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    try { if (e.isDirectory() && !fs.lstatSync(p).isSymbolicLink()) removeEmptyDirs(p, false); } catch { /* skip */ }
  }
  if (!isRoot) { try { fs.rmdirSync(dir); } catch { /* not empty or in use */ } }
}

function clean(list, ids, { minAgeMs = DAY, now = Date.now() } = {}) {
  let freed = 0, removed = 0, skipped = 0;
  for (const t of list) {
    if (!ids.includes(t.id)) continue;
    for (const d of t.dirs) {
      walk(d, (p, st) => {
        if (now - st.mtimeMs < minAgeMs) return;
        try { fs.unlinkSync(p); freed += st.size; removed++; } catch { skipped++; }
      });
      removeEmptyDirs(d);
    }
  }
  return { freed, removed, skipped };
}

module.exports = { targets, scan, clean, walk, DAY };
