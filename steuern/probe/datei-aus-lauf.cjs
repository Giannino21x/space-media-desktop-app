// Files with a question are built and not switched on (DATEIEN_AN in main.js): until then the island has to behave as it did
// before. The same steps in its page, and what is to be seen after each: the view, every visible text, height and calls.
// node steuern/probe/nebenan.cjs steuern/probe/datei-aus-lauf.cjs [<insel/ui of an earlier version>]
//   with a folder: both pages do the same steps and must give the same; without: Escape right after a turn and a lost file
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

const UI = path.join(__dirname, '..', '..', 'insel', 'ui');
const frueher = process.argv[process.argv.findIndex((a) => a.endsWith('datei-aus-lauf.cjs')) + 1];
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const zug = (s) => `inselDemo.zug(${JSON.stringify({ gesicht: 'ruhe', ...s })})`;
const esc = "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))";
const klick = (id) => `document.getElementById('${id}').click()`;
const TEAM = ['SPACE Bot', 'Ada', 'Postino'].map((name, n) => ({ id: `b${n}`, name, farbe: 'sky', standard: n === 0 }));
const ANTWORT = { zustand: 'antwortet', laeuft: false, gefragt: 'Welche Frist?', antwort: 'Drei Monate.', faden: 'f', imChat: true };
// [name, what happens, ms until it is looked at]
const SCHRITTE = [
  ['Übersicht', [`inselDemo.lage(${JSON.stringify({ team: TEAM })})`, "inselDemo.ansicht('uebersicht')"], 700],
  ['Fragen', ["inselDemo.ansicht('fragen')", "document.getElementById('q-eingabe').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))"], 700],
  ['Zug denkt', [zug({ zustand: 'denkt', satz: 'Denkt nach', gefragt: 'Welche Frist?', zug: 1 })], 700],
  ['Zug antwortet', [zug({ ...ANTWORT, zug: 1 })], 700],
  ['Esc im Zug', [esc], 100],
  ['Zug zu Ende', [zug({ zustand: 'ruhe' })], 100],
  ['Esc gleich danach', [esc], 700],
  ['Ablage', ["inselDemo.ansicht('ablage')"], 700],
  ['Datei', ["void inselDemo.datei('Mietvertrag.pdf')"], 4200],
  ['Mail', [klick('d-mail')], 700],
  ['Mail zurück', [klick('m-zurueck')], 700],
  ['Esc bei der Datei', [esc], 700],
  ['nochmals Datei', ["inselDemo.ansicht('ablage')", "void inselDemo.datei('Mietvertrag.pdf')"], 4200],
  ['Im Chat fragen', [klick('d-chat')], 700],
];
const sehen = `(() => { const i = document.getElementById('insel'); const t = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const e = w.currentNode.parentElement; const s = w.currentNode.textContent.trim(); if (s && !['SCRIPT', 'STYLE'].includes(e.tagName) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) t.push(s); }
  const stil = ['.zug', '.kompakt-gesicht', '.zone-text', '.zone-text .titel', '#q-hinweis', '.frage-bots button', '#q-eingabe', '#z-eingabe'].map((q) => { const e = document.querySelector(q); if (!e || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return [q]; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return [q, c.color, c.fontSize, c.padding, getComputedStyle(e, '::placeholder').color, r.x, r.y, r.height]; });
  return JSON.stringify({ stil, karte: getComputedStyle(document.getElementById('clip'), '::before').display === 'none' || getComputedStyle(document.getElementById('clip'), '::before').content === 'none', modus: i.dataset.modus, ansicht: inselDemo.st.ansicht, hoehe: Math.round(i.getBoundingClientRect().height), t }); })()`;

/** The same, and a place within one pixel */
const gleichWie = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1 : Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => gleichWie(x, b[i])) : a === b || JSON.stringify(a) === JSON.stringify(b));

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  let fehler = 0;
  const pruefe = (ok, was) => { if (!ok) fehler++; console.log(`${ok ? 'ok  ' : 'ROT '} ${was}`); };
  const oeffnen = async (ordner) => {
    const rufe = [];
    const w = new BrowserWindow({ width: 720, height: 400, show: false, frame: false, webPreferences: { backgroundThrottling: false } });
    w.webContents.on('console-message', (e) => { const m = /\[insel demo\] (\S+) ?(.*)/.exec(e.message); if (!m) { if (e.level === 'error') rufe.push(`FEHLER ${e.message}`); return; } if (!['flaechen'].includes(m[1])) rufe.push(`${m[1]} ${m[2]}`.trim()); });
    await w.loadFile(path.join(ordner, 'insel.html'), { query: { demo: '1' } });
    w.showInactive();
    await w.webContents.executeJavaScript('Object.assign(inselDemo.st.einstellungen, { an: true, begruesst: true, antwortHier: true }); 0');
    await warten(800);
    return { js: (c) => w.webContents.executeJavaScript(`${c}; 0`), hoehe: () => w.webContents.executeJavaScript("document.getElementById('insel').getBoundingClientRect().height"), sehen: () => w.webContents.executeJavaScript(sehen), rufe };
  };
  const lauf = async (ordner) => {
    const s = await oeffnen(ordner);
    const spur = {};
    for (const [name, taten, ms] of SCHRITTE) {
      s.rufe.length = 0;
      for (const t of taten) await s.js(t);
      await warten(ms);
      // The height springs: read it when it no longer moves
      for (let n = 0, h = null, steht = 0; ms > 100 && n < 60 && steht < 4; n++) { const jetzt = await s.hoehe(); steht = jetzt === h ? steht + 1 : 0; h = jetzt; await warten(60); }
      spur[name] = {  ...JSON.parse(await s.sehen()), rufe: [...s.rufe] };
      if (ms <= 100) { delete spur[name].stil; delete spur[name].hoehe; } // still moving
    }
    return spur;
  };
  const [neu, alt] = await Promise.all([lauf(UI), frueher ? lauf(path.resolve(frueher)) : null]);
  pruefe(neu['Zug zu Ende'].modus === 'offen', 'nach dem Zug steht die Insel offen');
  pruefe(neu['Esc gleich danach'].modus === 'kompakt', 'Esc gleich nach dem Zug schliesst sie sofort');
  if (alt) for (const [name] of SCHRITTE) {
    const anders = Object.keys(neu[name]).filter((k) => !gleichWie(neu[name][k], alt[name][k]));
    const gleich = !anders.length;
    pruefe(gleich, `wie früher: ${name}`);
    for (const k of anders) console.log(`  ${k}\n    jetzt  ${JSON.stringify(neu[name][k])}\n    früher ${JSON.stringify(alt[name][k])}`);
  }
  // Switched on: discarded while a file is still being read
  const s = await oeffnen(UI);
  await s.js("document.documentElement.setAttribute('data-dateien', ''); inselDemo.ansicht('fragen')");
  await s.js("inselDemo.st.liest = [{ name: 'Vertrag.pdf', groesse: 5, runde: 0 }]; inselDemo.dateienStand({ runde: 1, dateien: [] })");
  await warten(300);
  pruefe(JSON.parse(await s.sehen()).t.some((x) => /«Vertrag\.pdf» liegt nicht mehr bereit/.test(x)), 'verworfen, während sie gelesen wird: ein Satz sagt es');
  console.log(fehler ? `${fehler} Fehler` : 'Ausgeschaltet wie früher.');
  app.exit(fehler ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
