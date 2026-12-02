// Renders src/renderer/logo.svg to the PNG/ICO files Electron and the installer need.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../src/renderer/logo.svg'), 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage();
  const out = {};
  for (const n of [16, 24, 32, 48, 64, 128, 256, 512]) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${n}" height="${n}" `)}</body></html>`);
    out[n] = await p.screenshot({ omitBackground: true });
  }
  await b.close();
  const w = (f, buf) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); };
  w(path.join(__dirname, '../src/assets/icon.png'), out[512]);
  w(path.join(__dirname, '../src/assets/tray.png'), out[32]);
  w(path.join(__dirname, '../build/icon.png'), out[512]);
  const tmp = path.join(__dirname, '../build/_ico');
  fs.mkdirSync(tmp, { recursive: true });
  for (const n of [16, 24, 32, 48, 64, 128, 256]) fs.writeFileSync(path.join(tmp, `${n}.png`), out[n]);
  execFileSync('python3', ['-c', `
from PIL import Image
import sys
d=sys.argv[1]
ims=[Image.open(f"{d}/{n}.png").convert("RGBA") for n in (256,128,64,48,32,24,16)]
ims[0].save(sys.argv[2], sizes=[i.size for i in ims], append_images=ims[1:])
`, tmp, path.join(__dirname, '../build/icon.ico')]);
  fs.rmSync(tmp, { recursive: true });
  console.log('icons written');
})();
