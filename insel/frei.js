// Whether this account has «Computer steuern» and «Auf etwas zeigen» at all: only the server says so, one answer for each
// (GET /api/voice/status → inselSteuernFrei, inselZeigenFrei; web repo lib/gesehen/steuern-frei.ts and zeigen-frei.ts). A firm may
// have pointing without steering, so pointing never opens steering. Kept in memory only, never in insel.json: nobody can write it
// by hand. No answer, signed out or another account: neither. A server that does not know inselZeigenFrei yet has one answer for
// both. Without the yes the switch is nowhere to be seen, the host refuses every call (steuern/steuern.js), and pointing has no
// key, no frame and no helper (zeigen.js).
//
// It asks for itself, also while the island is off: every five minutes, after no answer every 20 s, at once when the app
// loads a page or the session is another one.

const NEU_MS = 5 * 60 * 1000;
const NOCHMALS_MS = 20 * 1000;
const COOKIES_MS = 300; // a long session is stored in several cookies: ask once, when all are there
const FRIST_MS = 15 * 1000;
// Supabase's session cookie; a long one comes in parts, the account stands in the first
const SITZUNG = /^sb-.+-auth-token(\.\d+)?$/;
const ANFANG = /^sb-.+-auth-token(\.0)?$/;

/** The account of a session cookie: the `sub` of its token, or null. Only compared with the one before, never trusted. */
function kontoAus(wert) {
  try {
    const roh = decodeURIComponent(String(wert));
    const json = roh.startsWith('base64-') ? Buffer.from(roh.slice(7), 'base64url').toString('utf8') : roh;
    const token = /"access_token"\s*:\s*"[^".]+\.([^".]+)/.exec(json);
    // The token may be cut off at the end of the first cookie: what is there is read as text
    const sub = token && /"sub"\s*:\s*"([^"]+)"/.exec(Buffer.from(token[1], 'base64url').toString('utf8'));
    return sub ? sub[1] : null;
  } catch { return null; }
}

/**
 * @param {object} o
 * @param {(pfad: string, opts: object) => Promise<{ ok: boolean, status: number, daten: any }>} o.api
 * @param {() => Promise<Array<{ name: string, value: string }>>} o.cookies  the session's cookies, to know the account at the start
 * @param {() => void} o.geaendert
 * @param {(konto: string|null, erst: boolean) => void} [o.andere]  this account, or none, from now on; `erst`: only read now, it was there before
 */
function createFrei({ api, cookies = async () => [], geaendert, andere = () => {} }) {
  let steuern = false;
  let zeigen = false;
  let konto = null;
  let runde = 0; // an answer asked for before the last change of account says nothing any more
  let uhr = null;
  let zu = false;

  function setzen(daten) {
    const s = !!daten && daten.inselSteuernFrei === true;
    const z = !!daten && ('inselZeigenFrei' in daten ? daten.inselZeigenFrei === true : s);
    if (s === steuern && z === zeigen) return;
    steuern = s;
    zeigen = z;
    geaendert();
  }

  function planen(ms) {
    clearTimeout(uhr);
    if (!zu) uhr = setTimeout(fragen, ms);
  }

  async function fragen() {
    if (zu) return;
    const diese = ++runde;
    const gilt = () => !zu && diese === runde;
    clearTimeout(uhr);
    if (konto === null) {
      const erstes = (await Promise.resolve().then(cookies).catch(() => [])).find((c) => ANFANG.test(c.name));
      if (!gilt()) return;
      konto = erstes ? kontoAus(erstes.value) : null;
      if (konto !== null) andere(konto, true);
    }
    const r = await api('/api/voice/status', { signal: AbortSignal.timeout(FRIST_MS) }).catch(() => null);
    if (!gilt()) return;
    setzen(r && r.ok === true && typeof r.daten === 'object' ? r.daten : null);
    planen(r && (r.ok || r.status === 401) ? NEU_MS : NOCHMALS_MS);
  }

  /** Another account, or none: off at once, then the new answer */
  function wechsel(neues) {
    konto = neues;
    andere(neues, false);
    runde++;
    setzen(null);
    planen(COOKIES_MS);
  }

  return {
    get steuern() { return steuern; },
    get zeigen() { return zeigen; },
    get konto() { return konto; },
    fragen() { void fragen(); },
    cookie(cookie, grund, entfernt) {
      if (zu || !SITZUNG.test(cookie.name)) return;
      // «overwrite»: the new value comes right after
      if (entfernt || !cookie.value) { if (grund !== 'overwrite') wechsel(null); return; }
      if (!ANFANG.test(cookie.name)) return;
      const neues = kontoAus(cookie.value);
      // The same account with a fresh token, every hour: nothing changed
      if (neues === null || neues !== konto) wechsel(neues);
    },
    aus() { zu = true; steuern = false; zeigen = false; clearTimeout(uhr); },
  };
}

module.exports = { createFrei, kontoAus };
