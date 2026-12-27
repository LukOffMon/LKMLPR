'use strict';
// SurfBar and your web browser: which ones are installed, opening links the way you ask, and finding your
// bookmarks and history. Bookmarks and history are only read, from a copy, and stay in this process's memory.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn, execFile } = require('child_process');
const { norm } = require('./renderer/core.js');

const HOST_KEY = 'HKCU\\Software\\Mozilla\\NativeMessagingHosts\\com.lkmr.surfbar';
const USER_CHOICE = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice';
// dir: under Program Files or LocalAppData. data: its profiles. secret: the switch for a private window
const BROWSERS = [
  { id: 'firefox', name: 'Firefox', dir: 'Mozilla Firefox', exe: 'firefox.exe', prog: /^Firefox/i },
  { id: 'chrome', name: 'Chrome', dir: 'Google\\Chrome\\Application', exe: 'chrome.exe', prog: /^ChromeHTML/i, data: 'Google\\Chrome\\User Data', secret: '--incognito' },
  { id: 'edge', name: 'Edge', dir: 'Microsoft\\Edge\\Application', exe: 'msedge.exe', prog: /^MSEdge/i, data: 'Microsoft\\Edge\\User Data', secret: '--inprivate' },
  { id: 'brave', name: 'Brave', dir: 'BraveSoftware\\Brave-Browser\\Application', exe: 'brave.exe', prog: /^Brave/i, data: 'BraveSoftware\\Brave-Browser\\User Data', secret: '--incognito' },
  { id: 'vivaldi', name: 'Vivaldi', dir: 'Vivaldi\\Application', exe: 'vivaldi.exe', prog: /^Vivaldi/i, data: 'Vivaldi\\User Data', secret: '--incognito' },
  { id: 'opera', name: 'Opera', dir: 'Programs\\Opera', exe: 'opera.exe', prog: /^Opera/i, data: 'Opera Software\\Opera Stable', roaming: true, secret: '--private' },
];
const MODES = ['', 'window', 'private'];
const MAX_ROWS = 4000, FRESH = 120000;

function candidates(env, b = BROWSERS[0]) {
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, b.dir, b.exe))
    .concat(env.LOCALAPPDATA && b.id === 'firefox' ? [path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'firefox.exe')] : []);
}
// The command line. `url` is always a parsed http(s) or file address, so it can never be read as an option.
function argsFor(b, url, mode) {
  if (b.id === 'firefox') return mode === 'private' ? ['-private-window', ...(url ? [url] : [])] : mode === 'window' ? ['-new-window', url || 'about:home'] : url ? [url] : [];
  return [...(mode === 'private' ? [b.secret] : mode === 'window' ? ['--new-window'] : []), ...(url ? [url] : [])];
}
const webUrl = (s) => { try { const u = new URL(String(s)); return /^https?:$/.test(u.protocol) && u.hostname ? u.href : ''; } catch { return ''; } };

// Chromium keeps bookmarks as a tree in a JSON file
function chromiumBookmarks(text) {
  const out = [];
  const visit = (n) => { if (!n || typeof n !== 'object') return; if (n.type === 'url') { if (webUrl(n.url)) out.push({ title: String(n.name || ''), url: n.url }); } else for (const c of Array.isArray(n.children) ? n.children : []) visit(c); };
  for (const r of Object.values((JSON.parse(text) || {}).roots || {})) visit(r);
  return out;
}
// Bookmarks first, then what you visit most. Every word must appear in the title or the address.
function searchSites(sites, query, limit = 5) {
  const words = norm(query).split(/\s+/).filter(Boolean), hits = [], seen = new Set();
  if (!words.length) return [];
  sites.forEach((s, i) => {
    if (!words.every((w) => s.hay.includes(w))) return;
    const start = s.host.startsWith(words[0]) || s.title2.startsWith(words[0]);
    hits.push([(start ? 40 : 0) + (s.mark ? 15 : 0) + (words.every((w) => s.title2.includes(w)) ? 10 : 0) - i / 200, s]);
  });
  hits.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const [, s] of hits) { const k = s.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); if (seen.has(k)) continue; seen.add(k); out.push({ title: s.title, url: s.url, host: s.host, mark: s.mark }); if (out.length >= limit) break; }
  return out;
}
const site = (title, url, mark) => { const host = new URL(url).hostname.replace(/^www\./, ''), t = String(title || '').trim() || host, title2 = norm(t); return { title: t.slice(0, 160), url, host, mark, title2, hay: `${title2} ${norm(url.replace(/^https?:\/\//, '').slice(0, 300))}` }; };

function createBrowser(deps) {
  const env = deps.env || process.env, found = {};
  const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
  const settings = () => (deps.settings ? deps.settings() : { browser: 'firefox' });
  const byId = (id) => BROWSERS.find((b) => b.id === id);
  function find(id = 'firefox') {
    const b = byId(id); if (!deps.isWin || !b) return null;
    if (!found[id] || !exists(found[id])) found[id] = candidates(env, b).find(exists) || null;
    return found[id];
  }
  const list = () => BROWSERS.filter((b) => find(b.id)).map(({ id, name }) => ({ id, name }));
  const run = (exe, args) => new Promise((resolve, reject) => (deps.execFile || execFile)(exe, args, { windowsHide: true, timeout: 5000 }, (e, out) => (e ? reject(e) : resolve(String(out || '')))));
  // Windows' own default, when it is one SurfBar knows
  async function systemDefault() {
    if (!deps.isWin) return null;
    try { const m = (await run('reg.exe', ['query', USER_CHOICE, '/v', 'ProgId'])).match(/REG_SZ\s+(\S+)/); const b = m && BROWSERS.find((x) => x.prog.test(m[1])); return b && find(b.id) ? b.id : null; } catch { return null; }
  }
  // the browser links open in: yours, or Windows' default when yours is not installed
  async function current() { const id = settings().browser; return find(id) ? id : systemDefault(); }
  function start(id, args) {
    try { const p = (deps.spawn || spawn)(find(id), args, { detached: true, stdio: 'ignore' }); p.on('error', (e) => console.error('browser', id, e.message)); p.unref(); return true; } catch (e) { console.error('browser', id, e.message); return false; }
  }
  // true when a browser took it; false when the caller should hand the link to Windows.
  // o.mode: '' | 'window' | 'private'. A private link is never opened in a normal window instead.
  async function open(url, o = {}) {
    const href = url ? webUrl(url) : ''; if (url && !href) return false;
    const mode = MODES.includes(o.mode) ? o.mode : '';
    const id = o.id ? (find(o.id) ? o.id : null) : !mode && url && settings().browser === 'system' ? null : await current();
    if (id && start(id, argsFor(byId(id), href, mode))) return true;
    if (mode === 'private' || o.id || !url) throw new Error('No encontré ese navegador en esta PC');
    return false;
  }
  async function openFile(p) { const id = await current(); return !!id && start(id, [pathToFileURL(p).href]); }
  const idOf = (exePath) => { const n = String(exePath || '').split(/[\\/]/).pop().toLowerCase(), b = BROWSERS.find((x) => x.exe === n); return b && find(b.id) ? b.id : ''; };

  // ---------------------------------------------------------------- bookmarks and history
  const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
  function profile(id) {
    const b = byId(id);
    if (id === 'firefox') {
      const roots = [env.APPDATA && path.join(env.APPDATA, 'Mozilla', 'Firefox', 'Profiles')];
      try { const pk = path.join(env.LOCALAPPDATA, 'Packages'); for (const d of fs.readdirSync(pk)) if (/^Mozilla\.Firefox/i.test(d)) roots.push(path.join(pk, d, 'LocalCache', 'Roaming', 'Mozilla', 'Firefox', 'Profiles')); } catch { /* no Store version */ }
      const all = [];
      for (const r of roots.filter(Boolean)) { try { for (const d of fs.readdirSync(r)) { const f = path.join(r, d, 'places.sqlite'), t = Math.max(mtime(f), mtime(f + '-wal')); if (mtime(f)) all.push([t, f]); } } catch { /* none */ } }
      all.sort((x, y) => y[0] - x[0]); return all.length ? { db: all[0][1] } : null; // the profile in use
    }
    const root = path.join((b.roaming ? env.APPDATA : env.LOCALAPPDATA) || '', b.data); let last = 'Default';
    try { last = JSON.parse(fs.readFileSync(path.join(root, 'Local State'), 'utf8')).profile.last_used || last; } catch { /* one profile */ }
    const dir = [path.join(root, path.basename(String(last))), root].find((d) => exists(path.join(d, 'Bookmarks')) || exists(path.join(d, 'History')));
    return dir ? { db: path.join(dir, 'History'), marks: path.join(dir, 'Bookmarks') } : null;
  }
  // The browser keeps its database open: a private copy is read and removed at once
  async function query(db, sql) {
    const tmp = path.join(deps.userData, 'web-copy');
    try {
      if ((await fs.promises.stat(db)).size > 5e8) return [];
      await fs.promises.rm(tmp, { recursive: true, force: true }); await fs.promises.mkdir(tmp, { recursive: true });
      const to = path.join(tmp, 'copy.sqlite'); await fs.promises.copyFile(db, to);
      if (exists(db + '-wal')) await fs.promises.copyFile(db + '-wal', to + '-wal'); // what the browser wrote last
      return (await deps.sqlite(to, sql)).filter((r) => webUrl(r[1]));
    } finally { await fs.promises.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 }).catch((e) => console.error('web copy', e.message)); }
  }
  async function read(id, want, p) {
    const out = [], fx = id === 'firefox';
    if (want.marks) {
      if (fx) for (const r of await query(p.db, `SELECT b.title, p.url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 AND p.url LIKE 'http%' ORDER BY p.frecency DESC LIMIT ${MAX_ROWS}`)) out.push(site(r[0], r[1], true));
      else if (exists(p.marks)) for (const r of chromiumBookmarks(await fs.promises.readFile(p.marks, 'utf8')).slice(0, MAX_ROWS)) out.push(site(r.title, r.url, true));
    }
    if (want.history && exists(p.db)) {
      const sql = fx ? `SELECT title, url FROM moz_places WHERE hidden = 0 AND visit_count > 0 AND url LIKE 'http%' ORDER BY frecency DESC LIMIT ${MAX_ROWS}` : `SELECT title, url FROM urls WHERE hidden = 0 AND url LIKE 'http%' ORDER BY visit_count + typed_count * 3 DESC, last_visit_time DESC LIMIT ${MAX_ROWS}`;
      for (const r of await query(p.db, sql)) out.push(site(r[0], r[1], false));
    }
    return out;
  }
  let cache = { key: '', at: 0, stamp: '', sites: [] }, loading = null;
  async function refresh() {
    const s = settings(), want = { marks: !!s.webBookmarks, history: !!s.webHistory };
    if (!deps.isWin || (!want.marks && !want.history)) { cache = { key: '', at: 0, stamp: '', sites: [] }; return; } // switched off: nothing stays in memory
    const id = await current(), key = `${id}|${want.marks}|${want.history}`;
    if (key === cache.key && Date.now() - cache.at < FRESH) return;
    const p = id && profile(id), stamp = p ? [p.db, p.db + '-wal', p.marks].map((f) => (f ? mtime(f) : 0)).join() : '';
    if (key === cache.key && stamp === cache.stamp) { cache.at = Date.now(); return; }
    let sites = key === cache.key ? cache.sites : [];
    if (p) { try { sites = await read(id, want, p); } catch (e) { console.warn('bookmarks', id, e.message); } } // keeps what it had
    cache = { key, at: Date.now(), stamp, sites };
  }
  const ready = () => loading || (loading = refresh().finally(() => { loading = null; }));
  async function search(q) { await ready(); return String(q || '').trim().length < 2 ? [] : searchSites(cache.sites, q); }

  // Runs once: the folder only exists where Marea was set up. The registry key goes first, so that if it
  // fails the folder stays and the next start tries again.
  function forgetMarea() {
    const dir = path.join(deps.userData, 'marea');
    if (!deps.isWin || !fs.existsSync(dir)) return Promise.resolve(false);
    const reg = (args) => new Promise((resolve) => (deps.execFile || execFile)('reg.exe', args, { windowsHide: true }, (e) => resolve(!e)));
    return reg(['delete', HOST_KEY, '/f']).then(async (gone) => {
      if (!gone && await reg(['query', HOST_KEY])) throw new Error('Windows no dejó quitar la conexión con Firefox');
      fs.rmSync(dir, { recursive: true, force: true });
      return true;
    });
  }
  return { find, list, systemDefault, current, open, openFile, idOf, search, ready, forgetMarea };
}
module.exports = { createBrowser, candidates, argsFor, webUrl, chromiumBookmarks, searchSites, site, BROWSERS, BROWSER_IDS: BROWSERS.map((b) => b.id), HOST_KEY };
