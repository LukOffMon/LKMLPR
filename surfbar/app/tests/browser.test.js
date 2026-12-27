'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/renderer/core.js');
const { createBrowser, candidates, HOST_KEY } = require('../src/browser');
const { sanitize } = require('../src/store');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'surfbar-br-'));

test('settings: Firefox is the default browser for SurfBar and bad values fall back', () => {
  assert.equal(sanitize({}).browser, 'firefox');
  assert.equal(sanitize({ browser: 'system' }).browser, 'system');
  assert.equal(sanitize({ browser: 'x' }).browser, 'firefox');
  assert.equal(sanitize({ wallpaper: { style: 'mountains', vizStyle: 'ring' } }).wallpaper.vizStyle, 'ring');
});

test('settings saved by 2.0-2.2 lose Marea and the Firefox widget, nothing else', () => {
  const s = sanitize({ marea: true, browser: 'firefox', trayMigrated: true, settingsMigrated: true, widgets: ['search', 'firefox', 'apps'] });
  assert.equal('marea' in s, false);
  assert.deepEqual(s.widgets, ['search', 'apps']);
  assert.equal(s.browser, 'firefox');
});

test('links: only http(s) reaches Firefox, and never as a command-line option', async () => {
  const calls = [], dir = tmp(), exe = path.join(dir, 'Mozilla Firefox', 'firefox.exe');
  fs.mkdirSync(path.dirname(exe)); fs.writeFileSync(exe, '');
  const f = createBrowser({ isWin: true, userData: dir, env: { ProgramFiles: dir }, spawn: (e, a) => { calls.push(a); return { on() {}, unref() {} }; } });
  assert.equal(await f.open('https://example.com/a b'), true);
  for (const bad of ['file:///c:/x', '-P', 'javascript:1']) assert.equal(await f.open(bad), false);
  assert.deepEqual(calls, [['https://example.com/a%20b']]);
  assert.equal(await createBrowser({ isWin: true, userData: dir, env: { ProgramFiles: path.join(dir, 'no') } }).open('https://a.com'), false, 'without Firefox the system browser is used');
  assert.equal(candidates({}).length, 0);
});

test('Marea leaves nothing behind: its key and its folder go, once; a refused key is tried again', async () => {
  const dir = tmp(), old = path.join(dir, 'marea', 'extension'), calls = [];
  fs.mkdirSync(old, { recursive: true }); fs.writeFileSync(path.join(old, 'a.js'), ''); fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  const make = (fail) => createBrowser({ isWin: true, userData: dir, execFile: (exe, args, o, cb) => { calls.push(args); cb(fail(args[0]) ? new Error('no') : null); } });
  await assert.rejects(make((c) => c === 'delete').forgetMarea()); // the key is there and Windows refuses
  assert.ok(fs.existsSync(old));
  assert.equal(await make(() => true).forgetMarea(), true); // there was no key
  assert.deepEqual(fs.readdirSync(dir), ['settings.json']);
  assert.deepEqual(calls[0], ['delete', HOST_KEY, '/f']);
  const n = calls.length;
  assert.equal(await make(() => false).forgetMarea(), false);
  assert.equal(calls.length, n);
  assert.ok(fs.readFileSync(path.join(__dirname, '../build/installer/surfbar.nsi'), 'utf8').includes(HOST_KEY.replace('HKCU\\', '')));
});

test('search: tab commands are gone, the browser setting stays', () => {
  const act = (q) => C.interpret(q, { settings: { widgets: [] } }).actions;
  for (const q of ['pestañas', 'cierra pestañas repetidas', 'enfoque web 40', 'marea']) assert.equal(act(q).some((a) => a.type === 'firefox' || a.panel === 'firefox'), false, q);
  assert.equal(act('navegador')[0].section, 'browser');
  assert.equal(act('fondo montañas')[0].style, 'mountains');
  assert.equal(act('fondo nieve')[0].style, 'snow');
});
