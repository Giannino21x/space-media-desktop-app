// node --test insel/datei-zug.test.js: a question with files from the island's window to the app's page and back, through the
// real host (insel.js) and the real door to the page (app-seite.js). Electron, the page and the clock are stand-ins.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');

const MIN = 60_000;
const ICH = 'p1|firmaA';
const FADEN = '11111111-2222-4333-8444-555555555555';

/** `seite`: what the app's page says it can; `lage`: the server's answers by path → [status, body] */
async function aufbau(t, { kann = { dateien: true, besitzer: ICH }, mitDateien = true, server = {}, an = true, firma = 'p1.firmaA', konto = 'p1', einstellungen = {}, ton = null, kontoSpaet = false, fremde = [] } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_700_000_000_000 });
  const fenster = [];
  const zurInsel = [];
  const zurSeite = [];
  const handler = new Map();
  const hoerer = new Map();
  const gesendet = [];
  const log = [];
  const wege = [];
  const chatDateien = [];
  class Fenster extends EventEmitter {
    constructor(o) {
      super();
      this.o = o; this.b = { x: 0, y: 0, width: 10, height: 10 }; this.weg = false;
      const wc = Object.assign(new EventEmitter(), { session: {}, send: (k, d) => { if (o.title === 'SPACE Insel') zurInsel.push([k, structuredClone(d)]); } });
      this.webContents = new Proxy(wc, { get: (z, k) => { const v = k in z ? z[k] : () => Promise.resolve(); return typeof v === 'function' ? v.bind(z) : v; } });
      this.sender = this.webContents;
      fenster.push(this);
      return new Proxy(this, { get: (z, k) => (k in z ? z[k] : () => Promise.resolve()) });
    }
    isDestroyed() { return this.weg; }
    destroy() { if (this.weg) return; this.weg = true; this.emit('closed'); }
    setBounds(b) { this.b = { ...this.b, ...b }; } getBounds() { return this.b; } isVisible() { return true; }
  }
  const glas = new Map([['sme-firma', firma], ['sb-x-auth-token', konto && sitzung(konto)]].filter(([, v]) => v));
  const cookies = Object.assign(new EventEmitter(), { get: async (f) => { if (kontoSpaet && !f.name) await new Promise((ja) => { setTimeout(ja, 500); }); return [...fremde, ...[...glas].map(([name, value]) => ({ name, value, domain: 'app.test' }))].filter((c) => !f.name || c.name === f.name); } });
  const powerMonitor = new EventEmitter();
  const appSession = {
    cookies,
    fetch: async (url, init) => {
      const pfad = new URL(url).pathname;
      gesendet.push({ pfad, init });
      if (ton && pfad === '/api/voice/tts' && init.method === 'POST') { ton.push(1); return { ok: true, status: 200, headers: new Map([['content-type', 'audio/pcm; rate=24000']]), body: (async function* () { yield new Uint8Array(4800); })() }; }
      const [status, body] = (typeof server === 'function' ? server(pfad) : server[pfad]) || [200, {}];
      return { ok: status < 400, status, headers: new Map(), json: async () => body, text: async () => JSON.stringify(body) };
    },
  };
  const ipcMain = {
    handle: (k, f) => handler.set(k, f), removeHandler: (k) => handler.delete(k),
    on: (k, f) => hoerer.set(k, f), removeListener: (k) => hoerer.delete(k),
  };
  const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
  const electron = {
    BrowserWindow: Fenster, ipcMain, powerMonitor, clipboard: {}, nativeTheme: new EventEmitter(),
    screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayMatching: () => display, getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({ x: 900, y: 900 }) }),
    globalShortcut: { register: () => true, unregister() {}, isRegistered: () => false },
    session: { fromPartition: (n) => (n === 'insel' ? { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } : appSession) },
  };
  const laden = Module._load;
  Module._load = function (name, ...rest) {
    if (name === 'electron') return electron;
    if (name === 'uiohook-napi') throw new Error('no hook in a test');
    return laden.call(this, name, ...rest);
  };
  for (const d of ['./insel', './pet', './zug', './zeigen']) delete require.cache[require.resolve(d)];
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'insel-datei-'));
  fs.writeFileSync(path.join(ordner, 'insel.json'), JSON.stringify({ an, diktat: false, pet: false, begruesst: true, ...einstellungen }));
  const { createInselHost } = require('./insel');
  const { createAppSeite } = require('./app-seite');
  const appWc = { send: (k, ...d) => zurSeite.push([k, ...structuredClone(d)]), isCrashed: () => abgestuerzt, isLoadingMainFrame: () => laedt, mainFrame: { url: 'https://app.test/chat' } };
  const ev = (mehr) => ({ sender: appWc, senderFrame: appWc.mainFrame, ...mehr });
  let abgestuerzt = false; let laedt = false; let insel = null;
  const appFenster = { webContents: appWc, isDestroyed: () => false };
  const appSeite = createAppSeite({ ipcMain, fenster: () => appFenster, herkunft: (e) => (e.fremd ? null : e.alteAdresse ? 'https://alt.vercel.app' : 'https://app.test'), adresse: 'https://app.test/', insel: () => insel, mitDateien });
  insel = createInselHost({
    appUrl: 'https://app.test', appPartition: 'persist:test', userDataDir: ordner, log: (z) => log.push(z), seite: { keineAufnahme: () => true, ...appSeite },
    zeigen: () => wege.push('App vorne'), navigieren: (p) => wege.push(p), dateiZumChat: (d) => { chatDateien.push(d); appSeite.bereitlegen(d); }, beiEinstellungen() {}, appFokussiert: () => false,
  });
  t.after(() => { insel.shutdown(); Module._load = laden; fs.rmSync(ordner, { recursive: true, force: true }); });
  const ruhe = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
  insel.starten();
  await ruhe();
  const inselFenster = () => fenster.find((f) => f.o.title === 'SPACE Insel' && !f.weg);
  const ruf = async (k, ...a) => { const r = await handler.get(k)({ sender: inselFenster().sender }, ...a); await ruhe(); return r; };
  const vonSeite = (k, ...a) => hoerer.get(k)(ev(), ...a);
  if (kann) vonSeite('insel:zuege', true, kann);
  await ruhe();
  const stand = async () => (await ruf('insel:hallo')).dateien || { runde: 1, dateien: [] }; // switched off it says nothing
  let runde = null;
  const dazu = async (name, bytes = 10) => { runde = (await stand()).runde; return ruf('insel:datei-dazu', { runde, name, type: 'application/pdf', daten: new Uint8Array(bytes).fill(7).buffer }); };
  const namen = async () => (await stand()).dateien.map((d) => d.name);
  const fragen = async (text = 'Welche Frist?', bot = null) => ruf('insel:fragen', { text, botId: bot, dateien: (await stand()).dateien.map((d) => d.kennung) });
  const auftrag = () => (zurSeite.filter(([k]) => k === 'insel:zug-auftrag').at(-1) || [])[1];
  const melden = async (m) => { vonSeite('insel:zug-meldung', { zug: auftrag().zug, ...m }); await ruhe(); };
  const holen = (zug, i, event = {}) => handler.get('insel:zug-datei')(ev(event), zug, i);
  const gemeldet = () => zurInsel.filter(([k]) => k === 'insel:dateien').at(-1)[1];
  const zustand = () => zurInsel.filter(([k]) => k === 'insel:zug').at(-1)[1];
  const vor = async (ms) => { for (let weg = 0; weg < ms; weg += 1000) { t.mock.timers.tick(Math.min(1000, ms - weg)); await ruhe(); } };
  return {
    ev, insel, appSeite, ruf, vonSeite, stand, dazu, namen, fragen, auftrag, melden, holen, gemeldet, zustand, vor, ruhe, cookies, powerMonitor, log, wege, chatDateien, gesendet, zurSeite, zurInsel, inselFenster, handler, hoerer, appWc, ordner,
    absturz() { abgestuerzt = true; appSeite.abgestuerzt(); }, set laedt(v) { laedt = v; },
    stopps: () => zurSeite.filter(([k]) => k === 'insel:zug-stopp').map(([, n]) => n),
    aufgeraeumt: () => zurSeite.filter(([k]) => k === 'insel:dateien-weg').flatMap(([, k]) => k),
    cookie: async (name, value, entfernt = false, domain = 'app.test', mehr = {}) => { if (entfernt) glas.delete(name); else glas.set(name, value); cookies.emit('changed', {}, { name, value, domain, ...mehr }, entfernt ? 'expired' : 'explicit', entfernt); await ruhe(); },
  };
}

test('the turn names its files, the page fetches them one by one, and once the sentence is in the chat they are gone', async (t) => {
  const a = await aufbau(t);
  await a.dazu('Mietvertrag.pdf', 3);
  await a.dazu('Nachtrag.docx', 5);
  assert.equal(await a.fragen(), true);
  const z = a.auftrag();
  assert.deepEqual(z.dateien, [{ name: 'Mietvertrag.pdf', type: 'application/pdf', size: 3 }, { name: 'Nachtrag.docx', type: 'application/pdf', size: 5 }]);
  assert.equal(z.besitzer, ICH);
  assert.equal(z.text, 'Welche Frist?');
  assert.doesNotMatch(JSON.stringify(z), /kennung|daten"/);
  assert.deepEqual(a.zustand().dateien, ['Mietvertrag.pdf', 'Nachtrag.docx'], 'the island shows them under her sentence');
  const d = a.holen(z.zug, 1);
  assert.ok(d.daten instanceof ArrayBuffer);
  assert.equal(d.daten.byteLength, 5);
  await a.melden({ art: 'speichert' });
  await a.melden({ art: 'faden', faden: FADEN });
  assert.equal(a.holen(z.zug, 0), null);
  await a.melden({ art: 'teil', text: 'Drei Monate.' });
  await a.melden({ art: 'ende', faden: FADEN, imChat: false });
  await a.vor(1000);
  assert.equal(a.zustand().zustand, 'antwortet');
  assert.deepEqual(a.zustand().dateien, ['Mietvertrag.pdf', 'Nachtrag.docx']);
  assert.deepEqual(await a.namen(), []);
  assert.deepEqual(a.aufgeraeumt(), []);
});

test('nobody else gets a file: another window, another origin, a wrong number, a wrong place, before a question', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  assert.equal(a.holen(0, 0), null);
  assert.equal(a.holen(1, 0), null);
  await a.fragen();
  const { zug } = a.auftrag();
  assert.equal(a.holen(zug, 0, { sender: {} }), null);
  assert.equal(a.holen(zug, 0, { fremd: true }), null);
  for (const [n, i] of [[zug + 1, 0], [zug - 1, 0], [zug, -1], [zug, 1], [zug, 0.5], [zug, null]]) assert.equal(a.holen(n, i), null);
  assert.ok(a.holen(zug, 0));
  // What another window says about the turn changes nothing
  a.hoerer.get('insel:zug-meldung')({ sender: {} }, { zug, art: 'faden', faden: FADEN });
  a.hoerer.get('insel:besitzer')({ sender: {} }, 'p2|firmaB');
  assert.ok(a.holen(zug, 0));
});

test('it fails before the chat: sentence and files are back, and the next try has the same key', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  const { zug, versuch } = a.auftrag();
  assert.match(versuch, /^[0-9a-f-]{36}$/);
  await a.melden({ art: 'speichert' });
  await a.melden({ art: 'ende', faden: null, imChat: false, fehler: 'Keine Verbindung.' });
  assert.equal(a.zustand().zustand, 'ruhe');
  assert.deepEqual([a.gemeldet().text, a.gemeldet().satz], ['Welche Frist?', 'Keine Verbindung.']);
  assert.deepEqual(await a.namen(), ['a.pdf']);
  assert.equal(a.holen(zug, 0), null);
  await a.fragen('Und welche Kaution?');
  assert.equal(a.auftrag().versuch, versuch);
  assert.ok(a.auftrag().zug > zug);
  // The page is slow to say the end of the old one: nothing happens to the new one
  a.vonSeite('insel:zug-meldung', { zug, art: 'ende', faden: null, imChat: false, fehler: 'x' });
  assert.ok(a.holen(a.auftrag().zug, 0));
});

test('Stopp: before the sentence is saved everything is back, after it nothing', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  const eins = a.auftrag().zug;
  await a.ruf('insel:zug', { was: 'stopp' });
  assert.deepEqual(a.stopps(), [eins]);
  assert.equal(a.zustand().satz, 'Gestoppt');
  assert.equal(a.gemeldet().text, 'Welche Frist?');
  assert.deepEqual(await a.namen(), ['a.pdf']);
  await a.vor(2000);
  await a.fragen();
  await a.melden({ art: 'speichert' });
  await a.ruf('insel:zug', { was: 'stopp' });
  assert.deepEqual(await a.namen(), []);
  assert.equal(a.gemeldet().text, undefined);
  assert.deepEqual(a.aufgeraeumt(), [], 'her sentence in the chat may name them');
});

test('the chat refuses one: only that one is gone, its reason is said', async (t) => {
  const a = await aufbau(t);
  await a.dazu('gut.pdf');
  await a.dazu('Name.lnk');
  await a.fragen();
  await a.melden({ art: 'dateiNein', i: 1, name: 'Name.lnk', satz: '«Name.lnk» geht nicht.' });
  await a.melden({ art: 'ende', faden: null, imChat: false, fehler: '«Name.lnk» geht nicht.' });
  assert.deepEqual(await a.namen(), ['gut.pdf']);
  assert.equal(a.gemeldet().satz, '«Name.lnk» geht nicht.');
  assert.equal(a.gemeldet().text, 'Welche Frist?');
});

test('no sign of life for two minutes: stopped and back; with one it goes on', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  for (let i = 0; i < 3; i++) { await a.vor(MIN); await a.melden({ art: 'laedt', i: 0 }); }
  assert.deepEqual(a.stopps(), []);
  await a.vor(2 * MIN);
  assert.deepEqual(a.stopps(), [a.auftrag().zug]);
  assert.equal(a.gemeldet().satz, 'Das Senden kam nicht voran.');
  assert.equal(a.zustand().zustand, 'ruhe');
  assert.deepEqual(await a.namen(), ['a.pdf']);
});

test('ten minutes after the drop a waiting file is gone, also one that came back', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.vor(9 * MIN);
  await a.fragen();
  await a.melden({ art: 'ende', faden: null, imChat: false, fehler: 'Netz.' });
  assert.deepEqual(await a.namen(), ['a.pdf']);
  await a.vor(MIN);
  assert.deepEqual(await a.namen(), []);
  assert.match(a.gemeldet().satz, /nicht mehr bereit/);
  assert.equal(a.gemeldet().verworfen, undefined, 'her sentence stays');
  assert.equal(a.aufgeraeumt().length, 1);
});

const AUS = {
  'locked': (a) => a.powerMonitor.emit('lock-screen'),
  'asleep': (a) => a.powerMonitor.emit('suspend'),
  'signed out (cookie)': (a) => a.cookie('sb-x-auth-token', '', true),
  'another firm (cookie)': (a) => a.cookie('sme-firma', 'p1.firmaB'),
  'another firm (the page says so)': (a) => a.vonSeite('insel:besitzer', 'p1|firmaB'),
  'nobody any more (the page says so)': (a) => a.vonSeite('insel:besitzer', null),
  'the page loads anew': (a) => a.appSeite.navigiert(),
  'the island is switched off': (a) => a.insel.schalten(false),
  'the island\'s window crashed': (a) => a.inselFenster().webContents.emit('render-process-gone'),
  'the app quits': (a) => a.insel.shutdown(),
};
for (const [was, tun] of Object.entries(AUS)) {
  for (const wo of ['waiting', 'given']) {
    test(`${was}, ${wo}: nothing is left, neither file nor sentence`, async (t) => {
      const a = await aufbau(t);
      await a.dazu('a.pdf');
      let zug = null;
      if (wo === 'given') { await a.fragen(); zug = a.auftrag().zug; assert.ok(a.holen(zug, 0)); }
      const vorher = a.zurInsel.length;
      await tun(a);
      await a.ruhe();
      if (zug !== null) {
        const h = a.handler.get('insel:zug-datei');
        assert.equal(h(a.ev(), zug, 0), null);
        // What the page still reports brings nothing back
        a.vonSeite('insel:zug-meldung', { zug, art: 'ende', faden: null, imChat: false, fehler: 'x' });
        await a.vor(3 * MIN);
      }
      const neu = a.zurInsel.slice(vorher).filter(([k]) => k === 'insel:dateien').map(([, d]) => d);
      assert.ok(neu.every((d) => !d.text && !d.dateien.length), JSON.stringify(neu));
      if (!/crashed|quits|switched off/.test(was)) assert.ok(neu.some((d) => d.verworfen));
      if (/switched off|crashed|quits/.test(was)) return;
      assert.deepEqual(await a.namen(), []);
      if (zug !== null) assert.equal(a.zustand().zustand, 'ruhe');
      if (/firm|nobody|signed|loads/.test(was)) assert.deepEqual(a.aufgeraeumt(), [], 'the page is somebody else\'s by now');
    });
  }
}

test('another firm in the middle of a turn, then failure, Stopp and time limit: nothing of the first firm lies at the field', async (t) => {
  for (const danach of ['ende', 'stopp', 'frist', 'besitzer']) {
    await t.test(danach, async (t2) => {
      const a = await aufbau(t2);
      await a.dazu('Lohn A.pdf');
      await a.fragen('Was verdient Huber?');
      if (danach !== 'besitzer') await a.cookie('sme-firma', 'p1.firmaB');
      if (danach === 'ende') await a.melden({ art: 'ende', faden: null, imChat: false, fehler: 'Netz' });
      if (danach === 'stopp') await a.ruf('insel:zug', { was: 'stopp' });
      if (danach === 'frist') await a.vor(3 * MIN);
      if (danach === 'besitzer') await a.melden({ art: 'ende', faden: null, imChat: false, grund: 'besitzer' });
      const s = a.gemeldet();
      assert.deepEqual([s.dateien, s.text], [[], undefined]);
      assert.equal(a.zustand().zustand, 'ruhe');
      assert.equal(a.zustand().gefragt, undefined);
    });
    t.mock.timers.reset();
  }
});

const sitzung = (konto, nr = 1) => `base64-${Buffer.from(JSON.stringify({ access_token: `kopf.${Buffer.from(JSON.stringify({ iss: 'x', sub: konto, nr })).toString('base64url')}.unterschrift` })).toString('base64url')}`;
for (const wo of ['waiting', 'given']) {
  test(`another account over the first one, without signing out, ${wo}: nothing is left; the same one with a fresh token keeps all`, async (t) => {
    const a = await aufbau(t);
    await a.cookie('sb-x-auth-token', sitzung('p1'));
    await a.dazu('a.pdf');
    await a.cookie('sb-x-auth-token', sitzung('p1', 2));
    assert.deepEqual(await a.namen(), ['a.pdf']);
    if (wo === 'given') await a.fragen();
    await a.cookie('sb-x-auth-token', sitzung('p2'));
    assert.deepEqual(await a.namen(), []);
    assert.equal(a.gemeldet().verworfen, true);
    if (wo === 'given') assert.equal(a.holen(a.auftrag().zug, 0), null);
    assert.deepEqual(a.aufgeraeumt(), []);
  });
}

test('the same firm again, a fresh token and the very first answer discard nothing', async (t) => {
  const a = await aufbau(t, { firma: null });
  assert.equal((await a.dazu('a.pdf')).ok, false, 'which firm, the cookies do not say yet');
  await a.cookie('sme-firma', 'p1.firmaA');
  assert.equal((await a.dazu('a.pdf')).ok, true, 'what the page said before counts from now on');
  await a.cookie('sme-firma', 'p1.firmaA');
  a.vonSeite('insel:besitzer', ICH);
  assert.deepEqual(await a.namen(), ['a.pdf']);
});

test('401 from the server: gone', async (t) => {
  let status = 200;
  const a = await aufbau(t, { server: () => [status, {}] });
  await a.dazu('a.pdf');
  status = 401;
  a.insel.neuLaden();
  await a.vor(1000);
  assert.deepEqual(await a.namen(), []);
});

test('the page crashes before the chat has it: back; after that it is as without files', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  a.absturz();
  await a.ruhe();
  assert.deepEqual(await a.namen(), ['a.pdf']);
  assert.equal(a.gemeldet().text, 'Welche Frist?');
  assert.equal(a.zustand().zustand, 'ruhe');
});

test('dropped while a turn runs: that turn never gets it, the question after it does', async (t) => {
  const a = await aufbau(t);
  await a.ruf('insel:fragen', { text: 'Hallo', botId: null });
  const { zug } = a.auftrag();
  assert.equal(a.auftrag().dateien, undefined);
  assert.equal((await a.dazu('a.pdf')).ok, true);
  assert.equal(a.holen(zug, 0), null);
  await a.ruf('insel:zug', { was: 'stopp' });
  assert.deepEqual(await a.namen(), ['a.pdf'], 'Esc ends the turn, not the file');
  await a.vor(2000);
  await a.ruf('insel:fragen', { text: 'Hallo', botId: null });
  await a.melden({ art: 'faden', faden: FADEN });
  await a.melden({ art: 'teil', text: 'Guten Tag' });
  await a.melden({ art: 'ende', faden: FADEN, imChat: false });
  await a.ruf('insel:zug', { was: 'eingabe', text: 'Und das?', dateien: (await a.stand()).dateien.map((d) => d.kennung) });
  assert.equal(a.auftrag().text, 'Und das?');
  assert.equal(a.auftrag().dateien.length, 1);
  await a.ruf('insel:datei-weg', null);
  assert.ok(a.holen(a.auftrag().zug, 0), 'taking away what waits does not touch a turn');
});

test('pointing never takes a file along, a question replaced by pointing gives back only the files', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  a.insel.anzeige.melden({ art: 'zeigen', hoert: true });
  a.insel.anzeige.melden({ art: 'gewaehlt', ziel: false });
  a.insel.anzeige.melden({ art: 'satz', text: 'Was ist das?' });
  await a.ruhe();
  assert.equal(a.auftrag().text, 'Was ist das?');
  assert.equal(a.auftrag().dateien, undefined);
  assert.deepEqual(await a.namen(), ['a.pdf']);
  await a.ruf('insel:zug', { was: 'stopp' });
  await a.vor(2000);
  await a.fragen();
  const alt = a.auftrag().zug;
  a.insel.anzeige.melden({ art: 'zeigen', hoert: true });
  a.insel.anzeige.melden({ art: 'gewaehlt', ziel: false });
  a.insel.anzeige.melden({ art: 'satz', text: 'Nein, das hier' });
  await a.ruhe();
  assert.ok(a.stopps().includes(alt));
  assert.equal(a.auftrag().text, 'Nein, das hier');
  assert.equal(a.auftrag().dateien, undefined);
  assert.deepEqual(await a.namen(), ['a.pdf']);
  assert.equal(a.gemeldet().text, '');
});

test('typing after pointing takes no file along either, even if the window says so', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  a.insel.anzeige.melden({ art: 'zeigen', hoert: false });
  a.insel.anzeige.melden({ art: 'gewaehlt', ziel: false });
  await a.ruf('insel:zug', { was: 'eingabe', text: 'Was ist das?', dateien: (await a.stand()).dateien.map((d) => d.kennung) });
  assert.equal(a.auftrag().text, 'Was ist das?');
  assert.equal(a.auftrag().dateien, undefined);
});

test('a question that shows other files than those waiting does not go', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  const [{ kennung }] = (await a.stand()).dateien;
  await a.dazu('b.pdf');
  await a.ruf('insel:fragen', { text: 'Frist?', botId: null, dateien: [kennung] });
  assert.equal(a.auftrag(), undefined);
  assert.equal(a.gemeldet().text, 'Frist?');
});

test('a page that takes no files never gets the sentence without them, and nothing goes through the address', async (t) => {
  // It takes files when they are dropped and is replaced by one that does not
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.dazu('b.pdf');
  a.vonSeite('insel:zuege', false);
  await a.fragen();
  assert.equal(a.auftrag(), undefined, 'it waits for the page');
  await a.vor(8000);
  assert.equal(a.auftrag(), undefined);
  assert.deepEqual(a.wege, []);
  assert.equal(a.gemeldet().alt, true);
  assert.equal(a.gemeldet().text, 'Welche Frist?');
  assert.deepEqual(await a.namen(), ['a.pdf', 'b.pdf']);
  const [{ kennung }] = (await a.stand()).dateien;
  assert.equal(await a.ruf('insel:datei-chat', { kennung }), true);
  assert.equal(a.chatDateien[0].name, 'a.pdf');
  assert.ok(Buffer.isBuffer(a.chatDateien[0].daten));
  assert.deepEqual(await a.namen(), ['b.pdf']);
});

test('the page comes back in time: the turn goes out with its files, also with one read while it was away', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  a.vonSeite('insel:zuege', false);
  assert.equal((await a.dazu('b.pdf')).ok, true);
  await a.fragen();
  await a.vor(2000);
  a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
  assert.equal(a.auftrag().dateien.length, 2);
  assert.ok(a.holen(a.auftrag().zug, 0));
});

test('an older page, and as long as it is not switched on: the island offers nothing and takes nothing', async (t) => {
  for (const [name, o] of [['older page', { kann: undefined }], ['no owner', { kann: { dateien: true, besitzer: null } }], ['switched off', { mitDateien: false }]]) {
    await t.test(name, async (t2) => {
      const a = await aufbau(t2, { ...o, ...(name === 'older page' ? { kann: {} } : {}) });
      assert.equal((await a.ruf('insel:hallo')).einstellungen.dateienHier, false);
      assert.equal((await a.dazu('a.pdf')).ok, false);
      assert.deepEqual(await a.namen(), []);
    });
    t.mock.timers.reset();
  }
  await t.test('and gone again when the page is gone', async (t2) => {
    const a = await aufbau(t2);
    assert.equal((await a.ruf('insel:hallo')).einstellungen.dateienHier, true);
    a.appSeite.navigiert();
    assert.equal((await a.ruf('insel:hallo')).einstellungen.dateienHier, false);
  });
});

test('mail: all files she sees, from the memory here; a strange id, too much or another owner sends nothing', async (t) => {
  const a = await aufbau(t, { server: { '/api/mail/send': [200, {}] } });
  await a.dazu('a.pdf', 3);
  await a.dazu('b.pdf', 4);
  const k = (await a.stand()).dateien.map((d) => d.kennung);
  const mails = () => a.gesendet.filter((g) => g.pfad === '/api/mail/send');
  const mail = (dateien) => a.ruf('insel:mail', { an: 'x@y.ch', betreff: 'B', text: 'T', dateien });
  assert.equal((await mail([k[0], crypto.randomUUID()])).ok, false);
  assert.equal((await mail(['C:\\Users\\ich\\a.pdf'])).ok, false);
  assert.equal(mails().length, 0);
  assert.deepEqual(await a.namen(), ['a.pdf', 'b.pdf']);
  assert.equal((await mail(k)).ok, true);
  assert.deepEqual(JSON.parse(mails()[0].init.body).attachments.map((x) => [x.filename, Buffer.from(x.data, 'base64').length]), [['a.pdf', 3], ['b.pdf', 4]]);
  assert.deepEqual(await a.namen(), []);
  await a.dazu('gross.pdf', 3 * 1024 * 1024 + 1);
  assert.match((await mail((await a.stand()).dateien.map((d) => d.kennung))).meldung, /Zu gross/);
  assert.equal(mails().length, 1);
  assert.deepEqual(await a.namen(), ['gross.pdf']);
});

test('a mail the server refuses leaves the files, the old way with one file stays', async (t) => {
  const a = await aufbau(t, { server: { '/api/mail/send': [500, {}] } });
  await a.dazu('a.pdf');
  assert.equal((await a.ruf('insel:mail', { an: 'x@y.ch', dateien: (await a.stand()).dateien.map((d) => d.kennung) })).ok, false);
  assert.deepEqual(await a.namen(), ['a.pdf']);
  await a.ruf('insel:mail', { an: 'x@y.ch', dateien: [{ name: 'alt.pdf', type: '', base64: 'QUJD' }] });
  assert.equal(JSON.parse(a.gesendet.at(-1).init.body).attachments[0].filename, 'alt.pdf');
  await a.ruf('insel:datei-chat', { name: 'alt.pdf', type: 'x', daten: new ArrayBuffer(3) });
  assert.equal(a.chatDateien[0].name, 'alt.pdf');
});

test('no name, no sentence and no owner in the log, and nothing on the disk', async (t) => {
  const a = await aufbau(t);
  await a.dazu('Lohn Huber.pdf');
  await a.fragen('Was verdient Huber?');
  await a.melden({ art: 'dateiNein', i: 0, name: 'Lohn Huber.pdf', satz: 'Nein Huber' });
  await a.melden({ art: 'ende', faden: null, imChat: false, fehler: 'Nein Huber' });
  await a.dazu('Lohn Huber.pdf');
  await a.fragen('Was verdient Huber?');
  await a.vor(3 * MIN);
  await a.cookie('sme-firma', 'p1.firmaB');
  assert.ok(a.log.some((z) => /^dateien: 1/.test(z)));
  assert.doesNotMatch(a.log.join('\n'), /Huber|Lohn|verdient|firma/);
  assert.deepEqual(fs.readdirSync(a.ordner), ['insel.json']);
  assert.doesNotMatch(fs.readFileSync(path.join(a.ordner, 'insel.json'), 'utf8'), /Huber/);
});

test('main.js: the page that navigated and the one that crashed are told apart, and files are not switched on', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /'did-navigate', \(\) => \{ appSeite\.navigiert\(\);/);
  assert.match(main, /'render-process-gone', appSeite\.abgestuerzt\)/);
  assert.match(main, /const DATEIEN_AN = false;/);
  assert.match(main, /herkunft: appSenderOrigin, adresse: HAUPT_URL, insel: \(\) => insel, mitDateien: DATEIEN_AN \}/);
});

const EINST = (a) => a.zurInsel.filter(([k]) => k === 'insel:einstellungen').at(-1)[1];
const WECHSEL = {
  'signed out': (a) => a.cookie('sb-x-auth-token', '', true),
  'signed out, then somebody else in': async (a) => { await a.cookie('sb-x-auth-token', '', true); await a.cookie('sb-x-auth-token', sitzung('p2')); },
  'somebody else over the first one': (a) => a.cookie('sb-x-auth-token', sitzung('p2')),
  'another firm': (a) => a.cookie('sme-firma', 'p1.firmaB'),
  '401 for the profile': async (a) => { a.lage['/api/profile'] = [401, {}]; a.insel.neuLaden(); await a.vor(1000); },
  '401 for what runs': async (a) => { a.lage['/api/runs/laufend'] = [401, {}]; await a.vor(MIN); },
};
for (const [was, tun] of Object.entries(WECHSEL)) {
  test(`${was}, without a load: no file is taken for the owner before, only once the page says whose app it is`, async (t) => {
    const lage = {};
    const a = await aufbau(t, { server: (p) => lage[p] });
    a.lage = lage;
    await a.cookie('sb-x-auth-token', sitzung('p1'));
    assert.equal((await a.dazu('vorher.pdf')).ok, true);
    await tun(a);
    const r = await a.dazu('B.pdf');
    assert.equal(r.ok, false);
    assert.match(r.satz, /«B\.pdf» liegt nicht mehr bereit/);
    assert.deepEqual(await a.namen(), []);
    assert.equal(EINST(a).dateienHier, false, 'the window knows it');
    if (!/401/.test(was)) { a.vonSeite('insel:besitzer', ICH); assert.equal((await a.dazu('B.pdf')).ok, false, 'a page left behind says the owner before'); }
    a.vonSeite('insel:besitzer', 'p2|firmaB');
    assert.equal((await a.dazu('B.pdf')).ok, false, 'the cookies do not say so');
    await a.cookie('sb-x-auth-token', sitzung('p2'));
    await a.cookie('sme-firma', 'p2.firmaB');
    assert.equal((await a.dazu('B.pdf')).ok, true);
    assert.equal(EINST(a).dateienHier, true);
  });
}

test('the page says the new firm before the cookie does: files from the moment both say the same', async (t) => {
  const a = await aufbau(t);
  a.vonSeite('insel:besitzer', 'p1|firmaB');
  assert.equal((await a.dazu('A.pdf')).ok, false);
  await a.cookie('sme-firma', 'p1.firmaB');
  assert.equal((await a.dazu('B.pdf')).ok, true);
  a.vonSeite('insel:besitzer', 'p1|firmaB');
  assert.deepEqual(await a.namen(), ['B.pdf']);
});

test('at the start the page and the firm are there before the account is read: possible from then on', async (t) => {
  const a = await aufbau(t, { kontoSpaet: true });
  assert.equal((await a.dazu('a.pdf')).ok, false);
  await a.vor(1000);
  assert.equal(EINST(a).dateienHier, true);
  assert.equal((await a.dazu('a.pdf')).ok, true);
});

test('a person without a firm: page and cookie write it the same way', async (t) => {
  const a = await aufbau(t, { firma: 'p1.-', kann: { dateien: true, besitzer: 'p1|-' } });
  assert.equal((await a.dazu('a.pdf')).ok, true);
});

for (const wo of ['/api/profile', '/api/runs/laufend']) {
  test(`one false 401 from ${wo}: files are gone, and possible again once the server knows her, without a word of the page`, async (t) => {
    const lage = {};
    const a = await aufbau(t, { server: (p) => lage[p] });
    await a.dazu('a.pdf');
    lage[wo] = [401, {}];
    if (wo === '/api/profile') a.insel.neuLaden();
    await a.vor(30_000);
    assert.deepEqual(await a.namen(), []);
    assert.equal(EINST(a).dateienHier, false);
    delete lage[wo];
    lage['/api/runs/laufend'] = [500, {}];
    await a.vor(6 * MIN);
    assert.equal(EINST(a).dateienHier, false, 'an error is no answer');
    delete lage['/api/runs/laufend'];
    await a.vor(MIN);
    assert.equal(EINST(a).dateienHier, true);
    assert.equal((await a.dazu('b.pdf')).ok, true);
  });
  test(`a false 401 from ${wo}, and the page left meanwhile or is another one's: no way back`, async (t) => {
    for (const tun of [(a) => a.appSeite.navigiert(), (a) => a.vonSeite('insel:besitzer', null), (a) => a.cookie('sme-firma', 'p1.firmaB')]) {
      const lage = { [wo]: [401, {}] };
      const a = await aufbau(t, { server: (p) => lage[p] });
      a.insel.neuLaden();
      await a.vor(30_000);
      await tun(a);
      delete lage[wo];
      await a.vor(7 * MIN);
      assert.equal(EINST(a).dateienHier, false);
      assert.equal((await a.dazu('b.pdf')).ok, false);
      t.mock.timers.reset();
    }
  });
}

test('the owner changed after the sentence was in the chat: the turn ends, with a word', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  await a.melden({ art: 'faden', faden: FADEN });
  await a.melden({ art: 'teil', text: 'Der Lohn von Huber' });
  await a.melden({ art: 'ende', faden: FADEN, imChat: false, grund: 'besitzer' });
  const s = a.zustand();
  assert.equal(s.zustand, 'meldung');
  assert.match(s.satz, /gewechselt/);
  assert.equal(s.antwort, undefined);
  assert.equal(s.faden, undefined);
  assert.equal(EINST(a).dateienHier, false, 'whose app it is, nobody knows now');
  assert.equal((await a.dazu('b.pdf')).ok, false);
  await a.vor(7 * MIN);
  assert.equal(EINST(a).dateienHier, false, 'the server knows her, not whose page this is');
  await alt(a);
  assert.equal(await nehmen(a), null);
  a.vonSeite('insel:besitzer', ICH);
  assert.equal((await a.dazu('b.pdf')).ok, true, 'only the page itself can say so');
});

test('a 401 after the page refused a turn: the server alone does not lift that doubt either', async (t) => {
  const lage = {};
  const a = await aufbau(t, { server: (p) => lage[p] });
  await a.fragen();
  await a.melden({ art: 'ende', faden: null, imChat: false, grund: 'besitzer' });
  lage['/api/runs/laufend'] = [401, {}];
  await a.vor(MIN);
  delete lage['/api/runs/laufend'];
  await a.vor(7 * MIN);
  assert.equal(EINST(a).dateienHier, false);
});

test('a turn that waited for the page and is refused as not hers: nobody\'s, though the page named her when it came', async (t) => {
  const a = await aufbau(t);
  a.appSeite.navigiert();
  await a.ruf('insel:fragen', { text: 'Hallo', botId: null });
  a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
  assert.equal(EINST(a).dateienHier, true);
  await a.melden({ art: 'ende', faden: null, imChat: false, grund: 'besitzer' });
  assert.equal(EINST(a).dateienHier, false);
});

test('switched off, the page refuses a turn as not hers: the file for the chat is gone too', async (t) => {
  const a = await aufbau(t, { mitDateien: false });
  await a.fragen();
  await alt(a);
  await a.melden({ art: 'ende', faden: null, imChat: false, grund: 'besitzer' });
  assert.equal(await nehmen(a), null);
  assert.equal(STAND(a).length, 1);
  await alt(a);
  assert.equal(nehmen(a).name, 'Lohn.pdf', 'the page is not asked then, so nothing would lift a doubt');
});

test('the page had named the new owner before it refused the old turn: that word holds', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  a.vonSeite('insel:besitzer', 'p1|firmaB');
  await a.cookie('sme-firma', 'p1.firmaB');
  await a.melden({ art: 'ende', faden: null, imChat: false, grund: 'besitzer' });
  assert.deepEqual(await a.namen(), []);
  assert.equal((await a.dazu('b.pdf')).ok, true);
});

/** The island reads answers aloud by itself: her switch, the server's yes, nobody records */
const vorleser = async (t, mehr = {}) => {
  const a = await aufbau(t, { einstellungen: { vorlesen: true }, ton: [], server: (p) => ({ '/api/profile': [200, { id: 'p1' }], '/api/voice/status': [200, { tts: true }], '/api/runs/laufend': [200, { laufend: [] }] })[p], ...mehr });
  a.insel.neuLaden();
  await a.vor(1000);
  return a;
};
test('the owner changed while the answer is read aloud: silent at once', async (t) => {
  for (const [was, tun] of Object.entries({
    'the page says it': (a) => a.melden({ art: 'ende', faden: FADEN, imChat: false, grund: 'besitzer' }),
    'another firm (cookie)': (a) => a.cookie('sme-firma', 'p1.firmaB'),
    'another account (cookie)': (a) => a.cookie('sb-x-auth-token', sitzung('p2')),
  })) {
    const a = await vorleser(t);
    await a.fragen();
    await a.melden({ art: 'faden', faden: FADEN });
    await a.melden({ art: 'teil', text: 'Der Lohn von Huber ist hoch. Der von Meier auch. Mehr steht hier nicht.' });
    await a.vor(2000);
    const ton = () => a.zurInsel.filter(([k]) => k === 'insel:ton').map(([, d]) => d);
    assert.ok(ton().length && !ton().some((d) => d.still), `${was}: it reads`);
    const vorher = ton().length;
    const stelle = a.zurInsel.length;
    await tun(a);
    assert.ok(ton().slice(vorher).some((d) => d.still), was);
    // Before the island shows anything else: not only because the view changed
    const spur = a.zurInsel.slice(stelle).map(([k, d]) => (k === 'insel:ton' && d.still ? 'still' : k));
    if (spur.includes('insel:zug')) assert.ok(spur.indexOf('still') < spur.indexOf('insel:zug'), `${was}: ${spur}`);
    const danach = ton().length;
    await a.vor(5000);
    assert.equal(ton().slice(danach).filter((d) => !d.still).length, 0, was);
    t.mock.timers.reset();
  }
});

test('a frame inside the app\'s page is not the page', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await a.fragen();
  const { zug } = a.auftrag();
  const rahmen = { senderFrame: { url: 'https://app.test/chat' } };
  assert.equal(a.holen(zug, 0, rahmen), null);
  assert.equal(a.holen(zug, 0, { senderFrame: null }), null);
  a.hoerer.get('insel:zug-meldung')(a.ev(rahmen), { zug, art: 'ende', fehler: 'x' });
  a.hoerer.get('insel:besitzer')(a.ev(rahmen), 'p2|firmaB');
  a.hoerer.get('insel:zuege')(a.ev(rahmen), false);
  assert.ok(a.holen(zug, 0));
});

// «Im Chat fragen», also with the switch off: the file waits for the chat page
const STAND = (a) => a.zurInsel.filter(([k]) => k === 'insel:stand').map(([, d]) => d.satz);
const nehmen = (a, mehr) => a.handler.get('insel:datei-nehmen')(a.ev(mehr));
const alt = (a) => a.ruf('insel:datei-chat', { name: 'Lohn.pdf', type: 'application/pdf', daten: new Uint8Array(4).buffer });
test('the file for the chat: once, to the app window\'s page, for two minutes', async (t) => {
  const a = await aufbau(t, { mitDateien: false });
  await a.cookie('sb-x-auth-token', sitzung('p1'));
  await alt(a);
  assert.equal(nehmen(a, { sender: {} }), null, 'another window');
  assert.equal(nehmen(a, { fremd: true }), null);
  assert.equal(nehmen(a, { senderFrame: {} }), null);
  assert.equal(nehmen(a).name, 'Lohn.pdf');
  assert.equal(nehmen(a), null);
  await alt(a);
  await a.vor(2 * MIN - 1000);
  await a.cookie('sb-x-auth-token', sitzung('p1', 2));
  assert.equal(nehmen(a).name, 'Lohn.pdf', 'a fresh token is the same person');
  await alt(a);
  await a.vor(2 * MIN);
  assert.equal(nehmen(a), null);
});
for (const was of ['signed out', 'signed out, then somebody else in', 'somebody else over the first one', 'another firm']) {
  test(`the file for the chat, ${was}: gone, also when the first one comes back`, async (t) => {
    const a = await aufbau(t, { mitDateien: false });
    await a.cookie('sb-x-auth-token', sitzung('p1'));
    await alt(a);
    await WECHSEL[was](a);
    await a.cookie('sme-firma', 'p1.firmaA');
    await a.cookie('sb-x-auth-token', sitzung('p1'));
    assert.equal(nehmen(a), null);
  });
}

test('the page says another firm while the cookie still names the first one: the waiting file is not handed out', async (t) => {
  for (const wie of [(a) => a.vonSeite('insel:besitzer', 'p1|firmaB'), (a) => a.vonSeite('insel:zuege', true, { dateien: true, besitzer: 'p1|firmaB' })]) {
    const a = await aufbau(t);
    await alt(a);
    wie(a);
    assert.match(STAND(a).at(-1), /nicht mehr bereit/, 'at once, before anybody asks');
    a.vonSeite('insel:besitzer', ICH);
    assert.equal(nehmen(a), null, 'also not when the first one is back');
    await alt(a);
    wie(a);
    assert.equal(nehmen(a), null);
    a.vonSeite('insel:besitzer', 'p1|firmaB');
    await alt(a);
    assert.equal(await nehmen(a), null, 'dropped while the two do not agree');
    t.mock.timers.reset();
  }
});

test('the page says nobody after it had named her, or takes no files any more: the waiting file is gone, also for the next one it names', async (t) => {
  for (const wie of [(a) => a.vonSeite('insel:besitzer', null), (a) => a.vonSeite('insel:zuege', true, { dateien: true, besitzer: null }), (a) => a.vonSeite('insel:zuege', true, { dateien: false }), (a) => a.vonSeite('insel:zuege', true, undefined)]) {
    const a = await aufbau(t);
    await alt(a);
    wie(a);
    assert.match(STAND(a).at(-1), /nicht mehr bereit/, 'at once');
    assert.equal(await nehmen(a), null);
    await alt(a);
    assert.equal(await nehmen(a), null, 'dropped while nobody is named');
    await alt(a);
    a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
    assert.equal(nehmen(a).name, 'Lohn.pdf', 'dropped since, and now she is named');
    t.mock.timers.reset();
  }
});

test('the page goes and comes back as hers: the file still waits', async (t) => {
  const a = await aufbau(t);
  await alt(a);
  a.vonSeite('insel:zuege', false);
  a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
  assert.equal(nehmen(a).name, 'Lohn.pdf');
  assert.deepEqual(STAND(a), []);
});

test('a page that has just loaded asks before it says whose it is: the file waits for that word', async (t) => {
  const laden = async () => { const a = await aufbau(t); await alt(a); a.appSeite.navigiert(); return a; };
  const antwort = (p) => { const r = { da: false }; void Promise.resolve(p).then((d) => { r.da = true; r.d = d; }); return r; };
  for (const [was, sagen, kommt] of [
    ['hers', (a) => a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH }), true],
    ['nobody yet, then hers', async (a) => { a.vonSeite('insel:zuege', true, { dateien: true, besitzer: null }); await a.vor(1000); a.vonSeite('insel:besitzer', ICH); }, true],
    ['another firm', (a) => a.vonSeite('insel:zuege', true, { dateien: true, besitzer: 'p1|firmaB' }), false],
    ['takes no files', (a) => a.vonSeite('insel:zuege', true, { dateien: false }), false],
    ['nothing at all', () => {}, false],
    ['the firm changes meanwhile', (a) => a.cookie('sme-firma', 'p1.firmaB'), false],
  ]) {
    const a = await laden();
    const r = antwort(nehmen(a));
    await a.vor(1000);
    assert.equal(r.da, false, `${was}: not before`);
    await sagen(a);
    await a.vor(8000);
    assert.equal(r.da, true, was);
    assert.equal(r.d ? r.d.name : null, kommt ? 'Lohn.pdf' : null, was);
    assert.equal(STAND(a).length, kommt ? 0 : 1, was);
    assert.equal(await nehmen(a), null, was);
    t.mock.timers.reset();
  }
  // It loads anew while it waits: the page that is gone gets nothing, the next one does
  const a = await laden();
  const weg = antwort(nehmen(a));
  await a.vor(1000);
  a.appSeite.navigiert();
  const neu = antwort(nehmen(a));
  a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
  await a.ruhe();
  assert.deepEqual([weg.da, weg.d], [true, null]);
  assert.equal(neu.d.name, 'Lohn.pdf');
});

test('nobody signed in: no file for the chat, with the switch and without', async (t) => {
  for (const mitDateien of [true, false]) {
    for (const o of [{ konto: null, firma: null }, { konto: null }]) {
      const a = await aufbau(t, { mitDateien, ...o });
      await alt(a);
      assert.equal(STAND(a).length, 1, 'at once');
      assert.equal(await nehmen(a), null);
      assert.equal(STAND(a).length, 1);
      t.mock.timers.reset();
    }
    const b = await aufbau(t, { mitDateien: false, firma: null });
    await alt(b);
    assert.equal(nehmen(b).name, 'Lohn.pdf', 'switched off a server without the firm is enough, as before');
    t.mock.timers.reset();
  }
});

test('after a 401 neither files nor the one for the chat, until the server knows her', async (t) => {
  for (const mitDateien of [true, false]) {
    const lage = { '/api/runs/laufend': [401, {}] };
    const a = await aufbau(t, { mitDateien, server: (p) => lage[p] });
    await a.vor(30_000);
    await alt(a);
    assert.equal(await nehmen(a), null);
    assert.equal(STAND(a).length, 1);
    if (mitDateien) assert.equal((await a.dazu('b.pdf')).ok, false);
    delete lage['/api/runs/laufend'];
    await a.vor(MIN);
    await alt(a);
    assert.equal(nehmen(a).name, 'Lohn.pdf');
    t.mock.timers.reset();
  }
});

test('the app\'s old address in the window: its page may be somebody else\'s and gets nothing, takes no turn and names nobody', async (t) => {
  for (const mitDateien of [false, true]) {
    const a = await aufbau(t, { mitDateien });
    const dort = { alteAdresse: true };
    await alt(a);
    assert.equal(nehmen(a, dort), null);
    assert.equal(nehmen(a).name, 'Lohn.pdf', 'the page of the right one still does');
    if (mitDateien) {
      await a.dazu('a.pdf');
      await a.fragen();
      assert.equal(a.holen(a.auftrag().zug, 0, dort), null);
      a.hoerer.get('insel:besitzer')(a.ev(dort), 'p2|firmaB');
      assert.ok(a.holen(a.auftrag().zug, 0));
    }
    a.appSeite.navigiert();
    a.hoerer.get('insel:zuege')(a.ev(dort), true, { dateien: true, besitzer: ICH });
    assert.equal(a.appSeite.da(), false);
    t.mock.timers.reset();
  }
});

test('one false 401 from /api/profile: asked again after 20 s, once, and the file for the chat goes again', async (t) => {
  for (const mitDateien of [false, true]) {
    const lage = {};
    const a = await aufbau(t, { mitDateien, server: (p) => lage[p] });
    const fragen = () => a.gesendet.filter((g) => g.pfad === '/api/profile').length;
    lage['/api/profile'] = [401, {}];
    a.insel.neuLaden();
    await a.vor(1000);
    const bisher = fragen();
    delete lage['/api/profile'];
    await a.vor(20_000);
    assert.equal(fragen(), bisher + 1);
    await alt(a);
    assert.equal(nehmen(a).name, 'Lohn.pdf');
    // It stays: once soon, then the slow pace, and after a good answer the next one is again a first one
    lage['/api/profile'] = [401, {}];
    a.insel.neuLaden();
    await a.vor(1000);
    const dann = fragen();
    await a.vor(4 * MIN);
    assert.equal(fragen(), dann + 1);
    t.mock.timers.reset();
  }
});

test('a page that takes no more turns is still heard about whose it is, and the file for the chat waits for that word', async (t) => {
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  await alt(a);
  a.vonSeite('insel:zuege', false);
  assert.deepEqual(await a.namen(), ['a.pdf'], 'the owner stays for what runs');
  const r = Promise.resolve(nehmen(a));
  a.vonSeite('insel:besitzer', 'p1|firmaB');
  assert.deepEqual(await a.namen(), []);
  await a.vor(9000);
  assert.equal(await r, null);
  t.mock.timers.reset();
  const b = await aufbau(t);
  await alt(b);
  b.vonSeite('insel:zuege', false);
  const s = Promise.resolve(nehmen(b));
  await b.vor(1000);
  b.vonSeite('insel:besitzer', ICH);
  await b.vor(9000);
  assert.equal((await s).name, 'Lohn.pdf');
  // One that never said so, or takes no files, is not heard about it
  b.vonSeite('insel:zuege', true, { dateien: false });
  b.vonSeite('insel:zuege', false);
  b.vonSeite('insel:besitzer', ICH);
  assert.equal((await b.dazu('b.pdf')).ok, false);
  await alt(b);
  const u = Promise.resolve(nehmen(b));
  await b.vor(9000);
  assert.equal(await u, null);
});

test('a page that loads while the server is in doubt about her waits too, and her word ends the doubt', async (t) => {
  const lage = { '/api/runs/laufend': [401, {}] };
  const a = await aufbau(t, { server: (p) => lage[p] });
  await a.vor(30_000);
  await alt(a);
  a.appSeite.navigiert();
  const r = Promise.resolve(nehmen(a));
  await a.vor(1000);
  a.vonSeite('insel:zuege', true, { dateien: true, besitzer: ICH });
  await a.vor(9000);
  assert.equal((await r).name, 'Lohn.pdf');
});

test('a cookie of the same name from another address changes nothing', async (t) => {
  const a = await aufbau(t, { fremde: [{ name: 'sme-firma', value: 'p9.x', domain: 'alt.vercel.app' }, { name: 'sb-x-auth-token', value: sitzung('p9'), domain: 'alt.vercel.app' }] });
  await a.dazu('a.pdf');
  await alt(a);
  for (const domain of ['alt.vercel.app', 'evil-app.test', 'x.app.test', 'pp.test']) {
    await a.cookie('sme-firma', 'p1.firmaB', false, domain);
    await a.cookie('sb-x-auth-token', sitzung('p2'), false, domain);
    await a.cookie('sb-x-auth-token', '', true, domain);
  }
  assert.deepEqual(await a.namen(), ['a.pdf']);
  assert.equal(nehmen(a).name, 'Lohn.pdf');
  await a.cookie('sme-firma', 'p1.firmaB', false, 'test', { hostOnly: true });
  await a.cookie('sb-x-auth-token', '', true, 'test', { hostOnly: true });
  assert.equal((await a.dazu('b.pdf')).ok, true, 'one for the address above alone never reaches the app');
  await a.cookie('sme-firma', 'p1.firmaB', false, '.test', { hostOnly: false });
  assert.deepEqual(await a.namen(), [], 'one for the whole domain is ours');
});

test('switched off, the file for the chat falls to a 401 or a change: the island says so, once and without its name', async (t) => {
  for (const [was, tun] of Object.entries(WECHSEL)) {
    const lage = {};
    const a = await aufbau(t, { mitDateien: false, server: (p) => lage[p] });
    a.lage = lage;
    await tun(a);
    assert.deepEqual(STAND(a), [], 'nothing waited');
    t.mock.timers.reset();
    const lage2 = {};
    const b = await aufbau(t, { mitDateien: false, server: (p) => lage2[p] });
    b.lage = lage2;
    await alt(b);
    await tun(b);
    assert.deepEqual(STAND(b), ['Die Datei für den Chat liegt nicht mehr bereit. Leg sie nochmals ab.'], was);
    assert.equal(nehmen(b), null);
    t.mock.timers.reset();
  }
});

test('only of the turn that runs: for another number the memory is not even asked', async (t) => {
  const speicher = require('./dateien');
  const { createDateien } = speicher;
  const gefragt = [];
  speicher.createDateien = (...o) => { const d = createDateien(...o); const { holen } = d; d.holen = function (n, i) { gefragt.push(n); return holen.call(this, n, i); }; return d; };
  t.after(() => { speicher.createDateien = createDateien; });
  const a = await aufbau(t);
  await a.dazu('a.pdf');
  a.holen(1, 0);
  await a.fragen();
  const { zug } = a.auftrag();
  for (const n of [zug + 1, zug - 1, String(zug), null]) assert.equal(a.holen(n, 0), null);
  assert.deepEqual(gefragt, []);
  assert.ok(a.holen(zug, 0));
  assert.deepEqual(gefragt, [zug]);
});

test('the island\'s window is told of files only when they are switched on', async (t) => {
  for (const mitDateien of [true, false]) {
    const a = await aufbau(t, { mitDateien });
    const e = (await a.ruf('insel:hallo')).einstellungen;
    assert.equal(e.mitDateien, mitDateien || undefined);
    assert.equal('mitDateien' in e, mitDateien);
    a.insel.seiteDa();
    assert.equal('mitDateien' in EINST(a), mitDateien);
    t.mock.timers.reset();
  }
});

test('switched off: the island\'s window hears nothing of files, whatever happens, and a turn is what it was in 1.0.27', async (t) => {
  for (const [was, tun] of Object.entries({ ...AUS, ...WECHSEL })) {
    if (/crashed|quits|401/.test(was)) continue;
    const a = await aufbau(t, { mitDateien: false });
    await a.cookie('sb-x-auth-token', sitzung('p1'));
    await a.ruf('insel:fragen', { text: 'Welche Frist?', botId: null, dateien: [] });
    assert.deepEqual(Object.keys(a.auftrag()).sort(), ['abgeben', 'botId', 'geschuetzt', 'gezeigt', 'huelle', 'steuern', 'text', 'zug']);
    await a.melden({ art: 'faden', faden: FADEN });
    await tun(a);
    await a.ruhe();
    assert.deepEqual(a.zurInsel.filter(([k]) => k === 'insel:dateien'), [], was);
    if (was !== 'the island is switched off') assert.equal('dateien' in await a.ruf('insel:hallo'), false);
    t.mock.timers.reset();
  }
});

test('the file for the chat, somebody else there and nobody told the shell: the comparison alone keeps it', () => {
  const { createAppSeite } = require('./app-seite');
  const handler = new Map();
  const wc = { mainFrame: {} };
  let wer = '["p1","p1.firmaA"]';
  let gesagt = 0;
  const seite = createAppSeite({ ipcMain: { on() {}, handle: (k, f) => handler.set(k, f) }, fenster: () => ({ webContents: wc, isDestroyed: () => false }), herkunft: () => 'https://app.test', adresse: 'https://app.test', insel: () => ({ wer: () => wer, darfChatDatei: () => true, chatDateiFort() { gesagt++; } }), warten: () => 1, ohne() {} });
  const hol = () => handler.get('insel:datei-nehmen')({ sender: wc, senderFrame: wc.mainFrame });
  seite.bereitlegen({ name: 'a', type: '', daten: 1 });
  wer = '["p1","p1.firmaB"]';
  assert.equal(hol(), null);
  wer = '["p1","p1.firmaA"]';
  assert.equal(hol(), null, 'refused once, gone');
  assert.equal(gesagt, 1);
  seite.bereitlegen({ name: 'a', type: '', daten: 1 });
  assert.equal(hol().name, 'a');
});
