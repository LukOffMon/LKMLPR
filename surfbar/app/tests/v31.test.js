'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createExplorer } = require('../src/explorer');
const O = require('../src/renderer/os.js');
const { sanitize } = require('../src/store.js');

function world() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'surf-y-'))), files = path.join(root, 'files'), bin = path.join(root, 'bin');
  for (const d of [files, bin]) fs.mkdirSync(d);
  let n = 0;
  const x = createExplorer({ userData: path.join(root, 'data'), trash: async (p) => fs.renameSync(p, path.join(bin, `${n++}`)), execFile: require('child_process').execFile });
  const at = (r) => path.join(files, r);
  return { x, files, at, put: (r, t = r) => { fs.mkdirSync(path.dirname(at(r)), { recursive: true }); fs.writeFileSync(at(r), t); return at(r); }, has: (r) => fs.existsSync(at(r)), read: (r) => fs.readFileSync(at(r), 'utf8') };
}
async function patched(over, fn) { const old = {}; for (const k of Object.keys(over)) { old[k] = fs.promises[k]; fs.promises[k] = over[k](old[k]); } try { return await fn(); } finally { Object.assign(fs.promises, old); } }
const exdev = () => async () => { throw Object.assign(new Error('x'), { code: 'EXDEV' }); };

test('move between drives: if the original cannot be removed, the finished copy stays', async () => {
  const w = world(), d = w.put('d/a.txt', 'a'); w.put('d/b.txt', 'b'); fs.mkdirSync(w.at('to'));
  // Windows deletes the first file and then finds the second one open in another app
  const rm = (real) => async (p, o) => { if (p === w.at('d')) { fs.unlinkSync(d); throw Object.assign(new Error('busy'), { code: 'EBUSY' }); } return real(p, o); };
  const r = await patched({ rename: exdev, rm }, () => w.x.transfer([w.at('d')], w.at('to'), true));
  assert.equal(w.read('to/d/a.txt'), 'a'); assert.equal(w.read('to/d/b.txt'), 'b'); assert.match(r.failed[0].why, /original/);
});
test('undoing a move that fails halfway leaves every file with a real name, and can be tried again', async () => {
  const w = world(), a = w.put('a.txt', 'a'), b = w.put('b.txt', 'b'); fs.mkdirSync(w.at('to')); await w.x.transfer([a, b], w.at('to'), true);
  const rename = (real) => async (f, t) => { if (f === w.at('to/b.txt')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return real(f, t); };
  await assert.rejects(patched({ rename }, () => w.x.undoLast()), /en uso/);
  assert.deepEqual(fs.readdirSync(w.at('to')).sort(), ['a.txt', 'b.txt']);
  await w.x.undoLast(); assert.equal(w.read('a.txt') + w.read('b.txt'), 'ab');
});
test('one missing file does not stop the rest, and what was copied can be undone', async () => {
  const w = world(), a = w.put('a.txt'); fs.mkdirSync(w.at('to'));
  const r = await w.x.transfer([a, w.at('gone.txt')], w.at('to'), false); assert.equal(r.items.length, 1); assert.deepEqual(r.failed, [{ name: 'gone.txt', why: 'ya no existe' }]); assert.equal(w.x.canUndo(), 1);
});
test('two copies at once never pick the same name', async () => {
  const w = world(), a = w.put('1/a.txt', 'uno'), b = w.put('2/a.txt', 'dos'); fs.mkdirSync(w.at('to'));
  const r = await Promise.all([a, b].map((p) => w.x.transfer([p], w.at('to'), false))); assert.deepEqual(r.flatMap((x) => x.failed), []);
  assert.deepEqual([w.read('to/a.txt'), w.read('to/a (2).txt')].sort(), ['dos', 'uno']);
});
test('labels follow each file when a batch reuses the names of its neighbours', async () => {
  const w = world(), p = [w.put('n 1.txt', 'uno'), w.put('n 2.txt', 'dos')]; w.x.label([p[0]], 'red'); w.x.label([p[1]], 'blue');
  await w.x.renameMany([p[1], p[0]], { base: 'n' }); assert.equal(w.read('n 1.txt'), 'dos');
  assert.deepEqual([w.x.state.labels[p[0]], w.x.state.labels[p[1]]], ['blue', 'red']);
  await w.x.undoLast(); assert.deepEqual([w.x.state.labels[p[0]], w.x.state.labels[p[1]], w.read('n 1.txt')], ['red', 'blue', 'uno']);
});
test('old Windows text files show their accents', async () => {
  const w = world(); fs.writeFileSync(w.at('a.txt'), Buffer.from('ma\u00f1ana', 'latin1')); assert.equal(await w.x.textPreview(w.at('a.txt')), 'mañana');
  fs.writeFileSync(w.at('b.txt'), 'ñ'.repeat(10)); assert.equal(await w.x.textPreview(w.at('b.txt'), 5), 'ññ'); // cut in the middle of a letter
});
test('going back to your look keeps what a look never touches', () => {
  const s0 = sanitize({ os: { gap: 20 } }), snap = O.lookSnapshot(s0), now = sanitize({ ...s0, ...O.lookPatch('onix', s0) });
  now.os = { ...now.os, winE: true, rest: 10 }; const s = { ...now, ...O.lookRestore(snap, now) };
  assert.deepEqual([s.os.gap, s.os.topbar, s.os.look, s.accent], [20, false, '', s0.accent]); assert.deepEqual([s.os.winE, s.os.rest], [true, 10]);
});

// ---- 3.1
const { createTerminals, PROFILE } = require('../src/terminal');
const U = require('../src/update');
test('sorting by type: folders and shortcuts stay, and one undo brings it all back', async () => {
  const w = world(); for (const n of ['a.jpg', 'b.png', 'c.txt', 'app.lnk', '.oculto', 'Mía/x.jpg']) w.put(n); fs.mkdirSync(w.at('Imágenes')); w.put('Imágenes/a.jpg', 'otra');
  const plan = await w.x.sortPlan(w.files); assert.deepEqual(plan.map((g) => [g.name, g.paths.length]), [['Imágenes', 2], ['Documentos', 1]]);
  const r = await w.x.sortInto(w.files, plan); assert.equal(r.n, 3); assert.equal(w.read('Imágenes/a.jpg'), 'otra'); assert.equal(w.read('Imágenes/a (2).jpg'), 'a.jpg');
  assert.ok(w.has('app.lnk') && w.has('.oculto') && w.has('Mía/x.jpg'));
  await w.x.undoLast(); assert.equal(w.read('a.jpg'), 'a.jpg'); assert.ok(w.has('c.txt') && !w.has('Documentos')); assert.ok(w.has('Imágenes/a.jpg')); // the folder was already there
  assert.equal(w.x.canUndo(), 0);
});
test('new folder with the selection never mixes into one that exists, and undo keeps what was added later', async () => {
  const w = world(), a = w.put('a.txt'); w.put('Carpeta nueva/z.txt'); const r = await w.x.gather([a], 'Carpeta nueva');
  assert.ok(w.has('Carpeta nueva (2)/a.txt')); w.put('Carpeta nueva (2)/después.txt'); await w.x.undoLast(); assert.ok(w.has('a.txt') && w.has('Carpeta nueva (2)/después.txt')); assert.equal(r.failed.length, 0);
});
test('a new file starts with its content and a failed one leaves its name free', async () => {
  const w = world(); assert.equal(fs.readFileSync((await w.x.create(w.files, 'n.md', false, '# T')).path, 'utf8'), '# T');
  await assert.rejects(w.x.create(w.files, 'x.lnk', false, () => { throw new Error('no'); }), /No se pudo crear/); assert.equal(path.basename((await w.x.create(w.files, 'x.lnk', false)).path), 'x.lnk');
});
test('comparing folders: by name, size and date', () => {
  const f = (name, size, mtime, dir) => ({ name, path: name, size, mtime, dir: !!dir });
  assert.deepEqual(O.compareFolders([f('a', 1, 0), f('b', 1, 0), f('c', 1, 0), f('D', 0, 9e9, 1), f('e', 1, 0)], [f('A', 1, 1500), f('b', 2, 0), f('c', 1, 9000), f('d', 0, 0, 1)]), { missing: ['e'], different: ['b', 'c'] });
});
function fakePty() { const p = { log: [], onData: (f) => { p.data = f; }, onExit: (f) => { p.exit = f; }, write: (s) => p.log.push(s), resize() {}, pause: () => p.log.push('pause'), resume: () => p.log.push('resume'), kill: () => p.log.push('kill') }; return p; }
test('console: one per window, long output waits for the window, closing ends it', async () => {
  const p = fakePty(), got = []; let opt; const T = createTerminals({ load: () => ({ spawn: (file, args, o) => { opt = o; assert.match(file, /powershell\.exe$/); return p; } }), env: { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\u', ELECTRON_RUN_AS_NODE: '1' } });
  assert.equal(T.open(1, 'Z:\\no existe', 5, 1e9, (e, s) => got.push([e, s])), true); assert.equal(T.open(1, '', 80, 20, () => {}), false);
  assert.deepEqual([opt.cwd, opt.cols, opt.rows, opt.env.ELECTRON_RUN_AS_NODE], ['C:\\u', 20, 200, undefined]); assert.match(opt.env.SURF_START, /Surf-Portada/);
  p.data('x'.repeat(2 ** 20 + 1)); await new Promise((r) => setTimeout(r, 40)); assert.deepEqual(p.log, ['pause']); T.seen(1, 2 ** 20 + 1); assert.deepEqual(p.log, ['pause', 'resume']);
  T.close(1); assert.equal(p.log.pop(), 'kill'); p.exit(); assert.equal(got.some(([e]) => e === 'exit'), false); assert.equal(T.write(1, 'x'), false);
});
test('console: without its native part it says what to do', () => { assert.throws(() => createTerminals({ load: () => { throw new Error('x'); }, env: {} }).open(1, '', 80, 20, () => {}), /Reinstala SurfBar/); });
test('every utility in the cover exists, and none hides a command of Windows', { skip: process.platform !== 'win32' }, () => {
  const s = fs.readFileSync(PROFILE, 'utf8'), menu = s.slice(s.indexOf('$SurfMenu ='), s.indexOf('function Surf-Bytes')), names = [...menu.matchAll(/[{;] ([a-z]+) = '/g)].map((m) => m[1]), made = [...s.matchAll(/^function ([a-z]+)[(\[ {]/gm)].map((m) => m[1]);
  assert.equal(names.length, 33); assert.deepEqual([...names].sort(), [...new Set(made)].sort());
  const r = require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-Command ${names.join(',')} -ErrorAction SilentlyContinue | ForEach-Object Name; $e = $null; [void][Management.Automation.Language.Parser]::ParseInput($env:SRC, [ref]$null, [ref]$e); $e | ForEach-Object Message`], { encoding: 'utf8', env: { ...process.env, SRC: s } });
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout.trim(), '');
});
test('quick update only fits a copy with the same Electron and console', () => {
  const rt = U.runtimeOf('33.4.11'); assert.match(rt, /^33\.4\.11\+pty\d/); assert.equal(U.runtimeOf('33.4.11', () => { throw new Error('missing'); }), '33.4.11');
  const h = 'a'.repeat(64), m = { app: 'SurfBar', version: '3.1.0', electron: rt, files: [{ asset: 'a', path: 'app.asar', size: 1, sha256: h }] }, rel = { version: '3.1.0', assets: { a: { url: 'u' } } };
  assert.equal(U.planPatch(m, rel, '33.4.11'), null); assert.ok(U.planPatch(m, rel, rt)); // 3.0 compares with its bare Electron version
});
