// node --test laufzeit.test.js — setting up the agent's tools against small archives: download with checksum,
// unpacking, probe, rename; a wrong file unpacks nothing; a failed part leaves the others and the app alone.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { createLaufzeitHost } = require('./laufzeit');
const { createConnectorHost } = require('./connector');

/** A tar entry (ustar header + data + padding), as in laufzeit-regeln.test.js. */
function tarEintrag(name, inhalt = '', { typ = '0', modus = 0o644 } = {}) {
  const daten = Buffer.from(inhalt);
  const kopf = Buffer.alloc(512);
  kopf.write(name, 0, 100, 'utf8');
  kopf.write(modus.toString(8).padStart(7, '0'), 100, 8, 'latin1');
  kopf.write(daten.length.toString(8).padStart(11, '0'), 124, 12, 'latin1');
  kopf.write(typ, 156, 1, 'latin1');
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
function welt({ dateienFuer = {}, falsch = {}, probe = {}, frei } = {}) {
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
  const host = createLaufzeitHost({
    userDataDir: tmp,
    platform: 'win32',
    arch: 'x64',
    env: { Path: 'C:\\Windows', PYTHONPATH: 'C:\\fremd' },
    paketeText: 'openpyxl==3.1.5 --hash=sha256:00\n',
    teile,
    nochmalsMs: 60_000,
    onStand: () => staende.push(host.stand()),
    freiBytes: () => (frei === undefined ? Infinity : frei),
    herunterladen: async (u) => {
      abrufe.push(u);
      const id = u.split('/').pop();
      let body = archive[id];
      if (falsch[id]) body = Buffer.concat([body.subarray(0, body.length - 1), Buffer.from([body[body.length - 1] ^ 1])]);
      return new Response(body, { status: 200 });
    },
    ausfuehren: async (befehl, args, opts) => {
      befehle.push({ befehl: path.basename(befehl), args, env: opts.env, cwd: opts.cwd });
      const name = path.basename(befehl);
      if (name === 'claude.exe') return probe.claude || { code: 0, ausgabe: '2.1.346 (Claude Code)\n' };
      if (name === 'python.exe' && args.includes('pip')) return probe.pip || { code: 0, ausgabe: '' };
      if (name === 'python.exe') return probe.python || { code: 0, ausgabe: 'ok\n' };
      if (name === 'pdftotext.exe') return { code: 0, ausgabe: 'pdftotext version 26.09.0\n' };
      return { code: 1, ausgabe: 'unbekannt' };
    },
  });
  const wurzel = path.join(tmp, 'laufzeit');
  return { tmp, host, wurzel, abrufe, befehle, staende, aufraeumen: () => { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); } };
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
    assert.deepEqual(fs.readdirSync(path.join(w.wurzel, 'claude-0.3.346')), ['claude.exe']);
    assert.deepEqual(fs.readdirSync(env.SME_PYTHON_ORDNER).sort(), ['Lib', 'python.exe'], 'pdb left out');
    assert.deepEqual(fs.readdirSync(env.SME_POPPLER_ORDNER).sort(), ['pdftotext.exe', 'poppler.dll']);
    // nothing half done left behind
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
    assert.equal(fs.existsSync(path.join(w.wurzel, 'claude-0.3.346.teil')), false, 'not even unpacked');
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
  const host = createLaufzeitHost({ userDataDir: tmp, platform: 'win32', arch: 'arm64', paketeText: '', herunterladen: () => { throw new Error('nie'); } });
  try {
    assert.equal(host.verfuegbar(), false);
    assert.deepEqual(await host.einrichten(), {});
    assert.deepEqual(host.umgebung(), {});
  } finally { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('connector: waits quietly for the app\'s own runtime and pairs without Claude Code', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-laufzeit-conn-'));
  let umgebung = {};
  let laeuft = true;
  const laufzeit = { verfuegbar: () => true, umgebung: () => umgebung, stand: () => ({ teile: {}, laeuft, zeile: null }) };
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
    assert.deepEqual(sfx.args, ['-y', `-o${ordner}.teil`]);
    assert.equal(probe.befehl, path.join(`${ordner}.teil`, 'bin', 'bash.exe'));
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
