// node --test insel/huelle.test.js — a turn in the cloud belongs to the app that started it, not to the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { SCHEIN, huelleVon, neuerWert } = require('./huelle');

test('jeder Zug hat einen eigenen Wert, in der Form, die der Server erwartet', () => {
  const [a, b] = [neuerWert(), neuerWert()];
  assert.match(a, /^[\w-]{43}$/);
  assert.notEqual(a, b);
  // Same as the server's: sha256 over the text, hex (web repo lib/gesehen/huelle.ts)
  assert.equal(huelleVon('w'.repeat(43)), require('crypto').createHash('sha256').update('w'.repeat(43)).digest('hex'));
  assert.match(huelleVon(a), /^[0-9a-f]{64}$/);
});

test('ein Schein ohne Siegel gilt nicht', () => {
  const kurz = `11111111-1111-4111-8111-111111111111.${'a'.repeat(22)}`;
  assert.doesNotMatch(kurz, SCHEIN);
  assert.match(`${kurz}.${'s'.repeat(43)}`, SCHEIN);
});

test('die Seite bekommt nur den Hash, der Wert geht nur an die beiden Wege zum Server', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'insel.js'), 'utf8');
  assert.deepEqual(quelle.match(/.*(?:fahrt\.wert|neuerWert\().*/g).map((z) => z.match(/wert: neuerWert\(\)|huelle: huelleVon\(fahrt\.wert\)|void (?:abgeben|schritte)\(m\.zug, m, fahrt\.wert\)/)?.[0]),
    ['wert: neuerWert()', 'huelle: huelleVon(fahrt.wert)', 'void abgeben(m.zug, m, fahrt.wert)', 'void schritte(m.zug, m, fahrt.wert)']);
});
