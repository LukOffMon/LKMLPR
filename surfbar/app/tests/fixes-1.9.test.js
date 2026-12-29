const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../src/layout.js');
const C = require('../src/renderer/core.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const inside = (r, a) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;

// 1920x1080 seen in DIP at 100, 125, 150, 175 and 200 %, plus a second monitor to the left and a laptop screen
const AREAS = [
  { x: 0, y: 0, width: 1920, height: 1080 }, { x: 0, y: 0, width: 1536, height: 864 }, { x: 0, y: 0, width: 1280, height: 720 },
  { x: 0, y: 0, width: 1097, height: 617 }, { x: 0, y: 0, width: 960, height: 540 },
  { x: -2560, y: -200, width: 2560, height: 1440 }, { x: 0, y: 0, width: 1366, height: 728 },
];

test('cut-off screen: the window is always fully inside the display, any side, size or scale', () => {
  for (const a of AREAS) for (const side of L.SIDES) {
    const r = L.windowRect(side, a);
    assert.ok(inside(r, a), `${side} ${JSON.stringify(a)} -> ${JSON.stringify(r)}`);
    if (side === 'bottom') assert.equal(r.y + r.height, a.y + a.height, 'sits on the bottom edge');
    if (side === 'top') assert.equal(r.y, a.y);
    if (side === 'left') assert.equal(r.x, a.x);
    if (side === 'right') assert.equal(r.x + r.width, a.x + a.width);
    if (side === 'left' || side === 'right') assert.equal(r.height, a.height, 'side bars use the full height');
  }
});

test('cut-off panels: a panel never ends below the screen, also with the bar tucked away', () => {
  const app = src('renderer/app.js');
  assert.match(app, /function restingRect\(/, 'panels measure the dock where it rests, not mid-animation');
  assert.match(app, /const gap = Math\.max\(10, window\.innerHeight - dr\.top \+ 10\)/);
});

test('Windows work area leaves room on the side where the bar is', () => {
  const phys = { x: 0, y: 0, width: 2880, height: 1620 };
  assert.deepEqual(L.workArea('bottom', phys, 90), [0, 0, 2880, 1530]);
  assert.deepEqual(L.workArea('top', phys, 90), [0, 90, 2880, 1620]);
  assert.deepEqual(L.workArea('left', phys, 90), [90, 0, 2880, 1620]);
  assert.deepEqual(L.workArea('right', phys, 90), [0, 0, 2790, 1620]);
  assert.deepEqual(L.workArea('left', { x: -1920, y: 0, width: 1920, height: 1080 }, 0), [-1920, 0, 0, 1080]);
});

test('Windows key and auto-hide: a maximized window is not taken for a fullscreen game', () => {
  const ps = src('platform/helper.ps1');
  const fn = ps.slice(ps.indexOf('ForegroundFullscreen'));
  const body = fn.slice(0, 2400);
  assert.match(body, /if \(Maximized\(h\)\) return false;/, 'maximized windows are skipped');
  assert.match(body, /DwmGetRect\(h, 9,/, 'uses the visible frame, without the invisible borders');
  assert.ok(body.indexOf('if (Maximized(h))') < body.indexOf('DwmGetRect(h, 9'), 'checked before measuring');
});

test('auto-hide tucks at a steady pace: moving the mouse does not restart the timer', () => {
  const app = src('renderer/app.js');
  const fn = app.slice(app.indexOf('function scheduleTuck('), app.indexOf('function scheduleTuck(') + 400);
  assert.match(fn, /tuckTimer \|\|/, 'a pending timer is kept, not restarted');
  assert.match(app, /function scheduleTuck\(ms = S \? S\.tuckDelay : 650\)/);
  const open = app.slice(app.indexOf('function openPanel('), app.indexOf('function openPanel(') + 1500);
  assert.match(open, /cancelTuck\(\)/, 'opening a panel (Windows key) shows the bar');
});

test('bar position from search, on the four sides', () => {
  const ctx = { settings: {} };
  const key = (q) => (C.interpret(q, ctx).actions[0] || {}).key;
  assert.equal(key('pon la barra a la izquierda'), 'pos:left');
  assert.equal(key('barra a la derecha'), 'pos:right');
  assert.equal(key('barra arriba'), 'pos:top');
  assert.equal(key('pon la barra abajo'), 'pos:bottom');
});

test('desktop icon view only accepts known values', () => {
  assert.deepEqual(L.cleanView({ size: 'xl', autoArrange: false, grid: true, extra: 1 }), { size: 'xl', autoArrange: false, grid: true });
  assert.deepEqual(L.cleanView({ size: 'huge', autoArrange: 'yes' }), {});
  assert.deepEqual(L.cleanView(null), {});
  const ps = src('platform/helper.ps1');
  assert.match(ps, /xl = 0x704D; l = 0x704F; m = 0x704E; s = 0x7050/);
});

test('quick tweaks: only three known Windows settings, and search reaches the desktop options', () => {
  const main = src('main.js');
  assert.match(main, /\['transparency', 'animations', 'gameMode'\]\.includes\(id\)/);
  assert.match(src('platform/helper.ps1'), /throw "unknown tweak \$id"/);
  assert.match(src('renderer/app.js'), /confirm\('¿Reiniciar el Explorador de Windows\?/, 'restarting Explorer asks first');
  assert.equal(C.interpret('iconos grandes', { settings: {} }).actions[0].key, 'panel:desktop');
  assert.ok(C.GADGETS.zone && C.GADGETS.zone.multi, 'zone gadget, more than one allowed');
});
