'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/renderer/core.js');
const cleaner = require('../src/cleaner');
const { createExplorer } = require('../src/explorer');
const { readZip, writeZip } = require('../src/zip');
const { sanitize, turboController } = require('../src/store');
const win = process.platform === 'win32';
// every file these tests touch lives in its own new temporary folder
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'surf-34-')));
function world() {
  const root = tmp(), files = path.join(root, 'files'), bin = path.join(root, 'bin'); fs.mkdirSync(files); fs.mkdirSync(bin); let n = 0;
  const x = createExplorer({ userData: path.join(root, 'data'), trash: async (p) => fs.renameSync(p, path.join(bin, n++ + '-' + path.basename(p))), binRoots: [bin], execFile(...a) { a.at(-1)(new Error('no tar here')); } });
  const at = (r) => path.join(files, r), read = (r) => fs.readFileSync(at(r), 'utf8');
  return { x, bin, at, read, put: (r, t = r) => { fs.mkdirSync(path.dirname(at(r)), { recursive: true }); fs.writeFileSync(at(r), t); return at(r); } };
}

test('a name that is already there: keep both, skip, or replace with a way back', async () => {
  const w = world(), a = w.put('a/x.txt', 'new'); w.put('b/x.txt', 'old');
  const ask = async (action) => { const [c] = await w.x.conflicts([a], w.at('b')); return { conflict: 'keep', choices: [{ path: a, to: c.target.path, stamp: c.stamp, action }] }; };
  await w.x.transfer([a], w.at('b'), false, await ask('skip')); assert.deepEqual(fs.readdirSync(w.at('b')), ['x.txt']); assert.equal(w.read('b/x.txt'), 'old');
  await w.x.transfer([a], w.at('b'), false, await ask('keep')); assert.equal(w.read('b/x (2).txt'), 'new'); assert.equal(w.read('b/x.txt'), 'old');
  const late = await ask('replace'); fs.writeFileSync(w.at('b/x.txt'), 'changed meanwhile');
  assert.equal((await w.x.transfer([a], w.at('b'), false, late)).failed.length, 1); assert.equal(w.read('b/x.txt'), 'changed meanwhile', 'answers about an older file do not count');
  await w.x.transfer([a], w.at('b'), false, await ask('replace')); assert.equal(w.read('b/x.txt'), 'new');
  assert.equal(fs.readFileSync(path.join(w.bin, fs.readdirSync(w.bin).find((f) => f.endsWith('x.txt'))), 'utf8'), 'changed meanwhile', 'the replaced file is in the bin');
});

test('deleting for good needs a yes and an exact path', async () => {
  const w = world(), a = w.put('a.txt'), b = w.put('b.txt');
  await assert.rejects(w.x.permanent([a], false)); await assert.rejects(w.x.permanent([w.at('*.txt')], false, true)); await assert.rejects(w.x.permanent([path.join(w.bin, 'zz')], false, true));
  assert.ok(fs.existsSync(a)); assert.equal((await w.x.permanent([a], false, true)).n, 1); assert.ok(!fs.existsSync(a) && fs.existsSync(b));
});

test('Ctrl+Z then Ctrl+Y', async () => {
  const w = world(), a = w.put('a.txt'); await w.x.rename(a, 'b.txt'); await w.x.undoLast(); assert.ok(fs.existsSync(a)); await w.x.redoLast(); assert.ok(fs.existsSync(w.at('b.txt')) && !fs.existsSync(a));
  await w.x.undoLast(); await w.x.create(w.at('.'), 'otro', true); assert.equal(await w.x.redoLast(), null, 'something new clears what could be redone');
});

test('ZIP: accents, emoji and empty folders survive, and Windows reads what we write', async () => {
  const w = world(); w.put('Año/Canción 日本 🗻.txt', 'hola'); fs.mkdirSync(w.at('Año/vacía'));
  const z = await w.x.zip([w.at('Año')]); assert.ok(z.path.endsWith('.zip')); assert.ok(await readZip(z.path));
  await w.x.unzip(z.path); assert.ok(fs.readdirSync(w.at('.'), { recursive: true }).filter((f) => f.endsWith('Canción 日本 🗻.txt')).length === 2);
  if (win) {
    const dest = w.at('win'), r = require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -A System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:Z, $env:D)'], { env: { ...process.env, Z: z.path, D: dest } });
    assert.equal(r.status, 0, String(r.stderr)); assert.equal(fs.readFileSync(path.join(dest, 'Año', 'Canción 日本 🗻.txt'), 'utf8'), 'hola');
  }
});

test('a hostile or broken ZIP writes nothing outside its folder', async () => {
  const w = world(), ok = w.put('aa/evil.txt', 'boom'), z = w.at('t.zip'); await writeZip(z, [path.dirname(ok)]);
  const bad = fs.readFileSync(z); for (let i; (i = bad.indexOf('aa/evil.txt')) >= 0;) bad.write('../evil.txt', i); fs.mkdirSync(w.at('in')); fs.writeFileSync(w.at('in/bad.zip'), bad);
  await w.x.unzip(w.at('in/bad.zip')).catch(() => {}); assert.ok(!fs.existsSync(w.at('evil.txt')) && !fs.existsSync(w.at('in/evil.txt')));
  fs.writeFileSync(w.at('torn.zip'), fs.readFileSync(z).subarray(0, 40)); await assert.rejects(w.x.unzip(w.at('torn.zip')));
});

test('the address bar completes folders', async () => {
  const w = world(); fs.mkdirSync(w.at('Facturas')); fs.mkdirSync(w.at('Fotos')); w.put('Fa.txt');
  assert.deepEqual(await w.x.complete(w.at('fa')), [w.at('Facturas')]);
});

test('nothing runs when there is nothing to show', () => {
  let s = C.vizState(null, true, 0); assert.equal(s.asleep, false); s = C.vizState(s, false, 100); s = C.vizState(s, false, 1599); assert.equal(s.asleep, false);
  s = C.vizState(s, false, 1600); assert.ok(s.asleep && s.clear && s.delay >= 250); assert.equal(C.vizState(s, false, 1700).clear, false); assert.equal(C.vizState(s, true, 1800).asleep, false);
  const dock = [{ left: 0, right: 100, top: 500, bottom: 550 }]; assert.deepEqual(C.mousePoll(50, 520, dock, true), { hit: true, delay: 8 }); assert.deepEqual(C.mousePoll(50, 50, dock, true), { hit: false, delay: 16 }); assert.equal(C.mousePoll(50, 50, dock, false).delay, 40);
  assert.deepEqual(C.tickDiff({ a: 1, w: [{ t: 'x' }], v: 3 }, { a: 1, w: [{ t: 'x' }], v: 4 }), { v: 4 }); assert.deepEqual(C.tickDiff(null, { a: 0 }), { a: 0 });
});

test('turbo mode always gives the power plan back, also after a crash', async () => {
  const plans = async () => ({ active: 'normal', plans: [{ guid: 'normal' }, { guid: 'high' }] }), log = [], paused = [];
  const store = { data: {}, saveData: () => true }, t = turboController(store, plans, async (g) => { log.push(g); return true; }, 'high', (on) => paused.push(on));
  assert.ok(await t.set(true)); assert.equal(store.data.turboPlan, 'normal'); await t.set(true); await t.set(false); assert.deepEqual(log, ['high', 'normal']); assert.deepEqual(paused, [true, false]); assert.ok(!store.data.turboPlan);
  const crashed = { data: { turboPlan: 'normal' }, saveData: () => true }, back = []; await turboController(crashed, plans, async (g) => { back.push(g); return true; }, 'high', () => {}).set(false); assert.deepEqual(back, ['normal']);
  assert.equal(sanitize({ perfMode: 'x' }).perfMode, 'auto'); assert.equal(sanitize({ autoClean: 1 }).autoClean, 'off'); assert.equal(sanitize({ perfMode: 'light' }).perfMode, 'light');
});

test('dock search opens tabs the optimizer really has', () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, '../src/renderer', f), 'utf8'), app = src('app.js'), tabs = [...app.match(/const TABS = \[\['summary'.*$/m)[0].matchAll(/\['(\w+)'/g)].map((m) => m[1]);
  const used = [...(app + src('core.js')).matchAll(/'optimize'[^\n]{0,40}?tab: '(\w+)'/g)].map((m) => m[1]);
  assert.ok(used.length > 2); for (const t of used) assert.ok(tabs.includes(t), t);
});

test('the cleaner only takes old files, never logins, open apps or what a link points to', async () => {
  const root = tmp(), dir = (n) => path.join(root, n), old = (r, days = 5) => { const f = dir(r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'.repeat(10)); const t = Date.now() / 1000 - days * 86400; fs.utimesSync(f, t, t); return f; };
  const junk = old('c/junk.tmp'), app = old('app/cache.bin'), setup = old('d/setup.exe', 60), keep = [old('c/fresh.tmp', 0), old('c/Cookies'), old('c/Login Data'), old('out/keep.txt'), old('d/new.exe', 3), app];
  fs.symlinkSync(dir('out'), path.join(dir('c'), 'link'), 'junction');
  const list = [{ id: 'c', label: 'C', dirs: [dir('c')] }, { id: 'app', label: 'App', dirs: [dir('app')], apps: ['discord'] }, { id: 'd', label: 'D', dirs: [dir('d')], review: true, flat: true }];
  const review = new Map(), found = await cleaner.scanAsync(list, { running: ['Discord.exe'], review }), by = (id) => found.find((i) => i.id === id);
  assert.equal(by('c').files, 1); assert.equal(by('app').bytes, 0); assert.ok(by('app').note); assert.deepEqual(by('d').review.map((r) => r.name), ['setup.exe']);
  assert.equal((await cleaner.cleanAsync(list, [], {})).removed, 0); assert.ok(fs.existsSync(junk));
  const trashed = [], r = await cleaner.cleanAsync(list, ['c', 'app', by('d').review[0].id], { running: ['discord'], review, trash: async (f) => trashed.push(f) });
  assert.deepEqual([r.removed, r.recycled], [1, 1]); assert.deepEqual(trashed, [setup]); assert.ok(!fs.existsSync(junk)); for (const f of keep) assert.ok(fs.existsSync(f), f);
});

test('the version is shown with four parts from 9 on', () => {
  assert.equal(C.versionName('9.0.99'), '9.0.0.99');
  assert.equal(C.versionName('9.1.0'), '9.1.0');
  assert.equal(C.versionName('3.5.0'), '3.5.0');
  assert.equal(C.versionName(undefined), '');
});
