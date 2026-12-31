// Every probe that opens a window runs on a Windows desktop of its own that nobody sees (Nebenan.cs), never on the
// person's (rule of 24.12.2026: a test window had taken her focus).
//   node steuern/probe/nebenan.cjs [--sekunden 60] <script.cjs> [arguments]     (Electron)
//   node steuern/probe/nebenan.cjs --node <script.cjs> [arguments]              (Node)
// A probe calls `nurNebenan()` before anything else.
// The one exception is ein-lauf.cjs with --echte-eingabe, on the person's own desktop in the time she agreed to: it calls
// `nurLauf()`. Its devices stay pretended; only the key and mouse hook listens for real.
const { abwarten, ausfuehren } = require('./starten.cjs');
const { SCHALTER: GERAETE, nurScheingeraete } = require('./geraete.cjs');
// PROBE_SKALA=1.25: the same run at another scale of Windows
const SCHALTER = [...GERAETE, ...(process.env.PROBE_SKALA ? [`force-device-scale-factor=${process.env.PROBE_SKALA}`] : [])];
const fs = require('node:fs');
const path = require('node:path');

const bin = path.join(__dirname, '..', 'helfer', 'bin');
const exe = path.join(bin, 'nebenan.exe');

/** The C# compiler of Windows. Without a console window: on Windows 11 that may be a terminal on the person's screen. */
function bauen(ziel, quellen, extra = []) {
  fs.mkdirSync(bin, { recursive: true });
  const aus = path.join(bin, ziel);
  // Only when it is older than its sources: two probes may run at the same time
  const alter = (p) => (fs.existsSync(p) ? fs.statSync(p).mtimeMs : 0);
  if (alter(aus) > Math.max(...quellen.map((q) => alter(path.join(__dirname, q))))) return aus;
  const csc = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  ausfuehren(csc, ['/nologo', '/target:winexe', '/codepage:65001', ...extra, `/out:${aus}`, ...quellen.map((q) => path.join(__dirname, q))]);
  return aus;
}

const LAUF = path.join(__dirname, 'ein-lauf.cjs');
const ECHT = '--echte-eingabe';
const wo = () => { try { return ausfuehren(exe, ['wo'], { encoding: 'utf8' }).trim(); } catch { return ''; /* not built: not there */ } };

/** Is the person away, and do her windows stand as the run needs them? → { ruheMs, zustand, anruf, offen: number[] }, null = Windows did not say */
function lageDerPerson(programme) {
  bauen('nebenan.exe', ['Nebenan.cs']);
  try {
    const [ruheMs, zustand, anruf, ...offen] = ausfuehren(exe, ['lage', ...programme], { encoding: 'utf8' }).trim().split(' ').map(Number);
    return Number.isFinite(ruheMs) && Number.isFinite(zustand) && Number.isFinite(anruf) && offen.length === programme.length ? { ruheMs, zustand, anruf, offen } : null;
  } catch { return null; }
}

/** A second hand lets go of what the first may still hold (Hand.cs). REAL INPUT: only start.cjs, after a run with real input */
function handLos() { try { ausfuehren(path.join(bin, 'hand.exe'), ['los'], { stdio: 'ignore', timeout: 5000 }); } catch { /* not built: there was no hand */ } }

let geprueft = false;
/** For parts that several probes share: ends the process unless the probe itself has asked first (`nurNebenan`, `nurLauf`) */
function nurGeprueft() {
  if (geprueft) return;
  console.error('Nur als Teil einer Probe.');
  process.exit(2);
}

/** For ein-lauf.cjs alone → { trocken }: true on the invisible desktop, false on the person's own with the word for it */
function nurLauf() {
  const i = process.argv.indexOf(ECHT);
  if (i < 0) { nurNebenan(); return { trocken: true }; }
  // in Electron require.main is Electron itself: the script is the first argument that is no switch
  const skript = path.resolve(process.argv.slice(1).find((a) => !a.startsWith('--')) || '');
  if (skript !== LAUF || wo() !== 'Default') { console.error(`Echte Eingabe gibt es nur für ein-lauf.cjs. (${skript} auf «${wo()}»)`); process.exit(2); }
  process.argv.splice(i, 1);
  nurScheingeraete({ hoeren: true });
  geprueft = true;
  return { trocken: false };
}

/** Ends the process unless it really runs on such a desktop and with pretended devices (geraete.cjs): Windows is asked, a variable could be left over. */
function nurNebenan() {
  if (/^space-probe-\d+$/.test(wo())) { nurScheingeraete(); geprueft = true; return; }
  console.error('Nur auf dem eigenen Desktop: node steuern/probe/nebenan.cjs <skript>');
  process.exit(2);
}

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a[0] === ECHT) {
    if (path.resolve(a[1] || '') !== LAUF) { console.error('Echte Eingabe gibt es nur für ein-lauf.cjs.'); process.exit(2); }
    bauen('nebenan.exe', ['Nebenan.cs']);
    const r = abwarten(require('electron'), [...SCHALTER.map((s) => `--${s}`), LAUF, ECHT, ...a.slice(2)], { stdio: 'inherit' });
    process.exit(r.status === null ? 1 : r.status);
  }
  const knoten = a[0] === '--node' && !!a.shift();
  const sekunden = a[0] === '--sekunden' ? Number(a.splice(0, 2)[1]) : 60;
  bauen('nebenan.exe', ['Nebenan.cs']);
  const programm = knoten ? process.execPath : require('electron');
  const aus = path.join(bin, `nebenan-${process.pid}.txt`);
  const r = abwarten(exe, [String(sekunden), aus, programm, ...(knoten ? [] : SCHALTER.map((s) => `--${s}`)), ...a], { stdio: 'ignore' });
  try { process.stdout.write(fs.readFileSync(aus, 'utf8')); fs.unlinkSync(aus); } catch { console.error('Kein Protokoll.'); }
  process.exit(r.status === null ? 1 : r.status);
}

module.exports = { bauen, handLos, lageDerPerson, nurGeprueft, nurLauf, nurNebenan };
