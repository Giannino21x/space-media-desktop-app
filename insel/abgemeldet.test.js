// Signed out (401 on /api/profile) the island asks every five minutes, not every 20 s, and at once after a sign-in.
// The real createInselHost runs here with a stand-in for Electron and a mocked clock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');

const SEK = 1000;
const MIN = 60 * SEK;

function aufbau(t, antwort) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const abrufe = [];
  const cookies = new EventEmitter();
  const appSession = {
    cookies,
    fetch: async (url) => {
      const pfad = new URL(url).pathname;
      abrufe.push(pfad);
      const status = await antwort(pfad);
      if (status === 'netz') throw new Error('net::ERR_INTERNET_DISCONNECTED');
      return { ok: status < 400, status, json: async () => ({}) };
    },
  };
  const inselSession = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} };
  const electron = {
    BrowserWindow: class {},
    screen: new EventEmitter(),
    nativeTheme: new EventEmitter(),
    ipcMain: { handle() {}, removeHandler() {}, on() {}, removeListener() {} },
    clipboard: {},
    globalShortcut: { register: () => true, unregister() {}, isRegistered: () => false },
    session: { fromPartition: (name) => (name === 'insel' ? inselSession : appSession) },
  };
  electron.screen.getPrimaryDisplay = () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 });
  const laden = Module._load;
  Module._load = function (name, ...rest) { return name === 'electron' ? electron : laden.call(this, name, ...rest); };
  for (const datei of ['./insel', './pet']) delete require.cache[require.resolve(datei)];
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'insel-401-'));
  const { createInselHost } = require('./insel');
  const insel = createInselHost({ appUrl: 'https://app.test', appPartition: 'persist:test', userDataDir: ordner, log() {} });
  t.after(() => { insel.shutdown(); Module._load = laden; fs.rmSync(ordner, { recursive: true, force: true }); });
  const ruhe = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
  /** Let the clock run in steps of a second, with the answers arriving in between. */
  const warte = async (ms) => {
    for (let weg = 0; weg < ms; weg += SEK) { t.mock.timers.tick(Math.min(SEK, ms - weg)); await ruhe(); }
  };
  const cookie = (name, value, entfernt = false) => cookies.emit('changed', {}, { name, value }, entfernt ? 'expired' : 'explicit', entfernt);
  const profile = () => abrufe.filter((p) => p === '/api/profile').length;
  return { insel, warte, ruhe, cookie, cookies, profile, abrufe };
}

test('signed out: /api/profile every five minutes, not every 20 s', async (t) => {
  const { insel, warte, profile } = aufbau(t, () => 401);
  insel.neuLaden();
  await warte(SEK);
  assert.equal(profile(), 1);
  await warte(4 * MIN);
  assert.equal(profile(), 1);
  await warte(MIN);
  assert.equal(profile(), 2);
  await warte(55 * MIN);
  assert.ok(profile() <= 13, `${profile()} in an hour`);
});

test('sign-in without a page load (the session cookie appears): asked at once, then the usual pace', async (t) => {
  let status = 401;
  const { insel, warte, cookie, profile, abrufe } = aufbau(t, () => status);
  insel.neuLaden();
  await warte(MIN);
  assert.equal(profile(), 1);
  status = 200;
  // a long session comes in two cookies: one question, not two
  cookie('sb-abc-auth-token.0', 'x');
  cookie('sb-abc-auth-token.1', 'y');
  await warte(SEK);
  assert.equal(profile(), 2);
  const laufend = () => abrufe.filter((p) => p === '/api/runs/laufend').length;
  assert.equal(laufend(), 1);
  await warte(MIN);
  assert.equal(laufend(), 4);
});

test('sign-in with a page load (did-navigate → neuLaden): asked at once', async (t) => {
  let status = 401;
  const { insel, warte, profile } = aufbau(t, () => status);
  insel.neuLaden();
  await warte(MIN);
  status = 200;
  insel.neuLaden();
  await warte(SEK);
  assert.equal(profile(), 2);
});

test('other cookies, a removed session and the sign-in helper cookie wake nothing', async (t) => {
  const { insel, warte, cookie, profile } = aufbau(t, () => 401);
  insel.neuLaden();
  await warte(SEK);
  cookie('theme', 'dark');
  cookie('sb-abc-auth-token', 'x', true);
  cookie('sb-abc-auth-token', '');
  cookie('sb-abc-auth-token-code-verifier', 'x');
  await warte(MIN);
  assert.equal(profile(), 1);
});

test('sign-in while the 401 is still on its way: no five-minute wait', async (t) => {
  let status = 401;
  let los;
  const offen = new Promise((r) => { los = r; });
  let erste = true;
  const { insel, warte, ruhe, cookie, profile } = aufbau(t, async () => {
    if (!erste) return status;
    erste = false;
    await offen;
    return 401;
  });
  insel.neuLaden();
  await warte(SEK);
  status = 200;
  cookie('sb-abc-auth-token', 'x');
  los();
  await ruhe();
  await warte(20 * SEK);
  assert.equal(profile(), 2);
});

for (const [name, fehler] of [['5xx', 503], ['no network', 'netz']]) {
  test(`${name}: every 20 s as before, also right after a 401`, async (t) => {
    let status = fehler;
    const { insel, warte, profile } = aufbau(t, () => status);
    insel.neuLaden();
    await warte(SEK);
    await warte(MIN);
    assert.equal(profile(), 4);
    status = 401;
    await warte(20 * SEK);
    assert.equal(profile(), 5);
    status = fehler;
    await warte(5 * MIN);
    assert.equal(profile(), 6);
    await warte(MIN);
    assert.equal(profile(), 9);
  });
}

test('after shutdown a session cookie asks nothing and no listener stays', async (t) => {
  const { insel, warte, cookie, cookies, profile } = aufbau(t, () => 401);
  insel.neuLaden();
  await warte(SEK);
  insel.shutdown();
  cookie('sb-abc-auth-token', 'x');
  await warte(MIN);
  assert.equal(profile(), 1);
  assert.equal(cookies.listenerCount('changed'), 0);
});
