const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const U = require('../src/update.js');
const C = require('../src/renderer/core.js');

test('picks the highest surfbar release that has an installer', () => {
  const asset = (v) => [{ name: `SurfBar-Setup-${v}.exe`, browser_download_url: `https://x/${v}.exe`, size: 10 }];
  const r = U.pickRelease([
    { tag_name: 'surfbar-v1.1.0', html_url: 'u110', assets: asset('1.1.0') },
    { tag_name: 'surfbar-v1.10.0', html_url: 'u1100', assets: asset('1.10.0') },
    { tag_name: 'surfbar-v2.0.0', draft: true, assets: asset('2.0.0') },
    { tag_name: 'surfbar-v1.12.0', html_url: 'noexe', assets: [] },
    { tag_name: 'otra-v9.0.0', assets: asset('9.0.0') },
  ]);
  assert.equal(r.version, '1.10.0');
  assert.equal(r.asset.url, 'https://x/1.10.0.exe');
  assert.equal(U.pickRelease([]), null);
  assert.ok(U.cmpVer('1.1.1', '1.1.0') > 0 && U.cmpVer('1.10.0', '1.9.9') > 0 && U.cmpVer('1.0.0', '1.0.0') === 0);
  assert.equal(C.interpret('actualizar', { settings: { widgets: [] } }).actions[0].panel, 'update');
});

test('downloads through a redirect, reports progress and checks the size', async () => {
  const body = Buffer.alloc(300000, 7);
  const srv = http.createServer((req, res) => {
    if (req.url === '/redir') { res.writeHead(302, { Location: '/file' }); res.end(); return; }
    if (req.url === '/short') { res.writeHead(200, { 'Content-Length': 100 }); res.end(Buffer.alloc(100)); return; }
    res.writeHead(200, { 'Content-Length': body.length });
    // send in chunks so progress fires
    let i = 0; const step = () => { if (i >= body.length) return res.end(); res.write(body.subarray(i, i + 50000)); i += 50000; setTimeout(step, 200); }; step();
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-upd-'));
  try {
    const seen = [];
    const out = await U.download(fetch, `${base}/redir`, path.join(dir, 'a.exe'), body.length, (p) => seen.push(p));
    assert.equal(fs.statSync(out).size, body.length);
    assert.equal(seen.at(-1), 1);
    assert.ok(seen.length >= 2, 'progress reported');
    await assert.rejects(U.download(fetch, `${base}/short`, path.join(dir, 'b.exe'), 5000), /incompleta/);
    assert.equal(fs.existsSync(path.join(dir, 'b.exe')), false);
    assert.equal(fs.existsSync(path.join(dir, 'b.exe.part')), false);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('quick update: plan, staged download with SHA-256 check, swap script', async () => {
  const crypto = require('node:crypto');
  const asar = Buffer.from('ASAR-v1.2.0-' + 'x'.repeat(5000));
  const ps1 = Buffer.from('# helper v1.2.0');
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const srv = http.createServer((req, res) => {
    const b = req.url === '/app' ? asar : req.url === '/ps1' ? ps1 : req.url === '/bad' ? Buffer.concat([Buffer.from('EVIL'), asar.subarray(4)]) : null;
    if (!b) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Length': b.length }); res.end(b);
  });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const release = { version: '1.2.0', assets: { 'surfbar-update.json': { url: 'm' }, 'SurfBar-app-1.2.0.asar': { url: `${base}/app` }, 'SurfBar-helper-1.2.0.ps1': { url: `${base}/ps1` } } };
  const manifest = { app: 'SurfBar', version: '1.2.0', electron: '33.4.11', files: [
    { asset: 'SurfBar-app-1.2.0.asar', path: 'app.asar', size: asar.length, sha256: sha(asar) },
    { asset: 'SurfBar-helper-1.2.0.ps1', path: 'app.asar.unpacked/src/platform/helper.ps1', size: ps1.length, sha256: sha(ps1) },
  ] };
  // only for the same Electron, the same version, and the two known files
  assert.equal(U.planPatch(manifest, release, '34.0.0'), null);
  assert.equal(U.planPatch({ ...manifest, version: '1.1.9' }, release, '33.4.11'), null);
  assert.equal(U.planPatch({ ...manifest, files: [{ ...manifest.files[0], path: '../../evil.exe' }] }, release, '33.4.11'), null);
  const plan = U.planPatch(manifest, release, '33.4.11');
  assert.equal(plan.size, asar.length + ps1.length);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-res-'));
  try {
    fs.mkdirSync(path.join(dir, 'app.asar.unpacked', 'src', 'platform'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'app.asar'), 'OLD');
    const seen = [];
    const moves = await U.stagePatch(fetch, plan, dir, (p) => seen.push(p));
    assert.equal(moves.length, 2);
    assert.equal(fs.readFileSync(path.join(dir, 'app.asar'), 'utf8'), 'OLD', 'running app untouched until restart');
    assert.equal(fs.readFileSync(moves[0][0]).equals(asar), true);
    assert.ok(seen.at(-1) > 0.99);
    // tampered file is rejected and nothing is left behind
    const bad = { ...plan, files: [{ ...plan.files[0], url: `${base}/bad` }] };
    for (const [st] of moves) fs.rmSync(st);
    await assert.rejects(U.stagePatch(fetch, bad, dir), /SHA-256/);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['app.asar', 'app.asar.unpacked']);
    // swap script: waits for SurfBar, moves each pair, restarts; quotes are escaped
    const sc = U.swapScript(4242, [["C:\\Users\\O'Neil\\a.download", 'C:\\a']], 'C:\\SurfBar.exe');
    assert.match(sc, /Wait-Process -Id 4242/);
    assert.match(sc, /\$moves\.Add\(@\('C:\\Users\\O''Neil\\a\.download', 'C:\\a'\)\)/);
    assert.match(sc, /Start-Process -FilePath 'C:\\SurfBar\.exe' -ArgumentList '--updated'/);
    assert.match(sc, /Win32_Process -MethodName Create/, 'relaunched through WMI: no console, no terminal parent');
    // handshake marker first, nothing moved while SurfBar is still open, task removed at the end
    const sc2 = U.swapScript(7, [['C:\\a.download', 'C:\\a']], 'C:\\S.exe', { marker: 'C:\\t\\swap.started', task: 'SurfBarUpdate' });
    const lines = sc2.split('\n');
    assert.match(lines[1], /^Set-Content -LiteralPath 'C:\\t\\swap\.started'/);
    assert.ok(sc2.indexOf('if (-not $alive)') < sc2.indexOf('Move-Item'));
    assert.match(lines.at(-1), /schtasks\.exe \/Delete \/TN 'SurfBarUpdate' \/F/);
    // launcher: Task Scheduler first, detached PowerShell only when that fails
    const calls = [];
    const fakeSpawn = (cmd, args) => { calls.push(['spawn', cmd, args]); return { unref() {} }; };
    let tr = '';
    const ok = (cmd, args) => { calls.push([cmd, args[0]]); if (args[0] === '/Create') tr = args[args.indexOf('/TR') + 1]; return { status: 0 }; };
    assert.equal(U.launchSwap({ spawnSync: ok, spawn: fakeSpawn, scriptPath: 'C:\\t\\swap.ps1', task: 'T' }), 'task');
    assert.deepEqual(calls.map((c) => c[1]), ['/Create', '/Run']);
    assert.match(tr, /^conhost\.exe --headless powershell\.exe /, 'no Windows Terminal tab that could be closed');
    assert.ok(tr.length < 262, 'schtasks /TR limit');
    calls.length = 0;
    const deny = (cmd, args) => { calls.push([cmd, args[0]]); return { status: 1 }; };
    assert.equal(U.launchSwap({ spawnSync: deny, spawn: fakeSpawn, scriptPath: 'C:\\t\\swap.ps1', task: 'T' }), 'spawn');
    assert.equal(calls.at(-1)[0], 'spawn');
    assert.ok(calls.at(-1)[2].includes('C:\\t\\swap.ps1'));
    // leftovers of an unfinished update are cleaned at startup
    fs.writeFileSync(path.join(dir, 'app.asar.download'), 'x');
    assert.deepEqual(U.cleanupStaged(dir), ['app.asar.download']);
    assert.equal(fs.existsSync(path.join(dir, 'app.asar.download')), false);
    assert.equal(await U.waitForFile(path.join(dir, 'app.asar'), 50), true);
    assert.equal(await U.waitForFile(path.join(dir, 'nope'), 50, 10), false);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("what's new: every version since the one you had, newest first", () => {
  const { changesSince } = require('../src/update');
  const md = '# SurfBar\r\n\r\n## 1.8.0\r\nCuenta.\r\n- a\r\n\r\n## 1.7.0\r\n### Liquid\r\n- b\r\n\r\n## 1.6.1\r\n- c\r\n\r\n## 1.6.0\r\n- d\r\n';
  assert.equal(changesSince(md, '1.8.0', ''), 'Cuenta.\n- a', 'unknown previous version: only this one');
  assert.equal(changesSince(md, '1.8.0', '1.6.1'), '### Versión 1.8.0\nCuenta.\n- a\n### Versión 1.7.0\n- b');
  assert.equal(changesSince(md, '1.8.0', '1.7.0'), 'Cuenta.\n- a');
  assert.equal(changesSince(md, '1.9.0', ''), '');
});
