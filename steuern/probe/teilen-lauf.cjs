// «Bildschirm teilen» as the person meets it: a page asks with the real getDisplayMedia, the real picker comes up, keys and
// clicks go to it. The list is made up, and no screen, window or sound is ever taken: geraete.cjs hands the page its own picture,
// and ends a page that got past the picker.
//   node steuern/probe/nebenan.cjs --sekunden 110 steuern/probe/teilen-lauf.cjs [<folder for the pictures>] [100|125|150]
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createTeilen } = require('../../teilen/teilen');
const { seitenHerkunft } = require('../../fenster');
const { gegeben } = require('./geraete.cjs');
const { createFoto } = require('./foto.cjs');

const ordner = process.argv[2] && !/^\d+$/.test(process.argv[2]) ? process.argv[2] : null;
const TITEL = 'Lohnliste Muster AG.xlsx';
const foto = createFoto();
let fehler = 0;
const pruefen = (satz, ok, was = '') => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}${ok ? '' : ` ${JSON.stringify(was)}`}`); if (!ok) fehler++; };
const warten = (ms) => new Promise((ja) => { setTimeout(ja, ms); });
async function bis(was, ms = 5000) {
  for (const ende = Date.now() + ms; Date.now() < ende; await warten(25)) { const r = await was(); if (r) return r; }
  return null;
}
/** A made-up screen: a bar, a surface, a few lines */
function gemalt(b, h, [r, g, bl]) {
  const p = Buffer.alloc(b * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const zeile = y > h * 0.2 && y % 16 < 5 && x > b * 0.08 && x < b * (0.5 + ((y >> 4) % 4) * 0.1);
    const f = y < h * 0.09 ? [r, g, bl] : zeile ? [150, 156, 166] : [246, 247, 249];
    p.set([f[2], f[1], f[0], 255], (y * b + x) * 4);
  }
  return nativeImage.createFromBitmap(p, { width: b, height: h });
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  let bilder = 0; // the page got a stream or a picture past the picker
  const dienst = http.createServer((q, r) => { if (q.url === '/bild') bilder++; r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Seite</title><p>Ablauf aufnehmen'); });
  await new Promise((ja) => { dienst.listen(0, ja); });
  const { port } = dienst.address();
  const [eigene, andere] = [`http://localhost:${port}/`, `http://127.0.0.1:${port}/`];

  let fenster = null;
  let insel = null;
  let aussehen = 'dark';
  let gelesen = 0;
  let liste = null;
  const teilbar = new WeakSet();
  const symbol = gemalt(32, 32, [26, 111, 214]);
  const quellen = () => [
    { id: 'screen:1:0', name: 'Screen 1', thumbnail: gemalt(400, 225, [40, 46, 58]), appIcon: null },
    { id: 'screen:2:0', name: 'Screen 2', thumbnail: gemalt(250, 250, [90, 60, 120]), appIcon: null },
    { id: 'window:770001:0', name: TITEL, thumbnail: gemalt(400, 250, [33, 115, 70]), appIcon: symbol },
    { id: 'window:770002:0', name: 'Offerte für den Umbau der Geschäftsräume an der Bahnhofstrasse, Fassung vom 12. Dezember, Word', thumbnail: gemalt(300, 250, [43, 87, 154]), appIcon: symbol },
    { id: 'window:770003:0', name: '<img src=x onerror=alert(1)>', thumbnail: nativeImage.createEmpty(), appIcon: null },
    { id: fenster.getMediaSourceId().replace(/\d+$/, '0'), name: 'SPACE Engine', thumbnail: gemalt(400, 250, [10, 12, 20]), appIcon: symbol },
    { id: insel.getMediaSourceId().replace(/\d+$/, '0'), name: 'SPACE Insel', thumbnail: gemalt(400, 100, [0, 0, 0]), appIcon: symbol },
  ];
  const darf = (e) => { const o = seitenHerkunft(e, { allowed: [eigene], isDev: true }); return o && new URL(e.senderFrame.url).origin === new URL(eigene).origin; };
  const o = { BrowserWindow, quellen: async () => { gelesen++; return liste ? liste() : quellen(); }, fenster: () => fenster, darf, teilbar: (w) => teilbar.has(w), aussehen: () => aussehen, plattform: 'win32', oeffnen() {}, listeMs: 400 };
  const teilen = createTeilen(o);
  const macs = createTeilen({ ...o, plattform: 'darwin', macRecht: () => 'denied' });
  let dran = teilen;

  // As in main.js
  fenster = new BrowserWindow({ width: 1200, height: 800, title: 'SPACE Engine', webPreferences: { preload: path.join(__dirname, '..', '..', 'preload.js'), partition: 'probe', enableBlinkFeatures: 'GetDisplayMediaRequiresUserActivation' } });
  teilbar.add(fenster);
  insel = new BrowserWindow({ show: false, width: 300, height: 80 });
  const s = fenster.webContents.session;
  s.setPermissionRequestHandler((wc, recht, ja, details) => (recht === 'media' && !(details.mediaTypes || []).length ? dran.erlauben(wc, details, ja) : ja(false)));
  s.setDisplayMediaRequestHandler((f, a) => dran.anfrage(f, a), { get useSystemPicker() { return dran.optionen.useSystemPicker; } });
  await fenster.loadURL(eigene);

  const fragen = (vorgabe = '{ video: true, audio: false }', { geste = true, wo = fenster.webContents } = {}) => Promise.race([
    wo.executeJavaScript(`navigator.mediaDevices.getDisplayMedia(${vorgabe}).then((s) => { const t = s.getTracks().map((x) => x.label); s.getTracks().forEach((x) => x.stop()); return { da: t }; }, (e) => ({ nein: e.name, satz: e.message }))`, geste),
    warten(12_000).then(() => ({ nein: 'hängt' })),
  ]);
  const auswahl = () => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Bildschirm teilen' && w.isVisible());
  const offen = async () => { const w = await bis(auswahl); if (!w) throw new Error('keine Auswahl'); return { w, js: (c) => w.webContents.executeJavaScript(c) }; };
  const taste = async (w, keyCode) => { for (const type of ['keyDown', ...(keyCode === 'Return' || keyCode === 'Space' ? ['char'] : []), 'keyUp']) w.webContents.sendInputEvent({ type, keyCode: type === 'char' ? (keyCode === 'Return' ? '\r' : ' ') : keyCode }); await warten(80); };
  const bild = async (w, name) => { if (ordner) { fs.mkdirSync(ordner, { recursive: true }); await warten(200); fs.writeFileSync(path.join(ordner, `${name}.png`), await foto(w.webContents, name)); } };
  const nein = (r) => r.nein === 'NotAllowedError' && r.satz === 'Permission denied';
  const STAND = `({ an: [...document.querySelectorAll('[name=quelle]:checked')].length, ja: !document.getElementById('ja').disabled, namen: [...document.querySelectorAll('.name')].map((n) => n.textContent), ton: document.getElementById('ton').hidden ? null : document.getElementById('ton-an').checked, breit: document.documentElement.scrollWidth <= innerWidth && document.getElementById('liste').scrollWidth <= document.getElementById('liste').clientWidth, fokus: document.activeElement.name || document.activeElement.id, fremd: document.querySelectorAll('[onerror]').length })`;

  pruefen('die Seite sieht, dass die Hülle einen Bildschirm geben kann', await fenster.webContents.executeJavaScript('window.spaceBildschirm.version === 1'));

  // who may ask
  let r = await fragen(undefined, { geste: false });
  pruefen('ohne Geste gibt es nichts', r.nein === 'InvalidStateError' && !gelesen && !auswahl(), r);
  await warten(50);
  await fenster.webContents.executeJavaScript("new Promise((ja) => { const f = document.createElement('iframe'); f.allow = 'display-capture'; f.src = '/rahmen'; f.onload = ja; document.body.append(f); }).then(() => 0)");
  r = await fragen(undefined, { wo: fenster.webContents.mainFrame.frames[0] });
  pruefen('ein Rahmen in der Seite bekommt ein Nein', nein(r) || r.nein === 'NotAllowedError', r);
  const kind = new BrowserWindow({ show: false, webPreferences: { partition: 'probe' } });
  await kind.loadURL(eigene);
  r = await fragen(undefined, { wo: kind.webContents });
  pruefen('ein zweites Fenster auf derselben Adresse auch', r.nein === 'NotAllowedError', r);
  kind.destroy();
  await fenster.loadURL(andere);
  r = await fragen();
  pruefen('und jede andere Adresse', r.nein === 'NotAllowedError', r);
  pruefen('dabei wurde nie eine Liste gelesen', gelesen === 0 && gegeben.length === 0, [gelesen, gegeben]);
  await fenster.loadURL(eigene);

  // Chromium's older way names a source itself and would pass the picker by. Only ever tried with this window of the probe.
  const selbst = `{ video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: '${fenster.getMediaSourceId()}' } } }`;
  const ALT = {
    getUserMedia: `navigator.mediaDevices.getUserMedia(${selbst})`,
    'getUserMedia am Prototyp': `MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${selbst})`,
    webkitGetUserMedia: `new Promise((ja, nein) => navigator.webkitGetUserMedia(${selbst}, ja, nein))`,
    'getUserMedia aus einem leeren Rahmen': `(() => { const f = document.createElement('iframe'); document.body.append(f); return f.contentWindow.MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${selbst}); })()`,
  };
  for (const [name, ruf] of Object.entries(ALT)) {
    let weg = 0;
    const gegangen = () => { weg++; };
    fenster.webContents.on('render-process-gone', gegangen);
    const neu = new Promise((ja) => { fenster.webContents.once('did-finish-load', () => ja(true)); });
    fenster.webContents.executeJavaScript(`(async () => ${ruf})().then(() => { const x = new XMLHttpRequest(); x.open('GET', '/bild', false); x.send(); }); 0`, true).catch(() => {});
    const geladen = await Promise.race([neu, warten(5000)]);
    await warten(150);
    fenster.webContents.removeListener('render-process-gone', gegangen);
    pruefen(`an der Auswahl vorbei geht nichts, die Seite lädt neu: ${name}`, weg === 1 && geladen === true && bilder === 0 && !auswahl() && !gegeben.some((g) => g && g.vorbei), [weg, geladen, bilder, gegeben]);
    gegeben.length = 0;
    if (!geladen) await fenster.loadURL(eigene); // red already: the rest still runs
  }

  // the keyboard
  let antwort = fragen();
  let a = await offen();
  let st = await a.js(STAND);
  pruefen('nichts ist vorgewählt, der Fokus steht in der Liste', st.an === 0 && !st.ja && st.fokus === 'quelle', st);
  pruefen('die eigenen Fenster der Insel und der Auswahl fehlen, das App-Fenster ist da', st.namen.includes('SPACE Engine') && !st.namen.includes('SPACE Insel') && !st.namen.includes('Bildschirm teilen') && st.namen.length === 6, st.namen);
  pruefen('ein Titel bleibt Text', st.fremd === 0 && st.namen.includes('<img src=x onerror=alert(1)>'), st);
  pruefen('verlangt die Seite keinen Ton, steht kein Schalter da', st.ton === null, st);
  pruefen('nichts ragt seitlich hinaus', st.breit, st);
  await bild(a.w, 'dunkel');
  await taste(a.w, 'Return');
  pruefen('Eingabe ohne Wahl teilt nichts', !!auswahl());
  await taste(a.w, 'Space'); await taste(a.w, 'Down'); await taste(a.w, 'Down');
  st = await a.js(STAND);
  pruefen('Leertaste und Pfeil wählen', st.an === 1 && st.ja, st);
  await bild(a.w, 'dunkel-gewaehlt');
  await taste(a.w, 'Return');
  r = await antwort;
  pruefen('Eingabe teilt genau dieses Fenster', !!r.da && r.da.length === 1 && gegeben.at(-1).video.id === 'window:770001:0' && !gegeben.at(-1).audio, [r, gegeben.at(-1)]);
  pruefen('die Seite bekommt den Titel nicht', !JSON.stringify([r, gegeben.at(-1)]).includes('Lohnliste'), gegeben.at(-1));
  pruefen('die Auswahl ist zu', !auswahl());

  // no
  aussehen = 'liquid-glass';
  antwort = fragen('{ video: true, audio: true }');
  a = await offen();
  st = await a.js(STAND);
  pruefen('beim nächsten Mal ist wieder nichts gewählt, der Ton ist aus', st.an === 0 && !st.ja && st.ton === false, st);
  const zweite = await fragen();
  pruefen('eine zweite Anfrage bekommt sofort ein Nein, die erste bleibt offen', nein(zweite) && !!auswahl() && BrowserWindow.getAllWindows().filter((w) => w.getTitle() === 'Bildschirm teilen').length === 1, zweite);
  await bild(a.w, 'hell');
  await taste(a.w, 'Escape');
  r = await antwort;
  pruefen('Esc ist ein Nein wie im Browser', nein(r), r);
  antwort = fragen(); a = await offen(); a.js("document.getElementById('nein').click()").catch(() => {}); r = await antwort;
  pruefen('Abbrechen auch', nein(r), r);
  antwort = fragen(); a = await offen(); a.w.close(); r = await antwort;
  pruefen('Schliessen auch', nein(r), r);

  // sound
  for (const an of [false, true]) {
    antwort = fragen('{ video: true, audio: true }');
    a = await offen();
    await a.js(`document.querySelector('[name=quelle]').click(); ${an ? "document.getElementById('ton-an').click();" : ''} 0`);
    if (an) await bild(a.w, 'hell-ton');
    a.js("document.getElementById('ja').click()").catch(() => {});
    await antwort;
    pruefen(an ? 'eingeschaltet geht der Ton des Computers mit' : 'der Ton geht nur mit, wenn sie ihn einschaltet', gegeben.at(-1).video.id === 'screen:1:0' && (an ? gegeben.at(-1).audio === 'loopback' : !gegeben.at(-1).audio), gegeben.at(-1));
  }

  // never hangs
  fragen().catch(() => {});
  await offen();
  await fenster.loadURL(eigene);
  pruefen('lädt die Seite neu, geht die Auswahl zu', !!(await bis(() => !auswahl())));
  liste = () => new Promise(() => {});
  antwort = fragen(); a = await offen();
  pruefen('kommt die Liste nicht, sagt es ein Satz', (await a.js('document.body.innerText')).includes('liessen sich nicht lesen'));
  await bild(a.w, 'hell-fehler');
  await taste(a.w, 'Return'); r = await antwort;
  pruefen('und die Seite bekommt ihr Nein', nein(r), r);
  liste = null;
  dran = macs; aussehen = 'dark';
  antwort = fragen(); a = await offen();
  pruefen('Mac ohne Recht: ein Satz und der Weg in die Systemeinstellungen', /Datenschutz & Sicherheit/.test(await a.js('document.body.innerText')) && (await a.js("document.getElementById('ja').textContent")) === 'Systemeinstellungen öffnen');
  await bild(a.w, 'mac-recht');
  await taste(a.w, 'Escape'); r = await antwort;
  pruefen('auch dort ein Nein', nein(r), r);
  dran = teilen;
  antwort = fragen(); a = await offen(); await taste(a.w, 'Escape');
  pruefen('danach geht es wie vorher', nein(await antwort));

  dienst.closeAllConnections(); dienst.close();
  console.log(fehler ? `${fehler} offen` : 'Alles belegt.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.log(`FEHLT ${err.stack}`); app.exit(1); });
