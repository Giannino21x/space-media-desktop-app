// Typing right after a field on the island has opened: 0, 30, 60 and 120 ms later no letter may be missing. The real
// island on the invisible desktop; the letters go into its own page only (sendInputEvent), never to the system.
// node steuern/probe/nebenan.cjs steuern/probe/tippen-lauf.cjs
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-tippen-'));
app.setPath('userData', daten);
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };
const WORT = 'Offerte Huber';
let fehler = 0;

app.whenReady().then(async () => {
  const { createInselHost } = require('../../insel/insel');
  fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: false, begruesst: true, toene: false }));
  const insel = createInselHost({ steuern: () => null, appUrl: 'http://127.0.0.1:9', appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, seite: { da: () => true, zug() {}, stopp() {} }, log() {}, appFokussiert: () => false });
  insel.starten();
  const w = () => BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'SPACE Insel');
  const js = (code) => w().webContents.executeJavaScript(code);
  const modus = () => js("document.getElementById('insel').dataset.modus");
  await bis(() => !!w());
  await warten(1500);
  const tippen = async () => { for (const z of WORT) { w().webContents.sendInputEvent({ type: 'keyDown', keyCode: z }); w().webContents.sendInputEvent({ type: 'char', keyCode: z }); w().webContents.sendInputEvent({ type: 'keyUp', keyCode: z }); await warten(4); } };
  const wege = {
    // Strg+Alt+Z: main knows it first
    'nach dem Zeigen': {
      feld: 'z-eingabe',
      auf: async () => { insel.anzeige.melden({ art: 'zeigen', hoert: false }); await bis(async () => (await modus()) === 'zug'); await warten(300); },
      jetzt: () => insel.anzeige.melden({ art: 'gewaehlt', ziel: true }),
      zu: () => insel.anzeige.melden({ art: 'abbruch' }),
    },
    // the speech bubble in the open island: a click in the page
    'im Reiter «Fragen»': {
      feld: 'q-eingabe',
      auf: async () => { await js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))"); await bis(async () => (await modus()) === 'offen'); await js("document.querySelector('[data-tab=\"uebersicht\"]').click()"); await warten(400); },
      jetzt: () => js("document.querySelector('[data-tab=\"fragen\"]').click()"),
      zu: () => js("document.getElementById('q-eingabe').value = ''; document.querySelector('[data-tab=\"uebersicht\"]').click()"),
    },
  };
  for (const [name, weg] of Object.entries(wege)) for (const ms of [0, 30, 60, 120]) {
    await weg.auf();
    await weg.jetzt(); // for the click in the page: it has happened, a key before it belongs to nobody
    if (ms) await warten(ms);
    await tippen();
    await warten(250);
    const da = await js(`document.getElementById('${weg.feld}').value`);
    if (da !== WORT) fehler++;
    console.log(`${da === WORT ? 'ok  ' : 'FEHLT'} ${name}, ${ms} ms nach dem Öffnen: «${da}»`);
    await weg.zu();
    await warten(500);
  }
  insel.shutdown();
  console.log(fehler ? `${fehler} Fehler` : 'Kein Buchstabe fehlt.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
