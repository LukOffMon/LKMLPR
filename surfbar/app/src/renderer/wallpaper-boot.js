// Wires the wallpaper window to SurfBar (settings, pause, your wallpaper picture, audio bars) — or runs a demo in a plain browser.
(function () {
  const q = new URLSearchParams(location.search);
  const photo = document.getElementById('photo');
  const vc = document.getElementById('v');
  let cur = { speed: 1, style: q.get('style') || 'waves', clock: q.get('clock') !== '0', accent: q.get('accent') || '#3d8bff', viz: q.has('viz'), vizStyle: q.get('vizStyle') || 'bars' };
  let paused = false, unsub = null;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stopped = () => paused || document.hidden;
  const still = () => cur.still || motion.matches || document.body.classList.contains('still');
  const w = SurfWall.create(document.getElementById('c'), cur);

  // ---- audio bars along the bottom of the screen
  const vg = vc.getContext('2d');
  let k = 1, W = 0, H = 0;
  new ResizeObserver(([entry]) => {
    k = window.devicePixelRatio || 1;
    W = vc.width = Math.round(entry.contentRect.width * k);
    H = vc.height = Math.round(entry.contentRect.height * k);
  }).observe(vc);
  function paint(bands, clear) {
    if (!W || !H) return;
    vg.clearRect(0, 0, W, H);
    if (clear) return;
    SurfViz.draw(vg, bands, { x: 12 * k, y: 0, w: W - 24 * k, h: H - 6 * k }, { color: cur.accent, style: cur.vizStyle, scale: k, barWidth: 9, gap: 4, alpha: 0.85 });
  }
  function applyViz() {
    const want = !!cur.viz && !stopped() && !still();
    vc.style.display = want ? '' : 'none';
    if (want && !unsub) unsub = SurfViz.subscribe(paint);
    if (!want && unsub) { unsub(); unsub = null; if (!cur.viz) vg.clearRect(0, 0, vc.width, vc.height); }
  }

  // «Tu fondo»: the animated canvas is switched off; the clock becomes a light HTML layer over the picture
  const clock = document.getElementById('clock'), canvas = document.getElementById('c');
  let clockTimer = 0;
  function tickClock() {
    const d = new Date();
    const time = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
    const date = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    const label = date.charAt(0).toUpperCase() + date.slice(1);
    if (clock.firstChild.textContent !== time) clock.firstChild.textContent = time;
    if (clock.lastChild.textContent !== label) clock.lastChild.textContent = label;
    clockTimer = setTimeout(tickClock, 60050 - Date.now() % 60000);
  }
  // the song over the wallpaper: cover, title and the lines around the one that sounds. It wakes up once per line.
  const box = document.getElementById('song'), veil = document.getElementById('veil'), list = box.querySelector('ol');
  let song = null, songTimer = 0, at = -2;
  function lines() {
    clearTimeout(songTimer);
    if (!song || stopped()) return;
    const all = song.lines || [], pos = SurfSong.position(song, Date.now()) + 0.15, i = SurfSong.lineAt(all, pos);
    if (i !== at) {
      at = i; const keep = new Map([...list.children].map((n) => [+n.dataset.i, n]));
      const want = []; for (let j = Math.max(0, i - 1); j < all.length && want.length < 4; j++) if (all[j].text) want.push(j);
      for (const [j, n] of keep) if (!want.includes(j)) n.remove();
      for (const j of want) {
        let n = keep.get(j); if (!n) { n = document.createElement('li'); n.dataset.i = j; n.textContent = all[j].text; }
        n.className = j === i ? 'now' : ''; if (!n.isConnected) list.append(n);
      }
      [...list.children].sort((a, b) => a.dataset.i - b.dataset.i).forEach((n, k) => { if (list.children[k] !== n) list.insertBefore(n, list.children[k]); });
    }
    if (all[i + 1]) songTimer = setTimeout(lines, Math.min(30000, Math.max(40, (all[i + 1].t - pos) * 1000)));
  }
  function setSong(s) {
    if (s) {
      if (!song || song.key !== s.key || song.lyric !== s.lyric) { list.textContent = ''; at = -2; }
      box.querySelector('h1').textContent = s.title; box.querySelector('h2').textContent = s.artist;
      const im = box.querySelector('img'); if (s.art) { if (im.src !== s.art) im.src = s.art; } else im.removeAttribute('src');
      const c = s.colors && s.colors.surface; veil.style.setProperty('--veil', c ? `rgb(${c.join(' ')})` : '#05081a');
    }
    song = s; box.classList.toggle('on', !!s); veil.classList.toggle('on', !!s); apply({});
  }
  window.SurfWallSong = setSong;

  function apply(s) {
    cur = { ...cur, ...s };
    const isPhoto = cur.style === 'photo' || cur.style === 'gallery';
    w.pause(stopped());
    w.set({ style: cur.style, speed: cur.speed, accent: cur.accent, still: still() });
    photo.classList.toggle('on', isPhoto);
    canvas.classList.toggle('off', isPhoto);
    const htmlClock = cur.clock && !song;
    clock.classList.toggle('on', htmlClock);
    clearTimeout(clockTimer);
    if (htmlClock && !stopped()) tickClock();
    applyViz(); lines();
  }
  apply({});
  document.addEventListener('visibilitychange', () => apply({}));
  motion.addEventListener('change', () => apply({}));

  // infinite desktop: the scene slides with the windows (your picture repeats, so it never runs out)
  function pan(m) {
    const x = (m && m.x) | 0, y = (m && m.y) | 0;
    w.set({ panX: x, panY: y });
    photo.style.backgroundRepeat = x || y ? 'repeat' : '';
    photo.style.backgroundPosition = x || y ? `calc(50% + ${x}px) calc(50% + ${y}px)` : '';
  }
  window.SurfWallPan = pan;

  if (window.wall) {
    window.wall.onSettings((s) => apply(s));
    window.wall.onPause((p) => { paused = !!p; apply({}); });
    if (window.wall.onSong) window.wall.onSong(setSong);
    if (window.wall.onPan) window.wall.onPan(pan);
    let url;
    window.wall.onImage((data) => {
      if (url) URL.revokeObjectURL(url);
      url = data && URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
      photo.style.backgroundImage = url ? 'url("' + url + '")' : '';
    });
  } else if (q.get('photo')) photo.style.backgroundImage = `url("${q.get('photo')}")`;
})();
