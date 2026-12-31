// Nothing at the island swings from side to side (Giannino: the notice at the top «wackelt links-rechts» when «Computer
// steuern» goes on or off). The real page in a real window: every frame notes where the island's two edges, the notice's
// words and the face are. Each may move once, towards its place, and never beyond it and back.
// node steuern/probe/nebenan.cjs --sekunden 60 steuern/probe/ruhig-lauf.cjs [<100|125|150>]
// SPACE_RUHIG_UI=<folder> looks at the pages of another version.
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AUS, standFuerInsel } = require('../../insel/stand');
const { gesichtFuer } = require('../../insel/zustand');

const prozent = process.argv[process.argv.findIndex((a) => a.endsWith('ruhig-lauf.cjs')) + 1] || '125';
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-ruhig-')));
app.commandLine.appendSwitch('force-device-scale-factor', String(Number(prozent) / 100));
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { if (!ok) fehler++; console.log(`${ok ? 'ok  ' : 'FEHLT'} ${prozent} % ${satz}`); };

const ERLAUBT = 0.5; // px back: less than half a pixel is rounding, nobody sees it
const BEREIT = standFuerInsel({ ok: true, status: 200, daten: { bereit: true, titel: 'Bereit', satz: 'Sag mir, was ich am Computer tun soll, zum Beispiel:', beispiel: 'Öffne den Rechner' } });
const NEIN = standFuerInsel({ ok: true, status: 200, daten: { bereit: false, satz: 'Dein Claude-Konto ist am Limit bis 28. September, 14:30 Uhr. Mit «SPACE Engine» geht es.' } });
const zug = (s) => `inselDemo.zug(${JSON.stringify({ ...s, gesicht: gesichtFuer(s) })})`;
// Pages before 1.0.26 have no `stand`: the same notice through `hinweis`
const stand = (d) => `(inselDemo.stand || ((d) => inselDemo.hinweis(d.titel, d.satz, d.wash, d.beispiel ? [[d.beispiel, () => {}, 'haupt']] : [])))(${JSON.stringify(d)})`;
const FRAGE = zug({ zustand: 'fragt', frage: { id: 1, art: 'einschalten' } });
const FAELLE = {
  'an, die Insel war zu': [[stand(BEREIT), 1300]],
  'aus, gleich danach': [[stand(AUS), 1300]],
  'die Meldung geht von selbst': [['0', 3200]],
  'zum ersten Mal: Frage, dann bereit': [[FRAGE, 900], [zug({ zustand: 'ruhe' }), 60], [stand(BEREIT), 1300]],
  'schnell aus, an, aus': [[stand(AUS), 250], [stand(BEREIT), 250], [stand(AUS), 250], [stand(NEIN), 1300]],
};

/** In the page: looks every frame until `window.ruhigStopp` */
function schauen() {
  const reihen = { 'linker Rand': [], 'rechter Rand': [], Titel: [], Satz: [], Gesicht: [] };
  const da = (id, wo) => { const e = document.getElementById(id); return document.getElementById('insel').dataset.modus === 'offen' && +getComputedStyle(e.closest(wo)).opacity > 0.05 ? e.getBoundingClientRect() : null; };
  window.ruhigStopp = false;
  window.ruhig = reihen;
  let bild = 0;
  (function weiter() {
    if (window.ruhigStopp) return;
    bild++;
    const i = document.getElementById('insel').getBoundingClientRect();
    if (i.height > 1) { reihen['linker Rand'].push([bild, i.left]); reihen['rechter Rand'].push([bild, i.right]); }
    const t = da('h-titel', '.ansicht'); if (t && t.width) reihen.Titel.push([bild, t.left]);
    const s = da('h-text', '.ansicht'); if (s && s.width) reihen.Satz.push([bild, s.left]);
    const g = da('gesicht-gross', '.offen'); if (g && document.getElementById('gesicht-gross').style.opacity !== '0') reihen.Gesicht.push([bild, g.left + g.width / 2]);
    requestAnimationFrame(weiter);
  })();
}

/** How far it went back again after it had moved: the largest swing against the way it came. A new target may turn it once. */
function zurueck(reihe) {
  let hoch = -Infinity; let tief = Infinity; let hochNachTief = 0; let tiefNachHoch = 0;
  for (const [, x] of reihe) {
    hoch = Math.max(hoch, x); tief = Math.min(tief, x);
    tiefNachHoch = Math.max(tiefNachHoch, hoch - x); hochNachTief = Math.max(hochNachTief, x - tief);
  }
  return Math.round(Math.min(tiefNachHoch, hochNachTief) * 10) / 10;
}

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 720, height: 400, show: false, frame: false, transparent: true, resizable: false, focusable: false, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
  await w.loadFile(path.join(process.env.SPACE_RUHIG_UI || path.join(__dirname, '..', '..', 'insel', 'ui'), 'insel.html'), { query: { demo: '1' } });
  w.showInactive();
  const js = (code) => w.webContents.executeJavaScript(code);
  await js('Object.assign(inselDemo.st.einstellungen, { begruesst: false, steuernFrei: true, an: true, diktat: true }); inselDemo.lage({ team: [{ id: "b0", name: "SPACE Bot", farbe: "sky", standard: true }] }); 0');
  await warten(1500);
  await js("inselDemo.modus('versteckt'); 0"); await warten(600);
  for (const [name, taten] of Object.entries(FAELLE)) {
    // Each step has its own target: between two steps it may turn, within one never
    const schlimm = {}; let bilder = 0;
    for (const [tat, ms] of taten) {
      await js(`(${schauen})(); ${tat}; 0`);
      await warten(ms);
      const r = await js('window.ruhigStopp = true; window.ruhig');
      bilder += r['linker Rand'].length;
      for (const [was, reihe] of Object.entries(r)) { const z = zurueck(reihe); if (z > (schlimm[was] || 0)) schlimm[was] = z; }
      await warten(20);
    }
    const rot = Object.entries(schlimm).filter(([, z]) => z > ERLAUBT);
    pruefen(`${name} (${bilder} Bilder): ${rot.length ? rot.map(([was, z]) => `${was} schwingt ${z} px zurück`).join(', ') : 'nichts schwingt'}`, bilder > 30 && !rot.length);
  }
  console.log(fehler ? `${fehler} Fehler` : 'Oben steht alles ruhig.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
