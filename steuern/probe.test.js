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
    if (['starten.cjs', 'nebenan.cjs', 'geraete.cjs', 'papier.cjs', 'film.cjs', 'staging-tuer.cjs', 'rechner.cjs', 'start.cjs', 'vor-dem-bau.cjs', 'karte-lauf.cjs'].includes(name)) continue;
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

test('the probe of the graphics card: the app\'s folder stays as it is, nothing is loaded, and the slow build is told apart', { skip: process.platform !== 'win32' && 'junctions' }, async () => {
  const { fehlt, pruefen, stand } = require('./probe/karte-lauf.cjs');
  const { spawn } = require('node:child_process');
  const ordner = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'space-karte-test-'));
  const server = path.join(ordner, 'schein.js');
  fs.writeFileSync(server, `const a = process.argv; const cpu = a[a.indexOf('--n-gpu-layers') + 1] === '0';
    if (!cpu && process.env.KARTE_WEG) { console.error('ggml_vulkan: Failed VK_ERROR_INCOMPATIBLE_DRIVER'); process.exit(1); }
    require('http').createServer((q, r) => { q.resume(); r.end(JSON.stringify(q.url === '/health' ? {} : { choices: [{ message: { content: 'Ein Helm.' } }] })); }).listen(Number(a[a.indexOf('--port') + 1]), '127.0.0.1');`);
  const modelle = { omni: { art: 'omni', name: 'klein', kann: { sehen: true, hoeren: true }, dateien: [{ datei: 'm.gguf', bytes: 10, rolle: 'modell', url: 'x' }, { datei: 'p.gguf', bytes: 5, rolle: 'projektor', url: 'x' }] } };
  const llama = { tag: 'b1', varianten: { vulkan: {}, cpu: {} } };
  const legen = (n, inhalt) => { const p = path.join(ordner, 'lokal', n); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, inhalt); };
  try {
    legen('modelle/m.gguf', '0123456789'); legen('lokal.json', '{"beschleunigung":"cpu","eigen":1}'); legen('bin/b1-cpu/llama-server.exe', 'x');
    assert.deepEqual(fehlt(ordner, { modelle, llama }), ['Modell p.gguf', 'llama.cpp b1 (vulkan)']);
    legen('modelle/p.gguf', '01234'); legen('bin/b1-vulkan/llama-server.exe', 'x');
    assert.deepEqual(fehlt(ordner, { modelle, llama }), []);
    const vorher = stand(ordner);
    const o = { ordner, modelle, llama, bild: 'data:image/png;base64,AAAA', speicher: () => 9, server: (_exe, args, q) => spawn(process.execPath, [server, ...args], { ...q, windowsHide: true }) };
    assert.deepEqual((await pruefen(o)).gut.filter(([, ok]) => !ok), []);
    assert.deepEqual((await pruefen({ ...o, speicher: () => null })).gut.filter(([, ok]) => !ok).length, 1, 'not to be read is not «on the card»');
    process.env.KARTE_WEG = '1';
    const langsam = (await pruefen({ ...o, speicher: () => 0 })).gut.filter(([, ok]) => !ok).map(([satz]) => satz);
    assert.equal(langsam.length, 3);
    assert.match(langsam[0], /b1-vulkan, dann b1-cpu/);
    assert.equal(stand(ordner), vorher);
  } finally { delete process.env.KARTE_WEG; fs.rmSync(ordner, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('--holen loads exactly the three parts, checks every sum and starts nothing; the app\'s own folder is refused', { skip: process.platform !== 'win32' && 'Windows' }, async () => {
  const { gehoertDerApp, holen } = require('./probe/karte-lauf.cjs');
  const crypto = require('node:crypto');
  const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const zip = (name, inhalt) => { // one stored entry
    const n = Buffer.from(name); const d = Buffer.from(inhalt); const crc = require('node:zlib').crc32(d);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt32LE(crc, 14); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(d.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28);
    const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(c.length + n.length, 12); e.writeUInt32LE(l.length + n.length + d.length, 16);
    return Buffer.concat([l, n, d, c, n, e]);
  };
  const paket = zip('llama-server.exe', 'x');
  const wurzel = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'space-holen-test-'));
  const inhalt = { 'm.gguf': '0123456789', 'p.gguf': '01234' };
  const datei = (n, rolle) => ({ datei: n, bytes: inhalt[n].length, rolle, url: `https://huggingface.co/a/b/resolve/main/${n}` });
  const modelle = { omni: { art: 'omni', name: 'klein', kann: { sehen: true, hoeren: true }, dateien: [datei('m.gguf', 'modell'), datei('p.gguf', 'projektor')] } };
  const v = (n) => ({ datei: `${n}.zip`, url: `https://example.invalid/${n}.zip`, bytes: paket.length, sha256: sha(paket) });
  const llama = { tag: 'b1', varianten: { vulkan: v('vulkan'), cpu: v('cpu') } };
  const netz = (summen) => { const geholt = []; return { geholt, herunterladen: async (url) => {
    geholt.push(url);
    if (url.includes('/api/')) return summen ? new Response(JSON.stringify(Object.keys(inhalt).map((n) => ({ path: n, lfs: { oid: sha(summen[n] || inhalt[n]) } })))) : new Response('', { status: 503 });
    return new Response(url.endsWith('.zip') ? paket : inhalt[path.basename(url)]);
  } }; };
  try {
    const gut = path.join(wurzel, 'gut'); const n = netz({});
    assert.deepEqual(await holen({ ordner: gut, modelle, llama, herunterladen: n.herunterladen }), []);
    assert.deepEqual(n.geholt.filter((u) => !u.includes('/api/')).map((u) => path.basename(u)), ['m.gguf', 'p.gguf', 'vulkan.zip'], 'three parts, not the slow build');
    assert.deepEqual(fs.readdirSync(wurzel), ['gut']);
    assert.deepEqual(fs.readdirSync(gut, { recursive: true }).map(String).filter((x) => /\.\w+$/.test(x)).map((x) => path.basename(x)).sort(), ['llama-server.exe', 'lokal.log', 'm.gguf', 'p.gguf']);
    // a second time: nothing is loaded again, a changed file is noticed
    fs.writeFileSync(path.join(gut, 'lokal/modelle/p.gguf'), '99999');
    const m = netz({});
    assert.match((await holen({ ordner: gut, modelle, llama, herunterladen: m.herunterladen })).join(), /^p\.gguf hat die falsche Prüfsumme/);
    assert.equal(m.geholt.filter((u) => !u.includes('/api/')).length, 0);
    assert.match((await holen({ ordner: path.join(wurzel, 'falsch'), modelle, llama, herunterladen: netz({ 'm.gguf': 'anders' }).herunterladen })).join(), /es fehlt: Modell m\.gguf/);
    assert.equal((await holen({ ordner: path.join(wurzel, 'ohne'), modelle, llama, herunterladen: netz(null).herunterladen })).length, 2, 'the size alone is not enough');
    assert.deepEqual([gut, path.join(gut, 'lokal'), wurzel, path.join(wurzel, 'gut-2')].map((p) => gehoertDerApp(p, gut)), [true, true, false, false]);
  } finally { fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
