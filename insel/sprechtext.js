// What of an answer is spoken, and where a sentence ends. Prose only, like the voice memo of the chat (web repo
// lib/voice/ausgabe.ts, `sprechProsa`): tables, code, quotes and lists of data stay in writing, a hint says so once. The
// words themselves stay as they are, dialect too. Pure.

const HINWEIS = 'Die Einzelheiten stehen an der Insel.';
const REST = 'Der Rest steht an der Insel.';
const MAX_ZEICHEN = 3500; // about three minutes, the same as a memo of the chat
/** A shorter sentence is said together with the next: better melody, and never more than 30 requests a minute */
const KURZ = 50;

const LISTE = /^\s*(?:[-*+•]|\d{1,2}[.)])\s+/;
const TITEL = /^\s*(?:\p{Extended_Pictographic}️?\s*)?\*\*[^*\n]+\*\*\s*:?\s*$/u;

function gesprochen(md) {
  return md
    .replace(/(^|[\s(])https?:\/\/(?:www\.)?([^\s/)\]]+)[^\s)\]]*/g, '$1$2')
    .replace(/\[[ xX]\]\s*/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>`~|]/g, '')
    .replace(/[\p{Extended_Pictographic}️‍]/gu, '')
    .replace(/\s+/g, ' ').trim();
}

/** A list is spoken only when it is prose: at most eight points of whole phrases, not times, names, amounts */
function istProsa(punkte) {
  if (!punkte.length || punkte.length > 8) return false;
  const woerter = punkte.map((p) => (gesprochen(p).match(/\p{L}{2,}/gu) || []).length);
  return woerter.every((n) => n >= 4) && woerter.reduce((a, b) => a + b, 0) / woerter.length >= 7;
}

/**
 * → { absaetze: string[], offen: boolean, prosa: boolean }. While the answer is still being written (`fertig` false) the
 * last paragraph may be `offen`; a list still growing is not there yet, since nobody knows what kind it is.
 */
function absaetze(md, fertig) {
  const aus = [];
  let prosa = false;
  let gesagt = false;
  let absatz = [];
  let liste = [];
  const auslassen = () => { if (!gesagt) aus.push(HINWEIS); gesagt = true; };
  const absatzEnde = () => { const t = gesprochen(absatz.join(' ')); absatz = []; if (t) { aus.push(t); prosa = true; } };
  const listeEnde = () => {
    if (!liste.length) return;
    if (istProsa(liste)) for (const p of liste) { const t = gesprochen(p); aus.push(/[.!?:]["»”)]*$/.test(t) ? t : `${t}.`); prosa = true; }
    else auslassen();
    liste = [];
  };
  const zeilen = String(md || '').replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/);
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i];
    const zaun = /^\s*(```|~~~)/.exec(z);
    if (zaun) {
      absatzEnde(); listeEnde(); auslassen();
      while (++i < zeilen.length && !zeilen[i].trimStart().startsWith(zaun[1])) { /* skip the block */ }
    } else if (!z.trim()) {
      if (i < zeilen.length - 1 || fertig) { absatzEnde(); listeEnde(); }
    } else if (/^\s*[|>]/.test(z)) { absatzEnde(); listeEnde(); auslassen(); }
    else if (/^\s*#{1,6}\s/.test(z) || /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(z) || TITEL.test(z)) { absatzEnde(); listeEnde(); }
    else if (LISTE.test(z)) { absatzEnde(); liste.push(z.replace(LISTE, '')); }
    else if (liste.length && /^\s/.test(z)) liste[liste.length - 1] += ` ${z.trim()}`;
    else { listeEnde(); absatz.push(z.trim()); }
  }
  if (fertig) { absatzEnde(); listeEnde(); return { absaetze: aus, offen: false, prosa }; }
  // A link or a mark that is still being written is not cut in the middle. The space at the end tells that a sentence is over
  const roh = absatz.join(' ').replace(/!?\[[^\]]*(?:\](?:\([^)]*)?)?$/, '');
  const t = gesprochen(roh);
  if (!t) return { absaetze: aus, offen: false, prosa };
  aus.push(/\s$/.test(String(md)) ? `${t} ` : t);
  return { absaetze: aus, offen: true, prosa: true };
}

const KEIN_ENDE = /(?:\b(?:Dr|Prof|bzw|ca|Nr|Fr|z|B|d|h|usw|inkl|exkl|evtl|resp|Mio|Mrd|Str|Tel)|\b\d+)\.$/i;

/** Where the sentences of `text` end. `offen`: more may follow, so the last one counts only with something after it. */
function satzEnden(text, offen) {
  const enden = [];
  for (const m of text.matchAll(/[.!?…]["»”)]*\s+/g)) if (!KEIN_ENDE.test(text.slice(0, m.index + m[0].length).trim())) enden.push(m.index + m[0].length);
  if (!offen && text.trim() && enden.at(-1) !== text.length) enden.push(text.length);
  return enden;
}

/** The first clause of a long first sentence: the voice begins there instead of a second later, a speaker pauses there too */
function ersterTeil(text) {
  for (const m of text.matchAll(/[,;:\u2013\u2014]\s+/g)) {
    const ende = m.index + m[0].length;
    if ((text.slice(0, ende).match(/\p{L}+/gu) || []).length >= 4) return ende;
  }
  return null;
}

/**
 * The next pieces to say from what is left of a paragraph → { teile: string[], bis: number } (`bis`: how much of it they
 * take). `anfang`: nothing was said yet, be quick. `pause`: the bot does something now, what stands there is said.
 */
function naechste(text, { offen = false, anfang = false, pause = false } = {}) {
  const teile = [];
  let ab = 0;
  const enden = satzEnden(text, offen && !(pause && /[.!?…]["»”)]*\s*$/.test(text)));
  for (const ende of enden) {
    const teil = text.slice(ab, ende).trim();
    const letzter = ende === enden.at(-1) && (!offen || pause);
    if (teil.length < (anfang && !teile.length ? KURZ / 2 : KURZ) && !letzter) continue;
    if (teil) teile.push(teil);
    ab = ende;
  }
  if (anfang) {
    const erster = teile.length ? teile[0] : text.slice(ab);
    const ende = erster.length > KURZ || !teile.length ? ersterTeil(erster) : null;
    if (ende !== null) {
      if (teile.length) teile.splice(0, 1, erster.slice(0, ende).trim(), erster.slice(ende).trim());
      else { teile.push(erster.slice(0, ende).trim()); ab += ende; }
    }
  }
  return { teile: teile.filter(Boolean), bis: ab };
}

/** Is there anything to read aloud in this answer? */
const lesbar = (md) => absaetze(md, true).prosa;

module.exports = { HINWEIS, MAX_ZEICHEN, REST, absaetze, lesbar, naechste };
