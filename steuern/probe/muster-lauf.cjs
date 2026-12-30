// Test run without mouse, keyboard or focus: the real helper on a window of our own that stays at the back (Testfenster.cs).
// The whole run logic works as in the app; only «the window in front» is replaced by the test window.
// node steuern/probe/nebenan.cjs --node steuern/probe/muster-lauf.cjs [folder for the picture of the test window]
const assert = require('node:assert/strict');
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { starten } = require('./starten.cjs');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createAblauf } = require('../ablauf');
const { createHelfer, helferPfad } = require('../helfer');

async function main() {
  const bin = path.join(__dirname, '..', 'helfer', 'bin');
  const exe = path.join(bin, 'testfenster.exe');
  bauen('testfenster.exe', ['Testfenster.cs']);

  const fenster = starten(exe, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const zeilen = [];
  let bereit;
  const hwnd = new Promise((r) => { bereit = r; });
  readline.createInterface({ input: fenster.stdout }).on('line', (z) => { if (z.startsWith('fenster ')) bereit(z.slice(8)); else zeilen.push(z); });
  let helfer = null;
  try {
    const h = await Promise.race([hwnd, new Promise((_, n) => setTimeout(() => n(new Error('Testfenster kam nicht')), 10_000))]);
    helfer = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: [h], nurMuster: true, hinten: true });
    const zeiten = {};
    const vomTestfenster = {
      async ruf(befehl, a, ms) {
        const t = performance.now();
        const r = befehl === 'vorne' ? (await helfer.ruf('fenster')).find((f) => f.id.startsWith(`${h}:`)) || null : await helfer.ruf(befehl, a, ms);
        (zeiten[befehl] ??= []).push(Math.round(performance.now() - t));
        return r;
      },
      beenden: () => helfer.beenden(),
    };
    const fragen = [];
    const ablauf = createAblauf({ helfer: vomTestfenster, an: () => true, sichtbar: () => true, starten: async () => {}, fragen: async (f) => { fragen.push(f); return false; } });
    let r = await ablauf.aufruf('probe', {});
    assert.equal(r.ok, true, r.text);
    console.log(r.text);
    const nummer = (name) => Number(new RegExp(`^(\\d+) \\S+ «${name}»`, 'm').exec(r.text)[1]);
    // Pressing a button takes the focus: this run must not be able to do it
    const f0 = await vomTestfenster.ruf('vorne');
    const zwei = (await helfer.ruf('baum', { fenster: f0.id })).elemente.find((x) => x.name === 'Zwei');
    await assert.rejects(helfer.ruf('druecken', { fenster: f0.id, element: zwei.id, name: zwei.name }), { grund: 'nur-muster' });
    r = await ablauf.aufruf('probe', {});
    if (process.argv[2]) {
      fs.mkdirSync(process.argv[2], { recursive: true });
      fs.writeFileSync(path.join(process.argv[2], 'testfenster.png'), Buffer.from(r.bild.data, 'base64'));
    }
    const zugang = nummer('Zugang');
    const betreff = nummer('Betreff');
    const senden = nummer('Senden');
    r = await ablauf.aufruf('probe', { schritte: [{ art: 'tippen', nummer: betreff, text: 'Grüsse' }] });
    assert.equal(r.ok, true, r.text);
    assert.equal(zeilen.at(-1), 'betreff 6');
    // As the app starts it, the helper writes only into the window in front; no window is that on this desktop
    const streng = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: [h], nurMuster: true });
    try {
      const f1 = (await streng.ruf('fenster'))[0];
      const feld = (await streng.ruf('baum', { fenster: f1.id })).elemente.find((x) => x.name === 'Betreff');
      const davor = zeilen.length;
      await assert.rejects(streng.ruf('setzen', { fenster: f1.id, element: feld.id, name: feld.name, text: 'nie' }), { grund: 'nicht-vorne' });
      assert.equal(zeilen.length, davor);
    } finally { streng.beenden(); }
    r = await ablauf.aufruf('probe', { schritte: [{ art: 'klicken', nummer: senden }] });
    assert.equal(r.ok, false);
    assert.deepEqual(fragen, [{ art: 'senden', ziel: 'Senden', programm: 'testfenster', text: 'Grüsse' }]);
    assert.ok(!zeilen.includes('gesendet'));
    // The helper refuses the password field itself, not only the rules
    const f = await vomTestfenster.ruf('vorne');
    const e = (await helfer.ruf('baum', { fenster: f.id })).elemente.find((x) => x.name === 'Zugang');
    assert.equal(e.geschuetzt, true);
    await assert.rejects(helfer.ruf('setzen', { fenster: f.id, element: e.id, name: e.name, text: 'x' }), { grund: 'geschuetzt' });
    r = await ablauf.aufruf('probe', {});
    assert.match((await ablauf.aufruf('probe', { schritte: [{ art: 'tippen', nummer: zugang, text: 'x' }] })).text, /Passwort/);
    // `begrenzen` only ever narrows: a foreign window added later stays out, and nothing given up comes back
    await helfer.ruf('begrenzen', { fenster: `${h},${Number(h) + 2},65552` });
    assert.deepEqual((await helfer.ruf('fenster')).map((x) => x.id.split(':')[0]), [h]);
    await helfer.ruf('begrenzen', { fenster: '65552' });
    await helfer.ruf('begrenzen', { fenster: h });
    assert.deepEqual(await helfer.ruf('fenster'), []);
    await assert.rejects(helfer.ruf('baum', { fenster: f.id }), { grund: 'nicht-erlaubt' });
    ablauf.stopp();
    assert.match((await ablauf.aufruf('probe', {})).text, /gestoppt/);
    assert.equal(helfer.laeuft, false);
    console.log('Zeiten in ms:', JSON.stringify(zeiten));
    console.log('Muster-Lauf in Ordnung.');
  } finally {
    if (helfer) helfer.beenden();
    fenster.kill();
  }
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
