// The island («Insel») — SPACE at the top edge of the screen, outside the app window, the way a notch companion
// lives in the notch. It keeps living when the app window is closed (tray, main.js): the SPACE face peeks out when
// the pointer touches the top centre, opens on a click, shows what the bots are doing, asks for approvals, takes a
// dropped file, and — the core — Flow dictation anywhere: hold the right Ctrl, speak, let go, the words are pasted
// where you type.
//
// Behaviour after Coucou for Windows (MIT code, Louis Raillé) — our own face, icons and sounds. Two windows, both
// transparent, always on top, never focused unless the person types into them:
//   insel  top centre. Hidden it is a small click-through strip; a slow poll here sees the pointer reach the top 10 px
//          (wakes the island) and the hook sees a press there (opens it) — the page itself gets no reliable mouse
//          events in such a small window. Visible it is a 720×320 panel, click-through outside the island's shape. The cursor poll decides click-through in the
//          same tick it reads the cursor (an IPC round trip loses clicks); while the left button is held inside the
//          panel it takes the mouse, so a file dragged from Explorer finds a drop target.
//          A turn with the bot (zug.js: pointing, thinking, steering, its question, its answer) shows here too, over
//          whatever the island showed; with the island switched off the window comes for the turn only.
//   pille  bottom centre above the taskbar: the resting capsule, the toolbar on hover, the listening face.
//   pet    bottom right (pet.js): the island's head on its own; while it is on, the pill records unseen and the
//          pet shows the listening pill next to the figure and throws the words to the pointer before the paste.
// The UI is local (insel/ui); the data comes from the app's API through the app's own session (cookies), so the
// island signs in with the app and every AI step follows the person's KI-Option on the server (voice/transcribe).

const fs = require('fs');
const path = require('path');
const { BrowserWindow, screen, ipcMain, clipboard, nativeImage, session, nativeTheme, powerMonitor } = require('electron');
const { hookNehmen } = require('./hook');
const { createTuer } = require('../tuer');
const {
  diktatTaste, inselRahmen, streifenUnter, pillenRahmen, imRechteck, inselLage, multipart, formular, notizErgebnis, liveWeg, liveErgebnis, LIVE_SCHLUSS_MS, diktatFehler, aufraeumen, einstellungPruefen, tasteVon, LETZTES_MS, nochDa, inselZiehen, inselAnteil, inselAufbau, inselAnteilFuer, groesseFaktor, aussehenWirksam, lageFuerInsel, freigabenAbfragen,
  petFarbe,
} = require('./regeln');
const { GESICHT_PX, gesichtDatei, teamFuerInsel, meetingAus } = require('./regeln');
const { diktatWeg } = require('../lokal-regeln');
const { createPet } = require('./pet');
const { absageImText, grundFuer } = require('./grund');
const { createZug } = require('./zug');
const { createZeigen } = require('./zeigen');
const { createMarke } = require('./marke');
const { createFrei } = require('./frei');
const { createAbgeben } = require('./abgeben');
const { createSchritte } = require('./schritte');
const { createStand } = require('./stand');
const { createVorlesen, GEHT_NICHT } = require('./vorlesen');
const { createMeeting } = require('./aufnahme');
const { lesbar } = require('./sprechtext');
const { stimmeDesBots } = require('./stimmen');
const { huelleVon, neuerWert } = require('./huelle');
const { createDateien } = require('./dateien');
const { MAIL_BYTES } = require('./ui/anhang');
const { blank } = require('./ui/gliederung');
const { haeltGezeigtes, laeuftNoch, zugLaeuft } = require('./zustand');
const { createLive } = require('./live');

// 400 high since S7: the sheet «Anpassen» has up to five rows plus the group switch (transparent, click-through outside)
const PANEL = { breite: 720, hoehe: 400 };
const STREIFEN = { breite: 300, hoehe: 10 }; // the hidden island: easy to hit at the top centre, a small handle shows where
const PILLE = { breite: 520, hoehe: 170, abstand: 4 };
const TREFFER_RAND = 14;          // a click near the island must never be swallowed
const ZIEH_RAND = 40;             // a file dragged this close to the island is meant for it
const STREIFEN_POLL_MS = 50;      // hidden: watch the top edge
const POLL_MS = 16;
const PILLE_POLL_MS = 33;
const LAGE_MS = 20_000;
const LAGE_OFFEN_MS = 6_000;
const LAGE_ABGEMELDET_MS = 5 * 60_000; // nobody signed in (401): a sign-in wakes the island at once
const LAGE_NACHFRAGE_MS = 20_000;       // a 401 although there is a session: asked once more, it may have been a single one
const ANMELDUNG_WARTE_MS = 300;        // a long session is stored in several cookies: ask once, when all are there
// Supabase's session cookie (long ones in parts «.0», «.1»), not its «-code-verifier»
const SITZUNGS_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;
const FIRMA_COOKIE = 'sme-firma'; // web: lib/konto/firma-hinweis.ts
const EINFUEGEN_WARTE_MS = 40;
const ZURUECK_MS = 700;
const TON_FRIST_MS = 15_000; // until the voice's first bytes; the very first call of a voice takes up to 13 s

const STANDARD = {
  an: true, diktat: true, toene: true, hoverOeffnen: false, begruesst: false,
  // the SPACE Pet (pet.js): on by default; its name, its spot, hidden until (ms, −1 = until brought back), its counter
  pet: true, petName: '', petLage: null, petVersteckt: 0, petZaehler: null,
  // lokalDiktat: dictation through the model on this PC (lokal.js) as soon as it is there — tray «Diktat auf diesem PC»
  lokalDiktat: true,
  // pointing at something and asking (zeigen.js); zeigenGesehen: she sent such a turn once, the first-time hint is over
  // zeigenCloudGesehen: the same for the sentence that it leaves this computer in a turn in the cloud (abgeben.js)
  zeigen: true, zeigenGesehen: false, zeigenCloudGesehen: false,
  // the bot reads its answers aloud (vorlesen.js): off until the person switches it on
  vorlesen: false,
  // «Computer steuern» (steuern/steuern.js): off until the person switches it on
  steuern: false,
  // the person confirmed the first switching on at the island or in the tray (never a page of the app: `steuernWaehlen`)
  steuernBestaetigt: false,
  // The sentence that the screen goes to the server and the model in a turn in the cloud stood in that question (schritte.js)
  steuernCloudGesehen: false,
  // where the island sits along the top edge (S5): { aufbau, x } — dragged on this screen set-up; null = the middle
  inselLage: null,
  // S7: size, look («app» = like the app: appAussehen is the app page's data-theme), what the island shows, microphone
  inselGroesse: 'normal', inselAussehen: 'app', appAussehen: null, zeigtLaeufe: true, zeigtFreigaben: true, mikrofon: null,
};
/** What the app's settings (Einstellungen → Bot → Insel) may read and change — never the internal flags. */
// v4 (Desktop 1.0.13): lokalDiktat (dictation through the model on this PC) plus the read-only lokalBereit.
// v6: `steuern` («Computer steuern»); the first time on this computer only a click at the island switches it on.
// From 1.0.25 on `zeigen`, `steuern`, `steuernFragt` and `steuernWartet` are missing where the server does not allow it (frei.js).
// v11: `zeigen` («Auf etwas zeigen») and the read-only `steuernFragt` (that question stands at the island now) and
// `steuernWartet` (after a no the app cannot bring it up for a minute, only the sheet at the island can).
const FUER_APP = ['an', 'diktat', 'toene', 'hoverOeffnen', 'pet', 'lokalDiktat', 'zeigen', 'steuern'];
// v5 (Desktop 1.0.16): `taste` ('strgRechts' | 'aus') read and set; `diktat` and `hoverOeffnen` stay for the page of 1.0.15.
const fuerApp = (e, lokalBereit) => ({
  ...Object.fromEntries(FUER_APP.map((k) => [k, !!e[k]])),
  taste: tasteVon(e),
  petName: typeof e.petName === 'string' ? e.petName : '',
  lokalBereit: !!lokalBereit,
});

/** How long a turn waits for the app's page while that is loading, before it goes to the chat */
const SEITE_WARTEN_MS = 8_000;
const FADEN = /^[0-9a-f-]{36}$/i;

const KI_WAHL = '/settings?tab=datenschutz'; // web: settings/_lib/tab-param.ts, the KI-Option and the subscription's switch
// Her bot answered without what she pointed at (it runs in the cloud, or its connector is too old)
const UNGESEHEN = 'Was du gezeigt hast, blieb auf diesem Computer. Dein Bot sieht es, wenn er hier mit deinem KI-Abo läuft.';

/** A window full of photos is large as PNG. Same size in pixels: the bot's points in the picture stay right */
function bildVerkleinern({ data }, max) {
  const bild = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
  for (const guete of bild.isEmpty() ? [] : [80, 55]) {
    const klein = bild.toJPEG(guete).toString('base64');
    if (klein.length <= max) return { data: klein, mimeType: 'image/jpeg' };
  }
  return null;
}

const DATEIEN_WEG = 'Die Dateien liegen nicht mehr bereit. Leg sie nochmals ab.';
const CHAT_DATEI_WEG = 'Die Datei für den Chat liegt nicht mehr bereit. Leg sie nochmals ab.';
const EINZELN = 'Hier geht eine Datei aufs Mal. Deine Frage steht noch im Feld.';
const TEIL_WEG = 'Ein Teil der Dateien liegt nicht mehr bereit. Leg sie nochmals ab.';
const STILL_GEBLIEBEN = 'Das Senden kam nicht voran.';
const NICHT_GESENDET = 'Das ging nicht hinaus.';

const ANTWORT_ANFANG = 240; // of the last answer, for the overview

function createInselHost({ steuern = () => null, geraet = () => null, seite: appSeite, helferBauen, appUrl, appPartition, userDataDir, isDev, zeigen, navigieren, dateiZumChat, log, testText, demo, beiLage, beiEinstellungen, appFokussiert, lokalKi, liveTest }) {
  // One session holds cookies of other addresses too, the app's old one among them: those with the same name are not hers here
  const { hostname } = new URL(appUrl);
  // hostOnly: set for that one address, never sent to one below it
  const unserCookie = ({ domain, hostOnly }) => { const d = String(domain || hostname).replace(/^\./, ''); return hostname === d || (hostOnly !== true && hostname.endsWith(`.${d}`)); };
  const seite = { da: () => false, kommt: () => false, dateien: () => false, mitDateien: false, zug() {}, stopp() {}, dateienWeg() {}, bereitWeg() {}, ...appSeite }; // the app's page: takes turns, is about to
  const datei = path.join(userDataDir, 'insel.json');
  let einstellungen = { ...STANDARD };
  try { einstellungen = { ...STANDARD, ...JSON.parse(fs.readFileSync(datei, 'utf8')) }; } catch { /* first start */ }
  delete einstellungen.inselX; // test builds of 25.11.2026 stored the spot without its screen set-up
  const speichern = () => { try { fs.writeFileSync(datei, JSON.stringify(einstellungen, null, 2)); } catch { /* best effort */ } };
  // What the island and the pill see: the settings plus whether the model on this PC can hear right now (the pill
  // then sends WAV — the model hears nothing else; lokal-wav.js).

  const appSession = session.fromPartition(appPartition);
  // The island's own pages live in their own session: local files only, the microphone (audio) only.
  const inselSession = session.fromPartition('insel');
  const lokal = (url) => typeof url === 'string' && url.startsWith('file://');
  inselSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    // no type named = a request for the screen (teilen/teilen.js): never here
    const nurTon = permission === 'media' && !!details.mediaTypes && details.mediaTypes.length > 0 && details.mediaTypes.every((t) => t === 'audio');
    callback(lokal((details && details.requestingUrl) || wc.getURL()) && nurTon);
  });
  inselSession.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && (!origin || origin === 'file://' || lokal(origin)));

  let insel = null;
  let pille = null;
  let beendet = false;
  let wartetUhr = null;
  let steuernFragt = false; // the question whether the bot may work at this computer stands at the island (steuernWaehlen)

  // island state
  let flaechen = [];            // island hit rects, window-local CSS px (from the renderer)
  let ansicht = 'versteckt';    // versteckt | kompakt | offen | zug
  let eingeklappt = true;       // window is the wake strip
  let durchklick = null;        // cached setIgnoreMouseEvents state
  let fokussiert = false;
  let imStreifen = false;       // hidden: the pointer is in the wake zone at the top edge
  let pollTimer = null;
  let letzterZeiger = { x: -1e9, y: -1e9 }; // never NaN: NaN compares false and nothing would ever be sent
  let linksGedrueckt = false;   // left mouse button (global hook)
  let ziehen = null;            // S5: { zeigerX, fensterX, gezogen } while the compact island is held

  // pill state
  let pillenFlaechen = [];
  let pillenDurchklick = null;
  let pillenPoll = null;
  let pillenZeigerDrin = null;

  let lageTimer = null;
  let lage = inselLage();
  // From the app window: the bot the person talks to, and the answer it is writing right now
  let aktiverBot = null;  // { id, name, farbe, schreibt, seit, laufId }
  let chatFertig = null;  // { id, titel, bot, ok, zeit } — the answer arrived while the app was not in front

  /** What the island shows: the app's answers plus the chat (active bot, an answer being written, one just done). */
  function lageMitApp() {
    if (!aktiverBot) return lage;
    const l = { ...lage, aktiverBot: { id: aktiverBot.id, name: aktiverBot.name, farbe: aktiverBot.farbe } };
    if (aktiverBot.schreibt) l.laufend = [{ id: aktiverBot.laufId, titel: 'Antwort im Chat', bot: aktiverBot.name, start: aktiverBot.seit, chat: true }, ...lage.laufend];
    if (chatFertig && Date.now() - chatFertig.zeit < 3 * 60 * 1000) l.fertig = [chatFertig, ...lage.fertig];
    return l;
  }
  /** What the island's windows see: runs and approvals only when shown (S7, lageFuerInsel). */
  function lageFuerFenster() { return lageFuerInsel(lageMitApp(), einstellungen); }
  function lageSenden() {
    // Signed out: what the bot told this person is not for the next one
    if (letzteAntwort && !lage.angemeldet) antwortMerken(null);
    const l = lageFuerFenster();
    senden(insel, 'insel:lage', l);
    senden(pille, 'insel:lage', l);
    if (pet) pet.lage(l);
    // the tray keeps the full state: amber while approvals wait, even when the island hides them
    if (beiLage) beiLage(lageMitApp());
  }

  const senden = (fenster, kanal, daten) => {
    if (fenster && !fenster.isDestroyed()) fenster.webContents.send(kanal, daten);
  };
  /** The settings as the island's own windows see them: plus whether the pet is active right now. */
  // testDiktat (unpackaged, SPACE_INSEL_TEST_TEXT): the pill keeps a silent take, so the paste can be tested without a voice
  // lokalBereit: the model on this PC (lokal.js) is there → the pill sends WAV when lokalDiktat is on
  // Whether this account has «Computer steuern» and «Auf etwas zeigen» at all, each for itself (frei.js): everything about them asks here first
  const frei = createFrei({ api: (...a) => api(...a), cookies: async () => (await appSession.cookies.get({})).filter(unserCookie), geaendert: () => freiGeaendert(), andere: (_konto, erst) => cookiesAnders(!erst) });
  const steuernAn = () => frei.steuern && einstellungen.steuern === true;
  const zeigenAn = () => frei.zeigen && einstellungen.zeigen !== false;
  /** Without that nobody sees the switch: no window, no page, whatever insel.json says. The windows keep what they had, so
   *  `steuernFrei` and `zeigenFrei` tell them in plain words */
  const ohneSteuern = ({ steuern: _an, steuernBestaetigt: _ja, steuernCloudGesehen: _gesehen, ...rest }) => rest;
  const ohneZeigen = ({ zeigen: _an, zeigenGesehen: _einmal, zeigenCloudGesehen: _cloud, ...rest }) => rest;
  const nurErlaubt = (e) => { const s = frei.steuern ? e : ohneSteuern(e); return frei.zeigen ? s : ohneZeigen(s); };
  const fuerFenster = () => ({ ...nurErlaubt(einstellungen), steuernFrei: frei.steuern, zeigenFrei: frei.zeigen, inselVerschoben: anteil() !== 0.5, taste: tasteVon(einstellungen), letztesDiktat: letztesDa(), antwortHier: seite.da(), dateienHier: dateienHier(), ...(seite.mitDateien ? { mitDateien: true } : {}), aussehen: aussehenJetzt(), groesse: faktor(), lokalBereit: !!(lokalKi && lokalKi.bereit()), petAktiv: !!(pet && pet.aktiv()), testDiktat: !!testText });
  /** The app's settings page: the switches plus whether the model on this PC is there (lokalBereit). */
  const steuernWartetMs = () => { const host = einstellungen.steuernBestaetigt === true ? null : steuern(); return host ? host.seiteWartetMs() : 0; };
  const fuerAppJetzt = () => {
    const e = fuerApp(einstellungen, lokalKi && lokalKi.bereit());
    return { ...nurErlaubt(e), ...(frei.steuern ? { steuernFragt, steuernWartet: steuernWartetMs() > 0 } : {}) };
  };
  /** The server's answer changed: every place that shows a switch hears it, a running turn or an open question ends (main.js),
   *  and pointing comes or goes with its key, its frame and its helper, also in the middle of it */
  function freiGeaendert() {
    if (beendet) return;
    if (!frei.zeigen && haeltGezeigtes(zug.stand())) zug.anzeige.melden({ art: 'abbruch' });
    if (einstellungen.an) zeige.schalten();
    pet.zustand();
    einstellungenSenden();
    if (beiEinstellungen) beiEinstellungen(fuerAppJetzt());
  }

  // ---- windows ----

  const anzeige = () => screen.getPrimaryDisplay();
  let zugSchirm = null; // the other display she pointed on: the island is there as long as the turn is on it
  /** Where the panel is; the strip, the pill and the pet stay on the main display */
  const inselSchirm = () => (zugSchirm !== null && screen.getAllDisplays().find((d) => d.id === zugSchirm)) || anzeige();
  function schirmSetzen(id) {
    const neu = id === anzeige().id ? null : id;
    if (neu === zugSchirm) return;
    const vorher = faktor();
    zugSchirm = neu;
    if (insel && !insel.isDestroyed() && !eingeklappt) zug.umziehen(panelRahmen());
    if (faktor() !== vorher) einstellungenSenden();
  }

  function fensterOptionen(extra) {
    return {
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: false,
      alwaysOnTop: true,
      type: process.platform === 'win32' ? 'toolbar' : undefined,
      roundedCorners: false,
      thickFrame: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        partition: 'insel',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required', // the bot's voice after a question that was spoken
        spellcheck: false,
      },
      ...extra,
    };
  }

  function fensterSichern(fenster) {
    fenster.setAlwaysOnTop(true, 'screen-saver');
    fenster.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    fenster.webContents.on('will-navigate', (e) => e.preventDefault());
    // No zoom by Ctrl+wheel / Ctrl+± in the island.
    fenster.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
    fenster.webContents.on('before-input-event', (e, input) => {
      if (input.control && ['+', '-', '=', '0'].includes(input.key)) e.preventDefault();
    });
  }

  /** S7: the island's size factor (the page scales itself with CSS zoom; the strip stays as it is). */
  function faktor() { return groesseFaktor(einstellungen, inselSchirm().workArea.width); }
  function aussehenJetzt() { return aussehenWirksam(einstellungen, nativeTheme.shouldUseDarkColors); }
  /** The share of the width the island's centre sits at: dragged on this set-up, else the middle (inselAnteilFuer). */
  function anteil() { return inselAnteilFuer(einstellungen.inselLage, inselAufbau(anzeige())); }
  function panelAuf(d) { const f = groesseFaktor(einstellungen, d.workArea.width); return inselRahmen(d.bounds, Math.round(PANEL.breite * f), Math.round(PANEL.hoehe * f), d.id === anzeige().id ? anteil() : 0.5); }
  function panelRahmen() { return panelAuf(inselSchirm()); }
  // Where the panel will be on her screen, not a share of the width of its own: at the edge the two had different middles
  function streifenRahmen() { return streifenUnter(panelAuf(anzeige()), STREIFEN.breite, STREIFEN.hoehe); }

  function inselAnlegen() {
    if (insel && !insel.isDestroyed()) return;
    insel = new BrowserWindow(fensterOptionen({ ...streifenRahmen(), title: 'SPACE Insel' }));
    fensterSichern(insel);
    streifenSetzen();
    eingeklappt = true;
    durchklick = false;
    insel.loadFile(path.join(__dirname, 'ui', 'insel.html'), { query: { demo: demo ? '1' : '0' } });
    insel.once('ready-to-show', () => {
      if (!insel || insel.isDestroyed()) return;
      insel.showInactive();
      senden(insel, 'insel:einstellungen', fuerFenster());
      senden(insel, 'insel:lage', lageFuerFenster());
    });
    insel.on('closed', () => { insel = null; dateienVerwerfen(); });
    // Typing in the island, then a click into another app: the island lets go of the keyboard.
    insel.on('blur', () => {
      if (!fokussiert || !insel || insel.isDestroyed()) return;
      fokussiert = false;
      insel.setFocusable(false);
    });
    insel.webContents.on('render-process-gone', () => {
      const alt = insel;
      insel = null;
      if (ziehen) { ziehen = null; linksGedrueckt = false; }
      inselZustandZurueck();
      dateienVerwerfen();
      zug.fensterWeg();
      try { if (alt && !alt.isDestroyed()) alt.destroy(); } catch { /* gone */ }
      if (!beendet && einstellungen.an) setTimeout(inselAnlegen, 1500);
    });
  }

  function inselZustandZurueck() {
    pollStoppen();
    letzterZeiger = { x: -1e9, y: -1e9 };
    flaechen = [];
    ansicht = 'versteckt';
    eingeklappt = true;
    durchklick = null;
    fokussiert = false;
  }

  function pilleAnlegen() {
    if (pille && !pille.isDestroyed()) return;
    const r = pillenRahmen(anzeige().workArea, PILLE.breite, PILLE.hoehe, PILLE.abstand);
    pille = new BrowserWindow(fensterOptionen({ ...r, title: 'SPACE Diktat' }));
    fensterSichern(pille);
    pille.setIgnoreMouseEvents(true, { forward: false });
    pillenDurchklick = true;
    pille.loadFile(path.join(__dirname, 'ui', 'pille.html'));
    pille.once('ready-to-show', () => {
      if (!pille || pille.isDestroyed()) return;
      if (einstellungen.diktat) pille.showInactive();
      senden(pille, 'insel:einstellungen', fuerFenster());
      senden(pille, 'insel:lage', lageFuerFenster());
    });
    pille.on('closed', () => { pille = null; });
    pille.webContents.on('render-process-gone', () => {
      const alt = pille;
      pille = null;
      pillenFlaechen = [];
      pillenDurchklick = null;
      pillenZeigerDrin = null;
      if (aufnahme) { aufnahme = null; taste.zuruecksetzen(); }
      try { if (alt && !alt.isDestroyed()) alt.destroy(); } catch { /* gone */ }
      if (!beendet) setTimeout(pilleAnlegen, 1500);
    });
    pillenPollStarten();
  }

  /** Hidden → the wake strip (click-through, slow poll of the top edge); visible → the panel with the cursor poll. */
  function einklappen(an) {
    if (!insel || insel.isDestroyed() || eingeklappt === an) return;
    eingeklappt = an;
    // a drag never outlives a fold; the page hears it ended, the button state is not trusted any more
    if (ziehen) { ziehen = null; linksGedrueckt = false; senden(insel, 'insel:ziehen-ende', { gezogen: true }); }
    if (an) {
      pollStoppen();
      streifenSetzen();
      durchklick = null;
      imStreifen = false;
      durchklickSetzen(true);
      pollStarten(STREIFEN_POLL_MS);
    } else {
      insel.setBounds(panelRahmen());
      // re-assert: moving across displays can rescale the window
      insel.setBounds(panelRahmen());
      durchklick = null;
      letzterZeiger = { x: -1e9, y: -1e9 };
      pollStarten(POLL_MS);
    }
  }

  /** The strip stays fully on screen (Windows keeps it ≥ ~38 px high; only its top 10 px count). */
  function streifenSetzen() {
    insel.setBounds(streifenRahmen());
  }

  /** Wake zone: the top 10 px of the strip, in screen DIP. */
  function weckZone() {
    const b = insel.getBounds();
    return { x: b.x, y: b.y, width: b.width, height: STREIFEN.hoehe };
  }

  function neuAusrichten() {
    if (insel && !insel.isDestroyed()) { if (eingeklappt) streifenSetzen(); else insel.setBounds(panelRahmen()); }
    if (pille && !pille.isDestroyed()) pille.setBounds(pillenRahmen(anzeige().workArea, PILLE.breite, PILLE.hoehe, PILLE.abstand));
    if (pet) pet.neuAusrichten();
    senden(insel, 'insel:anzeige', null);
    // another set-up: «Zurück in die Mitte» shows or hides with the spot that now applies
    einstellungenSenden();
  }

  // ---- the cursor poll: click-through decided in the same tick the cursor is read ----

  function durchklickSetzen(an) {
    if (!insel || insel.isDestroyed() || durchklick === an) return;
    durchklick = an;
    insel.setIgnoreMouseEvents(an, { forward: false });
  }

  function pollTakt() {
    if (!insel || insel.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const b = insel.getBounds();
    if (eingeklappt) {
      const drin = imRechteck(p, weckZone());
      // solid only under the pointer at the very edge: a file dragged there finds a drop target (dragenter opens it)
      durchklickSetzen(!drin);
      if (drin && !imStreifen && !linksGedrueckt) senden(insel, 'insel:wecken', null);
      imStreifen = drin;
      return;
    }
    // dragging the compact island along the top edge (S5): the main process moves the window in this tick
    if (ziehen) {
      const x = inselZiehen(ziehen, p, anzeige().bounds, b.width);
      if (x !== null) {
        ziehen.gezogen = true;
        // with the size: setPosition lets it grow by rounding at 125 % (pet.js, fensterSetzen)
        if (x !== b.x) { const r = panelRahmen(); insel.setBounds({ x, y: r.y, width: r.width, height: r.height }); }
      }
      if (!linksGedrueckt) {
        const war = ziehen;
        ziehen = null;
        if (war.gezogen) aendern({ inselLage: { aufbau: inselAufbau(anzeige()), x: inselAnteil(insel.getBounds().x, anzeige().bounds, b.width) } });
        senden(insel, 'insel:ziehen-ende', { gezogen: war.gezogen });
      }
      return;
    }
    const lx = p.x - b.x;
    const ly = p.y - b.y;
    const ueberInsel = flaechen.some((f) => imRechteck({ x: lx, y: ly }, f, TREFFER_RAND));
    // left button held near the island: a file dragged from Explorer must find a drop target here
    const haelt = linksGedrueckt && flaechen.some((f) => imRechteck({ x: lx, y: ly }, f, ZIEH_RAND));
    durchklickSetzen(!(ueberInsel || haelt));
    if (Math.abs(p.x - letzterZeiger.x) >= 1 || Math.abs(p.y - letzterZeiger.y) >= 1) {
      letzterZeiger = p;
      senden(insel, 'insel:zeiger', { x: lx, y: ly, drin: ueberInsel });
    }
    zug.zeigerDrin(ueberInsel);
  }

  /** The pointer is where the island takes the mouse */
  function ueberInselJetzt() {
    if (!insel || insel.isDestroyed() || eingeklappt) return false;
    const p = screen.getCursorScreenPoint();
    const b = insel.getBounds();
    return flaechen.some((f) => imRechteck({ x: p.x - b.x, y: p.y - b.y }, f, TREFFER_RAND));
  }

  function pollStarten(ms) {
    pollStoppen();
    if (beendet) return;
    pollTimer = setInterval(() => {
      try { pollTakt(); } catch (err) { log(`insel poll: ${err.message}`); }
    }, ms);
  }
  function pollStoppen() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function pillenTakt() {
    if (!pille || pille.isDestroyed() || !pille.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = pille.getBounds();
    const lokalP = { x: p.x - b.x, y: p.y - b.y };
    const drin = pillenFlaechen.some((f) => imRechteck(lokalP, f, 0));
    const an = !drin;
    if (pillenDurchklick !== an) {
      pillenDurchklick = an;
      pille.setIgnoreMouseEvents(an, { forward: false });
    }
    if (pillenZeigerDrin !== drin) {
      pillenZeigerDrin = drin;
      senden(pille, 'pille:zeiger', { drin });
    }
  }

  function pillenPollStarten() {
    if (pillenPoll || beendet) return;
    pillenPoll = setInterval(() => {
      try { pillenTakt(); } catch (err) { log(`pille poll: ${err.message}`); }
    }, PILLE_POLL_MS);
  }

  // ---- the app's API through the app's session ----

  async function api(pfad, opts = {}) {
    const res = await appSession.fetch(`${appUrl}${pfad}`, {
      method: opts.method || 'GET',
      headers: { accept: 'application/json', ...(opts.headers || {}) },
      body: opts.body,
      cache: 'no-store',
      ...(opts.redirect ? { redirect: opts.redirect } : {}),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    let daten = null;
    try { daten = await res.json(); } catch { /* not json */ }
    return { ok: res.ok, status: res.status, daten };
  }

  // Who the person is and their team change rarely: every 5 minutes (GET /api/team also seeds the plan's bots).
  // What runs and waits: every 20 s, every 6 s while the island is open, every 5 minutes while nobody is signed in.
  const STAMM_MS = 5 * 60 * 1000;
  let stamm = null; // { profil, team, zeit }

  // The bots' faces (regeln.js, gesichtDatei): each file once, in the background. The island's page loads nothing from the net
  // itself, so it gets the picture as data:. A question or an approval never waits for one.
  const gesichter = new Map(); // address → data:, null while it loads or when it did not come (asked again with the next team)
  let gesichterOffen = 0;
  function gesichtBild(srcset) {
    const adresse = gesichtDatei(srcset, GESICHT_PX * faktor() * anzeige().scaleFactor);
    if (!adresse) return null;
    if (!gesichter.has(adresse)) { gesichter.set(adresse, null); gesichtLaden(adresse); }
    return gesichter.get(adresse);
  }
  async function gesichtLaden(adresse) {
    gesichterOffen++;
    try {
      const res = await appSession.fetch(`${appUrl}${adresse}`);
      const art = res.headers.get('content-type') || '';
      const bytes = res.ok && /^image\/(webp|png)$/.test(art) ? Buffer.from(await res.arrayBuffer()) : null;
      if (bytes && bytes.length < 100_000) gesichter.set(adresse, `data:${art};base64,${bytes.toString('base64')}`);
    } catch (err) {
      log(`insel gesicht: ${err.message}`);
    }
    // the last of them is here: the island shows them now, not only with the next round
    if (--gesichterOffen || beendet || !stamm) return;
    lage = { ...lage, team: teamFuerInsel(stamm.team, gesichtBild) };
    lageSenden();
  }

  // Live text (live.js). Unpackaged only, SPACE_INSEL_LIVE_TEST=ws://127.0.0.1:<port> replaces token and address with a
  // local socket double (scripts/live-attrappe.mjs) — the real service is never asked in tests.
  const liveApi = liveTest
    ? async (pfad) => (pfad.endsWith('/token')
      ? { ok: true, status: 200, daten: { token: 'test', sessionId: '00000000-0000-4000-8000-000000000000', websocketUrl: liveTest, languageCode: 'de', woerter: [] } }
      : { ok: true, status: 204, daten: null })
    : (pfad, opts) => api(pfad, opts);
  const live = createLive({ api: liveApi, WebSocketImpl: globalThis.WebSocket, testErlaubt: !!liveTest, log });
  /** Does this take go live? The server's inselLive (5-min-old status: only the first door — the token route asks the
   *  KI-Option again), the take would go to the cloud anyway (switch off, or the model not ready), a dictation. */
  const liveFuer = (zweck) => liveWeg({
    // inselLive: the server's own answer for the island (only «Standard», Scribe live set up); an older server without
    // the field → never live
    realtime: liveTest ? true : !!(stamm && stamm.sprache && stamm.sprache.inselLive === true),
    lokalDiktat: einstellungen.lokalDiktat !== false,
    // the model on this PC ready right now (the pill then sends WAV, diktatWeg → lokal): never live
    lokalBereit: !!(lokalKi && lokalKi.bereit()),
    zweck,
  }) === 'scribe' && typeof globalThis.WebSocket === 'function';
  // open live sessions by take id: PCM and «all sound sent» may still come after pille:audio took the take
  const liveSitzungen = new Map();
  function liveNeu(id) {
    const s = live.sitzung(id, { onTeil: (t) => liveTeil(id, t), onWeg: () => liveWeg2(id) });
    liveSitzungen.set(id, s);
    return s;
  }
  function liveEnde(id) {
    const s = liveSitzungen.get(id);
    if (!s) return;
    liveSitzungen.delete(id);
    s.beenden();
  }
  function liveTeil(id, text) {
    if (!liveSitzungen.has(id)) return;
    senden(pille, 'pille:live', { id, text });
    pet.live(text);
  }
  /** The live way gave up mid-take: her words go (the pasted text comes from today's way and may differ). */
  function liveWeg2(id) {
    senden(pille, 'pille:live', { id, weg: true });
    pet.live('');
  }
  let lageLaeuft = false;
  let abgemeldet = false;  // the last round got a 401 on /api/profile
  let nachgefragt = false; // and after the first of them in a row it was asked again soon
  const meeting = createMeeting({ beginnt: () => vorlesen.still() });
  let anmeldungen = 0;     // counts sign-ins: a 401 asked for before one says nothing any more
  async function lageHolen() {
    if (beendet || lageLaeuft) return;
    lageLaeuft = true;
    abgemeldet = false;
    const anmeldung = anmeldungen;
    const zweifel = zweifelNr;
    let imMeeting = null; // not read in this round: then nobody knows
    try {
      if (!stamm || Date.now() - stamm.zeit > STAMM_MS) {
        const profil = await api('/api/profile');
        abgemeldet = profil.status === 401 && anmeldung === anmeldungen;
        if (abgemeldet) besitzerWeg();
        const team = profil.ok ? await api(`/api/team?gesicht=${GESICHT_PX}`) : { ok: false };
        for (const [adresse, bild] of gesichter) if (!bild) gesichter.delete(adresse);
        // which service turns dictation into text (the person's KI-Option on the server) — shown in the island's settings
        const sprache = profil.ok ? await api('/api/voice/status') : { ok: false };
        const vorher = stamm && stamm.jetzt;
        stamm = profil.ok ? { profil: profil.daten, team: team.ok ? team.daten : null, sprache: sprache.ok ? sprache.daten : null, jetzt: vorher || null, zeit: Date.now() } : null;
        // the appointment to record and the last finished meeting (Plan «Treffen vor Ort», Teil 1 und 3): in the
        // background — the route asks the calendar (up to 30 s) and must not hold up runs and approvals; the next
        // round (6 s open, 20 s closed) shows it
        if (stamm) {
          const s = stamm;
          api('/api/m2/steno/jetzt').then((r) => { if (stamm === s && r.ok) s.jetzt = r.daten; }).catch(() => {});
        }
      }
      if (!stamm) {
        lage = inselLage();
      } else {
        // Seit 01.12.2026 auch für das Paket Steno: es arbeitet im Team (vorher ohne laufende Aufträge)
        const laufend = await api('/api/runs/laufend');
        imMeeting = meetingAus(laufend);
        meeting.melden(imMeeting); // at once: the cards below may take a moment
        if (laufend.status === 401) { stamm = null; if (anmeldung === anmeldungen) besitzerWeg(); } // signed out meanwhile
        else if (laufend.ok) zweifelWeg(zweifel);
        const zahl = laufend.ok && laufend.daten ? Number(laufend.daten.freigaben || 0) : 0;
        // the cards only when the island shows approvals (S7); the count for the tray comes with /api/runs/laufend
        const freigaben = freigabenAbfragen(einstellungen, zahl) ? await api('/api/approvals?runs=0') : { ok: false };
        lage = stamm ? inselLage({
          profil: stamm.profil,
          team: stamm.team,
          bild: gesichtBild,
          sprache: stamm.sprache,
          jetzt: stamm.jetzt,
          laufend: laufend.ok ? laufend.daten : null,
          freigaben: freigaben.ok ? freigaben.daten : null,
        }) : inselLage();
      }
    } catch (err) {
      log(`insel lage: ${err.message}`);
    } finally {
      lageLaeuft = false;
      if (imMeeting === null) meeting.melden(null);
    }
    lageSenden();
  }

  function lagePlanen(sofort, warteMs = 0) {
    if (lageTimer) clearTimeout(lageTimer);
    if (beendet) return;
    lageTimer = setTimeout(async () => {
      await lageHolen();
      const bald = abgemeldet && !nachgefragt && frei.konto !== null;
      nachgefragt = abgemeldet;
      lagePlanen(bald, LAGE_NACHFRAGE_MS);
    }, sofort ? warteMs : abgemeldet ? LAGE_ABGEMELDET_MS : ansicht === 'offen' ? LAGE_OFFEN_MS : LAGE_MS);
  }

  // The app signs in without a page load (router.push), so did-navigate → neuLaden misses it: the session cookie tells.
  const cookieGeaendert = (_e, cookie, grund, entfernt) => {
    if (!unserCookie(cookie)) return;
    frei.cookie(cookie, grund, entfernt);
    if (cookie.name === FIRMA_COOKIE && !entfernt && cookie.value) firmaGeaendert(cookie.value);
    if (entfernt || !cookie.value || !SITZUNGS_COOKIE.test(cookie.name)) return;
    anmeldungen++;
    if (abgemeldet) lagePlanen(true, ANMELDUNG_WARTE_MS);
  };
  appSession.cookies.on('changed', cookieGeaendert);
  // Which firm this session works for (`<person>.<firma>`, set by the server with nearly every answer): an admin may move the
  // person, and her token does not say so for up to an hour
  let firma = null;
  function firmaGeaendert(wert) {
    const war = firma;
    firma = wert;
    if (wert !== war) cookiesAnders(war !== null);
  }
  Promise.resolve().then(() => appSession.cookies.get({ name: FIRMA_COOKIE })).then((alle) => { const c = alle.find(unserCookie); if (firma === null && c) firmaGeaendert(c.value); }).catch(() => { /* the next answer says it */ });

  // ---- the global hook: dictation key, left button (drops), clicks outside the island ----

  const taste = diktatTaste();
  let hook = null;
  let taktTimer = null;
  // { id, zweck } while the pill records; zweck 'diktat' (paste), 'notiz' (Notiz an mich) or 'bot' (zeigen.js: the words are for the bot)
  let aufnahme = null;
  let naechsterZweck = null;    // set for the next take by whoever starts it
  let rechtsGedrueckt = false;
  // the last dictation: in memory only, LETZTES_MS long (regeln.js), then gone — «Letztes Diktat einfügen»
  let letztesDiktat = null; // { text, zeit }
  let letztesTimer = null;
  function letztesMerken(text) {
    letztesDiktat = { text, zeit: Date.now() };
    if (letztesTimer) clearTimeout(letztesTimer);
    letztesTimer = setTimeout(() => { letztesDiktat = null; letztesTimer = null; einstellungenSenden(); pet.zustand(); }, LETZTES_MS);
    einstellungenSenden();
    pet.zustand();
  }
  const letztesDa = () => nochDa(letztesDiktat, Date.now());
  // The last answer of a turn at the island, the same way: in memory only, never in a log or a file. The island's page gets
  // the beginning for its overview, the rest when she wants to see it.
  let letzteAntwort = null; // { text, zeit, gefragt, faden, nachricht, imChat, bot: { id, name }|null }
  let antwortTimer = null;
  function antwortMerken(a) {
    clearTimeout(antwortTimer);
    letzteAntwort = a;
    if (a) antwortTimer = setTimeout(() => antwortMerken(null), LETZTES_MS);
    senden(insel, 'insel:letzte-antwort', antwortKurz());
  }
  const antwortKurz = () => (nochDa(letzteAntwort, Date.now())
    ? { text: blank(letzteAntwort.text.slice(0, 2 * ANTWORT_ANFANG)).slice(0, ANTWORT_ANFANG), zeit: letzteAntwort.zeit, bot: letzteAntwort.bot ? letzteAntwort.bot.name : '' } : null);
  function antwortNochmals() {
    if (!nochDa(letzteAntwort, Date.now()) || !['ruhe', 'meldung'].includes(zug.stand().zustand)) return;
    const { text, gefragt, faden, nachricht, imChat, bot } = letzteAntwort;
    // Asking on goes to the bot who said it
    if (fahrt) fahrt = { ...fahrt, bot };
    zug.anzeige.melden({ art: 'nochmals', antwort: text, gefragt, faden, nachricht, imChat });
  }
  /** Paste the last dictation again (sheet, pet menu, pill). The island and the pet never take focus, so Ctrl+V
   *  goes to the window in front; a short wait lets the sheet fold first. */
  async function nochmalsEinfuegen() {
    if (!letztesDa()) return false;
    // the island may still hold the focus (the Wörter field): give it back, else Ctrl+V lands in the island
    if (fokussiert && insel && !insel.isDestroyed()) { fokussiert = false; insel.setFocusable(false); insel.blur(); }
    await warten(120);
    return einfuegen(letztesDiktat.text);
  }
  let transkription = null;     // { id, abgebrochen } while the app turns the take into text
  let eigeneTastenBis = 0;      // our own Ctrl+V is not «another key»
  let zurueckAusstehend = null; // { timer, vorher } — the clipboard to restore after a paste

  function diktatAktion(aktion) {
    const id = aufnahme ? aufnahme.id : null;
    log(`diktat: ${aktion}`);
    switch (aktion) {
      case 'aufnahmeStart':
        vorlesen.still(); // she speaks
        aufnahme = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, zweck: naechsterZweck || 'diktat', live: null };
        naechsterZweck = null;
        if (liveFuer(aufnahme.zweck)) aufnahme.live = liveNeu(aufnahme.id);
        senden(pille, 'pille:start', { id: aufnahme.id, zweck: aufnahme.zweck, live: !!aufnahme.live });
        if (aufnahme.zweck === 'bot') { pilleZeigen(); break; } // the turn shows the listening (zug.js)
        senden(insel, 'insel:diktat', { zustand: 'hoert' });
        pet.diktat('hoert');
        taktStarten();
        break;
      case 'freihand':
        senden(pille, 'pille:freihand', { id });
        pet.diktat('freihand');
        break;
      case 'gehalten':
        // a real dictation now (held ≥ 0.28 s, or hands-free): only now the token — a shortcut tap never costs
        if (aufnahme && aufnahme.live) aufnahme.live.verbinden();
        if (aufnahme && aufnahme.zweck === 'diktat' && pet.sichtbar()) marke.bereit();
        break;
      case 'senden':
        // the commit comes when the pill has sent its last sound (pille:pcm-ende), at the latest in pille:audio
        senden(pille, 'pille:stopp', { id, senden: true });
        break;
      case 'abbrechen':
      case 'verwerfen':
        senden(pille, 'pille:stopp', { id, senden: false, still: aktion === 'verwerfen' });
        senden(insel, 'insel:diktat', { zustand: 'aus' });
        pet.diktat('aus');
        if (aufnahme && aufnahme.live) liveEnde(aufnahme.id);
        aufnahme = null;
        pilleNachNotiz(400);
        break;
      default:
    }
  }

  // A take with a purpose of its own (a note) runs on the same state machine as hands-free dictation,
  // also when the dictation key is off:
  // ✓, ✕, Esc and the 6-minute limit must end it.
  const notizLaeuft = () => !!(aufnahme && aufnahme.zweck === 'notiz');
  const tasteAn = () => einstellungen.diktat || notizLaeuft();

  function tasteEreignis(art) {
    if (!tasteAn()) return;
    for (const a of taste.ereignis({ art, zeit: Date.now() })) diktatAktion(a);
  }

  function taktStarten() {
    if (taktTimer) return;
    taktTimer = setInterval(() => {
      tasteEreignis('takt');
      if (taste.zustand === 'ruhe') { clearInterval(taktTimer); taktTimer = null; }
    }, 100);
  }

  function hookStarten() {
    if (hook) return;
    try {
      const { uIOhook, UiohookKey, loslassen } = hookNehmen();
      const runter = (e) => {
        if (e.keycode === UiohookKey.CtrlRight) {
          rechtsGedrueckt = true;
          // Shift held with the dictation key: the words are for the bot, together with what she points at
          if ((e.shiftKey || !zeige.ruht) && taste.zustand === 'ruhe' && zeige.runter()) return;
          tasteEreignis('diktatRunter');
          return;
        }
        if (Date.now() < eigeneTastenBis) return; // the Ctrl+V we just sent
        if (e.keycode === UiohookKey.Escape) {
          // The first Esc silences a finished answer, the next one folds it; a turn that still runs stops with its voice
          if (vorlesen.still() && !zugLaeuft(zug.stand())) return;
          if (zeige.eingabe('esc') || zug.esc()) return;
          // Esc while the text is being written: nothing gets pasted
          if (taste.zustand === 'ruhe' && transkription) { transkription.abgebrochen = true; return; }
          tasteEreignis('esc');
          return;
        }
        // Modifiers alone never cancel (AltGr sends a fake left Ctrl).
        const modifikator = [UiohookKey.Ctrl, UiohookKey.Alt, UiohookKey.AltRight, UiohookKey.Shift, UiohookKey.ShiftRight, UiohookKey.Meta, UiohookKey.MetaRight].includes(e.keycode);
        if (!modifikator && !zeige.eingabe('andere')) tasteEreignis('andere');
      };
      const hoch = (e) => {
        if (e.keycode === UiohookKey.CtrlRight) { rechtsGedrueckt = false; if (!zeige.eingabe('hoch')) tasteEreignis('diktatHoch'); }
      };
      const mausRunter = (e) => {
        if (e.button === 1) linksGedrueckt = true;
        // While pointing a click chooses, it presses nothing; the island's own buttons stay buttons
        if (zeige.zeigt) { if (!ueberInselJetzt()) zeige.eingabe(e.button === 1 ? 'mausRunter' : 'rechteTaste'); return; }
        zeige.eingabe('mausRunter');
        tasteEreignis('andere');
        pet.aussenKlick(screen.getCursorScreenPoint());
        // Hidden: a press at the top edge opens the island right away
        if (e.button === 1 && insel && !insel.isDestroyed() && eingeklappt && imRechteck(screen.getCursorScreenPoint(), weckZone())) {
          senden(insel, 'insel:aufklappen', null);
          return;
        }
        // A click outside the open island folds it (the window has no focus to lose).
        if ((ansicht === 'offen' || ansicht === 'zug') && !ueberInselJetzt()) {
          if (ansicht === 'zug') zug.aussenKlick(); else senden(insel, 'insel:aussen-klick', null);
        }
      };
      const mausHoch = (e) => { if (e.button === 1) { linksGedrueckt = false; pet.linksLos(); zeige.eingabe('mausHoch'); } };
      // Right Ctrl + wheel is zoom, not a dictation
      const rad = () => { if (!zeige.eingabe('andere')) tasteEreignis('andere'); };
      uIOhook.on('wheel', rad);
      uIOhook.on('keydown', runter);
      uIOhook.on('keyup', hoch);
      uIOhook.on('mousedown', mausRunter);
      uIOhook.on('mouseup', mausHoch);
      hook = {
        uIOhook,
        UiohookKey,
        aus: () => {
          uIOhook.off('keydown', runter);
          uIOhook.off('keyup', hoch);
          uIOhook.off('mousedown', mausRunter);
          uIOhook.off('mouseup', mausHoch);
          uIOhook.off('wheel', rad);
          loslassen();
        },
      };
      log('insel: Tastatur-Hook bereit (rechte Strg)');
    } catch (err) {
      log(`insel: Tastatur-Hook nicht verfügbar: ${err.message}`);
    }
  }

  function hookStoppen() {
    if (!hook) return;
    try { hook.aus(); } catch { /* already stopped */ }
    hook = null;
    taste.zuruecksetzen();
  }

  const warten = (ms) => new Promise((r) => setTimeout(r, ms));

  // Electron 44.2 has no clipboard.readHTML/readRTF/readImage any more (only readText, read, write): read what this
  // Electron offers, never throw — a paste must not fail because the old clipboard could not be captured in full.
  const ablageVersuch = (fn) => { try { return fn(); } catch { return null; } };
  function ablageLesen() {
    const c = clipboard;
    return {
      text: ablageVersuch(() => c.readText()) || '',
      html: ablageVersuch(() => (typeof c.readHTML === 'function' ? c.readHTML() : c.read('text/html'))) || '',
      rtf: ablageVersuch(() => (typeof c.readRTF === 'function' ? c.readRTF() : c.read('text/rtf'))) || '',
      image: typeof c.readImage === 'function' ? ablageVersuch(() => c.readImage()) : null,
    };
  }

  function ablageZurueck(vorher, unser) {
    if (ablageVersuch(() => clipboard.readText()) !== unser) return; // somebody copied something meanwhile — keep it
    const zurueck = {};
    if (vorher.text) zurueck.text = vorher.text;
    if (vorher.html) zurueck.html = vorher.html;
    if (vorher.rtf) zurueck.rtf = vorher.rtf;
    if (vorher.image && typeof vorher.image.isEmpty === 'function' && !vorher.image.isEmpty()) zurueck.image = vorher.image;
    try {
      if (Object.keys(zurueck).length) clipboard.write(zurueck);
      else clipboard.clear();
    } catch {
      try { if (vorher.text) clipboard.writeText(vorher.text); else clipboard.clear(); } catch { /* the clipboard is busy */ }
    }
  }

  /**
   * Paste where the person types: clipboard in, Ctrl+V, the old clipboard back after 700 ms if nobody copied meanwhile.
   * Text, HTML, RTF and images come back; files copied in Explorer cannot be restored by Electron.
   * Two pastes in a row restore the clipboard from before the first one.
   */
  async function einfuegen(text) {
    // In hands-free mode the last tap ends it on key down: wait for the release, else the paste is Ctrl+Alt+V.
    for (let i = 0; rechtsGedrueckt && i < 66; i++) await warten(15);
    let vorher;
    if (zurueckAusstehend) {
      clearTimeout(zurueckAusstehend.timer);
      vorher = zurueckAusstehend.vorher;
      zurueckAusstehend = null;
    } else {
      vorher = ablageLesen();
    }
    clipboard.writeText(text);
    await warten(EINFUEGEN_WARTE_MS);
    if (!hook) return false; // no key injection: the text stays on the clipboard («Kopiert · Strg+V»)
    eigeneTastenBis = Date.now() + 250;
    hook.uIOhook.keyTap(hook.UiohookKey.V, [hook.UiohookKey.Ctrl]);
    const eintrag = { vorher, timer: null };
    eintrag.timer = setTimeout(() => {
      if (zurueckAusstehend === eintrag) zurueckAusstehend = null;
      ablageZurueck(vorher, text);
    }, ZURUECK_MS);
    zurueckAusstehend = eintrag;
    return true;
  }

  /** Eine «Notiz an mich» in der App anlegen (POST /api/meetings, …/audio/upload, …/audio/finalize). Wirft mit deutschem Satz. */
  async function notizAblegen(bytes, mime) {
    // the appointment the note belongs to: running, or ended in the last 2 hours, recorded or not — the same rule as
    // the app (notizTermin in src/lib/m2/jetzt.ts); the route works it out, the island checks the times again
    const frisch = await Promise.race([
      api('/api/m2/steno/jetzt').then((r) => (r.ok ? r.daten : null)).catch(() => null),
      warten(3000).then(() => null),
    ]);
    const quelle = frisch || (stamm && stamm.jetzt);
    const t = quelle && quelle.notizTermin;
    const termin = t && typeof t.id === 'string' && Date.parse(t.beginn) <= Date.now() && Date.now() - Date.parse(t.ende) <= 2 * 3_600_000 ? t : null;
    const anlegen = await api('/api/meetings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: termin ? `Notiz: ${String(termin.titel || 'Termin').slice(0, 280)}` : 'Notiz an mich',
        meeting_date: new Date().toISOString(),
        document_template: 'notiz',
        capture_mode: 'diktat',
        source_event_id: termin ? termin.id : null,
      }),
    }).catch(() => ({ ok: false, status: 0, daten: null }));
    const id = anlegen.ok && anlegen.daten && anlegen.daten.meeting && anlegen.daten.meeting.id;
    if (!id) throw new Error(anlegen.status === 401 ? 'Bitte zuerst in SPACE Engine anmelden.' : 'Die Notiz liess sich nicht anlegen.');
    const endung = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : mime.includes('wav') ? 'wav' : 'webm';
    try {
      const { typ, koerper } = formular([
        { name: 'chunk', datei: `chunk-0.${endung}`, mime, bytes },
        { name: 'index', wert: '0' },
        { name: 'mimeType', wert: mime },
      ]);
      const hoch = await api(`/api/meetings/${id}/audio/upload`, { method: 'POST', headers: { 'content-type': typ }, body: koerper });
      if (!hoch.ok) throw new Error('hochladen');
    } catch {
      // nothing of the recording reached the server: the empty note goes again
      await api(`/api/meetings/${id}`, { method: 'DELETE' }).catch(() => {});
      throw new Error('Die Notiz liess sich nicht ablegen. Bitte nochmals versuchen.');
    }
    // The sound is on the server now. A failed or timed-out finish never deletes it (the finish may have run anyway;
    // 409 = it is running right now): the note stays in «Sitzungen».
    const fertig = await api(`/api/meetings/${id}/audio/finalize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mime_type: mime, ext: endung, total_chunks: 1, trigger_transcription: true }),
    }).catch(() => ({ ok: false, status: 0, daten: null }));
    return notizErgebnis(id, fertig);
  }

  let notizAblage = null; // { } while a note goes to the app — no second note meanwhile
  async function notizAblegenMelden(bytes, mime) {
    const lauf = {};
    notizAblage = lauf;
    senden(insel, 'insel:diktat', { zustand: 'denkt' });
    pet.diktat('denkt');
    // a dictation that started meanwhile owns the display: then the note says nothing
    const frei = () => !aufnahme && !transkription;
    try {
      const r = await notizAblegen(bytes, mime);
      if (frei()) {
        senden(insel, 'insel:diktat', { zustand: 'aus' });
        pet.diktat('meldung', { text: r.text, art: r.art });
      }
      return { ok: true, notiz: true, meldung: r.text, art: r.art };
    } catch (err) {
      if (frei()) {
        senden(insel, 'insel:diktat', { zustand: 'aus' });
        pet.diktat('fehler', { text: err.message });
      }
      return { ok: false, meldung: err.message };
    } finally {
      if (notizAblage === lauf) notizAblage = null;
      pilleNachNotiz(PILLE_MELDUNG_MS);
    }
  }

  async function transkribieren(bytes, mime) {
    // Tests (unpackaged only): a fixed text instead of the app, so the key, the pill and the paste can be checked.
    if (testText) return testText;
    // The model on this PC (lokal.js) when the switch is on, the model is there and the pill sent WAV; if it fails,
    // the app's /api/voice/transcribe (the person's KI-Option) takes over, nothing is lost.
    if (lokalKi && diktatWeg({ lokalDiktat: einstellungen.lokalDiktat, bereit: lokalKi.bereit(), mime }) === 'lokal') {
      try {
        const { text } = await lokalKi.hoerenWav(bytes);
        return text;
      } catch (err) {
        log(`diktat lokal: ${err.message} → App`);
      }
    }
    const endung = mime.includes('wav') ? 'wav' : mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
    const { typ, koerper } = multipart('audio', `diktat.${endung}`, mime || 'audio/webm', bytes);
    const r = await api('/api/voice/transcribe', { method: 'POST', headers: { 'content-type': typ }, body: koerper });
    if (!r.ok) throw new Error(diktatFehler(r.status, r.daten));
    return typeof (r.daten && r.daten.text) === 'string' ? r.daten.text.trim() : '';
  }

  // ---- IPC from the island and the pill ----

  const von = (fenster, event) => !!fenster && !fenster.isDestroyed() && event.sender === fenster.webContents;
  const vonInsel = (event) => von(insel, event);
  const vonPille = (event) => von(pille, event);
  const tueren = Object.fromEntries(Object.entries({
    insel: vonInsel,
    pille: vonPille,
    beide: (event) => vonInsel(event) || vonPille(event),
    pet: (event) => !!pet && von(pet.fenster, event),
    wurf: (event) => !!pet && von(pet.wurfFenster, event),
  }).map(([wer, darf]) => [wer, createTuer(ipcMain, darf)]));
  /** wer: 'insel' | 'pille' | 'beide' (island + pill) | 'pet' | 'wurf' — the sender must be that window. */
  const kanal = (name, wer, handler) => tueren[wer].handle(name, async (event, ...args) => handler(event, ...args), async () => { throw new Error('Nicht erlaubt.'); });

  // The pet (pet.js) registers its own channels here; its windows come and go with the switches.
  const pet = createPet({
    fensterOptionen,
    fensterSichern,
    anzeige,
    einstellungen: () => einstellungen,
    zeigen: () => zeigenAn(),
    aendern: (patch, opts) => aendern(patch, opts),
    senden,
    kanal,
    taste: (was) => pillenTaste(was),
    oeffnen: (pfad) => { zeigen(); if (typeof pfad === 'string' && pfad.startsWith('/') && !pfad.startsWith('//')) navigieren(pfad); },
    blatt: () => blattZeigen(),
    letztes: () => letztesDa(),
    aussehen: () => aussehenJetzt(),
    nochmals: () => nochmalsEinfuegen(),
    log,
  });

  // The files of a question (dateien.js). It ends here in every state: locked, signed out, another firm, the island off
  const dateien = createDateien({
    verfallen: () => dateienSenden({ satz: wegSatz() }),
    frist: (nummer) => { seite.stopp(nummer); ansFeld(nummer, STILL_GEBLIEBEN); },
    aufraeumen: (kennungen) => seite.dateienWeg(kennungen),
    log,
  });
  const wegSatz = () => (dateien.zahl ? TEIL_WEG : DATEIEN_WEG);
  const dateienHier = () => seite.da() && seite.dateien() && dateien.besitzer !== null;
  /** To the island's window: what lies there now, and perhaps `satz` (why), `text` (her sentence back), `alt` (one at a time into the chat) */
  function dateienSenden(dazu = {}) { senden(insel, 'insel:dateien', { ...dateien.stand(), ...dazu }); }
  // Whose app it is (`person|firma`): what its page said last, and only as long as the session's cookies name exactly the same.
  // A page left behind cannot bring back the owner before; one that is ahead of the cookies counts as soon as they follow
  let gemeldet = null;
  let genannt = false; // it has named somebody since it loaded: nobody from now on is a change, not a page that does not know yet
  // Nobody's, until … 'server': it did not know her (401), so until it does or the page names her. 'seite': the page refused a
  // turn as not hers. That the server knows her says nothing about whose page that is, so only the page itself can end it
  let zweifel = null;
  let zweifelNr = 0;
  const besitzerAusCookies = () => (frei.konto !== null && firma !== null && firma.startsWith(`${frei.konto}.`) ? firma.replace('.', '|') : null);
  function besitzerPruefen() {
    const neu = !zweifel && gemeldet !== null && gemeldet === besitzerAusCookies() ? gemeldet : null;
    if (neu === dateien.besitzer) return;
    if (dateien.besitzerSetzen(neu)) dateienVerwerfen({ still: true });
    einstellungenSenden();
  }
  function besitzerWeg(warum = 'server') {
    if (zweifel !== 'seite') zweifel = warum;
    zweifelNr++;
    chatDateiWeg();
    besitzerPruefen();
  }
  /** The server answered her after all. `nr`: a doubt that came after the question stays */
  function zweifelWeg(nr) {
    if (zweifel !== 'server' || nr !== zweifelNr) return;
    zweifel = null;
    besitzerPruefen();
  }
  /** The cookies name an account or a firm. `andere`: another one than before, or nobody */
  function cookiesAnders(andere) {
    if (andere) { vorlesen.still(); chatDateiWeg(); }
    besitzerPruefen();
  }
  /** The one file that waits for the chat page (app-seite.js), gone before it was fetched: said once, without its name */
  function chatDateiWeg() { if (seite.bereitWeg()) chatDateiFort(); }
  function chatDateiFort() { senden(insel, 'insel:stand', { titel: 'Nicht mehr bereit', satz: CHAT_DATEI_WEG, wash: 'bernstein', ms: 12_000, wartet: true }); }
  /** Everything, her sentence too. `still`: the app belongs to somebody else by now */
  function dateienVerwerfen({ still = false } = {}) {
    if (!seite.mitDateien) return; // switched off: there never are any
    let nummer = dateien.zug;
    // It stands in her chat already and needs nothing from here any more
    if (nummer !== null && !still && dateien.gespeichert(nummer)) { dateien.fort(nummer); nummer = null; }
    // Stopped first: what is uploaded after the cleaning up would stay there
    if (nummer !== null) { if (wartend) nichtWarten(); else seite.stopp(nummer); }
    dateienSenden(dateien.verwerfen({ still }) ? { verworfen: true, satz: DATEIEN_WEG } : {});
    if (nummer !== null) zug.anzeige.melden({ art: 'zurueckgelegt', zug: nummer });
  }
  /** The turn did not get as far as the chat: her sentence and the files lie at the field again. false: it had no files (any more) */
  function ansFeld(nummer, satz, dazu = {}) {
    const r = dateien.zurueck(nummer);
    if (!r) return false;
    const saetze = [satz, r.alt ? wegSatz() : '', r.zuviel ? `${r.zuviel} davon ${r.zuviel === 1 ? 'hat' : 'haben'} keinen Platz mehr, 20 gehen pro Frage.` : ''];
    // First what lies there, then the end of the turn: the island goes straight to the field
    dateienSenden({ text: r.text, satz: saetze.filter(Boolean).join(' '), ...dazu });
    zug.anzeige.melden({ art: 'zurueckgelegt', zug: nummer });
    return true;
  }
  /** The ids the field shows, if they are exactly what waits → [{ kennung, name }]; [] without any, null when they are not */
  function gezeigteDateien(kennungen) {
    if (!Array.isArray(kennungen) || !kennungen.length) return [];
    const da = dateien.stand().dateien;
    return da.length === kennungen.length && da.every((d) => kennungen.includes(d.kennung)) ? da : null;
  }

  let fahrt = null; // { zug, bot: { id, name }|null, abgeben, steuern, wert } the last turn from the island (anDenBot)
  let cloudGesagt = false; // while she points, the island says that it leaves this computer in a turn in the cloud
  // A turn: one state for island and pet (zug.js)
  const zug = createZug({
    fenster: () => insel,
    ansicht: () => ansicht,
    flaechen: () => flaechen,
    rahmen: panelRahmen,
    ueber: ueberInselJetzt,
    anlegen: inselAnlegen,
    senden: (name, daten) => senden(insel, name, daten),
    pet: (z) => pet.zug(z),
    tippen: () => tastatur(true),
    steuern,
    lesbar: (s) => !!lage && lage.vorlesen === true && lesbar(s.antwort),
    gezeigt: (s) => vorlesen.zeigt(s),
    wirkung: (w) => {
      if (w.art === 'senden' || w.art === 'stoppen') vorlesen.still();
      if (w.art === 'merken') { antwortMerken({ text: w.antwort, zeit: Date.now(), gefragt: w.gefragt, faden: w.faden || null, nachricht: w.nachricht || null, imChat: w.imChat === true, bot: fahrt ? fahrt.bot : null }); return; }
      if (w.art === 'stoppen' && w.zug !== null) {
        if (wartend) nichtWarten(); else seite.stopp(w.zug);
        // Her sentence may stand in the chat already («Gestoppt»): then nothing comes back. Replaced by pointing: only the files do
        if (dateien.gespeichert(w.zug)) dateien.fort(w.zug); else ansFeld(w.zug, '', w.ersetzt ? { text: '' } : {});
      }
      zeige.wirkung(w);
    },
    ruht: () => zeige.vergessen(),
    imChat: (faden, nachricht) => { zeigen(); navigieren(`/chat?id=${faden}${nachricht ? `&nachricht=${nachricht}` : ''}`); },
    kiWahl: () => { zeigen(); navigieren(KI_WAHL); },
    bot: () => (fahrt && fahrt.bot ? fahrt.bot.name || null : null),
    log,
  });
  // Reading answers aloud: the app's own route, with the app's session; the server decides by the person's AI option
  const vorlesen = createVorlesen({
    holen: tonHolen,
    senden: (m) => senden(insel, 'insel:ton', m),
    liest: (an, satz) => zug.anzeige.melden({ art: 'liest', an, satz }),
    log,
  });
  async function tonHolen(text, stimme, signal) {
    const frist = new AbortController();
    const uhr = setTimeout(() => frist.abort(), TON_FRIST_MS);
    try {
      const res = await appSession.fetch(`${appUrl}/api/voice/tts`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ text, voice: stimme, format: 'pcm' }), signal: AbortSignal.any([signal, frist.signal]),
      });
      const rate = /^audio\/pcm;\s*rate=(\d{4,5})$/.exec(res.headers.get('content-type') || '');
      if (res.ok && res.body && rate) return { rate: Number(rate[1]), stuecke: res.body };
      const d = res.ok ? null : await res.json().catch(() => null);
      const satz = d && (d.error || d.message);
      throw Object.assign(new Error('kein Ton'), { status: res.status, satz: typeof satz === 'string' && satz ? satz.slice(0, 200) : GEHT_NICHT });
    } finally { clearTimeout(uhr); }
  }
  /** By itself only while the app surely does not record and Steno is surely in no meeting (aufnahme.js); the button works always */
  const liestSelbst = () => einstellungen.vorlesen === true && !!lage && lage.vorlesen === true && meeting.keins && !!seite.keineAufnahme && seite.keineAufnahme() === true;
  /** The voice of the bot who answers, as in the chat */
  function stimme() {
    const bots = (stamm && stamm.team && Array.isArray(stamm.team.bots) && stamm.team.bots) || [];
    const wer = fahrt && fahrt.bot;
    return stimmeDesBots(wer ? bots.find((b) => b && String(b.id) === wer.id) : bots.find((b) => b && b.isDefault));
  }
  /** What the bot has written so far, while her switch is on. Never into her own dictation */
  function mitlesen(opts) {
    const s = zug.stand();
    if (liestSelbst() && !aufnahme && s.antwort && !s.fehler) vorlesen.strom(s.zug, s.antwort, stimme(), opts);
  }
  const gesperrt = () => { vorlesen.still(); dateienVerwerfen(); };
  for (const e of ['lock-screen', 'suspend']) if (powerMonitor) powerMonitor.on(e, gesperrt);
  const marke = createMarke({ helferBauen, log });
  const zeige = createZeigen({
    fensterOptionen,
    fensterSichern,
    helferBauen,
    fenster: () => [insel, pille, ...(pet ? [pet.fenster, pet.wurfFenster] : [])],
    melden: (e) => {
      if (e.art === 'zeigen') cloudGesagt = !!lage && lage.zeigenCloud === true;
      zug.anzeige.melden(e);
    },
    stand: zug.stand,
    stimme: {
      frei: () => !aufnahme && !transkription && !notizAblage,
      start() { naechsterZweck = 'bot'; diktatAktion('aufnahmeStart'); },
      senden() { if (aufnahme && aufnahme.zweck === 'bot') diktatAktion('senden'); },
      weg() {
        if (aufnahme && aufnahme.zweck === 'bot') diktatAktion('verwerfen');
        if (transkription && transkription.bot) transkription.abgebrochen = true;
      },
    },
    an: () => ({ zeigen: zeigenAn(), sprechen: steuernAn() }),
    farbe: () => petFarbe(lageMitApp()),
    schirm: schirmSetzen,
    vor: () => { if (insel && !insel.isDestroyed()) insel.moveTop(); },
    absage: () => senden(insel, 'insel:absage', null),
    abschicken: (auftrag) => {
      const cloud = !!auftrag.gezeigt && cloudGesagt;
      const neu = { ...(auftrag.gezeigt ? { zeigenGesehen: true } : {}), ...(cloud ? { zeigenCloudGesehen: true } : {}) };
      if (Object.keys(neu).some((k) => einstellungen[k] === false)) aendern(neu);
      anDenBot({ ...auftrag, abgeben: cloud });
    },
    log,
  });
  const abgeben = createAbgeben({ api, nehmen: (nummer, id) => zeige.nehmen(nummer, id), log, ort: (nummer, ort) => { const h = steuern(); if (h) h.beginntBei(`insel-${nummer}`, ort); } });
  const schritte = createSchritte({
    api, host: steuern, log, verkleinern: bildVerkleinern,
    laeuft: (nummer) => laeuftNoch(zug.stand(), nummer),
  });
  kanal('insel:zug', 'insel', (_e, input) => { if (!input) return; if (input.was === 'nochmals') antwortNochmals();
    else if (input.was === 'eingabe') {
      const mit = gezeigteDateien(input.dateien);
      if (mit) zug.taste('eingabe', { ...input, dateien: mit }); else dateienSenden({ satz: DATEIEN_WEG });
    }
    else if (input.was === 'still') vorlesen.still();
    else if (input.was === 'lesen') { const s = zug.stand(); if (zug.jetzt().lesbar) vorlesen.ganz(s.zug, s.antwort, stimme()); }
    else zug.taste(input.was, input);
  });
  kanal('insel:gehoert', 'insel', (_e, m) => vorlesen.gehoert(m));

  kanal('insel:flaechen', 'insel', (_e, rects) => {
    flaechen = Array.isArray(rects)
      ? rects.slice(0, 8).filter((r) => r && [r.x, r.y, r.width, r.height].every(Number.isFinite))
      : [];
  });
  /** S5: a press on the compact island — a drag if it moves more than ZIEH_SCHWELLE, else a click (the page opens it). */
  kanal('insel:ziehen', 'insel', () => {
    if (!insel || insel.isDestroyed() || eingeklappt) return false;
    ziehen = { zeigerX: screen.getCursorScreenPoint().x, fensterX: insel.getBounds().x, gezogen: false };
    // the renderer saw the press: count the button as held even if the hook's mousedown is a few ms late; the poll ends
    // the drag when the hook reports the release (a quick click ends at once: then the page opens the island)
    linksGedrueckt = true;
    return true;
  });
  /** The page saw the release (the window moves with the pointer, so it gets the mouseup): never a stuck drag. */
  kanal('insel:ziehen-los', 'insel', () => { if (ziehen) linksGedrueckt = false; });
  kanal('insel:ansicht', 'insel', (_e, neu) => {
    const vorher = ansicht;
    ansicht = ['versteckt', 'kompakt', 'offen', 'zug'].includes(neu) ? neu : 'versteckt';
    if (ansicht === 'versteckt') {
      flaechen = [];
      einklappen(true);
      schirmSetzen(anzeige().id);
      // The island is switched off and came for the turn only
      if (!einstellungen.an) { const f = insel; insel = null; inselZustandZurueck(); f.destroy(); return; }
    } else {
      einklappen(false);
      if (vorher === 'zug' && ansicht !== 'zug') { if (zugSchirm === null) zug.heim(); else schirmSetzen(anzeige().id); }
    }
    if (ansicht === 'offen' && vorher !== 'offen') lagePlanen(true);
  });
  function tastatur(an) {
    if (!insel || insel.isDestroyed() || (an && fokussiert)) return;
    fokussiert = an;
    insel.setFocusable(an);
    if (an) { durchklickSetzen(false); insel.focus(); } else insel.blur();
  }
  kanal('insel:fokus', 'insel', (_e, an) => tastatur(!!an));
  kanal('insel:neu-laden', 'beide', () => lagePlanen(true));
  kanal('insel:oeffnen', 'beide', (_e, pfad) => {
    zeigen();
    if (typeof pfad === 'string' && pfad.startsWith('/') && !pfad.startsWith('//')) navigieren(pfad);
  });
  kanal('insel:fragen', 'insel', (_e, input) => {
    const text = input && typeof input.text === 'string' ? input.text.trim().slice(0, 2000) : '';
    if (!text) return;
    const botId = (typeof input.botId === 'string' && input.botId) || null;
    const mit = gezeigteDateien(input.dateien);
    if (!mit) { dateienSenden({ text, satz: DATEIEN_WEG }); return true; }
    if (mit.length) {
      if (!zug.anzeige.frei()) dateienSenden({ text, satz: 'Dein Bot arbeitet noch. Frag gleich nochmals.' });
      else if (seite.da() || seite.kommt()) zug.anzeige.melden({ art: 'frage', text, bot: botId, dateien: mit });
      else dateienSenden({ text, satz: EINZELN, alt: true });
      return true;
    }
    // true = the answer comes here; else in the chat
    if (seite.da() || seite.kommt()) { zug.anzeige.melden({ art: 'frage', text, bot: botId }); return true; }
    zeigen();
    navigieren('/chat?sagen=1', { sagen: { botId, text } });
    return false;
  });
  kanal('insel:freigabe', 'insel', async (_e, input) => {
    const id = input && /^[0-9a-f-]{36}$/i.test(String(input.id)) ? input.id : null;
    const entscheid = input && (input.entscheid === 'approve' || input.entscheid === 'reject') ? input.entscheid : null;
    if (!id || !entscheid) return { ok: false, meldung: 'Ungültige Freigabe.' };
    try {
      const r = await api(`/api/approvals/${id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision: entscheid }),
      });
      lagePlanen(true);
      if (!r.ok) return { ok: false, meldung: (r.daten && (r.daten.error || r.daten.message)) || 'Das ging nicht. Versuch es in SPACE Engine.' };
      return { ok: true };
    } catch {
      return { ok: false, meldung: 'Keine Verbindung zu SPACE Engine.' };
    }
  });
  kanal('insel:datei-dazu', 'insel', (_e, input) => {
    // The page may be away for a moment while a file is read: whose files these are is what counts (dateien.js)
    const r = input ? dateien.dazu(input) : { ok: false, satz: '' };
    return { ...r, stand: dateien.stand() };
  });
  kanal('insel:datei-weg', 'insel', (_e, kennung) => { if (kennung === null) dateien.leeren(); else dateien.wegnehmen(kennung); return dateien.stand(); });
  kanal('insel:datei-chat', 'insel', (_e, input) => {
    if (input && input.kennung) {
      const [d] = dateien.fuerMail([input.kennung]) || [];
      if (!d) { dateienSenden({ satz: DATEIEN_WEG }); return false; }
      zeigen();
      dateiZumChat({ name: d.name, type: d.type, daten: Buffer.from(d.bytes) });
      dateien.fertig([d.kennung]);
      dateienSenden();
      return true;
    }
    if (!input || typeof input.name !== 'string' || !input.daten) return false;
    zeigen();
    dateiZumChat({ name: input.name.slice(0, 200), type: String(input.type || ''), daten: Buffer.from(input.daten) });
    return true;
  });
  kanal('insel:mail', 'insel', async (_e, input) => {
    const kennungen = input && Array.isArray(input.dateien) && input.dateien.length && input.dateien.every((k) => typeof k === 'string') ? input.dateien : null;
    let anhaenge = null;
    if (kennungen) {
      const alle = dateien.fuerMail(kennungen);
      // Never a mail with fewer files than she sees
      if (!alle) return { ok: false, meldung: DATEIEN_WEG };
      if (alle.reduce((n, d) => n + d.bytes.length, 0) > MAIL_BYTES) return { ok: false, meldung: 'Zu gross für die Mail von hier.' };
      anhaenge = alle.map((d) => ({ filename: d.name, data: Buffer.from(d.bytes).toString('base64'), mimeType: d.type || 'application/octet-stream' }));
    }
    try {
      const r = await api('/api/mail/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          to: String(input.an || ''),
          subject: String(input.betreff || ''),
          body: String(input.text || ''),
          attachments: anhaenge || input.dateien.map((d) => ({ filename: String(d.name), data: String(d.base64), mimeType: String(d.type || 'application/octet-stream') })),
        }),
      });
      if (!r.ok) return { ok: false, meldung: (r.daten && (r.daten.error || r.daten.message)) || 'Die Mail ging nicht raus. Versuch es nochmals.' };
      if (kennungen) { dateien.fertig(kennungen); dateienSenden(); }
      return { ok: true };
    } catch {
      return { ok: false, meldung: 'Keine Verbindung. Die Mail ging nicht raus.' };
    }
  });
  // The company dictionary (S3): read when the sheet opens, add a word; deleting stays in the app (it is the company's list).
  kanal('insel:woerter', 'insel', async () => {
    try {
      const r = await api('/api/meetings/woerter');
      if (!r.ok) return { ok: false, meldung: r.status === 401 ? 'Bitte zuerst in SPACE Engine anmelden.' : 'Die Wörter liessen sich nicht laden.' };
      const liste = Array.isArray(r.daten && r.daten.woerter) ? r.daten.woerter : [];
      return { ok: true, woerter: liste.map((w) => String(w && w.wort || '')).filter(Boolean).slice(0, 300) };
    } catch {
      return { ok: false, meldung: 'Keine Verbindung.' };
    }
  });
  kanal('insel:wort', 'insel', async (_e, wort) => {
    const w = typeof wort === 'string' ? wort.replace(/[\r\n\t]/g, ' ').trim().slice(0, 60) : '';
    if (w.length < 2) return { ok: false, meldung: 'Das Wort braucht mindestens 2 Zeichen.' };
    try {
      const r = await api('/api/meetings/woerter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wort: w }) });
      if (!r.ok) return { ok: false, meldung: (r.daten && (r.daten.error || r.daten.message)) || 'Das Wort liess sich nicht speichern.' };
      return { ok: true };
    } catch {
      return { ok: false, meldung: 'Keine Verbindung.' };
    }
  });
  /** The page asks once it listens: what main sends at ready-to-show can arrive before that and is lost (25.11.2026:
   *  the pill never learned that the model on this PC is there, every dictation went to the app). */
  kanal('insel:hallo', 'beide', (e) => ({ einstellungen: fuerFenster(), lage: lageFuerFenster(), zug: zug.jetzt(), ...(vonInsel(e) ? { letzteAntwort: antwortKurz(), ...(seite.mitDateien ? { dateien: dateien.stand() } : {}) } : {}) }));
  kanal('insel:einstellung', 'beide', (_e, input) => {
    if (input && input.schluessel === 'steuern') { steuernWaehlen(!!input.wert); return fuerFenster(); }
    const patch = input && (input.schluessel !== 'zeigen' || frei.zeigen) && einstellungPruefen(input.schluessel, input.wert);
    if (patch) aendern(patch);
    return fuerFenster();
  });
  /**
   * «Computer steuern» from the app's settings or the sheet: off always works at once, on too once she confirmed it on this
   * computer. The first time the island asks: the app's page comes from the network and may only bring the question up.
   */
  const fragtMelden = (an) => {
    steuernFragt = an;
    if (beiEinstellungen) beiEinstellungen(fuerAppJetzt());
    clearTimeout(wartetUhr);
    const ms = an ? 0 : steuernWartetMs();
    if (ms) wartetUhr = setTimeout(() => fragtMelden(steuernFragt), ms + 50); // the app hears when its switch asks again
  };
  function steuernWaehlen(an, vonSeite = false) {
    if (!frei.steuern) return;
    if (!an || einstellungen.steuernBestaetigt === true) { if (an !== einstellungen.steuern) aendern({ steuern: an }); return; }
    const host = steuern();
    const wolke = !!lage && lage.steuernCloud === true;
    const antwort = host && host.einschaltenFragen({ wolke, vonSeite });
    if (!antwort) { if (!steuernFragt) fragtMelden(false); return; }
    fragtMelden(true);
    void antwort.then((ja) => { if (beendet) return; if (ja) steuernSchalten(true, { wolke }); fragtMelden(false); });
  }
  /** A yes in the shell itself (tray, the island's question) also counts as the confirmation of this computer. */
  function steuernSchalten(an, { wolke = false } = {}) { if (frei.steuern) aendern(an ? { steuern: true, steuernBestaetigt: true, ...(wolke ? { steuernCloudGesehen: true } : {}) } : { steuern: false }); }

  /** Right-click on the pill / «Einstellungen…» on the pet: the island opens straight into the sheet «Diktat». */
  function blattZeigen() {
    if (!insel || insel.isDestroyed()) return false;
    senden(insel, 'insel:blatt', null);
    return true;
  }
  kanal('pille:blatt', 'pille', () => blattZeigen());

  kanal('pille:flaechen', 'pille', (_e, rects) => {
    pillenFlaechen = Array.isArray(rects)
      ? rects.slice(0, 6).filter((r) => r && [r.x, r.y, r.width, r.height].every(Number.isFinite))
      : [];
  });
  kanal('pille:pegel', 'pille', (_e, pegel, baender) => {
    const mittel = Number(pegel) || 0;
    senden(insel, 'insel:pegel', mittel);
    pet.pegel(mittel, Array.isArray(baender) ? baender.slice(0, 16).map((v) => Number(v) || 0) : null);
  });
  /** Buttons on the pill (and the pet's pill): dictate (hands-free now), ✓ finish, ✕ cancel. */
  /**
   * «Notiz an mich» (Pet-Menü, Insel): eine freihändige Aufnahme, deren Text nicht eingefügt, sondern als Notiz in der
   * App abgelegt wird (Plan «Treffen vor Ort», Teil 4). Geht auch, wenn die Diktat-Taste aus ist.
   */
  function notizStarten() {
    if (aufnahme || transkription || notizAblage) return;
    naechsterZweck = 'notiz';
    try {
      for (const a of taste.freihand(Date.now())) diktatAktion(a);
    } finally {
      naechsterZweck = null; // never left over for the next normal dictation
    }
    if (notizLaeuft()) pilleZeigen();
  }
  /** The pill is hidden when the dictation key is off; a note shows it while it records. */
  function pilleZeigen() {
    if (pille && !pille.isDestroyed() && !pille.isVisible()) pille.showInactive();
  }
  const PILLE_MELDUNG_MS = 4500; // the pill's longest message stands 4 s
  function pilleNachNotiz(ms) {
    setTimeout(() => {
      if (einstellungen.diktat || aufnahme || notizAblage) return;
      if (pille && !pille.isDestroyed()) pille.hide();
    }, ms);
  }

  /**
   * A turn from the island: the app's page runs it (web repo lib/insel/zug.ts) without changing what it shows, and the
   * window stays where it is, or it would stand in front of what she pointed at. A page that is just loading gets a moment;
   * one that cannot do that, or does not come, gets the sentence as before and answers in the chat.
   */
  let wartend = null; // { auftrag, uhr } a turn whose page is still loading
  function nichtWarten() { if (wartend) clearTimeout(wartend.uhr); wartend = null; }
  function anDenBot({ zug: nummer, text, gezeigt, geschuetzt, weiter, bot, abgeben: darf, dateien: kennungen }) {
    const gesagt = Date.now();
    const satz = text.slice(0, 2000);
    const team = (lage && lage.team) || [];
    const ziel = (weiter && fahrt && fahrt.bot) || (bot && bot !== 'aktiv' && (team.find((b) => b.id === bot) || { id: bot, name: '' })) || aktiverBot;
    // Whether the bot may is asked at the island, by the host; here only that this app can
    const steuert = frei.steuern && !!lage && lage.steuernCloud === true && !!steuern();
    fahrt = { zug: nummer, fuer: gemeldet, bot: ziel ? { id: ziel.id, name: ziel.name } : null, abgeben: darf === true, steuern: steuert, wert: neuerWert() };
    const auftrag = { zug: nummer, botId: ziel ? ziel.id : null, text: satz, gezeigt: gezeigt || null, geschuetzt: geschuetzt === true, abgeben: darf === true, steuern: steuert, huelle: huelleVon(fahrt.wert) };
    if (kennungen) {
      const mit = dateien.zuteilen({ zug: nummer, kennungen, text: satz, bot: ziel ? ziel.id : null });
      if (!mit) {
        dateienSenden({ text: satz, satz: DATEIEN_WEG });
        zug.anzeige.melden({ art: 'zurueckgelegt', zug: nummer });
        return;
      }
      Object.assign(auftrag, mit);
      dateienSenden(); // they belong to the turn, not to the field any more
    }
    const inDenChat = () => {
      wartend = null;
      if (auftrag.dateien) { einzeln(auftrag); return; }
      navigieren('/chat?sagen=1', { sagen: { botId: auftrag.botId, text: satz, at: gesagt } });
      zug.anzeige.melden({ art: 'abgegeben', zug: nummer, satz: `Geht an ${(ziel && ziel.name) || 'SPACE Bot'}` });
    };
    nichtWarten();
    if (seite.da()) seite.zug(auftrag);
    else if (seite.kommt()) wartend = { auftrag, uhr: setTimeout(inDenChat, SEITE_WARTEN_MS) };
    else inDenChat();
    // The way to the voice is open before the first sentence is there
    if (liestSelbst()) appSession.fetch(`${appUrl}/api/voice/tts`, { method: 'HEAD' }).catch(() => { /* only a head start */ });
  }
  /** The page did not come (inDenChat). One that comes and takes no files, or does not say for whom, has emptied everything before (`besitzer`): it never gets the sentence without them */
  function einzeln(auftrag) { ansFeld(auftrag.zug, EINZELN, { alt: true }); }
  /** One file for the app's page, only of the turn it runs */
  function zugDatei(nummer, i) { return fahrt && nummer === fahrt.zug ? dateien.holen(nummer, i) : null; }
  /** What the page reports of the turn it runs: { zug, art: 'faden' | 'teil' | 'schritt' | 'abholen' | 'schritte' | 'laedt' | 'dateiNein' | 'speichert' | 'ende', … }; it comes from the network */
  function zugVonSeite(m) {
    if (!m || !fahrt || m.zug !== fahrt.zug) return;
    const wort = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    if (m.art === 'teil') { zug.anzeige.melden({ art: 'teil', zug: m.zug, text: wort(m.md, 20_000) || wort(m.text, 20_000) }); mitlesen(); }
    else if (m.art === 'faden') { dateien.fort(m.zug); if (FADEN.test(String(m.faden))) fahrt.faden = m.faden; }
    else if (m.art === 'laedt') dateien.lebt(m.zug);
    else if (m.art === 'dateiNein') dateien.nein(m.zug, m.i);
    else if (m.art === 'speichert') dateien.speichert(m.zug);
    else if (m.art === 'schritt') { zug.anzeige.melden({ art: 'schritt', zug: m.zug, satz: wort(m.satz, 120) }); mitlesen({ pause: true }); }
    else if (m.art === 'abholen') { if (fahrt.abgeben && frei.zeigen) void abgeben(m.zug, m, fahrt.wert); }
    else if (m.art === 'schritte') { if (fahrt.steuern && frei.steuern) void schritte(m.zug, m, fahrt.wert); }
    else if (m.art === 'ende') {
      const h = steuern();
      if (h && fahrt.steuern) h.zugEnde(`insel-${m.zug}`);
      if (m.grund === 'besitzer') {
        vorlesen.still();
        // Unless it has named somebody else since the turn went out: that is the newer word, and what was of the turn is gone by then
        if (!seite.mitDateien) chatDateiWeg();
        else if (gemeldet === fahrt.fuer) besitzerWeg('seite');
        // After «faden» no file ends the turn with it. Its answer so far is not for whoever is there now
        zug.anzeige.melden({ art: 'abgegeben', zug: m.zug, satz: 'Konto oder Firma hat gewechselt' });
        return;
      }
      if (ansFeld(m.zug, wort(m.fehler, 1000) || NICHT_GESENDET)) return;
      const grund = grundFuer(m) || absageImText(zug.stand().antwort);
      const fehler = grund ? grund.satz.slice(0, 1000) : '';
      const ungesehen = zeige.ungesehen(m.zug);
      // The end first: its last words may be the first ones said
      const text = zug.stand().antwort;
      zug.anzeige.melden({ art: 'zugEnde', zug: m.zug, liest: vorlesen.laeuft, fehler, ki: !!grund && grund.ki, imChat: m.imChat === true, faden: FADEN.test(String(m.faden)) ? m.faden : null, nachricht: FADEN.test(String(m.nachricht)) ? m.nachricht : null, hinweis: ungesehen && !fehler ? UNGESEHEN : '' });
      if (text) mitlesen({ fertig: true });
    }
  }

  function pillenTaste(was) {
    if (was === 'notiz') { notizStarten(); return; }
    if (was === 'zeigen') { zeige.kurzbefehl(); return; }
    if (!tasteAn()) return;
    let aktionen = [];
    if (was === 'freihand') aktionen = taste.freihand(Date.now());
    else if (was === 'fertig') aktionen = taste.fertig();
    else if (was === 'abbrechen') {
      if (taste.zustand === 'ruhe' && transkription) { transkription.abgebrochen = true; return; }
      aktionen = taste.ereignis({ art: 'esc', zeit: Date.now() });
    }
    for (const a of aktionen) diktatAktion(a);
  }
  kanal('pille:taste', 'pille', (_e, was) => pillenTaste(was));
  /** A message the pill would show («Kopiert · Strg+V», «Mikrofon nicht verfügbar») while the pet shows the pill instead. */
  kanal('pille:meldung', 'pille', (_e, input) => {
    if (!input || typeof input.text !== 'string') return;
    pet.diktat('meldung', { text: input.text.slice(0, 200), art: input.art === 'fehler' ? 'fehler' : 'info' });
  });
  kanal('pille:audio', 'pille', async (_e, input) => {
    if (!aufnahme || !input || input.id !== aufnahme.id) return { ok: false };
    const zweck = aufnahme.zweck;
    const liveSitzung = aufnahme.live;
    aufnahme = null;
    if (zweck === 'notiz') return notizAblegenMelden(Buffer.from(input.daten), String(input.mime || 'audio/webm'));
    const bot = zweck === 'bot'; // the turn on the island shows what happens (zug.js)
    const lauf = { id: input.id, abgebrochen: false, bot };
    transkription = lauf;
    if (!bot) { senden(insel, 'insel:diktat', { zustand: 'denkt' }); pet.diktat('denkt'); }
    try {
      // filler words out (regeln.js aufraeumen) — for both ways, the app's service and the model on this PC
      // Live: the final text from the socket (at most LIVE_SCHLUSS_MS after the commit); anything else → today's way with
      // the recording from this PC (liveErgebnis). The live session always ends here (finish with the seconds sent).
      let roh = null;
      if (liveSitzung) {
        // the pill's last sound may still be on its way (pille:pcm-ende): wait for it briefly, then commit
        await liveSitzung.warteAufEnde(250);
        if (liveSitzung.zustand === 'offen') liveSitzung.festhalten();
        // no level measured (null) is not «silent»: an empty final text then goes today's way
        const peak = input.peak === null || input.peak === undefined ? NaN : Number(input.peak);
        const ergebnis = liveErgebnis({ text: await liveSitzung.schluss(LIVE_SCHLUSS_MS), peak });
        liveEnde(input.id);
        if (ergebnis) roh = ergebnis.text;
        log(`diktat: ${ergebnis ? 'live' : 'live → heutiger Weg'}`);
      }
      if (roh === null) roh = await transkribieren(Buffer.from(input.daten), String(input.mime || 'audio/webm'));
      const text = aufraeumen(roh);
      if (transkription === lauf) transkription = null;
      if (bot) { if (!lauf.abgebrochen) zeige.satz(text); return { ok: false, still: true }; }
      if (!text || lauf.abgebrochen) {
        senden(insel, 'insel:diktat', { zustand: 'aus' });
        pet.diktat('aus');
        return { ok: false, still: true };
      }
      letztesMerken(text);
      const woerter = text.split(/\s+/).filter(Boolean).length;
      // The text goes in at once; the pet's throw (0.4 s) runs alongside and never holds the paste (Entscheid Chief
      // 25.11.2026: «Diktieren ist zu langsam»).
      if (pet.sichtbar()) marke.wo((genauer) => pet.nachzielen(genauer)).then((ziel) => pet.werfen(text, ziel)).catch(() => { /* the throw is decoration: never in the way of the paste */ });
      const eingefuegt = await einfuegen(text);
      senden(insel, 'insel:diktat', { zustand: 'fertig', woerter });
      pet.diktat(eingefuegt ? 'fertig' : 'meldung', eingefuegt ? { woerter } : { text: 'Kopiert · Strg+V zum Einfügen', art: 'info' });
      pet.gezaehlt(text, woerter);
      return { ok: true, text, kopiert: !eingefuegt };
    } catch (err) {
      if (transkription === lauf) transkription = null;
      if (bot) { if (!lauf.abgebrochen) zeige.satz(''); return { ok: false, still: true }; }
      senden(insel, 'insel:diktat', { zustand: 'aus' });
      pet.diktat('fehler', { text: err.message });
      return { ok: false, meldung: err.message };
    } finally {
      if (bot) pilleNachNotiz(PILLE_MELDUNG_MS);
    }
  });
  kanal('pille:leer', 'pille', (_e, input) => {
    if (aufnahme && aufnahme.zweck === 'bot' && input && input.id === aufnahme.id) { aufnahme = null; zeige.satz(''); pilleNachNotiz(PILLE_MELDUNG_MS); return; }
    if (aufnahme && input && input.id === aufnahme.id) {
      if (aufnahme.live) liveEnde(aufnahme.id);
      aufnahme = null;
      // the key back to rest: with the key «Aus» nothing else would ever end the hands-free state of a note
      taste.zuruecksetzen();
    }
    senden(insel, 'insel:diktat', { zustand: 'aus' });
    pet.diktat('aus');
    pilleNachNotiz(PILLE_MELDUNG_MS);
  });
  kanal('pille:nochmals', 'pille', () => nochmalsEinfuegen());
  kanal('insel:nochmals', 'insel', () => nochmalsEinfuegen());
  kanal('insel:notiz', 'insel', () => notizStarten());
  // Live text: PCM pieces and «all sound sent» from the pill, in order (one way, nobody waits for an answer). Same sender check.
  tueren.pille.on('pille:pcm', (_e, input) => {
    const s = input && liveSitzungen.get(input.id);
    if (!s) return;
    if (input.daten instanceof ArrayBuffer || ArrayBuffer.isView(input.daten)) s.pcm(new Uint8Array(input.daten.buffer || input.daten, input.daten.byteOffset || 0, input.daten.byteLength));
  });
  // «all sound sent»: the commit waits for it in pille:audio (warteAufEnde), so the last syllable is in
  tueren.pille.on('pille:pcm-ende', (_e, input) => {
    const s = input && liveSitzungen.get(input.id);
    if (s) s.pcmEnde();
  });

  function einstellungenSenden() {
    senden(insel, 'insel:einstellungen', fuerFenster());
    senden(pille, 'insel:einstellungen', fuerFenster());
  }

  function einstellungsAenderung(schluessel, wert) {
    aendern({ [schluessel]: wert });
  }

  // «Computer steuern» on or off: ready, or why not (stand.js)
  const stand = createStand({ api, geraet, an: steuernAn, frei: () => zug.stand().zustand === 'ruhe', zeigen: (d) => senden(insel, 'insel:stand', d) });

  /**
   * Change settings: save, act (dictation off, island on/off, pet shown/hidden), tell the windows; the app's settings
   * page hears about it when one of its switches changed (or opts.app).
   */
  function aendern(patch, opts) {
    const vorher = einstellungen;
    einstellungen = { ...einstellungen, ...patch };
    speichern();
    const keys = Object.keys(patch);
    // a «Notiz an mich» does not depend on the dictation key: switching the key leaves a running note alone
    if (keys.includes('diktat') && vorher.diktat !== einstellungen.diktat && !notizLaeuft()) {
      const wert = einstellungen.diktat;
      if (!wert && aufnahme) diktatAktion('abbrechen');
      if (!wert && transkription) transkription.abgebrochen = true;
      taste.zuruecksetzen();
      if (pille && !pille.isDestroyed()) { if (wert) pille.showInactive(); else pille.hide(); }
    }
    if (keys.includes('an') && vorher.an !== einstellungen.an) { if (einstellungen.an) starten(); else stoppen(); }
    // S7: a new size takes effect at once (the page zooms itself); what the island shows is filtered again; the look
    // goes to the pet as well
    if (keys.includes('inselGroesse') && insel && !insel.isDestroyed()) { if (eingeklappt) streifenSetzen(); else insel.setBounds(panelRahmen()); }
    // «Zurück in die Mitte» (or a new spot): the window follows at once
    if (keys.includes('inselLage') && insel && !insel.isDestroyed()) { if (eingeklappt) streifenSetzen(); else insel.setBounds(panelRahmen()); }
    if (keys.some((k) => k === 'zeigtLaeufe' || k === 'zeigtFreigaben')) { lageSenden(); if (keys.includes('zeigtFreigaben')) lagePlanen(true); }
    if (keys.some((k) => k === 'inselAussehen' || k === 'appAussehen' || k === 'zeigen')) pet.zustand();
    if (keys.includes('zeigen') && einstellungen.an) zeige.schalten();
    if (keys.includes('vorlesen') && !einstellungen.vorlesen) vorlesen.still();
    if (einstellungen.an && keys.some((k) => k === 'pet' || k === 'petName' || k === 'petVersteckt')) pet.einstellungen();
    senden(insel, 'insel:einstellungen', fuerFenster());
    senden(pille, 'insel:einstellungen', fuerFenster());
    if (keys.includes('steuern') && vorher.steuern !== einstellungen.steuern) void stand.geschaltet();
    const fuerDieApp = keys.some((k) => FUER_APP.includes(k) || k === 'petName') || (opts && opts.app);
    if (fuerDieApp && beiEinstellungen) beiEinstellungen(fuerAppJetzt());
  }

  // ---- lifecycle ----

  function starten() {
    frei.fragen(); // also while the island is off: the app's settings and the tray show the switch
    if (!einstellungen.an) return;
    beendet = false;
    // Every window is created at launch (hidden), never later — first show stays instant.
    pilleAnlegen();
    inselAnlegen();
    pet.anlegen();
    zeige.schalten();
    hookStarten();
    lagePlanen(true);
  }

  function stoppen() {
    pollStoppen();
    if (pillenPoll) clearInterval(pillenPoll);
    pillenPoll = null;
    if (lageTimer) clearTimeout(lageTimer);
    lageTimer = null;
    hookStoppen();
    if (aufnahme) diktatAktion('abbrechen');
    zeige.aus();
    vorlesen.still();
    dateienVerwerfen();
    zug.fensterWeg();
    pet.zerstoeren();
    for (const f of [insel, pille]) if (f && !f.isDestroyed()) f.destroy();
    insel = null;
    pille = null;
    inselZustandZurueck();
    pillenFlaechen = [];
    pillenDurchklick = null;
    pillenZeigerDrin = null;
  }

  // «Aussehen: wie die App» without a value from the app follows Windows
  const themaGeaendert = () => { einstellungenSenden(); pet.zustand(); };
  nativeTheme.on('updated', themaGeaendert);
  screen.on('display-metrics-changed', neuAusrichten);
  screen.on('display-added', neuAusrichten);
  screen.on('display-removed', neuAusrichten);

  return {
    starten,
    /** Where «Computer steuern» shows itself */
    anzeige: zug.anzeige,
    zugVonSeite,
    zugDatei,
    /** Account and company as the session's cookies name them, null when nobody is signed in; only compared, for the file that waits for the chat */
    wer: () => (frei.konto === null ? null : JSON.stringify([frei.konto, firma])),
    /** May the page have the file that waits for the chat? null: it has loaded and not said yet whose it is,
     *  which also ends a doubt. With files switched on
     *  the same owner counts as for them, else only what the cookies and the server say, as the page is not asked then */
    darfChatDatei() {
      if (frei.konto === null) return false;
      if (!seite.mitDateien) return !zweifel;
      if (dateien.besitzer !== null) return true;
      return genannt ? false : null;
    },
    chatDateiFort,
    /** Whose app the page says it is (`person|firma`), null = nobody's */
    besitzer(wert) {
      gemeldet = wert;
      if (wert !== null) { genannt = true; zweifel = null; }
      if (genannt && (wert === null || wert !== besitzerAusCookies())) chatDateiWeg();
      besitzerPruefen();
    },
    /** The app's page is gone (`navigiert`: it loads anew, else it crashed) while it ran a turn: the server finishes it, the
     *  answer is in the chat. Files that were not there yet: a new page may be another account's, after a crash they are hers */
    seiteWeg({ navigiert = false } = {}) {
      vorlesen.still();
      if (navigiert) { gemeldet = null; genannt = false; besitzerPruefen(); }
      else if (fahrt && !wartend) ansFeld(fahrt.zug, NICHT_GESENDET);
      if (fahrt && !wartend) zug.anzeige.melden({ art: 'abgegeben', zug: fahrt.zug, satz: 'Die Antwort steht im Chat', faden: fahrt.faden });
      einstellungenSenden();
    },
    /** The app opened a microphone: the voice would stand in the recording */
    appNimmtAuf() { vorlesen.still(); },
    /** The app's page takes turns from now on, or no longer: where an answer comes is written in the island */
    seiteDa() {
      if (wartend && seite.da()) { const { auftrag } = wartend; nichtWarten(); if (fahrt) fahrt.fuer = gemeldet; seite.zug(auftrag); }
      einstellungenSenden();
    },
    /** What she pointed at, once, by the id that went with her sentence (for the connector on this computer) */
    gezeigtes: (id) => (frei.zeigen ? zeige.holen(id) : null),
    get an() { return einstellungen.an; },
    get diktat() { return einstellungen.diktat; },
    /** The pet switch is on and the pet is not hidden for a while. */
    get pet() { return !!einstellungen.pet && pet.aktiv(); },
    /** Tray: island on/off, dictation on/off, pet shown (also brings a hidden pet back) / off. */
    schalten(an) { einstellungsAenderung('an', !!an); },
    diktatSchalten(an) { einstellungsAenderung('diktat', !!an); },
    get lokalDiktat() { return einstellungen.lokalDiktat; },
    /** This account has «Computer steuern», and «Auf etwas zeigen», at all (frei.js) */
    get steuernFrei() { return frei.steuern; },
    get zeigenFrei() { return frei.zeigen; },
    get steuern() { return steuernAn(); },
    steuernSchalten,
    /** In a turn in the cloud: only after the sentence where the screen goes */
    get steuernInCloud() { return steuernAn() && einstellungen.steuernCloudGesehen === true; },
    get aussehen() { return aussehenJetzt(); },
    lokalDiktatSchalten(an) { einstellungsAenderung('lokalDiktat', !!an); },
    /** The app page's theme (data-theme: dark | liquid-glass), for «Aussehen: wie die App» (S7). Kept in insel.json. */
    appAussehen(wert) {
      if ((wert === 'dark' || wert === 'liquid-glass') && wert !== einstellungen.appAussehen) aendern({ appAussehen: wert });
    },
    /** The model on this PC arrived or went away (main.js): the pill learns whether to send WAV. */
    lokalGeaendert() { einstellungenSenden(); if (beiEinstellungen) beiEinstellungen(fuerAppJetzt()); },
    petSchalten(an) { aendern(an ? { pet: true, petVersteckt: 0 } : { pet: false }); },
    /** The app's settings page: the switches the person may change there (petName: the pet's name, a string). */
    einstellungenFuerApp() { return fuerAppJetzt(); },
    einstellungSetzen(schluessel, wert) {
      if (schluessel === 'petName') {
        const n = String(wert == null ? '' : wert).replace(/[\r\n\t]/g, ' ').trim().slice(0, 24);
        if (n !== einstellungen.petName) aendern({ petName: n });
      } else if (schluessel === 'pet') {
        if (!!wert !== (!!einstellungen.pet && pet.aktiv())) aendern(wert ? { pet: true, petVersteckt: 0 } : { pet: false });
      } else if (schluessel === 'steuern') {
        steuernWaehlen(!!wert, true);
      } else if (schluessel === 'zeigen' && !frei.zeigen) {
        // not there: what a page or a hand sets changes nothing
      } else if (schluessel === 'taste' || FUER_APP.includes(schluessel)) {
        const patch = einstellungPruefen(schluessel, wert);
        if (patch && Object.keys(patch).some((k) => einstellungen[k] !== patch[k])) aendern(patch);
      }
      return fuerAppJetzt();
    },
    /** The chat in the app: which bot, and whether it is writing an answer. */
    aktiverBot(b) {
      if (!b || typeof b.id !== 'string') return;
      const vorher = aktiverBot;
      const schreibt = !!b.schreibt;
      const weiter = vorher && vorher.schreibt && schreibt;
      aktiverBot = {
        id: b.id,
        name: String(b.name || 'SPACE Bot'),
        farbe: String(b.farbe || 'sky'),
        schreibt,
        seit: weiter ? vorher.seit : schreibt ? new Date().toISOString() : null,
        laufId: weiter ? vorher.laufId : schreibt ? `chat-${Date.now().toString(36)}` : null,
      };
      // the answer arrived while the person was elsewhere: the island says so
      if (vorher && vorher.schreibt && !schreibt && !(appFokussiert && appFokussiert())) {
        chatFertig = { id: vorher.laufId, titel: 'Antwort im Chat', bot: vorher.name, ok: true, chat: true, zeit: Date.now() };
      }
      lageSenden();
    },
    /** Something changed in the app (sign-in, a run started): ask the API now, who-is-who included. */
    neuLaden() { stamm = null; anmeldungen++; lagePlanen(true); frei.fragen(); },
    shutdown() {
      beendet = true;
      frei.aus();
      nichtWarten();
      nativeTheme.removeListener('updated', themaGeaendert);
      for (const e of ['lock-screen', 'suspend']) if (powerMonitor) powerMonitor.removeListener(e, gesperrt);
      appSession.cookies.removeListener('changed', cookieGeaendert);
      if (letztesTimer) clearTimeout(letztesTimer);
      clearTimeout(antwortTimer);
      clearTimeout(wartetUhr);
      letzteAntwort = null;
      stoppen();
      zug.aus();
      pet.shutdown();
      marke.beenden();
      for (const t of Object.values(tueren)) t.zu();
      for (const id of [...liveSitzungen.keys()]) liveEnde(id);
    },
  };
}

module.exports = { createInselHost };
