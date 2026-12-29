// One thing at a time, the most urgent first: charger, timer, music. Who uses the microphone or the camera goes beside it.
(function () {
  'use strict';
  const C = window.SurfCore, api = window.surf, box = document.getElementById('isle');
  let S = {}, L = null, M = null, SONG = null, SENSE = { using: [] }, T = null, power = null, on = false, markup = '', tick = 0, bye = 0;
  const I = (n) => window.ICON(n);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const left = () => { const s = Math.max(0, Math.ceil((T.end - Date.now()) / 1000)), h = Math.floor(s / 3600), p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
  function draw() {
    clearTimeout(tick);
    if (T && T.end <= Date.now()) T = null;
    const who = C.pickPlayer(L, M, S.liquid), t = who === 'liquid' && L ? L.track : null, m = who === 'system' ? M : null, playing = t ? L.playing : !!(m && m.playing);
    const use = S.inUse === false ? [] : ['mic', 'cam'].filter((k) => SENSE.using.some((u) => u.k === k)), uses = use.length ? `<div class="use" title="${esc([...new Set(SENSE.using.map((u) => u.app))].join(', '))}">${use.map(I).join('')}</div>` : '';
    let h = '', kind = '';
    if (power) h = `${I('battery')}<div class="tx"><b>${esc(power)}</b></div>`;
    else if (T) { h = `${I('timer')}<div class="tx"><b class="num">${left()}</b></div><div class="tx"><span>${esc(T.label)}</span></div>`; tick = setTimeout(draw, 1000 - (Date.now() % 1000) + 5); }
    else if (playing) {
      const art = t ? t.c : SONG && SONG.title === m.title ? SONG.art : ''; kind = 'song';
      h = `${art ? `<img alt="" src="${esc(art)}">` : `<div class="pic">${I('music')}</div>`}<div class="tx"><b>${esc(t ? t.t : m.title)}</b><span>${esc(t ? t.a : m.artist || '')}</span></div><div class="ctl"><button data-c="prev" aria-label="Anterior">${I('prev')}</button><button data-c="toggle" aria-label="Pausar">${I('pause')}</button><button data-c="next" aria-label="Siguiente">${I('next')}</button></div>`;
    } else if (uses) h = `<div class="tx"><b>${esc(SENSE.using[0].app)}</b></div>`;
    const now = !!h; if (h) h += uses;
    const tell = () => { const w = box.offsetWidth, x = (innerWidth - w) / 2; api.island.pill({ l: x, r: x + w, t: 0, b: 8 + box.offsetHeight }); };
    if (now) { if (h !== markup) { markup = h; box.innerHTML = h; } box.classList.toggle('song', kind === 'song'); tell(); }
    if (now === on) return;
    on = now; clearTimeout(bye);
    if (on) { requestAnimationFrame(() => box.classList.add('on')); } else { box.classList.remove('on'); bye = setTimeout(() => api.island.pill(null), 450); }
  }
  box.onclick = (e) => {
    const b = e.target.closest('[data-c]'); if (!b) { api.openPanel(T && !power ? 'timer' : 'media'); return; }
    (C.pickPlayer(L, M, S.liquid) === 'liquid' ? api.liquid.cmd(b.dataset.c) : api.sys.media(b.dataset.c)).catch(() => {});
  };
  api.island.onOver((v) => { box.classList.toggle('over', v); draw(); });
  const set = (s) => { S = s; document.body.classList.toggle('still', !!s.reduceMotion || s.perfMode === 'light'); draw(); };
  api.onSettings(set); api.onMedia((m) => { M = m; draw(); }); api.onLiquid((l) => { L = l; draw(); }); api.onSong((s) => { SONG = s; draw(); }); api.onSense((s) => { SENSE = s; draw(); });
  api.island.onTimer((t) => { T = t; draw(); });
  api.getState().then((r) => { M = r.media || M; set(r.settings); }).catch(() => {});
  api.songNow().then((r) => { SONG = r.song; SENSE = r.sense || SENSE; draw(); }).catch(() => {}); api.liquid.state().then((l) => { L = l; draw(); }).catch(() => {});
  if (navigator.getBattery) navigator.getBattery().then((b) => { let job = 0; b.addEventListener('chargingchange', () => { power = `${b.charging ? 'Cargando' : 'Con batería'} · ${Math.round(b.level * 100)} %`; draw(); clearTimeout(job); job = setTimeout(() => { power = null; draw(); }, 4000); }); }).catch(() => {});
})();
