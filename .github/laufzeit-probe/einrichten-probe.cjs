// Workflow laufzeit-probe: the real quiet setup (laufzeit.js, real downloads, no doubles) into an empty folder, then
// the office probe with the shipped Python and PDF tools. Writes the connector environment to <ausgabe>/pfade.json.
//
// node einrichten-probe.cjs <repo> <empty folder>
// Exit 0 only when every part of this computer is ready and the office probe passed.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const [repo, ordner] = process.argv.slice(2);
const { createLaufzeitHost } = require(path.join(repo, 'laufzeit.js'));
const R = require(path.join(repo, 'laufzeit-regeln.js'));

const t0 = Date.now();
const zeit = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const userData = path.join(ordner, 'userData');
fs.mkdirSync(userData, { recursive: true });

console.log(`PATH: ${process.env.PATH || process.env.Path}`);
for (const k of Object.keys(process.env)) if (/^(PYTHON|PIP_)/i.test(k)) console.log(`geerbt: ${k}=${process.env[k]}`);

const neuerHost = () => {
  const h = createLaufzeitHost({
    userDataDir: userData,
    appName: 'laufzeit-probe',
    paketeDatei: path.join(repo, 'laufzeit-pakete.txt'),
    log: (z) => console.log(`${zeit()} ${z}`),
    onStand: () => console.log(`${zeit()} stand ${JSON.stringify(h.stand())}`),
  });
  return h;
};
const host = neuerHost();

function lauf(exe, args, env) {
  const r = spawnSync(exe, args, { env, encoding: 'utf8', timeout: 120_000 });
  return { code: r.status, ausgabe: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

host.einrichten().then(async (pfade) => {
  host.shutdown();
  const umgebung = host.umgebung();
  console.log(`${zeit()} pfade ${JSON.stringify(pfade)}`);
  const erwartet = R.teileFuer(process.platform, process.arch, 'x').map((t) => t.id);
  const fehlen = erwartet.filter((id) => !pfade[id]);
  fs.writeFileSync(path.join(ordner, 'pfade.json'), JSON.stringify(umgebung, null, 2));
  if (fehlen.length) {
    console.log(`FEHLT: ${fehlen.join(', ')}`);
    try { console.log(fs.readFileSync(path.join(R.laufzeitWurzel({ platform: process.platform, env: process.env, userDataDir: userData, name: 'laufzeit-probe' }), 'laufzeit.log'), 'utf8')); } catch { /* no log */ }
    process.exit(1);
  }
  const win = process.platform === 'win32';
  const python = win ? path.join(pfade.python, 'python.exe') : path.join(pfade.python, 'python3');
  const env = { ...R.pythonEnv(process.env) };
  console.log(`claude: ${lauf(pfade.claude, ['--version'], process.env).ausgabe}`);
  console.log(`pdftotext: ${lauf(path.join(pfade.pdf, win ? 'pdftotext.exe' : 'pdftotext'), ['-v'], process.env).ausgabe.split('\n')[0]}`);
  const arbeit = path.join(ordner, 'arbeit');
  fs.mkdirSync(arbeit, { recursive: true });
  const buero = lauf(python, ['-I', path.join(__dirname, 'buero.py'), arbeit, pfade.pdf], env);
  console.log(`buero: ${buero.ausgabe}`);
  if (buero.code !== 0 || !/^buero ok/m.test(buero.ausgabe)) process.exit(1);
  // what lies in the root after the setup (no .teil folder, no download left)
  const wurzel = path.dirname(path.dirname(pfade.claude));
  for (const n of fs.readdirSync(wurzel)) console.log(`ordner ${n}`);
  // a second start, as after a restart of the app: every file of every part is checked, nothing is loaded
  const zweiter = neuerHost();
  const t1 = Date.now();
  const wieder = await zweiter.einrichten();
  zweiter.shutdown();
  console.log(`zweiter Start: geprüft in ${Date.now() - t1} ms, bereit ${Object.keys(wieder).join(', ')}`);
  if (Object.keys(wieder).length !== erwartet.length) process.exit(1);
  console.log('EINRICHTUNG BESTANDEN');
}).catch((err) => { console.log(`Fehler: ${err.stack || err}`); process.exit(1); });
