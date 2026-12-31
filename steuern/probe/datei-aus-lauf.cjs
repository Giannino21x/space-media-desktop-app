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
// [name, what happens, ms until it is looked at, or the state it is looked at in (at once: the next step comes right after)]
const SCHRITTE = [
  ['Übersicht', [`inselDemo.lage(${JSON.stringify({ team: TEAM })})`, "inselDemo.ansicht('uebersicht')"], 700],
  ['Fragen', ["inselDemo.ansicht('fragen')", "document.getElementById('q-eingabe').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))"], 700],
  ['Zug denkt', [zug({ zustand: 'denkt', satz: 'Denkt nach', gefragt: 'Welche Frist?', zug: 1 })], 700],
  ['Zug antwortet', [zug({ ...ANTWORT, zug: 1 })], 700],
  ['Esc im Zug', [esc], (s) => s.rufe.length > 0],
  ['Zug zu Ende', [zug({ zustand: 'ruhe' })], (s) => s.modus !== 'zug'],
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
  const jetzt = async (s) => ({ ...JSON.parse(await s.sehen()), rufe: [...s.rufe] });
  /** As soon as `da` holds and nothing visible changes any more; after three seconds what is there then, and the check says so */
  const sobald = async (s, da) => {
    let letztes = '';
    for (const ende = Date.now() + 3000; ; await warten(30)) {
      const b = await jetzt(s);
      const bild = JSON.stringify([b.modus, b.ansicht, b.t, b.rufe]);
      if ((da(b) && bild === letztes) || Date.now() > ende) return b;
      letztes = bild;
    }
  };
  const lauf = async (ordner) => {
    const s = await oeffnen(ordner);
    const spur = {};
    for (const [name, taten, ms] of SCHRITTE) {
      s.rufe.length = 0;
      for (const t of taten) await s.js(t);
      if (typeof ms === 'function') { spur[name] = await sobald(s, ms); delete spur[name].stil; delete spur[name].hoehe; continue; } // still moving
      await warten(ms);
      // The height springs: read it when it no longer moves
      for (let n = 0, h = null, steht = 0; n < 60 && steht < 4; n++) { const hoch = await s.hoehe(); steht = hoch === h ? steht + 1 : 0; h = hoch; await warten(60); }
      spur[name] = await jetzt(s);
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
  // The sentence about a file the chat never got: not over what she types, not over a turn, then it comes
  const h = await oeffnen(UI);
  const da = async () => { const b = JSON.parse(await h.sehen()); return b.t.some((x) => /liegt nicht mehr bereit/.test(x)); };
  await h.js("inselDemo.ansicht('fragen')");
  await h.js("inselDemo.stand({ titel: 'Nicht mehr bereit', satz: 'Die Datei für den Chat liegt nicht mehr bereit. Leg sie nochmals ab.', wash: 'bernstein', ms: 12000, wartet: true })");
  await warten(1500);
  pruefe(!(await da()) && (await jetzt(h)).ansicht === 'fragen', 'der Satz zur Datei für den Chat kommt nicht über das Feld');
  await h.js(zug({ zustand: 'denkt', satz: 'Denkt nach', gefragt: 'Welche Frist?', zug: 1 }));
  await warten(1500);
  pruefe(!(await da()), 'und nicht über einen Zug');
  await h.js(zug({ zustand: 'ruhe' }));
  await h.js("inselDemo.ansicht('uebersicht')");
  let kam = false;
  for (const ende = Date.now() + 5000; !kam && Date.now() < ende; await warten(100)) kam = await da();
  pruefe(kam, 'danach steht er da');
  // Half a minute after it happened it says nothing any more: her field was open all the time (its clock is moved, nobody waits)
  const spaet = await oeffnen(UI);
  await spaet.js("inselDemo.ansicht('fragen')");
  await spaet.js("inselDemo.stand({ titel: 'Nicht mehr bereit', satz: 'Die Datei für den Chat liegt nicht mehr bereit. Leg sie nochmals ab.', wash: 'bernstein', ms: 12000, wartet: true })");
  await spaet.js('{ const echt = Date.now; Date.now = () => echt.call(Date) + 31000; }');
  await spaet.js("inselDemo.ansicht('uebersicht')");
  let doch = false;
  for (const ende = Date.now() + 3000; !doch && Date.now() < ende; await warten(100)) doch = JSON.parse(await spaet.sehen()).t.some((x) => /liegt nicht mehr bereit/.test(x));
  pruefe(!doch, 'nach einer halben Minute kommt der Satz nicht mehr');
  // Switched on: discarded while a file is still being read
  const s = await oeffnen(UI);
  await s.js("document.documentElement.setAttribute('data-dateien', ''); inselDemo.ansicht('fragen')");
  await s.js("inselDemo.st.liest = [{ name: 'Vertrag.pdf', groesse: 5, runde: 0 }]; inselDemo.dateienStand({ runde: 1, dateien: [] })");
  await warten(300);
  pruefe(JSON.parse(await s.sehen()).t.some((x) => /«Vertrag\.pdf» liegt nicht mehr bereit/.test(x)), 'verworfen, während sie gelesen wird: ein Satz sagt es');
  console.log(fehler ? `${fehler} Fehler` : 'Ausgeschaltet wie früher.');
  app.exit(fehler ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(1); });
