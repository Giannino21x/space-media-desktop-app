// «Computer steuern» and «Auf etwas zeigen» only where the server allows it (insel/frei.js): the real createInselHost and createSteuernHost, wired as
// in main.js, with a stand-in for Electron, a played server and a mocked clock. insel.json says «on and confirmed» throughout.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');

const SEK = 1000;
const MIN = 60 * SEK;
/** A session cookie as Supabase writes it, for one account */
const sitzung = (konto, nr = 1) => `base64-${Buffer.from(JSON.stringify({ access_token: `kopf.${Buffer.from(JSON.stringify({ iss: 'x', sub: konto, nr })).toString('base64url')}.unterschrift` })).toString('base64url')}`;
const INTERN = { inselSteuernFrei: true, inselZeigenFrei: true, inselSteuern: true };
const NUR_ZEIGEN = { inselSteuernFrei: false, inselZeigenFrei: true, inselSteuern: true, inselZeigen: true };

function aufbau(t, { status = () => ({ daten: INTERN }), json = { zeigen: true, steuern: true, steuernBestaetigt: true, steuernCloudGesehen: true }, konto = 'a' } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const w = { status, konto, app: [], helfer: 0, gemeldet: [], fragen: 0, menue: null };
  const cookies = Object.assign(new EventEmitter(), { get: async () => (w.konto ? [{ name: 'sb-abc-auth-token.0', value: sitzung(w.konto) }] : []) });
  const appSession = {
    cookies,
    fetch: async (url) => {
      const pfad = new URL(url).pathname;
      if (pfad !== '/api/voice/status') return { ok: true, status: 200, json: async () => ({}) };
      w.fragen++;
      const a = await w.status(w.konto);
      if (a === 'netz') throw new Error('net::ERR_INTERNET_DISCONNECTED');
      return { ok: (a.status || 200) < 400, status: a.status || 200, json: async () => a.daten || {} };
    },
  };
  const electron = {
    app: { isPackaged: false, getAppMetrics: () => [] }, shell: {}, powerMonitor: new EventEmitter(),
    BrowserWindow: class {}, screen: new EventEmitter(), nativeTheme: new EventEmitter(), clipboard: {},
    ipcMain: { handle: (k, f) => { kanaele[k] = f; }, removeHandler() {}, on() {}, removeListener() {} },
    globalShortcut: { register: () => true, unregister() {}, isRegistered: () => false },
    session: { fromPartition: (name) => (name === 'insel' ? { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } : appSession) },
  };
  const kanaele = {};
  electron.screen.getPrimaryDisplay = () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 });
  const hook = Object.assign(new EventEmitter(), { start() {}, stop() {} });
  const laden = Module._load;
  Module._load = function (name, ...rest) { return name === 'electron' ? electron : name === 'uiohook-napi' ? { uIOhook: hook, UiohookKey: {} } : laden.call(this, name, ...rest); };
  for (const datei of ['./insel', './pet', './hook', '../steuern/steuern']) delete require.cache[require.resolve(datei)];
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'insel-frei-'));
  fs.writeFileSync(path.join(ordner, 'insel.json'), JSON.stringify({ an: false, ...json }));
  const { createInselHost } = require('./insel');
  const { createSteuernHost } = require('../steuern/steuern');
  let steuern = null;
  const insel = createInselHost({ steuern: () => steuern, appUrl: 'https://app.test', appPartition: 'persist:test', userDataDir: ordner, log() {}, beiEinstellungen: (e) => { w.app.push(e); if (steuern) steuern.schalterGeaendert(); } });
  const anzeige = { melden: (e) => w.gemeldet.push(e.art), auftreten: async () => {}, sichtbar: () => true, ueber: () => false, frei: () => true, ausweichen: async () => {} };
  const bild = { id: '7:1:1', programm: 'test', x: 0, y: 0, breite: 4, hoehe: 3 };
  const helfer = { async ruf(b) { w.helfer++; if (w.vor) await w.vor; return b === 'vorne' ? bild : b === 'baum' ? { fenster: bild, elemente: [] } : b === 'bild' ? { daten: 'X', mime: 'image/png', breite: 4, hoehe: 3, x: 0, y: 0, faktor: 1 } : true; }, beenden() {} };
  steuern = createSteuernHost({ frei: () => insel.steuernFrei, zeigenFrei: () => insel.zeigenFrei, an: (wolke) => (wolke ? insel.steuernInCloud : insel.steuern), einschalten: (wolke) => insel.steuernSchalten(true, { wolke }), anzeige, helfer, gezeigtes: () => ({ ergebnis: { ok: true, text: 'gezeigt' }, ort: { x: 1, y: 1 } }) });
  t.after(() => { steuern.shutdown(); insel.shutdown(); Module._load = laden; fs.rmSync(ordner, { recursive: true, force: true }); });
  const ruhe = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
  const warte = async (ms) => { await ruhe(); for (let weg = 0; weg < ms; weg += SEK) { t.mock.timers.tick(Math.min(SEK, ms - weg)); await ruhe(); } };
  const cookie = (name, value, grund = 'explicit', entfernt = false) => cookies.emit('changed', {}, { name, value }, grund, entfernt);
  /** What the tray shows: main.js's own function, with this island */
  const tray = () => {
    const quelle = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = quelle.indexOf('function trayMenue()');
    let menue = null;
    new Function('tray', 'app', 'Menu', 'insel', 'APP_NAME', 'IM_HINTERGRUND_ARG', 'zeigen', 'mitWindowsStarten', 'updateSuchen', `${quelle.slice(a, quelle.indexOf('\n}\n', a) + 2)}\ntrayMenue();`)(
      { setContextMenu: (m) => { menue = m; } }, { getLoginItemSettings: () => ({}), getVersion: () => '0', isPackaged: false }, { buildFromTemplate: (m) => m }, insel, 'x', 'y', () => {}, () => {}, () => {});
    return menue.map((m) => m.label).filter(Boolean);
  };
  const datei = () => JSON.parse(fs.readFileSync(path.join(ordner, 'insel.json'), 'utf8'));
  return { w, insel, steuern, warte, ruhe, cookie, cookies, tray, datei };
}

/** Nothing to see and nothing to use, whatever is tried */
async function gesperrt({ w, insel, steuern, tray, ruhe, datei }) {
  const e = insel.einstellungenFuerApp();
  for (const k of ['zeigen', 'steuern', 'steuernFragt', 'steuernWartet', 'steuernBestaetigt']) assert.equal(k in e, false, k);
  assert.deepEqual([e.pet, e.diktat], [true, true]); // the rest stays
  assert.equal(tray().includes('Computer steuern'), false);
  assert.ok(tray().includes('SPACE Pet anzeigen'));
  insel.einstellungSetzen('steuern', true);
  insel.steuernSchalten(true, { wolke: true });
  const vorher = datei();
  insel.einstellungSetzen('zeigen', false);
  assert.deepEqual(datei(), vorher); // the switch is not there, so nobody turns it
  assert.equal(insel.zeigenFrei, false);
  await steuernZu({ w, insel, steuern, ruhe });
  assert.deepEqual(steuern.gezeigtes('zug-z', 'k'), { ok: false, text: '' }); // nor does what she pointed at go to the connector
  assert.equal(insel.gezeigtes('k'), null);
}
/** No look, no hand, no question, whoever calls */
async function steuernZu({ w, insel, steuern, ruhe }) {
  assert.deepEqual([insel.steuernFrei, insel.steuern, insel.steuernInCloud], [false, false, false]);
  const [helfer, gemeldet] = [w.helfer, w.gemeldet.length];
  for (const wolke of [false, true]) {
    const r = await steuern.aufruf(`zug-${wolke}`, { schritte: [{ art: 'klicken', nummer: 1 }] }, { wolke });
    assert.deepEqual([r.ok, 'bild' in r], [false, false]);
  }
  assert.equal(steuern.einschaltenFragen({}), null);
  await ruhe();
  assert.deepEqual([w.helfer, w.gemeldet.length], [helfer, gemeldet]); // no look, no question, nothing at the island
}
const bild = async ({ steuern }, id, o) => (await steuern.aufruf(id, {}, o)).ok;

test('our own firm: switch, tray and tool as before, also from the cloud', async (t) => {
  const a = aufbau(t);
  a.insel.starten(); // the island itself is off: the app's settings and the tray show the switch all the same
  await a.warte(SEK);
  assert.equal(a.insel.einstellungenFuerApp().steuern, true);
  assert.equal(a.insel.einstellungenFuerApp().steuernFragt, false);
  assert.equal(a.insel.einstellungenFuerApp().zeigen, true);
  assert.equal(a.steuern.gezeigtes('z0', 'k').ok, true);
  assert.ok(a.tray().includes('Computer steuern'));
  assert.equal(await bild(a, 'z1'), true);
  a.steuern.zugEnde('z1');
  assert.equal(await bild(a, 'z2', { wolke: true }), true);
  a.steuern.zugEnde('z2');
  a.insel.einstellungSetzen('steuern', false);
  assert.equal(a.insel.steuern, false);
  assert.equal(a.steuern.gezeigtes('z3', 'k').ok, true); // pointing needs the server's yes, not that switch
  a.insel.einstellungSetzen('zeigen', false);
  assert.equal(a.insel.einstellungenFuerApp().zeigen, false);
  assert.equal(a.datei().zeigen, false);
});

for (const [name, status] of [
  ['another firm whose manager did not switch pointing on', () => ({ daten: { ...NUR_ZEIGEN, inselZeigenFrei: false } })],
  ['pointing with a value that is not a plain yes', () => ({ daten: { ...NUR_ZEIGEN, inselZeigenFrei: 'true' } })],
  ['another firm, an older server', () => ({ daten: { inselSteuernFrei: false, inselSteuern: true } })],
  ['an older server that does not say', () => ({ daten: { inselSteuern: true } })],
  ['a value that is not a plain yes', () => ({ daten: { inselSteuernFrei: 'true' } })],
  ['signed out', () => ({ status: 401 })],
  ['an error of the server', () => ({ status: 500, daten: INTERN })],
  ['no network', () => 'netz'],
  ['a server that never answers', () => new Promise(() => {})],
]) {
  test(`${name}: no switch, no tool, whatever insel.json says`, async (t) => {
    const a = aufbau(t, { status });
    await gesperrt(a);
    a.insel.starten();
    a.insel.neuLaden();
    await a.warte(MIN);
    await gesperrt(a);
  });
}

test('another firm whose manager switched pointing on: only pointing, never steering, whatever insel.json says', async (t) => {
  const a = aufbau(t, { status: () => ({ daten: NUR_ZEIGEN }) });
  a.insel.neuLaden();
  await a.warte(SEK);
  const nurZeigen = async () => {
    const e = a.insel.einstellungenFuerApp();
    assert.equal(e.zeigen, true);
    for (const k of ['steuern', 'steuernFragt', 'steuernWartet', 'steuernBestaetigt']) assert.equal(k in e, false, k);
    assert.equal(a.tray().includes('Computer steuern'), false);
    await steuernZu(a);
    assert.equal(a.insel.zeigenFrei, true);
  };
  await nurZeigen();
  const vorher = a.datei();
  a.insel.einstellungSetzen('steuern', true);
  a.insel.steuernSchalten(true, { wolke: true });
  assert.deepEqual(a.datei(), vorher);
  assert.equal(a.steuern.gezeigtes('z', 'k').ok, true);
  await nurZeigen(); // what she pointed at opens no hand in that turn either
  assert.equal((await a.steuern.aufruf('z', {})).ok, false);
  a.insel.einstellungSetzen('zeigen', false);
  assert.equal(a.datei().zeigen, false);
  a.insel.einstellungSetzen('zeigen', true);
  // The manager switches it off: gone with the next answer
  a.w.status = () => ({ daten: { ...NUR_ZEIGEN, inselZeigenFrei: false } });
  await a.warte(5 * MIN);
  await gesperrt(a);
});

test('from our own firm to one that only points: the working turn stops, pointing comes with the new answer', async (t) => {
  const a = aufbau(t, { status: (konto) => ({ daten: konto === 'a' ? INTERN : NUR_ZEIGEN }) });
  a.insel.neuLaden();
  await a.warte(SEK);
  assert.equal(await bild(a, 'z'), true);
  a.w.konto = 'b';
  a.cookie('sb-abc-auth-token.0', sitzung('b'));
  assert.ok(a.w.gemeldet.includes('stopp'));
  await gesperrt(a);
  await a.warte(SEK);
  assert.equal(a.insel.zeigenFrei, true);
  await steuernZu(a);
});

test('a server that knows only one answer: our own firm keeps both', async (t) => {
  const a = aufbau(t, { status: () => ({ daten: { inselSteuernFrei: true, inselSteuern: true } }) });
  a.insel.neuLaden();
  await a.warte(SEK);
  assert.deepEqual([a.insel.steuernFrei, a.insel.zeigenFrei], [true, true]);
});

test('the permission itself cannot be written into insel.json', async (t) => {
  const a = aufbau(t, { status: () => ({ daten: {} }), json: { steuern: true, steuernBestaetigt: true, steuernFrei: true, inselSteuernFrei: true, zeigenFrei: true, inselZeigenFrei: true, frei: true } });
  a.insel.neuLaden();
  await a.warte(SEK);
  await gesperrt(a);
});

test('another account: off at once, then its own answer; an answer for the old one no longer counts', async (t) => {
  const a = aufbau(t, { status: (konto) => ({ daten: konto === 'a' ? INTERN : { inselSteuernFrei: false } }) });
  a.insel.neuLaden();
  await a.warte(SEK);
  assert.equal(await bild(a, 'z'), true);
  // The old account's answer is still on its way when the session changes
  let los;
  const echt = a.w.status;
  a.w.status = () => new Promise((r) => { los = () => r({ daten: INTERN }); });
  a.insel.neuLaden();
  await a.ruhe();
  a.w.status = echt;
  a.w.konto = 'b';
  a.cookie('sb-abc-auth-token.0', sitzung('b'));
  assert.equal(a.insel.steuernFrei, false);
  assert.ok(a.w.gemeldet.includes('stopp')); // the turn that was working ends
  assert.equal('steuern' in a.w.app.at(-1), false); // the open settings page hears it
  los();
  await a.ruhe();
  await gesperrt(a);
  await a.warte(SEK);
  await gesperrt(a);
  a.w.konto = 'a';
  a.cookie('sb-abc-auth-token.0', sitzung('a'));
  assert.equal(a.insel.steuernFrei, false);
  await a.warte(SEK);
  assert.equal(a.insel.steuernFrei, true);
  assert.equal(a.w.app.at(-1).steuern, true);
});

test('signing out: off at once', async (t) => {
  const a = aufbau(t);
  a.insel.neuLaden();
  await a.warte(SEK);
  assert.equal(a.insel.steuernFrei, true);
  a.w.konto = null;
  a.w.status = () => ({ status: 401 });
  a.cookie('sb-abc-auth-token.0', '', 'expired-overwrite', true);
  await gesperrt(a);
  await a.warte(SEK);
  await gesperrt(a);
});

test('a fresh token of the same account every hour disturbs no turn', async (t) => {
  const a = aufbau(t);
  a.insel.neuLaden();
  await a.warte(SEK);
  assert.equal(await bild(a, 'z'), true);
  const fragen = a.w.fragen;
  a.cookie('sb-abc-auth-token.0', sitzung('a', 1), 'overwrite', true);
  a.cookie('sb-abc-auth-token.0', sitzung('a', 2));
  a.cookie('sb-abc-auth-token.1', 'rest');
  await a.warte(SEK);
  assert.equal(a.insel.steuernFrei, true);
  assert.equal(a.w.gemeldet.includes('stopp'), false);
  assert.equal(a.w.fragen, fragen);
});

test('the firm loses it, or the server is gone: within five minutes it is off, the turn stops, and it comes back by itself', async (t) => {
  const a = aufbau(t);
  a.insel.neuLaden();
  await a.warte(SEK);
  a.w.status = () => 'netz';
  await a.warte(4 * MIN + 30 * SEK);
  assert.equal(await bild(a, 'z'), true);
  await a.warte(30 * SEK);
  assert.ok(a.w.gemeldet.includes('stopp'));
  await gesperrt(a);
  a.w.status = () => ({ daten: INTERN });
  await a.warte(21 * SEK);
  assert.equal(a.insel.steuernFrei, true);
});

test('the question to switch it on goes when the permission goes, and a late yes switches nothing on', async (t) => {
  const a = aufbau(t, { json: {} });
  a.insel.neuLaden();
  await a.warte(SEK);
  a.insel.einstellungSetzen('steuern', true);
  assert.equal(a.insel.einstellungenFuerApp().steuernFragt, true);
  a.cookie('sb-abc-auth-token.0', sitzung('b'));
  a.w.status = () => ({ daten: {} });
  a.steuern.antwort(1, true);
  await a.warte(SEK);
  assert.deepEqual([a.datei().steuern, a.datei().steuernBestaetigt], [undefined, undefined]);
  await gesperrt(a);
});

test('after shutdown it asks nothing', async (t) => {
  const a = aufbau(t);
  a.insel.neuLaden();
  await a.warte(SEK);
  const fragen = a.w.fragen;
  a.insel.shutdown();
  a.cookie('sb-abc-auth-token.0', sitzung('b'));
  await a.warte(10 * MIN);
  assert.equal(a.w.fragen, fragen);
});

test('the sheet at the island asks the plain word for the whole group, not a missing switch: its page keeps what it had before (seen 30.12.2026)', () => {
  const seite = fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8');
  assert.match(seite, /\.\.\.\(frei \? \[\{ wert: 'bot', inhalt: 'Bot am Computer'/);
  assert.match(seite, /botGruppe = \(e\) => e\.steuernFrei === true \|\| e\.zeigenFrei === true;/);
  assert.match(seite, /if \(e\.zeigenFrei === true\) \{\s*const zeigen = schalter\('Auf etwas zeigen'/);
  assert.match(seite, /if \(e\.steuernFrei === true\) \{\s*liste\.append\(zeile\('Computer steuern'/);
  assert.match(seite, /if \(blattSt\.gruppe === 'bot' && !botGruppe\(e\)\) blattSt\.gruppe = 'diktat';\s*liste\.append\(gruppenZeile\(\)\);/);
  assert.match(seite, /zeigenFrei === true && st\.einstellungen\.zeigen !== false && st\.einstellungen\.zeigenGesehen === false/);
  assert.equal(seite.split("zeile('Auf etwas zeigen'").length, 2);
  assert.equal(seite.split("zeile('Computer steuern'").length, 2);
  // after the file's own values, so nobody writes it by hand
  assert.match(fs.readFileSync(path.join(__dirname, 'insel.js'), 'utf8'), /\.\.\.nurErlaubt\(einstellungen\), steuernFrei: frei\.steuern, zeigenFrei: frei\.zeigen,/);
});
