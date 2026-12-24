// Preload of the marks («Computer steuern», steuern/ui) — window.spaceSteuern. A local page that only draws.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('spaceSteuern', {
  onMarken: (callback) => { ipcRenderer.on('steuern:marken', (_event, daten) => callback(daten)); },
});
