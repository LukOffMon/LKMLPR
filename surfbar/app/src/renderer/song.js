/* 9.2: the song that is playing: its lyrics, where it goes and its colors. Pure (no DOM, no Electron), shared by the
   main process, the dock and the wallpaper. */
(function (root, factory) {
  const G = factory();
  if (typeof module === 'object' && module.exports) module.exports = G; else root.SurfSong = G;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NOISE = /\s*[([][^)\]]*(official|oficial|video|audio|lyrics?|letra|visuali[sz]er|remaster(ed)?|hd|hq|4k|mv|live session)[^)\]]*[)\]]/gi;
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const cleanTitle = (t) => clean(clean(t).replace(NOISE, '').replace(/\s+[-–]\s+(\d{4}\s+)?remaster(ed)?(\s+\d{4})?$/i, '')) || clean(t);
  const cleanArtist = (a) => clean(clean(a).replace(/\s+-\s+topic$/i, '').replace(/vevo$/i, ''));
  // What to ask for, best first. A video page puts «Artist - Song» in the title and the channel in the artist.
  function queries(title, artist) {
    const t = cleanTitle(title), a = cleanArtist(artist), out = [];
    const cut = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t);
    if (cut) out.push({ artist: clean(cut[1]), title: clean(cut[2]) });
    if (a) out[cut && cut[1].toLowerCase() !== a.toLowerCase() ? 'push' : 'unshift']({ artist: a, title: cut && cut[1].toLowerCase() === a.toLowerCase() ? clean(cut[2]) : t });
    const seen = new Set();
    return out.filter((q) => { const k = `${q.artist}|${q.title}`.toLowerCase(); return q.title && q.artist && !seen.has(k) && seen.add(k); });
  }

  // LRC: every [mm:ss.xx] of a line is a moment when its words are sung; [offset:ms] moves the whole song.
  function parseLrc(src) {
    const text = String(src || '').slice(0, 200000), shift = Number((/\[offset:\s*([+-]?\d+)\s*\]/i.exec(text) || [])[1] || 0) / 1000;
    const moments = text.split('\n').flatMap((row) => {
      const words = clean(row.replace(/\[[^\]]*\]|<[\d:.]+>/g, ' ')).slice(0, 300);
      return [...row.matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)].map(([, m, s, f]) => ({ t: Math.max(0, m * 60 + +s + Number(`0.${f || 0}`) - shift), text: words }));
    });
    return moments.sort((x, y) => x.t - y.t).slice(0, 1000);
  }
  // A search brings covers, live takes and other cuts. Each difference with what sounds costs points; the cheapest one is it.
  function pick(hits, { title = '', artist = '', album = '', duration = 0 } = {}) {
    const same = (a, b) => !a || !b || clean(a).toLowerCase() === clean(b).toLowerCase();
    let best = null, least = Infinity;
    for (const h of Array.isArray(hits) ? hits : []) {
      if (!h || typeof h.syncedLyrics !== 'string' || !h.syncedLyrics.trim()) continue;
      const apart = duration > 0 ? Math.abs((+h.duration || 0) - duration) : 0;
      if (apart > 4) continue; // another cut: its lines would come early or late
      const cost = apart + (same(h.albumName, album) ? 0 : 0.6) + (same(h.trackName, title) ? 0 : 0.8) + (same(h.artistName, artist) ? 0 : 0.8);
      if (cost < least) { best = h; least = cost; }
    }
    return best;
  }
  // the line that sounds at a second, or -1 before the first
  const lineAt = (lines, sec) => lines.findLastIndex((l) => l.t <= sec);
  // Windows tells the position now and then, with the time it was true (at, ms): the rest is counted here.
  function position(m, now) {
    if (!m) return 0;
    const p = +m.position || 0, run = m.playing && m.at > 0 && now > m.at ? (now - m.at) / 1000 * (m.rate > 0 ? m.rate : 1) : 0;
    return Math.max(0, m.duration > 0 ? Math.min(m.duration, p + run) : p + run);
  }
  // «(3) WhatsApp»: what a web app or a messenger says it has unread
  const unread = (title) => { const m = /^\((\d{1,4})\+?\)\s/.exec(String(title || '')); return m ? +m[1] : 0; };
  return { cleanTitle, cleanArtist, queries, parseLrc, pick, lineAt, position, unread };
});
