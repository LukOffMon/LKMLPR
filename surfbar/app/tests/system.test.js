const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cleaner = require('../src/cleaner.js');
const org = require('../src/organizer.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'surf-sys-'));
const old = (p) => { const t = new Date(Date.now() - 3 * 86400000); fs.utimesSync(p, t, t); };

test('cleaner: only old files in the target folders, never through links', () => {
  const root = tmp(), outside = tmp();
  try {
    fs.mkdirSync(path.join(root, 'sub'));
    fs.writeFileSync(path.join(root, 'old.tmp'), 'x'.repeat(1000)); old(path.join(root, 'old.tmp'));
    fs.writeFileSync(path.join(root, 'sub', 'old2.tmp'), 'y'.repeat(500)); old(path.join(root, 'sub', 'old2.tmp'));
    fs.writeFileSync(path.join(root, 'new.tmp'), 'z'.repeat(300));
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'keep'); old(path.join(outside, 'precious.txt'));
    try { fs.symlinkSync(outside, path.join(root, 'link'), 'dir'); } catch { /* symlinks not allowed here */ }
    const list = [{ id: 'temp', label: 'T', desc: '', dirs: [root] }];
    const [r] = cleaner.scan(list);
    assert.deepEqual([r.bytes, r.files], [1500, 2]);
    const res = cleaner.clean(list, ['temp']);
    assert.deepEqual([res.freed, res.removed], [1500, 2]);
    assert.ok(fs.existsSync(path.join(root, 'new.tmp')), 'recent file kept');
    assert.ok(!fs.existsSync(path.join(root, 'sub')), 'emptied subfolder removed');
    assert.ok(fs.existsSync(root), 'root folder kept');
    assert.equal(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8'), 'keep', 'link not followed');
    assert.deepEqual(cleaner.clean(list, ['other']), { freed: 0, removed: 0, skipped: 0 }, 'only selected targets');
    assert.ok(cleaner.targets({ LOCALAPPDATA: 'C:\\L' }).some((t) => t.id === 'wer'));
  } finally { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(outside, { recursive: true, force: true }); }
});

test('organizer: groups loose files by type, keeps shortcuts, and undoes', () => {
  const d = tmp();
  try {
    for (const f of ['foto.jpg', 'foto2.PNG', 'informe.docx', 'tabla.xlsx', 'pelicula.mp4', 'setup.exe', 'raro.xyz', 'Chrome.lnk', 'desktop.ini']) fs.writeFileSync(path.join(d, f), f);
    fs.mkdirSync(path.join(d, 'Imágenes')); fs.writeFileSync(path.join(d, 'Imágenes', 'foto.jpg'), 'existing');
    fs.mkdirSync(path.join(d, 'Mi carpeta'));
    const p = org.plan(d);
    assert.equal(p.moves.length, 7);
    assert.deepEqual(p.groups, { 'Imágenes': 2, Documentos: 1, 'Hojas de cálculo': 1, Videos: 1, Instaladores: 1, Otros: 1 });
    const log = org.apply(d, p);
    assert.equal(log.length, 7);
    assert.ok(fs.existsSync(path.join(d, 'Imágenes', 'foto (2).jpg')), 'name collision renamed');
    assert.equal(fs.readFileSync(path.join(d, 'Imágenes', 'foto.jpg'), 'utf8'), 'existing', 'existing file untouched');
    assert.ok(fs.existsSync(path.join(d, 'Chrome.lnk')) && fs.existsSync(path.join(d, 'desktop.ini')) && fs.existsSync(path.join(d, 'Mi carpeta')));
    assert.equal(org.undo(log), 7);
    for (const f of ['foto.jpg', 'foto2.PNG', 'informe.docx', 'raro.xyz']) assert.ok(fs.existsSync(path.join(d, f)), f + ' back');
    assert.equal(fs.readFileSync(path.join(d, 'foto.jpg'), 'utf8'), 'foto.jpg');
    assert.ok(!fs.existsSync(path.join(d, 'Videos')), 'empty category folder removed');
    assert.ok(fs.existsSync(path.join(d, 'Imágenes', 'foto.jpg')), 'pre-existing folder content kept');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
