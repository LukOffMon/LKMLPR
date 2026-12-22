const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/renderer/core.js');

const ctx = { settings: { radius: 40, dockSize: 80, magnification: 1.8, opacity: 85, widgets: ['search', 'apps', 'clock'] }, toggles: { wifi: true, bluetooth: false }, volume: 62 };
const first = (q) => C.interpret(q, ctx).actions[0];

test('math', () => {
  assert.equal(C.evalMath('12*8.5'), 102);
  assert.equal(C.evalMath('2^10'), 1024);
  assert.equal(C.evalMath('(1+2)*3'), 9);
  assert.equal(C.evalMath('200 + 15%'), 230);
  assert.equal(C.evalMath('15% de 200'), 30);
  assert.equal(C.evalMath('10 mod 3'), 1);
  assert.equal(C.evalMath('sqrt(16)+1'), 5);
  assert.equal(C.evalMath('3 x 4'), 12);
  assert.equal(C.evalMath('1,5*2'), 3);
  assert.equal(C.evalMath('1,000*2'), 2000);
  assert.equal(C.evalMath('2(3+1)'), 8);
  assert.equal(C.evalMath('-3+5'), 2);
  assert.equal(C.evalMath('1/0'), null);
  assert.equal(C.evalMath('hola'), null);
  assert.equal(C.evalMath('2+'), null);
  assert.equal(C.looksLikeMath('12'), false);
  assert.equal(C.looksLikeMath('12*8.5'), true);
  assert.equal(C.interpret('12*8.5', ctx).answer.text, '102');
  assert.equal(C.interpret('12', ctx).answer, null);
});

test('conversions', () => {
  const c = C.parseConversion('100 usd to eur');
  assert.deepEqual([c.kind, c.amount, c.from, c.to], ['currency', 100, 'USD', 'EUR']);
  assert.equal(C.parseConversion('100 usd to'), null);
  assert.equal(C.parseConversion('100 dolares a pesos').to, 'MXN');
  assert.equal(C.parseConversion('$50 to mxn').from, 'USD');
  const k = C.parseConversion('10 km to mi');
  assert.ok(Math.abs(k.result - 6.2137) < 0.001);
  assert.ok(Math.abs(C.parseConversion('100 f a c').result - 37.7778) < 0.001);
  assert.ok(Math.abs(C.parseConversion('5 libras a kg').result - 2.268) < 0.001);
  assert.equal(C.parseConversion('1 gb en mb').result, 1000);
  assert.equal(C.parseConversion('5 km a kg'), null);
  assert.equal(C.parseConversion('10km in miles').to, 'mi');
});

test('time zones', () => {
  assert.equal(C.parseTimeQuery('time in tokyo').tz, 'Asia/Tokyo');
  assert.equal(C.parseTimeQuery('hora en tokio').tz, 'Asia/Tokyo');
  assert.equal(C.parseTimeQuery('¿qué hora es en Madrid?').tz, 'Europe/Madrid');
  assert.equal(C.parseTimeQuery('new york time').tz, 'America/New_York');
  assert.equal(C.parseTimeQuery('hora en ciudad de mexico').tz, 'America/Mexico_City');
  assert.equal(C.parseTimeQuery('hola'), null);
  const a = C.interpret('time in tokyo', ctx).answer;
  assert.equal(a.type, 'time');
  assert.match(a.text, /\d{1,2}:\d{2}/);
});

test('settings from natural language (video scenarios)', () => {
  let a = first('make it pink');
  assert.equal(a.setting, 'accent'); assert.equal(a.value, '#ff3d7f'); assert.equal(a.done, 'Color de acento: Rosa');
  assert.equal(first('ponlo rosa').value, '#ff3d7f');
  assert.equal(first('hazlo azul').value, '#3d8bff');
  a = first('corner radius 100');
  assert.deepEqual([a.setting, a.value], ['radius', 100]);
  assert.equal(a.done, 'Radio de esquinas 100%');
  const cr = C.interpret('corner rad', ctx).actions.map((x) => x.key);
  assert.ok(cr.includes('step:radius:1') && cr.includes('step:radius:-1') && cr.includes('open:radius'), cr.join());
  a = first('dock size 70'); assert.deepEqual([a.setting, a.value], ['dockSize', 70]);
  a = first('dock size 1'); assert.equal(a.value, 40);
  a = first('dock size 100'); assert.equal(a.value, 100);
  a = first('magnification 3x'); assert.deepEqual([a.setting, a.value], ['magnification', 3]);
  a = first('lupa 150%'); assert.equal(a.value, 1.5);
  a = first('volume 30'); assert.deepEqual([a.type, a.value], ['volume', 30]);
  a = first('volumen 30'); assert.equal(a.value, 30);
  a = first('radio de esquinas 20'); assert.deepEqual([a.setting, a.value], ['radius', 20]);
  a = first('tamaño 85'); assert.deepEqual([a.setting, a.value], ['dockSize', 85]);
  a = first('sube el volumen'); assert.equal(a.value, 72);
  a = first('baja el radio'); assert.equal(a.value, 30);
  a = first('mas grande'); assert.equal(a.value, 90);
  a = first('#00ff88'); assert.equal(a.value, '#00ff88');
  a = first('dock arriba'); assert.equal(a.value, 'top');
});

test('toggles, media, widgets, timers, notes, events, system', () => {
  let a = first('wifi off'); assert.deepEqual([a.type, a.toggle, a.value], ['toggle', 'wifi', false]);
  a = first('apaga el bluetooth'); assert.deepEqual([a.toggle, a.value], ['bluetooth', false]);
  a = first('enciende el bluetooth'); assert.deepEqual([a.toggle, a.value], ['bluetooth', true]);
  a = first('bluetooth'); assert.deepEqual([a.toggle, a.value], ['bluetooth', true]);
  a = first('mute'); assert.equal(a.toggle, 'mute');
  a = first('keep awake'); assert.equal(a.toggle, 'awake');
  a = first('siguiente'); assert.deepEqual([a.type, a.cmd], ['media', 'next']);
  a = first('weather'); assert.deepEqual([a.type, a.widget, a.value], ['widget', 'weather', true]);
  assert.equal(C.interpret('wea', ctx).widget, 'weather');
  a = first('quita el reloj'); assert.deepEqual([a.widget, a.value], ['clock', false]);
  a = first('timer 5'); assert.equal(a.seconds, 300);
  a = first('temporizador 90 segundos'); assert.equal(a.seconds, 90);
  a = first('pomodoro'); assert.equal(a.seconds, 1500);
  a = first('nota comprar leche'); assert.deepEqual([a.type, a.text], ['note', 'comprar leche']);
  const now = new Date(2026, 9, 20, 9, 55); // Tue 20 Oct 2026
  a = C.interpret('evento mañana 5pm dentista', { ...ctx, now }).actions[0];
  assert.deepEqual(a.event, { date: '2026-10-21', time: '17:00', title: 'Dentista' });
  a = C.interpret('meeting friday 3:30pm with Ana', { ...ctx, now }).actions[0];
  assert.deepEqual(a.event, { date: '2026-10-23', time: '15:30', title: 'With ana' });
  a = C.interpret('cita 24/12 a las 10 cena', { ...ctx, now }).actions[0];
  assert.deepEqual(a.event, { date: '2026-12-24', time: '10:00', title: 'Cena' });
  assert.equal(first('bloquear').cmd, 'lock');
  assert.equal(first('ajustes').cmd, 'surfSettings');
  assert.equal(first('reset').type, 'reset');
  assert.equal(C.interpret('visual studio code', ctx).actions.length, 0);
  assert.equal(C.interpret('holiday', ctx).actions.length, 0);
});

test('fuzzy app matching', () => {
  assert.ok(C.fuzzy('vsc', 'Visual Studio Code') >= 0.8);
  assert.ok(C.fuzzy('vs', 'Visual Studio Code') >= 0.8);
  assert.ok(C.fuzzy('chro', 'Google Chrome') >= 0.8);
  assert.ok(C.fuzzy('notas', 'Bloc de notas') > 0);
  assert.equal(C.fuzzy('zzz', 'Spotify'), 0);
  assert.ok(C.fuzzy('spot', 'Spotify') > C.fuzzy('spot', 'Microsoft Store'));
});

test('widget already on dock: open it, do not remove by default', () => {
  const c = { settings: { widgets: ['weather'] } };
  assert.equal(C.interpret('weather', c).actions[0].type, 'panel');
  assert.equal(C.interpret('quita el clima', c).actions[0].value, false);
});

test('v1.1 commands: settings pages, web, utilities, power, productivity', () => {
  const now = new Date(2026, 11, 3, 10, 0); // Thu 3 Dec 2026
  const c = { settings: { widgets: [] }, now };
  const I = (q) => C.interpret(q, c);
  const act = (q) => I(q).actions[0];
  // Windows settings pages
  for (const [q, uri] of [['pantalla', 'ms-settings:display'], ['sonido', 'ms-settings:sound'], ['windows update', 'ms-settings:windowsupdate'], ['fondo de pantalla', 'ms-settings:personalization-background'], ['impresoras', 'ms-settings:printers'], ['apps de inicio', 'ms-settings:startupapps']]) {
    assert.equal(I(q).actions.find((a) => a.type === 'url').url, uri, q);
  }
  assert.equal(C.SETTINGS_PAGES.length, 19);
  // web shortcuts
  assert.match(act('youtube lofi hip hop').url, /youtube\.com\/results\?search_query=lofi%20hip%20hop/);
  assert.match(act('mapa museo frida kahlo').url, /google\.com\/maps\/search\/museo/);
  assert.match(act('traduce buenos dias al ingles').url, /tl=en&text=buenos%20dias/);
  assert.match(act('wiki surf').url, /wikipedia/);
  assert.equal(C.WEB.length, 10);
  // utilities
  const r = +I('aleatorio entre 5 y 7').answer.text; assert.ok(r >= 5 && r <= 7);
  assert.ok(['Cara', 'Cruz'].includes(I('volado').answer.text));
  assert.match(I('dado').answer.text, /^[1-6]$/);
  assert.match(I('uuid').answer.text, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(I('contraseña 24').answer.text.length, 24);
  assert.equal(I('base64 hola').answer.text, 'aG9sYQ==');
  assert.equal(I('decodifica base64 aG9sYQ==').answer.text, 'hola');
  assert.equal(I('mayúsculas Hola Mundo').answer.text, 'HOLA MUNDO');
  assert.equal(I('contar palabras uno dos tres').answer.text, '3 palabras');
  assert.equal(I('días hasta navidad').answer.text, '22 días');
  assert.equal(I('dias hasta 1/1/2027').answer.text, '29 días');
  assert.match(I('hoy + 10 dias').answer.text, /13 de diciembre de 2026/);
  assert.equal(I('que semana es').answer.text, 'Semana 49');
  assert.equal(I('edad 15/06/1990').answer.text, '36 años');
  assert.equal(I('propina 15% de 480').answer.text, '$72');
  assert.equal(I('dividir 900 entre 4').answer.text, '$225 c/u');
  assert.equal(I('de 80 a 100').answer.text, '+25%');
  assert.equal(I('#ff0080 a rgb').answer.text, 'rgb(255, 0, 128)');
  assert.equal(I('rgb(255, 0, 128)').answer.text, '#FF0080');
  assert.equal(I('mi ip').answer.type, 'ip');
  assert.equal(I('ping').answer.type, 'ping');
  // power, taskbar, clipboard, productivity
  assert.deepEqual([act('apagar').type, act('apagar').cmd], ['power', 'shutdown']);
  assert.equal(act('reiniciar').cmd, 'restart');
  assert.equal(act('suspender').cmd, 'sleep');
  assert.equal(act('bandeja').panel, 'tray'); // 1.6: the real tray
  assert.equal(act('barra de windows').type, 'peek');
  assert.equal(act('importar barra').type, 'importpins');
  assert.equal(I('portapapeles').actions.find((a) => a.type === 'panel').panel, 'clipboard');
  assert.equal(act('limpiar portapapeles').type, 'clipclear');
  assert.deepEqual([act('tarea pagar la luz').type, act('tarea pagar la luz').text], ['todo', 'pagar la luz']);
  assert.equal(act('cronómetro').type, 'stopwatch');
  assert.equal(act('agua').type, 'water');
  assert.equal(act('pausa activa').seconds, 300);
  assert.equal(act('ayuda').panel, 'help');
  // nothing regressed
  assert.equal(I('12*8.5').answer.text, '102');
  assert.equal(act('make it pink').value, '#ff3d7f');
  assert.equal(Object.keys(C.WIDGETS).length, 59); // 1.14: claude, topmem
});

test('v1.3: typos, discounts, brightness, tasks with dates', () => {
  assert.ok(C.fuzzyTypo('spotfy', 'Spotify') >= 0.5);
  assert.ok(C.fuzzyTypo('crome', 'Google Chrome') >= 0.5);
  assert.ok(C.fuzzyTypo('discrod', 'Discord') >= 0.5);
  assert.equal(C.fuzzyTypo('zzzz', 'Discord'), 0);
  assert.ok(C.fuzzyTypo('vsc', 'Visual Studio Code') >= 0.8, 'exact fuzzy still wins');
  const now = new Date(2026, 11, 3, 10, 0);
  const c = { settings: { widgets: [] }, now };
  const I = (q) => C.interpret(q, c);
  assert.equal(I('30% de descuento en 500').answer.text, '$350');
  assert.equal(I('500 menos 30%').answer.text, '$350');
  assert.equal(I('20% off 80').answer.text, '$64');
  assert.deepEqual([I('brillo 60').actions[0].type, I('brillo 60').actions[0].value], ['brightness', 60]);
  assert.equal(I('sube el brillo').actions[0].step, 10);
  let a = I('tarea mañana pagar la luz').actions[0];
  assert.deepEqual([a.text, a.due], ['pagar la luz', '2026-12-04']);
  a = I('tarea llamar a mamá').actions[0];
  assert.deepEqual([a.text, a.due], ['llamar a mamá', null]);
});

test('v1.4: desktop and system care commands', () => {
  const c = { settings: { widgets: [] } };
  const act = (q) => C.interpret(q, c).actions[0];
  assert.deepEqual([act('ordenar escritorio').panel, act('ordenar escritorio').opts.focus], ['desktop', 'organize']);
  assert.equal(act('deshacer orden').type, 'deskundo');
  assert.deepEqual([act('fondo aurora').type, act('fondo aurora').style], ['wallpaper', 'aurora']);
  assert.equal(act('fondo partículas').style, 'particles');
  assert.equal(act('quitar fondo animado').enabled, false);
  assert.deepEqual([act('limpiar').panel, act('limpiar').opts.tab], ['optimize', 'clean']);
  assert.equal(act('procesos').opts.tab, 'procs');
  assert.ok(C.interpret('apps al iniciar', c).actions.some((a) => a.opts && a.opts.tab === 'startup'));
  assert.deepEqual([act('alto rendimiento').type, act('alto rendimiento').plan], ['powerplan', 'high']);
  assert.equal(act('equilibrado').plan, 'balanced');
  assert.equal(act('expulsar usb').panel, 'usb');
});
