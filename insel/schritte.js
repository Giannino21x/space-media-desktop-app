// «Computer steuern» for a turn in the cloud: the bot's call lies on the app's server, the page passes only its slip on. This
// fetches the steps itself with the app's sign-in, once, runs them through the host every call goes through
// (steuern/steuern.js: her switch, the questions, Stopp), says while it takes that it is still at it, and hands the result in.
const SCHRITTE_PFAD = '/api/computer-schritte';
const FRIST_MS = 8000;
const TAKT_MS = 4000;
const STILL_MS = 20_000;     // as long as the server waits without a word (web repo lib/gesehen/schritte.ts LEBT_MS)
const BILD_MAX = 850_000;    // base64; the server takes 1 MB for text and picture together
const TEXT_MAX = 60_000;
const ZU_GROSS = '\n(Das Bild war zu gross und fehlt. Es gilt die Liste.)';

const { SCHEIN } = require('./huelle');

/**
 * @param {object} o
 * @param {(pfad: string, opts: object) => Promise<{ status: number, daten: any }>} o.api  only ever to the app's own address
 * @param {() => object|null} o.host                     steuern/steuern.js
 * @param {(zug: number) => boolean} o.laeuft            the island's turn is still on (not stopped, not over)
 * @param {(bild: { data, mimeType }, max: number) => { data, mimeType }|null} o.verkleinern
 * @param {(zeile: string) => void} o.log                kinds and codes only
 */
function createSchritte({ api, host, laeuft, verkleinern, log, taktMs = TAKT_MS, jetzt = Date.now }) {
  const rufMit = (schein, wert) => (art, mehr = '') => api(SCHRITTE_PFAD, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: `{"schein":"${schein}","wert":"${wert}","art":"${art}"${mehr}}`,
    // A redirect could carry the screen to another address
    redirect: 'error', signal: AbortSignal.timeout(FRIST_MS),
  });

  function passend({ ok, text, bild }) {
    const t = String(text).slice(0, TEXT_MAX - ZU_GROSS.length);
    if (!bild) return { ok, text: t };
    const b = bild.data.length <= BILD_MAX ? bild : verkleinern(bild, BILD_MAX);
    return b ? { ok, text: t, bild: { data: b.data, mimeType: b.mimeType } } : { ok, text: t + ZU_GROSS };
  }

  /** `wert`: this turn's value (huelle.js). Never rejects: when nothing arrives, the server tells the bot so */
  return async function schritte(zug, { schein }, wert) {
    const h = host();
    if (!h || typeof schein !== 'string' || !SCHEIN.test(schein)) return false;
    const ruf = rufMit(schein, wert);
    const id = `insel-${zug}`;
    let uhr = null;
    try {
      const auftrag = await ruf('holen');
      if (auftrag.status !== 200 || !auftrag.daten || typeof auftrag.daten !== 'object') { log(`schritte holen: ${auftrag.status}`); return false; }
      // Stopped while they were on their way
      if (!laeuft(zug)) return false;
      let gehoert = jetzt();
      let fragt = false;
      uhr = setInterval(async () => {
        if (fragt) return;
        fragt = true;
        const r = await ruf('laeuft').catch(() => null);
        fragt = false;
        if (!uhr) return;
        if (r && r.status === 204) { gehoert = jetzt(); return; }
        // Nobody waits any more (stopped in the chat), or the line is gone: then nothing goes on here unseen by the bot
        if ((r && r.status === 404) || jetzt() - gehoert >= STILL_MS) { clearInterval(uhr); uhr = null; log('schritte: niemand wartet'); h.zugEnde(id); }
      }, taktMs);
      // «fremd»: the turn read a mail, a page, …; a server that does not say counts as yes
      const angaben = Array.isArray(auftrag.daten.schritte) ? { schritte: auftrag.daten.schritte } : {};
      const ergebnis = passend(await h.aufruf(id, angaben, { wolke: true, fremd: auftrag.daten.fremd !== false }));
      if (!uhr) return false;
      clearInterval(uhr);
      uhr = null;
      const r = await ruf('ergebnis', `,"ergebnis":${JSON.stringify(ergebnis)}`);
      if (r.status === 204) return true;
      log(`schritte abgeben: ${r.status}`);
    } catch { log('schritte: keine Antwort'); } finally { if (uhr) clearInterval(uhr); uhr = null; }
    return false;
  };
}

module.exports = { BILD_MAX, SCHRITTE_PFAD, createSchritte };
