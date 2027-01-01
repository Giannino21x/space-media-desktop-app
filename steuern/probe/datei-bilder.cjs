// A file at the island: pictures of its states (dragged over, lying ready, sent), drawn offscreen, dark and light.
// node steuern/probe/nebenan.cjs steuern/probe/datei-bilder.cjs <folder>
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gesichtFuer } = require('../../insel/zustand');

const ordner = path.resolve(process.argv.at(-1));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-datei-bilder-')));
app.disableHardwareAcceleration();
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const TEAM = ['SPACE Bot', 'Ada', 'Postino', 'Frankie', 'Buchhaltung'].map((name, n) => ({ id: `b${n}`, name, farbe: ['sky', 'emerald', 'amber', 'orange', 'gold'][n], standard: n === 0 }));
const FRAGE = 'Welche Kündigungsfrist steht darin?';
const zug = (s) => `inselDemo.zug(${JSON.stringify({ ...s, gesicht: gesichtFuer(s) })})`;
const weg = "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))";
const BILDER = {
  '1-ziehen': ['inselDemo.zieht(1)'],
  '1-ziehen-drei': ['inselDemo.zieht(3)'],
  '2-bereit': ["inselDemo.dateien([['Mietvertrag Seeblick.pdf', 245000]])"],
  '2-bereit-frage': [`(() => { const e = document.getElementById('q-eingabe'); e.value = '${FRAGE}'; e.dispatchEvent(new Event('input')); })()`],
  '2-bereit-drei': [weg, "(() => { const e = document.getElementById('q-eingabe'); e.value = ''; e.dispatchEvent(new Event('input')); })(); inselDemo.dateien([['Mietvertrag Seeblick.pdf', 245000], ['Nachtrag Parkplätze.docx', 38000], ['Nebenkosten 2026.xlsx', 1300000]])"],
  '2-bereit-zuviel': [weg, "inselDemo.dateien(Array.from({ length: 23 }, (_, i) => [`Beleg ${i + 1}.pdf`, 52000]))"],
  '2-bereit-alle': ["document.querySelector('.anhang.mehr').click()"],
  '2-bereit-zugross': [weg, "inselDemo.dateien([['Mietvertrag Seeblick.pdf', 245000], ['Rundgang.mp4', 14900000]])"],
  '3-gesendet': [weg, zug({ zustand: 'denkt', satz: 'Liest Mietvertrag Seeblick.pdf', gesendet: true, gefragt: FRAGE, dateien: ['Mietvertrag Seeblick.pdf'] })],
  '3-gesendet-viele': [zug({ zustand: 'denkt', satz: 'Liest Beleg 3.pdf', gesendet: true, gefragt: 'Rechne die Belege zusammen', dateien: Array.from({ length: 20 }, (_, i) => `Beleg ${i + 1}.pdf`) })],
  '3-antwort': [zug({ zustand: 'antwortet', laeuft: false, gefragt: FRAGE, dateien: ['Mietvertrag Seeblick.pdf'], antwort: 'Drei Monate, immer auf Ende eines Monats.\n\nFür die Parkplätze gilt dieselbe Frist.', faden: 'f', imChat: false })],
  '4-nachfragen': ["inselDemo.dateien([['Nachtrag Parkplätze.docx', 38000]])"],
  '4-waehrend': [zug({ zustand: 'denkt', satz: 'Vergleicht die Fristen', gesendet: true, gefragt: FRAGE, dateien: ['Mietvertrag Seeblick.pdf'] })],
  '4-waehrend-ziehen': ["(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'x.pdf')); window.zieh = (t) => document.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: d })); zieh('dragenter'); })()"],
  '5-zurueck': ["zieh('dragleave')", zug({ zustand: 'ruhe' }), "inselDemo.dateienStand({ runde: 1, dateien: [{ kennung: 'a', name: 'Mietvertrag Seeblick.pdf', groesse: 245000 }], text: 'Welche Kündigungsfrist steht darin?', satz: 'Keine Verbindung. Prüfe dein Internet und versuch es nochmals.' })"],
  '5-weg': ["inselDemo.dateienStand({ runde: 2, dateien: [], verworfen: true, satz: 'Die Dateien liegen nicht mehr bereit. Leg sie nochmals ab.' })"],
  '5-mail-zu-gross': ["inselDemo.dateienStand({ runde: 2, dateien: [{ kennung: 'a', name: 'Plan.pdf', groesse: 5e6 }] })", "document.getElementById('q-mail').click()"],
  '5-einzeln': ["inselDemo.dateienStand({ runde: 2, dateien: [{ kennung: 'a', name: 'Mietvertrag Seeblick.pdf', groesse: 5e4 }], text: 'Frist?', satz: 'Hier geht eine Datei aufs Mal. Deine Frage steht noch im Feld.', alt: true })"],
};

// Contrast of the bots to choose from and of the empty field against what lies under them, from the page's own colours
const KONTRAST = `(() => {
  const zahlen = (c) => { const z = c.match(/[\\d.]+/g).map(Number); return z.length < 4 ? [...z, 1] : z; };
  const grund = (el) => {
    const lagen = [];
    for (let e = el; e; e = e.parentElement) lagen.unshift(zahlen(getComputedStyle(e).backgroundColor));
    return lagen.reduce((g, [r, gr, b, a]) => [r, gr, b].map((v, i) => g[i] * (1 - a) + v * a), [128, 128, 128]);
  };
  const hell = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const kontrast = (el, farbe) => { const [a, b] = [hell(zahlen(farbe).slice(0, 3)), hell(grund(el))]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const feld = document.getElementById('q-eingabe');
  const bots = [...document.querySelectorAll('.frage-bots button')].map((b) => kontrast(b, getComputedStyle(b).color));
  return { bots: Math.min(...bots), leer: kontrast(feld, getComputedStyle(feld, '::placeholder').color) };
})()`;

app.whenReady().then(async () => {
  fs.mkdirSync(ordner, { recursive: true });
  let fehler = 0;
  app.on('window-all-closed', () => {});
  for (const aussehen of ['dunkel', 'hell']) {
    const f = new BrowserWindow({ width: 720, height: 400, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 2 }, sandbox: true, contextIsolation: true } });
    f.webContents.on('console-message', (e) => { if (!/insel demo/.test(e.message)) { fehler++; console.log(`Seite: ${e.message}`); } });
    await f.loadFile(path.join(__dirname, '..', '..', 'insel', 'ui', 'insel.html'), { query: { demo: '1' } });
    const js = (code) => f.webContents.executeJavaScript(`${code}; 0`);
    await f.webContents.insertCSS(`html { background: ${aussehen === 'hell' ? '#aab4c0' : '#5d6b7c'} !important; }`);
    if (aussehen === 'hell') await js("document.documentElement.dataset.aussehen = 'hell'");
    await js("document.documentElement.setAttribute('data-dateien', ''); 0");
    await js(`Object.assign(inselDemo.st.einstellungen, { begruesst: true, an: true, antwortHier: true, dateienHier: true }); inselDemo.lage({ team: ${JSON.stringify(TEAM)}, aktiverBot: { id: 'b1' } })`);
    for (const [name, taten] of Object.entries(BILDER)) {
      for (const t of taten) { await js(t); await warten(700); }
      fs.writeFileSync(path.join(ordner, `${name}-${aussehen}.png`), (await f.webContents.capturePage()).toPNG());
      if (name !== '2-bereit') continue;
      const k = await f.webContents.executeJavaScript(KONTRAST);
      if (!(k.bots >= 4.5 && k.leer >= 4.5)) fehler++;
      console.log(`${aussehen}: Bots ${k.bots.toFixed(2)} zu 1, leeres Feld ${k.leer.toFixed(2)} zu 1`);
    }
  }
  console.log(fehler ? `${fehler} Fehler` : `Bilder in ${ordner}`);
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
