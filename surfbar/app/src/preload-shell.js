'use strict';
// Archivos, the top bar and the full-screen views. They can only call SurfBar's own "x:" channels and the few below.
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const OK = /^(x:[a-z:A-Z]+|apps:list|apps:launch|apps:icon|apps:focus|apps:close|state:get|sys:volume|sys:mute|sys:media|sys:command|net:weather|usage:get|usage:bump|liquid:cmd)$/;
const EV = /^(x:[a-z:A-Z]+|settings|tick|media|liquid|toast)$/;
contextBridge.exposeInMainWorld('shellApi', {
  call: (ch, ...a) => (OK.test(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error('channel'))),
  on: (ch, cb) => { if (EV.test(ch)) ipcRenderer.on(ch, (_e, v) => cb(v)); },
  drag: (paths) => ipcRenderer.send('x:drag', paths),
  pathOf: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  error: (m) => ipcRenderer.send('renderer:error', String(m)),
});
