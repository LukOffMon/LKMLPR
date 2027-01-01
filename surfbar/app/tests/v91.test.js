'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const C = require('../src/renderer/core.js');
const X = require('../src/renderer/extras.js');
const { createBackups } = require('../src/backups.js');
const { sanitize, cleanWork, cleanAlarms, DEFAULTS } = require('../src/store.js');
const ctx = (o = {}) => ({ settings: { ...DEFAULTS }, toggles: {}, volume: 50, work: { on: '', since: 0, log: {} }, ...o });
const ask = (q, o) => X.interpret(C, q, ctx(o));
const src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');

test('9.1 brings 80 things: 38 phrases, 6 tricks, 33 options and 3 tools of Settings (9.2 adds 16 options)', () => {
  assert.deepEqual([X.CMDS.length, X.TRICKS.length, X.OPTIONS.length], [38, 6, 49]);
  assert.equal(new Set(X.OPTIONS.map((o) => o.k)).size, 49); assert.equal(new Set(X.CMDS.map((c) => c[1])).size, 38);
  const app = src('renderer/app.js'); for (const s of ['Tus rutinas', 'Lo que SurfBar sabe de ti', 'Recordar en una semana']) assert.ok(app.includes(s), s);
});

test('each phrase answers its own example, and SurfBar did not know it before', () => {
  for (const [, ex] of X.CMDS) {
    const r = ask(ex); assert.equal(r.id, ex); assert.ok(r.answer || r.actions.length, ex);
    const old = C.interpret(ex, ctx()); assert.ok(!old.answer, `${ex} was already answered by core`);
  }
});

test('every option has a valid default, and odd values fall back to it', () => {
  for (const o of X.OPTIONS) {
    assert.deepEqual(sanitize({ [o.k]: o.d })[o.k], o.d, o.k);
    assert.deepEqual(sanitize({ [o.k]: { evil: 1 } })[o.k], o.d, o.k);
  }
  const s = sanitize({ quietFrom: '99:99', aliases: [{ w: 1 }, null], routines: [{ when: 'x' }, 'a'], vars: { a: 'x' }, snoozeUntil: 'z' });
  assert.equal(s.quietFrom, '22:00'); assert.equal(s.aliases.length, 0); assert.equal(s.routines.length, 0); assert.deepEqual({ ...s.vars }, {}); assert.equal(s.snoozeUntil, 0);
});

test('a theme code comes back the same, and a broken one is refused', () => {
  const s = sanitize({ accent: '#12ab34', radius: 33, dockFont: 'serif' }), back = X.readTheme(X.themeCode(s));
  assert.equal(back.accent, '#12ab34'); assert.equal(back.radius, 33); assert.equal(back.dockFont, 'serif');
  assert.ok(!X.readTheme('surf-xxxx')); assert.ok(!('recent' in back) && !('aliases' in back));
});

test('silence crosses midnight, and a presentation is silent', () => {
  const at = (h, m = 0) => new Date(2026, 0, 5, h, m), s = { quietOn: true, quietFrom: '22:00', quietTo: '07:00' };
  assert.deepEqual([21, 22, 3, 7].map((h) => X.quietNow(s, at(h))), [false, true, true, false]);
  assert.equal(X.quietNow({ quietOn: false }, at(3)), false); assert.equal(X.quietNow({ presenting: { gadgets: true } }, at(12)), true);
});

test('routines run at their time, on their day, and with their app', () => {
  const t = { when: 'time', at: '08:30', days: [1], run: 'a', on: true, app: '' };
  const due = (r, e) => X.dueRoutines([r], e).length;
  assert.equal(due(t, { kind: 'time', at: '08:30', day: 1 }), 1); assert.equal(due(t, { kind: 'time', at: '08:30', day: 2 }), 0);
  assert.equal(due({ ...t, days: [] }, { kind: 'time', at: '08:30', day: 7 }), 1); assert.equal(due({ ...t, on: false }, { kind: 'time', at: '08:30', day: 1 }), 0);
  assert.equal(due({ ...t, when: 'app', app: 'Chrome' }, { kind: 'app', apps: ['C:\\x\\chrome.exe'] }), 1); assert.equal(due({ ...t, when: 'app', app: 'word' }, { kind: 'app', apps: ['C:\\x\\chrome.exe'] }), 0);
});

test('the theme by hours and the daily color change only what is needed, and a choice by hand wins', () => {
  assert.deepEqual(X.timely({ dayTheme: true, theme: 'dark' }, new Date(2026, 0, 5, 12)), { theme: 'light' });
  assert.equal(X.timely({ dayTheme: true, theme: 'light' }, new Date(2026, 0, 5, 12)), null);
  const { appearancePatch } = require('../src/renderer/os.js');
  assert.equal(appearancePatch({ dayTheme: true }, { theme: 'dark' }).dayTheme, false); assert.ok(!('dayTheme' in appearancePatch({ dayTheme: true }, { radius: 3 })));
});

test('aliases do not loop, and chains stop at what is not understood', () => {
  const settings = { ...DEFAULTS, aliases: [{ w: 'a1', p: 'b1' }, { w: 'b1', p: 'a1' }] };
  assert.doesNotThrow(() => ask('a1', { settings }));
  assert.notEqual((ask('modo oscuro; zzqqxx').actions[0] || {}).type, 'chain');
});

test('copies: a week of daily ones and the last 3 before a big change; other files are never touched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surf-b-'));
  try {
    const b = createBackups(dir); fs.writeFileSync(path.join(dir, 'mio.json'), 'x');
    for (let d = 1; d <= 10; d++) b.save(`2026-01-${String(d).padStart(2, '0')}`, `{"d":${d}}`);
    for (let i = 1; i <= 5; i++) b.save(`2026-01-10 antes de restaurar ${i}`, '{}');
    const names = b.list().map((x) => x.name); assert.equal(names.filter((n) => !n.includes('antes')).length, 7); assert.equal(names.filter((n) => n.includes('antes')).length, 3);
    assert.ok(b.has('2026-01-10') && !b.has('2026-01-01')); assert.equal(b.read('SurfBar 2026-01-10.json'), '{"d":10}');
    assert.throws(() => b.read('../settings.json')); assert.throws(() => b.read('mio.json')); assert.ok(fs.existsSync(path.join(dir, 'mio.json')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('project hours and alarms survive a damaged file', () => {
  assert.deepEqual(cleanWork(null), { on: '', since: 0, log: {} }); assert.deepEqual(cleanWork({ on: 'x', since: Date.now() + 1e9 }).on, '');
  assert.deepEqual(cleanAlarms([{ at: 5, text: 'a', z: 1 }, { at: 'x' }, null]), [{ at: 5, text: 'a' }]);
  const t = new Date(2026, 0, 5, 23, 30).getTime(), w = X.stopWork({ on: 'logo', since: t, log: {} }, t + 3600e3); assert.deepEqual(Object.values(w.log.logo).map(Math.round), [1800, 1800], 'split at midnight');
});

// ---- QR: read back with the steps of a reader (format, mask, zigzag, blocks, error check), written apart from the generator
function read(t) {
  const n = t.length, v = (n - 17) / 4; assert.ok(Number.isInteger(v));
  const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26][v - 1], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5][v - 1];
  let f1 = '', f2 = ''; for (const c of [0, 1, 2, 3, 4, 5, 7, 8]) f1 += t[8][c]; for (const r of [7, 5, 4, 3, 2, 1, 0]) f1 += t[r][8];
  for (let r = n - 1; r > n - 8; r--) f2 += t[r][8]; for (let c = n - 8; c < n; c++) f2 += t[8][c]; assert.equal(f1, f2, 'both copies of the format');
  const f = parseInt(f1, 2) ^ 0x5412; assert.equal(f >> 13, 0, 'level M'); const mask = (f >> 10) & 7;
  const AL = v === 1 ? [] : v < 7 ? [6, 10 + 4 * v] : [6, 8 + 2 * v, 10 + 4 * v];
  const fixed = (r, c) => (r < 9 && (c < 9 || c >= n - 8)) || (r >= n - 8 && c < 9) || r === 6 || c === 6 || (v >= 7 && ((r < 6 && c >= n - 11) || (c < 6 && r >= n - 11))) || AL.some((a) => AL.some((b) => !(a === 6 && b === 6) && !(a === 6 && b === AL.at(-1)) && !(b === 6 && a === AL.at(-1)) && Math.abs(a - r) < 3 && Math.abs(b - c) < 3));
  const M = [(i, j) => (i + j) % 2, (i) => i % 2, (i, j) => j % 3, (i, j) => (i + j) % 3, (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2, (i, j) => ((i * j) % 2) + ((i * j) % 3), (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2][mask];
  let bits = '', up = true; for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const k of [c, c - 1]) if (!fixed(r, k)) bits += t[r][k] ^ (M(r, k) === 0 ? 1 : 0); } up = !up; }
  const all = bits.match(/.{8}/g).map((b) => parseInt(b, 2)), room = all.length - EC * BLOCKS, base = Math.floor(room / BLOCKS), longs = room % BLOCKS, bl = Array.from({ length: BLOCKS }, () => []); let at = 0;
  for (let i = 0; i <= base; i++) for (let b = 0; b < BLOCKS; b++) if (i < base || b >= BLOCKS - longs) bl[b].push(all[at++]);
  const data = bl.flatMap((b) => [...b]); for (let i = 0; i < EC; i++) for (let b = 0; b < BLOCKS; b++) bl[b].push(all[at++]);
  const mul = (a, b) => { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a = a & 128 ? (a << 1) ^ 0x11d : a << 1; } return r; };
  for (const b of bl) for (let i = 0, a = 1; i < EC; i++, a = mul(a, 2)) assert.equal(b.reduce((s, x) => mul(s, a) ^ x, 0), 0, 'no errors in the block');
  const s = data.map((x) => x.toString(2).padStart(8, '0')).join(''); assert.equal(s.slice(0, 4), '0100'); const w = v > 9 ? 16 : 8, len = parseInt(s.slice(4, 4 + w), 2);
  return { v, text: Buffer.from(Array.from({ length: len }, (_, i) => parseInt(s.slice(4 + w + i * 8, 12 + w + i * 8), 2))).toString('utf8') };
}
test('QR codes read back in the ten sizes, with accents and Wi-Fi keys', () => {
  const seen = new Set();
  for (let n = 1; n <= 213; n += 4) { const s = 'SurfBar https://a.mx/?q=áéñ '.repeat(12); let t = s.slice(0, n); while (Buffer.byteLength(t) > 213) t = t.slice(0, -1); const r = read(X.qr(t)); assert.equal(r.text, t); seen.add(r.v); }
  assert.equal(seen.size, 10); assert.equal(X.qr('x'.repeat(214)), null); assert.equal(read(X.qr('WIFI:T:WPA;S:Casa;P:a\\;b;;')).text, 'WIFI:T:WPA;S:Casa;P:a\\;b;;');
});
