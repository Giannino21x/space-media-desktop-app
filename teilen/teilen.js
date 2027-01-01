// «Bildschirm teilen»: the app's page asks for a screen or a window (getDisplayMedia, «Ablauf aufnehmen» in the web app), and the
// person picks one in a window of the shell, every time anew. Nothing is chosen for her, no choice is kept. On a Mac from
// version 15 on Apple's own picker asks instead (main.js, useSystemPicker), and Electron does not call `anfrage` at all: who
// may ask is therefore checked in `recht` too, which comes before both.
// Titles and pictures of her windows live in this process and in the picker's window, in memory, until it closes: never in a
// log, on disk, or with the page. Electron names the track after the source, so the page would read the title there: it gets
// only the kind.
const path = require('node:path');

/** The list of sources may take a moment (a window that does not answer), never for ever */
const LISTE_MS = 10_000;
const BILD = { width: 400, height: 250 };
/** Its size: with the list, or with one sentence */
const GROSS = { width: 760, height: 600 };
const KLEIN = { width: 600, height: 230 };
const MAC_RECHT = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture';
const GRUND = { dark: '#101216', 'liquid-glass': '#f7f8fa' };

/** In the middle of the app window */
function mitte(haupt, { width, height }) {
  const b = haupt.getBounds();
  return { x: Math.round(b.x + (b.width - width) / 2), y: Math.round(b.y + (b.height - height) / 2), width, height };
}

/** «window:1234:0» → '1234'. The last part differs between Electron's two ways to say it. */
const nummerVon = (id) => String(id).split(':')[1];

/** The page's answer → { quelle, ton } or null. It only names a place in the list this process made. */
function gewaehlt(antwort, quellen, { ton }) {
  const quelle = antwort && Number.isInteger(antwort.nr) ? quellen[antwort.nr] : null;
  return quelle ? { quelle, ton: !!ton && antwort.ton === true } : null;
}

/** What Electron hands to the page's stream: never the title */
function stromVon({ quelle, ton }) {
  const video = { id: quelle.id, name: quelle.id.startsWith('screen:') ? 'Bildschirm' : 'Fenster' };
  return ton ? { video, audio: 'loopback' } : { video };
}

/** What the picker shows; its windows first numbered by their place in `quellen` */
function ansicht(quellen, { ton, aussehen }) {
  const bild = (b) => (b && !b.isEmpty() ? b.toDataURL() : null);
  const vorschau = (b) => (b && !b.isEmpty() ? `data:image/jpeg;base64,${b.toJPEG(82).toString('base64')}` : null);
  const alle = quellen.map((q, nr) => ({ nr, schirm: q.id.startsWith('screen:'), name: q.name, bild: vorschau(q.thumbnail), symbol: bild(q.appIcon) }));
  const schirme = alle.filter((q) => q.schirm);
  schirme.forEach((q, i) => { q.name = schirme.length > 1 ? `Bildschirm ${i + 1}` : 'Ganzer Bildschirm'; });
  return { art: 'wahl', aussehen, ton, schirme, fenster: alle.filter((q) => !q.schirm) };
}

/**
 * @param {object} o
 * @param {typeof Electron.BrowserWindow} o.BrowserWindow
 * @param {(was: object) => Promise<object[]>} o.quellen   desktopCapturer.getSources
 * @param {() => object|null} o.fenster                    the app window
 * @param {(event: object) => any} o.darf                  the same check as for every bridge (main.js appSenderOrigin)
 * @param {(w: object) => boolean} o.teilbar               one of the app's own windows she may share; any other is not in the list
 * @param {() => string} o.aussehen                        'dark' | 'liquid-glass', as the app
 * @param {string} o.plattform
 * @param {() => string} [o.macRecht]                      the Mac's permission for the screen
 * @param {(url: string) => any} o.oeffnen                 shell.openExternal
 */
function createTeilen({ BrowserWindow, quellen, fenster, darf, teilbar, aussehen, plattform, macRecht = () => 'granted', oeffnen, listeMs = LISTE_MS }) {
  let offen = null; // the picker, from the first moment of a request to its end
  let gefragt = false; // a picker was asked for since the last yes

  // Electron reads this on every request for a screen, right before it asks a picker, Apple's or ours
  const optionen = { get useSystemPicker() { gefragt = true; return plattform === 'darwin'; } };

  const app = () => { const f = fenster(); return f && !f.isDestroyed() ? f : null; };
  const erlaubt = (rahmen) => { const f = app(); return !!f && !!rahmen && !!darf({ sender: f.webContents, senderFrame: rahmen }); };

  /** Electron's permission request for a screen: the app window's own page, never a frame in it or a window it opened */
  function recht(webContents, details) {
    const f = app();
    if (!f || webContents !== f.webContents || !details || details.isMainFrame !== true) return false;
    const rahmen = { url: details.requestingUrl };
    return !!darf({ sender: { mainFrame: rahmen }, senderFrame: rahmen });
  }

  /**
   * For session.setPermissionRequestHandler, a request that names no microphone or camera. Chromium's older way
   * (getUserMedia with chromeMediaSource) arrives here looking just the same, and would hand the page any screen it names, with
   * nobody asked. But with the real one the picker is asked for inside the yes. If it was not, the page ends on the spot,
   * before a picture reaches it, and loads anew. The web app never asks that way.
   */
  function erlauben(webContents, details, antworten) {
    if (!recht(webContents, details)) { antworten(false); return; }
    gefragt = false;
    antworten(true);
    if (gefragt || webContents.isDestroyed()) return;
    // A reload while the process is still going does nothing
    webContents.once('render-process-gone', () => { setImmediate(() => { if (!webContents.isDestroyed()) webContents.reload(); }); });
    webContents.forcefullyCrashRenderer();
  }

  async function lesen() {
    let zeit;
    const zuLang = new Promise((_ja, nein) => { zeit = setTimeout(() => nein(new Error('zu lang')), listeMs); });
    try {
      const alle = await Promise.race([quellen({ types: ['screen', 'window'], thumbnailSize: BILD, fetchWindowIcons: true }), zuLang]);
      const weg = new Set(BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && !teilbar(w)).map((w) => nummerVon(w.getMediaSourceId())));
      return alle.filter((q) => q.id.startsWith('screen:') || !weg.has(nummerVon(q.id)));
    } finally { clearTimeout(zeit); }
  }

  /** The picker, hidden until it has something to show → its window and `ende`, which comes when it or the page behind it goes */
  function aufmachen(haupt) {
    const w = new BrowserWindow({
      parent: haupt, modal: true, show: false, frame: false, ...mitte(haupt, GROSS), minWidth: 480, minHeight: 200,
      maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, title: 'Bildschirm teilen', backgroundColor: GRUND[aussehen()] || GRUND.dark,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, partition: 'teilen', spellcheck: false },
    });
    const seite = haupt.webContents;
    const zu = () => { if (!w.isDestroyed()) w.destroy(); };
    const weiter = (e) => { if (!e || (e.isMainFrame && !e.isSameDocument)) zu(); };
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.on('render-process-gone', zu);
    seite.on('did-start-navigation', weiter);
    seite.on('render-process-gone', zu);
    haupt.on('hide', zu);
    const ende = new Promise((ja) => {
      w.on('closed', () => {
        if (!seite.isDestroyed()) { seite.removeListener('did-start-navigation', weiter); seite.removeListener('render-process-gone', zu); }
        if (!haupt.isDestroyed()) haupt.removeListener('hide', zu);
        ja(null);
      });
    });
    return { w, zu, ende };
  }

  async function waehlen(anfrage) {
    if (!anfrage.videoRequested || !anfrage.userGesture || !erlaubt(anfrage.frame)) return null;
    if (offen) { if (!offen.w.isDestroyed() && offen.w.isVisible()) offen.w.focus(); return null; }
    const ton = !!anfrage.audioRequested && plattform === 'win32';
    const { w, zu, ende } = offen = aufmachen(app());
    try {
      const wahl = (async () => {
        let liste = [];
        let bild;
        const ohneRecht = plattform === 'darwin' && macRecht() !== 'granted';
        try {
          // Without the permission this is what makes the Mac ask her, and puts the app into its list of apps
          liste = await lesen();
          bild = ohneRecht || !liste.length ? null : ansicht(liste, { ton, aussehen: aussehen() });
        } catch { bild = null; }
        bild = bild || { art: ohneRecht ? 'recht' : 'fehler', aussehen: aussehen() };
        await w.loadFile(path.join(__dirname, 'ui', 'teilen.html'));
        await w.webContents.executeJavaScript(`zeigen(${JSON.stringify(bild)})`);
        if (bild.art !== 'wahl') w.setBounds(mitte(app(), KLEIN));
        w.show();
        const antwort = await w.webContents.executeJavaScript('wahl');
        if (bild.art === 'recht' && antwort === 'einstellungen') oeffnen(MAC_RECHT);
        return gewaehlt(antwort, bild.art === 'wahl' ? liste : [], { ton });
      })();
      wahl.catch(() => {}); // the window went while it loaded: `ende` says so
      const r = await Promise.race([wahl, ende]);
      // She may have been led to another page meanwhile
      return r && erlaubt(anfrage.frame) ? stromVon(r) : null;
    } finally {
      zu();
      offen = null;
    }
  }

  /** For session.setDisplayMediaRequestHandler. Every way out answers, once: the page never hangs. null = no */
  async function anfrage(frage, antworten) {
    let strom = null;
    try { strom = await waehlen(frage); } catch { /* a no */ }
    try { antworten(strom); } catch { /* the page is gone; a no makes nothing else throw */ }
  }

  return { anfrage, erlauben, optionen };
}

module.exports = { ansicht, createTeilen, gewaehlt, stromVon, MAC_RECHT };
