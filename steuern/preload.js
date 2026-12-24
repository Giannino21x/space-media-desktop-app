// Preload of the two windows of «Computer steuern» (steuern/ui) — window.spaceSteuern. Local pages only; steuern.js
// checks the sender of every call.
const { contextBridge, ipcRenderer } = require('electron');

const abo = (kanal) => (callback) => { ipcRenderer.on(kanal, (_event, daten) => callback(daten)); };

contextBridge.exposeInMainWorld('spaceSteuern', {
  bereit: () => ipcRenderer.invoke('steuern:bereit'),
  flaechen: (rects) => ipcRenderer.invoke('steuern:flaechen', rects),
  /** 'stopp' | 'weiter' | 'ja' | 'nein'; `id` = the question the click belongs to */
  taste: (was, id) => ipcRenderer.invoke('steuern:taste', { was, id }),
  onLage: abo('steuern:lage'),
  onMarken: abo('steuern:marken'),
});
