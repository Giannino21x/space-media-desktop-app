const test = require('node:test');
const assert = require('node:assert/strict');
const { createZeiger } = require('./zeiger');
const { HelferFehler } = require('./helfer');
const { FELD_MUSTER, feldGesperrt } = require('./regeln');

const GEHEIM = 'GEHEIM-4711';
function aufbau(antworten = {}) {
  const w = { rufe: [], grenzen: [], unter: { fenster: { id: '7:1:1', programm: 'outlook' }, geschuetzt: false, element: { id: 'a', rolle: 'knopf', x: 1, y: 2, breite: 3, hoehe: 4 } }, gezeigtes: { programm: 'outlook', rolle: 'knopf', name: 'Senden', text: GEHEIM, bild: {} }, ...antworten };
  w.helfer = { ruf: async (befehl, a, ms) => { w.rufe.push([befehl, a]); w.grenzen.push([befehl, ms]); const r = w[befehl]; return typeof r === 'function' ? r(a) : r; } };
  w.zeiger = createZeiger({ helfer: w.helfer, maske: () => ['11', '12'] });
  return w;
}
const P = { x: 10.4, y: 20.6 };

test('das Element unter dem Zeiger, danach Text und Bild davon', async () => {
  const w = aufbau();
  assert.deepEqual(await w.zeiger.nehmen({ punkt: P }), { ok: true, wert: w.gezeigtes, ort: { fenster: '7:1:1', x: 1, y: 2, breite: 3, hoehe: 4 } });
  assert.deepEqual(w.rufe, [
    ['unter', { x: 10, y: 21, maske: '11,12', feldMuster: FELD_MUSTER, frist: 1000 }],
    ['gezeigtes', { fenster: '7:1:1', x: 10, y: 21, maske: '11,12', feldMuster: FELD_MUSTER, element: 'a' }],
  ]);
});

test('die Wahl darf länger lesen als der Rahmen, der dem Zeiger folgt', async () => {
  const w = aufbau();
  await w.zeiger.nehmen({ punkt: P });
  assert.deepEqual(w.grenzen, [['unter', 3000], ['gezeigtes', 5000]]);
  // Both readings while it moves, the quick one and the one in peace
  const langsam = aufbau({ unter: async () => { throw new HelferFehler('zeit'); } });
  await langsam.zeiger.verfolgen(P, () => {});
  assert.deepEqual(langsam.grenzen, [['unter', 1500], ['unter', 1500]]);
});

test('ein Bereich geht mit seinen Massen, eine gezeichnete Fläche nur mit dem Punkt', async () => {
  const w = aufbau();
  const mit = await w.zeiger.nehmen({ punkt: P, bereich: { x: 100, y: 200, breite: 50, hoehe: 20 } });
  assert.deepEqual(mit.ort, { fenster: '7:1:1', x: 100, y: 200, breite: 50, hoehe: 20 });
  assert.deepEqual([w.rufe[0][1].x, w.rufe[0][1].y], [125, 210]);
  const { element, links, oben, breite, hoehe } = w.rufe[1][1];
  assert.deepEqual({ element, links, oben, breite, hoehe }, { element: undefined, links: 100, oben: 200, breite: 50, hoehe: 20 });
  const leer = aufbau();
  leer.unter = { ...leer.unter, element: null };
  assert.equal((await leer.zeiger.nehmen({ punkt: P })).ok, true);
  assert.ok(!('element' in leer.rufe[1][1]) && !('breite' in leer.rufe[1][1]));
});

test('nie: eigene Fenster, gesperrte Programme, geschützte Felder', async () => {
  const nichts = aufbau({ unter: null });
  assert.deepEqual(await nichts.zeiger.nehmen({ punkt: P }), { ok: false, grund: 'nichts' });
  for (const bereich of [null, { x: 0, y: 0, breite: 50, hoehe: 50 }]) {
    const tresor = aufbau({ unter: { fenster: { id: '7:1:1', programm: 'KeePassXC' }, geschuetzt: false, element: null } });
    assert.deepEqual(await tresor.zeiger.nehmen({ punkt: P, bereich }), { ok: false, grund: 'gesperrt' });
    assert.equal(tresor.rufe.length, 1);
  }
  const feld = aufbau();
  feld.unter = { ...feld.unter, geschuetzt: true };
  assert.deepEqual(await feld.zeiger.nehmen({ punkt: P }), { ok: false, grund: 'gesperrt' });
  assert.equal(feld.rufe.length, 1);
  // an area around such a field goes, the helper blackens the field
  assert.equal((await feld.zeiger.nehmen({ punkt: P, bereich: { x: 0, y: 0, breite: 50, hoehe: 50 } })).ok, true);
});

test('bewegt sich die Seite beim Lesen, ein zweiter Versuch, dann nichts; der Fehler trägt nur einen Code', async () => {
  let n = 0;
  const w = aufbau({ gezeigtes: () => { if (n++ === 0) throw new HelferFehler('bewegt'); return { text: 'x' }; } });
  assert.equal((await w.zeiger.nehmen({ punkt: P })).ok, true);
  const nie = aufbau({ gezeigtes: () => { throw new HelferFehler('bewegt'); } });
  assert.deepEqual(await nie.zeiger.nehmen({ punkt: P }), { ok: false, grund: 'fehler' });
  assert.equal(nie.rufe.length, 4);
  const fremd = aufbau({ gezeigtes: () => { throw new Error(GEHEIM); } });
  assert.deepEqual(await fremd.zeiger.nehmen({ punkt: P }), { ok: false, grund: 'fehler' });
});

test('beim Bewegen läuft eine Anfrage aufs Mal, gemeldet wird der neuste Ort', async () => {
  let gleichzeitig = 0; let hoechstens = 0;
  const w = aufbau();
  const antwort = w.unter;
  w.unter = async () => { hoechstens = Math.max(hoechstens, ++gleichzeitig); await new Promise((r) => setTimeout(r, 5)); gleichzeitig--; return antwort; };
  const orte = [];
  const alle = [1, 2, 3, 4, 5].map((x) => w.zeiger.verfolgen({ x, y: 0 }, (r, p) => orte.push([p.x, r.element.id])));
  await Promise.all(alle);
  assert.equal(hoechstens, 1);
  assert.deepEqual(orte, [[1, 'a'], [5, 'a']]);
  // the program does not answer: no frame, and the next place is tried
  w.unter = () => { throw new HelferFehler('zeit'); };
  const danach = [];
  await w.zeiger.verfolgen({ x: 6, y: 0 }, (r) => danach.push(r));
  assert.deepEqual(danach, [null]);
});

test('das Muster für den Helfer ist dasselbe wie für «nie tippen»', () => {
  for (const name of ['Passwort', 'IBAN', 'Kartennummer', 'Gültig bis', 'Bestätigungscode']) {
    assert.ok(feldGesperrt({ name }) && new RegExp(FELD_MUSTER, 'iu').test(name), name);
  }
  // ids of web pages
  for (const id of ['cc-number', 'cardnumber', 'card_number', 'ccName', 'cc-csc', 'cc_exp', 'card-no', 'security_code']) assert.ok(new RegExp(FELD_MUSTER, 'iu').test(id), id);
  for (const name of ['Betreff', 'Discard note', 'card-notes', 'Account', 'Accnumber']) assert.ok(!new RegExp(FELD_MUSTER, 'iu').test(name), name);
});

test('war das Lesen zu langsam und ruht der Zeiger, liest er dieselbe Stelle einmal in Ruhe nach', async () => {
  const w = aufbau();
  const element = w.unter.element;
  let erstes = true;
  w.unter = async (a) => { if (erstes) { erstes = false; await new Promise((r) => setTimeout(r, a.frist)); return { fenster: { id: '7:1:1', programm: 'outlook' }, geschuetzt: false, element: null }; } return { fenster: { id: '7:1:1', programm: 'outlook' }, geschuetzt: false, element }; };
  const kam = [];
  await w.zeiger.verfolgen(P, (r) => kam.push(r && r.element));
  assert.deepEqual(kam, [null, element]);
  assert.deepEqual(w.rufe.map((r) => r[1].frist), [250, 1000]);
  // quick and nothing there: that is the answer. A failure is read again once, not for ever
  const leer = aufbau({ unter: { fenster: { id: '7:1:1', programm: 'outlook' }, geschuetzt: false, element: null } });
  await leer.zeiger.verfolgen(P, () => {});
  assert.equal(leer.rufe.length, 1);
  const kaputt = aufbau({ unter: async () => { throw new HelferFehler('zeit'); } });
  await kaputt.zeiger.verfolgen(P, () => {});
  assert.equal(kaputt.rufe.length, 2);
});
