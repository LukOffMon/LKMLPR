'use strict';
(async () => {
  let st = await ask('state');
  const clock = $('#clock');
  const tick = () => {
    const d = new Date(), hr = d.getHours();
    clock.firstElementChild.textContent = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }).replace(/\s*[ap]\.\s*m\./i, '');
    const date = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    const hi = hr < 6 || hr >= 19 ? 'Buenas noches' : hr < 12 ? 'Buenos días' : 'Buenas tardes';
    clock.lastElementChild.textContent = `${hi}${st.cfg.name ? ', ' + st.cfg.name : ''} · ${date}`;
  };
  function cards() {
    const box = $('#cards'); box.replaceChildren();
    const s = st.surf.connected && st.surf.state;
    const card = (title, lines) => box.append(h('div', { cls: 'card' }, h('h2', {}, title), lines.map((x) => h('p', {}, x))));
    if (M.focusOn(st.cfg, Date.now())) card('Enfoque activado', [`Termina a las ${new Date(st.cfg.focusUntil).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}`]);
    const m = musicCard(st); if (m) box.append(h('div', { cls: 'card' }, h('h2', {}, 'Suena ahora'), m));
    if (s && Array.isArray(s.events) && s.events.length) card('Hoy en tu agenda', s.events.slice(0, 4).map(String));
    if (s && Array.isArray(s.todos) && s.todos.length) card('Tus tareas', s.todos.slice(0, 4).map(String));
  }
  async function sites() {
    const list = (await browser.topSites.get({ includeFavicon: true, limit: 8, onePerDomain: true }).catch(() => [])).filter((x) => M.isWeb(x.url));
    $('#sites').replaceChildren(...list.map((x) => { const t = x.title || M.hostOf(x.url); return h('a', { href: x.url, title: t }, favicon(x.favicon, t), h('span', {}, t)); }));
  }
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); const text = $('#q').value.trim(); if (!text) return;
    const url = M.asUrl(text); if (url) location.href = url; else browser.search.query({ text, disposition: 'CURRENT_TAB' });
  };
  $('#gear').onclick = () => browser.runtime.openOptionsPage();

  // ---- the sea: tide height follows the hour, colour follows your accent. Still when motion is reduced or the tab is hidden.
  const cv = $('#sea'), g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const rgb = (x) => { const n = parseInt(x.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  let raf = 0, last = 0;
  function paint(ms) {
    const W = cv.width = Math.round(innerWidth * .6), H = cv.height = Math.round(innerHeight * .6), t = ms / 1000, a = rgb(st.cfg.accent);
    const mix = (b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',');
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#060c1f'); sky.addColorStop(.75, `rgb(${mix([9, 20, 48], .72)})`); sky.addColorStop(1, `rgb(${mix([9, 20, 48], .4)})`);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const now = new Date(), tide = Math.sin((now.getHours() + now.getMinutes() / 60) / 12.4 * Math.PI * 2) * .05;
    for (let i = 0; i < 6; i++) {
      const base = H * (.66 - tide + i * .062), amp = H * (.022 + i * .006);
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + 6; x += 6) g.lineTo(x, base + Math.sin(x / W * (5 + i) + t * (.22 + i * .05) + i * 1.9) * amp + Math.sin(x / W * (13 - i) - t * .31 + i) * amp * .35);
      g.lineTo(W, H); g.fillStyle = `rgba(${mix([255, 255, 255], .1 + i * .05)},${.1 + i * .035})`; g.fill();
    }
  }
  function loop(ms) { raf = 0; if (document.hidden || still.matches || !st.cfg.scene) return; raf = requestAnimationFrame(loop); if (ms - last < 33) return; last = ms; paint(ms); }
  const start = () => { paint(performance.now()); if (!raf) raf = requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', start); addEventListener('resize', start); still.addEventListener('change', start);

  const refresh = async () => { st = await ask('state'); paintAccent(st.cfg); tick(); cards(); start(); };
  paintAccent(st.cfg); tick(); cards(); start(); sites(); setInterval(tick, 5000);
  onTell(['cfg', 'surf'], refresh);
})();
