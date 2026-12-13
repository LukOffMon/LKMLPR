// 1.11: the animated wallpaper on Windows 11 24H2+, a gear for Settings, and the broken bar-style picker
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/renderer/core.js');
const { sanitize } = require('../src/store.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('Settings gear: in the catalog, added once to existing docks, and removing it sticks', () => {
  assert.ok(C.WIDGETS.settings);
  const old = sanitize({ widgets: ['search', 'apps', 'clock'] });
  assert.equal(old.widgets[old.widgets.length - 1], 'settings');
  assert.equal(old.settingsMigrated, true);
  const removed = sanitize({ ...old, widgets: ['search', 'apps', 'clock'] });
  assert.ok(!removed.widgets.includes('settings'));
  assert.ok(/settings: W_settings/.test(src('renderer/app.js')));
});

test('the key the 1.10 bar-style picker saved by mistake is dropped', () => {
  const s = sanitize({ undefined: 'wave', wallpaper: { enabled: true, vizStyle: 'wave' } });
  assert.ok(!Object.prototype.hasOwnProperty.call(s, 'undefined'));
  assert.equal(s.wallpaper.vizStyle, 'wave');
  // the generic picker wiring only takes pickers that name their setting
  assert.ok(src('renderer/app.js').includes("$$('.segctl[data-k]', pane)"));
});

test('Settings opens on Home from the dock menus', () => {
  const a = src('renderer/app.js');
  assert.ok(!a.includes("if (r === 'settings') openPanel('settings', null, { tab: 'appearance'"));
});

test('wallpaper on Windows 11 24H2+: child of Progman under the icons, opaque', () => {
  const h = src('platform/helper.ps1');
  assert.ok(/FindWindowEx\(progman, IntPtr\.Zero, "WorkerW", null\) != IntPtr\.Zero/.test(h));
  assert.ok(/SetParent\(me, progman\)/.test(h));
  assert.ok(/SetLayeredWindowAttributes\(me, 0, 255, 2\)/.test(h));
  assert.ok(/SetWindowPos\(me, icons,/.test(h));
});

test('visualizer bands reach the right side', () => {
  const bytes = new Uint8Array(1024).fill(90);
  const b = C.vizBands(bytes, 48000, 2048, 64);
  assert.ok(b[63] > b[0], 'highs are lifted so the right side moves');
  assert.ok(b.every((v) => v >= 0 && v <= 1));
});
