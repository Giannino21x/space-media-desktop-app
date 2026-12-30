// «Computer steuern» only for the firm the server names (insel/frei.js): the real island, the real tray menu and the real
// steering host against a played server, once for our own firm, another one, an older server, one that never answers, and
// signed out. insel.json says «on and confirmed» in every case. Then the account changes while the bot works.
//   node steuern/probe/nebenan.cjs steuern/probe/sperre-lauf.cjs [<…>/resources/app.asar]
// With a path the code comes from that finished package, without from this folder. The helper is made of paper.
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const arg = process.argv[process.argv.findIndex((a) => a.endsWith('sperre-lauf.cjs')) + 1];
const quelle = arg ? path.resolve(arg) : path.join(__dirname, '..', '..');
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-sperre-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
const bis = async (f, ms = 5000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };

const ANTWORT = {
  intern: (r) => r({ inselSteuernFrei: true, inselSteuern: true }),
  fremd: (r) => r({ inselSteuernFrei: false, inselSteuern: true }),
  'alter Server': (r) => r({ inselSteuern: true }),
  stumm: () => {},
  abgemeldet: (r) => r({}, 401),
};
const sitzung = (konto) => `base64-${Buffer.from(JSON.stringify({ access_token: `k.${Buffer.from(JSON.stringify({ sub: konto })).toString('base64url')}.u` })).toString('base64url')}`;

const fenster = { id: '7:1:1', programm: 'testfenster', x: 0, y: 0, breite: 400, hoehe: 300 };

app.whenReady().then(async () => {
  console.log(`Quelle: ${arg ? 'das Paket' : 'dieser Ordner'}, Version ${JSON.parse(fs.readFileSync(path.join(quelle, 'package.json'), 'utf8')).version}`);
  const { createInselHost } = require(path.join(quelle, 'insel', 'insel.js'));
  const { createSteuernHost } = require(path.join(quelle, 'steuern', 'steuern.js'));
  const haupt = fs.readFileSync(path.join(quelle, 'main.js'), 'utf8').replace(/\r\n/g, '\n');
  pruefen('main.js gibt dem Host die Erlaubnis des Servers mit', /createSteuernHost\(\{\s*frei: \(\) => insel\.steuernFrei,/.test(haupt));
  const trayQuelle = haupt.slice(haupt.indexOf('function trayMenue()'), haupt.indexOf('\n}\n', haupt.indexOf('function trayMenue()')) + 2);
  let wer = 'intern';
  const dienst = http.createServer((q, r) => {
    const senden = (d, status = 200) => r.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(d));
    if (q.url === '/api/voice/status') { ANTWORT[wer](senden); return; }
    if (wer === 'abgemeldet') { senden({}, 401); return; }
    const d = { '/api/profile': { id: 'u', first_name: 'Test' }, '/api/runs/laufend': {} }[q.url];
    senden(d || {}, d ? 200 : 404);
  });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  const appUrl = `http://127.0.0.1:${dienst.address().port}`;

  async function aufbauen(name) {
    const ordner = path.join(daten, name.replace(/\W/g, '-'));
    fs.mkdirSync(ordner);
    fs.writeFileSync(path.join(ordner, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: false, begruesst: true, toene: false, zeigen: true, steuern: true, steuernBestaetigt: true, steuernCloudGesehen: true, steuernFrei: true, inselSteuernFrei: true }));
    const w = { rufe: [], app: [], log: [] };
    const helfer = {
      async ruf(b) {
        w.rufe.push(b);
        if (b === 'vorne') return fenster;
        if (b === 'baum') return { fenster, elemente: [{ id: 'a', rolle: 'knopf', name: 'Weiter', x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true }] };
        if (b === 'bild') return { daten: 'X', mime: 'image/png', breite: 400, hoehe: 300, x: 0, y: 0, faktor: 1 };
        return true;
      },
      beenden() {},
    };
    const insel = w.insel = createInselHost({ steuern: () => w.steuern, beiEinstellungen: (e) => { w.app.push(e); if (w.steuern) w.steuern.schalterGeaendert(); }, appUrl, appPartition: `sperre-${name}`, userDataDir: ordner, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, seite: { da: () => true, zug() {}, stopp() {} }, log: (z) => w.log.push(z), appFokussiert: () => false });
    w.steuern = createSteuernHost({ frei: () => insel.steuernFrei, an: (wolke) => (wolke ? insel.steuernInCloud : insel.steuern), einschalten: (wolke) => insel.steuernSchalten(true, { wolke }), anzeige: insel.anzeige, helfer, gezeigtes: () => ({ ergebnis: { ok: true, text: 'gezeigt' }, ort: { x: 1, y: 1 } }), log: (z) => w.log.push(z) });
    insel.starten();
    const seite = () => BrowserWindow.getAllWindows().find((f) => f.getTitle() === 'SPACE Insel');
    await bis(() => seite() && !seite().webContents.isLoading());
    await warten(700); // the server had its time to answer
    w.js = (code) => seite().webContents.executeJavaScript(code);
    /** The rows of «Anpassen» › «Bot am Computer», as they stand there */
    w.blatt = async () => {
      await w.js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
      await bis(async () => (await w.js("document.getElementById('insel').dataset.modus")) === 'offen', 2000);
      return w.js("(() => { const t = document.querySelector('[data-tab=\"einstellungen\"]'); if (t.getAttribute('aria-pressed') !== 'true') t.click(); [...document.querySelectorAll('.e-gruppen button')].at(-1).click(); return [...document.querySelectorAll('.einstellungen [role=\"switch\"]')].map((s) => s.getAttribute('aria-label')); })()");
    };
    w.tray = () => {
      let menue = [];
      new Function('tray', 'app', 'Menu', 'insel', 'APP_NAME', 'IM_HINTERGRUND_ARG', 'zeigen', 'mitWindowsStarten', 'updateSuchen', `${trayQuelle}\ntrayMenue();`)(
        { setContextMenu: (m) => { menue = m; } }, { getLoginItemSettings: () => ({}), getVersion: () => '0', isPackaged: false }, { buildFromTemplate: (m) => m }, insel, 'x', 'y', () => {}, () => {}, () => {});
      return menue.map((m) => m.label).filter(Boolean);
    };
    w.zu = async () => { w.steuern.shutdown(); insel.shutdown(); await bis(() => !BrowserWindow.getAllWindows().length, 2000); };
    return w;
  }

  async function istZu(w, wo) {
    const schalter = await w.blatt();
    pruefen(`${wo}: im Blatt «Anpassen» fehlt der Schalter, «Auf etwas zeigen» steht da`, !schalter.includes('Computer steuern') && schalter.includes('Auf etwas zeigen'));
    pruefen(`${wo}: im Menü neben der Uhr fehlt er`, !w.tray().includes('Computer steuern') && w.tray().includes('SPACE Pet anzeigen'));
    const e = w.insel.einstellungenFuerApp();
    pruefen(`${wo}: die Einstellungen der App bekommen ihn nicht`, !('steuern' in e) && !('steuernFragt' in e) && e.zeigen === true);
    w.insel.einstellungSetzen('steuern', true);
    w.insel.steuernSchalten(true, { wolke: true });
    pruefen(`${wo}: die Datei von Hand und jedes Einschalten ändern nichts`, !w.insel.steuern && !w.insel.steuernInCloud && w.steuern.einschaltenFragen({}) === null);
    const vorher = w.rufe.length;
    const r = [await w.steuern.aufruf('fern', {}), await w.steuern.aufruf('fern', { schritte: [{ art: 'klicken', nummer: 1 }] }), await w.steuern.aufruf('wolke', {}, { wolke: true })];
    pruefen(`${wo}: jeder Aufruf wird abgelehnt, ohne Blick auf den Bildschirm`, r.every((x) => x.ok === false && !x.bild) && w.rufe.length === vorher);
    pruefen(`${wo}: die Insel fragt nichts`, (await w.js("!document.getElementById('z-ja').closest('[hidden]') && document.getElementById('insel').dataset.modus === 'zug'")) === false);
    pruefen(`${wo}: was sie zeigt, kommt an`, w.steuern.gezeigtes('z', 'k').ok === true);
  }

  for (wer of ['fremd', 'alter Server', 'stumm', 'abgemeldet']) {
    console.log(`--- ${wer}`);
    const w = await aufbauen(wer);
    await istZu(w, wer);
    await w.zu();
  }

  wer = 'intern';
  console.log('--- intern');
  const w = await aufbauen(wer);
  const cookies = session.fromPartition('sperre-intern').cookies;
  const anmelden = (konto) => cookies.set({ url: appUrl, name: 'sb-probe-auth-token', value: sitzung(konto) });
  await anmelden('a');
  pruefen('intern: der Server erlaubt es', await bis(() => w.insel.steuernFrei));
  pruefen('intern: der Schalter steht im Blatt und im Menü', (await w.blatt()).includes('Computer steuern') && w.tray().includes('Computer steuern') && w.insel.einstellungenFuerApp().steuern === true);
  // Four seconds after the last stop the host takes no turn it does not know (steuern.js, NACH_STOPP_MS)
  await warten(4200);
  pruefen('intern: der Bot sieht den Bildschirm', (await w.steuern.aufruf('eigen', {})).ok === true && (await w.steuern.aufruf('eigen', { schritte: [{ art: 'scrollen', nummer: 1, richtung: 'runter' }] })).ok === true);
  console.log('--- Kontowechsel, während der Bot arbeitet');
  pruefen('der Zug läuft', w.steuern.arbeitet);
  wer = 'fremd';
  const seit = Date.now();
  await anmelden('b');
  pruefen(`das andere Konto: sofort aus (${Date.now() - seit} ms), der Zug ist gestoppt`, await bis(() => !w.insel.steuernFrei && !w.steuern.arbeitet, 250));
  await warten(2500); // the stop is told at the island, then it is at rest again
  await istZu(w, 'nach dem Wechsel');
  wer = 'intern';
  await anmelden('a');
  pruefen('zurück im eigenen Konto: wieder da', await bis(() => w.insel.steuernFrei, 3000) && w.tray().includes('Computer steuern'));
  await cookies.remove(appUrl, 'sb-probe-auth-token');
  pruefen('abgemeldet: sofort aus', await bis(() => !w.insel.steuernFrei, 250));
  await w.zu();
  dienst.closeAllConnections();
  dienst.close();
  console.log(fehler ? `${fehler} Fehler` : 'Sperre-Lauf in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
