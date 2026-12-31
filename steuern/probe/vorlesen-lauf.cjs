// Reading answers aloud at the island (insel/vorlesen.js): the real island and its real player against a played server that
// sends a tone, a little faster than it sounds, like the real one. Nobody hears anything (nebenan.cjs starts Electron mute).
//   node steuern/probe/nebenan.cjs --sekunden 90 steuern/probe/vorlesen-lauf.cjs [<folder for pictures>]
require('./nebenan.cjs').nurNebenan();
const { app, ipcMain, BrowserWindow, powerMonitor, screen, session } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const bilder = process.argv[process.argv.findIndex((a) => a.endsWith('vorlesen-lauf.cjs')) + 1];
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-vorlesen-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(10); } return false; };
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };

const RATE = 24000;
const ERSTE_MS = 200;   // the server's first bytes
const ANTWORT = 'Guten Morgen Frau Tester, du hast heute drei Termine bei GEHEIMWORT. Der erste ist um neun Uhr, der letzte um vier. Am Nachmittag bleibt genug Zeit für die Offerte.';

app.whenReady().then(async () => {
  if (bilder) fs.mkdirSync(bilder, { recursive: true });
  screen.getCursorScreenPoint = () => ({ x: 5, y: 700 }); // never her real pointer
  let status = { tts: true };
  let laufend = { laufend: [] }; // GET /api/runs/laufend; null = the server cannot answer
  let runden = 0;
  let sagt = null; // the server refuses with this sentence
  const anfragen = []; let offen = 0;
  const dienst = http.createServer((q, r) => {
    let k = '';
    q.on('data', (d) => { k += d; });
    q.on('end', async () => {
      if (q.url === '/api/voice/tts') {
        if (q.method === 'HEAD') { anfragen.push('HEAD'); r.writeHead(204).end(); return; }
        const { text, voice, format } = JSON.parse(k);
        anfragen.push({ text, voice, format, zeit: Date.now() });
        if (sagt) { r.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: sagt })); return; }
        offen++;
        let zu = false;
        r.on('close', () => { if (!zu) offen--; zu = true; });
        await warten(ERSTE_MS);
        r.writeHead(200, { 'content-type': `audio/pcm;rate=${RATE}` });
        const proben = Math.round(RATE * text.length * 0.02); // short sentences, the run shall end
        const b = Buffer.alloc(proben * 2);
        for (let i = 0; i < proben; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i * 0.06)), i * 2);
        for (let i = 0; i < b.length && !zu; i += 9601) { r.write(b.subarray(i, i + 9601)); await warten(100); } // an odd number, twice as fast as it sounds
        r.end();
        return;
      }
      if (q.url === '/api/runs/laufend') { r.on('finish', () => runden++); r.writeHead(laufend ? 200 : 500, { 'content-type': 'application/json' }).end(JSON.stringify(laufend || { error: 'x' })); return; }
      const d = { '/api/profile': { id: 'u', first_name: 'Test' }, '/api/voice/status': status, '/api/team?gesicht=48': null }[q.url]
        || (q.url.startsWith('/api/team') ? { bots: [{ id: 'chef', name: 'SPACE Bot', isDefault: true }, { id: 'h', name: 'HR', templateId: 'hr' }] } : null);
      r.writeHead(d ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(d || {}));
    });
  });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  const appUrl = `http://127.0.0.1:${dienst.address().port}`;
  const datei = path.join(daten, 'insel.json');
  fs.writeFileSync(datei, JSON.stringify({ an: true, diktat: true, pet: false, begruesst: true, toene: false, lokalDiktat: false, zeigenGesehen: true }));
  const log = []; const zuege = []; const stopps = [];
  const { createInselHost } = require('../../insel/insel');
  const insel = createInselHost({ appUrl, appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() {}, navigieren() {}, dateiZumChat() {}, seite: { keineAufnahme: () => aufnahme.keine, da: () => true, zug: (a) => zuege.push(a), stopp: (n) => stopps.push(n) }, log: (z) => log.push(z), appFokussiert: () => false });
  // The app's page, played by a hidden window with the real preload: only it says whether the app records (as in main.js)
  const seite = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, '../../preload.js'), sandbox: true } });
  const { createAufnahme } = require('../../insel/aufnahme');
  const aufnahme = createAufnahme({ haupt: () => seite.webContents.id, beginnt: () => insel.appNimmtAuf() });
  ipcMain.on('insel:aufnahme', (event, offen) => aufnahme.melden(event.sender, offen));
  await seite.loadURL(`${appUrl}/api/profile`);
  const meldet = async (offen) => { await seite.webContents.executeJavaScript(`spaceInselApp.aufnahme(${offen})`); return bis(() => aufnahme.keine === (offen === false), 1000); };
  insel.starten();
  const fenster = () => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'SPACE Insel');
  await bis(() => fenster() && !fenster().webContents.isLoading());
  await warten(900);
  const js = (code) => fenster().webContents.executeJavaScript(code);
  const foto = async (name) => { if (bilder) { await warten(350); fs.writeFileSync(path.join(bilder, `${name}.png`), (await fenster().webContents.capturePage()).toPNG()); } };
  // What really goes to the speaker: start and length of every piece, and every stop
  await js(`(() => { window.ton = { teile: [], stopp: [] }; const P = AudioBufferSourceNode.prototype; const s = P.start; const e = P.stop;
    P.start = function (t) { this.bis = t + this.buffer.duration; ton.c = this.context; ton.teile.push({ ab: t, dauer: this.buffer.duration, um: Date.now() }); return s.call(this, t); };
    P.stop = function (t) { if (Math.abs(t - this.bis) > 1e-6) ton.stopp.push({ in: t - this.context.currentTime, um: Date.now() }); return e.call(this, t); }; })()`);
  const spielt = async () => (await js('ton.teile.filter((t) => t.dauer > 0.001).length')) > 0;
  const leer = () => js('ton.teile = []; ton.stopp = []; 0');
  const sichtbar = (id) => js(`(() => { const e = document.getElementById('${id}'); return !!e.offsetParent; })()`);
  const modus = () => js("document.getElementById('insel').dataset.modus");
  const klick = (id) => js(`document.getElementById('${id}').click()`);
  const esc = () => { uIOhook.emit('keydown', { keycode: UiohookKey.Escape }); return Date.now(); };
  const still = (seit) => bis(async () => (await js('ton.stopp.length')) > 0, 500).then(async (ja) => { if (!ja) return null; const s = await js('ton.stopp[0]'); return Math.round(s.um - seit + s.in * 1000); });
  const fragen = async (bot = null) => { const n = zuege.length; await js(`window.spaceInsel.fragen('Was steht heute an?', ${JSON.stringify(bot)})`); await bis(() => zuege.length > n); return zuege.at(-1).zug; };
  const teil = (zug, md) => insel.zugVonSeite({ zug, art: 'teil', md });
  const ende = (zug) => insel.zugVonSeite({ zug, art: 'ende', faden: null });
  /** A finished answer that is being read */
  const liest = async () => { await leer(); const z = await fragen(); teil(z, ANTWORT); ende(z); await bis(spielt); return z; };
  const zu = async () => { for (let i = 0; i < 3 && (await modus()) === 'zug'; i++) { esc(); await warten(150); } await warten(100); };

  console.log('--- Schalter aus: nur der Knopf');
  let z = await fragen();
  teil(z, ANTWORT); ende(z);
  await warten(400);
  pruefen('ab Werk liest niemand von selbst, auch keine Verbindung zur Stimme', !anfragen.length);
  pruefen('an der fertigen Antwort steht «Vorlesen»', await sichtbar('z-lesen') && !(await sichtbar('z-stopp')));
  await foto('vorlesen-knopf');
  await leer();
  let seit = Date.now();
  await klick('z-lesen');
  pruefen('der Knopf wird zu «Stopp»', await bis(async () => await sichtbar('z-stopp') && !(await sichtbar('z-lesen')), 500));
  pruefen('es klingt', await bis(spielt));
  const erster = await js('({ um: ton.teile[0].um, vor: ton.teile[0].ab - ton.c.currentTime })');
  console.log(`     erster Ton ${erster.um - seit} ms nach dem Klick, davon ${ERSTE_MS} ms Server`);
  pruefen('schnell: höchstens 150 ms mehr, als der Server braucht', erster.um - seit < ERSTE_MS + 150);
  await foto('vorlesen-stopp');
  pruefen('bis zum Ende, dann steht wieder «Vorlesen» da', await bis(() => sichtbar('z-lesen'), 9000));
  const teile = (await js('ton.teile')).filter((t) => t.dauer > 0.001);
  const luecken = teile.slice(1).map((t, i) => t.ab - teile[i].ab - teile[i].dauer);
  console.log(`     ${teile.length} Stücke, grösste Lücke ${Math.round(Math.max(...luecken) * 1000)} ms`);
  pruefen('flüssig: keine Lücke zwischen den Sätzen', Math.max(...luecken) < 0.005);
  pruefen('jeder Satz einmal, als PCM, mit der Stimme des Chefs', anfragen.map((a) => a.text).join(' ') === ANTWORT && anfragen.every((a) => a.format === 'pcm' && a.voice === 'TkdZIL3wb66JqM3JPjal'));

  console.log('--- sofort still, die Antwort bleibt');
  for (const [name, tun] of [['Stopp', async () => { const t = Date.now(); await klick('z-stopp'); return t; }], ['Esc', async () => esc()]]) {
    await leer(); await klick('z-lesen'); await bis(spielt); await warten(150);
    const ms = await still(await tun());
    console.log(`     ${name}: still nach ${ms} ms`);
    pruefen(`${name} macht still, höchstens 100 ms`, ms !== null && ms <= 100);
    pruefen(`${name}: die Antwort steht noch da, die Anfrage ist abgebrochen`, await bis(async () => (await sichtbar('z-lesen')) && offen === 0, 1000));
    await leer(); await warten(500);
    pruefen(`${name}: danach kommt nichts mehr`, !(await spielt()));
  }
  esc();
  pruefen('das nächste Esc schliesst sie', await bis(async () => (await modus()) !== 'zug', 1500));

  console.log('--- Schalter an: von selbst, schon während er schreibt');
  await js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
  await bis(async () => (await modus()) === 'offen', 2000);
  await js("(() => { document.querySelector('[data-tab=\"einstellungen\"]').click(); document.querySelector('.e-gruppen [aria-label=\"Insel\"]').click(); })()");
  pruefen('auch ohne «Computer steuern» (die dritte Gruppe fehlt) ist der Schalter da', (await js("document.querySelectorAll('.e-gruppen button').length")) === 2);
  const zeile = () => js("(() => { const s = document.querySelector('.einstellungen [aria-label=\"Vorlesen\"]'); const z = s && s.closest('.e-zeile'); return z && { text: z.textContent.trim(), an: s.getAttribute('aria-checked') }; })()");
  const vorher = await zeile();
  pruefen('im Blatt steht «Vorlesen», aus, ohne Erklärung', vorher && vorher.text === 'Vorlesen' && vorher.an === 'false');
  await foto('vorlesen-schalter');
  await js("document.querySelector('.einstellungen [aria-label=\"Vorlesen\"]').click()");
  pruefen('eingeschaltet und gespeichert', await bis(() => JSON.parse(fs.readFileSync(datei, 'utf8')).vorlesen === true, 1500));

  console.log('--- nimmt die App auf, oder sagt sie nichts dazu: nicht von selbst, von Hand schon');
  const stumm = async (wann) => {
    await leer(); anfragen.length = 0;
    z = await fragen('h'); teil(z, ANTWORT.slice(0, 80)); await warten(120); teil(z, ANTWORT); ende(z); await warten(500);
    pruefen(`${wann}: nichts von selbst, auch keine Anfrage`, !(await spielt()) && !anfragen.length);
    await klick('z-lesen');
    pruefen(`${wann}: der Knopf liest trotzdem`, await bis(spielt, 1500));
    esc(); await zu();
  };
  await stumm('ältere App-Seite ohne Meldung');
  await meldet(true);
  await stumm('die App nimmt auf');
  await meldet(false);
  await leer(); z = await fragen('h'); teil(z, ANTWORT); await bis(spielt); await warten(100);
  const los = Date.now();
  await meldet(true);
  const ruhigNach = await still(los);
  pruefen(`beginnt die App aufzunehmen: still nach ${ruhigNach} ms`, ruhigNach !== null && ruhigNach <= 100);
  await meldet(false); await leer(); await warten(300); ende(z); await warten(400);
  pruefen('nach der Aufnahme setzt dieselbe Antwort nicht wieder ein', !(await spielt()));
  await zu();

  console.log('--- Steno im Online-Meeting, nur aus der Liste der Hülle: die Seite sagt die ganze Zeit Nein');
  const runde = async (wert) => { laufend = wert; const n = runden; await js('window.spaceInsel.neuLaden()'); const ja = await bis(() => runden > n, 3000); await warten(60); return ja; };
  const STENO = { laufend: [{ id: 'steno:1', titel: 'Nimmt auf: Teams', bot: 'Steno', start: new Date().toISOString(), art: 'meeting', meetingId: 'm1', pausiert: false }] };
  await leer(); z = await fragen('h'); teil(z, ANTWORT); await bis(spielt); await warten(100);
  pruefen('kein Meeting: es liest von selbst', await spielt());
  pruefen('die nächste Runde meldet das Meeting', await runde(STENO));
  pruefen('beginnt es: still', await bis(async () => (await js('ton.stopp.length')) > 0, 500));
  ende(z); await zu();
  await stumm('Steno im Meeting');
  await runde(null);
  await stumm('die Liste ist nicht zu lesen');
  await runde({ laufend: [] }); await runde({ laufend: [], stenoUnbekannt: true });
  await stumm('der Server konnte die Steno-Sitzungen nicht lesen');
  await runde({ laufend: [] });
  await leer(); z = await fragen('h'); teil(z, ANTWORT);
  pruefen('wieder eine Antwort, kein Meeting: es liest wieder von selbst', await bis(spielt, 2000));
  ende(z); esc(); await zu();

  await seite.loadURL(`${appUrl}/api/profile?neu`);
  pruefen('lädt die Seite neu, gilt es als unbekannt', aufnahme.keine === false);
  await meldet(false);

  await leer(); anfragen.length = 0;
  z = await fragen('h');
  pruefen('die Verbindung zur Stimme steht schon', await bis(() => anfragen.includes('HEAD'), 1000));
  seit = Date.now();
  teil(z, 'Guten Morgen Frau Tester, du');
  pruefen('sie spricht, während er noch schreibt', await bis(spielt, 2000));
  console.log(`     erster Ton ${await js('ton.teile[0].um') - seit} ms nach den ersten Worten`);
  pruefen('mit der Stimme von HR', anfragen.at(-1).voice === '4yZGYlR0JpmqiCxBgPi5');
  for (let i = 40; i < ANTWORT.length; i += 25) { teil(z, ANTWORT.slice(0, i)); await warten(60); }
  teil(z, ANTWORT); ende(z);
  pruefen('sie klappt beim Lesen nicht zu und hört am Ende auf', await bis(() => sichtbar('z-lesen'), 9000));
  pruefen('jedes Wort einmal', anfragen.filter((a) => a.text).map((a) => a.text).join(' ') === ANTWORT);
  await zu();

  // Only where the sound card is recorded (.github/beenden-probe/ton.ps1): by itself and by the button, each several times
  const mal = Number(process.env.TON_MAL) || 0; let ganz = 0;
  for (let k = 0; k < mal; k++) {
    await leer(); const y = await fragen();
    for (let i = 40; i < ANTWORT.length; i += 25) { teil(y, ANTWORT.slice(0, i)); await warten(60); }
    teil(y, ANTWORT); ende(y);
    if (await bis(spielt, 2000) && await bis(() => sichtbar('z-lesen'), 9000)) ganz++;
    await warten(300); await leer(); await klick('z-lesen');
    if (await bis(spielt, 2000) && await bis(() => sichtbar('z-lesen'), 9000)) ganz++;
    await zu();
  }
  if (mal) pruefen(`${mal}-mal von selbst und ${mal}-mal mit dem Knopf bis zum Ende`, ganz === 2 * mal);

  console.log('--- was sie sonst tut, macht auch still');
  for (const [name, tun] of [
    ['Diktat-Taste', async () => { const t = Date.now(); uIOhook.emit('keydown', { keycode: UiohookKey.CtrlRight }); setTimeout(() => uIOhook.emit('keyup', { keycode: UiohookKey.CtrlRight }), 60); return t; }],
    ['Nachfrage', async () => { const t = Date.now(); await js("window.spaceInsel.zug('eingabe', { text: 'Und morgen?' })"); return t; }],
    ['Bildschirmsperre', async () => { powerMonitor.emit('lock-screen'); return Date.now(); }],
    ['Schalter aus', async () => { const t = Date.now(); await js("window.spaceInsel.einstellung('vorlesen', false)"); return t; }],
  ]) {
    if (name === 'Nachfrage') await warten(1500); // the take of the tap before is over: nothing is read into a dictation
    await liest(); pruefen(`${name}: es liest`, await spielt()); await warten(100);
    const ms = await still(await tun());
    pruefen(`${name}: still nach ${ms} ms`, ms !== null && ms <= 100);
    await zu();
  }
  insel.einstellungSetzen('vorlesen', true); // not a switch of the app: nothing happens
  pruefen('die App kann es nicht einschalten', JSON.parse(fs.readFileSync(datei, 'utf8')).vorlesen === false);

  console.log('--- läuft der Zug noch, stoppt Esc beides');
  await js("window.spaceInsel.einstellung('vorlesen', true)");
  await leer(); z = await fragen(); teil(z, ANTWORT); await bis(spielt); await warten(100);
  const ms = await still(esc());
  pruefen(`still nach ${ms} ms, der Zug ist gestoppt`, ms !== null && ms <= 100 && await bis(() => stopps.includes(z), 500));
  await zu();

  console.log('--- abgemeldet, und wenn es nicht geht');
  const keks = session.fromPartition('probe').cookies;
  await keks.set({ url: appUrl, name: 'sb-probe-auth-token', value: 'x' });
  await liest(); await warten(100);
  const t = Date.now();
  await keks.remove(appUrl, 'sb-probe-auth-token');
  pruefen('Abmelden macht still', (await still(t)) !== null);
  await zu();
  sagt = 'Kein Vorlesen mit deiner KI-Option.';
  z = await fragen(); teil(z, ANTWORT); ende(z);
  pruefen('lehnt der Server ab, steht sein Satz da, die Antwort bleibt', await bis(async () => (await js("document.getElementById('z-dazu').textContent")) === sagt && await sichtbar('z-antwort'), 2000));
  await foto('vorlesen-geht-nicht');
  await zu();
  sagt = null;
  status = { tts: false, ttsGrund: 'Mit «KI im Haus» gibt es kein Vorlesen.' };
  insel.neuLaden();
  await warten(800);
  anfragen.length = 0;
  z = await fragen(); teil(z, ANTWORT); ende(z); await warten(500);
  pruefen('ohne Stimme für diese KI-Option: kein Knopf, keine Anfrage', !(await sichtbar('z-lesen')) && !anfragen.length);
  await zu();
  pruefen('kein Wort der Antwort im Protokoll', !/GEHEIMWORT|Termine|Morgen/.test(log.join('\n')));
  pruefen('nichts davon auf der Platte', !fs.readdirSync(daten, { recursive: true }).some((n) => { try { return fs.readFileSync(path.join(daten, String(n))).includes('GEHEIMWORT'); } catch { return false; } }));
  seite.destroy();
  insel.shutdown();
  pruefen('kein Fenster bleibt', await bis(() => !BrowserWindow.getAllWindows().length));
  dienst.closeAllConnections(); dienst.close();
  console.log(fehler ? `${fehler} Fehler` : 'Vorlesen in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
