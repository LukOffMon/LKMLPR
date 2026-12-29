'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (cb) => { const f = (_e, v) => cb(v); ipcRenderer.on(ch, f); return () => ipcRenderer.removeListener(ch, f); };

// A gadget sees a small slice of SurfBar: live state, its own record, shared data and a few web answers.
contextBridge.exposeInMainWorld('surf', {
  demo: false,
  getState: inv('state:get'),
  setData: inv('data:set'),
  onSettings: on('settings'), onTick: on('tick'), onMedia: on('media'), onSong: on('song'), onSense: on('sense'), songNow: inv('song:now'), onData: on('data'), onRecord: on('gadget:record'),
  gadget: { get: inv('gadget:get'), set: inv('gadget:set'), menu: inv('gadget:menu'), pickFolder: inv('gadget:pickFolder'), photo: inv('gadget:photo'), folder: inv('gadget:folder'), open: inv('gadget:reveal'), add: inv('gadget:add') },
  net: { weather: inv('net:weather') },
  sys: { media: inv('sys:media'), command: inv('sys:command') },
  liquid: { state: inv('liquid:state'), cmd: inv('liquid:cmd') }, onLiquid: on('liquid'),
  apps: { launch: inv('apps:launch'), icon: inv('apps:icon') },
  disks: inv('disks:list'),
  island: { pill: (r) => ipcRenderer.send('island:pill', r), onOver: on('island:over'), onTimer: on('island:timer') },
  copy: inv('clip:write'), notify: inv('notify'), openPanel: inv('gadget:openPanel'),
  reportError: (m) => ipcRenderer.send('renderer:error', String(m)),
});
