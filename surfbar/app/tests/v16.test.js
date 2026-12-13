// SurfBar 1.6: what the Windows taskbar gave and SurfBar didn't (tray, devices, sound, network, Windows shortcuts).
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/renderer/core.js');
const { sanitize, DEFAULTS } = require('../src/store.js');
const { arr } = require('../src/platform/index.js');

const ctx = { settings: { ...DEFAULTS, widgets: ['search', 'apps', 'clock'] }, toggles: {}, volume: 50 };
const acts = (q) => C.interpret(q, ctx).actions;
const first = (q) => acts(q)[0] || {};

test('panels for devices, graphics, sound, network and the tray', () => {
  assert.equal(first('dispositivos').panel, 'devices');
  assert.equal(first('panel de nvidia').panel, 'devices');
  assert.equal(first('panel de nvidia').opts.tab, 'gpu');
  assert.equal(first('panel de control de nvidia').opts.tab, 'gpu');
  assert.equal(first('nvidia').opts.tab, 'gpu');
  assert.equal(first('amd').opts.tab, 'gpu');
  assert.equal(acts('administrador de dispositivos').find((a) => a.panel).opts.tab, 'all');
  assert.ok(acts('administrador de dispositivos').some((a) => a.type === 'system' && a.cmd === 'devmgmt'));
  assert.equal(first('dispositivos con problemas').opts.problems, true);
  assert.equal(first('audifonos').opts.tab, 'bt');
  assert.equal(first('mezclador').panel, 'sound');
  assert.equal(first('cambiar salida de audio').panel, 'sound');
  assert.equal(first('impresoras').opts.tab, 'print');
  assert.equal(first('agregar impresora').url, 'ms-settings:printers');
  assert.equal(first('redes wifi').panel, 'network');
  assert.equal(first('bandeja').panel, 'tray');
  // "bluetooth settings" still opens Windows settings
  assert.equal(first('bluetooth settings').url, 'ms-settings:bluetooth');
});

test('Windows shortcuts the hidden taskbar used to give', () => {
  const cmd = (q) => (acts(q).find((a) => a.type === 'system') || {}).cmd;
  assert.equal(cmd('proyectar'), 'project');
  assert.equal(cmd('vista de tareas'), 'taskView');
  assert.equal(cmd('centro de notificaciones'), 'notifications');
  assert.equal(cmd('nuevo escritorio'), 'newDesktop');
  assert.equal(cmd('siguiente escritorio'), 'nextDesktop');
  assert.equal(cmd('teclado en pantalla'), 'osk');
  assert.equal(cmd('quitar hardware de forma segura'), 'safeRemove');
  assert.equal(cmd('emoji'), 'emoji');
  assert.equal(cmd('msinfo'), 'msinfo');
});

test('tray widget: in the defaults, added once to existing docks, and removing it sticks', () => {
  assert.ok(DEFAULTS.widgets.includes('tray'));
  assert.ok(C.WIDGETS.tray && C.WIDGETS.devices && C.WIDGETS.notifications && C.WIDGETS.taskview);
  const old = sanitize({ settingsMigrated: true, widgets: ['search', 'apps', 'clock', 'media'] });
  assert.deepEqual(old.widgets, ['search', 'apps', 'tray', 'clock', 'media']);
  assert.equal(old.trayMigrated, true);
  const removed = sanitize({ ...old, widgets: ['search', 'apps', 'clock', 'media'] });
  assert.deepEqual(removed.widgets, ['search', 'apps', 'clock', 'media']);
  const noClock = sanitize({ settingsMigrated: true, widgets: ['search'] });
  assert.deepEqual(noClock.widgets, ['search', 'tray']);
  assert.equal(sanitize({}).trayHost, true);
  assert.equal(sanitize({ trayHost: false }).trayHost, false);
  assert.equal(sanitize({}).winNumbers, true);
});

test('PowerShell lists always become arrays', () => {
  assert.deepEqual(arr(null), []);
  assert.deepEqual(arr(undefined), []);
  assert.deepEqual(arr({}), []);
  assert.deepEqual(arr({ a: 1 }), [{ a: 1 }]);
  assert.deepEqual(arr([1, 2]), [1, 2]);
});
