// What she says while dictating, in the card of the pet and of the pill, in the real page at one display scale: a sentence
// of 40 words spoken fast, piece by piece as the service sends it. At every moment the newest word is in sight, what is firm
// never moves in its line, the card grows to three lines and then rolls. Then every other text of the two windows: the
// longest messages, the tooltip, the menu; nothing is cut off. No sound and no microphone: the pages run without the app.
// node steuern/probe/nebenan.cjs --sekunden 60 steuern/probe/diktat-zeile.cjs <folder> <100|125|150>
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFoto } = require('./foto.cjs');

const [ordner, prozent = '125'] = process.argv.slice(2);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-zeile-')));
app.commandLine.appendSwitch('force-device-scale-factor', String(Number(prozent) / 100));
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const SATZ = 'Kannst du bitte die Offerte für die Hausverwaltung Seeblick nochmals anschauen, die Kündigungsfrist für beide Parkplätze herausschreiben, den Betrag mit der Rechnung vom November vergleichen und mir bis morgen um zehn Uhr einen Entwurf für die Antwort an Frau Brunner schicken';
const FEHLER = 'Notiz gespeichert, aber noch nicht verarbeitet. Bitte in SPACE Engine unter Sitzungen öffnen. Dein Mikrofon ist in den Einstellungen von Windows für diese App gesperrt.';
const UI = path.join(__dirname, '..', '..', 'insel', 'ui');
let fehler = 0;
const aufnehmen = createFoto(); // one new try for both windows together
const pruefen = (satz, ok, mehr = '') => { if (!ok) fehler++; console.log(`${ok ? 'ok  ' : 'FEHLT'} ${prozent} % ${satz}${ok ? '' : ` ${mehr}`}`); };

/** The pieces: a new word every 170 ms (almost 6 a second), the newest heard wrongly at first */
const stuecke = SATZ.split(' ').flatMap((w, n, alle) => { const vor = alle.slice(0, n).join(' '); return [`${vor} ${w.slice(0, Math.max(1, Math.ceil(w.length / 2)))}`.trim(), `${vor} ${w}`.trim()]; });

/** In the page: speaks the pieces and looks every frame. */
async function sprechen(teile, zeigen) {
  const karte = document.querySelector('.sprech').parentElement;
  const text = document.getElementById('sprech-text');
  const fund = new Set(); const orte = new Map(); const zeilen = [];
  let verdeckt = 0; let laengste = 0; let laeuft = true;
  const wortKasten = (knoten, a, b) => { const r = document.createRange(); r.setStart(knoten, a); r.setEnd(knoten, b); return r.getClientRects(); };
  const schauen = () => {
    if (!laeuft) return;
    const clip = document.querySelector('.sprech').getBoundingClientRect();
    const letzter = [document.getElementById('lz-neu'), document.getElementById('lz-stabil')].map((e) => e.firstChild).find((k) => k && k.data.trim());
    if (letzter) {
      const q = [...wortKasten(letzter, letzter.data.trimEnd().length - 1, letzter.data.trimEnd().length)].at(-1);
      // under its line there are 4 px of nothing
      if (q && (q.bottom - 4 > clip.bottom || q.top < clip.top - 1)) { if (!verdeckt) verdeckt = performance.now(); laengste = Math.max(laengste, performance.now() - verdeckt); } else verdeckt = 0;
      if (q && (q.right > clip.right + 0.6 || q.left < clip.left - 0.6)) fund.add('das neueste Wort ragt seitlich hinaus');
      const k = karte.getBoundingClientRect();
      if (k.left < 0 || k.top < 0 || k.right > innerWidth + 1 || k.bottom > innerHeight + 1) fund.add('die Karte ragt aus dem Fenster');
    }
    const fest = document.getElementById('lz-stabil').firstChild;
    if (fest) {
      const oben = text.getBoundingClientRect();
      let i = 0;
      for (const w of fest.data.split(' ')) {
        if (w) { const q = wortKasten(fest, i, i + 1)[0]; if (q) { const ort = [Math.round((q.left - oben.left)), Math.round((q.top - oben.top))].join('/'); const war = orte.get(i); if (war && war !== ort) fund.add(`ein festes Wort springt: «${w}» ${war} → ${ort}`); orte.set(i, ort); } }
        i += w.length + 1;
      }
    }
    requestAnimationFrame(schauen);
  };
  requestAnimationFrame(schauen);
  for (const [n, t] of teile.entries()) {
    zeigen(t);
    await new Promise((r) => setTimeout(r, 85));
    const h = Math.round(document.querySelector('.sprech').getBoundingClientRect().height / 19);
    if (n % 4 === 3) zeilen.push(h);
  }
  await new Promise((r) => setTimeout(r, 300));
  laeuft = false;
  return { fund: [...fund], laengste: Math.round(laengste), zeilen, ganz: text.textContent, festeWorte: orte.size, kopf: (document.querySelector('.p-wer') || document.getElementById('p-text')).textContent };
}

/** In the page: which text is cut off by its box or by the window. */
function abgeschnitten() {
  const fund = [];
  const lauf = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let texte = 0;
  for (let n = lauf.nextNode(); n; n = lauf.nextNode()) {
    if (!n.data.trim() || n.parentElement.closest('.sr-only, script')) continue;
    let da = true;
    for (let e = n.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) da = false; }
    if (!da) continue;
    texte++;
    const r = document.createRange(); r.selectNodeContents(n);
    const karte = n.parentElement.closest('.pille, .kapsel, .tipp, .blase, .menue').getBoundingClientRect();
    for (const q of r.getClientRects()) if (q.left < Math.max(0, karte.left) - 0.6 || q.top < Math.max(0, karte.top) - 0.6 || q.right > Math.min(innerWidth, karte.right) + 0.6 || q.bottom > Math.min(innerHeight, karte.bottom) + 0.6) { fund.push(`«${n.data.trim().slice(0, 30)}» ${[q.left, q.top, q.right, q.bottom].map(Math.round)} in ${[karte.left, karte.top, karte.right, karte.bottom].map(Math.round)}`); break; }
  }
  return { fund, texte };
}

const FENSTER = {
  pet: {
    b: 400, h: 300,
    hoert: "petDemo.z.diktat = 'hoert'; petDemo.pilleLook('hoert')", freihand: "petDemo.pilleLook('freihand')", denkt: "petDemo.pilleLook('denkt')", zeigen: '(t) => petDemo.live(t)',
    aus: "petDemo.z.diktat = 'aus'; petDemo.pilleLook('aus')",
    texte: {
      Meldung: [`petDemo.pilleLook('meldung', { text: ${JSON.stringify(FEHLER)}, art: 'fehler' })`],
      Tooltip: ["petDemo.pilleLook('aus')", "document.getElementById('tipp').textContent = 'Maximiliane-Alexandra Mü · Heute 12480 Wörter · Level 5 · 128 Tage'; document.getElementById('tipp').classList.add('an'); window.dispatchEvent(new Event('resize')); petDemo.pilleLook('aus')"],
      Menü: ["document.getElementById('tipp').classList.remove('an'); for (const e of document.querySelectorAll('.m-eintrag')) e.hidden = false; petDemo.z.tooltip = 'Maximiliane-Alexandra Mü · Heute 12480 Wörter · Level 5 · 128 Tage'; petDemo.menueOeffnen('ganz')"],
      Name: ["document.querySelector('[data-aktion=\"name\"]').click()"],
    },
  },
  pille: {
    b: 520, h: 170,
    hoert: "pilleDemo.look('live')", freihand: "pilleDemo.look('freihand')", denkt: "pilleDemo.look('denkt')", zeigen: '(t) => pilleDemo.live(t)', aus: "pilleDemo.look('ruhe')",
    texte: {
      Meldung: [`pilleDemo.meldung(${JSON.stringify(FEHLER)}, 'fehler', 9000)`],
      Hinweis: ["pilleDemo.meldung('Kopiert · Strg+V zum Einfügen', 'info', 9000)"],
    },
  },
};

app.whenReady().then(async () => {
  fs.mkdirSync(ordner, { recursive: true });
  await Promise.all(Object.entries(FENSTER).map(async ([name, f]) => {
    const w = new BrowserWindow({ width: f.b, height: f.h, show: false, frame: false, transparent: true, resizable: false, focusable: false, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    w.webContents.on('console-message', (e) => { if (!/demo\]/.test(e.message)) { fehler++; console.log(`Seite ${name}: ${e.message}`); } });
    await w.loadFile(path.join(UI, `${name}.html`), { query: { demo: '1' } });
    w.showInactive();
    const js = (code) => w.webContents.executeJavaScript(code);
    await w.webContents.insertCSS('html { background: #5d6b7c !important; }');
    const foto = async (was) => fs.writeFileSync(path.join(ordner, `${name}-${was}-${prozent}.png`), await aufnehmen(w.webContents, `${name}-${was}`));
    await warten(500);
    await js(`${f.hoert}; 0`);
    await warten(400);
    await foto('0-ohne-text');
    const lauf = js(`(${sprechen})(${JSON.stringify(stuecke)}, ${f.zeigen})`);
    for (let n = 1; n <= 5; n++) { await warten(n === 1 ? 700 : 1250); await foto(`${n}-spricht`); }
    const e = await lauf;
    pruefen(`${name}: 40 Wörter schnell, das neueste Wort ist immer zu sehen (höchstens ${e.laengste} ms im Schub)`, e.laengste <= 160, String(e.laengste));
    pruefen(`${name}: feste Wörter bleiben an ihrem Platz (${e.festeWorte})`, !e.fund.length && e.festeWorte >= 38, e.fund.slice(0, 3).join(' | '));
    pruefen(`${name}: der ganze Satz steht da, wächst auf drei Zeilen und nie zurück`, e.ganz === SATZ && e.zeilen.at(-1) === 3 && e.zeilen.every((z, n) => n === 0 || z >= e.zeilen[n - 1]), JSON.stringify(e.zeilen));
    pruefen(`${name}: die Kopfzeile sagt, wer zuhört`, e.kopf === 'Diktiert mit SPACE Bot', e.kopf);
    await js(`${f.freihand}; 0`); await warten(400); await foto('6-freihand');
    await js(`${f.denkt}; 0`); await warten(400); await foto('7-schreibt');
    const e2 = await js("({ lose: document.getElementById('lz-neu').textContent, fest: document.getElementById('lz-stabil').textContent, kopf: (document.querySelector('.p-wer') || document.getElementById('p-text')).textContent })");
    await js(`${f.aus}; 0`); await warten(400);
    pruefen(`${name}: nach dem Sprechen ist kein Wort mehr vorläufig`, e2.lose === '' && e2.fest === SATZ && /schreibt/.test(e2.kopf), JSON.stringify(e2));
    pruefen(`${name}: danach ist die Karte weg`, await js("!document.querySelector('[data-text]')"));
    for (const [was, taten] of Object.entries(f.texte)) {
      for (const t of taten) { await js(`${t}; 0`); await warten(450); }
      const a = await js(`(${abgeschnitten})()`);
      pruefen(`${name}: ${was} steht ganz da (${a.texte})`, a.texte > 0 && !a.fund.length, a.fund.join(' | '));
      await foto(was.toLowerCase().replace('ü', 'ue'));
    }
  }));
  console.log(fehler ? `${fehler} Fehler` : 'Diktat-Zeile in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
