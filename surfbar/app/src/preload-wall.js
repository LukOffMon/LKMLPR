'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wall', {
  onSettings: (cb) => ipcRenderer.on('wall:settings', (_e, v) => cb(v)),
  onPause: (cb) => ipcRenderer.on('wall:pause', (_e, v) => cb(v)),
});
