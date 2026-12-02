'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  login: () => ipcRenderer.invoke('login'),
  hideLogin: () => ipcRenderer.invoke('hide-login'),
  checkLogin: () => ipcRenderer.invoke('check-login'),
  grabGoods: () => ipcRenderer.invoke('grab-goods'),
  recognize: (uid, productId) => ipcRenderer.invoke('recognize', uid, productId),
  submit: (payload) => ipcRenderer.invoke('submit', payload),
  loadPreset: () => ipcRenderer.invoke('load-preset'),
  savePreset: (preset) => ipcRenderer.invoke('save-preset', preset),
  exportPreset: (preset) => ipcRenderer.invoke('export-preset', preset),
  importPreset: () => ipcRenderer.invoke('import-preset'),
  leaderFetch: (code) => ipcRenderer.invoke('leader-fetch', code),
  leaderApply: (payload) => ipcRenderer.invoke('leader-apply', payload),
  onLog: (callback) => ipcRenderer.on('log', (event, message) => callback(message))
});
