/* SurfBar's top bar: the active app and its window on the left, the time in the middle, status on the right. */
(() => {
  'use strict';
  const api = window.shellApi, call = api.call, I = window.ICON, $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  let S = null, T = {}, M = null, L = null, APPS = [], last = null, open = null, G = null;
  const bar = $('#bar'); bar.innerHTML = '<div class="l"></div><div class="c"></div><div class="r"></div>';
  const mk = (side, cls, html, title, fn) => { const b = el('button', cls, html); if (title) { b.title = title; b.setAttribute('aria-label', title); } b.onclick = () => fn(b); $('.' + side, bar).append(b); return b; };
  const doit = (op, a) => call('x:do', op, a).catch(() => {}), cmd = (c) => call('sys:command', c).catch(() => {});

  const logo = mk('l', 'logo', I('wave'), 'Menú de SurfBar', (b) => pop(b, sysMenu()));
  const app = mk('l', 'app', '', 'Acciones de esta ventana', (b) => pop(b, winMenu())), ttl = el('span', 'ttl'); $('.l', bar).append(ttl);
  const clock = mk('c', 'clock', '', 'Calendario', () => call('x:panel', 'calendar'));
  const song = mk('r', 'song', '', 'Música', (b) => pop(b, musicMenu())), cpu = el('span', 'num'); $('.r', bar).append(cpu);
  mk('r', '', I('search'), 'Buscar', () => call('x:panel', 'search')); mk('r', '', I('icons'), 'Lanzador (Ctrl+Alt+A)', () => doit('launcher')); mk('r', '', I('desktop'), 'Vista general (Ctrl+Alt+O)', () => doit('overview'));
  const vol = mk('r', '', '', 'Sonido y brillo', (b) => pop(b, ctlMenu())), bat = mk('r', '', '', 'Batería', () => call('x:panel', 'system'));
  const sep = el('i', 'sep'); $('.r', bar).append(sep);
  const w1 = mk('r', 'wb', I('min'), 'Minimizar la ventana', () => last && call('x:minwin', last.hwnd)), w2 = mk('r', 'wb', I('max'), 'Maximizar o restaurar la ventana', () => last && call('x:maxwin', last.hwnd)), w3 = mk('r', 'wb x', I('x'), 'Cerrar la ventana', () => last && call('apps:close', last.hwnd));

  // the name people know, not the exe's
  function appName(w) { if (!w) return 'Escritorio'; const p = (w.path || '').toLowerCase(), a = APPS.find((x) => (x.target || '').toLowerCase() === p); if (/\\explorer\.exe$/.test(p)) return 'Explorador'; if (/^.* - archivos$/i.test(w.title)) return 'Archivos'; if (a) return a.name; const n = p.split('\\').pop().replace(/\.exe$/, ''); return /applicationframehost/.test(n) ? w.title.split(' - ').pop() : n ? n[0].toUpperCase() + n.slice(1) : w.title; }
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const show = (el, on) => { if (el.hidden === on) { el.hidden = !on; el.style.display = on ? '' : 'none'; } };
  const html = (el, value) => { if (el._html !== value) { el.innerHTML = value; el._html = value; } };
  function draw() {
    if (document.hidden) return;
    if (!S) return; const w = (T.windows || []).find((v) => v.active && !v.minimized) || ((open || document.hasFocus()) && last ? (T.windows || []).find((v) => v.hwnd === last.hwnd) : null); last = w || null;
    const n = appName(w), t = w && w.title !== n ? w.title.replace(new RegExp(`\\s[-–—]\\s${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '') : '';
    put(app, n); put(ttl, S.os.barTitle ? t : ''); ttl.title = ttl.textContent;
    for (const x of [w1, w2, w3, sep]) show(x, !!w && !!S.os.barButtons);
    const m = now(); show(song, !!m && !!S.os.barMusic);
    if (m && S.os.barMusic) html(song, I(m.playing ? 'music' : 'pause') + '<span>' + esc(m.title) + '</span>');
    show(cpu, !!S.os.barStats);
    if (S.os.barStats && T.cpu != null) put(cpu, 'CPU ' + T.cpu + '%  ·  RAM ' + T.mem + '%');
    html(vol, I(T.muted || T.volume === 0 ? 'mute' : 'vol') + (T.volume != null ? '<span>' + T.volume + '</span>' : ''));
  }
  const now = () => (L && L.track && (L.playing || !(M && M.playing)) ? { title: L.track.t, sub: L.track.a, playing: L.playing, liquid: true } : M && M.title ? { title: M.title, sub: M.artist || M.app || '', playing: M.playing } : null);
  let clockT = 0;
  function tickClock() { if (!S || document.hidden) return; clearTimeout(clockT); const d = new Date(); put(clock, `${d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '')}  ${d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: !S.clock24 })}`); clockT = setTimeout(tickClock, 60050 - (Date.now() % 60000)); }
  async function battery() { try { const b = await navigator.getBattery(); const p = () => { const none = b.charging && b.level === 1 && b.chargingTime === 0 && b.dischargingTime === Infinity; bat.style.display = none ? 'none' : ''; bat.innerHTML = `${I(b.charging ? 'bolt' : 'battery')}<span>${Math.round(b.level * 100)}%</span>`; }; b.onlevelchange = b.onchargingchange = p; p(); } catch { bat.style.display = 'none'; } }

  // ---------------------------------------------------------------- menus: the window grows while one is open
  const item = (l, ic, fn, kbd) => { const b = el('button', '', `${I(ic)}<span>${esc(l)}</span>${kbd ? `<kbd>${kbd}</kbd>` : ''}`); b.onclick = () => { close(); fn(); }; return b; }, hr = () => el('hr');
  function sysMenu() { return ['', [item('Buscar', 'search', () => call('x:panel', 'search')), item('Archivos', 'folder', () => doit('files'), 'Ctrl+Alt+F'), item('Lanzador', 'icons', () => doit('launcher'), 'Ctrl+Alt+A'), item('Vista general', 'desktop', () => doit('overview'), 'Ctrl+Alt+O'), hr(), item('Cambiar de sistema…', 'brush', () => call('x:panel', 'settings', { tab: 'os' })), item('Ajustes de SurfBar', 'gear', () => call('x:panel', 'settings')), item('Configuración de Windows', 'gear', () => cmd('winSettings')), hr(), item('Pantalla de descanso', 'moon', () => doit('rest')), item('Bloquear', 'lock', () => cmd('lock')), item('Apagar, reiniciar, suspender…', 'power', () => call('x:panel', 'power'))]]; }
  const webId = () => { const n = ((last && last.path) || '').split('\\').pop().toLowerCase(); return { 'firefox.exe': 'firefox', 'chrome.exe': 'chrome', 'msedge.exe': 'edge', 'brave.exe': 'brave', 'vivaldi.exe': 'vivaldi', 'opera.exe': 'opera' }[n]; };
  const webItems = () => { const id = webId(); return id ? [item('Ventana nueva', 'plus', () => call('x:web', '', { id, mode: 'window' })), item('Ventana privada', 'lock', () => call('x:web', '', { id, mode: 'private' })), hr()] : []; };
  function winMenu() { if (!last) return sysMenu(); return ['', [...webItems(), item('Mitad izquierda', 'chevronL', () => doit('tile', 'left'), 'Ctrl+Alt+←'), item('Mitad derecha', 'chevron', () => doit('tile', 'right'), 'Ctrl+Alt+→'), item('Pantalla completa con margen', 'max', () => doit('tile', 'full'), 'Ctrl+Alt+↑'), item('Centrada', 'target', () => doit('tile', 'center'), 'Ctrl+Alt+↓'), hr(), item('Acomodar todas en cuadrícula', 'icons', () => doit('arrange', 'grid')), item('Más acomodos y escenas…', 'widget', () => call('x:panel', 'tiles')), item('Deshacer el acomodo', 'undo', () => doit('untile')), hr(), item('Fijar o soltar encima', 'pin', () => doit('pin'), 'Ctrl+Alt+T'), item('Dejar solo esta', 'min', () => doit('only')), item('Cerrar la ventana', 'x', () => last && call('apps:close', last.hwnd))]]; }
  function musicMenu() { const m = now() || { title: 'Nada sonando', sub: '' }, d = el('div', '', `<div class="t">${esc(m.title)}</div><div class="s">${esc(m.sub)}</div><div class="g"><button aria-label="Anterior">${I('prev')}</button><button class="p" aria-label="Reproducir o pausar">${I(m.playing ? 'pause' : 'play')}</button><button aria-label="Siguiente">${I('next')}</button></div>`); d.querySelectorAll('button').forEach((b, i) => { b.onclick = () => { const c = ['prev', 'toggle', 'next'][i]; (m.liquid ? call('liquid:cmd', c) : call('sys:media', c)).catch(() => {}); if (i === 1) b.innerHTML = I(m.playing ? 'play' : 'pause'); }; }); return ['mus', [d]]; }
  function ctlMenu() {
    const d = el('div'), sl = (ic, v, fn) => { const l = el('label', '', `${I(ic)}<input type="range" min="0" max="100" value="${v}" style="--p:${v}%" aria-label="${ic === 'sun' ? 'Brillo' : 'Volumen'}"><b>${v}</b>`), i = $('input', l); let t = 0; i.oninput = () => { $('b', l).textContent = i.value; i.style.setProperty('--p', i.value + '%'); clearTimeout(t); t = setTimeout(() => fn(+i.value), 40); }; return l; };
    if (T.volume != null) d.append(sl('vol', T.volume, (v) => call('sys:volume', v)));
    call('x:brightness').then((b) => { if (b != null && d.isConnected) { const n = sl('sun', b, (v) => call('x:brightness', v).catch(() => {})); d.insertBefore(n, $('.g', d)); } }).catch(() => {});
    const g = el('div', 'g'); g.append(item(T.muted ? 'Con sonido' : 'Silenciar', T.muted ? 'vol' : 'mute', () => call('sys:mute', !T.muted)), item('Salida', 'music', () => call('x:panel', 'sound')), item('Red', 'wifi', () => call('x:panel', 'network')), item('Interruptores', 'toggle', () => call('x:panel', 'toggles'))); d.append(g); return ['ctl', [d]];
  }
  async function pop(b, [cls, nodes]) {
    if (open && open.b === b) return close(); close(true); await call('x:baropen', true); const m = el('div', 'menu ' + cls); nodes.forEach((n) => m.append(n)); $('#pop').replaceChildren(m); const r = b.getBoundingClientRect(), zoom = (S.textScale || 100) / 100;
    m.style.left = Math.max(6 / zoom, Math.min(r.left / zoom, (innerWidth - 6) / zoom - m.offsetWidth)) + 'px'; b.classList.add('on'); open = { b, m }; const f = $('button', m); if (f) f.focus({ focusVisible: false });
  }
  function close(keep) { if (!open) return; open.b.classList.remove('on'); $('#pop').replaceChildren(); open = null; if (!keep) call('x:baropen', false); }
  api.on('x:barclose', () => close()); addEventListener('pointerdown', (e) => { if (open && !e.target.closest('.menu, #bar button')) close(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); else if (open && /^Arrow(Up|Down)$/.test(e.key)) { const bs = [...open.m.querySelectorAll('button')], i = bs.indexOf(document.activeElement); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); e.preventDefault(); } });

  const hex = (h) => { const n = parseInt(h.slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
  // A see-through bar over a maximized window showed the desktop behind it, icons cut in half included.
  let cover = false;
  const covered = (on) => { if (on === cover || open || document.hasFocus()) return; cover = on; if (S) theme(S); };
  function theme(s) { S = s; const r = document.documentElement.style, dark = s.theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : s.theme !== 'light'; r.setProperty('--accent', s.accent); r.setProperty('--a', hex(s.accent)); r.setProperty('--ink', window.SurfOS.ink(s.accent)); r.setProperty('--op', String(Math.max(s.opacity / 100, s.highContrast ? .8 : 0))); r.setProperty('--r', 6 + Math.round(10 * s.radius / 100) + 'px'); r.setProperty('--ts', (s.textScale || 100) / 100); if (dark && s.wallColors && s.wallPalette) { r.setProperty('--surface', s.wallPalette.surface.join(',')); r.setProperty('--panel', s.wallPalette.panel.join(',')); } else { r.removeProperty('--surface'); r.removeProperty('--panel'); } document.body.className = `${dark ? '' : 'light'} ${s.os.bar === 'glass' && !G ? '' : s.os.bar === 'clear' && cover ? 'solid' : s.os.bar}${s.highContrast ? ' contrast' : ''}${s.reduceMotion ? ' still' : ''}`; draw(); }
  function glass(g) { G = g && g.url ? g : null; const r = document.documentElement.style; if (G) { r.setProperty('--wall', `url("${G.url}")`); r.setProperty('--ww', G.screenW + 'px'); r.setProperty('--wh', G.screenH + 'px'); } else r.setProperty('--wall', 'none'); if (S) theme(S); }
  api.on('settings', s => { theme(s); tickClock(); }); api.on('tick', t => { Object.assign(T, t); covered(!!T.covered); draw(); });
  document.addEventListener('visibilitychange', () => { clearTimeout(clockT); draw(); tickClock(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S && theme(S));
  api.on('media', (m) => { M = m; draw(); }); api.on('liquid', (l) => { L = l; draw(); }); api.on('x:glass', glass);
  call('state:get').then((s) => { Object.assign(T, s.tick); M = s.media; L = s.liquid; theme(s.settings); tickClock(); battery(); }); call('apps:list').then((a) => { APPS = a; draw(); }).catch(() => {});
  window.__bar = { pop: (n) => pop({ logo, app, song, vol }[n], { logo: sysMenu, app: winMenu, song: musicMenu, vol: ctlMenu }[n]()), close };
})();
