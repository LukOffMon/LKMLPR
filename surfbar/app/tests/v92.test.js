'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/renderer/song.js');
const C = require('../src/renderer/core.js');
const X = require('../src/renderer/extras.js');
const { createSong } = require('../src/song.js');
const { DEFAULTS } = require('../src/store.js');

test('LRC: several stamps per line, tags skipped, word stamps dropped, in order', () => {
  assert.equal(G.parseLrc('[offset:500]\n[00:02.00]a')[0].t, 1.5);
  const l = G.parseLrc('[ar:X]\n[00:10.50][01:00]Coro\r\n[00:02.00]<00:02.00>Hola <00:02.50>mar\n[00:05.00]\nsin marca');
  assert.deepEqual(l, [{ t: 2, text: 'Hola mar' }, { t: 5, text: '' }, { t: 10.5, text: 'Coro' }, { t: 60, text: 'Coro' }]);
  assert.deepEqual([G.lineAt(l, 0), G.lineAt(l, 2), G.lineAt(l, 9.9), G.lineAt(l, 999), G.lineAt([], 3)], [-1, 0, 1, 3, -1]);
  assert.deepEqual(G.parseLrc(null), []);
});

test('lyrics: only synced ones of the same length; the closest wins and the album breaks ties', () => {
  const h = (id, duration, albumName, syncedLyrics = '[00:01]a') => ({ id, duration, albumName, syncedLyrics });
  assert.equal(G.pick([h(1, 204, 'A'), h(2, 201, 'B'), h(3, 201, 'Mio'), h(4, 200, 'C', '')], { duration: 200, album: 'mio' }).id, 3);
  assert.equal(G.pick([{ ...h(1, 200, ''), trackName: 'Uno (en vivo)' }, { ...h(2, 200, ''), trackName: 'uno' }], { title: 'Uno', duration: 200 }).id, 2);
  assert.equal(G.pick([h(1, 230, 'A')], { duration: 200 }), null);
  assert.equal(G.pick({ message: 'no' }, { duration: 200 }), null);
});

test('a video page title becomes artist and song', () => {
  assert.deepEqual(G.queries('Nova Lane - Golden Hour (Official Video)', 'NovaLaneVEVO')[0], { artist: 'Nova Lane', title: 'Golden Hour' });
  assert.deepEqual(G.queries('Golden Hour - Remastered 2011', 'Nova Lane'), [{ artist: 'Nova Lane', title: 'Golden Hour' }]);
  assert.deepEqual(G.queries('Nova Lane - Golden Hour', 'Nova Lane'), [{ artist: 'Nova Lane', title: 'Golden Hour' }]);
  assert.deepEqual(G.queries('Solo título', ''), []);
});

test('position counts between notices, stops when paused and never passes the end', () => {
  const m = { position: 10, at: 1000, playing: true, rate: 1, duration: 15 };
  assert.equal(G.position(m, 3000), 12); assert.equal(G.position(m, 99000), 15);
  assert.equal(G.position({ ...m, playing: false }, 9000), 10); assert.equal(G.position({ ...m, at: 0 }, 9000), 10); assert.equal(G.position(null, 1), 0);
});

test('unread count and who uses the microphone', () => {
  assert.deepEqual(['(3) WhatsApp', '(99+) Correo', 'Informe (2024)', '(2024)x', ''].map(G.unread), [3, 99, 0, 0, 0]);
  assert.deepEqual(C.usingNow('microphone|discord\nwebcam|Zoom\nmicrophone|SurfBar\nbasura'), [{ k: 'mic', app: 'Discord' }, { k: 'cam', app: 'Zoom' }]);
  assert.deepEqual(C.usingNow(null), []);
});

const img = { isEmpty: () => false, getSize: () => ({ width: 640, height: 640 }), resize: () => img, toBitmap: () => Buffer.alloc(4), toJPEG: () => Buffer.from('jpg') };
function rig({ lyrics = true, hits = [{ duration: 200, syncedLyrics: '[00:01]a' }], art = (t) => ({ title: t, data: 'AAAA' }) } = {}) {
  const sent = [], urls = []; let on = lyrics;
  const song = createSong({ nativeImage: { createFromBuffer: () => img }, paletteFromPixels: () => ({ accent: '#112233', surface: [1, 2, 3], panel: [1, 2, 3] }), sysArt: async () => art(song.now && song.now.title),
    fetchImpl: async (u) => { urls.push(String(u)); return { ok: true, json: async () => hits }; }, wantLyrics: () => on, broadcast: (s) => sent.push(s && { ...s }), wait: async () => {} });
  return { song, sent, urls, turnOn: () => { on = true; } };
}
const settle = () => new Promise((r) => setTimeout(r, 20));
const M = { source: 'system', title: 'Uno', artist: 'Ana', album: 'Secreto', duration: 200 };

test('lyrics off: not a single request; turning them on asks with title and artist only', async () => {
  const r = rig({ lyrics: false }); r.song.set(M); await settle();
  assert.equal(r.urls.length, 0); assert.equal(r.song.now.lyric, 'off'); assert.match(r.song.now.art, /^data:image\/jpeg/); assert.equal(r.song.now.colors.accent, '#112233');
  r.turnOn(); r.song.again(); await settle();
  assert.deepEqual([...new URL(r.urls[0]).searchParams], [['artist_name', 'Ana'], ['track_name', 'Uno']]);
  assert.equal(r.song.now.lyric, 'ok');
});

test('skipping songs: the old answer never lands on the new one, and going back does not ask again', async () => {
  const r = rig(); r.song.set(M); r.song.set({ ...M, title: 'Dos' }); await settle();
  assert.equal(r.song.now.title, 'Dos'); assert.equal(r.urls.length, 1); assert.match(r.urls[0], /Dos/);
  r.song.set(M); await settle(); r.song.set({ ...M, title: 'Dos' }); await settle();
  assert.equal(r.urls.length, 2); assert.equal(r.song.now.lyric, 'ok');
  r.song.set(null); assert.equal(r.song.now, null); assert.equal(r.sent.at(-1), null);
});

test('a cover that still belongs to the previous song is not used', async () => {
  const r = rig({ art: () => ({ title: 'Otra', data: 'AAAA' }) }); r.song.set(M); await settle();
  assert.equal(r.song.now.art, '');
});

test('anything that goes online or covers the screen starts off', () => {
  for (const k of ['lyrics', 'lyricLine', 'songScene']) assert.equal(DEFAULTS[k] ?? X.OPT_DEFAULTS[k], false, k);
  assert.ok(C.WIDGETS.lang && !DEFAULTS.widgets.includes('lang'));
});

const O = require('../src/renderer/os.js');
const { sanitize } = require('../src/store.js');

test('copied links lose their trackers and nothing else', () => {
  assert.equal(C.cleanLink('https://a.mx/x?utm_source=z&id=3&fbclid=9#p'), 'https://a.mx/x?id=3#p');
  assert.equal(C.cleanLink('https://youtu.be/abc?si=TRACK&t=30'), 'https://youtu.be/abc?t=30');
  assert.equal(C.cleanLink('https://a.mx/?utm_source=z'), 'https://a.mx/');
  for (const t of ['https://a.mx/x?si=1&id=%20a', 'https://a.mx/#/r?utm_source=1 texto', 'hola https://a.mx/?utm_source=z', '']) assert.equal(C.cleanLink(t), t);
});

test('names beside the icons drop the app and the unread count', () => {
  assert.equal(C.shortTitle('Informe final - Word', 'Word'), 'Informe final');
  assert.equal(C.shortTitle('(3) WhatsApp', 'WhatsApp'), 'WhatsApp');
  assert.equal(C.shortTitle('', 'Discord'), 'Discord');
});

test('window border: none, yours on the active one, or as Windows has it', () => {
  const s = (o, a) => O.windowStyle({ ...O.OS_DEFAULTS, ...o }, '#112233', a).border;
  assert.equal(s({}, true), -1); assert.equal(s({ noBorder: true }, true), -2);
  assert.equal(s({ noBorder: true, borders: true }, false), -2); assert.equal(s({ noBorder: true, borders: true }, true), O.colorRef('#112233'));
  assert.equal(O.sanitizeOs({ backGlass: 5 }).backGlass, 60); assert.equal(O.sanitizeOs({}).backGlass, 100);
});

test('your own style is text with a limit, and what touches other programs starts off', () => {
  assert.equal(sanitize({ ownCss: 'a{\n}' }).ownCss, 'a{\n}'); assert.equal(sanitize({ ownCss: { x: 1 } }).ownCss, ''); assert.equal(sanitize({ ownCss: 'x'.repeat(30000) }).ownCss.length, 20000);
  for (const k of ['altDrag', 'centerNew', 'shakeFind', 'cleanLinks', 'island', 'solidMax']) assert.equal(DEFAULTS[k], false, k);
});
