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

// "folder/song.mp3" -> public URL of its bucket (same rule as Liquid's resolveMediaUrl); full URLs stay as they are.
function mediaUrl(value, base) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v || /^(https?:|data:|blob:)/i.test(v)) return v;
  return `${String(base).replace(/\/+$/, '')}/${v.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
}
const siteUrl = (rel) => (!rel ? '' : /^https?:/i.test(rel) ? rel : SITE + String(rel).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/'));
const secs = (d) => { const p = String(d || '').split(':').map((n) => parseInt(n, 10)); if (p.some((n) => isNaN(n))) return 0; return p.reduce((a, n) => a * 60 + n, 0); };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();

// rowsBySource: { pepper: [...rows], ... }, catalog: catalog.json. Returns the compact library stored on disk.
function buildLibrary(rowsBySource, catalog, sources = SOURCES) {
  const cat = catalog && typeof catalog === 'object' ? catalog : {};
  const coverFiles = Array.isArray(cat.songCoverFiles) ? cat.songCoverFiles : [];
  const songCovers = cat.songCovers && typeof cat.songCovers === 'object' ? cat.songCovers : {};
  const aliases = cat.aliases && typeof cat.aliases === 'object' ? cat.aliases : {};
  const tracks = [], seen = new Set();
  for (const src of sources) {
    for (const r of Array.isArray(rowsBySource[src.name]) ? rowsBySource[src.name] : []) {
      if (!r || !r.src || r.id == null) continue;
      const id = `${src.name}:${r.id}`;
      if (seen.has(id) || aliases[id]) continue; // merged duplicates live under their new id
      seen.add(id);
      const cv = songCovers[id] != null ? coverFiles[songCovers[id]] : '';
      tracks.push({ id, t: String(r.title || 'Sin título'), a: String(r.artist || ''), d: secs(r.duration), u: mediaUrl(r.src, src.base), c: r.cover ? mediaUrl(r.cover, src.base) : cv ? siteUrl(cv) : '' });
    }
  }
  const playlists = (Array.isArray(cat.playlists) ? cat.playlists : []).map((p) => ({
    id: String(p.id), name: String(p.name || p.id), desc: String(p.description || ''),
    cover: p.cover && p.cover.src && p.cover.type !== 'video' ? siteUrl(String(p.cover.src).replace(/(\.\w+)$/, '-sm$1')) : '',
    ids: (Array.isArray(p.trackIds) ? p.trackIds : []).map((id) => aliases[id] || id).filter((id) => seen.has(id)),
  })).filter((p) => p.ids.length);
  // old id -> current id (merged duplicates), only for songs that exist: account playlists may still use old ids
  const al = {}; for (const [from, to] of Object.entries(aliases)) if (seen.has(to)) al[from] = to;
  return { v: 2, at: Date.now(), tracks, playlists, al };
}

function search(lib, q, limit = 60) {
  const words = fold(q).split(' ').filter(Boolean);
  if (!lib || !words.length) return [];
  const out = [], same = new Set();
  for (const t of lib.tracks) {
    const title = fold(t.t), artist = fold(t.a), hay = title + ' ' + artist;
    if (!words.every((w) => hay.includes(w)) || same.has(hay)) continue; // one copy per song (several buckets hold some)
    same.add(hay);
    const full = words.join(' ');
    const score = (title === full ? 0 : title.startsWith(full) ? 1 : artist.startsWith(full) ? 2 : words.every((w) => title.includes(w)) ? 3 : 4);
    out.push([score, t]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1].t.localeCompare(b[1].t));
  return out.slice(0, limit).map((x) => x[1]);
}

function createLiquid({ fetchImpl, dir }) {
  const file = path.join(dir, 'liquid-library.json');
  let lib = null, byId = new Map(), loading = null;
  const index = (l) => { lib = l; byId = new Map(l.tracks.map((t) => [t.id, t])); };
  try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); if (l && l.v === 2 && Array.isArray(l.tracks)) index(l); } catch { /* first run */ }

  const getJson = async (url) => {
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'SurfBar' }, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  async function refresh() {
    const lists = await Promise.allSettled(SOURCES.map((s) => getJson(`${SITE}musica/${s.name}.json`)));
    const rows = {}; let ok = 0;
    lists.forEach((r, i) => { if (r.status === 'fulfilled' && Array.isArray(r.value)) { rows[SOURCES[i].name] = r.value; ok++; } });
    if (!ok) throw new Error('Liquid no respondió');
    let catalog = {}; try { catalog = await getJson(`${SITE}catalog.json`); } catch { /* songs still play without playlists */ }
    const l = buildLibrary(rows, catalog);
    index(l);
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(l)); fs.renameSync(file + '.tmp', file); } catch { /* memory copy is enough */ }
    return l;
  }
  // Library now: the disk copy if there is one (refreshed in the background when old), else a download.
  async function ready(fresh) {
    const stale = !lib || fresh || Date.now() - lib.at > FRESH_MS;
    if (stale && !loading) loading = refresh().finally(() => { loading = null; });
    if (lib && !fresh) { if (loading) loading.catch(() => {}); return lib; }
    return loading || lib;
  }
  return {
    ready,
    get loaded() { return !!lib; },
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

module.exports = { SITE, SOURCES, mediaUrl, siteUrl, secs, fold, buildLibrary, search, createLiquid };
