'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (cb) => { const f = (_e, v) => cb(v); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); };

contextBridge.exposeInMainWorld('surf', {
  demo: false,
  getState: inv('state:get'),
  setSettings: inv('settings:set'),
  resetSettings: inv('settings:reset'),
  setData: inv('data:set'),
  onSettings: on('settings'), onTick: on('tick'), onMedia: on('media'), onSong: on('song'), songNow: inv('song:now'), songRetry: inv('song:retry'), onSense: on('sense'), islandTimer: (v) => ipcRenderer.send('island:timer', v), onFlash: on('flash'), onPanel: on('panel:open'), onPanelToggle: on('panel:toggle'),
  onBlur: on('win:blur'), onToast: on('toast'), onHotkey: on('hotkey'), onShelf: on('shelf'), onDownload: on('download'), onClip: on('clip'), onUpdateProgress: on('update:progress'), installUpdate: inv('update:install'),
  onMouseAt: on('mouse:at'),
  mouseAreas: rects => ipcRenderer.send('mouse:areas', rects),
  tickView: view => ipcRenderer.send('tick:view', view),
  ignoreMouse: (v) => ipcRenderer.send('mouse:ignore', !!v),
  focus: () => ipcRenderer.send('win:focus'),
  release: () => ipcRenderer.send('win:release'),
  ready: () => ipcRenderer.send('renderer:ready'),
  reportError: (m) => ipcRenderer.send('renderer:error', String(m)),
  apps: { importTaskbar: inv('apps:importTaskbar'), list: inv('apps:list'), launch: inv('apps:launch'), openWith: inv('apps:openWith'), icon: inv('apps:icon'), focus: inv('apps:focus'), close: inv('apps:close'), fromPath: inv('apps:fromPath'), pick: inv('apps:pick') },
  files: { drag: inv('x:dragOut'), recent: inv('files:recent'), search: inv('files:search'), thumb: inv('files:thumb'), open: inv('files:open'), reveal: inv('files:reveal'), pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } } },
  sys: { brightness: inv('sys:brightness'), displays: inv('sys:displays'), accent: inv('sys:accent'), power: inv('sys:power'), peekTaskbar: inv('sys:peekTaskbar'), volume: inv('sys:volume'), mute: inv('sys:mute'), media: inv('sys:media'), seek: inv('sys:seek'), nextLang: inv('sys:nextLang'), toggles: inv('sys:toggles'), toggle: inv('sys:toggle'), command: inv('sys:command') },
  net: { air: inv('net:air'), ping: inv('net:ping'), ip: inv('net:ip'), weather: inv('net:weather'), geocode: inv('net:geocode'), rates: inv('net:rates'), update: inv('net:update') },
  openUrl: inv('open:url'), copy: inv('clip:write'), clipRead: inv('clip:read'), clipHistory: inv('clip:history'), clipClear: inv('clip:clear'), notify: inv('notify'), importCalendar: inv('calendar:import'),
  menuApp: inv('menu:app'), menuDock: inv('menu:dock'), menuWidget: inv('menu:widget'), hide: inv('app:hide'),
  onGlass: on('glass'),
  gallery: { mine: inv('gallery:mine'), add: inv('gallery:add'), art: inv('gallery:art'), remove: inv('gallery:remove') }, onGalleryNeed: on('gallery:need'),
  care: {
    progress: on('care:progress'), cancel: inv('care:cancel'), large: inv('care:large'), show: inv('care:show'),
    state: inv('care:state'), metrics: inv('care:metrics'), turbo: inv('care:turbo'), change: inv('care:change'), undo: inv('care:undo'),
    tweaks: inv('tweaks:get'), setTweak: inv('tweaks:set'), flushDns: inv('fix:dns'), restartExplorer: inv('fix:explorer'), scan: inv('clean:scan'), clean: inv('clean:run'), startup: inv('startup:list'), setStartup: inv('startup:set'), procs: inv('procs:top'), closeProc: inv('procs:close'), plans: inv('power:plans'), setPlan: inv('power:set'), disks: inv('disks:list'), usb: inv('usb:list'), eject: inv('usb:eject') },
  gadgets: { list: inv('gadgets:list'), add: inv('gadget:add'), remove: inv('gadget:remove'), clear: inv('gadget:clear'), resize: inv('gadget:resize'), theme: inv('gadgets:theme'), replace: inv('gadgets:replace') }, onData: on('data'),
  claude: { usage: inv('claude:usage') }, onCliRun: on('cli:run'),
  web: { open: inv('web:open'), list: inv('web:list'), search: inv('web:search') },
  os: inv('os:do'), // 3.0: Archivos, full-screen views, tiling, looks (os.js)
  desk: { plan: inv('desk:plan'), organize: inv('desk:organize'), undo: inv('desk:undo'), canUndo: inv('desk:canUndo'), view: inv('desk:view'), setView: inv('desk:setView'), resetView: inv('desk:resetView') },
  canvas: { list: inv('canvas:list'), center: inv('canvas:center'), go: inv('canvas:go') }, onCanvas: on('canvas'),
  usageBump: inv('usage:bump'), usageGet: inv('usage:get'), snippetsSet: inv('snippets:set'), onPinnedActivate: on('pinned:activate'),
  // 1.6: system tray of other apps, sound devices + mixer, devices, graphics, printers, network
  tray: { list: inv('tray:list'), click: inv('tray:click') }, onTray: on('tray'),
  audio: { devices: inv('audio:devices'), setDefault: inv('audio:default'), mixer: inv('audio:mixer'), mixerSet: inv('audio:mixerSet'), mic: inv('mic:volume') },
  devices: { list: inv('devices:list'), props: inv('devices:props'), open: inv('devices:open'), bluetooth: inv('bt:list'), gpus: inv('gpu:list'), gpuTools: inv('gpu:tools'), printers: inv('printers:list'), setPrinter: inv('printers:default'), printerQueue: inv('printers:queue') },
  network: { info: inv('net:info'), wifi: inv('wifi:list'), connect: inv('wifi:connect'), disconnect: inv('wifi:disconnect') },
  // Liquid: SurfBar's music player (lukoffmon.github.io/LiquidBrush)
  liquid: { state: inv('liquid:state'), cmd: inv('liquid:cmd'), home: inv('liquid:home'), playlist: inv('liquid:playlist'), search: inv('liquid:search'), queue: inv('liquid:queue'), jump: inv('liquid:jump'), playNext: inv('liquid:playNext'), unqueue: inv('liquid:unqueue'), favorite: inv('liquid:favorite'), playTrack: inv('liquid:playTrack'), playPlaylist: inv('liquid:playPlaylist'), playSearch: inv('liquid:playSearch'), open: inv('liquid:open'), connect: inv('liquid:connect'), sync: inv('liquid:sync'), disconnect: inv('liquid:disconnect') }, onLiquid: on('liquid'),
  backup: { list: inv('backup:list'), now: inv('backup:now'), restore: inv('backup:restore') },
  known: inv('known'), forget: inv('known:forget'), putBack: inv('known:putBack'), powerIn: inv('power:in'), onPowerSoon: on('power:soon'),
  dataExport: inv('data:export'), dataImport: inv('data:import'), dataResetAll: inv('data:resetAll'), diagnostics: inv('app:diagnostics'), openLog: inv('app:openLog'), changelog: inv('app:changelog'),
});
