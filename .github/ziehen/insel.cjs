// Drags the real island (insel/insel.js, its own window and page) along the top edge with a simulated pointer: the window
// keeps its size and stays at the pointer. The pet has tests/pet-ziehen.cjs. Windows, needs a screen, no account, no network.
//   electron --force-device-scale-factor=1.25 .github/ziehen/insel.cjs    HUELLE=<folder>  test another checkout
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { app, screen, BrowserWindow } = require('electron');

const HUELLE = path.resolve(process.env.HUELLE || path.join(__dirname, '..', '..'));
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'insel-ziehen-'));
app.setPath('userData', daten);
fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, pet: false, diktat: false }));
let rot = 0;
function pruefe(gut, satz) { if (!gut) rot += 1; console.log(`${gut ? 'gut' : 'ROT'}  ${satz}`); }

async function los() {
  const anzeige = screen.getPrimaryDisplay(); const g = anzeige.bounds;
  console.log(`Skala ${anzeige.scaleFactor}, Bildschirm ${g.width}×${g.height}`);
  let zeiger = { x: g.x + 10, y: g.y + g.height - 50 };
  screen.getCursorScreenPoint = () => ({ x: Math.round(zeiger.x), y: Math.round(zeiger.y) });
  const { createInselHost } = require(path.join(HUELLE, 'insel/insel.js'));
  const host = createInselHost({
    appUrl: 'http://127.0.0.1:9', appPartition: 'persist:probe', userDataDir: daten, isDev: false, demo: true,
    zeigen() {}, navigieren() {}, dateiZumChat() {}, log() {}, beiLage() {}, beiEinstellungen() {}, appFokussiert: () => false, lokalKi: null,
  });
  host.starten();
  await warte(2500);
  const f = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('insel.html'));
  if (!f) throw new Error('kein Fenster der Insel');
  zeiger = { x: g.x + g.width / 2, y: g.y + 2 }; // the wake zone at the top centre
  f.webContents.send('insel:wecken', null); // what the poll of the top edge tells the page
  for (let i = 0; i < 60 && f.getBounds().height < 100; i++) await warte(100);
  zeiger = { x: g.x + g.width / 2, y: g.y + 20 };
  await warte(600);
  const b0 = f.getBounds();
  pruefe(b0.height >= 399 && b0.width >= 719, `die Insel ist wach: ${b0.width}×${b0.height}`);
  const js = (s) => f.webContents.executeJavaScript(s);
  pruefe(await js('window.spaceInsel.ziehen()'), 'das Ziehen beginnt');
  const z0 = { ...zeiger }; const abstand = []; const breiten = new Set(); const hoehen = new Set();
  // 30 steps to the left, 60 to the right; at the edge of the screen the island rightly stops
  const weit = Math.min(300, Math.floor((g.width - b0.width) / 2) - 10); const s = weit / 30;
  const schritte = [...Array(30).keys()].map((i) => Math.round(-s * (i + 1))).concat([...Array(60).keys()].map((i) => Math.round(-weit + s * (i + 1))));
  for (const dx of schritte) {
    zeiger = { x: z0.x + dx, y: z0.y }; await warte(45);
    const b = f.getBounds(); if (Math.abs(dx) >= 8 || abstand.length) abstand.push(Math.abs(b.x - b0.x - dx)); // the first px are the threshold between click and drag
     breiten.add(b.width); hoehen.add(b.height);
  }
  await js('window.spaceInsel.ziehenLos()'); await warte(300);
  const b = f.getBounds();
  pruefe(Math.max(...abstand) <= 2, `Abstand Insel zu Zeiger höchstens ${Math.max(...abstand)} px in ${schritte.length} Schritten`);
  pruefe(Math.max(...breiten) <= b0.width + 1 && Math.max(...hoehen) <= b0.height + 1, `Grösse: Breite ${Math.min(...breiten)} bis ${Math.max(...breiten)}, Höhe ${Math.min(...hoehen)} bis ${Math.max(...hoehen)} (am Anfang ${b0.width}×${b0.height})`);
  pruefe(Math.abs(b.x - b0.x - weit) <= 2 && b.y === b0.y, `losgelassen bleibt sie dort: ${b.x - b0.x} von ${weit} px weiter, oben ${b.y}`);
  zeiger = { x: z0.x - 200, y: z0.y }; await warte(200);
  pruefe(Math.abs(f.getBounds().x - b.x) <= 1, 'danach klebt sie nicht am Zeiger');
}
app.on('window-all-closed', () => {});
app.whenReady().then(los).catch((err) => { rot += 1; console.log('ROT ', err); }).finally(() => { console.log(rot ? `${rot} rot` : 'alles gut'); app.exit(rot ? 1 : 0); });
