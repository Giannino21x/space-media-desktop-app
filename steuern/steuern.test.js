// The host with a fake Electron, a fake hook and the island's real states: who may answer, what stops it, that nothing runs unseen.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { EventEmitter } = require('node:events');
const { createBuehne } = require('../insel/buehne');
const { haeltGezeigtes, zugLaeuft } = require('../insel/zustand');

function aufbau(o = {}) {
  const w = { da: true, zeiger: false, fenster: [], rufe: [], an: true, hakenAn: 0, log: [] };
  const hook = new EventEmitter();
  hook.start = () => { w.hakenAn++; };
  hook.stop = () => { w.hakenAn--; };
  class Fenster {
    constructor(opt) {
      this.o = opt; this.sichtbar = false; this.weg = false; this.wc = new EventEmitter();
      Object.assign(this.wc, { send() {}, setWindowOpenHandler() {} });
      this.webContents = this.wc;
      w.fenster.push(this);
    }
    loadFile() {}
    setAlwaysOnTop() {} setIgnoreMouseEvents() {} setBounds() {} getBounds() { return { x: 0, y: 0, width: 480, height: 300 }; }
    showInactive() { this.sichtbar = true; } hide() { this.sichtbar = false; } isVisible() { return this.sichtbar; } isDestroyed() { return this.weg; } destroy() { this.weg = true; }
  }
  const power = new EventEmitter();
  const bild = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const electron = {
    app: { isPackaged: false, getAppMetrics: () => [{ pid: process.pid, type: 'Browser' }, { pid: 4711, type: 'Tab' }, { pid: 4712, type: 'GPU' }] }, BrowserWindow: Fenster, powerMonitor: power, shell: {},
    screen: { getPrimaryDisplay: () => bild, screenToDipRect: (_f, r) => r, screenToDipPoint: (p) => p, getDisplayMatching: () => bild },
  };
  const alt = Module._load;
  Module._load = function laden(name, ...rest) {
    if (name === 'electron') return electron;
    if (name === 'uiohook-napi') { if (o.ohneHook) throw new Error('kein Hook'); return { uIOhook: hook, UiohookKey: {} }; }
    return alt.call(this, name, ...rest);
  };
  for (const m of ['./steuern', '../insel/hook']) delete require.cache[require.resolve(m)];
  const { createSteuernHost } = require('./steuern');
  const f = { id: '7:1:1', programm: 'testfenster', x: 0, y: 0, breite: 400, hoehe: 300 };
  const knopf = { id: 'a', rolle: 'knopf', name: 'Senden', x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true };
  const helfer = {
    async ruf(befehl) {
      w.rufe.push(befehl);
      if (w.vor) await w.vor(befehl);
      if (befehl === 'vorne') return f;
      if (befehl === 'baum') return { fenster: f, elemente: [knopf] };
      if (befehl === 'bild') return { daten: 'X', mime: 'image/png', breite: 400, hoehe: 300, x: 0, y: 0, faktor: 1 };
      return true;
    },
    beenden() {},
  };
  // The island: its states are the real ones, its window is `w.da`
  const buehne = createBuehne({ zeichnen() {}, wirkung: (e) => { if (e.art === 'stoppen') w.host.stopp(e); if (['weiter', 'halten', 'loslassen'].includes(e.art)) w.host[e.art](); } });
  const anzeige = { melden: buehne.ereignis, auftreten: async () => {}, sichtbar: () => w.da, ueber: () => w.zeiger, frei: () => !zugLaeuft(buehne.stand) && !haeltGezeigtes(buehne.stand), ausweichen: async (p) => { w.rufe.push('ausweichen'); w.weg = p; } };
  w.host = createSteuernHost({ frei: () => w.frei !== false, zeigenFrei: () => w.zeigenFrei !== false, anzeige, gezeigtes: (k) => (w.gezeigt && w.gezeigt[k]) || null, an: (wolke) => w.an && (!wolke || w.wolke === true), einschalten: (wolke) => { w.an = true; if (wolke) w.wolke = true; }, helferBauen: (a) => { w.helferAngaben = a; return helfer; }, log: (z) => w.log.push(z) });
  w.hook = hook;
  w.power = power;
  w.lage = () => buehne.stand;
  w.buehne = buehne;
  w.warteAuf = async (zustand) => { for (let i = 0; i < 200; i++) { if (w.lage().zustand === zustand) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error(`kam nie: ${zustand}`); };
  w.zu = () => { w.host.shutdown(); buehne.aus(); Module._load = alt; };
  return w;
}
const klick = [{ art: 'klicken', nummer: 1 }];
const nachSchonfrist = () => new Promise((r) => setTimeout(r, 420));

test('a turn stopped before it touched the computer does not begin to steer afterwards', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const w = aufbau();
  try {
    w.gezeigt = { neu: { ergebnis: { ok: true, text: 'Feld' }, ort: { fenster: '7:1:1', x: 0, y: 0, breite: 10, hoehe: 10 } } };
    w.wolke = true;
    // It only wrote so far: the host has never heard of it
    w.buehne.ereignis({ art: 'frage', text: 'Schreib Anna' });
    w.buehne.ereignis({ art: 'stopp' });
    t.mock.timers.tick(900);
    const spaet = await w.host.aufruf('alt', { schritte: klick });
    assert.equal(spaet.ok, false);
    assert.match(spaet.text, /gestoppt/);
    assert.deepEqual([w.rufe, w.host.arbeitet, w.lage().satz], [[], false, 'Gestoppt'], 'nothing ran, nothing new on the island');
    // A turn that fetched what she has just pointed at is the new one, and one in the cloud carries its own number
    assert.equal(w.host.gezeigtes('korrektur', 'neu').ok, true);
    assert.equal((await w.host.aufruf('korrektur', {})).ok, true);
    w.host.zugEnde('korrektur');
    assert.equal((await w.host.aufruf('wolke', {}, { wolke: true })).ok, true);
    w.host.zugEnde('wolke');
    // The stopped one stays stopped, any other is free again after four seconds
    t.mock.timers.tick(4_000);
    assert.match((await w.host.aufruf('alt', {})).text, /gestoppt/);
    assert.equal((await w.host.aufruf('spaeter', {})).ok, true);
  } finally { w.zu(); }
});

test('another account signs in while nothing runs: that is no stop, the first turn with the permission works', async () => {
  const w = aufbau();
  try {
    w.frei = false;
    w.host.schalterGeaendert();
    assert.equal((await w.host.aufruf('davor', {})).ok, false);
    assert.deepEqual(w.rufe, []);
    w.frei = true;
    w.host.schalterGeaendert();
    assert.equal((await w.host.aufruf('erster', {})).ok, true);
    // …and the permission going away ends the turn that runs
    w.frei = false;
    w.host.schalterGeaendert();
    assert.equal(w.host.arbeitet, false);
  } finally { w.zu(); }
});

test('her next sentence takes the turn\'s place: the old one is stopped, the new one stays on the island', async () => {
  const w = aufbau();
  try {
    w.buehne.ereignis({ art: 'frage', text: 'Schreib Anna' });
    await w.host.aufruf('a', {});
    const lauf = w.host.aufruf('a', { schritte: klick });
    await w.warteAuf('fragt');
    for (const e of [{ art: 'zeigen', hoert: true }, { art: 'gewaehlt', ziel: true }, { art: 'satz', text: 'Nein, das andere' }]) w.buehne.ereignis(e);
    assert.match((await lauf).text, /gestoppt|Nein gesagt/);
    assert.equal(w.rufe.includes('druecken'), false);
    assert.deepEqual([w.lage().zustand, w.lage().zug, w.lage().gefragt], ['denkt', 2, 'Nein, das andere']);
    assert.match((await w.host.aufruf('a', {})).text, /gestoppt/);
    assert.equal(w.lage().zustand, 'denkt');
    assert.equal((await w.host.aufruf('b', {})).ok, true);
    assert.deepEqual([w.lage().zustand, w.lage().zug], ['handelt', 2]);
  } finally { w.zu(); }
});

test('she points while a question stands: it waits for her, her click to point answers nothing, and without a sentence she can still say yes', async () => {
  const w = aufbau();
  try {
    w.buehne.ereignis({ art: 'frage', text: 'Schreib Anna' });
    await w.host.aufruf('a', {});
    const lauf = w.host.aufruf('a', { schritte: klick });
    await w.warteAuf('fragt');
    const { id } = w.lage().frage;
    w.buehne.ereignis({ art: 'zeigen', hoert: true });
    w.hook.emit('mousedown', { button: 1 });
    w.hook.emit('mouseup', { button: 1 });
    w.buehne.ereignis({ art: 'gewaehlt', ziel: true });
    await nachSchonfrist();
    assert.equal(w.lage().daneben.zustand, 'fragt');
    w.buehne.ereignis({ art: 'satz', text: '' });
    assert.deepEqual([w.lage().zustand, w.lage().frage.id], ['fragt', id]);
    w.host.antwort(id, true);
    // her click may have changed something: it looks again before it presses
    assert.match((await lauf).text, /Schau neu/);
    assert.equal(w.rufe.includes('druecken'), false);
    assert.equal((await w.host.aufruf('a', {})).ok, true);
  } finally { w.zu(); }
});

test('she points in the middle of a step: it ends there, the next call waits, Esc stops both', async () => {
  const w = aufbau();
  try {
    w.buehne.ereignis({ art: 'frage', text: 'Räum auf' });
    w.vor = async (b) => { if (b === 'baum') { w.vor = null; w.buehne.ereignis({ art: 'zeigen', hoert: true }); } };
    assert.match((await w.host.aufruf('a', {})).text, /selbst geklickt/);
    const vorher = w.rufe.length;
    const naechster = w.host.aufruf('a', { schritte: klick });
    await nachSchonfrist();
    assert.deepEqual([w.rufe.length, w.lage().zustand, w.lage().daneben.zustand], [vorher, 'zeigt', 'pause']);
    w.hook.emit('keydown', { keycode: 1 });
    assert.match((await naechster).text, /gestoppt/);
    assert.deepEqual([w.rufe.length, w.lage().satz], [vorher, 'Gestoppt']);
  } finally { w.zu(); }
});

test('switched on for the first time outside a turn: the island asks, only a click there is a yes', async () => {
  const w = aufbau(); w.an = false;
  try {
    let p = w.host.einschaltenFragen({ wolke: true });
    w.host.schalterGeaendert(); // some setting was reported (that the question stands there is one): the switch is still off, the question stays
    assert.deepEqual([w.lage().zustand, w.lage().frage.art, w.lage().frage.wolke], ['fragt', 'einschalten', true]);
    assert.equal(w.host.einschaltenFragen({}), null); // one question at a time
    w.host.antwort(w.lage().frage.id, true); // in its first moment nothing counts
    assert.equal(w.lage().zustand, 'fragt');
    await nachSchonfrist();
    w.host.antwort(w.lage().frage.id, true);
    assert.equal(await p, true);
    assert.deepEqual([w.lage().satz, w.hakenAn], ['Eingeschaltet', 0]);
    w.an = true; // the island switches it on after that yes
    p = w.host.einschaltenFragen({});
    w.hook.emit('mousedown', { button: 1 }); // somewhere else: no answer
    assert.equal(w.lage().zustand, 'fragt');
    w.hook.emit('keydown', { keycode: 1 });
    assert.deepEqual([await p, w.lage().zustand], [false, 'ruhe']);
    p = w.host.einschaltenFragen({});
    w.buehne.ereignis({ art: 'stopp' });
    assert.deepEqual([await p, w.lage().satz], [false, 'Gestoppt']);
    // a turn that begins takes its place; while one is on there is none; unseen it is a no
    p = w.host.einschaltenFragen({});
    const erster = w.host.aufruf('z', {});
    assert.equal(await p, false);
    assert.equal((await erster).ok, true);
    assert.equal(w.lage().zustand, 'handelt');
    assert.equal(w.host.einschaltenFragen({}), null);
    w.host.zugEnde('z');
    w.da = false;
    assert.equal(await w.host.einschaltenFragen({}), false);
    assert.deepEqual([w.lage().zustand, w.hakenAn], ['ruhe', 0]);
  } finally { w.zu(); }
});

test('after a no a page may bring the question up again only after a minute, the sheet at the island at once', async (t) => {
  const w = aufbau(); w.an = false;
  const echt = Date.now;
  let vor = 0;
  t.mock.method(Date, 'now', () => echt() + vor);
  const nein = async (p) => { assert.notEqual(p, null); w.hook.emit('keydown', { keycode: 1 }); assert.equal(await p, false); };
  try {
    await nein(w.host.einschaltenFragen({ vonSeite: true }));
    for (let i = 0; i < 50; i++) assert.equal(w.host.einschaltenFragen({ vonSeite: true }), null);
    assert.deepEqual([w.lage().zustand, w.hakenAn], ['ruhe', 0]);
    vor = 59_000;
    assert.equal(w.host.einschaltenFragen({ vonSeite: true }), null);
    assert.ok(w.host.seiteWartetMs() > 0 && w.host.seiteWartetMs() <= 1000);
    await nein(w.host.einschaltenFragen({})); // she clicks the sheet: at once, and her no there holds the page back too
    vor = 118_000;
    assert.equal(w.host.einschaltenFragen({ vonSeite: true }), null);
    vor = 120_000;
    // unanswered counts as a no: here the island never shows it, at the 55 s the same way out
    w.da = false;
    assert.equal(await w.host.einschaltenFragen({ vonSeite: true }), false);
    w.da = true;
    assert.equal(w.host.einschaltenFragen({ vonSeite: true }), null);
    vor = 181_000;
    assert.equal(w.host.seiteWartetMs(), 0);
    await nein(w.host.einschaltenFragen({ vonSeite: true }));
  } finally { w.zu(); }
});

test('the question: a click counts not in the first moment, and only the question that stands there', async () => {
  const w = aufbau();
  try {
    assert.equal((await w.host.aufruf('z', {})).ok, true);
    assert.equal(w.lage().satz, 'Überlegt');
    const lauf = w.host.aufruf('z', { schritte: klick });
    await w.warteAuf('fragt');
    const { id } = w.lage().frage;
    w.host.antwort(id, true);
    await nachSchonfrist();
    w.host.antwort(id + 1, true);
    assert.ok(!w.rufe.includes('druecken'));
    w.host.antwort(id, true);
    assert.equal((await lauf).ok, true);
    assert.ok(w.rufe.includes('druecken'));
    assert.equal(w.lage().zustand, 'handelt');
    w.host.zugEnde('z');
    assert.equal(w.lage().satz, 'Fertig');
  } finally { w.zu(); }
});

test('what she pointed at: handed out for the turn without any switch, and the steering starts there', async () => {
  const w = aufbau();
  try {
    w.an = false;
    w.gezeigt = { k: { ergebnis: { ok: true, text: 'T' }, ort: { fenster: '7:1:1', x: 0, y: 0, breite: 40, hoehe: 20 } } };
    assert.equal(w.host.gezeigtes('z', 'falsch').ok, false);
    assert.deepEqual(w.host.gezeigtes('z', 'k'), { ok: true, text: 'T' });
    assert.deepEqual(w.rufe, []);
    assert.equal(w.lage().zustand, 'ruhe');
    // Two answers of the server, each for itself: the yes for pointing opens no call, and without it nothing comes out
    w.an = true;
    w.frei = false;
    assert.equal(w.host.gezeigtes('z', 'k').ok, true);
    assert.equal((await w.host.aufruf('z', {})).ok, false);
    assert.deepEqual(w.rufe, []);
    w.frei = true;
    w.zeigenFrei = false;
    assert.deepEqual(w.host.gezeigtes('z', 'k'), { ok: false, text: '' });
    assert.match((await w.host.aufruf('z', {})).text, /Auf Nummer 1 hat die Person gezeigt/);
  } finally { w.zu(); }
});

test('Esc stops the open question and the whole turn; the end of the turn frees the hook', async () => {
  const w = aufbau();
  try {
    await w.host.aufruf('z', {});
    const lauf = w.host.aufruf('z', { schritte: klick });
    await w.warteAuf('fragt');
    w.hook.emit('keydown', { keycode: 1 });
    assert.match((await lauf).text, /gestoppt/);
    assert.equal(w.lage().satz, 'Gestoppt');
    assert.match((await w.host.aufruf('z', { schritte: klick })).text, /gestoppt/);
    assert.ok(!w.rufe.includes('druecken'));
    assert.equal((await w.host.aufruf('neu', {})).ok, true);
    assert.equal(w.hakenAn, 1);
  } finally { w.zu(); }
  assert.equal(w.hakenAn, 0);
});

test('a click of the person pauses, «Weiter» goes on; a click on the island is no take-over', async () => {
  const w = aufbau();
  try {
    await w.host.aufruf('z', {});
    w.vor = (b) => { if (b === 'baum') { w.vor = null; w.hook.emit('mousedown', { button: 1 }); } };
    assert.match((await w.host.aufruf('z', {})).text, /selbst geklickt/);
    assert.equal(w.lage().zustand, 'pause');
    w.buehne.ereignis({ art: 'weiter' });
    w.zeiger = true;
    w.vor = (b) => { if (b === 'baum') { w.vor = null; w.hook.emit('mousedown', { button: 1 }); } };
    assert.equal((await w.host.aufruf('z', {})).ok, true);
  } finally { w.zu(); }
});

test('nothing runs unseen: no hook, locked screen, no island', async () => {
  let w = aufbau({ ohneHook: true });
  try { assert.equal((await w.host.aufruf('z', {})).ok, false); assert.deepEqual(w.rufe, []); } finally { w.zu(); }
  w = aufbau();
  try {
    w.power.emit('lock-screen');
    assert.equal((await w.host.aufruf('z', {})).ok, false);
    assert.deepEqual(w.rufe, []);
    w.power.emit('unlock-screen');
    w.vor = (b) => { if (b === 'baum') w.da = false; };
    assert.equal((await w.host.aufruf('y', {})).ok, false);
    assert.ok(!w.rufe.includes('bild'));
  } finally { w.zu(); }
});

test('switched off: one offer per turn, a yes switches on and goes on', async () => {
  const w = aufbau();
  try {
    w.an = false;
    const lauf = w.host.aufruf('z', {});
    await w.warteAuf('fragt');
    const { art, id } = w.lage().frage;
    assert.equal(art, 'einschalten');
    await nachSchonfrist();
    w.host.antwort(id, false);
    assert.match((await lauf).text, /ausgeschaltet/);
    assert.match((await w.host.aufruf('z', {})).text, /ausgeschaltet/);
    assert.deepEqual(w.rufe, []);
    const zweiter = w.host.aufruf('z2', {});
    await w.warteAuf('fragt');
    await nachSchonfrist();
    w.host.antwort(w.lage().frage.id, true);
    assert.equal((await zweiter).ok, true);
    assert.equal(w.an, true);
  } finally { w.zu(); }
});

test('a turn in the cloud: switched on is not enough, she first reads where the screen goes; once', async () => {
  const w = aufbau();
  try {
    const lauf = w.host.aufruf('insel-1', {}, { wolke: true });
    await w.warteAuf('fragt');
    const { art, wolke, id } = w.lage().frage;
    assert.deepEqual([art, wolke, w.rufe], ['einschalten', true, []]);
    await nachSchonfrist();
    w.host.antwort(id, true);
    assert.equal((await lauf).ok, true);
    w.host.zugEnde('insel-1');
    assert.equal((await w.host.aufruf('insel-2', {}, { wolke: true })).ok, true);
    // A turn on her computer never needed it
    w.wolke = false;
    w.host.zugEnde('insel-2');
    assert.equal((await w.host.aufruf('hier', {})).ok, true);
  } finally { w.zu(); }
});

test('the helper gets every process of the app as «eigene», asked at its start', () => {
  const w = aufbau();
  try { assert.deepEqual(w.helferAngaben.eigene(), [process.pid, 4711, 4712]); } finally { w.zu(); }
});

test('the island moves away before the mouse goes to a place', async () => {
  const w = aufbau();
  try {
    await w.host.aufruf('z', {});
    const lauf = w.host.aufruf('z', { schritte: [{ art: 'scrollen', nummer: 1, richtung: 'runter' }] });
    assert.equal((await lauf).ok, true);
    assert.ok(w.rufe.indexOf('ausweichen') >= 0 && w.rufe.indexOf('ausweichen') < w.rufe.indexOf('scrollen'));
  } finally { w.zu(); }
});

test('a question that ends by itself, and a turn nobody ends, leave nothing on the screen', async () => {
  const w = aufbau();
  try {
    await w.host.aufruf('z', {});
    const lauf = w.host.aufruf('z', { schritte: klick });
    await w.warteAuf('fragt');
    w.host.zugEnde('z');
    await lauf;
    assert.notEqual(w.lage().zustand, 'fragt');
    assert.notEqual(w.lage().zustand, 'handelt');
  } finally { w.zu(); }
});
