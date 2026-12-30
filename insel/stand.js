// «Computer steuern» was switched on or off (settings of the app, tray, the question of the first yes): the island says at
// once whether it is ready, with a sentence to tap, or why not. Whether and why decides the server alone
// (web repo lib/gesehen/steuern-stand.ts, GET /api/computer-stand); its sentences are shown as they come. An older app without
// that address answers 404: then nothing is said, as before. No sentence of it goes into a log.

const AUS = { titel: 'Aus', satz: 'Dein Bot arbeitet nicht mehr an diesem Computer.', wash: '', ms: 2400 };
const LESEZEIT_MS = 12_000;
const UNGEWISS = 'Ob es bereit ist, liess sich gerade nicht prüfen. Schalte es aus und wieder ein.';
const ABGEMELDET = 'Melde dich zuerst in SPACE Engine an.';

const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '');
const geht = (satz) => ({ titel: 'Geht gerade nicht', satz, wash: 'bernstein', ms: LESEZEIT_MS });

/** The server's answer as the island shows it; null = nothing to say (an older app, an answer it does not know) */
function standFuerInsel(r) {
  if (r && r.status === 404) return null;
  if (r && r.status === 401) return geht(ABGEMELDET);
  if (!r || !r.ok) return geht(UNGEWISS);
  const d = r.daten;
  const satz = d && text(d.satz, 240);
  if (!satz || typeof d.bereit !== 'boolean') return null;
  if (!d.bereit) return geht(satz);
  const beispiel = text(d.beispiel, 60);
  return { titel: text(d.titel, 40) || 'Bereit', satz, wash: 'gruen', ms: LESEZEIT_MS, ...(beispiel ? { beispiel } : {}) };
}

/**
 * @param {{ api: (pfad: string, opts?: object) => Promise<{ ok: boolean, status: number, daten: any }>, geraet: () => Promise<string|null>,
 *   an: () => boolean, frei: () => boolean, zeigen: (d: object) => void, zone?: string, fristMs?: number }} o
 *   `geraet`: the id this computer is paired with; `an`: the switch now; `frei`: no turn is on the island
 */
function createStand({ api, geraet, an, frei, zeigen, zone = Intl.DateTimeFormat().resolvedOptions().timeZone, fristMs = 8000 }) {
  let nr = 0;
  /** The switch changed: only the newest change speaks, and never over a turn */
  async function geschaltet() {
    const meine = ++nr;
    if (!an()) { if (frei()) zeigen(AUS); return; }
    // This island takes steps from a turn in the cloud (schritte.js)
    const q = new URLSearchParams({ wolke: '1', zone });
    let r = null;
    try {
      const id = await geraet();
      if (id) q.set('geraet', id);
      r = await api(`/api/computer-stand?${q}`, { signal: AbortSignal.timeout(fristMs) });
    } catch { /* no connection */ }
    const d = standFuerInsel(r);
    if (d && meine === nr && an() && frei()) zeigen(d);
  }
  return { geschaltet };
}

module.exports = { AUS, createStand, standFuerInsel };
