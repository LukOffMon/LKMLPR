'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

// [what it is, window, what is seen, maximized, sizable, work area, where it must go]
const CASES = [
  ['maximized under the top bar', '-8,-8,1928,1088', '0,0,1920,1080', true, true, '0,32,1920,1080', '-8,24,1928,1088'],
  ['maximized under the dock', '-8,24,1928,1088', '0,32,1920,1080', true, true, '0,32,1920,1000', '-8,24,1928,1008'],
  ['maximized and fine', '-8,24,1928,1088', '0,32,1920,1080', true, true, '0,32,1920,1080', 'null'],
  ['maximized with a thin border of its own', '0,32,1920,1080', '2,32,1920,1080', true, true, '0,32,1920,1080', 'null'],
  ['on another screen', '-8,-8,1928,1088', '0,0,1920,1080', true, true, '1920,32,3840,1080', 'null'],
  ['half a screen, title covered', '-7,0,967,1087', '0,0,960,1080', false, true, '0,32,1920,1080', '-7,32,967,1087'],
  ['fixed size, title covered', '293,0,707,207', '300,0,700,200', false, false, '0,32,1920,1080', '293,32,707,239'],
  ['small and fine', '93,100,507,307', '100,100,500,300', false, true, '0,32,1920,1080', 'null'],
  ['touching the dock on purpose', '93,700,507,1067', '100,700,500,1060', false, true, '0,32,1920,1000', 'null'],
];
test('windows go exactly where the bar does not cover them', { skip: process.platform !== 'win32' }, () => {
  const helper = path.join(__dirname, '..', 'src', 'platform', 'helper.ps1').replace(/'/g, "''");
  const rows = CASES.map(([, w, v, m, z, a]) => `$r = [SurfNative.Win]::Fit([int[]](${w}), [int[]](${v}), $${m}, $${z}, [int[]](0,0,1920,1080), [int[]](${a})); if ($r) { $r -join ',' } else { 'null' }`);
  const script = `$ProgressPreference = 'SilentlyContinue'; $src = Get-Content -Raw -Encoding UTF8 '${helper}'
Add-Type -AssemblyName System.Drawing
$code = [regex]::Match($src, "(?s)-TypeDefinition @'\\r?\\n(.*?)\\r?\\n'@").Groups[1].Value
Add-Type -ReferencedAssemblies System.Drawing, System.Core -TypeDefinition $code
${rows.join('\n')}`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/);
  assert.deepEqual(out, CASES.map((c) => c[6]), CASES.map((c, i) => `${c[0]}: ${out[i]}`).join('\n'));
});

test('both bars return to their place when Windows moves them', () => {
  assert.match(read('os.js'), /w\.on\('move', [^\n]*holdBar/);
  assert.match(read('os.js'), /bar\.showInactive\(\); holdBar\(\); \}/);
  assert.match(read('main.js'), /win\.on\('move', [^\n]*layoutWindow\(\)/);
});
