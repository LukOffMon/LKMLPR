// What the playing song looks like and says: cover, colors and lyrics. Windows gives the cover; the lyrics come from
// lrclib.net, only while «Letra de las canciones» is on (the request carries title and artist, nothing else).
'use strict';
const G = require('./renderer/song.js');

function createSong({ nativeImage, paletteFromPixels, sysArt, fetchImpl, wantLyrics, broadcast, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let song = null, turn = 0;
  const kept = new Map(); // lyrics of the last songs, so going back does not ask again
  const push = () => broadcast(song);
  function look(img) {
    if (!img || img.isEmpty()) return;
    const { width, height } = img.getSize(), big = Math.max(width, height) > 320;
    let colors = null;
    try { const p = paletteFromPixels(img.resize({ width: 64, quality: 'good' }).toBitmap()); if (p && p.accent) colors = { accent: p.accent, surface: p.surface, panel: p.panel }; } catch { /* odd picture: no colors */ }
    song.art = 'data:image/jpeg;base64,' + (big ? img.resize(width > height ? { width: 320, quality: 'good' } : { height: 320, quality: 'good' }) : img).toJPEG(86).toString('base64');
    song.colors = colors;
  }
  async function art(cur, cover) {
    // the player changes the title first and the cover a moment later
    for (const ms of cover ? [0] : [250, 1200, 3000]) {
      await wait(ms); if (cur !== turn) return;
      try {
        let buf = null;
        if (cover) { const r = await fetchImpl(cover); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); }
        else { const a = await sysArt(); if (a && a.data && a.title === song.title) buf = Buffer.from(a.data, 'base64'); }
        if (cur !== turn) return;
        if (buf && buf.length) { look(nativeImage.createFromBuffer(buf)); if (song.art) { push(); return; } }
      } catch { /* no cover: the note icon stays */ }
    }
  }
  async function lyrics(cur) {
    const put = (lyric, lines = []) => { if (cur !== turn) return; song.lyric = lyric; song.lines = lines; push(); };
    if (!wantLyrics()) { if (song.lyric !== 'off') put('off'); return; }
    const key = song.key;
    if (kept.has(key)) { const l = kept.get(key); put(l.length ? 'ok' : 'none', l); return; }
    put('asking');
    await wait(900); // skipping through songs asks only for the one that stays; its length arrives meanwhile
    if (cur !== turn) return;
    try {
      let lines = [];
      for (const q of G.queries(song.title, song.artist)) {
        const r = await fetchImpl(`https://lrclib.net/api/search?${new URLSearchParams({ artist_name: q.artist, track_name: q.title })}`, { headers: { 'User-Agent': 'SurfBar' }, signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const hit = G.pick(await r.json(), song); if (cur !== turn) return;
        if (hit) { lines = G.parseLrc(hit.syncedLyrics); if (lines.length) break; }
      }
      kept.set(key, lines); if (kept.size > 40) kept.delete(kept.keys().next().value);
      put(lines.length ? 'ok' : 'none', lines);
    } catch { put('error'); }
  }
  return {
    get now() { return song; },
    // m: { source, title, artist, album, duration, cover } or null
    set(m) {
      const key = m && m.title ? [m.source, m.title, m.artist].join('|') : '';
      if (key === (song ? song.key : '')) { if (song && m.duration > 0) song.duration = m.duration; return; }
      turn++;
      song = key ? { key, source: m.source, title: m.title, artist: m.artist || '', album: m.album || '', duration: m.duration || 0, art: '', colors: null, lyric: 'off', lines: [] } : null;
      push();
      if (song) { art(turn, m.cover); lyrics(turn); }
    },
    again() { if (song) lyrics(turn); }, // the setting changed, or a retry
  };
}
module.exports = { createSong };
