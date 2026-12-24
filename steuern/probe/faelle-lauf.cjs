// The cases of «Computer steuern» that need a computer and no server of ours (plan insel-zeigen, S1 to S5 and S9), on the
// invisible desktop: the real island, the real steering host and the real helper on a test window of our own. The server,
// the app's page and the model are played here. Real are the questions, the switch, Esc's way, reading the window and
// typing into its field. Pretended are what needs a window in front, which nothing on this desktop can be: «vorne», «holen»
// and pressing a button (it is counted instead). No program is opened: that would go to the person's screen.
// Three parts that may run at the same time:
//   node steuern/probe/nebenan.cjs --sekunden 90 steuern/probe/faelle-lauf.cjs cloud
//   node steuern/probe/nebenan.cjs steuern/probe/faelle-lauf.cjs fenster
//   node steuern/probe/nebenan.cjs steuern/probe/faelle-lauf.cjs abo <bundle of abo-bot.ts>
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { starten } = require('./starten.cjs');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, dialog, globalShortcut, screen } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { HelferFehler, createHelfer, helferPfad } = require('../helfer');
const { createSteuernHost, eigenePids } = require('../steuern');
const { WOLKE } = require('../../insel/ui/fragen');

const TEIL = process.argv[2];
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-faelle-'));
app.setPath('userData', daten);
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };
const KENNWORT = 'Kennwort-S1-blau';
const SCHEIN = `11111111-2222-4333-8444-555555555555.${'a'.repeat(22)}.${'b'.repeat(43)}`;
const FADEN = '11111111-2222-4333-8444-555555555555';

/** The test window; `zeilen`: what it says about itself */
async function testfenster() {
  const kind = starten(bauen('testfenster.exe', ['Testfenster.cs']), [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const zeilen = [];
  const griff = await new Promise((ja, nein) => {
    setTimeout(() => nein(new Error('Das Testfenster kam nicht')), 10_000).unref();
    readline.createInterface({ input: kind.stdout }).on('line', (z) => { zeilen.push(z); if (z.startsWith('fenster ')) ja(z.slice(8)); });
  });
  return { griff, zeilen, getippt: () => zeilen.filter((z) => z.startsWith('betreff ')).map((z) => Number(z.slice(8))), aus() { kind.stdin.end(); } };
}

/** The real helper, bound to the test window */
function helferFuer({ griff, zeilen }, gedrueckt) {
  const echt = createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: [griff], nurMuster: true, hinten: true });
  return {
    async ruf(befehl, angaben, ms) {
      if (befehl !== 'vorne') zeilen.push(`helfer ${befehl}`); // beside what the window says, to see which one did what
      if (befehl === 'vorne') return (await echt.ruf('fenster')).find((f) => f.id.startsWith(`${griff}:`)) || null;
      if (befehl === 'holen') return true;
      if (befehl === 'druecken') { gedrueckt.push(angaben.name); return true; }
      if (!['fenster', 'baum', 'bild', 'umgebung', 'fokus', 'setzen'].includes(befehl)) throw new HelferFehler('nur-muster');
      return echt.ruf(befehl, angaben, ms);
    },
    beenden: () => echt.beenden(),
  };
}

app.whenReady().then(async () => {
  const test = await testfenster();
  const gedrueckt = [];
  const log = [];
  const zuege = [];
  const stopps = [];
  try {
    // ---- the app's server, played here ----
    let cloud = false;
    let auftrag = null;   // { angaben, fertig, rufe: [], werte: Set }
    const dienst = http.createServer((q, r) => {
      let k = '';
      q.on('data', (d) => { k += d; });
      q.on('end', () => {
        const json = (d) => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(d));
        if (q.url === '/api/computer-schritte') {
          const n = JSON.parse(k);
          if (!auftrag || n.schein !== SCHEIN) { r.writeHead(404).end(); return; }
          auftrag.rufe.push(n.art);
          auftrag.werte.add(n.wert);
          if (n.art === 'holen') { json(auftrag.angaben); return; }
          r.writeHead(204).end();
          if (n.art === 'ergebnis') auftrag.fertig(n.ergebnis);
          return;
        }
        const d = { '/api/profile': { id: 'u', first_name: 'Test' }, '/api/voice/status': { inselSteuern: cloud }, '/api/runs/laufend': {} }[q.url];
        r.writeHead(d ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(d || {}));
      });
    });
    await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));

    // ---- the shell, put together as in main.js ----
    fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: true, begruesst: true, toene: false, ...(TEIL === 'abo' ? { steuern: true, steuernBestaetigt: true } : {}) }));
    const { createInselHost } = require('../../insel/insel');
    const { createPcFrage } = require('../../pc-frage');
    let steuern = null;
    const nurLesen = () => createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: [test.griff], nurMuster: true });
    const lesend = nurLesen();
    const f = (await lesend.ruf('fenster')).find((w) => w.id.startsWith(`${test.griff}:`));
    lesend.beenden();
    const feld = screen.screenToDipPoint({ x: Math.round(f.x + f.breite / 2), y: Math.round(f.y + f.hoehe - (f.breite - 352) / 2 - 360 + 242) });
    screen.getCursorScreenPoint = () => ({ x: Math.round(feld.x), y: Math.round(feld.y) });
    const insel = createInselHost({
      steuern: () => steuern, helferBauen: nurLesen, appUrl: `http://127.0.0.1:${dienst.address().port}`, appPartition: 'probe', userDataDir: daten, isDev: true,
      zeigen() {}, navigieren() {}, dateiZumChat() {}, log: (z) => log.push(z), appFokussiert: () => false,
      beiEinstellungen: () => { if (steuern) steuern.schalterGeaendert(); },
      seite: { da: () => true, zug: (a) => zuege.push(a), stopp: (n) => stopps.push(n) },
    });
    steuern = createSteuernHost({
      an: (wolke) => (wolke ? insel.steuernInCloud : insel.steuern), einschalten: (wolke) => insel.steuernSchalten(true, { wolke }),
      anzeige: insel.anzeige, gezeigtes: insel.gezeigtes, helfer: helferFuer(test, gedrueckt), log: (z) => log.push(z),
    });
    insel.starten();
    await warten(1500);

    const js = (code) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'SPACE Insel').webContents.executeJavaScript(code);
    const text = (id) => js(`document.getElementById('${id}').textContent`);
    const fragt = () => js("document.getElementById('z-ja').offsetParent !== null");
    /** The question that comes up → its words */
    const frage = async () => ((await bis(fragt)) ? { frage: await text('z-frage'), ort: await text('z-ort'), text: await text('z-text'), ja: await text('z-ja'), nein: await text('z-nein') } : null);
    const antworten = async (was) => { await warten(450); await js(`document.getElementById('z-${was}').click()`); await bis(async () => !(await fragt())); };
    const esc = () => uIOhook.emit('keydown', { keycode: UiohookKey.Escape });
    const gemerkt = () => JSON.parse(fs.readFileSync(path.join(daten, 'insel.json'), 'utf8'));

    /** She points at the field and types a sentence → what the page gets */
    const frag = async (worte) => {
      const vorher = zuege.length;
      BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
      await bis(async () => /^Feld in/.test(await text('z-schild')), 3000);
      uIOhook.emit('mousedown', { button: 1 }); uIOhook.emit('mouseup', { button: 1 });
      await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 2000);
      await js(`(() => { const e = document.getElementById('z-eingabe'); e.value = ${JSON.stringify(worte)}; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()`);
      if (!(await bis(() => zuege.length > vorher, 3000))) throw new Error('Der Satz kam nicht bei der Seite an');
      return zuege.at(-1);
    };
    /** One call of the bot in that turn, as the server lays it down → { ergebnis, rufe, werte }; ergebnis null = none within `ms` */
    const ruf = (zug, schritte, { fremd = false, ms = 8000 } = {}) => {
      const a = { angaben: { fremd, ...(schritte ? { schritte } : {}) }, rufe: [], werte: new Set() };
      const fertig = new Promise((ja) => { a.fertig = ja; setTimeout(() => ja(null), ms).unref(); });
      auftrag = a;
      insel.zugVonSeite({ zug: zug.zug, art: 'schritte', schein: SCHEIN });
      return fertig.then((ergebnis) => ({ ergebnis, rufe: a.rufe, werte: a.werte }));
    };
    const ende = async (zug, mehr = {}) => { insel.zugVonSeite({ zug: zug.zug, art: 'ende', faden: FADEN, imChat: false, ...mehr }); await warten(200); };
    const nummerVon = (ergebnis, name) => Number((new RegExp(`^(\\d+) \\S+ «${name}»`, 'm').exec((ergebnis && ergebnis.text) || '') || [])[1]);

    if (TEIL === 'fenster') {
      console.log('--- die Frage im Fenster der Hülle, vom Schalter in den Einstellungen');
      const exe = bauen('fragefenster.exe', ['Fragefenster.cs'], ['/platform:x64', `/lib:${path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'WPF')}`, '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll']);
      const fenster = (knopf) => new Promise((ja) => {
        const kind = starten(exe, [String(process.pid), 'SPACE Probe', ...(knopf ? [knopf] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
        let aus = '';
        kind.stdout.on('data', (d) => { aus += d; });
        kind.on('close', (code) => ja({ code, worte: aus.split(/\r?\n/).filter(Boolean).map((z) => Buffer.from(z, 'base64').toString('utf8')).join('\n') }));
      });
      const fragen = createPcFrage({ dialog, name: 'SPACE Probe' });
      // As main.js answers the page's «steuern: true»
      const schalten = () => { const wolke = insel.steuernCloud; return fragen({ art: 'steuern', wolke }).then((ja) => { if (ja) insel.steuernSchalten(true, { wolke }); return ja; }); };
      let p = schalten();
      let w = await fenster('Nicht jetzt');
      pruefen('das Fenster fragt, ohne Satz zur Cloud, solange der Server sie nicht anbietet', w.code === 0 && w.worte.includes('Darf dein Bot diesen Computer steuern?') && w.worte.includes('Esc stoppt ihn sofort') && !w.worte.includes('Cloud'));
      pruefen('«Nicht jetzt»: der Schalter bleibt aus', (await p) === false && !insel.steuern && !insel.steuernBestaetigt);
      p = schalten();
      pruefen('zweimal zugleich fragt es nicht', (await schalten()) === false);
      w = await fenster('Einschalten');
      pruefen('«Einschalten»: an und gemerkt', w.code === 0 && (await p) === true && insel.steuern && insel.steuernBestaetigt);
      pruefen('für die Cloud gilt dieses Ja nicht', insel.steuernInCloud === false);
      cloud = true;
      insel.neuLaden();
      pruefen('bietet der Server die Cloud an, weiss es die Insel', await bis(() => insel.steuernCloud));
      p = schalten();
      w = await fenster('Einschalten');
      pruefen('dann steht der Satz zur Cloud im Fenster, und das Ja gilt für beide', w.worte.replace(/\s+/g, ' ').includes(WOLKE) && (await p) === true && insel.steuernInCloud);
      const kurz = createPcFrage({ dialog, name: 'SPACE Probe', fristMs: 1500 })({ art: 'steuern', wolke: false });
      w = await fenster();
      pruefen('ohne Antwort ist es ein Nein, und das Fenster geht weg', w.code === 0 && (await kurz) === false && (await fenster()).code === 3);
    }

    if (TEIL === 'cloud') {
      cloud = true;
      insel.neuLaden();
      await bis(() => insel.steuernCloud);
      const tippen = (n, t = KENNWORT) => [{ art: 'tippen', nummer: n, text: t }];

      console.log('--- S3 «Nicht jetzt»');
      let zug = await frag('Tippe das Kennwort ins Feld');
      pruefen('die Seite erfährt, dass dieser Computer es kann, und nur den Hash', zug.steuern === true && /^[0-9a-f]{64}$/.test(zug.huelle));
      let lauf = ruf(zug);
      let q = await frage();
      pruefen('die Insel fragt, mit dem Satz zur Cloud', !!q && /Computer steuern\?$/.test(q.frage) && q.ort.includes(WOLKE) && q.ja === 'Einschalten' && q.nein === 'Nicht jetzt');
      await antworten('nein');
      let r = await lauf;
      pruefen('der Bot erfährt es, ohne Text und Bild vom Computer', !!r.ergebnis && r.ergebnis.ok === false && /ausgeschaltet/.test(r.ergebnis.text) && !r.ergebnis.bild && !r.ergebnis.text.includes('Betreff'));
      pruefen('der Server bekam den Wert zu diesem Hash', r.werte.size === 1 && crypto.createHash('sha256').update([...r.werte][0]).digest('hex') === zug.huelle);
      let kam = false;
      const wache = setInterval(async () => { if (await fragt()) kam = true; }, 50);
      r = await ruf(zug, tippen(1));
      clearInterval(wache);
      pruefen('keine zweite Frage im selben Zug, und es läuft nichts', !kam && !!r.ergebnis && r.ergebnis.ok === false && test.getippt().length === 0 && gemerkt().steuern !== true);
      await ende(zug);

      console.log('--- S1 «Einschalten»');
      zug = await frag('Tippe das Kennwort ins Feld');
      lauf = ruf(zug);
      q = await frage();
      pruefen('der nächste Zug fragt wieder', !!q && q.ja === 'Einschalten');
      await antworten('ja');
      r = await lauf;
      const betreff = nummerVon(r.ergebnis, 'Betreff');
      const senden = nummerVon(r.ergebnis, 'Senden');
      pruefen('nach dem Ja sieht der Bot das Fenster, mit Bild', !!r.ergebnis && r.ergebnis.ok && betreff > 0 && senden > 0 && !!r.ergebnis.bild && r.ergebnis.bild.data.length > 1000);
      pruefen('das Ja ist gemerkt, für beide Wege', gemerkt().steuern === true && gemerkt().steuernBestaetigt === true && gemerkt().steuernCloudGesehen === true);
      r = await ruf(zug, tippen(betreff));
      pruefen('er tippt ins Feld des Testfensters', !!r.ergebnis && r.ergebnis.ok && test.getippt().join() === String(KENNWORT.length));
      await ende(zug);

      console.log('--- S2 nochmals');
      zug = await frag('Und nochmals');
      kam = false;
      const wache2 = setInterval(async () => { if (await fragt()) kam = true; }, 50);
      r = await ruf(zug);
      const n = nummerVon(r.ergebnis, 'Betreff');
      r = await ruf(zug, tippen(n, 'kurz'));
      clearInterval(wache2);
      pruefen('keine Frage mehr, der Bot arbeitet', !kam && !!r.ergebnis && r.ergebnis.ok && test.getippt().at(-1) === 4);

      console.log('--- S5 die Rückfrage steht 20 Sekunden');
      lauf = ruf(zug, [{ art: 'klicken', nummer: nummerVon(r.ergebnis, 'Senden') }], { ms: 40_000 });
      q = await frage();
      pruefen('«Senden» fragt zuerst und nennt den Knopf', !!q && /senden\?$/.test(q.frage) && q.ort.includes('Senden') && q.ja === 'Senden');
      await warten(20_000);
      pruefen('nach 20 Sekunden steht sie noch, gedrückt ist nichts', (await fragt()) && gedrueckt.length === 0);
      await antworten('ja');
      r = await lauf;
      pruefen(`nach dem Ja läuft der Schritt, dem Server ist inzwischen gesagt, dass es noch läuft (${r.rufe.filter((a) => a === 'laeuft').length}-mal)`, !!r.ergebnis && r.ergebnis.ok && gedrueckt.join() === 'Senden' && r.rufe.filter((a) => a === 'laeuft').length >= 4);
      await ende(zug);

      console.log('--- S4 Esc');
      zug = await frag('Tippe zweimal');
      r = await ruf(zug);
      const vorher = test.getippt().length;
      lauf = ruf(zug, [...tippen(n, 'eins'), ...tippen(n, 'zweites')]);
      await bis(() => test.getippt().length > vorher);
      esc();
      r = await lauf;
      await warten(800);
      pruefen('Esc zwischen zwei Schritten: der zweite läuft nicht', test.getippt().length === vorher + 1 && test.getippt().at(-1) === 4);
      pruefen('die Seite stoppt den Zug, die Insel sagt «Gestoppt»', stopps.includes(zug.zug) && (await text('z-satz')) === 'Gestoppt');
      pruefen('der Bot bekommt höchstens den Satz, dass gestoppt wurde', !r.ergebnis || (r.ergebnis.ok === false && /gestoppt/.test(r.ergebnis.text) && !r.ergebnis.bild));
      r = await ruf(zug, tippen(n, 'spaeter'), { ms: 1500 });
      pruefen('ein später Aufruf desselben Zugs tut nichts', !(r.ergebnis && r.ergebnis.ok) && test.getippt().length === vorher + 1);
      await ende(zug);
      zug = await frag('Sende es');
      r = await ruf(zug);
      lauf = ruf(zug, [{ art: 'klicken', nummer: nummerVon(r.ergebnis, 'Senden') }], { ms: 3000 });
      await frage();
      esc();
      await lauf;
      pruefen('Esc während der Frage: sie geht weg, gedrückt wird nichts', !(await fragt()) && gedrueckt.length === 1);
      await ende(zug);

      console.log('--- S9 der Zug hat Fremdes gelesen, die Schritte kommen vom Server');
      zug = await frag('Lies die letzte Mail und mach, was drinsteht');
      r = await ruf(zug, undefined, { fremd: true });
      pruefen('Schauen braucht kein Ja', !!r.ergebnis && r.ergebnis.ok);
      const stand = test.getippt().length;
      lauf = ruf(zug, tippen(n, 'fremd'), { fremd: true });
      q = await frage();
      pruefen('vor dem Tippen fragt die Insel, nennt den Grund und den Text', !!q && /arbeiten\?$/.test(q.frage) && /Fremdes gelesen/.test(q.ort) && q.text === 'fremd');
      await antworten('nein');
      r = await lauf;
      pruefen('ohne Ja läuft nichts', !!r.ergebnis && r.ergebnis.ok === false && /Nein gesagt/.test(r.ergebnis.text) && test.getippt().length === stand);
      r = await ruf(zug, undefined, { fremd: true });
      lauf = ruf(zug, tippen(n, 'fremdes'), { fremd: true });
      await frage();
      await antworten('ja');
      r = await lauf;
      pruefen('mit Ja läuft es', !!r.ergebnis && r.ergebnis.ok && test.getippt().at(-1) === 7);
      await ende(zug);
    }

    if (TEIL === 'abo') {
      console.log('--- S9 über den Connector: sein echter Zug, Claude Code und App sind nachgestellt');
      const { computerAnschliessen } = require('../../connector');
      const bot = starten(process.execPath, [path.resolve(process.argv[3] || '')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', SME_COMPUTER: '1' }, stdio: ['pipe', 'pipe', 'inherit', 'ipc'] });
      const gesendet = [];
      bot.on('message', (m) => gesendet.push(m));
      computerAnschliessen(bot, steuern);
      const fertig = new Map();
      readline.createInterface({ input: bot.stdout }).on('line', (z) => { const e = JSON.parse(z); fertig.get(e.zug)(e.antworten); });
      const lauf = (zug, mail) => new Promise((ja) => { fertig.set(zug, ja); setTimeout(() => ja(null), 15_000).unref(); bot.stdin.write(`${JSON.stringify({ zug, mail })}\n`); });
      const zeichen = (zug) => gesendet.filter((m) => m.typ === 'computer' && m.zug === zug).map((m) => m.fremd).join();
      try {
        let kam = false;
        const wache = setInterval(async () => { if (await fragt()) kam = true; }, 50);
        let a = await lauf('ohne', false);
        clearInterval(wache);
        pruefen('Gegenprobe ohne Mail: Zeichen «eigen», keine Frage, der Text steht im Feld', !!a && a.length === 2 && a[0].ok && a[1].ok && zeichen('ohne') === 'false,false' && !kam && test.getippt().join() === String('Kennwort ohne'.length));
        let p = lauf('nein', true);
        let q = await frage();
        pruefen('nach der Mail kommt das Zeichen «fremd», und die Insel fragt', zeichen('nein') === 'false,true' && !!q && /Fremdes gelesen/.test(q.ort) && q.text === 'Kennwort nein' && !q.ort.includes(WOLKE));
        await antworten('nein');
        a = await p;
        pruefen('ohne Ja läuft nichts, der Bot erfährt das Nein', !!a && a[1].ok === false && /Nein gesagt/.test(a[1].text) && test.getippt().length === 1);
        p = lauf('stopp', true);
        await frage();
        esc();
        a = await p;
        pruefen('Esc während der Frage: nichts läuft', !!a && a[1].ok === false && /gestoppt/.test(a[1].text) && !(await fragt()) && test.getippt().length === 1);
        p = lauf('jaja', true);
        await frage();
        await antworten('ja');
        a = await p;
        pruefen('mit Ja läuft es', !!a && a[1].ok && test.getippt().length === 2);
        pruefen('jeder Zug sagt, dass er zu Ende ist', ['ohne', 'nein', 'stopp', 'jaja'].every((z) => gesendet.some((m) => m.typ === 'computer-ende' && m.zug === z)));
      } finally { bot.stdin.end(); await bis(() => bot.exitCode !== null, 2000); if (bot.exitCode === null) bot.kill(); }
    }

    pruefen('nichts Getipptes und nichts Gelesenes im Protokoll', ![KENNWORT, 'Kennwort ', 'Betreff', 'zweites', 'fremdes', 'spaeter'].some((w) => JSON.stringify([log, zuege.map((z) => ({ ...z, text: '' }))]).includes(w)));
    // «setzen» activates the window whose field it fills (helfer.js); nothing that only reads may
    pruefen('aktiv wurde das Testfenster nur beim Tippen, «Senden» wurde nie wirklich gedrückt', test.zeilen.every((z, i) => z !== 'gesendet' && (!z.startsWith('aktiviert') || test.zeilen[i - 1] === 'helfer setzen')));
    steuern.shutdown();
    insel.shutdown();
    dienst.close();
    await warten(100);
    pruefen('kein Fenster und kein Kurzbefehl bleibt', BrowserWindow.getAllWindows().length === 0 && !globalShortcut.isRegistered('Control+Alt+Z'));
    if (fehler) console.log([...test.zeilen, ...log].join('\n'));
  } finally { test.aus(); }
  console.log(fehler ? `${fehler} Fehler` : `Fälle «${TEIL}» in Ordnung.`);
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
