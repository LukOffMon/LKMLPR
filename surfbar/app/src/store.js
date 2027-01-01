// Settings + data persistence (atomic JSON writes, validated on load).
'use strict';
const fs = require('fs');
const path = require('path');
const { PIC } = require('./gallery-store');
const { migrateLook, sanitizeOs, OS_DEFAULTS } = require('./renderer/os.js');
const { BROWSER_IDS } = require('./browser.js');
const { ENGINES, GADGETS, PROFILE_KEYS, PROFILE_MAX, profileName, norm } = require('./renderer/core.js');
const X = require('./renderer/extras.js');

const DEFAULTS = Object.freeze({
  accent: '#3d8bff',
  radius: 60,
  dockSize: 80,
  magnification: 1.8,
  opacity: 82,
  theme: 'dark',
  position: 'bottom',
  showSeconds: true,
  clock24: false,
  widgets: ['search', 'toggles', 'volume', 'start', 'apps', 'tray', 'clock', 'system', 'screentime', 'weather', 'media'],
  dockToggles: ['wifi', 'bluetooth', 'mute', 'awake'],
  pinned: [],
  pinnedSeeded: false,
  city: { name: 'Ciudad de México', lat: 19.4326, lon: -99.1332 },
  units: 'c',
  worldCity: 'tokio',
  hotkey: 'Alt+Space',
  hideTaskbar: false,
  launchAtLogin: true,
  autoHideFullscreen: true,
  showRunning: true,
  searchEngine: 'google',
  browser: 'firefox',
  webBookmarks: true, // the search also finds your browser's bookmarks
  webHistory: false, // and the pages you visited, only if you ask for it
  recent: [],
  firstRun: true,
  winKey: true,
  taskbarAsked: false,
  pinsImported: false,
  clipboardHistory: false,
  countdown: { title: 'Año nuevo', date: '' },
  fxPair: 'USD-MXN',
  waterGoal: 8,
  waterEvery: 60,
  breakEvery: 50,
  remindWater: false,
  remindBreaks: false,
  downloadNotices: true,
  displayId: 0,
  autoHideDock: false,
  dockStyle: 'floating',
  reduceMotion: false,
  compact: false,
  accentFromWindows: false,
  shortcuts: true,
  wallpaper: { enabled: false, style: 'waves', pic: '', clock: true, speed: 1, battery: true, viz: false, vizStyle: 'bars' },
  wallColors: false,
  perfMode: 'auto', autoClean: 'off',
  wallPalette: null,
  glass: true,
  glassBlur: 50, // 50 = the 22 px it always had
  glassShine: 30,
  iconStyle: 'normal',
  windowPreviews: true,
  gadgetsShown: true,
  gadgetLock: false,
  gadgetSnap: true,
  gadgetOpacity: 94,
  textScale: 100,
  highContrast: false,
  trayHost: true,
  winNumbers: true,
  liquid: true,
  trayMigrated: false,
  settingsMigrated: false,
  profiles: [],
  desktopCanvas: true,
  os: OS_DEFAULTS,
  ...X.OPT_DEFAULTS,
});

const APPEARANCE_KEYS = ['accent', 'radius', 'dockSize', 'magnification', 'opacity', 'theme', 'position', 'dockGap', 'dockPlate', 'dockMaterial', 'liquidEdge', 'solidMax', 'appLabels', 'ownCss', 'dockFont', 'iconSpace', 'iconShape', 'iconGray', 'runMark', 'magReach'];

const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function sanitize(s) {
  const o = { ...DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  o.accent = /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent.toLowerCase() : DEFAULTS.accent;
  o.radius = num(o.radius, 0, 100, DEFAULTS.radius);
  o.dockSize = num(o.dockSize, 40, 100, DEFAULTS.dockSize);
  o.magnification = num(o.magnification, 1, 3, DEFAULTS.magnification);
  o.opacity = num(o.opacity, 30, 100, DEFAULTS.opacity);
  o.theme = ['dark', 'light', 'auto'].includes(o.theme) ? o.theme : 'dark';
  o.dockStyle = o.dockStyle === 'docked' ? 'docked' : 'floating';
  const wp = o.wallpaper && typeof o.wallpaper === 'object' ? o.wallpaper : {};
  o.wallpaper = { enabled: !!wp.enabled, style: ['photo', 'gallery', 'waves', 'aurora', 'particles', 'gradient', 'snow', 'mountains', 'stars'].includes(wp.style) && (wp.style !== 'gallery' || PIC.test(wp.pic || '')) ? wp.style : 'waves', pic: PIC.test(wp.pic || '') ? wp.pic : '', clock: wp.clock !== false, speed: num(wp.speed, 0.25, 3, 1), battery: wp.battery !== false, viz: !!wp.viz, vizStyle: ['bars', 'mirror', 'wave', 'tide', 'dots', 'ring', 'contour', 'horizon', 'eyes'].includes(wp.vizStyle) ? wp.vizStyle : 'bars' };
  // colors taken from the Windows wallpaper: accent + tinted dock and panels
  o.wallColors = !!o.wallColors;
  if (!['auto', 'light', 'full'].includes(o.perfMode)) o.perfMode = 'auto';
  if (!['off', 'weekly', 'monthly'].includes(o.autoClean)) o.autoClean = 'off';
  const pal = o.wallPalette, trip = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);
  o.wallPalette = pal && typeof pal === 'object' && /^#[0-9a-f]{6}$/i.test(pal.accent) && trip(pal.surface) && trip(pal.panel) ? { accent: pal.accent.toLowerCase(), surface: pal.surface.slice(), panel: pal.panel.slice() } : null;
  o.glass = o.glass !== false;
  o.glassBlur = num(o.glassBlur, 0, 100, DEFAULTS.glassBlur);
  o.glassShine = num(o.glassShine, 0, 100, DEFAULTS.glassShine);
  o.iconStyle = ['normal', 'glass', 'tint', 'dark'].includes(o.iconStyle) ? o.iconStyle : 'normal';
  o.windowPreviews = o.windowPreviews !== false;
  o.downloadNotices = o.downloadNotices !== false;
  o.gadgetsShown = o.gadgetsShown !== false;
  o.gadgetSnap = o.gadgetSnap !== false;
  o.gadgetOpacity = num(o.gadgetOpacity, 40, 100, DEFAULTS.gadgetOpacity);
  o.textScale = num(o.textScale, 80, 150, DEFAULTS.textScale);
  o.displayId = typeof o.displayId === 'number' && isFinite(o.displayId) ? o.displayId : 0;
  o.position = ['bottom', 'top', 'left', 'right'].includes(o.position) ? o.position : 'bottom';
  o.units = o.units === 'f' ? 'f' : 'c';
  for (const k of ['webBookmarks', 'webHistory', 'showSeconds', 'clock24', 'hideTaskbar', 'launchAtLogin', 'autoHideFullscreen', 'showRunning', 'pinnedSeeded', 'firstRun', 'winKey', 'taskbarAsked', 'pinsImported', 'clipboardHistory', 'remindWater', 'remindBreaks', 'autoHideDock', 'reduceMotion', 'compact', 'accentFromWindows', 'shortcuts', 'gadgetLock', 'highContrast', 'trayMigrated', 'settingsMigrated']) o[k] = !!o[k];
  o.trayHost = o.trayHost !== false;
  o.desktopCanvas = o.desktopCanvas !== false;
  o.os = sanitizeOs(o.os);
  o.winNumbers = o.winNumbers !== false;
  o.liquid = o.liquid !== false;
  o.countdown = o.countdown && typeof o.countdown.title === 'string' ? { title: o.countdown.title.slice(0, 40), date: /^\d{4}-\d{2}-\d{2}$/.test(o.countdown.date) ? o.countdown.date : '' } : { ...DEFAULTS.countdown };
  o.fxPair = /^[A-Z]{3}-[A-Z]{3}$/.test(o.fxPair) ? o.fxPair : DEFAULTS.fxPair;
  o.waterGoal = num(o.waterGoal, 1, 20, DEFAULTS.waterGoal);
  o.waterEvery = num(o.waterEvery, 15, 240, DEFAULTS.waterEvery);
  o.breakEvery = num(o.breakEvery, 15, 180, DEFAULTS.breakEvery);
  o.widgets = Array.isArray(o.widgets) ? [...new Set(o.widgets.filter((w) => typeof w === 'string' && w !== 'firefox'))] : DEFAULTS.widgets.slice();
  // 1.6: the real system tray replaces "peek at the Windows tray". Added once, next to the clock; removing it sticks.
  if (!o.trayMigrated) {
    o.trayMigrated = true;
    if (!o.widgets.includes('tray')) { const i = o.widgets.indexOf('clock'); o.widgets.splice(i >= 0 ? i : o.widgets.length, 0, 'tray'); }
  }
  // 1.11: a gear on the dock so Settings is one click away. Added once, at the end; removing it sticks.
  if (!o.settingsMigrated) { o.settingsMigrated = true; if (!o.widgets.includes('settings')) o.widgets.push('settings'); }
  // 3.2: the bar's own minimize/maximize/close sat right above the app's. Off once; turning them back on sticks.
  if (!o.barButtonsMigrated) { o.barButtonsMigrated = true; o.os.barButtons = false; }
  // keys saved by a broken control (1.10's bar-style picker wrote one named "undefined")
  for (const k of ['undefined', 'null']) Reflect.deleteProperty(o, k);
  o.dockToggles = Array.isArray(o.dockToggles) ? [...new Set(o.dockToggles.filter((w) => typeof w === 'string'))].slice(0, 8) : DEFAULTS.dockToggles.slice();
  o.pinned = Array.isArray(o.pinned) ? o.pinned.filter((p) => p && typeof p.name === 'string' && (p.lnk || p.appId || p.target)).slice(0, 40) : [];
  o.recent = Array.isArray(o.recent) ? o.recent.filter((r) => typeof r === 'string').slice(0, 8) : [];
  if (!o.city || typeof o.city.lat !== 'number' || typeof o.city.lon !== 'number') o.city = { ...DEFAULTS.city };
  o.hotkey = typeof o.hotkey === 'string' && o.hotkey.length < 40 ? o.hotkey : DEFAULTS.hotkey;
  o.searchEngine = Object.hasOwn(ENGINES, o.searchEngine) ? o.searchEngine : 'google';
  o.browser = o.browser === 'system' || BROWSER_IDS.includes(o.browser) ? o.browser : 'firefox';
  delete o.marea; // the Firefox extension, removed in 2.3
  o.profiles = sanitizeProfiles(o.profiles);
  return migrateLook(X.cleanOptions(o));
}

// Profiles: [{ name, s }] where s holds only PROFILE_KEYS, each value checked by the same rules as the live
// settings (a hand-edited or old profile can never apply a broken value).
function sanitizeProfiles(list) {
  if (!Array.isArray(list)) return [];
  const out = [], seen = new Set();
  for (const p of list) {
    if (!p || typeof p !== 'object' || !p.s || typeof p.s !== 'object' || Array.isArray(p.s)) continue;
    const name = profileName(p.name);
    if (!name || seen.has(norm(name))) continue;
    const given = PROFILE_KEYS.filter((k) => p.s[k] !== undefined);
    const picked = {}; for (const k of given) picked[k] = p.s[k];
    // migrations already ran for the live settings: a profile's widgets must come back exactly as saved
    const clean = sanitize({ ...picked, trayMigrated: true, settingsMigrated: true, barButtonsMigrated: true });
    const s = {}; for (const k of given) s[k] = clean[k];
    seen.add(norm(name));
    out.push({ name, s });
  }
  return out.slice(-PROFILE_MAX);
}

// Desktop gadgets: [{ id, type, x, y, size, top, opts }] (positions in DIP, opts is small per-gadget state).
function sanitizeGadgets(list) {
  if (!Array.isArray(list)) return [];
  const out = [], ids = new Set();
  for (const g of list) {
    if (!g || typeof g !== 'object' || !GADGETS[g.type]) continue;
    let id = typeof g.id === 'string' && /^[\w-]{1,40}$/.test(g.id) ? g.id : Math.random().toString(36).slice(2, 10);
    while (ids.has(id)) id += 'x';
    ids.add(id);
    let opts = g.opts && typeof g.opts === 'object' && !Array.isArray(g.opts) ? g.opts : {};
    try { if (JSON.stringify(opts).length > 20000) opts = {}; } catch { opts = {}; }
    out.push({ id, type: g.type, x: typeof g.x === 'number' && isFinite(g.x) ? Math.round(g.x) : 0, y: typeof g.y === 'number' && isFinite(g.y) ? Math.round(g.y) : 0, size: ['s', 'm', 'l'].includes(g.size) ? g.size : 'm', top: !!g.top, opts });
    if (out.length >= 40) break;
  }
  return out;
}

class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    this.fallback = fallback;
    this.data = fallback();
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run or corrupt: defaults */ }
    this.timer = null; this.pending = Promise.resolve(); this.version = 0;
  }
  save(now) {
    clearTimeout(this.timer);
    const version = ++this.version;
    if (now) {
      try {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
        fs.renameSync(tmp, this.file);
        return true;
      } catch (e) { console.error('save failed', this.file, e.message); return false; }
    }
    this.timer = setTimeout(() => {
      this.pending = this.pending.then(async () => {
        const tmp = this.file + '.pending';
        await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
        await fs.promises.writeFile(tmp, JSON.stringify(this.data, null, 1));
        // A newer save (including quit) wins even if the disk was slow.
        if (version === this.version) await fs.promises.rename(tmp, this.file);
      }).catch(e => console.error('save failed', this.file, e.message));
    }, 400);
  }
}

// Time measured per project: { on: the one running, since, log: { name: { 'YYYY-MM-DD': seconds } } }
function cleanWork(w) {
  const log = Object.create(null); let n = 0;
  if (w && w.log && typeof w.log === 'object') for (const [name, days] of Object.entries(w.log)) {
    if (!name || name.length > 40 || !days || typeof days !== 'object' || ++n > 100) continue;
    log[name] = Object.fromEntries(Object.entries(days).filter(([d, s]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof s === 'number' && s >= 0 && s <= 864000));
  }
  const on = w && typeof w.on === 'string' && typeof w.since === 'number' && w.since > 0 && w.since <= Date.now() ? w.on.slice(0, 40) : '';
  return { on, since: on ? w.since : 0, log: { ...log } };
}
const cleanAlarms = (l) => (Array.isArray(l) ? l : []).filter((a) => a && typeof a.at === 'number' && isFinite(a.at) && typeof a.text === 'string').slice(0, 100).map((a) => ({ at: a.at, text: a.text.slice(0, 200) }));

function createStore(dir) {
  const settingsFile = new JsonFile(path.join(dir, 'settings.json'), () => ({}));
  settingsFile.data = sanitize(settingsFile.data);
  const dataFile = new JsonFile(path.join(dir, 'data.json'), () => ({}));
  const d = dataFile.data;
  d.events = Array.isArray(d.events) ? d.events : [];
  d.notes = typeof d.notes === 'string' ? d.notes : '';
  d.screen = d.screen && typeof d.screen === 'object' ? d.screen : {};
  d.taskbar = d.taskbar && typeof d.taskbar === 'object' ? d.taskbar : null;
  d.todos = Array.isArray(d.todos) ? d.todos : [];
  d.water = d.water && typeof d.water === 'object' ? d.water : { date: '', count: 0 };
  d.focus = d.focus && typeof d.focus === 'object' ? d.focus : { date: '', count: 0 };
  d.usage = d.usage && typeof d.usage === 'object' && !Array.isArray(d.usage) ? d.usage : {};
  d.organizeLog = Array.isArray(d.organizeLog) ? d.organizeLog : [];
  d.gadgets = sanitizeGadgets(d.gadgets);
  d.careHistory = Array.isArray(d.careHistory) ? d.careHistory.slice(0, 10) : [];
  d.work = cleanWork(d.work); d.alarms = cleanAlarms(d.alarms);
  d.snippets = Array.isArray(d.snippets) ? d.snippets.filter((x) => typeof x === 'string').slice(0, 50) : [];
  return {
    get settings() { return settingsFile.data; },
    setSettings(patch) {
      settingsFile.data = sanitize({ ...settingsFile.data, ...patch });
      settingsFile.save();
      return settingsFile.data;
    },
    resetAll() {
      settingsFile.data = sanitize({ pinsImported: true, pinnedSeeded: true, firstRun: false, taskbarAsked: true });
      settingsFile.save(true);
      return settingsFile.data;
    },
    replaceAll(settings, data) {
      settingsFile.data = sanitize(settings);
      settingsFile.save(true);
      if (data && typeof data === 'object') {
        for (const k of ['events', 'todos', 'snippets']) if (Array.isArray(data[k])) dataFile.data[k] = data[k];
        if (typeof data.notes === 'string') dataFile.data.notes = data.notes;
        if (data.usage && typeof data.usage === 'object') dataFile.data.usage = data.usage;
        if (data.work) dataFile.data.work = cleanWork(data.work);
        if (Array.isArray(data.alarms)) dataFile.data.alarms = cleanAlarms(data.alarms);
        if (Array.isArray(data.gadgets)) dataFile.data.gadgets = sanitizeGadgets(data.gadgets);
        dataFile.save(true);
      }
      return settingsFile.data;
    },
    resetAppearance() {
      const p = {}; for (const k of APPEARANCE_KEYS) p[k] = DEFAULTS[k];
      return this.setSettings(p);
    },
    data: dataFile.data,
    saveData(now) { return dataFile.save(now); },
    flush() { settingsFile.save(true); dataFile.save(true); },
  };
}

// Journal before switching plans. Keep the journal if recovery fails so the next launch can retry.
function turboController(store, plans, activate, high, pause) {
  let enabled = false, chain = Promise.resolve();
  async function change(on) {
    if (on && enabled) return true;
    if (on && store.data.turboPlan && !await change(false)) return false;
    if (on) {
      const info = await plans();
      if (info.active && info.active !== high && info.plans.some(p => p.guid === high)) {
        store.data.turboPlan = info.active;
        if (!store.saveData(true)) { delete store.data.turboPlan; return false; }
        if (!await activate(high)) { await change(false); return false; }
      }
    } else if (store.data.turboPlan) {
      if (!await activate(store.data.turboPlan)) return false;
      delete store.data.turboPlan; store.saveData(true);
    }
    if (enabled !== on) { enabled = on; pause(on); }
    return true;
  }
  return { get enabled() { return enabled; }, set(on) { chain = chain.catch(() => false).then(() => change(!!on)); return chain; } };
}

module.exports = { turboController, createStore, cleanWork, cleanAlarms, sanitize, sanitizeGadgets, DEFAULTS };
