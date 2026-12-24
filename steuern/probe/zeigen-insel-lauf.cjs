// Pointing from end to end on the invisible desktop: the real island, the real frame's window and the real helper on a
// test window of our own. Pointer, keys and voice are pretended (events of the hook, a place that comes from here): no
// real input. Read only for the helper. With a folder: pictures of the island and of the frame.
// node steuern/probe/nebenan.cjs steuern/probe/zeigen-insel-lauf.cjs [new folder]
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { starten } = require('./starten.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, globalShortcut, screen } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { createHelfer, helferPfad } = require('../helfer');
const { eigenePids } = require('../steuern');

const ordner = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (ordner) fs.mkdirSync(ordner, { recursive: true });
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-zeigen-insel-'));
app.setPath('userData', daten);
app.on('window-all-closed', () => {});
// Never the real microphone
for (const s of ['use-fake-device-for-media-stream', 'use-fake-ui-for-media-stream']) app.commandLine.appendSwitch(s);
// Nobody hears anything here: the hook only passes on what this script says
uIOhook.start = () => {}; uIOhook.stop = () => {};
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };

app.whenReady().then(async () => {
  const kind = starten(bauen('testfenster.exe', ['Testfenster.cs']), ['zeigen'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let aktiviert = 0;
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z.startsWith('aktiviert ')) aktiviert++; if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 2) ja(alle); });
    });
    const helferBauen = () => createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: griffe, nurMuster: true });
    const h = helferBauen();
    const f = (await h.ruf('fenster')).find((w) => w.id.startsWith(`${griffe[0]}:`));
    h.beenden();
    const rand = { x: f.x + (f.breite - 620) / 2, y: f.y + f.hoehe - 420 - (f.breite - 620) / 2 };
    const ort = (x, y) => { const p = screen.screenToDipPoint({ x: Math.round(rand.x + x), y: Math.round(rand.y + y) }); return { x: Math.round(p.x), y: Math.round(p.y) }; };
    let maus = ort(300, 250);
    screen.getCursorScreenPoint = () => ({ ...maus });

    fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: true, begruesst: true, toene: false }));
    const log = []; const gesendet = [];
    const { createInselHost } = require('../../insel/insel');
    const insel = createInselHost({ helferBauen, appUrl: 'http://127.0.0.1:9', appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() { gesendet.push('APP VORNE'); }, navigieren: (p, d) => gesendet.push(d.sagen), dateiZumChat() {}, log: (z) => log.push(z), appFokussiert: () => false });
    insel.starten();
    await warten(1500);
    const fenster = (t) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === t);
    const js = (code) => fenster('SPACE Insel').webContents.executeJavaScript(code);
    const text = (id) => js(`document.getElementById('${id}').textContent`);
    const maske = fenster('SPACE Zeigen');
    const rahmen = () => maske.webContents.executeJavaScript("(() => { const r = document.getElementById('rahmen'); const b = r.getBoundingClientRect(); return { an: r.classList.contains('an'), art: r.dataset.art, x: b.x, y: b.y, breite: b.width, hoehe: b.height }; })()");
    const foto = async (w, name) => { if (ordner) fs.writeFileSync(path.join(ordner, `${name}.png`), (await w.webContents.capturePage()).toPNG()); };
    const knopf = (art, button = 1) => uIOhook.emit(art, { button });
    const taste = (art, keycode, shiftKey = false) => uIOhook.emit(art, { keycode, shiftKey });

    console.log('--- Kurzbefehl, Klick, tippen');
    pruefen('der Kurzbefehl ist da', globalShortcut.isRegistered('Control+Alt+Z'));
    maus = ort(60, 188); // «Senden»
    fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
    const t0 = Date.now();
    pruefen('der Rahmen kommt', await bis(async () => { const r = await rahmen(); return r.an && r.art === 'element'; }));
    console.log(`     nach ${Date.now() - t0} ms`);
    pruefen('das Schild auf der Insel', await bis(async () => (await text('z-schild')) === 'Knopf in Testfenster', 1000));
    console.log(`     «${await text('z-schild')}», Esc belegt: ${globalShortcut.isRegistered('Escape')}`);
    await warten(300);
    await foto(maske, 'rahmen'); await foto(fenster('SPACE Insel'), 'insel-zeigt');
    maus = ort(100, 62); // field «Betreff»
    pruefen('der Rahmen folgt', await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 1500));
    maus = ort(100, 102); // password field
    pruefen('ein Passwortfeld bekommt keinen Rahmen', await bis(async () => /Geschützt/.test(await text('z-schild')) && !(await rahmen()).an, 1500));
    maus = ort(100, 62);
    await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 1500);
    knopf('mousedown'); knopf('mouseup');
    pruefen('nach dem Klick steht das Feld da', await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500));
    await warten(400);
    await foto(fenster('SPACE Insel'), 'insel-tippt');
    pruefen('der Rahmen ist weg', !maske.isVisible());
    await js("(() => { const e = document.getElementById('z-eingabe'); e.value = 'Was bedeutet das?'; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()");
    pruefen('der Satz geht raus, das App-Fenster bleibt hinten', await bis(() => gesendet.length === 1, 2000) && gesendet[0].text === 'Was bedeutet das?');
    pruefen('nichts Gelesenes in Satz und Protokoll', !/Offerte|Betreff|GEHEIM/.test(JSON.stringify([gesendet, log])));
    await bis(async () => (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 3000);

    console.log('--- halten, Bereich, Esc');
    maus = ort(60, 26);
    taste('keydown', UiohookKey.CtrlRight, true);
    pruefen('die Insel hört zu', await bis(async () => (await text('z-satz')) === 'Ich höre zu', 1500));
    pruefen('die Pille unten bleibt unsichtbar', await fenster('SPACE Diktat').webContents.executeJavaScript("document.body.classList.contains('still')"));
    await foto(fenster('SPACE Insel'), 'insel-hoert');
    knopf('mousedown'); maus = ort(320, 120); await warten(60); knopf('mouseup');
    pruefen('der Bereich ist markiert', await bis(async () => (await rahmen()).art === 'bereich', 1000));
    await foto(maske, 'bereich');
    taste('keydown', UiohookKey.Escape);
    pruefen('Esc räumt alles weg', await bis(async () => !maske.isVisible() && (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 2000));
    taste('keyup', UiohookKey.CtrlRight);
    pruefen('Esc ist wieder frei', !globalShortcut.isRegistered('Escape'));
    pruefen('nichts ging raus', gesendet.length === 1);
    pruefen('das Testfenster wurde nie aktiv', aktiviert === 0);
    insel.shutdown();
    await warten(100);
    pruefen('kein Fenster und kein Kurzbefehl bleibt', BrowserWindow.getAllWindows().length === 0 && !globalShortcut.isRegistered('Control+Alt+Z'));
    if (fehler) console.log(log.join('\n'));
  } finally { kind.stdin.end(); }
  console.log(fehler ? `${fehler} Fehler` : 'Zeigen an der Insel in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
