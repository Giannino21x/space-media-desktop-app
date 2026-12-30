// Whose key was that? While «Computer steuern» works, the shell listens (never swallows, never stores) through the same
// global hook as the island: Esc stops, any click or key of the person makes the bot step back. The bot's own mouse and
// keys arrive in the same hook and must not count.

const ESC = 0x0001;
const STRG_RECHTS = 0x0e1d; // the dictation key: speaking to the bot is not taking over
const UMSCHALT = [0x002a, 0x0036]; // held with it, the words go to the bot; alone it types nothing
const NACHLAUF_MS = 120;    // the hook reports a little after the input happened

/**
 * @param {{ art: 'taste'|'maus'|'rad', code?: number }} e
 * @param {{ befehl: string, tasten?: number[] } | null} eigene  the input of our own that runs now or just ended
 * @returns {'stopp'|'eingriff'|null}
 */
function deuten(e, eigene) {
  const befehl = eigene ? eigene.befehl : null;
  if (e.art === 'maus') return befehl === 'klicken' ? null : 'eingriff';
  if (e.art === 'rad') return befehl === 'scrollen' ? null : 'eingriff';
  // Text of our own comes as Unicode packets, which carry no key
  if (!e.code || e.code === STRG_RECHTS || UMSCHALT.includes(e.code)) return null;
  if (e.code === ESC) return befehl === 'taste' && (eigene.tasten || []).includes(27) ? null : 'stopp';
  // Windows itself may send a key to bring a button's window forward
  return befehl === 'taste' || befehl === 'druecken' ? null : 'eingriff';
}

/** Remembers the input of our own a moment longer than it takes. */
function createEigene(jetzt = Date.now) {
  let laeuft = null;
  let zuletzt = null;
  return {
    setzen(eingabe) {
      if (eingabe) { laeuft = eingabe; return; }
      if (laeuft) zuletzt = { eingabe: laeuft, bis: jetzt() + NACHLAUF_MS };
      laeuft = null;
    },
    get jetzt() { return laeuft || (zuletzt && jetzt() < zuletzt.bis ? zuletzt.eingabe : null); },
  };
}

module.exports = { ESC, NACHLAUF_MS, STRG_RECHTS, createEigene, deuten };
