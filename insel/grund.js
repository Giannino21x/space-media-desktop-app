// Why a turn did not work, in a sentence that says what helps and from when it goes again (30.12.2026: a used-up week of
// the subscription looked like «nothing happens» at the island). The page reports `fehler` as text, later perhaps with
// `code` and `wiederAb`; some reasons arrive as the answer itself, in Claude Code's own English. Pure; what it reads is
// never logged, only `art` is.

const LIMIT = /usage limit|limit reached|hit your (?:[\w-]+ )?limit|(?:session|weekly|5-hour) limit|(?:nutzungs|wochen|stunden-?)limit|kontingent.*(?:aufgebraucht|erreicht)|zeitfenster aufgebraucht/i;
const ANMELDEN = /not logged in|run \/login|nicht angemeldet/i;
// The subscription cannot run on the computer: off, not paired, too old, not installed
const RECHNER = /computer mit (?:dem|deinem) ki-abo|kein (?:verbundener )?computer|nicht (?:mit deinem ki-abo )?verbunden|dein(?:em)? ki-abo|auf deinem computer (?:ist|wurde)/i;
const KEINE_ANTWORT = 'Es kam keine Antwort. Frag nochmals oder schau im Chat nach.';

const TAGE = { so: 'Sonntag', mo: 'Montag', di: 'Dienstag', mi: 'Mittwoch', do: 'Donnerstag', fr: 'Freitag', sa: 'Samstag' };
const MONATE = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const zwei = (n) => String(n).padStart(2, '0');

/** «am 31.12. um 20:00», «heute um 20:00», or '' when nobody said it */
function wann(text, wiederAb, jetzt) {
  const zahl = Number(wiederAb) || Number((/\|(\d{10,13})\b/.exec(text) || [])[1]) || Date.parse(wiederAb) || 0;
  if (zahl) {
    const d = new Date(zahl < 1e11 ? zahl * 1000 : zahl);
    if (d.getTime() <= jetzt) return '';
    const uhr = `um ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
    return d.toDateString() === new Date(jetzt).toDateString() ? `heute ${uhr}` : `am ${d.getDate()}.${d.getMonth() + 1}. ${uhr}`;
  }
  const de = /\bam (so|mo|di|mi|do|fr|sa)\w*\.?,?\s+(?:um )?(\d{1,2}:\d{2})/i.exec(text);
  if (de) return `am ${TAGE[de[1].toLowerCase()]} um ${de[2]}`;
  const en = /resets?\s+(?:on\s+)?(?:([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+)?(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])m/i.exec(text);
  if (!en) return '';
  const monat = MONATE.indexOf(String(en[1]).toLowerCase());
  const uhr = `um ${zwei((Number(en[3]) % 12) + (en[5].toLowerCase() === 'p' ? 12 : 0))}:${en[4] || '00'}`;
  return monat < 0 ? uhr : `am ${en[2]}.${monat + 1}. ${uhr}`;
}

function aboName(text) {
  if (/chatgpt|codex|openai/i.test(text)) return 'ChatGPT-Abo';
  return /claude|hit your|\/login/i.test(text) ? 'Claude-Abo' : 'KI-Abo';
}

/**
 * @param {{ fehler?: unknown, code?: unknown, wiederAb?: unknown }} m
 * @returns {{ art: 'limit'|'anmelden'|'rechner'|'anderes', satz: string, ki: boolean }|null}  `ki`: choosing another AI helps. null = no failure
 */
function grundFuer({ fehler, code, wiederAb } = {}, jetzt = Date.now()) {
  if (!fehler && !code) return null;
  const text = typeof fehler === 'string' ? fehler.trim() : '';
  if (code === 'abo_limit' || code === 'ki_abo_limit' || code === 'abo_konto_voll' || LIMIT.test(text)) {
    const limit = /week|woche/i.test(text) ? 'Wochenlimit' : /5-hour|session|stunden/i.test(text) ? '5-Stunden-Limit' : 'Nutzungslimit';
    const ab = wann(text, wiederAb, jetzt);
    return { art: 'limit', ki: true, satz: `Dein ${aboName(text)} hat sein ${limit} erreicht. ${ab ? `Es geht wieder ${ab}, oder wähl eine andere KI.` : 'Wähl eine andere KI, dann geht es gleich weiter.'}` };
  }
  if (ANMELDEN.test(text)) return { art: 'anmelden', ki: true, satz: `Dein ${aboName(text)} ist auf dem Computer nicht angemeldet. Melde dich an oder wähl eine andere KI.` };
  if (code === 'abo_rechner_aus' || code === 'ki_abo_aus' || code === 'abo_lauf' || RECHNER.test(text)) return { art: 'rechner', ki: true, satz: text || 'Dein KI-Abo ist gerade nicht erreichbar.' };
  return { art: 'anderes', ki: false, satz: text || KEINE_ANTWORT };
}

/** The whole «answer» is Claude Code saying that it cannot: a short line of its own, not a bot writing about limits */
function absageImText(antwort, jetzt = Date.now()) {
  const t = String(antwort || '').trim();
  if (t.length > 200 || !/^(?:claude ai usage limit reached|you.ve (?:hit|reached) your |5-hour limit reached|weekly limit reached|not logged in|please run \/login)/i.test(t)) return null;
  return grundFuer({ fehler: t }, jetzt);
}

module.exports = { KEINE_ANTWORT, absageImText, grundFuer };
