// node --test insel/anhang.test.js: the files that wait at the island for a question
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('./ui/anhang');

const d = (name, size = 1000) => ({ name, size });
const viele = (n) => Array.from({ length: n }, (_, i) => d(`${i}.pdf`));

test('before letting go it says for whom and what comes then', () => {
  assert.deepEqual(A.worte({ name: 'Ada' }, 1), { titel: 'Für Ada', text: 'Loslassen, dann fragst du dazu.' });
  assert.equal(A.worte({ name: 'Ada' }, 3).titel, '3 Dateien für Ada');
  assert.equal(A.worte(null, 1).titel, 'Für SPACE Bot');
});

test('all files are taken up to the limit of the chat, and what is over is said with the number', () => {
  assert.deepEqual(A.annehmen(0, viele(20)), { dazu: viele(20), satz: '' });
  const r = A.annehmen(0, viele(23));
  assert.equal(r.dazu.length, 20);
  assert.equal(r.satz, '20 von 23 liegen bereit. Mehr gehen nicht pro Frage.');
  assert.equal(A.annehmen(19, viele(3)).satz, '20 von 22 liegen bereit. Mehr gehen nicht pro Frage.');
  assert.equal(A.annehmen(20, viele(1)).dazu.length, 0);
});

test('one that does not go is named, and the others stay', () => {
  const r = A.annehmen(0, [d('a.pdf'), d('gross.mov', A.MAX_BYTES + 1), d('film.mp4', 14.2 * 1024 * 1024), d('genau.pdf', A.MAX_BYTES)]);
  assert.deepEqual(r.dazu.map((x) => x.name), ['a.pdf', 'genau.pdf']);
  assert.equal(r.satz, '«gross.mov» ist zu gross (10.1 MB), höchstens 10 MB gehen. «film.mp4» ist zu gross (14.2 MB), höchstens 10 MB gehen.');
  assert.equal(A.annehmen(0, [d('leer.txt', 0)]).satz, '«leer.txt» ist leer.');
  assert.match(A.annehmen(0, [d('Akten', 4096)], () => true).satz, /ist ein Ordner/);
});

test('sizes as a person reads them', () => {
  assert.deepEqual([10, 240_000, 1024 * 1024, 2.4 * 1024 * 1024].map(A.groesse), ['1 KB', '234 KB', '1 MB', '2.4 MB']);
});

test('from four files on only two are named, so the island stays low', () => {
  assert.deepEqual(A.auswahl(['a', 'b', 'c'], false), { zeigt: ['a', 'b', 'c'], mehr: 0 });
  assert.deepEqual(A.auswahl(viele(20), false), { zeigt: viele(20).slice(0, 2), mehr: 18 });
  assert.equal(A.auswahl(viele(20), true).zeigt.length, 20);
});
