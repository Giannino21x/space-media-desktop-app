// Carries the state of zustand.js through time: takes the events, draws at the right moment (a state stays readable,
// `wannZeigen`), lets a message or a finished answer end, and hands the effects on. One per app; island and pet draw
// what `zeichnen` gets and decide nothing. No Electron here.
const { RUHE, schritt, wannZeigen } = require('./zustand');

/**
 * @param {object} o
 * @param {(stand: object) => void} o.zeichnen
 * @param {(wirkung: object) => void} o.wirkung   the effects of zustand.js
 */
function createBuehne({ zeichnen, wirkung, jetzt = Date.now, warten = setTimeout, weg = clearTimeout }) {
  let stand = RUHE;
  let gezeigt = RUHE;
  let seit = 0;
  let malUhr = null;
  let endUhr = null;

  function malen() {
    malUhr = null;
    if (gezeigt === stand) return;
    if (gezeigt.zustand !== stand.zustand) seit = jetzt();
    gezeigt = stand;
    zeichnen(gezeigt);
  }

  /** A timer may fire a millisecond before the clock says so (measured: 3 of 6000): then `takt` changes nothing, and
   *  without another one the message would stand there for good. */
  function endeStellen() {
    if (stand.bis) endUhr = warten(() => { const war = stand; ereignis({ art: 'takt' }); if (stand === war) endeStellen(); }, Math.max(1, stand.bis - jetzt()));
  }

  function ereignis(e) {
    const r = schritt(stand, { zeit: jetzt(), ...e });
    if (r.stand !== stand) {
      stand = r.stand;
      weg(malUhr);
      weg(endUhr);
      endeStellen();
      const ms = wannZeigen(gezeigt, stand, seit, jetzt());
      if (ms) malUhr = warten(malen, ms); else malen();
    }
    for (const w of r.wirkungen) wirkung(w);
  }

  return {
    ereignis,
    get stand() { return stand; },
    /** What island and pet draw right now; may be a moment behind `stand` */
    get gezeigt() { return gezeigt; },
    aus() { weg(malUhr); weg(endUhr); stand = gezeigt = RUHE; },
  };
}

module.exports = { createBuehne };
