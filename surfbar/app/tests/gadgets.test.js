// 1.5.0: desktop gadgets helpers and the new answers of the interpreter.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/renderer/core.js');
const { sanitizeGadgets } = require('../src/store.js');

const ctx = { settings: { widgets: [] }, now: new Date(2026, 11, 5, 10, 0) };
const ans = (q) => (C.interpret(q, ctx).answer || {}).text;
const act = (q) => C.interpret(q, ctx).actions[0] || {};

test('gadget catalog and sizes', () => {
  assert.ok(Object.keys(C.GADGETS).length >= 20);
  for (const [k, g] of Object.entries(C.GADGETS)) { assert.ok(g.label && g.desc && g.w > 100 && g.h > 100, k); }
  assert.deepEqual(C.gadgetSize('note', 'm'), { w: 240, h: 240 });
  assert.deepEqual(C.gadgetSize('note', 's'), { w: 192, h: 192 });
  assert.equal(C.gadgetSize('nope', 'm'), null);
});

test('gadget placement: snap to grid and stay on screen', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(C.placeGadget({ x: 103, y: 41, width: 200, height: 200 }, area, 16), { x: 96, y: 48, width: 200, height: 200 });
  assert.deepEqual(C.placeGadget({ x: 1900, y: -50, width: 200, height: 200 }, area, 0), { x: 1720, y: 0, width: 200, height: 200 });
  const a = C.freeSpot({ w: 200, h: 200 }, [], area);
  const b = C.freeSpot({ w: 200, h: 200 }, [{ x: a.x, y: a.y, width: 200, height: 200 }], area);
  assert.ok(b.y >= a.y + 216 || b.x <= a.x - 216, 'second gadget does not overlap the first');
});

test('habit streak and moon', () => {
  assert.equal(C.streak(['2026-12-03', '2026-12-04', '2026-12-05'], '2026-12-05'), 3);
  assert.equal(C.streak(['2026-12-03', '2026-12-04'], '2026-12-05'), 2, 'today not marked yet keeps the streak');
  assert.equal(C.streak(['2026-12-01'], '2026-12-05'), 0);
  const full = C.moonAge(new Date(Date.UTC(2026, 0, 3, 10)));
  assert.ok(full > 0.45 && full < 0.55, 'full moon 3 Jan 2026');
});

test('store keeps only valid gadgets', () => {
  const g = sanitizeGadgets([{ id: 'a', type: 'note', x: 10, y: 20, size: 'l', top: 1, opts: { text: 'hola' } }, { type: 'nope' }, null, { id: 'b', type: 'clock', x: 'x' }]);
  assert.equal(g.length, 2);
  assert.deepEqual([g[0].size, g[0].top, g[0].opts.text], ['l', true, 'hola']);
  assert.equal(g[1].x, 0);
  assert.equal(sanitizeGadgets('x').length, 0);
});

test('gadget commands', () => {
  assert.equal(act('gadget reloj grande').gadget, 'bigclock');
  assert.equal(act('agrega un gadget de clima').gadget, 'weather');
  assert.equal(act('pon una nota en el escritorio').gadget, 'note');
  const n = act('post-it Llamar a Ana a las 5');
  assert.deepEqual([n.gadget, n.opts.text], ['note', 'Llamar a Ana a las 5']);
  assert.equal(act('oculta los gadgets').visible, false);
  assert.equal(act('gadgets').section, 'gadgets');
  assert.notEqual(act('pon musica').type, 'gadget', 'media command is not a gadget');
});

test('numbers: bases, roman, primes, stats', () => {
  assert.equal(ans('255 a hex'), '0xFF');
  assert.equal(ans('binario 10'), '0b1010');
  assert.equal(ans('0xff'), '255');
  assert.equal(ans('1010 binario a decimal'), '10');
  assert.equal(ans('2026 a romano'), 'MMXXVI');
  assert.equal(ans('MCMXC'), '1990');
  assert.equal(ans('mi'), undefined, 'lowercase words are not roman numerals');
  assert.equal(ans('es primo 97'), 'Sí, es primo');
  assert.equal(ans('es primo 91'), 'No es primo');
  assert.equal(ans('factoriza 360'), '2 × 2 × 2 × 3 × 3 × 5');
  assert.equal(ans('mcd 12 18'), '6');
  assert.equal(ans('mcm 4 6'), '12');
  assert.equal(ans('promedio 4 8 15'), '9');
  assert.equal(ans('mediana 1 9 3 7'), '5');
});

test('money, health and time math', () => {
  assert.equal(ans('prestamo 100000 12% 12 meses'), '$8884.88 al mes');
  assert.equal(ans('interes compuesto 1000 10% 2 anos'), '$1210');
  assert.equal(ans('imc 70 1.75'), '22.9');
  assert.equal(ans('3:45 + 1:30'), '5:15');
  assert.equal(ans('de 9:00 a 17:30'), '8 h 30 min');
  assert.equal(ans('9pm a 1am'), '4 h 0 min');
  assert.equal(ans('dias entre 1/3/2026 y 15/4/2026'), '45 días');
  assert.equal(ans('de 80 a 100'), '+25%', 'percent change still wins without times');
});

test('text tools', () => {
  assert.equal(ans('al reves hola'), 'aloh');
  assert.equal(ans('titulo el gran viaje'), 'El Gran Viaje');
  assert.equal(ans('slug ¡Hola Mundo, Año 2026!'), 'hola-mundo-ano-2026');
  assert.ok(['pizza', 'tacos', 'sushi'].includes(ans('elige pizza, tacos o sushi')));
  assert.match(ans('lorem 5'), /^Lorem ipsum dolor sit amet/);
  assert.equal(act('texto mas grande').type, 'textScale');
  assert.equal(act('alto contraste').setting, 'highContrast');
  assert.equal(act('atajos').panel, 'keys');
});
