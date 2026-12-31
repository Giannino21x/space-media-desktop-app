// The island's window grows from the narrow strip at the screen's edge to the panel and back. What is drawn must stay where it
// is on the screen while that happens. The real host in a real window: the main process notes every change of the window,
// the page every frame. A window that has already moved shows the last picture of the page until the next one is drawn: for
// every moment the place on the desktop is the window's place then plus the place in the picture shown then.
// node steuern/probe/nebenan.cjs --sekunden 60 steuern/probe/fenster-ruhig-lauf.cjs [<100|125|150>]
// SPACE_RUHIG_STAND=<folder> looks at another version (a folder with insel/ inside this repo).
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, screen } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const prozent = process.argv[process.argv.findIndex((a) => a.endsWith('fenster-ruhig-lauf.cjs')) + 1] || '125';
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-fenster-ruhig-'));
app.setPath('userData', daten);
app.commandLine.appendSwitch('force-device-scale-factor', String(Number(prozent) / 100));
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms = 5000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };
let fehler = 0;
const pruefen = (satz, ok) => { if (!ok) fehler++; console.log(`${ok ? 'ok  ' : 'FEHLT'} ${prozent} % ${satz}`); };
const ERLAUBT = 0.5; // px, as in ruhig-lauf.cjs

/** In the page: every frame, what is drawn (the handle of the strip or the island) and where its middle is */
function schauen() {
  window.ruhigStopp = false;
  const bilder = window.ruhig = [];
  const sicht = (id) => { const e = id === 'insel' ? document.getElementById('insel') : document.querySelector('.griff'); const r = e.getBoundingClientRect(); return { r, da: id === 'insel' ? r.height > 1 : +getComputedStyle(e).opacity > 0.05 }; };
  (function weiter() {
    if (window.ruhigStopp) return;
    const i = sicht('insel'); const g = sicht('griff');
    const q = i.da ? i.r : g.da ? g.r : null;
    bilder.push({ zeit: performance.timeOrigin + performance.now(), was: i.da ? 'Insel' : g.da ? 'Griff' : '', mitte: q && q.left + q.width / 2, gross: i.da ? i.r.width / parseFloat(document.getElementById('insel').style.width) : 0, breite: innerWidth, hoch: q && q.bottom, hoehe: innerHeight });
    requestAnimationFrame(weiter);
  })();
}

/** Where Windows puts it: whole device pixels, given back in DIP (getBounds rounds outwards) */
const ort = (x) => Math.floor(x * Number(prozent) / 100 + 1e-6) / (Number(prozent) / 100);

/** The middle of what is seen, for every moment something changes: a new picture or a new place of the window */
function lagen(bilder, fenster) {
  const alle = [...bilder.map((b) => ({ zeit: b.zeit, b })), ...fenster.map((f) => ({ zeit: f.zeit, f }))].sort((a, z) => a.zeit - z.zeit);
  const orte = []; let b = null; let f = fenster[0];
  for (const e of alle) {
    if (e.b) b = e.b; else f = e.f;
    if (!b || !b.was) continue;
    // A picture made for the wide window, shown in the narrow one, is cut off below
    orte.push({ zeit: e.zeit, was: b.was, x: f.x + b.mitte, passt: Math.abs(b.breite - f.width) < 2, ab: b.hoch > f.height + 0.6 });
  }
  return orte;
}

app.whenReady().then(async () => {
  let bereit = true; let zahl = 0;
  const dienst = http.createServer((q, r) => {
    const d = q.url === '/api/voice/status' ? { inselSteuernFrei: true } : q.url === '/api/profile' ? { id: 'u', first_name: 'Test' } : q.url === '/api/runs/laufend' ? { laufend: [] }
      : q.url.startsWith('/api/computer-stand') ? (zahl++, bereit ? { bereit: true, titel: 'Bereit', satz: 'Sag mir, was ich am Computer tun soll, zum Beispiel:', beispiel: 'Öffne den Rechner' } : { bereit: false, satz: 'Dein Claude-Konto ist am Limit bis 28. September, 14:30 Uhr.' }) : null;
    r.writeHead(d ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(d || {}));
  });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  screen.getCursorScreenPoint = () => ({ x: 5, y: 700 }); // never her real pointer
  fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: false, begruesst: true, toene: false, steuern: false, steuernBestaetigt: false }));
  const fenster = []; let gewechselt = 0;
  const w = () => BrowserWindow.getAllWindows().find((f) => f.getTitle() === 'SPACE Insel');
  const setzen = BrowserWindow.prototype.setBounds;
  BrowserWindow.prototype.setBounds = function (...a) { setzen.apply(this, a); if (this === w()) fenster.push({ zeit: performance.timeOrigin + performance.now(), ...a[0], x: ort(a[0].x) }); };
  const { createInselHost } = require(path.join(process.env.SPACE_RUHIG_STAND || path.join(__dirname, '..', '..'), 'insel', 'insel'));
  const { createSteuernHost } = require('../steuern');
  let steuern = null;
  const insel = createInselHost({ beiEinstellungen: () => { if (steuern) steuern.schalterGeaendert(); }, steuern: () => steuern, appUrl: `http://127.0.0.1:${dienst.address().port}`, appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, seite: { da: () => true, zug() {}, stopp() {} }, log() {}, appFokussiert: () => false });
  steuern = createSteuernHost({ frei: () => insel.steuernFrei, an: () => insel.steuern, einschalten: () => insel.steuernSchalten(true), anzeige: insel.anzeige, helfer: { ruf: async () => true, beenden() {} }, log() {} });
  insel.starten();
  await bis(() => insel.steuernFrei && w() && !w().webContents.isLoading());
  const js = (code) => w().webContents.executeJavaScript(code);
  const modus = () => js("document.getElementById('insel').dataset.modus");
  // The waiting before it folds (15 s open, 60 s small) is not what is measured: only these two clocks run short
  await js("{ const uhr = window.setTimeout; window.setTimeout = (f, ms, ...r) => uhr(f, ms === 60000 || ms === 15000 ? 300 : ms, ...r); } 0");
  const zu = async () => {
    await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 0");
    if (!(await bis(async () => (await modus()) === 'versteckt' && w().getBounds().width < 400, 10_000))) pruefen(`die Insel geht nicht zu (${await modus()})`, false);
    await warten(500);
  };
  await warten(1500); await zu();
  const schalten = (an) => () => insel.einstellungSetzen('steuern', an);
  const ja = async () => { await bis(() => js("!document.getElementById('z-ja').closest('[hidden]')")); await warten(400); await js("document.getElementById('z-ja').click()"); };
  const FAELLE = {
    'zum ersten Mal: Frage, dann bereit': [schalten(true), ja, 1500],
    'die Meldung geht von selbst, das Fenster wird wieder schmal': ['zu'],
    'aus, die Insel war zu, und wieder zu': [schalten(false), 1200, 'zu'],
    'an, die Insel war zu': [schalten(true), 1300],
    'aus, gleich danach, und wieder zu': [schalten(false), 1200, 'zu'],
    'schnell an, aus, an, aus': [schalten(true), 250, schalten(false), 250, schalten(true), 250, schalten(false), 1300, 'zu'],
    'grosse Insel: an und wieder zu': [() => js("window.spaceInsel.einstellung('inselGroesse', 'gross')"), 200, schalten(true), 1300, 'zu'],
  };
  for (const [name, taten] of Object.entries(FAELLE)) {
    fenster.splice(0, fenster.length - 1);
    await js(`(${schauen})(); 0`);
    for (const t of taten) { if (t === 'zu') await zu(); else if (typeof t === 'number') await warten(t); else await t(); }
    const bilder = await js('window.ruhigStopp = true; window.ruhig');
    const orte = lagen(bilder, fenster);
    // Where it rests: the middle of the panel
    const mitte = Math.max(...fenster.map((f) => f.width)) > 400 ? fenster.filter((f) => f.width > 400).map((f) => f.x + f.width / 2)[0] : NaN;
    if (process.env.SPACE_RUHIG_ALLES) console.log(JSON.stringify({ fenster, orte: orte.filter((o) => Math.abs(o.x - mitte) > 0.5 || !o.passt).slice(0, 30), schirm: screen.getPrimaryDisplay().bounds }));
    const weit = orte.reduce((m, o) => Math.max(m, Math.abs(o.x - mitte)), 0);
    const daneben = orte.filter((o) => Math.abs(o.x - mitte) > ERLAUBT);
    const ab = orte.filter((o) => o.ab).length;
    // As long as it is seen it keeps its size (the zoom of «Grösse»), also while it folds
    const gross = bilder.filter((b) => b.gross).map((b) => b.gross);
    const andere = gross.filter((g, n) => n && Math.abs(g - gross[n - 1]) > 0.02).length;
    if (name.startsWith('grosse')) pruefen(`die Insel ist wirklich gross (${gross[0]})`, gross[0] > 1.1);
    const wechsel = fenster.filter((f, n) => n && f.width !== fenster[n - 1].width).length;
    gewechselt += wechsel;
    pruefen(`${name} (${bilder.length} Bilder, Fenster ${wechsel} Mal gewechselt): ${daneben.length ? `${[...new Set(daneben.map((o) => o.was))].join(' und ')} ${daneben.length} Mal daneben, höchstens ${Math.round(weit * 10) / 10} px` : `bleibt auf ${Math.round(weit * 10) / 10} px am Platz`}${ab ? `, ${ab} Mal unten abgeschnitten` : ''}${andere ? `, wechselt ${andere} Mal auf einmal die Grösse` : ''}`, bilder.length > 30 && !daneben.length && !ab && !andere);
  }
  pruefen(`das Fenster hat wirklich gewechselt (${gewechselt} Mal), der Server wurde gefragt (${zahl})`, gewechselt >= 10 && zahl >= 3);
  insel.shutdown();
  await bis(() => !BrowserWindow.getAllWindows().length);
  dienst.closeAllConnections(); dienst.close();
  console.log(fehler ? `${fehler} Fehler` : 'Das Fenster wechselt, ohne dass etwas springt.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
