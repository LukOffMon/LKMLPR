// Your Liquid account in SurfBar. Sign-in happens on Liquid's own page (password, passkey and Turnstile only
// work there), inside a window with its own persistent storage. Liquid syncs the account into that storage;
// SurfBar then reads favorites, playlists, recent songs, follows and the resume point. Session tokens stay in
// Liquid's storage: SurfBar never reads or saves them.
'use strict';

const PARTITION = 'persist:liquid-web';
const SYNC_EVERY = 60 * 60 * 1000;

// Runs inside Liquid's page. Returns only what SurfBar needs, never the session's pase / renovacion.
const SNAPSHOT_JS = `(() => {
  const g = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const s = g('liquidbrush:cuenta');
  const perfil = (s && s.perfil) || {};
  return {
    signed: !!(s && s.renovacion),
    name: String(perfil.nombre || ''),
    lastSync: Number(s && s.ultimaSync) || 0,
    favorites: g('liquidbrush:favorites'),
    playlists: g('liquidbrush:playlists'),
    recent: g('liquidbrush:recent'),
    follows: g('liquidbrush:follows'),
    resume: g('liquidbrush:resume'),
  };
})()`;

const strIds = (v, n) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length < 200).slice(0, n) : []);

// Liquid's stored shapes -> SurfBar's small copy (also used to validate what comes back from the page)
function cleanSnapshot(s) {
  const o = s && typeof s === 'object' ? s : {};
  const playlists = (Array.isArray(o.playlists) ? o.playlists : []).filter((p) => p && typeof p === 'object' && p.id != null).slice(0, 200).map((p) => ({
    id: String(p.id).slice(0, 80), name: String(p.name || 'Playlist').slice(0, 80), emoji: typeof p.emoji === 'string' ? p.emoji.slice(0, 8) : '',
    color: typeof p.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '', ids: strIds(p.trackIds, 2000),
  }));
  const follows = (Array.isArray(o.follows) ? o.follows : []).map((f) => (typeof f === 'string' ? f : f && typeof f.name === 'string' ? f.name : '')).filter(Boolean).slice(0, 300);
  const r = o.resume && typeof o.resume === 'object' && typeof o.resume.id === 'string' ? { id: o.resume.id, time: Number(o.resume.time) || 0 } : null;
  return {
    signed: !!o.signed, name: String(o.name || '').slice(0, 60), lastSync: Number(o.lastSync) || 0,
    favorites: strIds(o.favorites, 5000), playlists, recent: strIds(o.recent, 100), follows, resume: r,
  };
}

// deps: { BrowserWindow, session, shell, site, data (persisted object, mutated), save(), onChange(summary), onSynced(account) }
function createLiquidAccount(deps) {
  const D = deps.data;
  let syncing = false, error = '', signInWin = null, lastAuto = 0;
  const has = () => !!(D && D.signed);

  const summary = () => ({ connected: has(), name: D.name || '', lastSync: D.lastSync || 0, syncing, error, favorites: (D.favorites || []).length, playlists: (D.playlists || []).length });
  const changed = () => deps.onChange(summary());

  function apply(snap) {
    const c = cleanSnapshot(snap);
    if (!c.signed) return false;
    Object.assign(D, c, { checkedAt: Date.now() });
    deps.save();
    if (deps.onSynced) deps.onSynced(D);
    return true;
  }

  // Liquid's page in our partition: Liquid's site, its account server and Cloudflare's captcha only.
  function liquidWindow(opts) {
    const w = new deps.BrowserWindow({
      width: 980, height: 760, show: false, title: 'Liquid · tu cuenta', autoHideMenuBar: true, backgroundColor: '#0b0b12',
      webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
      ...opts,
    });
    const wc = w.webContents;
    wc.setAudioMuted(true); // the page never plays out loud from SurfBar: SurfBar has its own player
    wc.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) deps.shell.openExternal(url); return { action: 'deny' }; });
    wc.on('will-navigate', (e, url) => { if (!url.startsWith(deps.site) && !/^https:\/\/([\w-]+\.)*(cloudflare\.com|workers\.dev)\//.test(url)) { e.preventDefault(); if (/^https?:/i.test(url)) deps.shell.openExternal(url); } });
    return w;
  }
  const snapshot = (w) => w.webContents.executeJavaScript(SNAPSHOT_JS, true);

  // Visible window on Liquid's sign-in screen. Resolves when the account is in SurfBar (or the window closes).
  function connect() {
    if (signInWin && !signInWin.isDestroyed()) { signInWin.show(); signInWin.focus(); return Promise.resolve(summary()); }
    error = '';
    return new Promise((resolve) => {
      const w = signInWin = liquidWindow({ show: true });
      let done = false, timer = null, before = 0, signedSince = 0;
      const finish = () => { if (done) return; done = true; clearInterval(timer); syncing = false; changed(); resolve(summary()); };
      w.on('closed', () => { signInWin = null; finish(); });
      w.loadURL(deps.site + '?cuenta=entrar').catch((e) => { error = 'No se pudo abrir Liquid: ' + e.message; finish(); });
      timer = setInterval(async () => {
        if (w.isDestroyed()) return;
        let s; try { s = await snapshot(w); } catch { return; }
        if (!s || !s.signed) return;
        if (!signedSince) { signedSince = Date.now(); before = s.lastSync; syncing = true; changed(); }
        // wait for Liquid's own sync (ultimaSync moves) or 25 s at most, then take the data
        if (s.lastSync > before || s.lastSync > 0 && Date.now() - signedSince > 4000 || Date.now() - signedSince > 25000) {
          apply(s);
          finish();
          setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 1200);
        }
      }, 1500);
    });
  }

  // Silent refresh: Liquid's page loads hidden, syncs the account by itself, and SurfBar reads the result.
  async function sync() {
    if (!has() || syncing) return summary();
    syncing = true; error = ''; changed();
    const w = liquidWindow();
    try {
      await w.loadURL(deps.site);
      const t0 = Date.now();
      const first = await snapshot(w).catch(() => null);
      const before = first ? first.lastSync : 0;
      let last = first;
      while (Date.now() - t0 < 40000) {
        await new Promise((r) => setTimeout(r, 1500));
        last = await snapshot(w).catch(() => last);
        if (last && (!last.signed || last.lastSync > before)) break;
      }
      if (last && !last.signed) { disconnectLocal(); error = 'La sesión de Liquid caducó. Vuelve a conectar tu cuenta.'; }
      else if (last) apply(last);
    } catch (e) {
      error = 'No se pudo sincronizar con Liquid';
      console.warn('Liquid sync', e.message);
    } finally {
      syncing = false;
      if (!w.isDestroyed()) w.destroy();
      changed();
    }
    return summary();
  }

  function disconnectLocal() {
    for (const k of Object.keys(D)) delete D[k];
    deps.save();
    if (deps.onSynced) deps.onSynced(D);
  }
  async function disconnect() {
    try { await deps.session.fromPartition(PARTITION).clearStorageData(); } catch { /* best effort */ }
    disconnectLocal();
    error = '';
    changed();
    return summary();
  }

  // On start and every hour while SurfBar runs
  function autoSync() {
    if (!has() || Date.now() - lastAuto < SYNC_EVERY - 60000) return;
    lastAuto = Date.now();
    sync().catch(() => {});
  }

  return { summary, connect, sync, disconnect, autoSync, data: () => D, get connected() { return has(); } };
}

module.exports = { createLiquidAccount, cleanSnapshot, SNAPSHOT_JS, PARTITION };
