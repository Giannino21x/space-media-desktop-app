// Files with a question at the island, the whole way in the shell: the real island and its page, the real preload and door of
// the app window, a page from a stand-in server that takes turns. Files are dropped through the page's own debugger from a temp
// folder of this run: no mouse and no key of the system, and nothing is copied or pasted.
// node steuern/probe/nebenan.cjs --sekunden 110 steuern/probe/datei-lauf.cjs
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow, session, ipcMain, powerMonitor, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-datei-lauf-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms = 5000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };
let fehler = 0;
const pruefen = (satz, ok, dazu) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}${ok || dazu === undefined ? '' : `: ${JSON.stringify(dazu)}`}`); if (!ok) fehler++; };
const MB = 1024 * 1024;
const FADEN = '11111111-2222-4333-8444-555555555555';
const ICH = 'p1|firmaA';

/** The app's page, in small: it notes what it gets; the run fetches and reports by hand */
const SEITE = `<!doctype html><title>App</title><script>
  window.zuege = []; window.stopps = []; window.weg = [];
  window.ab = spaceInselApp.zuege({ zug: (a) => zuege.push(a), stopp: (n) => stopps.push(n), dateien: true, besitzer: '${ICH}', dateienWeg: (k) => weg.push(...k) });
</script>`;

/** The chat as it loads: it asks for the waiting file first and says half a second later whose page it is */
const CHAT = `<!doctype html><title>App</title><script>
  window.kam = 'offen'; const ab = performance.now();
  spaceInselDatei.nehmen().then((d) => { kam = d && { name: d.name, laenge: d.daten.byteLength, nach: performance.now() - ab }; });
  setTimeout(() => spaceInselApp.zuege({ zug() {}, stopp() {}, dateien: true, besitzer: '${ICH}', dateienWeg() {} }), 500);
</script>`;

app.whenReady().then(async () => {
  const { createInselHost } = require('../../insel/insel');
  const { createAppSeite } = require('../../insel/app-seite');
  let kennt = true; // the server knows her; false = one 401
  const dienst = http.createServer((q, r) => {
    if (q.url.startsWith('/api/runs/laufend') && !kennt) { r.writeHead(401, { 'content-type': 'application/json' }).end('{}'); return; }
    if (q.url === '/chat') { r.writeHead(200, { 'content-type': 'text/html' }).end(CHAT); return; }
    if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html' }).end(SEITE); return; }
    r.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  const adresse = `http://127.0.0.1:${dienst.address().port}`;

  // ---- the files
  const ordner = path.join(daten, 'zum-ziehen');
  fs.mkdirSync(path.join(ordner, 'Akten'), { recursive: true });
  const datei = (name, inhalt) => { const p = path.join(ordner, name); fs.writeFileSync(p, inhalt); return p; };
  const miete = datei('GEHEIM Miete.pdf', 'Miete');
  const nachtrag = datei('GEHEIM Nachtrag.docx', 'Nachtrag!');
  const leer = datei('GEHEIM leer.txt', '');
  const genau = datei('GEHEIM genau.bin', Buffer.alloc(10 * MB, 1));
  const gross = datei('GEHEIM gross.bin', Buffer.alloc(10 * MB + 1, 1));
  const programm = datei('GEHEIM setup.exe', 'MZ');
  const links = { Datei: miete, Ordner: path.join(ordner, 'Akten'), Programm: programm };
  for (const [art, ziel] of Object.entries(links)) shell.writeShortcutLink(path.join(ordner, `GEHEIM ${art}.lnk`), 'create', { target: ziel });

  // ---- the shell
  // Whose session it is: only then what the page says counts
  const cookie = (name, value) => session.fromPartition('probe').cookies.set({ url: adresse, name, value });
  const token = Buffer.from(JSON.stringify({ sub: 'p1' })).toString('base64url');
  await cookie('sb-x-auth-token', `base64-${Buffer.from(JSON.stringify({ access_token: `kopf.${token}.unterschrift` })).toString('base64url')}`);
  await cookie('sme-firma', 'p1.firmaA');
  fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: false, begruesst: true, toene: false }));
  const log = []; const chat = []; const wege = [];
  let insel = null;
  const appFenster = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '..', '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, partition: 'probe', backgroundThrottling: false } });
  const herkunft = (e) => { try { return new URL(e.senderFrame.url).origin === adresse ? adresse : null; } catch { return null; } };
  const seite = createAppSeite({ ipcMain, fenster: () => appFenster, herkunft, adresse, insel: () => insel, mitDateien: true });
  insel = createInselHost({
    steuern: () => null, appUrl: adresse, appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() { wege.push('App vorne'); }, navigieren: (p) => wege.push(p),
    dateiZumChat: (d) => chat.push([d.name, d.daten.length]), seite: { keineAufnahme: () => true, ...seite }, log: (z) => log.push(z), appFokussiert: () => false,
  });
  appFenster.webContents.on('did-navigate', () => seite.navigiert());
  insel.starten();
  await appFenster.loadURL(adresse);
  const w = () => BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'SPACE Insel');
  await bis(() => !!w());
  await warten(1500);
  w().webContents.on('console-message', (e) => { if (e.level === 'error') { fehler++; console.log(`FEHLT Fehler der Seite: ${e.message}`); } });
  const js = (code) => w().webContents.executeJavaScript(code);
  const appJs = (code) => appFenster.webContents.executeJavaScript(code);
  w().webContents.debugger.attach('1.3');
  const ziehen = (type, files) => w().webContents.debugger.sendCommand('Input.dispatchDragEvent', { type, x: 360, y: 100, data: { items: [], files, dragOperationsMask: 1 } });
  const ablegen = async (...files) => { for (const t of ['dragEnter', 'dragOver', 'drop']) await ziehen(t, files); };
  const modus = () => js("document.getElementById('insel').dataset.modus");
  const ansicht = () => js("(document.querySelector('.ansicht.an') || {}).dataset?.name");
  const kapseln = (box = 'q-dateien') => js(`[...document.querySelectorAll('#${box} .anhang b')].map((b) => b.textContent)`);
  const satz = () => js("document.getElementById('q-satz').hidden ? '' : document.getElementById('q-satz').textContent");
  const feld = () => js("document.getElementById('q-eingabe').value");
  const text = (id) => js(`(() => { const e = document.getElementById('${id}'); return e.offsetHeight ? e.textContent : ''; })()`);
  const esc = async () => { w().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); w().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await warten(60); };
  const tippen = async (t) => { for (const z of t) w().webContents.sendInputEvent({ type: 'char', keyCode: z }); await warten(80); };
  const enter = () => { w().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); w().webContents.sendInputEvent({ type: 'char', keyCode: 'Return' }); w().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); };
  const zuege = () => appJs('zuege.length');
  const letzter = () => appJs('zuege.at(-1)');
  const naechster = async (vorher) => (await bis(async () => (await zuege()) > vorher)) ? letzter() : null;
  const melden = async (m) => { const { zug } = await letzter(); await appJs(`spaceInselApp.zugMelden(${JSON.stringify({ zug, ...m })})`); await warten(60); };
  const holen = (zug, i) => appJs(`spaceInselApp.zugDatei(${zug}, ${i}).then((d) => d && { name: d.name, kennung: d.kennung, puffer: d.daten instanceof ArrayBuffer, laenge: d.daten.byteLength, text: d.daten.byteLength < 100 ? new TextDecoder().decode(d.daten) : '' })`);
  const beenden = async () => { await melden({ art: 'faden', faden: FADEN }); await melden({ art: 'teil', text: 'Drei Monate.' }); await melden({ art: 'ende', faden: FADEN, imChat: false }); };
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- 1. drag, drop, ask, answer
  pruefen('die Insel weiss, dass die Seite Dateien nimmt', await js('spaceInsel.hallo().then((h) => h.einstellungen.dateienHier)'));
  await ziehen('dragEnter', [miete, nachtrag]);
  await ziehen('dragOver', [miete, nachtrag]);
  await bis(async () => (await ansicht()) === 'ablage');
  pruefen('vor dem Loslassen steht, für wen', /für SPACE Bot$/i.test(await text('a-titel')), await text('a-titel'));
  await ziehen('dragCancel', [miete, nachtrag]);
  await warten(100);
  pruefen('weggezogen: nichts liegt da', gleich(await kapseln(), []));
  await ablegen(miete, nachtrag);
  pruefen('losgelassen: beide liegen am Feld, in ihrer Reihenfolge', await bis(async () => gleich(await kapseln(), ['GEHEIM Miete.pdf', 'GEHEIM Nachtrag.docx'])), await kapseln());
  pruefen('gesendet ist nichts', (await zuege()) === 0);
  await tippen('Welche Frist?');
  pruefen('die Tastatur ist im Feld', (await feld()) === 'Welche Frist?', await feld());
  enter();
  let z = await naechster(0);
  pruefen('der Auftrag trägt Name, Art, Grösse, Besitzer und Schlüssel', z && gleich(z.dateien.map((d) => [d.name, d.size]), [['GEHEIM Miete.pdf', 5], ['GEHEIM Nachtrag.docx', 9]]) && z.besitzer === ICH && /^[0-9a-f-]{36}$/.test(z.versuch), z);
  const eins = await holen(z.zug, 1);
  pruefen('die Seite holt den Inhalt als ArrayBuffer, genau so lang', eins && eins.puffer && eins.laenge === 9 && eins.text === 'Nachtrag!', eins);
  pruefen('falscher Platz und falsche Nummer geben nichts', (await holen(z.zug, 2)) === null && (await holen(z.zug, -1)) === null && (await holen(z.zug, 0.5)) === null && (await holen(z.zug + 1, 0)) === null);
  pruefen('unter ihrem Satz stehen die Dateien', await bis(async () => gleich(await js("[...document.querySelectorAll('#z-dateien .anhang b')].map((b) => b.textContent)"), ['GEHEIM Miete.pdf', 'GEHEIM Nachtrag.docx'])));
  await beenden();
  pruefen('nach dem Satz im Chat gibt es sie nicht mehr', (await holen(z.zug, 0)) === null);
  pruefen('die Antwort steht an der Insel', await bis(async () => (await text('z-antwort')) === 'Drei Monate.'));

  // ---- 2. at «Nachfragen»
  await ablegen(miete);
  pruefen('neben der Antwort abgelegt: am Feld «Nachfragen»', await bis(async () => gleich(await kapseln('z-bereit-dateien'), ['GEHEIM Miete.pdf'])), await kapseln('z-bereit-dateien'));
  await js("(() => { const e = document.getElementById('z-eingabe'); e.value = 'Und hier?'; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()");
  z = await naechster(1);
  pruefen('die Nachfrage nimmt sie mit', z && z.text === 'Und hier?' && z.dateien.length === 1, z);

  // ---- 3. dropped while it works; the two Esc
  await ablegen(nachtrag);
  pruefen('während er arbeitet: «Liegt für die nächste Frage bereit»', await bis(async () => (await text('z-bereit-satz')) === 'Liegt für die nächste Frage bereit'), await text('z-bereit-satz'));
  await melden({ art: 'faden', faden: FADEN });
  pruefen('der laufende Zug bekommt sie nicht', (await holen(z.zug, 1)) === null);
  await js("document.getElementById('z-stopp').click()");
  pruefen('Stopp geht an die Seite', await bis(async () => (await appJs('stopps')).includes(z.zug)));
  pruefen('danach liegt die neue am Feld', await bis(async () => (await modus()) === 'offen' && (await ansicht()) === 'fragen' && gleich(await kapseln(), ['GEHEIM Nachtrag.docx'])), [await modus(), await ansicht(), await kapseln()]);
  pruefen('die Insel nimmt ihr dabei die Tastatur nicht', (await js('document.activeElement === document.body')) === true);
  await warten(450);
  await esc();
  pruefen('Esc ohne Zug nimmt sie weg', await bis(async () => gleich(await kapseln(), []) && (await modus()) !== 'offen'));
  pruefen('auch im Hauptprozess', (await js('spaceInsel.hallo().then((h) => h.dateien.dateien.length)')) === 0);

  // ---- 4. what does not go
  await ablegen(path.join(ordner, 'Akten'), leer, miete);
  pruefen('Ordner und leere Datei: ein Satz nennt sie, die andere liegt da', await bis(async () => /Akten.*Ordner/.test(await satz()) && /leer/.test(await satz()) && gleich(await kapseln(), ['GEHEIM Miete.pdf'])), [await satz(), await kapseln()]);
  await js("document.querySelector('#q-dateien .anhang button').click()");
  await ablegen(genau, gross, nachtrag);
  pruefen('10 MB gehen, ein Byte mehr nicht', await bis(async () => gleich(await kapseln(), ['GEHEIM genau.bin', 'GEHEIM Nachtrag.docx']) && /gross\.bin/.test(await satz())), [await kapseln(), await satz()]);
  await js("document.getElementById('q-mail').click()");
  pruefen('über 3 MB sagt «Mail» es sofort und führt zurück', await bis(async () => (await text('h-titel')) === 'Zu gross für die Mail von hier.'), await text('h-titel'));
  await js("document.querySelector('#h-knoepfe button').click()");
  pruefen('die Dateien liegen noch da', await bis(async () => (await ansicht()) === 'fragen' && (await kapseln()).length === 2));
  await esc();
  await ablegen(...Object.keys(links).map((art) => path.join(ordner, `GEHEIM ${art}.lnk`)));
  pruefen('eine Verknüpfung kommt als sie selbst, nie als ihr Ziel', await bis(async () => gleich(await kapseln(), Object.keys(links).map((a) => `GEHEIM ${a}.lnk`))), [await kapseln(), await satz()]);
  await esc();

  // ---- 5. Enter while a file is still being read
  await js("(() => { const echt = File.prototype.arrayBuffer; window.echt = echt; File.prototype.arrayBuffer = async function () { await new Promise((r) => { window.weiter = r; }); return echt.call(this); }; })()");
  await ablegen(miete);
  pruefen('solange gelesen wird, steht «liest» in der Kapsel', await bis(async () => (await js("(document.querySelector('#q-dateien .anhang i') || {}).textContent")) === 'liest'));
  let vorher = await zuege();
  await tippen('Frist?');
  enter();
  await warten(200);
  pruefen('Enter wartet', (await zuege()) === vorher && (await feld()) === 'Frist?');
  await js('weiter()');
  z = await naechster(vorher);
  pruefen('und geht ab, sobald sie da ist', z && z.text === 'Frist?' && z.dateien.length === 1, z);

  // ---- 6. it fails, and the next try
  await melden({ art: 'ende', faden: null, imChat: false, fehler: 'Keine Verbindung.' });
  pruefen('gescheitert: Satz und Datei sind zurück, mit dem Grund', await bis(async () => (await feld()) === 'Frist?' && (await kapseln()).length === 1 && (await satz()) === 'Keine Verbindung.' && (await modus()) === 'offen'), [await feld(), await kapseln(), await satz(), await modus()]);
  pruefen('ohne ihr die Tastatur zu nehmen', (await js('document.activeElement === document.body')) === true);
  await js("document.getElementById('q-form').requestSubmit()");
  const zwei = await naechster(vorher + 1);
  pruefen('nochmals: derselbe Schlüssel, ein neuer Zug', zwei && zwei.versuch === z.versuch && zwei.zug > z.zug, zwei);
  const kennung = (await holen(zwei.zug, 0)).kennung;

  // ---- 7. locked in the middle of it
  powerMonitor.emit('lock-screen');
  pruefen('gesperrt mitten im Zug: weder Datei noch Satz', await bis(async () => (await kapseln()).length === 0 && (await feld()) === '' && (await modus()) !== 'zug'), [await kapseln(), await feld(), await modus()]);
  pruefen('der Zug ist gestoppt, die Seite räumt auf', (await appJs('stopps')).includes(zwei.zug) && (await appJs('weg')).includes(kennung) && (await holen(zwei.zug, 0)) === null);
  await js('File.prototype.arrayBuffer = echt; 0');

  // ---- 8. another firm says the page
  await ablegen(miete);
  await bis(async () => (await kapseln()).length === 1);
  await tippen('Lohn von A?');
  await appJs("spaceInselApp.besitzerMelden('p1|firmaB')");
  pruefen('andere Firma: beides ist weg, und es steht da', await bis(async () => (await kapseln()).length === 0 && (await feld()) === '' && /nicht mehr bereit/.test(await satz())), [await kapseln(), await feld(), await satz()]);

  // ---- 8b. back to the first one, and one false 401
  await appJs(`spaceInselApp.besitzerMelden('${ICH}')`);
  const hier = () => js('spaceInsel.hallo().then((h) => h.einstellungen.dateienHier)');
  pruefen('die Seite ist wieder in der ersten Firma: Dateien gehen', await bis(hier));
  kennt = false;
  insel.neuLaden();
  pruefen('ein 401: keine Dateien mehr', await bis(async () => !(await hier()), 25_000));
  kennt = true;
  insel.neuLaden();
  pruefen('der Server kennt sie wieder: Dateien gehen, ohne dass die Seite etwas sagt', await bis(hier, 25_000));

  // ---- 9. the page takes no turns any more, and does not come back within its eight seconds
  await appJs(`spaceInselApp.besitzerMelden('${ICH}')`);
  await ablegen(miete, nachtrag);
  pruefen('beide liegen da', await bis(async () => (await kapseln()).length === 2), [await kapseln(), await satz()]);
  await appJs('ab(); ab = null; 0');
  vorher = await zuege();
  await tippen('Was steht da?');
  enter();
  pruefen('die Seite nimmt nichts mehr: die heutige Ansicht mit einer Datei, kein Satz geht hinaus', await bis(async () => (await ansicht()) === 'datei' && /Miete\.pdf ist bereit/.test(await text('d-titel')), 11_000) && (await zuege()) === vorher && !wege.some((p) => /sagen/.test(p)), [await ansicht(), await text('d-titel'), wege]);
  pruefen('ein Satz sagt, warum', /eine Datei aufs Mal/.test(await text('d-text')), await text('d-text'));
  await js("document.getElementById('d-chat').click()");
  pruefen('sie liegt im Chat', await bis(() => gleich(chat, [['GEHEIM Miete.pdf', 5]])), chat);
  pruefen('die zweite und ihr Satz stehen noch am Feld', await bis(async () => (await ansicht()) === 'fragen' && gleich(await kapseln(), ['GEHEIM Nachtrag.docx']) && (await feld()) === 'Was steht da?'), [await ansicht(), await kapseln(), await feld()]);

  // ---- 10. the page loads anew
  await appFenster.loadURL(`${adresse}/?`);
  pruefen('die Seite lädt neu: nichts bleibt', await bis(async () => (await kapseln()).length === 0 && (await feld()) === ''), [await kapseln(), await feld(), await js('spaceInsel.hallo().then((h) => h.dateien)')]);

  // ---- 11. one file for the chat, whose page has still to load
  seite.bereitlegen({ name: 'GEHEIM Miete.pdf', type: '', daten: Buffer.from('Miete') });
  await appFenster.loadURL(`${adresse}/chat`);
  await bis(async () => (await appJs('kam')) !== 'offen', 9000);
  const kam = await appJs('kam');
  pruefen('der Chat fragt vor der Meldung und bekommt die Datei erst danach', !!kam && kam.name === 'GEHEIM Miete.pdf' && kam.laenge === 5 && kam.nach >= 450, kam);

  const alles = log.join('\n');
  pruefen('im Protokoll stehen Zahlen', /dateien: 2 gehen mit/.test(alles) && /dateien: 1 abgegeben/.test(alles));
  pruefen('nie ein Name, ein Satz oder ein Besitzer', !/GEHEIM|Frist|Lohn|firma/i.test(alles), alles.match(/.*(GEHEIM|Frist|Lohn|firma).*/i));
  insel.shutdown();
  appFenster.destroy();
  const platte = [];
  const suchen = (o) => { for (const n of fs.readdirSync(o, { withFileTypes: true })) { const p = path.join(o, n.name); if (p === ordner) continue; if (n.isDirectory()) suchen(p); else { let b = null; try { b = fs.readFileSync(p); } catch { continue; } if (b.includes('GEHEIM') || b.includes(Buffer.from('GEHEIM', 'utf16le')) || b.includes('Nachtrag!')) platte.push(path.relative(daten, p)); } } };
  suchen(daten);
  pruefen('nichts davon liegt auf der Platte', platte.length === 0, platte);
  console.log(fehler ? `${fehler} Fehler` : 'Datei-Lauf in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
