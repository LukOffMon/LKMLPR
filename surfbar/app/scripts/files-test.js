// Archivos in a browser page, with the real explorer.js behind it working on a temporary folder (no Electron needed).
// Usage: node scripts/files-test.js <outDir>   -> screenshots + exits 1 on any page error or failed check.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const { createExplorer } = require('../src/explorer');

const OUT = path.resolve(process.argv[2] || 'ui-shots');
fs.mkdirSync(OUT, { recursive: true });
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-files-')), home = path.join(root, 'Casa'), bin = path.join(root, 'bin');
const put = (p, data = 'x') => { const f = path.join(home, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const photo = (a, b) => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="640" height="420" fill="url(#g)"/><circle cx="470" cy="130" r="56" fill="#fff" opacity=".8"/><path d="M0 340 190 180l130 110 90-70 230 160v40H0z" fill="#0b1730" opacity=".55"/></svg>`;
for (const [i, c] of [['#ffb26b', '#e0567a'], ['#4d9dff', '#2b3a8f'], ['#4fcf8b', '#12605a'], ['#a78bfa', '#3a2470']].entries()) put(`Imágenes/Playa ${i + 1}.svg`, photo(...c));
for (const n of ['Proyectos/Web/index.html', 'Proyectos/Web/estilos.css', 'Proyectos/App/main.js', 'Facturas/Enero.pdf', 'Facturas/Febrero.pdf', 'Contrato.pdf', 'Presupuesto 2026.xlsx', 'Presentación.pptx', 'Ideas.md', 'Lista.txt', 'Canción.mp3', 'Viaje.mp4', 'Respaldo.zip', 'Instalador.exe', 'datos.json', '.oculto']) put('Documentos/' + n, `contenido de ${n}\n`.repeat(40));
put('Descargas/Lista.txt', 'otra lista'); fs.mkdirSync(path.join(home, 'Escritorio')); fs.mkdirSync(bin);

(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1240, height: 780 } }), errs = [];
  const check = (ok, what) => { if (!ok) errs.push('FAILED ' + what); };
  p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
  const x = createExplorer({
    userData: path.join(root, 'data'), execFile: require('child_process').execFile, binRoots: [bin],
    trash: async (f) => { fs.renameSync(f, path.join(bin, Date.now() + path.basename(f))); },
    paths: { desktop: path.join(home, 'Escritorio'), downloads: path.join(home, 'Descargas'), documents: path.join(home, 'Documentos'), pictures: path.join(home, 'Imágenes') },
    emit: (ev, v) => p.evaluate(([e, d]) => window.__emit && window.__emit('x:' + e, d), [ev, v]).catch(() => {}),
  });
  let clip = { files: [], cut: false };
  const contrast = process.argv[3] === 'contrast', settings = { accent: contrast ? '#a78bfa' : '#3d8bff', radius: 65, theme: contrast ? 'dark' : process.argv[3] || 'dark', highContrast: contrast, textScale: 100, reduceMotion: false };
  const H = {
    init: () => ({ settings, places: x.places(), state: { ...x.state, views: undefined }, isWin: true }),
    drives: () => [{ path: 'C:\\', label: 'Windows', type: 'Fixed', total: 1e12, free: 312e9 }, { path: 'D:\\', label: 'Fotos', type: 'Fixed', total: 2e12, free: 130e9 }, { path: 'E:\\', label: '', type: 'Removable', total: 64e9, free: 41e9 }],
    stamp: (f) => fs.promises.stat(f).then((s) => s.mtimeMs), recent: () => x.many(x.state.recent), size: x.folderSize, map: x.spaceMap, dups: x.duplicates, text: x.textPreview, view: x.setView, prefs: x.setPrefs, tabs: x.setTabs, undo: x.undoLast, sort: async (d) => x.sortInto(d, await x.sortPlan(d)),
    clip: () => clip, setClip: (files, cut) => { clip = { files, cut }; return true; }, open: (f) => { x.touchRecent(f); return true; }, bin: () => x.bin([]), thumb: () => null, find: () => [], win: () => true, copyText: () => true, props: () => true, canPrint: () => false, eject: () => true,
  };
  await p.exposeFunction('__call', async (ch, a) => { const k = ch.slice(2), f = Object.hasOwn(H, k) ? H[k] : x[k]; if (typeof f !== 'function') throw new Error('no handler: ' + ch); return f(...a); });
  await p.addInitScript(() => { const on = {}; window.__emit = (c, v) => (on[c] || []).forEach((f) => f(v)); window.shellApi = { call: (c, ...a) => window.__call(c, a), on: (c, f) => (on[c] = on[c] || []).push(f), drag() {}, pathOf: () => '', error: (m) => console.error(m) }; });
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  const shot = async (n) => { await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, n + '.png') }); };
  const docs = path.join(home, 'Documentos'), F = (fn, ...a) => p.evaluate(fn, a);
  await p.goto('file://' + path.resolve(__dirname, '../src/renderer/files.html'));
  await p.waitForFunction(() => window.__ready);
  await shot('f01-inicio');
  await F(([d]) => window.__files.go(d), docs); await shot('f02-cuadricula');
  await F(([d]) => window.__files.go(d, { force: true, select: d + '\\Ideas.md' }), docs); await shot('f03-seleccion');
  for (const v of ['list', 'columns', 'gallery']) { await F(([w]) => window.__files.setView({ view: w }), v); await shot('f04-' + v); }
  await F(() => window.__files.setView({ view: 'grid' }));
  await p.locator('.it').first().click({ button: 'right' }); await shot('f05-menu'); await p.keyboard.press('Escape');
  await F(([d]) => window.__files.go(d), path.join(home, 'Imágenes')); await F(() => window.__files.prefs({ dual: true })); await shot('f06-dos-paneles'); await F(() => window.__files.prefs({ dual: false }));
  check(await p.locator('.it').count() > 0, 'a folder shows its files');

  // ---- the same name twice: nothing is touched until you answer
  const lista = path.join(docs, 'Lista.txt'), dl = path.join(home, 'Descargas'), other = path.join(dl, 'Lista.txt'), read = (f) => fs.readFileSync(f, 'utf8');
  const button = (name) => p.locator('.dlg .ft button', { hasText: name }), gone = () => p.waitForFunction(() => !document.querySelector('.dlg'));
  const ask = async (name) => { const done = F(([a, d]) => window.__files.transfer([a], d, false).then((r) => !!r), lista, dl); await p.waitForSelector('.conflict'); check(read(other) === 'otra lista', 'waits before replacing'); if (name === 'Omitir') await shot('f07-conflicto'); await button(name).click(); await done; };
  await F(([d]) => window.__files.go(d), docs);
  await ask('Omitir'); check(fs.readdirSync(dl).length === 1 && read(other) === 'otra lista', 'skip leaves it alone');
  await ask('Conservar ambos'); check(fs.existsSync(path.join(dl, 'Lista (2).txt')), 'keep both');
  await ask('Reemplazar'); check(read(other).startsWith('contenido') && fs.readdirSync(bin).some((n) => n.endsWith('Lista.txt') && read(path.join(bin, n)) === 'otra lista'), 'replace keeps the old one in the bin');

  // ---- details: columns, tree, status bar
  await F(() => window.__files.setView({ view: 'list' })); await F(([d]) => window.__files.go(d, { force: true, select: d + '\\Ideas.md' }), docs);
  const col = p.locator('.th button').first(), w0 = (await col.boundingBox()).width, grip = await p.locator('.th .resize').first().boundingBox();
  await p.mouse.move(grip.x + 4, grip.y + 8); await p.mouse.down(); await p.mouse.move(grip.x - 90, grip.y + 8, { steps: 4 }); await p.mouse.up();
  check((await col.boundingBox()).width < w0 - 60, 'a column can be resized');
  const cells = await p.evaluate(() => { const x = (s) => Math.round(document.querySelectorAll(s)[1].getBoundingClientRect().left); return [x('.th button'), x('.list .it > :not(.pick)')]; }); check(Math.abs(cells[0] - cells[1]) <= 1, 'headers line up with their cells ' + cells);
  await p.waitForSelector('#side .tree .pl.sel'); check((await p.locator('#side .tree .pl.sel').innerText()).trim() === 'Documentos', 'the tree follows the folder');
  check((await p.locator('#status').innerText()).includes('1 elegido'), 'status bar counts');
  await shot('f08-detalles');
  for (const v of ['compact', 'tiles', 'content']) { await F(([w]) => window.__files.setView({ view: w }), v); await shot('f09-' + v); }
  await F(() => window.__files.setView({ view: 'grid' }));

  // ---- delete for good: asks, and starts on Cancelar
  await F(([d]) => window.__files.go(d, { force: true, select: d + '\\datos.json' }), docs); await p.keyboard.press('Shift+Delete'); await p.waitForSelector('.dlg');
  check(await p.evaluate(() => document.activeElement.textContent) === 'Cancelar', 'permanent delete starts on Cancelar'); await shot('f10-eliminar');
  await p.keyboard.press('Enter'); await gone(); check(fs.existsSync(path.join(docs, 'datos.json')), 'cancel deletes nothing');
  await p.keyboard.press('Shift+Delete'); await button('Eliminar para siempre').click(); await gone(); check(!fs.existsSync(path.join(docs, 'datos.json')), 'delete for good');

  // ---- a ZIP opens like a folder
  fs.mkdirSync(path.join(docs, 'Viaje a Japón')); fs.writeFileSync(path.join(docs, 'Viaje a Japón', '日本 🗻.txt'), 'hola'); const z = await x.zip([path.join(docs, 'Viaje a Japón')]);
  await F(([f]) => window.__files.go('zip:' + f + '|'), z.path); await p.locator('.it').first().dblclick(); await p.waitForFunction(() => document.querySelector('.it .nm')?.textContent.includes('日本'));
  await shot('f11-zip'); check(await p.locator('#cmds button', { hasText: 'Extraer todo' }).count() === 1, 'a ZIP offers to extract');

  // ---- Tab while renaming goes to the next one; what Windows adds is one entry away
  const serie = path.join(docs, 'Serie'); fs.mkdirSync(serie); for (const n of ['a.txt', 'b.txt', 'c.txt']) fs.writeFileSync(path.join(serie, n), n);
  await F(([d]) => window.__files.go(d, { force: true, select: d + '\\a.txt' }), serie); await p.keyboard.press('F2'); await p.waitForSelector('.ren'); await p.keyboard.type('uno'); await p.keyboard.press('Tab');
  await p.waitForFunction(() => document.querySelector('.ren')?.value === 'b.txt'); await p.keyboard.type('dos'); await p.keyboard.press('Tab'); await p.waitForFunction(() => document.querySelector('.ren')?.value === 'c.txt'); await p.keyboard.press('Escape');
  check(fs.readdirSync(serie).join() === 'c.txt,dos.txt,uno.txt' && fs.readFileSync(path.join(serie, 'uno.txt'), 'utf8') === 'a.txt', 'Tab renames one after another ' + fs.readdirSync(serie));
  await p.keyboard.press('ContextMenu'); await p.waitForSelector('.menu'); check(await p.locator('.menu button', { hasText: 'Más opciones de Windows' }).count() === 1, 'the Windows menu is offered');
  await p.locator('.menu button', { hasText: 'Organizar' }).click(); await p.waitForFunction(() => /Etiqueta/.test(document.querySelector('.menu').textContent)); await p.keyboard.press('ArrowLeft'); await p.waitForFunction(() => /Cortar/.test(document.querySelector('.menu').textContent)); await p.keyboard.press('Escape');

  // ---- properties, redo, folder chooser
  await F(([d]) => window.__files.go(d, { force: true, select: d + '\\Ideas.md' }), docs); await p.keyboard.press('Alt+Enter'); await p.waitForFunction(() => /bytes\)/.test(document.querySelector('.props')?.textContent)); await shot('f12-propiedades'); await p.keyboard.press('Escape'); await gone();
  await x.rename(path.join(docs, 'Ideas.md'), 'Otra.md'); await x.undoLast(); await p.keyboard.press('Control+y'); await p.waitForFunction(() => /rehecha/.test(document.querySelector('#toast').textContent)); check(fs.existsSync(path.join(docs, 'Otra.md')), 'Ctrl+Y redoes');
  await F(([d]) => window.__files.go(d, { force: true, select: d + '\\Contrato.pdf' }), docs); await p.locator('.it.on').click({ button: 'right' }); await p.locator('.menu button', { hasText: 'Mover o copiar' }).click(); await p.locator('.menu button', { hasText: 'Copiar a…' }).click(); await p.waitForSelector('.picker .pl'); await shot('f13-copiar-a'); await p.keyboard.press('Escape'); await gone();

  // ---- small window, big text
  await p.setViewportSize({ width: 620, height: 420 }); await shot('f14-chica'); check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out at 620 px');
  await p.evaluate(() => window.__emit('settings', { accent: '#e0567a', radius: 65, theme: 'dark', textScale: 130 })); await p.setViewportSize({ width: 1240, height: 780 }); await shot('f15-texto-130');
  check(await p.$$eval('.grid .it', (items) => items.length && items.every((item) => item.scrollHeight <= item.clientHeight + 1)), 'grid labels fit below their icons at 130%'); await p.evaluate(([s]) => window.__emit('settings', s), [settings]);

  // ---- 10,000 files
  const many = path.join(home, 'Miles'); fs.mkdirSync(many); for (let i = 0; i < 10000; i++) fs.writeFileSync(path.join(many, `archivo ${i}.txt`), '');
  await F(([d]) => window.__files.setView({ view: 'list' }), many); const t0 = Date.now(); await F(([d]) => window.__files.go(d), many); await p.waitForFunction(() => document.querySelectorAll('.it').length > 5); const open = Date.now() - t0;
  await F(() => window.__files.setView({ view: 'list' })); await p.waitForTimeout(2500);
  const slow = await p.evaluate(async () => { const b = document.querySelector('.bodyv'); let worst = 0, last = performance.now(); for (let i = 0; i < 60; i++) { b.scrollTop += 5000; await new Promise(requestAnimationFrame); const n = performance.now(); worst = Math.max(worst, n - last); last = n; } return { worst: Math.round(worst), nodes: document.querySelectorAll('.it').length }; });
  console.log(`10,000 files: ${open} ms to open, slowest frame while scrolling ${slow.worst} ms, ${slow.nodes} rows drawn`); await shot('f16-miles');
  check(open < 3000 && slow.nodes < 200, 'a huge folder stays light');
  await b.close(); x.flush();
  if (errs.length) { console.error(errs.join('\n')); process.exitCode = 1; } else console.log('Archivos OK ->', OUT);
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
