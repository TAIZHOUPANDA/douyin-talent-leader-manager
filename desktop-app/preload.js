'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  login: () => ipcRenderer.invoke('login'),
  hideLogin: () => ipcRenderer.invoke('hide-login'),
  checkLogin: () => ipcRenderer.invoke('check-login'),
  grabGoods: () => ipcRenderer.invoke('grab-goods'),
  recognize: (uid, productId) => ipcRenderer.invoke('recognize', uid, productId),
  submit: (payload) => ipcRenderer.invoke('submit', payload),
  onLog: (callback) => ipcRenderer.on('log', (event, message) => callback(message))
});
