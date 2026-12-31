// The one run with real mouse and real keys, for everything that cannot be checked on the invisible desktop:
//   A  Word, Excel, Chrome and Edge with test files of our own: does pointing read them, how fast, and does no window come
//      to the front while it reads?
//   B  pointing with the real pointer at a test window: shortcut, click, typing, the last answer in the overview, area, Esc,
//      held keys (with a pretended voice), «Nein, das andere» while the answer grows, a second display if there is one
//   C  the first yes to «Computer steuern» at the island, then one turn from pointing to steering on the calculator: mark,
//      2+2, a question with «Nein», the island steps aside for the bot's mouse, Esc in the middle of typing
// The bot, its answers and the app's page are played here: no server, no model.
// TAKES MOUSE, KEYBOARD AND FOCUS for about a minute and a half, at most two. Only in the time the person agreed to; her
// first own click, key or movement ends it at once (Hand.cs). It opens its own windows, closes only those, and presses
// nothing outside them. Microphone, speakers and what is copied stay pretended here too (geraete.cjs).
//
//   node steuern/probe/start.cjs --los    the run: only start.cjs starts it, once nobody has touched the computer for ten minutes
//   node steuern/probe/nebenan.cjs --sekunden 120 steuern/probe/ein-lauf.cjs <new folder>    the same steps on the invisible
//        desktop, nothing real: hand, Word, Excel and calculator are pretended, Chrome is read for real
// Then film.cjs makes the film from <new folder>.
//
// <new folder> wurf   another, shorter run instead: where the dictated text goes (wurf-teil.cjs), in Word, Chrome and
//        Edge with files of our own. After that one click each into the message that stands open in new Outlook and Teams:
//        only what kind of place they tell, no key, no picture, no title.
const { bauen, nurLauf } = require('./nebenan.cjs');
const { trocken } = nurLauf();
const { ausfuehren, starten } = require('./starten.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, globalShortcut, screen } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { createHelfer, helferPfad } = require('../helfer');
const { FELD_MUSTER } = require('../regeln');
const { createSteuernHost, eigenePids } = require('../steuern');
const { papier } = require('./papier.cjs');
const { anrufWache, programmPfad, prozesse } = require('./rechner.cjs');
const wurfTeil = require('./wurf-teil.cjs');

// Since when nobody but this run may have touched mouse or keyboard (start.cjs). Without it there is no real input
const RUHIG_SEIT = Number(process.env.SPACE_LAUF_RUHIG_SEIT);
if (!trocken && !(RUHIG_SEIT > 0)) { console.error('Mit echter Eingabe nur über start.cjs --los.'); process.exit(2); }

const FRIST_MS = 120_000;
const ZEICHEN = `SPACE-Probe-${crypto.randomBytes(3).toString('hex')}`; // in the title of every test file: only such windows are ours
const SATZ = 'Die Offerte Muster ist bis Freitag gueltig.';
const LANG = '1+'.repeat(300); // seconds of typing: long enough to stop in the middle
const VK = { esc: 0x1b, enter: 0x0d, strg: 0x11, alt: 0x12, z: 0x5a, umschalt: 0xa0, strgRechts: 0xa3 };

const ordner = path.resolve(process.argv[2] || '');
if (!process.argv[2] || fs.existsSync(ordner)) { console.error('Ein neuer Ordner fehlt.'); process.exit(1); }
fs.mkdirSync(path.join(ordner, 'bilder'), { recursive: true });
const daten = path.join(ordner, 'profil');
fs.mkdirSync(daten);
app.setPath('userData', daten);
app.on('window-all-closed', () => {});
// A page's own <title> replaces the window title: remember the one it was given
app.on('browser-window-created', (_e, f) => { f.__titel = f.getTitle(); });

const start = Date.now();
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { const w = await f(); if (w) return w; await warten(20); } return null; };

// Every process of this run, from the moment it starts: whatever happens, only these are ended (at the end here, and by start.cjs if this hangs)
const eigene = [];
function merkePid(pid, name, art) { eigene.push({ pid, name, art }); fs.writeFileSync(path.join(ordner, 'eigene.json'), JSON.stringify(eigene)); }
function eigen(art, programm, args, o) { const kind = starten(programm, args, o); if (kind.pid) merkePid(kind.pid, path.basename(programm), art); return kind; }
merkePid(process.pid, path.basename(process.execPath), 'electron');
const alleNamens = (name) => prozesse(ausfuehren('tasklist', ['/fo', 'csv', '/nh', '/fi', `IMAGENAME eq ${name}`], { encoding: 'utf8' })).map((p) => p.pid);

const ergebnis = { trocken, belege: [], fehlt: [], messung: {}, nichtGemessen: {} };
const beleg = (satz, ok) => { (ok ? ergebnis.belege : ergebnis.fehlt).push(satz); console.log(`${((Date.now() - start) / 1000).toFixed(1).padStart(5)} s  ${ok ? 'ok   ' : 'FEHLT'} ${satz}`); return !!ok; };
/** For what the next step stands on: without it nothing more is pressed */
const muss = (satz, ok) => { if (!beleg(satz, ok)) throw new Error(satz); };

// ---- the hand ----

let hand = null;
let gedacht = null;   // the pretended pointer, DIP
let person = () => {};
let vorneWechsel = 0;

function handStarten() {
  const netz = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'WPF');
  const exe = bauen('hand.exe', ['Hand.cs'], ['/platform:x64', `/lib:${netz}`, '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll', `/win32manifest:${path.join(__dirname, '..', 'helfer', 'SpaceComputer.manifest')}`]);
  // On its own: what is not ends with Electron, by force, and would let go of nothing. So its input ends, it lets go and leaves
  const kind = eigen('hand', exe, trocken ? ['trocken'] : [], { stdio: ['pipe', 'pipe', 'ignore'], detached: true });
  const offen = new Map();
  let nr = 0;
  let zu = false;
  readline.createInterface({ input: kind.stdout }).on('line', (z) => {
    const [a, wie, ...rest] = z.split(' ');
    if (a === 'person') { person(); return; }
    if (a === 'vorne') { vorneWechsel++; return; }
    const o = offen.get(a);
    offen.delete(a);
    if (o) { if (wie === 'ja') o.ja(rest.join(' ')); else o.nein(new Error(`Hand: ${rest.join(' ')}`)); }
  });
  kind.on('exit', () => { zu = true; for (const o of offen.values()) o.nein(new Error('Hand: weg')); });
  kind.stdin.on('error', () => {});
  const ruf = (...a) => new Promise((ja, nein) => { if (zu) { nein(new Error('Hand: weg')); return; } offen.set(String(++nr), { ja, nein }); kind.stdin.write(`${nr} ${a.join(' ')}\n`); });
  return { ruf, ende() { zu = true; kind.stdin.end(); } };
}
/** From here on the hand hears the person; what she did since start.cjs looked, Windows knows */
async function niemandDa() {
  if (trocken) return;
  if (Number(await hand.ruf('ruhe')) + 100 < Date.now() - RUHIG_SEIT) throw new Error('Die Person hat selbst Maus oder Tastatur berührt.');
}
const griff = (f) => f.getNativeWindowHandle().readBigInt64LE().toString();
const fensterVon = (h) => BrowserWindow.getAllWindows().find((f) => !f.isDestroyed() && griff(f) === h);
const seite = (titel) => BrowserWindow.getAllWindows().find((f) => !f.isDestroyed() && f.__titel === titel);

/** The pointer goes to a place in physical pixels */
async function zu(p, ms = 450) {
  const ziel = { x: Math.round(p.x), y: Math.round(p.y) };
  if (trocken) {
    const nach = screen.screenToDipPoint(ziel);
    const von = gedacht;
    for (let i = 1; i <= 10; i++) { gedacht = { x: Math.round(von.x + ((nach.x - von.x) * i) / 10), y: Math.round(von.y + ((nach.y - von.y) * i) / 10) }; await warten(ms / 20); }
  }
  await hand.ruf('maus', ziel.x, ziel.y, trocken ? 8 : ms);
}
/** In the dry run a press arrives as the hook and the page would get it */
function scheinDruck(h, runter) {
  uIOhook.emit(runter ? 'mousedown' : 'mouseup', { button: 1 });
  const f = fensterVon(h);
  if (!f) return;
  const b = f.getBounds();
  f.webContents.sendInputEvent({ type: runter ? 'mouseDown' : 'mouseUp', button: 'left', clickCount: 1, x: Math.round(gedacht.x - b.x), y: Math.round(gedacht.y - b.y) });
}
let unterDruck = '0';
async function runter() { unterDruck = await hand.ruf('runter'); if (trocken) scheinDruck(unterDruck, true); return unterDruck; }
async function hoch() { await hand.ruf('hoch'); if (trocken) scheinDruck(unterDruck, false); }
async function klick() { const h = await runter(); await warten(60); await hoch(); return h; }
async function taste(...namen) {
  await hand.ruf('tasten', ...namen.map((n) => VK[n]));
  if (!trocken) return;
  if (namen.at(-1) === 'z') void seite('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
  if (namen[0] === 'esc') uIOhook.emit('keydown', { keycode: UiohookKey.Escape });
  if (namen[0] === 'enter') void inselJs("document.getElementById('z-form').requestSubmit()");
}
async function schreiben(text) {
  await hand.ruf('text', Buffer.from(text).toString('base64'));
  if (trocken) await inselJs(`(() => { const e = document.getElementById('z-eingabe'); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input')); })()`);
}

// ---- the island ----

const inselJs = (code) => seite('SPACE Insel').webContents.executeJavaScript(code);
const text = (id) => inselJs(`document.getElementById('${id}').textContent`);
const satzIst = (s, ms = 2500) => bis(async () => (await text('z-satz')) === s, ms);
const schildIst = (re, ms = 3000) => bis(async () => re.test(await text('z-schild')), ms);
const sichtbar = (id) => inselJs(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`);
/** The middle of something on the island, physical pixels */
async function stelle(id) {
  const r = await inselJs(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const b = seite('SPACE Insel').getBounds();
  return screen.dipToScreenPoint({ x: Math.round(b.x + r.x), y: Math.round(b.y + r.y) });
}
/** A real click on a button of the island, once it stands still */
async function inselKlick(id, lesezeit = 900) {
  muss(`der Knopf «${id}» steht auf der Insel`, await bis(() => sichtbar(id)));
  await warten(trocken ? 450 : lesezeit);
  await zu(await stelle(id));
  await warten(60); // the island takes the mouse within one tick of its poll
  const h = await klick();
  assert.equal(h, griff(seite('SPACE Insel')), 'Der Klick ging nicht auf die Insel.');
}

// ---- the pictures ----

/** Our own windows only: the island, the frame and the marks from their pages, the others through the helper */
function kamera(buehne, fremde) {
  const film = [];
  let laeuft = true;
  const rund = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
  const schnitt = (a, b) => { const x = Math.max(a.x, b.x); const y = Math.max(a.y, b.y); return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y }; };
  const fertig = (async () => {
    for (let n = 0; laeuft; n++) {
      const lagen = [];
      const t = Date.now() - start;
      for (const f of await fremde()) if (f.daten) { const name = `${n}-${lagen.length}.png`; fs.writeFileSync(path.join(ordner, 'bilder', name), Buffer.from(f.daten, 'base64')); lagen.push({ name, ...rund(screen.screenToDipRect(null, { x: f.x, y: f.y, width: Math.round(f.breite / f.faktor), height: Math.round(f.hoehe / f.faktor) })) }); }
      for (const titel of ['SPACE Marken', 'SPACE Zeigen', 'SPACE Insel']) {
        const f = seite(titel);
        if (!f || !f.isVisible()) continue;
        const b = f.getBounds();
        const s = schnitt(b, buehne);
        if (s.width < 1 || s.height < 1) continue;
        const bild = await f.webContents.capturePage({ ...s, x: s.x - b.x, y: s.y - b.y }).catch(() => null);
        if (!bild || bild.isEmpty()) continue;
        const name = `${n}-${lagen.length}.png`;
        fs.writeFileSync(path.join(ordner, 'bilder', name), bild.toPNG());
        lagen.push({ name, ...s });
      }
      film.push({ t, zeiger: screen.getCursorScreenPoint(), lagen });
      fs.writeFileSync(path.join(ordner, 'film.json'), JSON.stringify({ buehne, film }));
      await warten(40);
    }
  })().catch((err) => console.error(`Kamera: ${err.message}`));
  return { async aus() { laeuft = false; await Promise.race([fertig, warten(1500)]); } };
}

// ---- A: Word, Excel, Chrome, Edge ----

function programme() {
  const brief = path.join(ordner, `${ZEICHEN}.rtf`);
  const liste = path.join(ordner, `${ZEICHEN}.csv`);
  const web = path.join(ordner, `${ZEICHEN}.html`);
  const absatz = `${SATZ} `.repeat(6).trim();
  fs.writeFileSync(brief, `{\\rtf1\\ansi\\margl500\\margr500\\margt300{\\fonttbl{\\f0 Calibri;}}\\f0\\fs28 ${`${absatz}\\par `.repeat(8)}}`);
  fs.writeFileSync(liste, `${`${`${SATZ};`.repeat(8)}\r\n`.repeat(40)}`);
  fs.writeFileSync(web, `<!doctype html><meta charset="utf-8"><title>${ZEICHEN}</title><style>body{font:18px sans-serif;margin:16px}</style>${`<p>${absatz}</p>`.repeat(8)}`);
  const browser = (name) => [`--user-data-dir=${path.join(ordner, name)}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--use-fake-device-for-media-stream', '--new-window', `file:///${web.replace(/\\/g, '/')}`];
  return [
    { name: 'Word', prozess: 'WINWORD', exe: programmPfad('winword.exe'), args: ['/q', brief], alleine: true, rolle: /absatz/ },
    { name: 'Excel', prozess: 'EXCEL', exe: programmPfad('excel.exe'), args: ['/e', liste], alleine: true, rolle: /eintrag|feld/ },
    { name: 'Chrome', prozess: 'chrome', exe: programmPfad('chrome.exe'), args: browser('chrome'), rolle: /absatz|text/ },
    { name: 'Edge', prozess: 'msedge', exe: programmPfad('msedge.exe'), args: browser('edge'), rolle: /absatz|text/ },
  ];
}

const gestartet = []; // { prozess, alleine, kind } also those whose window never came
/** Opens them side by side → the ones that came */
async function oeffnen(liste, flaeche, fremde) {
  const offen = [];
  await Promise.all(liste.map(async (p, i) => {
    const nicht = (grund) => { ergebnis.nichtGemessen[p.name] = grund; console.log(`         ${p.name}: nicht gemessen, ${grund}`); };
    if (!p.exe) { nicht('nicht installiert'); return; }
    if (trocken && p.alleine) { nicht('nur im Lauf mit echter Eingabe'); return; }
    // Word and Excel hand a file to the one that is already open: that one belongs to the person
    if (p.alleine && (await hand.ruf('laeuft', p.prozess)) === '1') { nicht('die Person hat es selbst offen'); return; }
    // Word and Excel on their own: Node ends the others with this process, and a document the person opened meanwhile would go too
    gestartet.push({ ...p, kind: eigen(p.alleine ? 'buero' : 'programm', p.exe, p.args, { stdio: 'ignore', detached: !!p.alleine }) });
    const h = await bis(async () => (await hand.ruf('suchen', p.prozess, ZEICHEN)).split(' ').find(Boolean), 15_000);
    if (!h) { nicht('es ging in 15 s nicht auf'); return; }
    await hand.ruf('darf', h);
    fremde.push(h);
    offen.push({ ...p, h, i });
  }));
  return { offen, ...(await anordnen(offen, flaeche)) };
}
/** A quarter of the display each */
async function anordnen(offen, flaeche) {
  const b = Math.floor(flaeche.width / 2);
  const ho = Math.floor(flaeche.height / 2);
  for (const p of offen) {
    p.x = flaeche.x + (p.i % 2) * b; p.y = flaeche.y + Math.floor(p.i / 2) * ho;
    // Twice: on a display with another scale a program changes its own size once more
    for (let n = 0; n < 2; n++) await hand.ruf('legen', p.h, p.x, p.y, b, ho);
  }
  return { b, ho };
}

async function messen(test, flaeche, fremde) {
  const { offen, b, ho } = await oeffnen(programme(), flaeche, fremde);
  if (!offen.length) return;
  // The test window in front, in the middle: what is read lies behind it, as in the worst case
  await hand.ruf('legen', test, flaeche.x + b - 310, flaeche.y + ho - 230, 0, 0);
  await hand.ruf('heben', test);
  await zu({ x: flaeche.x + b, y: flaeche.y + ho - 215 }, 300);
  await klick();
  await warten(1200);
  if (!trocken) muss('das eigene Testfenster ist vorne', (await hand.ruf('vorne')) === test);
  const helfer = createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: [...offen.map((p) => p.h), test], nurMuster: true });
  try {
    for (const p of offen) {
      const m = { unter: [], gezeigtes: null, rolle: null, gelesen: false, wechsel: 0 };
      const vorher = vorneWechsel;
      const x = Math.round(p.x + b * (p.i % 2 ? 0.75 : 0.25));
      for (let y = p.y + Math.round(ho * 0.45); y < p.y + ho - 60 && !m.gelesen; y += 45) {
        const angaben = { x, y, maske: '', feldMuster: FELD_MUSTER, frist: 1000 };
        let ab = Date.now();
        const u = await helfer.ruf('unter', angaben).catch(() => null);
        m.unter.push(Date.now() - ab);
        if (!u || !u.element || !p.rolle.test(u.element.rolle)) continue;
        ab = Date.now();
        const g = await helfer.ruf('gezeigtes', { ...angaben, fenster: u.fenster.id, element: u.element.id }).catch(() => null);
        m.gezeigtes = Date.now() - ab;
        m.rolle = u.element.rolle;
        m.gelesen = !!g && g.text.includes(SATZ) && !!g.bild;
      }
      await warten(250);
      m.wechsel = vorneWechsel - vorher;
      ergebnis.messung[p.name] = m;
      beleg(`${p.name}: gelesen als ${m.rolle}, unter ${m.unter.join('/')} ms, gezeigtes ${m.gezeigtes} ms`, m.gelesen);
      beleg(`${p.name}: kein Fenster kam nach vorne`, m.wechsel === 0 && (trocken || (await hand.ruf('vorne')) === test));
    }
  } finally {
    helfer.beenden();
    if (trocken) beleg('ein Fenster mit einer anderen Datei schliesst die Hand nicht', await hand.ruf('schliessen', offen[0].h, 'Andere-Datei').then(() => false, (err) => /anders/.test(err.message)));
    for (const p of offen) await hand.ruf('schliessen', p.h, ZEICHEN).catch(() => {});
  }
  const zuGemacht = await bis(async () => (await Promise.all(offen.map((p) => hand.ruf('suchen', p.prozess, ZEICHEN)))).every((s) => !s), 6000);
  beleg('die Testdateien sind wieder zu', !!zuGemacht);
}

// ---- the throw, in a run of its own ----

async function wurfLauf(merken) {
  ergebnis.nichtGemessen.Editor = 'er holt unter Windows 11 die eigenen Tabs der Person zurück';
  hand = merken.hand = handStarten();
  await niemandDa();
  await hand.ruf('prozesse', ...eigenePids());
  if (!trocken && (await hand.ruf('laeuft', 'SPACE Media Engine')) === '1') throw new Error('SPACE Media Engine läuft noch: im Infobereich «Beenden». Es wurde nichts gedrückt.');
  const d = screen.getPrimaryDisplay();
  if (trocken) gedacht = { x: d.bounds.x + 700, y: d.bounds.y + 600 };
  const gaeste = [];
  for (const [name, prozess] of [['neues Outlook', 'olk'], ['Teams', 'ms-teams']]) {
    const griffe = (await hand.ruf('suchen', prozess)).split(' ').filter(Boolean);
    if (griffe.length) gaeste.push({ name, prozess, griffe }); else ergebnis.nichtGemessen[name] = 'nicht offen';
  }
  const { offen } = await oeffnen(wurfTeil.schreibbar(programme(), ordner, ZEICHEN), screen.dipToScreenRect(null, d.workArea), merken.fremde);
  try {
    // On every display, each with its own scale: the pet stays on the first one
    const alle = [d, ...screen.getAllDisplays().filter((x) => x.id !== d.id)];
    for (const [i, bild] of alle.entries()) {
      if (offen.length) console.log(`--- Bildschirm ${i + 1} von ${alle.length}, ${Math.round(bild.scaleFactor * 100)} %`);
      const flaeche = screen.dipToScreenRect(null, bild.workArea);
      if (i) await anordnen(offen, flaeche);
      await wurfTeil.messen({ offen, b: Math.floor(flaeche.width / 2), ho: Math.floor(flaeche.height / 2), bild, nummer: i + 1, trocken, ordner, ergebnis, beleg, klickAuf: async (p) => { await zu(p, 350); return klick(); }, vorne: () => hand.ruf('vorne'), merken });
    }
    // The click into a window of hers, tried on one of ours: here nothing is pressed
    const probe = trocken && offen.find((p) => p.name === 'Chrome');
    if (probe) beleg('die Hand findet das Textfeld eines fremden Fensters', (await wurfTeil.insTextfeld({ hand, griffe: [probe.h], prozess: 'olk' })) === probe.h);
  } finally {
    for (const p of offen) await hand.ruf('schliessen', p.h, ZEICHEN).catch(() => {});
  }
  beleg('die Testdateien sind wieder zu', !!(await bis(async () => (await Promise.all(offen.map((p) => hand.ruf('suchen', p.prozess, ZEICHEN)))).every((s) => !s), 6000)));
  if (trocken || !gaeste.length) return;
  merken.frist(gaeste.length * 40_000);
  await wurfTeil.fragen({ gaeste, ergebnis, beleg, hand });
}

// ---- B and C ----

async function lauf(merken) {
  hand = merken.hand = handStarten();
  await niemandDa();
  await hand.ruf('prozesse', ...eigenePids());
  if (!trocken && (await hand.ruf('laeuft', 'SPACE Media Engine')) === '1') throw new Error('SPACE Media Engine läuft noch: im Infobereich «Beenden». Es wurde nichts gedrückt.');

  const kind = merken.kind = eigen('programm', bauen('testfenster.exe', ['Testfenster.cs']), ['zeigen', 'vorne'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const griffe = await new Promise((ja, nein) => {
    const alle = [];
    setTimeout(() => nein(new Error('Die Testfenster kamen nicht.')), 10_000).unref();
    readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 2) ja(alle); });
  });
  await hand.ruf('darf', ...griffe);
  const test = griffe[0];
  const d = screen.getPrimaryDisplay();
  const flaeche = screen.dipToScreenRect(null, d.workArea);
  if (trocken) gedacht = { x: d.bounds.x + 700, y: d.bounds.y + 600 };

  console.log('--- A: Word, Excel, Chrome, Edge');
  await messen(test, flaeche, merken.fremde);

  console.log('--- B: zeigen');
  const buehne = { x: Math.round(d.bounds.x + d.bounds.width / 2 - 560), y: d.bounds.y, width: 1120, height: Math.min(760, d.workArea.height) };
  const links = screen.dipToScreenPoint({ x: buehne.x + 20, y: buehne.y + 250 });
  await hand.ruf('legen', test, links.x, links.y, 0, 0);
  await hand.ruf('legen', griffe[1], links.x, flaeche.y + flaeche.height - 100, 0, 0); // at 150 % the second one lay over the field
  let rechner = null;
  if (!trocken) {
    const alleRechner = async () => `${await hand.ruf('suchen', 'CalculatorApp')} ${await hand.ruf('suchen', 'win32calc')}`.split(' ');
    const vorher = new Set(await alleRechner());
    const alteRechner = alleNamens('CalculatorApp.exe');
    merken.rechner = async () => (await alleRechner()).find((h) => h && !vorher.has(h)); // until it is found
    eigen('programm', 'calc.exe', [], { stdio: 'ignore' });
    rechner = await bis(async () => (await alleRechner()).find((h) => h && !vorher.has(h)), 20_000);
    muss('ein eigener Rechner ist offen', rechner);
    await hand.ruf('darf', rechner);
    merken.eigenerRechner = rechner; // its title is not ours
    merken.rechner = null;
    for (const pid of alleNamens('CalculatorApp.exe')) if (!alteRechner.includes(pid)) merkePid(pid, 'CalculatorApp.exe', 'programm'); // Windows starts it, not we
    const rechts = screen.dipToScreenPoint({ x: buehne.x + 740, y: buehne.y + 200 });
    await hand.ruf('legen', rechner, rechts.x, rechts.y, Math.round(340 * d.scaleFactor), Math.round(540 * d.scaleFactor));
  }
  // The old calculator moves its focus while keys arrive, and the text stops by itself (`feld-anders`): there the old editor.
  // It opens here because the helper works only with the windows named at its start.
  let editor = null;
  if (rechner && !trocken && !(await hand.ruf('suchen', 'CalculatorApp')).split(' ').includes(String(rechner))) {
    const datei = path.join(ordner, `${ZEICHEN}-tippen.txt`);
    fs.writeFileSync(datei, '');
    merken.editor = eigen('programm', 'notepad.exe', [datei], { stdio: 'ignore' });
    editor = await bis(async () => (await hand.ruf('suchen', 'notepad', ZEICHEN)).split(' ').find(Boolean), 15_000);
    muss('ein eigener Editor ist offen', editor);
    await hand.ruf('darf', editor);
  }
  const nur = [...griffe, ...(rechner ? [rechner] : []), ...(editor ? [editor] : [])];
  const lesend = () => createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: nur, nurMuster: true });
  const linse = merken.linse = lesend();
  const alle = await linse.ruf('fenster');
  const f = alle.find((w) => w.id.startsWith(`${test}:`));
  const r = rechner && alle.find((w) => w.id.startsWith(`${rechner}:`));
  // Inside the test window: its client area is 620 x 420 at the size it was made for
  const rand = { x: f.x + (f.breite - 620) / 2, y: f.y + f.hoehe - 420 - (f.breite - 620) / 2 };
  const ort = (x, y) => ({ x: rand.x + x, y: rand.y + y });

  fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: true, begruesst: true, toene: false }));
  // Signed in, nothing else: without a profile the overview only says «Melde dich an»
  const dienst = merken.dienst = http.createServer((q, a) => { const da = { '/api/profile': { id: 'u', first_name: 'Test' }, '/api/runs/laufend': {}, '/api/voice/status': { inselSteuernFrei: true } }[q.url]; a.writeHead(da ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(da || {})); });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  const log = []; const zuege = []; const stopps = [];
  let host = null;
  const { createInselHost } = require('../../insel/insel');
  const insel = merken.insel = createInselHost({ steuern: () => host, beiEinstellungen: () => { if (host) host.schalterGeaendert(); }, helferBauen: lesend, testText: 'Was steht hier?', appUrl: `http://127.0.0.1:${dienst.address().port}`, appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, log: (z) => log.push(z), appFokussiert: () => false,
    seite: { da: () => true, zug: (a) => zuege.push(a), stopp: (n) => stopps.push(n) } });
  const papierHelfer = trocken ? papier() : null;
  host = merken.host = createSteuernHost({ frei: () => insel.steuernFrei, zeigenFrei: () => insel.zeigenFrei, an: () => insel.steuern, einschalten: () => insel.steuernSchalten(true), anzeige: insel.anzeige, gezeigtes: (k) => { const x = insel.gezeigtes(k); if (x && papierHelfer) papierHelfer.stelle(x.ort); return x; }, log: (z) => log.push(z), ...(papierHelfer ? { helfer: papierHelfer } : { helferBauen: ({ pfad, eigene }) => createHelfer({ pfad, eigene, nurFenster: [rechner, ...(editor ? [editor] : [])] }) }) });
  insel.starten();
  muss('die Insel ist da', await bis(() => seite('SPACE Insel') && seite('SPACE Zeigen') && seite('SPACE Pet'), 5000));
  await warten(1500);
  await hand.ruf('prozesse', ...eigenePids());
  merken.kamera = kamera(buehne, async () => Promise.all([f, r].filter(Boolean).map((w) => linse.ruf('bild', { fenster: w.id }).catch(() => ({})))));

  // The test window in front: a click on its title bar
  const nachVorne = async (w) => { await hand.ruf('heben', w.id.split(':')[0]); await zu({ x: w.x + w.breite * 0.4, y: w.y + 14 }); await klick(); await warten(150); };
  await nachVorne(f);

  const antworten = async (zug, worte) => {
    insel.zugVonSeite({ zug, art: 'schritt', satz: 'Liest nach' });
    await warten(500);
    const teile = worte.split(' ');
    for (let i = 1; i <= teile.length; i++) { insel.zugVonSeite({ zug, art: 'teil', text: teile.slice(0, i).join(' ') }); await warten(70); }
    insel.zugVonSeite({ zug, art: 'ende', faden: '11111111-2222-4333-8444-555555555555', imChat: false });
  };
  /** Shortcut, real way to the place, click, type, Enter → the turn as the app's page gets it */
  const zeigenUndFragen = async (wo, schild, frage) => {
    await taste('strg', 'alt', 'z');
    await zu(wo, 700);
    const passt = await schildIst(schild);
    if (!passt) console.log(`         das Schild: ${JSON.stringify(await text('z-schild'))}`);
    muss(`das Schild sagt ${schild}`, passt);
    await warten(500);
    const h = await klick();
    if (h !== griff(seite('SPACE Zeigen'))) console.log(`         getroffen: ${h === String(rechner) ? 'der Rechner' : h === test ? 'das Testfenster' : (fensterVon(h) || {}).__titel || 'ein anderes eigenes Fenster'}, Rahmen sichtbar: ${seite('SPACE Zeigen').isVisible()}`);
    muss('der Klick traf nur den Rahmen, nie das Programm', h === griff(seite('SPACE Zeigen')));
    muss('das Feld für die Frage steht da', await bis(() => sichtbar('z-form')));
    if (!trocken) muss('und hat die Tastatur', await bis(async () => (await hand.ruf('vorne')) === griff(seite('SPACE Insel')), 2000));
    const vorher = zuege.length;
    // a hand needs this long for the first key; faster, and the first letters are lost (seen on GitHub, 30.12.2026)
    await warten(500);
    await schreiben(frage);
    await warten(200);
    await taste('enter');
    setTimeout(() => { if (zuege.length === vorher || zuege.at(-1).text !== frage) console.log(`         angekommen: ${JSON.stringify(zuege.slice(vorher).map((z) => [z.text, !!z.gezeigt]))}, erwartet ${JSON.stringify(frage)}`); }, 3500);
    muss('der Satz geht mit einer Kennung los', await bis(() => zuege.length > vorher && zuege.at(-1).text === frage && /^[0-9a-f-]{36}$/.test(zuege.at(-1).gezeigt || '')));
    return zuege.at(-1);
  };

  const imRuhe = () => bis(async () => (await inselJs("document.getElementById('insel').dataset.modus")) !== 'zug', 4000);

  const eins = await zeigenUndFragen(ort(100, 62), /^Feld in Testfenster$/, 'Was heisst das?');
  const g = host.gezeigtes('eins', eins.gezeigt);
  beleg('das Gezeigte: Feld, Name, Text und Bild', g.ok && g.gezeigt.rolle === 'feld' && /Offerte/.test(g.gezeigt.text) && !!g.bild);
  await antworten(eins.zug, 'Das ist der Betreff deiner Offerte an Muster.');
  beleg('die Antwort steht auf der Insel', await bis(async () => (await text('z-antwort')) === 'Das ist der Betreff deiner Offerte an Muster.'));
  await warten(1500);
  await inselKlick('z-zu', 200);
  await imRuhe();

  // The answer she closed: a click on the island at the edge of the screen
  await zu(screen.dipToScreenPoint({ x: Math.round(d.bounds.x + d.bounds.width / 2), y: d.bounds.y + 4 }), 500);
  await warten(500);
  assert.equal(await klick(), griff(seite('SPACE Insel')), 'Der Klick ging nicht auf die Insel.');
  beleg('die letzte Antwort steht in der Übersicht der Insel', await bis(async () => (await text('u-titel')) === 'Das ist der Betreff deiner Offerte an Muster.' && (await text('u-rolle')) === 'letzte Antwort', 2500));
  await warten(1200);

  // An area, then Esc
  await nachVorne(f);
  await taste('strg', 'alt', 'z');
  await zu(ort(10, 214), 600);
  await bis(async () => (await text('z-schild')) !== '', 2000);
  await runter();
  await zu(ort(424, 316), 600);
  const rahmen = await bis(() => seite('SPACE Zeigen').webContents.executeJavaScript("(() => { const e = document.getElementById('rahmen'); return e.classList.contains('an') && e.dataset.art === 'bereich' && e.getBoundingClientRect().width; })()"), 1500);
  beleg('gezogen: der Bereich ist markiert', rahmen > 200);
  await taste('esc');
  beleg('Esc räumt den Rahmen weg', await bis(() => !seite('SPACE Zeigen').isVisible(), 1500));
  await hoch();
  beleg('und nichts ging los', zuege.length === 1);
  beleg('Esc ist wieder frei', !globalShortcut.isRegistered('Escape'));

  // Held: Shift + right Ctrl, a pretended voice
  await nachVorne(f);
  await zu(ort(120, 240), 300);
  await hand.ruf('halten', VK.umschalt, VK.strgRechts);
  if (trocken) uIOhook.emit('keydown', { keycode: UiohookKey.CtrlRight, shiftKey: true });
  beleg('gehalten: die Insel hört zu', await satzIst('Ich höre zu'));
  await zu(ort(140, 240), 500);
  await warten(700);
  await hand.ruf('loslassen');
  if (trocken) uIOhook.emit('keyup', { keycode: UiohookKey.CtrlRight });
  if (beleg('losgelassen: der gesprochene Satz geht mit dem Gezeigten los', await bis(() => zuege.length === 2 && zuege[1].text === 'Was steht hier?' && zuege[1].gezeigt, 5000))) {
    host.gezeigtes('zwei', zuege[1].gezeigt);
    // It answers about the wrong thing: she points again, and her sentence takes its place
    insel.zugVonSeite({ zug: zuege[1].zug, art: 'teil', text: 'Das hier ist' });
    await warten(700);
    const statt = await zeigenUndFragen(ort(100, 62), /^Feld in Testfenster$/, 'Nein, das andere');
    beleg('«Nein, das andere»: der alte Zug ist gestoppt, der neue läuft mit dem neu Gezeigten', stopps.includes(zuege[1].zug) && statt.gezeigt !== zuege[1].gezeigt && host.gezeigtes('drei', statt.gezeigt).ok);
    insel.zugVonSeite({ zug: zuege[1].zug, art: 'teil', text: 'zu spät' });
    beleg('vom alten erscheint nichts mehr', await bis(async () => (await text('z-gefragt')) === 'Nein, das andere' && (await text('z-satz')) === 'Überlegt', 1500) && (await text('z-antwort')) !== 'zu spät');
    await warten(700);
    await taste('esc');
    beleg('Esc stoppt den Zug, während er denkt', await bis(() => stopps.includes(statt.zug), 1500));
  }
  await imRuhe();

  // A second display. In the dry run it is an invented section of the first
  const echte = { alle: screen.getAllDisplays, naechster: screen.getDisplayNearestPoint };
  if (trocken) {
    const erfunden = { ...d, id: 99, bounds: { x: d.bounds.x + 300, y: d.bounds.y + 80, width: d.bounds.width - 300, height: d.bounds.height - 80 } };
    screen.getAllDisplays = () => [d, erfunden];
    screen.getDisplayNearestPoint = () => erfunden;
  }
  const drueben = screen.getAllDisplays().find((x) => x.id !== d.id);
  if (!drueben) { ergebnis.nichtGemessen['zweiter Bildschirm'] = 'keiner angeschlossen'; console.log('         zweiter Bildschirm: nicht gemessen, keiner angeschlossen'); } else {
    const daheim = seite('SPACE Insel').getBounds();
    const dort = trocken ? links : screen.dipToScreenPoint({ x: drueben.workArea.x + 40, y: drueben.workArea.y + 250 });
    await hand.ruf('legen', test, dort.x, dort.y, 0, 0);
    await warten(300);
    const g2 = (await linse.ruf('fenster')).find((w) => w.id.startsWith(`${test}:`));
    await nachVorne(g2);
    const vier = await zeigenUndFragen({ x: g2.x + (g2.breite - 620) / 2 + 100, y: g2.y + g2.hoehe - 420 - (g2.breite - 620) / 2 + 62 }, /^Feld in Testfenster$/, 'Und hier drüben?');
    const oben = (b, s) => Math.abs(b.y - s.bounds.y) <= 1 && Math.abs(b.x + b.width / 2 - (s.bounds.x + s.bounds.width / 2)) <= 1;
    beleg(`zweiter Bildschirm (Skalierung ${d.scaleFactor} und ${drueben.scaleFactor}): die Insel steht dort, wo gezeigt wurde`, oben(seite('SPACE Insel').getBounds(), drueben));
    await antworten(vier.zug, 'Hier steht dasselbe Feld.');
    await warten(700);
    await inselKlick('z-zu', 200);
    beleg('danach ist sie wieder an ihrem Platz', await bis(() => { const b = seite('SPACE Insel').getBounds(); return Math.abs(b.x + b.width / 2 - (daheim.x + daheim.width / 2)) <= 1 && Math.abs(b.y - daheim.y) <= 1; }, 3000));
    Object.assign(screen, { getAllDisplays: echte.alle, getDisplayNearestPoint: echte.naechster });
    await hand.ruf('legen', test, links.x, links.y, 0, 0);
  }

  console.log('--- C: vom Zeigen zum Steuern');
  insel.einstellungSetzen('steuern', true); // as the switch in the app's settings does
  await inselKlick('z-ja');
  beleg('das erste Ja: der Schalter der App holt nur die Frage, der Klick auf der Insel schaltet ein', await bis(async () => insel.steuern && (await text('z-satz')) === 'Eingeschaltet', 1500));
  await imRuhe();
  let gleich = ort(60, 188);
  if (r) {
    await nachVorne(r);
    const { elemente } = await linse.ruf('baum', { fenster: r.id });
    const e = elemente.find((x) => /^(Ist gleich|Equals)$/.test(x.name));
    muss('der Rechner zeigt «Ist gleich»', e);
    gleich = { x: e.x + e.breite / 2, y: e.y + e.hoehe / 2 };
  }
  const drei = await zeigenUndFragen(gleich, /^Knopf/, 'Rechne hier 2+2');
  assert.equal(host.gezeigtes('zug', drei.gezeigt).ok, true);
  const rufen = async (schritte, ok = true) => { const a = await host.aufruf('zug', schritte ? { schritte } : {}); assert.equal(a.ok, ok, ok ? a.text.split('\n')[0] : 'Der Schritt hätte nicht laufen dürfen.'); return a; };
  const nummer = (a, name) => { const t = new RegExp(`^(\\d+) \\S+ «(?:${name})»`, 'm').exec(a.text); if (!t) throw new Error(`Kein Knopf ${name}.`); return Number(t[1]); };
  const anzeige = async () => (/-?[\d.,’' ]*\d/.exec(papierHelfer ? papierHelfer.anzeige() : await hand.ruf('rechner', rechner)) || [''])[0].trim();

  let a = await rufen();
  beleg('das Gezeigte ist im ersten Blick Nummer 1', /Auf Nummer 1 hat die Person gezeigt/.test(a.text) && nummer(a, 'Ist gleich|Equals') === 1);
  await rufen([{ art: 'zeigen', nummer: 1, text: 'Hier rechne ich aus' }]);
  beleg('Marke am Knopf', seite('SPACE Marken').isVisible());
  await warten(1200);
  a = await rufen([{ art: 'tippen', text: '2+2' }]);
  await rufen([{ art: 'klicken', nummer: nummer(a, 'Ist gleich|Equals') }]);
  beleg('2+2 getippt, «Ist gleich» gedrückt, die Anzeige zeigt 4', (await anzeige()) === '4');
  await warten(500);

  a = await rufen();
  const frage = rufen([{ art: 'klicken', nummer: nummer(a, 'Löschen|Clear') }], false);
  await inselKlick('z-nein');
  beleg('Rückfrage vor «Löschen», Nein gilt, die 4 steht noch da', /Nein gesagt/.test((await frage).text) && (await anzeige()) === '4');

  // The display of the calculator under the island: the bot's mouse needs the place
  const weg = seite('SPACE Insel').getBounds();
  if (r) {
    const oben = screen.dipToScreenPoint({ x: weg.x + Math.round(weg.width / 2) - 170, y: d.bounds.y });
    await hand.ruf('legen', rechner, oben.x, oben.y, Math.round(340 * d.scaleFactor), Math.round(540 * d.scaleFactor));
    await warten(300);
  } else papierHelfer.unterDieInsel(screen.dipToScreenRect(null, { x: weg.x + Math.round(weg.width / 2) - 170, y: d.bounds.y, width: 340, height: 540 }));
  a = await rufen();
  const jetzt = papierHelfer ? await papierHelfer.ruf('vorne') : (await linse.ruf('fenster')).find((w) => w.id === r.id);
  const faktor = Math.min(1, 1400 / Math.max(jetzt.breite, jetzt.hoehe));
  const klicken = host.aufruf('zug', { schritte: [{ art: 'klicken', x: Math.round((jetzt.breite / 2) * faktor), y: Math.round(20 * d.scaleFactor * faktor) }] });
  let weiteste = 0;
  let schaut = true;
  const blick = (async () => { while (schaut) { weiteste = Math.max(weiteste, Math.abs(seite('SPACE Insel').getBounds().x - weg.x)); await warten(15); } })();
  if (await bis(() => sichtbar('z-ja'), 1500)) await inselKlick('z-ja');
  const k = await klicken;
  schaut = false; await blick;
  beleg(`die Insel weicht der Maus des Bots aus (${weiteste} px), der Klick kommt an`, k.ok && weiteste > 20);
  await warten(400);

  if (editor) {
    // Where neither the calculator (under the island) nor the test window lies: over the editor a click would reach those
    const stelle = screen.dipToScreenPoint({ x: buehne.x + 740, y: buehne.y + 200 });
    await hand.ruf('legen', editor, stelle.x, stelle.y, Math.round(360 * d.scaleFactor), Math.round(300 * d.scaleFactor));
    await zu({ x: stelle.x + Math.round(150 * d.scaleFactor), y: stelle.y + Math.round(150 * d.scaleFactor) }, 300);
    await hand.ruf('heben', editor);
    muss('der Klick traf den Editor', (await klick()) === String(editor));
    await bis(async () => (await hand.ruf('vorne')) === String(editor), 2000);
  }
  const tippziel = editor || rechner;
  const stand = editor ? async () => Number(await hand.ruf('laenge', editor)) : anzeige;
  const tippen = host.aufruf('zug', { schritte: [{ art: 'tippen', text: LANG }] }).then((x) => ({ x, um: Date.now() }));
  if (editor) {
    // The first letter is there: only now is it «in the middle». A new program may ask first
    muss('das Tippen läuft', await bis(async () => { if (await sichtbar('z-ja')) await inselKlick('z-ja'); return (await stand()) > 0; }, 8000));
  } else await warten(900);
  if (!trocken) muss('das Ziel des Tippens ist vorne', (await hand.ruf('vorne')) === String(tippziel));
  const ab = Date.now();
  await taste('esc');
  const { x, um } = await tippen;
  if (um < ab) console.log(`         das Tippen endete vor der Taste: ok ${x.ok}, ${String(x.text).split('\n')[0].slice(0, 160)}`);
  const nachher = await stand();
  await warten(1500);
  beleg(`Esc mitten im Tippen: nach ${um - ab} ms Schluss, keine Taste mehr`, !x.ok && /gestoppt/.test(x.text) && (await stand()) === nachher && (!editor || (nachher > 0 && nachher < LANG.length)));
  if (editor) console.log(`         ${nachher} von ${LANG.length} Zeichen getippt`);
  beleg('ein weiterer Aufruf läuft nicht', !(await host.aufruf('zug', {})).ok);
  beleg('die Insel sagt «Gestoppt»', await satzIst('Gestoppt', 1500));
  beleg('und geht von selbst an ihren Platz zurück', await bis(async () => (await inselJs("document.getElementById('insel').dataset.modus")) !== 'zug' && Math.abs(seite('SPACE Insel').getBounds().x - weg.x) <= 1, 6000));
  beleg('nichts Gelesenes im Protokoll', !/Offerte|Betreff|GEHEIM|Löschen|gleich/i.test(JSON.stringify([log, zuege.map((z) => ({ ...z, text: '' }))])));
}

/** What this run started and the lines above did not know yet: a window that came late, a program that never showed one */
async function eigenesZu(merken) {
  const { ruf } = merken.hand;
  const zu = async (h, ...titel) => { await ruf('darf', h); await ruf('schliessen', h, ...titel).catch(() => {}); };
  if (merken.rechner) { const h = await bis(merken.rechner, 5000); if (h) await zu(h); }
  const lebt = (k) => k.exitCode === null && k.signalCode === null;
  const unsere = async (p) => (await ruf('suchen', p.prozess, ZEICHEN)).split(' ').filter(Boolean);
  for (const p of gestartet) for (const h of await unsere(p)) await zu(h, ZEICHEN);
  await bis(() => gestartet.every((p) => !lebt(p.kind)), 5000);
  for (const p of gestartet.filter((x) => lebt(x.kind))) {
    // Word and Excel are never ended, only said: a document of the person's may be open in them. The browsers run with a profile of this run
    if (p.alleine) { (ergebnis.offenGeblieben = ergebnis.offenGeblieben || []).push(p.name); continue; }
    try { ausfuehren('taskkill', ['/F', '/T', '/PID', String(p.kind.pid)], { stdio: 'ignore' }); } catch { /* gone by itself */ }
  }
}

app.whenReady().then(async () => {
  const merken = { fremde: [] };
  let uhr;
  let zeitUm = () => {};
  merken.frist = (ms) => { clearTimeout(uhr); uhr = setTimeout(() => zeitUm(), ms); };
  if (trocken) screen.getCursorScreenPoint = () => ({ ...(gedacht || { x: 0, y: 0 }) });
  try {
    await Promise.race([
      process.argv[3] === 'wurf' ? wurfLauf(merken) : lauf(merken),
      new Promise((_, nein) => {
        merken.wache = anrufWache(eigen('programm', bauen('nebenan.exe', ['Nebenan.cs']), ['anruf'], { stdio: ['pipe', 'pipe', 'ignore'] }), () => { if (trocken) return; ergebnis.person = true; nein(new Error('Ein Anruf hat begonnen, oder Windows sagt es nicht mehr.')); });
        person = () => { ergebnis.person = true; nein(new Error('Die Person hat selbst Maus oder Tastatur berührt.')); }; zeitUm = () => nein(new Error('Zeit um.')); merken.frist(FRIST_MS);
      }),
    ]);
    if (trocken) beleg('während des Laufs wird auf einen Anruf geachtet', merken.wache.zahl() >= 3);
  } catch (err) {
    ergebnis.abbruch = err.message;
    if (/^Die Person|^Hand: person/.test(err.message)) ergebnis.person = true;
    console.error(`Abbruch: ${err.message}`);
  }
  clearTimeout(uhr);
  // First everything that could still press a key, then pictures and windows
  const still = (f) => { try { return f(); } catch { return null; } };
  if (merken.hand) merken.hand.ruf('schluss').catch(() => {}); // sent before anything else: it lets go and presses nothing more
  if (merken.host) still(() => merken.host.shutdown());
  if (merken.wache) still(() => merken.wache.ende());
  if (ergebnis.abbruch && merken.hand) console.error(`         vorne steht: ${await Promise.race([merken.hand.ruf('wer').catch(() => '?'), warten(500).then(() => '?')])}`);
  // What this run opened, no other window. One that is gone already says no
  if (merken.hand) await Promise.race([Promise.all([...merken.fremde.map((h) => merken.hand.ruf('schliessen', h, ZEICHEN).catch(() => {})), ...(merken.eigenerRechner ? [merken.hand.ruf('schliessen', merken.eigenerRechner).catch(() => {})] : [])]), warten(800)]);
  if (merken.hand) await Promise.race([eigenesZu(merken), warten(12_000)]).catch((err) => console.error(`Aufräumen: ${err.message}`));
  if (merken.hand) still(() => merken.hand.ende());
  ergebnis.handWeg = Date.now(); // what comes after this is not from the run
  if (merken.kamera) await merken.kamera.aus();
  if (merken.wurf) still(() => merken.wurf());
  if (merken.linse) still(() => merken.linse.beenden());
  if (merken.insel) still(() => merken.insel.shutdown());
  if (merken.dienst) still(() => merken.dienst.close());
  if (merken.editor) still(() => merken.editor.kill()); // without its question whether to save
  if (merken.kind) still(() => merken.kind.stdin.end());
  ergebnis.sekunden = Math.round((Date.now() - start) / 100) / 10;
  fs.writeFileSync(path.join(ordner, 'ergebnis.json'), JSON.stringify(ergebnis, null, 2));
  const gut = !ergebnis.abbruch && !ergebnis.fehlt.length;
  console.log(`${gut ? 'Alles belegt' : `Nicht alles belegt (${ergebnis.fehlt.length} offen)`}, ${ergebnis.sekunden} s.`);
  app.exit(gut ? 0 : 1);
});
