// «Zeigen»: the person points at something on the screen and says or types what she wants (gesture geste.js, states
// zustand.js, reading steuern/zeiger.js). This file joins them: the frame's window over the screen, the voice, and what
// was pointed at, which stays here in memory until it is fetched once.
//
// The frame's window takes the mouse, so a click while pointing presses nothing underneath, but never the focus. It is
// there only while something is being chosen, at most GESTE.hoechstensMs. Nothing from the screen goes into the log.
const crypto = require('crypto');
const path = require('path');
const { BrowserWindow, globalShortcut, screen } = require('electron');
const { createZeiger } = require('../steuern/zeiger');
const { GESTE, createGeste, createRahmenwahl } = require('./geste');
const { frei, laeuftNoch, zugLaeuft } = require('./zustand');
const { programmName } = require('./ui/fragen');

const TAKT_MS = 16;
const AUSBLENDEN_MS = 140;
// The helper starts with the key. Cold the first frame takes 0.5 to 0.6 s, warm it is there when the holding time is over
// (measured 24.12.2026), so it stays for a while: about 30 MB and no processor time while it waits
const HELFER_RUHE_MS = 10 * 60_000;
const GEMERKT_MS = 2 * 60_000;
const UMGEBUNG = { breite: 640, hoehe: 400 }; // screen px: what the helper takes round the pointer when there is no element
// So Esc does not reach the program underneath. With the keys held it is Windows' own (Shift+Ctrl+Esc, the task manager;
// it cannot be taken, tried 24.12.2026): there the right button ends it, and the island says so (zug-ui.js)
const ESC = 'Escape';
const ROLLE = {
  knopf: 'Knopf', link: 'Link', haken: 'Kästchen', wahl: 'Auswahl', reiter: 'Reiter', menue: 'Menü', eintrag: 'Eintrag',
  auswahl: 'Auswahl', feld: 'Feld', absatz: 'Absatz', text: 'Text', bild: 'Bild',
};
const GESCHUETZT = 'Geschützt, bleibt hier';

/**
 * What was pointed at, as the connector gets it: parts only. The sentences for the model and the frame that says «content
 * of the screen» are the connector's (web repo lib/connector/client/computer.ts gezeigtLesen).
 */
function gezeigtTeile({ programm, rolle, name, text, bild }) {
  return {
    ok: true,
    gezeigt: { programm: programmName(programm), rolle: rolle || '', name: name || '', text: text || '' },
    ...(bild && bild.daten ? { bild: { data: bild.daten, mimeType: bild.mime } } : {}),
  };
}

/**
 * What was pointed at, in memory only, by its id: gone after two minutes, with the next one and with its turn's end. The
 * connector on this computer gets it once; it stays then, for a turn that moves on to the cloud. The cloud's fetch is the last.
 */
function createAblage({ warten = setTimeout, weg = clearTimeout } = {}) {
  let da = null;
  const leeren = () => { if (da) weg(da.uhr); da = null; };
  return {
    merken(wert) {
      leeren();
      const id = crypto.randomUUID();
      da = { id, wert, uhr: warten(leeren, GEMERKT_MS) };
      if (da.uhr && da.uhr.unref) da.uhr.unref();
      return id;
    },
    holen(id, wohin = 'computer') {
      if (!da || typeof id !== 'string' || da.id !== id || da.geholt === wohin) return null;
      const { wert } = da;
      if (wohin === 'cloud') leeren();
      else da.geholt = wohin;
      return wert;
    },
    leeren,
  };
}

/**
 * @param {object} o
 * @param {(extra: object) => object} o.fensterOptionen   the options every window of the island has
 * @param {(fenster: object) => void} o.fensterSichern
 * @param {() => object} o.helferBauen                    a helper of its own (steuern/helfer.js)
 * @param {() => object[]} o.fenster                      our see-through windows: the helper looks past them
 * @param {(e: object) => void} o.melden                  an event for the state (zug.js)
 * @param {() => object} o.stand                          the state now
 * @param {{ frei(): boolean, start(): void, senden(): void, weg(): void }} o.stimme
 * @param {() => { zeigen: boolean, sprechen: boolean }} o.an   may she point, may she speak to the bot with the key
 * @param {() => string|null} o.farbe                     the bot's colour, «r,g,b»
 * @param {() => void} o.vor                              the island back on top: its Stopp stays reachable
 * @param {(id: number) => void} [o.schirm]              she points on this display now
 * @param {() => void} o.absage                           a turn from the chat window steers: nothing of the island replaces it
 * @param {(auftrag: { zug, text, gezeigt: string|null, geschuetzt: boolean, weiter: boolean, bot?: string, dateien?: string[] }) => void} o.abschicken
 */
function createZeigen({ fensterOptionen, fensterSichern, helferBauen, fenster, melden, stand, stimme, an, farbe, vor, schirm = () => {}, absage, abschicken, log = () => {} }) {
  const geste = createGeste();
  const ablage = createAblage();
  let maske = null;
  let maskeUhr = null;
  let anzeige = null;     // the display the frame's window lies on
  let uhr = null;
  let helfer = null;
  let helferUhr = null;
  let zeiger = null;
  let rahmenwahl = null;
  let gelesen = null;     // the last reading under the pointer
  let punkt = null;
  let bereich = null;
  let gemalt = '';
  let schild = null;
  let wahl = null;        // the promise of what was chosen
  let unterwegs = null;   // { zug, id, geholt } what went with the turn
  let nochmal = null;     // what she showed for the turn on the island now: a correction without pointing takes it along, once

  const lebt = (f) => !!f && !f.isDestroyed();
  const nummer = (f) => f.getNativeWindowHandle().readBigInt64LE().toString();

  // ---- the helper ----

  function lesen() {
    clearTimeout(helferUhr);
    if (!helfer) {
      helfer = helferBauen();
      zeiger = createZeiger({ helfer, maske: () => [maske, ...fenster()].filter(lebt).map(nummer) });
    }
    return zeiger;
  }
  function helferRuhen() {
    clearTimeout(helferUhr);
    helferUhr = setTimeout(helferAus, HELFER_RUHE_MS);
    if (helferUhr.unref) helferUhr.unref();
  }
  function helferAus() {
    clearTimeout(helferUhr);
    if (helfer) helfer.beenden();
    helfer = null;
    zeiger = null;
  }

  // ---- the frame's window ----

  function maskeAnlegen() {
    if (lebt(maske)) return;
    maske = new BrowserWindow(fensterOptionen({ ...screen.getPrimaryDisplay().bounds, title: 'SPACE Zeigen' }));
    fensterSichern(maske);
    maske.setIgnoreMouseEvents(true, { forward: false });
    maske.webContents.on('render-process-gone', () => { const alt = maske; maske = null; if (lebt(alt)) alt.destroy(); });
    maske.loadFile(path.join(__dirname, 'ui', 'maske.html'));
  }
  const malen = (daten) => { if (lebt(maske)) maske.webContents.send('zeigen:rahmen', daten); };

  function maskeLegen() {
    const d = screen.getDisplayNearestPoint(punkt);
    if (anzeige && anzeige.id === d.id) return;
    anzeige = d;
    gemalt = '';
    malen(null);
    maske.setBounds(d.bounds);
    schirm(d.id);
  }

  function maskeAn() {
    maskeAnlegen();
    clearTimeout(maskeUhr);
    anzeige = null;
    maskeLegen();
    maske.setIgnoreMouseEvents(false);
    maske.showInactive();
    vor();
    try { globalShortcut.register(ESC, () => ereignis('esc')); } catch { /* taken by another program: the hook hears it */ }
  }

  function maskeAus() {
    if (!lebt(maske) || !anzeige) return;
    globalShortcut.unregister(ESC);
    anzeige = null;
    malen(null);
    // The mouse is free at once, the frame may fade
    maske.setIgnoreMouseEvents(true, { forward: false });
    clearTimeout(maskeUhr);
    maskeUhr = setTimeout(() => { if (lebt(maske)) maske.hide(); }, AUSBLENDEN_MS);
  }

  /** The frame round what would be taken now, in the window's own points */
  function rahmen() {
    let r = bereich && { ...bereich, art: 'bereich' };
    if (!r && gelesen && gelesen.erlaubt) {
      const e = rahmenwahl(gelesen.element || { id: 'umgebung' }, Date.now());
      if (e && e.id === 'umgebung') {
        const p = screen.dipToScreenPoint(punkt);
        r = { ...dip({ x: p.x - UMGEBUNG.breite / 2, y: p.y - UMGEBUNG.hoehe / 2, ...UMGEBUNG }), art: 'umgebung' };
      } else if (e) r = { ...dip(e), art: 'element' };
    } else if (!r) rahmenwahl(null, Date.now());
    if (r) { r.x -= anzeige.bounds.x; r.y -= anzeige.bounds.y; }
    const neu = r ? `${r.art} ${r.x} ${r.y} ${r.breite} ${r.hoehe}` : '';
    if (neu === gemalt) return;
    gemalt = neu;
    malen(r && { ...r, farbe: farbe() });
  }
  function dip(r) {
    const d = screen.screenToDipRect(null, { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.breite), height: Math.round(r.hoehe) });
    return { x: d.x, y: d.y, breite: d.width, hoehe: d.height };
  }

  /** What it is and where, never what it says */
  function schildFuer() {
    if (!gelesen) return '';
    const wo = programmName(gelesen.programm);
    if (!gelesen.erlaubt && !bereich) return GESCHUETZT;
    const was = bereich ? 'Bereich' : gelesen.element ? ROLLE[gelesen.element.rolle] : '';
    return was && wo ? `${was} in ${wo}` : was || wo;
  }

  // ---- the gesture ----

  function takt() {
    const p = screen.getCursorScreenPoint();
    const bewegt = !punkt || p.x !== punkt.x || p.y !== punkt.y;
    punkt = p;
    ereignis('takt');
    if (bewegt) ereignis('zeiger');
    if (geste.zeigt && anzeige) {
      if (bewegt && !bereich) maskeLegen();
      if (bewegt) void lesen().verfolgen(screen.dipToScreenPoint(p), (r) => { gelesen = r; });
      rahmen();
      const s = schildFuer();
      if (s !== schild) { schild = s; melden({ art: 'ziel', schild: s }); }
    }
    if (geste.ruht) { clearInterval(uhr); uhr = null; }
  }

  function anfangen() {
    punkt = screen.getCursorScreenPoint();
    gelesen = null; bereich = null; schild = null; gemalt = '';
    rahmenwahl = createRahmenwahl();
    // First reading at once: the helper may have to start, and the pointer may rest
    if (an().zeigen && !geste.nurSprechen) void lesen().verfolgen(screen.dipToScreenPoint(punkt), (r) => { gelesen = r; });
    if (!uhr) uhr = setInterval(() => { try { takt(); } catch (err) { log(`zeigen: ${err.code || err.name}`); ereignis('esc'); } }, TAKT_MS);
  }

  function ereignis(art) {
    punkt = punkt || screen.getCursorScreenPoint();
    for (const a of geste.ereignis({ art, zeit: Date.now(), punkt })) aktion(a);
  }

  function aktion(a) {
    switch (a.art) {
      case 'aufnahme': stimme.start(); break;
      case 'verwerfen': stimme.weg(); helferRuhen(); break;
      case 'sprechen':
        if (stand().zustand === 'tippt') melden({ art: 'hoert', an: true });
        else { wahl = null; melden({ art: 'zeigen', hoert: true }); }
        break;
      case 'gesprochen':
        if (stand().zustand === 'zeigt') melden({ art: 'gewaehlt', ziel: false });
        stimme.senden();
        break;
      case 'zeigen':
        wahl = null;
        // A turn beside may not have fetched its own yet
        if (!zugLaeuft(stand())) ablage.leeren();
        melden({ art: 'zeigen', hoert: a.weg === 'halten' });
        maskeAn();
        break;
      case 'bereich': bereich = a.bereich; break;
      case 'gewaehlt': waehlen(a); break;
      case 'abbruch':
        maskeAus();
        stimme.weg();
        helferRuhen();
        melden({ art: 'abbruch' });
        break;
      default:
    }
  }

  function waehlen({ weg, punkt: p, bereich: b }) {
    maskeAus();
    const wo = screen.dipToScreenPoint(p || punkt);
    const r = b && screen.dipToScreenRect(null, { x: b.x, y: b.y, width: b.breite, height: b.hoehe });
    wahl = lesen().nehmen({ punkt: wo, bereich: r && { x: r.x, y: r.y, breite: r.width, hoehe: r.height } });
    wahl.then((e) => { log(`zeigen: ${e.ok ? 'genommen' : e.grund}`); helferRuhen(); });
    melden({ art: 'gewaehlt', ziel: true });
    if (weg === 'halten') stimme.senden();
  }

  return {
    get ruht() { return geste.ruht; },
    get zeigt() { return geste.zeigt; },
    /** Shift + right Ctrl went down → true: the key belongs to this gesture, not to the dictation */
    runter() {
      if (!geste.ruht) return true;
      const { zeigen, sprechen } = an();
      if (!zeigen && !sprechen) return false;
      if (!frei(stand())) { absage(); return true; }
      if (!stimme.frei()) return true;
      geste.nurSprechen = !zeigen || stand().zustand === 'tippt';
      anfangen();
      ereignis('runter');
      return true;
    },
    /** The shortcut, or «Zeigen» in the pet's menu */
    kurzbefehl() {
      if (!an().zeigen) return;
      if (geste.ruht) {
        if (!frei(stand())) { absage(); return; }
        geste.nurSprechen = false;
        anfangen();
      }
      ereignis('kurzbefehl');
    },
    /** From the hook: hoch | mausRunter | mausHoch | rechteTaste | andere | esc. → true: it was meant for the gesture */
    eingabe(art) {
      if (geste.ruht) return false;
      punkt = screen.getCursorScreenPoint();
      ereignis(art);
      return true;
    },
    /** The spoken words, '' when nothing was said */
    satz(text) { melden({ art: 'satz', text }); },
    /** The effects of the state that concern pointing (zug.js) */
    wirkung(w) {
      if (w.art === 'absage') absage();
      else if (w.art === 'wegwerfen') {
        geste.ereignis({ art: 'esc', zeit: Date.now() });
        maskeAus();
        stimme.weg();
        wahl = null;
        if (!w.nurNeues) ablage.leeren();
      } else if (w.art === 'stoppen') {
        unterwegs = null;
        ablage.leeren();
        if (!w.ersetzt) nochmal = null;
      } else if (w.art === 'senden') {
        const w1 = w.mitGezeigtem ? wahl : w.nochmal ? nochmal : null;
        wahl = null;
        nochmal = null;
        void Promise.resolve(w1).then((e) => {
          // Stopped while it was read: it does not go anywhere
          if (!laeuftNoch(stand(), w.zug)) return;
          // Switched off meanwhile (another account, frei.js): neither do her words, they were about it
          if (e && !an().zeigen) { melden({ art: 'abbruch' }); return; }
          if (w.mitGezeigtem && e && e.ok) nochmal = e;
          const geschuetzt = !!e && e.grund === 'gesperrt';
          // It could not be read: an id with nothing behind it, so the bot is told that something did not arrive
          const gezeigt = !e || geschuetzt ? null : e.ok ? ablage.merken({ ergebnis: gezeigtTeile(e.wert), ort: e.ort }) : crypto.randomUUID();
          unterwegs = e && e.ok ? { zug: w.zug, id: gezeigt, geholt: false } : null;
          abschicken({ zug: w.zug, text: w.text, gezeigt, geschuetzt, weiter: w.weiter, ...(w.bot ? { bot: w.bot } : {}), ...(w.dateien ? { dateien: w.dateien } : {}) });
        });
      }
    },
    /** The turn and its answer are off the island: nothing of what she showed is kept any longer (zug.js) */
    vergessen() { nochmal = null; },
    /** For the connector on this computer, once: { ergebnis, ort } or null */
    holen(id) {
      if (unterwegs && unterwegs.id === id) unterwegs.geholt = true;
      return ablage.holen(id);
    },
    /** For the app's server, once, and only while this turn runs (abgeben.js) */
    nehmen(zug, id) {
      if (!unterwegs || unterwegs.zug !== zug || unterwegs.id !== id) return null;
      unterwegs.geholt = true;
      return ablage.holen(id, 'cloud');
    },
    /** The turn is over, what she pointed at goes. → true: nobody fetched it, her bot does not run on this computer */
    ungesehen(zug) {
      if (!unterwegs || unterwegs.zug !== zug) return false;
      const { geholt } = unterwegs;
      unterwegs = null;
      ablage.leeren();
      return !geholt;
    },
    /** With the switches: the shortcut and the window exist only while pointing is on */
    schalten() {
      const soll = an().zeigen;
      if (soll) maskeAnlegen();
      if (soll && !globalShortcut.isRegistered(GESTE.kurzbefehl)) {
        try { if (!globalShortcut.register(GESTE.kurzbefehl, () => this.kurzbefehl())) log('zeigen: Kurzbefehl belegt'); } catch { log('zeigen: Kurzbefehl belegt'); }
      }
      if (!soll) this.aus();
    },
    aus() {
      if (!geste.ruht) ereignis('esc');
      geste.zuruecksetzen();
      clearInterval(uhr);
      uhr = null;
      if (globalShortcut.isRegistered(GESTE.kurzbefehl)) globalShortcut.unregister(GESTE.kurzbefehl);
      maskeAus();
      clearTimeout(maskeUhr);
      if (lebt(maske)) maske.destroy();
      maske = null;
      wahl = null;
      nochmal = null;
      ablage.leeren();
      helferAus();
    },
  };
}

module.exports = { GESCHUETZT, createAblage, createZeigen, gezeigtTeile };
