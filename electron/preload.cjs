'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function sendAction(payload) {
  ipcRenderer.send('beats-desktop:action', payload);
}

contextBridge.exposeInMainWorld('beatsDesktop', {
  platform: process.platform,
  isElectron: true,
  postMessage(rawOrObj) {
    if (typeof rawOrObj === 'string') {
      try {
        sendAction(JSON.parse(rawOrObj));
      } catch {
        // Ignore malformed message
      }
      return;
    }
    if (rawOrObj && typeof rawOrObj === 'object') {
      sendAction(rawOrObj);
    }
  },
  setMode(mode) {
    sendAction({ action: 'setMode', mode });
  },
  setTheme(theme) {
    sendAction({ action: 'setTheme', theme });
  },
  beginDrag() {
    sendAction({ action: 'beginDrag' });
  },
  minimize() {
    sendAction({ action: 'minimize' });
  },
  toggleMaximize() {
    sendAction({ action: 'toggleMaximize' });
  },
  close() {
    sendAction({ action: 'close' });
  },
  quit() {
    sendAction({ action: 'quit' });
  },
  onWindowMaximized(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, isMaximized) => callback(Boolean(isMaximized));
    ipcRenderer.on('beats-desktop:maximized', listener);
    return () => ipcRenderer.removeListener('beats-desktop:maximized', listener);
  },
});
