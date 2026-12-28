const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { watchDownloads } = require('../src/downloads');
const { sanitize, DEFAULTS } = require('../src/store');
const { createExplorer } = require('../src/explorer');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function inDownloads(work, before = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-dl-')), got = []; before.forEach((n) => fs.writeFileSync(path.join(dir, n), 'x'));
  const stop = watchDownloads(dir, (l) => got.push(l.map((f) => path.basename(f))), { settle: 120 }), f = (n) => path.join(dir, n);
  try { await wait(60); await work(f, got); } finally { stop(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('a download is announced once, when it ends', () => inDownloads(async (f, got) => {
  for (let i = 0; i < 4; i++) { fs.appendFileSync(f('acta.pdf.crdownload'), 'x'.repeat(500)); await wait(60); }
  assert.deepEqual(got, []); fs.renameSync(f('acta.pdf.crdownload'), f('acta.pdf')); await wait(600);
  assert.deepEqual(got, [['acta.pdf']]);
}));
test('a file that is still growing is not ready', () => inDownloads(async (f, got) => {
  for (let i = 0; i < 6; i++) { fs.appendFileSync(f('video.mp4'), 'x'.repeat(500)); await wait(70); assert.deepEqual(got, []); }
  await wait(600); assert.deepEqual(got, [['video.mp4']]);
}));
test('renaming, deleting, hidden files and folders say nothing', () => inDownloads(async (f, got) => {
  fs.renameSync(f('viejo.txt'), f('nuevo.txt')); await wait(150); fs.unlinkSync(f('otro.txt')); fs.writeFileSync(f('desktop.ini'), 'x'); fs.writeFileSync(f('~$carta.docx'), 'x'); fs.mkdirSync(f('Carpeta'));
  await wait(600); assert.deepEqual(got, []);
}, ['viejo.txt', 'otro.txt']));
test('a missing downloads folder does not break anything', () => { watchDownloads(path.join(os.tmpdir(), 'no-existe-' + process.pid), () => {})(); });

test('the download notice is on, and only true or false', () => {
  assert.equal(DEFAULTS.downloadNotices, true);
  assert.equal(sanitize({ downloadNotices: false }).downloadNotices, false);
  assert.equal(typeof sanitize({ downloadNotices: 'x' }).downloadNotices, 'boolean');
});
test('the shelf tells every window what it holds', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-shelf-')), a = path.join(dir, 'a.txt'); fs.writeFileSync(a, 'x'); const said = [];
  const x = createExplorer({ userData: path.join(dir, 'data'), execFile() {}, trash: async () => {}, emit: (e, v) => said.push([e, v]) });
  try {
    await x.shelf('add', [a, a]); assert.deepEqual(said.pop(), ['shelf', [a]]);
    said.length = 0; assert.equal((await x.shelf('')).length, 1); assert.deepEqual(said, [], 'reading is not a change');
    await x.shelf('clear'); assert.deepEqual(said.pop(), ['shelf', []]); assert.ok(fs.existsSync(a), 'the file stays');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
