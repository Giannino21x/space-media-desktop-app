// The agent's tools on this computer (14.12.2026): the agent works on the person's PC or Mac without the person
// installing anything. At the first start the app sets up, quietly and once, in laufzeit/ (Windows: under LocalAppData):
//   claude-<version>/claude(.exe)    Claude Agent SDK runtime (npm package of the SDK, about 300 MB unpacked)
//   py-<version>-<hash>/              its own Python (python-build-standalone) with the packages of the cloud machine
//   <pdf-version>/                    pdftotext and pdftoppm (Windows Poppler, Mac Xpdf)
//   git-<version>/bin/bash.exe        Windows only: portable Git, the Bash that Claude Code's Bash tool needs there
// Each part is downloaded over https, checked against its pinned size and checksum (nothing is unpacked otherwise),
// unpacked into its final folder (pip and the start scripts see the path they keep), probed, and only then marked
// ready with the list of its files and sizes (R.FERTIG). At every start the lists are checked: a folder without the
// mark, or with a file missing or changed (a virus scanner's quarantine), is removed and set up again; until then
// the part counts as missing. The connector gets the paths of ready parts in its environment (SME_CLAUDE_LAUFZEIT,
// SME_PYTHON_ORDNER, SME_POPPLER_ORDNER, SME_GIT_BASH_PFAD, laufzeit-regeln.js); a part that is missing has no
// entry, and the turn runs in the cloud. No window, no message: at most a quiet line on the settings card (connector
// status `laufzeit`). A failed part waits before its next attempt (R.warteZeit: 30 minutes, doubling, at most a day),
// kept on disk across starts, and a download that passed its checksum stays until its part is ready, so a blocked
// probe never loads 330 MB again. A stalled or endless download is cut off. The app stays fully usable. The
// person's Python, PATH and settings are never touched. Pure parts in laufzeit-regeln.js (`npm test`).

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn, spawnSync } = require('child_process');
const R = require('./laufzeit-regeln');
const { zipEintraege } = require('./lokal-regeln');

const PIP_TIMEOUT_MS = 20 * 60_000;
// A download that sends nothing for a minute, or takes longer than 45 minutes in all, is cut off
const STILLSTAND_MS = 60_000;
const GESAMT_MS = 45 * 60_000;
const PROBE_TIMEOUT_MS = 60_000;
const ENTPACKEN_TIMEOUT_MS = 10 * 60_000;
// Downloads, unpacked runtime, Python with packages and room to spare
const MIN_FREI_BYTES = 3 * 1024 ** 3;
// A ready part found changed at a start this often (a virus scanner's quarantine): it is not set up again, the turn
// stays in the cloud (until an update brings another version of the part)
const MAX_ABWEICHUNGEN = 3;
// setTimeout runs at once above 2^31-1 ms: the next attempt is never planned further than a day ahead
const TAG_MS = 24 * 60 * 60_000;

const MELDUNG = {
  netz: 'Download gescheitert',
  pruefsumme: 'Prüfsumme stimmt nicht',
  groesse: 'Grösse stimmt nicht',
  platz: 'zu wenig Speicherplatz',
  probe: 'Probe gescheitert',
};

/**
 * Ends a child and everything it started (the self-extractor runs post-install.bat, pip may run a build). Windows:
 * taskkill /T from System32 (the person's PATH may lack it); POSIX: the child's own process group (spawned detached).
 */
function baumBeenden(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  try {
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
      spawnSync(taskkill, ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 5_000 });
    } else {
      process.kill(-proc.pid, 'SIGKILL');
    }
  } catch { /* gone */ }
  try { if (proc.exitCode === null) proc.kill('SIGKILL'); } catch { /* gone */ }
}

/**
 * Runs a program without a window at low priority; after `opts.timeout` its whole process tree is ended.
 * `beiStart(proc)`: the running child (shutdown ends it). Never throws: { code, ausgabe }, code -1 when it did not run.
 */
function prozessAusfuehren(befehl, args, opts, beiStart) {
  return new Promise((res) => {
    let ausgabe = '';
    let proc;
    try {
      proc = spawn(befehl, args, { ...opts, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    } catch (err) {
      res({ code: -1, ausgabe: err.message });
      return;
    }
    beiStart?.(proc);
    try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* best effort */ }
    const sammeln = (d) => { if (ausgabe.length < 20_000) ausgabe += d.toString(); };
    proc.stdout.on('data', sammeln);
    proc.stderr.on('data', sammeln);
    let fertig = false;
    const ende = (code, text) => {
      if (fertig) return;
      fertig = true;
      clearTimeout(uhr);
      beiStart?.(null);
      res({ code, ausgabe: text ?? ausgabe });
    };
    // close waits for the pipes, which a grandchild may hold open: after the tree is ended, exit decides
    const uhr = setTimeout(() => { baumBeenden(proc); setTimeout(() => ende(-1), 2_000).unref?.(); }, opts.timeout || PROBE_TIMEOUT_MS);
    proc.on('error', (err) => ende(-1, err.message));
    proc.on('close', (code) => ende(code == null ? -1 : code));
  });
}

class LaufzeitFehler extends Error {
  constructor(grund, detail) {
    super(detail ? `${MELDUNG[grund] || grund} (${detail})` : MELDUNG[grund] || grund);
    this.grund = grund;
  }
}

/**
 * @param {object} o
 * @param {string} o.userDataDir      app.getPath('userData')
 * @param {string} [o.appName]        app.getName(): Windows keeps the tools in %LOCALAPPDATA%\<name>\laufzeit
 * @param {(url: string, init?: object) => Promise<Response>} o.herunterladen  fetch (main: net.fetch, system proxy)
 * @param {string} o.paketeDatei      laufzeit-pakete.txt (may sit inside app.asar: read here, copied for pip)
 * @param {() => void} [o.onStand]    a part became ready, failed or started (not for every download tick)
 * @param {(zeile: string) => void} [o.log]
 * @param {string} [o.platform], [o.arch], [o.env]   tests
 * @param {object} [o.teile]          tests: parts instead of the real table
 * @param {(befehl: string, args: string[], opts: object) => Promise<{ code: number, ausgabe: string }>} [o.ausfuehren]
 * @param {() => number} [o.freiBytes] tests: free disk space
 * @param {() => number} [o.jetzt]     tests: clock for the waits between attempts
 * @param {number} [o.stillstandMs], [o.gesamtMs]   tests: download limits
 */
function createLaufzeitHost(o) {
  const platform = o.platform || process.platform;
  const arch = o.arch || process.arch;
  const baseEnv = o.env || process.env;
  const wurzel = R.laufzeitWurzel({ platform, env: baseEnv, userDataDir: o.userDataDir, name: o.appName });
  const ladeDir = path.join(wurzel, 'laden');
  const logDatei = path.join(wurzel, 'laufzeit.log');
  const herunterladen = o.herunterladen || ((url, init) => fetch(url, init));
  const paketeText = o.paketeText !== undefined ? o.paketeText : fs.readFileSync(o.paketeDatei, 'utf8');
  const teile = o.teile || R.teileFuer(platform, arch, R.paketeHash(paketeText));

  const versucheDatei = path.join(wurzel, 'versuche.json');
  const jetzt = o.jetzt || Date.now;
  const stillstandMs = o.stillstandMs ?? STILLSTAND_MS;
  const gesamtMs = o.gesamtMs ?? GESAMT_MS;

  /** id → German reason of the last failure (only for the log and the quiet line) */
  const fehler = {};
  /** folders whose mark and files were checked in this session: only these count as ready */
  const geprueft = new Set();
  let pruefungFertig = false;
  let pruefung = null; // the check of this session (pruefenEinmal), shared by the connector's start and the setup
  let laeuft = null;
  let laedt = false; // setting up (not only checking): the quiet line says so
  let nochmalsTimer = null;
  let beendet = false;
  let aktiv = null; // running child process (pip, probe), stopped at shutdown

  const log = (zeile) => {
    try {
      fs.mkdirSync(wurzel, { recursive: true });
      fs.appendFileSync(logDatei, `[${new Date().toISOString()}] ${zeile}\n`);
    } catch { /* logging must never break anything */ }
    if (o.log) o.log(zeile);
  };
  const melden = () => { try { o.onStand?.(); } catch { /* window gone */ } };

  const ordnerVon = (teil) => path.join(wurzel, teil.ordner);
  const bereit = (teil) => geprueft.has(teil.ordner);
  /** Changed too often at a start: not set up again in this version. */
  const aufgegeben = (teil, v) => (v[teil.ordner]?.abweichungen || 0) >= MAX_ABWEICHUNGEN;

  /** Failed attempts per part folder, on disk: { [ordner]: { versuche, naechster, grund } }. */
  function versucheLesen() {
    try { return JSON.parse(fs.readFileSync(versucheDatei, 'utf8')) || {}; } catch { return {}; }
  }
  function versucheSchreiben(v) {
    try {
      fs.mkdirSync(wurzel, { recursive: true });
      fs.writeFileSync(versucheDatei, JSON.stringify(v));
    } catch { /* next start learns it again */ }
  }

  // ── downloads ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** `p`, or a LaufzeitFehler after `ms` (the download is aborted then): a stalled server never blocks the setup. */
  function mitFrist(p, ms, ac, was) {
    let uhr;
    const frist = new Promise((_, nein) => {
      uhr = setTimeout(() => { ac.abort(); nein(new LaufzeitFehler('netz', was)); }, ms);
    });
    return Promise.race([p, frist]).finally(() => clearTimeout(uhr));
  }

  /** One file to disk with size and checksum checked while it streams; a wrong file is deleted. */
  async function laden(quelle, ziel) {
    const { algo, erwartet } = R.pruefsumme(quelle);
    if (!/^https:\/\//.test(quelle.url)) throw new LaufzeitFehler('netz', 'nur https');
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.rmSync(ziel, { force: true });
    const ac = new AbortController();
    const ende = Date.now() + gesamtMs;
    const rest = () => Math.max(1, Math.min(stillstandMs, ende - Date.now()));
    let res;
    try {
      res = await mitFrist(herunterladen(quelle.url, { cache: 'no-store', signal: ac.signal }), rest(), ac, 'keine Antwort');
    } catch (err) {
      throw err instanceof LaufzeitFehler ? err : new LaufzeitFehler('netz', err.message);
    }
    if (!res.ok || !res.body) throw new LaufzeitFehler('netz', `HTTP ${res.status}`);
    const hash = crypto.createHash(algo);
    const datei = await fs.promises.open(ziel, 'w');
    const leser = res.body.getReader();
    let geladen = 0;
    try {
      for (;;) {
        if (Date.now() >= ende) { ac.abort(); throw new LaufzeitFehler('netz', 'dauert zu lange'); }
        const { done, value } = await mitFrist(leser.read(), rest(), ac, Date.now() + stillstandMs > ende ? 'dauert zu lange' : 'Stillstand');
        if (done) break;
        const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
        geladen += b.length;
        if (quelle.bytes && geladen > quelle.bytes) throw new LaufzeitFehler('groesse');
        hash.update(b);
        await datei.write(b);
        if (beendet) throw new LaufzeitFehler('netz', 'App beendet');
      }
    } catch (err) {
      leser.cancel().catch(() => {});
      await datei.close().catch(() => {});
      fs.rmSync(ziel, { force: true });
      throw err instanceof LaufzeitFehler ? err : new LaufzeitFehler('netz', err.message);
    }
    await datei.close();
    if (quelle.bytes && geladen !== quelle.bytes) {
      fs.rmSync(ziel, { force: true });
      throw new LaufzeitFehler('groesse');
    }
    if (hash.digest('hex') !== erwartet) {
      fs.rmSync(ziel, { force: true });
      throw new LaufzeitFehler('pruefsumme');
    }
  }

  /** Does the file on disk have the pinned size and checksum (read back, after it was closed)? */
  async function aufPlatteRichtig(quelle, datei) {
    try {
      if (quelle.bytes && (await fs.promises.stat(datei)).size !== quelle.bytes) return false;
      const { algo, erwartet } = R.pruefsumme(quelle);
      const hash = crypto.createHash(algo);
      for await (const b of fs.createReadStream(datei)) hash.update(b);
      return hash.digest('hex') === erwartet;
    } catch {
      return false;
    }
  }

  /**
   * The checked archive of a part: one kept from an earlier attempt whose probe failed (checked again), or a fresh
   * download, read back from disk once more before anything is unpacked.
   */
  async function archivBereit(teil, archiv) {
    if (fs.existsSync(archiv) && await aufPlatteRichtig(teil.quelle, archiv)) {
      log(`${teil.id}: geprüfter Download von früher`);
      return;
    }
    log(`${teil.id}: laden ${teil.quelle.url}`);
    await laden(teil.quelle, archiv);
    if (!await aufPlatteRichtig(teil.quelle, archiv)) {
      fs.rmSync(archiv, { force: true });
      throw new LaufzeitFehler('pruefsumme', 'auf der Platte');
    }
  }

  // ── unpacking ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** Path of an archive entry inside `dir`, checked twice (segments and the resolved path). */
  function zielPfad(dir, relativ) {
    const segmente = R.sichererPfad(relativ);
    if (!segmente) throw new Error(`Unsicherer Pfad im Archiv: ${relativ}`);
    const p = path.join(dir, ...segmente);
    const rel = path.relative(dir, p);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Unsicherer Pfad im Archiv: ${relativ}`);
    return p;
  }

  /** A .tar.gz that already passed its checksum → the entries the part wants, into `dir`. */
  async function tgzEntpacken(teil, archiv, dir) {
    const strom = new R.TarStrom();
    let offen = null; // { datei, pfad, modus } of the file being written
    let aktuell = null; // the current entry (relative target or null)
    const schliessen = async () => {
      if (!offen) return;
      const o2 = offen;
      offen = null;
      await o2.datei.close();
      if (platform !== 'win32') await fs.promises.chmod(o2.pfad, (o2.modus & 0o777) || 0o644);
    };
    const quelle = fs.createReadStream(archiv).pipe(zlib.createGunzip());
    for await (const stueck of quelle) {
      for (const ev of strom.schieben(stueck)) {
        if (ev.art === 'eintrag') {
          await schliessen();
          const rel = R.archivZiel(teil, ev.name, platform);
          aktuell = rel && !R.entbehrlich(teil, rel) ? rel : null;
          if (!aktuell) continue;
          const ziel = zielPfad(dir, aktuell);
          if (ev.typ === 'ordner') {
            await fs.promises.mkdir(ziel, { recursive: true });
          } else if (ev.typ === 'datei') {
            await fs.promises.mkdir(path.dirname(ziel), { recursive: true });
            offen = { datei: await fs.promises.open(ziel, 'w'), pfad: ziel, modus: ev.modus };
          } else if (ev.typ === 'link') {
            // Windows: no links in our archives that matter (python-build-standalone for Windows has none)
            if (platform === 'win32') continue;
            if (!R.sichererLink(aktuell, ev.link)) throw new Error(`Unsicherer Link im Archiv: ${ev.name}`);
            await fs.promises.mkdir(path.dirname(ziel), { recursive: true });
            await fs.promises.symlink(ev.link, ziel);
          } else if (ev.typ === 'hardlink') {
            const quellRel = R.archivZiel(teil, ev.link, platform);
            if (!quellRel) throw new Error(`Unsicherer Link im Archiv: ${ev.name}`);
            await fs.promises.copyFile(zielPfad(dir, quellRel), ziel);
          }
        } else if (ev.art === 'daten') {
          if (offen) await offen.datei.write(ev.daten);
        } else if (ev.art === 'ende') {
          await schliessen();
          aktuell = null;
        }
      }
    }
    await schliessen();
    strom.schluss();
  }

  /** A zip that already passed its checksum → the entries the part wants (flat), into `dir`. */
  async function zipEntpacken(teil, archiv, dir) {
    const eintraege = zipEintraege(await fs.promises.readFile(archiv), (name) => Boolean(R.archivZiel(teil, name, platform)));
    await fs.promises.mkdir(dir, { recursive: true });
    for (const e of eintraege) {
      const rel = R.archivZiel(teil, e.name, platform);
      if (rel) await fs.promises.writeFile(zielPfad(dir, rel), e.daten);
    }
  }

  // ── probes and pip ─────────────────────────────────────────────────────────────────────────────────────────────

  const ausfuehren = o.ausfuehren || ((befehl, args, opts) => prozessAusfuehren(befehl, args, opts, (p) => { aktiv = p; }));

  async function claudeProbe(dir, teil) {
    const r = await ausfuehren(path.join(dir, teil.datei), ['--version'], { cwd: dir, env: { ...baseEnv }, timeout: PROBE_TIMEOUT_MS });
    if (r.code !== 0 || !/\d+\.\d+\.\d+/.test(r.ausgabe)) throw new LaufzeitFehler('probe', `claude: ${r.ausgabe.trim().slice(0, 200)}`);
    log(`Claude-Laufzeit ${r.ausgabe.trim().split('\n')[0]}`);
  }

  async function pythonEinrichten(dir) {
    const python = platform === 'win32' ? path.join(dir, 'python.exe') : path.join(dir, 'bin', 'python3');
    const env = R.pythonEnv(baseEnv, platform);
    // pip cannot read from app.asar: the pinned list goes next to the download
    const lock = path.join(ladeDir, 'pakete.txt');
    fs.writeFileSync(lock, paketeText);
    const start = Date.now();
    const pip = await ausfuehren(python, R.pipArgs(lock), { cwd: dir, env, timeout: PIP_TIMEOUT_MS });
    if (pip.code !== 0) throw new LaufzeitFehler('probe', `pip: ${pip.ausgabe.trim().split('\n').slice(-3).join(' ').slice(0, 300)}`);
    log(`Python-Pakete in ${Math.round((Date.now() - start) / 1000)} s`);
    const probe = await ausfuehren(python, ['-I', '-c', R.PYTHON_PROBE], { cwd: dir, env, timeout: PROBE_TIMEOUT_MS });
    if (probe.code !== 0 || probe.ausgabe.trim() !== 'ok') throw new LaufzeitFehler('probe', `python: ${probe.ausgabe.trim().slice(-300)}`);
  }

  /** Portable Git: the checked self-extractor unpacks and runs its post-install without a window, then a probe. */
  async function gitEinrichten(teil, archiv, dir) {
    // The only download that runs as a program: read back once more right before it starts
    if (!await aufPlatteRichtig(teil.quelle, archiv)) {
      fs.rmSync(archiv, { force: true });
      throw new LaufzeitFehler('pruefsumme', 'vor dem Start');
    }
    const r = await ausfuehren(archiv, R.sfxArgs(dir), { cwd: ladeDir, env: { ...baseEnv }, timeout: ENTPACKEN_TIMEOUT_MS });
    if (r.code !== 0 || !fs.existsSync(path.join(dir, 'bin', 'bash.exe'))) {
      throw new LaufzeitFehler('probe', `git: Entpacken ${r.code} ${r.ausgabe.trim().slice(0, 200)}`);
    }
    const probe = await ausfuehren(path.join(dir, 'bin', 'bash.exe'), R.GIT_PROBE, { cwd: dir, env: { ...baseEnv }, timeout: PROBE_TIMEOUT_MS });
    if (probe.code !== 0 || !/^bash \d+\.\d+/m.test(probe.ausgabe) || !/^ok$/m.test(probe.ausgabe)) {
      throw new LaufzeitFehler('probe', `bash: ${probe.ausgabe.trim().slice(0, 200)}`);
    }
    log(`Git Bash ${probe.ausgabe.trim().split('\n')[0]}`);
  }

  async function pdfProbe(dir) {
    const exe = path.join(dir, platform === 'win32' ? 'pdftotext.exe' : 'pdftotext');
    const r = await ausfuehren(exe, ['-v'], { cwd: dir, env: { ...baseEnv }, timeout: PROBE_TIMEOUT_MS });
    if (!/pdftotext version/i.test(r.ausgabe)) throw new LaufzeitFehler('probe', `pdftotext: ${r.ausgabe.trim().slice(0, 200)}`);
  }

  // ── one part ───────────────────────────────────────────────────────────────────────────────────────────────────

  /** Every regular file in `dir` with its size, relative with «/» (links and folders are not listed). */
  async function dateiListe(dir) {
    const liste = [];
    const gehen = async (rel) => {
      for (const e of await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await gehen(r);
        else if (e.isFile() && r !== R.FERTIG) liste.push([r, (await fs.promises.lstat(path.join(dir, r))).size]);
      }
    };
    await gehen('');
    return liste;
  }

  /** The first listed file that is missing or has another size, or null. */
  async function abweichung(dir, liste) {
    for (let i = 0; i < liste.length; i += 64) {
      const stueck = liste.slice(i, i + 64);
      const ok = await Promise.all(stueck.map(async ([rel, groesse]) => {
        try { return (await fs.promises.lstat(path.join(dir, ...rel.split('/')))).size === groesse; } catch { return false; }
      }));
      const j = ok.indexOf(false);
      if (j >= 0) return stueck[j][0];
    }
    return null;
  }

  /**
   * At the start of a session: which part folders are complete? Only checks, never loads. A folder without its mark
   * is half done (a setup cut off when the app quit): removed and set up again. One with a missing or changed file
   * was touched (a virus scanner's quarantine): removed and counted as a failed attempt, so it waits like one
   * (R.warteZeit); after MAX_ABWEICHUNGEN it is not set up again and the turn stays in the cloud. Neither is handed out.
   */
  async function pruefen() {
    const v = versucheLesen();
    let geaendert = false;
    for (const teil of teile) {
      const dir = ordnerVon(teil);
      if (!fs.existsSync(dir)) continue;
      let marke = null;
      try { marke = JSON.parse(await fs.promises.readFile(path.join(dir, R.FERTIG), 'utf8')); } catch { /* none */ }
      if (!marke || !Array.isArray(marke.dateien)) {
        log(`${teil.id}: halb eingerichtet, wird neu eingerichtet`);
        await entfernen(dir);
        continue;
      }
      const fehlt = await abweichung(dir, marke.dateien);
      if (!fehlt) { geprueft.add(teil.ordner); continue; }
      const alt = v[teil.ordner] || {};
      const abweichungen = (alt.abweichungen || 0) + 1;
      const versuche = (alt.versuche || 0) + 1;
      const grund = `${fehlt} fehlt oder ist verändert`;
      v[teil.ordner] = { versuche, naechster: jetzt() + R.warteZeit(versuche), grund, abweichungen };
      geaendert = true;
      log(`${teil.id}: ${grund} (Abweichung ${abweichungen} von ${MAX_ABWEICHUNGEN}, ${abweichungen >= MAX_ABWEICHUNGEN
        ? 'wird nicht mehr eingerichtet, die Arbeit läuft in der Cloud'
        : `nächster Versuch in ${Math.round(R.warteZeit(versuche) / 60_000)} min`})`);
      await entfernen(dir);
    }
    if (geaendert) versucheSchreiben(v);
    // what an older setup left half done
    let namen = [];
    try { namen = await fs.promises.readdir(wurzel); } catch { /* nothing yet */ }
    for (const n of namen) if (n.endsWith('.teil')) await entfernen(path.join(wurzel, n));
    pruefungFertig = true;
  }

  /**
   * The check of this session, once (about half a second, reads the file lists): the connector awaits it before it
   * starts, so a connector next to Claude Code or Codex gets the ready tools too; the setup awaits the same promise.
   */
  function pruefenEinmal() {
    if (!teile.length) return Promise.resolve({});
    if (!pruefung) {
      const t0 = Date.now();
      pruefung = pruefen()
        .catch((err) => log(`prüfen: ${err.code || err.message}`))
        .then(() => {
          if (fs.existsSync(wurzel)) log(`geprüft in ${Date.now() - t0} ms: ${[...geprueft].join(', ') || 'nichts bereit'}`);
        });
    }
    return pruefung.then(() => pfade());
  }

  async function entfernen(dir) {
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch((err) => log(`entfernen ${path.basename(dir)}: ${err.code || err.message}`));
  }

  /**
   * Download (or the checked one from before), unpack into the final folder, probe or pip there, then the mark.
   * A failure removes the folder but keeps a checked download for the next attempt.
   */
  async function teilEinrichten(teil) {
    const ziel = ordnerVon(teil);
    const archiv = path.join(ladeDir, `${teil.ordner}.${{ zip: 'zip', sfx: 'exe' }[teil.art] || 'tgz'}`);
    const start = Date.now();
    await archivBereit(teil, archiv);
    await entfernen(ziel);
    await fs.promises.mkdir(ziel, { recursive: true });
    try {
      if (teil.art === 'sfx') await gitEinrichten(teil, archiv, ziel);
      else if (teil.art === 'zip') await zipEntpacken(teil, archiv, ziel);
      else await tgzEntpacken(teil, archiv, ziel);
      if (teil.id === 'claude') await claudeProbe(ziel, teil);
      else if (teil.id === 'python') await pythonEinrichten(ziel);
      else if (teil.id === 'pdf') await pdfProbe(ziel);
      const dateien = await dateiListe(ziel);
      await fs.promises.writeFile(path.join(ziel, R.FERTIG), JSON.stringify({ ordner: teil.ordner, dateien }));
    } catch (err) {
      await entfernen(ziel);
      throw err;
    }
    fs.rmSync(archiv, { force: true });
    geprueft.add(teil.ordner);
    log(`${teil.id}: bereit in ${Math.round((Date.now() - start) / 1000)} s`);
    aufraeumen(teil);
  }

  /** Older versions of the same part (best effort: a running connector may still hold one until it restarts). */
  function aufraeumen(teil) {
    const praefix = `${teil.ordner.split('-')[0]}-`;
    let namen = [];
    try { namen = fs.readdirSync(wurzel); } catch { return; }
    for (const n of namen) {
      if (n === teil.ordner || !n.startsWith(praefix)) continue;
      if (teil.id === 'pdf' && !/^(poppler|xpdf)-/.test(n)) continue;
      try { fs.rmSync(path.join(wurzel, n), { recursive: true, force: true }); } catch { /* next start */ }
    }
  }

  // ── public ─────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Paths of ready parts: { claude, python, pdf, git } (missing = not there or not checked yet). */
  function pfade() {
    const p = {};
    for (const teil of teile) if (bereit(teil)) p[teil.id] = R.teilPfad(teil, wurzel, platform);
    return p;
  }

  function freiBytes() {
    if (o.freiBytes) return o.freiBytes();
    try {
      fs.mkdirSync(wurzel, { recursive: true });
      const s = fs.statfsSync(wurzel);
      return s.bavail * s.bsize;
    } catch {
      return Infinity;
    }
  }

  /** The next attempt: when the first waiting part is due (at least a minute from now). */
  function spaeterNochmals(v) {
    clearTimeout(nochmalsTimer);
    nochmalsTimer = null;
    if (beendet) return;
    // a part without an entry (too little disk space) is tried again in half an hour
    const faellig = teile.filter((t) => !bereit(t) && !aufgegeben(t, v)).map((t) => v[t.ordner]?.naechster ?? jetzt() + R.warteZeit(1));
    if (!faellig.length) return;
    const warten = Math.min(TAG_MS, Math.max(60_000, Math.min(...faellig) - jetzt()));
    nochmalsTimer = setTimeout(() => { nochmalsTimer = null; void einrichten(); }, warten);
    nochmalsTimer.unref?.();
  }

  /**
   * Checks the ready parts once per session, then sets up what is missing and due, one part after the other. Never
   * throws; a failure waits on disk (R.warteZeit) before the next attempt, across starts.
   */
  function einrichten() {
    if (laeuft || beendet) return laeuft;
    // Nothing offered for this computer (e.g. Windows on ARM): no folder, no log, no file of attempts
    if (!teile.length) return Promise.resolve({});
    let v = versucheLesen();
    const faellig = () => teile.filter((t) => !bereit(t) && !aufgegeben(t, v) && !(v[t.ordner]?.naechster > jetzt()));
    if (pruefungFertig) {
      for (const t of teile) if (!bereit(t) && v[t.ordner]) fehler[t.id] = v[t.ordner].grund || MELDUNG.probe;
      if (!faellig().length) { spaeterNochmals(v); return Promise.resolve(pfade()); }
    }
    clearTimeout(nochmalsTimer);
    nochmalsTimer = null;
    laeuft = (async () => {
      if (!pruefungFertig) {
        await pruefenEinmal();
        v = versucheLesen(); // the check counts a changed part as a failed attempt
      }
      // entries of versions that are no longer wanted
      for (const k of Object.keys(v)) if (!teile.some((t) => t.ordner === k)) delete v[k];
      for (const t of teile) if (!bereit(t) && v[t.ordner]) fehler[t.id] = v[t.ordner].grund || MELDUNG.probe;
      const liste = faellig();
      if (!liste.length) return pfade();
      if (freiBytes() < MIN_FREI_BYTES) {
        for (const t of liste) fehler[t.id] = MELDUNG.platz;
        log('zu wenig Speicherplatz, nichts geladen');
        return pfade();
      }
      laedt = true;
      melden();
      for (const teil of liste) {
        if (beendet) break;
        try {
          await teilEinrichten(teil);
          delete fehler[teil.id];
          // the deviations stay counted: a scanner that takes a file after every setup stops at MAX_ABWEICHUNGEN
          const abweichungen = v[teil.ordner]?.abweichungen;
          if (abweichungen) v[teil.ordner] = { abweichungen };
          else delete v[teil.ordner];
        } catch (err) {
          const versuche = (v[teil.ordner]?.versuche || 0) + 1;
          v[teil.ordner] = { ...v[teil.ordner], versuche, naechster: jetzt() + R.warteZeit(versuche), grund: err.message };
          fehler[teil.id] = err.message;
          log(`${teil.id}: ${err.message} (Versuch ${versuche}, nächster in ${Math.round(R.warteZeit(versuche) / 60_000)} min)`);
        }
        versucheSchreiben(v);
        melden();
      }
      // downloads stay only for parts that still wait (their probe failed); everything else goes
      try {
        const behalten = new Set(teile.filter((t) => !bereit(t)).map((t) => t.ordner));
        for (const n of fs.readdirSync(ladeDir)) if (!behalten.has(n.replace(/\.(tgz|zip|exe)$/, ''))) fs.rmSync(path.join(ladeDir, n), { recursive: true, force: true });
        if (!fs.readdirSync(ladeDir).length) fs.rmdirSync(ladeDir);
      } catch { /* nothing to clear */ }
      return pfade();
    })().finally(() => {
      laeuft = null;
      laedt = false;
      versucheSchreiben(v);
      spaeterNochmals(v);
      melden();
    });
    return laeuft;
  }

  /**
   * For the settings card: which parts are ready, whether something is checked or set up (the connector waits
   * then), and at most one quiet line (only while setting up, not for the short check at the start).
   */
  function stand() {
    const p = pfade();
    const teileStand = Object.fromEntries(teile.map((t) => [t.id, Boolean(p[t.id])]));
    return { teile: teileStand, laeuft: Boolean(laeuft), zeile: R.standZeile({ teile: teileStand, laeuft: laedt, fehler }) };
  }

  return {
    /** Is anything offered for this computer (Windows x64, Mac)? */
    verfuegbar: () => teile.length > 0,
    einrichten,
    /** Only the check of this session (no download), once; resolves to the paths of the ready parts. */
    pruefen: pruefenEinmal,
    pfade,
    stand,
    /** Environment for the connector: only ready parts. */
    umgebung: () => R.laufzeitUmgebung(pfade()),
    shutdown() {
      beendet = true;
      clearTimeout(nochmalsTimer);
      if (aktiv) baumBeenden(aktiv);
    },
  };
}

module.exports = { createLaufzeitHost, LaufzeitFehler, prozessAusfuehren, MAX_ABWEICHUNGEN };
