// 2.0: colors from the wallpaper, audio visualizer, helper lanes and the bugs from the field log.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/renderer/core.js');
const { sanitize } = require('../src/store.js');
const { laneOf, WinHelper } = require('../src/platform/index.js');

// a BGRA bitmap made of one color (what nativeImage.toBitmap() gives on Windows)
const bitmap = (r, g, b, n = 3000) => { const a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = b; a[i * 4 + 1] = g; a[i * 4 + 2] = r; a[i * 4 + 3] = 255; } return a; };

test('palette: a pink wallpaper gives a pink accent and a dark pink tint', () => {
  const p = C.paletteFromPixels(bitmap(230, 140, 170));
  const [h, s, l] = C.rgbToHsl(...C.hslToRgb(...C.rgbToHsl(parseInt(p.accent.slice(1, 3), 16), parseInt(p.accent.slice(3, 5), 16), parseInt(p.accent.slice(5, 7), 16))));
  assert.ok(h > 320 || h < 10, `pink hue, got ${h}`);
  assert.ok(s >= 0.5 && l > 0.55 && l < 0.75, 'readable on a dark dock');
  for (const c of [p.surface, p.panel]) assert.ok(Math.max(...c) < 60, 'surfaces stay dark');
  assert.ok(p.panel[0] > p.surface[0], 'panels a touch lighter than the dock');
});

test('palette: gray pictures keep the accent; tiny color specks do not win', () => {
  assert.equal(C.paletteFromPixels(bitmap(120, 120, 120)).accent, null);
  const mostlyGray = bitmap(110, 110, 110, 3000);
  for (let i = 0; i < 20; i++) { mostlyGray[i * 4] = 0; mostlyGray[i * 4 + 1] = 0; mostlyGray[i * 4 + 2] = 255; }
  assert.equal(C.paletteFromPixels(mostlyGray).accent, null);
});

test('palette: the biggest colored area wins, in RGBA too', () => {
  const n = 3000, a = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const blue = i < n * 0.7; a.set(blue ? [30, 90, 220, 255] : [220, 60, 40, 255], i * 4); }
  const p = C.paletteFromPixels(a, { bgra: false });
  const [h] = C.rgbToHsl(parseInt(p.accent.slice(1, 3), 16), parseInt(p.accent.slice(3, 5), 16), parseInt(p.accent.slice(5, 7), 16));
  assert.ok(h > 200 && h < 240, `blue wins, got hue ${h}`);
});

test('visualizer bands: bass on the left, highs on the right, all within 0..1', () => {
  const bins = new Uint8Array(1024).map((_, i) => (i < 30 ? 230 : 10));
  const b = C.vizBands(bins, 48000, 2048, 16);
  assert.equal(b.length, 16);
  assert.ok(b.every((v) => v >= 0 && v <= 1));
  assert.ok(b[0] > 0.6 && b[15] < 0.1);
  assert.deepEqual(C.vizBands(null, 48000, 2048, 4), [0, 0, 0, 0]);
  const s = C.vizSmooth([0, 1], [1, 0]);
  assert.ok(s[0] > 0.5 && s[1] > 0.8, 'rises fast, falls slowly');
});

test('settings: new wallpaper options are validated', () => {
  const d = sanitize({});
  assert.equal(d.wallColors, false);
  assert.equal(d.wallPalette, null);
  assert.equal(d.wallpaper.viz, false);
  assert.equal(d.wallpaper.vizStyle, 'bars');
  const ok = sanitize({ wallColors: 1, wallPalette: { accent: '#E8789D', surface: [24, 14, 18], panel: [32, 19, 24] }, wallpaper: { enabled: true, style: 'photo', viz: true, vizStyle: 'mirror' } });
  assert.equal(ok.wallColors, true);
  assert.deepEqual(ok.wallPalette, { accent: '#e8789d', surface: [24, 14, 18], panel: [32, 19, 24] });
  assert.equal(ok.wallpaper.style, 'photo');
  assert.equal(ok.wallpaper.vizStyle, 'mirror');
  assert.equal(sanitize({ wallPalette: { accent: 'pink', surface: [1, 2], panel: [] } }).wallPalette, null);
  assert.equal(sanitize({ wallpaper: { vizStyle: 'laser' } }).wallpaper.vizStyle, 'bars');
});

test('visualizer gadget is in the catalog', () => {
  assert.ok(C.GADGETS.visualizer);
  assert.deepEqual(C.gadgetSize('visualizer', 'm'), { w: 380, h: 150 });
});

test('helper lanes: slow scans and icons never block clicks on the dock', () => {
  for (const c of ['apps', 'wifi.list', 'devices.list', 'bt.list', 'startup.list', 'taskbar.pins', 'usb.list']) assert.equal(laneOf(c), 'slow', c);
  assert.equal(laneOf('icon'), 'icon');
  // stateful or instant commands stay on the main helper
  for (const c of ['focus', 'tick', 'volume.set', 'tray.start', 'winkey', 'taskbar.hide', 'desktop.attach', 'media.cmd']) assert.equal(laneOf(c), 'main', c);
});

test('helper: writing to a helper that died rejects instead of crashing SurfBar (EPIPE)', async () => {
  const h = new WinHelper();
  h.proc = { stdin: { writable: false, write() { throw new Error('EPIPE'); } } };
  h.ready = Promise.resolve();
  await assert.rejects(h.call('focus', {}, 1000), /helper exited/);
  assert.equal(h.pending.size, 0);
});

test('sys:media hands back a plain value (no timer object to clone)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes("h('sys:media'"));
  assert.ok(line && !/then\(\(\) => setTimeout/.test(line), line);
});
