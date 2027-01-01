// node --test teilen/teilen.test.js: who gets a screen, what the page learns of it, and that every way out answers.
// The same with a real page, real keys and pictures: steuern/probe/teilen-lauf.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { ansicht, createTeilen, gewaehlt, MAC_RECHT } = require('./teilen');
const { seitenHerkunft } = require('../fenster');

const lesen = (d) => fs.readFileSync(path.join(__dirname, '..', d), 'utf8').replace(/\r\n/g, '\n');
const URL_APP = 'https://app.space-media.ch/sitzungen/ablauf';
const papier = (leer = false) => ({ isEmpty: () => leer, toDataURL: () => 'data:image/png;base64,AA', toJPEG: () => Buffer.from('b') });
const QUELLEN = () => [
  { id: 'screen:0:0', name: 'Entire screen', thumbnail: papier(), appIcon: null },
  { id: 'window:11:0', name: 'Geheimer Titel', thumbnail: papier(), appIcon: papier() },
  { id: 'window:22:0', name: 'SPACE Insel', thumbnail: papier(), appIcon: null },
  { id: 'window:33:0', name: 'SPACE Engine', thumbnail: papier(), appIcon: null },
];

/** A shell of paper. `wahl`: what the person does in the picker, a value or a promise */
function huelle({ wahl = null, ...mehr } = {}) {
  const fenster = [];
  class Fenster extends EventEmitter {
    constructor(opts, id = 99) {
      super();
      Object.assign(this, { opts, id, weg: false, gezeigt: false, skripte: [], fokus: 0, webContents: Object.assign(new EventEmitter(), {
        mainFrame: { url: URL_APP }, isDestroyed: () => this.weg, setWindowOpenHandler() {}, ende: [], forcefullyCrashRenderer() { this.ende.push('weg'); this.emit('render-process-gone'); }, reload() { this.ende.push('neu'); },
        executeJavaScript: async (c) => { this.skripte.push(c); return c === 'wahl' ? h.wahl : undefined; },
      }) });
      fenster.push(this);
    }
    static getAllWindows() { return fenster.filter((f) => !f.weg); }
    async loadFile() {}
    isDestroyed() { return this.weg; }
    isVisible() { return this.gezeigt; }
    show() { this.gezeigt = true; if (h.beimZeigen) h.beimZeigen(this); }
    focus() { this.fokus++; }
    getBounds() { return { x: 100, y: 50, width: 1000, height: 800 }; }
    setBounds(b) { this.lage = b; }
    getMediaSourceId() { return `window:${this.id}:1`; }
    destroy() { if (!this.weg) { this.weg = true; this.emit('closed'); } }
  }
  const h = { wahl, fenster, geoeffnet: [], gelesen: 0 };
  h.app = new Fenster({}, 33);
  h.insel = new Fenster({}, 22);
  h.rahmen = h.app.webContents.mainFrame;
  h.teilen = createTeilen({
    BrowserWindow: Fenster, quellen: async () => { h.gelesen++; return QUELLEN(); }, fenster: () => h.app, teilbar: (w) => w === h.app, aussehen: () => 'dark', plattform: 'win32',
    darf: (e) => seitenHerkunft(e, { allowed: ['https://app.space-media.ch'], isDev: false }), oeffnen: (u) => h.geoeffnet.push(u), listeMs: 30, ...mehr,
  });
  h.fragen = (anders = {}) => new Promise((ja) => { h.teilen.anfrage({ frame: h.rahmen, videoRequested: true, audioRequested: false, userGesture: true, ...anders }, ja); });
  h.auswahlen = () => fenster.slice(2);
  h.gesehen = () => JSON.parse(h.auswahlen().at(-1).skripte[0].slice('zeigen('.length, -1));
  return h;
}

test('allowed: she picks a window, and only that goes out, without its title', async () => {
  const h = huelle({ wahl: { nr: 1, ton: true } });
  assert.deepEqual(await h.fragen(), { video: { id: 'window:11:0', name: 'Fenster' } });
  assert.ok(h.auswahlen()[0].weg);
  h.wahl = { nr: 0 };
  assert.deepEqual(await h.fragen(), { video: { id: 'screen:0:0', name: 'Bildschirm' } });
  assert.equal(h.auswahlen().length, 2, 'asked anew each time');
});

test('the list: the island and the picker are not in it, the app window is', async () => {
  const h = huelle();
  await h.fragen();
  const d = h.gesehen();
  assert.deepEqual(d.fenster.map((f) => [f.nr, f.name]), [[1, 'Geheimer Titel'], [2, 'SPACE Engine']]);
  assert.deepEqual(d.schirme.map((s) => s.name), ['Ganzer Bildschirm']);
  h.wahl = { nr: 2 };
  assert.equal((await h.fragen()).video.id, 'window:33:0');
});

test('refused before anything is read: no gesture, a frame, another address, a page that is gone, no picture wanted', async () => {
  const h = huelle({ wahl: { nr: 0 } });
  for (const nein of [{ userGesture: false }, { frame: { url: URL_APP } }, { frame: null }, { videoRequested: false }]) assert.equal(await h.fragen(nein), null, JSON.stringify(nein));
  for (const url of ['https://app.space-media.ch.evil.com/', 'http://localhost:3000/', 'file:///insel.html']) { h.rahmen.url = url; assert.equal(await h.fragen(), null, url); }
  assert.equal(h.gelesen + h.auswahlen().length, 0);
});

test('the permission request says the same, for the Mac\'s own picker too, and ends a page that goes past it', async () => {
  const h = huelle();
  const ja = { isMainFrame: true, requestingUrl: URL_APP };
  const wc = h.app.webContents;
  // as Electron does it: the picker is asked for inside the yes
  const fragen = (w, d, echt = true) => { const a = []; h.teilen.erlauben(w, d, (x) => { a.push(x); if (x && echt) a.push(h.teilen.optionen.useSystemPicker); }); return a; };
  assert.deepEqual(fragen(wc, ja), [true, false]);
  for (const [w, d] of [[h.insel.webContents, ja], [wc, { ...ja, isMainFrame: false }], [wc, { ...ja, requestingUrl: 'https://evil.com/' }], [wc, { requestingUrl: URL_APP }], [wc, null]]) assert.deepEqual(fragen(w, d), [false]);
  assert.deepEqual(wc.ende, []);
  // the older way: a yes, and nobody asks for a picker, also right after a real one
  assert.deepEqual(fragen(wc, ja, false), [true]);
  assert.deepEqual(wc.ende, ['weg']);
  await new Promise((ja) => { setImmediate(ja); });
  assert.deepEqual(wc.ende, ['weg', 'neu']);
  h.app.destroy();
  assert.deepEqual(fragen(wc, ja), [false]);
  assert.equal(huelle({ plattform: 'darwin' }).teilen.optionen.useSystemPicker, true);
});

test('every no answers: cancelled, closed, crashed, hidden, another page, a list that fails or never comes', async () => {
  const nie = new Promise(() => {});
  const h = huelle();
  assert.equal(await h.fragen(), null);
  h.wahl = nie;
  for (const was of [(w) => w.destroy(), (w) => w.webContents.emit('render-process-gone'), () => h.app.emit('hide'), () => h.app.webContents.emit('render-process-gone'), () => h.app.webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })]) {
    h.beimZeigen = was;
    assert.equal(await h.fragen(), null, String(was));
    assert.ok(h.auswahlen().at(-1).weg, String(was));
  }
  // a frame of the page, or a place in it, is no other page
  h.wahl = { nr: 0 };
  h.beimZeigen = () => { h.app.webContents.emit('did-start-navigation', { isMainFrame: false }); h.app.webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true }); };
  assert.ok(await h.fragen());
  // led away while she chose
  h.beimZeigen = () => { h.rahmen.url = 'https://evil.com/'; };
  assert.equal(await h.fragen(), null);
  assert.equal(h.app.listenerCount('hide') + h.app.webContents.listenerCount('did-start-navigation') + h.app.webContents.listenerCount('render-process-gone'), 0);
  for (const quellen of [async () => { throw new Error('x'); }, () => nie, async () => []]) {
    const k = huelle({ quellen, wahl: { nr: 0 } });
    assert.equal(await k.fragen(), null);
    assert.equal(k.gesehen().art, 'fehler');
  }
});

test('a second request while she chooses gets a no at once, the first stays', async () => {
  let fertig;
  const h = huelle({ wahl: new Promise((ja) => { fertig = ja; }) });
  const erste = h.fragen();
  assert.equal(await h.fragen(), null, 'while the list is read');
  await new Promise((ja) => { h.beimZeigen = ja; });
  assert.equal(await h.fragen(), null);
  assert.equal(h.auswahlen().length, 1);
  assert.equal(h.auswahlen()[0].fokus, 1);
  fertig({ nr: 1 });
  assert.equal((await erste).video.id, 'window:11:0');
});

test('sound: only when the page asks, she switches it on, and the computer can', async () => {
  const faelle = [[true, true, 'win32', true], [true, false, 'win32', false], [false, true, 'win32', false], [true, true, 'darwin', false]];
  for (const [verlangt, an, plattform, ja] of faelle) {
    const h = huelle({ wahl: { nr: 0, ton: an }, plattform });
    assert.equal((await h.fragen({ audioRequested: verlangt })).audio, ja ? 'loopback' : undefined, `${verlangt} ${an} ${plattform}`);
    assert.equal(h.gesehen().ton, verlangt && plattform === 'win32');
  }
});

test('a Mac without the permission: a sentence and the way to the settings, never a list', async () => {
  const h = huelle({ plattform: 'darwin', macRecht: () => 'denied', wahl: 'einstellungen' });
  assert.equal(await h.fragen(), null);
  assert.deepEqual(h.gesehen(), { art: 'recht', aussehen: 'dark' });
  assert.deepEqual(h.geoeffnet, [MAC_RECHT]);
  assert.equal(h.gelesen, 1, 'this puts the app into the list of the settings');
  h.wahl = { nr: 0 };
  assert.equal(await h.fragen(), null);
  assert.equal(h.geoeffnet.length, 1);
});

test('the picker\'s answer only names a place in the list', () => {
  const q = QUELLEN();
  for (const a of [null, undefined, 'x', {}, { nr: -1 }, { nr: 4 }, { nr: '0' }, { nr: 0.5 }, { nr: 'length' }]) assert.equal(gewaehlt(a, q, { ton: true }), null, JSON.stringify(a));
  assert.deepEqual(gewaehlt({ nr: 1, ton: 'ja' }, q, { ton: true }), { quelle: q[1], ton: false });
  assert.equal(ansicht([{ ...q[1], thumbnail: papier(true) }], {}).fenster[0].bild, null);
});

test('no title or picture leaves the memory', () => {
  for (const d of ['teilen/teilen.js', 'teilen/ui/teilen-ui.js']) assert.doesNotMatch(lesen(d).replace(/^\s*(\/\/|\/?\*).*$/gm, ''), /console|\blog\b|require\('(node:)?fs'\)|innerHTML|localStorage|fetch\(|ipc/, d);
  assert.match(lesen('teilen/teilen.js'), /partition: 'teilen'/); // in memory: no «persist:»
  assert.match(lesen('teilen/ui/teilen.html'), /default-src 'none'; script-src 'self'; style-src 'self'; img-src data:"/);
  assert.doesNotMatch(lesen('teilen/ui/teilen.html'), /checked|http:|https:/);
});

test('main.js: both ways go through the same check, and the page needs a gesture', () => {
  const m = lesen('main.js');
  for (const s of ["if (!details.mediaTypes || !details.mediaTypes.length) return teilen.erlauben(webContents, details, callback);", 'setDisplayMediaRequestHandler(teilen.anfrage, teilen.optionen);',
    "enableBlinkFeatures: 'GetDisplayMediaRequiresUserActivation'", '  darf: appSenderOrigin,\n', '  teilbar: (w) => teilbar.has(w),\n']) assert.equal(m.split(s).length, 2, s);
  assert.deepEqual([...m.matchAll(/teilbar\.add\((\w+)\)/g)].map((x) => x[1]), ['kind', 'fenster', 'mainWindow']);
  assert.equal(m.split('desktopCapturer').length, 3); // taken, and handed to teilen.js
});

test('the island\'s windows get the microphone and never a screen', () => {
  const zeile = /const nurTon = (.*);/.exec(lesen('insel/insel.js'))[1];
  const nurTon = (mediaTypes) => new Function('permission', 'details', `return ${zeile}`)('media', { mediaTypes });
  assert.deepEqual([['audio'], [], undefined, ['audio', 'video']].map(nurTon), [true, false, false, false]);
});

test('the page hears a no as in a browser, and a second request does not wait behind the first', async () => {
  const code = /\/\/ <bildschirm-nein>\n([\s\S]*?)\/\/ <\/bildschirm-nein>/.exec(lesen('preload.js'))[1];
  const nein = (name) => Object.assign(new Error(name), { name });
  let antwort;
  class MediaDevices { getDisplayMedia(v) { assert.ok(this instanceof MediaDevices); return antwort(v); } }
  const w = { MediaDevices, DOMException };
  new Function('window', `${code}; bildschirmNein(window);`)(w);
  const md = new MediaDevices();
  antwort = async (v) => v;
  assert.equal(await md.getDisplayMedia(7), 7);
  antwort = async () => { throw nein('AbortError'); };
  await assert.rejects(md.getDisplayMedia(), { name: 'NotAllowedError', message: 'Permission denied' });
  antwort = async () => { throw nein('NotReadableError'); };
  await assert.rejects(md.getDisplayMedia(), { name: 'NotReadableError' });
  let fertig;
  antwort = () => new Promise((ja) => { fertig = ja; });
  const erste = md.getDisplayMedia();
  await assert.rejects(md.getDisplayMedia(), { name: 'NotAllowedError' });
  fertig(1);
  assert.equal(await erste, 1);
  new Function('window', `${code}; bildschirmNein(window);`)({}); // no such thing in the page: nothing happens
});
