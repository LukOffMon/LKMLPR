// Liquid audio host: <audio> in a hidden window. SurfBar's main process owns the queue; this page loads,
// plays, seeks and reports time. The Media Session makes Liquid show up in Windows' media flyout and answer
// the keyboard's media keys. A second <audio> gets the next song ready so there is no gap.
'use strict';
(() => {
  const host = window.liquidHost;
  const ms = navigator.mediaSession;
  let a = document.getElementById('a'), spare = null, lastTime = 0, current = null;

  const emit = (type, extra) => host.emit({ type, id: current ? current.id : '', time: a.currentTime || 0, duration: isFinite(a.duration) ? a.duration : 0, playing: !a.paused && !a.ended && a.readyState > 2, ...extra });
  const drop = (el) => { if (!el) return; el.pause(); el.removeAttribute('src'); el.load(); };

  function wire(el) {
    const on = (name, fn) => el.addEventListener(name, () => { if (el === a) fn(); });
    on('playing', () => emit('state'));
    on('pause', () => { if (!a.ended && !a.error) emit('state', { playing: false }); });
    on('loadedmetadata', () => emit('meta'));
    on('waiting', () => emit('waiting'));
    on('ended', () => emit('ended'));
    on('error', () => { if (current) emit('error', { message: (a.error && a.error.message) || 'no se pudo reproducir' }); });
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
        const el = wire(new Audio()); el.preload = 'auto'; el.src = c.track.u; spare = { el, url: c.track.u };
      } else if (c.op === 'load') {
        current = c.track; lastTime = 0;
        const ready = spare && spare.url === c.track.u && !spare.el.error;
        const before = a;
        if (ready) { a = spare.el; spare = null; drop(before); }
        else { drop(spare && spare.el); spare = null; a.src = c.track.u; }
        a.volume = Math.max(0, Math.min(1, (c.volume ?? 80) / 100));
        const el = a;
        if (c.at) { const seek = () => { try { if (el === a && current === c.track) el.currentTime = c.at; } catch { /* not seekable yet */ } }; if (el.readyState > 0) seek(); else el.addEventListener('loadedmetadata', seek, { once: true }); }
        if (ms) {
          ms.metadata = new MediaMetadata({ title: c.track.t, artist: c.track.a, album: 'Liquid', artwork: c.track.c ? [{ src: c.track.c, sizes: '512x512', type: 'image/jpeg' }] : [] });
        }
        if (c.play) await a.play(); else emit('state');
      } else if (c.op === 'play') { if (a.src) await a.play(); }
      else if (c.op === 'pause') { a.pause(); emit('state', { playing: false }); }
      else if (c.op === 'seek') { if (isFinite(c.at)) { a.currentTime = Math.max(0, c.at); lastTime = c.at; } }
      else if (c.op === 'volume') a.volume = Math.max(0, Math.min(1, c.value / 100));
    } catch (e) {
      if (e && e.name === 'AbortError') return; // a newer load or a pause replaced this one
      if (a.error) return; // the 'error' event already said it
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
