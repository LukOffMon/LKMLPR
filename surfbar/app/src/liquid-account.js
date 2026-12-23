// Your Liquid account in SurfBar. Sign-in happens on Liquid's own page (password, passkey and Turnstile only
// work there), inside a window with its own persistent storage. Liquid syncs the account into that storage;
// SurfBar then reads favorites, playlists, recent songs, follows and the resume point. Session tokens stay in
// Liquid's storage: SurfBar never reads or saves them.
'use strict';

const PARTITION = 'persist:liquid-web';
const SYNC_EVERY = 60 * 60 * 1000;
const RETRY_EVERY = 10 * 60 * 1000; // after a sync that failed

// Runs inside Liquid's page. Returns only what SurfBar needs, never the session's pase / renovacion.
const SNAPSHOT_JS = `(() => {
  const g = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const s = g('liquidbrush:cuenta');
  const perfil = (s && s.perfil) || {};
  return {
    signed: !!(s && s.renovacion),
    name: String(perfil.nombre || ''),
    lastSync: Number(s && s.ultimaSync) || 0,
    estado: String((document.getElementById('cuentaBtn') || { dataset: {} }).dataset.estado || ''),
    favorites: g('liquidbrush:favorites'),
    playlists: g('liquidbrush:playlists'),
    recent: g('liquidbrush:recent'),
    follows: g('liquidbrush:follows'),
    hidden: g('liquidbrush:hidden-playlists'),
    resume: g('liquidbrush:resume'),
  };
})()`;

const strIds = (v, n) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length < 200).slice(0, n) : []);

// Liquid's stored shapes -> SurfBar's small copy (also used to validate what comes back from the page)
function cleanSnapshot(s) {
  const o = s && typeof s === 'object' ? s : {};
  const playlists = (Array.isArray(o.playlists) ? o.playlists : []).filter((p) => p && typeof p === 'object' && p.id != null).slice(0, 200).map((p) => ({
    id: String(p.id).slice(0, 80), name: String(p.name || 'Playlist').slice(0, 80), emoji: typeof p.emoji === 'string' ? p.emoji.slice(0, /^ic:[a-z]+$/.test(p.emoji) ? 20 : 8) : '',
    color: typeof p.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '', ids: strIds(p.trackIds, 2000),
  }));
  const follows = (Array.isArray(o.follows) ? o.follows : []).map((f) => (typeof f === 'string' ? f : f && typeof f.name === 'string' ? f.name : '')).filter(Boolean).slice(0, 300);
  const r = o.resume && typeof o.resume === 'object' && typeof o.resume.id === 'string' ? { id: o.resume.id, time: Number(o.resume.time) || 0 } : null;
  return {
    signed: !!o.signed, name: String(o.name || '').slice(0, 60), lastSync: Number(o.lastSync) || 0,
    favorites: strIds(o.favorites, 5000), playlists, recent: strIds(o.recent, 100), follows, hidden: strIds(o.hidden, 500), resume: r,
  };
}

// Hearts given in SurfBar wait in `pending` ({ songId: true | false }) until Liquid has uploaded them.
const withPending = (favorites, pending) => { const s = new Set(favorites || []); for (const [id, on] of Object.entries(pending || {})) { if (on) s.add(id); else s.delete(id); } return [...s]; };

// deps: { preload (path of preload-liquid-web.js), online(), wait(ms), BrowserWindow, session, shell, site, data (persisted object, mutated), save(), onChange(summary), onSynced(account) }
function createLiquidAccount(deps) {
  const D = deps.data;
  let syncing = false, error = '', signInWin = null, nextAuto = 0, soon = null;
  const wait = deps.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const online = () => (deps.online ? deps.online() : true);
  const has = () => !!(D && D.signed);

  const summary = () => ({ connected: has(), name: D.name || '', lastSync: D.lastSync || 0, syncing, error, pending: Object.keys(D.pending || {}).length, favorites: (D.favorites || []).length, playlists: (D.playlists || []).length });
  const changed = () => deps.onChange(summary());

  function apply(snap) {
    const c = cleanSnapshot(snap);
    if (!c.signed) return false;
    Object.assign(D, c, { checkedAt: Date.now(), favorites: withPending(c.favorites, D.pending) });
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

  // Silent refresh: Liquid's page loads hidden and syncs the account by itself; SurfBar watches the state Liquid
  // shows on its account button and reads the result. Hearts given here go in before Liquid starts (see the preload).
  async function sync() {
    if (!has() || syncing) return summary();
    if (!online()) { error = 'Sin internet: se sincroniza cuando vuelva'; nextAuto = Date.now() + RETRY_EVERY / 5; changed(); return summary(); }
    syncing = true; error = ''; changed();
    const sent = { ...(D.pending || {}) };
    let w = null, last = null, done = false, why = '';
    try {
      const started = Math.floor(Date.now() / 1000) - 1; let before = D.lastSync || 0;
      w = liquidWindow({ webPreferences: { preload: deps.preload, additionalArguments: ['--liquid-site=' + deps.site], partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
      if (deps.onHidden) deps.onHidden(w, sent);
      try { await w.loadURL(deps.site); } catch { await wait(3000); await w.loadURL(deps.site); }
      for (let i = 0, nudges = 0; i < 40 && !done; i++) {
        await wait(i < 3 ? 1000 : 750);
        const s = await snapshot(w).catch(() => null);
        if (!s) continue;
        last = s;
        if (!s.signed) break;
        if (!before) before = s.lastSync;
        done = s.lastSync >= started || (s.lastSync > before && s.estado !== 'sincronizando');
        if (!done && s.estado === 'error') { // Liquid tried and failed: ask it once or twice more
          why = 'Liquid no pudo sincronizar'; if (nudges++ >= 2) break;
          await wait(2500); await w.webContents.executeJavaScript("document.dispatchEvent(new Event('visibilitychange')); 0", true).catch(() => {});
        }
      }
      if (last && !last.signed) { disconnectLocal(); error = 'La sesión de Liquid caducó. Vuelve a conectar tu cuenta.'; }
      else if (done) {
        const left = { ...(D.pending || {}) }; for (const [id, on] of Object.entries(sent)) if (left[id] === on) delete left[id];
        D.pending = left; apply(last);
      } else { if (last) apply(last); throw new Error(why || 'Liquid no terminó a tiempo'); }
      nextAuto = Date.now() + SYNC_EVERY - 60000;
    } catch (e) {
      error = 'No se pudo sincronizar con Liquid. Se reintenta en unos minutos.';
      nextAuto = Date.now() + RETRY_EVERY;
      console.warn('Liquid sync:', e.message);
    } finally {
      syncing = false;
      if (w && !w.isDestroyed()) w.destroy();
      changed();
    }
    return summary();
  }

  // A heart from SurfBar: shown at once, sent to the account a few seconds later (several go together).
  function favorite(ids, on) {
    if (!has()) throw new Error('Conecta tu cuenta de Liquid para guardar favoritas');
    D.pending = { ...(D.pending || {}) };
    for (const id of ids) D.pending[id] = !!on;
    D.favorites = withPending(D.favorites, D.pending);
    deps.save(); changed();
    clearTimeout(soon); soon = setTimeout(() => { sync().catch(() => {}); }, deps.sendAfter == null ? 12000 : deps.sendAfter); if (soon.unref) soon.unref();
    return !!on;
  }

  function disconnectLocal() {
    for (const k of Object.keys(D)) delete D[k];
    deps.save();
    if (deps.onSynced) deps.onSynced(D);
  }
  async function disconnect() {
    clearTimeout(soon);
    try { await deps.session.fromPartition(PARTITION).clearStorageData(); } catch { /* best effort */ }
    disconnectLocal();
    error = '';
    changed();
    return summary();
  }

  // On start and every hour while SurfBar runs
  function autoSync() {
    if (!has() || syncing || Date.now() < nextAuto) return;
    sync().catch(() => {});
  }

  return { summary, connect, sync, favorite, disconnect, autoSync, data: () => D, get connected() { return has(); } };
}

module.exports = { createLiquidAccount, cleanSnapshot, withPending, SNAPSHOT_JS, PARTITION };
