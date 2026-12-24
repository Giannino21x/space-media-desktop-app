// What she pointed at, for a turn in the cloud: the app's server asks for it in the answer's stream, the page passes the
// request on without ever seeing the content, and this hands it in itself, with the app's sign-in, once.
const ABGEBEN_PFAD = '/api/gesehen';
const ABGEBEN_MS = 8000;
const BYTES_MAX = 1_000_000; // the server takes no more (web repo lib/gesehen/ablage.ts INHALT_BYTES_MAX)
/** The server's slip for this one turn (web repo lib/gesehen/marke.ts) */
const SCHEIN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[\w-]{22}$/;

/**
 * @param {object} o
 * @param {(pfad: string, opts: object) => Promise<{ status: number }>} o.api  only ever to the app's own address
 * @param {(zug: number, id: string) => { ergebnis: object }|null} o.nehmen    the content of this turn, once (zeigen.js)
 * @param {(zeile: string) => void} o.log
 * @param {(zug: number, ort: object) => void} [o.ort]  where it lies on the screen: stays here, the steering starts there (schritte.js)
 */
function createAbgeben({ api, nehmen, log, ort = () => {} }) {
  /** Never rejects: when it does not arrive, the server tells the bot so */
  return async function abgeben(zug, { gezeigt, schein }) {
    if (typeof schein !== 'string' || !SCHEIN.test(schein)) return false;
    const da = nehmen(zug, gezeigt);
    if (!da) return false;
    ort(zug, da.ort);
    const inhalt = JSON.stringify(da.ergebnis);
    if (Buffer.byteLength(inhalt, 'utf8') > BYTES_MAX) { log('abgeben: zu gross'); return false; }
    try {
      const r = await api(ABGEBEN_PFAD, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: `{"schein":"${schein}","inhalt":${inhalt}}`,
        // A redirect could carry the content to another address
        redirect: 'error', signal: AbortSignal.timeout(ABGEBEN_MS),
      });
      if (r.status === 204) return true;
      log(`abgeben: ${r.status}`);
    } catch { log('abgeben: keine Antwort'); }
    return false;
  };
}

module.exports = { ABGEBEN_PFAD, BYTES_MAX, SCHEIN, createAbgeben };
