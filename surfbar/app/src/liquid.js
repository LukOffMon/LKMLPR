// Liquid (https://lukoffmon.github.io/LiquidBrush/): the music library SurfBar plays by default.
// Reads Liquid's public lists (one per Cloudflare R2 bucket) and its catalog (playlists, covers, merged ids),
// keeps a compact copy on disk so the player works right away, and answers search / playlist queries.
'use strict';
const fs = require('fs');
const path = require('path');

const SITE = 'https://lukoffmon.github.io/LiquidBrush/';
// Same as CONFIG.sources in Liquid's app.js. A new bucket there needs a line here.
const SOURCES = [
  { name: 'pepper', base: 'https://pub-cb798ce2901a49a6a6363d57fbd5ee19.r2.dev' },
  { name: 'salt', base: 'https://pub-b05e243e7441423f9c4a25dfe8411da3.r2.dev' },
  { name: 'brush3', base: 'https://pub-342aee3eb054410cb02224940f684884.r2.dev' },
  { name: 'db4', base: 'https://pub-0854e4225565462db16fa787cf2ab81c.r2.dev' },
  { name: 'db5', base: 'https://pub-864cd199a5e04cb0b5faf77320b1e47b.r2.dev' },
  { name: 'db6', base: 'https://pub-5650a817f3404929a60bc899b7a1afe4.r2.dev' },
];
const FRESH_MS = 12 * 3600 * 1000;
const RETRY_MS = 30 * 60 * 1000; // a list failed: its songs stay as they were and it is asked again this soon
const TIMEOUT_MS = 20000;

// "folder/song.mp3" -> public URL of its bucket (same rule as Liquid's resolveMediaUrl); full URLs stay as they are.
function mediaUrl(value, base) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v || /^(https?:|data:|blob:)/i.test(v)) return v;
  return `${String(base).replace(/\/+$/, '')}/${v.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
}
const siteUrl = (rel) => (!rel ? '' : /^https?:/i.test(rel) ? rel : SITE + String(rel).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'));
const secs = (d) => { const p = String(d || '').split(':').map((n) => parseInt(n, 10)); if (p.some((n) => isNaN(n))) return 0; return p.reduce((a, n) => a * 60 + n, 0); };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();

const songKey = (t, a) => `${fold(t)}|${fold(a)}`;

// rowsBySource: { pepper: [...rows], ... }, catalog: catalog.json. Returns the compact library stored on disk.
// prev: the library in use. A list or a catalog that did not arrive (null) keeps what prev had of it, so one
// failed download never shrinks the library.
function buildLibrary(rowsBySource, catalog, sources = SOURCES, prev = null, community = null) {
  const cat = catalog && typeof catalog === 'object' ? catalog : {};
  const keep = !catalog && prev ? prev : null;
  const old = new Map(prev ? prev.tracks.map((t) => [t.id, t]) : []);
  const coverFiles = Array.isArray(cat.songCoverFiles) ? cat.songCoverFiles : [];
  const songCovers = cat.songCovers && typeof cat.songCovers === 'object' ? cat.songCovers : {};
  const aliases = keep ? keep.al || {} : cat.aliases && typeof cat.aliases === 'object' ? cat.aliases : {};
  const tracks = [], seen = new Set(), failed = [];
  for (const src of sources) {
    const rows = rowsBySource[src.name];
    if (!Array.isArray(rows) && prev) {
      failed.push(src.name);
      for (const t of prev.tracks) if (t.id.startsWith(src.name + ':') && !seen.has(t.id) && !aliases[t.id]) { seen.add(t.id); tracks.push(t); }
      continue;
    }
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || !r.src || r.id == null) continue;
      const id = `${src.name}:${r.id}`;
      if (seen.has(id) || aliases[id]) continue; // merged duplicates live under their new id
      seen.add(id);
      const cv = songCovers[id] != null ? coverFiles[songCovers[id]] : '';
      const c = r.cover ? mediaUrl(r.cover, src.base) : cv ? siteUrl(cv) : keep && old.has(id) ? old.get(id).c : '';
      tracks.push({ id, t: String(r.title || 'Sin título'), a: String(r.artist || ''), d: secs(r.duration), u: mediaUrl(r.src, src.base), c });
    }
  }
  const real = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map((id) => aliases[id] || id).filter((id) => seen.has(id)))];
  let playlists;
  if (keep) playlists = keep.playlists.map((p) => ({ ...p, ids: real(p.ids) }));
  else {
    playlists = (Array.isArray(cat.playlists) ? cat.playlists : []).map((p) => ({
      id: String(p.id), name: String(p.name || p.id), desc: String(p.description || ''),
      cover: p.cover && p.cover.src && p.cover.type !== 'video' ? siteUrl(String(p.cover.src).replace(/(\.\w+)$/, '-sm$1')) : '',
      ids: real(p.trackIds),
    }));
    // playlists published for everyone (comunidad.json): lists of [title, artist], matched to the songs we have
    const list = community && Array.isArray(community.playlists) ? community.playlists.slice(0, 200) : [];
    if (list.length) {
      const bySong = new Map(); for (const t of tracks) { const k = songKey(t.t, t.a); if (!bySong.has(k)) bySong.set(k, t); }
      for (const p of list) {
        if (!p || !p.id || !p.nombre || !Array.isArray(p.canciones)) continue;
        const hits = p.canciones.map((x) => (Array.isArray(x) ? bySong.get(songKey(x[0], x[1])) : null)).filter(Boolean);
        playlists.push({ id: 'com:' + String(p.id).slice(0, 80), name: String(p.nombre).slice(0, 60), desc: String(p.descripcion || '').slice(0, 300), cover: hits[0] ? hits[0].c : '', ids: [...new Set(hits.map((t) => t.id))] });
      }
    }
  }
  playlists = playlists.filter((p) => p.ids.length);
  // old id -> current id (merged duplicates), only for songs that exist: account playlists may still use old ids
  const al = {}; for (const [from, to] of Object.entries(aliases)) if (seen.has(to)) al[from] = to;
  const lib = { v: 2, at: Date.now(), tracks, playlists, al };
  if (failed.length || keep) { lib.at -= FRESH_MS - RETRY_MS; lib.failed = failed; }
  return lib;
}

// New buckets: Liquid's catalog names its songs "bucket:id". When a name is not in SOURCES, its address is read from
// Liquid's own app.js. Only public R2 addresses are accepted.
const LOCAL_ONLY = new Set(['laptop', 'atk', 'skd', 'file', 'extra', 'radio', 'cloudflare']);
function unknownSources(catalog, sources) {
  const g = catalog && catalog.genres && typeof catalog.genres === 'object' ? catalog.genres : {};
  const known = new Set(sources.map((s) => s.name)), out = new Set();
  for (const id of Object.keys(g)) { const n = id.slice(0, id.indexOf(':')); if (/^[a-z][a-z0-9]{1,20}$/.test(n) && !known.has(n) && !LOCAL_ONLY.has(n)) out.add(n); }
  return [...out].slice(0, 20);
}
function sourcesFromApp(js) {
  const out = [], re = /name:\s*["']([a-z][a-z0-9]{1,20})["'],\s*list:\s*["'][^"']*["'],\s*base:\s*["'](https:\/\/pub-[0-9a-f]{32}\.r2\.dev)["']/g;
  let m; while ((m = re.exec(String(js || ''))) && out.length < 40) out.push({ name: m[1], base: m[2] });
  return out;
}

// The searchable text of every song is prepared once per library, not on every key press.
const folded = new WeakMap();
function searchIndex(lib) {
  let ix = folded.get(lib);
  if (!ix) { ix = lib.tracks.map((t) => { const title = fold(t.t), artist = fold(t.a); return { t, title, artist, hay: title + ' ' + artist }; }); folded.set(lib, ix); }
  return ix;
}
function search(lib, q, limit = 60) {
  const words = fold(q).split(' ').filter(Boolean);
  if (!lib || !words.length) return [];
  const out = [], same = new Set(), full = words.join(' ');
  for (const { t, title, artist, hay } of searchIndex(lib)) {
    if (!words.every((w) => hay.includes(w)) || same.has(hay)) continue; // one copy per song (several buckets hold some)
    same.add(hay);
    const score = (title === full ? 0 : title.startsWith(full) ? 1 : artist.startsWith(full) ? 2 : words.every((w) => title.includes(w)) ? 3 : 4);
    out.push([score, t]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1].t.localeCompare(b[1].t));
  return out.slice(0, limit).map((x) => x[1]);
}

function createLiquid({ fetchImpl, dir, sources = SOURCES, wait = (ms) => new Promise((r) => setTimeout(r, ms)), timeout = TIMEOUT_MS }) {
  const file = path.join(dir, 'liquid-library.json');
  let lib = null, byId = new Map(), loading = null;
  const index = (l) => { lib = l; byId = new Map(l.tracks.map((t) => [t.id, t])); };
  // read in the background: it is about 2 MB and SurfBar's start should not wait for it
  const disk = fs.promises.readFile(file, 'utf8').then((s) => { const l = JSON.parse(s); if (!lib && l && l.v === 2 && Array.isArray(l.tracks)) index(l); }).catch(() => { /* first run */ });

  // 'no-cache' asks "did it change?" and reuses the copy when it did not, instead of downloading everything again
  async function get(url, kind, tries = 3) {
    for (let i = 1; ; i++) {
      try {
        const res = await fetchImpl(url, { headers: { 'User-Agent': 'SurfBar' }, cache: 'no-cache', signal: AbortSignal.timeout(timeout) });
        if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.final = res.status >= 400 && res.status < 500 && res.status !== 429; throw e; }
        return kind === 'text' ? await res.text() : await res.json();
      } catch (e) { if (i >= tries || e.final) throw e; await wait(700 * 3 ** (i - 1)); }
    }
  }
  async function refresh() {
    await disk;
    const rows = {}, notes = [];
    const list = async (s) => { try { const r = await get(`${SITE}musica/${s.name}.json`); if (!Array.isArray(r) || !r.length) throw new Error('lista vacía'); rows[s.name] = r; } catch (e) { notes.push(`${s.name}: ${e.message}`); } };
    const [catalog, community] = await Promise.all([
      get(`${SITE}catalog.json`).catch((e) => { notes.push(`catálogo: ${e.message}`); return null; }),
      get(`${SITE}comunidad.json`, 'json', 1).catch(() => null),
      ...sources.map(list),
    ]);
    let all = sources;
    const extra = unknownSources(catalog, sources);
    if (extra.length) {
      const found = sourcesFromApp(await get(`${SITE}app.min.js`, 'text', 1).catch(() => '')).filter((s) => extra.includes(s.name));
      await Promise.all(found.map(list)); all = [...sources, ...found];
    }
    if (notes.length) console.warn('Liquid library:', notes.join(' · '));
    if (!Object.keys(rows).length) throw new Error('Liquid no respondió');
    const l = buildLibrary(rows, catalog, all, lib, community);
    index(l);
    try { await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(file + '.tmp', JSON.stringify(l)); await fs.promises.rename(file + '.tmp', file); } catch { /* memory copy is enough */ }
    return l;
  }
  // Library now: the disk copy if there is one (refreshed in the background when old), else a download.
  let failedAt = 0;
  async function ready(fresh) {
    await disk;
    const stale = !lib || fresh || (Date.now() - lib.at > FRESH_MS && Date.now() - failedAt > 60000);
    if (stale && !loading) loading = refresh().then((l) => { failedAt = 0; return l; }, (e) => { failedAt = Date.now(); throw e; }).finally(() => { loading = null; });
    if (lib && !fresh) { if (loading) loading.catch(() => {}); return lib; }
    return loading || lib;
  }
  return {
    ready,
    get loaded() { return !!lib; },
    stamp: () => lib,
    track: (id) => byId.get(id) || null,
    tracks: (ids) => ids.map((id) => byId.get(id) || byId.get((lib && lib.al && lib.al[id]) || '')).filter(Boolean),
    // account ids -> ids of this library (follows merged duplicates, drops songs Liquid removed)
    resolve: (ids) => [...new Set((ids || []).map((id) => (byId.has(id) ? id : lib && lib.al && lib.al[id])).filter((id) => id && byId.has(id)))],
    search: (q, n) => search(lib, q, n),
    playlists: () => (lib ? lib.playlists : []),
    playlist: (id) => (lib ? lib.playlists.find((p) => p.id === id) || null : null),
    allIds: () => (lib ? lib.tracks.map((t) => t.id) : []),
  };
}

module.exports = { SITE, SOURCES, unknownSources, sourcesFromApp, mediaUrl, siteUrl, secs, fold, buildLibrary, search, createLiquid };
