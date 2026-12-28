// Liquid audio host: <audio> in a hidden window. SurfBar's main process owns the queue; this page loads,
// plays, seeks and reports time. The Media Session makes Liquid show up in Windows' media flyout and answer
// the keyboard's media keys. A second <audio> gets the next song ready so there is no gap.
'use strict';
(() => {
  const host = window.liquidHost;
  const ms = navigator.mediaSession;
  let a = document.getElementById('a'), spare = null, lastTime = 0, current = null, wantPlay = false;

  const emit = (type, extra) => host.emit({ type, id: current ? current.id : '', time: a.currentTime || 0, duration: isFinite(a.duration) ? a.duration : 0, playing: !a.paused && !a.ended && a.readyState > 2, ...extra });
  const drop = (el) => { if (!el) return; el.pause(); el.removeAttribute('src'); el.load(); };

  // Equalizer. Web Audio only gets sound from servers that allow it (CORS): Liquid's buckets do. Anything else, or
  // a copy saved without that permission, plays on a plain <audio> and simply skips the equalizer.
  const FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const open = (url) => /^https:\/\/[\w-]+\.r2\.dev\//.test(url);
  const plain = new Set(); // addresses that failed with CORS
  let eq = null, ctx = null, pre = null, bands = null;
  const routed = new WeakSet();
  function fresh(url) { const el = wire(new Audio()); el.preload = 'auto'; if (open(url) && !plain.has(url)) el.crossOrigin = 'anonymous'; el.src = url; return el; }
  function tune() {
    if (!ctx) return;
    const g = eq && eq.on ? eq.gains : FREQS.map(() => 0), t = ctx.currentTime;
    bands.forEach((b, i) => b.gain.setTargetAtTime(g[i] || 0, t, 0.03));
    pre.gain.setTargetAtTime(Math.pow(10, -Math.max(0, ...g) / 20), t, 0.03); // room for what the bands add: no distortion
  }
  // From the first time it is needed, the song goes through the bands (an <audio> cannot be taken out again).
  function route(el) {
    if (!eq || (!eq.on && !ctx) || !el.crossOrigin || routed.has(el)) return;
    if (!ctx) {
      ctx = new AudioContext(); pre = ctx.createGain();
      bands = FREQS.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; return b; });
      [pre, ...bands].reduce((x, y) => x.connect(y)).connect(ctx.destination);
    }
    ctx.createMediaElementSource(el).connect(pre); routed.add(el);
    ctx.resume();
  }

  function wire(el) {
    const on = (name, fn) => el.addEventListener(name, () => { if (el === a) fn(); });
    on('playing', () => emit('state'));
    on('pause', () => { if (!a.ended && !a.error) emit('state', { playing: false }); });
    on('loadedmetadata', () => emit('meta'));
    on('waiting', () => emit('waiting'));
    on('ended', () => emit('ended'));
    on('error', () => {
      if (current && el.crossOrigin && !plain.has(current.u)) { // maybe only the permission is missing: once more without it
        plain.add(current.u);
        const at = lastTime, play = wantPlay, vol = el.volume;
        drop(el); a = fresh(current.u); a.volume = vol;
        const n = a; if (at) n.addEventListener('loadedmetadata', () => { n.currentTime = at; }, { once: true });
        if (play) n.play().catch(() => {}); // its own 'error' event says it
        return;
      }
      if (current) emit('error', { message: (a.error && a.error.message) || 'no se pudo reproducir' });
    });
    on('timeupdate', () => {
      const t = a.currentTime;
      if (Math.abs(t - lastTime) < 1) return;
      lastTime = t; emit('time');
      if (ms && ms.setPositionState && isFinite(a.duration) && a.duration > 0) { try { ms.setPositionState({ duration: a.duration, position: Math.min(t, a.duration), playbackRate: 1 }); } catch { /* ignore */ } }
    });
    return el;
  }
  wire(a);

  host.onCmd(async (c) => {
    try {
      if (c.op === 'prep') {
        drop(spare && spare.el);
        spare = { el: fresh(c.track.u), url: c.track.u };
      } else if (c.op === 'load') {
        current = c.track; lastTime = c.at || 0; wantPlay = !!c.play; if (c.eq) eq = c.eq;
        const ready = spare && spare.url === c.track.u && !spare.el.error;
        const before = a;
        if (!ready) drop(spare && spare.el);
        a = ready ? spare.el : fresh(c.track.u); spare = null; drop(before);
        route(a); tune();
        a.volume = Math.max(0, Math.min(1, (c.volume ?? 80) / 100));
        const el = a;
        if (c.at) { const seek = () => { try { if (el === a && current === c.track) el.currentTime = c.at; } catch { /* not seekable yet */ } }; if (el.readyState > 0) seek(); else el.addEventListener('loadedmetadata', seek, { once: true }); }
        if (ms) {
          ms.metadata = new MediaMetadata({ title: c.track.t, artist: c.track.a, album: 'Liquid', artwork: c.track.c ? [{ src: c.track.c, sizes: '512x512', type: 'image/jpeg' }] : [] });
        }
        if (c.play) await a.play(); else emit('state');
      } else if (c.op === 'eq') { eq = c.eq; if (current) route(a); tune(); }
      else if (c.op === 'play') { wantPlay = true; if (a.src) await a.play(); }
      else if (c.op === 'pause') { wantPlay = false; a.pause(); emit('state', { playing: false }); }
      else if (c.op === 'seek') { if (isFinite(c.at)) { a.currentTime = Math.max(0, c.at); lastTime = c.at; } }
      else if (c.op === 'volume') a.volume = Math.max(0, Math.min(1, c.value / 100));
    } catch (e) {
      if (e && e.name === 'AbortError') return; // a newer load or a pause replaced this one
      if (a.error || (e && e.name === 'NotSupportedError')) return; // the 'error' event already said it
      emit('error', { message: String((e && e.message) || e) });
    }
  });

  if (ms) {
    const act = (name, fn) => { try { ms.setActionHandler(name, fn); } catch { /* not supported */ } };
    act('play', () => host.emit({ type: 'key', cmd: 'play' }));
    act('pause', () => host.emit({ type: 'key', cmd: 'pause' }));
    act('previoustrack', () => host.emit({ type: 'key', cmd: 'prev' }));
    act('nexttrack', () => host.emit({ type: 'key', cmd: 'next' }));
    act('seekto', (d) => { if (d && isFinite(d.seekTime)) a.currentTime = d.seekTime; });
  }
  host.emit({ type: 'ready' });
})();
