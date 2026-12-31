// Does the app record right now (Steno, a conversation, a voice note, dictation)? Its pages say so (bridge v12, web repo
// lib/insel/desktop.ts desktopInselAufnahme), the island then reads nothing aloud by itself: the voice would stand in the
// recording. Each window of the app speaks for itself. No word from the main window (an older page, the sign-in page, a
// reload, a crash) is not a «no»: then the island does not read by itself either. Only yes or no, never what is recorded.

/**
 * @param {object} o
 * @param {() => number|null} o.haupt   webContents id of the app window
 * @param {() => void} o.beginnt        a recording has just begun
 */
function createAufnahme({ haupt, beginnt }) {
  const seiten = new Map(); // webContents id → true | false
  const bekannt = new Set();
  return {
    /** A page's report: true, false, or anything else for «I no longer know» */
    melden(wc, wert) {
      const { id } = wc;
      if (!bekannt.has(id)) {
        bekannt.add(id);
        for (const e of ['did-navigate', 'render-process-gone']) wc.on(e, () => seiten.delete(id));
        wc.once('destroyed', () => { seiten.delete(id); bekannt.delete(id); });
      }
      const vorher = seiten.get(id) === true;
      if (typeof wert === 'boolean') seiten.set(id, wert); else seiten.delete(id);
      if (wert === true && !vorher) beginnt();
    },
    /** Only this lets the island read by itself: the app window says no, and no other window says yes */
    get keine() { return seiten.get(haupt()) === false && ![...seiten.values()].includes(true); },
  };
}

/** Without a new answer for this long (three rounds of the island) the last one says nothing any more: asleep, a request that hangs */
const MEETING_GILT_MS = 60_000;

/**
 * Steno in an online meeting: no microphone of the app is open, but what the speakers play can reach the call. The island
 * knows it from the list it fetches itself, also while the app window is closed or minimised (insel.js lageHolen).
 * @param {object} o
 * @param {() => void} o.beginnt        a meeting is there that was not there before
 * @param {() => number} [o.jetzt]
 */
function createMeeting({ beginnt, jetzt = Date.now }) {
  let stand = null; // true | false | null = the list could not be read
  let zeit = 0;
  let zuletzt = false; // the last real answer: an error in between does not begin the meeting again
  return {
    melden(wert) {
      stand = wert; zeit = jetzt();
      if (wert === null) return;
      const neu = wert && !zuletzt;
      zuletzt = wert;
      if (neu) beginnt();
    },
    /** Only this lets the island read by itself: a fresh answer that says no */
    get keins() { return stand === false && jetzt() - zeit < MEETING_GILT_MS; },
  };
}

module.exports = { createAufnahme, createMeeting, MEETING_GILT_MS };
