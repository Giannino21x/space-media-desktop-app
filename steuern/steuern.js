// «Computer steuern» in the desktop app: puts together the run (ablauf.js), the Windows helper (helfer.js), the island
// (insel/insel.js, `anzeige`) and the marks (ui/marken). The island shows every step, the question and the pause; there
// is no bar of its own. Nothing happens here without the person seeing it: without the island nothing runs.
//
// The marks have a window: the whole screen, transparent, always click-through, never focused.
// The person's Esc, clicks and keys come from the global hook (insel/hook.js); it only listens.

const { app, BrowserWindow, powerMonitor, screen, shell } = require('electron');
const path = require('path');
const { hookNehmen } = require('../insel/hook');
const { SATZ, createAblauf } = require('./ablauf');
const { createEigene, deuten } = require('./eingabe');
const { createHelfer, helferPfad } = require('./helfer');
const { createStarter } = require('./starten');

const SCHONFRIST_MS = 400;    // a click already on its way when the question appears is no answer
const MARKEN_MS = 6_000;
const EINSCHALTEN_MS = 55_000; // the question outside a turn: she may still be looking at the app's settings
const SEITE_WIEDER_MS = 60_000; // after a no, a page of the app may bring that question up again
const NACH_STOPP_MS = 4_000;  // as long as the page waits for the stop to arrive (web repo lib/insel/zug.ts)
const ZUG_STILL_MS = 90_000;  // no call and no end of the turn: the connection is gone, the display goes too

/** Every process of the app: main, renderers (app window, island, pill, pet, marks), GPU and services */
const eigenePids = () => [...new Set([process.pid, ...app.getAppMetrics().map((p) => p.pid)])].filter((p) => p > 0);

/**
 * @param {object} o
 * @param {() => boolean} o.zeigenFrei             this account has «Auf etwas zeigen» at all: opens only gezeigtes(), never a call
 * @param {() => boolean} o.frei                   this account has «Computer steuern» at all (insel/frei.js); without it every call is refused
 * @param {(wolke: boolean) => boolean} o.an       the person's switch; `wolke`: for a turn in the cloud she was told where the screen goes
 * @param {(wolke: boolean) => void} o.einschalten
 * @param {object} o.anzeige                       the island: melden(ereignis of zustand.js), auftreten(), sichtbar(), ueber(), frei(), ausweichen(punkt)
 * @param {(id: string) => { ergebnis: object, ort: object }|null} [o.gezeigtes]  what the person pointed at, once (insel/zeigen.js)
 * @param {(zeile: string) => void} [o.log]        kinds and codes only, never anything from the screen
 * @param {object} [o.helfer]                      for tests
 */
function createSteuernHost({ frei = () => false, zeigenFrei = () => false, an, einschalten, anzeige, gezeigtes = () => null, log = () => {}, helfer = null, helferBauen = createHelfer }) {
  const h = helfer || helferBauen({ pfad: helferPfad({ verpackt: app.isPackaged, ressourcen: process.resourcesPath }), eigene: eigenePids });
  const eigene = createEigene();
  let marken = null;
  let hook = null;
  let gesperrt = false;      // the screen is locked
  let zug = null;            // the turn that is steering
  const gestoppteZuege = new Set();
  // She stopped a turn that had not touched the computer yet, so its number is unknown here. With her own subscription it may
  // still begin to steer until its process has ended: for a moment no turn may that is new here…
  let neueErstAb = -Infinity;
  let stoppt = false;
  const frisch = new Set();  // …except the one that has just fetched what she pointed at after the stop
  const wolken = new Set();  // the turns that run in the cloud (insel/schritte.js)
  let frage = null;          // { id, art, ab, antworten }
  let neinUm = -Infinity;    // when «Computer steuern» was last refused or left unanswered
  let frageNr = 0;
  let stilleUhr = null;
  let markenUhr = null;
  let markenListe = [];
  let zu = false;

  const lebt = (f) => !!f && !f.isDestroyed();

  // ---- the marks ----

  function markenAnlegen() {
    if (lebt(marken)) return;
    marken = new BrowserWindow({
      ...screen.getPrimaryDisplay().bounds, title: 'SPACE Marken', show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, movable: false, minimizable: false, maximizable: false, closable: false, fullscreenable: false,
      skipTaskbar: true, hasShadow: false, focusable: false, alwaysOnTop: true, roundedCorners: false, thickFrame: false,
      type: process.platform === 'win32' ? 'toolbar' : undefined,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'insel', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false },
    });
    marken.setAlwaysOnTop(true, 'screen-saver');
    marken.setIgnoreMouseEvents(true, { forward: false });
    marken.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    marken.webContents.on('will-navigate', (e) => e.preventDefault());
    marken.webContents.once('did-finish-load', () => markenSenden());
    marken.loadFile(path.join(__dirname, 'ui', 'marken.html'));
  }
  const markenSenden = () => { if (lebt(marken)) marken.webContents.send('steuern:marken', markenListe); };

  function markenWeg() {
    clearTimeout(markenUhr);
    markenListe = [];
    if (lebt(marken)) { markenSenden(); marken.hide(); }
  }

  function marke({ x, y, breite, hoehe, text }) {
    markenAnlegen();
    // The helper counts in pixels, the windows in points of the display they are on
    const r = screen.screenToDipRect(null, { x, y, width: breite, height: hoehe });
    const d = screen.getDisplayMatching(r).bounds;
    const alt = marken.getBounds();
    if (alt.x !== d.x || alt.y !== d.y || alt.width !== d.width || alt.height !== d.height) { markenListe = []; marken.setBounds(d); }
    markenListe = [...markenListe, { x: r.x - d.x, y: r.y - d.y, breite: r.width, hoehe: r.height, text }].slice(-8);
    marken.showInactive();
    markenSenden();
    clearTimeout(markenUhr);
    markenUhr = setTimeout(markenWeg, MARKEN_MS);
  }

  // ---- what the island shows ----

  function stille(ms) {
    clearTimeout(stilleUhr);
    stilleUhr = ms ? setTimeout(() => zugEnde(zug, true), ms) : null;
  }

  /** From the run: «ruhe» between two calls means the bot is thinking, the turn is still on. */
  function melden({ zustand, satz }) {
    if (zug === null || zustand === 'fragt') return; // the question shows itself
    stille(zustand === 'ruhe' ? ZUG_STILL_MS : 0);
    if (zustand === 'pause') anzeige.melden({ art: 'pause' });
    else anzeige.melden({ art: 'handelt', satz: zustand === 'arbeitet' ? satz || 'Arbeitet' : 'Überlegt' });
  }

  function fragen({ art, ziel, programm, text, wolke = wolken.has(zug) }, signal) {
    return new Promise((r) => {
      const id = ++frageNr;
      const fertig = (ja) => {
        if (!frage || frage.id !== id) return;
        frage = null;
        if (art === 'einschalten' && !ja) neinUm = Date.now();
        // Whoever ended it: a question nobody waits for does not stay on the screen
        if (zug !== null) anzeige.melden({ art: 'frageWeg' });
        r(ja);
      };
      frage = { id, art, ab: Date.now() + SCHONFRIST_MS, antworten: fertig };
      signal.addEventListener('abort', () => fertig(false), { once: true });
      anzeige.melden({ art: 'fragt', frage: { id, art, ziel, programm, text, wolke } });
    });
  }

  // ---- the person's own input ----

  function hookStarten() {
    if (hook) return;
    try {
      const { uIOhook, loslassen } = hookNehmen();
      const ereignis = (art) => (e) => {
        if (zug === null && !frage) return;
        const was = deuten({ art, code: e.keycode }, eigene.jetzt);
        if (was === 'stopp') { stopp(); return; }
        if (zug === null || was !== 'eingriff' || (art === 'maus' && anzeige.ueber())) return;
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
    an: (z) => an(wolken.has(z)),
    einschalten: (z) => einschalten(wolken.has(z)),
    // Without the hook there is no Esc and no take-over: then nothing runs
    sichtbar: () => zug !== null && !gesperrt && !!hook && anzeige.sichtbar(),
    fragen,
    starten: createStarter({ shell }),
    melden,
    zeigen: marke,
    freimachen: (ort) => anzeige.ausweichen(screen.screenToDipPoint(ort)),
    eigeneEingabe: (e) => eigene.setzen(e),
    log,
  });

  function abgang() {
    if (hook) hook.aus();
    hook = null;
    markenWeg();
    h.beenden();
  }

  /** `ersetzt`: her next sentence took the turn's place, so the island already shows the new one and must not hear of a stop */
  function stopp({ ersetzt = false } = {}) {
    if (zug === null) {
      if (frage) frage.antworten(false); else if (!stoppt) { neueErstAb = Date.now() + NACH_STOPP_MS; frisch.clear(); }
      return;
    }
    log('steuern: gestoppt');
    const war = zug;
    // The turn may still call: it gets «gestoppt» and shows nothing (aufruf below)
    gestoppteZuege.add(war);
    zug = null;
    stille(0);
    ablauf.stopp(war);
    // The island answers with a stop of its own: this turn was known, no other one has to wait
    stoppt = true;
    if (!ersetzt) anzeige.melden({ art: 'stopp' });
    stoppt = false;
    abgang();
  }

  function zugEnde(id, still = false) {
    ablauf.zugEnde(id);
    if (zug === null || String(id) !== zug) return;
    zug = null;
    stille(0);
    anzeige.melden({ art: 'steuernEnde', still });
    abgang();
  }

  /** How long a page of the app may not bring the question up again; 0 = it may */
  const seiteWartetMs = () => Math.max(0, neinUm + SEITE_WIEDER_MS - Date.now());

  /**
   * Her switch goes on for the first time, outside a turn (the app's settings, the sheet at the island): the island asks, and
   * only a click there is a yes. null = not now (a turn is on, a question stands there); else a promise of her answer.
   * `vonSeite`: the app's page brought it up. A foreign script there must not make it pop up again and again.
   */
  function einschaltenFragen({ wolke = false, vonSeite = false } = {}) {
    if (!frei() || (vonSeite && seiteWartetMs())) return null;
    if (zu || gesperrt || zug !== null || frage || !anzeige.frei()) return null;
    const uhr = new AbortController();
    const timer = setTimeout(() => uhr.abort(), EINSCHALTEN_MS);
    hookStarten(); // Esc
    const antwort = fragen({ art: 'einschalten', ziel: '', programm: '', text: '', wolke }, uhr.signal);
    void anzeige.auftreten().then(() => { if (!anzeige.sichtbar()) uhr.abort(); });
    return antwort.then((ja) => {
      clearTimeout(timer);
      if (zug !== null) return false; // a turn took its place
      anzeige.melden({ art: 'steuernEnde', still: !ja, satz: 'Eingeschaltet' });
      abgang();
      return ja;
    });
  }

  const sperre = () => { gesperrt = true; stopp(); };
  const entsperrt = () => { gesperrt = false; };
  powerMonitor.on('lock-screen', sperre);
  powerMonitor.on('suspend', sperre);
  powerMonitor.on('unlock-screen', entsperrt);
  powerMonitor.on('resume', entsperrt);

  return {
    /** One call of the bot's tool in the turn `id`: { schritte? } → { ok, text, bild? }. */
    async aufruf(id, angaben, { wolke = false, fremd = false } = {}) {
      // Before anything else: no window, no question, no helper
      if (zu || !frei()) return { ok: false, text: SATZ.fehlt };
      const z = String(id);
      if (wolke) wolken.add(z);
      if (zug !== z && !wolke && !frisch.has(z) && Date.now() < neueErstAb && !gestoppteZuege.has(z)) { gestoppteZuege.add(z); log('steuern: kam nach dem Stopp'); }
      if (gestoppteZuege.has(z)) return { ok: false, text: SATZ.gestoppt };
      if (zug !== z) { if (zug === null && frage) frage.antworten(false); zug = z; anzeige.melden({ art: 'handelt', satz: 'Schaut' }); }
      stille(0);
      hookStarten();
      await anzeige.auftreten();
      if (!frei()) return { ok: false, text: SATZ.fehlt };
      return ablauf.aufruf(z, angaben, { fremd });
    },
    /**
     * What the person pointed at when she asked, for the turn `id`: { ok, text, bild? }. Needs no switch, she showed it
     * herself, but the server's yes for pointing (insel/frei.js), which is not the one for this host. If the turn then works at the computer, it starts at that place.
     */
    gezeigtes(id, kennung) {
      const g = zu || !zeigenFrei() ? null : gezeigtes(kennung);
      if (!g) return { ok: false, text: '' };
      ablauf.beginntBei(id, g.ort);
      frisch.add(String(id));
      return g.ergebnis;
    },
    /** The turn `id` starts where she pointed, if it works at the computer at all */
    beginntBei(id, ort) { if (!zu) ablauf.beginntBei(id, ort); },
    zugEnde(id) { gestoppteZuege.delete(String(id)); frisch.delete(String(id)); zugEnde(id); wolken.delete(String(id)); },
    stopp,
    einschaltenFragen,
    seiteWartetMs,
    weiter() { ablauf.weiter(); },
    /** She points while the bot works: nothing of it goes on underneath, until she let it go again */
    halten() { markenWeg(); ablauf.halten(); },
    loslassen() { ablauf.loslassen(); },
    /** An answer from the island: only to the question that stands there, and not in its first moment. */
    antwort(id, ja) { if (frage && id === frage.id && Date.now() >= frage.ab) frage.antworten(ja === true); },
    get arbeitet() { return zug !== null; },
    /** A setting changed: did the switch go off while the bot works? It is off, too, while she is asked to switch it on. */
    schalterGeaendert() { if (!frei()) { if (zug !== null || frage) stopp(); } else if (zug !== null && !(frage && frage.art === 'einschalten') && !an(wolken.has(zug))) stopp(); },
    shutdown() {
      if (zu) return;
      zu = true;
      stopp();
      stille(0);
      abgang();
      powerMonitor.removeListener('lock-screen', sperre);
      powerMonitor.removeListener('suspend', sperre);
      powerMonitor.removeListener('unlock-screen', entsperrt);
      powerMonitor.removeListener('resume', entsperrt);
      if (lebt(marken)) marken.destroy();
      marken = null;
    },
  };
}

module.exports = { createSteuernHost, eigenePids };
