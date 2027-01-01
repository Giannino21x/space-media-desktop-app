// Only a connector we signed starts, checked at the finished package: its own connector.js out of app.asar, in its own runtime,
// with the bundle and the signature the app serves today. The app's address is played, no computer is paired, no Claude runs.
// Use: node .github/signatur-probe/signatur.cjs <program of the installed app> <its app.asar or a source folder>
// A bundle that runs writes its name into a file first; that line is added behind the real one, so it breaks the signature too.
const fs = require('fs'), os = require('os'), path = require('path');
const [, , programm, quelle] = process.argv;
if (!process.versions.electron) {
  const r = require('child_process').spawnSync(programm, [__filename, programm, quelle], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 240_000, windowsHide: true });
  process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? '');
  process.exit(r.status === 0 && /SIGNATUR BESTANDEN/.test(r.stdout ?? '') ? 0 : 1);
}
const { createConnectorHost, fassung } = require(path.join(path.resolve(quelle), 'connector.js'));
const APP = 'https://app.space-media.ch', URL_ = `${APP}/connector/space-connector.mjs`;
const holen = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.text(); };
(async () => {
  console.log(`Electron ${process.versions.electron}, ${process.platform} ${process.arch}`);
  const gut = await holen(URL_), sig = await holen(`${URL_}.sig`);
  const marke = path.join(os.tmpdir(), `signatur-${process.pid}.txt`);
  const falsch = `${gut}\n;(await import('node:fs')).appendFileSync(${JSON.stringify(marke)}, 'VERFAELSCHT')\n`;
  let schlecht = 0;
  const fall = async (name, { kopie, server, unterschrift = sig, erwartet, platte, tausch }) => {
    fs.rmSync(marke, { force: true });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signatur-')), c = path.join(dir, 'connector'), bundle = path.join(c, 'space-connector.mjs');
    fs.mkdirSync(c);
    if (kopie) { fs.writeFileSync(bundle, kopie); fs.writeFileSync(`${bundle}.sig`, sig); }
    const host = createConnectorHost({
      userDataDir: dir, isDev: false, allowedOrigins: [APP], env: process.env, home: dir, execPath: process.execPath, deviceName: 'Probe', onChange() {},
      laufzeit: { verfuegbar: () => true, umgebung: () => { if (tausch) for (const n of fs.readdirSync(c)) if (n.startsWith('space-connector')) fs.writeFileSync(path.join(c, n), tausch); return {}; }, stand: () => null, bereit: async () => true, sichern: async () => true },
      fetch: async () => { throw new Error('zu'); },
      fetchText: async (u) => { if (!server) throw new Error('offline'); if (!u.endsWith('.sig')) return server; if (unterschrift === null) throw new Error('HTTP 404'); return unterschrift; },
    });
    const r = await host.koppeln('SPACE-ABCD-EFGH', APP);
    const log = fs.existsSync(path.join(c, 'connector.log')) ? fs.readFileSync(path.join(c, 'connector.log'), 'utf8') : '';
    // the real bundle answers the made-up code in its own words; without a start the log holds only lines of the shell
    const gestartet = fs.existsSync(marke) ? 'verfälscht' : /Code ungültig|abgelaufen/i.test(`${log} ${r.meldung}`) ? 'gut' : 'nichts';
    // since 1.0.29 the copy is one file, the signature in its first line; up to 1.0.28 it was the bundle next to its signature
    const eine = path.join(c, 'space-connector.signiert'), lesen = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
    const text = lesen(eine)?.replace(/^.*\n/, '') ?? lesen(bundle), liegt = text === null ? 'nichts' : text === gut ? 'gut' : 'verfälscht';
    const ok = gestartet === erwartet && liegt === platte; if (!ok) schlecht++;
    console.log(`${ok ? 'JA  ' : 'NEIN'} ${name}: gestartet ${gestartet}, auf der Platte ${liegt}. Meldung: ${r.meldung ?? ''}`);
    if (!ok) console.log(log.slice(-1500));
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold the folder */ }
  };
  await fall('gutes Bundle', { server: gut, erwartet: 'gut', platte: 'gut' });
  await fall('verfälschtes Bundle, keine Kopie', { server: falsch, erwartet: 'nichts', platte: 'nichts' });
  await fall('verfälschtes Bundle, gute Kopie da', { server: falsch, kopie: gut, erwartet: 'gut', platte: 'gut' });
  // the same start without any signature: a bundle of our own that nobody signed, and the marked one
  await fall('unsigniertes Bundle, keine Kopie', { server: gut, unterschrift: null, erwartet: 'nichts', platte: 'nichts' });
  await fall('unsigniertes verfälschtes Bundle, keine Kopie', { server: falsch, unterschrift: null, erwartet: 'nichts', platte: 'nichts' });
  await fall('unsigniertes verfälschtes Bundle, gute Kopie da', { server: falsch, unterschrift: null, kopie: gut, erwartet: 'gut', platte: 'gut' });
  await fall('andere Dateien auf der Platte beim Start', { server: gut, tausch: falsch, erwartet: 'gut', platte: 'verfälscht' });
  // without it no later bundle would replace a copy that says its version (connector.js, istRueckschritt)
  if (fassung) { const v = fassung(gut); if (!v) schlecht++; console.log(`${v ? 'JA  ' : 'NEIN'} Fassung im Bundle lesbar: ${v ? v.join('.') : 'nein'}`); }
  await fall('ohne Netz, Kopie am Rechner verfälscht', { server: null, kopie: falsch, erwartet: 'nichts', platte: 'verfälscht' });
  console.log(schlecht ? `SIGNATUR NICHT BESTANDEN (${schlecht})` : 'SIGNATUR BESTANDEN');
  process.exit(schlecht ? 1 : 0);
})().catch((e) => { console.log(`NEIN ${e.message}`); process.exit(1); });
