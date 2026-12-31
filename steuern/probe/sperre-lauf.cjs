// «Computer steuern» and «Auf etwas zeigen» only for the firm the server names (insel/frei.js): the real island, frame, pet,
// tray menu and steering host against a played server, once for our own firm, another one, an older server, one that never answers, and
// signed out. insel.json says «on and confirmed» in every case. Then the account changes while the bot works, and while she points.
// Keys and mouse are events of the hook, never real input.
//   node steuern/probe/nebenan.cjs steuern/probe/sperre-lauf.cjs [<…>/resources/app.asar]
// With a path the code comes from that finished package, without from this folder. The helper is made of paper.
// Alone: Ctrl+Alt+Z belongs to one program at a time, another probe with an island beside it takes it away.
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, globalShortcut, session } = require('electron');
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
  intern: (r) => r({ inselSteuernFrei: true, inselZeigenFrei: true, inselSteuern: true }),
  'intern, Server kennt nur eine Antwort': (r) => r({ inselSteuernFrei: true, inselSteuern: true }),
  fremd: (r) => r({ inselSteuernFrei: false, inselZeigenFrei: false, inselSteuern: true, inselZeigen: true }),
  'fremd, die Firma darf zeigen': (r) => r({ inselSteuernFrei: false, inselZeigenFrei: true, inselSteuern: true, inselZeigen: true }),
  'alter Server': (r) => r({ inselSteuern: true, inselZeigen: true }),
  stumm: () => {},
  abgemeldet: (r) => r({}, 401),
};
const sitzung = (konto) => `base64-${Buffer.from(JSON.stringify({ access_token: `k.${Buffer.from(JSON.stringify({ sub: konto })).toString('base64url')}.u` })).toString('base64url')}`;

const KURZBEFEHL = 'Control+Alt+Z';
const fenster = { id: '7:1:1', programm: 'testfenster', x: 0, y: 0, breite: 400, hoehe: 300 };

app.whenReady().then(async () => {
  console.log(`Quelle: ${arg ? 'das Paket' : 'dieser Ordner'}, Version ${JSON.parse(fs.readFileSync(path.join(quelle, 'package.json'), 'utf8')).version}`);
  const { createInselHost } = require(path.join(quelle, 'insel', 'insel.js'));
  const { createSteuernHost } = require(path.join(quelle, 'steuern', 'steuern.js'));
  // the library of the code under test: another copy would hear another hook
  const { uIOhook, UiohookKey } = require(require.resolve('uiohook-napi', { paths: [quelle] }));
  const haupt = fs.readFileSync(path.join(quelle, 'main.js'), 'utf8').replace(/\r\n/g, '\n');
  pruefen('main.js gibt dem Host die Erlaubnis des Servers mit', /createSteuernHost\(\{\s*frei: \(\) => insel\.steuernFrei,\s*zeigenFrei: \(\) => insel\.zeigenFrei,/.test(haupt));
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
    fs.writeFileSync(path.join(ordner, 'insel.json'), JSON.stringify({ an: true, diktat: true, pet: true, begruesst: true, toene: false, zeigen: true, steuern: true, steuernBestaetigt: true, steuernCloudGesehen: true, steuernFrei: true, inselSteuernFrei: true, zeigenFrei: true, inselZeigenFrei: true }));
    const w = { rufe: [], app: [], log: [], linse: [], zuege: [] };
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
    // The helper of its own that pointing takes: here it counts who wakes it. Dictation asks one of the same kind where the
    // caret stands (insel/marke.js, a place, nothing of what stands there): that alone is no pointing.
    const helferBauen = () => {
      const start = {};
      w.linse.push(start);
      return {
        async ruf(b) {
          if (b === 'schreibmarke') { w.linse = w.linse.filter((x) => x !== start); return null; }
          w.linse.push(b);
          return b === 'unter' ? { fenster, geschuetzt: false, element: { id: 'e', rolle: 'feld', x: 0, y: 0, breite: 40, hoehe: 20 } } : { programm: 'testfenster', rolle: 'feld', name: 'x', text: 'GEHEIM', bild: null };
        },
        beenden() {},
      };
    };
    const insel = w.insel = createInselHost({ helferBauen, steuern: () => w.steuern, beiEinstellungen: (e) => { w.app.push(e); if (w.steuern) w.steuern.schalterGeaendert(); }, appUrl, appPartition: `sperre-${name}`, userDataDir: ordner, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, seite: { da: () => true, zug: (a) => w.zuege.push(a), stopp() {} }, log: (z) => w.log.push(z), appFokussiert: () => false });
    w.steuern = createSteuernHost({ frei: () => insel.steuernFrei, zeigenFrei: () => insel.zeigenFrei, an: (wolke) => (wolke ? insel.steuernInCloud : insel.steuern), einschalten: (wolke) => insel.steuernSchalten(true, { wolke }), anzeige: insel.anzeige, helfer, gezeigtes: insel.gezeigtes, log: (z) => w.log.push(z) });
    insel.starten();
    w.fenster = (titel) => BrowserWindow.getAllWindows().find((f) => f.getTitle() === titel);
    const seite = () => w.fenster('SPACE Insel');
    for (const t of ['SPACE Insel', 'SPACE Pet']) await bis(() => w.fenster(t) && !w.fenster(t).webContents.isLoading());
    await warten(700); // the server had its time to answer
    w.js = (code) => seite().webContents.executeJavaScript(code);
    w.modus = () => w.js("document.getElementById('insel').dataset.modus");
    w.pet = (code) => w.fenster('SPACE Pet').webContents.executeJavaScript(code);
    /** She tries everything that begins pointing: the pet's entry, then Shift + right Ctrl held, with a click */
    w.versuchen = async (halten = true) => {
      await w.pet("window.spaceInsel.petTaste('zeigen'); 0");
      await warten(150);
      if (halten) uIOhook.emit('keydown', { keycode: UiohookKey.CtrlRight, shiftKey: true });
      await warten(halten ? 450 : 0);
      uIOhook.emit('mousedown', { button: 1 });
      uIOhook.emit('mouseup', { button: 1 });
      await warten(100);
    };
    w.loslassen = () => uIOhook.emit('keyup', { keycode: UiohookKey.CtrlRight });
    w.frage = (worte) => w.js(`window.spaceInsel.fragen(${JSON.stringify(worte)}); 0`);
    /** Every row of «Anpassen» with a switch, and the names of its groups */
    w.blatt = async () => {
      await w.js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
      await bis(async () => (await w.js("document.getElementById('insel').dataset.modus")) === 'offen', 2000);
      return w.js("(() => { const t = document.querySelector('[data-tab=\"einstellungen\"]'); if (t.getAttribute('aria-pressed') !== 'true') t.click(); const namen = []; const n = document.querySelectorAll('.e-gruppen button').length; for (let i = 0; i < n; i++) { const g = document.querySelectorAll('.e-gruppen button')[i]; namen.push(g.getAttribute('aria-label')); g.click(); namen.push(...[...document.querySelectorAll('.einstellungen [role=\"switch\"]')].map((s) => s.getAttribute('aria-label'))); } return { namen, text: document.querySelector('.einstellungen').textContent }; })()");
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
    const { namen } = await w.blatt();
    pruefen(`${wo}: im Blatt «Anpassen» fehlen beide Schalter und ihre Gruppe, das Diktat steht da`, !namen.some((n) => /Computer|zeigen$/.test(n)) && namen.includes('Diktat') && namen.includes('Insel'));
    pruefen(`${wo}: im Menü neben der Uhr fehlen beide`, !w.tray().some((n) => /Computer steuern|etwas zeigen/.test(n)) && w.tray().includes('SPACE Pet anzeigen'));
    pruefen(`${wo}: im Menü des Pets fehlt das Zeigen`, await w.pet("document.querySelector('[data-aktion=\"zeigen\"]').hidden"));
    const e = w.insel.einstellungenFuerApp();
    pruefen(`${wo}: die Einstellungen der App bekommen keinen der beiden`, !('steuern' in e) && !('steuernFragt' in e) && !('zeigen' in e) && e.diktat === true && e.pet === true);
    w.insel.einstellungSetzen('steuern', true);
    w.insel.einstellungSetzen('zeigen', true);
    await w.js("window.spaceInsel.einstellung('zeigen', true); 0");
    w.insel.steuernSchalten(true, { wolke: true });
    pruefen(`${wo}: die Datei von Hand und jedes Einschalten ändern nichts`, !w.insel.steuern && !w.insel.steuernInCloud && w.steuern.einschaltenFragen({}) === null && !('zeigen' in w.insel.einstellungenFuerApp()));
    pruefen(`${wo}: der Kurzbefehl ist nicht angemeldet, das Fenster des Rahmens gibt es nicht`, !globalShortcut.isRegistered(KURZBEFEHL) && !w.fenster('SPACE Zeigen'));
    await w.js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0");
    const [linse, zuege] = [w.linse.length, w.zuege.length];
    await w.versuchen();
    const waehrend = await w.modus();
    w.loslassen();
    await warten(300);
    pruefen(`${wo}: Menü, Taste und Klick zeigen nichts, der Helfer liest nichts, nichts geht los`, waehrend !== 'zug' && (await w.modus()) !== 'zug' && w.linse.length === linse && w.zuege.length === zuege && !w.fenster('SPACE Zeigen') && !globalShortcut.isRegistered('Escape'));
    const vorher = w.rufe.length;
    const r = [await w.steuern.aufruf('fern', {}), await w.steuern.aufruf('fern', { schritte: [{ art: 'klicken', nummer: 1 }] }), await w.steuern.aufruf('wolke', {}, { wolke: true })];
    pruefen(`${wo}: jeder Aufruf wird abgelehnt, ohne Blick auf den Bildschirm`, r.every((x) => x.ok === false && !x.bild) && w.rufe.length === vorher);
    pruefen(`${wo}: die Insel fragt nichts`, (await w.js("!document.getElementById('z-ja').closest('[hidden]') && document.getElementById('insel').dataset.modus === 'zug'")) === false);
    pruefen(`${wo}: auch nach Gezeigtem fragt der Connector umsonst`, w.steuern.gezeigtes('z', 'k').ok === false && w.insel.gezeigtes('k') === null);
  }
  /** What goes on there as before: dictation, asking at the island, the pet */
  async function laeuftWeiter(w, wo) {
    const seit = w.log.length;
    uIOhook.emit('keydown', { keycode: UiohookKey.CtrlRight, shiftKey: false });
    await warten(400);
    w.loslassen();
    pruefen(`${wo}: das Diktat hört zu und sendet`, await bis(() => ['aufnahmeStart', 'senden'].every((a) => w.log.slice(seit).includes(`diktat: ${a}`)), 1500));
    await warten(600);
    const n = w.zuege.length;
    await w.frage('Was steht heute an?');
    pruefen(`${wo}: eine Frage an der Insel geht los, ohne Gezeigtes`, await bis(() => w.zuege.length > n, 2500) && !w.zuege.at(-1).gezeigt);
    pruefen(`${wo}: das Pet ist da`, w.fenster('SPACE Pet').isVisible());
  }

  for (wer of ['fremd', 'alter Server', 'stumm', 'abgemeldet']) {
    console.log(`--- ${wer}`);
    const w = await aufbauen(wer);
    await istZu(w, wer);
    if (wer !== 'abgemeldet') await laeuftWeiter(w, wer);
    await w.zu();
  }

  // The manager of another firm switched pointing on: that, and nothing of steering
  wer = 'fremd, die Firma darf zeigen';
  console.log(`--- ${wer}`);
  const f = await aufbauen(wer);
  const nurZeigen = async (wann) => {
    const { namen } = await f.blatt();
    pruefen(`Firma darf zeigen, ${wann}: im Blatt steht «Auf etwas zeigen», «Computer steuern» fehlt`, namen.includes('Auf etwas zeigen') && !namen.includes('Computer steuern'));
    pruefen(`Firma darf zeigen, ${wann}: im Menü neben der Uhr fehlt «Computer steuern»`, !f.tray().includes('Computer steuern'));
    const e = f.insel.einstellungenFuerApp();
    pruefen(`Firma darf zeigen, ${wann}: die Einstellungen der App bekommen nur das Zeigen`, e.zeigen === true && !('steuern' in e) && !('steuernFragt' in e) && !('steuernWartet' in e));
    f.insel.einstellungSetzen('steuern', true);
    await f.js("window.spaceInsel.einstellung('steuern', true); 0");
    f.insel.steuernSchalten(true, { wolke: true });
    pruefen(`Firma darf zeigen, ${wann}: jedes Einschalten von «Computer steuern» ändert nichts, die Insel fragt nichts`, !f.insel.steuernFrei && !f.insel.steuern && !f.insel.steuernInCloud && f.steuern.einschaltenFragen({}) === null);
    const vorher = f.rufe.length;
    const r = [await f.steuern.aufruf('fern', {}), await f.steuern.aufruf('fern', { schritte: [{ art: 'klicken', nummer: 1 }] }), await f.steuern.aufruf('wolke', {}, { wolke: true }), await f.steuern.aufruf('gezeigt-z', {})];
    pruefen(`Firma darf zeigen, ${wann}: jeder Aufruf wird abgelehnt, ohne Blick auf den Bildschirm`, r.every((x) => x.ok === false && !x.bild) && f.rufe.length === vorher && !f.steuern.arbeitet);
    await f.js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0");
    await bis(async () => (await f.modus()) !== 'offen', 2000);
  };
  pruefen('Firma darf zeigen: Kurzbefehl, Rahmen und der Eintrag im Pet sind da', await bis(() => globalShortcut.isRegistered(KURZBEFEHL) && !!f.fenster('SPACE Zeigen')) && !(await f.pet("document.querySelector('[data-aktion=\"zeigen\"]').hidden")));
  await nurZeigen('vorher');
  const dort = await zeigenUndFragen(f);
  pruefen('Firma darf zeigen: sie zeigt und fragt, ihr Bot bekommt genau das', !!dort && !!dort.gezeigt && f.steuern.gezeigtes('gezeigt-z', dort.gezeigt).ok === true);
  f.insel.zugVonSeite({ zug: dort && dort.zug, art: 'ende', imChat: true });
  await warten(2500);
  await nurZeigen('nachdem sie gezeigt hat');
  wer = 'fremd';
  f.insel.neuLaden();
  pruefen('die Verwalterin schaltet es aus: Rahmen und Kurzbefehl sind weg', await bis(() => !f.insel.zeigenFrei && !f.fenster('SPACE Zeigen') && !globalShortcut.isRegistered(KURZBEFEHL)));
  await istZu(f, 'Firma ausgeschaltet');
  await f.zu();

  wer = 'intern, Server kennt nur eine Antwort';
  console.log(`--- ${wer}`);
  const v = await aufbauen(wer);
  pruefen('intern an einem Server mit einer Antwort: beide Schalter wie bisher', await bis(() => v.insel.steuernFrei && v.insel.zeigenFrei) && v.insel.einstellungenFuerApp().steuern === true && v.insel.einstellungenFuerApp().zeigen === true && v.tray().includes('Computer steuern') && globalShortcut.isRegistered(KURZBEFEHL));
  await v.zu();

  wer = 'intern';
  console.log('--- intern');
  const w = await aufbauen(wer);
  const cookies = session.fromPartition('sperre-intern').cookies;
  const anmelden = (konto) => cookies.set({ url: appUrl, name: 'sb-probe-auth-token', value: sitzung(konto) });
  await anmelden('a');
  pruefen('intern: der Server erlaubt es', await bis(() => w.insel.steuernFrei));
  pruefen('intern: der Schalter steht im Blatt und im Menü', (await w.blatt()).namen.includes('Computer steuern') && w.tray().includes('Computer steuern') && w.insel.einstellungenFuerApp().steuern === true);
  pruefen('intern: «Auf etwas zeigen» ist da, mit Schalter, Kurzbefehl und Rahmen', (await w.blatt()).namen.includes('Auf etwas zeigen') && w.insel.einstellungenFuerApp().zeigen === true && globalShortcut.isRegistered(KURZBEFEHL) && !!w.fenster('SPACE Zeigen') && !(await w.pet("document.querySelector('[data-aktion=\"zeigen\"]').hidden")));
  /** She points at something and asks about it → the turn as the app's page gets it */
  async function zeigenUndFragen(w) {
    const n = w.zuege.length;
    await w.versuchen(false);
    await bis(() => w.js("!document.getElementById('z-form').hidden"), 2000);
    await w.js("(() => { const e = document.getElementById('z-eingabe'); e.value = 'Was ist das?'; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()");
    await bis(() => w.zuege.length > n, 2500);
    return w.zuege.length > n ? w.zuege.at(-1) : null;
  }
  const gezeigt = await zeigenUndFragen(w);
  pruefen('intern: sie zeigt und fragt, und nur ihr Bot bekommt das Gezeigte', !!gezeigt && !!gezeigt.gezeigt && w.steuern.gezeigtes('eigen-z', gezeigt.gezeigt).ok === true);
  w.insel.zugVonSeite({ zug: gezeigt && gezeigt.zug, art: 'ende', imChat: true });
  await warten(2500);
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
  pruefen('zurück im eigenen Konto: wieder da', await bis(() => w.insel.steuernFrei, 3000) && w.tray().includes('Computer steuern') && globalShortcut.isRegistered(KURZBEFEHL));

  console.log('--- Kontowechsel mitten im Zeigen');
  await warten(500);
  await w.pet("window.spaceInsel.petTaste('zeigen'); 0");
  pruefen('sie zeigt gerade, der Rahmen steht', await bis(async () => (await w.modus()) === 'zug' && w.fenster('SPACE Zeigen').isVisible(), 2000));
  wer = 'fremd';
  await anmelden('b');
  pruefen('das andere Konto: Rahmen, Kurzbefehl und Esc sind sofort weg', await bis(() => !w.fenster('SPACE Zeigen') && !globalShortcut.isRegistered(KURZBEFEHL) && !globalShortcut.isRegistered('Escape'), 250));
  pruefen('und die Insel ist in Ruhe', await bis(async () => (await w.modus()) !== 'zug', 2000));
  wer = 'intern';
  await anmelden('a');
  await bis(() => w.insel.steuernFrei, 3000);
  await warten(500);
  const vorWechsel = await zeigenUndFragen(w);
  wer = 'fremd';
  await anmelden('b');
  await bis(() => !w.insel.steuernFrei, 250);
  pruefen('gezeigt im eigenen Konto, geholt nach dem Wechsel: nichts kommt heraus', !!vorWechsel && !!vorWechsel.gezeigt && w.steuern.gezeigtes('eigen-y', vorWechsel.gezeigt).ok === false);
  w.insel.zugVonSeite({ zug: vorWechsel && vorWechsel.zug, art: 'ende', imChat: true });
  await warten(2500);
  await istZu(w, 'nach dem Wechsel mitten im Zeigen');
  wer = 'intern';
  await anmelden('a');
  await bis(() => w.insel.steuernFrei, 3000);
  await cookies.remove(appUrl, 'sb-probe-auth-token');
  pruefen('abgemeldet: sofort aus', await bis(() => !w.insel.steuernFrei, 250));
  await w.zu();
  dienst.closeAllConnections();
  dienst.close();
  console.log(fehler ? `${fehler} Fehler` : 'Sperre-Lauf in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
