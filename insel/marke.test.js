const test = require('node:test');
const assert = require('node:assert/strict');
const { createMarke } = require('./marke');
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

test('wurfWeg: auf dem Bildschirm der Schreibmarke, vom Pet oder von der Kante, die ihm am nächsten ist', () => {
  const eins = { x: 0, y: 0, width: 1920, height: 1080 };
  const zwei = { x: 1920, y: -200, width: 1536, height: 864 };
  assert.deepEqual(wurfWeg({ x: 1800, y: 1000 }, { x: 400, y: 300 }, eins), { von: { x: 1800, y: 1000 }, nach: { x: 400, y: 300 } });
  assert.deepEqual(wurfWeg({ x: 1800, y: 1000 }, { x: 2000, y: 0 }, zwei), { von: { x: 0, y: 864 }, nach: { x: 80, y: 200 } });
});
