// The host with a fake Electron and a fake hook: who may answer, what stops it, that nothing runs unseen.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

function aufbau(o = {}) {
  const w = { kanaele: {}, gesendet: [], fenster: [], rufe: [], an: true, hakenAn: 0, log: [] };
  const hook = new EventEmitter();
  hook.start = () => { w.hakenAn++; };
  hook.stop = () => { w.hakenAn--; };
  class Fenster {
    constructor(opt) {
      this.o = opt; this.sichtbar = false; this.weg = false; this.wc = new EventEmitter();
      Object.assign(this.wc, { send: (k, d) => w.gesendet.push([opt.title, k, d]), setWindowOpenHandler() {} });
      this.webContents = this.wc;
      w.fenster.push(this);
    }
    loadFile() { if (this.o.title === 'SPACE Computer steuern') setImmediate(() => w.kanaele['steuern:bereit']({ sender: this.wc })); }
    setAlwaysOnTop() {} setIgnoreMouseEvents() {} setBounds() {} getBounds() { return { x: 0, y: 0, width: 480, height: 300 }; }
    showInactive() { this.sichtbar = true; } hide() { this.sichtbar = false; } isVisible() { return this.sichtbar; } isDestroyed() { return this.weg; } destroy() { this.weg = true; }
  }
  const power = new EventEmitter();
  const bild = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const electron = {
    app: { isPackaged: false, getAppMetrics: () => [{ pid: process.pid, type: 'Browser' }, { pid: 4711, type: 'Tab' }, { pid: 4712, type: 'GPU' }] }, BrowserWindow: Fenster, powerMonitor: power, shell: {},
    ipcMain: { handle: (k, f) => { w.kanaele[k] = f; }, removeHandler: (k) => { delete w.kanaele[k]; } },
    screen: { getPrimaryDisplay: () => bild, getCursorScreenPoint: () => w.zeiger || { x: 5000, y: 0 }, screenToDipRect: (_f, r) => r, getDisplayMatching: () => bild },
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
  w.host = createSteuernHost({ an: () => w.an, einschalten: () => { w.an = true; }, helferBauen: (a) => { w.helferAngaben = a; return helfer; }, log: (z) => w.log.push(z) });
  w.hook = hook;
  w.power = power;
  w.leiste = () => w.fenster.find((x) => x.o.title === 'SPACE Computer steuern');
  w.lage = () => w.gesendet.filter((g) => g[1] === 'steuern:lage').at(-1)[2];
  w.taste = (was, id, sender = w.leiste().webContents) => w.kanaele['steuern:taste']({ sender }, { was, id });
  w.warteAuf = async (zustand) => { for (let i = 0; i < 200; i++) { if (w.gesendet.length && w.lage().zustand === zustand) return; await new Promise((r) => setTimeout(r, 5)); } throw new Error(`kam nie: ${zustand}`); };
  w.zu = () => { w.host.shutdown(); Module._load = alt; };
  return w;
}
const klick = [{ art: 'klicken', nummer: 1 }];
const nachSchonfrist = () => new Promise((r) => setTimeout(r, 420));

test('the question: only the bar answers, not in the first moment, and only the question that stands there', async () => {
  const w = aufbau();
  try {
    assert.equal((await w.host.aufruf('z', {})).ok, true);
    assert.equal(w.leiste().isVisible(), true);
    const lauf = w.host.aufruf('z', { schritte: klick });
    await w.warteAuf('fragt');
    const { id } = w.lage().frage;
    w.taste('ja', id);
    assert.throws(() => w.taste('ja', id, {}), /Nicht erlaubt/);
    await nachSchonfrist();
    w.taste('ja', id + 1);
    assert.ok(!w.rufe.includes('druecken'));
    w.taste('ja', id);
    assert.equal((await lauf).ok, true);
    assert.ok(w.rufe.includes('druecken'));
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

test('a click of the person pauses, «Weiter» goes on; a click on the bar is no take-over', async () => {
  const w = aufbau();
  try {
    await w.host.aufruf('z', {});
    w.vor = (b) => { if (b === 'baum') { w.vor = null; w.hook.emit('mousedown', { button: 1 }); } };
    assert.match((await w.host.aufruf('z', {})).text, /selbst geklickt/);
    assert.equal(w.lage().zustand, 'pause');
    w.taste('weiter');
    w.kanaele['steuern:flaechen']({ sender: w.leiste().webContents }, [{ x: 0, y: 0, width: 100, height: 40 }]);
    w.zeiger = { x: 10, y: 10 };
    w.vor = (b) => { if (b === 'baum') { w.vor = null; w.hook.emit('mousedown', { button: 1 }); } };
    assert.equal((await w.host.aufruf('z', {})).ok, true);
  } finally { w.zu(); }
});

test('nothing runs unseen: no hook, locked screen, crashed bar', async () => {
  let w = aufbau({ ohneHook: true });
  try { assert.equal((await w.host.aufruf('z', {})).ok, false); assert.deepEqual(w.rufe, []); } finally { w.zu(); }
  w = aufbau();
  try {
    w.power.emit('lock-screen');
    assert.equal((await w.host.aufruf('z', {})).ok, false);
    assert.deepEqual(w.rufe, []);
    w.power.emit('unlock-screen');
    w.vor = (b) => { if (b === 'baum') w.leiste().webContents.emit('render-process-gone'); };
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
    w.taste('nein', id);
    assert.match((await lauf).text, /ausgeschaltet/);
    assert.match((await w.host.aufruf('z', {})).text, /ausgeschaltet/);
    assert.deepEqual(w.rufe, []);
    const zweiter = w.host.aufruf('z2', {});
    await w.warteAuf('fragt');
    await nachSchonfrist();
    w.taste('ja', w.lage().frage.id);
    assert.equal((await zweiter).ok, true);
    assert.equal(w.an, true);
  } finally { w.zu(); }
});

test('the helper gets every process of the app as «eigene», asked at its start', () => {
  const w = aufbau();
  try { assert.deepEqual(w.helferAngaben.eigene(), [process.pid, 4711, 4712]); } finally { w.zu(); }
});
