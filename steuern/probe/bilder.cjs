// Pictures of the bar, the question and the marks, drawn offscreen: nothing appears on the person's screen.
// node steuern/probe/nebenan.cjs steuern/probe/bilder.cjs <folder>
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ordner = path.resolve(process.argv.at(-1));
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-steuern-bilder-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
const bot = { name: 'SPACE Bot', farbe: null };
const TEXT = 'Guten Tag Frau Keller\n\nAnbei die Offerte für den Umbau, wie besprochen. Gerne höre ich bis Freitag von Ihnen.\n\nFreundliche Grüsse';
const LAGEN = {
  arbeitet: { zustand: 'arbeitet', satz: 'Öffnet Rechner' },
  pause: { zustand: 'pause' },
  gestoppt: { zustand: 'meldung', satz: 'Gestoppt' },
  einschalten: { zustand: 'fragt', frage: { id: 1, art: 'einschalten' } },
  senden: { zustand: 'fragt', frage: { id: 2, art: 'senden', ziel: 'Senden', programm: 'outlook', text: TEXT } },
  loeschen: { zustand: 'fragt', frage: { id: 3, art: 'loeschen', ziel: 'Ordner endgültig löschen', programm: 'explorer', text: '' } },
  unbekannt: { zustand: 'fragt', frage: { id: 4, art: 'unbekannt', ziel: '', programm: 'chrome', text: '' } },
};
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(ordner, { recursive: true });
  for (const k of ['steuern:flaechen', 'steuern:taste']) ipcMain.handle(k, () => {});
  ipcMain.handle('steuern:bereit', () => ({ zustand: 'aus' }));
  const seite = async (name, width, height) => {
    const f = new BrowserWindow({ width, height, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 2 }, preload: path.join(__dirname, '..', 'preload.js'), sandbox: true, contextIsolation: true } });
    f.webContents.on('console-message', (e) => console.log(`${name}: ${e.message}`));
    await f.loadFile(path.join(__dirname, '..', 'ui', name));
    return f;
  };
  const foto = async (f, name) => fs.writeFileSync(path.join(ordner, `${name}.png`), (await f.webContents.capturePage()).toPNG());
  const leiste = await seite('leiste.html', 480, 300);
  for (const aussehen of ['dunkel', 'hell']) {
    await leiste.webContents.insertCSS(`html { background: ${aussehen === 'hell' ? '#dfe4ea' : '#5d6b7c'} !important; }`);
    for (const [name, lage] of Object.entries(LAGEN)) {
      leiste.webContents.send('steuern:lage', { ...lage, bot, aussehen });
      await warten(450);
      await foto(leiste, `leiste-${name}-${aussehen}`);
    }
  }
  const marken = await seite('marken.html', 720, 300);
  await marken.webContents.insertCSS('html { background: linear-gradient(90deg, #f4f5f7 50%, #1c1f24 50%) !important; }');
  marken.webContents.send('steuern:marken', [{ x: 60, y: 90, breite: 150, hoehe: 34, text: 'Hier speicherst du' }, { x: 610, y: 4, breite: 90, hoehe: 30, text: 'Und hier schliesst du das Fenster' }, { x: 420, y: 180, breite: 170, hoehe: 40 }]);
  await warten(450);
  await foto(marken, 'marken');
  app.quit();
}).catch((err) => { console.error(err); app.exit(1); });
app.on('will-quit', () => { try { fs.rmSync(daten, { recursive: true, force: true }); } catch { /* still in use */ } });
