// «Computer steuern» in the desktop app: puts together the run (ablauf.js), the Windows helper (helfer.js), the bar at
// the bottom of the screen (ui/leiste) and the marks (ui/marken). The bar has a window of its own, not the dictation pill:
// the pill is invisible while the SPACE Pet is on, and nothing may happen here without the person seeing it.
//
// Two windows like the island's: transparent, always on top, never focused, so the keyboard stays where the person types.
//   leiste  what the bot is doing + Stopp; the pause; the question. Clicks only on what is drawn (cursor poll).
//   marken  the whole screen, always click-through: frames around what the bot points at.
// The person's Esc, clicks and keys come from the global hook (insel/hook.js); it only listens.

const { app, BrowserWindow, ipcMain, powerMonitor, screen, shell } = require('electron');
const path = require('path');
const { hookNehmen } = require('../insel/hook');
const { imRechteck, petArbeitsbereich, pillenRahmen } = require('../insel/regeln');
const { SATZ, createAblauf } = require('./ablauf');
const { createEigene, deuten } = require('./eingabe');
const { createHelfer, helferPfad } = require('./helfer');
const { createStarter } = require('./starten');

const LEISTE = { breite: 480, hoehe: 300, abstand: 20 }; // above the resting dictation pill
const POLL_MS = 33;
const SCHONFRIST_MS = 400;    // a click already on its way when the question appears is no answer
const MARKEN_MS = 6_000;
const MELDUNG_MS = 1_800;
const ZUG_STILL_MS = 90_000;  // no call and no end of the turn: the connection is gone, the bar goes too

/** Every process of the app: main, renderers (app window, island, pill, pet, bar), GPU and services */
const eigenePids = () => [...new Set([process.pid, ...app.getAppMetrics().map((p) => p.pid)])].filter((p) => p > 0);

/**
 * @param {object} o
 * @param {() => boolean} o.an                     the person's switch
 * @param {() => void} o.einschalten
 * @param {() => 'hell'|'dunkel'} [o.aussehen]
 * @param {() => { name: string, farbe: string|null }} [o.bot]   who is steering (name and eye colour)
 * @param {(zeile: string) => void} [o.log]        kinds and codes only, never anything from the screen
 * @param {object} [o.helfer]                      for tests
 */
function createSteuernHost({ an, einschalten, aussehen = () => 'dunkel', bot = () => ({ name: 'SPACE Bot', farbe: null }), log = () => {}, helfer = null, helferBauen = createHelfer }) {
  const h = helfer || helferBauen({ pfad: helferPfad({ verpackt: app.isPackaged, ressourcen: process.resourcesPath }), eigene: eigenePids });
  const eigene = createEigene();
  let leiste = null;
  let marken = null;
  let hook = null;
  let poll = null;
  let flaechen = [];
  let durchklick = true;
  let gesperrt = false;      // the screen is locked
  let zug = null;            // the turn that is steering
  const gestoppteZuege = new Set();
  let lage = { zustand: 'aus' };
  let frage = null;          // { id, ab, antworten }
  let frageNr = 0;
  let ausUhr = null;
  let markenUhr = null;
  let markenListe = [];
  let geladen = null;        // resolves when the bar listens
  let zu = false;

  const lebt = (f) => !!f && !f.isDestroyed();
  const senden = (f, kanal, daten) => { if (lebt(f)) f.webContents.send(kanal, daten); };

  // ---- windows ----

  function fenster(titel, rahmen, seite) {
    const f = new BrowserWindow({
      ...rahmen, title: titel, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, movable: false, minimizable: false, maximizable: false, closable: false, fullscreenable: false,
      skipTaskbar: true, hasShadow: false, focusable: false, alwaysOnTop: true, roundedCorners: false, thickFrame: false,
      type: process.platform === 'win32' ? 'toolbar' : undefined,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'insel', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false },
    });
    f.setAlwaysOnTop(true, 'screen-saver');
    f.setIgnoreMouseEvents(true, { forward: false });
    f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    f.webContents.on('will-navigate', (e) => e.preventDefault());
    f.loadFile(path.join(__dirname, 'ui', seite));
    return f;
  }

  function leistenRahmen() {
    const d = screen.getPrimaryDisplay();
    return pillenRahmen(petArbeitsbereich(d.workArea, d.bounds), LEISTE.breite, LEISTE.hoehe, LEISTE.abstand);
  }

  function anlegen() {
    if (lebt(leiste)) return;
    let ja;
    geladen = new Promise((r) => { ja = r; });
    geladen.ja = ja;
    durchklick = true;
    leiste = fenster('SPACE Computer steuern', leistenRahmen(), 'leiste.html');
    // The bar crashed: nobody sees anything any more, so nothing may go on
    leiste.webContents.on('render-process-gone', () => { const alt = leiste; leiste = null; stopp(); if (lebt(alt)) alt.destroy(); });
    marken = fenster('SPACE Marken', screen.getPrimaryDisplay().bounds, 'marken.html');
    marken.webContents.once('did-finish-load', () => { if (markenListe.length) senden(marken, 'steuern:marken', markenListe); });
  }

  /** Before the first call of a turn: the bar is there and listens, the hook runs. */
  async function auftritt() {
    anlegen();
    let uhr;
    await Promise.race([geladen, new Promise((r) => { uhr = setTimeout(r, 4000); })]);
    clearTimeout(uhr);
    if (!lebt(leiste)) return;
    leiste.setBounds(leistenRahmen());
    leiste.showInactive();
    hookStarten();
    if (!poll) poll = setInterval(takt, POLL_MS);
  }

  function abgang() {
    if (poll) clearInterval(poll);
    poll = null;
    if (hook) hook.aus();
    hook = null;
    flaechen = [];
    markenWeg();
    if (lebt(leiste)) leiste.hide();
    h.beenden();
  }

  function ueberLeiste() {
    if (!lebt(leiste) || !leiste.isVisible()) return false;
    const p = screen.getCursorScreenPoint();
    const b = leiste.getBounds();
    return flaechen.some((f) => imRechteck({ x: p.x - b.x, y: p.y - b.y }, f, 0));
  }

  function takt() {
    if (!lebt(leiste)) return;
    const neu = !ueberLeiste();
    if (neu !== durchklick) { durchklick = neu; leiste.setIgnoreMouseEvents(neu, { forward: false }); }
  }

  // ---- what the bar shows ----

  function zeigen(neu) {
    lage = { ...neu, bot: bot(), aussehen: aussehen() };
    senden(leiste, 'steuern:lage', lage);
  }

  function stillUhr(ms, fn) {
    clearTimeout(ausUhr);
    ausUhr = ms ? setTimeout(fn, ms) : null;
  }

  /** From the run: «ruhe» between two calls means the bot is thinking, the turn is still on. */
  function melden({ zustand, satz }) {
    if (zug === null || zustand === 'fragt') return; // the question shows itself
    if (zustand === 'pause') { zeigen({ zustand: 'pause' }); return; }
    if (zustand === 'arbeitet') { stillUhr(0); zeigen({ zustand: 'arbeitet', satz: satz || 'Arbeitet' }); return; }
    zeigen({ zustand: 'arbeitet', satz: 'Überlegt' });
    stillUhr(ZUG_STILL_MS, () => zugEnde(zug));
  }

  function fragen({ art, ziel, programm, text }, signal) {
    return new Promise((r) => {
      const id = ++frageNr;
      const fertig = (ja) => { if (frage && frage.id === id) { frage = null; r(ja); } };
      frage = { id, ab: Date.now() + SCHONFRIST_MS, antworten: fertig };
      signal.addEventListener('abort', () => fertig(false), { once: true });
      zeigen({ zustand: 'fragt', frage: { id, art, ziel, programm, text } });
    });
  }

  function markenWeg() {
    clearTimeout(markenUhr);
    markenListe = [];
    if (lebt(marken)) { senden(marken, 'steuern:marken', []); marken.hide(); }
  }

  function marke({ x, y, breite, hoehe, text }) {
    if (!lebt(marken)) return;
    // The helper counts in pixels, the windows in points of the display they are on
    const r = screen.screenToDipRect(null, { x, y, width: breite, height: hoehe });
    const d = screen.getDisplayMatching(r).bounds;
    const alt = marken.getBounds();
    if (alt.x !== d.x || alt.y !== d.y || alt.width !== d.width || alt.height !== d.height) { markenListe = []; marken.setBounds(d); }
    markenListe = [...markenListe, { x: r.x - d.x, y: r.y - d.y, breite: r.width, hoehe: r.height, text }].slice(-8);
    marken.showInactive();
    senden(marken, 'steuern:marken', markenListe);
    clearTimeout(markenUhr);
    markenUhr = setTimeout(markenWeg, MARKEN_MS);
  }

  // ---- the person's own input ----

  function hookStarten() {
    if (hook) return;
    try {
      const { uIOhook, loslassen } = hookNehmen();
      const ereignis = (art) => (e) => {
        if (zug === null) return;
        const was = deuten({ art, code: e.keycode }, eigene.jetzt);
        if (was === 'stopp') { stopp(); return; }
        if (was !== 'eingriff' || (art === 'maus' && ueberLeiste())) return;
        markenWeg();
        ablauf.eingriff();
      };
      const hoerer = { keydown: ereignis('taste'), mousedown: ereignis('maus'), wheel: ereignis('rad') };
      for (const [name, fn] of Object.entries(hoerer)) uIOhook.on(name, fn);
      hook = { aus() { for (const [name, fn] of Object.entries(hoerer)) uIOhook.off(name, fn); loslassen(); } };
    } catch (err) {
      log(`steuern: Tastatur-Hook nicht verfügbar: ${err.code || err.name}`);
    }
  }

  const ablauf = createAblauf({
    helfer: h,
    an,
    einschalten,
    // Without the hook there is no Esc and no take-over: then nothing runs
    sichtbar: () => zug !== null && !gesperrt && !!hook && lebt(leiste) && leiste.isVisible(),
    fragen,
    starten: createStarter({ shell }),
    melden,
    zeigen: marke,
    eigeneEingabe: (e) => eigene.setzen(e),
    log,
  });

  function stopp() {
    if (zug === null) return;
    log('steuern: gestoppt');
    ablauf.stopp(zug);
    gestoppteZuege.add(zug);
    markenWeg();
    // The turn may still call: it gets «gestoppt» without a window (aufruf below)
    zug = null;
    zeigen({ zustand: 'meldung', satz: 'Gestoppt' });
    stillUhr(MELDUNG_MS, () => { zeigen({ zustand: 'aus' }); stillUhr(220, abgang); });
  }

  function zugEnde(id) {
    ablauf.zugEnde(id);
    if (zug === null || String(id) !== zug) return;
    zug = null;
    zeigen({ zustand: 'aus' });
    stillUhr(220, abgang);
  }

  // ---- IPC ----

  const kanaele = [];
  const kanal = (name, handler) => {
    kanaele.push(name);
    ipcMain.handle(name, (event, daten) => {
      const vonLeiste = lebt(leiste) && event.sender === leiste.webContents;
      if (!vonLeiste) throw new Error('Nicht erlaubt.');
      return handler(daten);
    });
  };
  kanal('steuern:bereit', () => { if (geladen) geladen.ja(); return lage; });
  kanal('steuern:flaechen', (rects) => {
    flaechen = Array.isArray(rects) ? rects.slice(0, 4).filter((r) => r && [r.x, r.y, r.width, r.height].every(Number.isFinite)) : [];
  });
  kanal('steuern:taste', (d) => {
    const was = d && d.was;
    if (was === 'stopp') stopp();
    else if (was === 'weiter') ablauf.weiter();
    else if ((was === 'ja' || was === 'nein') && frage && d.id === frage.id && Date.now() >= frage.ab) frage.antworten(was === 'ja');
  });

  const sperre = () => { gesperrt = true; stopp(); };
  const entsperrt = () => { gesperrt = false; };
  powerMonitor.on('lock-screen', sperre);
  powerMonitor.on('suspend', sperre);
  powerMonitor.on('unlock-screen', entsperrt);
  powerMonitor.on('resume', entsperrt);

  return {
    /** One call of the bot's tool in the turn `id`: { schritte? } → { ok, text, bild? }. */
    async aufruf(id, angaben) {
      const z = String(id);
      if (zu) return { ok: false, text: SATZ.fehlt };
      if (gestoppteZuege.has(z)) return ablauf.aufruf(z, angaben);
      zug = z;
      stillUhr(0);
      await auftritt();
      return ablauf.aufruf(z, angaben);
    },
    zugEnde(id) { gestoppteZuege.delete(String(id)); zugEnde(id); },
    stopp,
    get arbeitet() { return zug !== null; },
    /** The switch went off while the bot works */
    schalterGeaendert() { if (!an()) stopp(); },
    shutdown() {
      if (zu) return;
      zu = true;
      stopp();
      clearTimeout(ausUhr);
      abgang();
      for (const k of kanaele) ipcMain.removeHandler(k);
      powerMonitor.removeListener('lock-screen', sperre);
      powerMonitor.removeListener('suspend', sperre);
      powerMonitor.removeListener('unlock-screen', entsperrt);
      powerMonitor.removeListener('resume', entsperrt);
      for (const f of [leiste, marken]) if (lebt(f)) f.destroy();
      leiste = null;
      marken = null;
    },
  };
}

module.exports = { createSteuernHost };
