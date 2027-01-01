// 9.1: every option, every phrase and the navigation of Settings, in demo mode (no Electron needed).
// Usage: node scripts/extras-test.js [outDir]  -> exits 1 when something fails; with outDir it also takes a picture of every section.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const X = require('../src/renderer/extras.js');
const OUT = process.argv[2] && path.resolve(process.argv[2]); if (OUT) fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch(), bad = []; let n = 0;
  const p = await b.newPage({ viewport: { width: 1600, height: 780 } });
  p.on('pageerror', (e) => bad.push('pageerror ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') bad.push('console ' + m.text()); });
  const ok = (name, v, x) => { n++; if (!v) bad.push(`${name} ${x === undefined ? '' : JSON.stringify(x)}`); };
  await p.addInitScript(() => { window.__spoken = []; speechSynthesis.speak = (u) => window.__spoken.push(u.text); });
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/index.html') + '?reset'); await p.waitForFunction(() => window.__surfReady); await p.waitForTimeout(700);
  await p.addStyleTag({ content: 'html{background:linear-gradient(120deg,#2a5bff,#0b1a6b 45%,#3a1050)!important}' });
  const set = (s) => p.evaluate((x) => SurfUI.setSettings(x), s), get = (k) => p.evaluate((x) => SurfUI.settings[x], k);
  const css = (sel, prop, pseudo) => p.evaluate(([s, k, q]) => getComputedStyle(document.querySelector(s), q)[k], [sel, prop, pseudo || null]);
  const open = (tab, o = {}) => p.evaluate(([t, x]) => SurfUI.openPanel('settings', null, { force: true, tab: t, ...x }), [tab, o]).then(() => p.waitForTimeout(260));
  const toast = () => p.evaluate(() => { const l = document.querySelectorAll('.toast:not(.mchip):not(.out)'); return l.length ? l[l.length - 1].querySelector('span').textContent : ''; });
  const say = async (q, key = 'Enter') => { await p.evaluate((x) => SurfUI.openPanel('search', null, { force: true, query: x }), q); await p.waitForTimeout(120); if (key) { await p.keyboard.press(key); await p.waitForTimeout(160); } };

  // ---- each option changes when you use its own control, and says so in its section
  for (const o of X.OPTIONS) {
    await open(o.tab, { focus: o.k });
    const at = `.srow[data-id="${o.k}"]`; if (!(await p.locator(at).count())) { ok('row of ' + o.k, false); continue; }
    if (o.r) await p.evaluate(([s, v]) => { const i = document.querySelector(s + ' input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, [at, o.r[1]]);
    else if (o.o) await p.click(`${at} [data-v="${o.o.find(([v]) => v !== o.d)[0]}"]`);
    else await p.click(`${at} .sw2`);
    await p.waitForTimeout(o.r ? 140 : 60);
    const want = o.r ? o.r[1] : o.o ? o.o.find(([v]) => v !== o.d)[0] : !o.d; ok(`option ${o.k}`, (await get(o.k)) === want, await get(o.k));
    await p.waitForSelector(`${at} .rdef`, { timeout: 1500 }).catch(() => ok(`${o.k}: way back to the factory value`, false));
    await p.click(`${at} .rdef`); await p.waitForTimeout(60); ok(`${o.k}: back to the factory value`, (await get(o.k)) === o.d, await get(o.k));
  }
  await p.evaluate(() => SurfUI.closePanel()); await p.waitForTimeout(300);

  // ---- and does what it says
  await set({ dockGap: 30 }); await p.waitForTimeout(80); ok('dock gap', Math.abs(await p.evaluate(() => innerHeight - document.querySelector('#dock').getBoundingClientRect().bottom) - 30) < 1);
  await set({ dockGap: 7, dockPlate: false }); ok('no plate', (await css('#dock > .plate', 'visibility')) === 'hidden');
  await set({ dockPlate: true, dockFont: 'serif' }); ok('font', /Georgia/.test(await css('body', 'fontFamily')));
  await set({ dockFont: 'system', dimIdle: true }); await p.mouse.move(5, 5); await p.waitForTimeout(500); ok('dim', +(await css('#dock', 'opacity')) < 0.5); await p.hover('.seg.clock'); await p.waitForTimeout(400); ok('dim: wakes', +(await css('#dock', 'opacity')) === 1);
  await set({ dimIdle: false, iconSpace: 20 }); ok('icon space', (await css('.seg.apps', 'columnGap')) === '20px');
  await set({ iconSpace: 6, iconShape: 'circle' }); ok('shape', (await css('.app img', 'borderTopLeftRadius')) === '50%');
  await set({ iconShape: 'own', iconGray: true }); await p.mouse.move(5, 5); ok('gray', /grayscale\(1\)/.test(await css('.app:not(.active) img', 'filter')));
  await set({ iconGray: false, runMark: 'dot' }); ok('mark', (await css('.app', 'height', '::before')) === '5px'); await set({ runMark: 'none' }); ok('no mark', (await css('.app', 'display', '::before')) === 'none');
  const reach = async (v) => { await set({ runMark: 'line', magReach: v }); const r = await p.locator('.seg.apps').boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + 20); await p.waitForTimeout(80); await p.mouse.move(r.x + r.width / 2 + 1, r.y + 20); await p.waitForTimeout(450); const l = await p.$$eval('.app', (a) => a.map((x) => +x.style.getPropertyValue('--s')).filter((x) => x > 1.1).length); await p.mouse.move(5, 5); await p.waitForTimeout(450); return l; };
  const near = await reach('near'), far = await reach('far'); ok('reach', far > near, [near, far]);
  await set({ magReach: 'mid', launchBounce: false }); await p.locator('.app').last().click({ modifiers: ['Shift'] }); ok('no bounce', !(await p.locator('.app.bounce').count())); await p.mouse.move(5, 5);
  await set({ autoHideDock: true, tuckDelay: 2000 }); await p.mouse.move(300, 300); await p.waitForTimeout(1100); ok('hide: waits', !(await p.evaluate(() => document.querySelector('#dock').classList.contains('tucked')))); await p.waitForTimeout(1300); ok('hide: hides', await p.evaluate(() => document.querySelector('#dock').classList.contains('tucked'))); await set({ autoHideDock: false, tuckDelay: 650 }); await p.mouse.move(310, 300); await p.waitForTimeout(500);
  for (const [k, re] of [['long', /^[a-záéíóú]+ \d+ de /i], ['num', /^\d\d\/\d\d\/\d{4}$/], ['iso', /^\d{4}-\d\d-\d\d$/], ['short', /^\S{3} \d+ \S{3}$/]]) { await set({ dateStyle: k }); ok('date ' + k, re.test(await p.textContent('.clock .date')), await p.textContent('.clock .date')); }
  await set({ clockWords: true }); ok('clock in words', /^[a-záéíóú ]+$/i.test(await p.textContent('.clock .hm')) && !(await p.textContent('.clock .s')), await p.textContent('.clock .time')); await set({ clockWords: false }); ok('clock back', /^\d+:\d\d$/.test(await p.textContent('.clock .hm')));
  await set({ weekStart: 'sun', weekNumber: true }); await p.evaluate(() => SurfUI.openPanel('calendar', null, { force: true })); await p.waitForTimeout(200); ok('week from Sunday', (await p.textContent('.grid7 .wd')) === 'dom'); ok('week numbers', (await p.locator('.cal .wk').count()) === 6); if (OUT) await p.screenshot({ path: path.join(OUT, 'calendar.png') }); await p.evaluate(() => SurfUI.closePanel()); await set({ weekStart: 'mon', weekNumber: false });
  const vol = () => p.evaluate(() => document.querySelector('.seg.volume .pct').textContent); await p.hover('.seg.clock'); let v0 = await vol(); await p.mouse.wheel(0, -100); await p.waitForTimeout(80); ok('wheel: volume', (await vol()) !== v0); await set({ wheelDock: 'none' }); v0 = await vol(); await p.mouse.wheel(0, -100); await p.waitForTimeout(80); ok('wheel: nothing', (await vol()) === v0); await set({ wheelDock: 'volume' });
  await p.evaluate(() => { window.__m = []; surf.audio.mixerSet = async (pid, x) => window.__m.push([pid, x.volume]); surf.audio.mixer = async () => [{ pid: 10, name: 'x', path: '', volume: 50 }]; window.__c = []; surf.apps.close = async (h) => window.__c.push(h); surf.apps.launch = async () => window.__c.push('launch'); });
  await set({ wheelApp: 'volume' }); await p.hover('.app.run'); await p.mouse.wheel(0, -100); await p.waitForTimeout(500); ok('wheel on an app: its volume', JSON.stringify(await p.evaluate(() => window.__m)) === '[[10,54]]', await p.evaluate(() => window.__m)); await set({ wheelApp: 'windows' });
  await p.click('.app.run', { button: 'middle' }); await set({ middleClick: 'close' }); await p.click('.app.run', { button: 'middle' }); ok('middle click', JSON.stringify(await p.evaluate(() => window.__c)) === '["launch",100]', await p.evaluate(() => window.__c)); await set({ middleClick: 'new' }); await p.mouse.move(5, 5); await p.waitForTimeout(400);
  await set({ dblDock: 'toggles' }); await p.evaluate(() => document.querySelector('#dock').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))); await p.waitForTimeout(150); ok('double click', await p.locator('.panel:not(.out)').count()); await p.evaluate(() => SurfUI.closePanel()); await set({ dblDock: 'none' });
  await set({ strongFocus: true, clearText: true, safeColors: true }); ok('clear text', (await css('body', 'fontWeight')) === '500'); ok('safe colors', (await p.evaluate(() => getComputedStyle(document.body).getPropertyValue('--bad').trim())) === '#ff8c42'); await p.evaluate(() => { document.querySelector('.tg').focus({ focusVisible: true }); }); ok('strong focus', (await css('.tg:focus', 'outlineWidth')) === '3px'); await set({ strongFocus: false, clearText: false, safeColors: false });
  await set({ dayTheme: true, dailyAccent: true }); await set({ accent: '#ff0000' }); ok('a color by hand ends the daily one', !(await get('dailyAccent'))); await set({ theme: 'dark' }); ok('a theme by hand ends the hours', !(await get('dayTheme')));
  await set({ flashNotice: true, speakNotices: true }); await open('notices'); await p.click('.tryn'); await p.waitForTimeout(150); ok('flash', await p.evaluate(() => document.querySelector('#dock').classList.contains('notice'))); ok('spoken', (await p.evaluate(() => window.__spoken.length)) === 1);
  await set({ quietOn: true, quietFrom: '00:00', quietTo: '23:59' }); await p.waitForTimeout(3600); await p.click('.tryn'); await p.waitForTimeout(100); ok('silence', (await p.evaluate(() => window.__spoken.length)) === 1); await set({ quietOn: false, flashNotice: false, speakNotices: false });
  await set({ toastTime: '4' }); await p.waitForTimeout(3400); await p.click('.tryn'); await p.waitForTimeout(4200); ok('longer notices', (await toast()) === 'Así se ve un aviso', await toast()); await set({ toastTime: '1' });

  // ---- phrases: the example of each one is understood by it, and does its thing
  await p.evaluate(() => { surf.powerIn = async (c, m) => { window.__pw = [c, m]; return true; }; window.__data = {}; const d = surf.setData; surf.setData = async (k, v) => { window.__data[k] = v; return d(k, v); }; });
  for (const c of X.CMDS) { await say(c[1], null); const r = await p.evaluate((x) => { const it = SurfX.interpret(SurfCore, x, { settings: SurfUI.settings, work: { on: '', since: 0, log: {} } }); return { id: it.id, shown: document.querySelector('.search .res .t, .search .res .big')?.textContent, want: it.answer ? it.answer.text : it.actions[0].title }; }, c[1]); ok('phrase ' + c[1], r.id === c[1] && (r.shown === r.want || /al azar|2d6|equipos|frase|pin/.test(c[1] + c[2])), r); }
  const clip = (t) => p.evaluate((x) => surf.copy(x), t), copied = () => p.evaluate(() => surf.clipRead());
  for (const [q, inp, out] of [['json', '{"a":1}', '{\n  "a": 1\n}'], ['limpia texto', 'a  b\u200b \n\n\n\nc', 'a b\n\nc'], ['extrae correos', 'x ana@a.mx y ana@a.mx, leo@b.com.', 'ana@a.mx\nleo@b.com'], ['ordena lista', 'b\n10\n2\na', '2\n10\na\nb'], ['quita repetidos', 'b\na\nb', 'b\na']]) { await clip(inp); await say(q); ok('clipboard ' + q, (await copied()) === out, await copied()); }
  await clip('no es json'); await say('json'); ok('json: says it is not', /no es un JSON/.test(await toast()) && (await copied()) === 'no es json', await toast());
  await say('qr hola mundo'); ok('qr', await p.locator('.qrp svg').count()); if (OUT) await p.screenshot({ path: path.join(OUT, 'qr.png') });
  await say('respirar'); await p.waitForTimeout(900); ok('breathe', (await p.textContent('.breathe b')) === 'Inhala'); if (OUT) await p.screenshot({ path: path.join(OUT, 'breathe.png') });
  await say('di hola'); ok('say', (await p.evaluate(() => window.__spoken.at(-1))) === 'hola');
  await say('avísame en 1 s agua'); await p.waitForTimeout(1500); ok('alarm', (await toast()) === 'agua', await toast());
  await say('diario todo bien'); ok('journal', /· todo bien$/.test(await p.evaluate(() => window.__data.notes))); await say('exportar todo'); ok('export', /## Tareas[\s\S]*## Notas[\s\S]*## Agenda/.test(await copied()));
  await say('cronometra logo'); ok('project', (await p.evaluate(() => window.__data.work.on)) === 'logo'); await say('horas', null); ok('hours', /^logo/.test(await p.textContent('.search .big'))); await say('para proyecto'); ok('project ends', (await p.evaluate(() => window.__data.work.on)) === '' && /logo/.test(await toast()));
  await say('apagar en 30 min'); ok('power later', JSON.stringify(await p.evaluate(() => window.__pw)) === '["shutdown",30]'); await say('cancelar apagado'); ok('power cancel', (await p.evaluate(() => window.__pw[0])) === '');
  await say('modo presentación'); ok('presentation', (await get('gadgetsShown')) === false && (await get('presenting'))); await say('terminar presentación'); ok('presentation ends', (await get('gadgetsShown')) === true && !(await get('presenting')));
  await set({ accent: '#12ab34', radius: 33 }); await say('código de tema'); const code = await copied(); await set({ accent: '#ffffff', radius: 90 }); await say(code); ok('theme code', (await get('accent')) === '#12ab34' && (await get('radius')) === 33); await say('deshacer ajuste'); ok('undo', (await get('accent')) === '#ffffff' && (await get('radius')) === 90, [await get('accent'), await get('radius')]);
  await say('tasa = 16*2'); await say('tasa*3', null); ok('names in sums', (await p.textContent('.search .big')) === '96'); await p.keyboard.press('Enter'); await say('ans+1', null); ok('ans', (await p.textContent('.search .big')) === '97');
  await say('ponlo rosa; dock arriba'); ok('chain', (await get('position')) === 'top'); await set({ position: 'bottom' }); await say('alias fiesta = ponlo verde; dock arriba'); await say('fiesta'); ok('alias', (await get('position')) === 'top' && (await get('accent')) !== '#ff3d7f'); await set({ position: 'bottom' }); await say('!!'); ok('repeat', (await get('position')) === 'top'); await set({ position: 'bottom' });
  await say('> vaca', null); ok('only actions', !(await p.locator('.search .res .s:has-text("en la web")').count()));
  await set({ privateMode: true, recent: [] }); await say('ponlo azul'); ok('private: searches are not kept', (await get('recent')).length === 0); await set({ privateMode: false });
  await say('qué tan segura es hola123', 'Enter'); ok('a password is not kept', !(await get('recent')).some((x) => /hola123/.test(x)));

  // ---- navigation
  await p.waitForTimeout(400); await open('home'); ok('no «back» at first', await p.isHidden('.phead .back'));
  await p.click('.tabs button[data-k=appearance]'); await p.waitForTimeout(200); const jumps = await p.$$eval('.jump button', (l) => l.map((x) => x.textContent)); ok('links to its parts', jumps.length === 6, jumps);
  await p.click('.jump button:has-text("Vidrio")'); await p.waitForTimeout(700); ok('goes there', await p.evaluate(() => { const s = [...document.querySelectorAll('.tabpane .sect')].find((x) => x.textContent === 'Vidrio').getBoundingClientRect(), t = document.querySelector('.tabpane').getBoundingClientRect(); return s.top >= t.top - 2 && s.bottom <= t.bottom; }));
  const y = await p.evaluate(() => document.querySelector('.tabpane').scrollTop); await p.click('.tabs button[data-k=data]'); await p.waitForTimeout(150); await p.keyboard.press('Alt+ArrowLeft'); await p.waitForTimeout(250); ok('back to the same place', (await p.getAttribute('.tabs .sel', 'data-k')) === 'appearance' && Math.abs((await p.evaluate(() => document.querySelector('.tabpane').scrollTop)) - y) < 3);
  await p.focus('.tabs .sel'); await p.keyboard.press('ArrowDown'); ok('arrows', (await p.getAttribute('.tabs .sel', 'data-k')) === 'os' && (await p.evaluate(() => document.activeElement.dataset.k)) === 'os');
  await p.keyboard.press('Control+k'); await p.keyboard.type('tipografia'); await p.waitForTimeout(500); ok('search by another word', (await p.textContent('.sres.sel b')) === 'Letra', await p.$$eval('.sres b', (l) => l.map((x) => x.textContent))); if (OUT) await p.screenshot({ path: path.join(OUT, 'search.png') }); await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok('and opens it', (await p.getAttribute('.tabs .sel', 'data-k')) === 'appearance');
  await p.keyboard.press('Control+k'); await p.keyboard.type('reloj'); await p.waitForTimeout(250); await p.keyboard.press('ArrowDown'); ok('arrows in results', (await p.$$eval('.sres', (l) => l.findIndex((x) => x.classList.contains('sel')))) === 1); await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok('Esc clears the search first', (await p.locator('.panel.settings:not(.out)').count()) === 1 && !(await p.inputValue('.ssq')));
  const was = await get('compact'); await open('appearance'); await p.click('[data-k=compact]'); await p.click('.phead .undo'); await p.waitForTimeout(100); ok('undo button', (await get('compact')) === was);
  await p.evaluate(() => SurfUI.closePanel()); await p.waitForTimeout(300); await p.evaluate(() => SurfUI.openPanel('settings')); await p.waitForTimeout(150); ok('opens where you were', (await p.getAttribute('.tabs .sel', 'data-k')) === 'appearance');
  await p.evaluate(() => { document.querySelector('.tabpane').scrollTop = 0; }); await p.waitForTimeout(120); await open('appearance'); ok('the first part is marked at the top', (await p.textContent('.jump .sel')) === 'Color y forma', await p.textContent('.jump .sel')); await open('appearance', { focus: 'launchBounce' }); ok('a deep link shows its row', await p.evaluate(() => { const r = document.querySelector('.srow[data-id=launchBounce]').getBoundingClientRect(), t = document.querySelector('.tabpane').getBoundingClientRect(); return r.top >= t.top && r.bottom <= t.bottom; }));
  await open('routines'); await p.selectOption('.rw', 'time'); await p.fill('.ra', '08:30'); await p.click('.rd [data-d="1"]'); await p.fill('.rr', 'modo oscuro'); await p.waitForTimeout(250); ok('says what it will do', /^Hará/.test(await p.textContent('.rs'))); await p.click('.rform .btn'); await p.waitForTimeout(150); const rt = await get('routines'); ok('routine', rt.length === 1 && rt[0].at === '08:30' && rt[0].days[0] === 1, rt); await p.click('.rl .rm'); await p.waitForTimeout(150); ok('routine removed', !(await get('routines')).length);
  await open('privacy'); await p.waitForTimeout(150); ok('sites', (await p.locator('.hosts li').count()) === 2); ok('what it knows', (await p.locator('.known .srow').count()) === 7);
  await open('data'); await p.waitForTimeout(150); await p.click('.now'); await p.waitForTimeout(150); ok('copies', (await p.locator('.cpick option').count()) === 2); await open('system'); await p.click('.snz'); await p.waitForTimeout(150); ok('updates paused', (await get('snoozeUntil')) > Date.now() + 6 * 864e5);

  // ---- each section fits and says the name of all its controls
  await p.evaluate(() => SurfUI.setSettings({ accent: '#a78bfa', radius: 85, aliases: [{ w: 'trabajo', p: 'ponlo azul; modo oscuro' }], routines: [{ when: 'time', at: '08:30', days: [1, 2, 3], run: 'modo claro; volumen 30', on: true, app: '' }] }));
  for (const t of await p.$$eval('.tabs button', (l) => l.map((x) => x.dataset.k))) {
    await open(t); await p.evaluate(() => { document.querySelector('.tabpane').scrollTop = 0; }); await p.waitForTimeout(t === 'os' || t === 'look' ? 700 : 200);
    const r = await p.evaluate(() => { const a = document.querySelector('.tabpane'), name = (x) => x.getAttribute('aria-label') || x.textContent.trim() || x.title || (x.labels && x.labels.length) || x.placeholder; return { wide: a.scrollWidth - a.clientWidth, mute: [...document.querySelectorAll('.settings :is(button, input, select)')].filter((x) => !name(x) && x.offsetParent).map((x) => x.outerHTML.slice(0, 90)), cut: [...a.querySelectorAll('.srow .t, .btn, .segctl button')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent) }; });
    ok(`section ${t}: fits`, r.wide <= 0 && !r.cut.length, r); ok(`section ${t}: names`, !r.mute.length, r.mute);
    if (OUT) { await p.screenshot({ path: path.join(OUT, `set-${t}.png`) }); if (await p.evaluate(() => { const x = document.querySelector('.tabpane'); return x.scrollHeight > x.clientHeight * 1.5; })) { await p.evaluate(() => { const x = document.querySelector('.tabpane'); x.scrollTop = x.scrollHeight; }); await p.waitForTimeout(150); await p.screenshot({ path: path.join(OUT, `set-${t}-2.png`) }); } }
  }
  // one theme, one background and one color source at a time
  await set({ position: 'bottom', textScale: 100 }); await open('look');
  const state = () => p.evaluate(() => ({ theme: (document.querySelector('.osl.sel') || { dataset: {} }).dataset.l, grounds: document.querySelectorAll('.wcard2.sel, .gitem.sel').length, source: [...document.querySelectorAll('[data-k=colorSource] .sel')].map((x) => x.dataset.v).join(), back: !!document.querySelector('.lkback'), pic: SurfUI.settings.wallpaper.pic, accent: SurfUI.settings.accent }));
  const first = await state();
  await p.click('.osl[data-l=violeta]'); await p.waitForTimeout(300); let now = await state();
  ok('theme chosen', now.theme === 'violeta' && now.grounds === 1 && now.source === 'theme' && !now.back, now);
  await p.click('.gitem[data-pic="art:arcos-negro"] .gpick'); await p.waitForTimeout(200); now = await state();
  ok('theme with changes', !now.theme && now.back && now.grounds === 1 && now.accent === '#a78bfa', now);
  await p.click('.swatches [data-c="#ff3b3b"]'); await p.waitForTimeout(200); now = await state(); ok('own color', now.source === 'own' && now.accent === '#ff3b3b', now);
  await p.click('[data-k=colorSource] [data-v=windows]'); await p.waitForTimeout(200); now = await state(); ok('color of Windows', now.source === 'windows' && now.accent === '#0078d4', now);
  await p.click('.wcard2[data-s=photo]'); await p.waitForTimeout(200); await p.click('.lviz'); await p.waitForTimeout(200); now = await state(); ok('a layer keeps the background', now.grounds === 1 && await p.locator('.wcard2[data-s=photo].sel').count() === 1, now); await p.click('.lviz'); await p.waitForTimeout(150);
  await p.click('.lkback'); await p.waitForTimeout(300); now = await state(); ok('back to the theme', now.theme === 'violeta' && now.source === 'theme', now);
  await p.click('.toast:last-child button'); await p.waitForTimeout(300); now = await state(); ok('undo the theme', now.source === 'windows' && now.back, now);
  await p.click('.osundo'); await p.waitForTimeout(300); now = await state(); ok('back to my look', !now.back && now.accent === '#0078d4', [first, now]);

  // A look is a single undo step, including the automatic modes a manual color turns off.
  await set({ position: 'bottom', theme: 'dark', reduceMotion: true, dockPlate: true, highContrast: false, dockMaterial: 'none', dayTheme: true, dailyAccent: true, glass: true, iconStyle: 'normal', dockSize: 90, radius: 90 });
  await open('appearance');
  const snapshot = () => p.evaluate(() => ['accent', 'theme', 'radius', 'dockSize', 'glass', 'opacity', 'dockPlate', 'dockMaterial', 'iconStyle', 'dayTheme', 'dailyAccent'].map((k) => SurfUI.settings[k]));
  const preview = () => p.evaluate(() => {
    const style = (s) => getComputedStyle(document.querySelector('.barSample ' + s));
    return [style('.plate').background, style('.plate').borderRadius, style('.plate').height, style('.mat').display, style('.app').background, style('.app').getPropertyValue('--accent')];
  });
  const initial = await snapshot(), sample = await preview();
  ok('sample is decorative', await p.getAttribute('.barScene', 'aria-hidden') === 'true' && !(await p.locator('.barScene button, .barScene [tabindex]').count()));
  await p.focus('[data-look="0"]');
  await p.keyboard.press('End'); await p.keyboard.press('Enter');
  await p.waitForTimeout(120);
  const changed = await preview();
  ok('keyboard chooses a look', await p.getAttribute('[data-look="2"]', 'aria-pressed') === 'true' && !(await get('dayTheme')) && !(await get('dailyAccent')));
  ok('preview follows plate, corners, height, texture, icons and color', sample.every((v, i) => v !== changed[i]), [sample, changed]);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(120);
  ok('undo restores the full look', JSON.stringify(await snapshot()) === JSON.stringify(initial) && JSON.stringify(await preview()) === JSON.stringify(sample));
  await p.focus('[data-k=iconStyle] [data-v=normal]'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Space');
  ok('keyboard chooses an icon style', await get('iconStyle') === 'glass' && await p.getAttribute('[data-k=iconStyle] [data-v=glass]', 'aria-pressed') === 'true');
  await p.click('.srow:has([data-k=iconStyle]) .rdef');
  ok('reset one option', await get('iconStyle') === 'normal');
  await p.click('.phead .undo'); ok('undo one reset', await get('iconStyle') === 'glass');

  for (const [width, height] of [[1024, 768], [1366, 768], [768, 1360], [1920, 1080], [2560, 1440]]) {
    await p.setViewportSize({ width, height });
    for (const position of ['left', 'right', 'top', 'bottom']) {
      await set({ position, textScale: 130, dockGap: 40, dockSize: 100, theme: position === 'left' ? 'light' : 'dark', highContrast: position === 'top' });
      await p.waitForTimeout(100);
      for (const name of ['calendar', 'start', 'search']) {
        const fits = await p.evaluate(async (n) => {
          SurfUI.openPanel(n, null, { force: true });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const panel = document.querySelector('.panel:not(.out, .warm)'), rect = panel.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && panel.scrollWidth <= panel.clientWidth + 1;
        }, name);
        ok([width, height, position, name].join(' '), fits);
      }
      for (const tab of ['appearance', 'look', 'os']) {
        await open(tab);
        const issues = await p.evaluate(() => {
          const panel = document.querySelector('.settings:not(.out)'), box = panel.getBoundingClientRect(), errors = [];
          if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) errors.push(box.toJSON());
          for (const x of panel.querySelectorAll('.tabs, .tabpane, .jump, .barScene, .srow, .srow .t, .segctl, button')) {
            if (x.scrollWidth > x.clientWidth + 1) errors.push(x.className + ' ' + x.textContent.slice(0, 32));
          }
          const pane = panel.querySelector('.tabpane');
          if (panel.querySelector('.tabs .sel').dataset.k === 'appearance') {
            const glass = [...panel.querySelectorAll('.jump button')].find((x) => x.textContent === 'Vidrio');
            glass.click();
            const heading = document.activeElement.getBoundingClientRect();
            if (document.activeElement.textContent !== 'Vidrio' || heading.top < pane.getBoundingClientRect().top || heading.bottom > pane.getBoundingClientRect().bottom) errors.push('jump at 130%');
          }
          pane.scrollTop = pane.scrollHeight;
          if (pane.clientHeight < 100 || pane.lastElementChild.getBoundingClientRect().bottom > pane.getBoundingClientRect().bottom + 1) errors.push('end unreachable');
          return errors;
        });
        ok([width, height, position, tab].join(' '), !issues.length, issues);
      }
    }
  }
  await b.close();
  console.log(bad.length ? bad.map((x) => 'FAIL ' + x).join('\n') : 'ok', `· ${n} checks`);
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
