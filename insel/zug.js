// A turn on the island: one state (zustand.js through buehne.js) for everything that happens between the person and the
// bot, drawn by the island and the pet. «Computer steuern» shows itself through `anzeige`; there is no second bar.
// While a turn is on, the island's page is in the view 'zug', whatever it showed before; it goes back by itself.
//
// Text, question and answer go to the island's page only. The pet gets the face, the log the name of the state.
const { screen } = require('electron');
const { createBuehne } = require('./buehne');
const { inselAusweichen } = require('./regeln');
const { gesichtFuer, haeltGezeigtes, zugLaeuft } = require('./zustand');

const AUFTRITT_MS = 4_000;   // a new window has to load first
const GLEITEN_MS = 180;
const TAKT_MS = 16;
// Esc while the bot steers belongs to its own hook (steuern/eingabe.js): it knows the bot's own Esc
const ESC_HIER = new Set(['zeigt', 'tippt', 'denkt', 'antwortet']);

/**
 * @param {object} o
 * @param {() => object|null} o.fenster        the island's window
 * @param {() => string} o.ansicht             what its page shows ('zug' = the turn is on the screen)
 * @param {() => Array} o.flaechen             what is drawn, window px
 * @param {() => object} o.rahmen              where the window belongs
 * @param {() => boolean} o.ueber              the pointer is on the island
 * @param {() => void} o.anlegen               make the window (the island may be switched off)
 * @param {(kanal: string, daten: object) => void} o.senden
 * @param {(zug: { an: boolean, gesicht: string }) => void} o.pet
 * @param {() => object|null} o.steuern        the steering host
 * @param {() => void} [o.tippen]          her keyboard goes to the island: its field has just opened
 * @param {(wirkung: object) => void} [o.wirkung]  the effects outside the steering; a stop goes to both
 * @param {(faden: string, nachricht?: string) => void} [o.imChat]  show the conversation in the app window, at that message
 * @param {() => void} [o.kiWahl]                  show the choice of the AI in the app window
 * @param {() => void} [o.ruht]                    no turn and no answer on the island any more
 * @param {() => string|null} [o.bot]       the name of the bot the island's turn went to
 * @param {(stand: object) => boolean} [o.lesbar]  this answer can be read aloud
 * @param {(stand: object) => void} [o.gezeigt]    this is on the island now
 */
function createZug({ fenster, ansicht, flaechen, rahmen, ueber, anlegen, senden, pet, steuern, tippen = () => {}, wirkung = () => {}, imChat = () => {}, kiWahl = () => {}, ruht = () => {}, bot = () => null, lesbar = () => false, gezeigt = () => {}, log = () => {} }) {
  let gleitet = 0;   // the newest glide wins
  let drin = null;
  let vorher = 'ruhe';

  const lebt = () => { const f = fenster(); return !!f && !f.isDestroyed(); };
  const warten = (ms) => new Promise((r) => setTimeout(r, ms));

  const ansichtVon = ({ daneben, ...s }) => ({ ...s, gesicht: gesichtFuer(s), bot: s.gesendet || s.zustand === 'antwortet' ? bot() : null, lesbar: s.zustand === 'antwortet' && !s.laeuft && !s.fehler && lesbar(s) });
  const buehne = createBuehne({
    zeichnen: (s) => {
      log(`zug: ${s.zustand}${s.fehler ? ' (nicht geklappt)' : ''}`);
      senden('insel:zug', ansichtVon(s));
      // Not first when the page asks for it: until then her keys would go to the window she pointed at
      if (s.zustand === 'tippt' && vorher !== 'tippt') tippen();
      vorher = s.zustand;
      gezeigt(s);
      pet({ an: s.zustand !== 'ruhe', gesicht: gesichtFuer(s) });
      if (s.zustand === 'ruhe' || s.zustand === 'meldung') ruht();
    },
    wirkung: (w) => {
      const host = steuern();
      if (w.art === 'stoppen') { if (host) host.stopp({ ersetzt: w.ersetzt === true }); wirkung(w); }
      else if (['weiter', 'halten', 'loslassen'].includes(w.art)) { if (host) host[w.art](); }
      else wirkung(w);
    },
  });

  const an = () => buehne.stand.zustand !== 'ruhe';
  const sichtbar = () => lebt() && fenster().isVisible() && ansicht() === 'zug';

  async function gleiten(nach) {
    const nr = ++gleitet;
    const von = fenster().getBounds();
    const start = Date.now();
    for (let p = 0; p < 1;) {
      p = Math.min(1, (Date.now() - start) / GLEITEN_MS);
      if (!lebt() || nr !== gleitet) return;
      // with the size: setPosition lets the window grow by rounding at 125 % (pet.js, fensterSetzen)
      fenster().setBounds({ x: Math.round(von.x + (nach - von.x) * (1 - (1 - p) ** 3)), y: von.y, width: von.width, height: von.height });
      if (p < 1) await warten(TAKT_MS);
    }
  }

  return {
    stand: () => buehne.stand,
    /** What the island's page draws now (it asks when it has loaded) */
    jetzt: () => ansichtVon(buehne.gezeigt),
    /** For «Computer steuern» */
    anzeige: {
      melden: (e) => buehne.ereignis(e),
      sichtbar,
      ueber,
      /** Nothing of hers or of a turn is on the island: a question from outside a turn may come */
      frei: () => !zugLaeuft(buehne.stand) && !haeltGezeigtes(buehne.stand),
      /** The island shows the turn, or after a while it does not (then nothing runs: `sichtbar`) */
      async auftreten() {
        if (!lebt()) anlegen();
        for (const ende = Date.now() + AUFTRITT_MS; !sichtbar() && Date.now() < ende && an();) await warten(TAKT_MS);
      },
      /** The bot's mouse is about to go to `punkt` (DIP): the island must not lie there and take the click */
      async ausweichen(punkt) {
        if (!lebt() || !flaechen().length) return;
        const b = fenster().getBounds();
        const x = inselAusweichen({ fenster: b, flaeche: flaechen()[0], punkt, schirm: screen.getDisplayMatching(b).bounds });
        if (x !== null) await gleiten(x);
      },
    },
    /** A button of the island's page */
    taste(was, angaben = {}) {
      const host = steuern();
      if (was === 'ja' || was === 'nein') { if (host) host.antwort(angaben.id, was === 'ja'); }
      else if (was === 'stopp' || was === 'weiter' || was === 'zu') buehne.ereignis({ art: was });
      else if (was === 'chat') { const { faden, nachricht } = buehne.stand; if (faden) { imChat(faden, nachricht); buehne.ereignis({ art: 'zu' }); } }
      else if (was === 'ki') { if (buehne.stand.ki) { kiWahl(); buehne.ereignis({ art: 'zu' }); } }
      else if (was === 'eingabe') buehne.ereignis({ art: 'eingabe', text: String(angaben.text || '').slice(0, 2000), dateien: angaben.dateien });
    },
    esc() {
      if (!ESC_HIER.has(buehne.stand.zustand)) return false;
      buehne.ereignis({ art: 'abbruch' });
      return true;
    },
    zeigerDrin(neu) { if (neu !== drin) { drin = neu; buehne.ereignis({ art: 'drin', an: neu }); } },
    aussenKlick() { buehne.ereignis({ art: 'zu' }); },
    /** The turn is off the screen: the island goes back to its place */
    heim() { if (lebt() && fenster().getBounds().x !== rahmen().x) void gleiten(rahmen().x); },
    /** To another display, at once: a window does not glide across the edge (twice: the scale may change on the way) */
    umziehen(r) { gleitet++; if (lebt()) { fenster().setBounds(r); fenster().setBounds(r); } },
    /** The island's window is gone while a turn was on: nothing goes on unseen */
    fensterWeg() { gleitet++; if (an()) buehne.ereignis({ art: 'stopp' }); },
    aus() { gleitet++; buehne.aus(); },
  };
}

module.exports = { createZug };
