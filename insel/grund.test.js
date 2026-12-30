const test = require('node:test');
const assert = require('node:assert/strict');
const { KEINE_ANTWORT, absageImText, grundFuer } = require('./grund');
const { schritt } = require('./zustand');

const JETZT = new Date(2026, 11, 30, 22, 0).getTime();
const AB = new Date(2026, 11, 31, 20, 0).getTime();

test('Limit erreicht: ein Satz mit Abo, Limit, Zeitpunkt und dem, was hilft', () => {
  const ganz = 'Dein Claude-Abo hat sein Wochenlimit erreicht. Es geht wieder am 31.12. um 20:00, oder wähl eine andere KI.';
  for (const m of [
    { fehler: `Claude AI weekly limit reached|${AB / 1000}` },
    { fehler: "You've hit your weekly limit · resets Dec 31, 8pm (Europe/Zurich)" },
    { fehler: 'Dein Claude-Abo hat sein Wochenlimit erreicht.', wiederAb: AB },
    { fehler: 'Dein Claude-Abo hat sein Wochenlimit erreicht.', code: 'abo_limit', wiederAb: new Date(AB).toISOString() },
  ]) assert.deepEqual(grundFuer(m, JETZT), { art: 'limit', ki: true, satz: ganz }, JSON.stringify(m));
  // As the web app says it today (lib/connector/translate.ts)
  assert.equal(
    grundFuer({ fehler: 'Dein Claude-Abo hat das Nutzungslimit erreicht. Es setzt sich am Do, 20:00 zurück. Schalte unter Einstellungen → Verbindungen dein KI-Abo aus, um jetzt weiterzuarbeiten.' }, JETZT).satz,
    'Dein Claude-Abo hat sein Nutzungslimit erreicht. Es geht wieder am Donnerstag um 20:00, oder wähl eine andere KI.',
  );
  assert.equal(grundFuer({ fehler: '5-hour limit reached ∙ resets 11pm' }, JETZT).satz, 'Dein KI-Abo hat sein 5-Stunden-Limit erreicht. Es geht wieder um 23:00, oder wähl eine andere KI.');
  // Nobody said when, or it is over: no wrong time
  assert.equal(grundFuer({ code: 'abo_limit' }, JETZT).satz, 'Dein KI-Abo hat sein Nutzungslimit erreicht. Wähl eine andere KI, dann geht es gleich weiter.');
  assert.doesNotMatch(grundFuer({ fehler: 'usage limit reached', wiederAb: JETZT - 1000 }, JETZT).satz, /geht wieder/);
});

test('nicht angemeldet, Computer aus, Netz weg: der Satz bleibt stehen, der Knopf nur, wo eine andere KI hilft', () => {
  assert.deepEqual(grundFuer({ fehler: 'Claude ist auf deinem Computer nicht angemeldet. Öffne ein Terminal.' }), { art: 'anmelden', ki: true, satz: 'Dein Claude-Abo ist auf dem Computer nicht angemeldet. Melde dich an oder wähl eine andere KI.' });
  const aus = 'Dein Computer mit dem KI-Abo ist aus. Öffne dort die SPACE Engine, dann antworte ich.';
  assert.deepEqual(grundFuer({ fehler: aus }), { art: 'rechner', ki: true, satz: aus });
  assert.deepEqual(grundFuer({ fehler: 'Keine Verbindung. Versuch es nochmals.' }), { art: 'anderes', ki: false, satz: 'Keine Verbindung. Versuch es nochmals.' });
  // Something came that is no text: never silence
  assert.equal(grundFuer({ fehler: { code: 1 } }).satz, KEINE_ANTWORT);
  assert.equal(grundFuer({ fehler: '' }), null);
});

test('Claude Codes eigener Satz als Antwort ist eine Absage, ein Bot, der über Limits schreibt, nicht', () => {
  assert.equal(absageImText("You've hit your weekly limit · resets 8pm").art, 'limit');
  assert.equal(absageImText('Das Wochenlimit deiner Kreditkarte ist erreicht.'), null);
  assert.equal(absageImText('Der Vertrag nennt ein usage limit von 5 GB.'), null);
});

const lauf = (folge, stand = { zustand: 'ruhe' }) => folge.reduce((s, e) => schritt(s, { zeit: JETZT, ...e }).stand, stand);
const GEFRAGT = [{ art: 'frage', text: 'Öffne den Rechner' }];

test('ein abgelehnter Zug steht da, bis die Person ihn wegnimmt', () => {
  const limit = grundFuer({ fehler: 'Claude AI weekly limit reached' }, JETZT);
  const s = lauf([...GEFRAGT, { art: 'zugEnde', zug: 1, fehler: limit.satz, ki: true, faden: 'f' }]);
  assert.deepEqual({ ...s }, { zustand: 'antwortet', laeuft: false, zug: 1, antwort: limit.satz, gefragt: s.gefragt, bis: null, fehler: true, ki: true, faden: 'f', imChat: false });
  // Time and the pointer do not fold it, «Schliessen» does
  assert.equal(lauf([{ art: 'takt', zeit: JETZT + 3_600_000 }, { art: 'drin', an: true }, { art: 'drin', an: false }, { art: 'takt', zeit: JETZT + 7_200_000 }], s).antwort, limit.satz);
  assert.equal(lauf([{ art: 'zu' }], s).zustand, 'ruhe');
  assert.equal(lauf([{ art: 'eingabe', text: 'Nochmals' }], s).zustand, 'denkt');
});

test('eine Absage kommt aus jedem Zustand eines laufenden Zugs an', () => {
  const frage = { art: 'fragt', frage: { id: 1, art: 'senden' } };
  for (const davor of [[], [{ art: 'schritt', zug: 1, satz: 'Sucht' }], [{ art: 'teil', zug: 1, text: 'Ich schaue.' }], [{ art: 'handelt', satz: 'Klickt' }], [{ art: 'handelt', satz: 'Klickt' }, { art: 'pause' }], [{ art: 'handelt', satz: 'Klickt' }, frage], [{ art: 'handelt', satz: 'Klickt' }, frage, { art: 'frageWeg' }], [{ art: 'handelt', satz: 'x' }, { art: 'steuernEnde' }]]) {
    const s = lauf([...GEFRAGT, ...davor, { art: 'zugEnde', zug: 1, fehler: 'Limit erreicht' }]);
    assert.ok(s.zustand === 'antwortet' && s.fehler && s.antwort.endsWith('Limit erreicht') && s.bis === null, JSON.stringify(davor));
  }
});

test('ein Zug, der ohne ein Wort endet, ist nicht «Fertig», ausser er hat am Computer gearbeitet', () => {
  const s = lauf([...GEFRAGT, { art: 'zugEnde', zug: 1, faden: 'f' }]);
  assert.ok(s.zustand === 'antwortet' && s.fehler && s.antwort === KEINE_ANTWORT);
  assert.equal(lauf([...GEFRAGT, { art: 'handelt', satz: 'Klickt' }, { art: 'zugEnde', zug: 1 }]).satz, 'Fertig');
});
