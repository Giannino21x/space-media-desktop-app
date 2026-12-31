// The turn on the island: a picture of every state, drawn offscreen, and the measurement that nothing jumps while the
// states follow each other (the row with Stopp stays where it is, the island never shrinks and grows back).
// node steuern/probe/nebenan.cjs steuern/probe/insel-bilder.cjs <folder>
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gesichtFuer } = require('../../insel/zustand');

const ordner = path.resolve(process.argv.at(-1));
const daten = fs.mkdtempSync(path.join(os.tmpdir(), 'space-insel-bilder-'));
app.setPath('userData', daten);
app.disableHardwareAcceleration();
const MAIL = 'Guten Tag Frau Keller\n\nAnbei die Offerte für den Umbau, wie besprochen. Gerne höre ich bis Freitag von Ihnen.\n\nFreundliche Grüsse';
const ANTWORT = 'Das ist die Kündigungsfrist: drei Monate auf Ende eines Monats.\n\nWenn du heute kündigst, läuft der Vertrag am 31. März aus.';
const ZUEGE = {
  'zeigt-hoert': { zustand: 'zeigt', hoert: true, schild: 'Knopf «Senden»' },
  zeigt: { zustand: 'zeigt', hoert: false, schild: '' },
  gefragt: { zustand: 'denkt', satz: 'Überlegt', gesendet: true, gefragt: 'Was heisst das?' },
  'gefragt-lang': { zustand: 'handelt', satz: 'Liest die Seite', gefragt: 'Schau dir diese Zeile an und sag mir, ob die Kündigungsfrist im Vertrag mit der Hausverwaltung Seeblick auch für die zwei Parkplätze gilt' },
  tippt: { zustand: 'tippt', schild: 'Tabelle in Excel' },
  denkt: { zustand: 'denkt', satz: 'Überlegt', gesendet: true },
  handelt: { zustand: 'handelt', satz: 'Klickt auf «Rechnung vom November an die Hausverwaltung Seeblick öffnen»' },
  pause: { zustand: 'pause' },
  einschalten: { zustand: 'fragt', frage: { id: 1, art: 'einschalten' } },
  'einschalten-cloud': { zustand: 'fragt', frage: { id: 1, art: 'einschalten', wolke: true } },
  fremd: { zustand: 'fragt', frage: { id: 4, art: 'fremd', ziel: '', programm: 'chrome', text: 'Offerte Muster AG' } },
  senden: { zustand: 'fragt', frage: { id: 2, art: 'senden', ziel: 'Senden', programm: 'outlook', text: MAIL } },
  loeschen: { zustand: 'fragt', frage: { id: 3, art: 'loeschen', ziel: 'Ordner endgültig löschen', programm: 'explorer', text: '' } },
  schreibt: { zustand: 'antwortet', laeuft: true, antwort: ANTWORT.slice(0, 70) },
  antwort: { zustand: 'antwortet', laeuft: false, antwort: ANTWORT },
  'antwort-chat': { zustand: 'antwortet', laeuft: false, antwort: ANTWORT, faden: 'f', imChat: false },
  'wartet-im-chat': { zustand: 'antwortet', laeuft: false, antwort: 'Der Entwurf an Frau Keller ist bereit.', faden: 'f', imChat: true },
  ungesehen: { zustand: 'antwortet', laeuft: false, antwort: 'Ich sehe nicht, worauf du zeigst.', faden: 'f', imChat: false, hinweis: 'Was du gezeigt hast, blieb auf diesem Computer. Dein Bot sieht es, wenn er hier mit deinem KI-Abo läuft.' },
  misslungen: { zustand: 'antwortet', laeuft: false, antwort: 'Keine Verbindung. Versuch es nochmals.', faden: 'f', imChat: false, fehler: true },
  lang: { zustand: 'antwortet', laeuft: false, antwort: `${ANTWORT}\n\n`.repeat(6) },
  fertig: { zustand: 'meldung', satz: 'Fertig', art: 'gut' },
  gestoppt: { zustand: 'meldung', satz: 'Gestoppt', art: 'info' },
  fehler: { zustand: 'meldung', satz: 'Keine Verbindung zu SPACE Engine.', art: 'fehler' },
};
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const mitGesicht = (s) => ({ ...s, gesicht: gesichtFuer(s) });

app.whenReady().then(async () => {
  fs.mkdirSync(ordner, { recursive: true });
  const f = new BrowserWindow({ width: 720, height: 400, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 2 }, sandbox: true, contextIsolation: true } });
  let fehler = 0;
  f.webContents.on('console-message', (e) => { if (!/insel demo/.test(e.message)) { fehler++; console.log(`Seite: ${e.message}`); } });
  await f.loadFile(path.join(__dirname, '..', '..', 'insel', 'ui', 'insel.html'), { query: { demo: '1' } });
  const js = (code) => f.webContents.executeJavaScript(code);
  const zug = (s) => js(`inselDemo.zug(${JSON.stringify(mitGesicht(s))})`);
  const foto = async (name) => fs.writeFileSync(path.join(ordner, `${name}.png`), (await f.webContents.capturePage()).toPNG());
  await js('inselDemo.lage({}); inselDemo.st.einstellungen.begruesst = true; inselDemo.st.einstellungen.an = true;');
  for (const aussehen of ['dunkel', 'hell']) {
    await f.webContents.insertCSS(`html { background: ${aussehen === 'hell' ? '#aab4c0' : '#5d6b7c'} !important; }`);
    await js(`document.documentElement.dataset.aussehen = '${aussehen === 'hell' ? 'hell' : ''}'; if ('${aussehen}' !== 'hell') delete document.documentElement.dataset.aussehen;`);
    for (const [name, s] of Object.entries(ZUEGE)) {
      await zug(s);
      await warten(650);
      await foto(`${name}-${aussehen}`);
    }
  }

  await js('inselDemo.st.einstellungen.zeigenGesehen = false; document.documentElement.dataset.aussehen = ""');
  for (const name of ['zeigt-hoert', 'tippt']) { await zug(ZUEGE[name]); await warten(650); await foto(`${name}-erstes-mal`); }
  await js('inselDemo.st.lage.zeigenCloud = true');
  for (const name of ['zeigt-hoert', 'tippt']) { await zug({ zustand: 'ruhe' }); await zug(ZUEGE[name]); await warten(650); await foto(`${name}-erstes-mal-cloud`); }
  await js('inselDemo.st.lage.zeigenCloud = false');
  await js('inselDemo.st.einstellungen.zeigenGesehen = true');

  // Every frame of a turn: the row and the island's width
  await zug({ zustand: 'ruhe' });
  await warten(700);
  const folge = [ZUEGE.denkt, ZUEGE.handelt, ZUEGE.senden, { zustand: 'handelt', satz: 'Arbeitet' }, ZUEGE.pause, { zustand: 'handelt', satz: 'Tippt' }, ZUEGE.gefragt, ZUEGE['gefragt-lang'], ZUEGE.schreibt].map(mitGesicht);
  const bilder = await js(`new Promise((fertig) => {
    const folge = ${JSON.stringify(folge)}; const aus = []; let i = 0;
    const lage = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x, r.y, r.width].map((v) => Math.round(v * 10) / 10); };
    const uhr = setInterval(() => { if (i < folge.length) inselDemo.zug(folge[i++]); else { clearInterval(uhr); ende = true; } }, 450);
    let ende = false;
    const bild = () => { aus.push({ i, t: performance.now(), stopp: lage('z-stopp'), insel: lage('insel') }); if (ende) fertig(aus); else requestAnimationFrame(bild); };
    bild();
  })`);
  const ab = bilder.findIndex((b) => b.i >= 1 && Math.abs(b.insel[2] - 440) < 0.2);
  const steht = bilder.slice(ab).filter((b) => b.i >= 2);
  const spann = (w) => Math.max(...w) - Math.min(...w);
  const sprung = Math.max(spann(steht.map((b) => b.stopp[0])), spann(steht.map((b) => b.stopp[1])), spann(steht.map((b) => b.insel[2])));
  console.log(`${steht.length} Bilder, Stopp und Breite bewegen sich höchstens ${sprung.toFixed(1)} px`);
  if (sprung > 0.5) { console.log('NICHT in Ordnung: die Zeile springt'); fehler++; }

  // The answer ends while it stands there: its text neither fades nor moves
  await zug({ ...ZUEGE.antwort, laeuft: true });
  await warten(500);
  const ende = await js(`new Promise((fertig) => {
    const a = document.getElementById('z-antwort'); const aus = []; const t0 = performance.now();
    const bild = () => { const r = a.getBoundingClientRect(); aus.push([+getComputedStyle(a).opacity, r.x, r.y]); if (performance.now() - t0 > 400) fertig(aus); else requestAnimationFrame(bild); };
    inselDemo.zug(${JSON.stringify(mitGesicht(ZUEGE['antwort-chat']))}); bild();
  })`);
  const ruhig = ende.every((b) => b[0] === 1 && Math.abs(b[1] - ende[0][1]) < 0.5 && Math.abs(b[2] - ende[0][2]) < 0.5);
  console.log(`Antwort fertig: ${ruhig ? 'der Text bleibt ruhig stehen' : 'NICHT in Ordnung, der Text flackert'} (${ende.length} Bilder)`);
  if (!ruhig) fehler++;

  // Back to what was there before
  await js("inselDemo.zug({ zustand: 'ruhe', gesicht: 'bereit' })");
  await warten(600);
  console.log(`danach: ${await js('inselDemo.st.modus')}`);
  await js("inselDemo.ansicht('uebersicht')");
  await zug(ZUEGE.denkt);
  await js("inselDemo.modus('kompakt'); inselDemo.ansicht('einstellungen')");
  if ((await js('inselDemo.st.modus')) !== 'zug') { fehler++; console.log('NICHT in Ordnung: etwas anderes liegt über dem Zug'); }
  await zug({ zustand: 'ruhe' });
  await warten(600);
  console.log(`aus der offenen Insel, danach: ${await js('inselDemo.st.modus')}`);
  await foto('danach');

  // «Anpassen»: the sentence on the cloud stands at the switch, only where it applies, and is read whole
  for (const cloud of [false, true]) {
    await js(`Object.assign(inselDemo.st.einstellungen, { steuernFrei: true, zeigenFrei: true }); inselDemo.st.lage.zeigenCloud = ${cloud}; inselDemo.modus('offen'); inselDemo.ansicht('uebersicht'); inselDemo.ansicht('einstellungen'); document.querySelector('.einstellungen [aria-label="Bot am Computer"]').click()`);
    await warten(700);
    const satz = await js(`(() => {
      const p = document.getElementById('e-zeigen-cloud'); if (!p) return null;
      const b = document.querySelector('.einstellungen').getBoundingClientRect(), r = p.getBoundingClientRect(), z = [...document.querySelectorAll('.einstellungen .e-zeile')].at(-1).getBoundingClientRect();
      return { ganz: p.scrollWidth <= p.clientWidth && r.height > 0, drin: z.bottom <= b.bottom + 0.5 };
    })()`);
    if (cloud ? !(satz && satz.ganz && satz.drin) : satz) { fehler++; console.log(`NICHT in Ordnung: Satz zur Cloud beim Schalter (${cloud}): ${JSON.stringify(satz)}`); }
    for (const aussehen of cloud ? ['', 'hell'] : ['']) {
      await js(`document.documentElement.dataset.aussehen = '${aussehen}'`);
      await warten(200);
      await foto(`anpassen${cloud ? '-cloud' : ''}${aussehen ? '-hell' : ''}`);
    }
  }
  console.log(fehler ? `${fehler} Fehler` : 'Bilder in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
