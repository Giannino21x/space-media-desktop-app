// What may load in the app window. Only the app's own pages stay inside — exact origin, the same rule the bridges use
// (connectorOrigin): a prefix check let https://app.space-media.ch.evil.com and, in the packaged build,
// http://localhost into the frameless window. Everything else opens in the system browser. Pure, tested in
// fenster.test.js; main.js hangs the handlers on the window.

const { connectorOrigin } = require('./connector');

// A new window of the app's own origin (target="_blank", window.open) starts hidden (01.12.2026): a link to a file
// (export routes answer with Content-Disposition: attachment) never commits a page, and the window used to stay empty
// and white next to Electron's Save dialog. main.js kindFenster shows it once a real page commits, closes it when it
// only carried a download (herunterladen.js), and after a while if nothing came.
// plugins: Chromium's PDF viewer, for a PDF the server sends inline (without it the window stays grey and empty).
const KIND_FENSTER = Object.freeze({ show: false, autoHideMenuBar: true, webPreferences: Object.freeze({ plugins: true }) });

// window.open('') opens the window inside the click and sets the address after a fetch (chat attachments, company
// files): it reaches the handler as about:blank. It used to go to the system browser as an empty tab.
const leer = (url) => !url || url === 'about:blank';

/** A call from the page itself, never from a frame inside it (an embedded page has no bridge today, and gets none by accident) */
const vomHauptrahmen = (event) => !!event.senderFrame && !!event.sender && event.senderFrame === event.sender.mainFrame;

/** The app's own page a call comes from (its origin), else null: the origin of the asking frame, never of the page's arguments */
function seitenHerkunft(event, { allowed, isDev }) {
  return vomHauptrahmen(event) ? connectorOrigin(event.senderFrame.url, { allowed, isDev }) : null;
}

/** `ipcMain.on` that hears only the app's own page */
const hoerenAufSeite = (ipcMain, herkunft) => (kanal, fn) => ipcMain.on(kanal, (event, ...args) => { if (herkunft(event)) fn(event, ...args); });

function fensterWache({ allowed, isDev, openExternal }) {
  const imFenster = (url) => connectorOrigin(url, { allowed, isDev }) !== null;
  return {
    imFenster,
    // webContents.setWindowOpenHandler
    oeffnen({ url }) {
      if (imFenster(url) || leer(url)) return { action: 'allow', overrideBrowserWindowOptions: KIND_FENSTER };
      openExternal(url);
      return { action: 'deny' };
    },
    // webContents 'will-navigate'
    navigieren(event, url) {
      if (imFenster(url)) return;
      event.preventDefault();
      openExternal(url);
    },
  };
}

// Windows groups taskbar buttons and finds name and symbol through this ID: it takes the Start menu shortcut that
// carries it. A dev run (`npm run dev`, plain electron.exe) under the same ID let a shortcut to electron.exe claim it
// once — then the installed app showed «Electron» with the Electron symbol. Dev runs get their own ID.
const APP_ID = 'ch.space-media.app';
function appModelId(isPackaged) {
  return isPackaged ? APP_ID : `${APP_ID}.dev`;
}

module.exports = { vomHauptrahmen, seitenHerkunft, hoerenAufSeite, APP_ID, KIND_FENSTER, appModelId, fensterWache };
