// Drags the pet in its real window with a simulated pointer: `npm run test:ziehen` (Windows, needs a screen, no account).
// Unit tests cannot see this: at 125 % Windows rounded the window's size on every move, it grew, and the head slid away
// from the pointer. Shows the head for some seconds; the real mouse is neither read nor moved.
//   HUELLE=<folder>  test another checkout    BILDER=<folder>  save one picture per step
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { app, screen, ipcMain } = require('electron');

const HUELLE = path.resolve(process.env.HUELLE || path.join(__dirname, '..'));
const BILDER = process.env.BILDER;
const WEG = { x: 600, y: 60 };
const SCHRITTE = 30;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-ziehen-'));
app.setPath('userData', daten);

let rot = 0;
function pruefe(gut, satz) { if (!gut) rot += 1; console.log(`${gut ? 'gut' : 'ROT'}  ${satz}`); }

// Counts what the page asks of the head, and every frame in which its canvas is empty
const ZAEHLER = `(() => {
  const n = window.__n = { stups: 0, ausdruck: 0, neueFlaeche: 0, resize: 0, leer: 0, bilder: 0 };
  let echt;
  Object.defineProperty(window, 'SpaceGesicht', { configurable: true, get: () => echt, set: (g) => {
    echt = { ...g, erstellen: (canvas, o) => {
      const k = g.erstellen(canvas, o);
      for (const was of ['stups', 'ausdruck']) { const alt = k[was]; k[was] = (...a) => { n[was] += 1; return alt(...a); }; }
      const alt = k.groesse; k.groesse = (...a) => { n.neueFlaeche += 1; return alt(...a); };
      return k;
    } };
  } });
  addEventListener('resize', () => { n.resize += 1; });
  const schauen = () => {
    const c = document.getElementById('kopf');
    if (c && c.width) { n.bilder += 1; if (!c.getContext('2d').getImageData(c.width / 2, c.height * 0.6, 1, 1).data[3]) n.leer += 1; }
    requestAnimationFrame(schauen);
  };
  requestAnimationFrame(schauen);
})()`;

async function los() {
  const anzeige = screen.getPrimaryDisplay();
  const wa = anzeige.workArea;
  let zeiger = { x: wa.x, y: wa.y };
  screen.getCursorScreenPoint = () => ({ x: Math.round(zeiger.x), y: Math.round(zeiger.y) });
  const { createPet } = require(path.join(HUELLE, 'insel/pet.js'));
  const regeln = require(path.join(HUELLE, 'insel/regeln.js'));
  let ein = { pet: true, petName: '', petVersteckt: 0, petLage: { x: wa.x + 200, y: wa.y + 200 } };
  const bau = () => createPet({
    fensterOptionen: (extra) => ({
      show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, movable: false,
      minimizable: false, maximizable: false, closable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false,
      focusable: false, alwaysOnTop: true, type: 'toolbar', roundedCorners: false, thickFrame: false,
      webPreferences: { preload: path.join(HUELLE, 'insel/preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
      ...extra,
    }),
    fensterSichern: (f) => f.setAlwaysOnTop(true, 'screen-saver'),
    anzeige: () => anzeige,
    einstellungen: () => ein,
    aendern: (p) => { ein = { ...ein, ...p }; },
    senden: (f, kanal, x) => { if (f && !f.isDestroyed()) f.webContents.send(kanal, x); },
    kanal: (name, _wer, fn) => { ipcMain.removeHandler(name); ipcMain.handle(name, fn); },
    taste() {}, oeffnen() {}, log() {},
  });
  const pet = bau();
  pet.anlegen();
  const f = pet.fenster;
  f.webContents.debugger.attach();
  await f.webContents.debugger.sendCommand('Page.enable');
  await f.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: ZAEHLER });
  f.webContents.reload();
  await warte(1500);
  if (!f.isVisible()) f.showInactive();
  await warte(700);
  const js = (s) => f.webContents.executeJavaScript(s);
  const nullen = () => js('for (const k in __n) __n[k] = 0');
  const zahlen = () => js('({ ...__n })');
  // Where the head really is on the screen: the window plus its place in the page
  const kopf = async () => { const r = await js('(() => { const r = document.getElementById("kopf").getBoundingClientRect(); return { x: r.x, y: r.y }; })()'); const b = f.getBounds(); return { x: b.x + r.x, y: b.y + r.y }; };
  const maus = (type, x, y) => f.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
  const packen = async () => { const k = await kopf(); const b = f.getBounds(); zeiger = { x: Math.round(k.x + 55), y: Math.round(k.y + 66) }; const g = { x: zeiger.x - b.x, y: zeiger.y - b.y }; await warte(60); maus('mouseDown', g.x, g.y); await warte(60); return g; };
  const loslassen = (g) => { maus('mouseUp', g.x, g.y); pet.linksLos(); };
  console.log(`Skala ${anzeige.scaleFactor}, ${anzeige.displayFrequency} Hz`);

  // 1. 600 px in 30 steps
  await nullen();
  let g = await packen();
  const k0 = await kopf(); const z0 = { ...zeiger };
  const abstand = [];
  if (BILDER) fs.mkdirSync(BILDER, { recursive: true });
  for (let i = 1; i <= SCHRITTE; i++) {
    zeiger = { x: z0.x + (WEG.x * i) / SCHRITTE, y: z0.y + (WEG.y * i) / SCHRITTE };
    await warte(50);
    const k = await kopf();
    abstand.push(Math.hypot(k.x - k0.x - (zeiger.x - z0.x), k.y - k0.y - (zeiger.y - z0.y)));
    if (BILDER) {
      const b = f.getBounds();
      fs.writeFileSync(path.join(BILDER, `${String(i).padStart(2, '0')}.png`), (await f.webContents.capturePage()).toPNG());
      fs.appendFileSync(path.join(BILDER, 'lage.jsonl'), `${JSON.stringify({ i, b, zeiger })}\n`);
    }
  }
  const groesse = f.getBounds();
  let n = await zahlen();
  const hinweis = await js('document.getElementById("tipp").classList.contains("an")');
  loslassen(g);
  await warte(200);
  const danach = await zahlen();
  pruefe(Math.max(...abstand) < 2, `Abstand Kopf zu Zeiger je Schritt höchstens ${Math.max(...abstand).toFixed(1)} px (Grenze 2), am Ende ${abstand.at(-1).toFixed(1)}`);
  pruefe(groesse.width <= 401 && groesse.height <= 301, `Fenster ${groesse.width}×${groesse.height} nach ${SCHRITTE} Schritten (gebaut 400×300)`);
  pruefe(n.neueFlaeche === 0 && n.leer === 0 && n.ausdruck === 0, `Bild unverändert: ${n.neueFlaeche}-mal neue Zeichenfläche, ${n.leer} leere von ${n.bilder} Bildern, ${n.ausdruck}-mal anderes Gesicht`);
  pruefe(!hinweis, 'beim Ziehen geht kein Hinweis auf');
  pruefe(danach.stups === 0, `Ziehen ist kein Klick: ${danach.stups} Stupser`);

  // 2. a quick pull without steps: how far behind is the window while the pointer moves on
  g = await packen();
  const b0 = f.getBounds(); const q0 = { ...zeiger };
  const hinten = [];
  await new Promise((fertig) => {
    const t0 = performance.now();
    const lauf = () => {
      const t = performance.now() - t0;
      const alt = zeiger.x;
      zeiger = { x: q0.x - 600 * Math.min(1, t / 500), y: q0.y };
      hinten.push(Math.abs((f.getBounds().x - b0.x) - (alt - q0.x)));
      if (t >= 500) fertig(); else setImmediate(lauf);
    };
    lauf();
  });
  await warte(40);
  loslassen(g);
  hinten.sort((a, b) => a - b);
  console.log(`     schneller Zug (1200 px/s): Kopf hinter dem Zeiger in der Mitte ${hinten[hinten.length >> 1].toFixed(0)} px, 95 % unter ${hinten[Math.floor(hinten.length * 0.95)].toFixed(0)} px`);

  // 3. out and back to where it was: still a drag
  await warte(200); await nullen();
  g = await packen(); const r0 = { ...zeiger };
  zeiger = { x: r0.x + 80, y: r0.y }; await warte(60);
  zeiger = r0; await warte(60);
  loslassen(g); await warte(150);
  n = await zahlen();
  pruefe(n.stups === 0, `hin und zurück ist kein Klick: ${n.stups} Stupser`);

  // 4. a click pokes once and moves nothing
  await nullen();
  const vorKlick = f.getBounds();
  g = await packen(); loslassen(g); await warte(150);
  n = await zahlen();
  pruefe(n.stups === 1 && f.getBounds().x === vorKlick.x, `ein Klick stupst einmal (${n.stups}) und bewegt nichts`);

  // 5. the global hook reports the release before the page reported the press, or not at all: the head must not stick
  const vorher = f.getBounds();
  g = await packen(); maus('mouseUp', g.x, g.y); await warte(80);
  zeiger = { x: zeiger.x + 300, y: zeiger.y }; await warte(100);
  pruefe(f.getBounds().x === vorher.x, `losgelassen ohne den globalen Haken: der Kopf klebt nicht am Zeiger (${f.getBounds().x - vorher.x} px)`);
  pet.linksLos(); await warte(100);

  // 6. let go near the right edge: one soft movement, under 250 ms, and the place is kept
  g = await packen();
  const k = await kopf(); const zielX = wa.x + wa.width - 88 - 20; // the helmet ends about 20 px from the edge
  zeiger = { x: zeiger.x + (zielX - k.x), y: zeiger.y }; await warte(120);
  const von = f.getBounds().x; const spur = []; const t0 = performance.now();
  loslassen(g);
  while (performance.now() - t0 < 400) { spur.push([performance.now() - t0, f.getBounds().x]); await warte(2); }
  const ende = spur.at(-1)[1]; const wann = spur.find(([, x]) => x === ende)[0];
  const eineRichtung = spur.every(([, x], i) => i === 0 || (x - spur[i - 1][1]) * Math.sign(ende - von || 1) >= 0);
  pruefe(ende !== von && wann < 250 && eineRichtung, `am Rand losgelassen: ${ende - von} px in ${wann.toFixed(0)} ms, eine Richtung: ${eineRichtung}`);
  const soll = f.getBounds();
  pet.shutdown(); await warte(200);
  const zweites = bau(); zweites.anlegen(); await warte(1200);
  const ist = zweites.fenster.getBounds();
  pruefe(ist.x === soll.x && ist.y === soll.y, `nach dem Neustart am selben Ort: ${ist.x},${ist.y} (vorher ${soll.x},${soll.y})`);
  if (regeln.petAnRand) pruefe(regeln.petAnRand({ x: ein.petLage.x, y: ein.petLage.y }, wa, { x: 306, y: 236, width: 66, height: 57 }).x === ein.petLage.x, 'der Ort am Rand ist stabil: noch einmal losgelassen ändert ihn nicht');
  zweites.shutdown();
}
app.on('window-all-closed', () => {}); // between the two pets no window is open
app.whenReady().then(los).catch((err) => { rot += 1; console.log('ROT ', err); }).finally(() => { console.log(rot ? `${rot} rot` : 'alles gut'); app.exit(rot ? 1 : 0); });
