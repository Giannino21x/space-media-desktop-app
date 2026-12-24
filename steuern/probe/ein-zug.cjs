// The one run that proves everything with real input: the calculator does 2+2, with the real bar, marks, question, a stop
// with Esc and a film. TAKES FOCUS AND KEYBOARD for about 25 seconds, so only with --echte-eingabe and only in the time
// the person at this computer agreed to. Ends by itself after 55 seconds at the latest.
//
// It works with one window: the calculator it opened itself. Every helper is bound to it (`begrenzen`) before anything
// else, and without it in front the run ends before the first key. The person's own click or key ends the run too.
// The bar's buttons are pressed from inside its page. Pictures show the calculator, the bar and the marks, never the screen.
//
//   npx electron steuern/probe/ein-zug.cjs --echte-eingabe <new folder>   the run; then film.cjs makes the film
//   npx electron steuern/probe/ein-zug.cjs --trocken <new folder>         same steps on a pretend calculator: no window
//                                                                         appears, no key hook, no helper, no input
const { app, BrowserWindow, screen } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const trocken = process.argv.includes('--trocken');
const echt = process.argv.includes('--echte-eingabe');
const ordner = path.resolve(process.argv.at(-1));
const FRIST_MS = 55_000;
const LANG = '1+'.repeat(300); // seconds of typing: long enough to stop in the middle
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
if (trocken === echt || process.argv.at(-1).startsWith('--') || fs.existsSync(ordner)) {
  console.error('Nur mit --echte-eingabe (nach dem Ja der Person) oder --trocken, dann ein neuer Ordner.');
  process.exit(1);
}
fs.mkdirSync(ordner, { recursive: true });
app.setPath('userData', path.join(ordner, 'profil'));

const attrappe = trocken ? require('./attrappe.cjs').einrichten({ BrowserWindow }) : null;
const { createHelfer, helferPfad } = require('../helfer');
const { createSteuernHost } = require('../steuern');

const netz = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const werkzeug = path.join(__dirname, '..', 'helfer', 'bin', 'rechner.exe');
const rechner = attrappe ? attrappe.rechner : {
  bauen: () => execFileSync(path.join(netz, 'csc.exe'), ['/nologo', '/codepage:65001', `/lib:${path.join(netz, 'WPF')}`, '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll', `/out:${werkzeug}`, path.join(__dirname, 'Rechner.cs')], { windowsHide: true }),
  ruf: (...a) => execFileSync(werkzeug, a, { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim(),
  oeffnen: () => spawn('calc.exe', [], { stdio: 'ignore', detached: true }).unref(),
};
const anzeige = (h) => (/-?[\d.,’' ]*\d/.exec(rechner.ruf('lesen', h)) || [''])[0].trim();

async function lauf({ start, merken }) {
  rechner.bauen();
  const vorher = new Set(rechner.ruf('suchen').split(/\r?\n/));
  rechner.oeffnen();
  let h = null;
  for (let i = 0; i < 40 && !h; i++) { await warten(150); h = rechner.ruf('suchen').split(/\r?\n/).find((x) => x && !vorher.has(x)) || null; }
  if (!h) throw new Error('Es ging kein neuer Rechner auf. Abbruch, nichts getippt.');
  merken.h = h;
  await warten(500);

  const eigene = () => [...new Set([process.pid, ...app.getAppMetrics().map((p) => p.pid)])].filter((p) => p > 0);
  const neu = () => { const x = attrappe ? attrappe.helfer() : createHelfer({ pfad: helferPfad(), eigene, nurFenster: [h] }); merken.helfer.push(x); return x; };
  const amRechner = (f) => !!f && f.id.startsWith(`${h}:`);
  const hand = neu();
  const linse = neu(); // the camera, and later the person's Esc
  if (!amRechner(await hand.ruf('vorne'))) {
    const f = (await hand.ruf('fenster')).find(amRechner);
    if (f) await hand.ruf('holen', { fenster: f.id }).catch(() => {});
  }
  await warten(200);
  if (!amRechner(await hand.ruf('vorne'))) throw new Error('Der Rechner ist nicht vorne. Abbruch, nichts getippt.');

  let an = false;
  const host = createSteuernHost({ an: () => an, einschalten: () => { an = true; }, helfer: hand, log: (z) => console.log(`${((Date.now() - start) / 1000).toFixed(1)} s  ${z}`) });
  merken.host = host;
  const seite = (titel) => BrowserWindow.getAllWindows().find((f) => f.__titel === titel);
  const leiste = () => seite('SPACE Computer steuern');

  merken.kamera = (async () => {
    for (let n = 0; merken.filmt; n++) {
      const t = Date.now() - start;
      const f = await linse.ruf('vorne').catch(() => null);
      const b = amRechner(f) ? await linse.ruf('bild', { fenster: f.id }).catch(() => null) : null;
      if (b && merken.filmt) {
        fs.writeFileSync(path.join(ordner, `${n}-fenster.png`), Buffer.from(b.daten, 'base64'));
        const eintrag = { n, t, leiste: false, marken: false };
        const l = leiste();
        const m = seite('SPACE Marken');
        if (l && l.isVisible()) { fs.writeFileSync(path.join(ordner, `${n}-leiste.png`), (await l.webContents.capturePage()).toPNG()); eintrag.leiste = true; }
        if (m && m.isVisible()) {
          const r = screen.screenToDipRect(null, { x: f.x, y: f.y, width: f.breite, height: f.hoehe });
          const o = m.getBounds();
          fs.writeFileSync(path.join(ordner, `${n}-marken.png`), (await m.webContents.capturePage({ x: r.x - o.x, y: r.y - o.y, width: r.width, height: r.height })).toPNG());
          eintrag.marken = true;
        }
        merken.film.push(eintrag);
      }
      await warten(60);
    }
  })().catch((err) => console.error(`Kamera: ${err.message}`));

  const druecken = async (id) => {
    let da = false;
    for (let i = 0; i < 100 && !da; i++) {
      const wc = leiste() && leiste().webContents;
      da = !!wc && !wc.isLoading() && await wc.executeJavaScript(`document.querySelector('#karte.an #${id}, #leiste.an #${id}') !== null`);
      if (!da) await warten(50);
    }
    if (!da) throw new Error(`Der Knopf «${id}» kam nicht.`);
    await warten(1500); // time to read, and more than the first moment in which no click counts
    await leiste().webContents.executeJavaScript(`document.getElementById('${id}').click()`);
  };
  const rufen = async (schritte, ok = true) => { const r = await host.aufruf('zug', schritte ? { schritte } : {}); assert.equal(r.ok, ok, r.ok ? 'Der Schritt hätte nicht laufen dürfen.' : r.text); return r; };
  const nummer = (r, name) => { const t = new RegExp(`^(\\d+) \\S+ «(?:${name})»`, 'm').exec(r.text); if (!t) throw new Error(`Kein Knopf ${name} im Rechner.`); return Number(t[1]); };
  const beleg = (satz) => { merken.belege.push(satz); console.log(`✓ ${satz}`); };
  const GLEICH = 'Ist gleich|Equals';
  const LOESCHEN = 'Löschen|Clear';

  // 1. The switch is off: the bot offers it, one click turns it on
  const erster = rufen();
  await druecken('ja');
  let r = await erster;
  assert.equal(an, true);
  fs.writeFileSync(path.join(ordner, 'blick.png'), Buffer.from(r.bild.data, 'base64'));
  beleg('Angebot zum Einschalten, ein Klick, der Bot sieht den Rechner');

  // 2. A mark
  await rufen([{ art: 'zeigen', nummer: nummer(r, GLEICH), text: 'Hier rechnest du aus' }]);
  assert.equal(seite('SPACE Marken').isVisible(), true);
  await warten(1500);
  beleg('Marke am Knopf «Ist gleich»');

  // 3. 2+2: real keys, then the real button. This button never asks
  r = await rufen([{ art: 'tippen', text: '2+2' }]);
  await rufen([{ art: 'klicken', nummer: nummer(r, GLEICH) }]);
  assert.equal(anzeige(h), '4', 'Die Anzeige zeigt nicht 4.');
  beleg('2+2 getippt, «Ist gleich» gedrückt, die Anzeige zeigt 4');
  await warten(600);

  // 4. A question, and a no that holds
  r = await rufen();
  const frage = rufen([{ art: 'klicken', nummer: nummer(r, LOESCHEN) }], false);
  await druecken('nein');
  assert.match((await frage).text, /Nein gesagt/);
  assert.equal(anzeige(h), '4', 'Nach dem Nein steht nicht mehr 4 da.');
  beleg('Rückfrage vor «Löschen», Nein, die 4 steht noch da');

  // 5. Esc in the middle of typing
  let zuEnde = 0;
  const tippen = rufen([{ art: 'tippen', text: LANG }], false).then((x) => { zuEnde = Date.now(); return x; });
  tippen.catch(() => {});
  await warten(700);
  const vorne = await linse.ruf('vorne');
  if (!amRechner(vorne)) throw new Error('Der Rechner ist nicht mehr vorne. Abbruch vor Esc.');
  let esc = 0;
  for (let i = 0; i < 20 && !esc; i++) {
    const feld = await linse.ruf('fokus', { fenster: vorne.id });
    const ab = Date.now();
    try { await linse.ruf('taste', { fenster: vorne.id, element: feld.id, tasten: [27] }); esc = ab; } catch (err) { if (err.grund !== 'taste-gehalten') throw err; await warten(7); }
  }
  assert.ok(esc, 'Esc ging nicht hinaus.');
  assert.match((await tippen).text, /gestoppt/);
  assert.equal(hand.laeuft, false);
  const nachher = anzeige(h);
  await warten(700);
  assert.equal(anzeige(h), nachher, 'Nach dem Stopp kam noch eine Taste an.');
  assert.match((await rufen(undefined, false)).text, /gestoppt/);
  beleg(`Esc mitten im Tippen: nach ${zuEnde - esc} ms Schluss, der Helfer ist weg, keine Taste mehr, ein weiterer Aufruf läuft nicht`);
  await warten(1700);
  assert.equal(leiste().isVisible(), false);
  beleg('Die Leiste geht von selbst weg');
}

// A page's own <title> replaces the window title: remember the one the host gave
// The bar's window goes before the end of the run: Electron must not quit with it
app.on('window-all-closed', () => {});
app.on('browser-window-created', (_e, f) => { f.__titel = f.getTitle(); });

app.whenReady().then(async () => {
  const start = Date.now();
  const merken = { h: null, helfer: [], host: null, kamera: null, filmt: true, film: [], belege: [] };
  let code = 0;
  let uhr;
  try {
    await Promise.race([lauf({ start, merken }), new Promise((_, nein) => { uhr = setTimeout(() => nein(new Error('Zeit um.')), FRIST_MS); })]);
  } catch (err) {
    console.error(`✗ ${err.message}`);
    code = 1;
  }
  clearTimeout(uhr);
  merken.filmt = false;
  // First everything that could still press a key, then the windows
  for (const x of merken.helfer) x.beenden();
  if (merken.host) merken.host.shutdown();
  await Promise.race([merken.kamera, warten(1500)]);
  // The calculator this run opened, no other window
  try { if (merken.h) rechner.ruf('schliessen', merken.h); } catch { /* already closed */ }
  const sekunden = (Date.now() - start) / 1000;
  fs.writeFileSync(path.join(ordner, 'film.json'), JSON.stringify(merken.film));
  fs.writeFileSync(path.join(ordner, 'belege.json'), JSON.stringify({ trocken, ok: code === 0, sekunden, bilder: merken.film.length, belege: merken.belege }, null, 2));
  console.log(`${code ? 'Nicht durchgelaufen' : 'Alles belegt'}, ${sekunden.toFixed(1)} s, ${merken.film.length} Bilder.`);
  app.exit(code);
});
