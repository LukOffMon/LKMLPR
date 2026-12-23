/* Marea background: spaces, sleeping tabs, cleaner links, trackers, page tools and the bridge to SurfBar. */
'use strict';
const M = window.Marea;
let cfg = M.config({}), spaces = [{ id: 'main', name: 'Principal', color: M.COLORS[0] }];
const current = new Map(); // windowId -> space id
const blocked = new Map(); // tabId -> trackers stopped on that page
const pages = new Map(); // tabId -> page address, for third-party checks
let surf = { connected: false, state: null };

let loaded = false;
const ready = (async () => {
  const s = await browser.storage.local.get(['cfg', 'spaces']);
  cfg = M.config(s.cfg);
  if (Array.isArray(s.spaces) && s.spaces.length) spaces = s.spaces;
  loaded = true;
  for (const t of await browser.tabs.query({})) pages.set(t.id, t.url);
  for (const w of await browser.windows.getAll()) current.set(w.id, await windowSpace(w.id));
  if (cfg.bridge) connect();
})();

async function setCfg(patch) {
  cfg = M.config({ ...cfg, ...patch });
  await browser.storage.local.set({ cfg });
  if ('bridge' in patch) cfg.bridge ? connect() : disconnect();
  tell({ type: 'cfg', cfg });
  return cfg;
}
const tell = (m) => browser.runtime.sendMessage(m).catch(() => {}); // nobody listening is fine
const activeTab = async () => (await browser.tabs.query({ active: true, currentWindow: true }))[0] || (await browser.tabs.query({ active: true, lastFocusedWindow: true }))[0];

// ------------------------------------------------------------------ spaces: real workspaces, other tabs hidden
const known = (id) => (spaces.some((s) => s.id === id) ? id : spaces[0].id);
const tabSpace = async (id) => known(await browser.sessions.getTabValue(id, 'space').catch(() => null));
const windowSpace = async (id) => known(await browser.sessions.getWindowValue(id, 'space').catch(() => null));
const saveSpaces = async () => { await browser.storage.local.set({ spaces }); tell({ type: 'spaces' }); };
let switching = Promise.resolve();
function switchSpace(windowId, id, tabId) {
  const run = async () => {
    id = known(id);
    const tabs = (await browser.tabs.query({ windowId })).filter((t) => !t.pinned);
    const mine = [], others = [];
    for (const t of tabs) ((await tabSpace(t.id)) === id ? mine : others).push(t);
    current.set(windowId, id);
    await browser.sessions.setWindowValue(windowId, 'space', id);
    if (mine.length) await browser.tabs.show(mine.map((t) => t.id));
    const go = tabId || (mine.slice().sort((a, b) => b.lastAccessed - a.lastAccessed)[0] || {}).id;
    if (go) await browser.tabs.update(go, { active: true });
    else { const t = await browser.tabs.create({ windowId }); await browser.sessions.setTabValue(t.id, 'space', id); }
    if (others.length) await browser.tabs.hide(others.map((t) => t.id));
    tell({ type: 'spaces' });
  };
  switching = switching.then(run, run);
  return switching;
}
async function addSpace(name) {
  const s = { id: 's' + Date.now().toString(36), name: String(name || '').trim().slice(0, 24) || `Espacio ${spaces.length + 1}`, color: M.COLORS[spaces.length % M.COLORS.length] };
  spaces.push(s); await saveSpaces(); return s;
}
// Closing a space never closes its tabs: they move to the first one.
async function removeSpace(id) {
  if (spaces.length < 2 || !spaces.some((s) => s.id === id)) return false;
  const heir = spaces.find((s) => s.id !== id).id;
  for (const t of await browser.tabs.query({})) if ((await tabSpace(t.id)) === id) await browser.sessions.setTabValue(t.id, 'space', heir);
  spaces = spaces.filter((s) => s.id !== id); await saveSpaces();
  for (const w of await browser.windows.getAll({ windowTypes: ['normal'] })) await switchSpace(w.id, current.get(w.id) === id ? heir : current.get(w.id));
  return true;
}
async function stepSpace(dir) {
  const w = await browser.windows.getLastFocused(), i = spaces.findIndex((s) => s.id === known(current.get(w.id)));
  return switchSpace(w.id, spaces[(i + dir + spaces.length) % spaces.length].id);
}
async function moveTab(tabId, id) {
  const t = await browser.tabs.get(tabId);
  await browser.sessions.setTabValue(tabId, 'space', known(id));
  const cur = known(current.get(t.windowId));
  if (t.active && id !== cur) return switchSpace(t.windowId, id, tabId);
  if (id === cur) await browser.tabs.show(tabId); else await browser.tabs.hide(tabId);
  tell({ type: 'spaces' });
}
browser.tabs.onCreated.addListener(async (t) => {
  await ready; pages.set(t.id, t.url);
  const own = await browser.sessions.getTabValue(t.id, 'space').catch(() => null);
  if (!own) await browser.sessions.setTabValue(t.id, 'space', known(current.get(t.windowId))).catch(() => {});
  changed();
});
browser.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  await ready; await switching.catch(() => {});
  const t = await browser.tabs.get(tabId).catch(() => null); if (!t) return;
  if (!t.pinned) { const s = await tabSpace(tabId); if (s !== known(current.get(windowId))) switchSpace(windowId, s, tabId); }
  badge(tabId); changed();
});

// ------------------------------------------------------------------ pages: clean links, trackers, focus
// The first pages of a Firefox start wait for your settings, so your exceptions count from the first one.
function onRequest(d) {
  if (d.type === 'main_frame') {
    pages.set(d.tabId, d.url); blocked.delete(d.tabId); badge(d.tabId);
    const host = M.hostOf(d.url);
    if (M.focusOn(cfg, Date.now()) && M.inList(host, cfg.focusSites)) {
      // a web page may not redirect to an extension page: stop the load and open ours
      browser.tabs.update(d.tabId, { url: browser.runtime.getURL('focus.html') + '?to=' + encodeURIComponent(d.url), loadReplace: true });
      return { cancel: true };
    }
    if (cfg.clean && d.method === 'GET' && !M.inList(host, cfg.allow)) { const u = M.cleanUrl(d.url); if (u !== d.url) return { redirectUrl: u }; }
    return {};
  }
  const page = pages.get(d.tabId) || d.documentUrl;
  if (!cfg.trackers || M.inList(M.hostOf(page), cfg.allow) || !M.isTracker(d.url, page)) return {};
  if (d.tabId >= 0) { blocked.set(d.tabId, (blocked.get(d.tabId) || 0) + 1); badge(d.tabId); }
  return { cancel: true };
}
browser.webRequest.onBeforeRequest.addListener((d) => (loaded ? onRequest(d) : ready.then(() => onRequest(d), () => ({}))), { urls: ['http://*/*', 'https://*/*'] }, ['blocking']);
function badge(tabId) {
  if (tabId < 0) return;
  const n = blocked.get(tabId) || 0;
  browser.browserAction.setBadgeText({ tabId, text: n ? (n > 99 ? '99+' : String(n)) : '' }).catch(() => {});
}
browser.browserAction.setBadgeBackgroundColor({ color: '#2447d8' });

const DARK = `html{background:#fff!important;filter:invert(.92) hue-rotate(180deg)!important}img,video,picture,canvas,iframe,embed,object,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}`;
browser.tabs.onUpdated.addListener(async (id, ch, tab) => {
  if (ch.url) pages.set(id, ch.url);
  if (ch.status === 'loading' && M.inList(M.hostOf(tab.url), cfg.dark)) browser.tabs.insertCSS(id, { code: DARK, runAt: 'document_start', cssOrigin: 'user' }).catch(() => {});
  if (ch.status === 'complete') { const v = cfg.speed[M.hostOf(tab.url)]; if (v) setSpeed(id, v).catch(() => {}); }
  if (ch.title || ch.url || ch.audible !== undefined || ch.mutedInfo || ch.discarded !== undefined) changed();
});
browser.tabs.onRemoved.addListener((id) => { pages.delete(id); blocked.delete(id); changed(); });
browser.windows.onRemoved.addListener((id) => current.delete(id));

// ------------------------------------------------------------------ sleeping tabs
// A tab with something typed and not sent never sleeps on its own.
const TYPED = `[...document.querySelectorAll('textarea,input:not([type=hidden]):not([type=search]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])')].some((e)=>e.value!==e.defaultValue)||[...document.querySelectorAll('[contenteditable=""],[contenteditable=true]')].some((e)=>e.textContent.trim())`;
async function sleepTabs(minutes) {
  const now = Date.now(), ids = [];
  for (const t of await browser.tabs.query({})) {
    if (!M.canSleep(t, now, minutes)) continue;
    const typed = await browser.tabs.executeScript(t.id, { code: TYPED }).then((r) => !!(r && r[0]), () => false);
    if (!typed) ids.push(t.id);
  }
  if (ids.length) await browser.tabs.discard(ids);
  changed();
  return ids.length;
}
browser.alarms.create('sleep', { periodInMinutes: 5 });
browser.alarms.onAlarm.addListener(async (a) => {
  await ready;
  if (a.name === 'sleep' && cfg.sleep) sleepTabs(cfg.sleepMin);
  if (a.name === 'focus') tell({ type: 'cfg', cfg });
});

// ------------------------------------------------------------------ page tools
// Videos that appear later (the next one of a list, an endless page) get the speed when they start playing.
const setSpeed = (id, v) => browser.tabs.executeScript(id, { allFrames: true, code: `(()=>{const set=(m)=>{m.defaultPlaybackRate=window.mareaSpeed;m.playbackRate=window.mareaSpeed;};const first=!window.mareaSpeed;window.mareaSpeed=${Number(v)};document.querySelectorAll('video,audio').forEach(set);if(first)for(const n of ['loadeddata','playing'])document.addEventListener(n,(e)=>{if(e.target instanceof HTMLMediaElement&&e.target.playbackRate!==window.mareaSpeed&&(n==='loadeddata'||e.target.playbackRate===1))set(e.target)},true);})()` });
async function capture() {
  const t = await activeTab();
  const [d] = await browser.tabs.executeScript(t.id, { code: '({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight})' });
  const url = await browser.tabs.captureTab(t.id, { format: 'png', rect: { x: 0, y: 0, width: Math.min(d.w, 8000), height: Math.min(d.h, 16000) }, scale: 1 });
  const blob = await (await fetch(url)).blob(), obj = URL.createObjectURL(blob);
  await browser.downloads.download({ url: obj, filename: M.fileName(t.title, '.png') });
  setTimeout(() => URL.revokeObjectURL(obj), 60000);
  return d.h > 16000 ? 'Guardé los primeros 16 000 píxeles de la página' : 'Captura guardada en Descargas';
}
async function startFocus(min) {
  const until = min ? Date.now() + min * 60000 : 0;
  await setCfg({ focusUntil: until });
  if (until) browser.alarms.create('focus', { when: until });
  return until;
}
const DO = {
  async activate({ id }) { const t = await browser.tabs.get(id); await browser.windows.update(t.windowId, { focused: true }); if (t.hidden) await switchSpace(t.windowId, await tabSpace(id), id); else await browser.tabs.update(id, { active: true }); return true; },
  async close({ id }) { await browser.tabs.remove(id); return true; },
  async open({ url }) { if (!M.isWeb(url)) return false; await browser.tabs.create({ url }); return true; },
  async search({ text }) { const u = M.asUrl(text); if (u) await browser.tabs.create({ url: u }); else await browser.search.query({ text: String(text), disposition: 'NEW_TAB' }); return true; },
  async dedupe() { const ids = M.duplicates(await browser.tabs.query({ currentWindow: true, hidden: false })); if (ids.length) await browser.tabs.remove(ids); return ids.length === 0 ? 'No hay pestañas repetidas' : ids.length === 1 ? 'Cerré 1 pestaña repetida' : `Cerré ${ids.length} pestañas repetidas`; },
  async sleepNow() { const n = await sleepTabs(0); return n === 0 ? 'No hay pestañas que dormir' : n === 1 ? '1 pestaña dormida' : `${n} pestañas dormidas`; },
  async muteAll() { const l = await browser.tabs.query({ audible: true }); for (const t of l) await browser.tabs.update(t.id, { muted: true }); return l.length ? 'Silencio' : 'Ninguna pestaña suena'; },
  async mute({ id }) { const t = await browser.tabs.get(id); await browser.tabs.update(id, { muted: !t.mutedInfo.muted }); return true; },
  async undo() { const [s] = await browser.sessions.getRecentlyClosed({ maxResults: 1 }); if (!s) return 'Nada que reabrir'; await browser.sessions.restore((s.tab || s.window).sessionId); return 'Pestaña reabierta'; },
  async dark() {
    const t = await activeTab(), h = M.hostOf(t.url); if (!M.isWeb(t.url)) return 'Aquí no se puede';
    const on = !cfg.dark.includes(h);
    await setCfg({ dark: on ? [...cfg.dark, h] : cfg.dark.filter((x) => x !== h) });
    await (on ? browser.tabs.insertCSS : browser.tabs.removeCSS)(t.id, { code: DARK, cssOrigin: 'user' });
    return on ? `Modo oscuro en ${h}` : `Modo normal en ${h}`;
  },
  async speed({ value }) {
    const t = await activeTab(), h = M.hostOf(t.url), v = Math.min(4, Math.max(0.25, Number(value) || 1));
    await setSpeed(t.id, v); const speed = { ...cfg.speed }; if (v === 1) delete speed[h]; else speed[h] = v;
    await setCfg({ speed }); return `Videos de ${h} a ${v}×`;
  },
  async trust() { const h = M.hostOf((await activeTab()).url), on = cfg.allow.includes(h); if (!h) return 'Aquí no se puede'; await setCfg({ allow: on ? cfg.allow.filter((x) => x !== h) : [...cfg.allow, h] }); return on ? `Marea vuelve a proteger ${h}` : `Marea no toca ${h}`; },
  async capture() { return capture(); },
  async reader() { const t = await activeTab(); try { await browser.tabs.toggleReaderMode(t.id); return true; } catch { return 'Esta página no tiene vista de lectura'; } },
  async copyClean() { const t = await activeTab(); await navigator.clipboard.writeText(M.cleanUrl(t.url)); return 'Enlace limpio copiado'; },
  async focus({ minutes }) { const u = await startFocus(Math.min(240, Math.max(0, Number(minutes) || 0))); return u ? 'Enfoque activado' : 'Enfoque terminado'; },
  async space({ id }) { const w = await browser.windows.getLastFocused(); await switchSpace(w.id, id); return true; },
  async addSpace({ name }) { const s = await addSpace(name), w = await browser.windows.getLastFocused(); await switchSpace(w.id, s.id); return s; },
  async renameSpace({ id, name }) { const s = spaces.find((x) => x.id === id), n = String(name || '').trim().slice(0, 24); if (s && n) { s.name = n; await saveSpaces(); } return !!s; },
  async removeSpace({ id }) { return removeSpace(id); },
  async moveTab({ id, space }) { await moveTab(id, space); return true; },
  async set({ patch }) { return setCfg(patch); },
  async task({ text, url }) { return post({ type: 'task', text: String(text || '').slice(0, 200), url: M.isWeb(url) ? url : '' }) ? 'Guardado en las tareas de SurfBar' : 'SurfBar no está conectado'; },
  async music({ cmd }) { return ['toggle', 'next', 'prev'].includes(cmd) && post({ type: 'music', cmd }); },
  async state() {
    await ready;
    const w = await browser.windows.getLastFocused().catch(() => null), t = await activeTab();
    return { cfg, spaces, space: known(w && current.get(w.id)), surf, tab: t && { id: t.id, url: t.url, title: t.title }, host: t && M.isWeb(t.url) ? M.hostOf(t.url) : '', blocked: (t && blocked.get(t.id)) || 0 };
  },
  async tabs() {
    const out = [];
    for (const t of await browser.tabs.query({})) out.push({ id: t.id, windowId: t.windowId, title: t.title || t.url, url: t.url, active: t.active, audible: !!t.audible, muted: !!(t.mutedInfo && t.mutedInfo.muted), discarded: !!t.discarded, pinned: t.pinned, icon: t.favIconUrl || '', space: await tabSpace(t.id), last: t.lastAccessed });
    return out;
  },
};
browser.runtime.onMessage.addListener((m, sender) => {
  if (!m || typeof m.do !== 'string' || !Object.prototype.hasOwnProperty.call(DO, m.do)) return undefined;
  // content scripts live inside web pages: they may only ask for their own settings
  if (sender.tab && !sender.url.startsWith(browser.runtime.getURL(''))) return undefined;
  return DO[m.do](m);
});
browser.commands.onCommand.addListener((c) => { if (c === 'next-space') stepSpace(1); if (c === 'prev-space') stepSpace(-1); });

// ------------------------------------------------------------------ right-click menu
browser.menus.create({ id: 'copy-link', title: 'Copiar enlace limpio', contexts: ['link'] });
browser.menus.create({ id: 'copy-page', title: 'Copiar el enlace limpio de esta página', contexts: ['page', 'tab'] });
browser.menus.create({ id: 'task', title: 'Guardar en las tareas de SurfBar', contexts: ['page', 'link', 'selection'] });
browser.menus.onClicked.addListener(async (i, tab) => {
  if (i.menuItemId === 'copy-link') navigator.clipboard.writeText(M.cleanUrl(i.linkUrl));
  if (i.menuItemId === 'copy-page') navigator.clipboard.writeText(M.cleanUrl(tab.url));
  if (i.menuItemId === 'task') DO.task({ text: i.selectionText || i.linkText || tab.title, url: i.linkUrl || tab.url });
});

// ------------------------------------------------------------------ SurfBar (optional): only after you press «Conectar»
let port = null, retry = 0, retryTimer = 0;
const post = (m) => { if (!port || !surf.connected) return false; try { port.postMessage(m); return true; } catch { return false; } };
function connect() {
  if (port) return;
  clearTimeout(retryTimer);
  port = browser.runtime.connectNative('com.lkmr.surfbar');
  port.onMessage.addListener(async (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'online') { retry = 0; pushed = ''; surf.connected = true; post({ type: 'hello', version: browser.runtime.getManifest().version }); pushTabs(); tell({ type: 'surf', surf }); }
    if (m.type === 'offline') { surf = { connected: false, state: null }; tell({ type: 'surf', surf }); }
    if (m.type === 'state') { surf.state = m.state; if (m.state && m.state.accent && m.state.accent !== cfg.accent) await setCfg({ accent: m.state.accent }); tell({ type: 'surf', surf }); }
    if (m.type === 'cmd' && ['activate', 'close', 'mute', 'muteAll', 'open', 'search', 'dedupe', 'sleepNow', 'undo', 'focus', 'space', 'capture'].includes(m.cmd)) {
      const r = await DO[m.cmd](m.args || {}).catch((e) => ({ error: String((e && e.message) || e) }));
      post({ type: 'result', id: m.id, result: r });
    }
  });
  port.onDisconnect.addListener(() => {
    port = null; surf = { connected: false, state: null }; tell({ type: 'surf', surf });
    if (cfg.bridge) retryTimer = setTimeout(connect, Math.min(60000, 3000 * 2 ** retry++));
  });
}
function disconnect() { clearTimeout(retryTimer); if (port) { port.disconnect(); port = null; } surf = { connected: false, state: null }; tell({ type: 'surf', surf }); }
let pushTimer = 0, pushed = '';
function changed() { tell({ type: 'tabs' }); if (surf.connected && !pushTimer) pushTimer = setTimeout(() => { pushTimer = 0; pushTabs(); }, 400); }
async function pushTabs() {
  const tabs = (await DO.tabs()).filter((t) => M.isWeb(t.url)).sort((a, b) => b.last - a.last).slice(0, 300);
  const m = { type: 'tabs', tabs: tabs.map(({ id, title, url, active, audible, muted, discarded, space }) => ({ id, title: title.slice(0, 200), url: url.slice(0, 1000), active, audible, muted, discarded, space })), spaces, focusUntil: cfg.focusUntil }, now = JSON.stringify(m);
  if (now !== pushed && post(m)) pushed = now; // nothing new for SurfBar: nothing sent
}
