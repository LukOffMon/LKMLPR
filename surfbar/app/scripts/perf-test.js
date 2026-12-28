'use strict';
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function measure(browser, file, query, tucked) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, r => r.abort());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await page.goto(pathToFileURL(path.resolve(__dirname, '../src/renderer', file)).href + '?' + query);
  if (file === 'index.html') {
    await page.waitForFunction(() => window.__surfReady);
    await page.evaluate(hide => SurfUI.setSettings({ autoHideDock: hide, glass: true, widgets: ['apps','clock','media','ping','downloads','uptime','claude'] }), tucked);
    if (tucked) {
      await page.evaluate(() => window.__mouseAt(null));
      await page.waitForSelector('#dock.tucked', { state: 'attached' });
    }
  }
  await page.waitForTimeout(2200);
  // Performance.Frames counts document frames, not compositor draws. Avoid a measuring rAF loop.
  let frames = 0;
  cdp.on('Tracing.dataCollected', ({ value }) => { for (const ev of value) if (ev.name === 'DrawFrame') frames++; });
  await cdp.send('Tracing.start', { categories: 'disabled-by-default-devtools.timeline.frame', transferMode: 'ReportEvents' });
  const start = await metrics();
  await page.waitForTimeout(10000);
  const end = await metrics();
  const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end'); await done;
  const ms = key => +((end[key] - start[key]) * 1000).toFixed(2);
  await page.close();
  return { page: file + '?' + query, tucked, elapsedMs: ms('Timestamp'), scriptMs: ms('ScriptDuration'), layoutMs: ms('LayoutDuration'), styleMs: ms('RecalcStyleDuration'), frames, errors };
}
(async () => {
  const browser = await chromium.launch();
  try {
    const results = [];
    for (const args of [['index.html','reset',false], ['index.html','reset',true], ['wallpaper.html','style=photo&viz=1'], ['wallpaper.html','style=aurora']])
      results.push(await measure(browser, ...args));
    console.log(JSON.stringify(results, null, 2));
    if (results.some(r => r.errors.length)) process.exitCode = 1;
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
