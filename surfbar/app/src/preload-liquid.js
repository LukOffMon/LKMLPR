'use strict';
const { contextBridge, ipcRenderer } = require('electron');
// The hidden Liquid audio window only plays what SurfBar tells it and reports back.
contextBridge.exposeInMainWorld('liquidHost', {
  onCmd: (cb) => ipcRenderer.on('liquid:audio', (_e, v) => cb(v)),
  emit: (evt) => ipcRenderer.send('liquid:evt', evt),
});
