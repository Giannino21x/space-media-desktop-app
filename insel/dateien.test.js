// node --test insel/dateien.test.js: who holds the files of a question, when they come back and when they are gone
const test = require('node:test');
const assert = require('node:assert/strict');
const { GANZ_MS, LEBT_MS, STILL_MS, createDateien } = require('./dateien');

const MIN = 60_000;
const ICH = 'p1|firmaA';

function aufbau() {
  let zeit = 1_000_000;
  const uhren = new Map();
  let nr = 0;
  const weg = []; const fristen = []; const log = [];
  let verfallen = 0;
  const d = createDateien({
    jetzt: () => zeit,
    warten: (f, ms) => { uhren.set(++nr, { f, um: zeit + ms }); return nr; },
    ohne: (n) => uhren.delete(n),
    verfallen: () => { verfallen++; }, frist: (zug) => fristen.push(zug), aufraeumen: (k) => weg.push(...k), log: (z) => log.push(z),
  });
  d.besitzerSetzen(ICH);
  const vor = (ms) => {
    for (const ende = zeit + ms; ;) {
      const [n, u] = [...uhren].sort((a, b) => a[1].um - b[1].um)[0] || [];
      if (!n || u.um > ende) { zeit = ende; return; }
      uhren.delete(n);
      zeit = Math.max(zeit, u.um);
      u.f();
    }
  };
  const dazu = (name, bytes = 10) => d.dazu({ runde: d.stand().runde, name, type: 'application/pdf', daten: new Uint8Array(bytes).fill(7).buffer });
  const kennungen = () => d.stand().dateien.map((x) => x.kennung);
  const namen = () => d.stand().dateien.map((x) => x.name);
  const los = (zug, bot = 'ada', text = 'Welche Frist?') => d.zuteilen({ zug, kennungen: kennungen(), text, bot });
  return { d, vor, dazu, kennungen, namen, los, weg, fristen, log, get verfallen() { return verfallen; } };
}

test('a file waits with name and size only, its id is a random one', () => {
  const a = aufbau();
  assert.equal(a.dazu('Miete.pdf', 12).ok, true);
  const { dateien } = a.d.stand();
  assert.deepEqual(Object.keys(dateien[0]).sort(), ['groesse', 'kennung', 'name']);
  assert.match(dateien[0].kennung, /^[0-9a-f-]{36}$/);
  assert.equal(dateien[0].groesse, 12);
});

test('number and size are checked here again, whatever the window says', () => {
  const a = aufbau();
  assert.equal(a.dazu('genau.pdf', 10 * 1024 * 1024).ok, true);
  assert.equal(a.dazu('gross.pdf', 10 * 1024 * 1024 + 1).ok, false);
  assert.equal(a.dazu('leer.txt', 0).ok, false);
  for (let i = 0; i < 19; i++) assert.equal(a.dazu(`${i}.pdf`).ok, true);
  const r = a.dazu('zuviel.pdf');
  assert.equal(r.ok, false);
  assert.match(r.satz, /zuviel\.pdf/);
  assert.equal(a.namen().length, 20);
  assert.equal(a.d.dazu({ runde: a.d.stand().runde, name: 'x', daten: 'Text' }).ok, false);
});

test('a name never carries a folder and has at most 200 characters, its ending stays', () => {
  const a = aufbau();
  a.dazu('C:\\Users\\ich\\Lohn.xlsx');
  a.dazu('../../etc/passwd');
  a.dazu(`${'a'.repeat(250)}.docx`);
  assert.deepEqual(a.namen().slice(0, 2), ['Lohn.xlsx', 'passwd']);
  assert.equal(a.namen()[2].length, 200);
  assert.match(a.namen()[2], /\.docx$/);
});

test('before anyone said whose app it is nothing is taken', () => {
  const a = aufbau();
  a.d.besitzerSetzen(null);
  assert.equal(a.dazu('a.pdf').ok, false);
});

test('a turn gets what it was given: only by its number and a whole place in its list, also twice', () => {
  const a = aufbau();
  a.dazu('a.pdf', 3); a.dazu('b.pdf', 5);
  assert.equal(a.d.holen(1, 0), null, 'waiting files are nobody\'s');
  const z = a.los(1);
  assert.deepEqual(z.dateien, [{ name: 'a.pdf', type: 'application/pdf', size: 3 }, { name: 'b.pdf', type: 'application/pdf', size: 5 }]);
  assert.equal(z.besitzer, ICH);
  assert.match(z.versuch, /^[0-9a-f-]{36}$/);
  assert.doesNotMatch(JSON.stringify(z), /kennung|daten/);
  for (const [zug, i] of [[2, 0], [0, 0], ['1', 0], [1, -1], [1, 2], [1, 0.5], [1, '0'], [1, undefined], [1, NaN]]) assert.equal(a.d.holen(zug, i), null, `${zug}/${i}`);
  const eins = a.d.holen(1, 1);
  assert.ok(eins.daten instanceof ArrayBuffer);
  assert.equal(eins.daten.byteLength, 5);
  assert.equal(eins.name, 'b.pdf');
  new Uint8Array(eins.daten).fill(0);
  assert.equal(new Uint8Array(a.d.holen(1, 1).daten)[0], 7, 'a copy each time');
  assert.equal(a.d.holen(1, 1).kennung, eins.kennung);
});

test('once the sentence is in the chat they are gone for good', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.los(1);
  a.d.fort(1);
  assert.equal(a.d.holen(1, 0), null);
  assert.equal(a.d.zurueck(1), null);
  assert.deepEqual(a.namen(), []);
  assert.deepEqual(a.weg, [], 'the page keeps what it uploaded');
});

test('only what she sees goes along: one more, one less, twice the same or a foreign id, and nothing goes', () => {
  const a = aufbau();
  a.dazu('a.pdf'); a.dazu('b.pdf');
  const [x, y] = a.kennungen();
  for (const k of [[x], [x, y, crypto.randomUUID()], [x, x], [], null, [x, 'y']]) assert.equal(a.d.zuteilen({ zug: 1, kennungen: k, text: 't', bot: null }), null);
  assert.equal(a.namen().length, 2);
  assert.ok(a.los(1));
});

test('files dropped while a turn runs wait for the next question', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.los(1);
  a.dazu('neu.pdf');
  assert.deepEqual(a.namen(), ['neu.pdf']);
  assert.equal(a.d.holen(1, 1), null);
});

test('it fails before: sentence and files come back, in front of newer ones, and what is over 20 is counted', () => {
  const a = aufbau();
  for (let i = 0; i < 15; i++) a.dazu(`alt${i}.pdf`);
  a.los(1);
  for (let i = 0; i < 8; i++) a.dazu(`neu${i}.pdf`);
  const r = a.d.zurueck(1);
  assert.deepEqual(r, { text: 'Welche Frist?', alt: 0, zuviel: 3 });
  assert.equal(a.namen().length, 20);
  assert.equal(a.namen()[0], 'alt0.pdf');
  assert.equal(a.namen()[19], 'neu4.pdf');
  assert.equal(a.d.holen(1, 0), null);
});

test('the refused ones do not come back, the others do', () => {
  const a = aufbau();
  a.dazu('gut.pdf'); a.dazu('setup.exe');
  const boese = a.kennungen()[1];
  a.los(1);
  a.d.nein(1, 1);
  a.d.nein(1, 7);
  a.d.zurueck(1);
  assert.deepEqual(a.namen(), ['gut.pdf']);
  assert.deepEqual(a.weg, [boese]);
});

test('waiting files are gone ten minutes after they were dropped, one coming back lives no second time', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.vor(9 * MIN);
  a.los(1);
  a.dazu('spaeter.pdf');
  a.d.zurueck(1);
  assert.deepEqual(a.namen(), ['a.pdf', 'spaeter.pdf']);
  a.vor(MIN);
  assert.deepEqual(a.namen(), ['spaeter.pdf']);
  assert.equal(a.verfallen, 1);
  assert.equal(a.weg.length, 1);
  a.vor(LEBT_MS);
  assert.deepEqual(a.namen(), []);
  assert.equal(a.verfallen, 2);
});

test('older than ten minutes when the turn fails: gone, and it is said', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.vor(9 * MIN);
  a.los(1);
  a.vor(1.5 * MIN);
  assert.equal(a.verfallen, 0, 'while a turn has them time does not take them');
  assert.deepEqual(a.d.zurueck(1), { text: 'Welche Frist?', alt: 1, zuviel: 0 });
  assert.deepEqual(a.namen(), []);
});

test('two minutes without a sign of life end the turn, signs of life carry it, ten minutes in all are the most', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.los(1);
  a.vor(STILL_MS - 1);
  assert.deepEqual(a.fristen, []);
  a.vor(1);
  assert.deepEqual(a.fristen, [1]);

  const b = aufbau();
  b.dazu('gross.pdf');
  b.los(1);
  for (let i = 0; i < 180; i++) { b.vor(1000); b.d.lebt(1); } // one file for three minutes
  assert.deepEqual(b.fristen, []);
  for (let i = 0; i < 6; i++) { b.vor(MIN); b.d.holen(1, 0); }
  assert.deepEqual(b.fristen, []);
  b.vor(GANZ_MS - 9 * MIN);
  assert.deepEqual(b.fristen, [1]);

  const c = aufbau();
  c.dazu('a.pdf');
  c.los(1);
  c.d.fort(1);
  c.vor(GANZ_MS);
  assert.deepEqual(c.fristen, [], 'none once it is in the chat');
});

test('the key of the question stays for the same bot, another bot or an emptied field gets a new one', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  const { versuch } = a.los(1);
  a.d.zurueck(1);
  a.dazu('b.pdf');
  assert.equal(a.los(2, 'ada', 'anders gesagt').versuch, versuch);
  a.d.zurueck(2);
  const neu = a.los(3, 'postino').versuch;
  assert.notEqual(neu, versuch);
  a.d.zurueck(3);
  for (const k of a.kennungen()) a.d.wegnehmen(k);
  a.dazu('c.pdf');
  assert.notEqual(a.los(4, 'postino').versuch, neu);
  a.d.fort(4);
  a.dazu('d.pdf');
  assert.equal(new Set([a.los(5, 'postino').versuch, neu, versuch]).size, 3);
});

test('discarding takes waiting and given ones and the sentence, and what is still being read finds no place', () => {
  const a = aufbau();
  a.dazu('a.pdf');
  a.los(1);
  a.dazu('b.pdf');
  const { runde } = a.d.stand();
  assert.equal(a.d.zug, 1);
  assert.equal(a.d.verwerfen(), true);
  assert.equal(a.d.zug, null);
  assert.deepEqual(a.namen(), []);
  assert.equal(a.d.holen(1, 0), null);
  assert.equal(a.d.zurueck(1), null);
  assert.equal(a.weg.length, 1, 'only what a turn had can be uploaded');
  assert.equal(a.d.dazu({ runde, name: 'c.pdf', daten: new ArrayBuffer(3) }).ok, false);
  assert.equal(a.dazu('c.pdf').ok, true);
  a.d.leeren();
  assert.equal(a.d.verwerfen(), false, 'nothing was there');
  a.vor(GANZ_MS);
  assert.deepEqual(a.fristen, []);
});

test('another owner: nothing of the first one is reachable, and nobody cleans up in the new session', () => {
  for (const wo of ['wartend', 'zugeteilt']) {
    const a = aufbau();
    a.dazu('a.pdf');
    const k = a.kennungen();
    if (wo === 'zugeteilt') a.los(1);
    assert.equal(a.d.besitzerSetzen('p1|firmaB'), true);
    // Even if nobody discarded: no channel gives it out
    assert.equal(a.d.holen(1, 0), null);
    assert.equal(a.d.zuteilen({ zug: 2, kennungen: k, text: 't', bot: null }), null);
    assert.equal(a.d.fuerMail(k), null);
    a.d.verwerfen({ still: true });
    assert.deepEqual(a.weg, []);
    assert.deepEqual(a.namen(), []);
  }
  const a = aufbau();
  assert.equal(a.d.besitzerSetzen(ICH), false);
  assert.equal(a.d.besitzerSetzen(null), true);
  assert.equal(a.d.besitzerSetzen(ICH), false, 'nobody before: nothing of anybody lies there');
});

test('a mail gets all the files it names or none', () => {
  const a = aufbau();
  a.dazu('a.pdf', 3); a.dazu('b.pdf', 4);
  const [x, y] = a.kennungen();
  assert.deepEqual(a.d.fuerMail([y, x]).map((d) => [d.name, d.bytes.length]), [['b.pdf', 4], ['a.pdf', 3]]);
  for (const k of [[x, crypto.randomUUID()], [x, x], [], 'x']) assert.equal(a.d.fuerMail(k), null);
  a.los(1);
  assert.equal(a.d.fuerMail([x]), null, 'not what belongs to a turn');
});

test('the log knows numbers, never a name', () => {
  const a = aufbau();
  a.dazu('Lohn Huber.pdf');
  a.los(1);
  a.d.zurueck(1);
  a.los(2);
  a.d.fort(2);
  a.dazu('Lohn Huber.pdf');
  a.vor(LEBT_MS);
  a.dazu('Lohn Huber.pdf');
  a.d.verwerfen();
  assert.ok(a.log.length >= 5);
  assert.doesNotMatch(a.log.join(' '), /Lohn|Huber|pdf|Frist/);
});
