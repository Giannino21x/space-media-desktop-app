// The probes open windows and start programs: only through starten.cjs (never a console window) and, with a window, only
// on the invisible desktop. A probe on the person's screen had taken her focus (24.12.2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ordner = path.join(__dirname, 'probe');
const skripte = fs.readdirSync(ordner).filter((f) => f.endsWith('.cjs')).map((name) => [name, fs.readFileSync(path.join(ordner, name), 'utf8')]);

test('no probe starts a program on its own', () => {
  assert.ok(skripte.length >= 5);
  for (const [name, text] of skripte) if (name !== 'starten.cjs') assert.doesNotMatch(text, /child_process/, name);
  assert.match(fs.readFileSync(path.join(__dirname, 'helfer', 'bauen.cjs'), 'utf8'), /windowsHide: true/);
});

test('starten.cjs cannot be talked into a window', () => {
  const kind = require('node:child_process');
  const alt = {};
  const gesehen = [];
  for (const k of ['spawn', 'execFileSync', 'spawnSync']) { alt[k] = kind[k]; kind[k] = (_p, _a, o) => gesehen.push(o.windowsHide); }
  try {
    const s = require('./probe/starten.cjs');
    for (const k of ['starten', 'ausfuehren', 'abwarten']) { s[k]('x'); s[k]('x', [], { windowsHide: false }); }
  } finally { Object.assign(kind, alt); }
  assert.deepEqual(gesehen, [true, true, true, true, true, true]);
});

test('every probe with a window asks first whether it runs on the invisible desktop', () => {
  for (const [name, text] of skripte) {
    if (['starten.cjs', 'nebenan.cjs', 'geraete.cjs', 'papier.cjs', 'film.cjs'].includes(name)) continue;
    const frage = text.indexOf(name === 'ein-lauf.cjs' ? 'nurLauf();' : 'nurNebenan();');
    assert.ok(frage > 0, name);
    for (const tun of ["require('electron')", 'starten(', "require('../helfer')"]) { const n = text.indexOf(tun); assert.ok(n < 0 || n > frage, `${name}: ${tun}`); }
  }
});

test('no probe reaches a real device: the one way to start gives pretended ones, and without them it ends', () => {
  const g = require('./probe/geraete.cjs');
  const nebenan = skripte.find(([n]) => n === 'nebenan.cjs')[1];
  assert.match(nebenan, /knoten \? \[\] : SCHALTER\.map/);
  assert.match(nebenan, /test\(wo\(\)\)\) \{ nurScheingeraete\(\); return; \}/);
  assert.deepEqual(g.fehlende({ hasSwitch: (s) => s === 'mute-audio' }), ['use-fake-device-for-media-stream', 'use-fake-ui-for-media-stream']);
  // the clipboard is one in memory, and what it does not know fails instead of reaching the real one
  let echt = 0;
  const c = { readText: () => { echt++; return 'ECHT'; }, writeText: () => { echt++; }, read: () => { echt++; }, write: () => { echt++; }, clear: () => { echt++; }, writeImage: () => { echt++; } };
  g.scheinAblage(c);
  c.writeText('a');
  assert.equal(c.readText(), 'a');
  c.clear();
  assert.equal(c.readText(), '');
  assert.throws(() => c.writeImage(), /Zwischenablage/);
  assert.equal(echt, 0);
  const h = { start: () => { echt++; }, stop: () => { echt++; }, keyTap: () => { echt++; }, keyToggle: () => { echt++; } };
  g.scheinHaken(h);
  h.start(); h.stop();
  assert.throws(() => h.keyTap(1), /Tasten/);
  assert.equal(echt, 0);
  // Nobody switches the pretended devices off again
  for (const [name, text] of skripte) if (name !== 'geraete.cjs') assert.doesNotMatch(text, /removeSwitch|desktopCapturer|clipboard/, name);
});

test('real input is for one script only, and its devices stay pretended', () => {
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, [path.join(ordner, 'nebenan.cjs'), '--echte-eingabe', path.join(ordner, 'insel-lauf.cjs')], { windowsHide: true, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /nur für ein-lauf\.cjs/);
  for (const [name, text] of skripte) if (!['ein-lauf.cjs', 'nebenan.cjs'].includes(name)) assert.doesNotMatch(text, /echte-eingabe|nurLauf|hand\.exe/, name);
  const g = require('./probe/geraete.cjs');
  let echt = 0;
  const h = { start: () => { echt++; }, stop: () => {}, keyTap: () => { echt += 10; }, keyToggle: () => { echt += 10; } };
  g.scheinHaken(h, true);
  h.start();
  assert.throws(() => h.keyTap(1), /Tasten/);
  assert.equal(echt, 1);
});

test('the hand presses only where a window of the run is, and the person ends it', () => {
  const hand = fs.readFileSync(path.join(ordner, 'Hand.cs'), 'utf8');
  // Input leaves the program in two places: one asks for the person first, the other only lets go
  assert.equal(hand.split('SendInput((uint)').length, 3);
  assert.match(hand, /static void Senden\(params Eingabe\[\] e\) \{\s+Frei\(\);\s+if \(trocken\) return;/);
  for (const art of ['klick', 'runter']) assert.match(hand, new RegExp(`case "${art}": \\{ var h = Unter\\(\\);`));
  for (const art of ['halten', 'tasten']) assert.match(hand, new RegExp(`case "${art}":( \\{)?\\s+Vorne\\(\\);`));
  assert.match(hand, /case "text": foreach .*\{ Vorne\(\); Senden/);
});
