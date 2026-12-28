'use strict';
// Archivos: SurfBar's own file explorer, main-process side. File work only, no Electron here (deps are passed in),
// so every operation can be tested on a temporary folder.
// Two rules: nothing is overwritten unless you chose «Reemplazar» for that very file (a taken name gets " (2)"), and
// deleting goes to the recycle bin, except `permanent`, which needs your confirmation.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { readZip, extractEntry, writeZip } = require('./zip');
const os = require('os');
const crypto = require('crypto');
const { kindOf } = require('./files');
const { webUrl } = require('./browser');
const { familyOf, parseSearch, matchesSearch } = require('./renderer/os.js');

const LABELS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'];
const BAD_NAME = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const HIDDEN = /^(\.|~\$)|^(desktop\.ini|thumbs\.db|ntuser.*|\$recycle\.bin|system volume information)$/i;
const TEXTUAL = /\.(txt|md|json|jsx?|tsx?|mjs|cjs|css|scss|html?|xml|csv|log|ini|cfg|conf|ya?ml|toml|py|rb|php|java|kt|cs|c|h|cpp|hpp|rs|go|sh|ps1|bat|cmd|sql|srt|vtt|lua|svg|tex|url)$/i;
const VIEWS = ['grid', 'list', 'columns', 'gallery', 'compact', 'tiles', 'content'];
const SORTS = ['name', 'date', 'size', 'kind', 'created', 'ext', 'label', 'folder'];
const GROUPS = ['none', 'kind', 'date', 'letter', 'size'];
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
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r)); };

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
// The first free name in `dir`: «a», «a (2)», … It stays reserved until release(), so two copies at once never pick the same one.
const writing = new Set();
async function claim(dir, name, isDir) {
  const [b, e] = splitName(name, isDir);
  for (let i = 1; ; i++) {
    const p = path.join(dir, i === 1 ? name : `${b} (${i})${e}`), k = p.toLowerCase();
    if (!await exists(p) && !writing.has(k)) { writing.add(k); return p; }
  }
}
const release = (p) => writing.delete(p.toLowerCase());
const why = (e) => ({ ENOENT: 'ya no existe', EBUSY: 'está en uso o sin permiso', EPERM: 'está en uso o sin permiso', EACCES: 'está en uso o sin permiso', ENOSPC: 'no hay espacio', EEXIST: 'ya hay algo con ese nombre', ENAMETOOLONG: 'la ruta queda demasiado larga' }[e.code] || e.message);

function createExplorer(deps) {
  const file = path.join(deps.userData, 'explorer.json');
  const emit = deps.emit || (() => {});
  let st = {};
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
  const str = (a, n) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, n) : []);
  const state = {
    searches: (Array.isArray(st.searches) ? st.searches : []).filter((o) => typeof o?.dir === 'string' && typeof o.q === 'string').slice(0, 20), destinations: str(st.destinations, 10),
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
  async function stat(p) { const s = await fsp.stat(p); return { ...entry(path.dirname(p), path.basename(p) || p, s, s.isDirectory()), path: p, label: state.labels[p] || '' }; } // a drive has no name to join
  async function many(list) {
    const out = [];
    for (let i = 0; i < list.length; i += 64) out.push(...await Promise.all(list.slice(i, i + 64).map((p) => stat(p).catch(() => null))));
    return out.filter(Boolean);
  }
  async function list(dir, lazy = false) {
    if (!path.isAbsolute(String(dir || ''))) throw new Error('Esa ruta no es válida');
    dir = path.resolve(dir);
    let names, stamp;
    try { stamp = (await fsp.stat(dir)).mtimeMs; names = await fsp.readdir(dir, { withFileTypes: true }); }
    catch (e) { throw new Error(e.code === 'ENOENT' ? 'Esa carpeta ya no existe' : e.code === 'ENOTDIR' ? 'Eso es un archivo, no una carpeta' : e.code === 'EPERM' || e.code === 'EACCES' ? 'Windows no te da permiso para ver esta carpeta' : 'No se pudo abrir la carpeta'); }
    const out = [];
    if (lazy && names.length > 1000) {
      for (const d of names) out.push({ ...entry(dir, d.name, {}, d.isDirectory()), lazy: true });
    } else for (let i = 0; i < names.length; i += 64) {
      out.push(...await Promise.all(names.slice(i, i + 64).map(async (d) => {
        try { const s = await fsp.stat(path.join(dir, d.name)); return entry(dir, d.name, s, s.isDirectory()); } catch { return null; } // locked system files
      })));
    }
    return { dir, parent: path.dirname(dir) === dir ? null : path.dirname(dir), stamp, items: out.filter(Boolean), own: !!state.views[dir], view: { ...DEFAULT_VIEW, ...(state.views[dir] || state.views['*'] || {}) } };
  }
  function places() {
    const h = os.homedir(), P = deps.paths || {};
    const cloud = [...Object.entries(process.env).filter(([k]) => /^OneDrive/i.test(k)).map(([, p]) => p), ...['Dropbox', 'Google Drive', 'iCloudDrive', 'Box'].map((n) => path.join(h, n))];
    return [['desktop', 'Escritorio', 'desktop'], ['downloads', 'Descargas', 'import'], ['documents', 'Documentos', 'note'], ['pictures', 'Imágenes', 'image'], ['music', 'Música', 'music'], ['videos', 'Videos', 'video']]
      .map(([k, name, icon]) => ({ key: k, name, icon, path: P[k] || path.join(h, k) })).filter((x) => fs.existsSync(x.path)).concat([{ key: 'home', name: 'Tu carpeta', icon: 'star', path: h }], [...new Set(cloud)].filter((p) => p && fs.statSync(p, { throwIfNoEntry: false })?.isDirectory()).map((p) => ({ key: 'cloud', path: p, name: path.basename(p), icon: 'folder' })));
  }
  function address(value) {
    const p = value.trim().replace(/^"|"$/g, '').replace(/\//g, path.sep).replace(/%([\w()]+)%/g, (s, k) => process.env[k] || s);
    if (/^[a-z]:$/i.test(p)) return p.toUpperCase() + path.sep;
    if (path.isAbsolute(p)) return path.resolve(p);
    const [name, ...rest] = p.replace(/^shell:/i, '').split(path.sep), place = places().find((x) => [norm(x.name), x.key].includes(norm(name)));
    if (!place) throw new Error('Escribe una ruta completa o un lugar');
    return path.join(place.path, ...rest);
  }
  async function folders(dir) {
    const names = await fsp.readdir(dir, { withFileTypes: true });
    return names.filter((d) => d.isDirectory() && (state.prefs.hidden || !HIDDEN.test(d.name))).map((d) => path.join(dir, d.name));
  }
  async function complete(value) {
    const i = Math.max(value.lastIndexOf('\\'), value.lastIndexOf('/'));
    if (i < 0) return places().filter((x) => norm(x.name).startsWith(norm(value))).map((x) => x.path);
    return (await folders(address(value.slice(0, i + 1)))).filter((p) => norm(path.basename(p)).startsWith(norm(value.slice(i + 1)))).slice(0, 40);
  }
  function reorder(p, offset) {
    const a = state.favorites, i = a.indexOf(p); if (i >= 0) { a.splice(i, 1); a.splice(Math.max(0, i + offset), 0, p); save(); } return a;
  }
  function savedSearch(dir, q, remove) {
    state.searches = state.searches.filter((x) => x.dir !== dir || x.q !== q);
    if (!remove) state.searches.unshift({ dir, q }); state.searches = state.searches.slice(0, 20); save(); return state.searches;
  }
  function destination(p) { state.destinations = [p, ...state.destinations.filter((d) => d !== p)].slice(0, 10); save(); return state.destinations; }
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
  async function search(root, q, limit = 400, id) {
    const tok = start('search'); let checked = 0, sent = 0, at = Date.now();
    const progress = async () => { const rows = await many(hits.slice(sent)); sent = hits.length; at = Date.now(); if (runs.search === tok) emit('results', { id, checked, rows }); };
    const o = parseSearch(q), hits = [], needStat = o.min || o.max || o.days || o.inside || o.before || o.after;
    if (!o.any) return [];
    await walk(root, tok, 'search', async (p, d) => {
      if (runs.search !== tok) return false;
      if (id && (++checked && (Date.now() - at > 110 || hits.length - sent >= 64))) await progress();
      if (HIDDEN.test(d.name)) return true;
      const dir = d.isDirectory(), i = { name: d.name, dir, kind: kindOf(d.name, dir), size: 0, mtime: 0 };
      // the name decides first: the disk is only asked about files that can still match
      if (!matchesSearch({ ...o, min: 0, max: 0, days: 0, before: 0, after: 0 }, i)) return true;
      if (needStat) { try { const s = await fsp.stat(p); i.size = s.size; i.mtime = s.mtimeMs; } catch { return true; } if (!matchesSearch(o, i) || (o.inside && !await holds(p, i.size, o.inside))) return true; }
      hits.push(p); return hits.length < limit;
    });
    if (id && runs.search === tok) await progress();
    return runs.search === tok ? many(hits) : null; // null: another search took over
  }
  // shortcut: plain text files up to 5 MB; Word and PDF would need a reader for each format
  async function holds(p, size, text) { if (!size || size > 5e6 || !TEXTUAL.test(p)) return false; try { return norm(await textPreview(p, size)).includes(text); } catch { return false; } }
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
      if (x.includes(0)) return null; // a zero byte: not text
      // streaming: a letter cut at the end is dropped, not an error. Not UTF-8: an old Windows file
      try { return new TextDecoder('utf-8', { fatal: true }).decode(x, { stream: true }); } catch { return x.toString('latin1'); }
    } finally { await f.close(); }
  }

  // ---------------------------------------------------------------- changing things
  const undo = [], redo = [];
  const remember = (u) => { redo.length = 0; undo.push(u); if (undo.length > 40) undo.shift(); };
  // labels, favorites and views follow a file that was renamed or moved
  // all pairs at once: in a batch, one file's new name can be another's old one
  function follow(pairs) {
    const fix = (p) => { const h = pairs.find(([a]) => p === a || p.startsWith(a + path.sep)); return h ? h[1] + p.slice(h[0].length) : p; };
    for (const k of ['labels', 'views', 'painted']) state[k] = Object.fromEntries(Object.entries(state[k]).map(([p, v]) => [fix(p), v]));
    for (const k of ['favorites', 'recent', 'shelf', 'tabs']) state[k] = [...new Set(state[k].map(fix))];
    save();
  }
  // `data`: what a new file starts with, or a function that writes it at the path it is given
  async function create(dir, name, isDir, data = '') {
    const bad = badName(name); if (bad) throw new Error(bad);
    const p = await claim(dir, name.trim(), isDir);
    try { if (isDir) await fsp.mkdir(p); else if (typeof data === 'function') await data(p); else await fsp.writeFile(p, data, { flag: 'wx' }); } catch (e) { throw new Error('No se pudo crear: ' + why(e)); } finally { release(p); }
    remember({ op: 'create', items: [p], initial: { isDir, data } });
    return stat(p);
  }
  // Files put away into folders of `dir`: [{ name, paths }]. One undo brings everything back and removes the folders made here.
  async function sortInto(dir, groups) {
    const made = [], moved = [], failed = [];
    try {
      for (const g of groups) {
        const bad = badName(g.name); if (bad) throw new Error(bad);
        let to = path.join(dir, g.name.trim()); const s = await fsp.stat(to).catch(() => null);
        if (!s || !s.isDirectory() || g.fresh) { to = await claim(dir, g.name.trim(), true); try { await fsp.mkdir(to); made.push(to); } catch (e) { throw new Error('No se pudo crear la carpeta: ' + why(e)); } finally { release(to); } }
        g.to = to; const r = await transfer(g.paths, to, true, moved); failed.push(...r.failed); if (r.cancelled) break;
      }
    } finally {
      if (moved.length) remember({ op: 'move', items: moved, made }); else for (const p of made) await fsp.rmdir(p).catch(() => {});
    }
    return { n: moved.length, folders: groups.filter((g) => g.to).map((g) => g.to), failed };
  }
  const gather = (paths, name) => sortInto(path.dirname(paths[0]), [{ name, paths, fresh: true }]);
  // Loose files of a folder by family. Folders, hidden files and shortcuts stay where they are.
  async function sortPlan(dir) {
    const by = new Map();
    for (const i of (await list(dir)).items) if (!i.dir && !i.hidden && !/\.(lnk|url)$/i.test(i.name)) { const f = familyOf(i.kind); by.set(f, [...(by.get(f) || []), i.path]); }
    return [...by].map(([name, paths]) => ({ name, paths })).sort((a, b) => b.paths.length - a.paths.length);
  }
  // `bytes` next to `p`, with the same name and another ending
  async function saveCopy(p, ending, bytes) {
    const to = await claim(path.dirname(p), splitName(path.basename(p), false)[0] + ending, false);
    try { await fsp.writeFile(to, bytes, { flag: 'wx' }); } catch (e) { throw new Error('No se pudo guardar: ' + why(e)); } finally { release(to); }
    remember({ op: 'create', items: [to] }); return to;
  }
  async function rename(p, name) {
    const bad = badName(name); if (bad) throw new Error(bad);
    const to = path.join(path.dirname(p), name.trim());
    if (to === p) return stat(p);
    if (!same(to, p) && await exists(to)) throw new Error(`Ya hay algo llamado «${name.trim()}» aquí`);
    try { await fsp.rename(p, to); } catch (e) { throw new Error('No se pudo renombrar: ' + why(e)); }
    follow([[p, to]]);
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
    } catch (e) { for (const [a, b] of done.reverse()) await fsp.rename(b, a).catch(() => {}); throw new Error('No se pudo renombrar: ' + why(e)); }
    follow(pairs);
    if (pairs.length) remember({ op: 'move', items: pairs });
    return pairs.length;
  }

  const stampOf = (s) => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join('/');
  async function conflicts(paths, dir) {
    const rows = [];
    async function scan(p, dst, parent = '') {
      const to = path.join(dst, path.basename(p));
      if (same(p, to) || !await exists(to)) return;
      const a = await fsp.lstat(p), z = await fsp.lstat(to), merge = a.isDirectory() && z.isDirectory();
      const row = { source: await stat(p), target: await stat(to), stamp: stampOf(z), parent, merge, replace: a.isFile() && z.isFile() && !(a.dev === z.dev && a.ino === z.ino) };
      rows.push(row);
      if (merge) for (const name of await fsp.readdir(p)) await scan(path.join(p, name), to, p);
    }
    for (const p of paths) await scan(p, dir);
    return rows;
  }
  // Keep an independent recovery name until publication succeeds. link is an exclusive
  // install on NTFS, unlike Node's rename which would overwrite a concurrent arrival.
  async function replaceFile(to, stamp, writeNew) {
    const tmp = await fsp.mkdtemp(path.join(path.dirname(to), '.surf-')), next = path.join(tmp, 'nuevo'), old = path.join(tmp, 'original');
    let keep = false;
    const check = async () => { const s = await fsp.lstat(to); if (!s.isFile() || stampOf(s) !== stamp) throw new Error('El destino cambió. Vuelve a intentarlo'); };
    try {
      await check(); await writeNew(next); await check();
      await fsp.copyFile(to, old, fs.constants.COPYFILE_EXCL); await check();
      const install = async (file) => {
        try { await fsp.link(file, to); } catch (e) { if (!['ENOTSUP', 'EPERM', 'ENOSYS'].includes(e.code) || await exists(to)) throw e; await fsp.rename(file, to); }
      };
      try { await deps.trash(to); await install(next); }
      catch (e) {
        if (!await exists(to)) try { await fsp.copyFile(old, to, fs.constants.COPYFILE_EXCL); } catch { keep = true; }
        else if (stampOf(await fsp.lstat(to)) !== stamp) keep = true;
        if (keep) throw new Error('El original está en ' + old);
        throw e;
      }
    } finally { if (!keep) await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
  }
  async function rotate(p, bytes, mtime) {
    const s = await fsp.lstat(p);
    if (!/\.(jpe?g|png|webp)$/i.test(p) || !bytes.length || s.mtimeMs !== mtime) throw new Error('La imagen cambió o no es compatible');
    await replaceFile(p, stampOf(s), (to) => fsp.writeFile(to, bytes, { flag: 'wx' })); redo.length = 0; return stat(p);
  }
  async function ready(job) {
    if (job.paused) await new Promise((r) => { job.resume = r; });
    if (job.cancelled) throw new Error('cancelled');
  }
  let jobSeq = 0; const jobs = new Map();
  async function measure(p) { let bytes = 0; const s = await fsp.lstat(p); if (!s.isDirectory()) return s.size; await walk(p, null, '', async (f, d) => { if (d.isFile()) bytes += (await fsp.lstat(f)).size; }); return bytes; }
  async function copyTree(from, to, job) {
    await ready(job);
    const s = await fsp.lstat(from);
    if (s.isSymbolicLink()) { await fsp.symlink(await fsp.readlink(from), to); return; } // failing is right: a move must not lose the link
    if (s.isDirectory()) { await fsp.mkdir(to); for (const n of await fsp.readdir(from)) await copyTree(path.join(from, n), path.join(to, n), job); await fsp.utimes(to, s.atime, s.mtime).catch(() => {}); return; }
    job.name = path.basename(from);
    if (s.size < 32 * 1048576) { await fsp.copyFile(from, to, fs.constants.COPYFILE_EXCL); job.done += s.size; job.tick(); }
    else {
      const w = await fsp.open(to, 'wx');
      try { for await (const chunk of fs.createReadStream(from, { highWaterMark: 1024 * 1024 })) { await ready(job); await w.writeFile(chunk); job.done += chunk.length; job.tick(); } }
      finally { await w.close(); }
    }
    await ready(job);
    await fsp.utimes(to, s.atime, s.mtime).catch(() => {});
  }
  // A whole copy or nothing. EEXIST means the name belongs to someone else: that is not ours to remove.
  async function copyAll(from, to, job, check) {
    try { await copyTree(from, to, job); if (check && await measure(from) !== await measure(to)) throw new Error('la copia no quedó completa'); }
    catch (e) { if (e.code !== 'EEXIST') await fsp.rm(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 }).catch(() => {}); throw e; }
  }
  // Move. Between drives: copy, check, and only then remove the original. A finished copy is never deleted,
  // because by then part of the original may be gone. Returns why the original is still there, if it is.
  async function carry(from, to, job) {
    if (await exists(to)) throw new Error('El destino cambió');
    try { await fsp.rename(from, to); return ''; } catch (e) { if (e.code !== 'EXDEV') throw e; }
    await copyAll(from, to, job, true);
    try { await fsp.rm(from, { recursive: true, maxRetries: 3, retryDelay: 60 }); return ''; } catch { return 'ya está copiado, pero el original no se pudo quitar porque está en uso'; }
  }
  // copy or move a list into `dir`. Moving between drives copies first and only then removes the original.
  async function transfer(paths, dir, move, sink) { // sink: the caller keeps the undo
    dir = path.resolve(dir);
    const target = await fsp.stat(dir).catch(() => null);
    if (!target || !target.isDirectory()) throw new Error(target ? 'El destino no es una carpeta' : 'La carpeta de destino ya no existe');
    const list2 = [...new Set(paths.map((p) => path.resolve(p)))];
    for (const p of list2) if (inside(dir, p) && (await fsp.stat(p)).isDirectory()) throw new Error('No se puede poner una carpeta dentro de sí misma');
    const options = Array.isArray(sink) ? {} : sink || {}, choices = new Map((options.choices || []).map((c) => [c.path, c]));
    const job = { id: ++jobSeq, total: 0, done: 0, count: 0, index: 0, name: '', cancelled: false, paused: false, at: 0, tick(force) {
      const now = Date.now(); if (!force && now - job.at < 120) return; job.at = now;
      const { id, total, done, count, index, name, paused } = job;
      emit('job', { id, move: !!move, total, done, count, index, name, paused, dir });
    } };
    jobs.set(job.id, job);
    const out = [], kept = [], failed = [], work = [], merged = [], skipped = [];
    const plan = async (p, dst) => {
      await ready(job);
      const to = path.join(dst, path.basename(p)), s = await fsp.lstat(p), c = choices.get(p);
      const old = same(p, to) ? null : await fsp.lstat(to).catch(() => null);
      if (old && c && (c.to !== to || c.stamp !== stampOf(old))) throw new Error('El destino cambió. Vuelve a intentarlo');
      const how = old && (c?.action || options.conflict);
      if (how === 'skip') { skipped.push(p); return; }
      if (how === 'merge' && old.isDirectory() && s.isDirectory()) {
        for (const name of await fsp.readdir(p)) await plan(path.join(p, name), to);
        merged.push(p); return;
      }
      const replace = how === 'replace' && old.isFile() && s.isFile();
      if (replace && (old.dev === s.dev && old.ino === s.ino || list2.some((a) => same(a, to)))) throw new Error('El destino también es un origen');
      const bytes = await measure(p); job.total += bytes;
      work.push({ p, dst, to, bytes, isDir: s.isDirectory(), stamp: replace && stampOf(old) });
    };
    try {
      job.tick(true);
      const real = await fsp.realpath(dir);
      for (const p of list2) {
        if (move && same(path.dirname(p), dir)) continue;
        try { if (inside(real, await fsp.realpath(p))) throw new Error('No se puede poner una carpeta dentro de sí misma'); await plan(p, dir); }
        catch (e) { if (job.cancelled) break; failed.push({ name: path.basename(p), why: why(e) }); }
      }
      job.count = work.length; job.tick(true);
      for (const w of work) {
        if (job.cancelled) break;
        const { p, dst, stamp, bytes } = w; let to = '', note = '';
        try {
          await ready(job); job.name = path.basename(p); const before = job.done;
          if (stamp) {
            if (writing.has(w.to.toLowerCase())) throw new Error('El destino está en uso');
            to = w.to; writing.add(to.toLowerCase());
            const src = stampOf(await fsp.lstat(p));
            await replaceFile(to, stamp, async (tmp) => { await copyAll(p, tmp, job, true); await ready(job); });
            if (move) try { if (stampOf(await fsp.lstat(p)) !== src) throw new Error(); await deps.trash(p); } catch { note = 'Se copió y se conservó el original'; }
          } else {
            to = await claim(dst, path.basename(p), w.isDir);
            note = move ? await carry(p, to, job) : await copyAll(p, to, job);
          }
          job.done = before + bytes; job.index++; job.tick();
          if (note) { kept.push(to); failed.push({ name: path.basename(p), why: note }); } else { out.push([p, to]); if (move) follow([[p, to]]); }
        } catch (e) { if (!job.cancelled) failed.push({ name: path.basename(p), why: why(e) }); } finally { if (to) release(to); }
      }
      if (move && !job.cancelled) for (const p of merged) await fsp.rmdir(p).catch(() => {});
    } finally { jobs.delete(job.id); emit('job', { id: job.id, end: true }); }
    if (Array.isArray(sink)) sink.push(...out); else if (out.length) remember({ op: move ? 'move' : 'copy', items: out });
    return { items: [...out.map(([, to]) => to), ...kept], failed, skipped, cancelled: job.cancelled };
  }
  const pause = (id, paused) => { const j = jobs.get(id); if (j) { j.paused = !!paused; if (!paused) j.resume?.(); j.tick(true); } return !!j; };
  const cancel = (id) => { const j = jobs.get(id); if (j) { j.cancelled = true; pause(id, false); } return !!j; };
  async function trash(paths, quiet) {
    const failed = [], gone = []; let n = 0; const at = Date.now(), had = { labels: {}, favorites: state.favorites.slice() };
    for (const p of paths) { try { await deps.trash(p); n++; gone.push(p); if (state.labels[p]) had.labels[p] = state.labels[p]; delete state.labels[p]; state.favorites = state.favorites.filter((x) => x !== p); state.shelf = state.shelf.filter((x) => x !== p); } catch { failed.push(path.basename(p)); } }
    if (gone.length && !quiet) remember({ op: 'trash', items: gone, at, had });
    save(); return { n, failed };
  }

  // ---------------------------------------------------------------- the recycle bin
  // Windows keeps each deleted item as $Rxxxx next to a small $Ixxxx with its old path, size and date
  const binRoot = (d) => path.join(path.parse(path.resolve(d)).root, '$Recycle.Bin');
  async function binList(roots, limit = 2000) {
    const out = [];
    for (const root of roots) {
      const users = await fsp.readdir(root).catch(() => []);
      for (const u of users) {
        const dir = path.join(root, u), names = (await fsp.readdir(dir).catch(() => [])).filter((f) => /^\$I/i.test(f)); // other people's folders refuse to be read
        for (let i = 0; i < names.length; i += 64) out.push(...await Promise.all(names.slice(i, i + 64).map(async (f) => { try { const r = readBinInfo(await fsp.readFile(path.join(dir, f))); return r && { ...r, info: path.join(dir, f), file: path.join(dir, '$R' + f.slice(2)) }; } catch { return null; } })));
      }
    }
    return out.filter(Boolean).sort((a, b) => b.at - a.at).slice(0, limit);
  }
  const knownBin = new Map();
  async function permanent(paths, fromBin, confirmed) {
    if (confirmed !== true || !paths.length) throw new Error('Confirma la eliminación');
    const fail = () => { throw new Error('No puedes eliminar esa ruta'); };
    const rows = [];
    for (const p of new Set(paths)) {
      if (!path.isAbsolute(p) || path.resolve(p) !== p || !path.basename(p) || /[?*]/.test(p)) fail();
      const r = knownBin.get(p);
      if (fromBin) {
        if (!r) fail();
        const current = readBinInfo(await fsp.readFile(r.info));
        if (!current || current.from !== r.from || current.at !== r.at || current.size !== r.size) fail();
        for (const d of [path.dirname(p), path.dirname(path.dirname(p))]) if ((await fsp.lstat(d)).isSymbolicLink()) fail();
      } else if (r || /[\\/]\$recycle\.bin(?:[\\/]|$)/i.test(p) || deps.binRoots?.some((d) => inside(p, d))) fail();
      rows.push([p, r]);
    }
    const failed = []; let n = 0;
    for (const [p, r] of rows) try {
      await fsp.rm(p, { recursive: true }); n++; redo.length = 0;
      if (r) { knownBin.delete(p); await fsp.unlink(r.info); }
      delete state.labels[p]; for (const k of ['favorites', 'recent', 'shelf']) state[k] = state[k].filter((x) => !inside(x, p));
    } catch (e) { failed.push({ name: path.basename(r ? r.from : p), why: why(e) }); }
    save(); return { n, failed };
  }
  async function bin(drives) {
    const rows = await binList(deps.binRoots || drives.map(binRoot), Infinity);
    for (const r of rows) knownBin.set(r.file, r);
    return (await Promise.all(rows.map(async (r) => { try { const s = await fsp.stat(r.file), name = path.basename(r.from), dir = s.isDirectory(); return { name, path: r.file, from: path.dirname(r.from), dir, size: dir ? 0 : r.size, mtime: r.at, btime: s.birthtimeMs, kind: kindOf(name, dir), hidden: false, label: '' }; } catch { return null; } }))).filter(Boolean);
  }
  async function putBack(r) {
    const dir = path.dirname(r.from); await fsp.mkdir(dir, { recursive: true });
    const to = await claim(dir, path.basename(r.from), (await fsp.stat(r.file)).isDirectory());
    try { await fsp.rename(r.file, to); } finally { release(to); }
    await fsp.rm(r.info, { force: true }).catch(() => {}); return to;
  }
  // `files`: the $R paths that bin() gave
  async function restore(files) {
    const items = [], failed = [], rows = await binList(deps.binRoots || [...new Set(files.map(binRoot))], Infinity), by = new Map(rows.map((r) => [r.file.toLowerCase(), r]));
    for (const f of files) { const r = by.get(path.resolve(f).toLowerCase()); try { if (!r) throw new Error('ya no está en la papelera'); items.push(await putBack(r)); } catch (e) { failed.push({ name: path.basename(r ? r.from : f), why: why(e) }); } }
    return { items, failed };
  }
  async function undoLast() {
    const u = undo.pop(); if (!u) return null;
    if (u.op === 'move') {
      // the same two steps as a batch rename, for names that were swapped. Whatever fails keeps the name it had.
      const work = [], done = [], failed = (l, e) => { undo.push({ op: 'move', items: l, made: u.made }); return new Error('No se pudo deshacer: ' + why(e)); };
      try { for (const [from, to] of u.items) if (await exists(to)) { const t = path.join(path.dirname(to), `.surf-${crypto.randomUUID().slice(0, 8)}`); await fsp.rename(to, t); work.push([t, from, to]); } }
      catch (e) { for (const [t, , to] of work) await fsp.rename(t, to).catch(() => {}); throw failed(u.items, e); }
      try {
        while (work.length) {
          const [t, from, to] = work[0], dir = path.dirname(from); await fsp.mkdir(dir, { recursive: true });
          const dest = await claim(dir, path.basename(from), (await fsp.lstat(t)).isDirectory());
          try { if (await carry(t, dest, { done: 0, tick() {} })) await fsp.rename(t, to).catch(() => {}); } finally { release(dest); }
          done.push([to, dest]); work.shift();
        }
      } catch (e) { for (const [t, , to] of work) await fsp.rename(t, to).catch(() => {}); throw failed(work.map(([, from, to]) => [from, to]), e); } finally { follow(done); }
      for (const p of u.made || []) await fsp.rmdir(p).catch(() => {}); // only if it is empty
      if (done.length) redo.push({ op: 'move', items: done.map(([a, b]) => [b, a]), made: u.made });
      return { op: 'move', n: done.length };
    }
    if (u.op === 'trash') {
      const rows = await binList(deps.binRoots || [...new Set(u.items.map(binRoot))], Infinity), done = [], left = [];
      for (const p of u.items) {
        const r = rows.find((x) => same(x.from, p) && x.at > u.at - 5000 && x.at < u.at + 36e5); // newest first: the one deleted then
        try { if (!r) throw new Error('ya no está en la papelera'); done.push([p, await putBack(r)]); } catch (e) { left.push([p, e]); }
      }
      for (const [p, to] of done) { if (u.had.labels[p]) state.labels[to] = u.had.labels[p]; if (u.had.favorites.includes(p) && !state.favorites.includes(to)) state.favorites.push(to); }
      if (done.length) redo.push({ op: 'trash', items: done.map((x) => x[1]) });
      save(); if (left.length) throw new Error(`No se pudo devolver «${path.basename(left[0][0])}»: ${why(left[0][1])}${done.length ? `. ${done.length} sí ${done.length === 1 ? 'volvió' : 'volvieron'}` : ''}`);
      return { op: 'trash', n: done.length };
    }
    // undoing a copy or a new file sends it to the recycle bin, never deletes it for good
    const at = Date.now(), ps = u.op === 'copy' ? u.items.map((x) => x[1]) : u.items, r = await trash((await many(ps)).map((x) => x.path), true);
    if (r.n) redo.push({ ...u, at, paths: ps.filter((p) => !r.failed.includes(path.basename(p))) });
    return { op: u.op, n: r.n };
  }
  async function redoLast() {
    const u = redo.pop(); if (!u) return null;
    if (u.op === 'trash') {
      const rest = redo.slice(), result = await trash(u.items); redo.push(...rest);
      return { op: u.op, n: result.n };
    }
    if (u.op === 'move') {
      // The inverse of a move is also a move, including a batch name swap.
      undo.push({ op: 'move', items: u.items.map(([a, b]) => [b, a]) });
      const r = await undoLast(); if (r.n) undo.push({ ...redo.pop(), made: u.made }); return r;
    }
    const rows = await binList(deps.binRoots || [...new Set(u.paths.map(binRoot))], Infinity), done = [];
    try {
      for (const p of u.paths) {
        const row = rows.find((x) => same(x.from, p) && Math.abs(x.at - u.at) < 60000);
        let to;
        if (row) to = await putBack(row);
        else {
          if (!u.initial && u.op !== 'copy') throw new Error('Ya no está en la papelera');
          const source = u.op === 'copy' && u.items.find((x) => x[1] === p)[0];
          to = await claim(path.dirname(p), path.basename(p), source ? (await fsp.lstat(source)).isDirectory() : u.initial.isDir);
          try {
            if (source) await copyAll(source, to, { done: 0, tick() {} });
            else if (u.initial.isDir) await fsp.mkdir(to);
            else if (typeof u.initial.data === 'function') await u.initial.data(to);
            else await fsp.writeFile(to, u.initial.data, { flag: 'wx' });
          } finally { release(to); }
        }
        done.push(u.op === 'copy' ? [u.items.find((x) => x[1] === p)[0], to] : to);
      }
    } finally { if (done.length) undo.push({ op: u.op, items: done, initial: u.initial }); }
    return { op: u.op, n: done.length };
  }
  const tar = (args, cwd) => new Promise((resolve, reject) => deps.execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), args, { windowsHide: true, cwd, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? reject(new Error(String(err || e.message).split('\n')[0].slice(0, 160))) : resolve(_o))));
  async function zip(paths, name) {
    const dir = path.dirname(paths[0]); if (paths.some((p) => path.dirname(p) !== dir)) throw new Error('Elige archivos de una misma carpeta');
    const base = paths.length === 1 ? splitName(path.basename(paths[0]), (await fsp.stat(paths[0])).isDirectory())[0] : path.basename(dir) || 'Archivos';
    const filename = name ? name.trim().replace(/\.zip$/i, '') : base;
    if (badName(filename)) throw new Error(badName(filename));
    const out = await claim(dir, filename + '.zip', false);
    try {
      if (!await writeZip(out, paths)) { await fsp.rm(out, { force: true }); await tar(['-a', '-c', '-f', out, '--', ...paths.map((p) => './' + path.basename(p))], dir); }
    } catch (e) { await fsp.rm(out, { force: true }); throw new Error('No se pudo comprimir: ' + why(e)); } finally { release(out); }
    remember({ op: 'create', items: [out] }); return stat(out);
  }
  async function zipList(p, sub = '') {
    const by = new Map(), prefix = sub ? sub + path.sep : '';
    for (const row of await readZip(p)) {
      if (!row.rel.startsWith(prefix)) continue;
      const [name, more] = row.rel.slice(prefix.length).split(path.sep), dir = !!more || row.dir;
      if (name && !by.has(name)) by.set(name, { name, dir, path: 'zip:' + p + '|' + prefix + name, archive: p, rel: prefix + name, size: dir ? 0 : row.size, mtime: row.mtime, btime: row.mtime, kind: kindOf(name, dir), label: '' });
    }
    return [...by.values()];
  }
  // what is taken out of a ZIP to open, drag or copy it lives in a temporary folder of its own
  const zipTemp = path.join(os.tmpdir(), 'surfbar-zip');
  async function unpack(p, rows, dir) {
    for (const r of rows) {
      const to = path.join(dir, r.rel); if (!inside(to, dir)) throw new Error('Archivo ZIP no válido o inseguro');
      await fsp.mkdir(r.dir ? to : path.dirname(to), { recursive: true });
      if (!r.dir) { await extractEntry(p, r, to); if (r.mtime) await fsp.utimes(to, r.mtime / 1000, r.mtime / 1000).catch(() => {}); }
    }
  }
  async function zipOut(p, rels) {
    const rows = await readZip(p), pick = rows.filter((r) => rels.some((x) => r.rel === x || r.rel.startsWith(x + path.sep)));
    if (!pick.length) throw new Error('Eso ya no está en el ZIP');
    if (pick.reduce((n, r) => n + r.size, 0) > 2 * 1024 ** 3) throw new Error('Son más de 2 GB. Usa «Extraer todo»');
    await fsp.mkdir(zipTemp, { recursive: true });
    const tmp = await fsp.mkdtemp(path.join(zipTemp, 'z-'));
    try {
      await unpack(p, pick, tmp);
      return rels.map((x) => path.join(tmp, x));
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }); throw e; }
  }
  const zipSweep = () => fsp.rm(zipTemp, { recursive: true, force: true }).catch(() => {}); // from earlier sessions
  async function unzip(p, dest) {
    const dir = dest || path.dirname(p), rows = /\.zip$/i.test(p) ? await readZip(p, 65535).catch(() => []) : [];
    if (rows.length) { const disk = await fsp.statfs(dir).catch(() => null); if (disk && rows.reduce((n, r) => n + r.size, 0) > disk.bavail * disk.bsize) throw new Error('No hay espacio para extraerlo'); }
    const to = await claim(dir, splitName(path.basename(p), false)[0].replace(/\.tar$/i, '') || 'Archivos', true);
    try { await fsp.mkdir(to); } finally { release(to); }
    try { if (rows.length && rows.every((r) => !r.locked && (r.method === 0 || r.method === 8))) await unpack(p, rows, to); else await tar(['-x', '-f', p, '-C', to], dir); } catch (e) { await fsp.rm(to, { recursive: true, force: true }); throw e; } // tar itself refuses paths that leave the folder
    remember({ op: 'create', items: [to] }); return stat(to);
  }

  // ---------------------------------------------------------------- files and the web
  // Browsers note where a download came from in a hidden stream next to it
  async function origin(p) {
    let t; try { t = await fsp.readFile(p + ':Zone.Identifier', 'utf8'); } catch { return null; }
    const get = (k) => webUrl((t.match(new RegExp(`^${k}=(.+)$`, 'mi')) || [])[1]), file = get('HostUrl'), page = get('ReferrerUrl');
    return file || page ? { page: page || file, host: new URL(page || file).hostname.replace(/^www\./, '') } : null;
  }
  function link(dir, url, title) {
    const u = webUrl(url); if (!u) throw new Error('Ese enlace no es una página web');
    const name = String(title || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
    return create(dir, (badName(name) ? new URL(u).hostname.replace(/^www\./, '') : name) + '.url', false, `[InternetShortcut]\r\nURL=${u}\r\n`);
  }
  // where a .url leads, when it is a web page
  async function linkTarget(p) { try { const t = await textPreview(p, 20000); return webUrl((String(t).match(/^URL=(.+)$/mi) || [])[1]); } catch { return ''; } }

  // ---------------------------------------------------------------- what SurfBar remembers
  async function attributes(paths, change) {
    const flags = [['readOnly', 'R'], ['hidden', 'H']].filter(([k]) => typeof change[k] === 'boolean').map(([k, flag]) => (change[k] ? '+' : '-') + flag);
    if (!flags.length) return false;
    for (const p of paths) {
      if (!path.isAbsolute(p) || /[*?]/.test(p)) throw new Error('Ruta no válida');
      await new Promise((resolve, reject) => deps.execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'attrib.exe'), [...flags, p], { windowsHide: true }, (e, out) => e || String(out || '').trim() ? reject(new Error('No se pudieron cambiar los atributos')) : resolve()));
    }
    return true;
  }
  async function properties(paths) {
    const first = await fsp.stat(paths[0]); let bytes = 0, files = 0, folders = 0;
    const add = async (p, dir) => { if (dir) folders++; else { bytes += (await fsp.lstat(p)).size; files++; } };
    for (const p of paths) {
      const s = await fsp.lstat(p);
      if (s.isDirectory()) await walk(p, null, '', (f, d) => add(f, d.isDirectory()));
      else await add(p, false);
    }
    return { bytes, files, folders, accessed: first.atimeMs, created: first.birthtimeMs, modified: first.mtimeMs };
  }
  function label(paths, color) { for (const p of paths) { if (LABELS.includes(color)) state.labels[p] = color; else delete state.labels[p]; } save(); return true; }
  async function labeled(color) { return many(Object.keys(state.labels).filter((p) => state.labels[p] === color)); }
  function favorite(p, on) { state.favorites = state.favorites.filter((x) => x !== p); if (on) state.favorites.push(p); save(); return state.favorites; }
  function shelf(op, paths = []) { if (op === 'add') state.shelf = [...new Set([...state.shelf, ...paths])].slice(0, 200); else if (op === 'remove') state.shelf = state.shelf.filter((x) => !paths.includes(x)); else if (op === 'clear') state.shelf = []; if (op) { save(); emit('shelf', state.shelf); } return many(state.shelf); }
  function setView(dir, v, all) {
    const o = { view: VIEWS.includes(v.view) ? v.view : 'grid', size: Math.min(220, Math.max(64, +v.size || 104)), sort: SORTS.includes(v.sort) ? v.sort : 'name', desc: !!v.desc, group: GROUPS.includes(v.group) ? v.group : 'none' };
    if (Array.isArray(v.columns)) o.columns = [...new Set(['name', ...v.columns.filter((k) => SORTS.includes(k))])];
    if (v.widths) o.widths = Object.fromEntries(Object.entries(v.widths).filter(([k, n]) => SORTS.includes(k) && Number.isFinite(n) && n >= 64 && n <= 1600));
    if (all) state.views = { '*': o }; else { delete state.views[dir]; state.views[dir] = o; const ks = Object.keys(state.views).filter((k) => k !== '*'); if (ks.length > 300) delete state.views[ks[0]]; }
    save(); return o;
  }
  function setPrefs(p) { for (const k of ['hidden', 'ext', 'preview', 'sidebar', 'dual', 'checks']) if (typeof p[k] === 'boolean') state.prefs[k] = p[k]; save(); return state.prefs; }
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
  return { state, properties, attributes, zipList, zipOut, zipSweep, conflicts, rotate, pause, permanent, redoLast, folders, address, complete, reorder, savedSearch, destination, running: () => jobs.size, list, stat, many, places, touchRecent, search, folderSize, spaceMap, duplicates, textPreview, hashFile, create, sortInto, sortPlan, gather, saveCopy, rename, renameMany, transfer, cancel, trash, bin, restore, origin, link, linkTarget, undoLast, canUndo: () => undo.length, zip, unzip, label, labeled, favorite, shelf, setView, setPrefs, setTabs, paint, flush, stop: (k) => { runs[k] = null; } };
}
// An .ico holding one 256 px PNG (Windows Vista and later read it)
function icoFromPng(png) {
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('Icono no válido');
  const h = Buffer.alloc(22); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}
// $I: version, size and date (8 bytes each), then the old path (Windows 10: with its length before it)
function readBinInfo(b) {
  if (b.length < 28) return null; const v = b.readBigInt64LE(0); if (v !== 1n && v !== 2n) return null;
  const from = (v === 2n ? b.subarray(28, 28 + b.readInt32LE(24) * 2) : b.subarray(24)).toString('utf16le').split('\0')[0];
  return path.isAbsolute(from) ? { from, size: Number(b.readBigInt64LE(8)), at: Number(b.readBigInt64LE(16) / 10000n) - 11644473600000 } : null;
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

module.exports = { createExplorer, readBinInfo, batchNames, badName, icoFromPng, inside, LABELS, VIEWS, DEFAULT_VIEW };
