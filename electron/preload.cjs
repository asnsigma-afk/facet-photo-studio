const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('facet', {
  platform: process.platform,
  saveImage: (data, filename) => ipcRenderer.invoke('facet:save-image', data, filename),
  ai: {
    status: () => ipcRenderer.invoke('facet:ai-status'),
    edit: (payload) => ipcRenderer.invoke('facet:ai-edit', payload),
  },
});
