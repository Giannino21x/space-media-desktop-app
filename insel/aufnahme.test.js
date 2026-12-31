const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createAufnahme, createMeeting, MEETING_GILT_MS } = require('./aufnahme');
const { meetingAus } = require('./regeln');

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

test('Steno im Online-Meeting steht in der Liste der Hülle; leer heisst nein, nicht gelesen heisst unbekannt', () => {
  const ok = (daten) => ({ ok: true, status: 200, daten });
  const steno = { id: 'steno:1', titel: 'Wartet im Warteraum: Teams', bot: 'Steno', art: 'meeting', meetingId: 'm1', pausiert: false };
  assert.equal(meetingAus(ok({ laufend: [{ id: 'r1', titel: 'Offerte' }, steno] })), true);
  assert.equal(meetingAus(ok({ laufend: [{ ...steno, pausiert: true }] })), true, 'auch in der Pause');
  assert.equal(meetingAus(ok({ laufend: [{ id: 'r1', titel: 'Meeting: vorbereiten' }] })), false, 'ein Titel zählt nicht');
  assert.equal(meetingAus(ok({ laufend: [] })), false);
  assert.equal(meetingAus(ok({ laufend: [{ id: 'r1' }], stenoUnbekannt: true })), null, 'der Server konnte die Sitzungen nicht lesen');
  assert.equal(meetingAus(ok({ laufend: [steno], stenoUnbekannt: true })), true);
  for (const nichts of [undefined, null, ok(null), ok({}), ok({ laufend: null }), { ok: false, status: 500, daten: { laufend: [] } }, { ok: false, status: 401, daten: null }]) {
    assert.equal(meetingAus(nichts), null);
  }
});

test('Meeting: nur eine frische Antwort mit Nein erlaubt das Mitlesen, und es beginnt nur einmal', () => {
  let zeit = 1000; let beginnt = 0;
  const m = createMeeting({ beginnt: () => { beginnt++; }, jetzt: () => zeit });
  assert.equal(m.keins, false, 'noch keine Antwort');
  m.melden(false);
  assert.equal(m.keins, true);
  m.melden(null);
  assert.equal(m.keins, false, 'Fehler');
  assert.equal(beginnt, 0);
  m.melden(false);
  assert.equal(m.keins, true, 'wieder eine Antwort');
  m.melden(true); m.melden(true); m.melden(null); m.melden(true);
  assert.equal(m.keins, false);
  assert.equal(beginnt, 1, 'ein Fehler dazwischen unterbricht nicht noch einmal, was sie von Hand vorlesen lässt');
  m.melden(false);
  zeit += MEETING_GILT_MS - 1;
  assert.equal(m.keins, true);
  zeit += 1;
  assert.equal(m.keins, false, 'zu alt: Ruhezustand oder eine Anfrage, die hängt');
});

test('insel.js wertet jede Runde aus, auch die gescheiterte', () => {
  const quelle = require('node:fs').readFileSync(require('node:path').join(__dirname, 'insel.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(quelle, /const laufend = await api\('\/api\/runs\/laufend'\);\n\s+imMeeting = meetingAus\(laufend\);\n\s+meeting\.melden\(imMeeting\);/);
  assert.match(quelle, /finally \{\n\s+lageLaeuft = false;\n\s+if \(imMeeting === null\) meeting\.melden\(null\);/);
  assert.match(quelle, /const liestSelbst = \(\) => [^\n]*&& meeting\.keins &&/);
  assert.match(quelle, /createMeeting\(\{ beginnt: \(\) => vorlesen\.still\(\) \}\)/);
});

test('main.js hört auf die Meldung, nur von Seiten der App, und die Insel fragt danach', () => {
  const lesen = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, f), 'utf8');
  const main = lesen('../main.js');
  assert.match(main, /ipcMain\.on\('insel:aufnahme', \(event, offen\) => \{ if \(appSenderOrigin\(event\)\) aufnahme\.melden\(event\.sender, offen\); \}\)/);
  assert.match(main, /seite: \{ keineAufnahme: \(\) => aufnahme\.keine,/);
  assert.match(main, /beginnt: \(\) => \{ if \(insel\) insel\.appNimmtAuf\(\); \}/);
  assert.match(lesen('../preload.js'), /version: 13,[\s\S]*aufnahme: \(offen\) => ipcRenderer\.send\('insel:aufnahme'/);
});
