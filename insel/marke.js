// Where the dictated words will land (the caret, else the edge of the field, else the middle of the window), for the
// pet's throw. Asked from the Windows helper (steuern/helfer, «schreibmarke»): places only, nothing of what stands there.
//
// A helper of its own, not the one that steers: a program that does not answer blocks it, and then it just goes. It starts
// with the take, so the answer is there in a moment when the words come; a minute later it ends. Nothing here ever holds
// the paste: without an answer in time counts what was known when she began, and without that there is no throw at all.

const FRIST_MS = 250; // the helper itself answers within 150 ms (MaxMarkeMs), this only catches a helper that is gone
const ERST_FRIST_MS = 3_000; // the process starts first
const RUHE_MS = 60_000;
// All the helper may say besides numbers. Anything else is dropped, so no text, title or program name gets past here
const ARTEN = ['marke', 'feld', 'fenster'];
const QUELLEN = ['system', 'gemeldet', 'text'];

/** @param {{ helferBauen?: () => { ruf: Function, beenden: () => void }, log?: (s: string) => void }} o */
function createMarke({ helferBauen, log = () => {} }) {
  let helfer = null;
  let anfang = null; // the answer from the start of the take
  let uhr = null;
  let runde = 0;

  function beenden() {
    clearTimeout(uhr);
    uhr = null;
    anfang = null;
    runde++;
    if (helfer) helfer.beenden();
    helfer = null;
  }

  async function fragen(ms) {
    if (!helfer) {
      if (!helferBauen) return null;
      helfer = helferBauen();
    }
    try {
      const o = await helfer.ruf('schreibmarke', {}, ms);
      return o && [o.x, o.y].every(Number.isFinite) && ARTEN.includes(o.art) ? { x: o.x, y: o.y, hoehe: Number(o.hoehe) || 0, art: o.art, quelle: QUELLEN.includes(o.quelle) ? o.quelle : '' } : null;
    } catch (err) {
      log(`wurf: kein Ort (${err && err.grund ? err.grund : 'fehler'})`);
      return undefined;
    }
  }

  return {
    /** A take begins */
    bereit() {
      const r = ++runde;
      anfang = null;
      clearTimeout(uhr);
      uhr = setTimeout(beenden, RUHE_MS);
      if (uhr.unref) uhr.unref();
      fragen(ERST_FRIST_MS).then((o) => { if (r === runde) anfang = o || null; });
    },
    /**
     * The words are there → the place in screen pixels, or null. Only the window is known (its program did not answer in
     * time): asked once more, and `genauer` hears of a better place while the throw is already in the air.
     */
    async wo(genauer) {
      const o = await fragen(FRIST_MS);
      const ort = o === undefined ? anfang : o;
      // Kind and source only: never where, never in which window
      log(ort ? `wurf: ${ort.art}${ort.quelle ? ` (${ort.quelle})` : ''}` : 'wurf: ohne Ziel');
      if (genauer && ort && ort.art === 'fenster') {
        void fragen(FRIST_MS).then((n) => {
          if (!n || n.art === 'fenster') return;
          log(`wurf: genauer ${n.art}${n.quelle ? ` (${n.quelle})` : ''}`);
          genauer(n);
        });
      }
      return ort;
    },
    beenden,
  };
}

module.exports = { createMarke, FRIST_MS, ARTEN, QUELLEN };
