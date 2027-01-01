/* SurfBar 3.0: the parts that make Windows feel like another system. Pure data and math, shared by the main
   process, the dock, the settings and the tests: complete looks, window tiling and what you can type. */
(function (root) {
  'use strict';
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------- complete looks («sistemas»)
  // s: dock settings · os: windows, top bar and corners · pic: a picture of SurfBar's own gallery
  const LOOKS = {
    abismo: { name: 'Abismo', desc: 'Azul profundo, cristal y bordes vivos', pic: 'art:seda-azul', s: { accent: '#4da3ff', theme: 'dark', radius: 70, opacity: 72, dockSize: 80, dockStyle: 'floating' }, os: { bar: 'glass', borders: true, corners: 'round', gap: 10 } },
    duna: { name: 'Duna', desc: 'Arena cálida y mucha calma', pic: 'art:dunas-brasa', s: { accent: '#e8975a', theme: 'dark', radius: 100, opacity: 78, dockSize: 76, dockStyle: 'floating' }, os: { bar: 'clear', borders: true, corners: 'round', gap: 14 } },
    lino: { name: 'Lino', desc: 'Claro, plano y de papel', pic: 'art:seda-blanca', s: { accent: '#3f6f5f', theme: 'light', radius: 34, opacity: 94, dockSize: 74, dockStyle: 'floating' }, os: { bar: 'solid', borders: false, corners: 'small', gap: 8 } },
    onix: { name: 'Ónix', desc: 'Negro puro, líneas rectas, sin adornos', pic: 'art:papel-negro', s: { accent: '#d9dde5', theme: 'dark', radius: 0, opacity: 100, dockSize: 64, dockStyle: 'docked' }, os: { bar: 'solid', borders: true, corners: 'square', gap: 0 } },
    violeta: { name: 'Violeta', desc: 'Un horizonte de noche en morado', pic: 'art:orbita-violeta', s: { accent: '#a78bfa', theme: 'dark', radius: 85, opacity: 66, dockSize: 82, dockStyle: 'floating' }, os: { bar: 'glass', borders: true, corners: 'round', gap: 12 } },
    bosque: { name: 'Bosque', desc: 'Verdes hondos para concentrarse', pic: 'art:papel-bosque', s: { accent: '#6fcf97', theme: 'dark', radius: 50, opacity: 84, dockSize: 74, dockStyle: 'floating' }, os: { bar: 'glass', borders: true, corners: 'round', gap: 8 } },
    coral: { name: 'Coral', desc: 'Encendido, redondo y con energía', pic: 'art:papel-coral', s: { accent: '#ff7d6b', theme: 'dark', radius: 100, opacity: 80, dockSize: 88, dockStyle: 'floating' }, os: { bar: 'clear', borders: true, corners: 'round', gap: 12 } },
    carta: { name: 'Carta marina', desc: 'Curvas de nivel y tinta azul', pic: 'art:relieve-mar', s: { accent: '#5fd0c5', theme: 'dark', radius: 20, opacity: 90, dockSize: 70, dockStyle: 'docked' }, os: { bar: 'solid', borders: true, corners: 'small', gap: 6 } },
    niebla: { name: 'Niebla', desc: 'Gris azulado, suave y silencioso', pic: 'art:cumbres-niebla', s: { accent: '#7f9cc0', theme: 'light', radius: 60, opacity: 80, dockSize: 78, dockStyle: 'floating' }, os: { bar: 'glass', borders: false, corners: 'round', gap: 10 } },
    bauhaus: { name: 'Bauhaus', desc: 'Formas, pastel y descaro', pic: 'art:arcos-pastel', s: { accent: '#e0567a', theme: 'light', radius: 12, opacity: 96, dockSize: 80, dockStyle: 'floating' }, os: { bar: 'solid', borders: true, corners: 'square', gap: 10 } },
  };

  const COLOR_KEYS = ['accent', 'colorSource', 'wallColors', 'wallPalette', 'accentFromWindows', 'dailyAccent'];
  const LOOK_KEYS = [...COLOR_KEYS, 'theme', 'dayTheme', 'radius', 'opacity', 'dockSize', 'dockStyle', 'wallpaper'];
  const matches = (s, values) => Object.entries(values).every(([k, v]) => s[k] === v);
  const background = w => !w.enabled ? 'photo' : w.style;
  function chooseWall(w, change) {
    // Disabled legacy wallpapers remember dormant layers. Don't wake them when selecting a picture.
    const next = { ...w, ...(!w.enabled && { style: 'photo', clock: false, viz: false }), ...change };
    next.enabled = next.style !== 'photo' || next.clock || next.viz;
    return next;
  }
  function deriveLook(s) {
    const exact = Object.keys(LOOKS).find(id => {
      const l = LOOKS[id];
      return matches(s, l.s) && matches(s.os, l.os) && background(s.wallpaper) === 'gallery' &&
        s.wallpaper.pic === l.pic && !s.dayTheme && !s.dailyAccent && !s.wallColors && !s.accentFromWindows;
    });
    return { exact: exact || '', last: exact || (has(LOOKS, s.os.look) ? s.os.look : '') };
  }
  const themeColor = s => LOOKS[deriveLook(s).last]?.s.accent || '#3d8bff';
  function sourcePatch(source) {
    return { colorSource: source, wallColors: source === 'wall', accentFromWindows: source === 'windows', dailyAccent: source === 'daily',
      ...(source !== 'wall' && { wallPalette: null }) };
  }
  function migrateLook(s) {
    // Keep the displayed accent and wallpaper. Old look IDs only tell us which theme to return to.
    const source = s.wallColors ? 'wall' : s.dailyAccent ? 'daily' : s.accentFromWindows ? 'windows' :
      ['theme', 'own'].includes(s.colorSource) ? s.colorSource : s.accent === themeColor(s) ? 'theme' : 'own';
    return { ...s, ...sourcePatch(source), wallPalette: s.wallPalette };
  }
  function appearancePatch(s, p) {
    const out = { ...p };
    if ('theme' in p && !('dayTheme' in p)) out.dayTheme = false;
    const source = p.colorSource || (p.wallColors ? 'wall' : p.dailyAccent ? 'daily' : p.accentFromWindows ? 'windows' :
      'accent' in p || p.dailyAccent === false && s.dailyAccent || p.wallColors === false && s.wallColors ||
      p.accentFromWindows === false && s.accentFromWindows ? 'own' : '');
    if (source) {
      Object.assign(out, sourcePatch(source));
      if (source === 'theme' && !('accent' in p)) out.accent = themeColor(s);
    }
    return out;
  }
  function lookPatch(id, s) {
    const l = has(LOOKS, id) && LOOKS[id]; if (!l) return null;
    // Visibility has its own controls. Even false can be an explicit choice.
    return { ...l.s, ...sourcePatch('theme'), dayTheme: false,
      wallpaper: chooseWall(s.wallpaper, { style: 'gallery', pic: l.pic }),
      os: { ...s.os, ...l.os, look: id } };
  }
  function lookSnapshot(s) {
    return Object.fromEntries([...LOOK_KEYS, 'os'].map(k => [k, s[k]]));
  }
  function lookRestore(snap, s, applied = lookPatch(s.os.look, snap), step = false) {
    if (!applied) return {};
    if (!snap.colorSource) snap = { dayTheme: false, wallPalette: null, ...migrateLook(snap) };
    const patch = {}, os = { ...s.os }, wallpaper = { ...s.wallpaper };
    // A source and its output, and a picture and its mode, must each travel together.
    const restore = (keys, now = s, was = snap, left = applied, dest = patch) => {
      if (keys.every(k => JSON.stringify(now[k]) === JSON.stringify(left[k])))
        for (const k of keys) if (has(was, k)) dest[k] = was[k];
    };
    restore(COLOR_KEYS);
    restore(['theme', 'dayTheme']);
    for (const k of ['radius', 'opacity', 'dockSize', 'dockStyle']) restore([k]);
    for (const k of ['bar', 'borders', 'corners', 'gap']) restore([k], s.os, snap.os, applied.os, os);
    os.look = step ? snap.os.look : '';
    restore(['style', 'pic'], s.wallpaper, snap.wallpaper, applied.wallpaper, wallpaper);
    for (const k of ['clock', 'viz']) restore([k], s.wallpaper, snap.wallpaper, applied.wallpaper, wallpaper);
    wallpaper.enabled = wallpaper.style === snap.wallpaper.style && wallpaper.pic === snap.wallpaper.pic &&
      wallpaper.clock === snap.wallpaper.clock && wallpaper.viz === snap.wallpaper.viz ? snap.wallpaper.enabled :
      wallpaper.style !== 'photo' || wallpaper.clock || wallpaper.viz;
    return { ...patch, os, wallpaper };
  }
  function lookHistory(get, data, save, update) {
    const steps = new Map();
    let token = 0;
    function change(id) {
      const s = get(), prior = data.lookBefore, before = lookSnapshot(s);
      if (!id && !prior) throw new Error('Ya tienes tu propio aspecto');
      const patch = id ? lookPatch(id, s) : lookRestore(prior, s);
      if (!patch) throw new Error('Ese tema no existe');
      // Carry edits made between themes into the personal baseline.
      data.lookBefore = id ? (prior ? lookSnapshot({ ...s, ...lookRestore(prior, s) }) : before) : null;
      save();
      const settings = update(patch);
      steps.set(++token, { before, prior, after: lookSnapshot(settings) });
      if (steps.size > 30) steps.delete(steps.keys().next().value);
      return { settings, token };
    }
    function undo(key) {
      const entry = steps.get(key);
      if (!entry || key !== [...steps.keys()].pop()) return null;
      steps.delete(key);
      data.lookBefore = entry.prior; save();
      return update(lookRestore(entry.before, get(), entry.after, true));
    }
    return { change, undo };
  }

  const taskbarRefused = (replace, state, testing) => !!replace && !testing && Number.isInteger(state?.state) && !(state.state & 1);

  // ---------------------------------------------------------------- settings
  const CORNER_ACTIONS = { '': 'Nada', overview: 'Vista general', launcher: 'Lanzador', files: 'Archivos', desktop: 'Mostrar el escritorio', rest: 'Pantalla de descanso', lock: 'Bloquear' };
  const OS_DEFAULTS = {
    topbar: false, bar: 'glass', barTitle: true, barMusic: true, barStats: false, barButtons: false,
    borders: false, borderQuiet: true, titlebars: false, corners: 'default', gap: 8, exGlass: 100, noBorder: false, backGlass: 100,
    winE: false, filesHere: true, tileKeys: true, corner: { tl: '', tr: '', bl: '', br: '' },
    rest: 0, restMusic: true, splash: false, chime: false, look: '',
  };
  function sanitizeOs(x) {
    const o = { ...OS_DEFAULTS, ...(x && typeof x === 'object' && !Array.isArray(x) ? x : {}) }, out = {};
    for (const k of Object.keys(OS_DEFAULTS)) if (typeof OS_DEFAULTS[k] === 'boolean') out[k] = typeof o[k] === 'boolean' ? o[k] : OS_DEFAULTS[k];
    const n = (v, a, b, d) => (Number.isFinite(v) ? clamp(Math.round(v), a, b) : d);
    out.bar = ['glass', 'solid', 'clear'].includes(o.bar) ? o.bar : 'glass';
    out.corners = ['default', 'square', 'round', 'small'].includes(o.corners) ? o.corners : 'default';
    out.gap = n(o.gap, 0, 40, 8); out.exGlass = n(o.exGlass, 60, 100, 100); out.backGlass = n(o.backGlass, 60, 100, 100); out.rest = n(o.rest, 0, 120, 0);
    out.look = has(LOOKS, o.look) ? o.look : '';
    const c = o.corner && typeof o.corner === 'object' ? o.corner : {};
    out.corner = {}; for (const k of ['tl', 'tr', 'bl', 'br']) out.corner[k] = Object.prototype.hasOwnProperty.call(CORNER_ACTIONS, c[k]) ? c[k] : '';
    return out;
  }

  // ---------------------------------------------------------------- window tiling
  // [x, y, w, h] as fractions of the work area
  const T3 = 1 / 3, TILES = {
    left: ['Mitad izquierda', [0, 0, .5, 1]], right: ['Mitad derecha', [.5, 0, .5, 1]], top: ['Mitad de arriba', [0, 0, 1, .5]], bottom: ['Mitad de abajo', [0, .5, 1, .5]],
    tl: ['Esquina superior izquierda', [0, 0, .5, .5]], tr: ['Esquina superior derecha', [.5, 0, .5, .5]], bl: ['Esquina inferior izquierda', [0, .5, .5, .5]], br: ['Esquina inferior derecha', [.5, .5, .5, .5]],
    third1: ['Primer tercio', [0, 0, T3, 1]], third2: ['Tercio central', [T3, 0, T3, 1]], third3: ['Último tercio', [2 * T3, 0, T3, 1]],
    two1: ['Dos tercios a la izquierda', [0, 0, 2 * T3, 1]], two2: ['Dos tercios a la derecha', [T3, 0, 2 * T3, 1]],
    center: ['Centrada', [.17, .09, .66, .82]], reading: ['Columna de lectura', [.29, 0, .42, 1]], full: ['Pantalla completa con margen', [0, 0, 1, 1]],
  };
  // the same key again: half, a third, two thirds
  const CYCLE = { left: ['left', 'third1', 'two1'], right: ['right', 'third3', 'two2'] };
  function rectOf(f, work, gap) {
    const g = gap || 0, x0 = work.x + g / 2, y0 = work.y + g / 2, W = work.w - g, H = work.h - g;
    const l = Math.round(x0 + f[0] * W + g / 2), t = Math.round(y0 + f[1] * H + g / 2);
    return { x: l, y: t, w: Math.round(x0 + (f[0] + f[2]) * W - g / 2) - l, h: Math.round(y0 + (f[1] + f[3]) * H - g / 2) - t };
  }
  const near = (a, b, t = 6) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= t);
  function tileRect(id, work, gap, now) {
    if (!has(TILES, id)) return null;
    const c = CYCLE[id];
    if (c && now) { const i = c.findIndex((k) => near(rectOf(TILES[k][1], work, gap), now)); if (i >= 0) id = c[(i + 1) % c.length]; }
    return rectOf(TILES[id][1], work, gap);
  }
  // Every window at once. 'main': the first one big on the left, the rest stacked. 'grid': even cells. 'cols': columns.
  const ARRANGE = { grid: 'Cuadrícula', main: 'Principal y pila', cols: 'Columnas' };
  function arrange(kind, n, work, gap) {
    const f = [];
    if (n < 1) return [];
    if (n === 1) f.push([0, 0, 1, 1]);
    else if (kind === 'cols') for (let i = 0; i < n; i++) f.push([i / n, 0, 1 / n, 1]);
    else if (kind === 'main') { f.push([0, 0, .6, 1]); for (let i = 1; i < n; i++) f.push([.6, (i - 1) / (n - 1), .4, 1 / (n - 1)]); }
    else {
      const cols = Math.ceil(Math.sqrt(n * (work.w >= work.h ? 1 : .5))), rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - cols * (rows - 1) : cols; f.push([(i % cols) / inRow, r / rows, 1 / inRow, 1 / rows]); }
    }
    return f.map((x) => rectOf(x, work, gap));
  }
  // the same spot, proportionally, on another screen
  function moveToWork(r, from, to) { return { x: Math.round(to.x + (r.x - from.x) / from.w * to.w), y: Math.round(to.y + (r.y - from.y) / from.h * to.h), w: Math.round(r.w / from.w * to.w), h: Math.round(r.h / from.h * to.h) }; }
  // which open window belongs to each saved one: same app, the closest title first; each window used once
  function matchScene(saved, open) {
    const left = open.slice(), out = [];
    for (const pass of [0, 1]) for (const s of saved) {
      if (out.some((o) => o.saved === s)) continue;
      const i = left.findIndex((w) => w.path.toLowerCase() === s.path.toLowerCase() && (pass || w.title === s.title));
      if (i >= 0) out.push({ saved: s, win: left.splice(i, 1)[0] });
    }
    return out;
  }
  // #rrggbb as Windows stores it (0x00BBGGRR)
  const colorRef = (hex) => { const n = parseInt(String(hex).slice(1), 16); return ((n & 255) << 16) | (n & 0xff00) | (n >> 16); };
  const ink = (hex) => { const n = parseInt(String(hex).slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 140 ? '#101318' : '#ffffff'; };
  function windowStyle(os, accent, active) {
    // -2: no border at all (Windows 11). Your color, when it is on, still marks the active window
    return { border: os.borders && active ? colorRef(accent) : os.noBorder ? -2 : !os.borders ? -1 : os.borderQuiet ? colorRef('#3a4152') : colorRef(accent), caption: os.titlebars && active ? colorRef(accent) : -1, text: os.titlebars && active ? colorRef(ink(accent)) : -1 };
  }
  const CORNER_ID = { default: 0, square: 1, round: 2, small: 3 };

  // ---------------------------------------------------------------- launcher: apps by kind, from their names
  const CATS = [
    ['Internet', /chrome|firefox|edge|opera|brave|vivaldi|browser|navegador|thunderbird|outlook|mail|correo/],
    ['Hablar', /discord|whatsapp|telegram|slack|teams|zoom|skype|messenger|signal|meet/],
    ['Música y video', /spotify|vlc|music|musica|reproductor|media|video|obs|audacity|itunes|netflix|youtube|audio|sound|podcast|premiere|capcut|davinci/],
    ['Crear', /photoshop|illustrator|figma|blender|paint|gimp|inkscape|krita|canva|lightroom|indesign|fotos|photos|camera|camara|clip studio|affinity|after effects|express|firefly/],
    ['Juegos', /steam|epic|game|juego|xbox|riot|minecraft|roblox|battle|ubisoft|gog|playnite|ea app|nintendo/],
    ['Programar', /code|studio|git|python|node|terminal|powershell|docker|jetbrains|postman|idle|visual|unity|unreal|godot|claude|cursor|simbolo del sistema/],
    ['Trabajar', /word|excel|powerpoint|onenote|office|notion|obsidian|acrobat|pdf|bloc de notas|notepad|calendar|calendario|libreoffice|access|publisher|drive|notas|to do/],
  ];
  function category(name) { const n = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); const c = CATS.find(([, re]) => re.test(n)); return c ? c[0] : 'Sistema y más'; }

  // ---------------------------------------------------------------- what you can type
  const TILE_WORDS = [
    [/^(?:ventana )?(?:a la )?(?:mitad )?izquierda$/, 'left'], [/^(?:ventana )?(?:a la )?(?:mitad )?derecha$/, 'right'], [/^(?:ventana )?(?:mitad )?(?:de )?arriba$/, 'top'], [/^(?:ventana )?(?:mitad )?(?:de )?abajo$/, 'bottom'],
    [/^esquina (?:superior|de arriba) izquierda$/, 'tl'], [/^esquina (?:superior|de arriba) derecha$/, 'tr'], [/^esquina (?:inferior|de abajo) izquierda$/, 'bl'], [/^esquina (?:inferior|de abajo) derecha$/, 'br'],
    [/^(?:primer tercio|tercio izquierdo)$/, 'third1'], [/^(?:segundo tercio|tercio central)$/, 'third2'], [/^(?:ultimo tercio|tercer tercio|tercio derecho)$/, 'third3'], [/^dos tercios(?: (?:a la )?izquierda)?$/, 'two1'], [/^dos tercios (?:a la )?derecha$/, 'two2'],
    [/^(?:centrar ventana|centra la ventana|ventana (?:centrada|al centro))$/, 'center'], [/^(?:columna de lectura|modo lectura|ventana de lectura)$/, 'reading'], [/^(?:ventana completa|ventana grande|llenar pantalla)$/, 'full'],
  ];
  function commands(raw, q, push, ctx) {
    const act = (op, arg, icon, title, sub, primary, more) => push({ key: `os:${op}:${typeof arg === 'object' ? JSON.stringify(arg) : arg == null ? '' : arg}`, type: 'os', op, arg, icon, title, sub, primary, direct: true, ...(more || {}) });
    let m;
    if (/^(archivos|explorador|mis archivos|explorador de archivos|abrir archivos|files|file explorer)$/.test(q)) act('files', null, 'folder', 'Abrir Archivos', 'El explorador de SurfBar', 'Abrir');
    if ((m = raw.match(/^\s*(?:abre |abrir |ir a )?([a-z]:\\[^<>"|?*]*)\s*$/i))) act('files', m[1], 'folder', `Abrir ${m[1]}`, 'En Archivos', 'Abrir');
    if (/^(lanzador|todas las apps|todas mis apps|launchpad|launcher|cajon de apps)$/.test(q)) act('launcher', null, 'icons', 'Lanzador', 'Todas tus apps a pantalla completa', 'Abrir');
    if (/^(vista general|mis ventanas|ver ventanas|ventanas abiertas|overview|expose|mission control)$/.test(q)) act('overview', null, 'desktop', 'Vista general', 'Todas tus ventanas a la vista', 'Abrir');
    if (/^(pantalla de descanso|protector de pantalla|salvapantallas|descansar pantalla|modo reposo visual|screensaver)$/.test(q)) act('rest', null, 'moon', 'Pantalla de descanso', 'La hora y un fondo de tu galería', 'Empezar');
    if (/^(sistema y ventanas|ajustes de ventanas)$/.test(q)) push({ key: 'os:windows', type: 'openSettings', section: 'os', icon: 'brush', title: 'Ventanas', sub: 'Barra superior, Archivos y esquinas', primary: 'Abrir', direct: true });
    if (/^(tema y fondo|fondo y color|temas completos|sistemas|sistema nuevo|estilos de sistema|cambiar de sistema|look|looks|aspecto|aspecto del sistema|estilos)$/.test(q)) push({ key: 'os:tab', type: 'openSettings', section: 'look', icon: 'spark', title: 'Tema y fondo', sub: 'Temas, fondo y color', primary: 'Abrir', direct: true });
    if ((m = q.match(/^(?:tema|sistema|aspecto|look|estilo)\s+(.{3,})$/))) for (const [id, l] of Object.entries(LOOKS)) if (norm(l.name).startsWith(m[1])) act('look', id, 'spark', `Tema «${l.name}»`, l.desc, 'Poner', { done: `Tema «${l.name}»` });
    if (/^(volver a mi aspecto|mi aspecto|aspecto anterior|quitar sistema|deshacer sistema|como estaba)$/.test(q)) act('lookUndo', null, 'undo', 'Volver a mi aspecto', 'Conserva tus cambios posteriores', 'Volver');
    if ((m = q.match(/^(?:(mostrar|poner|pon|activa|activar|quitar|quita|ocultar|oculta|desactiva) (?:la )?)?barra superior$/))) { const on = m[1] ? !/^(quit|ocult|desact)/.test(m[1]) : !((ctx.settings || {}).os || {}).topbar; act('set', { topbar: on }, 'up', on ? 'Poner la barra superior' : 'Quitar la barra superior', 'App activa, hora y estado arriba de la pantalla', on ? 'Poner' : 'Quitar'); }
    for (const [re, id] of TILE_WORDS) if (re.test(q)) act('tile', id, 'widget', TILES[id][0], 'Acomoda la ventana activa', 'Acomodar');
    if (/^(acomodar ventanas|acomoda (?:mis |las )?ventanas|mosaico|organizar ventanas|organiza (?:mis |las )?ventanas|cuadricula de ventanas)$/.test(q)) for (const k of Object.keys(ARRANGE)) act('arrange', k, 'widget', `Acomodar todas: ${ARRANGE[k].toLowerCase()}`, 'Las ventanas de esta pantalla', 'Acomodar');
    if (/^(ventanas|acomodar ventana|panel de ventanas|disposicion|zonas de ventanas)$/.test(q)) push({ key: 'panel:tiles', type: 'panel', panel: 'tiles', icon: 'widget', title: 'Acomodar ventanas', sub: 'Mitades, tercios, cuadrícula y escenas', primary: 'Abrir', direct: true });
    if (/^(deshacer ventanas|deshacer acomodo|regresar ventanas)$/.test(q)) act('untile', null, 'undo', 'Deshacer el último acomodo', 'Las ventanas vuelven a donde estaban', 'Deshacer');
    if (/^(minimiza(?:r)? las demas|solo esta ventana|enfocar ventana|minimizar otras)$/.test(q)) act('only', null, 'target', 'Dejar solo esta ventana', 'Minimiza las demás', 'Minimizar');
    if (/^(ventana (?:siempre )?encima|siempre encima|fijar ventana|fija (?:la|esta) ventana|soltar ventana|always on top)$/.test(q)) act('pin', null, 'pin', 'Fijar o soltar la ventana encima de todo', 'La ventana activa', 'Cambiar');
    if (/^(siguiente monitor|otra pantalla|mover a (?:la )?otra pantalla|cambiar de monitor)$/.test(q)) act('monitor', null, 'desktop', 'Mover la ventana a la otra pantalla', 'Conserva su lugar', 'Mover');
    if ((m = q.match(/^(?:transparencia|opacidad)(?: de(?: la)?)? ventana (\d{2,3}) ?%?$/))) { const v = clamp(+m[1], 30, 100); act('fade', v, 'drop', `Ventana activa al ${v}%`, v === 100 ? 'Vuelve a ser opaca' : 'Se ve lo que hay detrás', 'Aplicar'); }
    if ((m = raw.match(/^\s*guarda(?:r)?\s+(?:mis\s+|las\s+)?ventanas(?:\s+(?:como\s+)?(.{1,30}))?\s*$/i))) { const n = (m[1] || 'Mi escena').trim(); act('sceneSave', n, 'import', `Guardar las ventanas como «${n}»`, 'Qué app va en cada lugar', 'Guardar'); }
    if ((m = raw.match(/^\s*(?:restaura(?:r)?\s+(?:mis\s+|las\s+)?ventanas|escena)\s+(.{1,30})\s*$/i))) act('sceneApply', m[1].trim(), 'widget', `Restaurar la escena «${m[1].trim()}»`, 'Cada ventana a su lugar', 'Restaurar');
  }
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  // Archivos: the families its filter chips use, and the folders «Ordenar por tipo» makes
  const FAMILY = { Imagen: 'Imágenes', Video: 'Videos', Audio: 'Música', PDF: 'Documentos', Documento: 'Documentos', 'Hoja de cálculo': 'Documentos', 'Presentación': 'Documentos', 'Archivo comprimido': 'Comprimidos', Programa: 'Programas', Carpeta: 'Carpetas' };
  const familyOf = (kind) => FAMILY[kind] || 'Otros';
  // two folders side by side: what one has and the other lacks, or holds in another version (copies keep their date to 2 s)
  function compareFolders(mine, other) {
    const by = new Map(other.map((i) => [i.name.toLowerCase(), i])), missing = [], different = [];
    for (const i of mine) { const o = by.get(i.name.toLowerCase()); if (!o) missing.push(i.path); else if (i.dir !== o.dir || !i.dir && (i.size !== o.size || Math.abs(i.mtime - o.mtime) > 2000)) different.push(i.path); }
    return { missing, different };
  }

  // What you type in Archivos' search box: words of the name, plus tipo: mas: menos: desde: dentro:
  const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const SINCE = { hoy: 1, semana: 7, mes: 31, ano: 366 };
  function parseSearch(text) {
    const o = { words: [], type: '', min: 0, max: 0, days: 0, inside: '', any: false };
    const rest = String(text || '').replace(/(^|\s)(tipo|m[aá]s|menos|desde|dentro|ext|antes|despu[eé]s):(?:"([^"]*)"?|(\S*))/giu, (_, sp, key, quoted, bare) => {
      const k = plain(key), raw = (quoted !== undefined ? quoted : bare) || '', v = plain(raw).trim(); if (!v) return ' ';
      if (k === 'tipo') o.type = v.replace(/^\./, '').replace(/s$/, '');
      else if (k === 'ext') o.ext = v.replace(/^\./, '');
      else if (k === 'antes' || k === 'despues') {
        const date = new Date(v + 'T00:00:00');
        if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(date)) o[k === 'antes' ? 'before' : 'after'] = +date;
      }
      else if (k === 'desde') o.days = SINCE[v] || (/^\d+d?$/.test(v) ? parseInt(v, 10) : 0);
      else if (k === 'dentro') o.inside = v;
      else { const m = v.match(/^(\d+(?:[.,]\d+)?)(kb|mb|gb)?$/); if (m) o[k === 'mas' ? 'min' : 'max'] = +m[1].replace(',', '.') * { kb: 1e3, mb: 1e6, gb: 1e9 }[m[2] || 'mb']; }
      return ' ';
    });
    o.words = plain(rest).split(/\s+/).filter(Boolean); o.any = !!(o.words.length || o.type || o.min || o.max || o.days || o.inside || o.ext || o.before || o.after); return o;
  }
  // everything but «dentro:», which needs the file itself. `i`: { name, kind, dir, size, mtime }
  function matchesSearch(o, i, now = Date.now()) {
    const n = plain(i.name); if (!o.words.every((w) => n.includes(w))) return false;
    if (o.ext && (i.dir || !n.endsWith('.' + o.ext)) || o.before && i.mtime >= o.before || o.after && i.mtime < o.after) return false;
    if (o.type && !(plain(i.kind).startsWith(o.type) || plain(familyOf(i.kind)).startsWith(o.type) || (!i.dir && n.endsWith('.' + o.type)))) return false;
    if ((o.min || o.max || o.inside) && i.dir) return false;
    return !(o.min && i.size < o.min) && !(o.max && i.size > o.max) && !(o.days && now - i.mtime > o.days * 864e5);
  }

  const API = { parseSearch, matchesSearch, familyOf, compareFolders, LOOKS, LOOK_KEYS, background, chooseWall, deriveLook, migrateLook, appearancePatch, lookHistory, taskbarRefused, lookPatch, lookSnapshot, lookRestore, OS_DEFAULTS, CORNER_ACTIONS, sanitizeOs, TILES, tileRect, rectOf, ARRANGE, arrange, moveToWork, matchScene, colorRef, ink, windowStyle, CORNER_ID, category, CATS: [...CATS.map((c) => c[0]), 'Sistema y más'], commands };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.SurfOS = API;
})(this);
