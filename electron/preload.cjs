const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('facet', {
  platform: process.platform,
  saveImage: (data, filename) => ipcRenderer.invoke('facet:save-image', data, filename),
  ai: {
    status: () => ipcRenderer.invoke('facet:ai-status'),
    edit: (payload) => ipcRenderer.invoke('facet:ai-edit', payload),
    plan: (payload) => ipcRenderer.invoke('facet:ai-plan', payload),
    image: (payload) => ipcRenderer.invoke('facet:ai-image', payload),
    settings: () => ipcRenderer.invoke('facet:ai-settings-get'),
    saveSettings: (input) => ipcRenderer.invoke('facet:ai-settings-save', input),
    clearSettings: () => ipcRenderer.invoke('facet:ai-settings-clear'),
  },
  phone: {
    start: () => ipcRenderer.invoke('facet:phone-start'),
    poll: (code) => ipcRenderer.invoke('facet:phone-poll', code),
    stop: (code) => ipcRenderer.invoke('facet:phone-stop', code),
  },
});
