const test = require('node:test');
const assert = require('node:assert/strict');
const { createStand, standFuerInsel } = require('./stand');

const BEREIT = { ok: true, status: 200, daten: { bereit: true, weg: 'rechner', titel: 'Bereit', satz: 'Sag mir, was ich am Computer tun soll, zum Beispiel:', beispiel: 'Öffne den Rechner' } };
const LIMIT = { ok: true, status: 200, daten: { bereit: false, grund: 'limit', titel: 'Geht gerade nicht', satz: 'Dein Claude-Konto ist am Limit bis 14:30 Uhr.' } };

function aufbau(antwort, o = {}) {
  const gezeigt = [], gefragt = [];
  const s = { an: true, frei: true, ...o };
  const stand = createStand({
    api: async (pfad) => { gefragt.push(pfad); return typeof antwort === 'function' ? antwort(gefragt.length) : antwort; },
    geraet: async () => ('geraet' in s ? s.geraet : 'pc-1'), an: () => s.an, frei: () => s.frei, zeigen: (d) => gezeigt.push(d), zone: 'Europe/Zurich',
  });
  return { stand, gezeigt, gefragt, s };
}

test('on: asks for this computer and shows ready with the sentence to tap', async () => {
  const { stand, gezeigt, gefragt } = aufbau(BEREIT);
  await stand.geschaltet();
  assert.deepEqual(gefragt, ['/api/computer-stand?wolke=1&zone=Europe%2FZurich&geraet=pc-1']);
  assert.equal(gezeigt.length, 1);
  assert.deepEqual([gezeigt[0].titel, gezeigt[0].beispiel, gezeigt[0].wash], ['Bereit', 'Öffne den Rechner', 'gruen']);
});

test('on, not ready: the reason of the server, no sentence to tap', async () => {
  const { stand, gezeigt, gefragt } = aufbau(LIMIT, { geraet: null });
  await stand.geschaltet();
  assert.doesNotMatch(gefragt[0], /geraet/);
  assert.equal(gezeigt[0].satz, 'Dein Claude-Konto ist am Limit bis 14:30 Uhr.');
  assert.equal(gezeigt[0].beispiel, undefined);
});

test('off: says so at once and asks nobody', async () => {
  const { stand, gezeigt, gefragt } = aufbau(BEREIT, { an: false });
  await stand.geschaltet();
  assert.deepEqual(gefragt, []);
  assert.equal(gezeigt[0].titel, 'Aus');
});

test('an app without the address says nothing, no connection and signed out say so', async () => {
  for (const [r, soll] of [[{ ok: false, status: 404, daten: null }, null], [{ ok: true, status: 200, daten: { neu: 1 } }, null], [{ ok: true, status: 200, daten: null }, null]]) assert.equal(standFuerInsel(r), soll);
  assert.match(standFuerInsel({ ok: false, status: 401, daten: null }).satz, /an\.$/);
  const { stand, gezeigt } = aufbau(() => { throw new Error('offline'); });
  await stand.geschaltet();
  assert.match(gezeigt[0].satz, /nicht prüfen/);
});

test('switched off while it asks, or a turn began: the old answer stays away', async () => {
  let los;
  const warten = new Promise((r) => { los = r; });
  const a = aufbau(async (n) => { if (n === 1) await warten; return BEREIT; });
  const erster = a.stand.geschaltet();
  a.s.an = false;
  await a.stand.geschaltet();
  los();
  await erster;
  assert.deepEqual(a.gezeigt.map((d) => d.titel), ['Aus']);
  const b = aufbau(BEREIT, { frei: false });
  await b.stand.geschaltet();
  b.s.an = false;
  await b.stand.geschaltet();
  assert.deepEqual(b.gezeigt, []);
});

test('insel.js speaks only when the switch really changed, and never logs a sentence', () => {
  const quelle = require('fs').readFileSync(require('path').join(__dirname, 'insel.js'), 'utf8');
  assert.match(quelle, /keys\.includes\('steuern'\) && vorher\.steuern !== einstellungen\.steuern\) void stand\.geschaltet\(\)/);
  assert.match(quelle, /createStand\(\{ api, geraet, an: steuernAn,/); // never where the server does not allow it (frei.js)
  assert.doesNotMatch(require('fs').readFileSync(require('path').join(__dirname, 'stand.js'), 'utf8'), /console\.|\blog\(/);
});
