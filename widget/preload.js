'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('screensense', {
  getInitialState: () => ipcRenderer.invoke('widget:initial-state'),
  setCollapsed: (collapsed) => ipcRenderer.invoke('widget:collapse', { collapsed }),
  setPaused: (paused) => ipcRenderer.invoke('tracking:pause', { paused }),
  openDataFolder: () => ipcRenderer.invoke('data:open-folder'),
  quit: () => ipcRenderer.invoke('app:quit'),
  onStatsUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('stats:update', listener);
    return () => ipcRenderer.removeListener('stats:update', listener);
  }
});
