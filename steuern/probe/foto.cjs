// A picture of a probe's window. Now and then Electron gets none («UnknownVizError», seen twice up to 31.12.2026, at 100 and
// at 125 %, cause unknown), and a run that measured nothing wrong ended red. One new try for the whole run, only for this
// error, and it says so in the log (vor-dem-bau.cjs shows the line too). A second one ends the run as before.
const WIEDERHOLT = 'NEUVERSUCH';

function createFoto({ melden = console.log } = {}) {
  let uebrig = 1;
  /** @param {{ capturePage: () => Promise<{ toPNG: () => Buffer }> }} seite */
  return async function aufnehmen(seite, was) {
    try { return (await seite.capturePage()).toPNG(); } catch (err) {
      if (!/UnknownVizError/.test(String(err)) || uebrig < 1) throw err;
      uebrig--;
      melden(`${WIEDERHOLT} Bild «${was}»: UnknownVizError, einmal neu aufgenommen`);
      return (await seite.capturePage()).toPNG();
    }
  };
}

module.exports = { WIEDERHOLT, createFoto };
