'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const C = require('../src/renderer/core.js');
const M = require('../src/firefox/marea/lib.js');
const wire = require('../src/firefox/wire');
const { createFirefox, cleanTabs, candidates, batText, HOST, EXT_ID } = require('../src/firefox');
const { sanitize } = require('../src/store');
const win = process.platform === 'win32';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'surfbar-fx-'));

test('settings: Firefox is the default browser for SurfBar and bad values fall back', () => {
  assert.equal(sanitize({}).browser, 'firefox');
  assert.equal(sanitize({ browser: 'system' }).browser, 'system');
  assert.equal(sanitize({ browser: 'x' }).browser, 'firefox');
  assert.equal(sanitize({}).marea, false);
  assert.equal(sanitize({ wallpaper: { style: 'mountains', vizStyle: 'ring' } }).wallpaper.vizStyle, 'ring');
});

test('links: only http(s) reaches Firefox, and never as a command-line option', () => {
  const calls = [], dir = tmp(), exe = path.join(dir, 'Mozilla Firefox', 'firefox.exe');
  fs.mkdirSync(path.dirname(exe)); fs.writeFileSync(exe, '');
  const f = createFirefox({ isWin: true, userData: dir, env: { ProgramFiles: dir }, spawn: (e, a) => { calls.push(a); return { on() {}, unref() {} }; } });
  assert.equal(f.open('https://example.com/a b'), true);
  for (const bad of ['file:///c:/x', '-P', 'javascript:1', '']) assert.equal(f.open(bad), false);
  assert.deepEqual(calls, [['https://example.com/a%20b']]);
  assert.equal(createFirefox({ isWin: true, userData: dir, env: { ProgramFiles: path.join(dir, 'no') } }).open('https://a.com'), false, 'without Firefox the system browser is used');
  assert.equal(candidates({}).length, 0);
});

test('framing: split and joined messages survive, oversized ones stop the reader', () => {
  const got = [], read = wire.nativeReader((m) => got.push(m), () => got.push('error'));
  const both = Buffer.concat([wire.encodeNative({ a: 'ñ' }), wire.encodeNative({ b: 2 })]);
  for (const b of both) read(Buffer.from([b]));
  assert.deepEqual(got, [{ a: 'ñ' }, { b: 2 }]);
  const big = Buffer.alloc(4); big.writeUInt32LE(wire.MAX_IN + 1); read(big);
  assert.equal(got.pop(), 'error');
  const lines = [], rl = wire.lineReader((m) => lines.push(m), () => {}), raw = Buffer.from('{"t":"é"}\nbad\n{"n":1}\n');
  rl(raw.subarray(0, 7)); rl(raw.subarray(7));
  assert.deepEqual(lines, [{ t: 'é' }, { n: 1 }]);
});

test('tabs from Marea are checked field by field', () => {
  const r = cleanTabs({ tabs: [{ id: 1, title: 'x'.repeat(999), url: 'https://a.com', evil: 1 }, { id: 'no', url: 'https://b.com' }, { id: 2, url: 'javascript:1' }], spaces: [{ id: 'm', name: 'P', color: 'red;}' }] });
  assert.equal(r.tabs.length, 1); assert.equal(r.tabs[0].title.length, 200); assert.equal('evil' in r.tabs[0], false);
  assert.equal(r.spaces[0].color, '#3d8bff');
  assert.match(batText('C:\\a%b\\S.exe', 'h.js', 's'), /"C:\\a%%b\\S\.exe" "h\.js" "s"/);
});

test('bridge: Firefox host <-> SurfBar, end to end, and a wrong key is refused', { skip: !win, timeout: 20000 }, async () => {
  const dir = tmp(), tasks = [], seen = [];
  const f = createFirefox({ isWin: true, userData: dir, exePath: process.execPath, env: {}, onChange: (s) => seen.push(s), onTask: (...a) => tasks.push(a), getState: () => ({ accent: '#ff0000', todos: ['uno'], events: [] }) });
  await f.listen();
  const s = JSON.parse(fs.readFileSync(path.join(dir, 'marea', 'sesion.json'), 'utf8'));
  await new Promise((r) => { const x = net.connect(s.pipe, () => x.write('{"token":"mal"}\n')); x.on('error', () => {}); x.on('close', r); });
  assert.equal(f.state().connected, false);
  const host = spawn(process.execPath, [path.join(__dirname, '../src/firefox/host.js'), path.join(dir, 'marea', 'sesion.json')]);
  const inbox = [], until = async (fn) => { for (let i = 0; i < 200; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 40)); } throw new Error('timeout'); };
  host.stdout.on('data', wire.nativeReader((m) => { inbox.push(m); if (m.type === 'cmd') host.stdin.write(wire.encodeNative({ type: 'result', id: m.id, result: m.cmd === 'dedupe' ? 'Cerré 1' : { error: 'no' } })); }, () => {}));
  try {
    await until(() => inbox.find((m) => m.type === 'online'));
    assert.deepEqual((await until(() => inbox.find((m) => m.type === 'state'))).state.todos, ['uno']);
    host.stdin.write(wire.encodeNative({ type: 'tabs', tabs: [{ id: 7, title: 'Ñandú', url: 'https://a.com/' }], spaces: [] }));
    await until(() => f.state().tabs.length === 1); assert.equal(f.state().tabs[0].title, 'Ñandú');
    host.stdin.write(wire.encodeNative({ type: 'task', text: 'leer', url: 'javascript:1' }));
    await until(() => tasks.length); assert.deepEqual(tasks[0], ['leer', '']);
    assert.equal(await f.command('dedupe'), 'Cerré 1');
    await assert.rejects(f.command('close', { id: 1 }), /no/);
    await assert.rejects(f.command('set', {}), /desconocida/);
  } finally { host.stdin.end(); await new Promise((r) => host.on('exit', r)); }
  await until(() => !f.state().connected); assert.equal(f.state().tabs.length, 0);
  f.stop(); assert.equal(fs.existsSync(path.join(dir, 'marea', 'sesion.json')), false);
});

test('Marea: clean links keep everything that is not a tracking tag, byte for byte', () => {
  assert.equal(M.cleanUrl('https://a.com/x?utm_source=1&id=2&fbclid=z#h'), 'https://a.com/x?id=2#h');
  assert.equal(M.cleanUrl('https://a.com/x?gclid=1'), 'https://a.com/x');
  const signed = 'https://a.com/f?sig=a%2Fb+c&x'; assert.equal(M.cleanUrl(signed), signed);
});

test('Marea: trackers only as third parties', () => {
  assert.equal(M.isTracker('https://www.google-analytics.com/g', 'https://a.com'), true);
  assert.equal(M.isTracker('https://www.hotjar.com/x', 'https://insights.hotjar.com'), false);
  assert.equal(M.isTracker('https://www.facebook.com/tr?id=1', 'https://a.com'), true);
  assert.equal(M.isTracker('https://www.facebook.com/plugins/x', 'https://a.com'), false);
  assert.equal(M.isTracker('https://notcriteo.com/x', 'https://a.com'), false);
});

test('Marea: sleeping, duplicates, search and hosts', () => {
  const t = { url: 'https://a.com', lastAccessed: 1 }, now = 60 * 60000 + 1;
  assert.equal(M.canSleep(t, now, 45), true);
  for (const k of ['active', 'audible', 'pinned', 'discarded']) assert.equal(M.canSleep({ ...t, [k]: true }, now, 45), false);
  assert.deepEqual(M.duplicates([{ id: 1, url: 'https://a.com/?utm_source=x', lastAccessed: 1 }, { id: 2, url: 'https://a.com/', lastAccessed: 5 }, { id: 3, url: 'https://a.com/', active: true, lastAccessed: 2 }]), [1, 2]);
  assert.deepEqual(M.duplicates([{ id: 1, url: 'https://a.com/', cookieStoreId: 'x' }, { id: 2, url: 'https://a.com/', cookieStoreId: 'y' }]), [], 'containers are different sessions');
  assert.equal(M.rank('musica', [{ title: 'Otra' }, { title: 'Música' }])[0].title, 'Música');
  assert.equal(M.cleanHost('https://www.Reddit.com/r/x'), 'reddit.com'); assert.equal(M.cleanHost('127.0.0.1'), '127.0.0.1'); assert.equal(M.cleanHost('no es'), '');
  assert.equal(M.config({ sleepMin: 0, accent: 'x' }).sleepMin, 45);
});

test('Marea and SurfBar agree on their names', () => {
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/firefox/marea/manifest.json'), 'utf8'));
  assert.equal(man.browser_specific_settings.gecko.id, EXT_ID);
  assert.ok(fs.readFileSync(path.join(__dirname, '../src/firefox/marea/background.js'), 'utf8').includes(`'${HOST}'`));
  assert.ok(fs.readFileSync(path.join(__dirname, '../build/installer/surfbar.nsi'), 'utf8').includes(`NativeMessagingHosts\\${HOST}`));
});

test('commands: Firefox in plain words', () => {
  const act = (q) => C.interpret(q, { settings: { widgets: [] } }).actions[0];
  assert.equal(act('pestañas').panel, 'firefox');
  assert.equal(act('cierra pestañas repetidas').cmd, 'dedupe');
  assert.deepEqual(act('enfoque web 40').args, { minutes: 40 });
  assert.equal(act('navegador').section, 'browser');
  assert.equal(act('fondo montañas').style, 'mountains');
  assert.equal(act('fondo nieve').style, 'snow');
});
