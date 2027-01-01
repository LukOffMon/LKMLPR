// UI walkthrough of the renderer in demo mode (no Electron needed).
// Usage: node scripts/ui-test.js <outDir>   -> screenshots + exits 1 on any page error.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const OUT = path.resolve(process.argv[2] || 'ui-shots');
fs.mkdirSync(OUT, { recursive: true });
const page = path.resolve(__dirname, '../src/renderer/index.html');

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 760 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  const shot = (name, clip) => p.screenshot({ path: path.join(OUT, name + '.png'), clip });
  await p.goto('file://' + page + '?reset');
  await p.addStyleTag({ content: 'html{background:radial-gradient(120% 90% at 30% 20%,#2a5bff 0%,#0b1a6b 45%,#050816 100%)!important}' });
  await p.waitForFunction(() => window.__surfReady);
  await p.waitForTimeout(1200);
  await shot('01-dock');

  const apps = await p.locator('.seg.apps').boundingBox();
  await p.mouse.move(apps.x + apps.width * 0.45, apps.y + apps.height / 2);
  await p.waitForTimeout(300);
  await shot('02-mag', { x: 300, y: 560, width: 1000, height: 200 });
  await p.mouse.move(10, 10);

  // 3.2: with clicks going through, the main process says where the pointer is (window.__mouseAt here)
  const at = (x, y) => p.evaluate(([x1, y1]) => { window.__mouseAt({ x: x1, y: y1 }); return window.__ignoring; }, [x, y]);
  if ((await at(apps.x + apps.width / 2, apps.y + apps.height / 2)) !== false) errs.push('the dock does not take clicks when the pointer reaches it');
  await p.mouse.move(12, 12); await p.waitForTimeout(100);
  if ((await p.evaluate(() => window.__ignoring)) !== true) errs.push('the empty area keeps the clicks of the app below');
  await p.evaluate(() => SurfUI.setSettings({ autoHideDock: true })); await p.waitForTimeout(200); await at(20, 20); await p.waitForTimeout(1200);
  if (!(await p.evaluate(() => document.querySelector('#dock').classList.contains('tucked')))) errs.push('the dock does not hide by itself');
  if ((await at(800, 759)) !== false || (await p.evaluate(() => document.querySelector('#dock').classList.contains('tucked')))) errs.push('the edge does not bring the dock back');
  await p.evaluate(() => SurfUI.setSettings({ autoHideDock: false })); await p.waitForTimeout(400);

  await p.click('.seg.search');
  await p.waitForTimeout(500);
  await shot('03-empty');
  const queries = [['make it pink', '04-pink'], ['corner radius 100', '05-radius'], ['vsc', '06-app'], ['holiday', '07-files'], ['12*8.5', '08-math'],
    ['100 usd to eur', '09-currency'], ['time in tokyo', '10-time'], ['weather', '11-widget'], ['evento mañana 5pm dentista', '12-event']];
  for (const [q, name] of queries) {
    await p.fill('.search input', q);
    await p.waitForTimeout(450);
    await shot(name);
    if (name === '04-pink' || name === '05-radius') { await p.keyboard.press('Enter'); await p.waitForTimeout(600); await shot(name + '-applied'); }
  }
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  for (const [sel, name] of [['.tg.more', '13-toggles'], ['.seg.clock', '14-calendar'], ['.seg.system', '15-system'], ['.seg.screentime', '16-screen'], ['.seg.weather', '17-weather'], ['.seg.media .info', '18-media']]) {
    await p.click(sel); await p.waitForTimeout(700);
    await shot(name);
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  }
  await p.evaluate(() => SurfUI.openPanel('settings', null, { tab: 'appearance' })); await p.waitForTimeout(600);
  await shot('19-settings');
  for (const t of ['Widgets', 'Apps del dock', 'Sistema', 'Acerca de']) { await p.click(`.tabs button:has-text("${t}")`); await p.waitForTimeout(400); await shot('20-' + t.replace(/\s/g, '')); }
  await p.evaluate(() => SurfUI.closePanel());
  await p.evaluate(() => SurfUI.setSettings({ theme: 'light', position: 'top', dockSize: 60, widgets: ['search', 'start', 'apps', 'pomodoro', 'network', 'battery', 'date', 'worldclock', 'disk', 'notes', 'calendar', 'clock'] }));
  await p.waitForTimeout(900);
  await shot('21-light-top');
  // v1.1: Start menu, new panels, every widget on the dock
  await p.evaluate(() => SurfUI.setSettings({ theme: 'dark', position: 'bottom', dockSize: 80, widgets: ['search', 'start', 'apps', 'clock', 'weather', 'media'] }));
  await p.waitForTimeout(700);
  for (const [name, file] of [['start', '22-start'], ['help', '23-help'], ['clipboard', '24-clipboard'], ['todo', '25-todo'], ['power', '26-power'], ['replace', '27-replace'], ['update', '27b-update']]) {
    await p.evaluate((n) => SurfUI.openPanel(n, null, { force: true }), name); await p.waitForTimeout(800);
    await shot(file);
    await p.evaluate(() => SurfUI.closePanel()); await p.waitForTimeout(250);
  }
  await p.evaluate(() => SurfUI.openPanel('start', null, { force: true })); await p.waitForTimeout(500);
  await p.click('.startp .all'); await p.waitForTimeout(500);
  await shot('28-start-all');
  await p.evaluate(() => SurfUI.closePanel());
  const all = await p.evaluate(() => Object.keys(SurfCore.WIDGETS));
  const half = Math.ceil(all.length / 2);
  for (const [i, part] of [[0, all.slice(0, half)], [1, all.slice(half)]]) {
    await p.evaluate((w) => SurfUI.setSettings({ widgets: w, dockSize: 60 }), part); await p.waitForTimeout(1200);
    const n = await p.evaluate(() => document.querySelectorAll('#dock > .seg:not(.inuse)').length);
    if (n !== part.length) errs.push(`dock shows ${n} of ${part.length} widgets`);
    await shot('29-widgets-' + i);
  }
  for (const q of ['días hasta navidad', 'contraseña 20', 'propina 15% de 480', 'mi ip', 'youtube lofi', 'pantalla', 'apagar', 'tarea pagar la luz']) {
    await p.evaluate((x) => SurfUI.openPanel('search', null, { force: true, query: x }), q); await p.waitForTimeout(450);
    const first = await p.evaluate(() => (document.querySelector('.results .res') || {}).innerText || '');
    if (!first.trim()) errs.push('no result for: ' + q);
  }
  await shot('30-search-ip');
  // v1.3
  await p.evaluate(() => SurfUI.setSettings({ widgets: ['search', 'toggles', 'volume', 'start', 'apps', 'clock', 'weather', 'media'], dockSize: 80 }));
  await p.waitForTimeout(800);
  for (const [name, file, opts] of [['start', '31-start13', {}], ['toggles', '32-toggles13', {}], ['settings', '33-data', { tab: 'data' }], ['whatsnew', '34-whatsnew', {}], ['clipboard', '35-snippets', {}]]) {
    await p.evaluate(([n, o]) => SurfUI.openPanel(n, null, { force: true, ...o }), [name, opts]); await p.waitForTimeout(900);
    await shot(file);
    await p.evaluate(() => SurfUI.closePanel()); await p.waitForTimeout(250);
  }
  for (const q of ['30% de descuento en 500', 'spotfy', 'brillo 60', 'tarea mañana pagar la luz']) {
    await p.evaluate((x) => SurfUI.openPanel('search', null, { force: true, query: x }), q); await p.waitForTimeout(450);
    const first = await p.evaluate(() => (document.querySelector('.results .res') || {}).innerText || '');
    if (!first.trim()) errs.push('no result for: ' + q);
  }
  await p.evaluate(() => SurfUI.closePanel());
  await p.evaluate(() => SurfUI.setSettings({ dockStyle: 'docked', compact: true, theme: 'auto' })); await p.waitForTimeout(900);
  await shot('36-docked-compact');
  await p.evaluate(() => SurfUI.setSettings({ dockStyle: 'floating', compact: false, autoHideDock: true })); await p.waitForTimeout(300);
  await p.mouse.move(800, 200); await p.waitForTimeout(1700);
  const tucked = await p.evaluate(() => document.getElementById('dock').classList.contains('tucked'));
  if (!tucked) errs.push('auto-hide did not tuck the dock');
  await p.mouse.move(800, 758); await p.waitForTimeout(500);
  const shown = await p.evaluate(() => !document.getElementById('dock').classList.contains('tucked'));
  if (!shown) errs.push('auto-hide did not reveal the dock at the edge');
  await shot('37-autohide-revealed');
  // v1.4
  await p.evaluate(() => SurfUI.setSettings({ autoHideDock: false, theme: 'dark', glass: true })); await p.waitForTimeout(800);
  await shot('38-glass');
  for (const [name, file, opts] of [['desktop', '39-desktop', {}], ['optimize', '40-opt-clean', { tab: 'clean' }], ['optimize', '40b-opt-resumen', { tab: 'summary' }], ['optimize', '40c-opt-surfbar', { tab: 'surf' }], ['optimize', '40d-opt-discos', { tab: 'disks' }], ['optimize', '41-opt-startup', { tab: 'startup' }], ['optimize', '42-opt-procs', { tab: 'procs' }], ['optimize', '43-opt-power', { tab: 'power' }], ['usb', '44-usb', {}]]) {
    await p.evaluate(([n, o]) => SurfUI.openPanel(n, null, { force: true, ...o }), [name, opts]); await p.waitForTimeout(1100);
    if (opts.tab === 'summary') { await p.click('.optp .an'); await p.waitForSelector('.optp .ap'); }
    await shot(file);
    await p.evaluate(() => SurfUI.closePanel()); await p.waitForTimeout(250);
  }
  // 3.0: choosing a system from Ajustes, and the windows panel
  await p.evaluate(() => SurfUI.openPanel('settings', null, { force: true, tab: 'os' })); await p.waitForTimeout(900); await shot('46-sistema');
  await p.evaluate(() => SurfUI.openPanel('settings', null, { force: true, tab: 'look' })); await p.waitForTimeout(600);
  await p.click('.osl[data-l=violeta]'); await p.waitForTimeout(400);
  if ((await p.evaluate(() => SurfUI.settings.accent)) !== '#a78bfa') errs.push('look not applied');
  await p.evaluate(() => SurfUI.openPanel('tiles', null, { force: true })); await p.waitForTimeout(600); await shot('47-ventanas'); await p.evaluate(() => SurfUI.closePanel());
  for (const q of ['ordenar escritorio', 'limpiar', 'fondo aurora', 'alto rendimiento']) {
    await p.evaluate((x) => SurfUI.openPanel('search', null, { force: true, query: x }), q); await p.waitForTimeout(400);
    const first = await p.evaluate(() => (document.querySelector('.results .res') || {}).innerText || '');
    if (!first.trim()) errs.push('no result for: ' + q);
  }
  // wallpaper styles rendered on their own page
  const wp = await b.newPage({ viewport: { width: 1280, height: 720 } });
  wp.on('pageerror', (e) => errs.push('wallpaper: ' + e.message));
  for (const st of ['waves', 'aurora', 'particles', 'gradient', 'mountains', 'snow', 'stars']) {
    await wp.goto('file://' + path.resolve(__dirname, '../src/renderer/wallpaper.html') + `?style=${st}&accent=%233d8bff`); await wp.waitForTimeout(900);
    await wp.screenshot({ path: path.join(OUT, `45-wall-${st}.png`) });
    // a scene that fails to draw leaves a black canvas
    const lit = await wp.evaluate(() => { const c = document.getElementById('c'), t = document.createElement('canvas'); t.width = 32; t.height = 18; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 32, 18); const d = g.getImageData(0, 0, 32, 18).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 24) n++; return n; });
    if (lit < 200) errs.push(`wallpaper ${st} is black (${lit})`);
  }
  // 9.0: a full dock stays on screen while it grows, high contrast keeps its colour, and a panel always finishes opening
  const q = await b.newPage({ viewport: { width: 1280, height: 720 } }); q.on('pageerror', (e) => errs.push('9.0: ' + e.message));
  await q.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html') + '?reset'); await q.waitForFunction(() => window.SurfUI && document.querySelector('#dock .app'));
  await q.evaluate(() => SurfUI.setSettings({ theme: 'dark', highContrast: true, magnification: 1.8, dockSize: 82 })); await q.waitForTimeout(700);
  for (const i of [0, -1]) {
    const box = await q.locator('#dock .app').nth(i).boundingBox(); await q.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 }); await q.waitForTimeout(700);
    const m = await q.evaluate(() => { const r = [...document.querySelectorAll('#dock .app')].map((x) => x.getBoundingClientRect()); return { l: Math.min(...r.map((x) => x.left)), r: Math.max(...r.map((x) => x.right)), big: Math.max(...r.map((x) => x.width)) / Math.min(...r.map((x) => x.width)) }; });
    if (m.l < 0 || m.r > 1280) errs.push('the magnified dock leaves the screen ' + JSON.stringify(m));
    if (m.big < 1.3) errs.push('the dock did not magnify ' + JSON.stringify(m));
  }
  await q.evaluate(() => { SurfUI.openPanel('start', null, { force: true }); SurfUI.openPanel('sound', null, { force: true }); }); await q.waitForTimeout(900);
  const pn = await q.evaluate(() => { const live = [...document.querySelectorAll('.panel:not(.warm)')]; return { n: live.length, o: getComputedStyle(live[0]).opacity, pre: live[0].classList.contains('pre'), dark: getComputedStyle(document.body).getPropertyValue('--panel') }; });
  if (pn.n !== 1 || pn.o !== '1' || pn.pre) errs.push('a panel did not finish opening ' + JSON.stringify(pn));
  if (!(pn.dark.split(',').reduce((x, y) => x + +y, 0) > 60)) errs.push('high contrast is black again: ' + pn.dark);
  await q.close();
  // 3.5: the panel with Descargas and the shelf, the top bar, the full-screen views and every gadget
  await p.evaluate(() => SurfUI.openPanel('stack', null, { force: true })); await p.waitForTimeout(600); await shot('48-descargas');
  if (!(await p.locator('.stackp .fitem').count())) errs.push('the downloads panel is empty'); await p.evaluate(() => SurfUI.closePanel());
  const shell = () => {
    const on = {}, settings = { accent: '#3d8bff', radius: 60, theme: 'dark', opacity: 82, textScale: 130, os: { bar: 'glass', barTitle: true, barMusic: true, barStats: true, barButtons: true, topbar: true, restMusic: true } };
    const wins = [1, 2, 3].map((i) => ({ hwnd: i, title: 'Ventana con un nombre bastante largo ' + i, path: `C:\\a\\App${i}.exe`, w: 1200, h: 800, min: false, active: i === 1, shot: '' }));
    const H = { 'state:get': () => ({ settings, tick: { windows: wins, volume: 62, cpu: 18, mem: 54 }, media: { title: 'Canción', artist: 'Artista', playing: true } }), 'x:apps': () => ['Chrome', 'Word', 'Excel'].map((name) => ({ name, target: name + '.exe' })), 'apps:list': () => [], 'usage:get': () => ({ Chrome: 9 }), 'apps:icon': () => '', 'x:overview': () => wins, 'net:weather': () => null };
    window.__emit = (c, v) => (on[c] || []).forEach((f) => f(v)); window.__settings = settings;
    window.shellApi = { call: async (c, ...a) => (H[c] ? H[c](...a) : true), on: (c, f) => (on[c] = on[c] || []).push(f), error() {} };
  };
  const view = async (file) => { const v = await b.newPage({ viewport: { width: 1000, height: 640 } }); v.on('pageerror', (e) => errs.push(file + ': ' + e.message)); await v.addInitScript(shell); await v.goto('file://' + path.resolve(__dirname, '../src/renderer', file)); await v.waitForTimeout(400); return v; };
  const bar = await view('topbar.html'); for (const m of ['logo', 'app', 'song', 'vol']) { await bar.evaluate((n) => __bar.pop(n), m); await bar.waitForTimeout(400);
    const box = await bar.locator('.menu').boundingBox();
    if (!box || box.x < 0 || box.x + box.width > 1000 || box.y + box.height > 640) errs.push('top menu outside window ' + m + ' ' + JSON.stringify(box));
  } await bar.screenshot({ path: path.join(OUT, '49-barra.png') });
  const stage = await view('stage.html');
  for (const m of ['launcher', 'overview', 'rest', 'boot']) { await stage.evaluate((mode) => __emit('x:stage', { mode, settings: __settings, glass: null }), m); await stage.waitForTimeout(500); await stage.screenshot({ path: path.join(OUT, `50-${m}.png`) }); if (m === 'launcher' && !(await stage.evaluate(() => document.body.innerText.includes('Chrome')))) errs.push('the launcher has no apps'); }
  const gad = await b.newPage({ viewport: { width: 420, height: 420 } }); let type = ''; gad.on('pageerror', (e) => errs.push(`gadget ${type}: ${e.message}`));
  for (type of await p.evaluate(() => Object.keys(SurfCore.GADGETS))) { await gad.goto('file://' + path.resolve(__dirname, '../src/renderer/gadget.html') + `?type=${type}&id=x${type}`); await gad.waitForTimeout(120); }
  await b.close();
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  console.log('UI OK ->', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
