const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('facet', {
  platform: process.platform,
  saveImage: (data, filename) => ipcRenderer.invoke('facet:save-image', data, filename),
});
