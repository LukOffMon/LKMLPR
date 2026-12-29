/* 9.1: one list of options and one list of phrases. Validation (store.js), the rows in Settings, the search,
   Help and the tests all read them from here, so adding one is a single line. Pure: no DOM and no Electron. */
(function (root, factory) {
  const X = factory();
  if (typeof module === 'object' && module.exports) module.exports = X; else root.SurfX = X;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const flat = (s) => String(s || '').normalize('NFC').replace(/[\u00C0-\u024F]/g, (c) => c.normalize('NFD')[0]); // same length as the original
  const low = (s) => flat(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const toNum = (s) => parseFloat(String(s).replace(/,/g, ''));
  const fmt = (n, d = 2) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: d }).format(n);
  const money = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function rnd(n) { const b = new Uint32Array(1), top = Math.floor(4294967296 / n) * n; do { globalThis.crypto.getRandomValues(b); } while (b[0] >= top); return b[0] % n; }

  // ------------------------------------------------------------------ options
  // k key · d default · o choices | r [min, max, step, unit] | neither: a switch · tab/sect where it is shown · w other words for the search
  const OPTIONS = [
    { k: 'dayTheme', d: false, tab: 'look', sect: 'Cambia solo', t: 'Claro de día, oscuro de noche', s: 'Claro de 7 a 19 h. Si eliges un tema a mano, se apaga', w: 'tema automatico hora modo oscuro' },
    { k: 'dailyAccent', d: false, tab: 'look', sect: 'Cambia solo', t: 'Un color distinto cada día', s: 'Doce tonos que se turnan. Si eliges un color a mano, se apaga', w: 'acento aleatorio' },
    { k: 'dockGap', d: 7, r: [0, 40, 1, ' px'], tab: 'appearance', sect: 'Tamaño y lugar', t: 'Separación del borde', s: 'Cuánto flota la barra sobre el borde de la pantalla', w: 'margen distancia' },
    { k: 'dockPlate', d: true, tab: 'appearance', sect: 'Color y forma', t: 'Fondo de la barra', s: 'Apagado, solo se ven tus iconos y widgets', w: 'transparente sin fondo invisible' },
    { k: 'dockMaterial', d: 'none', o: [['none', 'Liso'], ['grain', 'Grano'], ['metal', 'Metal'], ['marble', 'Mármol'], ['wood', 'Madera']], tab: 'appearance', sect: 'Color y forma', t: 'Material de la barra', s: 'Una textura suave sobre tu color', w: 'textura piedra acero' },
    { k: 'dockFont', d: 'system', o: [['system', 'Windows'], ['narrow', 'Compacta'], ['serif', 'Con serifas'], ['mono', 'Código']], tab: 'appearance', sect: 'Color y forma', t: 'Letra', s: 'En la barra y los paneles', w: 'fuente tipografia font' },
    { k: 'dimIdle', d: false, tab: 'appearance', sect: 'Tamaño y lugar', t: 'Atenuar cuando no la usas', s: 'Se aclara al acercar el ratón', w: 'transparente reposo' },
    { k: 'tuckDelay', d: 650, r: [200, 4000, 50, ' ms'], tab: 'appearance', sect: 'Tamaño y lugar', t: 'Espera antes de ocultarse', s: 'Cuando la barra se oculta sola', w: 'retraso tiempo esconder' },
    { k: 'tuckWhen', d: 'always', o: [['always', 'Siempre'], ['max', 'Con ventana maximizada']], tab: 'appearance', sect: 'Tamaño y lugar', t: 'Cuándo se oculta', s: 'Si la barra se oculta sola. En el escritorio puede quedarse a la vista', w: 'autoocultar esconder maximizar' },
    { k: 'solidMax', d: false, tab: 'appearance', sect: 'Color y forma', t: 'Sólida con ventana maximizada', s: 'Transparente en el escritorio, lisa cuando una ventana llena la pantalla', w: 'transparencia dinamica opaca' },
    { k: 'appLabels', d: 'none', o: [['none', 'Nunca'], ['active', 'En la activa'], ['open', 'En las abiertas']], tab: 'appearance', sect: 'Iconos', t: 'Nombre de la ventana junto al icono', s: 'Con nombres no hay lupa. Solo con la barra arriba o abajo', w: 'etiquetas titulo texto taskbar labels' },
    { k: 'iconSpace', d: 6, r: [0, 24, 1, ' px'], tab: 'appearance', sect: 'Iconos', t: 'Espacio entre apps', w: 'separacion juntas' },
    { k: 'iconShape', d: 'own', o: [['own', 'La suya'], ['circle', 'Círculo'], ['soft', 'Suave'], ['square', 'Cuadro']], tab: 'appearance', sect: 'Iconos', t: 'Forma de los iconos', s: 'Pone a todos sobre la misma ficha', w: 'redondos uniformes' },
    { k: 'iconGray', d: false, tab: 'appearance', sect: 'Iconos', t: 'Iconos en gris', s: 'Recuperan su color al pasar el ratón y mientras la app está al frente', w: 'blanco y negro monocromo' },
    { k: 'runMark', d: 'line', o: [['line', 'Raya'], ['dot', 'Punto'], ['glow', 'Brillo'], ['none', 'Nada']], tab: 'appearance', sect: 'Iconos', t: 'Marca de app abierta', w: 'indicador' },
    { k: 'magReach', d: 'mid', o: [['near', 'Cerca'], ['mid', 'Normal'], ['far', 'Amplio']], tab: 'appearance', sect: 'Iconos', t: 'Alcance de la lupa', s: 'Cuántos vecinos crecen con el icono', w: 'magnificacion zoom' },
    { k: 'launchBounce', d: true, tab: 'appearance', sect: 'Iconos', t: 'Rebote al abrir una app', w: 'salto animacion' },
    { k: 'liquidEdge', d: true, tab: 'appearance', sect: 'Vidrio', t: 'Borde líquido', s: 'La orilla de la barra dobla tu fondo como un vidrio grueso', w: 'liquid glass refraccion lente' },
    { k: 'coverColors', d: true, tab: 'look', sect: 'Música', t: 'Colores de la portada', s: 'La barra toma el color de la canción mientras suena', w: 'caratula album ambiente' },
    { k: 'lyrics', d: false, tab: 'look', sect: 'Música', t: 'Letra de las canciones', s: 'Busca la letra en lrclib.net. Envía solo el título y el artista de lo que suena', w: 'letras lyrics karaoke' },
    { k: 'lyricLine', d: false, tab: 'look', sect: 'Música', t: 'Línea que suena, sobre la barra', s: 'Una frase a la vez, junto con la canción', w: 'letra subtitulo karaoke' },
    { k: 'songScene', d: false, tab: 'look', sect: 'Música', t: 'La canción en tu escritorio', s: 'Portada y letra en grande mientras suena, sobre el fondo animado', w: 'escena fondo album' },
    { k: 'dateStyle', d: 'short', o: [['short', 'lun 28 dic'], ['long', 'lunes 28 de diciembre'], ['num', '28/12/2026'], ['iso', '2026-12-28']], tab: 'clock', sect: 'Reloj', t: 'Fecha en la barra', w: 'formato' },
    { k: 'clockWords', d: false, tab: 'clock', sect: 'Reloj', t: 'La hora con palabras', s: '«diez y cuarto» en vez de 10:15', w: 'texto letras' },
    { k: 'weekStart', d: 'mon', o: [['mon', 'Lunes'], ['sun', 'Domingo']], tab: 'clock', sect: 'Calendario', t: 'La semana empieza en' },
    { k: 'weekNumber', d: false, tab: 'clock', sect: 'Calendario', t: 'Número de semana', s: 'Al lado de cada semana del calendario' },
    { k: 'wheelDock', d: 'volume', o: [['volume', 'Volumen'], ['brightness', 'Brillo'], ['none', 'Nada']], tab: 'mouse', sect: 'Ratón en la barra', t: 'Rueda sobre la barra', s: 'Con Ctrl siempre cambia el brillo', w: 'scroll' },
    { k: 'wheelApp', d: 'windows', o: [['windows', 'Sus ventanas'], ['volume', 'Su volumen'], ['none', 'Nada']], tab: 'mouse', sect: 'Ratón en la barra', t: 'Rueda sobre una app', s: '«Su volumen» sube o baja solo esa app', w: 'scroll mezclador' },
    { k: 'middleClick', d: 'new', o: [['new', 'Otra ventana'], ['close', 'Cerrarla'], ['none', 'Nada']], tab: 'mouse', sect: 'Ratón en la barra', t: 'Clic con la rueda en una app', w: 'clic central boton medio' },
    { k: 'dblDock', d: 'none', o: [['none', 'Nada'], ['launcher', 'Lanzador'], ['overview', 'Ventanas'], ['toggles', 'Controles'], ['lock', 'Bloquear']], tab: 'mouse', sect: 'Ratón en la barra', t: 'Doble clic en un hueco de la barra' },
    { k: 'altDrag', d: false, tab: 'mouse', sect: 'Ventanas con el ratón', t: 'Alt + arrastrar mueve la ventana', s: 'Desde cualquier parte. Con el botón derecho cambia su tamaño', w: 'altdrag mover redimensionar' },
    { k: 'centerNew', d: false, tab: 'mouse', sect: 'Ventanas con el ratón', t: 'Abrir las ventanas nuevas al centro', s: 'Las maximizadas se quedan igual', w: 'centrar medio' },
    { k: 'shakeFind', d: false, tab: 'mouse', sect: 'Ventanas con el ratón', t: 'Agitar el ratón para encontrarlo', s: 'La flecha crece un segundo, como en Mac', w: 'cursor puntero perdido grande' },
    { k: 'island', d: false, tab: 'notices', sect: 'Isla', t: 'Isla arriba de la pantalla', s: 'Aparece con tu música, el temporizador, el micrófono en uso o al conectar el cargador', w: 'dynamic island pildora iphone' },
    { k: 'toastTime', d: '1', o: [['1', 'Normal'], ['2', 'Doble'], ['4', 'Largo']], tab: 'notices', sect: 'Cómo avisa', t: 'Cuánto duran los avisos', w: 'notificaciones tiempo segundos' },
    { k: 'attention', d: true, tab: 'notices', sect: 'Cómo avisa', t: 'Marcar las apps que te buscan', s: 'Un punto rojo en su icono, o cuántos mensajes tienes si la app lo dice', w: 'insignia parpadeo mensajes sin leer' },
    { k: 'flashNotice', d: false, tab: 'notices', sect: 'Cómo avisa', t: 'Destello al avisar', s: 'Un borde de luz en la barra, por si no oyes el sonido', w: 'visual sordera' },
    { k: 'speakNotices', d: false, tab: 'notices', sect: 'Cómo avisa', t: 'Leer los avisos en voz alta', s: 'Con la voz en español de Windows', w: 'hablar narrador voz' },
    { k: 'quietOn', d: false, tab: 'notices', sect: 'Horas de silencio', t: 'Horas de silencio', s: 'Sin sonidos, voz, destellos ni avisos de Windows. Los de la barra se siguen viendo', w: 'no molestar noche' },
    { k: 'battAlert', d: 'off', o: [['off', 'Nunca'], ['low', 'Al 20 %'], ['both', '20 % y 80 %']], tab: 'notices', sect: 'Batería', t: 'Avisar de la batería', s: 'Al 20 % para conectarla; al 80 % para desconectarla y cuidarla', w: 'carga laptop' },
    { k: 'privateMode', d: false, tab: 'privacy', sect: 'Qué se guarda', t: 'Modo privado', s: 'Mientras está encendido no se guardan búsquedas, apps que abres, portapapeles ni tiempo en pantalla', w: 'incognito rastro' },
    { k: 'cleanLinks', d: false, tab: 'privacy', sect: 'Qué se guarda', t: 'Limpiar los enlaces que copias', s: 'Quita utm, fbclid y otros rastreadores. El enlace abre lo mismo', w: 'rastreo url portapapeles tracking' },
    { k: 'screenTime', d: true, tab: 'privacy', sect: 'Qué se guarda', t: 'Medir el tiempo en pantalla', s: 'Se queda en esta PC, 31 días', w: 'uso horas' },
    { k: 'inUse', d: true, tab: 'privacy', sect: 'Micrófono y cámara', t: 'Decir qué app los usa', s: 'Un icono aparece en la barra. Un clic silencia el micrófono', w: 'camara espiar llamada privacidad' },
    { k: 'offline', d: false, tab: 'privacy', sect: 'Internet', t: 'Sin internet', s: 'SurfBar no se conecta a nada: sin clima, divisas, Liquid ni actualizaciones. Tus otras apps siguen igual', w: 'desconectar red conexion avion' },
    { k: 'autoBackup', d: true, tab: 'data', sect: 'Copias automáticas', t: 'Copia diaria', s: 'Guarda en esta PC las últimas 7', w: 'respaldo backup' },
    { k: 'strongFocus', d: false, tab: 'access', sect: 'Ver mejor', t: 'Foco del teclado más visible', s: 'Un borde grueso en lo que tienes elegido', w: 'tabulador contorno' },
    { k: 'clearText', d: false, tab: 'access', sect: 'Ver mejor', t: 'Texto más legible', s: 'Letra más gruesa y con más aire', w: 'dislexia negrita espaciado' },
    { k: 'safeColors', d: false, tab: 'access', sect: 'Ver mejor', t: 'Colores para daltonismo', s: 'Bien, cuidado y mal se ven azul, amarillo y naranja', w: 'verde rojo daltonico' },
  ];
  const HIDDEN = { quietFrom: '22:00', quietTo: '07:00', snoozeUntil: 0, routines: [], aliases: [], vars: {}, presenting: null, ownCss: '' };
  const OPT_DEFAULTS = Object.fromEntries([...OPTIONS.map((x) => [x.k, x.d]), ...Object.entries(HIDDEN)]);
  const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const text = (s, n) => String(typeof s === 'string' ? s : '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const WHEN = { time: 'A una hora', start: 'Al iniciar SurfBar', power: 'Al conectar el cargador', battery: 'Al quedar con batería', unlock: 'Al desbloquear la PC', app: 'Al abrir una app' };
  const VAR = /^[a-z][a-z0-9_]{0,15}$/;
  function cleanOptions(o) {
    for (const x of OPTIONS) {
      const v = o[x.k];
      if (x.r) o[x.k] = typeof v === 'number' && isFinite(v) ? Math.min(x.r[1], Math.max(x.r[0], Math.round(v))) : x.d;
      else if (x.o) o[x.k] = x.o.some(([id]) => id === String(v)) ? String(v) : x.d;
      else o[x.k] = typeof v === 'boolean' ? v : x.d;
    }
    o.ownCss = typeof o.ownCss === 'string' ? o.ownCss.slice(0, 20000) : '';
    for (const k of ['quietFrom', 'quietTo']) if (!isTime(o[k])) o[k] = HIDDEN[k];
    o.snoozeUntil = typeof o.snoozeUntil === 'number' && isFinite(o.snoozeUntil) ? o.snoozeUntil : 0;
    o.routines = (Array.isArray(o.routines) ? o.routines : []).filter((r) => r && Object.hasOwn(WHEN, r.when) && text(r.run, 200)).slice(0, 20)
      .map((r) => ({ when: r.when, at: isTime(r.at) ? r.at : '08:00', days: Array.isArray(r.days) ? [...new Set(r.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort() : [], app: text(r.app, 40), run: text(r.run, 200), on: r.on !== false }))
      .filter((r) => r.when !== 'app' || r.app);
    o.aliases = (Array.isArray(o.aliases) ? o.aliases : []).filter((a) => a && low(a.w) && text(a.p, 200)).slice(0, 40).map((a) => ({ w: low(a.w).slice(0, 24), p: text(a.p, 200) }));
    o.vars = Object.fromEntries(Object.entries(o.vars && typeof o.vars === 'object' ? o.vars : {}).filter(([k, v]) => VAR.test(k) && typeof v === 'number' && isFinite(v)).slice(-30));
    o.presenting = o.presenting && typeof o.presenting === 'object' ? { gadgets: o.presenting.gadgets !== false } : null;
    return o;
  }

  // ------------------------------------------------------------------ clock and time rules
  const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function dateText(d, style) {
    if (style === 'long') return `${DAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
    if (style === 'num') return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    if (style === 'iso') return iso(d);
    return cap(`${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`);
  }
  const HOURS = ['doce', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once'];
  function clockWords(h, m) {
    if (m > 30) { const left = 60 - m; return `${HOURS[(h + 1) % 12]} menos ${left === 15 ? 'cuarto' : words(left)}`; }
    return HOURS[h % 12] + (m === 0 ? ' en punto' : ` y ${m === 15 ? 'cuarto' : m === 30 ? 'media' : words(m)}`);
  }
  const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
  function quietNow(s, now) {
    if (s.presenting) return true;
    if (!s.quietOn) return false;
    const a = mins(s.quietFrom), b = mins(s.quietTo), n = now.getHours() * 60 + now.getMinutes();
    return a <= b ? n >= a && n < b : n >= a || n < b; // 22:00 to 07:00 crosses midnight
  }
  const dayOfYear = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
  const DAILY = ['#3d8bff', '#ff8a1f', '#22c55e', '#a78bfa', '#ff3d7f', '#14b8a6', '#ffcc1f', '#8b5cf6', '#22d3ee', '#ff6b5e', '#84cc16', '#e879f9'];
  // what the clock changes on its own; null when everything is already as it should
  function timely(s, now) {
    const p = {};
    if (s.dayTheme) { const h = now.getHours(), t = h >= 7 && h < 19 ? 'light' : 'dark'; if (s.theme !== t) p.theme = t; }
    if (s.dailyAccent) { const c = DAILY[dayOfYear(now) % DAILY.length]; if (s.accent !== c) p.accent = c; }
    return Object.keys(p).length ? p : null;
  }
  // choosing by hand what the clock was choosing turns the clock's turn off
  function byHand(patch, before) {
    const out = { ...patch };
    if ('theme' in patch && before.dayTheme && !('dayTheme' in patch)) out.dayTheme = false;
    if (('accent' in patch || patch.wallColors === true) && before.dailyAccent && !('dailyAccent' in patch)) out.dailyAccent = false;
    return out;
  }
  function dueRoutines(list, ev) {
    return (list || []).filter((r) => {
      if (!r.on || r.when !== ev.kind) return false;
      if (ev.kind === 'app') { const n = low(r.app).replace(/\.exe$|\s/g, ''); return ev.apps.some((p) => low(p.split(/[\\/]/).pop()).replace(/\.exe$|\s/g, '').includes(n)); }
      return ev.kind !== 'time' || (r.at === ev.at && (!r.days.length || r.days.includes(ev.day)));
    }).map((r) => r.run);
  }

  // ------------------------------------------------------------------ helpers of the phrases
  const ONES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const HUND = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  const short1 = (s) => s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un'); // «un mil», «veintiún pesos»
  function words(n) {
    if (n === 0) return 'cero';
    if (n < 30) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + ONES[n % 10] : '');
    if (n === 100) return 'cien';
    if (n < 1000) return HUND[Math.floor(n / 100)] + (n % 100 ? ' ' + words(n % 100) : '');
    if (n < 1e6) { const t = Math.floor(n / 1000); return (t === 1 ? 'mil' : short1(words(t)) + ' mil') + (n % 1000 ? ' ' + words(n % 1000) : ''); }
    const t = Math.floor(n / 1e6); return (t === 1 ? 'un millón' : short1(words(t)) + ' millones') + (n % 1e6 ? ' ' + words(n % 1e6) : '');
  }
  const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--', '/': '-..-.', '@': '.--.-.', '-': '-....-' };
  const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
  function morse(s) {
    if (/^[.\-·−_\s/|]+$/.test(s)) return s.replace(/·/g, '.').replace(/[−_]/g, '-').trim().split(/\s*[/|]\s*/).map((w) => w.split(/\s+/).map((c) => UNMORSE[c] || '?').join('')).join(' ').toUpperCase();
    return low(s).split(' ').map((w) => [...w].map((c) => MORSE[c]).filter(Boolean).join(' ')).filter(Boolean).join(' / ');
  }
  const RADIO = 'Alfa Bravo Charlie Delta Eco Foxtrot Golf Hotel India Juliett Kilo Lima Mike Noviembre Oscar Papá Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
  const WORDS = 'abeja abrigo aceite actor aguja aldea alfombra algodon almeja altura amarillo ancla anillo arbol arena arroz asiento atun avena avion azucar bahia balcon balon bambu banda barco barrio bateria bebida bigote blanco bodega bolsa bosque bota brazo brisa broche bruja bufanda buho burbuja caballo cable cactus cafe caja calle calma camello camino campana canasta cancion canoa capitan caracol carbon carta casco castillo cebolla ceniza cereza cerro chispa ciclo ciervo cine ciruela clavo cobre cocina codo cofre colina collar cometa conejo copa coral corcho corona cristal cuaderno cuarzo cuerda cueva dado danza delfin desierto diente disco dragon duende durazno eco elefante enero escoba espejo espuma estrella fabrica faro fiesta flauta flecha foca fogata fresa fruta fuego fuente gaita galleta garza gato gigante girasol globo golondrina goma gorra granja grillo guante guitarra hacha hamaca harina helado helecho hielo hierro higo hoja hongo hormiga hueso huerto humo iguana imagen insecto isla jabon jaguar jarra jazmin jinete jirafa joya juego jugo kiwi koala labio ladrillo lago lampara lana lapiz laurel leche lechuza lenteja leon libro limon linterna llama llave lluvia lobo loro luna madera maiz maleta mango mapa mariposa marmol martillo mascara melon mesa metal miel molino moneda mono montana mora mosaico motor muelle musgo naranja navio nido nieve nogal nube nuez oceano ola oliva onda opalo orca oreja orilla oso otono oveja pajaro palma paloma panal pandero papaya parque pastel patio pato pelota pera perla pez piano piedra pincel pino pirata planeta plata pluma pozo puma raiz rana rayo regla remo reno roca rosa rueda sabado sal selva semilla'.split(' '); // 256 words = 8 bits each
  function strength(p) {
    const sets = (/[a-z]/.test(p) ? 26 : 0) + (/[A-Z]/.test(p) ? 26 : 0) + (/\d/.test(p) ? 10 : 0) + (/[^A-Za-z0-9]/.test(p) ? 33 : 0);
    let len = p.length;
    len -= (p.match(/(.)\1+/g) || []).reduce((n, x) => n + x.length - 1, 0); // «aaaa» counts once
    for (let i = 2; i < p.length; i++) { const a = p.charCodeAt(i - 2), b = p.charCodeAt(i - 1), c = p.charCodeAt(i); if (b - a === c - b && Math.abs(b - a) === 1) len--; } // «1234», «cba»
    let bits = Math.max(0, len) * Math.log2(sets || 1);
    if (/^(password|contrase|qwerty|admin|hola|mexico|america|chivas|teamo|iloveyou|letmein|welcome|123)/.test(low(p))) bits = Math.min(bits, 18);
    return { bits: Math.round(bits), label: bits < 28 ? 'Muy débil' : bits < 45 ? 'Débil' : bits < 65 ? 'Aceptable' : bits < 90 ? 'Fuerte' : 'Muy fuerte' };
  }
  const lum = (hex) => { const h = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex; const [r, g, b] = [0, 2, 4].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const nth = (y, m, wd, n) => { const d = new Date(y, m, 1, 12); d.setDate(1 + ((wd - d.getDay() + 7) % 7) + 7 * (n - 1)); return d; };
  // the mandatory rest days of Mexico's labour law (art. 74)
  function holidays(y) {
    const l = [[new Date(y, 0, 1, 12), 'Año Nuevo'], [nth(y, 1, 1, 1), 'Día de la Constitución'], [nth(y, 2, 1, 3), 'Natalicio de Benito Juárez'], [new Date(y, 4, 1, 12), 'Día del Trabajo'], [new Date(y, 8, 16, 12), 'Independencia'], [nth(y, 10, 1, 3), 'Revolución Mexicana'], [new Date(y, 11, 25, 12), 'Navidad']];
    if (y >= 2024 && (y - 2024) % 6 === 0) l.push([new Date(y, 9, 1, 12), 'Cambio de gobierno']);
    return l.sort((a, b) => a[0] - b[0]);
  }
  const fixText = {
    json: (t) => { try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return null; } },
    clean: (t) => t.replace(/\r\n?/g, '\n').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/[\u00A0\u202F\u2007]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    emails: (t) => uniq(t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)), links: (t) => uniq((t.match(/https?:\/\/[^\s<>"')\]]+/g) || []).map((u) => u.replace(/[.,;:]+$/, ''))),
    phones: (t) => uniq((t.match(/\+?\d[\d ().-]{7,}\d/g) || []).filter((x) => x.replace(/\D/g, '').length >= 8).map((x) => x.trim())),
    sort: (t) => lines(t).sort((a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })).join('\n'),
    unique: (t) => [...new Set(lines(t))].join('\n'),
  };
  const lines = (t) => t.split(/\r?\n/).map((x) => x.trimEnd()).filter((x) => x.trim());
  const uniq = (l) => [...new Set(l || [])].join('\n');
  const THEME = ['accent', 'radius', 'dockSize', 'magnification', 'opacity', 'theme', 'position', 'dockStyle', 'glass', 'glassBlur', 'glassShine', 'iconStyle', 'compact', 'dockGap', 'dockPlate', 'dockMaterial', 'liquidEdge', 'dockFont', 'iconSpace', 'iconShape', 'iconGray', 'runMark', 'magReach', 'dateStyle'];
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const themeCode = (s) => 'surf1:' + b64(JSON.stringify(THEME.map((k) => s[k] ?? null)));
  function readTheme(code) {
    try {
      const l = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/^surf1:/i, '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
      return Array.isArray(l) && /^#[0-9a-f]{6}$/i.test(l[0]) ? Object.fromEntries(THEME.map((k, i) => [k, l[i]]).filter(([, v]) => v != null && typeof v !== 'object')) : null;
    } catch { return null; }
  }
  function markdown(kind, D) {
    const out = [];
    if (kind !== 'notas') out.push('## Tareas', ...(D.todos || []).map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}${t.due ? ` (${t.due})` : ''}`), '');
    if (kind !== 'tareas') out.push('## Notas', D.notes || '', '');
    if (kind === 'todo') out.push('## Agenda', ...[...(D.events || [])].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))).map((e) => `- ${e.date}${e.time ? ' ' + e.time : ''} · ${e.title}`), '');
    return out.join('\n').trim() + '\n';
  }
  const dur = (sec) => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  // seconds per project from a day on; the one running counts up to now
  function workReport(work, now, from) {
    const sum = {};
    for (const [name, days] of Object.entries((work && work.log) || {})) for (const [day, s] of Object.entries(days)) if (day >= from) sum[name] = (sum[name] || 0) + s;
    if (work && work.on) sum[work.on] = (sum[work.on] || 0) + Math.max(0, (now - work.since) / 1000);
    return Object.entries(sum).sort((a, b) => b[1] - a[1]);
  }
  function stopWork(work, now) {
    const log = JSON.parse(JSON.stringify((work && work.log) || {}));
    if (work && work.on) { const d = log[work.on] = log[work.on] || {}; for (let t = work.since; t < now;) { const x = new Date(t), end = Math.min(now, new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1).getTime()); d[iso(x)] = Math.round((d[iso(x)] || 0) + (end - t) / 1000); t = end; } } // each day keeps its own part
    return { on: '', since: 0, log };
  }
  const time12 = (d, S) => (S.clock24 ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'am' : 'pm'}`);
  const hour24 = (h, ap) => { h = +h; return /p/i.test(ap || '') && h < 12 ? h + 12 : /a/i.test(ap || '') && h === 12 ? 0 : h; };
  const inMin = (n, u) => Math.round(+n * (/^h/i.test(u) ? 60 : /^s/i.test(u) ? 1 / 60 : 1) * 60) / 60;

  // ------------------------------------------------------------------ phrases
  // [group, example, what it does, pattern over the text without accents, (match, tail, ctx, C) => {text, sub, icon, copy} | {type…}]
  // tail(i): the user's own characters for a group that reaches the end of the phrase
  const CMDS = [
    ['Texto', 'morse hola', 'A morse y de vuelta', /^(?:en |a |de )?morse (.+)$/, (m, tail) => { const r = morse(tail(1)); return r && { text: r, sub: 'Código morse', icon: 'edit' }; }],
    ['Texto', 'deletrea Ana', 'Alfabeto de radio, para dictar por teléfono', /^(?:deletrea|deletrear) (.+)$/, (m) => ({ text: [...m[1].toLowerCase()].map((c) => (c === ' ' ? '·' : RADIO[c.charCodeAt(0) - 97] || c)).join(' '), sub: 'Alfabeto de radio', icon: 'edit' })],
    ['Texto', '1250.50 pesos en letras', 'Cantidades con palabras, también para cheques', /^\$?([\d,]+(?:\.\d+)?)( pesos)? en (?:letras|palabras)$/, (m) => {
      const n = toNum(m[1]); if (!(n < 1e12)) return null;
      const whole = Math.floor(n), cents = Math.round((n - whole) * 100);
      if (!m[2]) return { text: words(whole) + (m[1].includes('.') ? ' punto ' + [...m[1].split('.')[1]].map((c) => words(+c)).join(' ') : ''), sub: 'En palabras', icon: 'edit' };
      return { text: `${cap(short1(words(whole)))}${whole >= 1e6 && whole % 1e6 === 0 ? ' de' : ''} ${whole === 1 ? 'peso' : 'pesos'} ${pad(cents)}/100 M.N.`, sub: 'Como se escribe en un cheque', icon: 'edit' };
    }],
    ['Lo que copiaste', 'json', 'Ordena y revisa un JSON', /^(?:json|formatea(?:r)? json)$/, () => ({ type: 'clipfix', op: 'json', title: 'Ordenar el JSON copiado', bad: 'Lo que copiaste no es un JSON válido' })],
    ['Lo que copiaste', 'limpia texto copiado', 'Quita formato raro y espacios de más', /^(?:limpia|limpiar) (?:el )?texto(?: copiado)?$/, () => ({ type: 'clipfix', op: 'clean', title: 'Limpiar el texto copiado' })],
    ['Lo que copiaste', 'extrae correos', 'También enlaces y teléfonos', /^(?:extrae|extraer|saca) (?:los )?(correos|emails|enlaces|links|telefonos)$/, (m) => { const op = /correo|email/.test(m[1]) ? 'emails' : /tel/.test(m[1]) ? 'phones' : 'links'; return { type: 'clipfix', op, title: `Sacar los ${m[1].replace('telefonos', 'teléfonos')} de lo copiado`, bad: `No hay ${m[1].replace('telefonos', 'teléfonos')} en lo que copiaste` }; }],
    ['Lo que copiaste', 'ordena lista', 'De la A a la Z; «quita repetidos» deja uno de cada', /^(?:(ordena|ordenar)(?: la)? lista|(?:quita|quitar) (?:los )?repetidos)$/, (m) => ({ type: 'clipfix', op: m[1] ? 'sort' : 'unique', title: m[1] ? 'Ordenar la lista copiada' : 'Quitar los renglones repetidos de lo copiado' })],
    ['Dinero', '500 más iva', '16 %, o el que digas: «500 más iva 8%»', /^\$?([\d,.]+) (mas|con|sin|menos) iva(?: (?:del? )?(\d{1,2}) ?%?)?$/, (m) => {
      const n = toNum(m[1]), r = +(m[3] || 16) / 100; if (!isFinite(n)) return null;
      const add = /mas|con/.test(m[2]), base = add ? n : n / (1 + r), tax = base * r;
      return { text: money(add ? base + tax : base), sub: `${add ? 'Antes' : 'Con IVA'} ${money(n)} · IVA ${fmt(r * 100)} %: ${money(tax)}`, icon: 'calc', copy: (add ? base + tax : base).toFixed(2) };
    }],
    ['Dinero', 'cuenta 900 entre 4 propina 15%', 'Cuánto pone cada quien', /^cuenta (?:de )?\$?([\d,.]+) (?:entre|para) (\d{1,3})(?: (?:con |y )?(?:(?:de )?propina (?:del? )?)?(\d{1,2}) ?%(?: de propina)?)?$/, (m) => { const n = toNum(m[1]), p = +m[2], t = +(m[3] || 0); if (!n || !p) return null; const total = n * (1 + t / 100); return { text: `${money(Math.ceil(total / p * 100) / 100)} cada quien`, sub: `Total ${money(total)}${t ? ` con ${t} % de propina` : ''}`, icon: 'calc', copy: (Math.ceil(total / p * 100) / 100).toFixed(2) }; }],
    ['Dinero', 'gasolina 300 km 12 km/l 24', 'Litros y costo de un viaje', /^gasolina ([\d,.]+) ?km (?:a )?([\d.]+) ?km\/?l (?:a )?\$?([\d.]+)$/, (m) => { const l = toNum(m[1]) / +m[2]; return isFinite(l) ? { text: money(l * +m[3]), sub: `${fmt(l, 1)} litros para ${m[1]} km`, icon: 'calc', copy: (l * +m[3]).toFixed(2) } : null; }],
    ['Números', 'si 3 son 45 cuánto son 7', 'Regla de tres', /^(?:si |regla de tres )([\d.,]+) (?:son|es a|cuestan|=) ([\d.,]+),? (?:cuanto (?:son|cuestan|es) |como )?([\d.,]+)$/, (m) => { const v = toNum(m[2]) * toNum(m[3]) / toNum(m[1]); return isFinite(v) ? { text: fmt(v, 4), sub: `${m[1]} es a ${m[2]} como ${m[3]} es a ${fmt(v, 4)}`, icon: 'calc', copy: String(+v.toFixed(6)) } : null; }],
    ['Números', 'proporción 1920x1080', 'Y el alto que toca: «proporción 1920x1080 a 1280»', /^(?:proporcion|relacion de aspecto) (\d{1,6}) ?[x*:] ?(\d{1,6})(?: a (\d{1,6}))?$/, (m) => { const a = +m[1], b = +m[2]; if (!a || !b) return null; const g = ((x, y) => { while (y) [x, y] = [y, x % y]; return x; })(a, b); return m[3] ? { text: `${m[3]} × ${fmt(m[3] * b / a, 1)}`, sub: `Misma proporción que ${a} × ${b}`, icon: 'calc' } : { text: `${a / g}:${b / g}`, sub: `${a} × ${b} · ${fmt(a / b, 3)}`, icon: 'calc' }; }],
    ['Números', 'contraste #ffffff #777777', 'Si se lee bien, según WCAG', /^contraste #?([0-9a-f]{6}|[0-9a-f]{3}) (?:y |con |sobre )?#?([0-9a-f]{6}|[0-9a-f]{3})$/, (m) => { const c = contrast(m[1].toLowerCase(), m[2].toLowerCase()), v = Math.floor(c * 100) / 100; return { text: `${fmt(v)} : 1`, sub: c >= 7 ? 'Excelente para cualquier texto (AAA)' : c >= 4.5 ? 'Bien para cualquier texto (AA)' : c >= 3 ? 'Solo para texto grande' : 'No se lee bien', icon: 'contrast' }; }],
    ['Números', 'descargar 50 gb a 100 mbps', 'Cuánto tarda', /^descargar? ([\d.,]+) ?(tb|gb|mb) (?:a|con) ([\d.,]+) ?(gbps|mbps|megas)$/, (m) => { const s = toNum(m[1]) * { tb: 8e6, gb: 8e3, mb: 8 }[m[2]] / (toNum(m[3]) * (m[4] === 'gbps' ? 1000 : 1)); return isFinite(s) ? { text: s < 60 ? `${fmt(s, 0)} segundos` : dur(s), sub: 'Si la velocidad se mantiene', icon: 'import' } : null; }],
    ['Al azar', '2d6+3', 'Dados de rol', /^(\d{1,2})d(\d{1,3})(?: ?([+-]) ?(\d{1,3}))?$/, (m) => { const n = +m[1], f = +m[2]; if (!n || f < 2) return null; const r = Array.from({ length: n }, () => 1 + rnd(f)), k = +(m[4] || 0) * (m[3] === '-' ? -1 : 1); return { text: String(r.reduce((a, b) => a + b, k)), sub: r.join(' + ') + (k ? ` ${m[3]} ${m[4]}` : ''), icon: 'spark', random: true }; }],
    ['Al azar', 'equipos 2: Ana, Luis, Eva, Leo', 'Reparte nombres en equipos parejos', /^equipos (\d{1,2}):? (.+)$/, (m, tail) => { const l = tail(2).split(/\s*,\s*/).filter(Boolean), n = +m[1]; if (n < 2 || l.length < n) return null; for (let i = l.length - 1; i > 0; i--) { const j = rnd(i + 1); [l[i], l[j]] = [l[j], l[i]]; } const t = Array.from({ length: n }, (_, i) => l.filter((x, k) => k % n === i).join(', ')); return { text: t.join('  ·  '), sub: `${n} equipos al azar`, icon: 'spark', random: true }; }],
    ['Seguridad', 'frase segura', 'Contraseña de palabras, fácil de recordar', /^frase (?:segura|de paso)(?: (\d))?$/, (m) => { const n = Math.min(9, Math.max(4, +(m[1] || 6))); return { text: Array.from({ length: n }, () => WORDS[rnd(256)]).join('-') + '-' + pad(rnd(100)), sub: `${n} palabras al azar · ${Math.floor(n * 8 + Math.log2(100))} bits`, icon: 'lock', random: true, secret: true }; }],
    ['Seguridad', 'pin 6', 'De 4 a 12 números', /^pin(?: (\d{1,2}))?$/, (m) => { const n = Math.min(12, Math.max(4, +(m[1] || 4))); return { text: Array.from({ length: n }, () => rnd(10)).join(''), sub: `PIN de ${n} números al azar`, icon: 'lock', random: true, secret: true }; }],
    ['Seguridad', 'qué tan segura es Verano2026', 'Qué tan segura es una contraseña. No sale de tu PC ni se guarda', /^que tan segura es (.+)$/, (m, tail) => { const s = strength(tail(1)); return { text: s.label, sub: `Unos ${s.bits} bits, sin contar si ya se filtró`, icon: 'lock', copy: '', secret: true }; }],
    ['Fechas', 'despertar a las 7', 'A qué hora dormir para completar ciclos', /^(?:despertar|despertarme|levantarme) a las (\d{1,2})(?::(\d{2}))? ?(am|pm)?$/, (m, t, c) => { const h = hour24(m[1], m[3]), mi = +(m[2] || 0); if (h > 23 || mi > 59) return null; const at = (n) => { const d = new Date(2026, 0, 2, h, mi - 15 - 90 * n); return time12(d, c.settings); }; return { text: `${at(6)}  ·  ${at(5)}`, sub: '9 h o 7 h y media de sueño, con 15 min para dormirte', icon: 'moon' }; }],
    ['Fechas', 'luna', 'Fase de hoy', /^(?:luna|fase (?:lunar|de la luna))$/, (m, t, c, C) => { const a = C.moonAge(c.now), f = ['Luna nueva', 'Creciente', 'Cuarto creciente', 'Gibosa creciente', 'Luna llena', 'Gibosa menguante', 'Cuarto menguante', 'Menguante'][Math.round(a * 8) % 8]; const left = Math.round(((1.5 - a) % 1) * 29.53); return { text: f, sub: `${Math.round((1 - Math.cos(2 * Math.PI * a)) * 50)} % iluminada · ${left ? `llena en ${left} días` : 'llena hoy'}`, icon: 'moon' }; }],
    ['Fechas', 'día del año', 'Cuánto va del año y qué semana es', /^(?:que )?dia del ano$/, (m, t, c, C) => { const d = c.now, n = dayOfYear(d), all = dayOfYear(new Date(d.getFullYear(), 11, 31)), w = C.isoWeek(d); return { text: `Día ${n} de ${all}`, sub: `Va ${fmt(n / all * 100, 0)} % del año · semana ${typeof w === 'object' ? w.week : w}${all === 366 ? ' · año bisiesto' : ''}`, icon: 'calendar' }; }],
    ['Fechas', 'qué día cae 14/02/2027', 'El día de la semana de una fecha', /^que dia (?:cae|caera|cayo|fue|es|sera) (?:el )?(\d.+)$/, (m, t, c, C) => { const r = C.parseDate(m[1].toLowerCase(), c.now), d = r && new Date(r instanceof Date ? r : typeof r === 'string' ? r + 'T12:00:00' : r.date || NaN); if (!d || isNaN(d)) return null; return { text: cap(DAYS[d.getDay()]), sub: `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`, icon: 'calendar' }; }],
    ['Fechas', 'próximo festivo', 'Días de descanso obligatorio en México', /^(?:proximo (?:dia )?(?:festivo|puente|feriado)|(?:dias )?festivos|puentes)$/, (m, t, c) => { const today = iso(c.now), l = [...holidays(c.now.getFullYear()), ...holidays(c.now.getFullYear() + 1)].filter(([d]) => iso(d) >= today), [d, name] = l[0], left = Math.round((new Date(iso(d) + 'T12:00') - new Date(today + 'T12:00')) / 864e5); return { text: `${name} · ${DAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`, sub: `${left ? `En ${left} ${left === 1 ? 'día' : 'días'}` : 'Es hoy'} · después, ${l[1][1]}`, icon: 'calendar' }; }],
    ['Fechas', '5pm de madrid en tokio', 'Una hora de una ciudad en otra, o en la tuya', /^(\d{1,2})(?::(\d{2}))? ?(am|pm|h)? (?:de|en) ([a-z .]+?)(?: (?:a|en) ([a-z .]+))?$/, (m, t, c, C) => {
      const from = C.CITIES[m[4].toLowerCase()], to = m[5] ? C.CITIES[m[5].toLowerCase()] : [null, 'tu ciudad'], h = hour24(m[1], m[3]); if (!from || !to || h > 23) return null;
      const off = (tz) => (tz ? C.tzOffsetMinutes(tz, c.now) : -c.now.getTimezoneOffset());
      const all = h * 60 + +(m[2] || 0) + off(to[0]) - off(from[0]), day = Math.floor(all / 1440), mi = ((all % 1440) + 1440) % 1440;
      return { text: time12(new Date(2026, 0, 1, Math.floor(mi / 60), mi % 60), c.settings) + (day > 0 ? ' del día siguiente' : day < 0 ? ' del día anterior' : ''), sub: `En ${to[1]}, cuando en ${from[1]} son las ${m[1]}${m[2] ? ':' + m[2] : ''}${m[3] ? ' ' + m[3] : ''}`, icon: 'globe' };
    }],
    ['Hacer', 'qr https://ejemplo.com', 'Cualquier texto. Tu wifi: «qr wifi Mi Red | clave»', /^(?:codigo )?qr (.+)$/, (m, tail) => { const s = tail(1), w = s.match(/^wifi (.+?) ?\| ?(.*)$/i), e = (x) => x.replace(/([\\;,:"])/g, '\\$1'), data = w ? `WIFI:T:${w[2] ? 'WPA' : 'nopass'};S:${e(w[1])};${w[2] ? `P:${e(w[2])};` : ''};` : s; return qr(data) && { type: 'qr', data, name: w ? `Wifi ${w[1]}` : s, title: w ? `Código QR para entrar a ${w[1]}` : 'Hacer un código QR', secret: !!w }; }],
    ['Hacer', 'di buenos días', 'Lo lee en voz alta', /^(?:di|lee|pronuncia) (.+)$/, (m, tail) => ({ type: 'say', text: tail(1), title: `Decir «${tail(1).slice(0, 60)}»`, icon: 'volume' })],
    ['Hacer', 'respirar', 'Un minuto de respiración guiada', /^(?:respirar|respira|respiracion)$/, () => ({ type: 'panel', panel: 'breathe', title: 'Respirar un minuto', icon: 'wave' })],
    ['Hacer', 'avísame en 20 min sacar la ropa', 'O «avísame a las 5pm…». Sigue ahí si reinicias', /^(?:avisame|recuerdame) (?:en ([\d.]+) ?(s|seg|segundos|m|min|minutos?|h|hrs?|horas?)|a las (\d{1,2})(?::(\d{2}))? ?(am|pm)?) (?:de |que |para )?(.+)$/, (m, tail, c) => { let at; if (m[1]) at = c.now.getTime() + inMin(m[1], m[2]) * 60000; else { const d = new Date(c.now), h = hour24(m[3], m[5]); if (h > 23) return null; d.setHours(h, +(m[4] || 0), 0, 0); if (d <= c.now) d.setDate(d.getDate() + 1); at = d.getTime(); } if (!(at > 0)) return null; return { type: 'alarm', at, text: tail(6), title: `Avisar a las ${time12(new Date(at), c.settings)}: ${tail(6)}`, done: `Te aviso a las ${time12(new Date(at), c.settings)}`, icon: 'bell' }; }],
    ['Hacer', 'diario hoy salió bien', 'Agrega un renglón con fecha a tus notas', /^diario (.+)$/, (m, tail, c) => ({ type: 'journal', text: `${cap(dateText(c.now, 'long'))}, ${time12(c.now, c.settings)} · ${tail(1)}`, title: 'Escribir en el diario', sub: tail(1), done: 'Guardado en tus notas', icon: 'note' })],
    ['Hacer', 'exportar tareas', 'Copia en Markdown: tareas, notas o todo', /^exporta(?:r)? (tareas|notas|todo)$/, (m) => ({ type: 'export', what: m[1], title: `Copiar ${m[1] === 'todo' ? 'tareas, notas y agenda' : 'las ' + m[1]} en Markdown`, icon: 'copy' })],
    ['Hacer', 'cronometra logo', 'Mide el tiempo de un proyecto; «para cronómetro» lo cierra', /^(?:cronometra (.+)|(?:para|termina) (?:el )?(?:proyecto|cronometro))$/, (m, tail, c) => (m[1] ? { type: 'work', name: tail(1).slice(0, 40), title: `Medir el tiempo de «${tail(1).slice(0, 40)}»`, done: `Midiendo «${tail(1).slice(0, 40)}»`, icon: 'timer' } : c.work && c.work.on ? { type: 'work', name: '', title: `Dejar de medir «${c.work.on}»`, icon: 'timer' } : null)],
    ['Hacer', 'horas', 'Tiempo por proyecto en los últimos 7 días', /^(?:horas|mis horas|horas por proyecto)$/, (m, t, c) => { const d = new Date(c.now); d.setDate(d.getDate() - 6); const l = workReport(c.work, c.now.getTime(), iso(d)); return l.length ? { text: l.slice(0, 3).map(([n, s]) => `${n} ${dur(s)}`).join('  ·  '), sub: `Últimos 7 días${c.work.on ? ` · midiendo «${c.work.on}»` : ''}`, icon: 'timer', copy: l.map(([n, s]) => `${n}\t${dur(s)}`).join('\n') } : { text: 'Nada medido', sub: 'Escribe «cronometra» y el nombre de un proyecto', icon: 'timer', copy: '' }; }],
    ['Hacer', 'deshacer ajuste', 'Regresa el último ajuste que cambiaste', /^(?:deshacer?|deshaz) (?:el )?(?:ultimo )?(?:ajuste|cambio)$/, () => ({ type: 'undoSetting', title: 'Deshacer el último ajuste', icon: 'undo' })],
    ['La PC', 'apagar en 30 min', 'También reiniciar o suspender. «cancelar apagado» lo detiene', /^(?:(apagar?|reiniciar?|suspender?) (?:la pc |el equipo )?en (\d{1,3}) ?(min|minutos?|h|horas?)|cancelar? (?:el )?(?:apagado|reinicio|suspension))$/, (m) => { if (!m[1]) return { type: 'powerIn', cmd: '', title: 'Cancelar el apagado programado', icon: 'power' }; const n = inMin(m[2], m[3]), v = /^ap/i.test(m[1]) ? ['shutdown', 'Apagar'] : /^re/i.test(m[1]) ? ['restart', 'Reiniciar'] : ['sleep', 'Suspender']; return n >= 1 && { type: 'powerIn', cmd: v[0], min: n, title: `${v[1]} la PC en ${dur(n * 60)}`, sub: 'Te avisa un minuto antes, con un botón para cancelar', icon: 'power' }; }],
    ['La PC', 'despierta 2 horas', 'La pantalla no se apaga en ese tiempo', /^(?:despierta|no te duermas)(?: por)? (\d{1,3}) ?(min|minutos?|h|horas?)$/, (m) => ({ type: 'awakeFor', min: inMin(m[1], m[2]), title: `Mantener la pantalla encendida ${dur(inMin(m[1], m[2]) * 60)}`, done: `Encendida ${dur(inMin(m[1], m[2]) * 60)}`, icon: 'coffee' })],
    ['La PC', 'modo presentación', 'Pantalla encendida, sin gadgets y en silencio', /^(?:(?:modo )?presentacion|(terminar?|salir de(?:l modo)?|fin de(?: la)?) presentacion)$/, (m, t, c) => { const on = !m[1] && !c.settings.presenting; return { type: 'present', on, title: on ? 'Empezar el modo presentación' : 'Terminar el modo presentación', sub: 'Pantalla encendida, sin gadgets y en silencio', icon: 'desktop' }; }],
    ['La PC', 'código de tema', 'Copia tu aspecto para compartirlo; pega uno aquí para usarlo', /^(?:codigo de tema|compartir tema|(surf1:[\w-]+))$/, (m, tail, c) => { if (!m[1]) return { type: 'copy', text: themeCode(c.settings), title: 'Copiar el código de tu tema', done: 'Código copiado: pégalo en la búsqueda de otra PC', icon: 'brush' }; const s = readTheme(tail(1)); return s && { type: 'theme', s, title: 'Usar este tema', sub: 'Cambia colores, tamaño e iconos. Se puede deshacer', icon: 'brush' }; }],
  ];
  // what changes how you write, not a phrase of its own (see interpret)
  const TRICKS = [
    ['tasa = 16*2', 'Guarda un número con nombre y úsalo: «tasa*3»'],
    ['ans*2', 'Sigue la cuenta con el último resultado que copiaste'],
    ['ponlo rosa; dock arriba', 'Varias cosas a la vez, separadas con ;'],
    ['!!', 'Repite lo último que pediste'],
    ['> ajustes', 'Solo acciones, sin apps ni archivos'],
    ['alias trabajo = ponlo azul; modo oscuro', 'Tu propia palabra para lo que quieras'],
  ];

  let rolled = { q: '', r: null }; // redrawing the results must not throw the dice again
  function phrase(raw, ctx, C) {
    const s = raw.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/^[¿¡]+/, ''), f = flat(s), bare = f.replace(/[?!]+$/, '');
    if (rolled.q === s && rolled.r) return rolled.r;
    for (const [, ex, , re, run] of CMDS) {
      const rx = new RegExp(re.source, 'i'), own = /\(\.\+\)\$$|\(\.\*\)\$$/.test(re.source), m = (own ? f : bare).match(rx); // free text keeps its final ? and !
      if (!m) continue;
      const r = run(m.map((x) => (x && !own ? x.toLowerCase() : x)), (i) => s.slice(f.length - m[i].length), ctx, C);
      if (!r) continue;
      const out = r.type ? { answer: null, actions: [{ key: 'x:' + r.type, icon: r.icon || 'copy', sub: 'Acción', primary: 'Hacer', ...r }] }
        : { answer: { type: 'x', copy: r.text, ...r, pending: false }, actions: [] };
      if (r.random) rolled = { q: s, r: out };
      out.id = ex;
      return out;
    }
    return null;
  }
  // The search and the command line both come through here; what this file does not know goes on to core.js
  function interpret(C, query, context = {}) {
    const S = context.settings || {}, ctx = { now: new Date(), work: null, last: '', ans: null, depth: 0, ...context, settings: S };
    let raw = String(query || '').trim();
    if (raw === '!!') raw = ctx.last || '';
    const al = (S.aliases || []).find((a) => a.w === low(raw)); if (al && ctx.depth < 3) return interpret(C, al.p, { ...ctx, depth: ctx.depth + 1 });
    if (raw.startsWith('>')) return { answer: null, actions: interpret(C, raw.slice(1), ctx).actions, only: true };
    let m = raw.match(/^alias\s+(.+?)\s*=\s*(.*)$/i);
    if (m) return { answer: null, actions: [m[2] ? { key: 'x:alias', type: 'alias', w: low(m[1]), p: m[2], icon: 'spark', title: `«${low(m[1])}» hará: ${m[2]}`, sub: 'Se edita en Ajustes, Rutinas', done: `Listo: escribe «${low(m[1])}»`, primary: 'Guardar' } : { key: 'x:unalias', type: 'alias', w: low(m[1]), p: '', icon: 'trash', title: `Olvidar «${low(m[1])}»`, sub: 'Alias', done: 'Alias borrado', primary: 'Borrar' }] };
    const parts = raw.split(';').map((x) => x.trim()).filter(Boolean);
    if (parts.length > 1 && parts.length <= 8 && ctx.depth < 3) {
      const acts = parts.map((p) => interpret(C, p, { ...ctx, depth: ctx.depth + 1 }).actions[0]);
      if (acts.every(Boolean)) return { answer: null, actions: [{ key: 'x:chain', type: 'chain', list: acts, secret: acts.some((a) => a.secret), icon: 'spark', title: acts.map((a) => a.title).join(' · '), sub: `${acts.length} acciones seguidas`, primary: 'Hacer' }] };
    }
    const vars = { ...(S.vars || {}), ...(typeof ctx.ans === 'number' ? { ans: ctx.ans } : {}) };
    const put = (t) => t.replace(/[a-z_][a-z0-9_]*/gi, (w) => (Object.hasOwn(vars, w.toLowerCase()) ? `(${vars[w.toLowerCase()]})` : w));
    m = raw.match(/^([a-z][a-z0-9_]{0,15})\s*=\s*(.+)$/i);
    if (m && m[1].toLowerCase() !== 'ans') {
      const e = put(m[2]), v = /^[\d.]+$/.test(e) ? +e : C.evalMath(e);
      if (typeof v === 'number' && isFinite(v)) return { answer: null, actions: [{ key: 'x:var', type: 'var', name: m[1].toLowerCase(), value: v, icon: 'calc', title: `${m[1].toLowerCase()} = ${fmt(v, 6)}`, sub: 'Guardar para usarlo en tus cuentas', done: `${m[1].toLowerCase()} = ${fmt(v, 6)}`, primary: 'Guardar' }] };
    }
    const hit = raw && phrase(raw, ctx, C); if (hit) return hit;
    const math = put(raw);
    if (math !== raw) { if (Object.hasOwn(vars, raw.toLowerCase())) return { answer: { type: 'math', value: vars[raw.toLowerCase()], text: fmt(vars[raw.toLowerCase()], 6), sub: raw, icon: 'calc', copy: String(vars[raw.toLowerCase()]) }, actions: [] }; if (C.looksLikeMath(math)) { const r = C.interpret(math, ctx); if (r.answer) r.answer.sub = raw; return r; } }
    return C.interpret(raw, ctx);
  }

  // ------------------------------------------------------------------ QR (ISO/IEC 18004: bytes, level M, versions 1 to 10)
  const QR_EC = [[10, 1], [16, 1], [26, 1], [18, 2], [24, 2], [16, 4], [18, 4], [22, 4], [22, 5], [26, 5]]; // [error bytes per block, blocks]
  const QR_TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  const QR_ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const GF = (() => { const e = new Uint8Array(512), l = new Uint8Array(256); let x = 1; for (let i = 0; i < 255; i++) { e[i] = x; l[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) e[i] = e[i - 255]; return { e, l, mul: (a, b) => (a && b ? e[l[a] + l[b]] : 0) }; })();
  function rs(data, n) {
    let g = [1]; for (let i = 0; i < n; i++) { const r = new Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= GF.mul(c, GF.e[i]); }); g = r; }
    const out = new Array(n).fill(0);
    for (const b of data) { const f = b ^ out.shift(); out.push(0); for (let i = 0; i < n; i++) out[i] ^= GF.mul(g[i + 1], f); }
    return out;
  }
  const MASK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];
  const bch = (v, poly, n) => { let r = v << n; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(r); i >= top; i--) if ((r >> i) & 1) r ^= poly << (i - top); return (v << n) | r; };
  function qr(str) {
    const bytes = [...new TextEncoder().encode(str)];
    const v = QR_TOTAL.findIndex((t, i) => t - QR_EC[i][0] * QR_EC[i][1] >= bytes.length + (i >= 9 ? 3 : 2)) + 1; // mode and length take 12 bits, 20 from version 10
    if (!v || !bytes.length) return null;
    const [ecLen, blocks] = QR_EC[v - 1], total = QR_TOTAL[v - 1], room = total - ecLen * blocks, bits = [];
    const add = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
    add(4, 4); add(bytes.length, v >= 10 ? 16 : 8); bytes.forEach((b) => add(b, 8)); add(0, Math.min(4, room * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
    const short = Math.floor(room / blocks), long = room % blocks, bl = []; let at = 0;
    for (let i = 0; i < blocks; i++) { const n = short + (i >= blocks - long ? 1 : 0), d = data.slice(at, at + n); at += n; bl.push([d, rs(d, ecLen)]); }
    const code = []; for (let i = 0; i <= short; i++) for (const [d] of bl) if (i < d.length) code.push(d[i]);
    for (let i = 0; i < ecLen; i++) for (const [, e] of bl) code.push(e[i]);
    const n = 17 + 4 * v, g = Array.from({ length: n }, () => new Array(n).fill(null)), fixed = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { g[r][c] = x ? 1 : 0; fixed[r][c] = true; } };
    for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) set(r + i, c + j, i >= 0 && i <= 6 && j >= 0 && j <= 6 && (Math.max(Math.abs(i - 3), Math.abs(j - 3)) !== 2));
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const al = QR_ALIGN[v - 1], end = al[al.length - 1];
    for (const r of al) for (const c of al) { if ((r === 6 && c === 6) || (r === 6 && c === end) || (r === end && c === 6)) continue; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1); }
    if (v >= 7) { const b = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const x = (b >> i) & 1, r = Math.floor(i / 3), c = n - 11 + (i % 3); set(r, c, x); set(c, r, x); } }
    const format = (mask) => { const b = bch(mask, 0x537, 10) ^ 0x5412; for (let i = 0; i < 15; i++) { const x = (b >> i) & 1; if (i < 6) set(i, 8, x); else if (i < 8) set(i + 1, 8, x); else if (i === 8) set(8, 7, x); else set(8, 14 - i, x); if (i < 8) set(8, n - 1 - i, x); else set(n - 15 + i, 8, x); } set(n - 8, 8, 1); }; // level M is 00
    format(0);
    let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c = 5; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const cc of [c, c - 1]) if (!fixed[r][cc]) { g[r][cc] = k < code.length * 8 ? (code[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++; } } up = !up; }
    let best = null;
    for (let q = 0; q < 8; q++) {
      format(q);
      const t = g.map((row, r) => row.map((x, c) => (fixed[r][c] ? x : x ^ (MASK[q](r, c) === 0 ? 1 : 0)))), p = penalty(t);
      if (!best || p < best.p) best = { t, p };
    }
    return best.t;
  }
  function penalty(t) {
    const n = t.length; let p = 0, dark = 0;
    for (const at of [(i, j) => t[i][j], (i, j) => t[j][i]]) for (let i = 0; i < n; i++) {
      let run = 1, line = '' + at(i, 0);
      for (let j = 1; j < n; j++) { line += at(i, j); if (at(i, j) === at(i, j - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
      for (let j = 0; j + 11 <= n; j++) { const s = line.slice(j, j + 11); if (s === '10111010000' || s === '00001011101') p += 40; }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { dark += t[i][j]; if (i && j && t[i][j] === t[i - 1][j] && t[i][j] === t[i][j - 1] && t[i][j] === t[i - 1][j - 1]) p += 3; }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }
  const qrPath = (t) => t.map((row, r) => row.map((x, c) => (x ? `M${c + 4} ${r + 4}h1v1h-1z` : '')).join('')).join('');

  return { OPTIONS, OPT_DEFAULTS, WHEN, CMDS, TRICKS, WORDS, cleanOptions, dateText, clockWords, quietNow, timely, byHand, dueRoutines, interpret, words, morse, strength, contrast, holidays, fixText, themeCode, readTheme, markdown, workReport, stopWork, dur, iso, qr, qrPath, rs, bch, MASK, DAILY };
});
