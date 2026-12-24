const { app, BrowserWindow, shell, Menu, ipcMain, dialog, net, Tray, Notification } = require('electron');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const { updateText, istNeuer } = require('./update-text');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { anmeldeAdresse, connectorOrigin, createConnectorHost } = require('./connector');
const { createLaufzeitHost } = require('./laufzeit');
const { DateienFehler, createDateienHost, fehlerMeldung, grundVon } = require('./dateien');
const { appModelId, fensterWache } = require('./fenster');
const { downloadWache } = require('./herunterladen');
const { tonWache } = require('./ton');
const { createInselHost } = require('./insel/insel');
const { createSteuernHost, eigenePids } = require('./steuern/steuern');
const { createHelfer, helferPfad } = require('./steuern/helfer');
const { WOLKE } = require('./insel/ui/fragen');
const { createLokalHost } = require('./lokal');
const { schemaFuer, einladungsPfad, einladungAusArgv } = require('./einladung');

// Tests can run a second copy next to the installed app with their own data.
if (process.env.SPACE_USER_DATA) app.setPath('userData', process.env.SPACE_USER_DATA);

// One app per user (packaged). A second start hands its arguments to this one — opening the app again focuses
// the window, and Claude Code's sign-in (BROWSER = this exe) delivers Anthropic's page here, so the app opens it
// from the foreground and the browser comes to the front (connector.js anmelden).
const einzigeInstanz = !app.isPackaged || app.requestSingleInstanceLock();
if (!einzigeInstanz) app.quit();

// The name a person reads (window, tray, dialogs), package.json build.productName. The program file, the folders and the
// app id keep their earlier names on purpose (name.test.js): the update and the person's data hang on them.
const APP_NAME = 'SPACE Engine';

const APP_URL = 'https://app.space-media.ch';
// Former production host. Still served by Vercel; keep it navigable so
// links/redirects that carry the old origin stay inside the window.
const LEGACY_APP_URL = 'https://space-media-app.vercel.app';
const APP_ORIGINS = [APP_URL, LEGACY_APP_URL];
const isDev = process.argv.includes('--dev');

// Only the app's own pages stay in the window (exact origin, localhost only with --dev) — the same rule as the
// bridges; everything else opens in the system browser (fenster.js).
const appFenster = fensterWache({ allowed: APP_ORIGINS, isDev, openExternal: (url) => shell.openExternal(url) });

// Background (Windows): the X hides the window, the app keeps running in the notification area so the
// SPACE Connector («Eigenes Claude-Abo») keeps serving the person's chat — also from the phone. «Beenden» in
// the tray menu (or an update) really quits. Started with Windows (login item) the app comes up hidden.
const IM_HINTERGRUND_ARG = '--im-hintergrund';
const hintergrund = process.platform === 'win32';
const versteckterStart = process.argv.includes(IM_HINTERGRUND_ARG);
let beenden = false;

// The app's own link (einladung.js): space-media://einladung?t=… from the invitation page. The scheme is the package
// name (a test build has its own). A link at the start (Windows: an argument; Mac: open-url before ready) waits here
// until the window loads; a link to the running app comes through the second start (Windows) or open-url (Mac).
const LINK_SCHEMA = schemaFuer(app.getName());
let wartendeEinladung = einladungAusArgv(process.argv, LINK_SCHEMA);
let tray = null;

let mainWindow;
let downloadsBereit = false;

// A window the app opened itself (target="_blank", window.open): hidden until a real page commits (an inline PDF, a
// page); a link that only carries a download never shows (herunterladen.js closes it when the file is there), nor one
// that stays empty. Its links and navigations follow the same rules as the main window.
const KIND_LEER_MS = 60_000;
const KIND_LAENGSTENS_MS = 10 * 60_000;
// Hidden windows (by webContents id) and the number of downloads each one is carrying right now
const kindDownloads = new Map();
function kindFenster(kind) {
  const wc = kind.webContents;
  const id = wc.id;
  kindDownloads.set(id, 0);
  const versteckt = () => !kind.isDestroyed() && !kind.isVisible();
  wc.setWindowOpenHandler(appFenster.oeffnen);
  wc.on('did-create-window', kindFenster);
  wc.on('will-navigate', (event, url) => {
    appFenster.navigieren(event, url);
    if (!appFenster.imFenster(url) && versteckt()) kind.destroy();
  });
  wc.on('did-navigate', (_event, url) => {
    if (url && url !== 'about:blank' && versteckt()) kind.show();
  });
  // Nothing came: closed after a minute, unless it is still loading or carrying a download (then checked again, at
  // most ten minutes). A window still on about:blank counts as busy: window.open('') sets its address only after the
  // app's fetch (chat attachments, company files), which can take longer than a minute (Prüfer 03.12.2026).
  const wartetAufAdresse = () => { const url = wc.getURL(); return !url || url === 'about:blank'; };
  const start = Date.now();
  let leer = null;
  const pruefen = () => {
    if (!versteckt()) return;
    const beschaeftigt = (kindDownloads.get(id) || 0) > 0 || wc.isLoadingMainFrame() || wartetAufAdresse();
    if (beschaeftigt && Date.now() - start < KIND_LAENGSTENS_MS) { leer = setTimeout(pruefen, KIND_LEER_MS); return; }
    kind.destroy();
  };
  leer = setTimeout(pruefen, KIND_LEER_MS);
  kind.on('closed', () => { clearTimeout(leer); kindDownloads.delete(id); });
}

// A downloaded PDF in the app's own window, with Chromium's PDF viewer (01.12.2026): readable at once, also where the
// default PDF program is the browser. Own in-memory partition, no preload, sandboxed; links in the PDF go to the
// system browser.
function pdfFenster(datei) {
  const fenster = new BrowserWindow({
    width: 1000,
    height: 1100,
    minWidth: 480,
    minHeight: 400,
    title: path.basename(datei),
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#525659',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      plugins: true,
      partition: 'pdf-ansicht',
      spellcheck: false,
    },
  });
  // A link in the PDF never replaces the open page in the app (an unsent draft would be lost): web links and mail in
  // the system browser, nothing else
  const link = (url) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); };
  fenster.webContents.setWindowOpenHandler(({ url }) => { link(url); return { action: 'deny' }; });
  fenster.webContents.on('will-navigate', (event, url) => { event.preventDefault(); link(url); });
  fenster.on('page-title-updated', (event) => event.preventDefault());
  fenster.loadURL(pathToFileURL(datei).href);
  return fenster;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#04070d',
    show: false,

    // Frameless + native controls
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'win32' ? {
      color: '#04070d',
      symbolColor: '#ffffff',
      height: 40,
    } : undefined,
    trafficLightPosition: { x: 16, y: 16 },
    roundedCorners: true,

    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
      partition: 'persist:spaceapp',
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  // Notifications without a browser popup (always silent, preload.js → seiteStill); microphone and camera for the app's own pages — dictation and meeting
  // recording (audio), the camera mode «Zeigen und fragen» with the model on this PC (video, since 29.10.2026). Never
  // the screen; everything else is refused.
  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (permission === 'notifications') return callback(true);
    if (permission === 'media') {
      const tonOderKamera = !details.mediaTypes || details.mediaTypes.every((t) => t === 'audio' || t === 'video');
      return callback(tonOderKamera && appFenster.imFenster((details && details.requestingUrl) || webContents.getURL()));
    }
    callback(false);
  });

  tonFenster = tonWache(mainWindow);

  // Show after first paint is composited (prevents flash). Started with Windows: stay in the tray.
  // an invitation opened the app: the window shows, also when Windows started it hidden at login
  const einladung = wartendeEinladung;
  wartendeEinladung = null;
  mainWindow.once('ready-to-show', () => {
    if (!versteckterStart || einladung) mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (beenden || !hintergrund || !tray) return;
    event.preventDefault();
    mainWindow.hide();
    hintergrundHinweis();
  });

  // --dev loads a local Next dev server; SPACE_DEV_URL overrides the port
  // when 3000 is taken (e.g. SPACE_DEV_URL=http://localhost:3100 npm run dev).
  const url = isDev ? (process.env.SPACE_DEV_URL || 'http://localhost:3000') : APP_URL;
  mainWindow.loadURL(url + (einladung || ''));

  // External links → system browser; the app's own links open hidden (fenster.js KIND_FENSTER, kindFenster below)
  mainWindow.webContents.setWindowOpenHandler(appFenster.oeffnen);
  mainWindow.webContents.on('will-navigate', appFenster.navigieren);
  mainWindow.webContents.on('did-create-window', kindFenster);
  // Downloads: straight into «Downloads», then open (herunterladen.js) — no Save dialog, no empty window
  if (!downloadsBereit) {
    downloadsBereit = true;
    // Tests (unpackaged only): their own folder, and nothing opens outside the app
    const testOrdner = !app.isPackaged && process.env.SPACE_DOWNLOADS_TEST;
    mainWindow.webContents.session.on('will-download', downloadWache({
      ordner: () => testOrdner || app.getPath('downloads'),
      vorhandene: (ordner) => { try { return fs.readdirSync(ordner); } catch { return []; } },
      oeffnen: (datei) => (testOrdner ? Promise.resolve(console.log(`[download] öffnen ${datei}`) || '') : shell.openPath(datei)),
      zeigen: (datei) => (testOrdner ? console.log(`[download] zeigen ${datei}`) : shell.showItemInFolder(datei)),
      pdfZeigen: pdfFenster,
      // Open by itself only what came from the app's own address (a redirect to storage still starts there)
      vonApp: (url) => appFenster.imFenster(url),
      startFuer: (webContents) => {
        if (kindDownloads.has(webContents.id)) kindDownloads.set(webContents.id, kindDownloads.get(webContents.id) + 1);
      },
      fortschritt: (anteil) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(anteil); },
      fertigFuer: (webContents) => {
        if (kindDownloads.has(webContents.id)) kindDownloads.set(webContents.id, Math.max(0, kindDownloads.get(webContents.id) - 1));
        // Only windows kindFenster opened, never the main window or another one
        if (webContents.isDestroyed() || !kindDownloads.has(webContents.id)) return;
        const fenster = BrowserWindow.fromWebContents(webContents);
        if (fenster && fenster !== mainWindow && !fenster.isDestroyed() && !fenster.isVisible()) fenster.destroy();
      },
      log: (zeile) => console.log(`[download] ${zeile}`),
    }));
  }
  // Signed in or out (a full navigation): the island asks the app again.
  mainWindow.webContents.on('did-navigate', () => { zugSeiteWeg(); if (insel) insel.neuLaden(); });
  mainWindow.webContents.on('render-process-gone', zugSeiteWeg);

  // The window (taskbar, Alt+Tab) is always «SPACE Engine» — without
  // this Electron takes the page title («SPACE Bot», «Chat · SPACE Bot»).
  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    // The island's windows are not closable: Electron cancels a quit at the first such window, and the app lived on
    // without its own window («Beenden» did nothing, a loaded update never installed). They go with the app window,
    // then window-all-closed quits. Not in before-quit: a page that refuses to close (a recording) keeps the island.
    if (insel) insel.shutdown();
    if (steuern) steuern.shutdown();
  });

  // Windows titlebar overlay: follow the web app's *target* theme immediately.
  // The page sets data-theme (and meta theme-color) at switch time; the pour
  // animation (GUSS_MS = 1250) still paints the old colours for ~1.2 s, so
  // capturePage mid-animation kept the wrong chrome. Preload sends the target
  // over IPC; one optional sample after the animation ends refines gradient
  // backgrounds (Studio). No 10 s poll.
  if (process.platform === 'win32') {
    const TITLEBAR_BY_THEME = {
      dark: { color: '#04070d', symbolColor: '#ffffff' },
      'liquid-glass': { color: '#e9edf6', symbolColor: '#1f2937' },
    };
    const GUSS_MS = 1250;
    let appliedKey = null;
    let applied = null; // last sampled {r,g,b,symbolColor}
    let pendingCount = 0;
    let syncTimer = null;

    const setOverlay = (color, symbolColor) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const key = `${color}|${symbolColor}`;
      if (key === appliedKey) return;
      appliedKey = key;
      mainWindow.setTitleBarOverlay({ color, symbolColor, height: 40 });
    };

    const applyTitlebarTarget = (payload) => {
      const theme = payload && payload.theme === 'liquid-glass' ? 'liquid-glass' : 'dark';
      const fallback = TITLEBAR_BY_THEME[theme];
      const raw = payload && typeof payload.color === 'string' ? payload.color.trim() : '';
      const color = /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback.color;
      setOverlay(color, fallback.symbolColor);
      // One sample after the pour finishes — not mid-animation.
      scheduleSync(GUSS_MS + 50);
    };

    const syncTitlebarTheme = async () => {
      if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) return;
      try {
        const [w] = mainWindow.getContentSize();
        // Sample a strip left of the native buttons (buttons are ~138px wide)
        const img = await mainWindow.webContents.capturePage({
          x: Math.max(0, w - 200), y: 6, width: 40, height: 28,
        });
        const bmp = img.toBitmap(); // BGRA
        if (!bmp.length) return;
        let r = 0, g = 0, b = 0;
        const px = bmp.length / 4;
        for (let i = 0; i < bmp.length; i += 4) {
          b += bmp[i]; g += bmp[i + 1]; r += bmp[i + 2];
        }
        r /= px; g /= px; b /= px;
        const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const symbolColor = luminance > 0.5 ? '#1f2937' : '#ffffff';
        const changed = !applied
          || applied.symbolColor !== symbolColor
          || Math.abs(applied.r - r) + Math.abs(applied.g - g) + Math.abs(applied.b - b) > 48;
        if (!changed) { pendingCount = 0; return; }
        // Require two consecutive samples that want a change, so one-frame
        // states (white load flash, dialogs sliding in) never stick.
        pendingCount++;
        if (pendingCount < 2) { scheduleSync(350); return; }
        pendingCount = 0;
        applied = { r, g, b, symbolColor };
        const toHex = (v) => Math.round(v).toString(16).padStart(2, '0');
        setOverlay(`#${toHex(r)}${toHex(g)}${toHex(b)}`, symbolColor);
      } catch (_) {
        // capturePage can fail transiently (e.g. during navigation) — ignore
      }
    };
    // Coalesce bursts (a route change fires several history/attribute events)
    // into one sample after the UI has settled.
    const scheduleSync = (delay) => {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => { syncTimer = null; syncTitlebarTheme(); }, delay);
    };
    // Delay the post-load sample past the initial paint/flash of the web app.
    mainWindow.webContents.on('did-finish-load', () => scheduleSync(1000));
    mainWindow.webContents.on('did-navigate-in-page', () => scheduleSync(400));
    mainWindow.on('focus', () => scheduleSync(50));
    ipcMain.on('titlebar-theme', (_event, payload) => applyTitlebarTarget(payload));
  }
}

// The page's sound follows the window (ton.js → tonWache). The preload reports an open microphone.
let tonFenster = null;
ipcMain.on('seite-aufnahme', (event, an) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !tonFenster) return;
  tonFenster.aufnahme(!!an);
});

/** Bring the window back (tray click, second app start, notification). */
function zeigen() {
  if (!mainWindow) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** An accepted invitation link (einladung.js): the window loads /einladung?t=… of the app's own origin, in front. */
function einladungOeffnen(pfad) {
  if (!app.isReady() || !mainWindow || mainWindow.isDestroyed()) {
    wartendeEinladung = pfad;
    if (app.isReady()) zeigen();
    return;
  }
  const basis = isDev ? (process.env.SPACE_DEV_URL || 'http://localhost:3000') : APP_URL;
  mainWindow.loadURL(basis + pfad);
  zeigen();
}

// Mac: a link arrives as an event, also before the app is ready (a cold start through the link)
app.on('open-url', (event, link) => {
  event.preventDefault();
  const pfad = einladungsPfad(link, LINK_SCHEMA);
  if (pfad) einladungOeffnen(pfad);
  else if (app.isReady()) zeigen();
});

const hintergrundDatei = () => path.join(app.getPath('userData'), 'hintergrund.json');

/** Once: tell the person the app is still running (where to find it, how to quit). */
function hintergrundHinweis() {
  try {
    if (JSON.parse(fs.readFileSync(hintergrundDatei(), 'utf8')).hinweis) return;
  } catch { /* first time */ }
  try { fs.writeFileSync(hintergrundDatei(), JSON.stringify({ hinweis: true })); } catch { /* best effort */ }
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: `${APP_NAME} läuft im Hintergrund weiter`,
    body: 'Öffnen oder beenden über das Symbol unten rechts neben der Uhr.',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    silent: true, // a toast, no sound: the app makes none while it is not in front (ton.js)
  });
  n.on('click', zeigen);
  n.show();
}

// ---- «Nach Update suchen» (tray) ----
let updateBereit = null; // the version electron-updater has downloaded (update-downloaded)
let updateToast = null;   // kept alive: Windows may collect a local Notification, then its click does nothing
function updateMeldung(art, neu) {
  if (!Notification.isSupported()) return;
  const { titel, text } = updateText({ art, version: app.getVersion(), neu });
  const n = new Notification({ title: titel, body: text, icon: path.join(__dirname, 'assets', 'icon.png'), silent: true });
  // a downloaded update: the click restarts and installs (like the banner in the window)
  if (art === 'bereit') n.on('click', () => { beenden = true; setImmediate(() => autoUpdater.quitAndInstall(false, true)); });
  n.on('close', () => { if (updateToast === n) updateToast = null; });
  updateToast = n;
  n.show();
}
async function updateSuchen() {
  if (!app.isPackaged) { updateMeldung('entwicklung'); return; }
  if (updateBereit) { updateMeldung('bereit', updateBereit); return; }
  try {
    const ergebnis = await autoUpdater.checkForUpdates();
    if (istNeuer(ergebnis, app.getVersion())) updateMeldung(updateBereit ? 'bereit' : 'laedt', ergebnis.updateInfo.version);
    else updateMeldung('aktuell');
  } catch {
    updateMeldung('fehler');
  }
}

/** Start with Windows (hidden, in the tray). */
function mitWindowsStarten(an) {
  if (!hintergrund || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: an, args: [IM_HINTERGRUND_ARG] });
  trayMenue();
}

function trayMenue() {
  if (!tray) return;
  const autostart = app.getLoginItemSettings({ args: [IM_HINTERGRUND_ARG] }).openAtLogin;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: `${APP_NAME} öffnen`, click: zeigen },
    { type: 'separator' },
    { label: 'Mit Windows starten', type: 'checkbox', checked: autostart, enabled: app.isPackaged, click: (item) => mitWindowsStarten(item.checked) },
    ...(insel ? [
      { type: 'separator' },
      { label: 'Insel oben anzeigen', type: 'checkbox', checked: insel.an, click: (item) => insel.schalten(item.checked) },
      // the dictation's settings live in the sheet «Diktat» at the island (right-click on it), not here
      { label: 'SPACE Pet anzeigen', type: 'checkbox', checked: insel.pet, enabled: insel.an, click: (item) => insel.petSchalten(item.checked) },
      { label: 'Computer steuern', type: 'checkbox', checked: insel.steuern, click: (item) => insel.steuernSchalten(item.checked) },
    ] : []),
    { type: 'separator' },
    // Giannino 25.11.2026: «Nach Update suchen» with the version, one click checks and says the result in a sentence
    { label: `Nach Update suchen (Version ${app.getVersion()})`, click: () => { updateSuchen(); } },
    { label: 'Beenden', click: () => { beenden = true; app.quit(); } },
  ]));
}

function trayAnlegen() {
  if (!hintergrund || tray) return;
  // The SPACE face, drawn crisp for 16–64 px (insel/ui/gesicht.js); amber eyes while an approval waits.
  tray = new Tray(path.join(__dirname, 'assets', 'tray.ico'));
  tray.setToolTip(APP_NAME);
  tray.on('click', zeigen);
  trayMenue();
}

// Restart app to install update
ipcMain.on('restart-for-update', () => {
  // setImmediate: let the IPC handler return before the windows are torn down.
  // (isSilent=false, isForceRunAfter=true) → relaunch the app after installing.
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
});

// Unread count from the renderer (preload.js) → Dock badge on macOS. Windows shows no taskbar badge: a bare
// «50» on the symbol says nothing (Chief, 25.11.2026); the bell inside the app carries the number.
ipcMain.on('set-badge-count', (event, count) => {
  if (process.platform === 'darwin') app.setBadgeCount(count);
});

// Only the app's own pages may use the bridges (connector, PC folders); the origin comes from the asking frame,
// never from the page's arguments. localhost only with --dev. No frame (already navigated away) → refused.
function appSenderOrigin(event) {
  if (!event.senderFrame) return null;
  return connectorOrigin(event.senderFrame.url, { allowed: APP_ORIGINS, isDev });
}

// «Eigenes Claude-Abo»: the SPACE Connector runs in the background while the app is open (connector.js).
let connector = null;
// The agent's tools on this computer (laufzeit.js): Claude runtime, Python, PDF tools, set up quietly once.
let laufzeit = null;

// «KI auf dem Gerät» (window.spaceLokal, lokal.js): the LFM3 model on this PC for the camera mode, dictation and the
// island — the same bridge as the phone app. Windows only. Answers { ok, wert } / { ok: false, meldung } like «Dateien».
let lokal = null;
function lokalKanal(kanal, handler) {
  ipcMain.handle(kanal, async (event, ...args) => {
    try {
      if (!lokal || !appSenderOrigin(event)) throw new Error('Die KI auf diesem PC ist hier nicht verfügbar.');
      return { ok: true, wert: await handler(...args) };
    } catch (err) {
      return { ok: false, meldung: (err && err.message) || 'Die KI auf diesem PC hat nicht geantwortet.' };
    }
  });
}
lokalKanal('lokal:stand', () => lokal.stand());
lokalKanal('lokal:frage', (e) => lokal.frage(e));
lokalKanal('lokal:hoeren', (wav) => lokal.hoerenWav(wav));
lokalKanal('lokal:modelle', () => lokal.modelle());
lokalKanal('lokal:laden', (art) => lokal.laden(art));
lokalKanal('lokal:abbrechen', (art) => lokal.abbrechen(art));
lokalKanal('lokal:entfernen', (art) => lokal.entfernen(art));

// The island (insel/insel.js): SPACE at the top edge of the screen, also while this window is closed — Flow
// dictation (right Ctrl), approvals, a dropped file for the chat. Windows for now.
let insel = null;
// «Computer steuern» (steuern/steuern.js): the run and the helper; the island shows it. Its calls come from the connector.
let steuern = null;
// A file dropped on the island, waiting for the chat to take it (once, two minutes).
let inselDatei = null;

/** Navigate the app window client-side (Next router), without a reload when the page is the app. */
function appNavigieren(pfad, opts) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  const sagen = opts && opts.sagen ? JSON.stringify({ ...opts.sagen, at: Date.now() }) : null;
  const js = `(function (p, sagen) {
    try { if (sagen) sessionStorage.setItem('space-sagen-start', sagen); } catch (e) {}
    if (location.pathname + location.search === p) { window.dispatchEvent(new Event('insel:datei')); return; }
    if (window.next && window.next.router && typeof window.next.router.push === 'function') window.next.router.push(p);
    else location.assign(p);
  })(${JSON.stringify(pfad)}, ${JSON.stringify(sagen)})`;
  wc.executeJavaScript(js).catch(() => {
    const basis = isDev ? (process.env.SPACE_DEV_URL || 'http://localhost:3000') : APP_URL;
    mainWindow.loadURL(basis + pfad);
  });
}

// Turns of the island run in the app window's page while it says it takes them; only that window, never one it opened.
let zugSeite = false;
const vonAppFenster = (event) => !!insel && !!mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents && !!appSenderOrigin(event);
const anZugSeite = (kanal, daten) => { if (zugSeite && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(kanal, daten); };
ipcMain.on('insel:zuege', (event, an) => { if (vonAppFenster(event)) zugSeite = an === true; });
ipcMain.on('insel:zug-meldung', (event, m) => { if (vonAppFenster(event)) insel.zugVonSeite(m); });
function zugSeiteWeg() {
  zugSeite = false;
  if (insel) insel.seiteWeg();
}

ipcMain.on('insel:aktiver-bot', (event, bot) => {
  if (!insel || !appSenderOrigin(event)) return;
  insel.aktiverBot(bot);
});

// Einstellungen → Bot → Insel in the web app (lib/insel/desktop.ts): read and change the island's switches.
// null = no island on this computer (not Windows), the app then hides the group.
ipcMain.handle('insel:app-einstellungen', (event) => {
  if (!insel || !appSenderOrigin(event)) return null;
  return insel.einstellungenFuerApp();
});
ipcMain.handle('insel:app-einstellung', (event, input) => {
  if (!insel || !appSenderOrigin(event) || !input || typeof input.schluessel !== 'string') return null;
  const { schluessel, wert } = input;
  // «Computer steuern» for the first time on this computer: the page comes from the network and may only ask. The person
  // says yes in a window of the shell; from then on the page switches freely. Off always works at once. The page does not
  // wait for the window (it gives up after a few seconds): it hears «still off» now, and a yes as every other change.
  if (schluessel === 'steuern' && wert === true && !insel.steuernBestaetigt) {
    const wolke = insel.steuernCloud;
    aufDiesemPcBestaetigen({ art: 'steuern', wolke }).then((ja) => { if (ja && insel) insel.steuernSchalten(true, { wolke }); }, () => {});
    return insel.einstellungenFuerApp();
  }
  // petName is text, taste one of a few words (checked in insel.js); every other setting is a switch
  return insel.einstellungSetzen(schluessel, schluessel === 'petName' || schluessel === 'taste' ? String(wert == null ? '' : wert) : !!wert);
});

// «Aussehen: wie die App» (S7): the app page reports its data-theme (preload.js); only from the app's own pages.
ipcMain.on('app:aussehen', (event, wert) => {
  if (!insel || !appSenderOrigin(event)) return;
  insel.appAussehen(wert);
});

ipcMain.handle('insel:datei-nehmen', (event) => {
  if (!appSenderOrigin(event) || !inselDatei || Date.now() - inselDatei.zeit > 2 * 60 * 1000) return null;
  const d = inselDatei;
  inselDatei = null;
  return { name: d.name, type: d.type, daten: d.daten };
});

function connectorSenderOrigin(event) {
  const origin = appSenderOrigin(event);
  if (!origin || !connector) throw new Error('SPACE Connector ist hier nicht verfügbar.');
  return origin;
}

ipcMain.handle('connector:status', (event, opts) => {
  connectorSenderOrigin(event);
  return connector.status({ frisch: Boolean(opts && opts.frisch) });
});
ipcMain.handle('connector:koppeln', (event, input) => {
  const origin = connectorSenderOrigin(event);
  const code = input && typeof input.code === 'string' ? input.code.trim() : '';
  // The page may name its origin; it has to be the one it actually runs on.
  if (input && input.url && connectorOrigin(input.url, { allowed: [origin], isDev: false }) !== origin) {
    throw new Error('Adresse passt nicht zur App.');
  }
  return connector.koppeln(code, origin);
});
// Claude Code's own sign-in (opens Anthropic's page in the browser); resolves when confirmed or cancelled.
ipcMain.handle('connector:anmelden', (event, opts) => {
  connectorSenderOrigin(event);
  return connector.anmelden({ immer: Boolean(opts && opts.immer) });
});
ipcMain.handle('connector:anmelden-abbrechen', (event) => { connectorSenderOrigin(event); return connector.anmeldenAbbrechen(); });
ipcMain.handle('connector:anmeldeseite-oeffnen', (event) => { connectorSenderOrigin(event); return connector.anmeldeseiteOeffnen(); });

app.on('second-instance', (_event, argv) => {
  const einladung = einladungAusArgv(argv, LINK_SCHEMA);
  if (einladung) return einladungOeffnen(einladung);
  if (connector && connector.anmeldeseiteAnnehmen(anmeldeAdresse(argv))) return;
  zeigen();
});
ipcMain.handle('connector:starten', (event) => { connectorSenderOrigin(event); return connector.starten(); });
ipcMain.handle('connector:stoppen', (event) => { connectorSenderOrigin(event); return connector.stoppen(); });
ipcMain.handle('connector:entkoppeln', (event) => { connectorSenderOrigin(event); return connector.entkoppeln(); });

// «Dateien» (window.spaceDateien, dateien.js): PC folders the person picked in the system dialog (plus Documents,
// Desktop and Downloads, shared once at the first start — live only). The web app lists,
// reads and watches them — sync into «Meine Dateien», the bots' live access while the app is open. Opening one document
// needs a yes in a dialog here (aufDiesemPcBestaetigen); commands are not exposed at all. Nothing is written through this
// bridge since v3 (Scheibe 4): a folder the person picked and allowed here («Arbeiten lassen») is a work folder, the
// connector reads the list (arbeitsordner.json in its home) and Claude Code works in it, logged and undoable.
// Answers are { ok, wert } / { ok: false, grund, meldung }, so the page gets the German message, not Electron's
// «Error invoking remote method …».
let dateien = null;
let ordnerDialogOffen = false;
let pcFrageOffen = false;
/** The web tool waits 90 s (WARTEN_BESTAETIGUNG_MS), a request can take up to 30 s to arrive: an unanswered question ends first, as a no. */
const PC_FRAGE_MS = 55_000;

/**
 * The person's own yes on this PC (security review 02.11.2026): before a bot opens something, once per folder before the
 * bot may work in it (Scheibe 4), and once per computer before «Computer steuern» goes on. Runs in the main process, so a page cannot answer it, only someone at this computer
 * can. One question at a time, the careful answer is the default, no answer within 55 s is a no. No parent window: the
 * main window may be hidden in the tray.
 */
const aufDiesemPcBestaetigen = async (frage) => {
  if (pcFrageOffen) return false;
  pcFrageOffen = true;
  const abbruch = new AbortController();
  const zeit = setTimeout(() => abbruch.abort(), PC_FRAGE_MS);
  try {
    const arbeit = frage.art === 'arbeit';
    const steuert = frage.art === 'steuern';
    const { response } = await dialog.showMessageBox({
      type: 'question',
      title: APP_NAME,
      message: steuert ? 'Darf dein Bot diesen Computer steuern?' : arbeit
        ? `Darf ${APP_NAME} in «${frage.name}» arbeiten?`
        : (frage.ordner ? 'Ein Bot möchte diesen Ordner auf diesem PC öffnen.' : 'Ein Bot möchte diese Datei auf diesem PC öffnen.'),
      detail: steuert ? ['Er klickt und tippt hier, du siehst jeden Schritt, und Esc stoppt ihn sofort.', ...(frage.wolke ? ['', WOLKE] : [])].join('\n') : arbeit
        ? [frage.ort, '', 'Der Bot legt Ordner an, verschiebt Dateien und schreibt neue Dateien. Gelöscht wird nichts. Jede Änderung lässt sich zurücknehmen.'].join('\n')
        : frage.ort,
      buttons: steuert ? ['Nicht jetzt', 'Einschalten'] : arbeit ? ['Nur lesen', 'Arbeiten lassen'] : ['Abbrechen', 'Öffnen'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      signal: abbruch.signal,
    });
    return response === 1;
  } finally {
    clearTimeout(zeit);
    pcFrageOffen = false;
  }
};
/** webContents id → { seite, abos: Map(abo → abmelden) }; seite counts the page's navigations */
const dateienSeiten = new Map();

function dateienKanal(kanal, handler) {
  ipcMain.handle(kanal, async (event, ...args) => {
    try {
      if (!dateien || !appSenderOrigin(event)) throw new DateienFehler('nichtVerfuegbar');
      return { ok: true, wert: await handler(event, ...args) };
    } catch (err) {
      return { ok: false, grund: grundVon(err), meldung: fehlerMeldung(err) };
    }
  });
}

/** The page behind a webContents went away (reload, navigation, crash, window destroyed) → its watchers too. */
function dateienSeiteFuer(wc) {
  let eintrag = dateienSeiten.get(wc.id);
  if (eintrag) return eintrag;
  eintrag = { seite: 0, abos: new Map() };
  dateienSeiten.set(wc.id, eintrag);
  const abmelden = () => {
    for (const ab of eintrag.abos.values()) ab();
    eintrag.abos.clear();
    eintrag.seite++;
  };
  wc.on('did-navigate', abmelden);
  wc.on('render-process-gone', abmelden);
  wc.once('destroyed', () => { abmelden(); dateienSeiten.delete(wc.id); });
  return eintrag;
}

// vorschlag: id of a share the dialog starts in (an offered usual folder becomes her own choice once she picks it here)
dateienKanal('dateien:ordner-waehlen', async (event, vorschlag) => {
  if (ordnerDialogOffen) throw new DateienFehler('dialogOffen');
  ordnerDialogOffen = true;
  try {
    const fenster = BrowserWindow.fromWebContents(event.sender);
    const start = typeof vorschlag === 'string' ? dateien.freigaben().find((f) => f.id === vorschlag) : null;
    const optionen = {
      title: `Ordner für ${APP_NAME} freigeben`,
      buttonLabel: 'Freigeben',
      message: 'Bots dürfen diesen Ordner lesen. Arbeiten darin nur mit deinem Ja hier auf dem PC.',
      properties: ['openDirectory', 'dontAddToRecent'],
      ...(start ? { defaultPath: start.ort } : {}),
    };
    const { canceled, filePaths } = fenster ? await dialog.showOpenDialog(fenster, optionen) : await dialog.showOpenDialog(optionen);
    if (canceled || !filePaths || !filePaths[0]) return null;
    return dateien.freigabeAnlegen(filePaths[0]);
  } finally {
    ordnerDialogOffen = false;
  }
});
dateienKanal('dateien:freigaben', () => dateien.freigaben());
dateienKanal('dateien:freigabe-aendern', (_event, id, felder) => dateien.freigabeAendern(id, felder));
dateienKanal('dateien:freigabe-entfernen', (_event, id) => { dateien.freigabeEntfernen(id); });
dateienKanal('dateien:liste', (_event, id, unterpfad) => dateien.liste(id, unterpfad));
dateienKanal('dateien:alle', (_event, id) => dateien.alle(id));
dateienKanal('dateien:lesen', (_event, id, pfad) => dateien.lesen(id, pfad));
dateienKanal('dateien:arbeit-erlauben', (_event, id, wer) => dateien.arbeitErlauben(id, wer));
dateienKanal('dateien:oeffnen', (_event, id, pfad) => dateien.oeffnen(id, pfad));
dateienKanal('dateien:beobachten', async (event, input) => {
  const abo = input && typeof input.abo === 'string' && /^[\w-]{1,64}$/.test(input.abo) ? input.abo : null;
  if (!abo) throw new DateienFehler('allgemein');
  const wc = event.sender;
  const eintrag = dateienSeiteFuer(wc);
  if (eintrag.abos.has(abo)) return;
  const seite = eintrag.seite;
  const abmelden = await dateien.beobachten(input.id, (aenderungen) => {
    if (!wc.isDestroyed()) wc.send('dateien:aenderungen', { abo, aenderungen });
  });
  // The page navigated while the watcher started: nobody listens any more.
  if (seite !== eintrag.seite || wc.isDestroyed()) return abmelden();
  eintrag.abos.set(abo, abmelden);
});
dateienKanal('dateien:beobachten-ende', (event, input) => {
  const eintrag = dateienSeiten.get(event.sender.id);
  const abo = input && input.abo;
  const abmelden = eintrag && eintrag.abos.get(abo);
  if (!abmelden) return;
  abmelden();
  eintrag.abos.delete(abo);
});

// GPU flags — before app.ready
if (app && app.commandLine) {
  // the island's sounds play without a click first
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
  app.commandLine.appendSwitch('enable-smooth-scrolling');
  app.commandLine.appendSwitch('force-color-profile', 'srgb');
  app.commandLine.appendSwitch('disable-features', 'PaintHolding');
}

// Windows: the app user model ID ties taskbar button, Start menu shortcut and notifications to «SPACE Engine»
// and its symbol. Dev runs use their own (fenster.js → appModelId).
if (process.platform === 'win32') {
  app.setAppUserModelId(appModelId(app.isPackaged));
}

// Auto-updater: check GitHub Releases for new versions
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

autoUpdater.on('update-downloaded', (info) => {
  updateBereit = info && info.version ? info.version : 'neue';
  // Silently install on next quit, or notify user
  if (mainWindow) {
    mainWindow.webContents.executeJavaScript(`
      if (!document.getElementById('space-update-banner')) {
        const banner = document.createElement('div');
        banner.id = 'space-update-banner';
        banner.style.cssText = 'position:fixed;bottom:20px;right:20px;background:rgba(16,185,129,0.95);color:white;padding:12px 20px;border-radius:12px;font-family:Inter,sans-serif;font-size:13px;z-index:99999;cursor:pointer;box-shadow:0 8px 32px rgba(0,0,0,0.3);display:flex;align-items:center;gap:8px;backdrop-filter:blur(8px);';
        banner.innerHTML = '<span style="font-size:16px">✨</span> Update v${info.version} bereit — klicke zum Neustarten';
        banner.onclick = () => { window.__electronRestart && window.__electronRestart(); };
        document.body.appendChild(banner);
      }
    `);
  }
});

app.on('ready', () => {
  // Windows: the installer registers the link (assets/installer.nsh); written here again with the same command, so a
  // removed key comes back. Only packaged: a dev start must never take the links of the installed app.
  if (app.isPackaged && process.platform === 'win32') {
    try { app.setAsDefaultProtocolClient(LINK_SCHEMA, process.execPath, ['--']); } catch { /* the link stays as it was */ }
  }
  if (!einzigeInstanz) return;
  Menu.setApplicationMenu(null);
  createWindow();

  laufzeit = createLaufzeitHost({
    userDataDir: app.getPath('userData'),
    appName: app.getName(),
    paketeDatei: path.join(__dirname, 'laufzeit-pakete.txt'),
    herunterladen: (url, init) => net.fetch(url, init),
    log: (zeile) => console.log(`[laufzeit] ${zeile}`),
    onStand: () => { if (connector) connector.laufzeitGeaendert(); },
  });
  connector = createConnectorHost({
    laufzeit,
    computer: () => steuern,
    userDataDir: app.getPath('userData'),
    isDev,
    allowedOrigins: APP_ORIGINS,
    fetchText: async (url) => {
      const res = await net.fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    },
    execPath: process.execPath,
    // Windows, packaged: Claude Code's sign-in hands the page to this app instead of rundll32 (see above)
    browserHelper: app.isPackaged && process.platform === 'win32' ? process.execPath : null,
    openExternal: (url) => shell.openExternal(url),
    home: os.homedir(),
    deviceName: `${os.hostname()} (SPACE App)`,
    onChange: (status) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('connector:changed', status);
    },
    // Paired with one click: from now on the app starts with Windows (hidden), so the chat keeps running
    // over the subscription after a restart. «Mit Windows starten» in the tray menu turns it off.
    onGekoppelt: () => mitWindowsStarten(true),
  });
  dateien = createDateienHost({
    userDataDir: app.getPath('userData'), isDev, home: os.homedir(), oeffnen: (real) => shell.openPath(real), bestaetigen: aufDiesemPcBestaetigen,
    // The connector's home (connector.js): it reads the work folders from there
    arbeitsDatei: path.join(app.getPath('userData'), isDev ? 'connector-dev' : 'connector', 'arbeitsordner.json'),
  });
  // «Done for you» (27.10.2026): Documents, Desktop and Downloads are shared once, live only — the bots look in
  // while the app is open, nothing is copied; a folder the person removes stays removed (dateien.js standardFreigeben).
  const ueblicheOrdner = [['documents', 'Dokumente'], ['desktop', 'Schreibtisch'], ['downloads', 'Downloads']]
    .map(([art, name]) => { try { return { ort: app.getPath(art), name }; } catch { return null; } }).filter(Boolean);
  dateien.standardFreigeben(ueblicheOrdner).catch((err) => console.warn('[dateien] Standardordner:', err.message));
  if (process.platform === 'win32') {
    // The model on this PC. The page learns of every change over 'lokal:stand'; the island and the tray only when the
    // model becomes usable or stops being so (not for every download tick).
    let lokalBereitZuletzt = false;
    // Tests (unpackaged only): a JSON file with { modelle, llama } — small files from a local server instead of 1,3 GB
    let testKatalog = null;
    if (!app.isPackaged && process.env.SPACE_LOKAL_TEST_KATALOG) {
      try { testKatalog = JSON.parse(fs.readFileSync(process.env.SPACE_LOKAL_TEST_KATALOG, 'utf8')); } catch (err) { console.warn('[lokal] Test-Katalog:', err.message); }
    }
    lokal = createLokalHost({
      userDataDir: app.getPath('userData'),
      isDev,
      modelle: testKatalog && testKatalog.modelle,
      llama: testKatalog && testKatalog.llama,
      herunterladen: (url, init) => net.fetch(url, init),
      log: (zeile) => console.log(`[lokal] ${zeile}`),
      onStand: () => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('lokal:stand');
        const bereit = lokal.bereit();
        if (bereit === lokalBereitZuletzt) return;
        lokalBereitZuletzt = bereit;
        if (insel) insel.lokalGeaendert();
        trayMenue();
      },
    });
    lokalBereitZuletzt = lokal.bereit();
    insel = createInselHost({
      steuern: () => steuern,
      seite: { da: () => zugSeite, zug: (auftrag) => anZugSeite('insel:zug-auftrag', auftrag), stopp: (nummer) => anZugSeite('insel:zug-stopp', nummer) },
      helferBauen: () => createHelfer({ pfad: helferPfad({ verpackt: app.isPackaged, ressourcen: process.resourcesPath }), eigene: eigenePids }),
      lokalKi: lokal,
      appUrl: isDev ? (process.env.SPACE_DEV_URL || 'http://localhost:3000') : APP_URL,
      appPartition: 'persist:spaceapp',
      userDataDir: app.getPath('userData'),
      isDev,
      zeigen,
      navigieren: appNavigieren,
      dateiZumChat: (datei) => {
        inselDatei = { ...datei, zeit: Date.now() };
        appNavigieren('/chat');
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('insel:datei-bereit');
      },
      log: (zeile) => console.log(`[insel] ${zeile}`),
      appFokussiert: () => !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && mainWindow.isFocused()),
      beiEinstellungen: (e) => {
        trayMenue();
        if (steuern) steuern.schalterGeaendert();
        // A switch flipped on the island or in the tray shows up on the open settings page at once.
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('insel:app-einstellungen', e);
      },
      beiLage: (lage) => {
        if (!tray) return;
        // Steno has its own robot; the Bot-Team the SPACE helmet, amber while approvals wait
        // the count, not the cards: the island may hide approvals (S7), the tray never does
        const zahl = Number(lage.freigabenZahl) || 0;
        const bild = lage.steno ? 'tray-steno.ico' : zahl ? 'tray-wartet.ico' : 'tray.ico';
        if (tray.__bild !== bild) { tray.setImage(path.join(__dirname, 'assets', bild)); tray.__bild = bild; }
        tray.setToolTip(lage.steno ? 'Steno' : zahl ? `${APP_NAME} · ${zahl === 1 ? 'eine Freigabe wartet' : `${zahl} Freigaben warten`}` : APP_NAME);
      },
      testText: app.isPackaged ? null : process.env.SPACE_INSEL_TEST_TEXT || null,
      demo: !app.isPackaged && process.env.SPACE_INSEL_DEMO === '1',
      // live text against a local socket double (unpackaged only, ws://127.0.0.1 only — live.js checks the address)
      liveTest: !app.isPackaged && /^ws:\/\/127\.0\.0\.1:\d+\//.test(process.env.SPACE_INSEL_LIVE_TEST || '') ? process.env.SPACE_INSEL_LIVE_TEST : null,
    });
    steuern = createSteuernHost({
      an: (wolke) => (wolke ? insel.steuernInCloud : insel.steuern),
      einschalten: (wolke) => insel.steuernSchalten(true, { wolke }),
      anzeige: insel.anzeige,
      gezeigtes: insel.gezeigtes,
      log: (zeile) => console.log(`[steuern] ${zeile}`),
    });
    // After the first paint of the app window, so the island never competes with it.
    setTimeout(() => insel.starten(), versteckterStart ? 1500 : 2500);
  }
  trayAnlegen();
  // A few seconds after start, so the connector never competes with the first paint.
  setTimeout(() => connector.autostart(), 4000);
  // Later and quietly (no window, no message): what the agent needs on this computer, once (laufzeit.js). Only on a
  // paired computer: nobody else loads 800 MB. Pairing starts it through the connector (start() of connector.js).
  setTimeout(() => { if (connector.gekoppelt()) void laufzeit.einrichten(); }, 20_000);

  // Check for updates (not in dev mode)
  if (!isDev) {
    setTimeout(() => autoUpdater.checkForUpdates(), 5000);
    // Check every 30 minutes
    setInterval(() => autoUpdater.checkForUpdates(), 30 * 60 * 1000);
  }
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});

// Quitting for real (tray «Beenden», update, Windows shutdown): let the window close instead of hiding it.
app.on('before-quit', () => { beenden = true; });

// Stop the connector with the app (also before an update installs — it runs from the app's own exe).
app.on('will-quit', () => {
  if (steuern) steuern.shutdown();
  if (insel) insel.shutdown();
  if (lokal) lokal.shutdown();
  if (laufzeit) laufzeit.shutdown();
  if (connector) connector.shutdown();
  if (dateien) dateien.shutdown();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
