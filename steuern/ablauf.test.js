const test = require('node:test');
const assert = require('node:assert/strict');
const { SATZ, createAblauf } = require('./ablauf');
const { HelferFehler } = require('./helfer');

const el = (id, name, o) => ({ id, rolle: 'knopf', name, x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true, setzbar: false, geschuetzt: false, zustand: null, ...o });
const LANGE = 60_000; // a wait that does not end by itself
const GEHEIM = 'Streng geheimer Text 4711';

/** A computer with one window: buttons 1–3, a field 4, a password field 5 */
function aufbau(o = {}) {
  const w = {
    rufe: [], stand: [], satz: [], log: [], fragen: [], beendet: 0, an: true, sichtbar: true, programm: 'testfenster', vorne: true, x: 100,
    elemente: [
      el('a', 'Weiter', { y: 0 }), el('b', 'Senden', { y: 40 }), el('c', '', { y: 80 }),
      el('d', 'Betreff', { rolle: 'feld', y: 120, drueckbar: false, setzbar: true }), el('e', '', { rolle: 'feld', y: 160, drueckbar: false, geschuetzt: true }),
    ],
    fokus: { id: 'd', rolle: 'feld', name: 'Betreff', geschuetzt: false },
    antwort: async () => true,
    umgebung: { titel: 'Testfenster', text: 'Schritt 1 von 3', dialog: false, ganz: true },
  };
  const fenster = () => ({ id: '7:1:1', programm: w.programm, x: w.x, y: 0, breite: 400, hoehe: 300, vorne: true });
  const helfer = {
    async ruf(befehl, a = {}) {
      w.rufe.push([befehl, a]);
      if (w.vor) await w.vor(befehl, a);
      if (befehl === 'vorne') return w.vorne ? fenster() : null;
      if (befehl === 'fenster') return w.neu && w.gestartet ? [fenster(), w.neu] : [fenster()];
      if (befehl === 'fokus') return w.fokus;
      if (befehl === 'umgebung') return w.umgebung;
      if (befehl === 'baum') return { fenster: fenster(), elemente: w.elemente, gekuerzt: false };
      if (befehl === 'bild') return { mime: 'image/png', daten: 'BILDDATEN', breite: 200, hoehe: 150, x: w.x, y: 0, faktor: 0.5 };
      return true;
    },
    beenden() { w.beendet++; },
  };
  w.ablauf = createAblauf({
    helfer, an: () => w.an, sichtbar: () => w.sichtbar,
    fragen: (f, s) => { w.fragen.push(f); return w.antwort(f, s); },
    starten: async (app) => { w.gestartet = app; if (w.beimStart) w.beimStart(); },
    melden: (s) => { w.stand.push(s.zustand); w.satz.push(s.satz); }, log: (z) => w.log.push(z), warten: (ms) => new Promise((r) => { if (ms < LANGE) setImmediate(r); }),
    fristen: { frage: 30, app: 60, ...o.fristen },
  });
  w.getan = () => w.rufe.map((r) => r[0]).filter((b) => ['druecken', 'setzen', 'klicken', 'tippen', 'taste', 'scrollen', 'holen'].includes(b));
  w.schauen = () => w.ablauf.aufruf('z', {});
  w.tun = (...schritte) => w.ablauf.aufruf('z', { schritte });
  return w;
}

test('schauen: Bild und nummerierte Elemente', async () => {
  const w = aufbau();
  const r = await w.schauen();
  assert.equal(r.ok, true);
  assert.deepEqual(r.bild, { data: 'BILDDATEN', mimeType: 'image/png' });
  assert.match(r.text, /1 knopf «Weiter»\n2 knopf «Senden»\n3 knopf \(ohne Namen\)\n4 feld «Betreff»\n5 feld \(ohne Namen\) \[nur die Person\]/);
});

test('worauf sie gezeigt hat: im ersten Blick Nummer 1, danach nicht mehr', async () => {
  const w = aufbau();
  w.ablauf.beginntBei('z', { fenster: '7:1:1', x: 2, y: 41, breite: 38, hoehe: 19 });
  assert.match((await w.schauen()).text, /Auf Nummer 1 hat die Person gezeigt\.\n1 knopf «Senden»\n2 knopf «Weiter»\n3 /);
  assert.deepEqual(w.getan(), []);
  assert.doesNotMatch((await w.schauen()).text, /gezeigt/);
  // no control there: the place in the picture
  w.ablauf.beginntBei('z', { fenster: '7:1:1', x: 300, y: 200, breite: 0, hoehe: 0 });
  assert.match((await w.schauen()).text, /Auf die Stelle x 100, y 100 im Bild hat die Person gezeigt/);
});

test('zeigte sie in ein Fenster dahinter, kommt es zuerst nach vorne; ist es zu, geht es mit dem vorderen weiter', async () => {
  const w = aufbau();
  const ort = { fenster: '9:1:1', x: 0, y: 0, breite: 10, hoehe: 10 };
  w.ablauf.beginntBei('z', ort);
  assert.doesNotMatch((await w.schauen()).text, /gezeigt/);
  assert.deepEqual(w.rufe.filter((r) => r[0] === 'holen'), [['holen', { fenster: '9:1:1' }]]);
  assert.ok(w.satz.includes('Holt das gezeigte Fenster nach vorne'));
  w.vor = async (b) => { if (b === 'holen') throw new HelferFehler('fenster-weg'); };
  w.ablauf.beginntBei('z', ort);
  assert.equal((await w.schauen()).ok, true);
  // another turn, a stopped one, or a switch that is off: nothing is brought forward
  w.rufe.length = 0;
  w.ablauf.beginntBei('anderer', ort);
  await w.schauen();
  w.ablauf.zugEnde('anderer');
  w.an = false;
  w.ablauf.beginntBei('z', ort);
  await w.schauen();
  assert.deepEqual(w.getan(), []);
});

test('die Nummer trifft genau ihr Element, ohne Maus und ohne Rückfrage', async () => {
  const w = aufbau();
  await w.schauen();
  assert.equal((await w.tun({ art: 'klicken', nummer: 1 })).ok, true);
  assert.deepEqual(w.rufe.find((r) => r[0] === 'druecken')[1], { fenster: '7:1:1', element: 'a', name: 'Weiter' });
  assert.equal(w.fragen.length, 0);
});

test('«Weiter» liest zuerst, was daneben steht: fragt bei Wirkung, und der Text bleibt in der Hülle', async () => {
  const w = aufbau();
  w.umgebung = { titel: GEHEIM, text: `Die Nachricht wird an ${GEHEIM} gesendet.`, dialog: true, ganz: true };
  w.antwort = async () => false;
  await w.schauen();
  const r = await w.tun({ art: 'klicken', nummer: 1, wirkung: 'keine' });
  assert.equal(r.ok, false);
  assert.equal(w.fragen[0].art, 'senden');
  assert.deepEqual(w.rufe.find((x) => x[0] === 'umgebung')[1], { fenster: '7:1:1', element: 'a' });
  assert.deepEqual(w.getan(), []);
  assert.ok(!JSON.stringify([r, w.fragen, w.log, w.stand]).includes(GEHEIM));
});

test('Enter auf «OK» in einem Dialog ohne lesbaren Text fragt, eine andere Taste liest nichts', async () => {
  const w = aufbau();
  w.fokus = { id: 'a', rolle: 'knopf', name: 'OK', geschuetzt: false };
  w.umgebung = { titel: '', text: '', dialog: true, ganz: true };
  await w.schauen();
  await w.tun({ art: 'taste', taste: 'tab' });
  assert.equal(w.rufe.some((r) => r[0] === 'umgebung'), false);
  await w.tun({ art: 'taste', taste: 'enter', wirkung: 'keine' });
  assert.deepEqual(w.fragen.map((f) => f.art), ['unbekannt']);
});

test('Enter in einem Textfeld fragt nur im Dialog, und dessen Text bleibt in der Hülle', async () => {
  for (const [umgebung, art] of [
    [{ titel: GEHEIM, text: `${GEHEIM} wird gelöscht.`, dialog: true, ganz: true }, 'loeschen'],
    [{ titel: '', text: '', dialog: true, ganz: true }, 'unbekannt'],
    [{ titel: 'Raster', text: 'Abstand', dialog: true, ganz: true }, null],
    [{ titel: '', text: '', dialog: false, ganz: true }, null],
  ]) {
    const w = aufbau();
    w.fokus = { id: 'f', rolle: 'feld', name: 'Name', geschuetzt: false };
    w.umgebung = umgebung;
    w.antwort = async () => false;
    await w.schauen();
    const r = await w.tun({ art: 'taste', taste: 'enter', wirkung: 'keine' });
    assert.deepEqual(w.fragen.map((f) => f.art), art ? [art] : []);
    assert.equal(r.ok, !art);
    assert.deepEqual(w.rufe.find((x) => x[0] === 'umgebung')[1], { fenster: '7:1:1', element: 'f', nurDialog: true });
    assert.ok(!JSON.stringify([r, w.fragen, w.log, w.stand]).includes(GEHEIM));
  }
});

test('ist die Umgebung nicht zu lesen, läuft der Klick nicht', async () => {
  const w = aufbau();
  await w.schauen();
  w.vor = async (befehl) => { if (befehl === 'umgebung') throw new HelferFehler('fehler'); };
  assert.equal((await w.tun({ art: 'klicken', nummer: 1 })).ok, false);
  assert.deepEqual(w.getan(), []);
});

test('ein Punkt im Bild wird auf den Bildschirm umgerechnet', async () => {
  const w = aufbau();
  await w.schauen();
  await w.tun({ art: 'klicken', x: 150, y: 140, wirkung: 'keine' });
  const [, a] = w.rufe.find((r) => r[0] === 'klicken');
  assert.deepEqual([a.x, a.y], [400, 280]);
});

test('ohne vorheriges Bild und nach verschobenem Fenster: kein Klick', async () => {
  const w = aufbau();
  assert.match((await w.tun({ art: 'klicken', nummer: 1 })).text, new RegExp(SATZ.neuSchauen));
  await w.schauen();
  w.x = 101;
  assert.match((await w.tun({ art: 'klicken', nummer: 1 })).text, new RegExp(SATZ.neuSchauen));
  await w.schauen();
  assert.match((await w.tun({ art: 'klicken', nummer: 99 })).text, new RegExp(SATZ.nummer));
  assert.deepEqual(w.getan(), []);
});

test('Senden: erst fragen, mit Knopf und genauem Text; Ja führt einmal aus', async () => {
  const w = aufbau();
  await w.schauen();
  await w.tun({ art: 'tippen', nummer: 4, text: GEHEIM });
  await w.tun({ art: 'klicken', nummer: 2 });
  assert.deepEqual(w.fragen, [{ art: 'senden', ziel: 'Senden', programm: 'testfenster', text: GEHEIM }]);
  assert.deepEqual(w.getan(), ['setzen', 'druecken']);
});

test('nur ein echtes Ja ist ein Ja: Nein, etwas anderes, ein Fehler, keine Antwort', async () => {
  for (const [antwort, satz] of [[async () => false, SATZ.nein], [async () => 'ja', SATZ.nein], [async () => { throw new Error('x'); }, SATZ.nein], [() => new Promise(() => {}), SATZ.keineAntwort]]) {
    const w = aufbau();
    w.antwort = antwort;
    await w.schauen();
    const r = await w.tun({ art: 'klicken', nummer: 2 }, { art: 'taste', taste: 'tab' });
    assert.equal(r.ok, false);
    assert.match(r.text, new RegExp(satz));
    assert.deepEqual(w.getan(), []);
  }
});

test('das Fenster wechselt während der Rückfrage: trotz Ja kein Schritt', async () => {
  const w = aufbau();
  await w.schauen();
  w.antwort = async () => { w.x = 300; return true; };
  assert.equal((await w.tun({ art: 'klicken', nummer: 2 })).ok, false);
  assert.deepEqual(w.getan(), []);
});

test('Passwortfelder füllt der Bot nie, auch nicht mit Ja', async () => {
  const w = aufbau();
  await w.schauen();
  assert.match((await w.tun({ art: 'tippen', nummer: 5, text: 'x' })).text, new RegExp(SATZ.feld));
  w.fokus = { id: 'k', rolle: 'feld', name: 'Kartennummer', geschuetzt: false };
  assert.match((await w.tun({ art: 'tippen', text: '4' })).text, new RegExp(SATZ.feld));
  assert.match((await w.tun({ art: 'taste', taste: 'a' })).text, new RegExp(SATZ.feld));
  assert.deepEqual(w.getan(), []);
  assert.equal(w.fragen.length, 0);
});

test('Passwort-Tresor: kein Baum, kein Bild', async () => {
  const w = aufbau();
  w.programm = 'bitwarden';
  assert.match((await w.schauen()).text, /steuere ich nicht/);
  assert.deepEqual(w.rufe.map((r) => r[0]), ['vorne']);
});

test('Zeilenumbruch in einer Nachrichten-App ist Enter und fragt', async () => {
  const w = aufbau();
  w.programm = 'slack';
  w.antwort = async () => false;
  assert.equal((await w.tun({ art: 'tippen', text: 'Hallo\nTschüss' })).ok, false);
  assert.deepEqual(w.getan(), ['tippen']);
  assert.equal(w.fragen[0].text, 'Hallo');
});

test('Stopp mitten im Schritt: Helfer weg, Rest läuft nicht, der Zug bleibt gestoppt, der nächste geht', async () => {
  const w = aufbau();
  w.vor = async (b) => { if (b === 'tippen') { w.vor = null; w.ablauf.stopp(); throw new HelferFehler('gestoppt'); } };
  const r = await w.tun({ art: 'tippen', text: 'a' }, { art: 'taste', taste: 'tab' });
  assert.match(r.text, new RegExp(SATZ.gestoppt));
  assert.equal(w.beendet, 1);
  assert.deepEqual(w.getan(), ['tippen']);
  const zahl = w.rufe.length;
  assert.match((await w.schauen()).text, new RegExp(SATZ.gestoppt));
  assert.equal(w.rufe.length, zahl);
  assert.equal((await w.ablauf.aufruf('neu', {})).ok, true);
});

test('Stopp während der Rückfrage und zwischen zwei Aufrufen', async () => {
  const w = aufbau();
  await w.schauen();
  w.antwort = () => { w.ablauf.stopp(); return new Promise(() => {}); };
  assert.match((await w.tun({ art: 'klicken', nummer: 2 })).text, new RegExp(SATZ.gestoppt));
  const v = aufbau();
  await v.schauen();
  v.ablauf.stopp();
  assert.match((await v.tun({ art: 'klicken', nummer: 1 })).text, new RegExp(SATZ.gestoppt));
  assert.deepEqual([...w.getan(), ...v.getan()], []);
});

test('die Person greift ein: Rest läuft nicht, weiter erst nach «Weiter»', async () => {
  const w = aufbau({ fristen: { pause: 1 } });
  w.vor = async (b) => { if (b === 'tippen') { w.vor = null; w.ablauf.eingriff(); } };
  assert.match((await w.tun({ art: 'tippen', text: 'a' }, { art: 'taste', taste: 'tab' })).text, new RegExp(SATZ.eingriff));
  assert.deepEqual(w.getan(), ['tippen']);
  assert.match((await w.schauen()).text, new RegExp(SATZ.pause));
  w.ablauf.weiter();
  assert.equal((await w.schauen()).ok, true);
});

test('sie zeigt auf etwas: ein Aufruf wartet und läuft weiter, sobald sie loslässt; mitten im Schritt braucht es «Weiter»', async () => {
  const w = aufbau({ fristen: { pause: LANGE } });
  w.ablauf.halten();
  w.ablauf.eingriff();
  let fertig = false;
  const wartet = w.schauen().then((r) => { fertig = true; return r; });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([fertig, w.rufe.length, w.stand.includes('pause')], [false, 0, false]);
  w.ablauf.loslassen();
  assert.equal((await wartet).ok, true);

  const v = aufbau({ fristen: { pause: LANGE } });
  v.vor = async (b) => { if (b === 'tippen') { v.vor = null; v.ablauf.halten(); } };
  assert.match((await v.tun({ art: 'tippen', text: 'a' }, { art: 'taste', taste: 'tab' })).text, new RegExp(SATZ.eingriff));
  const danach = v.schauen();
  v.ablauf.loslassen();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([v.getan(), v.stand.at(-1)], [['tippen'], 'pause']);
  v.ablauf.weiter();
  assert.equal((await danach).ok, true);
});

test('sie zeigt, und ihr Satz ersetzt den Zug: der wartende Aufruf läuft nie, der neue Zug sofort', async () => {
  const w = aufbau({ fristen: { pause: LANGE } });
  w.ablauf.halten();
  const alt = w.tun({ art: 'taste', taste: 'tab' });
  await new Promise((r) => setTimeout(r, 0));
  w.ablauf.stopp('z');
  w.ablauf.loslassen();
  assert.match((await alt).text, new RegExp(SATZ.gestoppt));
  assert.equal((await w.ablauf.aufruf('neu', {})).ok, true);
  assert.deepEqual(w.getan(), []);
  // the offer to switch it on does not appear while she points
  const v = aufbau({ fristen: { pause: LANGE } });
  v.an = false;
  v.ablauf.halten();
  const r = v.schauen();
  await new Promise((x) => setTimeout(x, 0));
  assert.deepEqual([v.stand, v.fragen], [[], []]);
  v.ablauf.zugEnde('z');
  assert.match((await Promise.race([r, new Promise((x) => setTimeout(() => x({ text: 'hängt' }), 200))])).text, /gestoppt/);
});

test('Klick der Person zwischen zwei Aufrufen: alte Nummern gelten nicht mehr', async () => {
  const w = aufbau();
  await w.schauen();
  w.ablauf.eingriff();
  assert.match((await w.tun({ art: 'klicken', nummer: 1 })).text, new RegExp(SATZ.neuSchauen));
});

test('aus oder unsichtbar: der Helfer wird nicht einmal gefragt', async () => {
  const w = aufbau();
  w.an = false;
  assert.match((await w.schauen()).text, /ausgeschaltet/);
  w.an = true; w.sichtbar = false;
  assert.match((await w.schauen()).text, /sieht gerade nicht/);
  assert.equal(w.rufe.length, 0);
});

test('Schalter aus während des Laufs: der nächste Schritt läuft nicht', async () => {
  const w = aufbau();
  w.vor = async (b) => { if (b === 'tippen') w.an = false; };
  await w.tun({ art: 'tippen', text: 'a' }, { art: 'taste', taste: 'tab' });
  assert.deepEqual(w.getan(), ['tippen']);
});

test('Durchstich: öffne den Rechner und tippe 2+2', async () => {
  const w = aufbau();
  w.beimStart = () => { w.programm = 'calculatorapp'; };
  w.fokus = { id: 'r', rolle: '', name: 'Anzeige', geschuetzt: false };
  const r = await w.tun({ art: 'oeffnen', app: 'Rechner' }, { art: 'tippen', text: '2+2' }, { art: 'taste', taste: 'enter' });
  assert.equal(r.ok, true, r.text);
  assert.equal(w.gestartet.ziel, 'calc.exe');
  assert.deepEqual(w.getan(), ['tippen', 'taste']);
  assert.equal(w.fragen.length, 0);
});

test('die App geht hinter einem anderen Fenster auf: genau sie wird geholt; geht sie nicht auf, ist Schluss', async () => {
  const w = aufbau();
  w.neu = { id: '9:2:1', programm: 'notepad', x: 0, y: 0, breite: 10, hoehe: 10 };
  await w.tun({ art: 'oeffnen', app: 'editor' });
  assert.equal(w.rufe.find((r) => r[0] === 'holen')[1].fenster, '9:2:1');
  const v = aufbau();
  assert.match((await v.tun({ art: 'oeffnen', app: 'editor' }, { art: 'tippen', text: 'x' })).text, new RegExp(SATZ.app));
  assert.deepEqual(v.getan(), []);
});

test('nichts vom Bildschirm in Log, Stand oder Fehlersatz', async () => {
  const w = aufbau();
  w.elemente[0].name = GEHEIM;
  await w.schauen();
  await w.tun({ art: 'tippen', nummer: 4, text: GEHEIM });
  w.vor = async (b) => { if (b === 'druecken') throw new Error(`Absturz bei ${GEHEIM}`); };
  const r = await w.tun({ art: 'klicken', nummer: 1 });
  assert.equal(r.ok, false);
  for (const text of [r.text, JSON.stringify(w.log), JSON.stringify(w.stand)]) {
    assert.ok(!text.includes(GEHEIM) && !text.includes('BILDDATEN'), text);
  }
});

test('zwei Aufrufe zugleich laufen nacheinander', async () => {
  const w = aufbau();
  let offen = 0; let hoechstens = 0;
  w.vor = async () => { offen++; hoechstens = Math.max(hoechstens, offen); await new Promise((r) => setImmediate(r)); offen--; };
  await Promise.all([w.schauen(), w.schauen(), w.schauen()]);
  assert.equal(hoechstens, 1);
});

test('Ende des Zugs (Stopp im Chat): der laufende Schritt hört auf, ein wartender Aufruf beginnt nie', async () => {
  const w = aufbau();
  await w.schauen();
  w.vor = async (b) => { if (b === 'druecken') { w.vor = null; w.ablauf.zugEnde('z'); throw new HelferFehler('gestoppt'); } };
  const laeuft = w.tun({ art: 'klicken', nummer: 1 }, { art: 'taste', taste: 'tab' });
  const wartet = w.tun({ art: 'taste', taste: 'tab' });
  assert.equal((await laeuft).ok, false);
  assert.match((await wartet).text, new RegExp(SATZ.gestoppt));
  assert.equal(w.beendet, 1);
  assert.deepEqual(w.getan(), ['druecken']);
  assert.equal((await w.schauen()).ok, true);
});

test('Fremdes im Zug: vor dem ersten Schritt mit Wirkung eine Frage je Aufruf, mit Programm und Text; schauen, scrollen und zeigen fragen nicht', async () => {
  const w = aufbau();
  w.fremd = (...schritte) => w.ablauf.aufruf('z', { schritte }, { fremd: true });
  await w.ablauf.aufruf('z', {}, { fremd: true });
  await w.fremd({ art: 'scrollen', richtung: 'runter' });
  await w.fremd({ art: 'zeigen', nummer: 1, text: 'hier' });
  assert.deepEqual(w.fragen, []);
  const frage = (mehr = {}) => ({ art: 'fremd', ziel: '', programm: 'testfenster', text: '', ...mehr });
  for (const [schritte, soll] of [
    [[{ art: 'klicken', nummer: 1 }], [frage({ ziel: 'Weiter' })]],
    [[{ art: 'tippen', nummer: 4, text: 'Hallo' }], [frage({ text: 'Hallo' })]],
    [[{ art: 'tippen', text: 'eins' }, { art: 'taste', taste: 'tab' }, { art: 'tippen', text: 'zwei' }], [frage({ text: 'eins' })]],
    [[{ art: 'taste', taste: 'tab' }], [frage({ ziel: 'tab' })]],
    [[{ art: 'oeffnen', app: 'rechner' }], [frage({ programm: 'rechner' })]],
  ]) {
    w.programm = 'testfenster';
    await w.schauen();
    w.fragen.length = 0;
    w.beimStart = () => { w.programm = 'calculatorapp'; };
    assert.equal((await w.fremd(...schritte)).ok, true, JSON.stringify(schritte));
    assert.deepEqual(w.fragen, soll);
  }
});

test('Fremdes im Zug: ohne Ja läuft nichts, und ein Ja zu «Senden» gilt nur für «Senden»', async () => {
  for (const schritt of [{ art: 'klicken', nummer: 1 }, { art: 'tippen', nummer: 4, text: 'x' }, { art: 'tippen', text: 'x' }, { art: 'taste', taste: 'tab' }, { art: 'oeffnen', app: 'rechner' }]) {
    for (const antwort of [async () => false, () => new Promise(() => {})]) {
      const w = aufbau();
      await w.schauen();
      w.antwort = antwort;
      assert.equal((await w.ablauf.aufruf('z', { schritte: [schritt] }, { fremd: true })).ok, false);
      assert.deepEqual(w.getan(), []);
      assert.equal(w.gestartet, undefined);
    }
  }
  const w = aufbau();
  await w.schauen();
  await w.ablauf.aufruf('z', { schritte: [{ art: 'klicken', nummer: 2 }, { art: 'taste', taste: 'tab' }, { art: 'taste', taste: 'tab' }] }, { fremd: true });
  assert.deepEqual(w.fragen.map((f) => f.art), ['senden', 'fremd']);
});

test('Fremdes im Zug: wechselt das Fenster während der Frage, läuft trotz Ja nichts', async () => {
  for (const schritt of [{ art: 'klicken', nummer: 1 }, { art: 'tippen', nummer: 4, text: 'x' }]) {
    const w = aufbau();
    await w.schauen();
    w.antwort = async () => { w.x = 300; return true; };
    assert.match((await w.ablauf.aufruf('z', { schritte: [schritt] }, { fremd: true })).text, /Schau neu/);
    assert.deepEqual(w.getan(), []);
  }
  const w = aufbau();
  await w.schauen();
  w.antwort = async () => { w.fokus = { ...w.fokus, id: 'anders' }; return true; };
  assert.match((await w.ablauf.aufruf('z', { schritte: [{ art: 'tippen', text: 'x' }] }, { fremd: true })).text, /Schau neu/);
  assert.deepEqual(w.getan(), []);
});
