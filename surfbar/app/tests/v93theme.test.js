'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../src/renderer/os.js');
const { sanitize } = require('../src/store.js');

// the two paths main.js uses: a choice by hand, and an exact restore
function app(start = {}) {
  let s = sanitize(start);
  const data = {};
  const looks = O.lookHistory(() => s, data, () => {}, (p) => (s = sanitize({ ...s, ...p })));
  return { data, looks, get s() { return s; }, set: (p) => (s = sanitize({ ...s, ...O.appearancePatch(s, p) })), wall: (c) => (s = sanitize({ ...s, wallpaper: O.chooseWall(s.wallpaper, c) })) };
}
const sources = (s) => ['wallColors', 'accentFromWindows', 'dailyAccent'].filter((k) => s[k]);

test('an old theme mark that no longer matches the screen changes nothing and says so', () => {
  const s = sanitize({ accent: '#ff3b3b', theme: 'dark', radius: 85, opacity: 66, dockSize: 82, wallpaper: { enabled: true, style: 'gallery', pic: 'art:arcos-negro', clock: true }, os: { look: 'violeta', bar: 'glass', borders: true, corners: 'round', gap: 12 } });
  assert.deepEqual([s.accent, s.wallpaper.pic, s.wallpaper.clock, s.colorSource], ['#ff3b3b', 'art:arcos-negro', true, 'own']);
  assert.deepEqual(O.deriveLook(s), { exact: '', last: 'violeta' });
});

test('a theme is chosen, changed in one part, and chosen again', () => {
  const a = app(); a.looks.change('violeta');
  assert.equal(O.deriveLook(a.s).exact, 'violeta'); assert.equal(a.s.colorSource, 'theme');
  const before = a.s; a.wall({ style: 'gallery', pic: 'art:arcos-negro' });
  assert.deepEqual(O.deriveLook(a.s), { exact: '', last: 'violeta' });
  assert.deepEqual({ ...a.s, wallpaper: 0 }, { ...before, wallpaper: 0 }); // only the background
  a.looks.change('violeta'); assert.equal(O.deriveLook(a.s).exact, 'violeta');
});

test('going back to your look keeps what you changed after the theme', () => {
  const a = app({ accent: '#123456', radius: 12 }); a.looks.change('onix');
  a.set({ accent: '#ff3b3b' }); a.looks.change();
  assert.deepEqual([a.s.accent, a.s.colorSource, a.s.radius, a.s.os.look], ['#ff3b3b', 'own', 12, '']);
  assert.equal(a.data.lookBefore, null);
});

test('undo of a theme is exact, and an older undo cannot run over a newer theme', () => {
  const a = app({ accent: '#123456' }), was = a.s, one = a.looks.change('duna');
  assert.deepEqual(a.looks.undo(one.token), was); assert.deepEqual(a.s, was);
  const old = a.looks.change('duna'); a.looks.change('lino'); assert.equal(a.looks.undo(old.token), null); assert.equal(O.deriveLook(a.s).exact, 'lino');
});

test('a look saved by an older version comes back with its own color', () => {
  const a = app(); a.looks.change('violeta');
  const own = sanitize({ accent: '#22c55e', radius: 30 });
  a.data.lookBefore = Object.fromEntries(['accent', 'theme', 'radius', 'opacity', 'dockSize', 'dockStyle', 'wallpaper', 'wallColors', 'hideTaskbar', 'os'].map((k) => [k, own[k]]));
  a.looks.change();
  assert.deepEqual([a.s.accent, a.s.colorSource, a.s.radius], ['#22c55e', 'own', 30]);
});

test('only one source gives the color, whichever comes after whichever', () => {
  const pick = { wall: { wallColors: true }, windows: { accentFromWindows: true }, daily: { dailyAccent: true }, own: { accent: '#ff3b3b' }, theme: { colorSource: 'theme' } };
  for (const first of Object.keys(pick)) for (const second of Object.keys(pick)) {
    const a = app(); a.set(pick[first]); a.set(pick[second]);
    assert.equal(a.s.colorSource, second, `${first} then ${second}`);
    assert.equal(sources(a.s).length, ['own', 'theme'].includes(second) ? 0 : 1, `${first} then ${second}`);
  }
});

test('layers never change the background, and only one background is active', () => {
  const a = app(); assert.equal(O.background(a.s.wallpaper), 'photo');
  a.wall({ viz: true }); assert.deepEqual([O.background(a.s.wallpaper), a.s.wallpaper.enabled, a.s.wallpaper.clock], ['photo', true, false]);
  a.wall({ viz: false }); assert.equal(a.s.wallpaper.enabled, false);
  a.wall({ style: 'aurora' }); a.wall({ clock: true }); assert.equal(O.background(a.s.wallpaper), 'aurora');
  a.wall({ style: 'photo' }); assert.deepEqual([O.background(a.s.wallpaper), a.s.wallpaper.enabled, a.s.wallpaper.clock], ['photo', true, true]);
});

test('a theme leaves the Windows taskbar and the top bar as you had them', () => {
  for (const on of [true, false]) { const a = app({ hideTaskbar: on, os: { topbar: on } }); a.looks.change('coral'); assert.deepEqual([a.s.hideTaskbar, a.s.os.topbar], [on, on]); }
});

test('the notice about the Windows taskbar shows only when Windows refused', () => {
  assert.equal(O.taskbarRefused(true, { state: 0 }), true); assert.equal(O.taskbarRefused(true, { state: 1 }), false);
  assert.equal(O.taskbarRefused(false, { state: 0 }), false); assert.equal(O.taskbarRefused(true, null), false); assert.equal(O.taskbarRefused(true, { state: 0 }, true), false);
});
