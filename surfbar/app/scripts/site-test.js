// Screenshots the website (served at http://localhost:<port>/surfbar/) on desktop and phone, and fails on page errors.
const { chromium, devices } = require('playwright');
const path = require('path');
const OUT = path.resolve(process.argv[2] || 'site-shots');
const URL = process.argv[3] || 'http://localhost:8765/surfbar/';
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const watch = (p) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/api\.github\.com|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); }); };
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  watch(p);
  await p.goto(URL);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(OUT, 's1-hero.png') });
  await p.locator('#demo').scrollIntoViewIfNeeded();
  await p.waitForTimeout(3500);
  await p.screenshot({ path: path.join(OUT, 's2-demo.png') });
  await p.click('.try[data-panel="calendar"]');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(OUT, 's3-demo-cal.png') });
  await p.evaluate(() => document.querySelectorAll('.rv').forEach((e) => e.classList.add('in')));
  await p.locator('#widgets').scrollIntoViewIfNeeded(); await p.waitForTimeout(2200);
  await p.screenshot({ path: path.join(OUT, 's4-widgets.png') });
  await p.locator('#descargar').scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(OUT, 's5-download.png') });
  const phone = await b.newPage({ ...devices['iPhone 13'] });
  watch(phone);
  await phone.goto(URL); await phone.waitForTimeout(1500);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await phone.screenshot({ path: path.join(OUT, 's6-phone.png') });
  await b.close();
  if (overflow) errs.push('horizontal overflow on phone');
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  console.log('SITE OK');
})().catch((e) => { console.error(e); process.exit(1); });
