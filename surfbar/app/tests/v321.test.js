'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('SurfBar, a screen capture and the Start menu are not a full-screen app', () => {
  const ps = src('platform/helper.ps1'), at = ps.indexOf('static bool ForegroundFullscreen'), fn = ps.slice(at, at + 2000);
  assert.match(fn, /if \(pid == selfPid\) return false;/);
  for (const x of ['snippingtool.exe', 'screenclippinghost.exe', 'Windows.UI.Core.CoreWindow']) assert.ok(fn.includes(x), x);
  assert.match(ps, /ForegroundFullscreen\(\$selfPid\)/, 'the tick says which windows are its own');
});

test('the bar hides on the second full-screen reading in a row, and comes back on the first normal one', () => {
  const line = src('main.js').match(/if \(t\) \{ fullSeen = .*?\}\r?\n/)[0];
  const step = new Function('t', 'fullSeen', line + 'return [t.fullscreen, fullSeen];');
  let seen = 0; const out = [];
  for (const f of [true, false, true, true, true, false]) { const r = step({ fullscreen: f }, seen); seen = r[1]; out.push(r[0]); }
  assert.deepEqual(out, [false, false, false, true, true, false]);
});

test('3.2.2: a browser in full screen counts even if Windows still calls it maximized', () => {
  const ps = src('platform/helper.ps1');
  assert.match(ps, /static bool Maximized\(IntPtr h\) \{ return Zoomed\(h\) && \(GetLong\(h, -16\)\.ToInt64\(\) & 0xC40000\) != 0; \}/);
  assert.match(ps, /static void Refit[\s\S]{0,300}!Maximized\(h\)/, 'and it is never moved below the bar');
});
