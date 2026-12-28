// Liquid player: queue, shuffle, repeat and "continue where you left off". Audio itself plays in a hidden
// window (renderer/liquid.html) created on first use, so SurfBar costs nothing extra until you press play.
'use strict';

const MAX_QUEUE = 1000;
const pickRandom = (ids, n) => { const a = ids.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
// retry: the same song again, before giving up on it. stall: asked to play and the time does not move.
const WAITS = { retry: [1500, 4000], offline: 5000, stall: 20000 };
const compact = (t) => (t ? { id: t.id, t: t.t, a: t.a, d: t.d, c: t.c } : null);

// Equalizer: ten bands in dB. The curve is applied in the hidden audio window (renderer/liquid.js).
const EQ_BANDS = 10, EQ_MAX = 12;
function sanitizeEq(x) {
  const o = x && typeof x === 'object' ? x : {}, g = Array.isArray(o.gains) ? o.gains : [];
  return { on: !!o.on, gains: Array.from({ length: EQ_BANDS }, (_, i) => (Number.isFinite(g[i]) ? Math.max(-EQ_MAX, Math.min(EQ_MAX, g[i])) : 0)) };
}

function sanitizeLiquidData(x) {
  const o = x && typeof x === 'object' ? x : {};
  const ids = (v, n) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.length < 200).slice(0, n) : []);
  const t = o.track && typeof o.track === 'object' && typeof o.track.id === 'string' ? { id: o.track.id, t: String(o.track.t || ''), a: String(o.track.a || ''), d: Number(o.track.d) || 0, c: typeof o.track.c === 'string' ? o.track.c : '' } : null;
  const queue = ids(o.queue, MAX_QUEUE);
  return {
    track: t, at: Number.isFinite(o.at) && o.at > 0 ? o.at : 0, queue, qi: Number.isInteger(o.qi) && o.qi >= 0 && o.qi < queue.length ? o.qi : 0,
    volume: Number.isFinite(o.volume) ? Math.max(0, Math.min(100, Math.round(o.volume))) : 80,
    order: ids(o.order, MAX_QUEUE), shuffle: !!o.shuffle, repeat: ['off', 'all', 'one'].includes(o.repeat) ? o.repeat : 'off', recent: ids(o.recent, 30), eq: sanitizeEq(o.eq),
  };
}

// deps: { online() -> is there a connection?, liquid, data (persisted object, mutated), save(), broadcast(state), createWindow(onEvt) -> { send(cmd), destroy() }, onPlayStart() }
function createLiquidPlayer(deps) {
  const p = sanitizeLiquidData(deps.data);
  Object.assign(deps.data, p);
  const D = deps.data;
  let win = null, playing = false, time = D.at, duration = D.track ? D.track.d : 0, error = '', loading = false, fails = 0, lastSave = 0;
  let wanted = false, tries = 0, again = null, moved = 0, dog = null, prepped = '', loadSeq = 0, rev = 0;
  const W = { ...WAITS, ...deps.waits };
  const online = () => (deps.online ? deps.online() : true);

  const state = () => ({
    track: D.track, playing, time, duration: duration || (D.track ? D.track.d : 0), volume: D.volume, shuffle: D.shuffle, repeat: D.repeat, eq: D.eq,
    hasPrev: D.qi > 0 || time > 3, hasNext: D.queue.length > 0, error, loading, ready: deps.liquid.loaded, q: `${rev}:${D.qi}`,
  });
  const push = () => deps.broadcast(state());
  const persist = (now) => { D.at = Math.floor(time); deps.save(now); lastSave = Date.now(); };

  function ensureWindow() {
    if (!win) win = deps.createWindow(onEvt);
    return win;
  }
  const calm = () => { clearTimeout(again); again = null; };
  // While a song should be sounding, check that its time moves; if not, treat it as a cut.
  function watch() {
    moved = Date.now();
    if (!dog) { dog = setInterval(() => { if (!wanted) { clearInterval(dog); dog = null; } else if (!again && Date.now() - moved > W.stall) trouble('se quedó cargando'); }, 3000); if (dog.unref) dog.unref(); }
  }
  // A song failed. With no internet: wait for it and go on at the same second. With internet: the same song
  // twice more, then the next one; after five songs in a row that fail, stop and say so.
  function trouble(why) {
    if (again || !D.track) return;
    playing = false;
    if (deps.log) deps.log(`${D.track.id}: ${why || 'error'}`);
    if (!wanted) { loading = false; push(); return; }
    loading = true;
    const at = time;
    if (!online()) { error = 'Sin internet. Sigue sola cuando vuelva.'; push(); again = setTimeout(() => { again = null; if (online()) { error = ''; load(full(D.track.id), true, at, true); } else trouble('sin internet'); }, W.offline); return; }
    if (tries < W.retry.length) { again = setTimeout(() => { again = null; load(full(D.track.id), true, at, true); }, W.retry[tries++]); push(); return; }
    tries = 0;
    if (++fails >= 5) { wanted = false; loading = false; error = 'No se pudo conectar con Liquid. Revisa tu internet.'; push(); return; }
    push(); next(true);
  }
  function onEvt(e) {
    if (!e || typeof e !== 'object') return;
    if (e.type === 'ready') return;
    if (e.type === 'key') { Promise.resolve(cmd(e.cmd)).catch(() => {}); return; }
    if (e.type === 'gone') { if (win) win.destroy(); win = null; prepped = ''; trouble('el reproductor se cerró'); return; } // the next load opens a new one
    if (e.id && D.track && e.id !== D.track.id) return; // a late word from the song before this one
    if (e.type === 'error') { trouble(e.message); return; }
    if (typeof e.time === 'number' && !(loading && e.time === 0 && time > 0)) { if (e.time !== time) moved = Date.now(); time = e.time; }
    if (e.duration) duration = e.duration;
    if (e.type === 'ended') { playing = false; tries = 0; next(true); return; }
    if (e.type === 'waiting') { if (wanted) { loading = true; push(); } return; }
    playing = !!e.playing;
    if (playing) { loading = false; error = ''; if (e.type === 'time') { fails = 0; tries = 0; } }
    else if (e.type === 'state' && !loading) wanted = false; // paused from Windows or a headset
    if (e.type === 'state' || Date.now() - lastSave > 15000) persist(e.type === 'state' && !playing);
    prepare();
    push();
  }
  // The next song starts downloading during the last seconds of this one, so there is no gap.
  function prepare() {
    if (!win || !playing || !duration || duration - time > 25 || D.repeat === 'one') return;
    const t = full(D.queue[D.qi + 1] || (D.repeat === 'all' ? D.queue[0] : ''));
    if (t && t.u && prepped !== t.id) { prepped = t.id; win.send({ op: 'prep', track: t }); }
  }

  async function load(track, play, at = 0, retry = false) {
    if (!track) return false;
    const mine = ++loadSeq;
    calm(); if (!retry) { tries = 0; error = ''; }
    D.track = compact(track); time = at; duration = track.d || 0; loading = !!play; wanted = !!play; playing = false;
    D.recent = [track.id, ...D.recent.filter((x) => x !== track.id)].slice(0, 30);
    if (!track.u) { // saved from last time: its address comes with the library
      push(); await deps.liquid.ready().catch(() => null);
      if (mine !== loadSeq) return false; // another song was chosen meanwhile
      track = deps.liquid.track(track.id) || track;
    }
    if (!track.u) { if (deps.liquid.loaded) tries = W.retry.length; trouble('ya no está en Liquid'); return false; }
    ensureWindow().send({ op: 'load', track, play: wanted, at, volume: D.volume, eq: D.eq });
    if (wanted) watch();
    persist(); push();
    return true;
  }
  // Before Liquid starts (by your hand, not when it moves to the next song) the app playing elsewhere is paused.
  // It has to happen first: once Liquid sounds, Windows may point its media controls at Liquid itself.
  const takeOver = () => { if (!playing && !loading && deps.onPlayStart) deps.onPlayStart(); };
  const full = (id) => (id && deps.liquid.track(id)) || (id && D.track && D.track.id === id ? D.track : null);

  async function startDefault() {
    await deps.liquid.ready().catch(() => null);
    const all = deps.liquid.allIds();
    if (!all.length) { loading = false; error = 'No se pudo cargar Liquid. Revisa tu internet.'; push(); return false; }
    return playIds(pickRandom(all, 100), 0);
  }
  async function playIds(ids, start = 0, opts = {}) {
    takeOver();
    let q = ids.filter((id) => typeof id === 'string').slice(0, MAX_QUEUE);
    if (!q.length) return false;
    let first = q[Math.max(0, Math.min(start, q.length - 1))];
    fails = 0;
    D.order = q; rev++;
    if (opts.shuffle) {
      D.shuffle = true;
      q = opts.random ? pickRandom(q, MAX_QUEUE) : [first, ...pickRandom(q.filter((x) => x !== first), MAX_QUEUE)];
      first = q[0];
    }
    D.queue = q; D.qi = q.indexOf(first);
    if (!full(first)) return next(true); // that one left Liquid: the following one that is still there
    return load(full(first), true);
  }
  async function next(auto) {
    if (auto && D.repeat === 'one' && D.track) return load(full(D.track.id), true);
    while (D.qi + 1 < D.queue.length) { D.qi++; const t = full(D.queue[D.qi]); if (t) return load(t, true); }
    if (D.repeat === 'all') { const i = D.queue.findIndex((id) => full(id)); if (i >= 0) { D.qi = i; return load(full(D.queue[i]), true); } }
    // end of the queue: Liquid keeps going with a fresh mix instead of falling silent
    await deps.liquid.ready().catch(() => null);
    const more = pickRandom(deps.liquid.allIds().filter((id) => !D.queue.includes(id)), 50);
    if (!more.length) { playing = false; loading = false; wanted = false; push(); return false; }
    rev++; D.order = [...D.order, ...more].slice(-MAX_QUEUE);
    D.queue = [...D.queue, ...more].slice(-MAX_QUEUE); D.qi = D.queue.length - more.length;
    return load(full(D.queue[D.qi]), true);
  }
  function prev() {
    let i = D.qi - 1; while (i >= 0 && !full(D.queue[i])) i--;
    if (time > 3 || i < 0) { seek(0); return true; }
    D.qi = i; return load(full(D.queue[i]), true);
  }
  function seek(at) { time = Math.max(0, Number(at) || 0); moved = Date.now(); if (win) win.send({ op: 'seek', at: time }); persist(); push(); }

  async function cmd(c, arg) {
    switch (c) {
      case 'play':
        takeOver();
        if (!D.track) return startDefault();
        if (!win) return load(full(D.track.id), true, time); // first play after starting SurfBar: resume where it was
        if (error || again || loading) { fails = 0; return load(full(D.track.id), true, time); } // it was cut: load it again
        wanted = true; win.send({ op: 'play' }); loading = true; watch(); push(); return true;
      case 'pause': wanted = false; calm(); loading = false; error = ''; if (win) win.send({ op: 'pause' }); push(); return true;
      case 'toggle': return cmd(playing || wanted ? 'pause' : 'play');
      case 'next': takeOver(); return next(false);
      case 'prev': takeOver(); return prev();
      case 'seek': seek(arg); return true;
      case 'volume': D.volume = Math.max(0, Math.min(100, Math.round(Number(arg) || 0))); if (win) win.send({ op: 'volume', value: D.volume }); persist(); push(); return true;
      case 'shuffle': {
        D.shuffle = !D.shuffle;
        if (D.shuffle) { D.order = D.queue.slice(); D.queue = [...D.queue.slice(0, D.qi + 1), ...pickRandom(D.queue.slice(D.qi + 1), MAX_QUEUE)]; }
        else { // back to the order the playlist had, from the song that is playing
          const cur = D.queue[D.qi], i = D.order.indexOf(cur);
          if (i >= 0) { D.queue = D.order.slice(); D.qi = i; }
        }
        prepped = ''; rev++; persist(); push(); return true;
      }
      case 'repeat': D.repeat = { off: 'all', all: 'one', one: 'off' }[D.repeat]; persist(); push(); return true;
      case 'eq': D.eq = sanitizeEq({ ...D.eq, ...arg }); if (win) win.send({ op: 'eq', eq: D.eq }); persist(); push(); return true;
      case 'stop': return cmd('pause');
      case 'mix': return startDefault();
      default: throw new Error('comando de Liquid desconocido');
    }
  }

  return {
    state,
    cmd,
    playIds,
    playTrack: async (id, context) => { const ids = Array.isArray(context) && context.includes(id) ? context : [id]; return playIds(ids, ids.indexOf(id)); },
    playPlaylist: async (id, shuffle) => { const pl = deps.liquid.playlist(id); if (!pl) throw new Error('Esa playlist ya no está en Liquid'); return playIds(pl.ids, 0, shuffle ? { shuffle: true, random: true } : {}); },
    queue: () => deps.liquid.tracks(D.queue.slice(D.qi + 1, D.qi + 51)).map(compact),
    // play one of the upcoming songs without losing the rest of the queue
    jump: (id) => { const i = D.queue.indexOf(id, D.qi + 1); if (i < 0 || !full(id)) return false; takeOver(); D.qi = i; return load(full(id), true); },
    playNext: (id) => {
      if (!deps.liquid.track(id)) return false;
      if (!D.track) return playIds([id]);
      const cur = D.queue[D.qi];
      if (id === cur) return true;
      const put = (list) => { const l = list.filter((x) => x !== id); l.splice(l.indexOf(cur) + 1, 0, id); return l.slice(0, MAX_QUEUE); };
      D.queue = put(D.queue); D.order = put(D.order); D.qi = Math.max(0, D.queue.indexOf(cur)); prepped = ''; rev++;
      persist(); push(); return true;
    },
    unqueue: (id) => {
      const i = D.queue.indexOf(id, D.qi + 1); if (i < 0) return false;
      D.queue.splice(i, 1); const k = D.order.indexOf(id); if (k >= 0) D.order.splice(k, 1); prepped = ''; rev++;
      persist(); push(); return true;
    },
    recent: () => deps.liquid.tracks(D.recent).map(compact),
    // a resume point from your Liquid account, shown paused (play continues at that second)
    restore: (track, at) => {
      if (!track || D.track || playing) return false;
      D.track = compact(track); time = Math.max(0, Number(at) || 0); duration = track.d || 0;
      if (!D.queue.includes(track.id)) { D.queue = [track.id, ...D.queue].slice(0, MAX_QUEUE); D.qi = 0; } else D.qi = D.queue.indexOf(track.id);
      persist(); push(); return true;
    },
    pauseIfPlaying: () => { if (playing || wanted) cmd('pause'); },
    get playing() { return playing; },
    destroy: () => { wanted = false; calm(); clearInterval(dog); dog = null; if (D.track) persist(true); if (win) win.destroy(); win = null; },
  };
}

module.exports = { createLiquidPlayer, sanitizeLiquidData, pickRandom };
