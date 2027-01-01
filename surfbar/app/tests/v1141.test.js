// 1.14.1: gadgets out of Alt+Tab, no strip under maximized windows, and the bar on the other sides.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createGadgets } = require('../src/gadgets.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

function fakes(gadgets) {
  const made = [], sunk = [];
  class BrowserWindow {
    constructor(o) { this.o = o; this.vis = true; this.id = made.length + 1; made.push(this); this.webContents = { setWindowOpenHandler() {}, on() {}, send() {} }; }
    setOpacity() {} loadFile() {} once() {} on() {} isDestroyed() { return false; }
    isVisible() { return this.vis; } showInactive() { this.vis = true; } hide() { this.vis = false; }
    isAlwaysOnTop() { return this.o.alwaysOnTop; }
    getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(this.id)); return b; }
  }
  const store = { data: { gadgets }, settings: { gadgetsShown: true, gadgetOpacity: 100 }, saveData() {}, setSettings() {} };
  const screen = { getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) };
  return { made, sunk, g: createGadgets({ BrowserWindow, screen, store, isWin: true, toBottom: (h) => sunk.push(h) }) };
}

test('gadgets are tool windows, so Alt+Tab never lists them', () => {
  const { made, g } = fakes([{ id: 'a', type: 'clock', size: 'm', x: 0, y: 0, opts: {} }]);
  g.sync();
  assert.equal(made[0].o.type, 'toolbar');
});

test('after a full-screen app, gadgets return behind the windows; «always visible» ones stay on top', () => {
  const { made, sunk, g } = fakes([{ id: 'a', type: 'clock', size: 'm', x: 0, y: 0, opts: {} }, { id: 'b', type: 'moon', size: 'm', x: 300, y: 0, top: true, opts: {} }]);
  g.sync();
  assert.deepEqual(sunk, []);
  g.setFullscreen(true);
  assert.ok(made.every((w) => !w.vis));
  g.setFullscreen(false);
  assert.ok(made.every((w) => w.vis));
  assert.deepEqual(sunk, [[1]]);
});

test('Alt+Tab and Win+Tab are not a full-screen app', () => {
  const ps = src('platform/helper.ps1');
  const fn = ps.slice(ps.indexOf('static bool ForegroundFullscreen'), ps.indexOf('static bool ForegroundFullscreen') + 2000);
  for (const c of ['XamlExplorerHostIslandWindow', 'MultitaskingViewFrame', 'TaskSwitcherWnd']) assert.ok(fn.includes(c), c);
  assert.match(ps, /'win\.bottom' \{/);
});

test('a bar that hides itself reserves no screen space, and its window moves at once', () => {
  const main = src('main.js');
  assert.match(src('layout.js'), /reserve: s\.autoHideDock \? 0 :/);
  assert.match(main, /if \('position' in patch && before\.position !== s\.position\) layoutWindow\(\);/);
});

test('open panels are placed again when they grow or the bar changes side', () => {
  const app = src('renderer/app.js'), css = src('renderer/style.css');
  assert.match(app, /new ResizeObserver\(\(\) => positionPanel\(\)\)/);
  assert.match(app, /if \(place !== lastPlace\)/);
  for (const c of ['.day', '.bi', '.mo', '.pv', '.trayic']) assert.ok(css.includes(`:not(${c})`), c);
});
