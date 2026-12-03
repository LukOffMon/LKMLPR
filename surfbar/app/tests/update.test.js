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
