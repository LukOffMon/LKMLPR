'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/renderer/core.js');
const O = require('../src/renderer/os.js');
const { createExplorer } = require('../src/explorer');
const { createBrowser, argsFor, chromiumBookmarks, BROWSERS } = require('../src/browser');
const { FileIndex } = require('../src/files');
const { sanitize } = require('../src/store');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'surf-32-')));

// the note Windows leaves next to each deleted item (version 2: Windows 10 and 11)
function note(from, size, at) {
  const name = Buffer.from(from + '\0', 'utf16le'), b = Buffer.alloc(28);
  b.writeBigInt64LE(2n, 0); b.writeBigInt64LE(BigInt(size), 8); b.writeBigInt64LE(BigInt(at) * 10000n + 116444736000000000n, 16); b.writeInt32LE(from.length + 1, 24);
  return Buffer.concat([b, name]);
}
function world() {
  const root = tmp(), files = path.join(root, 'files'), bins = path.join(root, 'bin'), mine = path.join(bins, 'S-1');
  fs.mkdirSync(files); fs.mkdirSync(mine, { recursive: true }); let n = 0;
  const trash = async (p) => { const id = `${n++}`.padStart(6, '0') + path.extname(p), size = fs.statSync(p).size; fs.renameSync(p, path.join(mine, '$R' + id)); fs.writeFileSync(path.join(mine, '$I' + id), note(p, size, Date.now())); };
  const x = createExplorer({ userData: path.join(root, 'data'), trash, binRoots: [bins], execFile() {} }), at = (r) => path.join(files, r);
  return { x, files, mine, at, put: (r, t = r) => { fs.mkdirSync(path.dirname(at(r)), { recursive: true }); fs.writeFileSync(at(r), t); return at(r); } };
}

test('the mouse of the whole PC never waits for SurfBar', () => {
  for (const f of ['src/main.js', 'src/os.js', 'src/gadgets.js', 'src/island.js']) assert.doesNotMatch(read(f).replace(/\/\/.*$/gm, ''), /forward:\s*true|statfsSync/, f);
  const ps = read('src/platform/helper.ps1');
  // the mouse hook is installed on demand and the hooks never write to the pipe themselves
  assert.equal(ps.split('SetWindowsHookEx(14').length, 3); // the endless desktop and Alt + drag
  assert.match(ps, /if \(need && hook == IntPtr\.Zero\) hook = SetWindowsHookEx\(14/);
  assert.match(ps, /if \(want && hook == IntPtr\.Zero\) hook = SetWindowsHookEx\(14/);
  assert.equal(ps.replace(/public static class Out \{[\s\S]*?\n {2}\}/, '').match(/[^\]]Console\.Out\.WriteLine/g), null);
});

test('settings: the bar buttons go off once and stay on if you want them back', () => {
  const s = sanitize({ os: { topbar: true, barButtons: true } });
  assert.equal(s.os.barButtons, false);
  assert.equal(sanitize({ ...s, os: { ...s.os, barButtons: true } }).os.barButtons, true);
});

test('browsers: private and new windows use each browser\'s own switch; a private page never opens in the open', async () => {
  const by = (id) => BROWSERS.find((b) => b.id === id), u = 'https://a.com/';
  assert.deepEqual(argsFor(by('firefox'), u, 'private'), ['-private-window', u]);
  assert.deepEqual(argsFor(by('chrome'), u, 'private'), ['--incognito', u]);
  assert.deepEqual(argsFor(by('edge'), u, 'private'), ['--inprivate', u]);
  assert.deepEqual(argsFor(by('chrome'), '', 'window'), ['--new-window']);
  const none = createBrowser({ isWin: true, userData: tmp(), env: {}, execFile: (e, a, o, cb) => cb(new Error('no')) });
  await assert.rejects(async () => none.open(u, { mode: 'private' }));
});

test('bookmarks: folders are walked and only web pages count', () => {
  const t = JSON.stringify({ roots: { bookmark_bar: { type: 'folder', children: [{ type: 'url', name: 'A', url: 'https://a.com/' }, { type: 'folder', children: [{ type: 'url', name: 'B', url: 'http://b.mx/x' }, { type: 'url', name: 'J', url: 'javascript:alert(1)' }] }] }, version: 1 } });
  assert.deepEqual(chromiumBookmarks(t).map((b) => b.title), ['A', 'B']);
});

test('web addresses: sites yes; file names, sums and phrases no', () => {
  assert.equal(C.webAddress('github.com/lukoffmon'), 'https://github.com/lukoffmon');
  assert.equal(C.webAddress('localhost:3000'), 'http://localhost:3000/');
  for (const no of ['informe.pdf', 'foto.jpg', '3.5', 'hola mundo.com', 'file:///c:/x', 'https://yo:clave@a.com', '999.1.1.1']) assert.equal(C.webAddress(no), '', no);
  const act = (q) => C.interpret(q, { settings: { widgets: [], searchEngine: 'google' }, browsers: [{ id: 'chrome', name: 'Chrome' }] }).actions;
  assert.equal(act('ventana privada').find((a) => a.type === 'web').mode, 'private');
  assert.equal(act('github.com en chrome').find((a) => a.type === 'web').id, 'chrome');
});

test('file search: type, size, date and text, with accents ignored', () => {
  const now = Date.now(), f = { name: 'Presentación.PDF', kind: 'PDF', dir: false, size: 2e8, mtime: now - 3 * 864e5 }, m = (q, i = f) => O.matchesSearch(O.parseSearch(q), i, now);
  assert.ok(m('presentacion tipo:pdf más:100mb desde:semana'));
  for (const no of ['tipo:imagen', 'mas:1gb', 'menos:1mb', 'desde:hoy', 'otra']) assert.equal(m(no), false, no);
  assert.ok(m('tipo:carpeta', { name: 'x', kind: 'Carpeta', dir: true, size: 0, mtime: now }));
  assert.ok(m('tipo:imagen', { name: 'x.png', kind: 'Imagen', dir: false, size: 1, mtime: now }));
  assert.equal(O.parseSearch('dentro:"hola mundo" nota').inside, 'hola mundo');
  assert.equal(O.parseSearch('tipo:').any, false);
});

test('search inside files finds the text and respects the other filters', async () => {
  const w = world(); w.put('a.txt', 'la Contraseña del wifi'); w.put('sub/b.md', 'nada'); w.put('sub/c.txt', 'otra contrasena');
  const got = (await w.x.search(w.files, 'dentro:contraseña')).map((i) => i.name).sort();
  assert.deepEqual(got, ['a.txt', 'c.txt']);
});

test('recycle bin: listed with its old place, put back, and Ctrl+Z after deleting', async () => {
  const w = world(), a = w.put('uno/a.txt', 'A'), b = w.put('b.txt', 'B');
  w.x.label([b], 'red'); assert.equal((await w.x.trash([a, b])).n, 2);
  const l = await w.x.bin([]); assert.deepEqual(l.map((i) => i.name).sort(), ['a.txt', 'b.txt']); assert.equal(l.find((i) => i.name === 'a.txt').from, path.dirname(a));
  assert.equal((await w.x.undoLast()).op, 'trash'); assert.equal(fs.readFileSync(a, 'utf8'), 'A'); assert.equal((await w.x.labeled('red')).length, 1);
  assert.deepEqual(fs.readdirSync(w.mine), []);
  // something new took its name meanwhile: both stay
  await w.x.trash([b]); w.put('b.txt', 'new'); const r = await w.x.restore((await w.x.bin([])).map((i) => i.path));
  assert.equal(r.failed.length, 0); assert.notEqual(r.items[0], b); assert.equal(fs.readFileSync(r.items[0], 'utf8'), 'B'); assert.equal(fs.readFileSync(b, 'utf8'), 'new');
  assert.equal((await w.x.restore([path.join(w.mine, '$Rnope')])).failed.length, 1);
});

test('links: a page becomes a file that leads back to it; anything else is refused', async () => {
  const w = world(), r = await w.x.link(w.files, 'https://a.com/x', 'Mi: página?');
  assert.match(path.basename(r.path), /\.url$/); assert.equal(await w.x.linkTarget(r.path), 'https://a.com/x');
  await assert.rejects(async () => w.x.link(w.files, 'javascript:1', 'x'));
});

test('PC-wide search ignores accents', () => {
  const w = world(), p = w.put('Menú.pdf'), f = new FileIndex(); f.items = [{ name: 'Menú.pdf', lower: C.norm('Menú.pdf'), folder: path.dirname(p), dir: false }, { name: 'menu viejo', lower: 'menu viejo', folder: w.files, dir: false }];
  assert.equal(f.search('menu').length, 1); assert.equal(f.search('menú').length, 1); assert.equal(f.search('(').length, 0);
});
