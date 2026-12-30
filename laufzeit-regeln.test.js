// node --test laufzeit-regeln.test.js — the pure parts of the agent's tools on this computer.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./laufzeit-regeln');

/** A tar entry (ustar header + data + padding). */
function tarEintrag(name, inhalt = '', { typ = '0', link = '', modus = 0o644, kaputt = false } = {}) {
  const daten = Buffer.from(inhalt);
  const kopf = Buffer.alloc(512);
  kopf.write(name, 0, 100, 'utf8');
  kopf.write(modus.toString(8).padStart(7, '0'), 100, 8, 'latin1');
  kopf.write('0000000', 108, 8, 'latin1');
  kopf.write('0000000', 116, 8, 'latin1');
  kopf.write(daten.length.toString(8).padStart(11, '0'), 124, 12, 'latin1');
  kopf.write('00000000000', 136, 12, 'latin1');
  kopf.write(typ, 156, 1, 'latin1');
  kopf.write(link, 157, 100, 'utf8');
  kopf.write('ustar', 257, 6, 'latin1');
  kopf.write('00', 263, 2, 'latin1');
  kopf.fill(32, 148, 156);
  let summe = 0;
  for (const b of kopf) summe += b;
  kopf.write(`${(kaputt ? summe + 1 : summe).toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
  const polster = Buffer.alloc((512 - (daten.length % 512)) % 512);
  return Buffer.concat([kopf, daten, polster]);
}
const paxEintrag = (werte) => {
  const saetze = Object.entries(werte).map(([k, v]) => {
    const rumpf = ` ${k}=${v}\n`;
    let n = rumpf.length + 2;
    while (`${n}${rumpf}`.length !== n) n++;
    return `${n}${rumpf}`;
  }).join('');
  return tarEintrag('PaxHeader', saetze, { typ: 'x' });
};
const tarEnde = () => Buffer.alloc(1024);

/** All events of an archive fed in pieces of `stueck` bytes. */
function lesen(buf, stueck) {
  const strom = new R.TarStrom();
  const events = [];
  for (let i = 0; i < buf.length; i += stueck) events.push(...strom.schieben(buf.subarray(i, i + stueck)));
  strom.schluss();
  return events.map((e) => (e.art === 'daten' ? { art: 'daten', text: e.daten.toString() } : e));
}
/** Join the data events of each entry. */
function dateien(events) {
  const out = [];
  for (const e of events) {
    if (e.art === 'eintrag') out.push({ name: e.name, typ: e.typ, link: e.link, modus: e.modus, text: '' });
    else if (e.art === 'daten') out[out.length - 1].text += e.text;
  }
  return out;
}

test('TarStrom reads files, folders, links and PAX names in any piece size', () => {
  const langerName = `python/lib/${'x'.repeat(120)}/datei.py`;
  const archiv = Buffer.concat([
    tarEintrag('python/', '', { typ: '5', modus: 0o755 }),
    tarEintrag('python/bin/python3.13', 'A'.repeat(700), { modus: 0o755 }),
    tarEintrag('python/bin/python3', '', { typ: '2', link: 'python3.13' }),
    paxEintrag({ path: langerName }),
    tarEintrag('kurz', 'lang'),
    tarEintrag('leer.txt', ''),
    tarEnde(),
  ]);
  for (const stueck of [1, 7, 512, 513, 100_000]) {
    const d = dateien(lesen(archiv, stueck));
    assert.deepEqual(d.map((x) => [x.name, x.typ]), [
      ['python/', 'ordner'], ['python/bin/python3.13', 'datei'], ['python/bin/python3', 'link'], [langerName, 'datei'], ['leer.txt', 'datei'],
    ], `Stück ${stueck}`);
    assert.equal(d[1].text, 'A'.repeat(700));
    assert.equal(d[1].modus, 0o755);
    assert.equal(d[2].link, 'python3.13');
    assert.equal(d[3].text, 'lang');
  }
});

test('TarStrom: every entry ends, a broken header and a cut archive throw', () => {
  const events = lesen(Buffer.concat([tarEintrag('a', 'x'), tarEintrag('b/', '', { typ: '5' }), tarEnde()]), 512);
  assert.deepEqual(events.map((e) => e.art), ['eintrag', 'daten', 'ende', 'eintrag', 'ende']);
  assert.throws(() => new R.TarStrom().schieben(tarEintrag('a', 'x', { kaputt: true })), /beschädigt/);
  const strom = new R.TarStrom();
  strom.schieben(tarEintrag('a', 'x'.repeat(2000)).subarray(0, 900));
  assert.throws(() => strom.schluss(), /unvollständig/);
});

test('sichererPfad and sichererLink keep everything inside the part folder', () => {
  assert.deepEqual(R.sichererPfad('bin/python3'), ['bin', 'python3']);
  assert.deepEqual(R.sichererPfad('./Lib/os.py'), ['Lib', 'os.py']);
  for (const schlecht of ['', '../x', 'a/../../x', '/etc/passwd', 'a\\b', 'C:x', 'a//b', 'a/./b', 'nul\u0000']) {
    assert.equal(R.sichererPfad(schlecht), null, schlecht);
  }
  assert.equal(R.sichererLink('bin/python3', 'python3.13'), 'python3.13');
  assert.equal(R.sichererLink('lib/a/b', '../c'), '../c');
  assert.equal(R.sichererLink('bin/python3', '../../etc'), null);
  assert.equal(R.sichererLink('bin/python3', '/usr/bin/python3'), null);
  assert.equal(R.sichererLink('x', '..'), null);
});

test('teileFuer: Windows x64 and both Macs; nothing elsewhere; version and package hash in the folder name', () => {
  for (const [p, a] of [['win32', 'x64'], ['darwin', 'arm64'], ['darwin', 'x64']]) {
    const t = R.teileFuer(p, a, 'abcdef0123456789');
    // Git Bash only on Windows: the Mac has its own shell
    assert.deepEqual(t.map((x) => x.id), p === 'win32' ? ['claude', 'python', 'pdf', 'git'] : ['claude', 'python', 'pdf']);
    assert.equal(t[0].ordner, 'claude-0.3.346');
    assert.equal(t[1].ordner, 'py-3.13.18-abcdef0123');
    assert.equal(t[0].datei, p === 'win32' ? 'claude.exe' : 'claude');
  }
  assert.deepEqual(R.teileFuer('win32', 'arm64', 'x'), []);
  assert.deepEqual(R.teileFuer('linux', 'x64', 'x'), []);
});

test('every download is https with a pinned size and checksum', () => {
  const quellen = [];
  for (const tabelle of [R.CLAUDE, R.PYTHON, R.PDF, R.GIT]) {
    for (const [k, v] of Object.entries(tabelle)) if (typeof v === 'object') quellen.push([k, v]);
  }
  assert.equal(quellen.length, 10);
  for (const [k, q] of quellen) {
    assert.match(q.url, /^https:\/\//, k);
    assert.ok(Number.isInteger(q.bytes) && q.bytes > 1_000_000, k);
    const { algo, erwartet } = R.pruefsumme(q);
    assert.ok(['sha256', 'sha512'].includes(algo), k);
    assert.match(erwartet, algo === 'sha512' ? /^[0-9a-f]{128}$/ : /^[0-9a-f]{64}$/, k);
  }
  assert.throws(() => R.pruefsumme({ url: 'https://x' }), /Ohne Prüfsumme/);
  assert.throws(() => R.pruefsumme({ sri: 'md5-abc' }), /Unbekannte/);
});

test('archivZiel: only the runtime binary, the Python tree, the PDF tools', () => {
  const [claude, python, pdf] = R.teileFuer('win32', 'x64', 'h');
  assert.equal(R.archivZiel(claude, 'package/claude.exe', 'win32'), 'claude.exe');
  assert.equal(R.archivZiel(claude, 'package/package.json', 'win32'), null);
  assert.equal(R.archivZiel(python, 'python/Lib/os.py', 'win32'), 'Lib/os.py');
  assert.equal(R.archivZiel(python, 'python/', 'win32'), null);
  assert.equal(R.archivZiel(python, 'other/x', 'win32'), null);
  assert.equal(R.archivZiel(pdf, 'poppler-26.09.0/Library/bin/pdftotext.exe', 'win32'), 'pdftotext.exe');
  assert.equal(R.archivZiel(pdf, 'poppler-26.09.0/Library/bin/freetype.dll', 'win32'), 'freetype.dll');
  assert.equal(R.archivZiel(pdf, 'poppler-26.09.0/Library/bin/sub/x.dll', 'win32'), null);
  assert.equal(R.archivZiel(pdf, 'poppler-26.09.0/Library/include/poppler/a.h', 'win32'), null);
  const [, , xpdf] = R.teileFuer('darwin', 'arm64', 'h');
  assert.equal(R.archivZiel(xpdf, 'xpdf-tools-mac-4.06/binARM/pdftotext', 'darwin'), 'pdftotext');
  assert.equal(R.archivZiel(xpdf, 'xpdf-tools-mac-4.06/bin64/pdftotext', 'darwin'), null);
  assert.equal(R.entbehrlich(python, 'python.pdb'), true);
  assert.equal(R.entbehrlich(python, 'python.exe'), false);
});

test('laufzeitWurzel: Windows in LocalAppData (never roams), otherwise in userData', () => {
  const local = { LOCALAPPDATA: 'C:\\Users\\anna\\AppData\\Local' };
  assert.equal(R.laufzeitWurzel({ platform: 'win32', env: local, userDataDir: 'C:\\x\\SPACE Media Engine', name: 'SPACE Media Engine' }), 'C:\\Users\\anna\\AppData\\Local\\SPACE Media Engine\\laufzeit');
  // a test build («SPACE Engine Test») never shares the tools of the installed app
  assert.equal(R.laufzeitWurzel({ platform: 'win32', env: local, userDataDir: 'C:\\x', name: 'SPACE Engine Test' }), 'C:\\Users\\anna\\AppData\\Local\\SPACE Engine Test\\laufzeit');
  assert.equal(R.laufzeitWurzel({ platform: 'win32', env: local, userDataDir: path.join('a', 'SPACE Media Engine') }), 'C:\\Users\\anna\\AppData\\Local\\SPACE Media Engine\\laufzeit');
  assert.equal(R.laufzeitWurzel({ platform: 'win32', env: { LOCALAPPDATA: 'relativ' }, userDataDir: 'u' }), path.join('u', 'laufzeit'));
  assert.equal(R.laufzeitWurzel({ platform: 'darwin', env: { LOCALAPPDATA: 'C:\\x' }, userDataDir: 'u' }), path.join('u', 'laufzeit'));
});

test('teilPfad: the binary for Claude, the folder with python(.exe) and the PDF tools', () => {
  const [claude, python, pdf] = R.teileFuer('win32', 'x64', 'h');
  assert.equal(R.teilPfad(claude, 'C:\\d\\laufzeit', 'win32'), 'C:\\d\\laufzeit\\claude-0.3.346\\claude.exe');
  assert.equal(R.teilPfad(python, 'C:\\d\\laufzeit', 'win32'), `C:\\d\\laufzeit\\${python.ordner}`);
  assert.equal(R.teilPfad(pdf, 'C:\\d\\laufzeit', 'win32'), 'C:\\d\\laufzeit\\poppler-26.09.0-0');
  assert.equal(R.teilPfad(claude, '/tmp/laufzeit', 'win32'), '/tmp/laufzeit/claude-0.3.346/claude.exe', 'the parts for Windows, set up by a test on Linux');
  const [, pyMac] = R.teileFuer('darwin', 'arm64', 'h');
  assert.equal(R.teilPfad(pyMac, '/d/laufzeit', 'darwin'), `/d/laufzeit/${pyMac.ordner}/bin`);
  // Git: the bash.exe Claude Code is pointed at (the launcher in bin\, as in an installed Git)
  const git = R.teileFuer('win32', 'x64', 'h')[3];
  assert.equal(R.teilPfad(git, 'C:\\d\\laufzeit', 'win32'), 'C:\\d\\laufzeit\\git-2.56.1.2\\bin\\bash.exe');
});

test('Git Bash: the self-extractor answers yes and unpacks into the part folder, nothing else', () => {
  const git = R.teileFuer('win32', 'x64', 'h')[3];
  assert.equal(git.art, 'sfx');
  assert.match(git.quelle.url, /^https:\/\/github\.com\/git-for-windows\/git\/releases\/download\/.*PortableGit-.*-64-bit\.7z\.exe$/);
  // only these two: «-gm2» or «-nr» end its reading of switches, and it unpacks next to itself (laufzeit-probe)
  assert.deepEqual(R.sfxArgs('C:\\d\\git-2.56.1.2.teil'), ['-y', '-oC:\\d\\git-2.56.1.2.teil']);
  assert.equal(R.UMGEBUNG.git, 'SME_GIT_BASH_PFAD');
  assert.match(R.GIT_PROBE[1], /<\(/);
});

test('laufzeitUmgebung names only ready parts', () => {
  assert.deepEqual(R.laufzeitUmgebung({}), {});
  assert.deepEqual(R.laufzeitUmgebung({ claude: 'C:\\c\\claude.exe', pdf: 'C:\\p' }), { SME_CLAUDE_LAUFZEIT: 'C:\\c\\claude.exe', SME_POPPLER_ORDNER: 'C:\\p' });
});

test('pip: the person\'s Python and pip settings never apply; only pinned wheels with hashes', () => {
  const env = R.pythonEnv({ Path: 'C:\\Windows', PYTHONPATH: 'x', PYTHONHOME: 'y', PIP_INDEX_URL: 'http://evil', pip_config_file: 'z', VIRTUAL_ENV: 'v', CONDA_PREFIX: 'c', HTTPS_PROXY: 'http://proxy' });
  assert.equal(env.Path, 'C:\\Windows');
  assert.equal(env.HTTPS_PROXY, 'http://proxy');
  for (const weg of ['PYTHONPATH', 'PYTHONHOME', 'PIP_INDEX_URL', 'pip_config_file', 'VIRTUAL_ENV', 'CONDA_PREFIX']) assert.equal(weg in env, false, weg);
  assert.equal(env.PYTHONNOUSERSITE, '1');
  const args = R.pipArgs('C:\\l\\pakete.txt');
  for (const a of ['-I', '--isolated', '--require-hashes', '--only-binary=:all:', '--no-deps', '--no-cache-dir']) assert.ok(args.includes(a), a);
  assert.deepEqual(args.slice(-2), ['-r', 'C:\\l\\pakete.txt']);
});

test('pip: no configuration file applies, not even the global one (PIP_CONFIG_FILE is Python\'s os.devnull)', () => {
  // Windows: Python's os.devnull is «nul»; Node's os.devNull would not match, and pip.ini would load
  assert.equal(R.pythonEnv({ PIP_CONFIG_FILE: 'C:\\ProgramData\\pip\\pip.ini' }, 'win32').PIP_CONFIG_FILE, 'nul');
  assert.equal(R.pythonEnv({ PIP_CONFIG_FILE: '/etc/pip.conf' }, 'darwin').PIP_CONFIG_FILE, '/dev/null');
  assert.equal(R.pythonEnv({}).PIP_CONFIG_FILE, process.platform === 'win32' ? 'nul' : '/dev/null');
});

test('laufzeit-pakete.txt: every package pinned with ==, with hashes, and the base image packages are in it', () => {
  const text = fs.readFileSync(path.join(__dirname, 'laufzeit-pakete.txt'), 'utf8');
  const bloecke = text.split(/\r?\n(?=[a-z])/i).filter((b) => /^[a-z]/i.test(b));
  assert.ok(bloecke.length >= 30);
  const namen = new Map();
  for (const b of bloecke) {
    const m = /^([a-z0-9_.-]+)==([^\s;\\]+)/i.exec(b);
    assert.ok(m, `nicht fest: ${b.slice(0, 40)}`);
    assert.match(b, /--hash=sha256:[0-9a-f]{64}/, m[1]);
    namen.set(m[1].toLowerCase().replace(/_/g, '-'), m[2]);
  }
  for (const [n, v] of [['python-docx', '1.1.2'], ['python-pptx', '1.0.2'], ['openpyxl', '3.1.5'], ['pypdf', '5.1.0'], ['pdfplumber', '0.11.4'],
    ['reportlab', '4.2.5'], ['matplotlib', '3.10.7'], ['pillow', '12.0.0'], ['pandas', '2.3.3'], ['pymupdf', '1.26.4'], ['pypdfium2', '4.30.0'], ['pillow-heif', '1.8.1']]) {
    assert.equal(namen.get(n), v, n);
  }
});

test('standZeile: quiet while it sets up, one line when something is missing, nothing when all is ready', () => {
  assert.equal(R.standZeile({ teile: { claude: true, python: true, pdf: true }, laeuft: false, fehler: {} }), null);
  assert.match(R.standZeile({ teile: { claude: false, python: false, pdf: false }, laeuft: true, fehler: {} }), /eingerichtet/);
  assert.match(R.standZeile({ teile: { claude: true, python: false, pdf: true }, laeuft: false, fehler: { python: 'x' } }), /Cloud/);
  assert.equal(R.standZeile({ teile: {}, laeuft: false, fehler: {} }), null);
});


test('uninstall removes the tools, an update keeps them, and the folder name matches the installer', () => {
  const nsh = fs.readFileSync(path.join(__dirname, 'assets', 'installer.nsh'), 'utf8').replace(/\r\n/g, '\n');
  const makro = /!macro customUnInstall\n([\s\S]*?)!macroend/.exec(nsh);
  assert.ok(makro, 'customUnInstall fehlt in assets/installer.nsh');
  const nurOhneUpdate = /\$\{ifNot\} \$\{isUpdated\}([\s\S]*)\$\{endIf\}\s*$/.exec(makro[1]);
  assert.ok(nurOhneUpdate, 'das Löschen muss unter ${ifNot} ${isUpdated} stehen');
  assert.match(nurOhneUpdate[1], /RMDir \/r "\$LOCALAPPDATA\\\$\{APP_PACKAGE_NAME\}\\laufzeit"/);
  // the folder above only if empty: never RMDir /r there (other files of the person or the app may lie in it)
  assert.match(nurOhneUpdate[1], /\n\s*RMDir "\$LOCALAPPDATA\\\$\{APP_PACKAGE_NAME\}"\n/);
  assert.doesNotMatch(nsh, /RMDir \/r "\$LOCALAPPDATA\\\$\{APP_PACKAGE_NAME\}"/);
  // The installer knows the package name, the app knows app.getName(): equal only without a top-level productName.
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  assert.equal(pkg.productName, undefined);
  const wurzel = R.laufzeitWurzel({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\p\\AppData\\Local' }, userDataDir: 'x', name: pkg.name });
  assert.equal(wurzel, `C:\\Users\\p\\AppData\\Local\\${pkg.name}\\laufzeit`);
});
