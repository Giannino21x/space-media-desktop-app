// node --test insel/zeigen.test.js — the gesture (geste.js) and the states (zustand.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { GESTE, createGeste, createRahmenwahl } = require('./geste');
const { ANTWORT_MS, MELDUNG_MS, MINDESTENS_MS, RUHE, gesichtFuer, laeuftNoch, schritt, wannZeigen, zugLaeuft } = require('./zustand');

const P = { x: 100, y: 100 };
const arten = (l) => l.map((a) => a.art);
function spielen(reihe, g = createGeste()) {
  return { g, aus: reihe.flatMap(([art, zeit, punkt]) => g.ereignis({ art, zeit, punkt })) };
}

test('halten: hört sofort, zeigt nach der Haltezeit, Loslassen wählt', () => {
  const { g, aus } = spielen([['runter', 0], ['runter', 30], ['takt', 100], ['takt', 280], ['zeiger', 400, P], ['hoch', 900, P]]);
  assert.deepEqual(aus, [{ art: 'aufnahme' }, { art: 'zeigen', weg: 'halten' }, { art: 'gewaehlt', weg: 'halten', punkt: P, bereich: null }]);
  assert.ok(g.ruht);
});

test('kurz getippt oder Teil einer anderen Tastenkombination: nichts erscheint', () => {
  assert.deepEqual(arten(spielen([['runter', 0], ['hoch', 100, P]]).aus), ['aufnahme', 'verwerfen']);
  assert.deepEqual(arten(spielen([['runter', 0], ['andere', 50], ['takt', 400], ['hoch', 500, P]]).aus), ['aufnahme', 'verwerfen']);
  assert.deepEqual(arten(spielen([['runter', 0], ['mausRunter', 50, P], ['mausHoch', 90, P], ['hoch', 500, P]]).aus), ['aufnahme', 'verwerfen']);
});

test('lang gehalten ohne Takt dazwischen zählt trotzdem', () => {
  assert.deepEqual(arten(spielen([['runter', 0], ['hoch', 700, P]]).aus), ['aufnahme', 'zeigen', 'gewaehlt']);
});

test('Kurzbefehl: zeigt sofort, hört nicht, Klick wählt', () => {
  const { g, aus } = spielen([['kurzbefehl', 0], ['zeiger', 50, P], ['mausRunter', 900, P], ['mausHoch', 950, P]]);
  assert.deepEqual(aus, [{ art: 'zeigen', weg: 'klick' }, { art: 'bereich', bereich: null }, { art: 'gewaehlt', weg: 'klick', punkt: P, bereich: null }]);
  assert.ok(g.ruht);
  assert.deepEqual(arten(spielen([['kurzbefehl', 0], ['kurzbefehl', 500]]).aus), ['zeigen', 'abbruch']);
  assert.deepEqual(arten(spielen([['kurzbefehl', 0], ['rechteTaste', 500]]).aus), ['zeigen', 'abbruch']);
});

test('Ziehen markiert einen Bereich, in jede Richtung, auf beiden Wegen; ein Zittern ist keiner', () => {
  const r = { x: 40, y: 60, breite: 60, hoehe: 40 };
  const klick = spielen([['kurzbefehl', 0], ['mausRunter', 10, P], ['zeiger', 20, { x: 40, y: 60 }], ['mausHoch', 30, { x: 40, y: 60 }]]).aus;
  assert.deepEqual(klick.at(-1).bereich, r);
  const halten = spielen([['runter', 0], ['takt', 300], ['mausRunter', 310, P], ['zeiger', 320, { x: 40, y: 60 }], ['mausHoch', 330, { x: 40, y: 60 }], ['zeiger', 500, { x: 900, y: 900 }], ['hoch', 800, { x: 900, y: 900 }]]).aus;
  assert.deepEqual(halten.at(-1), { art: 'gewaehlt', weg: 'halten', punkt: { x: 900, y: 900 }, bereich: r });
  const zittern = spielen([['kurzbefehl', 0], ['mausRunter', 10, P], ['zeiger', 20, { x: 103, y: 102 }], ['mausHoch', 30, P]]).aus;
  assert.equal(zittern.at(-1).bereich, null);
});

test('Esc beendet jede Lage, und das Loslassen danach löst nichts mehr aus', () => {
  for (const vor of [[['runter', 0]], [['runter', 0], ['takt', 300]], [['runter', 0], ['takt', 300], ['mausRunter', 310, P]], [['kurzbefehl', 0]]]) {
    const { g, aus } = spielen([...vor, ['esc', 400], ['hoch', 500, P], ['mausHoch', 510, P]]);
    assert.equal(arten(aus).filter((a) => a === 'abbruch').length, 1);
    assert.ok(!arten(aus).includes('gewaehlt'));
    assert.ok(g.ruht);
  }
  assert.deepEqual(spielen([['esc', 0]]).aus, []);
});

test('nach der Höchstzeit steht nichts mehr über dem Bildschirm', () => {
  const lang = GESTE.hoechstensMs;
  const { g, aus } = spielen([['runter', 0], ['takt', 300], ['takt', lang, P], ['runter', lang + 10], ['hoch', lang + 50, P]]);
  assert.deepEqual(arten(aus), ['aufnahme', 'zeigen', 'gewaehlt']);
  assert.ok(g.ruht);
  assert.deepEqual(arten(spielen([['kurzbefehl', 0], ['takt', lang, P]]).aus), ['zeigen', 'abbruch']);
});

test('ist schon etwas gewählt, spricht die Taste nur', () => {
  const g = createGeste();
  g.nurSprechen = true;
  assert.deepEqual(arten(spielen([['runter', 0], ['takt', 300], ['mausRunter', 310, P], ['hoch', 900, P]], g).aus), ['aufnahme', 'sprechen', 'gesprochen']);
});

test('die Zeiten und der Kurzbefehl stehen an einer Stelle', () => {
  const g = createGeste({ ...GESTE, haltenMs: 1000 });
  assert.deepEqual(arten(spielen([['runter', 0], ['takt', 500], ['hoch', 600, P]], g).aus), ['aufnahme', 'verwerfen']);
  assert.match(GESTE.kurzbefehl, /^(?:\w+\+)+\w+$/);
});

test('der Rahmen steht sofort, wechselt aber erst, wenn der Zeiger ruht', () => {
  const w = createRahmenwahl(60);
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id }));
  assert.equal(w(null, 0), null);
  assert.equal(w(a, 0), a);
  assert.equal(w(b, 10), a);
  assert.equal(w(c, 40), a);  // over a list: each only briefly
  assert.equal(w(c, 90), a);
  assert.equal(w(c, 100), c);
  assert.equal(w(null, 110), c);
  assert.equal(w(null, 170), null);
});

// ---- states ----

const lauf = (reihe, start = RUHE) => reihe.reduce((r, e) => {
  const n = schritt(r.stand, { zeit: 0, ...e });
  return { stand: n.stand, wirkungen: [...r.wirkungen, ...n.wirkungen] };
}, { stand: start, wirkungen: [] });
const GESPROCHEN = [{ art: 'zeigen', hoert: true }, { art: 'ziel', schild: 'Knopf in Outlook' }, { art: 'gewaehlt', ziel: true }, { art: 'satz', text: 'Was heisst das?' }];

test('halten und sprechen: der Satz geht mit dem Gezeigten los, die Antwort wächst an der Insel', () => {
  const r = lauf(GESPROCHEN);
  assert.deepEqual(r.wirkungen, [{ art: 'senden', zug: 1, text: 'Was heisst das?', mitGezeigtem: true, weiter: false }]);
  assert.equal(r.stand.zustand, 'denkt');
  const a = lauf([{ art: 'teil', zug: 1, text: 'Das' }, { art: 'teil', zug: 1, text: 'Das heisst' }], r.stand).stand;
  assert.deepEqual([a.zustand, a.laeuft, a.antwort], ['antwortet', true, 'Das heisst']);
  const f = lauf([{ art: 'zugEnde', zug: 1, zeit: 5 }], a).stand;
  assert.deepEqual([f.zustand, f.laeuft, f.bis], ['antwortet', false, 5 + ANTWORT_MS]);
  // the next question goes on in the same chat, without what was pointed at before
  assert.deepEqual(lauf([{ art: 'eingabe', text: 'Und auf Englisch?' }], f).wirkungen, [{ art: 'senden', zug: 2, text: 'Und auf Englisch?', mitGezeigtem: false, weiter: true, nochmal: true }]);
});

test('der eigene Satz steht über dem ganzen Zug, auch bei der Rückfrage und der Antwort, und geht mit einem Stopp', () => {
  let s = lauf(GESPROCHEN).stand;
  for (const e of [{ art: 'schritt', zug: 1, satz: 'Liest' }, { art: 'teil', zug: 1, text: 'Ich' }, { art: 'handelt', satz: 'Klickt' }, { art: 'fragt', frage: { id: 1 } }, { art: 'frageWeg' }, { art: 'pause' }, { art: 'weiter' }, { art: 'zugEnde', zug: 1 }]) {
    s = lauf([e], s).stand;
    assert.equal(s.gefragt, 'Was heisst das?', e.art);
  }
  assert.equal(lauf([{ art: 'eingabe', text: 'Und jetzt?' }], s).stand.gefragt, 'Und jetzt?');
  assert.equal(lauf([...GESPROCHEN, { art: 'stopp' }]).stand.gefragt, undefined);
  // steering that began in the chat window has no sentence of the island
  assert.equal(lauf([{ art: 'handelt' }, { art: 'fragt', frage: { id: 1 } }]).stand.gefragt, undefined);
});

test('die letzte Antwort: nur was der Bot sagte wird gemerkt, und sie kommt nur in die Ruhe zurück', () => {
  const ende = (...e) => lauf([...GESPROCHEN, ...e]);
  const r = ende({ art: 'teil', zug: 1, text: 'Drei Monate.' }, { art: 'zugEnde', zug: 1, faden: 'f', hinweis: 'H' });
  const [, gemerkt] = r.wirkungen;
  assert.deepEqual(gemerkt, { art: 'merken', antwort: 'Drei Monate.', gefragt: 'Was heisst das?', faden: 'f', imChat: false });
  for (const e of [[{ art: 'teil', zug: 1, text: 'Halb' }, { art: 'zugEnde', zug: 1, fehler: 'Weg.' }], [{ art: 'zugEnde', zug: 1, faden: 'f', imChat: true }], [{ art: 'teil', zug: 1, text: 'Halb' }, { art: 'stopp' }]]) {
    assert.ok(!ende(...e).wirkungen.some((w) => w.art === 'merken'));
  }
  const zu = lauf([{ art: 'zu' }], r.stand).stand;
  const wieder = lauf([{ ...gemerkt, art: 'nochmals', zeit: 7 }], zu).stand;
  assert.deepEqual([wieder.zustand, wieder.laeuft, wieder.antwort, wieder.gefragt, wieder.faden, wieder.bis], ['antwortet', false, 'Drei Monate.', 'Was heisst das?', 'f', 7 + ANTWORT_MS]);
  assert.equal(lauf([{ art: 'eingabe', text: 'Und dann?' }], wieder).wirkungen[0].weiter, true);
  const laeuft = lauf(GESPROCHEN).stand;
  assert.equal(lauf([{ ...gemerkt, art: 'nochmals' }], laeuft).stand, laeuft);
});

test('nichts gesagt oder per Klick gewählt: das Feld geht auf, Tippen und Sprechen gehen beide', () => {
  const still = lauf([{ art: 'zeigen', hoert: true }, { art: 'ziel', schild: 'Text in Word' }, { art: 'gewaehlt', ziel: true }, { art: 'satz', text: ' ' }]).stand;
  assert.deepEqual([still.zustand, still.schild], ['tippt', 'Text in Word']);
  const klick = lauf([{ art: 'zeigen', hoert: false }, { art: 'gewaehlt', ziel: true }]).stand;
  assert.equal(klick.zustand, 'tippt');
  for (const e of [{ art: 'eingabe', text: 'Kürzer bitte' }, { art: 'satz', text: 'Kürzer bitte' }]) assert.equal(lauf([{ art: 'hoert', an: true }, e], klick).wirkungen[0].mitGezeigtem, true);
  assert.deepEqual(lauf([{ art: 'eingabe', text: '  ' }], klick).wirkungen, []);
});

test('auf nichts Erlaubtes gezeigt: der Satz geht ohne Gezeigtes', () => {
  assert.equal(lauf([{ art: 'zeigen', hoert: true }, { art: 'gewaehlt', ziel: false }, { art: 'satz', text: 'Hallo' }]).wirkungen[0].mitGezeigtem, false);
});

test('ein Auftrag: Handeln geht vor, die Rückfrage geht vor Handeln, der Text kommt am Schluss', () => {
  let s = lauf([...GESPROCHEN, { art: 'teil', zug: 1, text: 'Ich schaue.' }, { art: 'handelt', satz: 'Klickt auf «Antworten»' }]).stand;
  assert.deepEqual([s.zustand, s.satz, s.antwort], ['handelt', 'Klickt auf «Antworten»', 'Ich schaue.']);
  s = lauf([{ art: 'fragt', frage: { id: 1 } }, { art: 'teil', zug: 1, text: 'Ich schaue. Darf ich?' }], s).stand;
  assert.deepEqual([s.zustand, s.antwort], ['fragt', 'Ich schaue. Darf ich?']);
  assert.equal(lauf([{ art: 'pause' }], s).stand.zustand, 'fragt');
  s = lauf([{ art: 'frageWeg' }, { art: 'pause' }], s).stand;
  assert.equal(s.zustand, 'pause');
  const w = lauf([{ art: 'weiter' }], s);
  assert.deepEqual([w.stand.zustand, w.wirkungen], ['handelt', [{ art: 'weiter' }]]);
  assert.equal(lauf([{ art: 'steuernEnde' }], w.stand).stand.zustand, 'handelt'); // the turn still writes
  assert.equal(lauf([{ art: 'zugEnde', zug: 1 }], w.stand).stand.antwort, 'Ich schaue. Darf ich?');
});

test('ein Zug aus dem Chat-Fenster, der steuert, zeigt sich auch und endet mit dem Steuern', () => {
  const r = lauf([{ art: 'handelt', satz: 'Öffnet den Rechner' }, { art: 'teil', zug: 1, text: 'x' }, { art: 'zugEnde', zug: 1 }]);
  assert.equal(r.stand.zustand, 'handelt');
  assert.deepEqual(lauf([{ art: 'stopp' }], r.stand).wirkungen, [{ art: 'stoppen', zug: null }]);
  assert.deepEqual([lauf([{ art: 'steuernEnde' }], r.stand).stand.satz], ['Fertig']);
  // it begins while the person points: what the bot does must be seen, what was pointed at goes
  const mitten = lauf([{ art: 'zeigen', hoert: false }, { art: 'handelt', satz: 'Klickt' }]);
  assert.deepEqual([mitten.stand.zustand, mitten.wirkungen], ['handelt', [{ art: 'wegwerfen' }]]);
  // also while the words are still being written down
  for (const reihe of [GESPROCHEN.slice(0, 1), GESPROCHEN.slice(0, 3)]) {
    const frage = lauf([...reihe, { art: 'fragt', frage: { id: 1 } }]);
    assert.deepEqual([frage.stand.zustand, frage.stand.schild, frage.wirkungen], ['fragt', undefined, [{ art: 'wegwerfen' }]]);
  }
});

test('Esc und «Stopp» wirken aus jedem Zustand, danach kommt vom alten Zug nichts mehr', () => {
  const vor = {
    zeigt: [{ art: 'zeigen', hoert: true }],
    tippt: [{ art: 'zeigen' }, { art: 'gewaehlt', ziel: true }],
    hört: GESPROCHEN.slice(0, 3),
    denkt: GESPROCHEN,
    schreibt: [...GESPROCHEN, { art: 'teil', zug: 1, text: 'Das' }],
    handelt: [...GESPROCHEN, { art: 'handelt' }],
    fragt: [...GESPROCHEN, { art: 'handelt' }, { art: 'fragt', frage: { id: 1 } }],
    pause: [...GESPROCHEN, { art: 'handelt' }, { art: 'pause' }],
  };
  for (const [name, reihe] of Object.entries(vor)) for (const art of ['abbruch', 'stopp']) {
    const s = lauf(reihe).stand;
    const war = zugLaeuft(s) && s.gesendet;
    const r = lauf([{ art }], s);
    assert.deepEqual(r.wirkungen, war ? [{ art: 'stoppen', zug: 1 }] : [{ art: 'wegwerfen' }], name);
    assert.equal(r.stand.zustand, war ? 'meldung' : 'ruhe', name);
    for (const spaet of [{ art: 'teil', zug: 1, text: 'zu spät' }, { art: 'zugEnde', zug: 1 }, { art: 'satz', text: 'zu spät' }, { art: 'frageWeg' }]) assert.deepEqual(lauf([spaet], r.stand), { stand: r.stand, wirkungen: [] }, name);
  }
  assert.deepEqual(lauf([{ art: 'stopp' }]), { stand: RUHE, wirkungen: [] });
});

test('nach einem Stopp zählt nur der neue Zug; neben einem, der nicht von der Insel kommt, beginnt keiner', () => {
  const neu = lauf([...GESPROCHEN, { art: 'stopp' }, ...GESPROCHEN]);
  assert.equal(neu.stand.zug, 2);
  assert.equal(lauf([{ art: 'teil', zug: 1, text: 'alt' }], neu.stand).stand.zustand, 'denkt');
  // steering from the chat window, and her own words that are still being written down
  for (const reihe of [[{ art: 'handelt' }], GESPROCHEN.slice(0, 3)]) {
    const s = lauf(reihe).stand;
    const daneben = lauf([{ art: 'zeigen', hoert: true }], s);
    assert.deepEqual([daneben.stand, daneben.wirkungen], [s, [{ art: 'absage' }]]);
  }
});

// ---- «Nein, das andere» ----

const ohneHost = (l) => l.filter((w) => !['halten', 'loslassen'].includes(w.art));
const NEIN = [{ art: 'zeigen', hoert: true }, { art: 'gewaehlt', ziel: true }];
const LAUFEND = {
  denkt: GESPROCHEN,
  schreibt: [...GESPROCHEN, { art: 'teil', zug: 1, text: 'Das' }],
  handelt: [...GESPROCHEN, { art: 'handelt', satz: 'Klickt' }],
  fragt: [...GESPROCHEN, { art: 'handelt' }, { art: 'fragt', frage: { id: 1 } }],
  pause: [...GESPROCHEN, { art: 'handelt' }, { art: 'pause' }],
};

test('Korrektur: aus jedem Zustand stoppt der alte Zug, und der neue geht im selben Gespräch weiter', () => {
  for (const [name, reihe] of Object.entries(LAUFEND)) {
    const r = lauf([...NEIN, { art: 'satz', text: 'Nein, das andere' }], lauf(reihe).stand);
    assert.deepEqual(ohneHost(r.wirkungen), [{ art: 'stoppen', zug: 1, ersetzt: true }, { art: 'senden', zug: 2, text: 'Nein, das andere', mitGezeigtem: true, weiter: true }], name);
    assert.deepEqual([r.stand.zustand, r.stand.zug, r.stand.gefragt, r.stand.daneben], ['denkt', 2, 'Nein, das andere', undefined], name);
    assert.deepEqual(lauf([{ art: 'teil', zug: 1, text: 'alt' }, { art: 'zugEnde', zug: 1 }], r.stand), { stand: r.stand, wirkungen: [] }, name);
  }
});

test('Korrektur ohne ein Wort: der alte Zug läuft weiter, mit allem, was inzwischen kam', () => {
  for (const [name, reihe] of Object.entries(LAUFEND)) {
    const alt = lauf(reihe).stand;
    const r = lauf([...NEIN, { art: 'satz', text: '' }], alt);
    assert.deepEqual([r.stand, ohneHost(r.wirkungen)], [alt, [{ art: 'wegwerfen', nurNeues: true }]], name);
  }
  const alt = lauf(LAUFEND.schreibt).stand;
  const mitten = lauf([NEIN[0], { art: 'teil', zug: 1, text: 'Das heisst' }], alt).stand;
  assert.deepEqual([mitten.zustand, laeuftNoch(mitten, 1), laeuftNoch(mitten, 2)], ['zeigt', true, false]);
  assert.equal(lauf([NEIN[1], { art: 'satz', text: '' }], mitten).stand.antwort, 'Das heisst');
  // the shortcut opens a field: a click beside it goes back too, in an ordinary field it does nothing
  const feld = lauf([{ art: 'zeigen' }, NEIN[1]], alt).stand;
  assert.deepEqual([feld.zustand, lauf([{ art: 'zu' }], feld).stand], ['tippt', alt]);
  const frei = lauf([{ art: 'zeigen' }, NEIN[1]]).stand;
  assert.equal(lauf([{ art: 'zu' }], frei).stand, frei);
});

test('endet der alte Zug, während sie spricht, ist ihr Satz eine Nachfrage und stoppt nichts', () => {
  const mitten = lauf([...NEIN, { art: 'zugEnde', zug: 1, faden: 'f' }], lauf(LAUFEND.schreibt).stand);
  assert.equal(ohneHost(mitten.wirkungen)[0].art, 'merken');
  assert.equal(laeuftNoch(mitten.stand, 1), false);
  assert.deepEqual(ohneHost(lauf([{ art: 'satz', text: 'Und jetzt?' }], mitten.stand).wirkungen).map((w) => [w.art, w.weiter]), [['senden', true]]);
  const still = lauf([{ art: 'satz', text: '', zeit: 9 }], mitten.stand).stand;
  assert.deepEqual([still.zustand, still.antwort, still.bis], ['antwortet', 'Das', 9 + ANTWORT_MS]);
  assert.deepEqual(ohneHost(lauf([{ art: 'abbruch' }], mitten.stand).wirkungen), [{ art: 'wegwerfen' }]);
});

test('solange sie zeigt, hält die Steuerung still; losgelassen wird immer, und erst nach dem Stopp', () => {
  const arten = (l) => l.map((w) => w.art);
  for (const reihe of Object.values(LAUFEND)) {
    const alt = lauf(reihe).stand;
    const zeigt = lauf([NEIN[0]], alt);
    assert.deepEqual(arten(zeigt.wirkungen), ['halten']);
    for (const [weg, was] of [
      [[NEIN[1], { art: 'satz', text: 'Nein' }], ['stoppen', 'senden', 'loslassen']], [[NEIN[1], { art: 'satz', text: '' }], ['wegwerfen', 'loslassen']],
      [[{ art: 'abbruch' }], ['wegwerfen', 'stoppen', 'loslassen']], [[{ art: 'zugEnde', zug: 1, hinweis: 'x' }], ['loslassen']],
    ]) assert.deepEqual(arten(lauf(weg, zeigt.stand).wirkungen).filter((a) => a !== 'merken'), was);
  }
  assert.deepEqual(arten(lauf([NEIN[0]]).wirkungen), []);
});

test('die Seite ist weg: mit Gespräch bleibt der Weg dorthin stehen, das Angefangene gilt nicht als Antwort', () => {
  const an = lauf([{ art: 'abgegeben', zug: 1, satz: 'Die Antwort steht im Chat', faden: 'f' }], lauf(LAUFEND.schreibt).stand);
  assert.deepEqual([an.stand.zustand, an.stand.antwort, an.stand.faden, an.stand.imChat, an.wirkungen], ['antwortet', 'Die Antwort steht im Chat', 'f', true, []]);
  assert.equal(lauf([{ art: 'abgegeben', zug: 1, satz: 'x' }], lauf(LAUFEND.schreibt).stand).stand.zustand, 'meldung');
});

test('der Weg in den Chat nennt die Antwort, auch wenn sie nochmals geholt wird', () => {
  const r = lauf([{ art: 'teil', zug: 1, text: 'x' }, { art: 'zugEnde', zug: 1, faden: 'f', nachricht: 'n' }], lauf(GESPROCHEN).stand);
  assert.deepEqual([r.stand.nachricht, r.wirkungen[0].nachricht], ['n', 'n']);
  assert.equal(lauf([{ art: 'nochmals', antwort: 'x', faden: 'f', nachricht: 'n' }]).stand.nachricht, 'n');
});

test('Esc und Stopp während der Korrektur beenden beides', () => {
  for (const reihe of Object.values(LAUFEND)) for (const n of [1, 2]) for (const art of ['abbruch', 'stopp']) {
    const r = lauf([...NEIN.slice(0, n), { art }], lauf(reihe).stand);
    assert.deepEqual([r.stand.satz, ohneHost(r.wirkungen)], ['Gestoppt', [{ art: 'wegwerfen' }, { art: 'stoppen', zug: 1 }]]);
    assert.deepEqual(lauf([{ art }], r.stand), { stand: r.stand, wirkungen: [] });
  }
});

test('Meldungen und fertige Antworten gehen von selbst, eine Antwort unter dem Zeiger bleibt', () => {
  const f = lauf([...GESPROCHEN, { art: 'handelt', satz: 'Klickt' }, { art: 'zugEnde', zug: 1, zeit: 10 }]).stand;
  assert.deepEqual([f.zustand, f.satz], ['meldung', 'Fertig']);
  assert.equal(lauf([{ art: 'takt', zeit: 9 + MELDUNG_MS }], f).stand.zustand, 'meldung');
  assert.equal(lauf([{ art: 'takt', zeit: 10 + MELDUNG_MS }], f).stand.zustand, 'ruhe');
  const schlecht = lauf([...GESPROCHEN, { art: 'teil', zug: 1, text: 'Halb' }, { art: 'zugEnde', zug: 1, fehler: 'Keine Verbindung.', faden: 'f' }]).stand;
  assert.deepEqual([schlecht.fehler, schlecht.antwort, schlecht.faden, gesichtFuer(schlecht)], [true, 'Halb\n\nKeine Verbindung.', 'f', 'fehler']);
  const a = lauf([...GESPROCHEN, { art: 'teil', zug: 1, text: 'Ja.' }, { art: 'zugEnde', zug: 1 }, { art: 'drin', an: true }]).stand;
  assert.equal(lauf([{ art: 'takt', zeit: 1e9 }], a).stand.zustand, 'antwortet');
  assert.equal(lauf([{ art: 'drin', an: false, zeit: 5 }, { art: 'takt', zeit: 5 + ANTWORT_MS }], a).stand.zustand, 'ruhe');
  assert.equal(lauf([{ art: 'zu' }], a).stand.zustand, 'ruhe');
});

test('jeder Zustand steht mindestens 400 ms, ausser Rückfrage und was die Person selbst tut', () => {
  const z = (zustand) => ({ zustand });
  assert.equal(wannZeigen(z('denkt'), z('handelt'), 1000, 1100), MINDESTENS_MS - 100);
  assert.equal(wannZeigen(z('denkt'), z('handelt'), 1000, 2000), 0);
  assert.equal(wannZeigen(z('handelt'), z('handelt'), 1000, 1001), 0); // only the sentence changes
  for (const neu of ['fragt', 'zeigt', 'tippt', 'ruhe', 'meldung']) assert.equal(wannZeigen(z('handelt'), z(neu), 1000, 1001), 0, neu);
});

test('nur sprechen: die Taste zeigt nichts an, bis sie lang genug gehalten ist; die rechte Maustaste bricht beide Wege ab', () => {
  const g = createGeste();
  g.nurSprechen = true;
  assert.deepEqual(arten(spielen([['runter', 0], ['takt', 300], ['hoch', 900, P]], g).aus), ['aufnahme', 'sprechen', 'gesprochen']);
  assert.deepEqual(arten(spielen([['runter', 2000], ['hoch', 2900, P]], g).aus), ['aufnahme', 'sprechen', 'gesprochen']);
  const h = spielen([['runter', 0], ['takt', 300], ['rechteTaste', 400], ['hoch', 500, P]]);
  assert.deepEqual(arten(h.aus), ['aufnahme', 'zeigen', 'abbruch']);
  assert.ok(h.g.ruht);
});

// ---- the whole way, with a pretend Electron, helper and voice ----

const Module = require('node:module');
const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));

function aufbau(o = {}) {
  const w = { rahmen: [], fenster: [], stimme: [], auftraege: [], schirme: [], log: [], rufe: [], kurz: new Map(), absagen: 0, an: { zeigen: true, sprechen: false }, maus: { x: 100, y: 100 } };
  class Fenster {
    constructor(opt) { this.o = opt; this.da = false; this.weg = false; this.durch = true; w.fenster.push(this); this.webContents = { on() {}, send: (_k, d) => w.rahmen.push(d) }; }
    loadFile() {} setBounds() {} setIgnoreMouseEvents(an) { this.durch = an; } showInactive() { this.da = true; } hide() { this.da = false; }
    isDestroyed() { return this.weg; } destroy() { this.weg = true; } getNativeWindowHandle() { const b = Buffer.alloc(8); b.writeBigInt64LE(77n); return b; }
  }
  const bild = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
  const electron = {
    BrowserWindow: Fenster,
    globalShortcut: { register: (k, f) => { w.kurz.set(k, f); return true; }, unregister: (k) => w.kurz.delete(k), isRegistered: (k) => w.kurz.has(k) },
    screen: { getPrimaryDisplay: () => bild, getDisplayNearestPoint: (p) => (p.x < 1920 ? bild : { id: 2, bounds: { x: 1920, y: 0, width: 1920, height: 1080 } }), getCursorScreenPoint: () => ({ ...w.maus }), dipToScreenPoint: (p) => p, dipToScreenRect: (_f, r) => r, screenToDipRect: (_f, r) => r },
  };
  const alt = Module._load;
  Module._load = function laden(name, ...rest) { return name === 'electron' ? electron : alt.call(this, name, ...rest); };
  delete require.cache[require.resolve('./zeigen')];
  const { createZeigen, gezeigtTeile } = require('./zeigen');
  Module._load = alt;
  let s = RUHE;
  w.melden = (e) => { const r = schritt(s, { zeit: Date.now(), ...e }); s = r.stand; for (const x of r.wirkungen) w.zeigen.wirkung(x); };
  w.stand = () => s;
  const wert = { programm: 'excel', rolle: 'feld', name: 'GEHEIM', text: 'GEHEIM', bild: null };
  const helfer = {
    ruf: async (b) => {
      w.rufe.push(b);
      if (b === 'unter') return o.unter || { fenster: { id: '5', programm: 'excel' }, geschuetzt: false, element: { id: 'e1', rolle: 'feld', x: 90, y: 90, breite: 50, hoehe: 20 } };
      if (o.nehmen) await o.nehmen;
      return wert;
    },
    beenden() { w.beendet = true; },
  };
  w.teile = gezeigtTeile;
  w.zeigen = createZeigen({
    fensterOptionen: (x) => x, fensterSichern() {}, helferBauen: () => helfer, fenster: () => [], melden: w.melden, stand: w.stand,
    stimme: { frei: () => true, start: () => w.stimme.push('start'), senden: () => w.stimme.push('senden'), weg: () => w.stimme.push('weg') },
    an: () => w.an, farbe: () => '1,2,3', vor() {}, schirm: (id) => w.schirme.push(id), absage: () => { w.absagen++; }, abschicken: (a) => w.auftraege.push(a), log: (z) => w.log.push(z),
  });
  w.zeigen.schalten();
  w.maske = () => w.fenster[0];
  return w;
}

test('halten, zeigen, loslassen, sprechen: der Satz geht mit einer Kennung, das Gezeigte bleibt hier und ist einmal abholbar', async () => {
  const w = aufbau();
  try {
    assert.equal(w.zeigen.runter(), true);
    await schlafen(400);
    assert.equal(w.stand().zustand, 'zeigt');
    assert.equal(w.stand().schild, 'Feld in Excel');
    assert.equal(w.maske().durch, false);
    assert.deepEqual({ ...w.rahmen.at(-1) }, { x: 90, y: 90, breite: 50, hoehe: 20, art: 'element', farbe: '1,2,3' });
    w.zeigen.eingabe('hoch');
    assert.equal(w.maske().durch, true);
    assert.equal(w.stand().zustand, 'denkt');
    assert.deepEqual(w.stimme, ['start', 'senden']);
    w.zeigen.satz('Was ist das?');
    await schlafen(20);
    const [a] = w.auftraege;
    assert.equal(a.text, 'Was ist das?');
    assert.doesNotMatch(JSON.stringify([w.auftraege, w.log, w.stand(), w.rahmen]), /GEHEIM/);
    assert.equal(w.zeigen.holen('x'), null);
    const { ergebnis, ort } = w.zeigen.holen(a.gezeigt);
    assert.equal(ergebnis.gezeigt.text, 'GEHEIM');
    assert.deepEqual(ort, { fenster: '5', x: 90, y: 90, breite: 50, hoehe: 20 });
    assert.equal(w.zeigen.holen(a.gezeigt), null);
    assert.equal(w.zeigen.ungesehen(1), false);
  } finally { w.zeigen.aus(); }
});

test('holt niemand das Gezeigte, weiss es die Insel am Ende des Zugs, und es ist weg; ein Stopp räumt es sofort weg', async () => {
  const w = aufbau();
  const fragen = async () => {
    w.zeigen.kurzbefehl();
    w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch');
    w.melden({ art: 'eingabe', text: 'Was ist das?' });
    await schlafen(20);
    return w.auftraege.at(-1);
  };
  try {
    const a = await fragen();
    assert.equal(w.zeigen.ungesehen(a.zug + 1), false);
    assert.equal(w.zeigen.ungesehen(a.zug), true);
    assert.equal(w.zeigen.holen(a.gezeigt), null);
    w.melden({ art: 'stopp' });
    await schlafen(5);
    const b = await fragen();
    w.zeigen.wirkung({ art: 'stoppen', zug: b.zug });
    assert.equal(w.zeigen.nehmen(b.zug, b.gezeigt), null);
    assert.equal(w.zeigen.holen(b.gezeigt), null);
    // For the cloud: only the running turn's own, once
    w.melden({ art: 'stopp' });
    await schlafen(5);
    const c = await fragen();
    assert.equal(w.zeigen.nehmen(c.zug + 1, c.gezeigt), null);
    assert.equal(w.zeigen.nehmen(c.zug, b.gezeigt), null);
    assert.equal(w.zeigen.nehmen(c.zug, c.gezeigt).ergebnis.gezeigt.text, 'GEHEIM');
    assert.equal(w.zeigen.nehmen(c.zug, c.gezeigt), null);
    assert.equal(w.zeigen.ungesehen(c.zug), false);
    // Begun on this computer, moved on to the cloud: each gets it once, and the end of the turn clears it
    for (const inDieCloud of [true, false]) {
      w.melden({ art: 'stopp' });
      await schlafen(5);
      const d = await fragen();
      assert.equal(w.zeigen.holen(d.gezeigt).ergebnis.gezeigt.text, 'GEHEIM');
      assert.equal(w.zeigen.holen(d.gezeigt), null);
      if (inDieCloud) assert.equal(w.zeigen.nehmen(d.zug, d.gezeigt).ergebnis.gezeigt.text, 'GEHEIM');
      else assert.equal(w.zeigen.ungesehen(d.zug), false);
      assert.equal(w.zeigen.nehmen(d.zug, d.gezeigt), null);
      assert.equal(w.zeigen.holen(d.gezeigt), null);
    }
  } finally { w.zeigen.aus(); }
});

test('an den Connector gehen nur die Teile, kein Satz für das Modell', () => {
  const { teile, zeigen } = aufbau();
  zeigen.aus();
  assert.deepEqual(teile({ programm: 'winword', rolle: 'absatz', name: '', text: 'Kündigungsfrist', bild: { daten: 'QQ==', mime: 'image/jpeg', breite: 1 }, mehr: 'x' }),
    { ok: true, gezeigt: { programm: 'Word', rolle: 'absatz', name: '', text: 'Kündigungsfrist' }, bild: { data: 'QQ==', mimeType: 'image/jpeg' } });
  assert.deepEqual(teile({ bild: null }), { ok: true, gezeigt: { programm: '', rolle: '', name: '', text: '' } });
});

test('eine Frage aus der offenen Insel ist ein Zug mit ihrem Bot, neben einem laufenden beginnt keiner', () => {
  const r = lauf([{ art: 'frage', text: ' Was steht an? ', bot: 'b2' }]);
  assert.deepEqual(r.wirkungen, [{ art: 'senden', zug: 1, text: 'Was steht an?', mitGezeigtem: false, weiter: false, bot: 'b2' }]);
  assert.deepEqual(lauf([{ art: 'frage', text: 'x', bot: null }], r.stand), { stand: r.stand, wirkungen: [{ art: 'absage' }] });
});

test('was der Bot gerade tut, steht in der Zeile, die Worte darunter bleiben stehen', () => {
  let s = lauf([...GESPROCHEN, { art: 'schritt', zug: 1, satz: 'Liest Mails' }]).stand;
  assert.deepEqual([s.zustand, s.satz], ['denkt', 'Liest Mails']);
  s = lauf([{ art: 'teil', zug: 1, text: 'Ich schaue nach.' }, { art: 'schritt', zug: 1, satz: 'Sucht' }, { art: 'teil', zug: 1, text: '' }], s).stand;
  assert.deepEqual([s.zustand, s.satz, s.antwort], ['antwortet', 'Sucht', 'Ich schaue nach.']);
  s = lauf([{ art: 'handelt', satz: 'Klickt' }, { art: 'schritt', zug: 1, satz: 'Computer steuern' }], s).stand;
  assert.equal(s.satz, 'Klickt');
});

test('am Ende: was im Chat wartet, führt dorthin, auch ohne Worte', () => {
  const s = lauf([...GESPROCHEN, { art: 'zugEnde', zug: 1, faden: 'f', imChat: true, hinweis: 'H' }]).stand;
  assert.deepEqual([s.zustand, s.faden, s.imChat, s.antwort, s.hinweis], ['antwortet', 'f', true, 'Im Chat wartet etwas auf dich.', 'H']);
});

test('Kurzbefehl, Klick, tippen; Esc ist nur während des Zeigens belegt', async () => {
  const w = aufbau();
  try {
    w.kurz.get('Control+Alt+Z')();
    await schlafen(60);
    assert.ok(w.kurz.has('Escape'));
    w.zeigen.eingabe('mausRunter');
    w.zeigen.eingabe('mausHoch');
    assert.ok(!w.kurz.has('Escape'));
    assert.equal(w.stand().zustand, 'tippt');
    w.melden({ art: 'eingabe', text: 'Erklär mir das' });
    await schlafen(20);
    assert.ok(w.auftraege[0].gezeigt);
    assert.deepEqual(w.stimme, []);
  } finally { w.zeigen.aus(); }
  assert.equal(w.kurz.size, 0);
  assert.equal(w.beendet, true);
});

test('Esc, Stopp auf der Insel und ein laufender Zug: nichts wird behalten, nichts geht raus', async () => {
  let fertig;
  const w = aufbau({ nehmen: new Promise((r) => { fertig = r; }) });
  try {
    w.zeigen.kurzbefehl();
    w.zeigen.eingabe('esc');
    assert.equal(w.stand().zustand, 'ruhe');
    w.zeigen.runter();
    await schlafen(320);
    w.melden({ art: 'stopp' });
    assert.equal(w.stimme.at(-1), 'weg');
    w.zeigen.eingabe('hoch');
    assert.ok(w.zeigen.ruht);
    // stopped while the helper still reads
    w.zeigen.kurzbefehl();
    w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch');
    w.melden({ art: 'eingabe', text: 'Was ist das?' });
    w.melden({ art: 'stopp' });
    fertig();
    await schlafen(20);
    assert.deepEqual(w.auftraege, []);
  } finally { w.zeigen.aus(); }
});

const klick = (w) => { w.zeigen.kurzbefehl(); w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch'); };
const text = async (w, t) => { w.melden({ art: 'eingabe', text: t }); await schlafen(20); return w.auftraege.at(-1); };

test('Korrektur: das alte Gezeigte bleibt abholbar, bis ihr Satz da ist, dann gilt nur das neue', async () => {
  const w = aufbau();
  try {
    klick(w);
    const a = await text(w, 'Was ist das?');
    klick(w);
    assert.equal(w.absagen, 0);
    w.melden({ art: 'zu' });
    assert.equal(w.stand().zug, a.zug);
    assert.ok(w.zeigen.holen(a.gezeigt)); // the turn went on and fetches it now
    klick(w);
    const b = await text(w, 'Nein, das andere');
    assert.deepEqual([b.zug, b.weiter, w.auftraege.length], [a.zug + 1, true, 2]);
    assert.equal(w.zeigen.holen(a.gezeigt), null);
    assert.ok(w.zeigen.nehmen(b.zug, b.gezeigt));
  } finally { w.zeigen.aus(); }
});

test('Korrektur, während das alte noch gelesen wird: der alte Zug geht trotzdem hinaus', async () => {
  let fertig;
  const w = aufbau({ nehmen: new Promise((r) => { fertig = r; }) });
  try {
    klick(w);
    w.melden({ art: 'eingabe', text: 'Was ist das?' });
    w.zeigen.kurzbefehl();
    fertig();
    await schlafen(20);
    assert.deepEqual(w.auftraege.map((x) => x.text), ['Was ist das?']);
  } finally { w.zeigen.aus(); }
});

test('eine Nachfrage zur offenen Antwort nimmt das Gezeigte genau einmal mit; ist die Antwort weg, nie mehr', async () => {
  const w = aufbau();
  const ende = (a) => { w.melden({ art: 'teil', zug: a.zug, text: 'Das.' }); w.zeigen.ungesehen(a.zug); w.melden({ art: 'zugEnde', zug: a.zug }); };
  try {
    klick(w);
    const a = await text(w, 'Was ist das?');
    w.zeigen.holen(a.gezeigt);
    ende(a);
    const b = await text(w, 'Kürzer bitte');
    assert.ok(b.gezeigt && b.gezeigt !== a.gezeigt);
    const g = w.zeigen.holen(b.gezeigt);
    assert.equal(g.ergebnis.gezeigt.text, 'GEHEIM');
    assert.ok(g.ort);
    ende(b);
    assert.equal((await text(w, 'Noch kürzer')).gezeigt, null);
    // closed in between (zug.js calls `vergessen`), stopped, or another question from the open island
    for (const weg of [() => w.zeigen.vergessen(), () => w.zeigen.wirkung({ art: 'stoppen', zug: 1 })]) {
      w.melden({ art: 'stopp' });
      klick(w);
      const c = await text(w, 'Was ist das?');
      ende(c);
      weg();
      assert.equal((await text(w, 'Kürzer bitte')).gezeigt, null);
    }
    w.melden({ art: 'stopp' });
    klick(w);
    ende(await text(w, 'Was ist das?'));
    w.melden({ art: 'frage', text: 'Was steht an?', bot: 'b2' });
    await schlafen(20);
    assert.equal(w.auftraege.at(-1).gezeigt, null);
    assert.doesNotMatch(JSON.stringify([w.auftraege, w.log, w.stand()]), /GEHEIM/);
  } finally { w.zeigen.aus(); }
});

test('zeigt sie auf dem zweiten Bildschirm, erfährt es die Insel, auch wenn der Zeiger erst dorthin wandert', async () => {
  const w = aufbau();
  try {
    w.zeigen.kurzbefehl();
    assert.deepEqual(w.schirme, [1]);
    w.maus = { x: 2500, y: 300 };
    await schlafen(60);
    assert.deepEqual(w.schirme, [1, 2]);
    w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch');
    await text(w, 'Was ist das?');
    assert.deepEqual(w.schirme, [1, 2]);
  } finally { w.zeigen.aus(); }
});

test('Geschütztes: kein Rahmen, das Schild sagt es, der Satz geht ohne Gezeigtes', async () => {
  const w = aufbau({ unter: { fenster: { id: '5', programm: 'keepassxc' }, geschuetzt: false, element: null } });
  try {
    w.zeigen.kurzbefehl();
    await schlafen(80);
    assert.equal(w.stand().schild, 'Geschützt, bleibt hier');
    assert.ok(w.rahmen.every((r) => r === null));
    w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch');
    w.melden({ art: 'eingabe', text: 'Was ist das?' });
    await schlafen(20);
    assert.deepEqual(w.auftraege.map((a) => [a.gezeigt, a.geschuetzt]), [[null, true]]);
    assert.ok(!w.rufe.includes('gezeigtes'));
  } finally { w.zeigen.aus(); }
});

test('Zeigen aus, «Computer steuern» an: die Taste spricht nur; beides aus: sie gehört dem Diktat', async () => {
  const w = aufbau();
  try {
    w.an = { zeigen: false, sprechen: true };
    w.zeigen.schalten();
    w.zeigen.runter();
    await schlafen(320);
    assert.equal(w.stand().zustand, 'zeigt');
    w.zeigen.eingabe('hoch');
    w.zeigen.satz('Öffne den Rechner');
    await schlafen(10);
    assert.deepEqual(w.auftraege.map((a) => [a.text, a.gezeigt]), [['Öffne den Rechner', null]]);
    assert.deepEqual(w.rufe, []);
    w.an = { zeigen: false, sprechen: false };
    w.melden({ art: 'abgegeben', zug: 1, satz: 'Geht an SPACE Bot' });
    assert.equal(w.zeigen.runter(), false);
  } finally { w.zeigen.aus(); }
});

test('weiter zeigen, während eine Antwort steht, gehört zum selben Gespräch', () => {
  let s = { zustand: 'antwortet', laeuft: false, zug: 3, antwort: 'x', bis: 1 };
  const lauf = (e) => { const r = schritt(s, { zeit: 0, ...e }); s = r.stand; return r.wirkungen; };
  lauf({ art: 'zeigen', hoert: true });
  lauf({ art: 'gewaehlt', ziel: true });
  assert.deepEqual(lauf({ art: 'satz', text: 'Und das?' }), [{ art: 'senden', zug: 4, text: 'Und das?', mitGezeigtem: true, weiter: true }]);
});

// ---- the server's yes goes while she points (insel/frei.js → an().zeigen) ----

test('the permission goes in the middle of pointing: frame, key and helper are gone, a click takes nothing', async () => {
  const w = aufbau();
  assert.ok(w.kurz.has(GESTE.kurzbefehl));
  w.zeigen.kurzbefehl();
  await schlafen(60);
  assert.equal(w.stand().zustand, 'zeigt');
  assert.equal(w.maske().da, true);
  w.an = { zeigen: false, sprechen: false };
  w.zeigen.schalten();
  assert.equal(w.stand().zustand, 'ruhe');
  assert.deepEqual([...w.kurz.keys()], []);
  assert.deepEqual([w.maske().weg, w.beendet], [true, true]);
  const rufe = w.rufe.length;
  w.zeigen.kurzbefehl();
  assert.equal(w.zeigen.runter(), false);
  assert.equal(w.zeigen.eingabe('mausRunter'), false);
  await schlafen(60);
  assert.deepEqual([w.rufe.length, w.auftraege.length, w.stand().zustand, w.fenster.length], [rufe, 0, 'ruhe', 1]);
});

test('the permission goes while the place is being read: her words about it go nowhere either', async () => {
  let fertig;
  const w = aufbau({ nehmen: new Promise((r) => { fertig = r; }) });
  w.zeigen.kurzbefehl();
  await schlafen(60);
  w.zeigen.eingabe('mausRunter'); w.zeigen.eingabe('mausHoch');
  await schlafen(20);
  assert.equal(w.stand().zustand, 'tippt');
  w.melden({ art: 'eingabe', text: 'Was ist das?' });
  w.an = { zeigen: false, sprechen: false };
  fertig();
  await schlafen(20);
  assert.equal(w.auftraege.length, 0);
  assert.equal(w.zeigen.holen('k'), null);
});
