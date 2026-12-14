// The agent's tools on this computer (14.12.2026): the agent works on the person's PC or Mac without the person
// installing anything. At the first start the app sets up, quietly and once, in laufzeit/ (Windows: under LocalAppData):
//   claude-<version>/claude(.exe)    Claude Agent SDK runtime (npm package of the SDK, about 300 MB unpacked)
//   py-<version>-<hash>/              its own Python (python-build-standalone) with the packages of the cloud machine
//   <pdf-version>/                    pdftotext and pdftoppm (Windows Poppler, Mac Xpdf)
//   git-<version>/bin/bash.exe        Windows only: portable Git, the Bash that Claude Code's Bash tool needs there
// Each part is downloaded over https, checked against its pinned size and checksum (nothing is unpacked otherwise),
// unpacked into «<folder>.teil», probed, and only then renamed to its final folder: a folder that exists is complete.
// The connector gets the paths of ready parts in its environment (SME_CLAUDE_LAUFZEIT, SME_PYTHON_ORDNER,
// SME_POPPLER_ORDNER, SME_GIT_BASH_PFAD, laufzeit-regeln.js); a part that is missing has no entry, and the turn runs in the cloud.
// No window, no message: at most a quiet line on the settings card (connector status `laufzeit`). A failed part is
// tried again 30 minutes later and at the next start; the app stays fully usable. The person's Python, PATH and
// settings are never touched. Pure parts in laufzeit-regeln.js (`npm test`).

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const R = require('./laufzeit-regeln');
const { zipEintraege } = require('./lokal-regeln');

const NOCHMALS_MS = 30 * 60_000;
const MAX_VERSUCHE = 3;
const PIP_TIMEOUT_MS = 20 * 60_000;
const PROBE_TIMEOUT_MS = 60_000;
const ENTPACKEN_TIMEOUT_MS = 10 * 60_000;
// Downloads, unpacked runtime, Python with packages and room to spare
const MIN_FREI_BYTES = 3 * 1024 ** 3;

const MELDUNG = {
  netz: 'Download gescheitert',
  pruefsumme: 'Prüfsumme stimmt nicht',
  groesse: 'Grösse stimmt nicht',
  platz: 'zu wenig Speicherplatz',
  probe: 'Probe gescheitert',
};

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

  /** id → German reason of the last failure (only for the log and the quiet line) */
  const fehler = {};
  let laeuft = null;
  let versuche = 0;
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
  const bereit = (teil) => {
    try { return fs.statSync(ordnerVon(teil)).isDirectory(); } catch { return false; }
  };

  // ── downloads ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** One file to disk with size and checksum checked while it streams; a wrong file is deleted. */
  async function laden(quelle, ziel) {
    const { algo, erwartet } = R.pruefsumme(quelle);
    if (!/^https:\/\//.test(quelle.url)) throw new LaufzeitFehler('netz', 'nur https');
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.rmSync(ziel, { force: true });
    let res;
    try {
      res = await herunterladen(quelle.url, { cache: 'no-store' });
    } catch (err) {
      throw new LaufzeitFehler('netz', err.message);
    }
    if (!res.ok || !res.body) throw new LaufzeitFehler('netz', `HTTP ${res.status}`);
    const hash = crypto.createHash(algo);
    const datei = await fs.promises.open(ziel, 'w');
    let geladen = 0;
    try {
      for await (const chunk of res.body) {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        geladen += b.length;
        if (quelle.bytes && geladen > quelle.bytes) throw new LaufzeitFehler('groesse');
        hash.update(b);
        await datei.write(b);
        if (beendet) throw new LaufzeitFehler('netz', 'App beendet');
      }
    } catch (err) {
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

  const ausfuehren = o.ausfuehren || ((befehl, args, opts) => new Promise((res) => {
    let ausgabe = '';
    const proc = spawn(befehl, args, { ...opts, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    aktiv = proc;
    try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* best effort */ }
    const sammeln = (d) => { if (ausgabe.length < 20_000) ausgabe += d.toString(); };
    proc.stdout.on('data', sammeln);
    proc.stderr.on('data', sammeln);
    const uhr = setTimeout(() => { try { proc.kill(); } catch { /* gone */ } }, opts.timeout || PROBE_TIMEOUT_MS);
    proc.on('error', (err) => { clearTimeout(uhr); aktiv = null; res({ code: -1, ausgabe: err.message }); });
    proc.on('close', (code) => { clearTimeout(uhr); aktiv = null; res({ code: code == null ? -1 : code, ausgabe }); });
  }));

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
  async function gitEinrichten(archiv, dir) {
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

  async function teilEinrichten(teil) {
    const ziel = ordnerVon(teil);
    const teilDir = `${ziel}.teil`;
    const archiv = path.join(ladeDir, `${teil.ordner}.${{ zip: 'zip', sfx: 'exe' }[teil.art] || 'tgz'}`);
    const start = Date.now();
    log(`${teil.id}: laden ${teil.quelle.url}`);
    await laden(teil.quelle, archiv);
    await fs.promises.rm(teilDir, { recursive: true, force: true });
    await fs.promises.mkdir(teilDir, { recursive: true });
    try {
      if (teil.art === 'sfx') await gitEinrichten(archiv, teilDir);
      else if (teil.art === 'zip') await zipEntpacken(teil, archiv, teilDir);
      else await tgzEntpacken(teil, archiv, teilDir);
      fs.rmSync(archiv, { force: true });
      if (teil.id === 'claude') await claudeProbe(teilDir, teil);
      else if (teil.id === 'python') await pythonEinrichten(teilDir);
      else if (teil.id === 'pdf') await pdfProbe(teilDir);
      await umbenennen(teilDir, ziel);
    } catch (err) {
      fs.rmSync(archiv, { force: true });
      await fs.promises.rm(teilDir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
    log(`${teil.id}: bereit in ${Math.round((Date.now() - start) / 1000)} s`);
    aufraeumen(teil);
  }

  /** Windows: a virus scanner may hold a fresh file for a moment. */
  async function umbenennen(von, nach) {
    for (let i = 0; ; i++) {
      try {
        await fs.promises.rename(von, nach);
        return;
      } catch (err) {
        if (i >= 9 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
        await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
  }

  /** Older versions of the same part (best effort: a running connector may still hold one until it restarts). */
  function aufraeumen(teil) {
    const praefix = `${teil.ordner.split('-')[0]}-`;
    let namen = [];
    try { namen = fs.readdirSync(wurzel); } catch { return; }
    for (const n of namen) {
      if (n === teil.ordner || !n.startsWith(praefix) || n.endsWith('.teil')) continue;
      if (teil.id === 'pdf' && !/^(poppler|xpdf)-/.test(n)) continue;
      try { fs.rmSync(path.join(wurzel, n), { recursive: true, force: true }); } catch { /* next start */ }
    }
  }

  // ── public ─────────────────────────────────────────────────────────────────────────────────────────────────────

  /** Paths of ready parts: { claude, python, pdf } (missing = not there). */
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

  /** Sets up what is missing, one part after the other. Never throws; a failure is retried later. */
  function einrichten() {
    if (laeuft || beendet) return laeuft;
    const fehlen = teile.filter((t) => !bereit(t));
    if (!fehlen.length) return Promise.resolve(pfade());
    clearTimeout(nochmalsTimer);
    nochmalsTimer = null;
    versuche++;
    laeuft = (async () => {
      if (freiBytes() < MIN_FREI_BYTES) {
        for (const t of fehlen) fehler[t.id] = MELDUNG.platz;
        log('zu wenig Speicherplatz, nichts geladen');
        return pfade();
      }
      for (const teil of fehlen) {
        if (beendet) break;
        try {
          await teilEinrichten(teil);
          delete fehler[teil.id];
        } catch (err) {
          fehler[teil.id] = err.message;
          log(`${teil.id}: ${err.message}`);
        }
        melden();
      }
      await fs.promises.rm(ladeDir, { recursive: true, force: true }).catch(() => {});
      return pfade();
    })().finally(() => {
      laeuft = null;
      if (!beendet && versuche < MAX_VERSUCHE && teile.some((t) => !bereit(t))) {
        nochmalsTimer = setTimeout(() => { nochmalsTimer = null; void einrichten(); }, o.nochmalsMs ?? NOCHMALS_MS);
        nochmalsTimer.unref?.();
      }
      melden();
    });
    // after the assignment, so the card already reads «is being set up»
    melden();
    return laeuft;
  }

  /** For the settings card: which parts are ready, whether something is being set up, and at most one quiet line. */
  function stand() {
    const p = pfade();
    const teileStand = Object.fromEntries(teile.map((t) => [t.id, Boolean(p[t.id])]));
    return { teile: teileStand, laeuft: Boolean(laeuft), zeile: R.standZeile({ teile: teileStand, laeuft: Boolean(laeuft), fehler }) };
  }

  return {
    /** Is anything offered for this computer (Windows x64, Mac)? */
    verfuegbar: () => teile.length > 0,
    einrichten,
    pfade,
    stand,
    /** Environment for the connector: only ready parts. */
    umgebung: () => R.laufzeitUmgebung(pfade()),
    shutdown() {
      beendet = true;
      clearTimeout(nochmalsTimer);
      if (aktiv) { try { aktiv.kill(); } catch { /* gone */ } }
    },
  };
}

module.exports = { createLaufzeitHost, LaufzeitFehler };
