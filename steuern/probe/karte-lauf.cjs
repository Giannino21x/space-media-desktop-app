// «KI auf dem Gerät» with the real graphics card: a PC that an older version (up to 1.0.25) put on the slow build looks at the
// card once more after the update and stays on it (lokal.js, `nochmalsPruefen`). No window, no download, no installation.
//   node steuern/probe/karte-lauf.cjs [<data folder of the app>]     (default: %APPDATA%\space-media)
//   node steuern/probe/karte-lauf.cjs --holen <folder>               for a PC without the model: loads it and llama.cpp there
// `--holen` is the one way that loads anything (about 1.4 GB, goes on where it broke off): the app's own code with its sources
// and checksums, only into that folder, never into the app's own. Nothing is installed or started. Then run it with that folder.
// The app's folder is only read: the run has a data folder of its own with the old note in it and links to the model and to
// llama.cpp. So there is nothing to put back, also not after a crash, and the app may be open meanwhile.
// It needs about 2 GB of the card for less than a minute. Exit 0 = on the card, 1 = not, 2 = something is missing here.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { abwarten, starten } = require('./starten.cjs');
const R = require('../../lokal-regeln');
const { createLokalHost } = require('../../lokal');

/** Memory of the graphics card that this one process holds, in bytes; Windows counts it for every maker. null = not to be read */
function kartenSpeicher(pid) {
  const r = abwarten('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop | Where-Object Name -like 'pid_${Number(pid)}_*' | Measure-Object DedicatedUsage -Sum).Sum`], { encoding: 'utf8', timeout: 30_000 });
  const n = Number((r.stdout || '').trim()); // no line of this process: nothing of it is on a card
  return r.status === 0 && Number.isFinite(n) ? n : null;
}

/** What is missing in the app's folder → string[] */
function fehlt(ordner, { modelle = R.MODELLE, llama = R.LLAMA } = {}) {
  const lokal = path.join(ordner, 'lokal');
  const groesse = (p) => { try { return fs.statSync(p).size; } catch { return -1; } };
  return [
    ...modelle[R.STANDARD_MODELL].dateien.filter((d) => groesse(path.join(lokal, 'modelle', d.datei)) !== d.bytes).map((d) => `Modell ${d.datei}`),
    ...(groesse(path.join(lokal, 'bin', `${llama.tag}-${R.STANDARD_VARIANTE}`, R.SERVER_EXE)) < 0 ? [`llama.cpp ${llama.tag} (${R.STANDARD_VARIANTE})`] : []),
  ];
}

/** → { gut: [satz, boolean][], zeilen: string[] } */
async function pruefen({ ordner, bild, modelle = R.MODELLE, llama = R.LLAMA, speicher = kartenSpeicher, server = starten }) {
  const eigen = fs.mkdtempSync(path.join(os.tmpdir(), 'space-karte-'));
  const lokal = path.join(eigen, 'lokal');
  const echt = path.join(ordner, 'lokal');
  const links = [];
  const verweisen = (was) => { const l = path.join(lokal, was); fs.symlinkSync(path.join(echt, was), l, 'junction'); links.push(l); };
  let host = null; let kind = null; let ladungen = 0; let ende = Promise.resolve();
  const zeilen = []; const gut = [];
  try {
    fs.mkdirSync(path.join(lokal, 'bin'), { recursive: true });
    verweisen('modelle');
    for (const v of Object.keys(llama.varianten)) if (fs.existsSync(path.join(echt, 'bin', `${llama.tag}-${v}`))) verweisen(path.join('bin', `${llama.tag}-${v}`));
    fs.writeFileSync(path.join(lokal, 'lokal.json'), JSON.stringify({ beschleunigung: 'cpu' })); // as 1.0.25 left it
    const gestartet = [];
    host = createLokalHost({
      userDataDir: eigen, modelle, llama,
      herunterladen: async () => { ladungen++; throw new Error('die Probe lädt nichts'); },
      spawnServer: (exe, args, o) => { gestartet.push(path.basename(path.dirname(exe))); kind = server(exe, args, o); ende = new Promise((ja) => { kind.once('exit', ja); kind.once('error', ja); }); return kind; },
      log: (z) => { if (/vulkan|offload|device|gpu|gescheitert|beendet/i.test(z)) zeilen.push(z.slice(0, 200)); },
    });
    const fragen = () => host.frage({ bild, text: 'Was zeigt dieses Bild? Antworte in einem kurzen Satz.' });
    const erste = await fragen();
    const zweite = await fragen();
    const bytes = speicher(kind.pid);
    const soll = modelle[R.STANDARD_MODELL].dateien[0].bytes * 0.8;
    const merker = JSON.parse(fs.readFileSync(path.join(lokal, 'lokal.json'), 'utf8'));
    gut.push([`gestartet: ${gestartet.join(', dann ')}`, gestartet.length === 1 && gestartet[0] === `${llama.tag}-${R.STANDARD_VARIANTE}`]);
    gut.push([`auf der Karte liegen ${bytes === null ? 'nicht lesbar viele' : Math.round(bytes / 1e6)} MB dieses Prozesses, nötig ${Math.round(soll / 1e6)}`, bytes !== null && bytes >= soll]);
    gut.push([`gemerkt ist jetzt «${merker.beschleunigung}»`, merker.beschleunigung === R.STANDARD_VARIANTE]);
    gut.push([`es antwortet, warm in ${zweite.dauerMs} ms (die erste Antwort mit Laden in ${erste.dauerMs} ms)`, !!zweite.antwort]);
  } catch (err) {
    gut.push([`das Modell läuft: ${err.message}`, false]);
  } finally {
    if (host) host.shutdown();
    await Promise.race([ende, new Promise((ja) => { setTimeout(ja, 5000).unref(); })]);
    // First the links alone, then the folder: never anything behind them
    for (const l of links) fs.unlinkSync(l);
    fs.rmSync(eigen, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  gut.push([`nichts heruntergeladen (${ladungen} Versuche)`, ladungen === 0]);
  return { gut, zeilen };
}

/** Everything in the app's own folder that must be the same afterwards: names, sizes, times. */
function stand(ordner) {
  const wurzel = path.join(ordner, 'lokal');
  return fs.readdirSync(wurzel, { recursive: true }).map(String).filter((n) => !n.endsWith('.log')).sort().map((n) => { const s = fs.statSync(path.join(wurzel, n)); return `${n} ${s.isFile() ? `${s.size} ${s.mtimeMs}` : ''}`; }).join('\n');
}

/** The sha256 of a file on the disk, read piece by piece. */
async function summe(p) {
  const h = crypto.createHash('sha256');
  for await (const b of fs.createReadStream(p)) h.update(b);
  return h.digest('hex');
}

/** Load the model and llama.cpp into this folder, the way the app does it → what is wrong afterwards (string[], empty = all there) */
async function holen({ ordner, modelle = R.MODELLE, llama = R.LLAMA, herunterladen = (url, init) => fetch(url, init), sagen = () => {} }) {
  const modell = modelle[R.STANDARD_MODELL];
  let grund = '';
  const host = createLokalHost({ userDataDir: ordner, modelle, llama, herunterladen, spawnServer: () => { throw new Error('nur laden, nie starten'); } });
  const uhr = setInterval(async () => {
    const m = (await host.modelle()).find((x) => x.art === R.STANDARD_MODELL);
    if (m && m.laedtBytes) sagen(`${Math.round(m.laedtBytes / 1e6)} von ${Math.round(R.modellBytes(modell) / 1e6)} MB`);
  }, 10_000);
  // The app starts the model after loading; here that is refused, so an error counts only when something is missing afterwards
  try { await host.laden(R.STANDARD_MODELL); } catch (err) { grund = err.message; } finally { clearInterval(uhr); host.shutdown(); }
  const weg = fehlt(ordner, { modelle, llama });
  if (weg.length) return [`es fehlt: ${weg.join(', ')} (${grund})`];
  // The app is content with the size when the sum is not to be had, this is not: every model file is read again from the disk
  const falsch = [];
  for (const d of modell.dateien) {
    const baum = R.hfBaum(d.url);
    let soll = null;
    try { const r = await herunterladen(baum.api, { cache: 'no-store' }); soll = r.ok ? R.hfSha256(await r.json(), baum.datei) : null; } catch { /* said below */ }
    if (!soll) falsch.push(`Prüfsumme von ${d.datei} nicht zu bekommen, bitte nochmals starten`);
    else if (await summe(path.join(ordner, 'lokal', 'modelle', d.datei)) !== soll) falsch.push(`${d.datei} hat die falsche Prüfsumme, bitte löschen und nochmals holen`);
  }
  return falsch;
}

/** Is this folder the app's own one, or in it? */
function gehoertDerApp(ordner, app = path.join(process.env.APPDATA || '', 'space-media')) {
  const echt = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const r = path.relative(echt(app), echt(ordner));
  return r === '' || !(r.startsWith('..') || path.isAbsolute(r));
}

async function lauf() {
  if (process.platform !== 'win32') { console.error('Nur unter Windows.'); return 2; }
  if (process.argv[2] === '--holen') {
    if (!process.argv[3]) { console.error('Wohin? node steuern/probe/karte-lauf.cjs --holen <Ordner>'); return 2; }
    const ziel = path.resolve(process.argv[3]);
    if (gehoertDerApp(ziel)) { console.error('Nicht in den Ordner der App. Nimm einen eigenen.'); return 2; }
    const falsch = await holen({ ordner: ziel, sagen: (z) => console.log(`     ${z}`) });
    for (const z of falsch) console.log(`FEHLT ${z}`);
    if (!falsch.length) console.log(`Alles da, Prüfsummen stimmen. Jetzt: node steuern/probe/karte-lauf.cjs "${ziel}"`);
    return falsch.length ? 1 : 0;
  }
  const ordner = path.resolve(process.argv[2] || path.join(process.env.APPDATA, 'space-media'));
  const weg = fehlt(ordner);
  if (weg.length) { console.log(`NICHT GEPRÜFT, in ${ordner} fehlt: ${weg.join(', ')}. Holen: node steuern/probe/karte-lauf.cjs --holen <eigener Ordner>`); return 2; }
  const vorher = stand(ordner);
  const { gut, zeilen } = await pruefen({ ordner, bild: `data:image/png;base64,${fs.readFileSync(path.join(__dirname, '../../assets/icon.png')).toString('base64')}` });
  gut.push(['der Ordner der App ist unverändert', stand(ordner) === vorher]);
  for (const z of zeilen) console.log(`     ${z}`);
  for (const [satz, ok] of gut) console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`);
  const rot = gut.filter(([, ok]) => !ok).length;
  console.log(rot ? `${rot} Fehler: es rechnet nicht sicher auf der Karte.` : 'Es rechnet auf der Karte und bleibt dort.');
  return rot ? 1 : 0;
}

if (require.main === module) lauf().then((n) => process.exit(n), (err) => { console.error(err); process.exit(1); });
module.exports = { fehlt, gehoertDerApp, holen, kartenSpeicher, pruefen, stand };
