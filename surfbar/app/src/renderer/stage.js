/* Full-screen views, one at a time in one window: launcher, overview, rest and welcome. */
(() => {
  'use strict';
  const api = window.shellApi, call = api.call, I = window.ICON, O = window.SurfOS, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), hex = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
  window.addEventListener('unhandledrejection', (e) => api.error('vista: ' + (e.reason && e.reason.message)));
  const main = $('#main'), back = $('#back'); let mode = '', S = null, cur = -1, timers = [], M = null, L = null, moves = 0, born = 0;
  const close = () => call('x:close'), later = (fn, ms) => timers.push(setInterval(() => { if (!document.hidden) fn(); }, ms)), icons = new Map();
  async function icon(key, box, name) { const k = JSON.stringify(key); let s = icons.get(k); if (s === undefined) { s = await call('apps:icon', key).catch(() => null); icons.set(k, s); } if (s) { const i = new Image(); i.src = s; i.alt = ''; box.replaceChildren(i); } else if (name) box.replaceChildren(el('div', 'ph', esc(name[0] || '?'))); }
  const pick = (n) => { const l = $$('.ap, .wn', main); if (!l.length) { cur = -1; return; } cur = Math.max(0, Math.min(l.length - 1, n)); l.forEach((x, i) => x.classList.toggle('cur', i === cur)); l[cur].scrollIntoView({ block: 'nearest' }); };
  // up and down go to the closest one in the next row
  function step(k) { const l = $$('.ap, .wn', main); if (!l.length) return; if (cur < 0) return pick(0); if (k === 'ArrowRight') return pick(cur + 1); if (k === 'ArrowLeft') return pick(cur - 1); const a = l[cur].getBoundingClientRect(), d = k === 'ArrowDown' ? 1 : -1, c = l.map((x, i) => [i, x.getBoundingClientRect()]).filter(([, r]) => (r.top - a.top) * d > 20).sort((x, y) => Math.abs(x[1].top - a.top) - Math.abs(y[1].top - a.top) || Math.abs(x[1].left - a.left) - Math.abs(y[1].left - a.left)); if (c.length) pick(c[0][0]); }
  const searchBox = (ph, draw) => { const q = el('input', 'q'); q.placeholder = ph; q.setAttribute('aria-label', ph); q.oninput = () => draw(q.value); main.append(q); setTimeout(() => q.focus(), 0); return q; };

  async function launcher() {
    const q = searchBox('Busca una app', () => draw()), chips = el('div', 'chips'), box = el('div', 'apps'); main.append(chips, box); box.append(el('div', 'none', '<b>Buscando tus apps…</b>'));
    const [apps, use] = await Promise.all([call('x:apps').catch(() => []), call('usage:get').catch(() => ({}))]); if (mode !== 'launcher') return;
    const cat = new Map(apps.map((a) => [a, O.category(a.name)])), have = O.CATS.filter((c) => [...cat.values()].includes(c)); let sel = 'Todas';
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); const a = e.target._a; icon({ target: a.target, appId: a.appId, lnk: a.lnk }, $('.im', e.target), a.name); } }), { root: box, rootMargin: '200px' });
    const tile = (a) => { const b = el('button', 'ap', `<div class="im"><div class="ph">${esc((a.name.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase())}</div></div><span>${esc(a.name)}</span>`); b._a = a; b.onclick = () => { close(); call('usage:bump', a.name).catch(() => {}); call('apps:launch', a).catch(() => {}); }; io.observe(b); return b; };
    const sect = (t, l) => { if (!l.length) return; if (t) box.append(el('h2', '', esc(t))); const g = el('div', 'ag'); l.forEach((a) => g.append(tile(a))); box.append(g); };
    function draw() {
      chips.replaceChildren(...['Todas', ...have].map((c) => { const b = el('button', c === sel ? 'sel' : '', esc(c)); b.onclick = () => { sel = c; q.value = ''; draw(); q.focus(); }; return b; })); box.replaceChildren(); box.scrollTop = 0; cur = -1; const n = norm(q.value).trim();
      if (n) { const l = apps.filter((a) => norm(a.name).includes(n)).sort((a, b) => norm(b.name).startsWith(n) - norm(a.name).startsWith(n) || (use[b.name] || 0) - (use[a.name] || 0)); if (l.length) { sect('', l); pick(0); } else box.append(el('div', 'none', `<b>Ninguna app se llama «${esc(q.value)}»</b>`)); return; }
      if (sel !== 'Todas') return sect('', apps.filter((a) => cat.get(a) === sel));
      sect('Las que más usas', apps.filter((a) => use[a.name]).sort((a, b) => use[b.name] - use[a.name]).slice(0, 8)); sect('Todas', apps);
    }
    draw();
  }

  async function overview() {
    const q = searchBox('Busca una ventana', () => draw()), box = el('div', 'ov'), tools = el('div', 'tools'); main.append(box, tools);
    [['Cuadrícula', 'icons', () => call('x:do', 'arrange', 'grid')], ['Principal y pila', 'dual', () => call('x:do', 'arrange', 'main')], ['Mostrar el escritorio', 'desktop', () => call('sys:command', 'showDesktop')]].forEach(([t, ic, fn]) => { const b = el('button', '', `${I(ic)}${t}`); b.onclick = () => { close(); fn().catch(() => {}); }; tools.append(b); });
    let wins = await call('x:overview'); if (mode !== 'overview') return;
    function draw() {
      const n = norm(q.value).trim(), l = wins.filter((w) => !n || norm(w.title + ' ' + w.path.split('\\').pop()).includes(n)); box.replaceChildren(); cur = -1; if (!l.length) { box.append(el('div', 'none', `<b>${n ? 'Ninguna ventana coincide' : 'No hay ventanas abiertas'}</b>`)); return; }
      // the biggest height at which every window fits
      const W = box.clientWidth - 80, H = box.clientHeight - 60; let h = 40; const wd = (w, k) => Math.max(120, Math.min(k * 1.9, k * Math.max(.6, (w.w || 16) / (w.h || 9)))); for (let k = Math.min(H - 34, 420); k > 40; k -= 8) { let x = 0, rows = 1; for (const w of l) { const v = wd(w, k) + 22; if (x + v > W + 22) { rows++; x = 0; } x += v; } if (rows * (k + 34 + 22) <= H + 22) { h = k; break; } }
      l.forEach((w) => { const e = el('div', 'wn', `<button class="sh" aria-label="${esc(w.title)}">${w.shot ? `<img src="${w.shot}" alt="">` : '<span class="bi"></span>'}</button><div class="tt"><i></i><span>${esc(w.title)}</span></div><button class="cl" aria-label="Cerrar ${esc(w.title)}">${I('x')}</button>`); e._hwnd = w.hwnd; e.style.setProperty('--w', Math.round(wd(w, h)) + 'px'); e.style.setProperty('--h', h + 'px'); icon({ target: w.path }, $('.tt i', e)); if (!w.shot) icon({ target: w.path }, $('.bi', e)).then(() => { const i = $('.bi img', e); if (i) i.className = 'big'; }); $('.sh', e).onclick = () => { close(); call('apps:focus', w.hwnd, false).catch(() => {}); }; $('.cl', e).onclick = () => { call('apps:close', w.hwnd).catch(() => {}); wins = wins.filter((x) => x !== w); draw(); q.focus(); }; e.onauxclick = (ev) => { if (ev.button === 1) $('.cl', e).click(); }; box.append(e); }); if (n) pick(0);
    }
    draw(); later(async () => { const f = await call('x:overview').catch(() => null); if (!f || mode !== 'overview') return; const same = f.length === wins.length && f.every((w, i) => w.hwnd === wins[i].hwnd); if (same) { const by = new Map(f.map((w) => [w.hwnd, w.shot])); $$('.wn', box).forEach((e) => { const s = by.get(e._hwnd), i = $('.sh > img', e); if (s && i && i.src !== s) i.src = s; }); } else { wins = f; draw(); } }, 1500);
  }

  function rest(o) {
    const p = el('div', 'rs'); p.style.setProperty('--pic', o.picture ? `url("${o.picture}")` : `radial-gradient(90% 120% at 80% 0, rgba(var(--a), .55), transparent 60%), linear-gradient(160deg, #0b1020, #05070c)`); const t = el('div', 'rt', '<div class="h"></div><div class="d"></div><div class="m"></div>'); main.append(p, t); let wx = '';
    let shown;
    const draw = () => { const key = [Math.floor(Date.now() / 60000), wx, S.clock24, S.os.restMusic, L?.track?.t, L?.track?.a, L?.playing, M?.title, M?.artist, M?.playing].join('|'); if (shown === key) return; shown = key; const d = new Date(); $('.h', t).textContent = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: !S.clock24 }).replace(/\s?[ap]\.?\s?m\.?$/i, ''); const s = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }); $('.d', t).textContent = s[0].toUpperCase() + s.slice(1) + wx; const m = L && L.playing && L.track ? `${L.track.t} · ${L.track.a || ''}` : M && M.playing ? `${M.title}${M.artist ? ' · ' + M.artist : ''}` : ''; $('.m', t).innerHTML = m && S.os.restMusic ? `${I('music')}${esc(m)}` : ''; }; draw(); later(draw, 1000);
    later(() => { t.style.transform = `translate(${Math.round(Math.random() * 60)}px, ${-Math.round(Math.random() * 60)}px)`; }, 60000); // nothing stays in the same pixels
    call('net:weather').then((w) => { const c = w && (w.current || w); const v = c && (c.temp ?? c.temperature); if (v != null) { wx = `  ·  ${Math.round(v)}°`; draw(); } }).catch(() => {});
  }
  function boot() {
    main.append(el('div', 'boot', `<svg class="wv" viewBox="0 0 340 110"><path d="M8 72C46 72 52 26 96 26s50 58 96 58 48-46 84-46 34 22 56 22"/><path d="M8 94c38 0 50-26 92-26s54 30 98 30 52-24 82-24 34 10 52 10"/></svg><h1>${esc(new Date().getHours() < 12 ? 'Buenos días' : new Date().getHours() < 19 ? 'Buenas tardes' : 'Buenas noches')}</h1>`));
    if (S.os.chime) chime(); setTimeout(() => mode === 'boot' && close(), 2300);
  }
  // three soft notes, made here: no sound file
  function chime() { try { const a = new AudioContext(), t = a.currentTime + .1; [[392, 0], [493.880, .16], [587.330, .34]].forEach(([f, d]) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.09, t + d + .04); g.gain.exponentialRampToValueAtTime(.0008, t + d + 1.5); o.connect(g).connect(a.destination); o.start(t + d); o.stop(t + d + 1.6); }); setTimeout(() => a.close(), 2600); } catch { /* no audio device */ } }

  api.on('x:stage', (o) => {
    timers.forEach(clearInterval); timers = []; mode = o.mode; if (!mode) { document.body.classList.remove('on'); setTimeout(() => { if (!mode) main.replaceChildren(); }, 180); return; }
    S = o.settings; const r = document.documentElement.style, dark = ['rest', 'boot'].includes(mode) || (S.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : S.theme !== 'light');
    r.setProperty('--accent', S.accent); r.setProperty('--a', hex(S.accent)); r.setProperty('--r', 6 + Math.round(18 * S.radius / 100) + 'px'); r.setProperty('--ts', (S.textScale || 100) / 100); if (dark && S.wallColors && S.wallPalette) { r.setProperty('--surface', S.wallPalette.surface.join(',')); r.setProperty('--panel', S.wallPalette.panel.join(',')); } else { r.removeProperty('--surface'); r.removeProperty('--panel'); } document.body.className = `${mode} ${dark ? '' : 'light'}${S.highContrast ? ' contrast' : ''}${S.reduceMotion ? ' still' : ''}`;
    const g = o.glass && o.glass.url; back.className = g ? 'g' : ''; r.setProperty('--wall', g ? `url("${g}")` : 'none'); main.replaceChildren(); cur = -1; moves = 0; born = Date.now(); ({ launcher, overview, rest, boot })[mode](o); void document.body.offsetWidth; document.body.classList.add('on');
  });
  api.on('media', (m) => { M = m; }); api.on('liquid', (l) => { L = l; });
  addEventListener('keydown', (e) => { if (mode === 'rest') return close(); if (e.key === 'Escape') { const q = $('.q'); if (q && q.value) { q.value = ''; q.oninput(); } else close(); } else if (/^Arrow/.test(e.key) && !(/Left|Right/.test(e.key) && $('.q') && $('.q').value && cur < 0)) { step(e.key); e.preventDefault(); } else if (e.key === 'Enter') { if (e.target.closest('button')) return; const x = $$('.ap, .wn', main)[Math.max(0, cur)]; if (x) (x.matches('.wn') ? $('.sh', x) : x).click(); } else if (e.key === 'Delete' && mode === 'overview' && cur >= 0 && !$('.q').value) $('.cl', $$('.wn', main)[cur]).click(); });
  // a nudge of the table is not a person coming back: it takes a few moves
  addEventListener('mousemove', (e) => { if (mode === 'rest' && Date.now() - born > 700 && (Math.abs(e.movementX) + Math.abs(e.movementY)) > 2 && ++moves > 4) close(); });
  addEventListener('mousedown', (e) => { if (mode === 'rest' || (mode && mode !== 'boot' && !e.target.closest('button, input, .wn, .chips'))) close(); });
  window.__stage = { mode: () => mode };
})();
