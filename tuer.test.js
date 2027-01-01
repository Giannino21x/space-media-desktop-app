// node --test tuer.test.js: every bridge from a page to the shell goes through tuer.js, and that asks first who calls.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createTuer } = require('./tuer');

const lesen = (datei) => fs.readFileSync(path.join(__dirname, datei), 'utf8').replace(/\r\n/g, '\n');

function attrappe() {
  const kanaele = new Map();
  return { kanaele, ipcMain: { on: (k, f) => kanaele.set(k, f), handle: (k, f) => kanaele.set(k, f), removeListener: (k, f) => { if (kanaele.get(k) === f) kanaele.delete(k); }, removeHandler: (k) => kanaele.delete(k) } };
}

test('a call nobody allows does not reach the bridge, and gets the no of the bridge', () => {
  const { kanaele, ipcMain } = attrappe();
  const da = [];
  const tuer = createTuer(ipcMain, (e) => e.gut);
  tuer.on('a', (_e, wert) => { da.push(wert); });
  tuer.handle('b', (_e, wert) => { da.push(wert); return 'ja'; });
  tuer.handle('c', () => 'ja', () => 'nein');
  tuer.handle('d', () => 'ja', () => { throw new Error('Nicht erlaubt.'); });
  const fremd = {};
  kanaele.get('a')(fremd, 1);
  assert.equal(kanaele.get('b')(fremd, 2), null);
  assert.equal(kanaele.get('c')(fremd), 'nein');
  assert.throws(() => kanaele.get('d')(fremd), /Nicht erlaubt/);
  assert.deepEqual(da, []);
  kanaele.get('a')({ gut: true }, 3);
  assert.equal(kanaele.get('b')({ gut: true }, 4), 'ja');
  assert.deepEqual(da, [3, 4]);
  tuer.zu();
  assert.equal(kanaele.size, 0);
});

test('without a check there is no door', () => {
  assert.throws(() => createTuer(attrappe().ipcMain), TypeError);
});

// Where Electron's object may stand, word for word, each once. Anywhere else, in a comment too, the file is refused: so no other
// method, name, order or remark can go around tuer.js
const ERLAUBT = {
  'main.js': ["const { app, BrowserWindow, shell, Menu, ipcMain, dialog, net, Tray, Notification, desktopCapturer, systemPreferences } = require('electron');", 'const vonAppSeite = createTuer(ipcMain, appSenderOrigin);', 'createAppSeite({ ipcMain, fenster: () => mainWindow, herkunft: appSenderOrigin,'],
  'insel/insel.js': ["const { BrowserWindow, screen, ipcMain, clipboard, nativeImage, session, nativeTheme, powerMonitor } = require('electron');", 'createTuer(ipcMain, darf)'],
  'insel/app-seite.js': ['@param {object} o.ipcMain', 'function createAppSeite({ ipcMain, fenster,', 'const tuer = createTuer(ipcMain, vonIhr);'],
};
const VERBOTEN = [
  [/ipcMain/i, 'Electrons Objekt'], [/['"`]ipc['"`]\s*\+/i, 'sein Name aus Stücken'], [/\.ipc\b|\bipc\s*[,}]/, 'ipc eines Fensters'], [/ipc-message/, 'ipc-message'],
  [/(?<!\} = )require\(\s*['"`]electron['"`]\s*\)/, 'ganz Electron unter einem Namen'],
];
/** → what goes around the door in this source, [] = nothing */
function daneben(quelle, erlaubt = []) {
  let rest = quelle;
  const funde = [];
  for (const e of erlaubt) {
    if (rest.split(e).length !== 2) funde.push(`nicht genau einmal: ${e}`);
    rest = rest.split(e).join('');
  }
  for (const [muster, was] of VERBOTEN) if (muster.test(rest)) funde.push(was);
  return funde;
}
const geliefert = ['.', 'insel', 'steuern', 'teilen'].flatMap((o) => fs.readdirSync(path.join(__dirname, o)).filter((n) => n.endsWith('.js') && !n.endsWith('.test.js')).map((n) => path.posix.join(o, n)))
  .filter((d) => d !== 'tuer.js');

test('no file of the shell listens to a page past the door', () => {
  for (const d of ['main.js', 'insel/insel.js', 'insel/app-seite.js', 'insel/pet.js', 'insel/zeigen.js', 'steuern/steuern.js']) assert.ok(geliefert.includes(d), d);
  for (const d of geliefert) assert.deepEqual(daneben(lesen(d), ERLAUBT[d]), [], d);
});

test('the check that reads the sources is not fooled', () => {
  for (const d of Object.keys(ERLAUBT)) {
    const quelle = lesen(d);
    for (const [was, zeile] of Object.entries({
      'once': "ipcMain.once('x', () => tun());",
      'addListener': "ipcMain.addListener('x', () => tun());",
      'only a comment asks': "ipcMain.on('x', () => { /* appSenderOrigin(event) */ tun(); });",
      'asks after the deed': "ipcMain.on('x', (event) => { tun(); if (!appSenderOrigin(event)) return; });",
      'another name': "const roh = ipcMain;\nroh.on('x', () => tun());",
      'a second door that lets all in': 'createTuer(ipcMain, () => true).on("x", tun);',
      'the same door twice': ERLAUBT[d].at(-1),
      'by its text': "require('electron')['ipc' + 'Main'].on('x', tun);",
      'renamed while taken': "const { ipcMain: roh } = require('electron');",
      'all of Electron': "const e = require('electron');",
      'the window itself': "mainWindow.webContents.ipc.on('x', tun);",
      'the older event': "mainWindow.webContents.on('ipc-message', tun);",
    })) assert.notDeepEqual(daneben(`${quelle}\n${zeile}\n`, ERLAUBT[d]), [], `${d}: ${was}`);
  }
});

test('main.js: who may call is asked of the frame, not of the page', () => {
  assert.match(lesen('main.js'), /\nconst appSenderOrigin = \(event\) => seitenHerkunft\(event, \{ allowed: APP_ORIGINS, isDev \}\);\n/);
  assert.equal(lesen('main.js').split('appSenderOrigin =').length, 2);
});

/** main.js as it runs, with everything started that a bridge leads to: each part only notes that it was reached.
 *  → { kanaele, erreicht: what was reached since the last look, eigen: a call of the app window's page, teile } */
function mainLaufen(t, offeneTuer) {
  const Module = require('module');
  const { kanaele, ipcMain } = attrappe();
  const spur = [];
  const erreicht = () => spur.splice(0);
  // Everything of Electron that is not named here: may be called, notes it, gives itself
  const nichts = new Proxy(function () {}, { get: (_z, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : nichts), apply: () => { spur.push('electron'); return nichts; }, construct: () => nichts });
  const sonst = (z) => new Proxy(z, { get: (o, k) => (k in o ? o[k] : nichts) });
  const teil = (name, antworten = {}) => new Proxy({}, { get: (_z, k) => (...a) => { spur.push(`${name}.${String(k)}`); return k in antworten ? antworten[k](...a) : undefined; } });
  const rahmen = { url: 'https://app.space-media.ch/chat' };
  const seite = sonst({ id: 1, mainFrame: rahmen, isDestroyed: () => false, isCrashed: () => false });
  const fenster = sonst({ webContents: seite, isDestroyed: () => false });
  const beiApp = new Map();
  const app = sonst({ isPackaged: false, requestSingleInstanceLock: () => true, getPath: () => require('os').tmpdir(), getName: () => 'x', getVersion: () => '0.0.0', on: (k, f) => beiApp.set(k, f) });
  const electron = sonst({ ipcMain, app, BrowserWindow: Object.assign(function () { return fenster; }, { fromWebContents: () => fenster }) });
  const teile = {};
  const statt = {
    './connector': { createConnectorHost: () => teil('connector') },
    './laufzeit': { createLaufzeitHost: () => teil('laufzeit') },
    './dateien': { createDateienHost: () => teil('dateien', { standardFreigeben: async () => {}, freigaben: () => [], beobachten: () => () => spur.push('dateien.nicht mehr') }) },
    './lokal': { createLokalHost: () => teil('lokal') },
    './ton': { tonWache: () => teil('ton') },
    './insel/aufnahme': { createAufnahme: () => teil('aufnahme') },
    './insel/insel': { createInselHost: (o) => { teile.insel = o; return teil('insel', { wer: () => 'x', darfChatDatei: () => true }); } },
    './steuern/steuern': { createSteuernHost: () => teil('steuern') },
    ...(offeneTuer ? { './tuer': { createTuer: (ipc) => createTuer(ipc, () => true) } } : {}),
  };
  const datei = require.resolve('./main.js');
  const laden = Module._load;
  const plattform = Object.getOwnPropertyDescriptor(process, 'platform');
  const auf = (p) => Object.defineProperty(process, 'platform', { ...plattform, value: p });
  const zurueck = () => { Module._load = laden; Object.defineProperty(process, 'platform', plattform); delete require.cache[require.resolve('./insel/app-seite')]; };
  t.after(zurueck);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Module._load = function (name, eltern, ...rest) {
    if (name === 'electron') return electron;
    if (name === 'electron-updater') return { autoUpdater: nichts };
    const echt = laden.call(this, name, eltern, ...rest);
    return eltern && [datei, require.resolve('./insel/app-seite')].includes(eltern.filename) && statt[name.replace('../tuer', './tuer')] ? { ...echt, ...statt[name.replace('../tuer', './tuer')] } : echt;
  };
  auf('win32'); // the island is there only on Windows
  delete require.cache[require.resolve('./insel/app-seite')];
  // Files with a question are not switched on yet: here they are, or their bridge would lead nowhere
  const quelle = lesen('main.js');
  assert.equal(quelle.split('const DATEIEN_AN = false;').length, 2);
  const m = new Module(datei, module);
  m.filename = datei;
  m.paths = module.paths;
  m._compile(quelle.replace('const DATEIEN_AN = false;', 'const DATEIEN_AN = true;'), datei);
  beiApp.get('ready')();
  return { kanaele, erreicht, rahmen, eigen: { sender: seite, senderFrame: rahmen }, teile, auf };
}

const NEIN = /^(undefined|null|"SPACE Connector ist hier nicht verfügbar\."|\{"ok":false,.*\})$/;
const DORT = 'https://space-media-app.vercel.app/chat';
/** Bridges only the page of the island's own address may use, not the app's old one */
const NUR_HIER = ['insel:zuege', 'insel:besitzer', 'insel:zug-meldung', 'insel:zug-datei', 'insel:datei-nehmen'];

/** Calls every bridge as somebody else, then as the app's page → { offen: bridges that let somebody else in, stumm: that do not hear the page } */
async function alleRufen(m) {
  const { kanaele, erreicht, eigen, rahmen } = m;
  let n = 100000;
  const antwort = async (k, event) => {
    const args = k === 'insel:zuege' ? [true, { dateien: true, besitzer: 'p1|f' }] : [{ abo: 'a', schluessel: 'an', color: `#${n++}` }];
    let r;
    try { r = await kanaele.get(k)(event, ...args); } catch (err) { r = err.message; }
    await new Promise((ja) => { setImmediate(ja); });
    return String(JSON.stringify(r));
  };
  const vorher = {
    'insel:besitzer': () => antwort('insel:zuege', eigen),
    'insel:datei-nehmen': async () => { await antwort('insel:zuege', eigen); m.teile.insel.dateiZumChat({ name: 'a', type: '', daten: 1 }); },
    'dateien:beobachten-ende': () => antwort('dateien:beobachten', eigen),
    'dateien:beobachten': () => antwort('dateien:beobachten-ende', eigen),
    'set-badge-count': () => m.auf('darwin'), // only there it shows
  };
  const offen = new Set();
  const stumm = [];
  for (const k of kanaele.keys()) {
    m.auf('win32');
    const bereit = vorher[k] || (() => {});
    const fremde = [
      ['a frame in the page', () => ({ ...eigen, senderFrame: { url: rahmen.url } })],
      ['a page that is gone', () => ({ ...eigen, senderFrame: null })],
      ...['https://app.space-media.ch.evil.com/', 'http://localhost:3000/', ...(NUR_HIER.includes(k) ? [DORT] : [])].map((url) => [url, () => { rahmen.url = url; return eigen; }]),
    ];
    for (const [, wer] of fremde) {
      await bereit();
      erreicht();
      const r = await antwort(k, wer());
      rahmen.url = 'https://app.space-media.ch/chat';
      if (erreicht().length || !NEIN.test(r)) offen.add(k);
    }
    await bereit();
    erreicht();
    await antwort(k, eigen);
    if (!erreicht().length) stumm.push(k);
    if (NUR_HIER.includes(k)) continue;
    await bereit();
    erreicht();
    rahmen.url = DORT;
    await antwort(k, eigen);
    rahmen.url = 'https://app.space-media.ch/chat';
    if (!erreicht().length) stumm.push(`${k} from the old address`);
  }
  return { offen: [...offen], stumm };
}

test('main.js as it runs: every bridge refuses a frame, another address and a page that is gone, and hears the app\'s own page', async (t) => {
  const m = mainLaufen(t);
  for (const k of ['titlebar-theme', 'seite-aufnahme', 'restart-for-update', 'set-badge-count', 'connector:koppeln', 'dateien:lesen', 'lokal:stand', 'insel:app-einstellung', ...NUR_HIER]) assert.ok(m.kanaele.has(k), k);
  assert.deepEqual(await alleRufen(m), { offen: [], stumm: [] });
});

test('and that test sees it: with a door that lets everybody in, each single bridge is found', async (t) => {
  const m = mainLaufen(t, true);
  assert.deepEqual((await alleRufen(m)).offen, [...m.kanaele.keys()]);
});

// ---- the island's own windows (insel.js, pet.js) ----

/** Which window may use which bridge; `beide`: island and pill. Whoever adds one names it here */
const BEIDE = ['insel:neu-laden', 'insel:oeffnen', 'insel:hallo', 'insel:einstellung'];
const WEM = (k) => (BEIDE.includes(k) ? ['insel', 'pille'] : [k.split(':')[0]]);

/** The real island host with its windows made of paper. The door is the real one, or one that lets everybody in; what lies behind a
 *  bridge is not run, only noted → { kanaele, fenster, erreicht } */
function inselLaufen(t, offeneTuer) {
  const Module = require('module');
  const { EventEmitter } = require('events');
  const os = require('os');
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { kanaele, ipcMain } = attrappe();
  const spur = [];
  const fenster = {};
  const NAME = { 'insel.html': 'insel', 'pille.html': 'pille', 'pet.html': 'pet', 'wurf.html': 'wurf' };
  const nichts = new Proxy(function () {}, { get: (_z, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : nichts), apply: () => nichts, construct: () => nichts });
  const sonst = (z) => new Proxy(z, { get: (o, k) => (k in o ? o[k] : nichts) });
  const Fenster = function () {
    const f = sonst({ webContents: sonst({ mainFrame: {} }), isDestroyed: () => false, getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }), loadFile: async (d) => { fenster[NAME[path.basename(d)]] = f; } });
    return f;
  };
  const schirm = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
  const electron = sonst({
    ipcMain, BrowserWindow: Fenster, nativeTheme: new EventEmitter(), powerMonitor: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => schirm, getAllDisplays: () => [schirm], getDisplayMatching: () => schirm, getDisplayNearestPoint: () => schirm, getCursorScreenPoint: () => ({ x: 900, y: 900 }) }),
    session: { fromPartition: () => ({ setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, fetch: () => new Promise(() => {}), cookies: Object.assign(new EventEmitter(), { get: async () => [] }) }) },
  });
  const tuer = { createTuer(ipc, darf) {
    const echt = createTuer(ipc, offeneTuer ? () => true : darf);
    return { ...echt, on: (k) => echt.on(k, () => { spur.push(k); }), handle: (k, _fn, nein) => echt.handle(k, () => { spur.push(k); }, nein) };
  } };
  const laden = Module._load;
  Module._load = function (name, ...rest) {
    if (name === 'electron') return electron;
    if (name === 'uiohook-napi') throw new Error('no hook in a test');
    return name === '../tuer' ? tuer : laden.call(this, name, ...rest);
  };
  const frisch = () => { for (const d of ['insel', 'pet', 'zug', 'zeigen']) delete require.cache[require.resolve(`./insel/${d}`)]; };
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'tuer-insel-'));
  let insel = null;
  t.after(() => { if (insel) insel.shutdown(); Module._load = laden; frisch(); fs.rmSync(ablage, { recursive: true, force: true }); });
  fs.writeFileSync(path.join(ablage, 'insel.json'), JSON.stringify({ an: true, diktat: true, pet: true, begruesst: true }));
  frisch();
  insel = require('./insel/insel').createInselHost({ appUrl: 'https://app.test', appPartition: 'x', userDataDir: ablage, log() {} });
  insel.starten();
  return { kanaele, fenster, erreicht: () => spur.splice(0) };
}

/** → per bridge the windows it hears */
async function fensterRufen({ kanaele, fenster, erreicht }) {
  const wer = { ...fenster, 'the app\'s page': { webContents: { mainFrame: {} } } };
  const gehoert = {};
  for (const k of kanaele.keys()) {
    gehoert[k] = [];
    for (const [name, f] of Object.entries(wer)) {
      let nein = false;
      try { await kanaele.get(k)({ sender: f.webContents, senderFrame: f.webContents.mainFrame }, {}); } catch (err) { nein = /Nicht erlaubt/.test(err.message); }
      const da = erreicht().length > 0;
      if (da) gehoert[k].push(name);
      else assert.ok(nein || k.startsWith('pille:pcm'), `${k} from ${name}: a refusal is said`);
    }
  }
  return gehoert;
}

test('the windows of the island: each bridge hears only its own window, never the app\'s page', async (t) => {
  const m = inselLaufen(t);
  assert.deepEqual(Object.keys(m.fenster).sort(), ['insel', 'pet', 'pille', 'wurf']);
  for (const k of ['insel:fragen', 'insel:hallo', 'pille:audio', 'pille:pcm', 'pille:pcm-ende', 'pet:bereit']) assert.ok(m.kanaele.has(k), k);
  const gehoert = await fensterRufen(m);
  for (const [k, w] of Object.entries(gehoert)) assert.deepEqual(w.sort(), WEM(k), k);
});

test('and that test sees it too: with an open door every bridge of these windows hears all of them', async (t) => {
  const m = inselLaufen(t, true);
  for (const [k, w] of Object.entries(await fensterRufen(m))) assert.equal(w.length, 5, k);
});
