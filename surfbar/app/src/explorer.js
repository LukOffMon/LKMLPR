'use strict';
// Archivos: SurfBar's own file explorer, main-process side. File work only, no Electron here (deps are passed in),
// so every operation can be tested on a temporary folder.
// Two rules: nothing is ever overwritten (a taken name gets " (2)") and deleting always goes to the recycle bin.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { kindOf } = require('./files');

const LABELS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'];
const BAD_NAME = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const HIDDEN = /^(\.|~\$)|^(desktop\.ini|thumbs\.db|ntuser.*|\$recycle\.bin|system volume information)$/i;
const VIEWS = ['grid', 'list', 'columns', 'gallery'];
const SORTS = ['name', 'date', 'size', 'kind'];
const GROUPS = ['none', 'kind', 'date', 'letter'];
const DEFAULT_VIEW = { view: 'grid', size: 104, sort: 'name', desc: false, group: 'none' };

function badName(name) {
  const n = String(name || '').trim();
  if (!n) return 'Escribe un nombre';
  if (n === '.' || n === '..' || BAD_NAME.test(n)) return 'Un nombre no puede llevar \\ / : * ? " < > |';
  if (RESERVED.test(n) || /[. ]$/.test(n)) return 'Windows no permite ese nombre';
  if (n.length > 240) return 'Ese nombre es demasiado largo';
  return '';
}
const splitName = (name, dir) => { const e = dir ? '' : path.extname(name); return [e ? name.slice(0, -e.length) : name, e]; };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r)); };

// New names for a batch: find/replace, prefix, suffix, letter case and numbering. Pure, used for the live preview too.
function batchNames(items, o = {}) {
  let n = Number.isFinite(+o.start) ? +o.start : 1;
  const width = String(n + items.length - 1).length;
  return items.map((it) => {
    let [base, ext] = splitName(it.name, it.dir);
    if (o.base) base = String(o.base);
    if (o.find) {
      if (o.regex) { try { base = base.replace(new RegExp(o.find, 'gi'), o.replace || ''); } catch { /* unfinished pattern while typing */ } }
      else base = base.split(o.find).join(o.replace || '');
    }
    if (o.kase === 'upper') base = base.toUpperCase();
    else if (o.kase === 'lower') base = base.toLowerCase();
    else if (o.kase === 'title') base = base.toLowerCase().replace(/(^|[\s_\-(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
    base = (o.prefix || '') + base + (o.suffix || '');
    if (o.number || o.base) base = `${base}${base ? ' ' : ''}${String(n++).padStart(width, '0')}`;
    return (base.trim() || splitName(it.name, it.dir)[0]) + ext;
  });
}

async function exists(p) { try { await fsp.lstat(p); return true; } catch { return false; } }
async function freeName(dir, name, isDir, taken) {
  const [b, e] = splitName(name, isDir);
  let out = name;
  for (let i = 2; await exists(path.join(dir, out)) || (taken && taken.has(out.toLowerCase())); i++) out = `${b} (${i})${e}`;
  return out;
}

function createExplorer(deps) {
  const file = path.join(deps.userData, 'explorer.json');
  const emit = deps.emit || (() => {});
  let st = {};
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
  const str = (a, n) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, n) : []);
  const state = {
    favorites: str(st.favorites, 40), recent: str(st.recent, 30), shelf: str(st.shelf, 200), tabs: str(st.tabs, 20),
    labels: st.labels && typeof st.labels === 'object' && !Array.isArray(st.labels) ? st.labels : {},
    views: st.views && typeof st.views === 'object' && !Array.isArray(st.views) ? st.views : {},
    painted: st.painted && typeof st.painted === 'object' && !Array.isArray(st.painted) ? st.painted : {},
    prefs: { hidden: false, ext: true, preview: true, sidebar: true, dual: false, ...(st.prefs && typeof st.prefs === 'object' ? st.prefs : {}) },
  };
  let saveTimer = null;
  function write() {
    clearTimeout(saveTimer); saveTimer = null;
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(state)); fs.renameSync(file + '.tmp', file); } catch (e) { console.error('explorer save', e.message); }
  }
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(write, 300); };
  const flush = () => { if (saveTimer) write(); };

  // ---------------------------------------------------------------- reading
  function entry(dir, name, s, isDir) {
    const p = path.join(dir, name);
    return { name, path: p, dir: isDir, size: isDir ? 0 : s.size, mtime: s.mtimeMs, btime: s.birthtimeMs, kind: kindOf(name, isDir), hidden: HIDDEN.test(name), label: state.labels[p] || '' };
  }
  async function stat(p) { const s = await fsp.stat(p); return entry(path.dirname(p), path.basename(p) || p, s, s.isDirectory()); }
  async function many(list) {
    const out = [];
    for (let i = 0; i < list.length; i += 64) out.push(...await Promise.all(list.slice(i, i + 64).map((p) => stat(p).catch(() => null))));
    return out.filter(Boolean);
  }
  async function list(dir) {
    if (!path.isAbsolute(String(dir || ''))) throw new Error('Esa ruta no es válida');
    dir = path.resolve(dir);
    let names;
    try { names = await fsp.readdir(dir, { withFileTypes: true }); }
    catch (e) { throw new Error(e.code === 'ENOENT' ? 'Esa carpeta ya no existe' : e.code === 'ENOTDIR' ? 'Eso es un archivo, no una carpeta' : e.code === 'EPERM' || e.code === 'EACCES' ? 'Windows no te da permiso para ver esta carpeta' : 'No se pudo abrir la carpeta'); }
    const out = [];
    for (let i = 0; i < names.length; i += 64) {
      out.push(...await Promise.all(names.slice(i, i + 64).map(async (d) => {
        try { const s = await fsp.stat(path.join(dir, d.name)); return entry(dir, d.name, s, s.isDirectory()); } catch { return null; } // locked system files
      })));
    }
    return { dir, parent: path.dirname(dir) === dir ? null : path.dirname(dir), items: out.filter(Boolean), own: !!state.views[dir], view: { ...DEFAULT_VIEW, ...(state.views[dir] || state.views['*'] || {}) } };
  }
  function places() {
    const h = os.homedir(), P = deps.paths || {};
    return [['desktop', 'Escritorio', 'desktop'], ['downloads', 'Descargas', 'import'], ['documents', 'Documentos', 'note'], ['pictures', 'Imágenes', 'image'], ['music', 'Música', 'music'], ['videos', 'Videos', 'video']]
      .map(([k, name, icon]) => ({ key: k, name, icon, path: P[k] || path.join(h, k) })).filter((x) => fs.existsSync(x.path)).concat([{ key: 'home', name: 'Tu carpeta', icon: 'star', path: h }]);
  }
  function touchRecent(p) { state.recent = [p, ...state.recent.filter((x) => x !== p)].slice(0, 30); save(); }

  // Long walks (search, folder size, duplicates) share one cancel switch per kind.
  const runs = {};
  const start = (k) => (runs[k] = {}); // a new run replaces the old one
  async function walk(root, tok, kind, visit) {
    const stack = [root]; let n = 0;
    while (stack.length) {
      if (tok && runs[kind] !== tok) return false;
      const dir = stack.pop();
      let names; try { names = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const d of names) {
        if (d.isSymbolicLink()) continue; // junctions would loop or count twice
        const p = path.join(dir, d.name);
        if (d.isDirectory()) stack.push(p);
        if (await visit(p, d) === false) return true;
      }
      if (++n % 40 === 0) await new Promise((r) => setImmediate(r));
    }
    return true;
  }
  async function search(root, q, limit = 400) {
    const tok = start('search');
    const parts = norm(q).split(/\s+/).filter(Boolean), hits = [];
    if (!parts.length) return [];
    await walk(root, tok, 'search', (p, d) => { const n = norm(d.name); if (!HIDDEN.test(d.name) && parts.every((x) => n.includes(x))) hits.push(p); return hits.length < limit; });
    return runs.search === tok ? many(hits) : null; // null: another search took over
  }
  async function folderSize(p) {
    const tok = start('size'); let bytes = 0, count = 0;
    const s = await fsp.stat(p); if (!s.isDirectory()) return { bytes: s.size, files: 1, done: true };
    const done = await walk(p, tok, 'size', async (f, d) => { if (d.isFile()) { try { bytes += (await fsp.lstat(f)).size; count++; } catch { /* vanished */ } } });
    return { bytes, files: count, done };
  }
  // What fills this folder: each child with everything it holds
  async function spaceMap(dir) {
    const tok = start('map'), out = [];
    for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
      if (runs.map !== tok) return null;
      if (d.isSymbolicLink()) continue;
      const p = path.join(dir, d.name); let bytes = 0;
      if (d.isDirectory()) await walk(p, tok, 'map', async (f, x) => { if (x.isFile()) { try { bytes += (await fsp.lstat(f)).size; } catch { /* vanished */ } } });
      else { try { bytes = (await fsp.lstat(p)).size; } catch { /* vanished */ } }
      out.push({ name: d.name, path: p, dir: d.isDirectory(), bytes });
    }
    return out.sort((a, b) => b.bytes - a.bytes);
  }
  const hashFile = (p) => new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (b) => h.update(b)).on('end', () => resolve(h.digest('hex'))).on('error', reject); });
  // Same size first, then the same content: only true copies are listed
  async function duplicates(dir) {
    const tok = start('dup'), bySize = new Map();
    await walk(dir, tok, 'dup', async (p, d) => { if (!d.isFile()) return; try { const s = (await fsp.lstat(p)).size; if (s > 0) bySize.set(s, [...(bySize.get(s) || []), p]); } catch { /* vanished */ } });
    const groups = [];
    for (const [size, ps] of [...bySize].filter(([, x]) => x.length > 1).sort((a, b) => b[0] - a[0])) {
      const byHash = new Map();
      for (const p of ps) { if (runs.dup !== tok) return null; try { const k = await hashFile(p); byHash.set(k, [...(byHash.get(k) || []), p]); } catch { /* locked */ } }
      for (const g of byHash.values()) if (g.length > 1) groups.push({ size, paths: g });
      if (groups.length >= 200) break;
    }
    return groups;
  }
  async function textPreview(p, max = 60000) {
    const f = await fsp.open(p, 'r');
    try {
      const b = Buffer.alloc(max); const { bytesRead } = await f.read(b, 0, max, 0); const x = b.subarray(0, bytesRead);
      if (x[0] === 0xff && x[1] === 0xfe) return x.toString('utf16le').slice(1);
      return x.includes(0) ? null : x.toString('utf8').replace(/^﻿/, ''); // a zero byte: not text
    } finally { await f.close(); }
  }

  // ---------------------------------------------------------------- changing things
  const undo = [];
  const remember = (u) => { undo.push(u); if (undo.length > 40) undo.shift(); };
  // labels, favorites and views follow a file that was renamed or moved
  function follow(from, to) {
    const fix = (p) => (p === from ? to : p.startsWith(from + path.sep) ? to + p.slice(from.length) : p);
    for (const k of ['labels', 'views', 'painted']) state[k] = Object.fromEntries(Object.entries(state[k]).map(([p, v]) => [fix(p), v]));
    for (const k of ['favorites', 'recent', 'shelf', 'tabs']) state[k] = [...new Set(state[k].map(fix))];
    save();
  }
  async function create(dir, name, isDir) {
    const bad = badName(name); if (bad) throw new Error(bad);
    const n = await freeName(dir, name.trim(), isDir), p = path.join(dir, n);
    if (isDir) await fsp.mkdir(p); else await fsp.writeFile(p, '', { flag: 'wx' });
    remember({ op: 'create', items: [p] });
    return stat(p);
  }
  async function rename(p, name) {
    const bad = badName(name); if (bad) throw new Error(bad);
    const to = path.join(path.dirname(p), name.trim());
    if (to === p) return stat(p);
    if (!same(to, p) && await exists(to)) throw new Error(`Ya hay algo llamado «${name.trim()}» aquí`);
    await fsp.rename(p, to); follow(p, to);
    remember({ op: 'move', items: [[p, to]] });
    return stat(to);
  }
  async function renameMany(paths, opts) {
    const items = await many(paths), names = batchNames(items, opts), seen = new Set(), pairs = [];
    items.forEach((it, i) => {
      const bad = badName(names[i]); if (bad) throw new Error(`${names[i]}: ${bad}`);
      const to = path.join(path.dirname(it.path), names[i]);
      if (seen.has(to.toLowerCase())) throw new Error(`Dos archivos quedarían como «${names[i]}»`);
      seen.add(to.toLowerCase()); if (to !== it.path) pairs.push([it.path, to]);
    });
    const olds = new Set(pairs.map(([a]) => a.toLowerCase()));
    for (const [, to] of pairs) if (!olds.has(to.toLowerCase()) && await exists(to)) throw new Error(`Ya existe «${path.basename(to)}»`);
    // two steps through temporary names, so swapping a↔b works; anything failing puts every name back
    const tmp = pairs.map(([a]) => path.join(path.dirname(a), `.surf-${crypto.randomUUID().slice(0, 8)}`)), done = [];
    try {
      for (let i = 0; i < pairs.length; i++) { await fsp.rename(pairs[i][0], tmp[i]); done.push([pairs[i][0], tmp[i]]); }
      for (let i = 0; i < pairs.length; i++) { await fsp.rename(tmp[i], pairs[i][1]); done.push([tmp[i], pairs[i][1]]); }
    } catch (e) { for (const [a, b] of done.reverse()) await fsp.rename(b, a).catch(() => {}); throw new Error('No se pudo renombrar: ' + (e.code === 'EBUSY' || e.code === 'EPERM' ? 'un archivo está en uso' : e.message)); }
    pairs.forEach(([a, b]) => follow(a, b));
    if (pairs.length) remember({ op: 'move', items: pairs });
    return pairs.length;
  }

  let jobSeq = 0; const jobs = new Map();
  async function measure(p) { let bytes = 0; const s = await fsp.lstat(p); if (!s.isDirectory()) return s.size; await walk(p, null, '', async (f, d) => { if (d.isFile()) bytes += (await fsp.lstat(f)).size; }); return bytes; }
  async function copyTree(from, to, job) {
    if (job.cancelled) throw new Error('cancelled');
    const s = await fsp.lstat(from);
    if (s.isSymbolicLink()) { await fsp.symlink(await fsp.readlink(from), to); return; } // failing is right: a move must not lose the link
    if (s.isDirectory()) { await fsp.mkdir(to); for (const n of await fsp.readdir(from)) await copyTree(path.join(from, n), path.join(to, n), job); await fsp.utimes(to, s.atime, s.mtime).catch(() => {}); return; }
    job.name = path.basename(from);
    if (s.size < 32 * 1048576) { await fsp.copyFile(from, to, fs.constants.COPYFILE_EXCL); job.done += s.size; job.tick(); }
    else await new Promise((resolve, reject) => {
      const r = fs.createReadStream(from, { highWaterMark: 4 * 1048576 }), w = fs.createWriteStream(to, { flags: 'wx' });
      r.on('data', (b) => { job.done += b.length; job.tick(); if (job.cancelled) { r.destroy(new Error('cancelled')); } });
      r.on('error', (e) => { w.destroy(); reject(e); }); w.on('error', (e) => { r.destroy(); reject(e); }); w.on('close', () => { if (!r.destroyed || r.readableEnded) resolve(); }); r.pipe(w);
    });
    await fsp.utimes(to, s.atime, s.mtime).catch(() => {});
  }
  // copy or move a list into `dir`. Moving between drives copies first and only then removes the original.
  async function transfer(paths, dir, move) {
    dir = path.resolve(dir);
    if (!(await fsp.stat(dir)).isDirectory()) throw new Error('El destino no es una carpeta');
    const list2 = [...new Set(paths.map((p) => path.resolve(p)))];
    for (const p of list2) if (inside(dir, p) && (await fsp.stat(p)).isDirectory()) throw new Error('No se puede poner una carpeta dentro de sí misma');
    const job = { id: ++jobSeq, move: !!move, total: 0, done: 0, name: '', cancelled: false, at: 0, tick(force) { const now = Date.now(); if (force || now - job.at > 120) { job.at = now; emit('job', { id: job.id, move: job.move, total: job.total, done: job.done, name: job.name, dir }); } } };
    jobs.set(job.id, job);
    const out = [], failed = [];
    let current = null;
    try {
      const work = list2.filter((p) => !(move && same(path.dirname(p), dir))); // moving onto its own folder: nothing to do
      for (const p of work) job.total += await measure(p).catch(() => 0);
      job.tick(true);
      for (const p of work) {
        if (job.cancelled) break;
        const isDir = (await fsp.stat(p)).isDirectory(), to = path.join(dir, await freeName(dir, path.basename(p), isDir));
        try {
          if (move) {
            try { await fsp.rename(p, to); out.push([p, to]); follow(p, to); continue; } catch (e) { if (e.code !== 'EXDEV') throw e; }
            current = to; await copyTree(p, to, job);
            if (await measure(p) !== await measure(to)) throw new Error('la copia no quedó completa');
            await fsp.rm(p, { recursive: true }); current = null; out.push([p, to]); follow(p, to);
          } else { current = to; await copyTree(p, to, job); current = null; out.push([p, to]); }
        } catch (e) {
          if (current) { await fsp.rm(current, { recursive: true, force: true }).catch(() => {}); current = null; } // our own half-made copy
          if (!job.cancelled) failed.push({ name: path.basename(p), why: e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES' ? 'está en uso o sin permiso' : e.code === 'ENOSPC' ? 'no hay espacio' : e.message });
        }
      }
    } finally { jobs.delete(job.id); emit('job', { id: job.id, end: true }); }
    if (out.length) remember({ op: move ? 'move' : 'copy', items: out });
    return { items: out.map(([, to]) => to), failed, cancelled: job.cancelled };
  }
  const cancel = (id) => { const j = jobs.get(id); if (j) j.cancelled = true; return !!j; };
  async function trash(paths) {
    const failed = []; let n = 0;
    for (const p of paths) { try { await deps.trash(p); n++; delete state.labels[p]; state.favorites = state.favorites.filter((x) => x !== p); state.shelf = state.shelf.filter((x) => x !== p); } catch { failed.push(path.basename(p)); } }
    save(); return { n, failed };
  }
  async function undoLast() {
    const u = undo.pop(); if (!u) return null;
    if (u.op === 'move') {
      let n = 0; const back = [];
      // the same two steps as a batch rename, for names that were swapped
      for (const [from, to] of u.items) { if (!await exists(to)) continue; const t = path.join(path.dirname(to), `.surf-${crypto.randomUUID().slice(0, 8)}`); await fsp.rename(to, t); back.push([t, from, to]); }
      for (const [t, from, to] of back) {
        const dir = path.dirname(from); await fsp.mkdir(dir, { recursive: true });
        const dest = path.join(dir, await freeName(dir, path.basename(from), false));
        try { await fsp.rename(t, dest); } catch (e) { if (e.code !== 'EXDEV') { await fsp.rename(t, to); throw e; } await copyTree(t, dest, { done: 0, tick() {} }); await fsp.rm(t, { recursive: true }); }
        follow(to, dest); n++;
      }
      return { op: 'move', n };
    }
    // undoing a copy or a new file sends it to the recycle bin, never deletes it for good
    const ps = u.op === 'copy' ? u.items.map((x) => x[1]) : u.items, r = await trash((await many(ps)).map((x) => x.path));
    return { op: u.op, n: r.n };
  }
  const tar = (args, cwd) => new Promise((resolve, reject) => deps.execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), args, { windowsHide: true, cwd, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? reject(new Error(String(err || e.message).split('\n')[0].slice(0, 160))) : resolve())));
  async function zip(paths) {
    const dir = path.dirname(paths[0]); if (paths.some((p) => path.dirname(p) !== dir)) throw new Error('Elige archivos de una misma carpeta');
    const base = paths.length === 1 ? splitName(path.basename(paths[0]), false)[0] : path.basename(dir) || 'Archivos';
    const out = path.join(dir, await freeName(dir, base + '.zip', false));
    try { await tar(['-a', '-c', '-f', out, '--', ...paths.map((p) => './' + path.basename(p))], dir); } catch (e) { await fsp.rm(out, { force: true }); throw e; }
    remember({ op: 'create', items: [out] }); return stat(out);
  }
  async function unzip(p) {
    const dir = path.dirname(p), to = path.join(dir, await freeName(dir, splitName(path.basename(p), false)[0], true));
    await fsp.mkdir(to);
    try { await tar(['-x', '-f', p, '-C', to], dir); } catch (e) { await fsp.rm(to, { recursive: true, force: true }); throw e; } // tar itself refuses paths that leave the folder
    remember({ op: 'create', items: [to] }); return stat(to);
  }

  // ---------------------------------------------------------------- what SurfBar remembers
  function label(paths, color) { for (const p of paths) { if (LABELS.includes(color)) state.labels[p] = color; else delete state.labels[p]; } save(); return true; }
  async function labeled(color) { return many(Object.keys(state.labels).filter((p) => state.labels[p] === color)); }
  function favorite(p, on) { state.favorites = state.favorites.filter((x) => x !== p); if (on) state.favorites.push(p); save(); return state.favorites; }
  function shelf(op, paths = []) { if (op === 'add') state.shelf = [...new Set([...state.shelf, ...paths])].slice(0, 200); else if (op === 'remove') state.shelf = state.shelf.filter((x) => !paths.includes(x)); else if (op === 'clear') state.shelf = []; save(); return many(state.shelf); }
  function setView(dir, v, all) {
    const o = { view: VIEWS.includes(v.view) ? v.view : 'grid', size: Math.min(220, Math.max(64, +v.size || 104)), sort: SORTS.includes(v.sort) ? v.sort : 'name', desc: !!v.desc, group: GROUPS.includes(v.group) ? v.group : 'none' };
    if (all) state.views = { '*': o }; else { delete state.views[dir]; state.views[dir] = o; const ks = Object.keys(state.views).filter((k) => k !== '*'); if (ks.length > 300) delete state.views[ks[0]]; }
    save(); return o;
  }
  function setPrefs(p) { for (const k of ['hidden', 'ext', 'preview', 'sidebar', 'dual']) if (typeof p[k] === 'boolean') state.prefs[k] = p[k]; save(); return state.prefs; }
  const setTabs = (t) => { state.tabs = str(t, 20); save(); return true; };

  // ---------------------------------------------------------------- colored folders in Windows' own Explorer
  // Writes the desktop.ini Windows reads for a custom folder icon. A folder that already has one is left alone.
  const attrib = (args) => new Promise((resolve) => deps.execFile('attrib.exe', args, { windowsHide: true }, () => resolve()));
  async function paint(p, color, png) {
    const ini = path.join(p, 'desktop.ini'), ours = !!state.painted[p];
    if (!(await fsp.stat(p)).isDirectory()) throw new Error('Solo se pintan carpetas');
    if (await exists(ini) && !ours) throw new Error('Windows ya usa un icono propio en esa carpeta');
    if (ours) { await attrib(['-h', '-s', ini]); await fsp.rm(ini, { force: true }); }
    if (!color) { delete state.painted[p]; save(); await attrib(['-r', p]); if (deps.shellChanged) await deps.shellChanged(p); return true; }
    if (!LABELS.includes(color)) throw new Error('Color desconocido');
    const dir = path.join(deps.userData, 'folder-icons'), ico = path.join(dir, `folder-${color}.ico`);
    await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(ico, icoFromPng(Buffer.from(png)));
    await fsp.writeFile(ini, '﻿' + `[.ShellClassInfo]\r\nIconResource=${ico},0\r\n`, 'utf16le');
    await attrib(['+h', '+s', ini]); await attrib(['+r', p]); // Windows only reads desktop.ini in a read-only (or system) folder
    state.painted[p] = color; save(); if (deps.shellChanged) await deps.shellChanged(p);
    return true;
  }
  return { state, list, stat, many, places, touchRecent, search, folderSize, spaceMap, duplicates, textPreview, create, rename, renameMany, transfer, cancel, trash, undoLast, canUndo: () => undo.length, zip, unzip, label, labeled, favorite, shelf, setView, setPrefs, setTabs, paint, flush, stop: (k) => { runs[k] = null; } };
}
// An .ico holding one 256 px PNG (Windows Vista and later read it)
function icoFromPng(png) {
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('Icono no válido');
  const h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

module.exports = { createExplorer, batchNames, badName, icoFromPng, inside, LABELS, VIEWS, DEFAULT_VIEW };
