// The files that lie at the island for a question (plan docs/plans/2026-12-31-insel-datei.md). Only the main process has their
// content, in memory; the island's window keeps name and size, the app's page fetches one after the other for the turn they
// belong to. A file is waiting (at the field), given (to exactly one turn) or gone. Pure: no Electron, no disk.
//
// A log line says how many and how it went, never a name.
const crypto = require('node:crypto');
const { HOECHSTENS, MAX_BYTES } = require('./ui/anhang');

const LEBT_MS = 10 * 60_000;  // after she dropped it; coming back from a turn starts no second time
const STILL_MS = 2 * 60_000;  // a turn whose page gives no sign of life
const GANZ_MS = 10 * 60_000;  // and at most, whatever it says

/** The name without a folder, at most 200 characters, with its ending */
function sauber(name) {
  const n = String(name == null ? '' : name).replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || 'Datei';
  if (n.length <= 200) return n;
  const ende = (/\.[^.]{1,16}$/.exec(n) || [''])[0];
  return n.slice(0, 200 - ende.length) + ende;
}

/**
 * @param {object} o
 * @param {() => void} o.verfallen                    waiting files were too old, they are gone
 * @param {(zug: number) => void} o.frist              the page gives no sign of life: end this turn
 * @param {(kennungen: string[]) => void} [o.aufraeumen]  nobody asks about these any more: the page removes what it uploaded
 */
function createDateien({ verfallen, frist, aufraeumen = () => {}, jetzt = Date.now, warten = setTimeout, ohne = clearTimeout, log = () => {} }) {
  let liegt = [];         // { kennung, name, type, bytes, zeit, besitzer, war } — `war`: a turn had it, the page may have uploaded it
  let bei = null;         // { zug, dateien, nein: Set, text, bot, versuch, seit, leben, gespeichert }
  let nochmal = null;     // { versuch, bot } of a question that came back: the same key, so the chat has her sentence once
  let besitzer = null;    // `person|firma`, from the app's page; only compared
  let runde = 1;          // a file still being read when everything was discarded belongs to the round before
  let uhr = null;         // for the oldest waiting file
  let fristUhr = null;

  const wegRaeumen = (dateien) => { const k = dateien.filter((d) => d.war).map((d) => d.kennung); if (k.length) aufraeumen(k); };
  const zuAlt = (d) => jetzt() - d.zeit >= LEBT_MS;
  const meine = (d) => besitzer !== null && d.besitzer === besitzer;

  function setzen(neu) {
    liegt = neu;
    if (!liegt.length) nochmal = null;
    ohne(uhr);
    uhr = liegt.length ? warten(altePruefen, Math.max(1, Math.min(...liegt.map((d) => d.zeit)) + LEBT_MS - jetzt())) : null;
  }
  function altePruefen() {
    const alt = liegt.filter(zuAlt);
    setzen(liegt.filter((d) => !zuAlt(d)));
    if (!alt.length) return;
    log(`dateien: ${alt.length} verfallen`);
    wegRaeumen(alt);
    verfallen();
  }
  function fristStellen() {
    ohne(fristUhr);
    fristUhr = bei && warten(() => {
      if (!bei) return;
      if (jetzt() < Math.min(bei.leben + STILL_MS, bei.seit + GANZ_MS)) { fristStellen(); return; }
      log('dateien: Frist um');
      frist(bei.zug);
    }, Math.max(1, Math.min(bei.leben + STILL_MS, bei.seit + GANZ_MS) - jetzt()));
  }
  const loslassen = () => { const b = bei; bei = null; fristStellen(); return b; };
  /** These ids, each one waiting, hers and not too old: the files in this order; else null */
  function finden(kennungen) {
    if (!Array.isArray(kennungen) || !kennungen.length || new Set(kennungen).size !== kennungen.length) return null;
    const alle = kennungen.map((k) => liegt.find((d) => d.kennung === k));
    return alle.every((d) => d && meine(d) && !zuAlt(d)) ? alle : null;
  }

  return {
    /** For the island's window */
    stand: () => ({ runde, dateien: liegt.map((d) => ({ kennung: d.kennung, name: d.name, groesse: d.bytes.length })) }),
    get zahl() { return liegt.length; },
    /** Whose app it is. → true: somebody else's than before, or nobody's; the caller discards */
    besitzerSetzen(neu) {
      const wert = typeof neu === 'string' && neu ? neu : null;
      if (wert === besitzer) return false;
      const war = besitzer;
      besitzer = wert;
      return war !== null;
    },
    get besitzer() { return besitzer; },

    /** One file she dropped → { ok, kennung } | { ok: false, satz } */
    dazu({ runde: seine, name, type, daten }) {
      const wie = sauber(name);
      if (seine !== runde || besitzer === null) return { ok: false, satz: `«${wie}» liegt nicht mehr bereit. Leg die Datei nochmals ab.` };
      const da = daten instanceof ArrayBuffer ? new Uint8Array(daten) : ArrayBuffer.isView(daten) ? new Uint8Array(daten.buffer, daten.byteOffset, daten.byteLength) : null;
      if (!da) return { ok: false, satz: `«${wie}» liess sich nicht lesen.` };
      if (!da.length) return { ok: false, satz: `«${wie}» ist leer.` };
      if (da.length > MAX_BYTES) return { ok: false, satz: `«${wie}» ist zu gross, höchstens 10 MB gehen.` };
      if (liegt.length >= HOECHSTENS) return { ok: false, satz: `«${wie}» hat keinen Platz mehr. ${HOECHSTENS} Dateien gehen pro Frage.` };
      const d = { kennung: crypto.randomUUID(), name: wie, type: typeof type === 'string' ? type.slice(0, 120) : '', bytes: da, zeit: jetzt(), besitzer, war: false };
      setzen([...liegt, d]);
      log(`dateien: ${liegt.length} bereit`);
      return { ok: true, kennung: d.kennung };
    },
    wegnehmen(kennung) {
      const d = liegt.find((x) => x.kennung === kennung);
      if (!d) return;
      setzen(liegt.filter((x) => x !== d));
      wegRaeumen([d]);
    },
    /** The waiting ones: she takes them all away (Esc) */
    leeren() { runde++; const alle = liegt; setzen([]); wegRaeumen(alle); },

    /** Her sentence goes: exactly the files that lie there belong to this turn from now on. null: they are not those any more */
    zuteilen({ zug, kennungen, text, bot }) {
      const alle = finden(kennungen);
      if (!alle || alle.length !== liegt.length || bei) return null;
      const wer = bot || null;
      const versuch = nochmal && nochmal.bot === wer ? nochmal.versuch : crypto.randomUUID();
      for (const d of alle) d.war = true;
      bei = { zug, dateien: alle, nein: new Set(), text, bot: wer, versuch, seit: jetzt(), leben: jetzt(), gespeichert: false };
      setzen([]);
      fristStellen();
      log(`dateien: ${alle.length} gehen mit`);
      return { dateien: alle.map((d) => ({ name: d.name, type: d.type, size: d.bytes.length })), besitzer, versuch };
    },
    /** For the app's page, one file of its turn: by the turn's number and the place in its list, nothing else */
    holen(zug, i) {
      const d = bei && bei.zug === zug && Number.isInteger(i) && i >= 0 ? bei.dateien[i] : null;
      if (!d || !meine(d)) return null;
      this.lebt(zug);
      return { name: d.name, type: d.type, daten: Uint8Array.from(d.bytes).buffer, kennung: d.kennung };
    },
    /** The turn that has some, or null */
    get zug() { return bei ? bei.zug : null; },
    hat: (zug) => !!bei && bei.zug === zug,
    lebt(zug) { if (this.hat(zug)) { bei.leben = jetzt(); fristStellen(); } },
    /** The page is about to save her sentence: from here on it may stand in the chat */
    speichert(zug) { if (this.hat(zug)) { bei.gespeichert = true; this.lebt(zug); } },
    gespeichert(zug) { return this.hat(zug) && bei.gespeichert; },
    nein(zug, i) { if (this.hat(zug) && bei.dateien[i]) bei.nein.add(bei.dateien[i]); },
    /** Uploaded, and the sentence is in the chat: they are not needed here any more */
    fort(zug) { if (this.hat(zug)) log(`dateien: ${loslassen().dateien.length} abgegeben`); },
    /** It did not work before that: they lie at the field again, before newer ones. → { text, alt, zuviel }, null: it had none */
    zurueck(zug) {
      if (!this.hat(zug)) return null;
      const b = loslassen();
      const gut = b.dateien.filter((d) => !b.nein.has(d));
      const jung = gut.filter((d) => !zuAlt(d));
      const alle = [...jung, ...liegt];
      const drueber = alle.slice(HOECHSTENS);
      setzen(alle.slice(0, HOECHSTENS));
      if (jung.length) nochmal = { versuch: b.versuch, bot: b.bot };
      log(`dateien: ${jung.length} zurück`);
      wegRaeumen([...b.nein, ...gut.filter(zuAlt), ...drueber]);
      return { text: b.text, alt: gut.length - jung.length, zuviel: drueber.length };
    },

    /**
     * Everything goes, waiting or given, with the sentence: locked, signed out, another firm, the island off. It beats coming
     * back. `still`: the page belongs to somebody else by now, it must not clean up. → whether there was anything
     */
    verwerfen({ still = false } = {}) {
      runde++;
      const alle = [...liegt, ...(bei ? loslassen().dateien : [])];
      if (!alle.length) return false;
      setzen([]);
      log(`dateien: ${alle.length} verworfen`);
      if (!still) wegRaeumen(alle);
      return true;
    },

    /** The content for a mail: all of them or null */
    fuerMail: (kennungen) => finden(kennungen),
    fertig(kennungen) { const weg = liegt.filter((d) => kennungen.includes(d.kennung)); setzen(liegt.filter((d) => !weg.includes(d))); wegRaeumen(weg); },
  };
}

module.exports = { GANZ_MS, LEBT_MS, STILL_MS, createDateien };
