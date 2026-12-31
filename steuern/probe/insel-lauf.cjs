// The real island and the real steering host together, real windows, a helper made of paper (it touches nothing):
// the island comes for a turn, also when it is switched off, shows the question, takes the answer, and goes again.
// node steuern/probe/nebenan.cjs steuern/probe/insel-lauf.cjs
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-insel-lauf-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
const bis = async (f, ms = 5000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };

const f = { id: '7:1:1', programm: 'testfenster', x: 0, y: 0, breite: 400, hoehe: 300 };
const rufe = [];
const helfer = {
  async ruf(b) {
    rufe.push(b);
    if (b === 'vorne') return f;
    if (b === 'baum') return { fenster: f, elemente: [{ id: 'a', rolle: 'knopf', name: 'Senden', x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true }] };
    if (b === 'bild') return { daten: 'X', mime: 'image/png', breite: 400, hoehe: 300, x: 0, y: 0, faktor: 1 };
    return true;
  },
  beenden() {},
};

app.whenReady().then(async () => {
  const { createInselHost } = require('../../insel/insel');
  const { createSteuernHost } = require('../steuern');
  // The server allows it (insel/frei.js) and answers nothing else; who it does not allow: sperre-lauf.cjs
  const dienst = http.createServer((q, r) => { const da = q.url === '/api/voice/status'; r.writeHead(da ? 200 : 404, { 'content-type': 'application/json' }).end(da ? '{"inselSteuernFrei":true}' : '{}'); });
  await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
  for (const an of [false, true]) {
    const ordner = path.join(daten, String(an));
    fs.mkdirSync(ordner);
    fs.writeFileSync(path.join(ordner, 'insel.json'), JSON.stringify({ an, diktat: false, pet: true, begruesst: true, toene: false }));
    let steuern = null;
    const log = []; const wege = []; const zuege = []; const app = [];
    const insel = createInselHost({ beiEinstellungen: (e) => { if (steuern) steuern.schalterGeaendert(); app.push(e); }, /* as main.js */ steuern: () => steuern, appUrl: `http://127.0.0.1:${dienst.address().port}`, appPartition: 'probe', userDataDir: ordner, isDev: true, zeigen() { wege.push('App vorne'); }, navigieren: (p) => wege.push(p), dateiZumChat() {}, seite: { da: () => true, zug: (a) => zuege.push(a), stopp() {} }, log: (z) => log.push(z), appFokussiert: () => false });
    steuern = createSteuernHost({ frei: () => insel.steuernFrei, zeigenFrei: () => insel.zeigenFrei, an: () => insel.steuern, einschalten: () => insel.steuernSchalten(true), anzeige: insel.anzeige, helfer, log: (z) => log.push(z) });
    insel.starten();
    await warten(an ? 2500 : 100);
    pruefen('der Server erlaubt es', await bis(() => insel.steuernFrei));
    const fenster = () => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'SPACE Insel');
    const js = (code) => { const w = fenster(); return w ? w.webContents.executeJavaScript(code) : Promise.resolve(null); };
    const satz = () => js("document.getElementById('z-satz').textContent");
    console.log(`--- Insel ${an ? 'an' : 'aus'}`);
    pruefen(an ? 'Fenster da' : 'kein Fenster ohne Zug', !!fenster() === an);
    const fragt = () => js("!document.getElementById('z-ja').closest('[hidden]') && document.getElementById('z-frage').textContent");
    const einschalten = async (knopf) => {
      pruefen('die Insel fragt, bevor es an ist', await bis(async () => /Computer steuern\?$/.test(await fragt())) && !insel.steuern && insel.einstellungenFuerApp().steuernFragt === true);
      await warten(450);
      // Says what lies there: it was red once and then green in 46 runs, the reason is not known (31.12.2026)
      const darueber = await js(`(() => { const k = document.getElementById('${knopf}'), r = k.getBoundingClientRect(); const e = [0.1, 0.5, 0.9].map((t) => document.elementFromPoint(r.x + r.width * t, r.y + r.height / 2)).find((x) => !k.contains(x)); return e === undefined ? '' : (e ? e.id || e.className || e.tagName : 'ausserhalb') + ', Knopf bei ' + Math.round(r.y) + ', Fenster ' + innerHeight; })()`);
      pruefen(`nichts liegt über dem Knopf${darueber ? `: ${darueber}` : ''}`, darueber === '');
      await js(`document.getElementById('${knopf}').click()`);
      await warten(50);
    };
    // The minute after a no is not waited for here: what the shell does at its end is caught and run by hand
    const uhr = global.setTimeout;
    let minuteUm = null;
    global.setTimeout = (f, ms, ...a) => { if (ms > 59_000 && ms < 61_000) minuteUm = f; return uhr(f, ms, ...a); };
    pruefen('vor der ersten Frage wartet nichts', insel.einstellungenFuerApp().steuernWartet === false);
    insel.einstellungSetzen('steuern', true); // as the app's settings do
    await einschalten('z-nein');
    pruefen('Nein lässt es aus, die App erfährt es', !insel.steuern && app.at(-1).steuern === false && app.at(-1).steuernFragt === false);
    pruefen('sie erfährt auch, dass die Frage jetzt nur an der Insel zu holen ist', app.at(-1).steuernWartet === true && insel.einstellungSetzen('steuern', true).steuernWartet === true);
    if (an) {
      await bis(async () => (await js("document.getElementById('insel').dataset.modus")) !== 'zug');
      await js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
      await bis(async () => (await js("document.getElementById('insel').dataset.modus")) === 'offen', 2000);
      await js("document.querySelector('[data-tab=\"einstellungen\"]').click(); [...document.querySelectorAll('.e-gruppen button')].at(-1).click(); document.querySelector('[aria-label=\"Computer steuern\"]').click()");
    } else {
      insel.einstellungSetzen('steuern', true);
      await warten(300);
      pruefen('gleich nach dem Nein bringt die App die Frage nicht wieder', insel.einstellungenFuerApp().steuernFragt === false);
      const jetzt = Date.now;
      Date.now = () => jetzt() + 61_000; // a minute later, for good
      minuteUm();
      pruefen('nach der Minute erfährt sie von selbst, dass der Schalter wieder fragt', app.at(-1).steuernWartet === false);
      insel.einstellungSetzen('steuern', true);
    }
    await einschalten('z-ja');
    pruefen(`Ja ${an ? 'aus dem Blatt «Anpassen»' : 'aus der App'} schaltet ein`, insel.steuern && app.at(-1).steuern === true && app.at(-1).steuernWartet === false && await bis(async () => (await satz()) === 'Eingeschaltet', 1500));
    if (an) pruefen('danach steht das Blatt wieder da, mit dem Schalter an', await bis(async () => (await js("document.getElementById('insel').dataset.modus")) === 'offen' && (await js("document.querySelector('[aria-label=\"Computer steuern\"]').getAttribute('aria-checked')")) === 'true', 4000));
    pruefen('für die Cloud gilt dieses Ja nicht', insel.steuernInCloud === false);
    global.setTimeout = uhr;
    insel.einstellungSetzen('steuern', false);
    insel.einstellungSetzen('steuern', true);
    pruefen('danach schaltet die App frei', insel.steuern);
    const start = Date.now();
    const r = await steuern.aufruf('z', {});
    pruefen(`der erste Aufruf läuft (${Date.now() - start} ms)`, r.ok === true);
    if (!r.ok) console.log(r.text, log.join(' | '));
    pruefen('die Seite zeigt den Zug', (await js("document.getElementById('insel').dataset.modus")) === 'zug');
    const lauf = steuern.aufruf('z', { schritte: [{ art: 'klicken', nummer: 1 }] });
    pruefen('die Rückfrage steht da', await bis(async () => (await js("!document.getElementById('z-ja').closest('[hidden]') && document.getElementById('z-ja').textContent")) === 'Senden'));
    await warten(450);
    await js("document.getElementById('z-ja').click()");
    pruefen('das Ja von der Insel gilt', (await lauf).ok === true && rufe.includes('druecken'));
    steuern.zugEnde('z');
    pruefen('danach «Fertig»', await bis(async () => (await satz()) === 'Fertig', 1500));
    pruefen(an ? 'und die Insel wie vorher' : 'und das Fenster ist weg', await bis(async () => (an ? (await js("document.getElementById('insel').dataset.modus")) !== 'zug' : !fenster()), 4000));
    const r2 = await steuern.aufruf('z2', {});
    pruefen('ein zweiter Zug läuft', r2.ok === true);
    await js("document.getElementById('z-stopp').click()");
    pruefen('Stopp auf der Insel hält ihn an', await bis(() => log.includes('steuern: gestoppt'), 1000) && /gestoppt/.test((await steuern.aufruf('z2', {})).text));
    pruefen('nichts Gelesenes im Protokoll', !/Senden/.test(log.join(' ')));
    if (an) {
      // The provider turns the turn down, in the words the app's page passes on today: never silence (30.12.2026)
      const ABSAGEN = [
        ['Dein Claude-Abo hat das Nutzungslimit erreicht. Es setzt sich am Do, 20:00 zurück. Schalte unter Einstellungen → Verbindungen dein KI-Abo aus, um jetzt weiterzuarbeiten.', 'Dein Claude-Abo hat sein Nutzungslimit erreicht. Es geht wieder am Donnerstag um 20:00, oder wähl eine andere KI.', true],
        ['Claude ist auf deinem Computer nicht angemeldet. Öffne ein Terminal, starte «claude» und melde dich mit deinem Abo an.', 'Dein Claude-Abo ist auf dem Computer nicht angemeldet. Melde dich an oder wähl eine andere KI.', true],
        ['Dein Computer mit dem KI-Abo ist aus. Öffne dort die SPACE Engine, dann antworte ich.', null, true],
        ['Keine Verbindung. Prüfe dein Internet und versuch es nochmals.', null, false],
        ['', 'Es kam keine Antwort. Frag nochmals oder schau im Chat nach.', false],
      ];
      for (const [fehlerText, soll, ki] of ABSAGEN) {
        wege.length = 0;
        await js("window.spaceInsel.fragen('Öffne den Rechner', null)");
        const zug = zuege.at(-1).zug;
        insel.zugVonSeite({ zug, art: 'ende', faden: null, imChat: false, ...(fehlerText ? { fehler: fehlerText } : {}) });
        const steht = () => js("(() => { const a = document.getElementById('z-antwort'); return document.getElementById('insel').dataset.modus === 'zug' && !a.hidden ? a.textContent : ''; })()");
        pruefen(`Absage steht an der Insel: ${soll || fehlerText}`, await bis(async () => (await steht()) === (soll || fehlerText), 1500));
        pruefen(ki ? 'mit Knopf zur KI-Wahl' : 'ohne diesen Knopf', (await js("document.getElementById('z-ki').offsetHeight > 0")) === ki);
        await js(`document.getElementById('${ki ? 'z-ki' : 'z-zu'}').click()`);
        if (ki) pruefen('er öffnet die Wahl in der App', await bis(() => wege.join(' ') === 'App vorne /settings?tab=datenschutz', 1000));
        pruefen('danach ist sie weg', await bis(async () => (await steht()) === '', 1500));
      }
      pruefen('kein Wort davon im Protokoll', !/Limit|Abo|Rechner/.test(log.join(' ')));
    }
    rufe.length = 0;
    steuern.shutdown();
    insel.shutdown();
    await warten(100);
    pruefen('kein Fenster bleibt', BrowserWindow.getAllWindows().length === 0);
  }
  console.log(fehler ? `${fehler} Fehler` : 'Insel-Lauf in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
