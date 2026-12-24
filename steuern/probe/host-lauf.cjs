// The real host in Electron: bar, question, marks, hook and helper, on a test window of our own. TAKES THE FOCUS (pressing
// a button brings its window forward), so only with --echte-eingabe and only when the person at this computer agreed.
// The bar's buttons are pressed from inside its page. About 20 seconds.
// Pictures come from our own windows only (never the screen); film.json + frames → film (see docs/abnahme).
// node steuern/probe/nebenan.cjs steuern/probe/host-lauf.cjs --echte-eingabe <empty folder for the frames>
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, screen } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { createHelfer, helferPfad } = require('../helfer');
const { createSteuernHost } = require('../steuern');

const ordner = path.resolve(process.argv.at(-1));
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-steuern-lauf-'));
app.setPath('userData', daten);
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const fensterMit = (titel) => BrowserWindow.getAllWindows().find((f) => f.getTitle() === titel || f.__titel === titel);

app.whenReady().then(async () => {
  if (!process.argv.includes('--echte-eingabe')) { console.error('Nur mit --echte-eingabe, nach dem Ja der Person.'); app.exit(1); return; }
  fs.mkdirSync(ordner, { recursive: true });
  const exe = path.join(__dirname, '..', 'helfer', 'bin', 'testfenster.exe');
  execFileSync(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/codepage:65001', `/out:${exe}`, path.join(__dirname, 'Testfenster.cs')]);
  const kind = spawn(exe, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  const zeilen = [];
  let bereit;
  const hwnd = new Promise((r) => { bereit = r; });
  readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z.startsWith('fenster ')) bereit(z.slice(8)); else zeilen.push(z); });
  let host = null;
  let kamera = null;
  const helfer = [];
  let filmt = true;
  const film = [];
  try {
    const h = await hwnd;
    const neu = () => { const x = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: [h] }); helfer.push(x); return x; };
    const echt = neu();
    const einer = async (x) => (await x.ruf('fenster')).find((f) => f.id.startsWith(`${h}:`)) || null;
    // «The window in front» is the test window: that is all that differs from the app
    await echt.ruf('holen', { fenster: (await einer(echt)).id });
    const amTestfenster = { ruf: (b, a, ms) => (b === 'vorne' ? einer(echt) : echt.ruf(b, a, ms)), beenden: () => echt.beenden() };
    let an = false;
    host = createSteuernHost({ an: () => an, einschalten: () => { an = true; }, helfer: amTestfenster, log: (z) => console.log(z) });
    const vorherFokus = BrowserWindow.getFocusedWindow();

    const linse = neu();
    const start = Date.now();
    kamera = (async () => {
      for (let n = 0; filmt; n++) {
        const t = Date.now() - start;
        const f = await einer(linse).catch(() => null);
        const leiste = fensterMit('SPACE Computer steuern');
        const marken = fensterMit('SPACE Marken');
        if (f) {
          const b = await linse.ruf('bild', { fenster: f.id }).catch(() => null);
          if (b) fs.writeFileSync(path.join(ordner, `${n}-fenster.png`), Buffer.from(b.daten, 'base64'));
          const eintrag = { n, t, leiste: false, marken: false };
          if (leiste && leiste.isVisible()) { fs.writeFileSync(path.join(ordner, `${n}-leiste.png`), (await leiste.webContents.capturePage()).toPNG()); eintrag.leiste = true; }
          if (marken && marken.isVisible()) {
            const r = screen.screenToDipRect(null, { x: f.x, y: f.y, width: f.breite, height: f.hoehe });
            const o = marken.getBounds();
            fs.writeFileSync(path.join(ordner, `${n}-marken.png`), (await marken.webContents.capturePage({ x: r.x - o.x, y: r.y - o.y, width: r.width, height: r.height })).toPNG());
            eintrag.marken = true;
          }
          film.push(eintrag);
        }
        await warten(60);
      }
    })();

    const druecken = async (id) => {
      const wc = fensterMit('SPACE Computer steuern').webContents;
      for (let i = 0; i < 100; i++) {
        if (await wc.executeJavaScript(`document.querySelector('#karte.an #${id}, #leiste.an #${id}') !== null`)) break;
        await warten(50);
      }
      await warten(1600); // time to read, and more than the first moment in which no click counts
      await wc.executeJavaScript(`document.getElementById('${id}').click()`);
    };
    const erwarten = (r, ok) => { assert.equal(r.ok, ok, r.text); return r; };
    await warten(700);
    const erster = host.aufruf('lauf', {});
    while (!fensterMit('SPACE Computer steuern')) await warten(20);
    await warten(300);
    await druecken('ja');
    let r = erwarten(await erster, true);
    const nummer = (name) => Number(new RegExp(`^(\\d+) \\S+ «${name}»`, 'm').exec(r.text)[1]);
    r = erwarten(await host.aufruf('lauf', { schritte: [{ art: 'zeigen', nummer: nummer('Gleich'), text: 'Hier rechnest du aus' }] }), true);
    await warten(1500);
    r = erwarten(await host.aufruf('lauf', {}), true);
    for (const name of ['Zwei', 'Plus', 'Zwei', 'Gleich']) { r = erwarten(await host.aufruf('lauf', { schritte: [{ art: 'klicken', nummer: nummer(name) }] }), true); await warten(250); }
    r = erwarten(await host.aufruf('lauf', { schritte: [{ art: 'tippen', nummer: nummer('Betreff'), text: '2+2 gibt 4' }] }), true);
    await warten(400);
    const senden = host.aufruf('lauf', { schritte: [{ art: 'klicken', nummer: nummer('Senden') }] });
    await druecken('nein');
    erwarten(await senden, false);
    assert.ok(!zeilen.includes('gesendet'));
    r = erwarten(await host.aufruf('lauf', {}), true);
    const letzter = host.aufruf('lauf', { schritte: [{ art: 'klicken', nummer: nummer('Senden') }] });
    await druecken('k-stopp');
    assert.match(erwarten(await letzter, false).text, /gestoppt/);
    assert.ok(zeilen.includes('anzeige 4'));
    assert.ok(!zeilen.includes('gesendet'));
    assert.equal(BrowserWindow.getFocusedWindow(), vorherFokus);
    await warten(2400);
    assert.equal(fensterMit('SPACE Computer steuern').isVisible(), false);
    console.log('Host-Lauf in Ordnung.');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    filmt = false;
    await kamera;
    fs.writeFileSync(path.join(ordner, 'film.json'), JSON.stringify(film));
    if (host) host.shutdown();
    for (const x of helfer) x.beenden();
    kind.kill();
    app.exit(process.exitCode || 0);
  }
});
process.on('exit', () => { try { fs.rmSync(daten, { recursive: true, force: true }); } catch { /* still in use */ } });
