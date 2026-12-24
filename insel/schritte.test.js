// node --test insel/schritte.test.js — the bot's steps of a turn in the cloud, fetched, run through the host, handed in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { BILD_MAX, SCHRITTE_PFAD, createSchritte } = require('./schritte');

const SCHEIN = `11111111-1111-4111-8111-111111111111.abcdefghijklmnopqrstuv.${'s'.repeat(43)}`;
const WERT = 'w'.repeat(43);
const SCHRITTE = [{ art: 'tippen', text: 'KENNWORT-7319' }];
const ERGEBNIS = { ok: true, text: 'Fenster vorne: KENNWORT-7319', bild: { data: 'QUJD', mimeType: 'image/png' } };

function aufbau(o = {}) {
  const w = { rufe: [], log: [], host: [], an: true, laeuft: { status: 204 }, warten: null, zeit: 0 };
  w.schritte = createSchritte({
    taktMs: 5,
    jetzt: () => w.zeit,
    api: async (pfad, opts) => {
      const b = JSON.parse(opts.body);
      w.rufe.push({ pfad, ...opts, body: b });
      if (b.art === 'holen') { if (o.beimHolen) o.beimHolen(w); if (o.wirft) throw new Error('KENNWORT-7319'); return o.holen || { status: 200, daten: { schritte: SCHRITTE } }; }
      if (b.art === 'laeuft') { if (!w.laeuft) throw new Error('Netz weg'); return w.laeuft; }
      return { status: o.abgabe || 204 };
    },
    host: () => (o.ohneHost ? null : {
      aufruf: async (id, angaben, mehr) => { w.host.push(['aufruf', id, angaben, mehr]); if (w.warten) await w.warten; return o.ergebnis || ERGEBNIS; },
      zugEnde: (id) => { w.host.push(['zugEnde', id]); if (w.weiter) w.weiter(); },
    }),
    laeuft: () => w.an,
    verkleinern: (b, max) => (o.klein ? o.klein(b, max) : null),
    log: (z) => w.log.push(z),
  });
  return w;
}
const arten = (w) => w.rufe.map((r) => r.body.art);
const sauber = (w) => assert.doesNotMatch(w.log.join(), /KENNWORT|QUJD|abcdefg|www/);

test('holt die Schritte selbst, führt sie über den Host aus und gibt das Ergebnis ab, nur an den festen Pfad', async () => {
  const w = aufbau();
  assert.equal(await w.schritte(4, { schein: SCHEIN, pfad: 'https://fremd.example', schritte: [{ art: 'taste', taste: 'enter' }] }, WERT), true);
  assert.deepEqual(w.host, [['aufruf', 'insel-4', { schritte: SCHRITTE }, { wolke: true, fremd: true }]]);
  assert.deepEqual(arten(w), ['holen', 'ergebnis']);
  assert.deepEqual(w.rufe[1].body.ergebnis, ERGEBNIS);
  for (const r of w.rufe) assert.deepEqual([r.pfad, r.redirect, r.method, r.body.schein, r.body.wert], [SCHRITTE_PFAD, 'error', 'POST', SCHEIN, WERT]);
  sauber(w);
});

test('«fremd» sagt der Server mit den Schritten; nur ein klares Nein von ihm ist ein Nein', async () => {
  for (const [fremd, soll] of [[false, false], [true, true], [undefined, true], ['false', true]]) {
    const w = aufbau({ holen: { status: 200, daten: { schritte: SCHRITTE, fremd } } });
    await w.schritte(4, { schein: SCHEIN, fremd: false }, WERT);
    assert.deepEqual(w.host[0][3], { wolke: true, fremd: soll });
  }
});

test('ohne Host, mit kaputtem Schein, ohne Schritte beim Server, nach einem Stopp: am Computer läuft nichts', async () => {
  for (const [o, m] of [[{ ohneHost: true }, {}], [{}, { schein: `${SCHEIN}"` }], [{}, { schein: 5 }], [{ holen: { status: 404, daten: null } }, {}], [{ holen: { status: 200, daten: null } }, {}], [{ wirft: true }, {}], [{ beimHolen: (w) => { w.an = false; } }, {}]]) {
    const w = aufbau(o);
    assert.equal(await w.schritte(4, { schein: SCHEIN, ...m }, WERT), false);
    assert.deepEqual(w.host, []);
    sauber(w);
  }
});

test('schaut nur: ohne Schritte geht ein leerer Aufruf an den Host', async () => {
  const w = aufbau({ holen: { status: 200, daten: { schritte: null } } });
  await w.schritte(4, { schein: SCHEIN }, WERT);
  assert.deepEqual(w.host[0][2], {});
});

test('während einer Rückfrage meldet sie sich; wartet beim Server niemand mehr, hört auch der Computer auf', async () => {
  const w = aufbau();
  w.warten = new Promise((r) => { w.weiter = r; });
  const lauf = w.schritte(4, { schein: SCHEIN }, WERT);
  while (arten(w).filter((a) => a === 'laeuft').length < 3) await new Promise((r) => setTimeout(r, 2));
  assert.equal(w.host.length, 1);
  w.laeuft = { status: 404 };
  assert.equal(await lauf, false);
  assert.deepEqual(w.host[1], ['zugEnde', 'insel-4']);
  assert.ok(!arten(w).includes('ergebnis'));
});

test('ein kurzer Aussetzer der Leitung stört nicht, zwanzig Sekunden Stille beenden den Lauf', async () => {
  const w = aufbau();
  w.warten = new Promise((r) => { w.weiter = r; });
  const lauf = w.schritte(4, { schein: SCHEIN }, WERT);
  w.laeuft = null;
  while (arten(w).filter((a) => a === 'laeuft').length < 3) await new Promise((r) => setTimeout(r, 2));
  assert.equal(w.host.length, 1);
  w.zeit = 20_000;
  assert.equal(await lauf, false);
  assert.deepEqual(w.host[1], ['zugEnde', 'insel-4']);
});

test('ein grosses Bild wird kleiner; geht das nicht, fehlt es, und der Text sagt es', async () => {
  const gross = { ...ERGEBNIS, bild: { data: 'A'.repeat(BILD_MAX + 1), mimeType: 'image/png' } };
  const klein = aufbau({ ergebnis: gross, klein: () => ({ data: 'QQ==', mimeType: 'image/jpeg' }) });
  await klein.schritte(4, { schein: SCHEIN }, WERT);
  assert.deepEqual(klein.rufe[1].body.ergebnis.bild, { data: 'QQ==', mimeType: 'image/jpeg' });
  const ohne = aufbau({ ergebnis: gross });
  await ohne.schritte(4, { schein: SCHEIN }, WERT);
  assert.equal(ohne.rufe[1].body.ergebnis.bild, undefined);
  assert.match(ohne.rufe[1].body.ergebnis.text, /Bild war zu gross/);
});

test('nur ein Zug, dem die Hülle es anbot, und die Seite sieht die Schritte nie', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'insel.js'), 'utf8');
  assert.match(quelle, /const steuert = !!lage && lage\.steuernCloud === true && !!steuern\(\);/);
  assert.match(quelle, /else if \(m\.art === 'schritte'\) \{ if \(fahrt\.steuern\) void schritte\(m\.zug, m, fahrt\.wert\); \}/);
  // The sentence where the screen goes: before the first call in the cloud, in the question and in the shell's window
  assert.match(quelle, /get steuernInCloud\(\) \{ return einstellungen\.steuern === true && einstellungen\.steuernCloudGesehen === true; \}/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /an: \(wolke\) => \(wolke \? insel\.steuernInCloud : insel\.steuern\)/);
  assert.match(main, /createPcFrage\(\{ dialog, name: APP_NAME \}\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'pc-frage.js'), 'utf8'), /frage\.wolke \? \['', WOLKE\] : \[\]/);
  const { WOLKE, worte } = require('./ui/fragen');
  assert.match(WOLKE, /Cloud.*unseren Server.*KI-Modell/);
  assert.ok(worte({ art: 'einschalten', wolke: true }).ort.endsWith(WOLKE));
  assert.ok(!worte({ art: 'einschalten' }).ort.includes('Cloud'));
  const w = worte({ art: 'fremd', ziel: 'Weiter', programm: 'chrome', text: 'x' });
  assert.equal(w.frage, 'Darf ich jetzt in Chrome arbeiten?');
  assert.match(w.ort, /^Als Nächstes: «Weiter»\. .*Fremdes gelesen/);
  assert.equal(worte({ art: 'fremd' }).frage, 'Darf ich jetzt an deinem Computer arbeiten?');
});
