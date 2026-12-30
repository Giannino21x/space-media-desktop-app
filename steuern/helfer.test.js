const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { createHelfer } = require('./helfer');

/** A helper process that answers through `antworten(anfrage)`; undefined = never */
function attrappe(antworten = () => ({ ok: true, wert: 1 })) {
  const w = { starts: [], anfragen: [], getoetet: 0 };
  w.start = (pfad, args, optionen) => {
    const kind = new EventEmitter();
    kind.stdin = new PassThrough();
    kind.stdout = new PassThrough();
    kind.kill = () => { w.getoetet++; };
    w.starts.push({ pfad, optionen, kind });
    kind.stdin.on('data', (d) => {
      for (const z of String(d).split('\n').filter(Boolean)) {
        const a = JSON.parse(z);
        w.anfragen.push(a);
        const r = antworten(a);
        if (r !== undefined) kind.stdout.write(typeof r === 'string' ? r : `${JSON.stringify({ id: a.id, ...r })}\n`);
      }
    });
    return kind;
  };
  return w;
}
const bauen = (w, o) => createHelfer({ pfad: 'x.exe', eigene: [42], start: w.start, da: () => true, ...o });

test('zuerst «start» mit den eigenen Prozessen, dann «begrenzen», dann der Befehl; ohne Umgebung der App', async () => {
  const w = attrappe();
  process.env.SPACE_TEST_GEHEIM = 'x';
  await bauen(w, { nurFenster: ['7', '8'] }).ruf('vorne');
  delete process.env.SPACE_TEST_GEHEIM;
  assert.deepEqual(w.anfragen.map((a) => a.befehl), ['start', 'begrenzen', 'vorne']);
  assert.deepEqual(w.anfragen[0].eigene, [42]);
  assert.equal(w.anfragen[1].fenster, '7,8');
  assert.ok(!('hinten' in w.anfragen[1]));
  assert.deepEqual(Object.keys(w.starts[0].optionen.env).sort(), ['SystemRoot', 'WINDIR']);
});

test('ein Prozess für alle Anfragen, Antworten nach id, auch in Stücken', async () => {
  const w = attrappe((a) => (a.befehl === 'start' ? { ok: true } : undefined));
  const h = bauen(w);
  const eins = h.ruf('baum'); const zwei = h.ruf('bild');
  await new Promise((r) => setTimeout(r, 20));
  const [b, c] = w.anfragen.slice(1);
  const text = `${JSON.stringify({ id: c.id, ok: true, wert: 'zwei ü' })}\n${JSON.stringify({ id: b.id, ok: true, wert: 'eins' })}\n`;
  w.starts[0].kind.stdout.write(text.slice(0, 25));
  w.starts[0].kind.stdout.write(text.slice(25));
  assert.deepEqual([await eins, await zwei], ['eins', 'zwei ü']);
  assert.equal(w.starts.length, 1);
});

test('beenden: offene Anfragen enden mit «gestoppt», der Prozess ist weg, die nächste startet neu', async () => {
  const w = attrappe((a) => (a.befehl === 'tippen' ? undefined : { ok: true }));
  const h = bauen(w);
  const offen = h.ruf('tippen', { text: 'x' });
  await new Promise((r) => setTimeout(r, 10));
  h.beenden();
  await assert.rejects(offen, { grund: 'gestoppt' });
  assert.equal(w.getoetet, 1);
  await h.ruf('vorne');
  assert.equal(w.starts.length, 2);
});

test('keine Antwort: Prozess weg, Grund «zeit»', async () => {
  const w = attrappe((a) => (a.befehl === 'start' ? { ok: true } : undefined));
  await assert.rejects(bauen(w).ruf('druecken', {}, 20), { grund: 'zeit' });
  assert.equal(w.getoetet, 1);
});

test('Ablehnung trägt nur den Code; Unlesbares wird nie weitergegeben', async () => {
  const w = attrappe((a) => (a.befehl === 'start' ? { ok: true } : { ok: false, grund: 'verdeckt' }));
  await assert.rejects(bauen(w).ruf('klicken', { text: 'geheim' }), (e) => e.grund === 'verdeckt' && !e.message.includes('geheim'));
  const v = attrappe((a) => (a.befehl === 'start' ? { ok: true } : 'geheimer Text\n'));
  await assert.rejects(bauen(v).ruf('baum'), (e) => e.grund === 'fehler' && !e.message.includes('geheim'));
});

test('«setzen» prüft im Helfer selbst, dass das Fenster vorne ist; die Ausnahme steht nur in Proben', () => {
  const lesen = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
  assert.match(lesen('helfer/SpaceComputer.cs'), /static object Setzen\([^)]*\) \{\s*if \(!hinten\) VorneOderNein\(f\);/);
  for (const p of ['steuern.js', 'zeiger.js', 'ablauf.js', '../main.js', '../insel/insel.js', '../insel/zeigen.js']) assert.ok(!/\bhinten\b/.test(lesen(p)), p);
});

test('nurMuster: echte Eingabe erreicht den Prozess nie', async () => {
  const w = attrappe();
  const h = bauen(w, { nurMuster: true });
  for (const b of ['druecken', 'klicken', 'scrollen', 'tippen', 'taste', 'holen']) await assert.rejects(h.ruf(b), { grund: 'nur-muster' });
  assert.equal(w.starts.length, 0);
});

test('fehlt die Datei oder scheitert der Start dreimal, kommt «fehlt» statt neuer Versuche', async () => {
  await assert.rejects(createHelfer({ pfad: 'x', eigene: [1], start: attrappe().start, da: () => false }).ruf('vorne'), { grund: 'fehlt' });
  const w = attrappe(() => 'kaputt\n');
  const h = bauen(w);
  for (let i = 0; i < 3; i++) await assert.rejects(h.ruf('vorne'));
  await assert.rejects(h.ruf('vorne'), { grund: 'fehlt' });
  assert.equal(w.starts.length, 3);
});

test('eigene als Funktion: gefragt erst beim Start des Prozesses', async () => {
  const w = attrappe();
  let pids = [1];
  const h = bauen(w, { eigene: () => pids });
  pids = [1, 2, 3];
  await h.ruf('vorne');
  assert.deepEqual(w.anfragen[0].eigene, [1, 2, 3]);
});
