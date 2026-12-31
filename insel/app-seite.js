// The app window's page as the one that runs the island's turns (web repo lib/insel/desktop.ts, `spaceInselApp.zuege`). It
// comes from the network: only the main window's own page of the app is heard, never another window or another origin, and
// what it can (files, bridge v13) holds only as long as it says that it takes turns.
const { vomHauptrahmen } = require('../fenster');
const { createTuer } = require('../tuer');

const FRISCH_MS = 8_000;
const BEREIT_MS = 2 * 60_000; // a file for the chat waits so long for the page

/**
 * @param {object} o
 * @param {object} o.ipcMain
 * @param {() => object|null} o.fenster                   the app window
 * @param {(event: object) => string|null} o.herkunft     the app's origin the call comes from, else null
 * @param {string} o.adresse                              the address the island asks (insel.js appUrl). Its account and firm are the
 *   only ones known here: a page of another address, the app's old one too, may belong to somebody else and is not heard
 * @param {() => object|null} o.insel                     the island's host
 * @param {boolean} [o.mitDateien]                        files go along with a question at all
 */
function createAppSeite({ ipcMain, fenster, herkunft, adresse, insel, mitDateien = false, jetzt = Date.now, warten = setTimeout, ohne = clearTimeout }) {
  let nimmt = false;
  let nahm = false;      // it took them once: after a reload it will again
  let kannDateien = false;
  let sagtWem = false;   // it says whose it is, also after it said that it takes no more turns
  let wort = false;      // and that word still stands
  let geladen = -Infinity;

  const lebt = () => { const f = fenster(); return !!f && !f.isDestroyed(); };
  const unsere = new URL(adresse).origin;
  const vonIhr = (event) => !!insel() && lebt() && event.sender === fenster().webContents && vomHauptrahmen(event) && herkunft(event) === unsere;
  const tuer = createTuer(ipcMain, vonIhr);
  const anSie = (kanal, daten) => { if (nimmt && lebt()) fenster().webContents.send(kanal, daten); };
  const wem = (wert) => (typeof wert === 'string' && wert ? wert.slice(0, 200) : null);

  tuer.on('insel:zuege', (_event, an, kann) => {
    nimmt = an === true;
    nahm = nahm || nimmt;
    kannDateien = nimmt && mitDateien && !!kann && kann.dateien === true;
    wort = nimmt;
    // Without turns the owner stays, for the one that still runs; the next word about it is heard all the same
    if (nimmt) { sagtWem = kannDateien; insel().besitzer(kannDateien ? wem(kann.besitzer) : null); }
    insel().seiteDa();
    wecken();
  });
  tuer.on('insel:besitzer', (_event, wert) => { if (sagtWem) { wort = true; insel().besitzer(wem(wert)); insel().seiteDa(); wecken(); } });
  tuer.on('insel:zug-meldung', (_event, m) => insel().zugVonSeite(m));
  // Also for a page that just said it takes no more turns: the one it runs goes on. Which file it gets is decided by the
  // turn's number, the place in its list and the owner (insel.js zugDatei, dateien.js holen), not here
  tuer.handle('insel:zug-datei', (_event, zug, i) => insel().zugDatei(zug, i));

  // «Im Chat fragen»: one file waits for the chat page, in memory. Out once, to the app window's page, and only while the same
  // person and company are there as when she dropped it; after two minutes it is gone, fetched or not
  let bereit = null; // { datei, wer, uhr }
  // A page that has just loaded asks for it before it has said whose it is: it waits for that word, eight seconds at most
  const wartende = new Set();
  function wecken() { for (const f of [...wartende]) f(); }
  /** → one was waiting */
  function bereitWeg() { const war = bereit !== null; if (war) ohne(bereit.uhr); bereit = null; wecken(); return war; }
  /** null: a page that is about to say whose it is, or has taken that word back */
  const darfSie = () => { const darf = insel().darfChatDatei(); return darf && mitDateien && !wort ? null : darf; };
  function herausgeben() {
    if (!bereit) return null;
    const darf = darfSie();
    const { datei, wer } = bereit;
    bereitWeg();
    if (darf && wer === insel().wer()) return { name: datei.name, type: datei.type, daten: datei.daten };
    insel().chatDateiFort();
    return null;
  }
  let seitenNr = 0;
  tuer.handle('insel:datei-nehmen', () => {
    if (!bereit || darfSie() !== null) return herausgeben();
    const seine = seitenNr;
    return new Promise((ja) => {
      const uhr = warten(() => schluss(), FRISCH_MS);
      const f = () => { if (!bereit || seine !== seitenNr || darfSie() !== null) schluss(); };
      function schluss() { wartende.delete(f); ohne(uhr); ja(seine === seitenNr ? herausgeben() : null); }
      wartende.add(f);
    });
  });

  function weg(wie) {
    nimmt = false;
    kannDateien = false;
    sagtWem = false;
    wort = false;
    seitenNr++;
    if (insel()) insel().seiteWeg(wie);
    wecken();
  }

  return {
    mitDateien,
    bereitlegen(datei) {
      bereitWeg();
      const wer = insel().wer();
      if (wer === null) insel().chatDateiFort(); // nobody signed in
      else bereit = { datei, wer, uhr: warten(() => { bereitWeg(); }, BEREIT_MS) };
    },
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
