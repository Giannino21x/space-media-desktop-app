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
  // one script runs without the switch that answers a request for a screen by itself, and only without that one
  assert.match(nebenan, /knoten \? \[\] : schalter\.map/);
  assert.match(nebenan, /const schalter = path\.resolve\(a\[0\] \|\| ''\) === path\.join\(__dirname, MIT_FRAGE\) \? SCHALTER\.filter\(\(s\) => s !== JA_VON_SELBST\) : SCHALTER;/);
  assert.deepEqual([g.MIT_FRAGE, g.JA_VON_SELBST], ['teilen-lauf.cjs', 'use-fake-ui-for-media-stream']);
  assert.match(skripte.find(([n]) => n === 'geraete.cjs')[1], /if \(fehlt\.join\(\) === JA_VON_SELBST && path\.resolve\(skript\) === path\.join\(__dirname, MIT_FRAGE\)\) \{ scheinBildschirm\(app\); fehlt = \[\]; \}/);
  // whatever the shell hands out there, the page gets the picture of itself: no screen, no window, no sound
  let neu;
  let gesetzt;
  g.scheinBildschirm({ on: (_e, f) => { neu = f; } });
  const sitzung = { setPermissionRequestHandler() {}, setDisplayMediaRequestHandler: (fn) => { gesetzt = fn; } };
  neu(sitzung);
  const bekommen = [];
  for (const strom of [{ video: { id: 'screen:0:0', name: '' }, audio: 'loopback' }, null]) { sitzung.setDisplayMediaRequestHandler((_f, a) => a(strom)); gesetzt({ frame: 'rahmen' }, (x) => bekommen.push(x)); }
  assert.deepEqual(bekommen, [{ video: 'rahmen' }, null]);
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

test('a screen past the picker: the page ends before a picture reaches it, and the run knows when the shell did not do it', async () => {
  const g = require('./probe/geraete.cjs');
  const naechstes = () => new Promise((ja) => { setImmediate(ja); });
  /** As Electron: the option is read inside the yes when the page asked with getDisplayMedia, never on the older way */
  const sitzung = (huelle) => {
    let neu; let recht = null; let wahl = null;
    g.scheinBildschirm({ on: (_e, f) => { neu = f; } });
    const s = { setPermissionRequestHandler: (fn) => { recht = fn; }, setDisplayMediaRequestHandler: (_fn, opts) => { wahl = opts; } };
    neu(s);
    huelle(s);
    return async (details, neuerWeg) => {
      const r = { beendet: 0, antwort: null };
      const wc = { isDestroyed: () => false, forcefullyCrashRenderer: () => { r.beendet++; } };
      const ja = (a) => { r.antwort = a; if (a && neuerWeg) void wahl.useSystemPicker; };
      if (recht) recht(wc, 'media', ja, details); else ja(true); // Electron says yes where nobody is asked
      await naechstes();
      return r;
    };
  };
  const anzeige = (s) => s.setDisplayMediaRequestHandler(() => {}, {});
  const alt = () => g.gegeben.filter((x) => x && x.vorbei).length;
  const vorher = alt();

  const ohne = sitzung((s) => { anzeige(s); s.setPermissionRequestHandler((_w, _r, ja) => ja(true)); });
  assert.equal((await ohne({}, false)).beendet, 1);
  assert.equal(alt(), vorher + 1, 'a shell that lets it through is written down');
  assert.equal((await sitzung(anzeige)({}, false)).beendet, 1);
  assert.equal(alt(), vorher + 2, 'a shell that asks nobody too');
  assert.equal((await ohne({}, true)).beendet, 0, 'the picker was asked');
  assert.equal((await ohne({ mediaTypes: ['audio'] }, false)).beendet, 0, 'microphone and camera are pretended anyway');

  const mit = sitzung((s) => { anzeige(s); s.setPermissionRequestHandler((w, _r, ja) => { ja(true); w.forcefullyCrashRenderer(); }); });
  assert.equal((await mit({}, false)).beendet, 1);
  const nein = sitzung((s) => { anzeige(s); s.setPermissionRequestHandler((_w, _r, ja) => ja(false)); });
  assert.deepEqual(await nein({}, false), { beendet: 0, antwort: false });
  assert.equal(alt(), vorher + 2, 'the shell ended it, or said no');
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
  assert.match(start, /if \(los && halt\.length\) enden/);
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
