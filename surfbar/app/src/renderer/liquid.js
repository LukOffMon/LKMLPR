// Liquid audio host: one <audio> element in a hidden window. SurfBar's main process owns the queue;
// this page loads, plays, seeks and reports time. The Media Session makes Liquid show up in Windows'
// media flyout and answer the keyboard's media keys.
'use strict';
(() => {
  const host = window.liquidHost;
  const a = document.getElementById('a');
  const ms = navigator.mediaSession;
  let lastTime = 0, current = null;

  const emit = (type, extra) => host.emit({ type, time: a.currentTime || 0, duration: isFinite(a.duration) ? a.duration : 0, playing: !a.paused && !a.ended, ...extra });

  host.onCmd(async (c) => {
    try {
      if (c.op === 'load') {
        current = c.track;
        a.src = c.track.u;
        a.volume = Math.max(0, Math.min(1, (c.volume ?? 80) / 100));
        if (c.at) { const seek = () => { try { a.currentTime = c.at; } catch { /* not seekable yet */ } }; a.addEventListener('loadedmetadata', seek, { once: true }); }
        if (ms) {
          ms.metadata = new MediaMetadata({ title: c.track.t, artist: c.track.a, album: 'Liquid', artwork: c.track.c ? [{ src: c.track.c, sizes: '512x512', type: 'image/jpeg' }] : [] });
        }
        if (c.play) await a.play(); else emit('state');
      } else if (c.op === 'play') { if (a.src) await a.play(); }
      else if (c.op === 'pause') a.pause();
      else if (c.op === 'seek') { if (isFinite(c.at)) a.currentTime = Math.max(0, c.at); }
      else if (c.op === 'volume') a.volume = Math.max(0, Math.min(1, c.value / 100));
      else if (c.op === 'stop') { a.pause(); a.removeAttribute('src'); a.load(); current = null; if (ms) ms.metadata = null; }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // a newer load replaced this one
      emit('error', { message: String((e && e.message) || e) });
    }
  });

  a.addEventListener('play', () => emit('state'));
  a.addEventListener('pause', () => emit('state'));
  a.addEventListener('loadedmetadata', () => emit('state'));
  a.addEventListener('ended', () => emit('ended'));
  a.addEventListener('error', () => { if (current) emit('error', { message: (a.error && a.error.message) || 'no se pudo reproducir' }); });
  a.addEventListener('timeupdate', () => {
    const t = a.currentTime;
    if (Math.abs(t - lastTime) >= 1) { lastTime = t; emit('time'); }
    if (ms && ms.setPositionState && isFinite(a.duration) && a.duration > 0) { try { ms.setPositionState({ duration: a.duration, position: Math.min(t, a.duration), playbackRate: 1 }); } catch { /* ignore */ } }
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
