const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createMarke, ARTEN, QUELLEN } = require('./marke');
const { wurfWeg } = require('./regeln');

const helfer = (antworten) => { const h = { rufe: [], zu: 0, async ruf(b, a, ms) { h.rufe.push([b, a, ms]); const w = antworten.shift(); if (w instanceof Error) throw w; return w; }, beenden() { h.zu++; } }; return h; };
const ruhe = () => new Promise((r) => setImmediate(r));

test('der Wurf geht dorthin, wo die Schreibmarke steht, wenn der Text da ist', async () => {
  const h = helfer([{ art: 'marke', quelle: 'system', x: 10, y: 20, hoehe: 18 }, { art: 'marke', quelle: 'text', x: 300, y: 40, hoehe: 18 }]);
  const log = [];
  const m = createMarke({ helferBauen: () => h, log: (z) => log.push(z) });
  m.bereit();
  await ruhe();
  assert.deepEqual(await m.wo(), { art: 'marke', quelle: 'text', x: 300, y: 40, hoehe: 18 });
  assert.deepEqual(log, ['wurf: marke (text)'], 'im Protokoll stehen nur Art und Quelle, nie der Ort');
  assert.deepEqual(h.rufe.map((r) => r[0]), ['schreibmarke', 'schreibmarke']);
  assert.ok(h.rufe[1][2] <= 250);
  m.beenden();
  assert.equal(h.zu, 1);
});

test('antwortet das Programm nicht, gilt der Ort vom Anfang; ist nichts bekannt, gibt es keinen Wurf', async () => {
  const zeit = Object.assign(new Error('Helfer: zeit'), { grund: 'zeit' });
  const log = [];
  const h = helfer([{ art: 'feld', x: 10, y: 20, hoehe: 18 }, zeit]);
  const m = createMarke({ helferBauen: () => h, log: (z) => log.push(z) });
  m.bereit();
  await ruhe();
  assert.equal((await m.wo()).x, 10);
  m.beenden();
  const leer = createMarke({ helferBauen: () => helfer([zeit, zeit]) });
  leer.bereit();
  await ruhe();
  assert.equal(await leer.wo(), null);
  leer.beenden();
  assert.equal(await createMarke({ helferBauen: () => helfer([null]) }).wo(), null, 'kein brauchbares Fenster vorne');
  assert.equal(await createMarke({}).wo(), null, 'ohne Helfer');
  assert.deepEqual(log, ['wurf: kein Ort (zeit)', 'wurf: feld'], 'kein Ort im Protokoll');
});

test('die Antwort von «schreibmarke» trägt nie Text, Fenstertitel oder Programmnamen: der Helfer baut sie nur aus Zahlen und festen Wörtern', () => {
  const cs = fs.readFileSync(path.join(__dirname, '../steuern/helfer/SpaceComputer.cs'), 'utf8').replace(/\r\n/g, '\n');
  const teil = (kopf) => { const ab = cs.indexOf(`\n  static ${kopf}`); assert.ok(ab > 0, kopf); return cs.slice(ab, cs.indexOf('\n  }\n', ab)); };
  const befehl = teil('object Schreibmarke(');
  const enden = [...befehl.matchAll(/\breturn\s+([^;]+);/g)].map((m) => m[1]);
  assert.ok(enden.length >= 5);
  for (const e of enden) {
    if (e === 'null') continue;
    const m = /^Ort\("(\w+)", (?:"(\w*)"|s\.Quelle), /.exec(e);
    assert.ok(m, `unbekannte Antwort: ${e}`);
    assert.ok(ARTEN.includes(m[1]), m[1]);
    if (m[2]) assert.ok(QUELLEN.includes(m[2]), m[2]);
  }
  // Where the source is set: fixed words only
  const quellen = [...cs.matchAll(/\bQuelle = ([^;]+);/g)].map((m) => m[1]);
  assert.ok(quellen.length >= 2);
  for (const q of quellen) assert.ok(QUELLEN.map((w) => `"${w}"`).includes(q), q);
  assert.match(cs, /static object Ort\(string art, string quelle, Rectangle r\) \{ return new \{ art = art, quelle = quelle, x = r\.X, y = r\.Y \+ r\.Height \/ 2, hoehe = r\.Height \}; \}/);
});

test('auch wenn der Helfer mehr sagen würde: weder die Antwort noch das Protokoll nimmt es', async () => {
  const mehr = { titel: 'Lohnliste.xlsx', text: 'Guten Tag Frau Brunner', programm: 'excel' };
  const log = [];
  const m = createMarke({ helferBauen: () => helfer([
    { art: 'marke', quelle: 'Lohnliste.xlsx', x: 1, y: 2, hoehe: 'Brunner', ...mehr },
    { art: 'excel', quelle: 'text', x: 1, y: 2, hoehe: 3, ...mehr },
  ]), log: (z) => log.push(z) });
  assert.deepEqual(await m.wo(), { x: 1, y: 2, hoehe: 0, art: 'marke', quelle: '' });
  assert.equal(await m.wo(), null);
  assert.deepEqual(log, ['wurf: marke', 'wurf: ohne Ziel']);
});

test('ist nur das Fenster bekannt, fragt er genau einmal nach; der Wurf wartet nicht darauf', async () => {
  const fenster = { art: 'fenster', quelle: '', x: 500, y: 400, hoehe: 0 };
  const feld = { art: 'feld', quelle: '', x: 320, y: 90, hoehe: 28 };
  const lauf = async (antworten) => {
    const h = helfer(antworten); const genauer = []; const log = [];
    const m = createMarke({ helferBauen: () => h, log: (z) => log.push(z) });
    const ort = await m.wo((o) => genauer.push(o));
    const vorher = genauer.length;
    await ruhe();
    return { ort, vorher, genauer, log, rufe: h.rufe.length };
  };
  assert.deepEqual(await lauf([fenster, feld]), { ort: fenster, vorher: 0, genauer: [feld], log: ['wurf: fenster', 'wurf: genauer feld'], rufe: 2 });
  assert.deepEqual((await lauf([fenster, fenster, feld])).genauer, [], 'kein drittes Mal');
  assert.equal((await lauf([fenster, fenster, feld])).rufe, 2);
  assert.equal((await lauf([feld, feld])).rufe, 1, 'ein Feld genügt');
  assert.deepEqual((await lauf([fenster, Object.assign(new Error('x'), { grund: 'zeit' })])).genauer, []);
});

test('wurfWeg: auf dem Bildschirm der Schreibmarke, vom Pet oder von der Kante, die ihm am nächsten ist', () => {
  const eins = { x: 0, y: 0, width: 1920, height: 1080 };
  const zwei = { x: 1920, y: -200, width: 1536, height: 864 };
  assert.deepEqual(wurfWeg({ x: 1800, y: 1000 }, { x: 400, y: 300 }, eins), { von: { x: 1800, y: 1000 }, nach: { x: 400, y: 300 } });
  assert.deepEqual(wurfWeg({ x: 1800, y: 1000 }, { x: 2000, y: 0 }, zwei), { von: { x: 0, y: 864 }, nach: { x: 80, y: 200 } });
});
