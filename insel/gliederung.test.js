const test = require('node:test');
const assert = require('node:assert/strict');
const { blank, lesen } = require('./ui/gliederung');

const kurz = (md) => lesen(md).map((b) => [b.art, b.teile.map((t) => (t.fett ? `<${t.t}>` : t.t)).join(''), ...(b.tiefe ? [b.tiefe] : []), ...(b.nr !== undefined ? [b.nr] : [])]);

test('Absätze, Titel, Listen, Fettes', () => {
  assert.deepEqual(kurz('## Kurz\nDrei **offene** Punkte:\nheute\n\n- Offerte *Huber*\n  - bis `Freitag`\n1. Zuerst\n2) Dann [hier](https://x.ch)\n\n---\nEnde'), [
    ['titel', 'Kurz'], ['absatz', 'Drei <offene> Punkte:\nheute'], ['punkt', 'Offerte Huber'], ['punkt', 'bis Freitag', 1], ['zahl', 'Zuerst', 1], ['zahl', 'Dann hier', 2], ['absatz', 'Ende'],
  ]);
});

test('Tabelle, Code, Aufgaben, Zitat', () => {
  assert.deepEqual(kurz('| Kunde | Betrag |\n|---|---:|\n| Huber | 200 |\n\n```js\na *b* c\n# d\n```\n- [ ] offen\n- [x] fertig\n> gesagt'), [
    ['absatz', 'Kunde · Betrag'], ['absatz', 'Huber · 200'], ['code', 'a *b* c\n# d'], ['punkt', '☐ offen'], ['punkt', '☑ fertig'], ['absatz', 'gesagt'],
  ]);
});

test('wächst die Antwort noch, stehen keine halben Zeichen da', () => {
  assert.deepEqual(kurz('Das ist **wich'), [['absatz', 'Das ist wich']]);
  assert.deepEqual(kurz('```\nhalb'), [['code', 'halb']]);
  assert.deepEqual(kurz(''), []);
  assert.deepEqual(kurz(null), []);
});

test('blosser Text bleibt, wie er ist, auch Rechnungen und Sternchen', () => {
  assert.equal(blank('2 * 3 * 4 = 24, Datei a_b_c, 24.12. ist frei'), '2 * 3 * 4 = 24, Datei a_b_c, 24.12. ist frei');
  assert.equal(blank('**Fertig.**\n\n1. eins'), 'Fertig.\n1. eins');
  assert.equal(blank('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
});

test('die Antwort kommt nie als HTML in die Seite', () => {
  const quelle = require('node:fs').readFileSync(require('node:path').join(__dirname, 'ui', 'gliederung.js'), 'utf8');
  assert.doesNotMatch(quelle, /innerHTML|insertAdjacentHTML|outerHTML/);
});
