// node --test insel/abgeben.test.js — handing in what she pointed at, for a turn in the cloud.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ABGEBEN_PFAD, BYTES_MAX, createAbgeben } = require('./abgeben');

const SCHEIN = `11111111-1111-4111-8111-111111111111.abcdefghijklmnopqrstuv.${'s'.repeat(43)}`;
const WERT = 'w'.repeat(43);
const ergebnis = { ok: true, gezeigt: { programm: 'Excel', rolle: 'feld', name: 'KENNWORT-7319', text: 'KENNWORT-7319' }, bild: { data: 'QUJD', mimeType: 'image/jpeg' } };
function aufbau(o = {}) {
  const w = { rufe: [], log: [], da: { zug: 4, id: 'k', wert: { ergebnis: o.ergebnis || ergebnis, ort: { fenster: '5', x: 1 } } } };
  w.abgeben = createAbgeben({
    api: async (pfad, opts) => { w.rufe.push({ pfad, ...opts }); if (o.wirft) throw new Error('KENNWORT-7319'); return { status: o.status || 204 }; },
    nehmen: (zug, id) => { const d = w.da; if (!d || d.zug !== zug || d.id !== id) return null; w.da = null; return d.wert; },
    log: (z) => w.log.push(z),
  });
  return w;
}

test('gibt das Gezeigte einmal ab, nur an den festen Pfad, ohne den Ort am Bildschirm', async () => {
  const w = aufbau();
  assert.equal(await w.abgeben(4, { gezeigt: 'k', schein: SCHEIN, pfad: 'https://fremd.example', url: 'https://fremd.example' }, WERT), true);
  assert.equal(await w.abgeben(4, { gezeigt: 'k', schein: SCHEIN }, WERT), false);
  assert.equal(w.rufe.length, 1);
  assert.equal(w.rufe[0].pfad, ABGEBEN_PFAD);
  assert.equal(w.rufe[0].redirect, 'error');
  assert.deepEqual(JSON.parse(w.rufe[0].body), { schein: SCHEIN, wert: WERT, inhalt: ergebnis });
});

test('falscher Zug, falsche Kennung, kaputter Schein: nichts geht hinaus, und es bleibt für den richtigen da', async () => {
  const w = aufbau();
  for (const [zug, a] of [[5, { gezeigt: 'k', schein: SCHEIN }], [4, { gezeigt: 'x', schein: SCHEIN }], [4, { gezeigt: 'k', schein: `${SCHEIN}"` }], [4, { gezeigt: 'k', schein: '' }], [4, { gezeigt: 'k' }]]) {
    assert.equal(await w.abgeben(zug, a, WERT), false);
  }
  assert.equal(w.rufe.length, 0);
  assert.equal(await w.abgeben(4, { gezeigt: 'k', schein: SCHEIN }, WERT), true);
});

test('zu gross, abgelehnt, keine Antwort: es scheitert still, und im Protokoll steht nie der Inhalt', async () => {
  for (const o of [{ status: 404 }, { status: 500 }, { wirft: true }, { ergebnis: { ...ergebnis, bild: { data: 'A'.repeat(BYTES_MAX), mimeType: 'image/jpeg' } } }]) {
    const w = aufbau(o);
    assert.equal(await w.abgeben(4, { gezeigt: 'k', schein: SCHEIN }, WERT), false);
    assert.equal(w.log.length, 1);
    assert.doesNotMatch(w.log.join(), /KENNWORT|www/);
  }
});

test('abgeben darf ein Zug nur, wenn der Satz zur Cloud beim Zeigen da stand', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'insel.js'), 'utf8');
  assert.match(quelle, /if \(e\.art === 'zeigen'\) cloudGesagt = !!lage && lage\.zeigenCloud === true;/);
  assert.match(quelle, /const cloud = !!auftrag\.gezeigt && cloudGesagt;/);
  assert.match(quelle, /if \(m\.art === 'abholen'\) \{ if \(fahrt\.abgeben && frei\.zeigen\) void abgeben\(m\.zug, m, fahrt\.wert\); \}/);
  assert.match(fs.readFileSync(path.join(__dirname, 'ui', 'insel.html'), 'utf8'), /id="z-cloud" hidden>[^<]*Cloud[^<]*unseren Server[^<]*Modell/);
  // …and for good at the switch, only where the server says it applies
  assert.match(fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8'), /if \(st\.lage && st\.lage\.zeigenCloud === true\) \{[^}]*Cloud[^}]*unseren Server[^}]*KI-Modell/);
});
