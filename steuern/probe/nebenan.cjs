// Every probe that opens a window runs on a Windows desktop of its own that nobody sees (Nebenan.cs), never on the
// person's (rule of 24.12.2026: a test window had taken her focus).
//   node steuern/probe/nebenan.cjs [--sekunden 60] <script.cjs> [arguments]     (Electron)
//   node steuern/probe/nebenan.cjs --node <script.cjs> [arguments]              (Node)
// A probe calls `nurNebenan()` before anything else.
const { abwarten, ausfuehren } = require('./starten.cjs');
const { SCHALTER, nurScheingeraete } = require('./geraete.cjs');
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

/** Ends the process unless it really runs on such a desktop and with pretended devices (geraete.cjs): Windows is asked, a variable could be left over. */
function nurNebenan() {
  let name = '';
  try { name = ausfuehren(exe, ['wo'], { encoding: 'utf8' }).trim(); } catch { /* not built: not there */ }
  if (/^space-probe-\d+$/.test(name)) { nurScheingeraete(); return; }
  console.error('Nur auf dem eigenen Desktop: node steuern/probe/nebenan.cjs <skript>');
  process.exit(2);
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const knoten = a[0] === '--node' && !!a.shift();
  const sekunden = a[0] === '--sekunden' ? Number(a.splice(0, 2)[1]) : 60;
  bauen('nebenan.exe', ['Nebenan.cs']);
  const programm = knoten ? process.execPath : require('electron');
  const aus = path.join(bin, `nebenan-${process.pid}.txt`);
  const r = abwarten(exe, [String(sekunden), aus, programm, ...(knoten ? [] : SCHALTER.map((s) => `--${s}`)), ...a], { stdio: 'ignore' });
  try { process.stdout.write(fs.readFileSync(aus, 'utf8')); fs.unlinkSync(aus); } catch { console.error('Kein Protokoll.'); }
  process.exit(r.status === null ? 1 : r.status);
}

module.exports = { bauen, nurNebenan };
