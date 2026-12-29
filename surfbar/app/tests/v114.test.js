// 1.14: Claude Code usage from local logs, the «Más memoria» widget, desktop themes, SurfBar.exe --run and
// the settings search (Ctrl+K).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/renderer/core.js');
const U = require('../src/claude-usage.js');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const line = (o) => JSON.stringify(o);
const reply = (t, id, usage, model = 'claude-opus-5-5', requestId = 'r-' + id) =>
  line({ type: 'assistant', timestamp: new Date(t).toISOString(), requestId, message: { id, model, usage } });

test('parseLine reads usage and skips everything else', () => {
  const e = U.parseLine(reply(Date.UTC(2026, 11, 21, 10), 'm1', { input_tokens: 10, output_tokens: 200, cache_creation_input_tokens: 1000, cache_read_input_tokens: 5000 }));
  assert.deepEqual({ ...e, key: undefined }, { key: undefined, t: Date.UTC(2026, 11, 21, 10), model: 'claude-opus-5-5', input: 10, output: 200, cacheWrite: 1000, cacheRead: 5000 });
  assert.equal(e.key, 'm1:r-m1');
  assert.equal(U.parseLine(line({ type: 'user', message: { content: 'hola' } })), null);
  assert.equal(U.parseLine('{"usage": broken'), null);
  assert.equal(U.parseLine(''), null);
  assert.equal(U.parseLine(line({ timestamp: 'nope', message: { usage: { input_tokens: 1 } } })), null);
  // negative or odd numbers never count
  const odd = U.parseLine(reply(Date.UTC(2026, 0, 1), 'm2', { input_tokens: -5, output_tokens: 'x', cache_read_input_tokens: Infinity }));
  assert.equal(odd.input + odd.output + odd.cacheRead, 0);
});

test('summarize: today, the last 5 hours, models and the 7-day bars', () => {
  const now = new Date(2026, 11, 21, 15, 0).getTime();
  const h = 3600 * 1000;
  const es = [
    { t: now - 1 * h, model: 'claude-opus-5-5', input: 100, output: 900, cacheWrite: 0, cacheRead: 7000 },
    { t: now - 7 * h, model: 'claude-sonnet-5-5', input: 50, output: 450, cacheWrite: 500, cacheRead: 0 },
    { t: now - 30 * h, model: 'claude-opus-5-5', input: 1000, output: 0, cacheWrite: 0, cacheRead: 0 }, // yesterday
    { t: now - 20 * 24 * h, model: 'claude-opus-5-5', input: 999999, output: 0, cacheWrite: 0, cacheRead: 0 }, // too old
    { t: now + h, model: 'claude-opus-5-5', input: 999999, output: 0, cacheWrite: 0, cacheRead: 0 }, // clock skew
  ];
  const s = U.summarize(es, now);
  assert.equal(s.today, 1000 + 1000);
  assert.equal(s.todayReplies, 2);
  assert.equal(s.todayCacheRead, 7000);
  assert.equal(s.last5h, 1000);
  assert.equal(s.last5hReplies, 1);
  assert.deepEqual(s.models, [{ name: 'Opus 5.5', tokens: 1000 }, { name: 'Sonnet 5.5', tokens: 1000 }].sort((a, b) => b.tokens - a.tokens));
  assert.equal(s.days.length, 7);
  assert.equal(s.days[6], 2000);
  assert.equal(s.days[5], 1000);
  assert.equal(s.days.reduce((a, b) => a + b, 0), 3000);
  assert.equal(s.lastAt, now - h);
});

test('model names and token counts read like people talk', () => {
  assert.equal(U.modelName('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(U.modelName('claude-haiku-5-5-20261001'), 'Haiku 5.5');
  assert.equal(U.modelName('claude-fable-5-2'), 'Fable 5.2');
  assert.equal(U.modelName(''), 'Otro');
  assert.deepEqual([0, 812, 34000, 1843000, 23000000, 2.5e9].map(C.fmtTokens), ['0', '812', '34 k', '1.8 M', '23 M', '2.5 B']);
});

test('the reader works on a real folder, dedupes repeats and reads only what grew', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-claude-'));
  try {
    const dir = path.join(root, 'C--proj'); fs.mkdirSync(dir);
    const f = path.join(dir, 'a.jsonl');
    const now = Date.now();
    const u = { input_tokens: 10, output_tokens: 90, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    // the same reply is written twice (streamed chunks share message id + request id): count it once
    fs.writeFileSync(f, [reply(now - 1000, 'x1', u), reply(now - 1000, 'x1', u), 'not json', ''].join('\n'));
    const r = U.createClaudeUsage(root);
    let s = await r.get(0);
    assert.equal(s.available, true);
    assert.equal(s.today, 100);
    assert.equal(s.todayReplies, 1);
    fs.appendFileSync(f, reply(now - 500, 'x2', u) + '\n');
    s = await r.get(0);
    assert.equal(s.today, 200);
    assert.equal(s.todayReplies, 2);
    // a long log is read in pieces: nothing lost or doubled where they meet, nor in a line written in two halves
    const big = path.join(path.dirname(f), 'big.jsonl'), half = reply(now - 300, 'y9', u);
    fs.writeFileSync(big, Array.from({ length: 8 }, (_, i) => JSON.stringify({ text: 'ñ'.repeat(130001 + i) }) + '\n' + reply(now - 400, 'y' + i, u) + '\n').join('') + half.slice(0, 40));
    assert.equal((await r.get(0)).todayReplies, 10);
    fs.appendFileSync(big, half.slice(40) + '\n');
    assert.equal((await r.get(0)).todayReplies, 11);
    const none = await U.createClaudeUsage(path.join(root, 'missing')).get(0);
    assert.equal(none.available, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('desktop themes fill the screen without overlapping or spilling off it', () => {
  const screens = [{ x: 0, y: 0, width: 1280, height: 680 }, { x: 0, y: 0, width: 1366, height: 728 }, { x: 0, y: 0, width: 1920, height: 1040 }, { x: -2560, y: 0, width: 2560, height: 1400 }];
  for (const area of screens) {
    for (const [k, th] of Object.entries(C.DESK_THEMES)) {
      const L = C.deskLayout(k, area);
      assert.ok(L.length >= Math.min(3, th.items.length), `${k} @${area.width}: only ${L.length}`);
      const rects = L.map((g) => { const s = C.gadgetSize(g.type, g.size); assert.ok(C.GADGETS[g.type], g.type); return { x: g.x, y: g.y, w: s.w, h: s.h }; });
      for (const r of rects) assert.ok(r.x >= area.x && r.y >= area.y && r.x + r.w <= area.x + area.width && r.y + r.h <= area.y + area.height, `${k} off screen`);
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y), `${k} @${area.width}: ${L[i].type} overlaps ${L[j].type}`);
      }
    }
  }
  assert.deepEqual(C.deskLayout('nope', screens[0]), []);
});

test('desktop theme and Claude commands', () => {
  const first = (q) => C.interpret(q, { settings: { widgets: [] } }).actions[0];
  assert.equal(first('tema de escritorio panel').theme, 'dashboard');
  assert.equal(first('escritorio mínimo').theme, 'minimal');
  assert.equal(first('tema enfoque').type, 'deskTheme');
  assert.equal(first('acomoda el escritorio como monitor').theme, 'monitor');
  assert.equal(first('temas de escritorio').opts.tab, 'gadgets');
  assert.equal(first('uso de claude').panel, 'claude');
  assert.equal(first('claude').widget, 'claude');
  assert.equal(C.matchDeskTheme(''), null);
  assert.equal(C.matchDeskTheme('xyz'), null);
  assert.ok(C.WIDGETS.claude && C.WIDGETS.topmem);
});

test('SurfBar.exe --run takes the text to run', () => {
  assert.equal(C.cliRunText(['SurfBar.exe', '--run', 'perfil', 'noche']), 'perfil noche');
  assert.equal(C.cliRunText(['SurfBar.exe', '--run=volumen 30']), 'volumen 30');
  assert.equal(C.cliRunText(['SurfBar.exe', '--run', 'modo', 'oscuro', '--updated']), 'modo oscuro');
  assert.equal(C.cliRunText(['SurfBar.exe']), '');
  assert.equal(C.cliRunText(['SurfBar.exe', '--run']), '');
  assert.equal(C.cliRunText(null), '');
  assert.equal(C.cliRunText(['--run=' + 'a'.repeat(999)]).length, 300);
});

test('wiring: main, preload, renderer, demo', () => {
  const main = src('main.js'), pre = src('preload.js'), app = src('renderer/app.js'), mock = src('renderer/mock.js'), gad = src('gadgets.js');
  assert.match(main, /app\.on\('second-instance', \(_e, args\) => \{ const t = C\.cliRunText\(args\)/);
  assert.match(main, /C\.cliRunText\(argv\)/);
  assert.match(main, /h\('claude:usage'/);
  assert.match(main, /h\('gadgets:theme'/);
  assert.match(pre, /claude: \{ usage: inv\('claude:usage'\) \}, onCliRun: on\('cli:run'\)/);
  assert.match(pre, /theme: inv\('gadgets:theme'\)/);
  assert.match(gad, /replaceAll, setOpts/);
  for (const s of ['claude: W_claude', 'topmem: W_topmem', 'claude: ClaudePanel', "case 'deskTheme'", 'api.onCliRun', "class=\"field ssq\""]) assert.ok(app.includes(s), s);
  assert.match(mock, /claude: \{ async usage\(\)/);
  assert.match(mock, /async theme\(name\)/);
  // the Claude reader never talks to the network
  assert.doesNotMatch(src('claude-usage.js'), /require\('(https?|net|electron)'\)|fetch\(/);
});
