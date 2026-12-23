'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLiquidAccount, cleanSnapshot, SNAPSHOT_JS } = require('../src/liquid-account');

test('Liquid account: snapshot never carries the session tokens', () => {
  assert.doesNotMatch(SNAPSHOT_JS, /\.pase|renovacion\s*[,:}]|correo/, 'only signed/name/lastSync leave the page');
  const c = cleanSnapshot({ signed: true, name: 'Luka', lastSync: 99, pase: 'SECRET', renovacion: 'SECRET2',
    favorites: ['pepper:1', 5, 'salt:2'], recent: ['db4:9'], follows: ['Tame Impala', { name: 'Kali Uchis' }, 7],
    playlists: [{ id: 'abc', name: 'Correr', emoji: '🏃', color: '#ff0', trackIds: ['pepper:1', null, 'salt:3'] }, { name: 'sin id' }],
    resume: { id: 'pepper:1', time: 12.5 } });
  assert.equal(JSON.stringify(c).includes('SECRET'), false);
  assert.deepEqual(c.favorites, ['pepper:1', 'salt:2']);
  assert.deepEqual(c.follows, ['Tame Impala', 'Kali Uchis']);
  assert.deepEqual(c.playlists, [{ id: 'abc', name: 'Correr', emoji: '🏃', color: '#ff0', ids: ['pepper:1', 'salt:3'] }]);
  assert.deepEqual(c.resume, { id: 'pepper:1', time: 12.5 });
  assert.equal(cleanSnapshot(null).signed, false);
  assert.equal(cleanSnapshot({ playlists: [{ id: 1, color: 'red;background:url(x)' }] }).playlists[0].color, '', 'colors are validated');
});

// a BrowserWindow stand-in whose page reports the given snapshots in order
function fakeElectron(snaps) {
  const made = [];
  class BW {
    constructor(o) { this.o = o; this.dead = false; this.ev = {}; this.url = ''; let i = 0;
      this.webContents = { setAudioMuted() {}, setWindowOpenHandler() {}, on() {}, executeJavaScript: async () => snaps[Math.min(i++, snaps.length - 1)] };
      made.push(this); }
    loadURL(u) { this.url = u; return Promise.resolve(); }
    on(e, f) { this.ev[e] = f; } isDestroyed() { return this.dead; } show() {} focus() {}
    close() { this.dead = true; if (this.ev.closed) this.ev.closed(); } destroy() { this.dead = true; }
  }
  let cleared = 0;
  return { made, BrowserWindow: BW, session: { fromPartition: () => ({ clearStorageData: async () => { cleared++; } }) }, shell: { openExternal() {} }, cleared: () => cleared };
}

test('Liquid account: silent sync takes the data once Liquid finished syncing', { timeout: 15000 }, async () => {
  const E = fakeElectron([{ signed: true, lastSync: 10, favorites: [] }, { signed: true, lastSync: 20, name: 'Luka', favorites: ['pepper:1'], playlists: [] }]);
  const data = { signed: true, name: 'Luka', lastSync: 10 }; let saved = 0, synced = null; const changes = [];
  const acc = createLiquidAccount({ ...E, wait: async () => {}, site: 'https://liquid.test/', data, save: () => saved++, onChange: (s) => changes.push(s), onSynced: (d) => { synced = d; } });
  const s = await acc.sync();
  assert.equal(E.made[0].o.show, false, 'sync runs in a hidden window');
  assert.equal(E.made[0].o.webPreferences.partition, 'persist:liquid-web');
  assert.equal(E.made[0].dead, true, 'the window is gone afterwards');
  assert.equal(s.connected, true); assert.equal(s.favorites, 1); assert.equal(s.lastSync, 20);
  assert.deepEqual(data.favorites, ['pepper:1']); assert.ok(saved > 0); assert.equal(synced, data);
  assert.equal(changes[0].syncing, true); assert.equal(changes.at(-1).syncing, false);
});

test('Liquid account: expired session disconnects with a clear message; disconnect wipes everything', { timeout: 15000 }, async () => {
  const E = fakeElectron([{ signed: true, lastSync: 10 }, { signed: false }]);
  const data = { signed: true, name: 'Luka', favorites: ['x'] };
  const acc = createLiquidAccount({ ...E, site: 'https://liquid.test/', data, save() {}, onChange() {} });
  const s = await acc.sync();
  assert.equal(s.connected, false); assert.match(s.error, /caduc/); assert.deepEqual(Object.keys(data), []);
  const F = fakeElectron([{ signed: false }]);
  const d2 = { signed: true, favorites: ['y'] };
  const a2 = createLiquidAccount({ ...F, site: 'https://liquid.test/', data: d2, save() {}, onChange() {} });
  await a2.disconnect();
  assert.equal(F.cleared(), 1, "Liquid's stored session is erased too"); assert.equal(a2.connected, false);
});

test('Liquid account: connect opens the sign-in screen and finishes when signed in', { timeout: 20000 }, async () => {
  const E = fakeElectron([{ signed: false }, { signed: true, lastSync: 0 }, { signed: true, lastSync: 5, name: 'Luka', favorites: ['a:1'] }]);
  const data = {};
  const acc = createLiquidAccount({ ...E, site: 'https://liquid.test/', data, save() {}, onChange() {} });
  const s = await acc.connect();
  assert.equal(E.made[0].url, 'https://liquid.test/?cuenta=entrar');
  assert.equal(E.made[0].o.show, true);
  assert.equal(s.connected, true); assert.equal(s.name, 'Luka'); assert.deepEqual(data.favorites, ['a:1']);
});

test('Liquid account: when Liquid says it failed, SurfBar asks again and keeps the old data', async () => {
  const warn = console.warn; console.warn = () => {};
  const mk = (snaps, data, extra) => { const E = fakeElectron(snaps); return createLiquidAccount({ ...E, wait: async () => {}, site: 'https://liquid.test/', data, save() {}, onChange() {}, sendAfter: 1e6, ...extra }); };
  try {
    const bad = { signed: true, lastSync: 10, estado: 'error', favorites: ['a:1'] };
    const d1 = { signed: true, lastSync: 10, favorites: ['a:1'] };
    const r = await mk([bad], d1).sync();
    assert.match(r.error, /reintenta/); assert.deepEqual(d1.favorites, ['a:1']); assert.equal(r.connected, true);
    const s2 = await mk([bad, null, { signed: true, lastSync: 11, estado: 'al-dia', favorites: ['a:1', 'a:2'] }], { signed: true, lastSync: 10 }).sync();
    assert.equal(s2.error, ''); assert.equal(s2.favorites, 2);
    const off = await mk([bad], { signed: true }, { online: () => false }).sync(); assert.match(off.error, /Sin internet/);
  } finally { console.warn = warn; }
});

test('Liquid account: hearts show at once and wait until Liquid uploads them', async () => {
  const E = fakeElectron([{ signed: true, lastSync: 10, estado: 'sincronizando', favorites: ['a:1'] }, { signed: true, lastSync: 11, estado: 'al-dia', favorites: ['a:2'] }]);
  const data = { signed: true, lastSync: 10, favorites: ['a:1'] }; let marks;
  const acc = createLiquidAccount({ ...E, wait: async () => {}, preload: 'p.js', site: 'https://liquid.test/', data, save() {}, onChange() {}, sendAfter: 1e6, onHidden: (_w, m) => { marks = m; } });
  acc.favorite(['a:2'], true); acc.favorite(['a:1'], false);
  assert.deepEqual(data.favorites, ['a:2']); assert.equal(acc.summary().pending, 2);
  await acc.sync();
  assert.deepEqual(marks, { 'a:2': true, 'a:1': false }); assert.deepEqual(data.pending, {}); assert.deepEqual(data.favorites, ['a:2']);
  assert.equal(E.made[0].o.webPreferences.partition, 'persist:liquid-web'); assert.equal(E.made[0].o.webPreferences.preload, 'p.js');
});
