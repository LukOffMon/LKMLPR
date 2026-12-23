'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../src/renderer/gallery.js');
const C = require('../src/renderer/core.js');
const { createGallery, PIC } = require('../src/gallery-store');
const { sanitize } = require('../src/store');
const jpg = (n = 1) => Buffer.from([0xff, 0xd8, 0xff, n, 0xff, 0xd9]);
const fresh = () => { const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'surfbar-gal-')), 'gallery'); return [createGallery(d), d]; };

test('gallery: 35 wallpapers with unique ids and names, all valid as a setting', () => {
  assert.equal(G.LIST.length, 35);
  assert.equal(new Set(G.LIST.map((x) => x.id)).size, 35);
  assert.equal(new Set(G.LIST.map((x) => x.name)).size, 35);
  G.LIST.forEach((x) => assert.match('art:' + x.id, PIC));
});

test('settings: the gallery needs a valid picture; paths never get through', () => {
  const w = (o) => sanitize({ wallpaper: { enabled: true, ...o } }).wallpaper;
  assert.equal(w({ style: 'gallery', pic: 'art:papel-negro' }).style, 'gallery');
  assert.equal(w({ style: 'gallery', pic: '../../x' }).style, 'waves');
  assert.equal(w({ style: 'gallery', pic: 'mine:../../../a' }).pic, '');
  assert.equal(w({ style: 'aurora', pic: 'art:papel-negro' }).pic, 'art:papel-negro');
});

test('gallery files: keeps few drawn ones, never your pictures; refuses what is not a JPEG', () => {
  const [g, dir] = fresh();
  assert.equal(g.fileOf('art:papel-negro', 10, 10), null);
  const mine = g.addMine(jpg(9));
  assert.equal(g.addMine(jpg(9)), mine); // same picture, once
  G.LIST.slice(0, 10).forEach((x, i) => g.saveArt(x.id, 10, 10, jpg(i)));
  assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('art-')).length, 6);
  assert.equal(g.mine().length, 1);
  assert.throws(() => g.addMine(Buffer.from('<svg onload=1>')));
  assert.throws(() => g.saveArt('../evil', 10, 10, jpg()));
  assert.equal(g.removeMine('art:' + G.LIST[9].id), false);
  assert.equal(g.removeMine(mine), true);
  assert.equal(g.fileOf(mine), null);
});

test('a random wallpaper is never the current one', () => {
  for (let i = 0; i < 40; i++) assert.equal(C.randomPic(G.LIST.slice(0, 2), 'art:' + G.LIST[0].id), 'art:' + G.LIST[1].id);
});
