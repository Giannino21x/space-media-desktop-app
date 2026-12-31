// The app window's page as the one that runs the island's turns (web repo lib/insel/desktop.ts, `spaceInselApp.zuege`). It
// comes from the network: only the main window's own page of the app is heard, never another window or another origin, and
// what it can (files, bridge v13) holds only as long as it says that it takes turns.
const { vomHauptrahmen } = require('../fenster');

const FRISCH_MS = 8_000;
const BEREIT_MS = 2 * 60_000; // a file for the chat waits so long for the page

/**
 * @param {object} o
 * @param {object} o.ipcMain
 * @param {() => object|null} o.fenster                   the app window
 * @param {(event: object) => string|null} o.herkunft     the app's origin the call comes from, else null
 * @param {() => object|null} o.insel                     the island's host
 * @param {boolean} [o.mitDateien]                        files go along with a question at all
 */
function createAppSeite({ ipcMain, fenster, herkunft, insel, mitDateien = false, jetzt = Date.now, warten = setTimeout, ohne = clearTimeout }) {
  let nimmt = false;
  let nahm = false;      // it took them once: after a reload it will again
  let kannDateien = false;
  let geladen = -Infinity;

  const lebt = () => { const f = fenster(); return !!f && !f.isDestroyed(); };
  const vonIhr = (event) => !!insel() && lebt() && event.sender === fenster().webContents && vomHauptrahmen(event) && !!herkunft(event);
  const anSie = (kanal, daten) => { if (nimmt && lebt()) fenster().webContents.send(kanal, daten); };
  const wem = (wert) => (typeof wert === 'string' && wert ? wert.slice(0, 200) : null);

  ipcMain.on('insel:zuege', (event, an, kann) => {
    if (!vonIhr(event)) return;
    nimmt = an === true;
    nahm = nahm || nimmt;
    kannDateien = nimmt && mitDateien && !!kann && kann.dateien === true;
    if (nimmt) insel().besitzer(kannDateien ? wem(kann.besitzer) : null);
    insel().seiteDa();
  });
  ipcMain.on('insel:besitzer', (event, wert) => { if (vonIhr(event) && kannDateien) { insel().besitzer(wem(wert)); insel().seiteDa(); } });
  ipcMain.on('insel:zug-meldung', (event, m) => { if (vonIhr(event)) insel().zugVonSeite(m); });
  // Also for a page that just said it takes no more turns: the one it runs goes on. Which file it gets is decided by the
  // turn's number, the place in its list and the owner (insel.js zugDatei, dateien.js holen), not here
  ipcMain.handle('insel:zug-datei', (event, zug, i) => (vonIhr(event) ? insel().zugDatei(zug, i) : null));

  // «Im Chat fragen»: one file waits for the chat page, in memory. Out once, to the app window's page, and only while the same
  // person and company are there as when she dropped it; after two minutes it is gone, fetched or not
  let bereit = null; // { datei, wer, uhr }
  /** → one was waiting */
  function bereitWeg() { const war = bereit !== null; if (war) ohne(bereit.uhr); bereit = null; return war; }
  ipcMain.handle('insel:datei-nehmen', (event) => {
    if (!vonIhr(event) || !bereit) return null;
    const { datei, wer } = bereit;
    bereitWeg();
    // null: page and cookies do not name the same owner
    if (wer !== null && wer === insel().wer()) return { name: datei.name, type: datei.type, daten: datei.daten };
    insel().chatDateiFort();
    return null;
  });

  function weg(wie) {
    nimmt = false;
    kannDateien = false;
    if (insel()) insel().seiteWeg(wie);
  }

  return {
    mitDateien,
    bereitlegen(datei) { bereitWeg(); bereit = { datei, wer: insel().wer(), uhr: warten(() => { bereit = null; }, BEREIT_MS) }; },
    /** Signed out, another account or company */
    bereitWeg,
    da: () => nimmt,
    dateien: () => kannDateien,
    /** The page does not take turns, but is about to: it loads, has just loaded, or did before it reloaded */
    kommt() {
      if (!lebt() || fenster().webContents.isCrashed()) return false;
      return nahm || fenster().webContents.isLoadingMainFrame() || jetzt() - geladen < FRISCH_MS;
    },
    zug: (auftrag) => anSie('insel:zug-auftrag', auftrag),
    stopp: (nummer) => anSie('insel:zug-stopp', nummer),
    /** Files nobody asks about any more: it removes what it uploaded */
    dateienWeg: (kennungen) => anSie('insel:dateien-weg', kennungen),
    navigiert() { geladen = jetzt(); weg({ navigiert: true }); },
    abgestuerzt() { weg({ navigiert: false }); },
  };
}

module.exports = { createAppSeite };
