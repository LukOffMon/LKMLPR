'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createExplorer, batchNames, badName, icoFromPng, inside } = require('../src/explorer');

function world(extra = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'surf-x-'))), bin = path.join(root, '__bin'), files = path.join(root, 'files'), data = path.join(root, 'data');
  for (const d of [bin, files, data]) fs.mkdirSync(d);
  let n = 0; const jobs = [];
  const x = createExplorer({ userData: data, emit: (e, v) => jobs.push(v), trash: async (p) => fs.renameSync(p, path.join(bin, `${n++}-${path.basename(p)}`)), execFile: extra.execFile || require('child_process').execFile });
  const put = (rel, text = rel) => { const p = path.join(files, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
  return { x, files, data, bin, put, jobs, at: (r) => path.join(files, r), has: (r) => fs.existsSync(path.join(files, r)), read: (r) => fs.readFileSync(path.join(files, r), 'utf8') };
}

test('names Windows refuses are caught before touching anything', () => {
  for (const n of ['', '  ', 'a/b', 'a\\b', 'x?', 'con', 'NUL.txt', 'fin.', '..', 'a:b', 'x'.repeat(250)]) assert.ok(badName(n), JSON.stringify(n));
  for (const n of ['Año nuevo.txt', '.env', 'console.log', 'a & b (2)']) assert.equal(badName(n), '');
});

test('list: sizes, kinds, hidden files, and clear errors', async () => {
  const w = world(); w.put('a.jpg', '12345'); w.put('.env'); w.put('sub/x.txt');
  const r = await w.x.list(w.files), by = Object.fromEntries(r.items.map((i) => [i.name, i]));
  assert.deepEqual([by['a.jpg'].size, by['a.jpg'].kind, by['.env'].hidden, by.sub.dir, r.own], [5, 'Imagen', true, true, false]);
  await assert.rejects(w.x.list(w.at('nope')), /ya no existe/); await assert.rejects(w.x.list('relative'), /no es válida/); await assert.rejects(w.x.list(w.at('a.jpg')), /archivo/);
});

test('copy never overwrites, and undo sends only the copy to the bin', async () => {
  const w = world(), a = w.put('a.txt', 'original'); w.put('to/a.txt', 'other');
  const r = await w.x.transfer([a], w.at('to'), false);
  assert.deepEqual(r.items, [w.at('to/a (2).txt')]); assert.equal(w.read('to/a.txt'), 'other'); assert.equal(w.read('to/a (2).txt'), 'original'); assert.equal(w.read('a.txt'), 'original');
  assert.deepEqual(await w.x.undoLast(), { op: 'copy', n: 1 }); assert.equal(w.has('to/a (2).txt'), false); assert.equal(w.has('to/a.txt'), true); assert.equal(fs.readdirSync(w.bin).length, 1);
});

test('move: whole folders, labels follow, undo puts everything back; a folder cannot go inside itself', async () => {
  const w = world(); w.put('dir/in/x.txt', 'x'); fs.mkdirSync(w.at('to')); w.x.label([w.at('dir/in/x.txt')], 'red'); w.x.favorite(w.at('dir'), true);
  await assert.rejects(w.x.transfer([w.at('dir')], w.at('dir/in'), true), /dentro de sí misma/); assert.equal(w.read('dir/in/x.txt'), 'x');
  await w.x.transfer([w.at('dir')], w.at('to'), true);
  assert.equal(w.has('dir'), false); assert.equal(w.x.state.labels[w.at('to/dir/in/x.txt')], 'red'); assert.deepEqual(w.x.state.favorites, [w.at('to/dir')]);
  await w.x.undoLast(); assert.equal(w.read('dir/in/x.txt'), 'x'); assert.equal(w.x.state.labels[w.at('dir/in/x.txt')], 'red');
  assert.deepEqual((await w.x.transfer([w.at('dir')], w.files, true)).items, [], 'onto its own folder: nothing happens');
});

test('move between drives: the original goes only after a complete copy, and a failure leaves it alone', async () => {
  const w = world(), a = w.put('big.bin', 'z'.repeat(5000)), b = w.put('bad.bin', 'zz'); fs.mkdirSync(w.at('to'));
  const rename = fs.promises.rename, copy = fs.promises.copyFile; fs.promises.rename = async () => { throw Object.assign(new Error('x'), { code: 'EXDEV' }); };
  fs.promises.copyFile = async (f, t, m) => { if (f === b) { fs.writeFileSync(t, 'z'); return; } return copy(f, t, m); }; // a copy cut short
  try {
    const r = await w.x.transfer([a, b], w.at('to'), true);
    assert.deepEqual(r.items, [w.at('to/big.bin')]); assert.equal(r.failed[0].name, 'bad.bin');
    assert.equal(w.has('big.bin'), false); assert.equal(w.read('bad.bin'), 'zz'); assert.equal(w.has('to/bad.bin'), false, 'the half copy is removed');
  } finally { fs.promises.rename = rename; fs.promises.copyFile = copy; }
});

test('a big copy reports progress and can be cancelled without leaving pieces', async () => {
  const w = world(), a = w.at('big.bin'); fs.writeFileSync(a, Buffer.alloc(40 * 1048576)); fs.mkdirSync(w.at('to'));
  const p = w.x.transfer([a], w.at('to'), false); const t = setInterval(() => { const j = w.jobs.find((v) => v.total); if (j) w.x.cancel(j.id); }, 1);
  const r = await p; clearInterval(t); assert.equal(r.cancelled, true); assert.equal(w.has('to/big.bin'), false); assert.equal(fs.statSync(a).size, 40 * 1048576); assert.equal(w.jobs.at(-1).end, true);
  const ok = await w.x.transfer([a], w.at('to'), false); assert.equal(ok.items.length, 1); assert.equal(fs.statSync(ok.items[0]).size, 40 * 1048576);
});

test('rename refuses a taken name but allows changing only the letter case', async () => {
  const w = world(), a = w.put('a.txt'); w.put('b.txt', 'b');
  await assert.rejects(w.x.rename(a, 'b.txt'), /Ya hay algo/); assert.equal(w.read('b.txt'), 'b');
  assert.equal((await w.x.rename(a, 'A.txt')).name, 'A.txt'); assert.ok(fs.readdirSync(w.files).includes('A.txt'));
});

test('batch rename: preview rules, swaps, collisions and undo', async () => {
  const it = [{ name: 'IMG_1.JPG' }, { name: 'IMG_2.JPG' }, { name: 'Viejo', dir: true }];
  assert.deepEqual(batchNames(it, { find: 'IMG_', replace: 'viaje ' }), ['viaje 1.JPG', 'viaje 2.JPG', 'Viejo']);
  assert.deepEqual(batchNames(it, { base: 'Foto' }), ['Foto 1.JPG', 'Foto 2.JPG', 'Foto 3']);
  assert.deepEqual(batchNames([{ name: 'hola MUNDO árbol.txt' }], { kase: 'title', prefix: '- ' }), ['- Hola Mundo Árbol.txt']);
  assert.equal(batchNames(Array.from({ length: 12 }, () => ({ name: 'x.a' })), { base: 'n' })[0], 'n 01.a');
  const w = world(), ps = [w.put('a1.txt', '1'), w.put('a2.txt', '2')]; w.put('z1.txt', 'keep');
  await assert.rejects(w.x.renameMany(ps, { find: 'a', replace: 'z' }), /Ya existe/); assert.equal(w.read('a1.txt'), '1');
  await assert.rejects(w.x.renameMany(ps, { find: '1', replace: '2' }), /Dos archivos|Ya existe/);
  assert.equal(await w.x.renameMany(ps, { base: 'foto' }), 2); assert.equal(w.read('foto 2.txt'), '2'); await w.x.undoLast(); assert.equal(w.read('a1.txt') + w.read('a2.txt'), '12');
});

test('search ignores accents, folder size, space map and duplicates by content', async () => {
  const w = world(); w.put('uno/Canción final.mp3', 'abc'); w.put('uno/dos/x.bin', 'same'); w.put('y.bin', 'same'); w.put('z.bin', 'diff');
  assert.deepEqual((await w.x.search(w.files, 'cancion FINAL')).map((i) => i.name), ['Canción final.mp3']);
  assert.deepEqual(await w.x.folderSize(w.at('uno')), { bytes: 7, files: 2, done: true });
  assert.deepEqual((await w.x.spaceMap(w.files)).map((i) => [i.name, i.bytes]), [['uno', 7], ['y.bin', 4], ['z.bin', 4]]);
  const d = await w.x.duplicates(w.files); assert.equal(d.length, 1); assert.deepEqual(d[0].paths.map((p) => path.basename(p)).sort(), ['x.bin', 'y.bin']);
});

test('text preview: UTF-8, UTF-16, and never binary', async () => {
  const w = world(); assert.equal(await w.x.textPreview(w.put('a.txt', 'ñandú')), 'ñandú'); const u = w.at('u.txt'); fs.writeFileSync(u, Buffer.from('\ufeffhola', 'utf16le')); assert.equal(await w.x.textPreview(u), 'hola');
  const b = w.at('b.dat'); fs.writeFileSync(b, Buffer.from([1, 0, 2])); assert.equal(await w.x.textPreview(b), null);
});

test('zip and unzip make new names and go to the bin on undo', { skip: process.platform !== 'win32' }, async () => {
  const w = world(), a = w.put('a.txt', 'hola'), b = w.put("-raro 'x'.txt", 'x'); const z = await w.x.zip([a, b]); assert.equal(z.name, 'files.zip');
  const o = await w.x.unzip(z.path); assert.equal(o.name, 'files'); assert.equal(w.read('files/a.txt'), 'hola'); assert.equal(w.read("files/-raro 'x'.txt"), 'x'); await w.x.undoLast(); assert.equal(w.has('files'), false); assert.equal(w.has('files.zip'), true);
  fs.writeFileSync(w.at('bad.zip'), 'no'); await assert.rejects(w.x.unzip(w.at('bad.zip'))); assert.equal(w.has('bad'), false, 'nothing is left behind');
});

test('what it remembers survives a restart; junk in the file does not break it', async () => {
  const w = world(), a = w.put('a.txt'); w.x.label([a], 'blue'); w.x.label([a], 'nope'); assert.equal(w.x.state.labels[a], undefined); w.x.label([a], 'green'); await w.x.shelf('add', [a, a]); w.x.setView(w.files, { view: 'list', size: 9999, sort: '?' }); w.x.setPrefs({ dual: true, evil: 1 }); w.x.flush();
  const y = createExplorer({ userData: w.data, trash() {}, execFile() {} }); assert.equal((await y.labeled('green'))[0].name, 'a.txt'); assert.deepEqual(y.state.shelf, [a]); assert.equal('evil' in y.state.prefs, false);
  const l = await y.list(w.files); assert.deepEqual([l.view.view, l.view.size, l.view.sort, l.own], ['list', 220, 'name', true]);
  fs.writeFileSync(path.join(w.data, 'explorer.json'), '{"favorites":5,"labels":[1],"views":null'); assert.deepEqual(createExplorer({ userData: w.data, trash() {}, execFile() {} }).state.favorites, []);
});

test('painted folders: a real icon file, reversible, and a folder with its own desktop.ini is left alone', async () => {
  const w = world({ execFile: (e, a, o, cb) => cb(null) }), d = w.at('f'), png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(20)]); fs.mkdirSync(d);
  await w.x.paint(d, 'red', png); const ini = fs.readFileSync(path.join(d, 'desktop.ini'), 'utf16le'); assert.match(ini, /IconResource=.*folder-red\.ico,0/);
  const ico = fs.readFileSync(path.join(w.data, 'folder-icons', 'folder-red.ico')); assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4), ico.readUInt32LE(18), ico.readUInt32BE(22)], [1, 1, 22, 0x89504e47]);
  await w.x.paint(d, 'blue', png); await w.x.paint(d, '', null); assert.equal(fs.existsSync(path.join(d, 'desktop.ini')), false);
  const own = w.put('own/desktop.ini', 'mine'); await assert.rejects(w.x.paint(w.at('own'), 'red', png), /icono propio/); assert.equal(fs.readFileSync(own, 'utf8'), 'mine'); assert.throws(() => icoFromPng(Buffer.from('no')));
  assert.equal(inside('C:\\ab', 'C:\\a'), false); assert.equal(inside('C:\\a\\b', 'C:\\a'), true);
});
