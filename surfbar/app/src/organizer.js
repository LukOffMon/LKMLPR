// Tidy the desktop: move loose files into folders by type. Shortcuts and folders stay where they are.
// Every move is recorded so it can be undone.
'use strict';
let fs; try { fs = require('original-fs'); } catch { fs = require('fs'); }
const path = require('path');

const CATEGORIES = [
  ['Imágenes', /\.(png|jpe?g|gif|webp|bmp|heic|svg|tiff?|ico|psd|raw)$/i],
  ['Videos', /\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i],
  ['Música', /\.(mp3|wav|flac|m4a|ogg|aac|wma)$/i],
  ['PDF', /\.pdf$/i],
  ['Documentos', /\.(docx?|odt|rtf|txt|md|pages)$/i],
  ['Hojas de cálculo', /\.(xlsx?|csv|ods|numbers)$/i],
  ['Presentaciones', /\.(pptx?|odp|key)$/i],
  ['Comprimidos', /\.(zip|rar|7z|tar|gz|iso)$/i],
  ['Instaladores', /\.(exe|msi|msix|appx)$/i],
  ['Código', /\.(js|ts|py|java|cs|cpp|c|h|html|css|json|xml|sql|sh|bat|ps1)$/i],
];
const KEEP = /\.(lnk|url|ini)$/i; // shortcuts and desktop.ini stay
const categoryOf = (name) => (CATEGORIES.find(([, re]) => re.test(name)) || ['Otros'])[0];

function freeName(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  let n = name, i = 2;
  while (fs.existsSync(path.join(dir, n))) n = `${base} (${i++})${ext}`;
  return n;
}

// What would move where (nothing is changed).
function plan(desktop) {
  const moves = [];
  let entries = [];
  try { entries = fs.readdirSync(desktop, { withFileTypes: true }); } catch { return { moves, groups: {} }; }
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith('.') || e.name.startsWith('~$') || KEEP.test(e.name)) continue;
    moves.push({ name: e.name, category: categoryOf(e.name) });
  }
  const groups = {};
  for (const m of moves) groups[m.category] = (groups[m.category] || 0) + 1;
  return { moves, groups };
}

function apply(desktop, p) {
  const done = [];
  for (const m of p.moves) {
    const from = path.join(desktop, m.name);
    const dir = path.join(desktop, m.category);
    try {
      if (!fs.existsSync(from)) continue;
      fs.mkdirSync(dir, { recursive: true });
      const to = path.join(dir, freeName(dir, m.name));
      fs.renameSync(from, to);
      done.push({ from, to });
    } catch { /* file in use: leave it */ }
  }
  return done;
}

// Moves files back; removes category folders that became empty.
function undo(log) {
  let back = 0;
  const dirs = new Set();
  for (const { from, to } of [...log].reverse()) {
    try {
      if (!fs.existsSync(to)) continue;
      const dest = fs.existsSync(from) ? path.join(path.dirname(from), freeName(path.dirname(from), path.basename(from))) : from;
      fs.renameSync(to, dest); back++; dirs.add(path.dirname(to));
    } catch { /* skip */ }
  }
  for (const d of dirs) { try { if (!fs.readdirSync(d).length) fs.rmdirSync(d); } catch { /* keep */ } }
  return back;
}

module.exports = { plan, apply, undo, categoryOf, CATEGORIES };
