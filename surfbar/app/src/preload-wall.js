'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wall', {
  onSettings: (cb) => ipcRenderer.on('wall:settings', (_e, v) => cb(v)),
  onPause: (cb) => ipcRenderer.on('wall:pause', (_e, v) => cb(v)),
  // your Windows wallpaper as base64 JPEG (style «Tu fondo»)
  onImage: (cb) => ipcRenderer.on('wall:image', (_e, v) => cb(typeof v === 'string' ? v : null)),
});
