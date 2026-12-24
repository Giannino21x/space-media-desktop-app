// node --test insel/zeigen.test.js — the gesture (geste.js) and the states (zustand.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { GESTE, createGeste, createRahmenwahl } = require('./geste');
const { ANTWORT_MS, MELDUNG_MS, MINDESTENS_MS, RUHE, schritt, wannZeigen, zugLaeuft } = require('./zustand');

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
  assert.deepEqual(arten(spielen([['runter', 0], ['takt', 300], ['mausRunter', 310, P], ['hoch', 900, P]], g).aus), ['aufnahme', 'gesprochen']);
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
  assert.deepEqual(lauf([{ art: 'eingabe', text: 'Und auf Englisch?' }], f).wirkungen, [{ art: 'senden', zug: 2, text: 'Und auf Englisch?', mitGezeigtem: false, weiter: true }]);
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

test('nach einem Stopp zählt nur der neue Zug, und neben einem laufenden beginnt keiner', () => {
  const neu = lauf([...GESPROCHEN, { art: 'stopp' }, ...GESPROCHEN]);
  assert.equal(neu.stand.zug, 2);
  assert.equal(lauf([{ art: 'teil', zug: 1, text: 'alt' }], neu.stand).stand.zustand, 'denkt');
  const daneben = lauf([{ art: 'zeigen', hoert: true }], neu.stand);
  assert.deepEqual([daneben.stand, daneben.wirkungen], [neu.stand, [{ art: 'absage' }]]);
});

test('Meldungen und fertige Antworten gehen von selbst, eine Antwort unter dem Zeiger bleibt', () => {
  const f = lauf([...GESPROCHEN, { art: 'zugEnde', zug: 1, zeit: 10 }]).stand;
  assert.deepEqual([f.zustand, f.satz], ['meldung', 'Fertig']);
  assert.equal(lauf([{ art: 'takt', zeit: 9 + MELDUNG_MS }], f).stand.zustand, 'meldung');
  assert.equal(lauf([{ art: 'takt', zeit: 10 + MELDUNG_MS }], f).stand.zustand, 'ruhe');
  assert.equal(lauf([...GESPROCHEN, { art: 'zugEnde', zug: 1, fehler: 'Keine Verbindung.' }]).stand.art, 'fehler');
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
