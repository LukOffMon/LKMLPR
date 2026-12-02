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
