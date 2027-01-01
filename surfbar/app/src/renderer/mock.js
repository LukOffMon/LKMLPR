/* Demo backend: used only when SurfBar runs in a plain browser (website demo, UI tests).
   Inside the real app, preload.js provides window.surf and this file does nothing. */
(function () {
  if (window.surf) return;
  let TB = false;
  const TW = { transparency: true, animations: true, gameMode: true }; // demo of the quick tweaks
  const listeners = {};
  const on = (ch) => (cb) => { (listeners[ch] = listeners[ch] || []).push(cb); return () => {}; };
  const emit = (ch, v) => (listeners[ch] || []).forEach((cb) => cb(v));
  const params = new URLSearchParams(location.search);
  const now0 = Date.now(); let clip = 'pera\nmanzana\npera\nana@example.com', copies = [{ name: 'SurfBar demo.json', at: now0 - 864e5 }];

  const letterIcon = (txt, c1, c2) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="15" fill="url(#g)"/><text x="32" y="42" font-family="Segoe UI,Arial" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${txt}</text></svg>`);
  const APPS = [
    ['Explorador de archivos', 'EA', '#ffcf4a', '#f0a020'], ['Navegador', 'N', '#4f8dff', '#1f4fe0'], ['Visual Studio Code', '{ }', '#3aa0ff', '#1567c4'],
    ['Música', '♪', '#34d27a', '#0f9a4f'], ['Chat', 'C', '#7b6cff', '#4b3fd6'], ['Mensajes', 'M', '#3cc6ff', '#1590d0'],
    ['Fotos', 'F', '#ff7ab0', '#d93f7a'], ['Notas', 'N', '#ffd75a', '#e6a800'], ['Terminal', '>_', '#3a3f4b', '#14161c'], ['Calculadora', '=', '#8590a6', '#4d566b'],
  ].map(([name, t, a, b], i) => ({ name, appId: 'demo.' + i, lnk: '', target: `C:\\Apps\\${name.replace(/\s/g, '')}.exe`, icon: letterIcon(t, a, b) }));

  const store = { settings: null };
  const defaults = {
    accent: '#3d8bff', radius: 60, dockSize: 80, magnification: 1.8, opacity: 86, theme: 'dark', position: 'bottom', showSeconds: true, clock24: false,
    widgets: ['search', 'toggles', 'volume', 'start', 'apps', 'clock', 'system', 'screentime', 'weather', 'media', 'settings'],
    dockToggles: ['wifi', 'bluetooth', 'mute', 'awake'], pinned: APPS.slice(0, 7).map(({ icon, ...a }) => a), pinnedSeeded: true,
    city: { name: 'Ciudad de México', lat: 19.43, lon: -99.13 }, units: 'c', worldCity: 'tokio', hotkey: 'Alt+Space', hideTaskbar: false, launchAtLogin: true,
    autoHideFullscreen: true, showRunning: true, searchEngine: 'google', recent: ['radio de esquinas 100', 'ponlo rosa'], firstRun: false,
    os: window.SurfOS.sanitizeOs({}), browser: 'firefox', webBookmarks: true, webHistory: false, liquid: true, winKey: true, perfMode: 'auto', autoClean: 'off', taskbarAsked: true, pinsImported: true, clipboardHistory: true, glass: true, glassBlur: 50, glassShine: 30, iconStyle: 'normal', windowPreviews: true, downloadNotices: true, gadgetsShown: true, gadgetLock: false, gadgetSnap: true, gadgetOpacity: 94, textScale: 100, highContrast: false, wallpaper: { enabled: false, style: 'waves', clock: true, speed: 1, battery: true, viz: false, vizStyle: 'bars' }, wallColors: false, wallPalette: null, desktopCanvas: true, countdown: { title: 'Año nuevo', date: '' }, fxPair: 'USD-MXN', waterGoal: 8, waterEvery: 60, breakEvery: 50, remindWater: false, remindBreaks: false,
  };
  try { store.settings = { ...defaults, ...JSON.parse(localStorage.getItem('surfbar-demo') || '{}') }; } catch { store.settings = { ...defaults }; }
  if (params.has('reset')) store.settings = { ...defaults };
  const save = () => { try { localStorage.setItem('surfbar-demo', JSON.stringify(store.settings)); } catch { /* private mode */ } };
  const clampS = (s) => window.SurfOS.migrateLook({ ...window.SurfX.cleanOptions({ dockStyle: 'floating', ...s }), os: window.SurfOS.sanitizeOs(s.os), dockSize: Math.min(100, Math.max(40, s.dockSize)), radius: Math.min(100, Math.max(0, s.radius)), magnification: Math.min(3, Math.max(1, s.magnification)), opacity: Math.min(100, Math.max(30, s.opacity)) });
  const data = { events: [], notes: 'Ideas para el fin de semana\n- Surf en Puerto Escondido', todos: [{ id: 't1', text: 'Pagar la luz', done: false }, { id: 't2', text: 'Llamar al dentista', done: false }, { id: 't3', text: 'Enviar factura', done: true }], water: { date: '', count: 3 }, focus: { date: '', count: 0 } };
  const today = new Date();
  const d = (n) => { const x = new Date(today); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  data.events = [
    { id: 'a', date: d(0), time: '09:30', title: 'Standup', color: 'blue', note: 'Equipo · Meet' },
    { id: 'b', date: d(0), time: '12:00', title: 'Pago recibido $2,310', color: 'green', note: 'Cliente Northwind' },
    { id: 'c', date: d(0), time: '16:05', title: 'Revisión de diseño', color: 'purple', note: 'Sala 4' },
    { id: 'd', date: d(0), time: '19:00', title: 'Gimnasio', color: 'red', note: '' },
    { id: 'e', date: d(2), time: '11:00', title: 'Renovación de dominio', color: 'orange', note: '' },
    { id: 'f', date: d(5), time: null, title: 'Cumpleaños de Ana', color: 'pink', note: '' },
  ];
  const tog = { wifi: true, bluetooth: true, airplane: false, mic: true, mute: false, desktopIcons: true, darkMode: true, awake: false };
  let vol = 62;
  const hist = { cpu: [], mem: [], rx: [], tx: [] };
  const hours = Array.from({ length: 24 }, (_, h) => (h >= 8 && h <= today.getHours() ? 1200 + ((h * 997) % 2200) : 0));
  const tickData = () => {
    const cpu = Math.round(14 + Math.random() * 22), mem = 58 + Math.round(Math.random() * 3);
    const rx = 80000 + Math.random() * 2.3e6, tx = 20000 + Math.random() * 3e5;
    for (const [k, v] of [['cpu', cpu], ['mem', mem], ['rx', rx], ['tx', tx]]) { hist[k].push(v); if (hist[k].length > 90) hist[k].shift(); }
    const running = [0, 1, 2, 3].map((i, j) => ({ hwnd: 100 + i, pid: 10 + i, title: APPS[i].name, path: APPS[i].target, minimized: false, active: j === 2 }));
    return { windows: running, volume: vol, muted: tog.mute, cpu, mem, memTotal: 16e9, rx, tx, uptime: 3600 * 5 + 1234, history: hist, disk: { total: 512e9, free: 171e9 }, screen: { total: hours.reduce((a, b) => a + b, 0), hours } };
  };
  let media = { title: 'Golden Hour Drive', artist: 'Nova Lane', album: 'Coastline', app: 'Spotify', playing: true, position: 74, duration: 212 };
  // invented words, so the demo needs no network and nobody's lyrics
  const demoSong = () => ({ key: media.title, source: 'system', title: media.title, artist: media.artist, album: media.album || '', duration: media.duration, art: scene(28), colors: { accent: '#e8a24d', surface: [26, 20, 14], panel: [34, 26, 18] },
    lyric: store.settings.lyrics ? 'ok' : 'off', lines: store.settings.lyrics ? Array.from({ length: 34 }, (_, i) => ({ t: 4 + i * 6, text: i % 9 === 8 ? '' : ['La tarde se pinta de cobre', 'y el mar se queda a escuchar', 'vamos sin prisa en el coche', 'nadie nos quiere apurar'][i % 4] })) : [] });
  const SITES = [['Bandeja de entrada', 'mail.example.com'], ['Recetas de la abuela', 'recetas.example.org'], ['Documentación', 'docs.example.com']].map(([title, host]) => ({ title, host, url: `https://${host}/`, mark: true }));
  let SHELF = [];
  const FILES = [
    ['Vacaciones 2025.mp4', 'Video', 'C:\\Users\\tú\\Videos'], ['Vacaciones en Lisboa.jpg', 'Imagen', 'C:\\Users\\tú\\Pictures'], ['atardecer-vacaciones.png', 'Imagen', 'C:\\Users\\tú\\Pictures\\Viajes'],
    ['fotos-vacaciones', 'Carpeta', 'C:\\Users\\tú\\Pictures'], ['Presupuesto vacaciones.xlsx', 'Hoja de cálculo', 'C:\\Users\\tú\\Documents'], ['boletos-vacaciones.pdf', 'PDF', 'C:\\Users\\tú\\Downloads'],
    ['Informe trimestral.docx', 'Documento', 'C:\\Users\\tú\\Documents'], ['Facturas 2026', 'Carpeta', 'C:\\Users\\tú\\Documents'], ['playlist surf.mp3', 'Audio', 'C:\\Users\\tú\\Music'],
  ].map(([name, kind, folder]) => ({ name, kind, folder, path: folder + '\\' + name, dir: kind === 'Carpeta' }));
  const scene = (hue) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,72%)"/><stop offset=".6" stop-color="hsl(${hue + 20},60%,85%)"/></linearGradient><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue - 20},60%,45%)"/><stop offset="1" stop-color="hsl(${hue - 30},70%,25%)"/></linearGradient></defs><rect width="320" height="180" fill="url(#s)"/><circle cx="230" cy="70" r="22" fill="#fff6d0" opacity=".9"/><path d="M0 95 70 60l50 30 60-40 60 35 80-25v120H0z" fill="hsl(${hue},25%,40%)" opacity=".55"/><rect y="110" width="320" height="70" fill="url(#w)"/><path d="M0 125c40-8 60 8 100 0s60-8 100 0 80 8 120 0" stroke="#fff" stroke-opacity=".35" fill="none" stroke-width="2"/></svg>`);

  const wx = () => {
    const now = new Date();
    return {
      city: store.settings.city.name, temp: 19, feels: 18, humidity: 52, wind: 9, precip: 0, isDay: now.getHours() > 6 && now.getHours() < 19, label: 'Parcialmente nublado', icon: 'partly', code: 2, hi: 23, lo: 11, units: 'c', at: Date.now(), sunrise: `${d(0)}T07:02`, sunset: `${d(0)}T18:01`,
      hourly: Array.from({ length: 12 }, (_, i) => ({ t: new Date(now.getTime() + i * 3600e3).toISOString(), temp: 19 + Math.round(Math.sin(i / 3) * 3), icon: ['partly', 'sun', 'cloud', 'partly', 'rain'][i % 5], pop: [0, 0, 10, 20, 40][i % 5] })),
      daily: Array.from({ length: 6 }, (_, i) => ({ t: d(i), hi: 21 + (i % 3), lo: 10 + (i % 2), icon: ['partly', 'sun', 'rain', 'cloud', 'sun', 'storm'][i], label: '', pop: [10, 0, 60, 20, 0, 70][i] })),
    };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Demo Liquid: a few real songs and playlists from lukoffmon.github.io/LiquidBrush (covers load from there)
  const liq = (() => {
    const SITE = 'https://lukoffmon.github.io/LiquidBrush/';
    const T = [['Let It Happen', 'Tame Impala', 467, 4], ['Afterthought', 'Tame Impala', 243, 33], ['See You Again', 'Tyler, The Creator, Kali Uchis', 180, 12], ['Chlorine', 'Twenty One Pilots', 324, 22], ['Wait a Minute!', 'WILLOW', 196, 7], ['Mr. Vain', 'Culture Beat', 257, 21], ['Infrunami', 'Steve Lacy', 133, 18], ['Right Here', 'Chase Atlantic', 248, 39], ['We Fell in Love in October', 'girl in red', 184, 8], ['Livin\' la Vida Loca', 'Ricky Martin', 244, 30]]
      .map(([t, a, d, c], i) => ({ id: 'demo:' + i, t, a, d, c: `${SITE}covers/songs/song-${String(c).padStart(2, '0')}.jpg` }));
    const PL = [['sueno-pastel', 'Sueño Pastel', 2], ['cosmos-acido', 'Cosmos Ácido', 5], ['noche-de-perreo', 'Noche de Perreo', 7], ['clasicos', 'Clásicos Cromados', 9], ['indie', 'Indie de Ventana', 11], ['latino', 'Latino Líquido', 12]]
      .map(([id, name, c]) => ({ id, name, desc: '', cover: `${SITE}covers/cover-${String(c).padStart(2, '0')}-sm.jpg`, count: 40 + c * 7 }));
    const acc = { connected: false, name: '', lastSync: 0, syncing: false, error: '', favorites: 0, playlists: 0 };
    const st = { track: null, playing: false, time: 0, duration: 0, volume: 80, shuffle: false, repeat: 'off', hasPrev: false, hasNext: true, error: '', loading: false, ready: true };
    let queue = T.map((t) => t.id), qi = 0;
    const favs = new Set(['demo:0']); let rev = 0;
    const full = () => ({ ...st, q: `${rev}:${qi}`, fav: !!(st.track && acc.connected && favs.has(st.track.id)), account: { ...acc } });
    const push = () => emit('liquid', full());
    const go = (i) => { qi = (i + queue.length) % queue.length; const t = T.find((x) => x.id === queue[qi]); Object.assign(st, { track: t, time: 0, duration: t.d, playing: true }); if (media.playing) { media.playing = false; emit('media', media); } push(); };
    setInterval(() => { if (st.playing && st.track) { st.time += 1; if (st.time >= st.duration) go(qi + 1); else push(); } }, 1000);
    return {
      state: full,
      api: {
        state: async () => ({ ...st, account: { ...acc } }),
        async connect() { await sleep(900); Object.assign(acc, { connected: true, name: 'Invitado', lastSync: Math.floor(Date.now() / 1000), favorites: T.length, playlists: 2 }); push(); return { ...acc }; },
        async sync() { if (acc.connected) acc.lastSync = Math.floor(Date.now() / 1000); push(); return { ...acc }; },
        async disconnect() { Object.assign(acc, { connected: false, name: '', lastSync: 0, favorites: 0, playlists: 0 }); push(); return { ...acc }; },
        async cmd(c, arg) {
          if (c === 'toggle') c = st.playing ? 'pause' : 'play';
          if (c === 'play') { if (!st.track) go(0); else { st.playing = true; if (media.playing) { media.playing = false; emit('media', media); } push(); } }
          else if (c === 'pause') { st.playing = false; push(); }
          else if (c === 'next') go(qi + 1); else if (c === 'prev') { if (st.time > 3) { st.time = 0; push(); } else go(qi - 1); }
          else if (c === 'seek') { st.time = Math.max(0, +arg || 0); push(); } else if (c === 'volume') { st.volume = +arg; push(); }
          else if (c === 'shuffle') { st.shuffle = !st.shuffle; push(); } else if (c === 'repeat') { st.repeat = { off: 'all', all: 'one', one: 'off' }[st.repeat]; push(); }
          else if (c === 'eq') { st.eq = arg; push(); }
          else if (c === 'mix') { queue = T.map((t) => t.id).sort(() => Math.random() - 0.5); go(0); }
          return true;
        },
        home: async () => ({ ready: true, account: { ...acc }, mine: acc.connected ? [{ id: 'acc:fav', name: 'Tus favoritas', emoji: '♥', cover: T[0].c, count: T.length }, { id: 'acc:1', name: 'Para correr', emoji: 'ic:bolt', cover: T[2].c, count: 4 }] : [], playlists: PL, recent: st.track ? [st.track] : [] }),
        playlist: async (id) => { const p = PL.find((x) => x.id === id) || (String(id).startsWith('acc:') && { id, name: id === 'acc:fav' ? 'Tus favoritas' : 'Para correr', desc: '' }); return p ? { ...p, tracks: T } : null; },
        search: async (q) => { const w = String(q).toLowerCase(); return T.filter((t) => (t.t + ' ' + t.a).toLowerCase().includes(w)); },
        async jump(id) { const i = queue.indexOf(id, qi + 1); if (i < 0) return false; go(i); return true; },
        async playNext(id) { const cur = queue[qi]; if (!st.track) { go(queue.indexOf(id)); return true; } if (id !== cur) { queue = queue.filter((x) => x !== id); qi = queue.indexOf(cur); queue.splice(qi + 1, 0, id); } rev++; push(); return true; },
        async unqueue(id) { const i = queue.indexOf(id, qi + 1); if (i >= 0) queue.splice(i, 1); rev++; push(); return true; },
        async favorite(id, on) { if (on) favs.add(id); else favs.delete(id); push(); return on; },
        queue: async () => queue.slice(qi + 1).map((id) => T.find((t) => t.id === id)),
        async playTrack(id, ctx) { queue = (ctx && ctx.length ? ctx : [id]).filter((x) => T.some((t) => t.id === x)); go(Math.max(0, queue.indexOf(id))); return true; },
        async playPlaylist(_id, shuffle) { queue = T.map((t) => t.id); if (shuffle) queue.sort(() => Math.random() - 0.5); go(0); return true; },
        async playSearch(q) { const r = T.filter((t) => (t.t + ' ' + t.a).toLowerCase().includes(String(q).toLowerCase())); if (!r.length) return null; queue = r.map((t) => t.id); go(0); return r[0]; },
        open: async () => { window.open(SITE, '_blank'); return true; },
      },
    };
  })();

  const looks = window.SurfOS.lookHistory(() => store.settings, data, () => {}, (p) => { store.settings = clampS({ ...store.settings, ...p }); save(); emit('settings', store.settings); return store.settings; });
  window.surf = {
    demo: true,
    async getState() { return { settings: clampS(store.settings), defaults: { ...defaults, ...window.SurfX.OPT_DEFAULTS, dockStyle: 'floating' }, data, platform: { isWin: true, os: 'demo', version: '1.3.0', hotkey: 'Alt+Space', user: 'Invitado' }, tick: tickData(), media, liquid: liq.state() }; },
    async setSettings(p, restore) {
      // demo of «Colores de tu fondo»: a pink wallpaper's palette
      if (!restore) p = SurfOS.appearancePatch(store.settings, p);
      if (p.accentFromWindows && !restore) p = { ...p, accent: '#0078d4' };
      if (p.wallColors === true && !restore) p = { ...p, accent: '#e8789d', wallPalette: { accent: '#e8789d', surface: [24, 14, 18], panel: [32, 19, 24] } };
      store.settings = clampS({ ...store.settings, ...p }); save(); if ('lyrics' in p) setTimeout(() => emit('song', demoSong()), 50); return store.settings;
    },
    async resetSettings() { const keep = { pinned: store.settings.pinned, widgets: store.settings.widgets, recent: store.settings.recent }; store.settings = { ...defaults, ...keep }; save(); return store.settings; },
    async setData(k, v) { data[k] = v; return true; },
    liquid: liq.api, onLiquid: on('liquid'),
    onSettings: on('settings'), onTick: on('tick'), onMedia: on('media'), onSong: on('song'), onSense: on('sense'), onFlash: on('flash'),
    async songNow() { return { song: demoSong(), sense: { using: [], lang: 'es-MX' } }; }, async songRetry() { return true; }, onPanel: on('panel'), onPanelToggle: on('panelToggle'), onBlur: on('blur'), onToast: on('toast'), onHotkey: on('hotkey'),
    onMouseAt(cb) { window.__mouseAt = cb; }, ignoreMouse(v) { window.__ignoring = v; }, focus() {}, release() {}, ready() { window.__surfReady = true; }, reportError(m) { console.error('[surf]', m); },
    apps: {
      async importTaskbar() { return 0; },
      async list() { return APPS.map(({ icon, ...a }) => a); },
      async launch() { return true; }, async openWith() { return true; },
      async icon(k) { const a = APPS.find((x) => x.name === k.name); return a ? a.icon : null; },
      async focus() { return 'focused'; }, async close() { return true; }, async fromPath() { return null; }, async pick() { return null; },
    },
    onShelf: on('shelf'), onDownload: on('download'),
    files: {
      async drag() {},
      async search(q) { await sleep(60); const t = q.toLowerCase().replace('holiday', 'vacaciones'); return FILES.filter((f) => f.name.toLowerCase().includes(t)).slice(0, 7); },
      async thumb(p) { const f = FILES.find((x) => x.path === p); return f && /Video|Imagen/.test(f.kind) ? scene(190 + (p.length % 40)) : null; },
      async open() { return ''; }, async reveal() { return true; }, pathOf() { return ''; },
      async recent() { return FILES.slice(0, 6).map((f, i) => ({ ...f, mtime: Date.now() - (i + 1) * 47 * 60000 })); },
    },
    sys: {
      async brightness(v) { return v == null ? 70 : true; }, async displays() { return [{ id: 1, label: 'Pantalla 1', primary: true, size: '1920×1080' }]; }, async accent() { return '#0078d4'; },
      async power() { return false; }, async peekTaskbar() { return false; },
      async volume(v) { vol = v; tog.mute = false; return true; }, async mute(m) { tog.mute = m; return true; },
      async media(cmd) { if (cmd === 'toggle') media.playing = !media.playing; if (cmd === 'next') media = { ...media, title: 'Salt & Static', artist: 'Harbor Kids', position: 0 }; if (cmd === 'prev') media.position = 0; setTimeout(() => emit('media', media), 100); return true; },
      async seek(sec) { media = { ...media, position: sec, at: Date.now() }; emit('media', media); return true; }, async nextLang() { return true; },
      async toggles() { return { ...tog }; }, async toggle(id, v) { await sleep(120); if (['dnd', 'nightLight', 'hotspot'].includes(id)) return { ok: true, opened: true }; tog[id] = v; return { ok: true, value: v }; },
      async command() { return true; },
    },
    net: { async air() { return { aqi: 42, label: 'Buena', pm25: 8, uv: 5 }; }, async ping() { return 23; }, async ip() { return '192.168.1.42'; }, async weather() { return wx(); }, async geocode(q) { return [{ name: q.charAt(0).toUpperCase() + q.slice(1), region: 'Demo', lat: 0, lon: 0 }]; }, async rates(b) { const usd = { USD: 1, BTC: 1 / 96420, EUR: 0.92, MXN: 18.3, GBP: 0.79, JPY: 149.5, ARS: 980, COP: 4050, CLP: 940, BRL: 5.6, CAD: 1.37, PEN: 3.75 }; const base = usd[b] || 1; const rates = {}; for (const [k, v] of Object.entries(usd)) rates[k] = v / base; return { base: b, rates, date: 'demo' }; }, async update() { return { current: '1.1.1', latest: '1.2.0', newer: true, canInstall: false, size: 81e6, notes: '- Ejemplo de versión nueva\n- Se instala sola', url: 'https://github.com/LukOffMon/LKMLPR/releases' }; } },
    async clipHistory() { return ['https://lukoffmon.github.io/LKMLPR/surfbar/', 'Comprar boletos para el viernes', '4152 3133 0000 1234']; }, async clipClear() { return true; }, onClip() {},
    async openUrl(u) { window.open(u, '_blank', 'noopener'); return true; }, async clipRead() { return clip; }, async copy(t) { clip = String(t); try { await navigator.clipboard.writeText(t); } catch { /* ignore */ } return true; }, async notify() { return true; },
    async importCalendar() { return []; },
    care: {
      tweaks: async () => ({ ...TW }), setTweak: async (k, v) => { TW[k] = !!v; return true; }, flushDns: async () => true, restartExplorer: async () => true,
      async scan() { const I = (id, label, desc, bytes, files, after, o) => ({ id, label, desc, bytes, files, after, ...o }); return { items: [I('temp', 'Archivos temporales', 'Restos de apps e instaladores', 1.84e9, 3412, 'Revisa que ya no necesites estos archivos.'), I('chrome', 'Chrome', 'Caché de Chrome', 0, 0, '', { note: 'Cierra la app y vuelve a analizar.' }), I('discord', 'Discord', 'Caché de Discord', 4.6e8, 1290, 'La primera carga puede tardar más.'), I('crash', 'Volcados de errores', 'Memoria de apps que fallaron', 3.1e8, 6, 'Pierdes estos datos de diagnóstico.'), I('thumbs', 'Miniaturas', 'Vistas previas de Windows', 4.2e7, 12, 'Se vuelven a generar.', { safe: true }), I('npm', 'npm', 'Paquetes en caché', 9.2e8, 8120, 'Puede ser necesario descargarlos otra vez.', { dev: true }), I('installers', 'Instaladores en Descargas', '', 1.2e8, 1, '', { review: [{ id: 'r1', name: 'Setup-editor.exe', bytes: 1.2e8 }] })], recycle: { bytes: 6.4e8, items: 37 } }; },
      async clean() { return { freed: 2.19e9, removed: 3476, recycled: 0, skipped: 12, before: 171e9, after: 173.19e9 }; }, progress() {}, async cancel() {},
      async large() { return { items: [{ name: 'Vacaciones 4K.mp4', path: 'C:\\Users\\tú\\Videos\\Vacaciones 4K.mp4', bytes: 8.4e9 }, { name: 'Respaldo.zip', path: 'D:\\Respaldo.zip', bytes: 3.1e9 }] }; }, async show() {},
      async state() { return { turbo: TB, history: [{ id: 'h1', time: Date.now() - 864e5, label: 'Limpieza', freed: 1.2e9, before: 170e9, after: 171.2e9 }] }; }, async turbo(on) { TB = !!on; return true; }, async change() { return true; }, async undo() { return true; },
      async metrics() { return [{ name: 'Principal', cpu: .4, bytes: 9e7 }, { name: 'GPU', cpu: .6, bytes: 1.6e8 }, { name: 'Dock', cpu: .3, bytes: 8.4e7 }]; },
      async startup() { return [{ name: 'Discord', command: 'C:\\Users\\tú\\AppData\\Local\\Discord\\Update.exe --processStart Discord.exe', source: 'user', editable: true, enabled: true }, { name: 'Spotify', command: 'C:\\Users\\tú\\AppData\\Roaming\\Spotify\\Spotify.exe /minimized', source: 'user', editable: true, enabled: false }, { name: 'SecurityHealth', command: '%windir%\\system32\\SecurityHealthSystray.exe', source: 'machine', editable: false, enabled: true }]; },
      async setStartup() { return true; },
      async procs() { return [{ name: 'chrome', count: 23, memMB: 2140, cpu: 12.4, title: 'Google Chrome', protected: false }, { name: 'Code', count: 9, memMB: 980, cpu: 3.1, title: 'Visual Studio Code', protected: false }, { name: 'Discord', count: 5, memMB: 610, cpu: 0.8, title: 'Discord', protected: false }, { name: 'explorer', count: 1, memMB: 180, cpu: 0.1, title: '', protected: true }]; },
      async closeProc() { return 1; },
      async plans() { return { active: '381b4222-f694-41f0-9685-ff5bb260df2e', plans: [{ guid: '381b4222-f694-41f0-9685-ff5bb260df2e', name: 'Equilibrado', active: true }, { guid: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', name: 'Alto rendimiento' }] }; },
      async setPlan() { return true; },
      async disks() { return [{ letter: 'C:', total: 512e9, free: 171e9 }, { letter: 'D:', total: 1e12, free: 88e9 }]; },
      async usb() { return [{ letter: 'E:', label: 'KINGSTON', size: 32e9, free: 12e9 }]; },
      async eject() { return true; },
    },
    gadgets: (() => {
      let list = [];
      try { list = JSON.parse(localStorage.getItem('surfbar-demo-gadgets') || '[]'); } catch { list = []; }
      const save = () => { try { localStorage.setItem('surfbar-demo-gadgets', JSON.stringify(list)); } catch { /* private mode */ } };
      return {
        async list() { return list.slice(); },
        async add(type, opts) { const g = { id: Math.random().toString(36).slice(2, 10), type, x: 0, y: 0, size: 'm', top: false, opts: opts || {} }; list.push(g); save(); return g; },
        async remove(id) { list = list.filter((g) => g.id !== id); save(); return true; },
        async clear() { list = []; save(); return true; },
        async resize(id, size) { const g = list.find((x) => x.id === id); if (g) { g.size = size; save(); } return true; },
        async theme(name) { const before = list.slice(); list = SurfCore.deskLayout(name, { x: 0, y: 0, width: 1600, height: 700 }).map((g, i) => ({ ...g, id: 'd' + i, opts: {} })); save(); return before; },
        async replace(l) { list = Array.isArray(l) ? l.slice() : []; save(); return true; },
      };
    })(),
    onData: on('data'),
    // 1.14 (demo data): a day of Claude Code use
    claude: { async usage() { return { available: true, today: 1843000, todayCacheRead: 21400000, todayReplies: 212, last5h: 612000, last5hReplies: 71, models: [{ name: 'Opus 5.5', tokens: 1510000 }, { name: 'Sonnet 5.5', tokens: 333000 }], days: [420000, 0, 797000, 1210000, 83000, 960000, 1843000], lastAt: Date.now() - 4 * 60000 }; } },
    onCliRun: on('cli:run'),
    web: { async open(u) { if (u) window.open(u, '_blank', 'noopener'); return true; }, async list() { return { list: [{ id: 'firefox', name: 'Firefox' }, { id: 'chrome', name: 'Chrome' }, { id: 'edge', name: 'Edge' }], system: 'edge' }; }, async search(q) { const t = q.toLowerCase(); return SITES.filter((s) => (s.title + s.host).toLowerCase().includes(t)); } },
    __emit: emit, // demo only: lets the UI walkthrough fire main-process events (cli:run…)
    // 1.6 (demo data)
    tray: { async list() { return []; }, async click() { return true; } }, onTray() {},
    // demo infinite desktop: three windows that slide with the offset
    canvas: (() => {
      const base = [{ t: 'Firefox — Noticias', x: 120, y: 90, w: 900, h: 620 }, { t: 'Spotify', x: 1180, y: 160, w: 620, h: 520 }, { t: 'Notas', x: -820, y: 260, w: 560, h: 420 }];
      let ox = -640, oy = 0, cb = null;
      const tell = () => cb && cb({ x: ox, y: oy });
      setTimeout(tell, 800);
      return {
        async list() { return { x: ox, y: oy, screen: { x: 0, y: 0, width: 1920, height: 1080 }, wins: base.map((w) => ({ ...w, x: w.x + ox, y: w.y + oy })) }; },
        async center() { ox = 0; oy = 0; tell(); return true; },
        async go(dx, dy) { ox += dx; oy += dy; tell(); return true; },
        _on(f) { cb = f; },
      };
    })(),
    onCanvas(f) { this.canvas._on(f); },
    audio: {
      async devices() { return { out: [{ id: '{0.0.0.1}.{demo-a}', name: 'Audífonos', adapter: 'Auriculares USB', isDefault: true }, { id: '{0.0.0.1}.{demo-b}', name: 'Monitor', adapter: 'Audio HDMI', isDefault: false }], in: [{ id: '{0.0.1.1}.{demo-c}', name: 'Micrófono', adapter: 'Auriculares USB', isDefault: true }] }; },
      async setDefault() { return true; }, async mixer() { return [{ pid: 1, name: 'Música', path: '', volume: 80, muted: false, active: true }, { pid: 2, name: 'Navegador', path: '', volume: 100, muted: false, active: false }, { pid: -1, name: 'Sonidos del sistema', path: '', volume: 100, muted: false, system: true }]; },
      async mixerSet() { return 1; }, async mic() { return 70; },
    },
    devices: {
      async list() { return [{ id: 'PCI/DEMO/1', name: 'Tarjeta de video', cls: 'Display', status: 'OK', problem: 0 }, { id: 'USB/DEMO/2', name: 'Cámara web', cls: 'Camera', status: 'Error', problem: 28 }, { id: 'HID/DEMO/3', name: 'Teclado', cls: 'Keyboard', status: 'OK', problem: 0 }]; },
      async props(id) { return { id, Manufacturer: 'Demo', DriverVersion: '1.0.0', DriverDate: '2026-01-01' }; }, async open() { return true; },
      async bluetooth() { return [{ name: 'Audífonos', connected: true, battery: 80, le: false, id: '' }, { name: 'Mouse', connected: false, battery: null, le: true, id: '' }]; },
      async gpus() { return [{ name: 'Tarjeta de video', driver: '32.0', date: '2026-11-20', vram: 8e9, refresh: 144, status: 'OK', id: '' }]; }, async gpuTools() { return []; },
      async printers() { return [{ name: 'Impresora PDF', isDefault: true, offline: false, network: false }]; }, async setPrinter() { return true; }, async printerQueue() { return true; },
    },
    network: { async info() { return { name: 'Wi-Fi de casa', wifi: true, bars: 4, level: 'InternetAccess', metered: false, ifaces: [{ name: 'Wi-Fi', ip: '192.168.1.20', mac: '00:00:00:00:00:00' }] }; }, async wifi() { return { ok: true, list: [{ ssid: 'Wi-Fi de casa', bars: 4, secure: true, connected: true, ghz: 5 }, { ssid: 'Vecino', bars: 2, secure: true, connected: false, ghz: 2.4 }] }; }, async connect() { return { ok: true, status: 'Success' }; }, async disconnect() { return true; } },
    os: async (op, x, l) => { if (op === 'shelf') { if (x === 'add') SHELF = [...new Set([...SHELF, ...l])]; if (x === 'remove') SHELF = SHELF.filter((p) => !l.includes(p)); if (x === 'clear') SHELF = []; if (x) emit('shelf', SHELF); return FILES.filter((f) => SHELF.includes(f.path)); } if (op === 'folder') return { dir: '~\\Downloads', total: FILES.length, items: x === 'desktop' ? FILES.slice(3, 6) : FILES.map((f, i) => ({ ...f, size: 184000 * (i + 1), mtime: Date.now() - (i + 1) * 47 * 60000 })) }; if (op === 'shots') return Object.fromEntries(x.map((h, i) => [h, 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><rect width="400" height="240" fill="hsl(${(h * 47 + i * 60) % 360} 45% 24%)"/><rect width="400" height="26" fill="#0006"/><rect x="24" y="52" width="120" height="160" rx="8" fill="#fff2"/><rect x="164" y="52" width="212" height="70" rx="8" fill="#fff3"/><rect x="164" y="138" width="212" height="74" rx="8" fill="#fff1"/></svg>`)])); if (op === 'state') return { scenes: [{ name: 'Trabajo', n: 3 }], canUndoLook: !!data.lookBefore, displays: 2 }; if (op === 'exTweaks') return { ext: false, hidden: false, thispc: true, compact: false, checks: false, fullpath: false, recent: true, frequent: true, classicmenu: false }; if (op === 'look' || op === 'lookUndo') return looks.change(x); if (op === 'lookStep') return looks.undo(x); return true; },
    desk: { async plan() { return { moves: Array(14).fill(0), groups: { 'Imágenes': 6, Documentos: 3, PDF: 2, Instaladores: 2, Otros: 1 } }; }, async organize() { return 14; }, async undo() { return 14; }, async canUndo() { return 0; }, _v: { size: 'm', autoArrange: false, grid: true }, async view() { return { ...this._v, saved: !!this._saved }; }, async setView(v) { this._saved = this._saved || { ...this._v }; Object.assign(this._v, v); return { ...this._v }; }, async resetView() { if (!this._saved) return false; this._v = this._saved; this._saved = null; return true; } },
    gallery: { _m: [], async mine() { return this._m; }, async add(b) { const id = 'mine:' + String(this._m.length + 1).padStart(16, '0'); this._m.unshift({ id, thumb: URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })) }); return id; }, async art() { return true; }, async remove(id) { this._m = this._m.filter((x) => x.id !== id); return true; } },
    onGlass(cb) { setTimeout(() => cb({ url: null, screenW: innerWidth, screenH: innerHeight, offsetX: 0, offsetY: 0 }), 300); },
    async menuWidget() { return null; }, async usageBump() { return 1; }, async usageGet() { return { 'Visual Studio Code': 9, Navegador: 7, Música: 5, Chat: 3 }; }, async snippetsSet() { return true; }, onPinnedActivate() {},
    backup: { async list() { return copies; }, async now() { copies = [{ name: 'SurfBar demo.json', at: Date.now() }, ...copies]; return true; }, async restore() { return { settings: clampS(store.settings), data }; } },
    async known() { return { usage: 4, screen: 12, clip: 3, sites: [{ host: 'api.open-meteo.com', at: now0 }, { host: 'open.er-api.com', at: now0 - 6e5 }] }; }, async forget() { return {}; }, async putBack() { return true; }, async powerIn(cmd) { return !!cmd; }, onPowerSoon() {},
    async dataExport() { return null; }, async dataImport() { return null; }, async dataResetAll() { return store.settings; }, async openLog() { return true; },
    async diagnostics() { return { version: '1.3.0', electron: '33.4.11', helper: true, tickAvgMs: 38, tickMaxMs: 120, memoryMB: 142, uptimeMin: 37, taskbarHidden: true }; },
    async changelog() { return { version: '1.3.0', text: '### Demo\n- **Mejora** de ejemplo\n- Otra mejora' }; }, async menuApp() { return null; }, async menuDock() { return 'settings'; }, async hide() { return true; },
  };
  setInterval(() => emit('tick', tickData()), 1000);
  setInterval(() => { if (media.playing) { media.position = (media.position + 2) % media.duration; } emit('media', media); }, 2000);
})();
