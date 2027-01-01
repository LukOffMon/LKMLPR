// 1.13: profiles (named looks), the wheel on the bar for volume and brightness, and the crash guard that gives
// the Windows taskbar back when SurfBar dies without quitting.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../src/renderer/core.js');
const { sanitize } = require('../src/store.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('a profile keeps only the look, deep-copied', () => {
  const live = { accent: '#ff3366', theme: 'light', widgets: ['clock'], wallpaper: { enabled: true, style: 'waves' }, hotkey: 'Alt+Space', hideTaskbar: true, pinned: [{ name: 'x' }] };
  const snap = C.profileSnapshot(live);
  assert.deepEqual(Object.keys(snap).sort(), ['accent', 'theme', 'wallpaper', 'widgets']);
  live.wallpaper.style = 'aurora'; live.widgets.push('media');
  assert.equal(snap.wallpaper.style, 'waves');
  assert.deepEqual(snap.widgets, ['clock']);
});

test('saving replaces a profile with the same name and keeps at most PROFILE_MAX', () => {
  let list = C.saveProfile([], '  Trabajo   de  día ', { accent: '#111111' });
  assert.equal(list[0].name, 'Trabajo de día');
  list = C.saveProfile(list, 'TRABAJO DE DIA', { accent: '#222222' });
  assert.equal(list.length, 1);
  assert.equal(list[0].s.accent, '#222222');
  for (let i = 0; i < 12; i++) list = C.saveProfile(list, `p${i}`, {});
  assert.equal(list.length, C.PROFILE_MAX);
  assert.equal(list[list.length - 1].name, 'p11');
  assert.ok(!list.some((p) => p.name === 'p0'), 'the oldest ones go first');
  const two = C.saveProfile(C.saveProfile([], 'p10', {}), 'p1', {});
  assert.equal(C.findProfile(two, 'p1').name, 'p1', 'an exact name wins over a prefix');
  assert.equal(C.findProfile(two, 'p').name, 'p10');
});

test('search: save, use, delete and list profiles', () => {
  const profiles = C.saveProfile([], 'Noche', { theme: 'dark' });
  const ctx = { settings: { profiles } };
  const a = (q) => C.interpret(q, ctx).actions[0] || {};
  assert.equal(a('guarda perfil Trabajo').type, 'profileSave');
  assert.equal(a('guarda perfil Trabajo').name, 'Trabajo');
  assert.match(a('guarda perfil noche').title, /Actualizar/);
  assert.equal(a('perfil noc').type, 'profileApply');
  assert.equal(a('perfil noc').name, 'Noche');
  assert.equal(a('noche').type, 'profileApply', 'the bare name of a profile works too');
  assert.equal(a('usa el perfil Juego').type, 'profileSave', 'an unknown profile offers to save the current look');
  assert.equal(a('usa el perfil Juego').name, 'Juego');
  assert.equal(a('borra perfil noche').type, 'profileDelete');
  assert.equal(a('perfiles').panel, 'settings');
  assert.equal(C.interpret('borra perfil nadie', ctx).actions.length, 0);
  assert.equal(C.interpret('noche', { settings: {} }).actions.some((x) => x.type === 'profileApply'), false);
});

test('stored profiles are validated like live settings', () => {
  const s = sanitize({ profiles: [
    { name: 'Bueno', s: { accent: '#ABCDEF', dockSize: 999, theme: 'neon', hotkey: 'Ctrl+X', profiles: [{ name: 'loop', s: {} }] } },
    { name: 'bueno', s: { accent: '#000000' } }, // duplicate name (case and accents ignored)
    { name: '', s: {} }, { name: 'sin s' }, null, 'x',
  ] });
  assert.equal(s.profiles.length, 1);
  assert.deepEqual(s.profiles[0], { name: 'Bueno', s: { accent: '#abcdef', dockSize: 100, theme: 'dark' } });
  // no migration sneaks widgets back into a profile (the Settings gear, the tray)
  const w = sanitize({ profiles: [{ name: 'Mínimo', s: { widgets: ['clock'] } }] });
  assert.deepEqual(w.profiles[0].s.widgets, ['clock']);
  assert.deepEqual(sanitize({}).profiles, []);
  assert.deepEqual(sanitize({ profiles: 'nope' }).profiles, []);
});

test('renderer runs the profile actions and Settings lists them', () => {
  const a = src('renderer/app.js');
  for (const t of ['profileSave', 'profileApply', 'profileDelete']) assert.ok(a.includes(`case '${t}'`), t);
  assert.ok(a.includes('<div class="sect">Perfiles</div>'));
});

test('wheel on the bar: volume, Ctrl for brightness, never over app icons or widgets that use the wheel', () => {
  const a = src('renderer/app.js');
  const i = a.indexOf("dock.addEventListener('wheel'");
  assert.ok(i > 0);
  const body = a.slice(i, i + 600);
  assert.ok(body.includes('ev.defaultPrevented'));
  assert.ok(body.includes(".closest('.app"));
  assert.ok(body.includes('ev.ctrlKey'));
  assert.ok(a.includes('function wheelBrightness('));
});

test('crash guard: the helper remembers the original taskbar and restores it when stdin closes', () => {
  const ps = src('platform/helper.ps1');
  assert.ok(/'taskbar\.hide' \{\s*if \(\$a\.saved\) \{ \$script:guard = \$a\.saved \}/.test(ps));
  assert.ok(/'taskbar\.restore' \{\s*\[SurfNative.Win\]::Release\(\)[^}]*\$script:guard = \$null/.test(ps));
  const tail = ps.slice(ps.lastIndexOf('[Console]::In.ReadLine()'));
  assert.ok(tail.includes('if ($script:guard)'));
  assert.ok(tail.includes('[SurfNative.Win]::ShowTaskbar($true)'));
  assert.ok(tail.includes('[SurfNative.Canvas]::CenterNow()'), 'windows slid by the infinite desktop come back');
  assert.ok(tail.includes('[SurfNative.Tray]::Stop()'));
  const main = src('main.js');
  assert.ok(main.includes('platform.taskbarHide(work, store.data.taskbar)'));
  assert.ok(/'helper:restart'[^\n]*applyTaskbar\(\)/.test(main), 'a restarted helper is armed again');
  assert.ok(src('platform/index.js').includes("call('taskbar.hide', { work, saved: saved || null })"));
});
