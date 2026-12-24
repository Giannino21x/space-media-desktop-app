// «Zeigen»: which input means what. The only place that knows keys, times and distances, so the gesture can change here
// without touching the states (zustand.js), the frame or the shell. Pure: no Electron, no clock of its own.
//
// Two ways into the same states:
//   halten  Shift + right Ctrl held: listens at once, points from HALTEN_MS on, letting go chooses
//   klick   the shortcut (or «Zeigen» in the pet's menu): points at once, a click chooses, then typing or speaking
// In both, dragging with the left button marks an area, and Esc or the right button ends it.

const GESTE = {
  kurzbefehl: 'Control+Alt+Z', // Electron accelerator
  haltenMs: 280,               // shorter is a key combination of another program
  ziehenAbPx: 8,
  hoechstensMs: 60_000,        // the mask over the screen never stays longer
  ruhigMs: 60,                 // the frame moves on only when the pointer rests on the next element
};

const rechteck = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), breite: Math.abs(a.x - b.x), hoehe: Math.abs(a.y - b.y) });

/**
 * ereignis({ art, zeit, punkt? }) → actions in order:
 *   aufnahme     start listening (the first words are never lost)
 *   zeigen       { weg }     from here the frame shows
 *   bereich      { bereich } the area while it is dragged, null when it is too small to be one
 *   gewaehlt     { weg, punkt, bereich } this is meant; with «halten» listening ends here too
 *   sprechen     from here it is a take without pointing (nurSprechen)
 *   gesprochen   its end
 *   abbruch      Esc, the shortcut again, the right button: everything goes
 *   verwerfen    it was a key combination of another program: nothing ever showed
 */
function createGeste(g = GESTE) {
  let zustand = 'ruhe'; // ruhe | gedrueckt | halten | sprechen | klick | ende (chosen by the limit, the key is still down)
  let seit = 0;
  let anfang = null;    // the left button went down here
  let bereich = null;
  let nurSprechen = false;

  const zurueck = (neu = 'ruhe') => { zustand = neu; anfang = null; bereich = null; };
  const zeigt = () => zustand === 'halten' || zustand === 'klick';
  function waehlen(punkt, danach) {
    const a = { art: 'gewaehlt', weg: zustand, punkt: punkt || null, bereich };
    zurueck(danach);
    return [a];
  }

  function ereignis({ art, zeit, punkt }) {
    switch (art) {
      case 'runter':
        if (zustand !== 'ruhe') return []; // key repeat
        zustand = 'gedrueckt';
        seit = zeit;
        return [{ art: 'aufnahme' }];
      case 'takt':
        if (zustand === 'gedrueckt' && zeit - seit >= g.haltenMs) {
          zustand = nurSprechen ? 'sprechen' : 'halten';
          return [nurSprechen ? { art: 'sprechen' } : { art: 'zeigen', weg: 'halten' }];
        }
        if (zeigt() && zeit - seit >= g.hoechstensMs) {
          if (zustand === 'halten') return waehlen(punkt, 'ende');
          zurueck();
          return [{ art: 'abbruch' }];
        }
        return [];
      case 'hoch':
        if (zustand === 'halten') return waehlen(punkt);
        if (zustand === 'sprechen') { zurueck(); return [{ art: 'gesprochen' }]; }
        if (zustand === 'gedrueckt') {
          const lang = zeit - seit >= g.haltenMs;
          zurueck();
          // Held long enough, but no clock tick came in between
          if (lang) return nurSprechen ? [{ art: 'sprechen' }, { art: 'gesprochen' }] : [{ art: 'zeigen', weg: 'halten' }, { art: 'gewaehlt', weg: 'halten', punkt: punkt || null, bereich: null }];
          return [{ art: 'verwerfen' }];
        }
        if (zustand === 'ende') zurueck();
        return [];
      case 'kurzbefehl':
        if (zustand === 'ruhe') { zustand = 'klick'; seit = zeit; return [{ art: 'zeigen', weg: 'klick' }]; }
        if (zustand === 'klick') { zurueck(); return [{ art: 'abbruch' }]; }
        return [];
      case 'mausRunter':
        if (zustand === 'gedrueckt') { zurueck('ende'); return [{ art: 'verwerfen' }]; } // Shift+Ctrl+click of another program
        if (zeigt()) { anfang = punkt; bereich = null; return [{ art: 'bereich', bereich: null }]; }
        return [];
      case 'zeiger': {
        if (!zeigt() || !anfang) return [];
        const r = rechteck(anfang, punkt);
        bereich = r.breite >= g.ziehenAbPx && r.hoehe >= g.ziehenAbPx ? r : null;
        return [{ art: 'bereich', bereich }];
      }
      case 'mausHoch':
        if (!zeigt() || !anfang) return [];
        anfang = null;
        return zustand === 'klick' ? waehlen(punkt) : []; // held: the area stays until the key is let go
      case 'rechteTaste':
        if (!zeigt()) return [];
        zurueck(zustand === 'halten' ? 'ende' : 'ruhe');
        return [{ art: 'abbruch' }];
      case 'esc': {
        const war = zustand;
        zurueck(war === 'ruhe' || war === 'klick' ? 'ruhe' : 'ende');
        return war === 'ruhe' || war === 'ende' ? [] : [{ art: 'abbruch' }];
      }
      case 'andere': // any other key or the wheel, never a modifier alone
        if (zustand === 'gedrueckt' || zustand === 'halten' || zustand === 'sprechen') {
          const frueh = zustand === 'gedrueckt';
          zurueck('ende');
          return [{ art: frueh ? 'verwerfen' : 'abbruch' }];
        }
        return [];
      default:
        return [];
    }
  }

  return {
    ereignis,
    /** Something is chosen already (the field is open): the key only speaks. */
    set nurSprechen(an) { nurSprechen = an === true; },
    get nurSprechen() { return nurSprechen; },
    get zeigt() { return zeigt(); },
    get ruht() { return zustand === 'ruhe'; },
    zuruecksetzen() { zurueck(); },
  };
}

/** The element the frame stands on: the next one only after `ruhigMs` on it, or it flickers across lists. */
function createRahmenwahl(ruhigMs = GESTE.ruhigMs) {
  let steht = null;
  let kommt = null;
  let seit = 0;
  /** (element | null, zeit) → the element to frame. Compared by id; null = nothing under the pointer. */
  return (element, zeit) => {
    const id = element ? element.id : null;
    if (steht && id === steht.id) { steht = element; kommt = null; return steht; }
    if (!steht && element) { steht = element; kommt = null; return steht; } // the first frame at once
    if (!steht) return null;
    if (!kommt || kommt.id !== id) { kommt = { id }; seit = zeit; }
    if (zeit - seit >= ruhigMs) { steht = element; kommt = null; }
    return steht;
  };
}

module.exports = { GESTE, createGeste, createRahmenwahl };
