// Background file index over the user's folders, searched from the dock.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const { norm } = require('./renderer/core.js');

const SKIP = new Set(['node_modules', '.git', 'AppData', '$RECYCLE.BIN', 'System Volume Information', '__pycache__', '.cache', '.npm', '.vscode', 'venv', '.venv', 'Library', 'dist', 'build', 'obj', 'bin']);
const KINDS = [
  [/\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i, 'Video'],
  [/\.(png|jpe?g|gif|webp|bmp|heic|svg|tiff?)$/i, 'Imagen'],
  [/\.(mp3|wav|flac|m4a|ogg|aac)$/i, 'Audio'],
  [/\.(pdf)$/i, 'PDF'],
  [/\.(docx?|odt|rtf|txt|md)$/i, 'Documento'],
  [/\.(xlsx?|csv|ods)$/i, 'Hoja de cálculo'],
  [/\.(pptx?|odp|key)$/i, 'Presentación'],
  [/\.(zip|rar|7z|tar|gz)$/i, 'Archivo comprimido'],
  [/\.(exe|msi|lnk|bat|cmd)$/i, 'Programa'],
];
const kindOf = (name, dir) => (dir ? 'Carpeta' : (KINDS.find(([re]) => re.test(name)) || [null, 'Archivo'])[1]);

function roots() {
  const h = os.homedir();
  const names = ['Desktop', 'Escritorio', 'Documents', 'Documentos', 'Downloads', 'Descargas', 'Pictures', 'Imágenes', 'Videos', 'Vídeos', 'Music', 'Música', 'OneDrive'];
  const set = new Set();
  for (const n of names) {
    const p = path.join(h, n);
    try { if (fs.statSync(p).isDirectory()) set.add(fs.realpathSync(p)); } catch { /* missing */ }
  }
  return [...set];
}

class FileIndex {
  constructor() { this.items = []; this.building = false; this.builtAt = 0; }

  async build(max = 80000) {
    if (this.building) return;
    this.building = true;
    const out = [];
    const stack = roots().map((r) => [r, 0]);
    const seen = new Set();
    let n = 0;
    try {
      while (stack.length && out.length < max) {
        const [dir, depth] = stack.pop();
        if (seen.has(dir)) continue; seen.add(dir);
        let entries;
        try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) {
          if (e.name.startsWith('.') || e.name.startsWith('~$') || SKIP.has(e.name) || /^desktop\.ini$|^thumbs\.db$/i.test(e.name)) continue;
          const full = path.join(dir, e.name);
          const isDir = e.isDirectory();
          out.push({ name: e.name, lower: norm(e.name), path: full, dir: isDir });
          if (isDir && depth < 7) stack.push([full, depth + 1]);
        }
        if (++n % 200 === 0) await new Promise((r) => setImmediate(r)); // stay responsive
      }
    } finally {
      this.items = out; this.builtAt = Date.now(); this.building = false;
    }
  }

  search(query, limit = 8) {
    const q = norm(String(query || '')).trim();
    if (q.length < 2) return [];
    const parts = q.split(/\s+/);
    const scored = [], word = new RegExp(`(^|[\\s_\\-.])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    for (const it of this.items) {
      if (!parts.every((p) => it.lower.includes(p))) continue;
      let s = 0;
      const base = it.lower.replace(/\.[^.]+$/, '');
      if (base === q) s += 100;
      if (it.lower.startsWith(q)) s += 50;
      if (word.test(it.lower)) s += 25;
      s -= it.path.length / 40;
      if (it.dir) s += 5;
      scored.push([s, it]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const out = [];
    for (const [, it] of scored) {
      let st; try { st = fs.statSync(it.path); } catch { continue; } // deleted since the last index
      out.push({ name: it.name, path: it.path, dir: it.dir, kind: kindOf(it.name, it.dir), folder: path.dirname(it.path), mtime: st.mtimeMs, size: st.size });
      if (out.length >= limit) break;
    }
    return out;
  }
}

module.exports = { FileIndex, kindOf };
