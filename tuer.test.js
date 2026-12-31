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
  'main.js': ["const { app, BrowserWindow, shell, Menu, ipcMain, dialog, net, Tray, Notification } = require('electron');", 'const vonAppSeite = createTuer(ipcMain, appSenderOrigin);', 'createAppSeite({ ipcMain, fenster: () => mainWindow, herkunft: appSenderOrigin,'],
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
const geliefert = ['.', 'insel', 'steuern'].flatMap((o) => fs.readdirSync(path.join(__dirname, o)).filter((n) => n.endsWith('.js') && !n.endsWith('.test.js')).map((n) => path.posix.join(o, n)))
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

test('main.js as it runs: every bridge refuses a frame, another address and a page that is gone, and hears the app\'s own page', async (t) => {
  const Module = require('module');
  const { kanaele, ipcMain } = attrappe();
  // Everything else of Electron: may be called and does nothing
  const nichts = new Proxy(function () {}, { get: (_z, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : nichts), apply: () => nichts, construct: () => nichts });
  const app = new Proxy({ isPackaged: false, requestSingleInstanceLock: () => true, getPath: () => require('os').tmpdir(), getName: () => 'x', getVersion: () => '0.0.0', on() {}, whenReady: () => new Promise(() => {}) }, { get: (z, k) => (k in z ? z[k] : nichts) });
  const electron = new Proxy({ ipcMain, app }, { get: (z, k) => (k in z ? z[k] : nichts) });
  let neustarts = 0;
  const laden = Module._load;
  Module._load = function (name, ...rest) { return name === 'electron' ? electron : name === 'electron-updater' ? { autoUpdater: new Proxy({ quitAndInstall: () => { neustarts++; } }, { get: (z, k) => (k in z ? z[k] : nichts) }) } : laden.call(this, name, ...rest); };
  t.after(() => { Module._load = laden; });
  delete require.cache[require.resolve('./main.js')];
  require('./main.js');
  for (const k of ['seite-aufnahme', 'restart-for-update', 'set-badge-count', 'connector:koppeln', 'dateien:lesen', 'lokal:stand', 'insel:app-einstellung', 'insel:datei-nehmen']) assert.ok(kanaele.has(k), k);
  const von = (url) => { const rahmen = { url }; return { sender: { mainFrame: rahmen }, senderFrame: rahmen }; };
  const eigen = von('https://app.space-media.ch/chat');
  const antwort = async (k, event) => { try { return await kanaele.get(k)(event, {}); } catch (err) { return err.message; } };
  const nein = /^(undefined|null|"SPACE Connector ist hier nicht verfügbar\."|\{"ok":false,.*\})$/;
  for (const k of kanaele.keys()) {
    for (const fremd of [{ ...eigen, senderFrame: { url: eigen.senderFrame.url } }, { ...eigen, senderFrame: null }, von('https://app.space-media.ch.evil.com/'), von('http://localhost:3000/')]) {
      assert.match(String(JSON.stringify(await antwort(k, fremd))), nein, k);
    }
  }
  await new Promise((ja) => { setImmediate(ja); });
  assert.equal(neustarts, 0);
  await antwort('restart-for-update', eigen);
  await new Promise((ja) => { setImmediate(ja); });
  assert.equal(neustarts, 1, 'the page of the app is heard');
  // Not started here, so each says that it is not there: but the call came as far as that
  assert.equal(await antwort('insel:app-einstellungen', eigen), null);
  assert.match(await antwort('connector:status', eigen), /nicht verfügbar/);
  assert.equal((await antwort('dateien:freigaben', eigen)).ok, false);
});
