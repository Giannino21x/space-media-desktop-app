// The app window's page as the one that runs the island's turns (web repo lib/insel/desktop.ts, `spaceInselApp.zuege`). It
// comes from the network: only the main window's own page of the app is heard, never another window or another origin, and
// what it can (files, bridge v13) holds only as long as it says that it takes turns.
const FRISCH_MS = 8_000;

/**
 * @param {object} o
 * @param {object} o.ipcMain
 * @param {() => object|null} o.fenster                   the app window
 * @param {(event: object) => string|null} o.herkunft     the app's origin the call comes from, else null
 * @param {() => object|null} o.insel                     the island's host
 * @param {boolean} [o.mitDateien]                        files go along with a question at all
 */
function createAppSeite({ ipcMain, fenster, herkunft, insel, mitDateien = false, jetzt = Date.now }) {
  let nimmt = false;
  let nahm = false;      // it took them once: after a reload it will again
  let kannDateien = false;
  let geladen = -Infinity;

  const lebt = () => { const f = fenster(); return !!f && !f.isDestroyed(); };
  const vonIhr = (event) => !!insel() && lebt() && event.sender === fenster().webContents && !!herkunft(event);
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
  ipcMain.handle('insel:zug-datei', (event, zug, i) => (vonIhr(event) ? insel().zugDatei(zug, i) : null));

  function weg(wie) {
    nimmt = false;
    kannDateien = false;
    if (insel()) insel().seiteWeg(wie);
  }

  return {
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
