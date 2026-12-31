// Pointing from end to end on the invisible desktop: the real island, the real frame's window and the real helper on a
// test window of our own. Pointer, keys and voice are pretended (events of the hook, a place that comes from here): no
// real input, no real device (geraete.cjs). Read only for the helper. With a folder: pictures of the island and of the frame.
// node steuern/probe/nebenan.cjs steuern/probe/zeigen-insel-lauf.cjs [new folder]
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { starten } = require('./starten.cjs');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, globalShortcut, screen } = require('electron');
const { uIOhook, UiohookKey } = require('uiohook-napi');
const { createHelfer, helferPfad } = require('../helfer');
const { createSteuernHost, eigenePids } = require('../steuern');

const ordner = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (ordner) fs.mkdirSync(ordner, { recursive: true });
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-zeigen-insel-'));
app.setPath('userData', daten);
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
// Her sentence waits for what she pointed at to be read; the helper gives up after 5 s (helfer.js FRIST_MS)
const LESEN_MS = 6000;
const bis = async (f, ms = 4000) => { for (const ende = Date.now() + ms; Date.now() < ende;) { if (await f()) return true; await warten(20); } return false; };

app.whenReady().then(async () => {
  const kind = starten(bauen('testfenster.exe', ['Testfenster.cs']), ['zeigen'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let aktiviert = 0;
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z.startsWith('aktiviert ')) aktiviert++; if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 2) ja(alle); });
    });
    // What the helper refused while reading, in its own fixed words: a red line below then says why
    const absagen = [];
    const helferBauen = () => {
      const h = createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: griffe, nurMuster: true });
      return { ...h, beenden: () => h.beenden(), ruf: (befehl, ...a) => { const ab = Date.now(); return h.ruf(befehl, ...a).catch((err) => { absagen.push(`${befehl}: ${err.grund || 'fehler'} nach ${Date.now() - ab} ms`); throw err; }); } };
    };
    const h = helferBauen();
    const f = (await h.ruf('fenster')).find((w) => w.id.startsWith(`${griffe[0]}:`));
    h.beenden();
    const rand = { x: f.x + (f.breite - 620) / 2, y: f.y + f.hoehe - 420 - (f.breite - 620) / 2 };
    const ort = (x, y) => { const p = screen.screenToDipPoint({ x: Math.round(rand.x + x), y: Math.round(rand.y + y) }); return { x: Math.round(p.x), y: Math.round(p.y) }; };
    let maus = ort(300, 250);
    screen.getCursorScreenPoint = () => ({ ...maus });

    fs.writeFileSync(path.join(daten, 'insel.json'), JSON.stringify({ an: true, diktat: false, pet: true, begruesst: true, toene: false }));
    // The app's server, played here: who she is, that a turn in the cloud may ask, and what the shell hands in
    let cloud = false; const abgegeben = [];
    const dienst = http.createServer((q, r) => {
      let k = '';
      q.on('data', (d) => { k += d; });
      q.on('end', () => {
        if (q.url === '/api/gesehen') { abgegeben.push({ weg: q.method, ...JSON.parse(k) }); r.writeHead(204).end(); return; }
        const d = { '/api/profile': { id: 'u', first_name: 'Test' }, '/api/voice/status': { inselSteuernFrei: true, inselZeigen: cloud }, '/api/runs/laufend': {} }[q.url];
        r.writeHead(d ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(d || {}));
      });
    });
    await new Promise((ja) => dienst.listen(0, '127.0.0.1', ja));
    const log = []; const gesendet = []; const zuege = []; const stopps = [];
    let seiteDa = false; let seiteKommt = false;
    const { createInselHost } = require('../../insel/insel');
    let steuern = null;
    const insel = createInselHost({ steuern: () => steuern, helferBauen, appUrl: `http://127.0.0.1:${dienst.address().port}`, appPartition: 'probe', userDataDir: daten, isDev: true, zeigen() { gesendet.push('APP VORNE'); }, navigieren: (p, d) => gesendet.push(d.sagen), dateiZumChat() {}, log: (z) => log.push(z), appFokussiert: () => false,
      seite: { da: () => seiteDa, kommt: () => seiteKommt, zug: (a) => zuege.push(a), stopp: (n) => stopps.push(n) } });
    insel.starten();
    const fenster = (t) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === t);
    // Pointing is there once the server has said yes and the pages have loaded
    await bis(() => globalShortcut.isRegistered('Control+Alt+Z') && ['SPACE Insel', 'SPACE Pet', 'SPACE Zeigen'].every((t) => fenster(t) && !fenster(t).webContents.isLoading()), 15_000);
    await warten(700);
    const js = (code) => fenster('SPACE Insel').webContents.executeJavaScript(code);
    const text = (id) => js(`document.getElementById('${id}').textContent`);
    const maske = fenster('SPACE Zeigen');
    const rahmen = () => maske.webContents.executeJavaScript("(() => { const r = document.getElementById('rahmen'); const b = r.getBoundingClientRect(); return { an: r.classList.contains('an'), art: r.dataset.art, x: b.x, y: b.y, breite: b.width, hoehe: b.height }; })()");
    const foto = async (w, name) => { if (ordner) fs.writeFileSync(path.join(ordner, `${name}.png`), (await w.webContents.capturePage()).toPNG()); };
    const knopf = (art, button = 1) => uIOhook.emit(art, { button });
    const taste = (art, keycode, shiftKey = false) => uIOhook.emit(art, { keycode, shiftKey });

    console.log('--- Kurzbefehl, Klick, tippen');
    pruefen('der Kurzbefehl ist da', globalShortcut.isRegistered('Control+Alt+Z'));
    maus = ort(60, 188); // «Senden»
    fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
    const t0 = Date.now();
    pruefen('der Rahmen kommt', await bis(async () => { const r = await rahmen(); return r.an && r.art === 'element'; }));
    console.log(`     nach ${Date.now() - t0} ms`);
    pruefen('das Schild auf der Insel', await bis(async () => (await text('z-schild')) === 'Knopf in Testfenster', 1000));
    console.log(`     «${await text('z-schild')}», Esc belegt: ${globalShortcut.isRegistered('Escape')}`);
    await warten(300);
    await foto(maske, 'rahmen'); await foto(fenster('SPACE Insel'), 'insel-zeigt');
    maus = ort(100, 62); // field «Betreff»
    pruefen('der Rahmen folgt', await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 1500));
    maus = ort(100, 102); // password field
    pruefen('ein Passwortfeld bekommt keinen Rahmen', await bis(async () => /Geschützt/.test(await text('z-schild')) && !(await rahmen()).an, 1500));
    maus = ort(100, 62);
    await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 1500);
    knopf('mousedown'); knopf('mouseup');
    pruefen('nach dem Klick steht das Feld da', await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500));
    await warten(400);
    await foto(fenster('SPACE Insel'), 'insel-tippt');
    pruefen('der Rahmen ist weg', !maske.isVisible());
    await js("(() => { const e = document.getElementById('z-eingabe'); e.value = 'Was bedeutet das?'; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()");
    pruefen('der Satz geht raus, das App-Fenster bleibt hinten', await bis(() => gesendet.length === 1, LESEN_MS) && gesendet[0].text === 'Was bedeutet das?');
    pruefen('nichts Gelesenes in Satz und Protokoll', !/Offerte|Betreff|GEHEIM/.test(JSON.stringify([gesendet, log])));
    await bis(async () => (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 3000);

    console.log('--- halten, Bereich, Esc');
    maus = ort(60, 26);
    taste('keydown', UiohookKey.CtrlRight, true);
    pruefen('die Insel hört zu', await bis(async () => (await text('z-satz')) === 'Ich höre zu', 1500));
    pruefen('die Pille unten bleibt unsichtbar', await fenster('SPACE Diktat').webContents.executeJavaScript("document.body.classList.contains('still')"));
    await foto(fenster('SPACE Insel'), 'insel-hoert');
    knopf('mousedown'); maus = ort(320, 120); await warten(60); knopf('mouseup');
    pruefen('der Bereich ist markiert', await bis(async () => (await rahmen()).art === 'bereich', 1000));
    await foto(maske, 'bereich');
    taste('keydown', UiohookKey.Escape);
    pruefen('Esc räumt alles weg', await bis(async () => !maske.isVisible() && (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 2000));
    taste('keyup', UiohookKey.CtrlRight);
    pruefen('Esc ist wieder frei', !globalShortcut.isRegistered('Escape'));
    pruefen('nichts ging raus', gesendet.length === 1);
    pruefen('das Testfenster wurde nie aktiv', aktiviert === 0);

    console.log('--- der ganze Zug an der Insel, die Seite der App ist hier nachgestellt');
    seiteDa = true;
    insel.seiteDa();
    let cloudSatz = false; // while she points
    let laengste = 0;
    const frag = async (worte, gehtHinaus = true) => {
      maus = ort(100, 62);
      fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
      await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 2500);
      cloudSatz = await js("document.getElementById('z-cloud').offsetParent !== null");
      knopf('mousedown'); knopf('mouseup');
      await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500);
      const vorher = zuege.length;
      await js(`(() => { const e = document.getElementById('z-eingabe'); e.value = ${JSON.stringify(worte)}; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()`);
      const ab = Date.now();
      if (!gehtHinaus) { await bis(() => zuege.length > vorher, 2500); return null; }
      if (!(await bis(() => zuege.length > vorher, LESEN_MS))) throw new Error(`«${worte}» ging in ${LESEN_MS} ms nicht hinaus`);
      laengste = Math.max(laengste, Date.now() - ab);
      return zuege.at(-1);
    };
    const eins = await frag('Was heisst das?');
    pruefen('die Seite bekommt Satz und Kennung, sonst nichts', !!eins && eins.text === 'Was heisst das?' && /^[0-9a-f-]{36}$/.test(eins.gezeigt) && Object.keys(eins).sort().join() === 'abgeben,botId,geschuetzt,gezeigt,huelle,steuern,text,zug' && eins.abgeben === false && eins.steuern === false);
    const schein = `11111111-2222-4333-8444-555555555555.${'a'.repeat(22)}.${'b'.repeat(43)}`;
    insel.zugVonSeite({ zug: eins.zug, art: 'abholen', gezeigt: eins.gezeigt, schein });
    await warten(300);
    pruefen('ohne den Satz zur Cloud geht nichts hinaus, auch wenn der Server fragt', abgegeben.length === 0);
    const g = insel.gezeigtes(eins.gezeigt);
    pruefen('und die Insel sagte nichts von der Cloud', !cloudSatz);
    pruefen('das Gezeigte liegt bereit, mit Text, Bild und Ort', !!g && g.ergebnis.gezeigt.programm === 'Testfenster' && g.ergebnis.gezeigt.rolle === 'feld' && !('text' in g.ergebnis) && !!g.ergebnis.bild && g.ort.breite > 0);
    insel.zugVonSeite({ zug: eins.zug, art: 'schritt', satz: 'Liest nach' });
    pruefen('der Schritt steht in der Zeile', await bis(async () => (await text('z-satz')) === 'Liest nach', 1500));
    insel.zugVonSeite({ zug: eins.zug, art: 'teil', text: 'Das ist' });
    pruefen('die Antwort wächst an der Insel', await bis(async () => (await text('z-antwort')) === 'Das ist', 1500));
    const faden = '11111111-2222-4333-8444-555555555555';
    insel.zugVonSeite({ zug: eins.zug, art: 'teil', text: 'blank', md: 'Das **ist** der Betreff.' });
    pruefen('mit Gliederung: Fettes ist fett, die Zeichen stehen nirgends', await bis(async () => (await js("(document.querySelector('#z-antwort strong') || {}).textContent")) === 'ist' && (await text('z-antwort')) === 'Das ist der Betreff.', 1500));
    insel.zugVonSeite({ zug: eins.zug, art: 'ende', faden, imChat: false });
    pruefen('fertig: Feld zum Nachfragen und der Weg in den Chat', await bis(async () => (await js("!document.getElementById('z-form').hidden && !document.getElementById('z-chat').hidden && document.getElementById('z-dazu').hidden")) === true, 1500));
    await foto(fenster('SPACE Insel'), 'insel-antwort');
    pruefen('das App-Fenster kam nie nach vorne', !gesendet.includes('APP VORNE'));
    pruefen('der eigene Satz steht über der Antwort', (await text('z-gefragt')) === 'Was heisst das?');
    await js("document.getElementById('z-zu').click()");
    pruefen('zu ist zu', await bis(async () => (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 1500));
    await js("document.querySelector('.kompakt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))");
    pruefen('«letzte Antwort» steht in der Übersicht', await bis(async () => (await text('u-titel')) === 'Das ist der Betreff.' && (await text('u-rolle')) === 'letzte Antwort', 1500));
    await foto(fenster('SPACE Insel'), 'insel-letzte-antwort');
    await js("document.querySelector('[data-tab=\"fragen\"]').click()");
    pruefen('der Reiter «Fragen» sagt, dass die Antwort hier kommt', /Die Antwort kommt hier/.test(await text('q-hinweis')));
    await js("document.querySelector('[data-tab=\"uebersicht\"]').click()");
    await js("[...document.querySelectorAll('#u-knoepfe button')].find((b) => b.textContent === 'Ansehen').click()");
    pruefen('«Ansehen» holt sie zurück, mit Satz, Chat und Feld', await bis(async () => (await js("document.getElementById('insel').dataset.modus")) === 'zug' && (await text('z-antwort')) === 'Das ist der Betreff.' && (await text('z-gefragt')) === 'Was heisst das?' && (await js("!document.getElementById('z-form').hidden && !document.getElementById('z-chat').hidden")), 1500));
    const zwei = await frag('Und das?');
    insel.zugVonSeite({ zug: zwei.zug, art: 'teil', text: 'Ich sehe es nicht.' });
    insel.zugVonSeite({ zug: zwei.zug, art: 'ende', faden, imChat: false });
    pruefen('holt es niemand, sagt die Insel, wie es geht', await bis(async () => /blieb auf diesem Computer/.test(await text('z-dazu')), 1500));
    pruefen('und es ist weg', insel.gezeigtes(zwei.gezeigt) === null);
    const drei = await frag('Nochmals');
    taste('keydown', UiohookKey.Escape);
    pruefen('Esc stoppt den Zug in der Seite', await bis(() => stopps.includes(drei.zug), 1500) && insel.gezeigtes(drei.gezeigt) === null);
    insel.zugVonSeite({ zug: drei.zug, art: 'teil', text: 'zu spät' });
    pruefen('danach kommt nichts mehr', await bis(async () => (await text('z-satz')) === 'Gestoppt', 1000) && (await text('z-antwort')) !== 'zu spät');
    console.log('--- «Nein, das andere», während die Antwort noch wächst');
    const alt = await frag('Was ist das hier?');
    insel.zugVonSeite({ zug: alt.zug, art: 'teil', text: 'Das hier ist' });
    await bis(async () => (await text('z-antwort')) === 'Das hier ist', 1500);
    maus = ort(100, 62);
    fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
    pruefen('zeigen geht, und der alte Zug läuft noch', await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 2500) && !stopps.includes(alt.zug));
    await foto(fenster('SPACE Insel'), 'insel-korrektur-zeigt');
    insel.zugVonSeite({ zug: alt.zug, art: 'teil', text: 'Das hier ist der Betreff.' });
    knopf('mousedown'); knopf('mouseup');
    await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500);
    insel.zugVonSeite({ zug: alt.zug, art: 'teil', text: 'Das hier ist der Betreff. Er' });
    await warten(300);
    await foto(fenster('SPACE Insel'), 'insel-korrektur-feld');
    pruefen('solange sie zeigt, steht die alte Antwort nicht im Bild', (await js("document.getElementById('z-antwort').offsetParent === null || document.getElementById('z-antwort').textContent === ''")) === true);
    knopf('mousedown'); knopf('mouseup'); // beside the island, without a word
    pruefen('ohne ein Wort läuft der alte weiter, mit allem, was inzwischen kam', await bis(async () => (await text('z-antwort')) === 'Das hier ist der Betreff. Er', 1500) && !stopps.includes(alt.zug) && !!insel.gezeigtes(alt.gezeigt));
    const neu = await frag('Nein, das andere');
    pruefen('ihr Satz stoppt den alten und geht als neuer Zug hinaus', stopps.includes(alt.zug) && neu.zug === alt.zug + 1 && neu.text === 'Nein, das andere' && neu.gezeigt !== alt.gezeigt);
    insel.zugVonSeite({ zug: alt.zug, art: 'teil', text: 'zu spät' });
    insel.zugVonSeite({ zug: alt.zug, art: 'ende', faden, imChat: false });
    pruefen('was vom alten noch kommt, erscheint nicht', await bis(async () => (await text('z-gefragt')) === 'Nein, das andere' && (await text('z-satz')) === 'Überlegt', 1500));
    await foto(fenster('SPACE Insel'), 'insel-korrektur-neu');
    pruefen('das neue Gezeigte liegt bereit', !!insel.gezeigtes(neu.gezeigt));
    insel.zugVonSeite({ zug: neu.zug, art: 'teil', text: 'Ach so.' });
    insel.zugVonSeite({ zug: neu.zug, art: 'ende', faden, imChat: false });
    await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500);
    const nach = async (worte) => { const n = zuege.length; await js(`(() => { const e = document.getElementById('z-eingabe'); e.value = ${JSON.stringify(worte)}; e.dispatchEvent(new Event('input')); document.getElementById('z-form').requestSubmit(); })()`); await bis(() => zuege.length > n, 1500); return zuege.at(-1); };
    const dazu = await nach('Kürzer bitte');
    pruefen('die Nachfrage unter der Antwort nimmt das Gezeigte einmal mit', !!dazu.gezeigt && dazu.gezeigt !== neu.gezeigt && !!insel.gezeigtes(dazu.gezeigt));
    insel.zugVonSeite({ zug: dazu.zug, art: 'teil', text: 'Klar.' });
    insel.zugVonSeite({ zug: dazu.zug, art: 'ende', faden, imChat: false });
    await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500);
    const nochmals = await nach('Noch kürzer');
    pruefen('ein zweites Mal nicht', nochmals.zug === dazu.zug + 1 && !nochmals.gezeigt);
    fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
    await bis(async () => (await text('z-schild')) !== '', 2500);
    taste('keydown', UiohookKey.Escape);
    pruefen('Esc beim Zeigen beendet beides', await bis(async () => stopps.includes(nochmals.zug) && !maske.isVisible() && (await text('z-satz')) === 'Gestoppt', 1500));
    console.log('--- «Nein, das andere», während der Bot am Computer arbeitet (der Helfer dafür ist aus Papier)');
    const g1 = { id: '7:1:1', programm: 'testfenster', x: 0, y: 0, breite: 400, hoehe: 300 };
    const rufe = [];
    let langsam = false;
    const papier = {
      async ruf(b) {
        rufe.push(b);
        if (b === 'baum' && langsam) await warten(1500);
        if (b === 'vorne') return g1;
        if (b === 'baum') return { fenster: g1, elemente: [{ id: 'a', rolle: 'knopf', name: 'Senden', x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true }] };
        if (b === 'bild') return { daten: 'X', mime: 'image/png', breite: 400, hoehe: 300, x: 0, y: 0, faktor: 1 };
        return true;
      },
      beenden() {},
    };
    steuern = createSteuernHost({ frei: () => true, an: () => true, einschalten() {}, anzeige: insel.anzeige, helfer: papier, log: (z) => log.push(z) });
    const klicken = { schritte: [{ art: 'klicken', nummer: 1 }] };
    const arbeit = await frag('Schick das an Anna');
    pruefen('der erste Blick', (await steuern.aufruf('a', {})).ok === true);
    const gefragt = steuern.aufruf('a', klicken);
    pruefen('die Rückfrage steht da', await bis(async () => (await js("!document.getElementById('z-ja').closest('[hidden]') && document.getElementById('z-ja').textContent")) === 'Senden', 2500));
    const statt = await frag('Nein, das andere');
    pruefen('ihr Satz ist ein Nein: nichts gedrückt, der alte Zug ist aus', (await gefragt).ok === false && !rufe.includes('druecken') && stopps.includes(arbeit.zug) && statt.zug === arbeit.zug + 1);
    pruefen('die Insel zeigt den neuen Zug, nicht «Gestoppt»', await bis(async () => (await text('z-gefragt')) === 'Nein, das andere' && (await text('z-satz')) === 'Überlegt', 1500));
    pruefen('ein später Schritt des alten läuft nicht', /gestoppt/.test((await steuern.aufruf('a', klicken)).text) && !rufe.includes('druecken'));
    langsam = true;
    const mitten = steuern.aufruf('b', {});
    await bis(() => rufe.at(-1) === 'baum', 2500);
    maus = ort(100, 62);
    fenster('SPACE Pet').webContents.executeJavaScript("window.spaceInsel.petTaste('zeigen')");
    pruefen('mitten im Schritt gezeigt: der Schritt ist zu Ende', (await mitten).ok === false);
    langsam = false;
    const bisher = rufe.length;
    const wartet = steuern.aufruf('b', {});
    await bis(async () => (await text('z-schild')) === 'Feld in Testfenster', 2500);
    knopf('mousedown'); knopf('mouseup');
    await bis(async () => (await js("!document.getElementById('z-form').hidden")) === true, 1500);
    await warten(500);
    pruefen('solange sie zeigt, läuft nichts', rufe.length === bisher);
    knopf('mousedown'); knopf('mouseup'); // beside the island, without a word
    pruefen('ohne ein Wort steht «Weiter» da', await bis(async () => (await js("document.getElementById('z-weiter').offsetParent !== null")) === true, 1500) && rufe.length === bisher);
    await warten(400);
    await foto(fenster('SPACE Insel'), 'insel-korrektur-weiter');
    await js("document.getElementById('z-weiter').click()");
    pruefen('und danach geht es weiter', (await wartet).ok === true && rufe.length > bisher && !stopps.includes(statt.zug));
    steuern.zugEnde('b');
    insel.zugVonSeite({ zug: statt.zug, art: 'teil', text: 'Erledigt.' });
    insel.zugVonSeite({ zug: statt.zug, art: 'ende', faden, imChat: false });
    steuern.shutdown();
    steuern = null;
    const vier = await frag('Und jetzt?');
    insel.zugVonSeite({ zug: vier.zug, art: 'faden', faden });
    insel.zugVonSeite({ zug: vier.zug, art: 'teil', text: 'Halb' });
    seiteDa = false; seiteKommt = true;
    insel.seiteWeg();
    pruefen('lädt die Seite neu, bleibt der Weg ins Gespräch stehen', await bis(async () => (await text('z-antwort')) === 'Die Antwort steht im Chat' && (await js("!document.getElementById('z-chat').hidden")), 1500));
    const zahl = zuege.length;
    const spaet = frag('Bist du da?');
    await bis(async () => (await text('z-gefragt')) === 'Bist du da?' && (await text('z-satz')) === 'Überlegt', LESEN_MS);
    await warten(400);
    pruefen('ein neuer Satz wartet auf die Seite, statt den Chat zu öffnen', zuege.length === zahl && (await text('z-satz')) === 'Überlegt' && gesendet.length === 1);
    seiteDa = true;
    insel.seiteDa();
    pruefen('und geht hinaus, sobald sie da ist, einmal', (await spaet).text === 'Bist du da?' && (insel.seiteDa(), zuege.length === zahl + 1));
    seiteDa = false;
    const nie = frag('Nie', false);
    await bis(async () => (await text('z-gefragt')) === 'Nie', 3000);
    taste('keydown', UiohookKey.Escape);
    seiteDa = true;
    insel.seiteDa();
    pruefen('gestoppt, während er wartet: er geht nie hinaus', await bis(async () => (await text('z-satz')) === 'Gestoppt', 1000) && (await nie, zuege.length === zahl + 1));
    seiteKommt = false;
    await frag('Und noch etwas?');
    insel.seiteWeg();
    pruefen('geht die Seite weg, sagt die Insel, wo die Antwort steht', await bis(async () => (await text('z-satz')) === 'Die Antwort steht im Chat', 1500));
    console.log('--- gezeigt auf einem zweiten Bildschirm (er liegt hier als erfundener Ausschnitt im ersten)');
    const echt = screen.getPrimaryDisplay();
    const zweiter = { ...echt, id: 99, bounds: { x: echt.bounds.x + 300, y: echt.bounds.y + 80, width: echt.bounds.width - 300, height: echt.bounds.height - 80 } };
    const alleSchirme = screen.getAllDisplays.bind(screen); const naechster = screen.getDisplayNearestPoint.bind(screen);
    screen.getAllDisplays = () => [...alleSchirme(), zweiter];
    screen.getDisplayNearestPoint = () => zweiter;
    await bis(async () => (await js("document.getElementById('insel').dataset.modus")) !== 'zug', 4000);
    const daheim = fenster('SPACE Insel').getBounds();
    const dort = await frag('Und hier drüben?');
    let r = fenster('SPACE Insel').getBounds();
    pruefen('die Insel steht oben in der Mitte des Bildschirms, auf dem gezeigt wurde', r.y === zweiter.bounds.y && Math.abs(r.x + r.width / 2 - (zweiter.bounds.x + zweiter.bounds.width / 2)) <= 1);
    insel.zugVonSeite({ zug: dort.zug, art: 'teil', text: 'Das da.' });
    insel.zugVonSeite({ zug: dort.zug, art: 'ende', faden, imChat: false });
    await bis(async () => (await text('z-antwort')) === 'Das da.', 1500);
    pruefen('auch die Antwort steht dort', fenster('SPACE Insel').getBounds().y === zweiter.bounds.y);
    await js("document.getElementById('z-zu').click()");
    pruefen('danach ist sie wieder daheim', await bis(() => { r = fenster('SPACE Insel').getBounds(); return r.y === echt.bounds.y && Math.abs(r.x + r.width / 2 - (daheim.x + daheim.width / 2)) <= 1; }, 3000));
    screen.getAllDisplays = alleSchirme; screen.getDisplayNearestPoint = naechster;
    console.log('--- der Zug läuft in der Cloud');
    cloud = true;
    insel.neuLaden();
    // Until the island has the new answer, however busy the computer is
    await bis(() => js("window.spaceInsel.hallo().then((h) => !!h.lage && h.lage.zeigenCloud === true)"));
    const fuenf = await frag('Und in der Cloud?');
    pruefen('der Satz dazu stand da, die Seite darf abholen lassen', fuenf.abgeben === true && cloudSatz);
    insel.zugVonSeite({ zug: fuenf.zug + 1, art: 'abholen', gezeigt: fuenf.gezeigt, schein });
    insel.zugVonSeite({ zug: fuenf.zug, art: 'abholen', gezeigt: eins.gezeigt, schein });
    insel.zugVonSeite({ zug: fuenf.zug, art: 'abholen', gezeigt: fuenf.gezeigt, schein: 'x' });
    await warten(300);
    pruefen('ein falscher Zug, eine alte Kennung, ein kaputter Schein: nichts', abgegeben.length === 0);
    pruefen('der Connector hatte es schon', !!insel.gezeigtes(fuenf.gezeigt));
    insel.zugVonSeite({ zug: fuenf.zug, art: 'abholen', gezeigt: fuenf.gezeigt, schein });
    insel.zugVonSeite({ zug: fuenf.zug, art: 'abholen', gezeigt: fuenf.gezeigt, schein });
    pruefen('weiter in der Cloud: die Hülle gibt es einmal ab', await bis(() => abgegeben.length > 0, 2000) && (await warten(300), abgegeben.length === 1) && abgegeben[0].weg === 'POST' && abgegeben[0].schein === schein && require('crypto').createHash('sha256').update(abgegeben[0].wert).digest('hex') === fuenf.huelle && fuenf.huelle !== eins.huelle && abgegeben[0].inhalt.gezeigt.programm === 'Testfenster' && !!abgegeben[0].inhalt.bild);
    insel.zugVonSeite({ zug: fuenf.zug, art: 'teil', text: 'Das ist der Betreff.' });
    insel.zugVonSeite({ zug: fuenf.zug, art: 'ende', faden, imChat: false });
    pruefen('danach sagt die Insel nicht, es sei hier geblieben', await bis(async () => (await js("document.getElementById('z-dazu').hidden")) === true && (await text('z-antwort')) === 'Das ist der Betreff.', 1500));
    pruefen('nichts Gelesenes im Protokoll', !/Offerte|Betreff|GEHEIM/.test(JSON.stringify([zuege, log])));
    if (absagen.length) console.log(`     der Helfer sagte ab: ${absagen.join(', ')}`);
    console.log(`     der Satz wartete höchstens ${laengste} ms auf das Lesen`);
    pruefen('das Testfenster wurde auch dabei nie aktiv', aktiviert === 0);
    const dateien = fs.readdirSync(daten, { recursive: true }).map((d) => path.join(daten, d)).filter((d) => fs.statSync(d).isFile());
    const drin = dateien.filter((d) => { try { const b = fs.readFileSync(d); return ['Das ist der Betreff', 'Was heisst das?'].some((w) => b.includes(w) || b.includes(Buffer.from(w, 'utf16le'))); } catch { return false; } });
    pruefen(`Satz und Antwort liegen in keiner der ${dateien.length} Dateien`, dateien.length > 0 && drin.length === 0);
    insel.shutdown();
    dienst.close();
    await warten(100);
    pruefen('kein Fenster und kein Kurzbefehl bleibt', BrowserWindow.getAllWindows().length === 0 && !globalShortcut.isRegistered('Control+Alt+Z'));
    if (fehler) console.log(log.join('\n'));
  } finally { kind.stdin.end(); }
  console.log(fehler ? `${fehler} Fehler` : 'Zeigen an der Insel in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
