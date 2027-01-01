// node --test connector.test.js — pure parts of connector.js (no Electron needed)

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  anmeldeAdresse, anmeldungGeklappt, claudeEnv, claudeLoginArgs, claudeSearchDirs, computerAnschliessen, connectorEnv, connectorEvent, connectorOrigin, createConnectorHost, isPairingCode,
  looksLikeConnector, parseAuthStatus, resolveClaudeBin, restartDelay, HOST_SCRIPT,
} = require('./connector');

const APP = ['https://app.space-media.ch', 'https://space-media-app.vercel.app'];

test('connectorOrigin: only the app origins, localhost only in dev', () => {
  assert.equal(connectorOrigin('https://app.space-media.ch/settings?tab=datenschutz', { allowed: APP, isDev: false }), 'https://app.space-media.ch');
  assert.equal(connectorOrigin('https://space-media-app.vercel.app/chat', { allowed: APP, isDev: false }), 'https://space-media-app.vercel.app');
  assert.equal(connectorOrigin('http://localhost:3100/settings', { allowed: APP, isDev: false }), null);
  assert.equal(connectorOrigin('http://localhost:3100/settings', { allowed: APP, isDev: true }), 'http://localhost:3100');
  assert.equal(connectorOrigin('https://app.space-media.ch.evil.example/', { allowed: APP, isDev: true }), null);
  assert.equal(connectorOrigin('http://app.space-media.ch/', { allowed: APP, isDev: false }), null);
  assert.equal(connectorOrigin('file:///C:/x.html', { allowed: APP, isDev: true }), null);
  assert.equal(connectorOrigin('nonsense', { allowed: APP, isDev: true }), null);
});

test('isPairingCode: accepts server codes, rejects flags and junk', () => {
  assert.equal(isPairingCode('SPACE-ABCD-EF23'), true);
  assert.equal(isPairingCode('ABCDEF23'), true);
  assert.equal(isPairingCode('--url'), false);
  assert.equal(isPairingCode('-x'), false);
  assert.equal(isPairingCode('SPACE ABCD'), false);
  assert.equal(isPairingCode(''), false);
  assert.equal(isPairingCode(undefined), false);
  assert.equal(isPairingCode('A'.repeat(40)), false);
});

test('resolveClaudeBin (Windows): native installer, npm shim, CLAUDE_BIN', () => {
  const home = 'C:\\Users\\anna';
  const has = (...files) => (p) => files.includes(p);
  // Native installer (~/.local/bin) is found even when PATH misses it
  assert.equal(resolveClaudeBin({ Path: 'C:\\Windows' }, 'win32', home, has('C:\\Users\\anna\\.local\\bin\\claude.exe')), 'C:\\Users\\anna\\.local\\bin\\claude.exe');
  // npm shim → the real binary in the package
  const npmDir = 'C:\\Users\\anna\\AppData\\Roaming\\npm';
  const native = path.win32.join(npmDir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  assert.equal(resolveClaudeBin({ Path: npmDir }, 'win32', home, has(path.win32.join(npmDir, 'claude.cmd'), native)), native);
  // Shim without the native binary is not good enough (never via a shell)
  assert.equal(resolveClaudeBin({ Path: npmDir }, 'win32', home, has(path.win32.join(npmDir, 'claude.cmd'))), null);
  assert.equal(resolveClaudeBin({ CLAUDE_BIN: 'D:\\c\\claude.exe' }, 'win32', home, has('D:\\c\\claude.exe')), 'D:\\c\\claude.exe');
  assert.equal(resolveClaudeBin({ CLAUDE_BIN: 'D:\\c\\claude.exe' }, 'win32', home, has()), null);
  assert.equal(resolveClaudeBin({ Path: '' }, 'win32', home, has()), null);
});

test('resolveClaudeBin (macOS): GUI PATH without ~/.local/bin or Homebrew', () => {
  const home = '/Users/anna';
  const has = (...files) => (p) => files.includes(p);
  assert.equal(resolveClaudeBin({ PATH: '/usr/bin:/bin' }, 'darwin', home, has('/Users/anna/.local/bin/claude')), '/Users/anna/.local/bin/claude');
  assert.equal(resolveClaudeBin({ PATH: '/usr/bin:/bin' }, 'darwin', home, has('/opt/homebrew/bin/claude')), '/opt/homebrew/bin/claude');
  // PATH wins over the fallbacks
  assert.equal(resolveClaudeBin({ PATH: '/custom' }, 'darwin', home, has('/custom/claude', '/usr/local/bin/claude')), '/custom/claude');
});

test('claudeSearchDirs: PATH first, no duplicates', () => {
  const dirs = claudeSearchDirs({ PATH: '/usr/local/bin:/usr/bin' }, 'darwin', '/Users/anna');
  assert.deepEqual(dirs.slice(0, 2), ['/usr/local/bin', '/usr/bin']);
  assert.equal(dirs.filter((d) => d === '/usr/local/bin').length, 1);
  assert.ok(dirs.includes('/Users/anna/.local/bin'));
});

test('parseAuthStatus reads only loggedIn', () => {
  assert.equal(parseAuthStatus('{"loggedIn":true,"authMethod":"claude.ai","email":"a@b.ch"}'), true);
  assert.equal(parseAuthStatus('{"loggedIn":false,"authMethod":"none"}\n'), false);
  assert.equal(parseAuthStatus('error: unknown command auth'), null);
  assert.equal(parseAuthStatus(''), null);
  assert.equal(parseAuthStatus('{"authMethod":"claude.ai"}'), null);
});

test('connectorEnv: Electron node mode, connector home, Windows Path key kept, no API keys', () => {
  const env = connectorEnv(
    { Path: 'C:\\Windows', ANTHROPIC_API_KEY: 'sk-ant-api', ANTHROPIC_AUTH_TOKEN: 'x', USERPROFILE: 'C:\\Users\\anna' },
    { platform: 'win32', home: 'C:\\Users\\anna', connectorHome: 'C:\\data\\connector', bundle: 'C:\\data\\connector\\space-connector.mjs', claudeBin: 'C:\\Users\\anna\\.local\\bin\\claude.exe' },
  );
  assert.equal(env.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(env.SPACE_CONNECTOR_HOME, 'C:\\data\\connector');
  assert.equal(env.SPACE_CONNECTOR_BUNDLE, 'C:\\data\\connector\\space-connector.mjs');
  assert.equal(env.CLAUDE_BIN, 'C:\\Users\\anna\\.local\\bin\\claude.exe');
  assert.equal(env.PATH, undefined, 'no second PATH key next to «Path»');
  assert.ok(env.Path.startsWith('C:\\Windows;'));
  assert.ok(env.Path.includes('C:\\Users\\anna\\.local\\bin'));
  assert.equal('ANTHROPIC_API_KEY' in env, false);
  assert.equal('ANTHROPIC_AUTH_TOKEN' in env, false);
});

test('connectorEnv: only the app sets the agent\'s tools; one that is not ready is missing', () => {
  const opts = { platform: 'win32', home: 'C:\\Users\\anna', connectorHome: 'C:\\d\\connector', bundle: 'C:\\d\\connector\\b.mjs' };
  const geerbt = { Path: 'C:\\Windows', SME_CLAUDE_LAUFZEIT: 'C:\\fremd\\claude.exe', SME_PYTHON_ORDNER: 'C:\\fremd', SME_POPPLER_ORDNER: 'C:\\fremd' };
  const ohne = connectorEnv(geerbt, opts);
  for (const n of ['SME_CLAUDE_LAUFZEIT', 'SME_PYTHON_ORDNER', 'SME_POPPLER_ORDNER']) assert.equal(n in ohne, false, n);
  const mit = connectorEnv(geerbt, { ...opts, laufzeit: { SME_CLAUDE_LAUFZEIT: 'C:\\d\\laufzeit\\claude-0.3.346\\claude.exe', SME_POPPLER_ORDNER: 'C:\\d\\laufzeit\\poppler' } });
  assert.equal(mit.SME_CLAUDE_LAUFZEIT, 'C:\\d\\laufzeit\\claude-0.3.346\\claude.exe');
  assert.equal(mit.SME_POPPLER_ORDNER, 'C:\\d\\laufzeit\\poppler');
  assert.equal('SME_PYTHON_ORDNER' in mit, false);
});

test('connectorEnv: with the app\'s own Python, the person\'s Python and pip settings stay out', () => {
  const opts = { platform: 'win32', home: 'C:\\Users\\anna', connectorHome: 'C:\\d\\connector', bundle: 'C:\\d\\connector\\b.mjs' };
  const geerbt = { Path: 'C:\\Windows', PYTHONHOME: 'C:\\Python39', PYTHONPATH: 'C:\\x', PIP_INDEX_URL: 'http://intern', VIRTUAL_ENV: 'C:\\v', HTTPS_PROXY: 'http://proxy' };
  const mit = connectorEnv(geerbt, { ...opts, laufzeit: { SME_PYTHON_ORDNER: 'C:\\d\\laufzeit\\py' } });
  for (const n of ['PYTHONHOME', 'PYTHONPATH', 'PIP_INDEX_URL', 'VIRTUAL_ENV']) assert.equal(n in mit, false, n);
  assert.equal(mit.HTTPS_PROXY, 'http://proxy');
  // without it, the person's own Claude Code keeps their Python as it is
  assert.equal(connectorEnv(geerbt, opts).PYTHONHOME, 'C:\\Python39');
});

test('claude itself runs without Electron node mode and without API keys', () => {
  const env = claudeEnv(
    { PATH: '/usr/bin', ANTHROPIC_API_KEY: 'sk-ant-api', ELECTRON_RUN_AS_NODE: '1' },
    { platform: 'darwin', home: '/Users/anna', connectorHome: '/data/connector', bundle: '/data/connector/space-connector.mjs' },
  );
  assert.equal('ELECTRON_RUN_AS_NODE' in env, false);
  assert.equal('SPACE_CONNECTOR_BUNDLE' in env, false);
  assert.equal('ANTHROPIC_API_KEY' in env, false);
  assert.ok(env.PATH.includes('/Users/anna/.local/bin'));
});

test('forced sign-in only counts when confirmed on Anthropic\'s page', () => {
  // Normal: signed in afterwards is enough
  assert.equal(anmeldungGeklappt({ exitCode: 0, angemeldet: true, immer: false, abgebrochen: false }), true);
  // Forced: «Autorisieren» (exit 0) yes; «Ablehnen» (exit 1) no, even though the old sign-in is still there
  assert.equal(anmeldungGeklappt({ exitCode: 0, angemeldet: true, immer: true, abgebrochen: false }), true);
  assert.equal(anmeldungGeklappt({ exitCode: 1, angemeldet: true, immer: true, abgebrochen: false }), false);
  // Cancelled or not signed in: never
  assert.equal(anmeldungGeklappt({ exitCode: 0, angemeldet: true, immer: false, abgebrochen: true }), false);
  assert.equal(anmeldungGeklappt({ exitCode: 0, angemeldet: false, immer: false, abgebrochen: false }), false);
});

test('anmeldeAdresse: only Anthropic sign-in pages from a second app start', () => {
  const auth = 'https://claude.com/cai/oauth/authorize?code=true&client_id=x&redirect_uri=http%3A%2F%2Flocalhost%3A64608%2Fcallback';
  assert.equal(anmeldeAdresse(['C:\\app\\SPACE Media Engine.exe', auth]), new URL(auth).href);
  assert.equal(anmeldeAdresse(['x.exe', 'https://claude.ai/oauth/authorize?a=1']), 'https://claude.ai/oauth/authorize?a=1');
  assert.equal(anmeldeAdresse(['x.exe', 'https://evil.example/claude.com']), null);
  assert.equal(anmeldeAdresse(['x.exe', 'https://claude.com.evil.example/']), null);
  assert.equal(anmeldeAdresse(['x.exe', 'http://claude.com/']), null);
  assert.equal(anmeldeAdresse(['x.exe', '--dev']), null);
  assert.equal(anmeldeAdresse(undefined), null);
});

test('sign-in is Claude Code\'s own subscription login, nothing else', () => {
  assert.deepEqual(claudeLoginArgs(), ['auth', 'login', '--claudeai']);
});

test('looksLikeConnector: bundle yes, login page or empty no', () => {
  const bundle = '#!/usr/bin/env node\nconst HELP = `SPACE Connector ${v}`\nexport {\n  CONNECTOR_VERSION,\n  main\n};\n';
  assert.equal(looksLikeConnector(bundle), true);
  assert.equal(looksLikeConnector('<!DOCTYPE html><title>Login</title>'), false);
  assert.equal(looksLikeConnector(''), false);
  assert.equal(looksLikeConnector('SPACE Connector' + ' '.repeat(3 * 1024 * 1024) + 'export { main }'), false);
});

test('connectorEvent: the lines the card cares about', () => {
  assert.deepEqual(connectorEvent('SPACE Connector 0.1.0 läuft. Verbunden mit https://app.space-media.ch. Beenden mit Ctrl+C.'), { type: 'laeuft' });
  assert.deepEqual(connectorEvent('Die App kennt diesen Rechner nicht mehr. Koppeln mit: space-connector pair <CODE> --url <ADRESSE>'), { type: 'abgelehnt' });
  assert.deepEqual(connectorEvent('«claude» wurde nicht gefunden. Installiere Claude Code …'), { type: 'claude-fehlt' });
  assert.deepEqual(connectorEvent('Gekoppelt.'), { type: 'gekoppelt' });
  assert.deepEqual(connectorEvent('Koppeln fehlgeschlagen: Code ungültig oder abgelaufen'), { type: 'koppeln-fehler', meldung: 'Code ungültig oder abgelaufen' });
  assert.equal(connectorEvent('[21:04:11] Auftrag 1a2b3c4d (sonnet)'), null);
});

test('restartDelay backs off to a minute', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(restartDelay), [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
});

test('host script keeps the bundle self-starting and drops node mode for claude', () => {
  assert.match(HOST_SCRIPT, /process\.env\.SPACE_CONNECTOR_BUNDLE/);
  assert.match(HOST_SCRIPT, /delete process\.env\.ELECTRON_RUN_AS_NODE/);
  assert.match(HOST_SCRIPT, /process\.stdin\.on\('end'/);
});

test('codexInstalled: Codex alone is enough to run the connector (since 0.3.0)', () => {
  const { codexInstalled } = require('./connector');
  const home = 'C:\\Users\\p';
  const env = { PATH: 'C:\\Windows', APPDATA: 'C:\\Users\\p\\AppData\\Roaming' };
  const shim = path.win32.join(env.APPDATA, 'npm', 'codex.cmd');
  assert.equal(codexInstalled(env, 'win32', home, (p) => p === shim), true);
  assert.equal(codexInstalled(env, 'win32', home, () => false), false);
  assert.equal(codexInstalled({ PATH: '/usr/bin' }, 'linux', '/home/p', (p) => p === '/usr/bin/codex'), true);
});

test('connector strips and sets exactly the names of the app\'s tools (laufzeit-regeln.js UMGEBUNG)', () => {
  assert.deepEqual([...require('./connector').LAUFZEIT_NAMEN].sort(), Object.values(require('./laufzeit-regeln').UMGEBUNG).sort());
});

// ── entkoppeln(): the app forgets this computer too (Item 273) ───────────────
const TOKEN = `spcdev_${'g'.repeat(43)}`;
const antwort = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });

/** A paired computer; `netz` stands in for net.fetch of main.js. */
function gekoppelt(t, netz, { url = 'https://app.test', ...rest } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-entkoppeln-'));
  const config = path.join(tmp, 'connector', 'config.json');
  const anfragen = [];
  const hinweise = [];
  const staende = [];
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, JSON.stringify({ url, deviceId: 'd1', token: TOKEN }));
  const host = createConnectorHost({
    userDataDir: tmp, isDev: false, allowedOrigins: ['https://app.test'], fetchText: async () => { throw new Error('offline'); },
    fetch: (adresse, init) => { anfragen.push({ adresse, init, configDa: fs.existsSync(config) }); return netz(adresse, init); },
    execPath: process.execPath, home: tmp, deviceName: 'Test', platform: 'win32', env: { Path: tmp },
    onChange: (s) => staende.push(s), onHinweis: (satz) => hinweise.push(satz), ...rest,
  });
  t.after(() => { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const log = () => { try { return fs.readFileSync(host.files.log, 'utf8'); } catch { return ''; } };
  return { host, config, anfragen, hinweise, staende, log };
}

test('entkoppeln: signs this computer off in the app with its token, then deletes the pairing here', async (t) => {
  const w = gekoppelt(t, async () => antwort(200, { ok: true }));
  const s = await w.host.entkoppeln();
  assert.equal(w.anfragen.length, 1);
  const { adresse, init, configDa } = w.anfragen[0];
  assert.equal(adresse, 'https://app.test/api/connector/pair');
  assert.equal(init.method, 'DELETE');
  assert.deepEqual(init.headers, { authorization: `Bearer ${TOKEN}` });
  assert.equal(init.redirect, 'error', 'the token never follows a redirect');
  assert.equal(configDa, true, 'first the app, then the file: only the file proves which computer this is');
  assert.equal(fs.existsSync(w.config), false);
  assert.deepEqual([s.gekoppelt, s.deviceId, s.zustand, s.meldung], [false, null, 'aus', null]);
  assert.deepEqual(w.hinweise, []);
});

test('entkoppeln: already removed in the app counts as done, without a hint', async (t) => {
  const w = gekoppelt(t, async () => antwort(401, { error: 'Gerät nicht erkannt. Bitte neu koppeln.' }));
  assert.equal((await w.host.entkoppeln()).meldung, null);
  assert.deepEqual(w.hinweise, []);
});

for (const [name, netz] of [
  ['offline', async () => { throw new Error(`failed: Bearer ${TOKEN}`); }],
  ['no answer in time', () => new Promise(() => {})],
  ['answer starts but never ends', async () => ({ ok: false, status: 401, json: () => new Promise(() => {}) })],
  ['the app fails', async () => antwort(500, { error: TOKEN })],
  ['an app without this route', async () => antwort(405)],
  ['a 401 of a network in between', async () => antwort(401, { error: 'login' })],
]) {
  test(`entkoppeln, ${name}: unpaired here anyway, one sentence says where to remove it, no token in log or status`, async (t) => {
    const w = gekoppelt(t, netz, { unpairTimeoutMs: 50 });
    const s = await w.host.entkoppeln();
    assert.equal(fs.existsSync(w.config), false);
    assert.equal(s.gekoppelt, false);
    assert.match(s.meldung, /hier entkoppelt.*Einstellungen → Datenschutz/);
    assert.deepEqual(w.hinweise, [s.meldung]);
    assert.match(w.log(), /Entkoppeln in der App: nicht bestätigt/);
    assert.doesNotMatch(w.log() + JSON.stringify([s, w.staende]), /spcdev_|ggggg/);
  });
}

test('entkoppeln: the token never goes to an address that is not the app', async (t) => {
  const w = gekoppelt(t, async () => antwort(200, { ok: true }), { url: 'https://app.test.evil.example' });
  const s = await w.host.entkoppeln();
  assert.equal(w.anfragen.length, 0);
  assert.equal(fs.existsSync(w.config), false);
  assert.match(s.meldung, /Einstellungen/);
});

test('entkoppeln: not paired calls nothing and shows nothing', async (t) => {
  const w = gekoppelt(t, async () => antwort(200));
  fs.rmSync(w.config);
  assert.equal((await w.host.entkoppeln()).meldung, null);
  assert.equal(w.anfragen.length, 0);
  assert.deepEqual(w.hinweise, []);
});

test('entkoppeln: while the app is asked, nothing starts the connector again and a new pairing waits', async (t) => {
  let antworten;
  const w = gekoppelt(t, () => new Promise((resolve) => { antworten = () => resolve(antwort(200, { ok: true })); }));
  const erstes = w.host.entkoppeln();
  assert.equal(w.host.entkoppeln(), erstes, 'a second click is the same unpairing');
  while (!antworten) await new Promise((r) => setTimeout(r, 5));
  await w.host.starten();
  assert.equal(w.staende.some((s) => s.zustand === 'startet' || s.zustand === 'fehler'), false);
  let gekoppeltFertig = false;
  const neu = w.host.koppeln('SPACE-ABCD-EFGH', 'https://app.test').then((r) => { gekoppeltFertig = true; return r; });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(gekoppeltFertig, false);
  antworten();
  await erstes;
  assert.equal(w.anfragen.length, 1);
  assert.equal((await neu).grund, 'claude-fehlt', 'the pairing ran after the unpairing');
});

// ── «Computer steuern» over the IPC channel ──

test('computer: a call goes in, its result back to the same id, the end of the turn only once', async () => {
  const { EventEmitter } = require('node:events');
  const proc = Object.assign(new EventEmitter(), { connected: true, gesendet: [], send(n) { this.gesendet.push(n); } });
  const rufe = [];
  computerAnschliessen(proc, {
    aufruf: async (zug, a, mehr) => { rufe.push([zug, a, mehr]); if (zug === 'kaputt') throw new Error('Kontostand 4711'); return { ok: true, text: 'da' }; },
    zugEnde: (zug) => rufe.push(['ende', zug]),
  });
  proc.emit('message', { typ: 'computer', id: 1, zug: 'a', fremd: false, angaben: { schritte: [{ art: 'zeigen' }], mehr: 'x' } });
  proc.emit('message', { typ: 'computer', id: 2, zug: 'kaputt' });
  for (const falsch of [null, 'x', { typ: 'computer', id: 'x', zug: 'a' }, { typ: 'computer', id: 3 }, { typ: 'anderes', id: 4, zug: 'a' }, { typ: 'computer-ende', zug: 'nie' }]) proc.emit('message', falsch);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(rufe, [['a', { schritte: [{ art: 'zeigen' }] }, { fremd: false }], ['kaputt', {}, { fremd: true }]]);
  assert.deepEqual(proc.gesendet[0], { typ: 'computer', id: 1, ergebnis: { ok: true, text: 'da' } });
  assert.equal(proc.gesendet[1].ergebnis.ok, false);
  assert.doesNotMatch(JSON.stringify(proc.gesendet), /4711/);
  proc.emit('message', { typ: 'computer-ende', zug: 'a' });
  proc.emit('exit', 0);
  assert.deepEqual(rufe.slice(2), [['ende', 'a'], ['ende', 'kaputt']]);
});

test('computer: what the person pointed at goes over the same channel, and the end of the turn is told', async () => {
  const proc = Object.assign(new (require('node:events').EventEmitter)(), { connected: true, gesendet: [], send(n) { this.gesendet.push(n); } });
  const enden = [];
  computerAnschliessen(proc, { gezeigtes: (zug, k) => ({ ok: true, text: `${zug} ${k}` }), zugEnde: (z) => enden.push(z) });
  proc.emit('message', { typ: 'gezeigt', id: 1, zug: 'a', gezeigt: 'k' });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(proc.gesendet, [{ typ: 'computer', id: 1, ergebnis: { ok: true, text: 'a k' } }]);
  proc.emit('exit', 0);
  assert.deepEqual(enden, ['a']);
});

test('computer: only the app sets the mark for the connector, claude never gets it', () => {
  const o = { platform: 'win32', home: 'C:\\Users\\anna', connectorHome: 'C:\\h', bundle: 'C:\\b' };
  assert.equal(connectorEnv({ SME_COMPUTER: '1' }, o).SME_COMPUTER, undefined);
  assert.equal(connectorEnv({}, { ...o, computer: true }).SME_COMPUTER, '1');
  assert.equal(claudeEnv({}, { ...o, computer: true }).SME_COMPUTER, undefined);
});

test('computer: a real child with Node, text and picture go over the channel and never over stdout', async () => {
  const { spawn } = require('node:child_process');
  const kind = `process.on('message', (n) => { process.stdout.write(n.ergebnis.bild.data === 'QklMRA==' ? 'angekommen' : 'falsch'); process.disconnect(); });
    process.send({ typ: 'computer', id: 7, zug: 'a', angaben: {} });`;
  const proc = spawn(process.execPath, ['-e', kind], { stdio: ['pipe', 'pipe', 'pipe', 'ipc'], windowsHide: true });
  let aus = '';
  proc.stdout.on('data', (d) => { aus += d; });
  const enden = [];
  computerAnschliessen(proc, { aufruf: async () => ({ ok: true, text: 'Kontostand', bild: { data: 'QklMRA==', mimeType: 'image/jpeg' } }), zugEnde: (z) => enden.push(z) });
  await new Promise((r) => proc.once('close', r));
  assert.equal(aus, 'angekommen');
  assert.deepEqual(enden, ['a']);
});

// ── Signature of the bundle (Item 88): nothing runs that we did not sign ─────
const { generateKeyPairSync, createPublicKey, sign } = require('node:crypto');
const { SIGNATUR_SCHLUESSEL, signaturGueltig } = require('./connector');

const schluesselpaar = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { oeffentlich: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), unterschreiben: (text) => `${sign(null, Buffer.from(text), privateKey).toString('base64')}\n` };
};
const UNSER = schluesselpaar();
const ERSATZ = schluesselpaar();
const FREMD = schluesselpaar();

/** A bundle that really runs: writes which one it is, then behaves like the connector. */
const bundle = (name) => `// SPACE Connector ${name}
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
appendFileSync(join(process.env.SPACE_CONNECTOR_HOME, 'gelaufen.txt'), '${name}\\n')
console.log('SPACE Connector ${name} läuft. Verbunden mit https://app.test.')
setInterval(() => {}, 1000)
function main() {}
export { main }
`;

/** A paired computer with Codex; `app` = what the app serves now, `kopie` = what lies on the disk from before. */
function rechner(t, app, { kopie, config = true, vorStart = () => {} } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'space-signatur-'));
  const dir = path.join(tmp, 'connector');
  fs.mkdirSync(dir, { recursive: true });
  const win = process.platform === 'win32';
  fs.writeFileSync(path.join(tmp, win ? 'codex.cmd' : 'codex'), '');
  if (config) fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ url: 'https://app.test', deviceId: 'd1', token: TOKEN }));
  if (kopie && kopie.ordner) {
    for (const n of fs.readdirSync(kopie.ordner)) if (n.startsWith('space-connector')) fs.copyFileSync(path.join(kopie.ordner, n), path.join(dir, n));
  } else if (kopie) {
    fs.writeFileSync(path.join(dir, 'space-connector.mjs'), kopie.text);
    if (kopie.sig) fs.writeFileSync(path.join(dir, 'space-connector.mjs.sig'), kopie.sig);
  }
  const anfragen = [];
  const host = createConnectorHost({
    userDataDir: tmp, isDev: false, allowedOrigins: ['https://app.test'], fetch: async () => { throw new Error('offline'); },
    fetchText: async (url) => {
      anfragen.push(url);
      const stand = typeof app === 'function' ? app(anfragen.length) : app;
      const text = stand && (url.endsWith('.sig') ? stand.sig : stand.text);
      if (!text) throw new Error('HTTP 404');
      return text;
    },
    execPath: process.execPath, home: tmp, deviceName: 'Test', platform: win ? 'win32' : 'linux', env: { PATH: tmp },
    // asked right before every start of the process
    laufzeit: { verfuegbar: () => false, stand: () => null, umgebung: () => { vorStart(dir); return {}; } },
    onChange: () => {}, signaturSchluessel: [UNSER.oeffentlich, ERSATZ.oeffentlich],
  });
  t.after(() => { host.shutdown(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
  const gelaufen = () => { try { return fs.readFileSync(path.join(dir, 'gelaufen.txt'), 'utf8').split('\n').filter(Boolean); } catch { return []; } };
  const laeuft = async () => { for (let i = 0; i < 200 && !gelaufen().length; i++) await new Promise((r) => setTimeout(r, 25)); return gelaufen(); };
  /** starten() came back; a process that was wrongly started gets time to show itself */
  const steht = async () => { await new Promise((r) => setTimeout(r, 400)); return gelaufen(); };
  return { host, dir, anfragen, gelaufen, laeuft, steht, log: () => fs.readFileSync(host.files.log, 'utf8') };
}
const signiert = (name, paar = UNSER) => ({ text: bundle(name), sig: paar.unterschreiben(bundle(name)) });
const verfaelscht = (name) => { const s = signiert(name); return { ...s, text: s.text.replace('setInterval', 'setInterva1') }; };

test('signaturGueltig: one changed byte, no signature, a foreign key, no key', () => {
  const { text, sig } = signiert('neu');
  const nur = [UNSER.oeffentlich];
  assert.equal(signaturGueltig(text, sig, nur), true);
  assert.equal(signaturGueltig(Buffer.from(text), sig, nur), true);
  const bytes = Buffer.from(text);
  bytes[bytes.length - 2] ^= 1;
  assert.equal(signaturGueltig(bytes, sig, nur), false);
  for (const s of ['', undefined, null, '<!DOCTYPE html>', sig.slice(4), 'A'.repeat(86) + '==']) assert.equal(signaturGueltig(text, s, nur), false);
  assert.equal(signaturGueltig(text, FREMD.unterschreiben(text), nur), false);
  assert.equal(signaturGueltig(text, sig, []), false);
  assert.equal(signaturGueltig(text, sig, ['kaputt', UNSER.oeffentlich]), true);
  assert.equal(signaturGueltig(text, ERSATZ.unterschreiben(text), [UNSER.oeffentlich, ERSATZ.oeffentlich]), true);
});

test('signed bundle: starts and stays as the last good copy', async (t) => {
  const w = rechner(t, signiert('neu'));
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['neu']);
  await w.host.stoppen();
  const ohneNetz = rechner(t, null, { kopie: { ordner: w.dir } });
  await ohneNetz.host.starten();
  assert.deepEqual(await ohneNetz.laeuft(), ['neu']);
});

for (const [fall, app] of [
  ['one changed byte', verfaelscht('neu')],
  ['no signature', { text: bundle('neu') }],
  ['a login page instead of the signature', { text: bundle('neu'), sig: '<!DOCTYPE html><title>Login</title>' }],
  ['signed by somebody else', signiert('neu', FREMD)],
]) {
  test(`${fall}: the last good copy keeps running`, async (t) => {
    const alt = signiert('alt');
    const w = rechner(t, app, { kopie: alt });
    await w.host.starten();
    assert.deepEqual(await w.laeuft(), ['alt']);
    assert.equal(fs.readFileSync(w.host.files.bundle, 'utf8'), alt.text);
    assert.match(w.log(), /keine gültige Signatur.*letzte gute Kopie/);
  });

  test(`${fall}: without a copy nothing starts, the card says why`, async (t) => {
    const w = rechner(t, app);
    const s = await w.host.starten();
    assert.equal(s.zustand, 'fehler');
    assert.match(s.meldung, /keine gültige Unterschrift/);
    assert.deepEqual(await w.steht(), []);
    assert.deepEqual(fs.readdirSync(w.dir).filter((n) => /^space-connector(?!-host)/.test(n)), []);
  });
}

test('a copy without a valid signature never starts, also offline', async (t) => {
  for (const kopie of [{ text: bundle('alt') }, verfaelscht('alt')]) {
    const w = rechner(t, null, { kopie });
    await w.host.starten();
    assert.deepEqual(await w.steht(), []);
  }
});

test('offline: a signed copy starts', async (t) => {
  const w = rechner(t, null, { kopie: signiert('alt') });
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['alt']);
});

test('a deployment between bundle and signature: the second try gets both of one version', async (t) => {
  const w = rechner(t, (n) => (n === 1 ? signiert('alt') : signiert('neu')));
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['neu']);
  assert.equal(w.anfragen.length, 4);
});

test('pairing: an unsigned bundle never gets the code', async (t) => {
  const w = rechner(t, { text: bundle('neu') }, { config: false });
  const r = await w.host.koppeln('SPACE-ABCD-EFGH', 'https://app.test');
  assert.equal(r.ok, false);
  assert.match(r.meldung, /keine gültige Unterschrift/);
  assert.deepEqual(await w.steht(), []);
});

// ── What starts is what was checked, never an older one, and a copy survives an interruption ──

const alleDateien = (dir, text) => { for (const n of fs.readdirSync(dir)) if (n.startsWith('space-connector')) fs.writeFileSync(path.join(dir, n), text); };

test('exactly the checked bytes run, whatever lies on the disk at the start', async (t) => {
  const w = rechner(t, signiert('neu'), { vorStart: (dir) => alleDateien(dir, bundle('fremd')) });
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['neu']);
  assert.deepEqual(await w.steht(), ['neu']);
});

test('the same for the last good copy, without a connection', async (t) => {
  const w = rechner(t, null, { kopie: signiert('alt'), vorStart: (dir) => alleDateien(dir, bundle('fremd')) });
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['alt']);
  assert.deepEqual(await w.steht(), ['alt']);
});

test('the same when a computer is paired', async (t) => {
  const text = bundle('paar').replace('setInterval(() => {}, 1000)', "process.exit(process.argv[2] === 'pair' && /space-connector/.test(process.argv[1]) && process.argv[3] === 'SPACE-ABCD-EFGH' && process.argv[4] === '--url' ? 0 : 3)");
  const w = rechner(t, { text, sig: UNSER.unterschreiben(text) }, { vorStart: (dir) => alleDateien(dir, bundle('fremd').replace('setInterval(() => {}, 1000)', 'process.exit(0)')) });
  assert.equal((await w.host.koppeln('SPACE-ABCD-EFGH', 'https://app.test')).ok, true);
  w.host.shutdown();
  assert.deepEqual([...new Set(await w.steht())], ['paar']);
});

test('the same after a crash: the new start checks and runs the checked bytes again', async (t) => {
  const text = bundle('kurz').replace('setInterval(() => {}, 1000)', 'process.exit(1)');
  const w = rechner(t, { text, sig: UNSER.unterschreiben(text) }, { vorStart: (dir) => alleDateien(dir, bundle('fremd')) });
  await w.host.starten();
  for (let i = 0; i < 400 && w.gelaufen().length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  w.host.shutdown();
  assert.deepEqual(w.gelaufen(), ['kurz', 'kurz']);
});

test('a real size, a first line for the shell, umlauts: the bundle arrives whole, and the app going away still ends it', async (t) => {
  const text = `#!/usr/bin/env node\n${bundle('gross').replace('setInterval', `if (${JSON.stringify('ä'.repeat(600_000))}.length !== 600000) process.exit(1)\nprocess.on('SIGTERM', () => { appendFileSync(join(process.env.SPACE_CONNECTOR_HOME, 'gelaufen.txt'), 'zu\\n'); process.exit(0) })\nsetInterval`)}`;
  let kind;
  const w = rechner(t, { text, sig: UNSER.unterschreiben(text) });
  const mit = require('node:child_process').ChildProcess.prototype;
  const echt = mit.spawn;
  mit.spawn = function gemerkt(...a) { const r = echt.apply(this, a); kind = this; return r; };
  try { await w.host.starten(); } finally { mit.spawn = echt; }
  assert.deepEqual(await w.laeuft(), ['gross']);
  kind.stdin.end();
  for (let i = 0; i < 200 && w.gelaufen().length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(w.gelaufen().slice(0, 2), ['gross', 'zu']);
});

const mitFassung = (name, version, paar = UNSER) => {
  const text = bundle(name).replace('function main', `var CONNECTOR_VERSION = "${version}";\nfunction main`);
  return { text, sig: paar.unterschreiben(text) };
};

for (const [fall, hier, app, laeuft] of [
  ['older: the newer copy keeps running', '0.37.10', '0.37.9', 'hier'],
  ['older in the first number', '1.0', '0.99.99', 'hier'],
  ['the same version with other bytes', '0.37.3', '0.37.3', 'app'],
  ['newer', '0.37.9', '0.37.10', 'app'],
]) {
  test(`a signed bundle of the app, ${fall}`, async (t) => {
    const w = rechner(t, mitFassung('app', app), { kopie: mitFassung('hier', hier) });
    await w.host.starten();
    assert.deepEqual(await w.laeuft(), [laeuft]);
    assert.equal((w.log().match(/älter/g) ?? []).length, laeuft === 'hier' ? 1 : 0);
    await w.host.stoppen();
    const ohneNetz = rechner(t, null, { kopie: { ordner: w.dir } });
    await ohneNetz.host.starten();
    assert.deepEqual(await ohneNetz.laeuft(), [laeuft], 'the copy on the disk is the same one');
  });
}

test('a bundle that does not say its version does not replace one that does', async (t) => {
  const w = rechner(t, signiert('ohne'), { kopie: mitFassung('hier', '0.37.3') });
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['hier']);
});

test('only a validly signed copy holds a version back', async (t) => {
  const w = rechner(t, mitFassung('app', '0.37.3'), { kopie: mitFassung('hier', '9.0.0', FREMD) });
  await w.host.starten();
  assert.deepEqual(await w.laeuft(), ['app']);
});

test('storing interrupted at any point: a valid copy starts without a connection', async (t) => {
  const TUN = ['writeFileSync', 'openSync', 'writeSync', 'fsyncSync', 'closeSync', 'renameSync', 'rmSync', 'unlinkSync'];
  const echt = Object.fromEntries(TUN.map((n) => [n, fs[n]]));
  /** From step `n` on nothing reaches the disk any more; the step itself is left half done */
  const bis = (n) => {
    let schritt = 0;
    const griffe = new Set();
    for (const name of TUN) {
      fs[name] = (...a) => {
        const unser = griffe.has(a[0]) || /space-connector(?!-host)/.test(String(a[0]));
        if (!unser) return echt[name](...a);
        if (++schritt < n) { const r = echt[name](...a); if (name === 'openSync') griffe.add(r); return r; }
        if (schritt === n && name === 'writeFileSync') echt[name](a[0], Buffer.from(a[1]).subarray(0, 40));
        if (schritt === n && name === 'writeSync') echt[name](a[0], Buffer.from(a[1]).subarray(0, 40));
        if (name === 'closeSync') echt[name](...a);
        throw new Error('weg');
      };
    }
    return () => { Object.assign(fs, echt); return schritt; };
  };
  for (const kopie of [mitFassung('alt', '0.37.2'), 'eigene']) {
    let vorher = kopie;
    if (kopie === 'eigene') { // a copy this version stored itself
      const w = rechner(t, mitFassung('alt', '0.37.2'));
      await w.host.starten();
      await w.laeuft();
      await w.host.stoppen();
      vorher = { ordner: w.dir };
    }
    for (let n = 1, getan = n; getan >= n; n++) {
      assert.ok(n < 30);
      const w = rechner(t, mitFassung('neu', '0.37.3'), { kopie: vorher });
      const ende = bis(n);
      try { await w.host.starten(); } finally { getan = ende(); }
      await w.host.stoppen();
      const danach = rechner(t, null, { kopie: { ordner: w.dir } });
      await danach.host.starten();
      const [lief] = await danach.laeuft();
      danach.host.shutdown();
      assert.ok(['alt', 'neu'].includes(lief), `interrupted at step ${n}: ${lief}`);
      if (getan < n) assert.equal(lief, 'neu');
    }
  }
});

test('release: the app carries at least one of our public keys, all Ed25519', () => {
  assert.ok(SIGNATUR_SCHLUESSEL.length > 0, 'SIGNATUR_SCHLUESSEL is empty: no connector would start');
  for (const k of SIGNATUR_SCHLUESSEL) {
    assert.equal(createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }).asymmetricKeyType, 'ed25519');
  }
});
