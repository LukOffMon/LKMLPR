// In-app updates: find the newest SurfBar release, download its installer, verify it, run it silently.
'use strict';
const fs = require('fs');
const path = require('path');

function cmpVer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0), pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

// From the GitHub releases list, pick the highest surfbar-v* version that has a Setup .exe.
function pickRelease(list) {
  let best = null;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || r.draft || !/^surfbar-v\d+\.\d+\.\d+$/.test(r.tag_name || '')) continue;
    const asset = (r.assets || []).find((a) => /^SurfBar-Setup-[\d.]+\.exe$/.test(a.name));
    if (!asset) continue;
    const version = r.tag_name.replace('surfbar-v', '');
    if (!best || cmpVer(version, best.version) > 0) {
      best = { version, url: r.html_url, notes: String(r.body || '').slice(0, 2000), asset: { name: asset.name, url: asset.browser_download_url, size: asset.size } };
    }
  }
  return best;
}

// Streams `url` to `dest` (via a .part file), reporting progress 0..1; checks the final size.
async function download(fetchImpl, url, dest, expectedSize, onProgress) {
  const res = await fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': 'SurfBar-Updater' } });
  if (!res.ok || !res.body) throw new Error(`descarga fallida (HTTP ${res.status})`);
  const total = expectedSize || Number(res.headers.get('content-length')) || 0;
  const part = dest + '.part';
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const out = fs.createWriteStream(part);
  let got = 0, lastReport = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      const now = Date.now();
      if (onProgress && total && now - lastReport > 150) { lastReport = now; onProgress(Math.min(1, got / total)); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (expectedSize && got !== expectedSize) { fs.rmSync(part, { force: true }); throw new Error(`descarga incompleta (${got} de ${expectedSize} bytes)`); }
  fs.renameSync(part, dest);
  if (onProgress) onProgress(1);
  return dest;
}

module.exports = { cmpVer, pickRelease, download };
