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

test('the door to staging: own host and origin outside, localhost inside, streams through; never the live app', async () => {
  const http = require('node:http');
  const { createTuer, zielLesen } = require('./probe/staging-tuer.cjs');
  for (const u of ['http://staging.example', 'https://app.space-media.ch', 'https://APP.space-media.ch./x', 'https://space-media-app.vercel.app']) assert.throws(() => zielLesen(u), undefined, u);
  assert.equal(zielLesen('https://staging.example/x').host, 'staging.example');

  let gesehen = null; let abgebrochen = null;
  const abbruch = new Promise((ja) => { abgebrochen = ja; });
  const dort = http.createServer((q, r) => {
    if (q.url === '/lang') { r.write('eins'); r.on('close', () => abgebrochen(true)); return; }
    let k = ''; q.on('data', (d) => { k += d; }); q.on('end', () => {
      gesehen = { kopf: q.headers, k, url: q.url };
      r.writeHead(307, { location: `http://${q.headers.host}/chat?a=1`, 'set-cookie': ['a=1; Path=/; Secure; HttpOnly', 'b=2; Domain=.example.com; Path=/'], 'strict-transport-security': 'x' }).end('gut');
    });
  });
  await new Promise((ja) => dort.listen(0, '127.0.0.1', ja));
  const ziel = new URL(`http://127.0.0.1:${dort.address().port}`);
  const tuer = createTuer({ ziel, zugang: 'geheim', modul: http });
  await new Promise((ja) => tuer.listen(0, '127.0.0.1', ja));
  const hier = `http://localhost:${tuer.address().port}`;
  try {
    const a = await fetch(`${hier}/api/x?y=1`, { method: 'POST', body: 'Körper', headers: { origin: hier, referer: `${hier}/chat` }, redirect: 'manual' });
    assert.equal(await a.text(), 'gut');
    assert.equal(a.headers.get('location'), `${hier}/chat?a=1`);
    assert.deepEqual(a.headers.getSetCookie(), ['a=1; Path=/; HttpOnly', 'b=2; Path=/']);
    assert.equal(a.headers.get('strict-transport-security'), null);
    assert.deepEqual([gesehen.kopf.host, gesehen.kopf.origin, gesehen.kopf.referer, gesehen.k, gesehen.url], [ziel.host, ziel.origin, `${ziel.origin}/chat`, 'Körper', '/api/x?y=1']);
    assert.equal(gesehen.kopf['x-vercel-protection-bypass'], 'geheim');
    // A piece arrives before the end, and a stop here ends it there
    const halt = new AbortController();
    const strom = (await fetch(`${hier}/lang`, { signal: halt.signal })).body.getReader();
    assert.equal(new TextDecoder().decode((await strom.read()).value), 'eins');
    halt.abort();
    assert.equal(await abbruch, true);
  } finally { for (const s of [tuer, dort]) { s.closeAllConnections(); s.close(); } }
});

test('every probe with a window asks first whether it runs on the invisible desktop', () => {
  for (const [name, text] of skripte) {
    if (['starten.cjs', 'nebenan.cjs', 'geraete.cjs', 'papier.cjs', 'film.cjs', 'staging-tuer.cjs', 'rechner.cjs', 'start.cjs', 'vor-dem-bau.cjs', 'foto.cjs'].includes(name)) continue;
    const frage = text.indexOf(name === 'ein-lauf.cjs' ? 'nurLauf();' : ['blinken.cjs', 'wurf-teil.cjs'].includes(name) ? 'nurGeprueft();' : 'nurNebenan();');
    assert.ok(frage > 0, name);
    for (const tun of ["require('electron')", 'starten(', "require('../helfer')"]) { const n = text.indexOf(tun); assert.ok(n < 0 || n > frage, `${name}: ${tun}`); }
  }
});

test('no probe reaches a real device: the one way to start gives pretended ones, and without them it ends', () => {
  const g = require('./probe/geraete.cjs');
  const nebenan = skripte.find(([n]) => n === 'nebenan.cjs')[1];
  assert.match(nebenan, /knoten \? \[\] : SCHALTER\.map/);
  assert.match(nebenan, /test\(wo\(\)\)\) \{ nurScheingeraete\(\); geprueft = true; return; \}/);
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
  for (const [name, text] of skripte) if (!['ein-lauf.cjs', 'nebenan.cjs', 'start.cjs'].includes(name)) assert.doesNotMatch(text, /echte-eingabe|nurLauf|hand\.exe/, name);
  // start.cjs hands it on to that one script, only with --los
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

test('a computer is looked at before a run with real input: what is open or missing is said, and nothing is guessed', () => {
  const { beurteilen, prozesse } = require('./probe/rechner.cjs');
  const liste = (...n) => prozesse(['"node.exe","10","Console","2","1 K"', '"explorer.exe","11","Console","2","1 K"', ...n.map((x, i) => `"${x}","${20 + i}","Console","2","1 K"`)].join('\r\n'));
  const gut = { system: 'win32', pid: 10, prozesse: liste('olk.exe', 'ms-teams.exe'), bildschirme: [{ skala: 1 }, { skala: 1.25 }], da: { Word: true }, ffmpeg: true };
  assert.deepEqual(beurteilen(gut), { halt: [], fehlt: [] });
  assert.deepEqual(beurteilen({ ...gut, prozesse: liste('SPACE Media Engine.exe', 'Notepad.exe') }), { halt: ['Noch offen, bitte schliessen: SPACE (im Infobereich «Beenden»)', 'Noch offen, bitte schliessen: Editor'], fehlt: ['Das neue Outlook ist nicht offen', 'Teams ist nicht offen'] });
  assert.deepEqual(beurteilen({ ...gut, bildschirme: [{ skala: 1.5 }], da: { Word: false } }).fehlt, ['Word ist nicht installiert', 'Kein Bildschirm steht auf 100 %', 'Kein Bildschirm steht auf 125 %', 'Kein zweiter Bildschirm']);
  assert.match(beurteilen({ ...gut, prozesse: prozesse('"node.exe","10","Services","0","1 K"\r\n"explorer.exe","11","Console","2","1 K"') }).halt[0], /nicht in der Sitzung/);
  assert.match(beurteilen({ ...gut, prozesse: liste('LogonUI.exe') }).halt[0], /gesperrt/);
  assert.equal(beurteilen({ ...gut, system: 'linux' }).halt.length, 1);
  // Real input only with the word for it
  const start = skripte.find(([n]) => n === 'start.cjs')[1];
  assert.match(start, /const art = los \? \['--echte-eingabe'\]/);
});

test('the run starts only when nobody has been there for ten minutes and her windows stand as agreed', () => {
  const { nochNicht, RUHE_MS, GAESTE } = require('./probe/rechner.cjs');
  assert.equal(RUHE_MS, 600_000);
  const gut = { ruheMs: RUHE_MS, zustand: 5, anruf: 0, offen: GAESTE.map(() => 1) };
  assert.deepEqual(nochNicht(gut), []);
  assert.match(nochNicht({ ...gut, ruheMs: RUHE_MS - 1 })[0], /zehn Minuten/);
  assert.match(nochNicht({ ...gut, ruheMs: NaN })[0], /zehn Minuten/);
  for (const zustand of [1, 2, 3, 4, 7, NaN]) assert.match(nochNicht({ ...gut, zustand })[0], /Spiel/);
  assert.deepEqual(nochNicht({ ...gut, offen: [0, 1] }), ['das neue Outlook steht nicht offen auf dem Bildschirm']);
  assert.deepEqual(nochNicht({ ...gut, offen: [1, 0] }), ['Teams steht nicht offen auf dem Bildschirm']);
  assert.equal(nochNicht(null).length, 1);
  for (const anruf of [1, 3]) assert.match(nochNicht({ ...gut, anruf })[0], /Anruf oder eine Besprechung/);
  for (const anruf of [-1, NaN, undefined]) assert.match(nochNicht({ ...gut, anruf })[0], /sagt nicht, ob ein Anruf/);
  // Between the two runs only her last input does not count, everything else does
  assert.deepEqual(nochNicht({ ...gut, ruheMs: 0 }, { weiter: true }), []);
  assert.equal(nochNicht({ ...gut, ruheMs: 0, anruf: 1 }, { weiter: true }).length, 1);
});

test('a run that hangs: what it noted as its own ends, by number and name, never Word or Excel; keys and buttons go up first and last', async () => {
  const { spawn } = require('node:child_process');
  const { eigenesBeenden } = require('./probe/rechner.cjs');
  if (process.platform !== 'win32') return;
  const name = path.basename(process.execPath);
  const kinder = ['a', 'b', 'c'].map(() => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true, stdio: 'ignore' }));
  const ende = kinder.map((k) => new Promise((ja) => { k.on('exit', ja); }));
  const lebt = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  try {
    const [a, b, c] = kinder;
    const los = [];
    assert.deepEqual(eigenesBeenden([{ pid: a.pid, name, art: 'programm' }, { pid: b.pid, name: 'anders.exe', art: 'programm' }, { pid: c.pid, name, art: 'buero' }], () => los.push(lebt(a.pid))), [name]);
    assert.equal(los.length, 2);
    assert.equal(los[0], true, 'let go while it still ran');
    await ende[0];
    assert.deepEqual([b.exitCode, c.exitCode], [null, null], 'another name under that number, and Word');
    c.kill();
    await ende[2];
    assert.deepEqual(eigenesBeenden([{ pid: c.pid, name, art: 'buero' }]), [], 'one that is gone did not stay open');
  } finally { for (const k of kinder) k.kill(); }
});

test('the hand lets go by itself: after a while without a request, at the end of a run, and it leaves when the run is gone', { timeout: 30_000 }, async () => {
  if (process.platform !== 'win32') return;
  const { spawn } = require('node:child_process');
  const { bauen } = require('./probe/nebenan.cjs');
  const netz = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'WPF');
  const exe = bauen('hand.exe', ['Hand.cs'], ['/platform:x64', `/lib:${netz}`, '/r:UIAutomationClient.dll', '/r:UIAutomationTypes.dll', '/r:WindowsBase.dll', `/win32manifest:${path.join(ordner, '..', 'helfer', 'SpaceComputer.manifest')}`]);
  // «trocken»: no input, no hook, no window
  const kind = spawn(exe, ['trocken', '600'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const weg = new Promise((ja) => { kind.on('exit', ja); });
  const zeilen = require('node:readline').createInterface({ input: kind.stdout })[Symbol.asyncIterator]();
  const ruf = async (...a) => { kind.stdin.write(`1 ${a.join(' ')}\n`); for (;;) { const { value } = await zeilen.next(); if (value.startsWith('1 ')) return value.slice(2); } };
  try {
    await ruf('halten', 160, 163);
    for (let i = 0; i < 4; i++) { await new Promise((ja) => { setTimeout(ja, 250); }); assert.equal(await ruf('haelt'), 'ja 2', 'requests keep coming: it holds on'); }
    await new Promise((ja) => { setTimeout(ja, 1100); });
    assert.equal(await ruf('haelt'), 'ja 0');
    await ruf('halten', 160);
    await ruf('schluss');
    assert.equal(await ruf('haelt'), 'ja 0');
    assert.equal(await ruf('halten', 160), 'nein person', 'and presses nothing more');
    kind.stdin.end();
    assert.equal(await weg, 0);
  } finally { kind.kill(); }
  assert.match(fs.readFileSync(path.join(ordner, 'Hand.cs'), 'utf8'), /static int grenze = 5000,/);
});

test('a call that begins during a run ends it, also when nobody can say any more', async () => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const { anrufWache } = require('./probe/rechner.cjs');
  const los = () => { const kind = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stdin: new PassThrough() }); let n = 0; return { kind, wache: anrufWache(kind, () => { n++; }), n: () => n }; };
  const luft = () => new Promise((ja) => { setTimeout(ja, 20); });
  for (const wert of ['1', '2', '-1', '']) {
    const a = los();
    a.kind.stdout.write('0\r\n0\r\n');
    await luft();
    assert.equal(a.n(), 0);
    a.kind.stdout.write(`${wert}\r\n`);
    await luft();
    assert.equal(a.n(), 1, wert);
    a.kind.stdout.write('1\r\n');
    await luft();
    assert.equal(a.n(), 1, 'said once');
  }
  const b = los();
  b.kind.emit('exit', 1);
  assert.equal(b.n(), 1, 'the watch is gone');
  const c = los();
  c.wache.ende();
  c.kind.emit('exit', 0);
  assert.equal(c.n(), 0, 'ended by the run');
  assert.match(fs.readFileSync(path.join(ordner, 'Nebenan.cs'), 'utf8'), /if \(k == null\) return -1;/);
});

test('of a run only its result and its pictures stay', () => {
  const { aufraeumen } = require('./probe/rechner.cjs');
  const o = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'space-aufraeumen-'));
  try {
    for (const d of ['bilder', 'profil/tief', 'chrome']) fs.mkdirSync(path.join(o, d), { recursive: true });
    for (const d of ['ergebnis.json', 'eigene.json', 'film.json', 'x.rtf', 'bilder/1.png', 'profil/tief/y']) fs.writeFileSync(path.join(o, d), '');
    assert.deepEqual(aufraeumen(o), []);
    assert.deepEqual(fs.readdirSync(o).sort(), ['bilder', 'ergebnis.json']);
    assert.deepEqual(fs.readdirSync(path.join(o, 'bilder')), ['1.png']);
    assert.deepEqual(aufraeumen(path.join(o, 'fehlt')), []);
  } finally { fs.rmSync(o, { recursive: true, force: true }); }
});

test('the end of a run: first what could still press a key, every start is noted, no Notepad on Windows 11', () => {
  const ein = skripte.find(([n]) => n === 'ein-lauf.cjs')[1];
  assert.ok(ein.indexOf('merken.host.shutdown()') > 0 && ein.indexOf('merken.host.shutdown()') < ein.indexOf("ruf('wer')"));
  assert.equal(ein.split("ruf('wer')").length, 2);
  assert.ok(ein.indexOf("ruf('schluss')") > 0 && ein.indexOf("ruf('schluss')") < ein.indexOf('merken.host.shutdown()'), 'the hand lets go before all else');
  // Node ends what is not detached together with Electron, by force
  assert.match(ein, /eigen\('hand', .*detached: true \}\)/);
  assert.match(ein, /eigen\(p\.alleine \? 'buero' : 'programm', .*detached: !!p\.alleine \}\)/);
  assert.match(ein, /if \(p\.alleine\) \{ [^}]*offenGeblieben[^}]*continue; \}\s+try \{ ausfuehren\('taskkill'/);
  // A window is closed only while it shows our file; the calculator has no file
  assert.deepEqual([...ein.matchAll(/ruf\('schliessen', ([^)]*)\)/g)].map((m) => m[1]).filter((s) => !/ZEICHEN|Andere-Datei/.test(s)), ['h, ...titel', 'merken.eigenerRechner']);
  assert.match(fs.readFileSync(path.join(ordner, 'Hand.cs'), 'utf8'), /a\.Length < 2 && \(Ist\(h, "WINWORD"\) \|\| Ist\(h, "EXCEL"\)\)\) throw/);
  assert.equal(ein.split(/[^.\w]starten\(/).length, 2, 'only `eigen` starts something');
  assert.doesNotMatch(skripte.find(([n]) => n === 'wurf-teil.cjs')[1], /notepad\.exe|'notepad'/i);
});

test('letting go for another hand is real input: only start.cjs, only after such a run', () => {
  assert.deepEqual(skripte.filter(([, s]) => /handLos/.test(s)).map(([n]) => n).sort(), ['nebenan.cjs', 'start.cjs']);
  assert.match(skripte.find(([n]) => n === 'start.cjs')[1], /los \? handLos : undefined\)/);
});

test('GitHub runs the whole chain through start.cjs only, and never with real input', () => {
  const ordner = path.join(__dirname, '../.github/workflows');
  const alle = fs.readdirSync(ordner).map((n) => fs.readFileSync(path.join(ordner, n), 'utf8')).join('\n');
  assert.doesNotMatch(alle, /--echte-eingabe|ein-lauf\.cjs|--los/);
  assert.match(alle, /start\.cjs --trocken\s+exit \$LASTEXITCODE/);
});

/** start.cjs --los with everything played: `lagen` = what Windows says at each look, `laeufe` = how each run ends → { gestartet, zeilen, code } */
async function losSpielen({ lagen, laeufe = [], halt = () => [], nachher = null }) {
  const vm = require('node:vm');
  const pfad = require.resolve('./probe/start.cjs');
  const { nochNicht, GAESTE } = require('./probe/rechner.cjs');
  const beendet = []; const geputzt = [];
  const gestartet = []; const zeilen = []; const dateien = new Map();
  let uhr = 1_700_000_000_000;
  let aus = false;
  let fertig;
  const code = new Promise((ja) => { fertig = ja; });
  const Datum = class extends Date { constructor(...a) { super(...(a.length ? a : [uhr])); } static now() { return uhr; } };
  const teile = {
    './starten.cjs': {
      ausfuehren() {},
      abwarten(_p, args, o) {
        if (args.some((x) => /bildschirme/.test(x))) return { stdout: 'BILDSCHIRME []' };
        return { status: 0 };
      },
      starten(_p, args, o) {
        const e = laeufe.shift();
        gestartet.push({ echt: args.includes('--echte-eingabe'), wurf: args.at(-1) === 'wurf', seit: Number(o.env.SPACE_LAUF_RUHIG_SEIT), um: uhr });
        uhr += 60_000;
        dateien.set(args.find((x) => /-\d+$/.test(x)), JSON.stringify({ sekunden: 60, handWeg: uhr - 500, ...e }));
        return { on: (_n, f) => { if (!e.haengt) setImmediate(f, e.ok ? 0 : 1); }, kill: () => beendet.push('kind') };
      },
    },
    'node:fs': { mkdtempSync: () => 'X', writeFileSync() {}, readFileSync: (p) => dateien.get(path.dirname(p)) },
    './rechner.cjs': { GAESTE, nochNicht, aufraeumen: (z) => { geputzt.push(path.basename(z)); return []; }, eigenesBeenden: (_l, los) => { beendet.push('eigenes', los); return []; }, beurteilen: () => ({ halt: halt(), fehlt: [] }), nachsehen: () => ({ windows: '11', bildschirme: [] }) },
    './nebenan.cjs': { handLos: 'los', lageDerPerson: () => (nachher && gestartet.length ? nachher : lagen.length > 1 ? lagen.shift() : lagen[0]) },
  };
  const ruf = (n) => teile[n] || require(n);
  ruf.resolve = () => '';
  vm.runInNewContext(`(async () => {${fs.readFileSync(pfad, 'utf8')}\n})()`, {
    require: ruf, __dirname: ordner, Date: Datum,
    process: { platform: 'win32', argv: ['node', 'start.cjs', '--los', '--stunden', '1'], execPath: 'node', env: {}, exit(c) { aus = true; fertig(c); } },
    console: { log: (z) => zeilen.push(z), error: (z) => zeilen.push(z) }, clearTimeout() {}, setTimeout: (f, ms) => { if (ms === 600_000) { setTimeout(f, 50); return; } uhr += ms; if (!aus) setImmediate(f); }, // after the end nothing goes on
  });
  return { code: await code, gestartet, zeilen, beendet, geputzt };
}
const DA = { ruheMs: 5_000, zustand: 5, anruf: 0, offen: [1, 1] };
const FORT = { ruheMs: 700_000, zustand: 5, anruf: 0, offen: [1, 1] };

test('start.cjs --los waits for that, and looks once more right before it starts', async () => {
  const a = await losSpielen({ lagen: [DA, FORT, DA, FORT, FORT, DA], laeufe: [{ ok: true }, { ok: true }] });
  assert.equal(a.code, 0);
  assert.deepEqual(a.gestartet.map((g) => [g.echt, g.wurf]), [[true, false], [true, true]]);
  assert.ok(a.gestartet[0].um - 1_700_000_000_000 >= 60_000, 'waited twice');
  assert.equal(a.gestartet[0].seit, a.gestartet[0].um);
  assert.equal(a.gestartet[1].seit, a.gestartet[1].um - 500, 'the second one counts from when the hand of the first let go');
  assert.equal(a.zeilen.filter((z) => /Wartet/.test(z)).length, 1, 'the same reason is said once');
  assert.deepEqual(a.geputzt, ['wurf-2', 'zeigen-und-steuern-1']);
});

test('a run that never ends is ended after ten minutes with everything of its own; a call that begins between the two stops the second', async () => {
  const a = await losSpielen({ lagen: [FORT], laeufe: [{ haengt: true, sekunden: 0 }] });
  assert.deepEqual([a.code, a.beendet, a.gestartet.length], [1, ['eigenes', 'los', 'kind'], 1]);
  assert.deepEqual(a.geputzt, ['zeigen-und-steuern-1']);
  const b = await losSpielen({ lagen: [FORT], laeufe: [{ ok: true }], nachher: { ...DA, anruf: 1 } });
  assert.deepEqual([b.code, b.gestartet.length], [1, 1]);
});

test('her input ends a run, it waits again and does only what is missing', async () => {
  const a = await losSpielen({ lagen: [FORT, FORT, DA, FORT, FORT, DA, FORT], laeufe: [{ person: true }, { ok: true }, { person: true }, { ok: true }] });
  assert.equal(a.code, 0);
  assert.deepEqual(a.gestartet.map((g) => g.wurf), [false, false, true, true]);
});

test('it never becomes so: nothing starts, also with a program of hers open', async () => {
  for (const o of [{ lagen: [DA] }, { lagen: [null] }, { lagen: [FORT], halt: () => ['Noch offen, bitte schliessen: Word'] }]) {
    const a = await losSpielen(o);
    assert.equal(a.code, 1);
    assert.deepEqual(a.gestartet, []);
    assert.match(a.zeilen.at(-1), /nichts gestartet/);
  }
});

test('the run with real input refuses without the word of start.cjs, and in a window of hers there is one click and no key', () => {
  const ein = skripte.find(([n]) => n === 'ein-lauf.cjs')[1];
  assert.ok(ein.indexOf('if (!trocken && !(RUHIG_SEIT > 0))') < ein.indexOf('handStarten()'));
  assert.equal(ein.split('await niemandDa();').length, 3);
  const hand = fs.readFileSync(path.join(ordner, 'Hand.cs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(hand, /static bool Darf\(IntPtr h\) \{ return h != IntPtr\.Zero && \(Erlaubt\.Contains\(h\.ToInt64\(\)\) \|\| Prozesse\.Contains\(Pid\(h\)\)\); \}/, 'keys do not know the guests');
  assert.match(hand, /if \(!UeberText\(g\)\) return "0";\n\s+Links\(true\);/);
  assert.equal(hand.split('Gast(').length, 5);
  const teil = skripte.find(([n]) => n === 'wurf-teil.cjs')[1];
  assert.doesNotMatch(teil.slice(teil.indexOf('async function insTextfeld'), teil.indexOf('module.exports')), /'(tasten|text|halten|darf|legen|heben|bild)'/);
});

test('before a build: a probe that finds something, stops early or says nothing is red', () => {
  const { befund, PROBEN } = require('./probe/vor-dem-bau.cjs');
  assert.equal(befund({ status: 0, text: 'ok   100 % alles' }), null);
  assert.equal(befund({ status: 0, text: 'ok   a\r\nFEHLT b' }), 'FEHLT b');
  assert.match(befund({ status: 1, text: 'ok   a\nKein Protokoll.' }), /endete mit 1/);
  assert.match(befund({ status: null, text: '' }), /keine Ausgabe/);
  assert.equal(befund({ status: 0, text: '' }), 'hat nichts geprüft');
  // It opens no window itself: every run goes through nebenan.cjs
  assert.equal(skripte.find(([n]) => n === 'vor-dem-bau.cjs')[1].split('abwarten(process.execPath, [path.join(__dirname, \'nebenan.cjs\')').length, 2);
  for (const p of PROBEN) assert.ok(fs.existsSync(path.join(ordner, p.skript)), p.skript);
  assert.equal(require('../package.json').scripts.proben, 'node steuern/probe/vor-dem-bau.cjs');
});

test('a picture Electron could not take: one new try in a run, said in the log; a second one, or any other error, is red', async () => {
  const { createFoto } = require('./probe/foto.cjs');
  const { befund, nebenbei } = require('./probe/vor-dem-bau.cjs');
  const seite = (...folge) => { let n = 0; return { capturePage: async () => { const f = folge[n++]; if (f) throw new Error(f); return { toPNG: () => 'bild' }; }, get zahl() { return n; } }; };
  const zeilen = [];
  const neu = () => createFoto({ melden: (z) => zeilen.push(z) });

  const einmal = seite('UnknownVizError', null, 'UnknownVizError');
  const nimm = neu();
  assert.equal(await nimm(einmal, 'pille-1'), 'bild');
  assert.deepEqual([einmal.zahl, zeilen.length], [2, 1]);
  assert.match(zeilen[0], /pille-1.*UnknownVizError/);
  await assert.rejects(nimm(einmal, 'pille-2'), /UnknownVizError/, 'later in the same run');
  assert.deepEqual([einmal.zahl, zeilen.length], [3, 1]);

  const zweimal = seite('UnknownVizError', 'UnknownVizError', null);
  await assert.rejects(neu()(zweimal, 'x'), /UnknownVizError/);
  assert.equal(zweimal.zahl, 2);
  const anders = seite('Object has been destroyed', null);
  await assert.rejects(neu()(anders, 'x'), /destroyed/);
  assert.equal(anders.zahl, 1);

  const text = `${zeilen[0]}\nok   alles`;
  assert.equal(befund({ status: 0, text }), null);
  assert.deepEqual(nebenbei(text), [zeilen[0]]);
  assert.match(befund({ status: 1, text }), /endete mit 1/);
});
