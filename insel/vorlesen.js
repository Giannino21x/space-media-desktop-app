// Reading an answer aloud at the island: sentence by sentence over the app's own speech route (POST /api/voice/tts), which
// decides by the person's AI option and counts the characters. It begins while the bot still writes; only the sentence that
// plays and the next one are loaded. Raw PCM goes to the island's page as it comes (ui/ton.js), so the first sound follows
// the first bytes. Nothing is kept, no word goes into a log. No Electron here.
const { MAX_ZEICHEN, REST, absaetze, naechste } = require('./sprechtext');

const GEHT_NICHT = 'Vorlesen geht gerade nicht.';
const VORAUS = 2;
const HAENGT_MS = 8000; // the page does not say that a sentence was heard

/**
 * @param {object} o
 * @param {(text: string, stimme: string, signal: AbortSignal) => Promise<{ rate: number, stuecke: AsyncIterable<Uint8Array> }>} o.holen
 *   rejects with an Error; `err.satz` is a sentence for the person
 * @param {(m: object) => void} o.senden  to the page: { nr, satz, rate, daten } | { nr, satz, ende } | { still }
 * @param {(an: boolean, satz?: string) => void} o.liest  it reads now / not any more, and why it could not
 */
function createVorlesen({ holen, senden, liest, log = () => {} }) {
  let l = null;       // what is being read
  let nr = 0;
  let stumm = null;   // the turn she silenced: nothing more of it by itself

  function neu(zug, stimme) {
    l = { nr: ++nr, zug, stimme, gesagt: '', vorher: [], wartet: [], geladen: 0, gehoert: 0, laedt: false, fertig: false, zeichen: 0, an: false, ctrl: new AbortController(), uhr: null };
  }

  function weg() {
    if (!l) return null;
    const war = l;
    l = null;
    clearTimeout(war.uhr);
    war.ctrl.abort();
    return war;
  }

  /** Silent at once. → it was reading */
  function still() {
    const war = weg();
    if (!war) return false;
    stumm = war.zug;
    if (!war.an) return false;
    senden({ still: true });
    liest(false);
    return true;
  }

  function fehler(err) {
    const war = weg();
    log(`vorlesen: ${(err && (err.status || err.name)) || 'Fehler'}`);
    if (war) stumm = war.zug;
    senden({ still: true });
    liest(false, (err && err.satz) || GEHT_NICHT);
  }

  /** The text so far: what is new in it goes into the queue */
  function text(md, fertig, pause) {
    const { absaetze: a, offen } = absaetze(md, fertig);
    const ganz = a.join('\n');
    if (!ganz.startsWith(l.gesagt)) {
      if (!fertig && l.gesagt.startsWith(ganz)) return; // an older, shorter state of the same answer
      // The answer was replaced (what the bot said before a step is taken out, or comes back): what has not begun is
      // dropped, and nothing is said twice
      l.wartet = [];
      if (l.gesagt) l.vorher.push(l.gesagt);
      l.gesagt = l.vorher.filter((v) => ganz.startsWith(v)).sort((x, y) => y.length - x.length)[0] || '';
    }
    const zeilen = ganz.slice(l.gesagt.length).split('\n');
    for (let i = 0; i < zeilen.length && l.zeichen < MAX_ZEICHEN; i++) {
      const letzte = i === zeilen.length - 1;
      const { teile, bis } = naechste(zeilen[i], { offen: letzte && offen, anfang: l.zeichen === 0, pause });
      for (const t of teile) {
        if (l.zeichen && l.zeichen + t.length > MAX_ZEICHEN) { l.wartet.push(REST); l.zeichen = MAX_ZEICHEN; break; }
        l.wartet.push(t);
        l.zeichen += t.length;
      }
      l.gesagt += zeilen[i].slice(0, bis).trimEnd(); // a space more or less when the paragraph closes is no other text
      if (letzte) break;
      l.gesagt += '\n';
    }
    l.fertig = fertig;
    weiter();
  }

  function weiter() {
    if (!l || l.laedt) return;
    if (!l.wartet.length) {
      if (l.fertig && l.gehoert === l.geladen) { const war = weg(); if (war.an) liest(false); }
      return;
    }
    if (l.geladen - l.gehoert >= VORAUS) return;
    void laden(l, l.wartet.shift());
  }

  async function laden(war, satz) {
    const nummer = ++war.geladen;
    war.laedt = true;
    if (!war.an) { war.an = true; liest(true); }
    try {
      const { rate, stuecke } = await holen(satz, war.stimme, war.ctrl.signal);
      let bytes = 0;
      for await (const daten of stuecke) {
        if (l !== war) return;
        if (!daten.length) continue;
        bytes += daten.length;
        senden({ nr: war.nr, satz: nummer, rate, daten });
      }
      if (l !== war) return;
      if (!bytes) throw new Error('kein Ton');
      senden({ nr: war.nr, satz: nummer, ende: true });
      war.ms = (war.ms || 0) + bytes / rate / 2 * 1000;
      wache(war);
    } catch (err) {
      if (l === war) fehler(err);
      return;
    }
    war.laedt = false;
    weiter();
  }

  /** The page is gone or has no sound: nobody waits for it */
  function wache(war) {
    clearTimeout(war.uhr);
    if (war.gehoert < war.geladen) war.uhr = setTimeout(() => { if (l === war) fehler({ name: 'hängt' }); }, war.ms + HAENGT_MS);
  }

  return {
    /** It is reading, or about to */
    get laeuft() { return !!l && l.an; },
    /** The answer of turn `zug` as far as it is written. `pause`: the bot starts to do something */
    strom(zug, md, stimme, { fertig = false, pause = false } = {}) {
      if (zug === stumm) return;
      if (l && l.zug !== zug) still();
      if (!l) neu(zug, stimme);
      text(md, fertig, pause);
    },
    /** The button: the finished answer from the start */
    ganz(zug, md, stimme) {
      still();
      neu(zug, stimme);
      text(md, true, false);
    },
    /** The page: this sentence was heard to its end */
    gehoert(m) {
      if (!l || !m || m.nr !== l.nr || m.satz !== l.gehoert + 1 || m.satz > l.geladen) return;
      l.gehoert = m.satz;
      wache(l);
      weiter();
    },
    still,
    /** What the island shows now: does the voice still belong to it? */
    zeigt(s) {
      if (l && (s.zug !== l.zug || s.fehler || !['denkt', 'handelt', 'fragt', 'pause', 'antwortet'].includes(s.zustand))) still();
    },
  };
}

module.exports = { GEHT_NICHT, createVorlesen };
