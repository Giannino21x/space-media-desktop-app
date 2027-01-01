// node --test laufzeit.test.js — setting up the agent's tools against small archives: download with checksum,
// unpacking, probe, rename; a wrong file unpacks nothing; a failed part leaves the others and the app alone.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { createLaufzeitHost, prozessAusfuehren, MAX_ABWEICHUNGEN } = require('./laufzeit');
const { createConnectorHost } = require('./connector');

/** A tar entry (ustar header + data + padding), as in laufzeit-regeln.test.js. */
function tarEintrag(name, inhalt = '', { typ = '0', modus = 0o644, link = '' } = {}) {
  const daten = Buffer.from(inhalt);
  const kopf = Buffer.alloc(512);
  kopf.write(name, 0, 100, 'utf8');
  kopf.write(modus.toString(8).padStart(7, '0'), 100, 8, 'latin1');
  kopf.write(daten.length.toString(8).padStart(11, '0'), 124, 12, 'latin1');
  kopf.write(typ, 156, 1, 'latin1');
  kopf.write(link, 157, 100, 'utf8');
  kopf.write('ustar', 257, 6, 'latin1');
  kopf.fill(32, 148, 156);
  let summe = 0;
  for (const b of kopf) summe += b;
  kopf.write(`${summe.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
  return Buffer.concat([kopf, daten, Buffer.alloc((512 - (daten.length % 512)) % 512)]);
}
const tgz = (eintraege) => zlib.gzipSync(Buffer.concat([...eintraege.map(([n, i, o]) => tarEintrag(n, i, o)), Buffer.alloc(1024)]));

/** A small zip (deflated), the same writer as in lokal.test.js. */
function zipBauen(dateien) {
  const lokal = []; const zentral = []; let offset = 0;
  for (const [name, inhalt] of dateien) {
    const roh = Buffer.from(inhalt); const daten = zlib.deflateRawSync(roh); const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(daten.length, 18); lh.writeUInt32LE(roh.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(daten.length, 20); ch.writeUInt32LE(roh.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    lokal.push(lh, n, daten); zentral.push(ch, n); offset += lh.length + n.length + daten.length;
  }
  const zd = Buffer.concat(zentral); const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(dateien.length, 8); eocd.writeUInt16LE(dateien.length, 10); eocd.writeUInt32LE(zd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...lokal, zd, eocd]);
}

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sri512 = (b) => `sha512-${crypto.createHash('sha512').update(b).digest('base64')}`;

/** One world per test: temp userData, archives served by a fetch double, probes answered by a double. */
function welt({ dateienFuer = {}, falsch = {}, probe = {}, frei, platform = 'win32', laden } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-'));
  const archive = {
    claude: tgz([['package/package.json', '{}'], ['package/claude.exe', 'CLAUDE-BINARY'], ['package/README.md', 'x']]),
    python: tgz(dateienFuer.python || [['python/', '', { typ: '5' }], ['python/python.exe', 'PY'], ['python/python.pdb', 'SYMBOLE'], ['python/Lib/os.py', '# os']]),
    pdf: zipBauen([['poppler-26.09.0/Library/bin/pdftotext.exe', 'PDFTOTEXT'], ['poppler-26.09.0/Library/bin/poppler.dll', 'DLL'], ['poppler-26.09.0/Library/include/poppler/a.h', 'H']]),
  };
  const url = (id) => `https://downloads.test/${id}`;
  const teile = [
    { id: 'claude', ordner: 'claude-0.3.346', art: 'tgz', datei: 'claude.exe', quelle: { url: url('claude'), sri: sri512(archive.claude), bytes: archive.claude.length } },
    { id: 'python', ordner: 'python-3.13.18-20261211-abc', art: 'tgz', quelle: { url: url('python'), sha256: sha256(archive.python), bytes: archive.python.length } },
    { id: 'pdf', ordner: 'poppler-26.09.0-0', art: 'zip', quelle: { url: url('pdf'), sha256: sha256(archive.pdf), bytes: archive.pdf.length, ordner: 'poppler-26.09.0/Library/bin/' } },
  ];
  const abrufe = [];
  const befehle = [];
  const staende = [];
  // changeable between hosts on the same folder (a restart): probes, wrong files, the clock
  const zustand = { probe, falsch, uhr: 1_000_000_000_000 };
  const hosts = [];
  /** A host on the same folder, as after a restart of the app. */
  const neu = (mehr = {}) => {
    const h = createLaufzeitHost({
      userDataDir: tmp,
      platform,
      arch: 'x64',
      env: { Path: 'C:\\Windows', PYTHONPATH: 'C:\\fremd' },
      paketeText: 'openpyxl==3.1.5 --hash=sha256:00\n',
      teile,
      onStand: () => staende.push(h.stand()),
      freiBytes: () => (frei === undefined ? Infinity : frei),
      jetzt: () => zustand.uhr,
      herunterladen: laden || (async (u) => {
        abrufe.push(u);
        const id = u.split('/').pop();
        let body = archive[id];
        if (zustand.falsch[id] === 'kurz') body = body.subarray(0, body.length - 1);
        else if (zustand.falsch[id]) body = Buffer.concat([body.subarray(0, body.length - 1), Buffer.from([body[body.length - 1] ^ 1])]);
        return new Response(body, { status: 200 });
      }),
      ausfuehren: async (befehl, args, opts) => {
        befehle.push({ befehl: path.basename(befehl), args, env: opts.env, cwd: opts.cwd });
        const name = path.basename(befehl);
        if (name === 'claude.exe') return zustand.probe.claude || { code: 0, ausgabe: '2.1.346 (Claude Code)\n' };
        if (name === 'python.exe' && args.includes('pip')) return zustand.probe.pip || { code: 0, ausgabe: '' };
        if (name === 'python.exe') return zustand.probe.python || { code: 0, ausgabe: 'ok\n' };
        if (name === 'pdftotext.exe') return { code: 0, ausgabe: 'pdftotext version 26.09.0\n' };
        return { code: 1, ausgabe: 'unbekannt' };
      },
      ...mehr,
    });
    hosts.push(h);
    return h;
  };
  const host = neu();
  const wurzel = path.join(tmp, 'laufzeit');
  const log = () => fs.readFileSync(path.join(wurzel, 'laufzeit.log'), 'utf8');
  return {
    tmp, host, neu, zustand, wurzel, abrufe, befehle, staende, log,
    aufraeumen: () => { for (const h of hosts) h.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); },
  };
}

test('sets up all three parts: checked, unpacked, probed, then in the environment', async () => {
  const w = welt();
  try {
    assert.deepEqual(w.host.umgebung(), {});
    assert.equal(w.host.verfuegbar(), true);
    await w.host.einrichten();
    const env = w.host.umgebung();
    assert.equal(env.SME_CLAUDE_LAUFZEIT, path.join(w.wurzel, 'claude-0.3.346', 'claude.exe'));
    assert.equal(env.SME_PYTHON_ORDNER, path.join(w.wurzel, 'python-3.13.18-20261211-abc'));
    assert.equal(env.SME_POPPLER_ORDNER, path.join(w.wurzel, 'poppler-26.09.0-0'));
    assert.equal(fs.readFileSync(env.SME_CLAUDE_LAUFZEIT, 'utf8'), 'CLAUDE-BINARY');
    const ohneMarke = (d) => fs.readdirSync(d).filter((n) => n !== '.sme-fertig.json').sort();
    assert.deepEqual(ohneMarke(path.join(w.wurzel, 'claude-0.3.346')), ['claude.exe']);
    assert.deepEqual(ohneMarke(env.SME_PYTHON_ORDNER), ['Lib', 'python.exe'], 'pdb left out');
    assert.deepEqual(ohneMarke(env.SME_POPPLER_ORDNER), ['pdftotext.exe', 'poppler.dll']);
    // marked ready last, with every file and its size
    const marke = JSON.parse(fs.readFileSync(path.join(env.SME_PYTHON_ORDNER, '.sme-fertig.json'), 'utf8'));
    assert.deepEqual(marke.dateien.sort(), [['Lib/os.py', 4], ['python.exe', 2]]);
    // pip ran in the final folder: its start scripts carry the path they keep
    assert.equal(w.befehle.find((b) => b.args.includes('pip')).cwd, env.SME_PYTHON_ORDNER);
    // nothing half done left behind, no download kept
    assert.deepEqual(fs.readdirSync(w.wurzel).filter((n) => n.endsWith('.teil') || n === 'laden'), []);
    // pip: pinned list, hashes, only wheels, no dependencies, without the person's Python settings
    const pip = w.befehle.find((b) => b.args.includes('pip'));
    assert.ok(pip.args.includes('--require-hashes') && pip.args.includes('--only-binary=:all:') && pip.args.includes('--no-deps'));
    assert.equal('PYTHONPATH' in pip.env, false);
    assert.equal(w.befehle.filter((b) => b.befehl === 'python.exe').length, 2, 'pip, then the import probe');
    assert.deepEqual(w.host.stand(), { teile: { claude: true, python: true, pdf: true }, laeuft: false, zeile: null });
    // the card learns «being set up» first and «done» last, nothing per download tick
    assert.equal(w.staende[0].laeuft, true);
    assert.match(w.staende[0].zeile, /eingerichtet/);
    assert.equal(w.staende.at(-1).laeuft, false);
    assert.ok(w.staende.length <= 5);
    // a second start downloads nothing
    w.abrufe.length = 0;
    await w.host.einrichten();
    assert.deepEqual(w.abrufe, []);
  } finally { w.aufraeumen(); }
});

test('a wrong checksum unpacks nothing, the other parts still come, the turn runs in the cloud for the missing one', async () => {
  const w = welt({ falsch: { claude: true } });
  try {
    await w.host.einrichten();
    const env = w.host.umgebung();
    assert.equal(env.SME_CLAUDE_LAUFZEIT, undefined);
    assert.ok(env.SME_PYTHON_ORDNER && env.SME_POPPLER_ORDNER);
    assert.equal(fs.existsSync(path.join(w.wurzel, 'claude-0.3.346')), false);
    assert.equal(fs.existsSync(path.join(w.wurzel, 'laden', 'claude-0.3.346.tgz')), false, 'a wrong download is not kept');
    assert.equal(w.befehle.some((b) => b.befehl === 'claude.exe'), false, 'never run');
    assert.match(fs.readFileSync(path.join(w.wurzel, 'laufzeit.log'), 'utf8'), /claude: Prüfsumme stimmt nicht/);
    assert.match(w.host.stand().zeile, /Cloud/);
  } finally { w.aufraeumen(); }
});

test('a failed probe or pip leaves no folder behind', async () => {
  const w = welt({ probe: { pip: { code: 1, ausgabe: 'ERROR: THESE PACKAGES DO NOT MATCH THE HASHES' } } });
  try {
    await w.host.einrichten();
    assert.equal(w.host.umgebung().SME_PYTHON_ORDNER, undefined);
    assert.deepEqual(fs.readdirSync(w.wurzel).filter((n) => n.startsWith('python-')), []);
    assert.match(fs.readFileSync(path.join(w.wurzel, 'laufzeit.log'), 'utf8'), /python: Probe gescheitert \(pip: ERROR: THESE PACKAGES DO NOT MATCH/);
  } finally { w.aufraeumen(); }
});

test('an archive with a path out of its folder is refused and leaves nothing', async () => {
  const w = welt({ dateienFuer: { python: [['python/python.exe', 'PY'], ['python/../../boese.txt', 'x']] } });
  try {
    await w.host.einrichten();
    assert.equal(w.host.umgebung().SME_PYTHON_ORDNER, undefined);
    assert.equal(fs.existsSync(path.join(w.tmp, 'boese.txt')), false);
    assert.equal(fs.existsSync(path.join(w.wurzel, 'boese.txt')), false);
    assert.deepEqual(fs.readdirSync(w.wurzel).filter((n) => n.startsWith('python-')), []);
  } finally { w.aufraeumen(); }
});

test('too little disk space: nothing is downloaded', async () => {
  const w = welt({ frei: 100 * 1024 ** 2 });
  try {
    await w.host.einrichten();
    assert.deepEqual(w.abrufe, []);
    assert.deepEqual(w.host.umgebung(), {});
  } finally { w.aufraeumen(); }
});

test('a computer without offer (Windows on ARM) sets up nothing', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-'));
  // LOCALAPPDATA in the temp folder: the test never writes into the real one of this computer
  const host = createLaufzeitHost({ userDataDir: tmp, platform: 'win32', arch: 'arm64', env: { LOCALAPPDATA: tmp }, paketeText: '', herunterladen: () => { throw new Error('nie'); } });
  try {
    assert.equal(host.verfuegbar(), false);
    assert.deepEqual(await host.einrichten(), {});
    assert.deepEqual(host.umgebung(), {});
    assert.deepEqual(fs.readdirSync(tmp), [], 'ohne Angebot kein Ordner, kein Log');
  } finally { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('connector: waits quietly for the app\'s own runtime and pairs without Claude Code', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-conn-'));
  let umgebung = {};
  let laeuft = true;
  let eingerichtet = 0;
  const laufzeit = { verfuegbar: () => true, umgebung: () => umgebung, stand: () => ({ teile: {}, laeuft, zeile: null }), einrichten: () => { eingerichtet++; } };
  const aenderungen = [];
  const host = createConnectorHost({
    userDataDir: tmp, isDev: false, allowedOrigins: ['https://app.test'], fetchText: async () => { throw new Error('offline'); },
    execPath: process.execPath, home: tmp, deviceName: 'Test', platform: 'win32', env: { Path: tmp },
    onChange: (s) => aenderungen.push(s), laufzeit,
  });
  try {
    // paired already (config written by the connector), no Claude Code, no Codex on this computer
    fs.mkdirSync(path.join(tmp, 'connector'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'connector', 'config.json'), JSON.stringify({ url: 'https://app.test', deviceId: 'd1', token: 'spcdev_x' }));
    await host.starten();
    let s = await host.status();
    assert.equal(s.zustand, 'startet', 'waits quietly while the runtime is being set up');
    assert.ok(eingerichtet >= 1, 'a paired computer without Claude Code starts the setup itself');
    assert.equal(host.gekoppelt(), true);
    assert.equal(s.meldung, null);
    assert.deepEqual(s.laufzeit, { teile: {}, laeuft: true, zeile: null });
    // setup failed for good: one plain sentence, never «install Claude Code»
    laeuft = false;
    host.laufzeitGeaendert();
    await new Promise((r) => setTimeout(r, 50));
    s = await host.status();
    assert.equal(s.zustand, 'fehler');
    assert.match(s.meldung, /Werkzeuge/);
    assert.doesNotMatch(s.meldung, /Installiere/);
    assert.ok(aenderungen.length >= 2);
    // pairing is not refused for lack of Claude Code
    const k = await host.koppeln('SPACE-ABCD-EFGH', 'https://app.test');
    assert.notEqual(k.grund, 'claude-fehlt');
    umgebung = { SME_CLAUDE_LAUFZEIT: 'C:\\x\\claude.exe' };
  } finally { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

/** What a shell gets that loads `buendel` signed by us, with a key of this test run: without a signature nothing starts (Item 88) */
function unterschrieben(buendel) {
  const { privateKey, publicKey } = require('node:crypto').generateKeyPairSync('ed25519');
  const sig = require('node:crypto').sign(null, Buffer.from(buendel), privateKey).toString('base64');
  return { fetchText: async (url) => (url.endsWith('.sig') ? sig : buendel), signaturSchluessel: [publicKey.export({ format: 'der', type: 'spki' }).toString('base64')] };
}

test('connector next to Claude Code: the check comes before the start, so the connector gets the ready tools', async () => {
  const w = welt();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-conn2-'));
  let host = null;
  try {
    await w.host.einrichten();
    const laufzeit = w.neu(); // the next start of the app: the tools are on disk, not checked yet
    assert.deepEqual(laufzeit.umgebung(), {});
    // Claude Code is installed (node stands in: its «auth status» fails, signed in unknown)
    const claudeBin = process.execPath;
    const aus = path.join(tmp, 'umgebung.json');
    // a connector double: writes the names of the app's tools it got, then reports that it runs
    const buendel = [
      '// SPACE Connector (test double)',
      "import fs from 'node:fs'",
      "fs.writeFileSync(process.env.PROBE_AUS, JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('SME_')))))",
      "console.log('SPACE Connector läuft. Verbunden mit https://app.test')",
      'setInterval(() => {}, 1000)',
      'function main() {}',
      'export { main }',
    ].join('\n');
    host = createConnectorHost({
      userDataDir: tmp, isDev: false, allowedOrigins: ['https://app.test'], ...unterschrieben(buendel),
      execPath: process.execPath, home: tmp, deviceName: 'Test', env: { ...process.env, CLAUDE_BIN: claudeBin, PROBE_AUS: aus },
      laufzeit,
    });
    fs.mkdirSync(path.join(tmp, 'connector'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'connector', 'config.json'), JSON.stringify({ url: 'https://app.test', deviceId: 'd1', token: 'spcdev_x' }));
    host.autostart();
    for (let i = 0; i < 100 && !fs.existsSync(aus); i++) await new Promise((r) => setTimeout(r, 100));
    const env = JSON.parse(fs.readFileSync(aus, 'utf8'));
    assert.equal((await host.status()).claude.gefunden, true);
    assert.equal(env.SME_PYTHON_ORDNER, path.join(w.wurzel, 'python-3.13.18-20261211-abc'));
    assert.equal(env.SME_POPPLER_ORDNER, path.join(w.wurzel, 'poppler-26.09.0-0'));
    assert.ok(env.SME_CLAUDE_LAUFZEIT);
  } finally {
    host?.shutdown();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
    w.aufraeumen();
  }
});

test('pairing in a running session starts the setup of the tools at once, also next to Claude Code', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-koppeln-'));
  let eingerichtet = 0;
  const laufzeit = {
    verfuegbar: () => true, umgebung: () => ({}), stand: () => ({ teile: {}, laeuft: false, zeile: null }),
    pruefen: async () => ({}), einrichten: () => { eingerichtet++; },
  };
  // a connector double: «pair» writes the config and ends, «run» reports that it runs
  const buendel = [
    '// SPACE Connector (test double)',
    "import fs from 'node:fs'",
    "import path from 'node:path'",
    "if (process.argv[2] === 'pair') {",
    "  fs.writeFileSync(path.join(process.env.SPACE_CONNECTOR_HOME, 'config.json'), JSON.stringify({ url: 'https://app.test', deviceId: 'd1', token: 'spcdev_x' }))",
    "  console.log('Gekoppelt.')",
    '  process.exit(0)',
    '}',
    "console.log('SPACE Connector läuft. Verbunden mit https://app.test')",
    'setInterval(() => {}, 1000)',
    'function main() {}',
    'export { main }',
  ].join('\n');
  const host = createConnectorHost({
    userDataDir: tmp, isDev: false, allowedOrigins: ['https://app.test'], ...unterschrieben(buendel),
    execPath: process.execPath, home: tmp, deviceName: 'Test', env: { ...process.env, CLAUDE_BIN: process.execPath }, laufzeit,
  });
  try {
    assert.equal(host.gekoppelt(), false);
    const k = await host.koppeln('SPACE-ABCD-EFGH', 'https://app.test');
    assert.equal(k.ok, true, k.meldung);
    assert.equal(host.gekoppelt(), true);
    assert.equal(eingerichtet, 1, 'not only at the next start of the app');
  } finally {
    host.shutdown();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
});

/** Git part alone: the self-extractor double writes a small Git tree into the folder its -o switch names. */
function gitWelt({ probe, entpacken } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-git-'));
  const sfx = Buffer.from('MZ-PORTABLE-GIT');
  const teile = [{ id: 'git', ordner: 'git-2.56.1.2', art: 'sfx', quelle: { url: 'https://downloads.test/git', sha256: sha256(sfx), bytes: sfx.length } }];
  const befehle = [];
  const host = createLaufzeitHost({
    userDataDir: tmp, platform: 'win32', arch: 'x64', env: { Path: 'C:\\Windows' }, paketeText: '', teile, nochmalsMs: 60_000,
    freiBytes: () => Infinity,
    herunterladen: async () => new Response(sfx, { status: 200 }),
    ausfuehren: async (befehl, args, opts) => {
      befehle.push({ befehl, args, cwd: opts.cwd });
      if (befehl.endsWith('git-2.56.1.2.exe')) {
        if (entpacken) return entpacken;
        const ziel = args.find((a) => a.startsWith('-o')).slice(2);
        for (const d of ['bin', 'usr/bin']) fs.mkdirSync(path.join(ziel, d), { recursive: true });
        for (const f of ['bin/bash.exe', 'usr/bin/bash.exe']) fs.writeFileSync(path.join(ziel, f), 'x');
        return { code: 0, ausgabe: '' };
      }
      if (befehl.endsWith(path.join('bin', 'bash.exe'))) return probe || { code: 0, ausgabe: 'bash 5.2.37(1)-release\nok\n' };
      return { code: 1, ausgabe: 'unbekannt' };
    },
  });
  const wurzel = path.join(tmp, 'laufzeit');
  return { host, wurzel, befehle, aufraeumen: () => { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); } };
}

test('Git Bash: checked self-extractor into the part folder, probe, then SME_GIT_BASH_PFAD', async () => {
  const w = gitWelt();
  try {
    await w.host.einrichten();
    const ordner = path.join(w.wurzel, 'git-2.56.1.2');
    assert.deepEqual(w.host.umgebung(), { SME_GIT_BASH_PFAD: path.join(ordner, 'bin', 'bash.exe') });
    const [sfx, probe] = w.befehle;
    assert.deepEqual(sfx.args, ['-y', `-o${ordner}`]);
    assert.equal(probe.befehl, path.join(ordner, 'bin', 'bash.exe'));
    assert.equal(w.befehle.length, 2);
    assert.deepEqual(fs.readdirSync(w.wurzel).filter((n) => n.endsWith('.teil') || n === 'laden'), []);
  } finally { w.aufraeumen(); }
});

test('Git Bash: a probe without process substitution or a failed extractor leaves no folder, the turn runs in the cloud', async () => {
  for (const fall of [{ probe: { code: 0, ausgabe: 'bash 5.2.37(1)-release\n' } }, { entpacken: { code: 2, ausgabe: 'Abbruch' } }]) {
    const w = gitWelt(fall);
    try {
      await w.host.einrichten();
      assert.deepEqual(w.host.umgebung(), {});
      assert.deepEqual(fs.readdirSync(w.wurzel).filter((n) => n.startsWith('git-')), []);
      assert.match(w.host.stand().zeile, /später nochmals/);
    } finally { w.aufraeumen(); }
  }
});

test('a new start checks every file: one missing (quarantine) removes the part and counts as a failed attempt; set up again after the wait, never handed out before', async () => {
  const w = welt();
  try {
    await w.host.einrichten();
    const py = w.host.umgebung().SME_PYTHON_ORDNER;
    fs.rmSync(path.join(py, 'Lib', 'os.py'));
    fs.writeFileSync(path.join(w.wurzel, 'poppler-26.09.0-0', 'poppler.dll'), 'ANDERE GROESSE');
    w.abrufe.length = 0;
    const neu = w.neu();
    assert.deepEqual(neu.umgebung(), {}, 'nothing counts before the check');
    const laufen = neu.einrichten();
    assert.equal(neu.stand().laeuft, true, 'the connector waits while the folders are checked');
    await laufen;
    // not loaded again at once: a scanner that takes a file after every setup would otherwise load 800 MB at every start
    assert.deepEqual(w.abrufe, []);
    assert.deepEqual(Object.keys(neu.umgebung()), ['SME_CLAUDE_LAUFZEIT']);
    assert.equal(fs.existsSync(py), false, 'a changed part is never handed out');
    assert.match(w.log(), /python: Lib\/os\.py fehlt oder ist verändert \(Abweichung 1 von 3, nächster Versuch in 30 min\)/);
    assert.match(w.log(), /pdf: poppler\.dll fehlt oder ist verändert/);
    const v = JSON.parse(fs.readFileSync(path.join(w.wurzel, 'versuche.json'), 'utf8'));
    assert.deepEqual(v['python-3.13.18-20261211-abc'], { versuche: 1, naechster: w.zustand.uhr + 30 * 60_000, grund: 'Lib/os.py fehlt oder ist verändert', abweichungen: 1 });
    assert.match(neu.stand().zeile, /später nochmals/);
    // after the wait: set up again, the count of deviations stays
    w.zustand.uhr += 31 * 60_000;
    const danach = w.neu();
    await danach.einrichten();
    assert.deepEqual(w.abrufe.map((u) => u.split('/').pop()).sort(), ['pdf', 'python']);
    assert.equal(fs.readFileSync(path.join(py, 'Lib', 'os.py'), 'utf8'), '# os');
    assert.equal(Object.keys(danach.umgebung()).length, 3);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.wurzel, 'versuche.json'), 'utf8'))['python-3.13.18-20261211-abc'], { abweichungen: 1 });
  } finally { w.aufraeumen(); }
});

test('a part changed at three starts is not set up again: the turn stays in the cloud, quietly', async () => {
  const w = welt();
  try {
    assert.equal(MAX_ABWEICHUNGEN, 3);
    await w.host.einrichten();
    const dll = path.join(w.wurzel, 'poppler-26.09.0-0', 'poppler.dll');
    for (let i = 1; i <= 3; i++) {
      fs.rmSync(dll); // the scanner takes it after every setup
      w.abrufe.length = 0;
      const h = w.neu();
      await h.einrichten();
      assert.equal(h.umgebung().SME_POPPLER_ORDNER, undefined, `start ${i}: never handed out`);
      w.zustand.uhr += 25 * 60 * 60_000; // past any wait
      const nachher = w.neu();
      await nachher.einrichten();
      if (i < 3) assert.deepEqual(w.abrufe.map((u) => u.split('/').pop()), ['pdf'], `start ${i}: set up again after the wait`);
      else {
        assert.deepEqual(w.abrufe, [], 'after the third deviation nothing is loaded any more');
        assert.equal(nachher.umgebung().SME_POPPLER_ORDNER, undefined);
        assert.equal(nachher.umgebung().SME_PYTHON_ORDNER !== undefined, true, 'the other parts stay');
        assert.match(nachher.stand().zeile, /Cloud/);
      }
    }
    assert.match(w.log(), /pdf: poppler\.dll fehlt oder ist verändert \(Abweichung 3 von 3, wird nicht mehr eingerichtet/);
  } finally { w.aufraeumen(); }
});

test('the check alone: ready parts count without the setup, nothing is loaded, the setup reuses it', async () => {
  const w = welt();
  try {
    await w.host.einrichten();
    w.abrufe.length = 0;
    const h = w.neu({ herunterladen: async () => { throw new Error('die Prüfung lädt nie'); } });
    assert.deepEqual(h.umgebung(), {});
    const [a, b] = await Promise.all([h.pruefen(), h.pruefen()]);
    assert.deepEqual(Object.keys(a).sort(), ['claude', 'pdf', 'python']);
    assert.deepEqual(a, b);
    assert.equal(Object.keys(h.umgebung()).length, 3);
    await h.einrichten();
    // once in this session (the first host found nothing yet and wrote no line for it)
    assert.equal(w.log().match(/geprüft in/g).length, 1);
  } finally { w.aufraeumen(); }
});

test('a timed out program is ended with everything it started (the self-extractor runs post-install.bat)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-baum-'));
  const pidDatei = path.join(tmp, 'enkel.pid');
  // the child starts a grandchild that would live a minute, writes its pid, then waits as well
  const kind = `const { spawn } = require('child_process');
const e = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
require('fs').writeFileSync(process.argv[1], String(e.pid));
setTimeout(() => {}, 60000);`;
  const lebt = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  try {
    // On a busy computer the child may not even have started its own when the time is over: then once more with more of it
    for (const timeout of [1500, 6000, 20_000]) {
      const t0 = Date.now();
      const r = await prozessAusfuehren(process.execPath, ['-e', kind, pidDatei], { timeout });
      assert.equal(r.code, -1);
      assert.ok(Date.now() - t0 < timeout + 8500);
      if (fs.existsSync(pidDatei)) break;
    }
    const enkel = Number(fs.readFileSync(pidDatei, 'utf8'));
    let tot = false;
    for (let i = 0; i < 50 && !tot; i++) { tot = !lebt(enkel); if (!tot) await new Promise((res) => setTimeout(res, 100)); }
    assert.equal(tot, true, 'the grandchild is ended too');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a folder without its mark (stopped half way) and an old .teil folder are removed and set up again', async () => {
  const w = welt();
  try {
    fs.mkdirSync(path.join(w.wurzel, 'claude-0.3.346'), { recursive: true });
    fs.writeFileSync(path.join(w.wurzel, 'claude-0.3.346', 'claude.exe'), 'HALB');
    fs.mkdirSync(path.join(w.wurzel, 'py-alt.teil', 'Lib'), { recursive: true });
    await w.host.einrichten();
    assert.equal(fs.readFileSync(w.host.umgebung().SME_CLAUDE_LAUFZEIT, 'utf8'), 'CLAUDE-BINARY');
    assert.equal(fs.existsSync(path.join(w.wurzel, 'py-alt.teil')), false);
    assert.match(w.log(), /claude: halb eingerichtet/);
  } finally { w.aufraeumen(); }
});

test('a failed probe keeps the checked download and waits on disk, also across a restart; then nothing is loaded twice', async () => {
  const w = welt({ probe: { pip: { code: 1, ausgabe: 'blockiert' } } });
  try {
    await w.host.einrichten();
    const versuche = JSON.parse(fs.readFileSync(path.join(w.wurzel, 'versuche.json'), 'utf8'));
    const eintrag = versuche['python-3.13.18-20261211-abc'];
    assert.equal(eintrag.versuche, 1);
    assert.equal(eintrag.naechster, w.zustand.uhr + 30 * 60_000);
    assert.deepEqual(fs.readdirSync(path.join(w.wurzel, 'laden')), ['python-3.13.18-20261211-abc.tgz'], 'only the waiting part keeps its download');
    // restart 10 minutes later: the part still waits, nothing is fetched or run
    w.zustand.uhr += 10 * 60_000;
    w.abrufe.length = 0;
    const zweiter = w.neu();
    await zweiter.einrichten();
    assert.deepEqual(w.abrufe, []);
    assert.equal(zweiter.umgebung().SME_PYTHON_ORDNER, undefined);
    assert.match(zweiter.stand().zeile, /später nochmals/);
    // fails again after the wait: the next wait doubles
    w.zustand.uhr += 21 * 60_000;
    const dritter = w.neu();
    await dritter.einrichten();
    assert.deepEqual(w.abrufe, [], 'the kept download is used, checked again');
    assert.match(w.log(), /python: geprüfter Download von früher/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(w.wurzel, 'versuche.json'), 'utf8'))['python-3.13.18-20261211-abc'].naechster, w.zustand.uhr + 60 * 60_000);
    // the block is gone: ready, the entry and the download go
    w.zustand.uhr += 61 * 60_000;
    w.zustand.probe = {};
    const vierter = w.neu();
    await vierter.einrichten();
    assert.ok(vierter.umgebung().SME_PYTHON_ORDNER);
    assert.deepEqual(w.abrufe, []);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.wurzel, 'versuche.json'), 'utf8')), {});
    assert.equal(fs.existsSync(path.join(w.wurzel, 'laden')), false);
  } finally { w.aufraeumen(); }
});

test('the wait between attempts: 30 minutes, doubling, at most a day', () => {
  const R = require('./laufzeit-regeln');
  assert.deepEqual([1, 2, 3, 4].map(R.warteZeit), [30, 60, 120, 240].map((m) => m * 60_000));
  assert.equal(R.warteZeit(12), 24 * 60 * 60_000);
});

test('a kept download that no longer matches its checksum is loaded again', async () => {
  const w = welt({ probe: { pip: { code: 1, ausgabe: 'blockiert' } } });
  try {
    await w.host.einrichten();
    fs.appendFileSync(path.join(w.wurzel, 'laden', 'python-3.13.18-20261211-abc.tgz'), 'X');
    w.zustand.uhr += 31 * 60_000;
    w.zustand.probe = {};
    w.abrufe.length = 0;
    const neu = w.neu();
    await neu.einrichten();
    assert.deepEqual(w.abrufe.map((u) => u.split('/').pop()), ['python']);
    assert.ok(neu.umgebung().SME_PYTHON_ORDNER);
  } finally { w.aufraeumen(); }
});

test('a wrong size: too short at the end or too long while streaming, nothing unpacked, nothing kept', async () => {
  const w = welt({ falsch: { claude: 'kurz', pdf: true } });
  try {
    await w.host.einrichten();
    assert.equal(w.host.umgebung().SME_CLAUDE_LAUFZEIT, undefined);
    assert.match(w.log(), /claude: Grösse stimmt nicht/);
    assert.match(w.log(), /pdf: Prüfsumme stimmt nicht/);
    assert.equal(fs.existsSync(path.join(w.wurzel, 'claude-0.3.346')), false);
    assert.equal(fs.existsSync(path.join(w.wurzel, 'laden')), false);
  } finally { w.aufraeumen(); }
  // longer than pinned: cut off while it streams
  const lang = welt({ laden: async () => new Response(Buffer.alloc(10_000_000, 1), { status: 200 }) });
  try {
    await lang.host.einrichten();
    assert.deepEqual(lang.host.umgebung(), {});
    assert.match(lang.log(), /claude: Grösse stimmt nicht/);
  } finally { lang.aufraeumen(); }
});

test('only https: an http source is refused before anything is fetched', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-http-'));
  const abrufe = [];
  const host = createLaufzeitHost({
    userDataDir: tmp, platform: 'win32', arch: 'x64', env: {}, paketeText: '', freiBytes: () => Infinity,
    teile: [{ id: 'claude', ordner: 'claude-x', art: 'tgz', datei: 'claude.exe', quelle: { url: 'http://downloads.test/claude', sha256: '0'.repeat(64), bytes: 10 } }],
    herunterladen: async (u) => { abrufe.push(u); return new Response('x'); },
  });
  try {
    await host.einrichten();
    assert.deepEqual(abrufe, []);
    assert.match(fs.readFileSync(path.join(tmp, 'laufzeit', 'laufzeit.log'), 'utf8'), /claude: Download gescheitert \(nur https\)/);
  } finally { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a stalled download, a server that never answers and an endless trickle are cut off; nothing is left', async () => {
  // a stream that stops its timer when the reader gives up
  const strom = (fn) => { let t; return new ReadableStream({ start: (c) => { t = fn(c); }, cancel: () => clearInterval(t) }); };
  const faelle = [
    ['Stillstand', async () => new Response(strom((c) => { c.enqueue(new Uint8Array(10)); }))],
    ['keine Antwort', () => new Promise(() => {})],
    ['dauert zu lange', async () => new Response(strom((c) => { const t = setInterval(() => { try { c.enqueue(new Uint8Array(1)); } catch { clearInterval(t); } }, 10); t.unref(); return t; }))],
  ];
  for (const [grund, laden] of faelle) {
    const w = welt({ laden });
    const host = w.neu({ stillstandMs: 80, gesamtMs: 300, teile: undefined });
    try {
      const t0 = Date.now();
      await host.einrichten();
      assert.ok(Date.now() - t0 < 5000, `${grund}: cut off in time`);
      assert.deepEqual(host.umgebung(), {});
      assert.match(w.log(), new RegExp(`claude: Download gescheitert \\(${grund}\\)`));
      assert.equal(fs.existsSync(path.join(w.wurzel, 'laden')), false);
    } finally { w.aufraeumen(); }
  }
});

test('Mac: links of the Python tree are made inside its folder, a link out of it is refused', async (t) => {
  const probe = path.join(os.tmpdir(), `space-link-${process.pid}`);
  try { fs.symlinkSync('ziel', probe); fs.unlinkSync(probe); } catch { t.skip('this computer makes no links (Windows without the right)'); return; }
  const gut = [['python/', '', { typ: '5' }], ['python/bin/python3.13', 'PY'], ['python/bin/python3', '', { typ: '2', link: 'python3.13' }], ['python/lib/os.py', '# os']];
  const w = welt({ platform: 'darwin', dateienFuer: { python: gut } });
  try {
    const host = w.neu({
      ausfuehren: async (befehl, args) => {
        const name = path.basename(befehl);
        if (name === 'python3' && args.includes('pip')) return { code: 0, ausgabe: '' };
        if (name === 'python3') return { code: 0, ausgabe: 'ok\n' };
        if (name === 'claude.exe') return { code: 0, ausgabe: '2.1.346\n' };
        if (name === 'pdftotext') return { code: 0, ausgabe: 'pdftotext version 4.06\n' };
        return { code: 1, ausgabe: name };
      },
    });
    await host.einrichten();
    const bin = host.umgebung().SME_PYTHON_ORDNER;
    assert.ok(bin, w.log());
    assert.equal(fs.readlinkSync(path.join(bin, 'python3')), 'python3.13');
  } finally { w.aufraeumen(); }
  const boese = welt({ platform: 'darwin', dateienFuer: { python: [['python/bin/python3', '', { typ: '2', link: '../../../etc/passwd' }]] } });
  try {
    await boese.host.einrichten();
    assert.equal(boese.host.umgebung().SME_PYTHON_ORDNER, undefined);
    assert.match(boese.log(), /Unsicherer Link/);
  } finally { boese.aufraeumen(); }
});
