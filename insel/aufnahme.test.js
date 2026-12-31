const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createAufnahme } = require('./aufnahme');

const seite = (id) => Object.assign(new EventEmitter(), { id });
function neu() {
  const w = { beginnt: 0 };
  w.a = createAufnahme({ haupt: () => 1, beginnt: () => { w.beginnt++; } });
  return w;
}

test('ohne Meldung gilt: nicht vorlesen (ältere App-Seite)', () => {
  const { a } = neu();
  assert.equal(a.keine, false);
  a.melden(seite(2), false);
  assert.equal(a.keine, false, 'ein anderes Fenster spricht nicht für das App-Fenster');
});

test('die App nimmt auf: es beginnt einmal, danach ist wieder frei', () => {
  const w = neu(); const s = seite(1);
  w.a.melden(s, false);
  assert.equal(w.a.keine, true);
  w.a.melden(s, true); w.a.melden(s, true);
  assert.equal(w.a.keine, false);
  assert.equal(w.beginnt, 1);
  w.a.melden(s, false);
  assert.equal(w.a.keine, true);
});

test('nimmt ein zweites Fenster der App auf, gilt es auch; ist es zu, nicht mehr', () => {
  const w = neu(); const zweites = seite(2);
  w.a.melden(seite(1), false);
  w.a.melden(zweites, true);
  assert.equal(w.a.keine, false);
  assert.equal(w.beginnt, 1);
  zweites.emit('destroyed');
  assert.equal(w.a.keine, true);
});

test('Neuladen, Absturz, «weiss nicht» und alles, was kein Ja oder Nein ist: unbekannt, also nicht vorlesen', () => {
  for (const weg of [(a, s) => s.emit('did-navigate'), (a, s) => s.emit('render-process-gone'), (a, s) => a.melden(s, null), (a, s) => a.melden(s, 'false'), (a, s) => a.melden(s)]) {
    const { a } = neu(); const s = seite(1);
    a.melden(s, false);
    weg(a, s);
    assert.equal(a.keine, false);
    a.melden(s, false);
    assert.equal(a.keine, true, 'die neue Seite meldet sich wieder');
  }
});

test('main.js hört auf die Meldung, nur von Seiten der App, und die Insel fragt danach', () => {
  const lesen = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, f), 'utf8');
  const main = lesen('../main.js');
  assert.match(main, /ipcMain\.on\('insel:aufnahme', \(event, offen\) => \{ if \(appSenderOrigin\(event\)\) aufnahme\.melden\(event\.sender, offen\); \}\)/);
  assert.match(main, /seite: \{ keineAufnahme: \(\) => aufnahme\.keine,/);
  assert.match(main, /beginnt: \(\) => \{ if \(insel\) insel\.appNimmtAuf\(\); \}/);
  assert.match(lesen('../preload.js'), /version: 12,[\s\S]*aufnahme: \(offen\) => ipcRenderer\.send\('insel:aufnahme'/);
});
