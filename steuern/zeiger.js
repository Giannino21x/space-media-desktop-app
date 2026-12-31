// What the person points at, read through the helper (SpaceComputer.cs `unter`, `gezeigtes`). Read only: no mouse, no
// keyboard, no focus. Nothing of it is logged or put into an error: failures carry a code. Places are screen pixels.
//
// Never shown: our own windows, elevated programs, password managers and the like (GESPERRT), password and payment
// fields. The last are also black in the picture and missing in the text of what lies around them.

const { FELD_MUSTER, programmGesperrt } = require('./regeln');

// The shell's own limit; past it the helper is ended. One question to a program cannot be broken off, so on a busy computer the
// helper overruns the times below. The choice is read once, and without it her sentence goes out alone: it may take longer
const UNTER_MS = 1500;
const WAHL_MS = 3000;
// How long the helper looks for the element: short while the frame follows the pointer, longer for the choice itself
const FRIST_RAHMEN = 250;
const FRIST_WAHL = 1000;
const GEZEIGT_MS = 5000;

/**
 * @param {{ ruf: (befehl: string, angaben?: object, ms?: number) => Promise<any> }} helfer
 * @param {() => string[]} maske   window handles of our see-through windows: they are looked past
 */
function createZeiger({ helfer, maske = () => [] }) {
  let laeuft = false;
  let naechster = null;
  let still = false; // the choice is made or the gesture over

  /** → { erlaubt, programm, fenster, element: { id, rolle, x, y, breite, hoehe } | null } or null (nothing of others there) */
  async function lesen({ x, y }, frist, grenze = UNTER_MS) {
    const r = await helfer.ruf('unter', { x: Math.round(x), y: Math.round(y), maske: maske().join(','), feldMuster: FELD_MUSTER, frist }, grenze);
    if (!r) return null;
    const erlaubt = !programmGesperrt(r.fenster.programm) && !r.geschuetzt;
    return { erlaubt, programm: r.fenster.programm, fenster: r.fenster.id, element: erlaubt ? r.element : null };
  }

  /**
   * While the pointer moves: `melden(ergebnis, punkt)` for the newest place. One request at a time, places in between are
   * left out, so a slow program never builds a queue. A failed reading is no reason to stop pointing.
   */
  async function verfolgen(punkt, melden) {
    naechster = punkt;
    still = false;
    if (laeuft) return;
    laeuft = true;
    try {
      while (naechster) {
        const p = naechster;
        naechster = null;
        const ab = Date.now();
        let fehler = false;
        const kurz = await lesen(p, FRIST_RAHMEN).catch(() => { fehler = true; return null; });
        melden(kurz, p);
        // A program asked for the first time may need longer than that. While the pointer rests nothing would ask again
        const zuLangsam = fehler || (kurz && kurz.erlaubt && !kurz.element && Date.now() - ab >= FRIST_RAHMEN - 20);
        const genau = zuLangsam && !naechster && !still && await lesen(p, FRIST_WAHL).catch(() => null);
        if (genau) melden(genau, p);
      }
    } finally { laeuft = false; }
  }

  /**
   * What was chosen: { punkt, bereich? } → { ok: true, wert: { programm, rolle, name, text, bild }, ort } or { ok: false, grund }
   * with grund 'nichts' | 'gesperrt' | 'fehler'. `ort` = { fenster, x, y, breite, hoehe } is for the steering in the same
   * turn (ablauf.js), never for the model. Read again here: between the last frame and now the page may have moved.
   */
  async function nehmen({ punkt, bereich = null }) {
    naechster = null;
    still = true;
    const wo = bereich ? { x: bereich.x + bereich.breite / 2, y: bereich.y + bereich.hoehe / 2 } : punkt;
    for (let versuch = 0; ; versuch++) {
      try {
        const u = await lesen(wo, FRIST_WAHL, WAHL_MS);
        if (!u) return { ok: false, grund: 'nichts' };
        // An area may touch a protected field: that one is black. Only a program we never show, or the field itself, is refused
        if (programmGesperrt(u.programm) || (!bereich && !u.erlaubt)) return { ok: false, grund: 'gesperrt' };
        const angaben = { fenster: u.fenster, x: Math.round(wo.x), y: Math.round(wo.y), maske: maske().join(','), feldMuster: FELD_MUSTER };
        if (bereich) Object.assign(angaben, { links: Math.round(bereich.x), oben: Math.round(bereich.y), breite: Math.round(bereich.breite), hoehe: Math.round(bereich.hoehe) });
        else if (u.element) angaben.element = u.element.id;
        const { x, y, breite, hoehe } = bereich || u.element || { ...wo, breite: 0, hoehe: 0 };
        return { ok: true, wert: await helfer.ruf('gezeigtes', angaben, GEZEIGT_MS), ort: { fenster: u.fenster, x, y, breite, hoehe } };
      } catch (err) {
        if (err && err.grund === 'geschuetzt') return { ok: false, grund: 'gesperrt' };
        // It moved while it was read: once more, then not at all
        if (versuch === 0 && err && (err.grund === 'bewegt' || err.grund === 'element-weg')) continue;
        return { ok: false, grund: 'fehler' };
      }
    }
  }

  return { verfolgen, nehmen, vergessen() { naechster = null; still = true; } };
}

module.exports = { createZeiger };
