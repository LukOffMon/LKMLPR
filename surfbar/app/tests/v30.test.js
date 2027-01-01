'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../src/renderer/os.js');
const C = require('../src/renderer/core.js');
const G = require('../src/renderer/gallery.js');
const { sanitize, DEFAULTS } = require('../src/store.js');
const { workArea } = require('../src/layout.js');
const work = { x: 0, y: 32, w: 1920, h: 1000 };
const top = (q) => { const r = C.interpret(q, { settings: sanitize({}), apps: [] }); return (Array.isArray(r) ? r : r.actions || r.results || [])[0]; };

test('every look names a real picture and writes settings the store accepts as they are', () => {
  assert.ok(Object.keys(O.LOOKS).length >= 10); const ids = new Set(G.LIST.map((x) => (typeof x === 'string' ? x : x.id)).map((x) => x.replace(/^art:/, '')));
  for (const [id, l] of Object.entries(O.LOOKS)) { assert.ok(ids.has(l.pic.slice(4)), l.pic); const s0 = sanitize({}), p = O.lookPatch(id, s0), s = sanitize({ ...s0, ...p }); for (const k of Object.keys(l.s)) assert.equal(s[k], l.s[k], `${id}.${k}`); assert.equal(s.wallpaper.pic, l.pic); assert.equal(s.os.look, id); assert.equal(s.os.topbar, s0.os.topbar); assert.equal(s.hideTaskbar, s0.hideTaskbar); }
  assert.equal(O.lookPatch('nope', sanitize({})), null);
});
test('undoing a look restores every key it touched', () => {
  const s0 = sanitize({ accent: '#123456', radius: 12, os: { gap: 20, borders: true } }), snap = O.lookSnapshot(s0), after = { ...s0, ...O.lookPatch('onix', s0) }; assert.deepEqual({ ...after, ...snap }, s0);
});
test('os settings: everything new is off until asked, and bad values fall back', () => {
  const d = sanitize({}).os; for (const k of ['topbar', 'borders', 'titlebars', 'winE', 'splash', 'chime']) assert.equal(d[k], false, k); assert.deepEqual([d.rest, d.exGlass, d.look], [0, 100, '']); assert.deepEqual(DEFAULTS.os, O.OS_DEFAULTS);
  const b = O.sanitizeOs({ gap: 999, exGlass: 5, bar: 'x', corners: 1, rest: NaN, topbar: 'yes', corner: { tl: 'constructor', br: 'lock' }, look: '__proto__', junk: 1 }); assert.deepEqual([b.gap, b.exGlass, b.bar, b.corners, b.rest, b.topbar, b.corner.tl, b.corner.br, b.look, 'junk' in b], [40, 60, 'glass', 'default', 0, false, '', 'lock', '', false]);
  for (const v of [null, 5, 'x', []]) assert.deepEqual(O.sanitizeOs(v), O.sanitizeOs({}));
});
test('tiles stay inside the work area, leave the gap, and the same key cycles sizes', () => {
  for (const id of Object.keys(O.TILES)) { const r = O.tileRect(id, work, 10); assert.ok(r.x >= 0 && r.y >= 32 && r.x + r.w <= 1920 && r.y + r.h <= 1032, id); }
  const a = O.tileRect('left', work, 10), b = O.tileRect('right', work, 10); assert.equal(b.x - (a.x + a.w), 10); assert.equal(a.x, 10);
  const c = O.tileRect('left', work, 10, a), d = O.tileRect('left', work, 10, c), e = O.tileRect('left', work, 10, d); assert.ok(c.w < a.w && d.w > a.w); assert.deepEqual(e, a); assert.equal(O.tileRect('nope', work, 0), null);
});
test('arranging never overlaps windows, for 1 to 12 of them', () => {
  for (const k of Object.keys(O.ARRANGE)) for (let n = 0; n <= 12; n++) { const r = O.arrange(k, n, work, 8); assert.equal(r.length, n); for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = r[i], b = r[j]; assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${k} ${n}`); } }
});
test('scenes: same app, exact title first, each window once', () => {
  const s = [{ path: 'C:\\a.exe', title: 'uno' }, { path: 'c:\\A.exe', title: 'dos' }, { path: 'C:\\z.exe', title: 'z' }], open = [{ hwnd: 1, path: 'C:\\a.exe', title: 'dos' }, { hwnd: 2, path: 'C:\\a.exe', title: 'otro' }];
  assert.deepEqual(O.matchScene(s, open).map((m) => [m.saved.title, m.win.hwnd]).sort(), [['dos', 1], ['uno', 2]]);
});
test('window colors as Windows stores them, and readable text on any accent', () => {
  assert.equal(O.colorRef('#ff8000'), 0x0080ff); assert.equal(O.ink('#ffffff'), '#101318'); assert.equal(O.ink('#101010'), '#ffffff');
  assert.deepEqual(O.windowStyle(O.sanitizeOs({}), '#ff0000', true), { border: -1, caption: -1, text: -1 }); assert.equal(O.windowStyle(O.sanitizeOs({ borders: true }), '#ff0000', true).border, 255);
});
test('the top bar takes its strip from the work area', () => {
  const b = { x: 0, y: 0, width: 1920, height: 1080 }; assert.deepEqual(workArea('bottom', b, 90, 32), [0, 32, 1920, 990]); assert.deepEqual(workArea('top', b, 90, 32), [0, 122, 1920, 1080]); assert.deepEqual(workArea('left', b, 90), [90, 0, 1920, 1080]);
});
test('typed orders reach the new features and leave the old ones alone', () => {
  for (const [q, op, arg] of [['archivos', 'files', null], ['C:\\Users', 'files', 'C:\\Users'], ['lanzador', 'launcher', null], ['vista general', 'overview', null], ['pantalla de descanso', 'rest', null], ['sistema violeta', 'look', 'violeta'], ['mi aspecto', 'lookUndo', null], ['mitad izquierda', 'tile', 'left'], ['solo esta ventana', 'only', null], ['siempre encima', 'pin', null], ['transparencia ventana 80', 'fade', 80], ['guarda ventanas como Trabajo', 'sceneSave', 'Trabajo'], ['escena trabajo', 'sceneApply', 'trabajo']]) { const a = top(q); assert.ok(a, q); assert.deepEqual([a.type, a.op, a.arg], ['os', op, arg], q); }
  assert.equal(top('ventanas').panel, 'tiles'); assert.equal(top('sistemas').section, 'look');
  for (const q of ['descanso', '12*8', 'descargas', 'escritorio enfoque', 'fondo olas']) assert.notEqual((top(q) || {}).type, 'os', q);
});
test('launcher categories', () => { for (const [n, c] of [['Mozilla Firefox', 'Internet'], ['Discord', 'Hablar'], ['Spotify', 'Música y video'], ['Visual Studio Code', 'Programar'], ['Calculadora', 'Sistema y más']]) assert.equal(O.category(n), c, n); });
