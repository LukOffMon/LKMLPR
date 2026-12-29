'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wall', {
  onSettings: (cb) => ipcRenderer.on('wall:settings', (_e, v) => cb(v)),
  onSong: (cb) => ipcRenderer.on('wall:song', (_e, v) => cb(v && typeof v === 'object' ? v : null)),
  onPause: (cb) => ipcRenderer.on('wall:pause', (_e, v) => cb(v)),
  // infinite desktop: how far the windows slid, so the scene slides along
  onPan: (cb) => ipcRenderer.on('wall:pan', (_e, v) => cb(v && typeof v === 'object' ? { x: v.x | 0, y: v.y | 0 } : { x: 0, y: 0 })),
  // your Windows wallpaper as base64 JPEG (style «Tu fondo»)
  onImage: (cb) => ipcRenderer.on('wall:image', (_e, v) => cb(typeof v === 'string' ? v : null)),
});
