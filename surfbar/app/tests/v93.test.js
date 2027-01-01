'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const L = require('../src/layout');

function contained(r, b) {
  assert.ok(r.width > 0 && r.height > 0);
  assert.deepEqual(L.inside(r, b), r);
}

test('edge reservations, panel and window bounds across display and scale changes', () => {
  const sides = ['left', 'top', 'right', 'bottom'];
  for (const [x,y,w,h] of [[0,0,1920,1080], [1920,0,768,1360], [-1366,-200,1366,768], [0,-768,1024,768], [-768,0,768,1024]]) {
    for (const scaleFactor of [1,1.25,1.5,2]) {
      const b = { x, y, width: Math.floor(w/scaleFactor), height: Math.floor(h/scaleFactor) };
      const d = { bounds: b, workArea: b, scaleFactor };
      for (const position of sides) for (const dockStyle of ['floating','docked']) {
        for (const autoHideDock of [true,false]) for (const top of [0,32]) {
          if (position === 'top' && top) continue;
          const opts = { position, dockStyle, autoHideDock, dockGap: 4, dockSize: 100 };
          const edges = L.reservations(opts, scaleFactor, top);
          const expected = [0,top*scaleFactor,0,0];
          if (!autoHideDock) expected[sides.indexOf(position)] = Math.ceil((dockStyle === 'floating' ? 75 : 64)*scaleFactor);
          assert.deepEqual(edges, expected);
          const mon = [x,y,x+w,y+h], outer = [x+48,y,x+w,y+h];
          const work = outer.map((v,i) => v + (i < 2 ? edges[i] : -edges[i]));
          const space = L.spaces(d, [...mon,...work,...outer], position, top);
          assert.equal(space.outer.x, x + Math.round(48/scaleFactor));
          assert.equal(space.dock.y, y+top);
          assert.equal(space.floatDock, autoHideDock);
          assert.equal(space.floatTop, false);
          contained(space.work, b);
          contained(L.windowRect(position, space.dock), b);
          contained(L.filesRect(space.work, 100), space.work);
          contained(L.inside({ x, y:y+100, width:440, height:96 }, space.dock), b);
          contained({ ...space.outer, height:Math.min(560, space.outer.height) }, b);
        }
      }
    }
  }
});

test('hotplug, rotation, scale and resume survive a later work-area notification', () => {
  const primary = { id: 45 }, portrait = { id: 77 };
  assert.equal(L.target(77, [primary, portrait], primary), portrait);
  assert.equal(L.target(77, [primary], primary), primary);
  assert.equal(L.target(0, [portrait, primary], primary), primary);
  assert.equal(L.refreshNeeded(false, ['workArea']), false);
  for (const change of [undefined, ['rotation'], ['scaleFactor'], ['bounds','workArea']]) {
    assert.ok(L.refreshNeeded(L.refreshNeeded(false, change), ['workArea']));
  }
});

test('rejected reservation leaves the actual work area intact and exposes the edge on hover', () => {
  const bounds = { x:0, y:0, width:1920, height:1080 };
  const workArea = { ...bounds, x:48, width:1872 };
  const work = [48,0,1920,1080];
  const s = L.spaces({ bounds, workArea, scaleFactor:1 }, [0,0,1920,1080,...work,...work], 'left', 32);
  assert.deepEqual(s.work, workArea);
  assert.ok(s.floatTop && s.floatDock);
  assert.ok(L.nearEdge({ x:48,y:100 },s.dock,'left',2));
  assert.ok(!L.nearEdge({ x:47,y:100 },s.dock,'left',2));
});

test('native frame and approved edge math without invoking the helper', { skip: process.platform !== 'win32' }, () => {
  const helper = path.join(__dirname,'../src/platform/helper.ps1').replaceAll("'", "''");
  const commands = [
    "$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'",
    "$src=Get-Content -Raw -Encoding UTF8 '" + helper + "'",
    'Add-Type -AssemblyName System.Drawing',
    "$code=[regex]::Match($src, \"(?s)-TypeDefinition @'\\r?\\n(.*?)\\r?\\n'@\").Groups[1].Value",
    'Add-Type -ReferencedAssemblies System.Drawing, System.Core -TypeDefinition $code',
    '[SurfNative.Win]::RetryAutoHide(0,1)',
    '[SurfNative.Win]::RetryAutoHide(0,2)',
    '[SurfNative.Win]::RetryAutoHide(1,0)',
    '[SurfNative.Win]::SameDisplay((0,0,1920,1080),$null,(48,0,1920,1080))',
    '[SurfNative.Win]::SameDisplay((0,0,2560,1440),(0,0,1920,1080),(48,0,1920,1080))',
    '[SurfNative.Win]::FramedMax($true,0x17CF0000)',
    '[SurfNative.Win]::FramedMax($true,0x170B0000)',
    '[SurfNative.Win]::FramedMax($false,0x17CF0000)',
    '0..3 | ForEach-Object { [SurfNative.Win]::Edge([int[]](-720,-100,0,1260),$_,48) -join "," }',
    '[SurfNative.Win]::Fit((-8,24,1928,1120),(0,32,1920,1112),$true,$true,(0,0,1920,1080),(48,32,1920,1080)) -join ","',
    '[SurfNative.Win]::Fit((-712,0,-12,1100),(-700,10,-26,1080),$true,$true,(-768,-100,0,1260),(-720,-36,0,1260)) -join ","'
  ];
  const out = execFileSync('powershell.exe', ['-NoProfile','-EncodedCommand',Buffer.from(commands.join('\n'),'utf16le').toString('base64')], { encoding:'utf8', windowsHide:true });
  assert.deepEqual(out.trim().split(/\r?\n/), ['True','False','False','True','False','True','False','False','-720,-100,-672,1260','-720,-100,0,-52','-48,-100,0,1260','-720,1212,0,1260','40,24,1928,1088','-732,-46,14,1280']);
});
