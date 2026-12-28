'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const { sanitize } = require('../src/store');
const { createLiquidPlayer, sanitizeLiquidData } = require('../src/liquid-player');
const C = require('../src/renderer/core');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const FLAT = Array(10).fill(0);

test('settings: glass, icon style, previews and the new scenes are validated', () => {
  const d = sanitize({});
  assert.deepEqual([d.glassBlur, d.glassShine, d.iconStyle, d.windowPreviews], [50, 30, 'normal', true]);
  const s = sanitize({ glassBlur: 900, glassShine: -4, iconStyle: 'x', windowPreviews: false, wallpaper: { vizStyle: 'horizon' } });
  assert.deepEqual([s.glassBlur, s.glassShine, s.iconStyle, s.windowPreviews, s.wallpaper.vizStyle], [100, 0, 'normal', false, 'horizon']);
  assert.equal(sanitize({ iconStyle: 'tint' }).iconStyle, 'tint');
});

test('equalizer: ten bands within ±12 dB, kept on disk and sent to the audio window', async () => {
  assert.deepEqual(sanitizeLiquidData({}).eq, { on: false, gains: FLAT });
  assert.deepEqual(sanitizeLiquidData({ eq: { on: 1, gains: [99, -99, 'x', NaN, 3] } }).eq, { on: true, gains: [12, -12, 0, 0, 3, 0, 0, 0, 0, 0] });
  const t = { id: 's:1', t: 'T', a: 'A', d: 100, u: 'u', c: '' }, sent = [], data = {};
  const liquid = { loaded: true, ready: async () => ({}), track: () => t, tracks: () => [t], allIds: () => ['s:1'], playlist: () => null };
  const p = createLiquidPlayer({ liquid, data, save() {}, broadcast() {}, createWindow: () => ({ send: (c) => sent.push(c), destroy() {} }) });
  await p.cmd('eq', { on: true, gains: [6, ...Array(9).fill(0)] });
  assert.equal(p.state().eq.gains[0], 6);
  await p.playTrack('s:1', ['s:1']);
  assert.equal(sent.find((c) => c.op === 'load').eq.gains[0], 6, 'a song starts with the curve already on');
  await p.cmd('eq', { on: false });
  assert.deepEqual([sent.at(-1).op, sent.at(-1).eq.on, sent.at(-1).eq.gains[0]], ['eq', false, 6], 'turning it off keeps the curve');
  assert.match(src('main.js'), /LCMD = [^\n]*'eq'/, 'the dock may send it');
});

test('search: control center, calculator, equalizer and icon styles', () => {
  const first = (q) => C.interpret(q, { settings: { widgets: [] } }).actions[0];
  const app = src('renderer/app.js'), panels = app.match(/const PANELS = \{[^}]*\}/)[0];
  for (const [q, name] of [['centro de control', 'toggles'], ['calculadora', 'calc'], ['ecualizador', 'media']]) {
    assert.equal(first(q).panel, name, q);
    assert.match(panels, new RegExp(`\\b${name}: `), `the ${name} panel exists`);
  }
  assert.deepEqual([first('iconos de vidrio').setting, first('iconos de vidrio').value], ['iconStyle', 'glass']);
});

test('visualizer: every scene is accepted in settings and draws', () => {
  let calls = [];
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : (...a) => { calls.push(k + a.join()); a.forEach((n) => typeof n === 'number' && assert.ok(Number.isFinite(n), String(k))); }), set: (o, k, v) => { o[k] = v; return true; } });
  const w = { SurfCore: C, addEventListener() {} };
  vm.runInNewContext(src('renderer/viz.js'), { window: w, navigator: { userAgent: '' }, document: { addEventListener() {} }, performance, requestAnimationFrame() {}, console, Math, Float32Array, Uint8Array, setTimeout, clearTimeout });
  const ids = w.SurfViz.STYLES.map((s) => s[0]);
  assert.ok(['contour', 'horizon', 'eyes'].every((x) => ids.includes(x)));
  const seen = new Set();
  for (const vizStyle of ids) {
    assert.equal(sanitize({ wallpaper: { vizStyle } }).wallpaper.vizStyle, vizStyle);
    for (const lvl of [0, 1]) w.SurfViz.draw(g, Array(w.SurfViz.N).fill(lvl), { x: 0, y: 0, w: 300, h: 120 }, { style: vizStyle, color: '#3d8bff', time: 2 });
    seen.add(calls.join()); calls = [];
  }
  assert.equal(seen.size, ids.length, 'no two scenes draw the same');
});

test('window previews: the pointer reaches them, and no class of theirs hides an icon', () => {
  const app = src('renderer/app.js');
  assert.match(app, /closest\('#dock, \.panel, \.toast, \.wprev'\)/);
  assert.doesNotMatch(app, /host\.classList\.add\('pv'\)/, '«#dock .pv» is hidden in style.css');
  assert.ok(C.GADGETS.cassette);
});
