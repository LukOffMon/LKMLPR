// Liquid player: queue, shuffle, repeat and "continue where you left off". Audio itself plays in a hidden
// window (renderer/liquid.html) created on first use, so SurfBar costs nothing extra until you press play.
'use strict';

const MAX_QUEUE = 1000;
const pickRandom = (ids, n) => { const a = ids.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
const compact = (t) => (t ? { id: t.id, t: t.t, a: t.a, d: t.d, c: t.c } : null);

function sanitizeLiquidData(x) {
  const o = x && typeof x === 'object' ? x : {};
  const ids = (v, n) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.length < 200).slice(0, n) : []);
  const t = o.track && typeof o.track === 'object' && typeof o.track.id === 'string' ? { id: o.track.id, t: String(o.track.t || ''), a: String(o.track.a || ''), d: Number(o.track.d) || 0, c: typeof o.track.c === 'string' ? o.track.c : '' } : null;
  const queue = ids(o.queue, MAX_QUEUE);
  return {
    track: t, at: Number.isFinite(o.at) && o.at > 0 ? o.at : 0, queue, qi: Number.isInteger(o.qi) && o.qi >= 0 && o.qi < queue.length ? o.qi : 0,
    volume: Number.isFinite(o.volume) ? Math.max(0, Math.min(100, Math.round(o.volume))) : 80,
    shuffle: !!o.shuffle, repeat: ['off', 'all', 'one'].includes(o.repeat) ? o.repeat : 'off', recent: ids(o.recent, 30),
  };
}

// deps: { liquid, data (persisted object, mutated), save(), broadcast(state), createWindow(onEvt) -> { send(cmd), destroy() }, onPlayStart() }
function createLiquidPlayer(deps) {
  const p = sanitizeLiquidData(deps.data);
  Object.assign(deps.data, p);
  const D = deps.data;
  let win = null, playing = false, time = D.at, duration = D.track ? D.track.d : 0, error = '', loading = false, fails = 0, lastSave = 0;

  const state = () => ({
    track: D.track, playing, time, duration: duration || (D.track ? D.track.d : 0), volume: D.volume, shuffle: D.shuffle, repeat: D.repeat,
    hasPrev: D.qi > 0 || time > 3, hasNext: D.queue.length > 0, error, loading, ready: deps.liquid.loaded,
  });
  const push = () => deps.broadcast(state());
  const persist = (now) => { D.at = Math.floor(time); deps.save(now); lastSave = Date.now(); };

  function ensureWindow() {
    if (!win) win = deps.createWindow(onEvt);
    return win;
  }
  function onEvt(e) {
    if (!e || typeof e !== 'object') return;
    if (e.type === 'ready') return;
    if (e.type === 'key') { cmd(e.cmd); return; }
    if (typeof e.time === 'number') time = e.time;
    if (e.duration) duration = e.duration;
    if (e.type === 'error') {
      playing = false; loading = false;
      if (++fails >= 5) { error = 'No se pudo conectar con Liquid. Revisa tu internet.'; push(); return; }
      setTimeout(() => next(true), 800);
      push(); return;
    }
    if (e.type === 'ended') { playing = false; next(true); return; }
    playing = !!e.playing;
    if (playing) { loading = false; fails = 0; error = ''; }
    if (e.type === 'state' || Date.now() - lastSave > 15000) persist(e.type === 'state' && !playing);
    push();
  }

  async function load(track, play, at = 0) {
    if (!track) return false;
    D.track = compact(track); time = at; duration = track.d || 0; error = ''; loading = !!play;
    D.recent = [track.id, ...D.recent.filter((x) => x !== track.id)].slice(0, 30);
    ensureWindow().send({ op: 'load', track, play, at, volume: D.volume });
    persist(); push();
    return true;
  }
  // Before Liquid starts (by your hand, not when it moves to the next song) the app playing elsewhere is paused.
  // It has to happen first: once Liquid sounds, Windows may point its media controls at Liquid itself.
  const takeOver = () => { if (!playing && deps.onPlayStart) deps.onPlayStart(); };
  const full = (id) => deps.liquid.track(id) || (D.track && D.track.id === id ? D.track : null);

  async function startDefault() {
    await deps.liquid.ready().catch(() => null);
    const all = deps.liquid.allIds();
    if (!all.length) { error = 'No se pudo cargar Liquid. Revisa tu internet.'; push(); return false; }
    return playIds(pickRandom(all, 100), 0);
  }
  async function playIds(ids, start = 0, opts = {}) {
    takeOver();
    let q = ids.filter((id) => typeof id === 'string').slice(0, MAX_QUEUE);
    if (!q.length) return false;
    let first = q[Math.max(0, Math.min(start, q.length - 1))];
    if (opts.shuffle) {
      D.shuffle = true;
      q = opts.random ? pickRandom(q, MAX_QUEUE) : [first, ...pickRandom(q.filter((x) => x !== first), MAX_QUEUE)];
      first = q[0];
    }
    D.queue = q; D.qi = q.indexOf(first);
    return load(full(first), true);
  }
  async function next(auto) {
    if (auto && D.repeat === 'one' && D.track) return load(full(D.track.id), true);
    if (D.qi + 1 < D.queue.length) { D.qi++; return load(full(D.queue[D.qi]), true); }
    if (D.repeat === 'all' && D.queue.length) { D.qi = 0; return load(full(D.queue[0]), true); }
    // end of the queue: Liquid keeps going with a fresh mix instead of falling silent
    await deps.liquid.ready().catch(() => null);
    const more = pickRandom(deps.liquid.allIds().filter((id) => !D.queue.includes(id)), 50);
    if (!more.length) { playing = false; push(); return false; }
    D.queue = [...D.queue, ...more].slice(-MAX_QUEUE); D.qi = D.queue.length - more.length;
    return load(full(D.queue[D.qi]), true);
  }
  function prev() {
    if (time > 3 || D.qi === 0) { seek(0); return true; }
    D.qi--; return load(full(D.queue[D.qi]), true);
  }
  function seek(at) { time = Math.max(0, Number(at) || 0); if (win) win.send({ op: 'seek', at: time }); persist(); push(); }

  async function cmd(c, arg) {
    switch (c) {
      case 'play':
        takeOver();
        if (!D.track) return startDefault();
        if (!win) return load(full(D.track.id), true, time); // first play after starting SurfBar: resume where it was
        win.send({ op: 'play' }); loading = true; push(); return true;
      case 'pause': if (win) win.send({ op: 'pause' }); return true;
      case 'toggle': return cmd(playing ? 'pause' : 'play');
      case 'next': takeOver(); return next(false);
      case 'prev': takeOver(); return prev();
      case 'seek': seek(arg); return true;
      case 'volume': D.volume = Math.max(0, Math.min(100, Math.round(Number(arg) || 0))); if (win) win.send({ op: 'volume', value: D.volume }); persist(); push(); return true;
      case 'shuffle': {
        D.shuffle = !D.shuffle;
        if (D.shuffle && D.queue.length > D.qi + 1) D.queue = [...D.queue.slice(0, D.qi + 1), ...pickRandom(D.queue.slice(D.qi + 1), MAX_QUEUE)];
        persist(); push(); return true;
      }
      case 'repeat': D.repeat = { off: 'all', all: 'one', one: 'off' }[D.repeat]; persist(); push(); return true;
      case 'stop': if (win) win.send({ op: 'pause' }); return true;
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
    recent: () => deps.liquid.tracks(D.recent).map(compact),
    // a resume point from your Liquid account, shown paused (play continues at that second)
    restore: (track, at) => {
      if (!track || D.track || playing) return false;
      D.track = compact(track); time = Math.max(0, Number(at) || 0); duration = track.d || 0;
      if (!D.queue.includes(track.id)) { D.queue = [track.id, ...D.queue].slice(0, MAX_QUEUE); D.qi = 0; }
      persist(); push(); return true;
    },
    pauseIfPlaying: () => { if (playing && win) win.send({ op: 'pause' }); },
    get playing() { return playing; },
    destroy: () => { if (D.track) persist(true); if (win) win.destroy(); win = null; },
  };
}

module.exports = { createLiquidPlayer, sanitizeLiquidData, pickRandom };
