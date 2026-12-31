// Where does the dictated text go? The real helper («schreibmarke») against windows of our own on the invisible desktop, at
// one scale: Windows' edit field, a rich text field, the same in a window that Windows enlarges, and text fields of a web
// page (Electron). Each window knows itself where its caret stands; printed is the distance in pixels. Then: a program that
// does not answer (under 150 ms), nothing gets activated, and what the question costs a large web page.
// node steuern/probe/nebenan.cjs --sekunden 60 steuern/probe/marke-lauf.cjs <100|125|150>
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { starten } = require('./starten.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, screen } = require('electron');
const { createHelfer, helferPfad } = require('../helfer');
const { ARTEN, QUELLEN } = require('../../insel/marke');
const { blinkOrt } = require('./blinken.cjs');
const { endpunkt, kleinesPet } = require('./wurf-teil.cjs');

const prozent = Number(process.argv[2] || 125);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-marke-')));
app.commandLine.appendSwitch('force-device-scale-factor', String(prozent / 100));
app.on('window-all-closed', () => {});
const warten = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${prozent} % ${satz}`); if (!ok) fehler++; };
const enden = [];
// Every raw answer of the real helper: a place and fixed words, never text, a title or the name of a program
let antworten = 0;
let fremd = 0;
const nurOrt = (o) => {
  antworten++;
  const gut = o === null || (Object.keys(o).sort().join() === 'art,hoehe,quelle,x,y' && [o.x, o.y, o.hoehe].every(Number.isInteger) && ARTEN.includes(o.art) && ['', ...QUELLEN].includes(o.quelle));
  if (!gut) fremd++;
};

const WPF = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'WPF');
function nativ(art) {
  const exe = art === 'text'
    ? bauen('nurtext.exe', ['Nurtext.cs'], [`/lib:${WPF}`, '/r:UIAutomationProvider.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll'])
    : art === 'wpf' ? bauen('textfenster.exe', ['Textfenster.cs'], [`/lib:${WPF}`, '/r:PresentationFramework.dll', '/r:PresentationCore.dll', '/r:WindowsBase.dll', '/r:System.Xaml.dll'])
    : bauen('markenfenster.exe', ['Markenfenster.cs']);
  const kind = starten(exe, [String(prozent), art], { stdio: ['pipe', 'pipe', 'inherit'] });
  enden.push(() => kind.stdin.end());
  const offen = [];
  readline.createInterface({ input: kind.stdout }).on('line', (z) => { const w = offen.shift(); if (w) w(z.split(' ')); });
  const zeile = () => new Promise((r) => offen.push(r));
  return { bereit: zeile(), sagen(z) { const a = zeile(); kind.stdin.write(`${z}\n`); return a; } };
}

/** The helper bound to one window. `eigene` is a process of no window here: the test page belongs to this very process */
async function helferFuer(griff) {
  const h = createHelfer({ pfad: helferPfad(), eigene: [process.ppid], nurFenster: [griff], nurMuster: true, hinten: true });
  enden.push(() => h.beenden());
  const id = (await h.ruf('fenster')).find((f) => f.id.startsWith(`${griff}:`)).id;
  const frage = async () => { const t = performance.now(); const o = await h.ruf('schreibmarke', { fenster: id }); nurOrt(o); return { ...o, ms: performance.now() - t }; };
  // What the picture says about it: the way the real programs are measured (ein-lauf.cjs)
  frage.blinken = async (satz, x, y, hoehe) => {
    const b = await blinkOrt(() => h.ruf('bild', { fenster: id }));
    pruefen(`${satz}, im Bild gesehen: ${b ? `${Math.round(b.x - x)} / ${Math.round(b.y + b.hoehe / 2 - y - hoehe / 2)} px neben dem wahren Ort` : 'kein Blinken'}`, !!b && Math.abs(b.x - x) <= 4 && Math.abs(b.y + b.hoehe / 2 - y - hoehe / 2) <= 4);
  };
  return frage;
}
const abstand = (o, x, y, hoehe) => ({ dx: Math.round(o.x - x), dy: Math.round(o.y - (y + hoehe / 2)), hoehe: Math.round(hoehe) });
function messen(satz, o, w) {
  const a = abstand(o, ...w);
  pruefen(`${satz}: ${a.dx} / ${a.dy} px daneben, Zeile ${a.hoehe} px, ${o.art} ${o.quelle}, ${Math.round(o.ms)} ms`, o.art === 'marke' && Math.hypot(a.dx, a.dy) <= a.hoehe);
}

const SEITE = `<!doctype html><meta charset="utf-8"><style>body{margin:20px;font:15px/22px Consolas} textarea,input,#frei{display:block;width:420px;margin:0 0 14px;padding:6px 8px;border:1px solid #999;font:15px/22px Consolas;box-sizing:border-box} textarea{height:110px} #frei{min-height:80px}</style>
<textarea id="lang">Guten Tag Frau Brunner\nDie Offerte liegt bei.\n\nGruss</textarea><input id="kurz" value="Offerte Huber"><div id="frei" contenteditable>Guten Tag<br>Die Offerte liegt bei.</div><div id="viel"></div>`;
/** In the page: puts the caret there and says where it is, in CSS px of the page */
const setzen = (id, stelle) => `(() => {
  const e = document.getElementById('${id}'); e.focus();
  if ('${id}' === 'frei') { const k = e.lastChild; getSelection().collapse(k, ${stelle}); const r = document.createRange(); r.setStart(k, ${stelle} - 1); r.setEnd(k, ${stelle}); const q = r.getClientRects()[0]; return [q.right, q.top, q.height]; }
  e.setSelectionRange(${stelle}, ${stelle});
  const vor = e.value.slice(0, ${stelle}).split('\\n'); const c = document.createElement('canvas').getContext('2d'); c.font = '15px Consolas';
  const b = e.getBoundingClientRect();
  return [b.left + 9 + c.measureText(vor.at(-1)).width, b.top + 7 + 22 * (vor.length - 1), 22];
})()`;

app.whenReady().then(async () => {
  // ---- Windows' own fields ----
  for (const art of ['aware', 'unaware']) {
    const w = nativ(art);
    const [, griff] = await w.bereit;
    const frage = await helferFuer(griff);
    for (const [feld, name] of [[0, 'Textfeld'], [1, 'Rich-Text-Feld']]) for (const stelle of [0, 9, 30, 46, 48]) {
      const [, x, y, hoehe] = (await w.sagen(`setzen ${feld} ${stelle}`)).map(Number);
      messen(`Windows ${name}${art === 'unaware' ? ', von Windows vergrössert' : ''}, Stelle ${stelle}`, await frage(), [x, y, hoehe]);
    }
    pruefen('nichts wurde dabei aktiviert', (await w.sagen('aktiviert'))[1] === '0');
    if (art === 'aware') {
      const [, kx, ky, kh] = (await w.sagen('setzen 2 0')).map(Number);
      const amKnopf = await frage();
      pruefen(`keine Marke, aber ein Element mit Fokus: ${amKnopf.art}, ${amKnopf.x - kx} / ${amKnopf.y - (ky + kh / 2)} px neben seinem Rand`, amKnopf.art === 'feld' && Math.hypot(amKnopf.x - kx, amKnopf.y - (ky + kh / 2)) <= kh);
      await warten(300);
      await w.sagen('haengen 1500');
      const zeiten = [];
      for (let n = 0; n < 4; n++) zeiten.push(await frage());
      pruefen(`das Programm hängt: ${zeiten.map((z) => `${z.art} in ${Math.round(z.ms)} ms`).join(', ')}`, zeiten.every((z) => z.ms < 150 && z.art === 'feld'));
      await warten(1400);
      const [, mx, my] = (await w.sagen('setzen 3 0')).map(Number);
      const mitte = await frage();
      pruefen(`kein Feld: ${mitte.art}, ${mitte.x - mx} / ${mitte.y - my} px neben der Mitte des Fensters`, mitte.art === 'fenster' && Math.hypot(mitte.x - mx, mitte.y - my) <= 28);
      const [, x, y, hoehe] = (await w.sagen('setzen 0 9')).map(Number);
      messen('danach wieder', await frage(), [x, y, hoehe]);
    }
  }

  // ---- a window that tells only through UI Automation ----
  {
    const w = nativ('text');
    const frage = await helferFuer((await w.bereit)[1]);
    await frage(); await warten(300); // the first question starts UI Automation, as the beginning of a take does (marke.js)
    for (const stelle of [0, 9, 30, 45, 46, 47, 65]) { // 45 = the end of a line, 46 = an empty line, 65 = the very end
      const [, x, y, hoehe] = (await w.sagen(`setzen 0 ${stelle}`)).map(Number);
      const o = await frage();
      messen(`Fenster nur mit UI Automation, Stelle ${stelle}`, o, [x, y, hoehe]);
      if (o.quelle !== 'text') pruefen('der Weg war UI Automation', false);
    }
  }
  {
    const w = nativ('wpf');
    const frage = await helferFuer((await w.bereit)[1]);
    await frage(); await warten(300);
    for (const stelle of [0, 9, 30, 46]) {
      const [, x, y, hoehe] = (await w.sagen(`setzen 0 ${stelle}`)).map(Number);
      messen(`WPF, Stelle ${stelle}`, await frage(), [x, y, hoehe]);
    }
    const [, x, y, hoehe] = (await w.sagen('setzen 1 30')).map(Number);
    // Like marke.js: only the window known → asked once more
    const erst = await frage();
    const o = erst.art === 'fenster' ? await frage() : erst;
    pruefen(`WPF ohne eigene Marke${o === erst ? '' : ', nachgefragt'}: ${o.art}, ${o.x - x} / ${o.y - (y + hoehe / 2)} px neben dem Rand des Felds`, o.art === 'feld' && Math.hypot(o.x - x, o.y - (y + hoehe / 2)) <= hoehe * 2);
    // A program that is busy just then: the first answer in time, the second with the right place
    for (const ms of [170, 200]) {
      await warten(300);
      await w.sagen(`haengen ${ms}`);
      const eins = await frage(); const zwei = await frage();
      pruefen(`WPF antwortet ${ms} ms lang nicht: ${eins.art} in ${Math.round(eins.ms)} ms, nachgefragt ${zwei.art} in ${Math.round(zwei.ms)} ms, ${zwei.x - x} / ${zwei.y - (y + hoehe / 2)} px`, eins.art === 'fenster' && eins.ms < 150 && zwei.art === 'feld' && zwei.ms < 150 && Math.hypot(zwei.x - x, zwei.y - (y + hoehe / 2)) <= hoehe * 2);
    }
  }

  // ---- text fields of a web page ----
  const w = new BrowserWindow({ x: 40, y: 40, width: 520, height: 420, show: false, webPreferences: { sandbox: true, backgroundThrottling: false } });
  await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SEITE)}`);
  w.showInactive();
  w.webContents.debugger.attach();
  await w.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  w.webContents.focus();
  const js = (c) => w.webContents.executeJavaScript(c);
  const griff = String(w.getNativeWindowHandle().readBigUInt64LE());
  // Frames while the page is busy with a long list: what does being asked cost it?
  const bremse = () => js(`(async () => { const v = document.getElementById('viel'); const z = []; for (let n = 0; n < 30; n++) { const t = performance.now(); v.innerHTML = Array.from({ length: 3000 }, (_, i) => '<p>Zeile ' + (i + n) + ' <a href=#>mehr</a></p>').join(''); v.offsetHeight; await new Promise((r) => requestAnimationFrame(r)); z.push(performance.now() - t); } v.innerHTML = ''; return z.sort((a, b) => a - b)[15]; })()`);
  await bremse();
  const vorher = await bremse();
  const frage = await helferFuer(griff);
  const zeiten = [];
  const stellen = [['lang', 0], ['lang', 9], ['lang', 30], ['lang', 47], ['kurz', 7], ['kurz', 13], ['frei', 5], ['frei', 22]];
  for (const [id, stelle] of stellen) {
    const [x, y, hoehe] = await js(setzen(id, stelle));
    await warten(60);
    const o = await frage();
    zeiten.push(o.ms);
    const b = w.getContentBounds();
    const p = screen.dipToScreenPoint({ x: b.x, y: b.y });
    const k = prozent / 100;
    const wahr = [p.x + x * k, p.y + y * k, hoehe * k];
    messen(`Webseite ${{ lang: 'Textfeld', kurz: 'Zeile', frei: 'freier Text' }[id]}, Stelle ${stelle}`, o, wahr);
    if (id === 'lang' && stelle === 30) await frage.blinken('Webseite Textfeld', ...wahr);
  }
  // The throw itself: where does the bubble end, in screen pixels?
  const pet = await kleinesPet();
  const [wx, wy, wh] = await js(setzen('lang', 30));
  await warten(60);
  await pet.werfen('Die Offerte liegt bei', await frage());
  if (pet.wurf()) {
    const b = w.getContentBounds();
    const da = endpunkt(pet.wurf());
    const soll = screen.dipToScreenPoint({ x: Math.round(b.x + wx), y: Math.round(b.y + wy + wh / 2) });
    pruefen(`der Wurf endet ${da.x - soll.x} / ${da.y - soll.y} px neben der Marke`, Math.hypot(da.x - soll.x, da.y - soll.y) <= wh * prozent / 100);
  } else pruefen('der Wurf', false);
  // A better place comes in the air: every picture of the flight, as the overlay draws it
  {
    const seite = pet.fenster().webContents;
    await seite.executeJavaScript("(() => { const alt = SpaceRegeln.wurfOrt; const lenk = SpaceRegeln.wurfLenkung; window.flug = []; window.abgelehnt = null; SpaceRegeln.wurfOrt = (...a) => { const o = alt(...a); window.flug.push({ t: a[2] * 400, x: o.x, y: o.y, zu: a[3] || null }); return o; }; SpaceRegeln.wurfLenkung = (...a) => { const o = lenk(...a); if (!o) window.abgelehnt = a[3]; return o; }; })()");
    await warten(400);
    const s = screen.getPrimaryDisplay().bounds;
    const auf = (x, y) => screen.dipToScreenPoint({ x: Math.round(s.x + x), y: Math.round(s.y + y) });
    let flug = []; const spaet = [];
    // On a busy computer the place may come too late: then it must stay where it was going, and the next throw shows it
    for (let n = 0; n < 5 && !flug.some((f) => f.zu); n++) {
      await seite.executeJavaScript('window.flug = []; window.abgelehnt = null; 0');
      const fliegt = pet.werfen('Die Offerte liegt bei', auf(s.width / 2, s.height / 2));
      await warten(120);
      pet.nachzielen(auf(s.width / 2 - 150, s.height / 2 - 20));
      await fliegt; await warten(300);
      flug = await seite.executeJavaScript('window.flug');
      const p = await seite.executeJavaScript('window.abgelehnt');
      if (p !== null) spaet.push(p);
    }
    pruefen(`zu spät hiess wirklich zu spät: ${spaet.length ? spaet.map((p) => `${Math.round(p * 100)} %`).join(', ') : 'kam nicht vor'}`, spaet.every((p) => (1 - p) * 400 < 150));
    // Pace between two pictures, px per ms: what jumps would stand out
    const tempo = flug.slice(1).map((b, i) => Math.hypot(b.x - flug[i].x, b.y - flug[i].y) / Math.max(1, b.t - flug[i].t));
    const zu = (flug.find((f) => f.zu) || {}).zu;
    pruefen(`genauere Stelle im Flug: ${flug.length} Bilder, ab ${zu ? Math.round(zu.ab * 100) : '?'} % gelenkt, höchstens ${Math.max(...tempo).toFixed(1)} px je ms`, !!zu && Math.abs(zu.x - (s.width / 2 - 150)) <= 2 && Math.max(...tempo) <= 8);
  }
  pet.ende();
  while (zeiten.length < 10) zeiten.push((await frage()).ms);
  await warten(300);
  const nachher = await bremse();
  // No caret on the page: the browser must not start to describe the whole page because of the question
  await js("document.activeElement.blur(); document.getElementById('viel').innerHTML = Array.from({ length: 3000 }, (_, i) => '<p>Zeile ' + i + ' <a href=#>mehr</a></p>').join('')");
  await warten(100);
  const ohne = [];
  for (let n = 0; n < 10; n++) ohne.push(await frage());
  await warten(1500);
  const danach = await bremse();
  pruefen(`Webseite ohne Marke: ${[...new Set(ohne.map((o) => o.art))].join('/')}, 1. Aufruf ${Math.round(ohne[0].ms)} ms, 10. ${Math.round(ohne[9].ms)} ms; ein Bild danach ${danach.toFixed(1)} ms`, ohne.every((o) => o.ms < 150 && o.art === 'fenster') && !app.accessibilitySupportEnabled);
  console.log(`     ${prozent} % Webseite: 1. Aufruf ${Math.round(zeiten[0])} ms, 10. ${Math.round(zeiten[9])} ms; ein Bild mit 3000 neuen Zeilen ${vorher.toFixed(1)} ms vorher, ${nachher.toFixed(1)} ms nachher; Bedienungshilfen im Browser ${app.accessibilitySupportEnabled ? 'an' : 'aus'}`);
  for (const f of enden) f();
  pruefen(`${antworten} Antworten: nur ein Ort und feste Wörter, nie Text, Titel oder Programm`, antworten > 0 && fremd === 0);
  console.log(fehler ? `${fehler} Fehler` : 'Schreibmarke in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); for (const f of enden) f(); app.exit(1); });
