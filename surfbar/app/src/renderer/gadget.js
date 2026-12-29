/* SurfBar desktop gadget: one window, one gadget. type and id come from the URL. */
(() => {
  'use strict';
  const C = window.SurfCore;
  const I = window.ICON;
  const params = new URLSearchParams(location.search);
  const ID = params.get('id') || 'demo';
  const TYPE = C.GADGETS[params.get('type')] ? params.get('type') : 'clock';
  const api = window.surf || demoApi();

  window.addEventListener('error', (e) => api.reportError && api.reportError(`gadget ${TYPE}: ${e.message} @${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => api.reportError && api.reportError(`gadget ${TYPE}: ${e.reason && (e.reason.message || e.reason)}`));

  // ------------------------------------------------------------------ utils
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`; };
  const hash = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return Math.abs(x); };
  const fmtBytes = (b) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = b || 0; while (b >= 1000 && i < 4) { b /= 1000; i++; } return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`; };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const WD1 = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const longDate = (d) => cap(new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(d));
  const hm = (d, s24, secs) => {
    let h = d.getHours(); const ap = h < 12 ? 'a. m.' : 'p. m.';
    if (!s24) h = h % 12 || 12;
    return { t: `${s24 ? pad(h) : h}:${pad(d.getMinutes())}${secs ? ':' + pad(d.getSeconds()) : ''}`, ap: s24 ? '' : ap };
  };
  const ring = (pct, label, txt) => {
    const r = 24, c = 2 * Math.PI * r, off = c * (1 - clamp(pct, 0, 1));
    return `<div class="ring"><svg viewBox="0 0 58 58"><circle class="bg" cx="29" cy="29" r="${r}" fill="none" stroke-width="5"/><circle class="fg" cx="29" cy="29" r="${r}" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 29 29)"/><text x="29" y="33" text-anchor="middle">${esc(txt)}</text></svg><span>${esc(label)}</span></div>`;
  };
  const spark = (arr, arr2, max) => {
    const a = (arr || []).slice(-60); if (a.length < 2) return '<svg class="spark"></svg>';
    const m = max || Math.max(1, ...a, ...((arr2 || []).slice(-60)));
    const pts = (xs) => xs.map((v, i) => `${(i / (xs.length - 1)) * 100},${40 - (v / m) * 38}`).join(' L');
    const b = arr2 && arr2.length > 1 ? `<path class="b" d="M${pts(arr2.slice(-60))}"/>` : '';
    return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none"><path class="a" d="M0,40 L${pts(a)} L100,40 Z"/><path class="l" d="M${pts(a)}"/>${b}</svg>`;
  };

  // ------------------------------------------------------------------ state
  let L = null; // Liquid player state
  let SONG = null; // cover and colors of what plays
  let S = null, D = {}, T = null, M = null, G = { id: ID, type: TYPE, size: 'm', opts: {} };
  const root = $('#g');
  root.classList.add('g-' + TYPE);
  root.setAttribute('aria-label', C.GADGETS[TYPE].label);
  document.title = `SurfBar · ${C.GADGETS[TYPE].label}`;
  const saveOpts = (patch) => { G.opts = { ...G.opts, ...patch }; return api.gadget.set(ID, patch); };

  function applySettings(next) {
    S = next;
    const st = document.documentElement.style;
    st.setProperty('--accent', S.accent); st.setProperty('--accent-rgb', hexRgb(S.accent));
    st.setProperty('--k', String(C.GADGET_SCALE[G.size] || 1));
    st.setProperty('--ts', String((S.textScale || 100) / 100));
    const dark = S.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : S.theme !== 'light';
    document.body.classList.toggle('theme-light', !dark);
    // colors from the wallpaper: the card takes the dark tint of its main hue
    const pal = dark && S.wallColors && S.wallPalette;
    for (const k of ['surface', 'panel']) if (pal) st.setProperty('--' + k, pal[k].join(', ')); else st.removeProperty('--' + k);
    document.body.classList.toggle('contrast', !!S.highContrast);
    document.body.classList.toggle('reduce-motion', !!S.reduceMotion);
    document.body.classList.toggle('locked', !!S.gadgetLock);
  }

  // ------------------------------------------------------------------ gadgets
  // Each returns { html?, mount(root), update(), every?, tick?, data?, media?, menu?(): items, onMenu?(id) }
  const GD = {};

  GD.clock = () => {
    let hands;
    return {
      every: 1000,
      mount(r) {
        const ticks = Array.from({ length: 60 }, (_, i) => { const a = i * 6 * Math.PI / 180, h = i % 5 === 0, r1 = h ? 38 : 41; return `<line class="tick${h ? ' h' : ''}" x1="${50 + Math.sin(a) * r1}" y1="${50 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 44}" y2="${50 - Math.cos(a) * 44}"/>`; }).join('');
        r.innerHTML = `<svg class="clockface" viewBox="0 0 100 100" role="img" aria-label="Reloj">${ticks}<line class="hand hh" x1="50" y1="50" x2="50" y2="28" stroke-width="3.6"/><line class="hand mm" x1="50" y1="50" x2="50" y2="16" stroke-width="2.4"/><line class="hand sec ss" x1="50" y1="58" x2="50" y2="12"/><circle cx="50" cy="50" r="2.6" fill="var(--accent)"/></svg><div class="center muted dt"></div>`;
        hands = { h: $('.hh', r), m: $('.mm', r), s: $('.ss', r), dt: $('.dt', r) };
      },
      update() {
        const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
        hands.h.setAttribute('transform', `rotate(${h * 30} 50 50)`); hands.m.setAttribute('transform', `rotate(${m * 6} 50 50)`); hands.s.setAttribute('transform', `rotate(${s * 6} 50 50)`);
        hands.s.style.display = S.showSeconds === false ? 'none' : '';
        hands.dt.textContent = longDate(d);
      },
    };
  };

  GD.bigclock = () => ({
    every: 1000,
    mount(r) { r.innerHTML = `<div class="grow center"><div><div class="huge tab"><span class="t"></span><small class="ap muted" style="font-size:.3em;margin-left:6px"></small></div><div class="muted dt" style="margin-top:6px"></div></div></div>`; },
    update() { const d = new Date(), x = hm(d, S.clock24, S.showSeconds); $('.t').textContent = x.t; $('.ap').textContent = x.ap; $('.dt').textContent = `${longDate(d)} · semana ${C.isoWeek(d)}`; },
  });

  GD.calendar = () => {
    let off = 0;
    return {
      every: 60000, data: ['events'],
      mount(r) { r.innerHTML = `<div class="hd">${I('calendar')}<span class="m"></span><span class="sp"></span><button class="ibtn pv" title="Mes anterior">${I('chevronL')}</button><button class="ibtn nx" title="Mes siguiente">${I('chevron')}</button></div><div class="cal"></div><div class="muted nxt" style="font-size:.88em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis"></div>`; $('.pv', r).onclick = () => { off--; this.update(); }; $('.nx', r).onclick = () => { off++; this.update(); }; $('.m', r).ondblclick = () => { off = 0; this.update(); }; },
      update() {
        const now = new Date(), base = new Date(now.getFullYear(), now.getMonth() + off, 1);
        $('.m').textContent = `${MONTHS[base.getMonth()]} ${base.getFullYear()}`;
        const ev = new Set((D.events || []).map((e) => e.date));
        const start = new Date(base); start.setDate(1 - ((base.getDay() + 6) % 7));
        let h = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((w) => `<div class="wd">${w}</div>`).join('');
        for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const k = ymd(d); h += `<div class="d${d.getMonth() !== base.getMonth() ? ' o' : ''}${k === ymd(now) ? ' t' : ''}${ev.has(k) ? ' e' : ''}" title="${ev.has(k) ? esc((D.events || []).filter((e) => e.date === k).map((e) => (e.time ? e.time + ' ' : '') + e.title).join('\n')) : ''}">${d.getDate()}</div>`; }
        $('.cal').innerHTML = h;
        const next = (D.events || []).filter((e) => `${e.date}T${e.time || '23:59'}` >= `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0];
        $('.nxt').textContent = next ? `Próximo: ${next.title} · ${next.date === ymd(now) ? 'hoy' : next.date.slice(8) + '/' + next.date.slice(5, 7)}${next.time ? ' ' + next.time : ''}` : 'Sin eventos próximos · «evento mañana 5pm …» en la búsqueda';
      },
    };
  };

  GD.weather = () => {
    let WX = null, err = '';
    const load = async () => { try { WX = await api.net.weather(); err = ''; } catch (e) { err = 'Sin conexión'; } };
    return {
      every: 15 * 60000,
      async mount(r) { r.innerHTML = `<div class="hd">${I('partly')}<span class="c"></span><span class="sp"></span><span class="hl tab"></span></div><div class="wx-now"><span class="wi"></span><div><div class="big tab tp">—</div><div class="muted lb" style="white-space:pre-line"></div></div></div><div class="hours"></div><div class="days"></div>`; await load(); },
      async update(fromTimer) {
        if (fromTimer) await load();
        if (!WX) { $('.c').textContent = S.city.name; $('.lb').textContent = err || 'Cargando…'; return; }
        const night = !WX.isDay && (WX.icon === 'sun' || WX.icon === 'partly');
        $('.c').textContent = WX.city; $('.hl').textContent = `${WX.hi}° / ${WX.lo}°`;
        $('.wi').innerHTML = I(night ? 'moon' : WX.icon); $('.tp').textContent = `${WX.temp}°`; $('.lb').textContent = `${WX.label}\nSe siente ${WX.feels}°`;
        $('.hours').innerHTML = (WX.hourly || []).slice(1, 7).map((h) => `<div><span class="muted">${new Date(h.t).getHours()}h</span>${I(h.icon)}<b class="tab">${h.temp}°</b></div>`).join('');
        $('.days').innerHTML = (WX.daily || []).slice(1, 6).map((d) => `<div title="${esc(d.label)}${d.pop ? ' · lluvia ' + d.pop + '%' : ''}"><span class="muted">${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][new Date(d.t + 'T12:00').getDay()]}</span>${I(d.icon)}<span class="tab">${d.hi}°<span class="muted"> ${d.lo}°</span></span></div>`).join('');
      },
      menu: () => [{ id: 'open', label: 'Ver el pronóstico completo' }, { id: 'reload', label: 'Actualizar ahora' }],
      async onMenu(id) { if (id === 'open') api.openPanel('weather'); if (id === 'reload') { await load(); this.update(); } },
    };
  };

  function display(node, value, html = false) {
    if (node._shown === value) return;
    node._shown = value; node[html ? 'innerHTML' : 'textContent'] = value;
  }
  GD.system = () => ({
    tick: true,
    mount(r) { r.innerHTML = `<div class="hd">${I('chip')}<span>Sistema</span><span class="sp"></span><span class="up tab"></span></div><div class="rings"></div><div class="sp2"></div>`; root.ondblclick = () => api.openPanel('system'); },
    update() {
      if (!T) return;
      const disk = T.disk ? 1 - T.disk.free / T.disk.total : 0;
      display($('.rings'), ring(T.cpu / 100, 'CPU', `${T.cpu}%`) + ring(T.mem / 100, `RAM · ${fmtBytes(T.memTotal * T.mem / 100)}`, `${T.mem}%`) + ring(disk, T.disk ? `${fmtBytes(T.disk.free)} libres` : 'Disco', `${Math.round(disk * 100)}%`), true);
      display($('.sp2'), spark(T.history && T.history.cpu, T.history && T.history.mem, 100), true);
      display($('.up'), T.uptime ? `encendida ${Math.floor(T.uptime / 3600)} h` : '');
    },
  });

  GD.network = () => ({
    tick: true,
    mount(r) { r.innerHTML = `<div class="hd">${I('netdown')}<span>Red</span></div><div class="kv"><span>${I('netdown')}</span><b class="rx tab grow"></b><span>${I('netup')}</span><b class="tx tab grow"></b></div><div class="sp2 grow"></div>`; },
    update() { if (!T) return; display($('.rx'), fmtBytes(T.rx) + '/s'); display($('.tx'), fmtBytes(T.tx) + '/s'); display($('.sp2'), spark(T.history && T.history.rx, T.history && T.history.tx), true); },
  });

  // 2.0 · Ola: a small wave with a face. It looks at the mouse, dances while music plays, sweats when the PC works
  // hard and sleeps at night. A click makes it jump.
  GD.buddy = () => {
    let cv, g, raf = 0, last = 0, look = [0, 0], want = [0, 0], jump = 0, mood = '', drawn = false;
    const MOODS = { happy: 'La Ola está contenta', dance: 'La Ola baila con tu música', hot: 'La Ola suda: tu PC trabaja mucho', sleep: 'La Ola duerme' };
    const feel = () => { const h = new Date().getHours(); const music = (M && M.playing) || (L && L.playing); return T && T.cpu >= 85 ? 'hot' : music ? 'dance' : h >= 23 || h < 6 ? 'sleep' : 'happy'; };
    const paint = (now) => {
      const k = window.devicePixelRatio || 1, r = cv.getBoundingClientRect(), W = Math.round(r.width * k), H = Math.round(r.height * k); if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const t = now / 1000, s = Math.min(W, H) / 200, beat = mood === 'dance' ? Math.abs(Math.sin(t * 5.6)) : 0, up = Math.max(0, 1 - (now - jump) / 600), hop = jump ? Math.sin(up * Math.PI) * 26 : 0;
      look = look.map((v, i) => v + (want[i] - v) * 0.15);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
      g.translate(W / 2, H / 2 + (18 - hop - beat * 7) * s); g.scale(s, s); g.rotate(mood === 'dance' ? Math.sin(t * 2.8) * 0.12 : Math.sin(t * 0.8) * 0.025);
      const sq = 1 + beat * 0.05 + (mood === 'sleep' ? Math.sin(t * 1.4) * 0.025 : 0); g.scale(1 / sq, sq);
      const [cr, cg, cb] = hexRgb(S.accent).split(',').map(Number), tint = (n) => `rgb(${[cr, cg, cb].map((v) => Math.round(v + (n > 0 ? 255 - v : v) * n)).join(',')})`;
      // body: a drop that curls into a crest on top
      const body = g.createLinearGradient(0, -80, 0, 62); body.addColorStop(0, tint(0.45)); body.addColorStop(1, tint(-0.12));
      const c = Math.sin(t * 1.7) * 3;
      g.beginPath(); g.moveTo(-64, 58); g.bezierCurveTo(-78, 0, -52, -62, 6, -74 + c); g.bezierCurveTo(40, -80 + c, 62, -62, 58, -42 + c); g.bezierCurveTo(48, -54, 34, -50, 36, -34); g.bezierCurveTo(60, -14, 74, 22, 64, 58);
      for (let i = 0; i <= 8; i++) g.lineTo(64 - i * 16, 58 + Math.sin(t * 3 + i * 1.4) * 4);
      g.closePath(); g.fillStyle = body; g.fill();
      g.beginPath(); g.ellipse(-30, -26, 9, 20, 0.6, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.28)'; g.fill();
      // face
      g.strokeStyle = g.fillStyle = '#0b1530'; g.lineWidth = 5; g.lineCap = 'round';
      const blink = mood !== 'sleep' && t % 4.3 < 0.13;
      for (const x of [-22, 22]) {
        if (mood === 'sleep') { g.beginPath(); g.arc(x, 0, 8, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
        else if (mood === 'dance') { g.beginPath(); g.arc(x, 6, 8, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); }
        else { g.beginPath(); g.ellipse(x + look[0] * 6, 2 + look[1] * 5, 7.5, blink ? 1 : 10, 0, 0, Math.PI * 2); g.fill(); if (!blink) { g.beginPath(); g.arc(x + look[0] * 6 + 2.5, -2 + look[1] * 5, 2.6, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.fillStyle = '#0b1530'; } }
      }
      g.beginPath(); if (mood === 'hot') g.ellipse(0, 26, 6, 5, 0, 0, Math.PI * 2); else if (mood === 'sleep') g.arc(0, 24, 4, 0, Math.PI * 2); else g.arc(0, 17, mood === 'dance' ? 12 : 9, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      if (mood === 'hot') { const d = (t * 0.7) % 1; g.beginPath(); g.ellipse(54, -18 + d * 34, 4, 7, 0, 0, Math.PI * 2); g.fillStyle = `rgba(255,255,255,${0.9 - d * 0.8})`; g.fill(); }
      if (mood === 'sleep') { g.font = '700 17px "Segoe UI", sans-serif'; for (let i = 0; i < 2; i++) { const d = (t * 0.35 + i * 0.5) % 1; g.fillStyle = `rgba(${cr},${cg},${cb},${1 - d})`; g.fillText('z', 58 + d * 16, -42 - d * 30); } }
      drawn = true;
    };
    const calm = () => S.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const loop = (now) => { raf = 0; if (document.hidden || (calm() && drawn)) return; if (!calm()) raf = requestAnimationFrame(loop); if (now - last < 15 && drawn) return; last = now; paint(now); };
    const run = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(loop); };
    return {
      tick: true, media: true,
      mount(r) {
        r.innerHTML = '<canvas class="buddy" role="img"></canvas>'; cv = $('canvas', r); g = cv.getContext('2d');
        r.addEventListener('mousemove', (e) => { const b = cv.getBoundingClientRect(); want = [clamp((e.clientX - b.left) / b.width * 2 - 1, -1, 1), clamp((e.clientY - b.top) / b.height * 2 - 1, -1, 1)]; });
        r.addEventListener('mouseleave', () => { want = [0, 0]; });
        r.addEventListener('click', () => { jump = performance.now(); });
        document.addEventListener('visibilitychange', run); mood = feel(); run();
      },
      update() { const m = feel(); if (m !== mood || !cv.getAttribute('aria-label')) { mood = m; drawn = false; cv.setAttribute('aria-label', MOODS[m]); cv.title = MOODS[m]; } if (!drawn || !calm()) run(); },
    };
  };

  // Audio bars that dance with whatever plays on the PC (Liquid, Spotify, YouTube…)
  GD.visualizer = () => {
    let cv, g, unsub = null, quietSince = 0;
    let W, H, k;
    const paint = (bands, clear) => {
      if (!W || !H) return;
      g.clearRect(0, 0, W, H);
      if (clear) { root.classList.add('quiet'); return; }
      SurfViz.draw(g, bands, { x: 0, y: 0, w: W, h: H }, { color: S.accent, style: G.opts.style || 'bars', scale: k, barWidth: (C.GADGET_SCALE[G.size] || 1) * 7, gap: 3 });
      // a hint when nothing has played for a while
      const loud = bands.some((v) => v > 0.03);
      if (loud) quietSince = 0; else if (!quietSince) quietSince = performance.now();
      root.classList.toggle('quiet', !!quietSince && performance.now() - quietSince > 2500);
    };
    const run = (on) => { on = on && S.perfMode !== "light" && !S.reduceMotion && !motion.matches; if (on && !unsub) unsub = SurfViz.subscribe(paint); if (!on && unsub) { unsub(); unsub = null; g.clearRect(0, 0, W, H); } };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    return {
      mount(r) {
        r.innerHTML = `<canvas class="viz" aria-hidden="true"></canvas><div class="viz-hint muted">Pon música para verlo bailar</div>`;
        cv = $('canvas', r); g = cv.getContext('2d');
        new ResizeObserver(([entry]) => { k = devicePixelRatio || 1; W = cv.width = Math.round(entry.contentRect.width * k); H = cv.height = Math.round(entry.contentRect.height * k); }).observe(cv);
        motion.addEventListener('change', () => run(!document.hidden));
        run(!document.hidden);
        document.addEventListener('visibilitychange', () => run(!document.hidden));
      },
      update() { run(!document.hidden); },
      menu: () => [...SurfViz.STYLES.map(([id, label]) => ({ id: 's:' + id, label, checked: (G.opts.style || 'bars') === id })), '-', { id: 'wall', label: 'Ponerlo también en el fondo del escritorio' }],
      onMenu(id) {
        if (id.startsWith('s:')) saveOpts({ style: id.slice(2) });
        if (id === 'wall') api.sys.command && api.sys.command('wallViz');
      },
    };
  };

  const PAPER = { amarillo: '#ffe27a', rosa: '#ffb3c8', verde: '#bdf0a8', azul: '#aedcff', lila: '#d8c4ff', blanco: '#f6f4ee' };
  GD.note = () => ({
    mount(r) {
      r.style.setProperty('--paper', PAPER[G.opts.color] || PAPER.amarillo);
      r.innerHTML = `<div class="hd">${I('pin')}<span>${esc(G.opts.title || 'Nota')}</span><span class="sp"></span><span class="tab when"></span></div><textarea placeholder="Escribe aquí…" aria-label="Nota" maxlength="5000"></textarea>`;
      const ta = $('textarea', r); ta.value = G.opts.text || '';
      const save = debounce(() => saveOpts({ text: ta.value, edited: Date.now() }), 400);
      ta.addEventListener('input', save);
      ta.addEventListener('keydown', (e) => { if (e.key === 'Escape') ta.blur(); });
    },
    update() { const t = G.opts.edited; $('.when').textContent = t ? new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : ''; },
    menu: () => [...Object.keys(PAPER).map((k) => ({ id: 'c:' + k, label: cap(k), checked: (G.opts.color || 'amarillo') === k })), '-', { id: 'copy', label: 'Copiar el texto' }, { id: 'clear', label: 'Borrar el texto' }],
    onMenu(id) {
      if (id.startsWith('c:')) { saveOpts({ color: id.slice(2) }); root.style.setProperty('--paper', PAPER[id.slice(2)]); }
      if (id === 'copy') api.copy($('textarea').value);
      if (id === 'clear') { $('textarea').value = ''; saveOpts({ text: '' }); }
    },
  });

  GD.todo = () => {
    const saveTodos = () => api.setData('todos', D.todos);
    return {
      data: ['todos'],
      mount(r) {
        r.innerHTML = `<div class="hd">${I('check')}<span>Tareas</span><span class="sp"></span><span class="n tab"></span></div><div class="list grow"></div><form class="add"><input placeholder="Nueva tarea y Enter" aria-label="Nueva tarea" maxlength="200"><button class="btn pri" title="Agregar">${I('plus')}</button></form>`;
        $('form', r).onsubmit = (e) => { e.preventDefault(); const i = $('input', r); const t = i.value.trim(); if (!t) return; (D.todos = D.todos || []).unshift({ id: crypto.randomUUID(), text: t, due: null, done: false, at: Date.now() }); i.value = ''; saveTodos(); this.update(); };
      },
      update() {
        const list = (D.todos || []).slice().sort((a, b) => a.done - b.done);
        const n = list.filter((x) => !x.done).length;
        $('.n').textContent = n ? `${n} pendiente${n === 1 ? '' : 's'}` : 'Todo listo';
        const box = $('.list');
        box.innerHTML = list.length ? list.slice(0, 40).map((t) => `<div class="row${t.done ? ' done' : ''}" data-id="${esc(t.id)}"><button class="chk${t.done ? ' on' : ''}" aria-label="${t.done ? 'Desmarcar' : 'Completar'}: ${esc(t.text)}">${t.done ? I('check') : ''}</button><span class="t" title="${esc(t.text)}">${esc(t.text)}</span>${t.due ? `<span class="muted tab" style="font-size:.8em">${t.due.slice(8)}/${t.due.slice(5, 7)}</span>` : ''}<button class="ibtn rm" title="Quitar" aria-label="Quitar tarea">${I('x')}</button></div>`).join('') : '<div class="empty">Sin pendientes. Escribe abajo para agregar.</div>';
        $$('.row', box).forEach((row) => {
          const t = D.todos.find((x) => x.id === row.dataset.id);
          $('.chk', row).onclick = () => { t.done = !t.done; saveTodos(); this.update(); };
          $('.rm', row).onclick = () => { D.todos = D.todos.filter((x) => x !== t); saveTodos(); this.update(); };
        });
      },
      menu: () => [{ id: 'cleardone', label: 'Quitar las terminadas' }],
      onMenu(id) { if (id === 'cleardone') { D.todos = (D.todos || []).filter((x) => !x.done); saveTodos(); this.update(); } },
    };
  };

  GD.pomodoro = () => {
    const LEN = { focus: 25 * 60, break: 5 * 60 };
    const st = () => ({ mode: G.opts.mode || 'focus', endAt: G.opts.endAt || 0, left: G.opts.left ?? LEN[G.opts.mode || 'focus'] });
    const remaining = () => { const s = st(); return s.endAt ? Math.max(0, Math.round((s.endAt - Date.now()) / 1000)) : s.left; };
    return {
      every: 500,
      mount(r) {
        r.innerHTML = `<div class="hd">${I('timer')}<span class="md"></span><span class="sp"></span><span class="ct tab"></span></div><div class="grow center"><div class="rg"></div></div><div style="display:flex;gap:6px;justify-content:center"><button class="btn pri go"></button><button class="btn rs" title="Reiniciar">${I('undo')}</button><button class="btn sk" title="Saltar">${I('next')}</button></div>`;
        $('.go', r).onclick = () => { const s = st(); if (s.endAt) saveOpts({ endAt: 0, left: remaining() }); else saveOpts({ endAt: Date.now() + s.left * 1000 }); this.update(); };
        $('.rs', r).onclick = () => { saveOpts({ endAt: 0, left: LEN[st().mode] }); this.update(); };
        $('.sk', r).onclick = () => { const m = st().mode === 'focus' ? 'break' : 'focus'; saveOpts({ mode: m, endAt: 0, left: LEN[m] }); this.update(); };
      },
      update() {
        const s = st(), left = remaining();
        if (s.endAt && left <= 0) {
          const done = s.mode;
          if (done === 'focus') { const k = ymd(new Date()); D.focus = D.focus && D.focus.date === k ? D.focus : { date: k, count: 0 }; D.focus.count++; api.setData('focus', D.focus); }
          api.notify('SurfBar · Pomodoro', done === 'focus' ? '¡Bien! Toma una pausa de 5 minutos.' : 'Pausa terminada: a enfocarse 25 minutos.');
          const m = done === 'focus' ? 'break' : 'focus';
          saveOpts({ mode: m, endAt: 0, left: LEN[m] });
          return this.update();
        }
        const total = LEN[s.mode], k = D.focus && D.focus.date === ymd(new Date()) ? D.focus.count : 0;
        $('.md').textContent = s.mode === 'focus' ? 'Enfoque' : 'Pausa';
        $('.ct').textContent = `${k} hoy`;
        $('.rg').innerHTML = ring(1 - left / total, s.endAt ? 'en marcha' : 'en pausa', `${Math.floor(left / 60)}:${pad(left % 60)}`).replace('<svg ', '<svg style="width:calc(110px*var(--k));height:calc(110px*var(--k))" ');
        $('.go').innerHTML = s.endAt ? `${I('pause')} Pausar` : `${I('play')} ${left === total ? 'Empezar' : 'Seguir'}`;
      },
    };
  };

  GD.countdown = () => ({
    every: 60000,
    mount(r) { this.r = r; this.draw(); },
    draw() {
      const r = this.r;
      if (!G.opts.date) {
        r.innerHTML = `<div class="hd">${I('hourglass')}<span>Cuenta regresiva</span></div><form class="add" style="flex-direction:column"><input class="ti" placeholder="¿Para qué? (Vacaciones)" maxlength="40" value="${esc(G.opts.title || '')}"><input class="da" type="date"><button class="btn pri">Guardar</button></form>`;
        $('form', r).onsubmit = (e) => { e.preventDefault(); const d = $('.da', r).value; if (!d) return; saveOpts({ title: $('.ti', r).value.trim() || 'Mi fecha', date: d }); this.draw(); this.update(); };
        return;
      }
      r.innerHTML = `<div class="hd">${I('hourglass')}<span class="ti"></span></div><div class="grow center"><div><div class="huge tab n"></div><div class="muted s"></div></div></div>`;
    },
    update() {
      if (!G.opts.date) return;
      const t = new Date(G.opts.date + 'T00:00:00'), now = new Date();
      const days = Math.round((t - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      $('.ti').textContent = G.opts.title || 'Mi fecha';
      $('.n').textContent = Math.abs(days);
      $('.s').textContent = days > 0 ? `${days === 1 ? 'día falta' : 'días faltan'} · ${t.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}` : days === 0 ? '¡Es hoy!' : `${days === -1 ? 'día' : 'días'} desde la fecha`;
    },
    menu: () => [{ id: 'edit', label: 'Cambiar la fecha' }],
    onMenu(id) { if (id === 'edit') { saveOpts({ date: '' }); this.draw(); } },
  });

  GD.worldclock = () => ({
    every: 1000,
    mount(r) { this.r = r; this.draw(); },
    cities() { return (G.opts.cities && G.opts.cities.length ? G.opts.cities : ['nueva york', 'londres', 'tokio']).filter((c) => C.CITIES[c]).slice(0, 4); },
    draw(edit) {
      const r = this.r;
      if (edit) {
        r.innerHTML = `<div class="hd">${I('globe')}<span>Ciudades</span></div><form class="add" style="flex-direction:column"><input class="cs" value="${esc(this.cities().join(', '))}" aria-label="Ciudades separadas por coma"><div class="muted" style="font-size:.8em">Separa con comas: madrid, bogotá, sídney…</div><button class="btn pri">Guardar</button></form>`;
        $('form', r).onsubmit = (e) => { e.preventDefault(); const cs = $('.cs', r).value.split(',').map((x) => C.norm(x)).map((x) => C.CITIES[x] ? x : (Object.keys(C.CITIES).find((k) => C.fuzzy(x, k) >= 0.8) || '')).filter(Boolean); saveOpts({ cities: [...new Set(cs)].slice(0, 4) }); this.draw(); this.update(); };
        return;
      }
      r.innerHTML = `<div class="hd">${I('globe')}<span>Relojes del mundo</span></div><div class="list grow"></div>`;
    },
    update() {
      const box = $('.list'); if (!box) return;
      box.innerHTML = this.cities().map((c) => { const [tz, label] = C.CITIES[c]; const t = C.timeIn(tz, new Date(), !S.clock24); return `<div class="row"><div class="t"><div>${esc(label)}</div><div class="muted" title="${esc(t.day)} · ${esc(t.rel)}">${esc(t.rel.replace(/ respecto a.*/, ''))}</div></div><b class="tab" style="font-size:1.35em">${esc(t.time)}</b></div>`; }).join('');
    },
    menu: () => [{ id: 'edit', label: 'Cambiar ciudades' }],
    onMenu(id) { if (id === 'edit') this.draw(true); },
  });

  GD.quote = () => ({
    every: 3600000,
    mount(r) { r.innerHTML = `<div class="hd">${I('star')}<span>Frase del día</span></div><div class="grow" style="display:flex;flex-direction:column;justify-content:center"><div class="q" style="font:500 1.12em/1.4 var(--display)"></div><div class="muted a" style="margin-top:6px"></div></div>`; root.ondblclick = () => { G.shift = (G.shift || 0) + 1; this.update(); }; },
    update() { const d = new Date(); const Q = C.QUOTES; const q = Q[((d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) + (G.shift || 0)) % Q.length]; $('.q').textContent = `«${q[0]}»`; $('.a').textContent = `— ${q[1]}`; },
    menu: () => [{ id: 'next', label: 'Otra frase' }, { id: 'copy', label: 'Copiar la frase' }],
    onMenu(id) { if (id === 'next') { G.shift = (G.shift || 0) + 1; this.update(); } if (id === 'copy') api.copy(`${$('.q').textContent} ${$('.a').textContent}`); },
  });

  GD.photo = () => {
    let cur = null;
    const show = async (delta) => {
      if (!G.opts.folder) return;
      const idx = (G.opts.index || 0) + (delta || 0);
      const p = await api.gadget.photo(G.opts.folder, idx, innerWidth * devicePixelRatio);
      if (!p || p.error) { root.innerHTML = `<div class="grow center empty">${esc(p ? p.error : 'Sin fotos')}<br><button class="btn pri pick" style="margin-top:8px">Elegir carpeta</button></div>`; $('.pick').onclick = pick; return; }
      if (delta) saveOpts({ index: p.index });
      cur = p;
      let img = $('img', root);
      if (!img) { root.innerHTML = `<img alt=""><div class="cap">${I('image')}<span class="nm"></span></div>`; img = $('img', root); root.onclick = () => show(1); }
      img.style.opacity = 0;
      setTimeout(() => { img.src = p.url || ''; img.alt = p.name; img.onload = () => { img.style.opacity = 1; }; $('.nm').textContent = `${p.name} · ${p.index + 1}/${p.count}`; }, 250);
    };
    const pick = async () => { const f = await api.gadget.pickFolder(ID); if (f) { G.opts.folder = f; G.opts.index = 0; show(0); } };
    return {
      get every() { return (G.opts.every || 60) * 1000; },
      mount(r) { if (!G.opts.folder) { r.innerHTML = `<div class="grow center"><div>${I('image')}<div style="margin:6px 0">Marco de fotos</div><button class="btn pri pick">Elegir carpeta</button></div></div>`; $('.pick', r).onclick = pick; } else show(0); },
      update(fromTimer) { if (fromTimer) show(1); },
      menu: () => [{ id: 'next', label: 'Siguiente foto' }, { id: 'prev', label: 'Foto anterior' }, { id: 'pick', label: 'Cambiar carpeta…' }, '-', ...[[10, 'Cada 10 s'], [60, 'Cada minuto'], [600, 'Cada 10 min'], [3600, 'Cada hora']].map(([s, l]) => ({ id: 'e:' + s, label: l, checked: (G.opts.every || 60) === s }))],
      onMenu(id) { if (id === 'next') show(1); if (id === 'prev') show(-1); if (id === 'pick') pick(); if (id.startsWith('e:')) { saveOpts({ every: +id.slice(2) }); restartTimer(); } },
      get current() { return cur; },
    };
  };

  GD.disks = () => {
    let list = [];
    return {
      every: 60000,
      async mount(r) { r.innerHTML = `<div class="hd">${I('disk')}<span>Discos</span></div><div class="list grow"></div>`; list = await api.disks().catch(() => []); },
      async update(fromTimer) {
        if (fromTimer) list = await api.disks().catch(() => list);
        $('.list').innerHTML = list.length ? list.map((d) => { const used = 1 - d.free / d.total; return `<div style="padding:3px 2px"><div class="kv"><b>${esc(d.letter)}</b><span class="muted tab">${fmtBytes(d.free)} libres de ${fmtBytes(d.total)}</span></div><div class="bar ${used > 0.95 ? 'bad' : used > 0.85 ? 'warn' : ''}"><i style="width:${(used * 100).toFixed(1)}%"></i></div></div>`; }).join('') : '<div class="empty">Sin unidades</div>';
      },
    };
  };

  GD.progress = () => ({
    every: 60000,
    mount(r) { r.innerHTML = `<div class="hd">${I('hourglass')}<span>Progreso</span></div><div class="rings grow"></div>`; },
    update() {
      const n = new Date(), day = (n - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5;
      const wk = (((n.getDay() + 6) % 7) + day) / 7;
      const mo = (n.getDate() - 1 + day) / new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
      const y0 = new Date(n.getFullYear(), 0, 1), yr = (n - y0) / (new Date(n.getFullYear() + 1, 0, 1) - y0);
      $('.rings').innerHTML = [[day, 'Día'], [wk, 'Semana'], [mo, 'Mes'], [yr, String(n.getFullYear())]].map(([p, l]) => ring(p, l, `${Math.floor(p * 100)}%`)).join('');
    },
  });

  const MOON = [[0.03, 'Luna nueva'], [0.22, 'Creciente'], [0.28, 'Cuarto creciente'], [0.47, 'Gibosa creciente'], [0.53, 'Luna llena'], [0.72, 'Gibosa menguante'], [0.78, 'Cuarto menguante'], [0.97, 'Menguante'], [1.01, 'Luna nueva']];
  GD.moon = () => {
    let WX = null;
    return {
      every: 30 * 60000,
      async mount(r) { r.innerHTML = `<div class="hd">${I('moon')}<span>Luna y sol</span></div><div style="display:flex;align-items:center;gap:12px" class="grow"><svg class="mn" viewBox="0 0 40 40" style="width:calc(64px*var(--k));height:calc(64px*var(--k))"></svg><div><div class="nm" style="font-weight:600"></div><div class="muted il"></div></div></div><div class="kv"><span>${I('sun')}</span><span class="sr tab grow"></span><span>${I('moon')}</span><span class="ss tab grow"></span></div>`; WX = await api.net.weather().catch(() => null); },
      async update(fromTimer) {
        if (fromTimer) WX = await api.net.weather().catch(() => WX);
        const a = C.moonAge(new Date()), name = MOON.find(([l]) => a < l)[1], illum = Math.round((1 - Math.cos(2 * Math.PI * a)) / 2 * 100);
        // lit part drawn as an ellipse over a dark disc
        const k = Math.cos(2 * Math.PI * a), right = a < 0.5;
        $('.mn').innerHTML = `<circle cx="20" cy="20" r="17" fill="rgba(128,140,170,.25)"/><path fill="#f3efe0" d="M20 3 A17 17 0 0 ${right ? 1 : 0} 20 37 A${Math.abs(17 * k).toFixed(2)} 17 0 0 ${(right ? k > 0 : k < 0) ? 0 : 1} 20 3Z"/>`;
        $('.nm').textContent = name; $('.il').textContent = `${illum}% iluminada`;
        const t = (s) => (s ? new Date(s).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }) : '—');
        $('.sr').textContent = t(WX && WX.sunrise); $('.ss').textContent = t(WX && WX.sunset);
      },
    };
  };

  // Reproductor: Liquid when it plays or was the last thing used; otherwise whatever Windows is playing
  GD.media = () => ({
    media: true,
    mount(r) {
      r.innerHTML = `<div class="media"><button class="art" title="Abrir el reproductor">${I('music')}</button><div class="meta"><div class="src"></div><div class="ti" style="font-weight:600"></div><div class="ar muted"></div><div class="bar"><i></i></div><div class="ctl"><button class="ibtn pv" title="Anterior">${I('prev')}</button><button class="ibtn pp" title="Reproducir / pausar"></button><button class="ibtn nx" title="Siguiente">${I('next')}</button></div></div></div>`;
      const cmd = (c) => {
        if (this.liq()) { if (L) L.playing = c === 'toggle' ? !L.playing : L.playing; this.update(); (api.liquid ? api.liquid.cmd(c) : Promise.resolve()).catch(() => {}); return; }
        if (M) M.playing = c === 'toggle' ? !M.playing : M.playing; this.update(); api.sys.media(c).catch(() => {});
      };
      $('.pv', r).onclick = () => cmd('prev'); $('.nx', r).onclick = () => cmd('next'); $('.pp', r).onclick = () => cmd('toggle');
      $('.art', r).onclick = () => api.openPanel('media');
      $('.bar', r).onclick = (ev) => { if (!this.liq() || !L || !L.duration) return; const b = ev.currentTarget.getBoundingClientRect(); api.liquid.cmd('seek', ((ev.clientX - b.left) / b.width) * L.duration); };
      this.cover = null;
    },
    liq() { return C.pickPlayer(L, M, S && S.liquid) === 'liquid'; },
    update() {
      const lq = this.liq();
      const t = lq && L ? L.track : null;
      const m = !lq && M && M.title && !/surfbar/i.test(String(M.app || '')) ? M : null;
      const title = lq ? (t ? t.t : 'Liquid') : m ? m.title : 'Nada sonando';
      const sub = lq ? (t ? t.a : (L && L.error) || 'Toca play: suena tu música') : m ? m.artist || '' : 'Pon música en cualquier app';
      const playing = lq ? !!(L && L.playing) : !!(m && m.playing);
      $('.src').innerHTML = lq ? `${I('liquid')}Liquid` : m ? 'Windows' : '';
      $('.ti').textContent = title;
      $('.ar').textContent = sub;
      $('.pp').innerHTML = I(playing ? 'pause' : 'play');
      const time = lq ? (L ? L.time : 0) : m ? SurfSong.position(m, Date.now()) : 0, dur = lq ? (L ? L.duration : 0) : m ? m.duration : 0;
      $('.bar').hidden = !dur;
      $('.bar i').style.width = dur ? `${Math.min(100, (time / dur) * 100)}%` : '0';
      const cover = t && t.c ? t.c : m && SONG && SONG.title === m.title ? SONG.art : '';
      if (cover !== this.cover) {
        this.cover = cover;
        const art = $('.art');
        art.style.backgroundImage = cover ? `url("${cover.replace(/"/g, '%22')}")` : '';
        art.innerHTML = cover ? '' : I(lq ? 'liquid' : 'music');
      }
      if (!cover) $('.art').style.background = title && title !== 'Nada sonando' ? `linear-gradient(135deg, hsl(${hash(title) % 360} 70% 55%), hsl(${(hash(title) + 60) % 360} 70% 40%))` : '';
      document.body.classList.toggle('playing', playing);
    },
  });

  // 3.3: the same player drawn as a tape deck; the tape passes from one reel to the other as the song goes on
  GD.cassette = () => {
    const m = GD.media(), mount = m.mount, update = m.update;
    const reel = (cls, x) => `<g transform="translate(${x} 50)"><circle class="tape ${cls}" r="20"/><g class="reel"><circle class="hub" r="11"/>${[0, 60, 120, 180, 240, 300].map((a) => `<rect class="tooth" x="-1.3" y="-10" width="2.6" height="5" transform="rotate(${a})"/>`).join('')}<circle class="hole" r="3.6"/></g></g>`;
    m.mount = function (r) {
      mount.call(this, r);
      $('.media', r).insertAdjacentHTML('afterbegin', `<svg class="tapebox" viewBox="0 0 200 92" aria-hidden="true"><rect class="shell" x="1" y="1" width="198" height="90" rx="10"/><rect class="label" x="12" y="9" width="176" height="66" rx="6"/><rect class="window" x="34" y="25" width="132" height="50" rx="25"/>${reel('l', 62)}${reel('r', 138)}<path class="foot" d="M48 91l6-11h92l6 11z"/></svg>`);
    };
    m.update = function () {
      update.call(this);
      const p = Math.min(1, (parseFloat($('.bar i').style.width) || 0) / 100);
      $('.tape.l').setAttribute('r', 23 - 10 * p); $('.tape.r').setAttribute('r', 13 + 10 * p);
    };
    return m;
  };

  GD.calc = () => {
    let expr = '';
    const KEYS = ['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '%', '='];
    return {
      mount(r) {
        r.innerHTML = `<div class="calc-in tab"></div><div class="calc-out tab">0</div><div class="keys">${KEYS.map((k) => `<button class="${'/*-+%()'.includes(k) ? 'op' : k === '=' ? 'eq' : ''}" data-k="${k}" aria-label="${k === '*' ? 'por' : k === '/' ? 'entre' : k === 'C' ? 'borrar' : k}">${k === '*' ? '×' : k === '/' ? '÷' : k}</button>`).join('')}</div>`;
        $$('.keys button', r).forEach((b) => { b.onclick = () => this.key(b.dataset.k); });
        document.addEventListener('keydown', (e) => {
          if (/^[\d.+\-*/%()]$/.test(e.key)) this.key(e.key); else if (e.key === 'Enter' || e.key === '=') this.key('=');
          else if (e.key === 'Backspace') { expr = expr.slice(0, -1); this.update(); } else if (e.key === 'Escape' || e.key === 'Delete') this.key('C');
          else if (e.key === 'c' && e.ctrlKey) api.copy($('.calc-out').textContent);
        });
      },
      key(k) {
        if (k === 'C') expr = '';
        else if (k === '=') { const v = C.evalMath(expr); if (v != null) { const h = [`${expr} = ${C.fmtNum(v)}`, ...(G.opts.hist || [])].slice(0, 3); saveOpts({ hist: h }); expr = String(parseFloat(v.toPrecision(12))); } }
        else expr += k;
        this.update();
      },
      update() { const v = expr ? C.evalMath(expr) : null; $('.calc-in').textContent = expr || (G.opts.hist || [])[0] || ''; $('.calc-out').textContent = v != null ? C.fmtNum(v) : expr ? '…' : '0'; },
      menu: () => [{ id: 'copy', label: 'Copiar el resultado' }, { id: 'hist', label: 'Borrar historial' }],
      onMenu(id) { if (id === 'copy') api.copy($('.calc-out').textContent); if (id === 'hist') saveOpts({ hist: [] }); },
    };
  };

  GD.habits = () => {
    const list = () => (Array.isArray(G.opts.habits) ? G.opts.habits : [{ name: 'Agua', days: [] }, { name: 'Ejercicio', days: [] }, { name: 'Leer', days: [] }]);
    return {
      every: 60000,
      mount(r) { r.innerHTML = `<div class="hd">${I('star')}<span>Hábitos</span><span class="sp"></span><span class="muted tot tab"></span></div><div class="habits grow"></div><form class="add" hidden><input placeholder="Nuevo hábito y Enter" maxlength="30"></form>`; $('form', r).onsubmit = (e) => { e.preventDefault(); const v = $('input', r).value.trim(); if (v) { saveOpts({ habits: [...list(), { name: v, days: [] }].slice(0, 8) }); $('input', r).value = ''; $('form', r).hidden = true; this.update(); } }; },
      update() {
        const today = new Date(), days = Array.from({ length: 7 }, (_, i) => { const d = new Date(today); d.setDate(today.getDate() - 6 + i); return d; });
        const hs = list();
        let h = '<span></span>' + days.map((d) => `<span class="wd">${WD1[d.getDay()]}</span>`).join('') + '<span class="wd">racha</span>';
        hs.forEach((x, hi) => { h += `<span class="nm" title="${esc(x.name)}">${esc(x.name)}</span>` + days.map((d) => { const k = ymd(d); return `<button class="cell${x.days.includes(k) ? ' on' : ''}${k === ymd(today) ? ' today' : ''}" data-h="${hi}" data-d="${k}" aria-label="${esc(x.name)} ${k}${x.days.includes(k) ? ' hecho' : ''}"></button>`; }).join('') + `<span class="st tab">${C.streak(x.days, ymd(today))} d</span>`; });
        $('.habits').innerHTML = h;
        const done = hs.filter((x) => x.days.includes(ymd(today))).length;
        $('.tot').textContent = `${done}/${hs.length} hoy`;
        $$('.cell').forEach((c) => { c.onclick = () => { const all = list().map((x) => ({ ...x, days: x.days.slice() })); const x = all[+c.dataset.h]; const k = c.dataset.d; x.days = x.days.includes(k) ? x.days.filter((y) => y !== k) : [...x.days, k].sort().slice(-400); saveOpts({ habits: all }); this.update(); }; });
      },
      menu: () => [{ id: 'add', label: 'Agregar hábito' }, ...list().map((x, i) => ({ id: 'rm:' + i, label: `Quitar «${x.name}»` }))],
      onMenu(id) { if (id === 'add') { $('form').hidden = false; $('form input').focus(); } if (id.startsWith('rm:')) { saveOpts({ habits: list().filter((_, i) => i !== +id.slice(3)) }); this.update(); } },
    };
  };

  GD.stopwatch = () => {
    const el = () => (G.opts.start ? Date.now() - G.opts.start : 0) + (G.opts.acc || 0);
    const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${pad(s % 60)}.${Math.floor((ms % 1000) / 100)}`; };
    return {
      every: 100,
      mount(r) {
        r.innerHTML = `<div class="hd">${I('timer')}<span>Cronómetro</span></div><div class="center big tab t"></div><div style="display:flex;gap:6px;justify-content:center"><button class="btn pri go"></button><button class="btn lp">Vuelta</button><button class="btn rs" title="Reiniciar">${I('undo')}</button></div><div class="list grow laps"></div>`;
        $('.go', r).onclick = () => { if (G.opts.start) saveOpts({ acc: el(), start: 0 }); else saveOpts({ start: Date.now() }); this.update(); };
        $('.lp', r).onclick = () => { if (el()) { saveOpts({ laps: [el(), ...(G.opts.laps || [])].slice(0, 20) }); this.update(); } };
        $('.rs', r).onclick = () => { saveOpts({ start: 0, acc: 0, laps: [] }); this.update(); };
      },
      update() {
        $('.t').textContent = fmt(el());
        $('.go').innerHTML = G.opts.start ? `${I('pause')} Pausar` : `${I('play')} ${el() ? 'Seguir' : 'Iniciar'}`;
        const laps = G.opts.laps || [];
        const html = laps.map((l, i) => `<div class="row"><span class="muted">Vuelta ${laps.length - i}</span><span class="t"></span><b class="tab">${fmt(l)}</b></div>`).join('');
        if ($('.laps').dataset.h !== html) { $('.laps').innerHTML = html; $('.laps').dataset.h = html; }
      },
    };
  };

  GD.battery = () => {
    let b = null;
    return {
      async mount(r) {
        r.innerHTML = `<div class="hd">${I('battery')}<span>Batería</span><span class="sp"></span><span class="st"></span></div><div class="big tab pc">—</div><div class="bar"><i></i></div><div class="muted tm"></div>`;
        if (navigator.getBattery) { try { b = await navigator.getBattery(); ['levelchange', 'chargingchange', 'dischargingtimechange', 'chargingtimechange'].forEach((ev) => b.addEventListener(ev, () => this.update())); } catch { b = null; } }
      },
      update() {
        if (!b) { $('.tm').textContent = 'Este equipo no informa batería'; return; }
        const p = Math.round(b.level * 100);
        $('.pc').textContent = `${p}%`; $('.bar').className = 'bar' + (p <= 10 ? ' bad' : p <= 20 ? ' warn' : ''); $('.bar i').style.width = p + '%';
        $('.st').innerHTML = b.charging ? `${I('bolt')}` : '';
        const t = b.charging ? b.chargingTime : b.dischargingTime;
        $('.tm').textContent = isFinite(t) && t > 0 ? `${b.charging ? 'Llena en' : 'Quedan'} ${Math.floor(t / 3600)} h ${Math.floor((t % 3600) / 60)} min` : b.charging ? 'Cargando' : 'Calculando…';
      },
    };
  };

  GD.screentime = () => ({
    tick: true,
    mount(r) { r.innerHTML = `<div class="hd">${I('hourglass')}<span>Tiempo en pantalla</span><span class="sp"></span><b class="tot tab"></b></div><div class="hbars grow"></div><div class="kv muted" style="font-size:.78em"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>`; root.ondblclick = () => api.openPanel('screentime'); },
    update() {
      if (!T || !T.screen) return;
      const hrs = T.screen.hours || [], max = Math.max(600, ...hrs), now = new Date().getHours();
      const tot = T.screen.total || 0; $('.tot').textContent = `${Math.floor(tot / 3600)} h ${Math.floor((tot % 3600) / 60)} min`;
      const html = Array.from({ length: 24 }, (_, i) => `<i class="${i === now ? 'now' : ''}" style="height:${((hrs[i] || 0) / max * 100).toFixed(0)}%" title="${i}:00 · ${Math.round((hrs[i] || 0) / 60)} min"></i>`).join('');
      if ($('.hbars').dataset.h !== html) { $('.hbars').innerHTML = html; $('.hbars').dataset.h = html; }
    },
  });

  GD.water = () => {
    const today = () => { const k = ymd(new Date()); if (!D.water || D.water.date !== k) D.water = { date: k, count: 0 }; return D.water; };
    const add = (n) => { const w = today(); w.count = clamp(w.count + n, 0, 30); api.setData('water', w); this_.update(); };
    const this_ = {
      data: ['water'], every: 60000,
      mount(r) { r.innerHTML = `<div class="hd">${I('drop')}<span>Agua</span><span class="sp"></span><span class="n tab"></span></div><div class="water grow"></div><div style="display:flex;gap:6px"><button class="btn pri plus">${I('plus')} Un vaso</button><button class="btn minus" title="Quitar un vaso">−</button></div>`; $('.plus', r).onclick = () => add(1); $('.minus', r).onclick = () => add(-1); },
      update() { const w = today(), goal = S.waterGoal || 8; $('.n').textContent = `${w.count} / ${goal}`; $('.water').innerHTML = Array.from({ length: Math.max(goal, w.count) }, (_, i) => `<span class="cup${i < w.count ? ' on' : ''}"></span>`).join(''); },
    };
    return this_;
  };

  GD.launcher = () => ({
    mount(r) { r.innerHTML = `<div class="hd">${I('icons')}<span>Accesos</span></div><div class="apps grow"></div>`; },
    update() {
      const box = $('.apps');
      const pins = (S.pinned || []).slice(0, 24);
      const key = JSON.stringify(pins.map((p) => p.name));
      if (box.dataset.k === key) return; box.dataset.k = key;
      box.innerHTML = pins.length ? '' : '<div class="empty">Ancla apps en el dock y aparecen aquí.</div>';
      for (const a of pins) {
        const b = document.createElement('button'); b.title = a.name; b.setAttribute('aria-label', 'Abrir ' + a.name);
        b.innerHTML = `<span class="ph" style="--h:${hash(a.name) % 360}">${esc(a.name.charAt(0).toUpperCase())}</span><span>${esc(a.name)}</span>`;
        const k = { name: a.name, appId: a.appId || '', lnk: a.lnk || '', target: a.target || '', path: a.path || '' };
        b.onclick = () => api.apps.launch(k);
        api.apps.icon(k).then((src) => { if (src) { const img = new Image(); img.alt = ''; img.src = src; b.querySelector('.ph').replaceWith(img); } }).catch(() => {});
        box.append(b);
      }
    },
  });

  // Zone: a folder living on the desktop (like a fence). One or two clicks to open, as you choose.
  GD.zone = () => {
    let sig = '';
    const pick = async () => { const f = await api.gadget.pickFolder(ID); if (f) { G.opts.folder = f; sig = ''; draw(); } };
    async function draw() {
      if (!G.opts.folder) { root.innerHTML = `<div class="grow center"><div>${I('folder')}<div style="margin:6px 0">Zona: una carpeta en tu escritorio</div><button class="btn pri pick">Elegir carpeta</button></div></div>`; $('.pick').onclick = pick; return; }
      const r = await api.gadget.folder(G.opts.folder);
      if (!r || r.error) { root.innerHTML = `<div class="grow center empty">${esc(r ? r.error : 'Sin acceso')}<br><button class="btn pri pick" style="margin-top:8px">Elegir carpeta</button></div>`; $('.pick').onclick = pick; return; }
      const key = JSON.stringify([G.opts.title, G.opts.dbl, r.items.map((x) => x.path)]);
      if (key === sig) return; sig = key;
      root.innerHTML = `<div class="hd">${I('folder')}<span class="zt">${esc(G.opts.title || r.name)}</span><span class="muted" style="margin-left:auto;font-size:.8em">${r.count}</span></div><div class="apps zone grow"></div>`;
      $('.zt').ondblclick = () => api.gadget.open(G.opts.folder);
      const box = $('.apps');
      if (!r.items.length) box.innerHTML = '<div class="empty">La carpeta está vacía. Arrastra archivos a ella en el Explorador.</div>';
      for (const it of r.items) {
        const b = document.createElement('button'); b.title = it.name; b.setAttribute('aria-label', 'Abrir ' + it.name);
        b.innerHTML = `<span class="ph" style="--h:${it.dir ? 42 : hash(it.name) % 360}">${it.dir ? I('folder') : esc(it.name.charAt(0).toUpperCase())}</span><span>${esc(it.name)}</span>`;
        const open = () => api.gadget.open(it.path);
        if (G.opts.dbl) b.ondblclick = open; else b.onclick = open;
        api.apps.icon({ name: it.name, path: it.path }).then((src) => { if (src) { const img = new Image(); img.alt = ''; img.src = src; b.querySelector('.ph').replaceWith(img); } }).catch(() => {});
        box.append(b);
      }
    }
    return {
      every: 8000,
      mount() { draw(); },
      update() { draw(); },
      menu: () => [{ id: 'pick', label: 'Cambiar carpeta…' }, { id: 'open', label: 'Abrir la carpeta' }, { id: 'title', label: 'Cambiar el nombre…' }, '-', { id: 'one', label: 'Abrir con un clic', checked: !G.opts.dbl }, { id: 'two', label: 'Abrir con doble clic', checked: !!G.opts.dbl }],
      onMenu(id) {
        if (id === 'pick') pick();
        if (id === 'open' && G.opts.folder) api.gadget.open(G.opts.folder);
        if (id === 'one' || id === 'two') { saveOpts({ dbl: id === 'two' }); sig = ''; draw(); }
        if (id === 'title') {
          // Electron has no prompt(): the name is edited in place, Enter or clicking away saves it
          const t = $('.zt'); if (!t) return;
          t.contentEditable = 'true'; t.focus(); document.getSelection().selectAllChildren(t);
          const done = () => { t.contentEditable = 'false'; saveOpts({ title: t.textContent.trim().slice(0, 40) }); sig = ''; draw(); };
          t.onblur = done; t.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); t.blur(); } };
        }
      },
    };
  };

  // ------------------------------------------------------------------ lifecycle
  const g = GD[TYPE]();
  let timer = null;
  function restartTimer() { clearInterval(timer); if (!document.hidden && g.every) timer = setInterval(() => safe(() => g.update(true)), g.every); }
  const safe = (fn) => { try { const r = fn(); if (r && r.catch) r.catch((e) => api.reportError && api.reportError(String(e && e.message || e))); } catch (e) { api.reportError && api.reportError(`gadget ${TYPE}: ${e.message}`); } };

  root.addEventListener('contextmenu', async (e) => {
    if (e.target.closest('textarea, input')) return; // keep copy/paste menus on text
    e.preventDefault();
    const r = await api.gadget.menu(ID, g.menu ? g.menu() : []);
    if (r && g.onMenu) safe(() => g.onMenu(r));
  });

  (async function boot() {
    const st = await api.getState();
    D = st.data || {}; T = st.tick || null; M = st.media || null; L = st.liquid || null;
    G = (await api.gadget.get(ID)) || G;
    applySettings(st.settings);
    await g.mount(root);
    safe(() => g.update());
    restartTimer();
    document.addEventListener('visibilitychange', () => { restartTimer(); if (!document.hidden) safe(() => g.update()); });
    api.onSettings((s) => { applySettings(s); safe(() => g.update()); });
    api.onTick(t => { T = { ...T, ...t }; if (g.tick && !document.hidden) safe(() => g.update()); });
    if (g.media) { api.onMedia(m => { M = m; if (!document.hidden) safe(() => g.update()); }); if (api.onSong) { api.songNow().then(r => { SONG = r.song; safe(() => g.update()); }).catch(() => {}); api.onSong(s => { SONG = s; if (!document.hidden) safe(() => g.update()); }); } if (api.onLiquid) api.onLiquid(l => { L = l; if (!document.hidden) safe(() => g.update()); }); }
    api.onData(({ key, value }) => { D[key] = value; if (g.data && g.data.includes(key) && !(document.activeElement && document.activeElement.matches('input, textarea'))) safe(() => g.update()); });
    api.onRecord((rec) => { G = rec; applySettings(S); safe(() => g.update()); });
    window.__gadgetReady = true;
  })();

  // ------------------------------------------------------------------ demo backend (website preview / UI tests)
  function demoApi() {
    const noop = () => () => {};
    const store = JSON.parse(localStorage.getItem('surf-gadget-' + ID) || 'null') || { id: ID, type: TYPE, size: params.get('size') || 'm', top: false, opts: {} };
    const hist = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const today = new Date();
    const d = (n) => { const x = new Date(today); x.setDate(x.getDate() + n); return ymd(x); };
    const tickers = [];
    const tick = () => ({ cpu: 18 + Math.round(Math.random() * 20), mem: 54, memTotal: 16e9, rx: 1.2e6 + Math.random() * 4e5, tx: 2.1e5, uptime: 5 * 3600 + 1200, disk: { total: 512e9, free: 183e9 }, history: { cpu: hist(60, (i) => 20 + 15 * Math.sin(i / 6) + Math.random() * 8), mem: hist(60, () => 54), rx: hist(60, (i) => 8e5 + 6e5 * Math.sin(i / 5) ** 2), tx: hist(60, (i) => 2e5 + 1e5 * Math.cos(i / 7) ** 2) }, screen: { total: 4 * 3600 + 23 * 60, hours: hist(24, (i) => (i >= 9 && i <= new Date().getHours() ? 1800 + (i % 3) * 600 : 0)) } });
    setInterval(() => { const t = tick(); tickers.forEach((cb) => cb(t)); }, 1000);
    return {
      demo: true,
      getState: async () => ({ settings: { accent: '#3d8bff', theme: params.get('theme') || 'dark', showSeconds: true, clock24: false, city: { name: 'Ciudad de México' }, waterGoal: 8, textScale: 100, highContrast: params.has('contrast'), gadgetLock: false, pinned: ['Navegador', 'Música', 'Notas', 'Terminal', 'Fotos', 'Calculadora'].map((name) => ({ name })) }, data: { events: [{ date: d(0), time: '17:00', title: 'Dentista' }, { date: d(3), title: 'Cumpleaños de Ana' }, { date: d(9), time: '10:00', title: 'Junta de equipo' }], todos: [{ id: '1', text: 'Pagar la luz', done: false, due: d(1) }, { id: '2', text: 'Comprar café', done: false }, { id: '3', text: 'Llamar a mamá', done: true }], water: { date: ymd(today), count: 5 }, focus: { date: ymd(today), count: 3 } }, tick: tick(), media: { title: 'Ocean Eyes', artist: 'Lo-fi Café', playing: true, position: 80, duration: 200 }, liquid: params.has('liquid') ? { track: { id: 'demo:0', t: 'Let It Happen', a: 'Tame Impala', d: 467, c: 'https://lukoffmon.github.io/LiquidBrush/covers/songs/song-04.jpg' }, playing: true, time: 160, duration: 467, volume: 80, shuffle: false, repeat: 'off' } : null }),
      setData: async () => true,
      onSettings: noop, onMedia: noop, onData: noop, onRecord: noop, onTick: (cb) => { tickers.push(cb); return () => {}; },
      gadget: { get: async () => store, set: async (_id, p) => { store.opts = { ...store.opts, ...p }; localStorage.setItem('surf-gadget-' + ID, JSON.stringify(store)); return store; }, menu: async () => null, pickFolder: async () => null, photo: async () => ({ error: 'Vista previa: elige una carpeta en la app' }), folder: async () => ({ name: 'Proyectos', count: 4, items: [{ name: 'Diseños', path: 'a', dir: true }, { name: 'Presupuesto 2027.xlsx', path: 'b' }, { name: 'Notas.txt', path: 'c' }, { name: 'Spotify', path: 'd' }] }), open: async () => true, add: async () => null },
      net: { weather: async () => ({ city: 'Ciudad de México', temp: 22, feels: 21, label: 'Parcialmente nublado', icon: 'partly', isDay: true, hi: 25, lo: 12, sunrise: `${ymd(today)}T07:02`, sunset: `${ymd(today)}T18:04`, hourly: hist(8, (i) => ({ t: new Date(Date.now() + i * 3600e3).toISOString(), temp: 22 - Math.round(i / 2), icon: i > 4 ? 'cloud' : 'partly', pop: i * 5 })), daily: hist(6, (i) => ({ t: d(i), hi: 24 + (i % 3), lo: 11 + (i % 2), icon: ['sun', 'partly', 'rain', 'cloud', 'sun', 'storm'][i], label: 'Pronóstico', pop: i * 10 })) }) },
      sys: { media: async () => true, command: async () => true },
      liquid: { state: async () => null, cmd: async () => true }, onLiquid: noop,
      apps: { launch: async () => true, icon: async () => null },
      disks: async () => [{ letter: 'C:', total: 512e9, free: 183e9 }, { letter: 'D:', total: 1e12, free: 40e9 }],
      copy: async () => true, notify: async () => true, openPanel: async () => true,
    };
  }
})();
