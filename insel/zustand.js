// The one state behind island and pet while the person talks to the bot: pointing, typing, thinking, working, the
// question, the pause, the answer, done, stopped. Pure: `schritt(stand, ereignis)` → { stand, wirkungen }. The shell
// carries out the effects, island and pet draw the state (plan docs/plans/2026-12-24-insel-zeigen.md).
//
// Text, label and answer stand in the state for the island only: a log line takes `stand.zustand`, never the state.
// `gefragt` is her own sentence: it stands over the turn until the answer folds, so a word heard wrong is seen at once.
// `dateien` are the names of the files that went along with it (dateien.js); the ids travel in the effect, never in the state.

const MELDUNG_MS = 1_800;
const ANTWORT_MS = 20_000;   // a finished answer nobody touches folds
const MINDESTENS_MS = 400;   // a state stays readable; see `wannZeigen`

const { KEINE_ANTWORT } = require('./grund');

const IM_CHAT = 'Im Chat wartet etwas auf dich.';

const RUHE = Object.freeze({ zustand: 'ruhe' });

/** A turn is on: stopping it means something, and no second one starts beside it. */
const zugLaeuft = (s) => ['denkt', 'handelt', 'fragt', 'pause'].includes(s.zustand) || (s.zustand === 'antwortet' && s.laeuft);
/** Turn `nummer` is on, also while the person points at something else beside it (`daneben`) */
const laeuftNoch = (s, nummer) => s.zug === nummer && ((zugLaeuft(s) && s.gesendet === true) || (!!s.daneben && zugLaeuft(s.daneben)));
/** She may point, speak or type now. Beside a turn of the island that is a correction; one from the chat window is not ours to replace. */
const frei = (s) => !zugLaeuft(s) || s.gesendet === true;
/** What was pointed at is in the shell's memory and not yet on its way */
const haeltGezeigtes = (s) => s.zustand === 'zeigt' || s.zustand === 'tippt' || (s.zustand === 'denkt' && !s.gesendet);

/** Where the answer stands in the app: the conversation, and the very message when it is known */
const wohin = (e) => (e.faden ? { faden: e.faden, imChat: e.imChat === true, ...(e.nachricht ? { nachricht: e.nachricht } : {}) } : {});

const nur = (stand) => ({ stand, wirkungen: [] });
const meldung = (satz, art, zeit) => ({ zustand: 'meldung', satz, art, bis: zeit + MELDUNG_MS });

/** What she asked stands over the whole turn: her sentence and the names of its files */
const frageVon = (s) => ({ gefragt: s.gefragt, ...(s.dateien ? { dateien: s.dateien } : {}) });

/** `dateien`: [{ kennung, name }] of a sentence from a field that shows them; one from pointing never has any */
function abschicken(s, text, bot, dateien) {
  const zug = (s.zug || 0) + 1;
  const weiter = !bot && (s.zustand === 'antwortet' || s.folgt === true);
  const mitGezeigtem = s.gewaehlt === true;
  const ersetzt = !!s.daneben && zugLaeuft(s.daneben);
  const mit = dateien && dateien.length ? dateien : null;
  return {
    stand: { zustand: 'denkt', satz: 'Überlegt', gesendet: true, zug, antwort: '', gefragt: text, ...(mit ? { dateien: mit.map((d) => d.name) } : {}) },
    wirkungen: [
      ...(ersetzt ? [{ art: 'stoppen', zug: s.daneben.zug, ersetzt }] : []),
      // «kürzer bitte»: what she showed for the answer before goes along once more (zeigen.js has it, or not any longer)
      { art: 'senden', zug, text, mitGezeigtem, weiter, ...(weiter && !mitGezeigtem ? { nochmal: true } : {}), ...(bot ? { bot } : {}), ...(mit ? { dateien: mit.map((d) => d.kennung) } : {}) },
    ],
  };
}

/** She said nothing after all: the turn beside goes on as if nothing had been, its answer stands there from now on */
function zurueck(s, zeit) {
  const d = s.daneben;
  const stand = zugLaeuft(d) ? d : d.zustand === 'antwortet' ? { ...d, bis: zeit + ANTWORT_MS } : { ...RUHE, zug: d.zug };
  return { stand, wirkungen: [{ art: 'wegwerfen', nurNeues: true }] };
}

/** What still comes from the turn beside while she corrects it */
const VOM_ZUG = new Set(['zurueckgelegt', 'teil', 'schritt', 'zugEnde', 'abgegeben', 'handelt', 'fragt', 'frageWeg', 'pause', 'steuernEnde']);

/**
 * Events: from the gesture   zeigen { hoert }, ziel { schild }, gewaehlt { ziel }, abbruch
 *         from the voice     satz { text } ('' = nothing was said), hoert { an }
 *         from the island    eingabe { text, dateien? }, frage { text, bot, dateien? } (asked in the open island), stopp, weiter, zu, drin { an }
 *         from the turn      teil { zug, text }, schritt { zug, satz }, zugEnde { zug, fehler?, ki?, faden?, nachricht?, imChat?, hinweis? }, abgegeben { zug, satz, faden? } (the answer comes elsewhere; with `faden` the island can open it)
 *                            zurueckgelegt { zug } it did not go out, her sentence and its files lie at the field again (insel.js)
 *         from the steering  handelt { satz }, fragt { frage }, frageWeg, pause, steuernEnde { satz? }
 *         nochmals { antwort, gefragt, faden, nachricht, imChat } the last answer again, from the overview (insel.js keeps it)
 *         liest { an, satz? } the answer is being read aloud; `satz`: why it could not
 *         takt { zeit }
 * Every event carries `zeit`. A turn of the island has a number: what still comes from an older one is ignored. A turn
 * that steers but began in the chat window has none.
 *
 * «Nein, das andere»: pointing while a turn of the island is on keeps that turn in `daneben`. Her sentence replaces it, no
 * sentence brings it back, Esc and Stopp end both. As long as she points its steering holds still (`halten`, `loslassen`).
 */
function schritt(s, e) {
  const r = uebergang(s, e);
  const haelt = wirdKorrigiert(r.stand);
  if (haelt === wirdKorrigiert(s)) return r;
  // Letting go comes last: a turn that is stopped must be stopped before anything of it could go on
  return { stand: r.stand, wirkungen: [...r.wirkungen, { art: haelt ? 'halten' : 'loslassen' }] };
}

const wirdKorrigiert = (s) => !!s.daneben && zugLaeuft(s.daneben);

function uebergang(s, e) {
  // Once that turn is over, whatever steers now is one from the chat window: that shows as always
  if (wirdKorrigiert(s) && VOM_ZUG.has(e.art)) {
    const r = uebergang(s.daneben, e);
    return { stand: r.stand === s.daneben ? s : { ...s, daneben: r.stand }, wirkungen: r.wirkungen };
  }
  const laeuft = zugLaeuft(s);
  const daneben = s.daneben ? { daneben: s.daneben } : {};
  switch (e.art) {
    case 'zeigen':
      if (!frei(s)) return { stand: s, wirkungen: [{ art: 'absage' }] };
      // Pointing while an answer still stands there, or is being written, goes on with that conversation
      return nur({ zustand: 'zeigt', hoert: e.hoert === true, schild: '', gewaehlt: false, zug: s.zug, folgt: laeuft || s.zustand === 'antwortet' || !!s.daneben, ...(laeuft ? { daneben: s } : daneben) });

    case 'ziel':
      return s.zustand === 'zeigt' ? nur({ ...s, schild: e.schild || '' }) : nur(s);

    case 'gewaehlt':
      if (s.zustand !== 'zeigt') return nur(s);
      return s.hoert
        ? nur({ zustand: 'denkt', satz: 'Einen Moment', gesendet: false, schild: s.schild, gewaehlt: e.ziel === true, zug: s.zug, folgt: s.folgt, ...daneben })
        : nur({ zustand: 'tippt', hoert: false, schild: s.schild, gewaehlt: e.ziel === true, zug: s.zug, folgt: s.folgt, ...daneben });

    case 'hoert':
      return s.zustand === 'tippt' ? nur({ ...s, hoert: e.an === true }) : nur(s);

    case 'satz': {
      const text = String(e.text || '').trim();
      if (s.zustand === 'denkt' && !s.gesendet) {
        if (!text && s.daneben) return zurueck(s, e.zeit);
        return text ? abschicken(s, text) : nur({ zustand: 'tippt', hoert: false, schild: s.schild, gewaehlt: s.gewaehlt, zug: s.zug, folgt: s.folgt });
      }
      if (s.zustand === 'tippt') return text ? abschicken(s, text) : nur({ ...s, hoert: false });
      return nur(s);
    }

    case 'eingabe': {
      const text = String(e.text || '').trim();
      return text && (s.zustand === 'tippt' || (s.zustand === 'antwortet' && !s.laeuft)) ? abschicken(s, text, undefined, s.zustand === 'antwortet' ? e.dateien : null) : nur(s);
    }

    case 'frage': {
      if (laeuft) return { stand: s, wirkungen: [{ art: 'absage' }] };
      const text = String(e.text || '').trim();
      return text && !haeltGezeigtes(s) ? abschicken({ zug: s.zug }, text, e.bot || 'aktiv', e.dateien) : nur(s);
    }

    case 'schritt': // what the bot does now; at the computer the steering says it better
      if (e.zug !== s.zug || !s.gesendet || !(s.zustand === 'denkt' || (s.zustand === 'antwortet' && s.laeuft))) return nur(s);
      return nur({ ...s, satz: e.satz });

    case 'teil':
      if (e.zug !== s.zug || !laeuft || !s.gesendet) return nur(s);
      // The bot took back what it said before a step: what stands there stays until the next words come
      if (!e.text) return nur(s);
      // While it works the text is kept and shown at the end: the step in progress is what the person must see
      return nur(s.zustand === 'denkt' || s.zustand === 'antwortet' ? { zustand: 'antwortet', laeuft: true, gesendet: true, zug: s.zug, antwort: e.text, ...frageVon(s) } : { ...s, antwort: e.text });

    case 'handelt': {
      // The bot works at the computer: that shows whatever else is on, also for a turn from the chat window
      const eigen = laeuft && s.gesendet;
      return {
        stand: { zustand: 'handelt', satz: e.satz || 'Arbeitet', gesendet: eigen, getan: true, zug: s.zug, antwort: eigen ? s.antwort : '', ...(eigen ? frageVon(s) : {}) },
        wirkungen: haeltGezeigtes(s) ? [{ art: 'wegwerfen' }] : [],
      };
    }
    case 'fragt':
      if (laeuft && !haeltGezeigtes(s)) return nur({ ...s, zustand: 'fragt', frage: e.frage });
      return { stand: { zustand: 'fragt', frage: e.frage, gesendet: false, zug: s.zug, antwort: '' }, wirkungen: haeltGezeigtes(s) ? [{ art: 'wegwerfen' }] : [] };
    case 'frageWeg':
      if (s.zustand !== 'fragt') return nur(s);
      return nur({ zustand: 'handelt', satz: 'Arbeitet', gesendet: s.gesendet, getan: s.getan === true, zug: s.zug, antwort: s.antwort, ...frageVon(s) });
    case 'pause':
      return s.zustand === 'handelt' || s.zustand === 'denkt' ? nur({ ...s, zustand: 'pause' }) : nur(s);
    case 'weiter':
      if (s.zustand !== 'pause') return nur(s);
      return { stand: { ...s, zustand: 'handelt', satz: 'Arbeitet' }, wirkungen: [{ art: 'weiter' }] };

    // The steering is over. The island's own turn ends with zugEnde, one from the chat window ends here. `still`: the
    // connection is gone, nobody knows how it ended
    case 'steuernEnde':
      if (!laeuft || s.gesendet || haeltGezeigtes(s)) return nur(s);
      return nur(e.still ? { ...RUHE, zug: s.zug } : { ...meldung(e.satz || 'Fertig', 'gut', e.zeit), zug: s.zug });

    case 'zugEnde': {
      if (e.zug !== s.zug || !laeuft || !s.gesendet) return nur(s);
      // Without a word and without a step at the computer nothing happened: that is no «Fertig»
      const fehler = e.fehler || (!s.antwort && !e.imChat && !e.hinweis && !s.getan ? KEINE_ANTWORT : '');
      const antwort = [s.antwort, fehler].filter(Boolean).join('\n\n') || (e.imChat ? IM_CHAT : '');
      if (!antwort && !e.hinweis) return nur({ ...meldung('Fertig', 'gut', e.zeit), zug: s.zug });
      const wo = wohin(e);
      return {
        stand: {
          zustand: 'antwortet', laeuft: false, zug: s.zug, antwort, ...frageVon(s),
          // Why it did not work stays until she has seen it: she looks at the window she pointed at, not up here
          bis: fehler || e.liest ? null : e.zeit + ANTWORT_MS,
          ...(e.liest && !fehler ? { liest: true } : {}),
          ...(fehler ? { fehler: true, ...(e.ki ? { ki: true } : {}) } : {}), ...wo, ...(e.hinweis ? { hinweis: e.hinweis } : {}),
        },
        // Only what the bot really said can be had again
        wirkungen: s.antwort && !fehler ? [{ art: 'merken', antwort: s.antwort, gefragt: s.gefragt, ...wo }] : [],
      };
    }

    case 'nochmals':
      if (s.zustand !== 'ruhe' && s.zustand !== 'meldung') return nur(s);
      return nur({
        zustand: 'antwortet', laeuft: false, zug: s.zug, antwort: e.antwort, gefragt: e.gefragt, bis: e.zeit + ANTWORT_MS,
        ...wohin(e),
      });

    case 'abgegeben':
      if (e.zug !== s.zug || !laeuft || !s.gesendet) return nur(s);
      // What was written so far is not the answer: only where it is now
      return nur(e.faden
        ? { zustand: 'antwortet', laeuft: false, zug: s.zug, antwort: e.satz, ...frageVon(s), bis: e.zeit + ANTWORT_MS, faden: e.faden, imChat: true }
        : { ...meldung(e.satz, 'info', e.zeit), zug: s.zug });

    case 'zurueckgelegt':
      return e.zug === s.zug && laeuft && s.gesendet ? nur({ ...RUHE, zug: s.zug }) : nur(s);

    case 'abbruch': // Esc and the way out of the gesture; `stopp` is the button
    case 'stopp':
      if (wirdKorrigiert(s)) return { stand: { ...meldung('Gestoppt', 'info', e.zeit), zug: s.zug }, wirkungen: [{ art: 'wegwerfen' }, { art: 'stoppen', zug: s.daneben.zug }] };
      if (haeltGezeigtes(s)) return { stand: { ...RUHE, zug: s.zug }, wirkungen: [{ art: 'wegwerfen' }] };
      if (laeuft) return { stand: { ...meldung('Gestoppt', 'info', e.zeit), zug: s.zug }, wirkungen: [{ art: 'stoppen', zug: s.gesendet ? s.zug : null }] };
      // A message goes by itself: Esc may arrive twice, from the steering and from the island
      return nur(s.zustand === 'ruhe' || s.zustand === 'meldung' ? s : { ...RUHE, zug: s.zug });

    case 'zu':
      if (s.daneben && s.zustand === 'tippt') return zurueck(s, e.zeit); // a click beside the empty field
      return s.zustand === 'antwortet' && !s.laeuft ? nur({ ...RUHE, zug: s.zug }) : nur(s);
    case 'drin': // the pointer rests on the island: a finished answer waits
      if (s.zustand !== 'antwortet' || s.laeuft || s.fehler) return nur(s);
      return nur({ ...s, drin: e.an === true, bis: e.an || s.liest ? null : e.zeit + ANTWORT_MS });
    case 'liest': // read aloud (vorlesen.js): what is being said does not fold
      if (s.zustand !== 'antwortet' || s.laeuft) return nur(s);
      return nur({ ...s, liest: e.an === true, bis: s.fehler || e.an || s.drin ? null : e.zeit + ANTWORT_MS, leseHinweis: e.satz || '' });
    case 'takt':
      return s.bis && e.zeit >= s.bis ? nur({ ...RUHE, zug: s.zug }) : nur(s);
    default:
      return nur(s);
  }
}

/** Never late: the question, and whatever the person did herself. */
const SOFORT = new Set(['fragt', 'zeigt', 'tippt', 'ruhe', 'meldung']);

/**
 * How long the island waits before it draws `neu` over `alt` (ms, 0 = now). A state that comes and goes within a blink
 * is left out: whoever waits asks again with the state of that moment.
 */
function wannZeigen(alt, neu, seit, jetzt) {
  if (alt.zustand === neu.zustand || alt.zustand === 'ruhe' || SOFORT.has(neu.zustand)) return 0;
  return Math.max(0, MINDESTENS_MS - (jetzt - seit));
}

/** The face of island and pet for a state; the names are those of ui/gesicht.js. */
function gesichtFuer(s) {
  switch (s.zustand) {
    case 'zeigt':
    case 'tippt': return s.hoert ? 'hoert' : 'bereit';
    case 'denkt':
    case 'handelt': return 'arbeitet';
    case 'antwortet': return s.laeuft ? 'arbeitet' : s.fehler ? 'fehler' : 'bereit';
    case 'fragt':
    case 'pause': return 'wartet';
    case 'meldung': return s.art === 'gut' ? 'fertig' : s.art === 'fehler' ? 'fehler' : 'bereit';
    default: return 'bereit';
  }
}

module.exports = { ANTWORT_MS, MELDUNG_MS, MINDESTENS_MS, RUHE, frei, gesichtFuer, laeuftNoch, haeltGezeigtes, schritt, wannZeigen, zugLaeuft };
