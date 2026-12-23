'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Lq = require('../src/liquid');
const { createLiquidPlayer, sanitizeLiquidData } = require('../src/liquid-player');
const C = require('../src/renderer/core');

const SRC = [{ name: 'a', base: 'https://a.r2.dev/' }, { name: 'b', base: 'https://b.r2.dev' }];
const rows = {
  a: [
    { id: '1', title: 'Let It Happen', artist: 'Tame Impala', duration: '7:47', src: '001-100/001 - Tame Impala - Let It Happen.mp3' },
    { id: '2', title: 'Afterthought', artist: 'Tame Impala', duration: '4:03', src: 'x/Afterthought (#1).mp3' },
    { id: 'old', title: 'Dup', artist: 'X', duration: '1:00', src: 'dup.mp3' },
  ],
  b: [
    { id: '9', title: 'Let It Happen', artist: 'Tame Impala', duration: '7:47', src: 'https://cdn.example/full.mp3', cover: 'c/9.jpg' },
    { id: '10', title: 'Mr. Vain', artist: 'Culture Beat', duration: 'bad', src: 'v.mp3' },
  ],
};
const catalog = {
  aliases: { 'a:old': 'b:10' },
  songCoverFiles: ['covers/songs/song-01.jpg'],
  songCovers: { 'a:1': 0 },
  playlists: [
    { id: 'p1', name: 'Psico', description: 'd', cover: { type: 'image', src: 'covers/cover-02.jpg' }, trackIds: ['a:1', 'a:old', 'gone:1'] },
    { id: 'empty', name: 'Nada', trackIds: ['gone:2'] },
  ],
};

test('Liquid library: urls, covers, aliases and playlists', () => {
  const lib = Lq.buildLibrary(rows, catalog, SRC);
  assert.deepEqual(lib.tracks.map((t) => t.id), ['a:1', 'a:2', 'b:9', 'b:10'], 'merged id skipped');
  const [t1, t2, t9, t10] = lib.tracks;
  assert.equal(t1.u, 'https://a.r2.dev/001-100/001%20-%20Tame%20Impala%20-%20Let%20It%20Happen.mp3');
  assert.equal(t2.u, 'https://a.r2.dev/x/Afterthought%20(%231).mp3');
  assert.equal(t9.u, 'https://cdn.example/full.mp3', 'full URLs untouched');
  assert.equal(t1.c, 'https://lukoffmon.github.io/LiquidBrush/covers/songs/song-01.jpg');
  assert.equal(t9.c, 'https://b.r2.dev/c/9.jpg');
  assert.equal(t2.c, '');
  assert.equal(t1.d, 467); assert.equal(t10.d, 0);
  assert.equal(lib.playlists.length, 1, 'playlists with no playable songs are dropped');
  assert.deepEqual(lib.playlists[0].ids, ['a:1', 'b:10'], 'old ids follow their alias, missing ones are dropped');
  assert.equal(lib.playlists[0].cover, 'https://lukoffmon.github.io/LiquidBrush/covers/cover-02-sm.jpg');
});

test('Liquid search: accents, ranking and one copy per song', () => {
  const lib = Lq.buildLibrary(rows, catalog, SRC);
  const r = Lq.search(lib, 'tame impala');
  assert.deepEqual(r.map((t) => t.t), ['Afterthought', 'Let It Happen'], 'duplicate from the second bucket hidden');
  assert.equal(Lq.search(lib, 'LET it')[0].t, 'Let It Happen');
  assert.equal(Lq.search(lib, 'vaín')[0].t, 'Mr. Vain');
  assert.deepEqual(Lq.search(lib, '   '), []);
  assert.equal(Lq.secs('1:02:03'), 3723);
});

test('Liquid library is kept on disk for the next start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liq-'));
  try {
    let calls = 0;
    const fetchImpl = async (url) => {
      calls++;
      const name = (url.match(/musica\/(\w+)\.json$/) || [])[1];
      const body = name === 'pepper' ? [{ id: '1', title: 'Hola', artist: 'Yo', duration: '1:00', src: 'h.mp3' }] : url.endsWith('catalog.json') ? { playlists: [] } : [];
      return { ok: true, status: 200, json: async () => body };
    };
    const a = Lq.createLiquid({ fetchImpl, dir });
    assert.equal(a.loaded, false);
    await a.ready();
    assert.equal(a.track('pepper:1').t, 'Hola');
    const b = Lq.createLiquid({ fetchImpl: async () => { throw new Error('offline'); }, dir });
    assert.equal((await b.ready()).tracks.length, 1, 'disk copy works offline');
    assert.equal(b.loaded, true);
    assert.ok(calls >= 7);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('which player shows: Liquid when used, Windows otherwise', () => {
  const sysPlaying = { title: 'Song', app: 'Spotify.exe', playing: true };
  const sysPaused = { ...sysPlaying, playing: false };
  const liqPlaying = { track: { id: 'x' }, playing: true };
  const liqPaused = { track: { id: 'x' }, playing: false };
  assert.equal(C.pickPlayer(liqPlaying, sysPlaying, true), 'liquid');
  assert.equal(C.pickPlayer(liqPaused, sysPlaying, true), 'system', 'whatever plays wins');
  assert.equal(C.pickPlayer(liqPaused, sysPaused, true), 'liquid', 'last used Liquid stays');
  assert.equal(C.pickPlayer(null, sysPaused, true), 'system');
  assert.equal(C.pickPlayer(null, null, true), 'liquid', 'nothing at all: Liquid ready to start');
  assert.equal(C.pickPlayer(liqPlaying, sysPlaying, false), 'system', 'Liquid turned off');
  assert.equal(C.pickPlayer(null, null, false), 'none');
  assert.equal(C.pickPlayer(liqPaused, { title: 'Let It Happen', app: 'com.lkmr.surfbar', playing: true }, true), 'liquid', "SurfBar's own session is not another app");
});

test('Liquid commands in the search', () => {
  const act = (q) => (C.interpret(q).actions || [])[0] || {};
  assert.deepEqual([act('liquid tame impala').type, act('liquid tame impala').query], ['liquid', 'tame impala']);
  assert.equal(act('pon after dark en liquid').query, 'after dark');
  assert.equal(act('escucha bad bunny').query, 'bad bunny');
  assert.equal(act('musica aleatoria').mix, true);
  assert.equal(act('liquid').panel, 'media');
  assert.equal(act('conectar mi cuenta de liquid').op, 'connect');
  assert.equal(act('sincroniza liquid').op, 'sync');
  assert.equal(act('cuenta de liquid').type, 'liquidAccount');
  assert.equal(act('reproduce').type, 'media', 'bare play still controls the current player');
  assert.equal(act('pon una nota en el escritorio').type, 'gadget');
  assert.notEqual(act('reproduce la musica').type, 'liquid');
});

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function fakePlayer(ids = ['s:1', 's:2', 's:3'], extra = {}) {
  const tracks = new Map(ids.map((id, i) => [id, { id, t: 'T' + i, a: 'A', d: 100, u: 'u' + i, c: '' }]));
  const sent = [], states = [];
  let evt = null, saved = 0, started = 0;
  const data = {};
  const liquid = { loaded: true, ready: async () => ({}), track: (id) => tracks.get(id) || null, tracks: (l) => l.map((id) => tracks.get(id)).filter(Boolean), allIds: () => [...tracks.keys()], playlist: (id) => (id === 'p' ? { ids: [...tracks.keys()] } : null) };
  const player = createLiquidPlayer({ liquid, data, save: () => { saved++; }, broadcast: (s) => states.push(s), createWindow: (onEvt) => { evt = onEvt; return { send: (c) => sent.push(c), destroy() {} }; }, onPlayStart: () => { started++; }, waits: { retry: [], offline: 5, stall: 60000 }, ...extra });
  return { player, sent, states, data, fire: (e) => evt(e), get started() { return started; }, get saved() { return saved; } };
}

test('Liquid player: queue, next/prev, repeat, end of queue', async () => {
  const f = fakePlayer();
  await f.player.playTrack('s:2', ['s:1', 's:2', 's:3']);
  assert.equal(f.sent.at(-1).op, 'load');
  assert.equal(f.sent.at(-1).track.id, 's:2');
  assert.equal(f.data.qi, 1);
  f.fire({ type: 'state', playing: true, time: 0, duration: 100 });
  assert.equal(f.started, 1, 'other players are paused when Liquid starts');
  assert.equal(f.player.state().playing, true);
  await f.player.cmd('next');
  assert.equal(f.sent.at(-1).track.id, 's:3');
  f.fire({ type: 'time', playing: true, time: 10, duration: 100 });
  await f.player.cmd('prev');
  assert.deepEqual(f.sent.at(-1), { op: 'seek', at: 0 }, 'prev after 3 s restarts the song');
  await f.player.cmd('repeat'); await f.player.cmd('repeat');
  assert.equal(f.data.repeat, 'one');
  f.fire({ type: 'ended', playing: false, time: 100, duration: 100 });
  await new Promise((r) => setImmediate(r));
  assert.equal(f.sent.at(-1).track.id, 's:3', 'repeat one plays it again');
  await f.player.cmd('repeat');
  assert.equal(f.data.repeat, 'off');
  // end of the queue: keeps going with songs not played yet... here all were queued, so it stops quietly
  f.fire({ type: 'ended', playing: false, time: 100, duration: 100 });
  await new Promise((r) => setImmediate(r));
  assert.equal(f.player.state().playing, false);
  assert.ok(f.saved > 0);
});

test('Liquid player: resumes where it was and survives bad songs', async () => {
  const f = fakePlayer();
  Object.assign(f.data, sanitizeLiquidData({ track: { id: 's:3', t: 'T2', a: 'A', d: 100 }, at: 42, queue: ['s:1', 's:2', 's:3'], qi: 2, volume: 300, repeat: 'nope' }));
  const g = fakePlayer();
  const p2 = createLiquidPlayer({ liquid: { loaded: true, ready: async () => ({}), track: (id) => ({ id, t: 'T2', a: 'A', d: 100, u: 'u' }), tracks: () => [], allIds: () => [], playlist: () => null }, data: { track: { id: 's:3', t: 'T2', a: 'A', d: 100 }, at: 42, queue: ['s:3'], qi: 0 }, save() {}, broadcast() {}, createWindow: () => ({ send: (c) => g.sent.push(c), destroy() {} }) });
  assert.equal(p2.state().track.id, 's:3');
  assert.equal(p2.state().time, 42);
  await p2.cmd('play');
  assert.deepEqual([g.sent.at(-1).op, g.sent.at(-1).at, g.sent.at(-1).play], ['load', 42, true], 'first play resumes at the saved second');
  assert.equal(f.data.volume, 100); assert.equal(f.data.repeat, 'off');
  // five broken songs in a row: stop and say so instead of looping forever
  const h = fakePlayer();
  await h.player.playTrack('s:1', ['s:1', 's:2', 's:3']);
  for (let i = 0; i < 5; i++) h.fire({ type: 'error', message: 'x' });
  assert.match(h.player.state().error, /internet/);
  await assert.rejects(h.player.playPlaylist('nope'), /playlist/);
  await assert.rejects(h.player.cmd('rm -rf'), /desconocido/);
});

test('Liquid library: old ids from an account resolve to current songs', () => {
  const lib = Lq.buildLibrary({ pepper: [{ id: '1', src: 'a.mp3', title: 'A', artist: 'X', duration: 60 }, { id: '2', src: 'b.mp3', title: 'B', artist: 'Y', duration: 60 }] },
    { aliases: { 'salt:9': 'pepper:2', 'salt:8': 'pepper:404' }, playlists: [] });
  assert.deepEqual(lib.al, { 'salt:9': 'pepper:2' }, 'aliases to songs that no longer exist are dropped');
});

test('Liquid player: restore shows an account resume point paused and plays from there', async () => {
  const g = { sent: [] };
  const p = createLiquidPlayer({ liquid: { loaded: true, ready: async () => ({}), track: (id) => ({ id, t: 'T', a: 'A', d: 200, u: 'u' }), tracks: () => [], allIds: () => [], playlist: () => null }, data: {}, save() {}, broadcast() {}, createWindow: () => ({ send: (c) => g.sent.push(c), destroy() {} }) });
  assert.equal(p.restore({ id: 's:7', t: 'T', a: 'A', d: 200 }, 77), true);
  assert.equal(p.state().playing, false); assert.equal(p.state().time, 77);
  assert.equal(p.restore({ id: 's:8', t: 'U', a: 'B', d: 10 }, 1), false, 'never replaces what is loaded');
  await p.cmd('play');
  assert.deepEqual([g.sent.at(-1).op, g.sent.at(-1).at], ['load', 77]);
});

test('Liquid library: a list or catalog that fails keeps what was there', () => {
  const full = Lq.buildLibrary(rows, catalog, SRC);
  const part = Lq.buildLibrary({ a: rows.a }, catalog, SRC, full);
  assert.equal(part.tracks.length, full.tracks.length); assert.deepEqual(part.failed, ['b']);
  assert.ok(part.at < Date.now() - 3600e3, 'asked again soon, not in 12 h');
  const noCat = Lq.buildLibrary(rows, null, SRC, full);
  assert.deepEqual(noCat.playlists, full.playlists); assert.deepEqual(noCat.al, full.al);
  assert.equal(noCat.tracks.find((t) => t.id === 'a:1').c, full.tracks.find((t) => t.id === 'a:1').c, 'covers stay');
});

test('Liquid library: retries, new buckets and community playlists', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liq-')), tries = {}, base = `https://pub-${'a1'.repeat(16)}.r2.dev`;
  const warn = console.warn; console.warn = () => {};
  try {
    const answer = { 'musica/a.json': rows.a, 'musica/b.json': rows.b, 'musica/nuevo.json': [{ id: 'n', title: 'Nueva', artist: 'Z', src: 'n.mp3' }],
      'catalog.json': { ...catalog, genres: { 'a:1': 'x', 'nuevo:n': 'x', 'laptop:q': 'x' } }, 'comunidad.json': { playlists: [{ id: 'c1', nombre: 'De todos', canciones: [['Mr. Vain', 'Culture Beat'], ['No está', 'Nadie']] }] },
      'app.min.js': `sources:[{name:"nuevo",list:"musica/nuevo.json",base:"${base}"},{name:"malo",list:"x",base:"https://evil.example"}]` };
    const fetchImpl = async (url) => {
      const k = url.slice(Lq.SITE.length); tries[k] = (tries[k] || 0) + 1;
      if (k === 'musica/b.json' && tries[k] < 3) throw new Error('se cortó');
      return { ok: k in answer, status: k in answer ? 200 : 404, json: async () => answer[k], text: async () => answer[k] };
    };
    const l = await Lq.createLiquid({ fetchImpl, dir, sources: SRC, wait: async () => {} }).ready();
    assert.equal(tries['musica/b.json'], 3, 'the same list is asked again');
    assert.equal(l.tracks.find((t) => t.id === 'nuevo:n').u, base + '/n.mp3');
    assert.deepEqual(l.playlists.find((p) => p.id === 'com:c1').ids, ['b:10']);
    assert.deepEqual(Lq.sourcesFromApp(answer['app.min.js']).map((s) => s.name), ['nuevo'], 'only public R2 addresses');
  } finally { console.warn = warn; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Liquid player: a cut retries the same song at the same second; with no internet it waits', async () => {
  let up = true;
  const f = fakePlayer(undefined, { online: () => up, waits: { retry: [1, 1], offline: 5, stall: 60000 } });
  await f.player.playTrack('s:1', ['s:1', 's:2', 's:3']);
  f.fire({ type: 'time', playing: true, time: 42, duration: 100 });
  f.fire({ type: 'error', message: 'x' }); await tick(15);
  assert.deepEqual([f.sent.at(-1).track.id, f.sent.at(-1).at], ['s:1', 42]);
  f.fire({ type: 'time', id: 's:2', playing: true, time: 99, duration: 100 });
  assert.equal(f.player.state().time, 42, 'late words from another song are ignored');
  up = false; f.fire({ type: 'error', message: 'x' }); await tick(20);
  const n = f.sent.length; assert.match(f.player.state().error, /Sin internet/);
  await tick(20); assert.equal(f.sent.length, n, 'nothing is skipped while offline');
  up = true; await tick(30);
  assert.deepEqual([f.sent.at(-1).track.id, f.sent.at(-1).at, f.player.state().error], ['s:1', 42, '']);
  // pausing while it waits means pause
  up = false; f.fire({ type: 'error', message: 'x' }); await f.player.cmd('toggle'); up = true; const m = f.sent.length; await tick(25);
  assert.equal(f.sent.slice(m).some((c) => c.op === 'load'), false);
  f.player.destroy();
});

test('Liquid player: a stalled song and a closed audio window come back', async () => {
  let made = 0, evt; const sent = [];
  const tr = { id: 's:1', t: 'T', a: 'A', d: 100, u: 'u' };
  const p = createLiquidPlayer({ liquid: { loaded: true, ready: async () => ({}), track: () => tr, tracks: () => [], allIds: () => ['s:1'], playlist: () => null }, data: {}, save() {}, broadcast() {}, waits: { retry: [1, 1], offline: 5, stall: 10 },
    createWindow: (e) => { made++; evt = e; return { send: (c) => sent.push(c), destroy() {} }; } });
  await p.playTrack('s:1'); evt({ type: 'time', playing: true, time: 7, duration: 100 });
  evt({ type: 'gone' }); await tick(15);
  assert.equal(made, 2); assert.deepEqual([sent.at(-1).op, sent.at(-1).at], ['load', 7]);
  const n = sent.length; await tick(3100);
  assert.ok(sent.length > n && sent.at(-1).at === 7, 'loads again after not moving'); p.destroy();
});

test('Liquid player: play next, jump, remove, and shuffle off restores the order', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => 's:' + i), f = fakePlayer(ids);
  await f.player.playTrack('s:2', ids);
  await f.player.cmd('shuffle'); await f.player.cmd('shuffle');
  assert.deepEqual(f.data.queue, ids); assert.equal(f.data.qi, 2);
  f.player.playNext('s:9'); assert.equal(f.player.queue()[0].id, 's:9'); assert.equal(f.data.queue.length, 12);
  f.player.playNext('s:0'); assert.equal(f.data.queue[f.data.qi], 's:2', 'moving an earlier song keeps the place');
  f.player.unqueue('s:0'); assert.equal(f.player.queue()[0].id, 's:9');
  await f.player.jump('s:5'); assert.equal(f.sent.at(-1).track.id, 's:5'); assert.ok(f.data.queue.includes('s:11'));
  f.player.destroy();
});

test('Liquid commands: favorites and going on in the page', () => {
  const act = (q) => (C.interpret(q, {}).actions || C.interpret(q, {}))[0];
  assert.equal(act('me gusta').fav, true); assert.equal(act('quitar de favoritas').fav, false); assert.equal(act('seguir en liquid').here, true);
});
