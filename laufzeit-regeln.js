// Pure parts of the agent's tools on this computer (laufzeit.js, 14.12.2026): which files, from where, with which
// checksum, how a tar archive is read and which environment the connector gets. Tested in laufzeit-regeln.test.js.
//
// Everything is pinned: a download whose size or checksum differs is deleted before anything is unpacked. The Python
// packages are the same as the base image of the machine in the cloud (web repo, src/lib/sandbox/grundbild-pakete.json
// plus pillow-heif), installed with pip from laufzeit-pakete.txt in --require-hashes mode, never at the time of a turn.

const crypto = require('crypto');
const path = require('path');

/** Claude Agent SDK runtime: the same version as scripts/agent-sdk-grundbild.mjs in the web repo. */
const CLAUDE = {
  fassung: '0.3.346',
  'win32-x64': {
    url: 'https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk-win32-x64/-/claude-agent-sdk-win32-x64-0.3.346.tgz',
    sri: 'sha512-tYSWg3jXclYsZMFszL03jt7MqnF4wRnu4tdqLoeAfJ7x+zLMZbR8QHkbU2I61vppWgAFRnDCb9O989C+zb8paQ==',
    bytes: 158_210_340,
  },
  'darwin-arm64': {
    url: 'https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk-darwin-arm64/-/claude-agent-sdk-darwin-arm64-0.3.346.tgz',
    sri: 'sha512-dgpZvJPNB1QwztBSXsibH6nCFCc/XqT5+VI+GFxXle87+dU3HsWCSfA4aRPDkZnNxNBP1JQgnYJPfcNAjhmxLA==',
    bytes: 149_868_431,
  },
  'darwin-x64': {
    url: 'https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk-darwin-x64/-/claude-agent-sdk-darwin-x64-0.3.346.tgz',
    sri: 'sha512-0lTc7hpaeb0kZxQJb/TkLx3FBwwwPYZsPsKpGbDgGtZDB2nAt2Eae/+EFnv8E8GD48sCpermub6QVqlB1qisvA==',
    bytes: 148_985_828,
  },
};

/** python-build-standalone (Astral), install_only: its own Python in the app's data, never the person's. */
const PYTHON = {
  fassung: '3.13.18-20261211',
  'win32-x64': {
    url: 'https://github.com/astral-sh/python-build-standalone/releases/download/20261211/cpython-3.13.18%2B20261211-x86_64-pc-windows-msvc-install_only.tar.gz',
    sha256: 'b2beeb6595d743546592a04c476f80b0f840073c04f281993b07499f7c80fa9e',
    bytes: 48_601_828,
  },
  'darwin-arm64': {
    url: 'https://github.com/astral-sh/python-build-standalone/releases/download/20261211/cpython-3.13.18%2B20261211-aarch64-apple-darwin-install_only.tar.gz',
    sha256: '137a78fae17e63f1e099bb4efb721bcdd71325ad56bb2d548611a641e794f26f',
    bytes: 23_069_637,
  },
  'darwin-x64': {
    url: 'https://github.com/astral-sh/python-build-standalone/releases/download/20261211/cpython-3.13.18%2B20261211-x86_64-apple-darwin-install_only.tar.gz',
    sha256: '12948b9d71fc1e7818bb5087dd17a0a04fd8e293eab2d9a6603ad97c557c1430',
    bytes: 22_598_742,
  },
};

/**
 * pdftotext and pdftoppm. Windows: Poppler (the same tools as in the machine), build of poppler-windows. Mac: Xpdf tools
 * (Glyph & Cog), the only standalone build for both chips; its pdftoppm writes PPM, PNG comes from pdftopng.
 */
const PDF = {
  'win32-x64': {
    fassung: 'poppler-26.09.0-0',
    art: 'zip',
    url: 'https://github.com/oschwartz10612/poppler-windows/releases/download/v26.09.0-0/Release-26.09.0-0.zip',
    sha256: '7a6f256a0ddf7536182246a5733331bf4677cbcc34f4663774947ad34556c8d0',
    bytes: 43_709_956,
    ordner: 'poppler-26.09.0/Library/bin/',
  },
  'darwin-arm64': {
    fassung: 'xpdf-4.06',
    art: 'tgz',
    url: 'https://dl.xpdfreader.com/xpdf-tools-mac-4.06.tar.gz',
    sha256: 'c0a2992348c0407356cec39f2f4b2e73705fb77edc852a4e9196e222712451a8',
    bytes: 15_452_690,
    ordner: 'xpdf-tools-mac-4.06/binARM/',
  },
  'darwin-x64': {
    fassung: 'xpdf-4.06',
    art: 'tgz',
    url: 'https://dl.xpdfreader.com/xpdf-tools-mac-4.06.tar.gz',
    sha256: 'c0a2992348c0407356cec39f2f4b2e73705fb77edc852a4e9196e222712451a8',
    bytes: 15_452_690,
    ordner: 'xpdf-tools-mac-4.06/bin64/',
  },
};

/**
 * Git for Windows, portable (Windows only): Claude Code's Bash tool needs a Git Bash there and answers «No suitable
 * shell found» without one; the Mac has its own shell. MinGit has no bash.exe, so the portable build: a 7-Zip
 * self-extractor, run without a window once its size and checksum matched.
 */
const GIT = {
  'win32-x64': {
    fassung: '2.56.1.2',
    art: 'sfx',
    url: 'https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/PortableGit-2.56.1.2-64-bit.7z.exe',
    sha256: '61c3b2828a05e801c8b0f70abfd6df3d8af8c25dfd117d96aadb28f6f326f391',
    bytes: 69_576_064,
  },
};

/** Python modules that must import after pip (the probe of the base image, plus HEIC). */
const PYTHON_PROBE = 'import openpyxl, pandas, docx, pypdf, pdfplumber, reportlab, PIL, pillow_heif, fitz, pypdfium2, pptx, matplotlib; print("ok")';

/** Environment names the connector reads (web repo, agent on the computer). */
const UMGEBUNG = { claude: 'SME_CLAUDE_LAUFZEIT', python: 'SME_PYTHON_ORDNER', pdf: 'SME_POPPLER_ORDNER', git: 'SME_GIT_BASH_PFAD' };

/** «win32-x64» etc., or null where nothing is offered (Windows on ARM, Linux). */
function plattform(platform, arch) {
  const p = `${platform}-${arch}`;
  return CLAUDE[p] ? p : null;
}

/** The parts for this computer, each with its folder name (version in the name: a new version gets a new folder). */
function teileFuer(platform, arch, paketeHash) {
  const p = plattform(platform, arch);
  if (!p) return [];
  const win = platform === 'win32';
  return [
    { id: 'claude', ordner: `claude-${CLAUDE.fassung}`, quelle: CLAUDE[p], art: 'tgz', datei: win ? 'claude.exe' : 'claude' },
    // short: Windows loads a DLL only from a path under 260 characters (lxml failed in a long profile path)
    { id: 'python', ordner: `py-${PYTHON.fassung.split('-')[0]}-${String(paketeHash).slice(0, 10)}`, quelle: PYTHON[p], art: 'tgz' },
    { id: 'pdf', ordner: PDF[p].fassung, quelle: PDF[p], art: PDF[p].art },
    ...(GIT[p] ? [{ id: 'git', ordner: `git-${GIT[p].fassung}`, quelle: GIT[p], art: GIT[p].art }] : []),
  ];
}

/**
 * Where the tools live. Windows: %LOCALAPPDATA%\<app name>\laufzeit — 800 MB never roam with a profile, and the path
 * stays short; elsewhere (or without LOCALAPPDATA) <userData>/laufzeit. The name is the app's (a test build keeps its own).
 */
function laufzeitWurzel({ platform, env, userDataDir, name }) {
  const lokal = env && env.LOCALAPPDATA;
  const app = name || path.basename(userDataDir);
  if (platform === 'win32' && lokal && path.win32.isAbsolute(lokal)) return path.win32.join(lokal, app, 'laufzeit');
  return path.join(userDataDir, 'laufzeit');
}

/** Path of a ready part that goes into the environment: the binary for Claude and Bash, a folder for Python and PDF. */
function teilPfad(teil, wurzel, platform) {
  // By the folder it is in: a test may set up the parts for Windows on another system
  const join = platform === 'win32' && !wurzel.startsWith('/') ? path.win32.join : path.posix.join;
  const dir = join(wurzel, teil.ordner);
  if (teil.id === 'claude') return join(dir, teil.datei);
  if (teil.id === 'git') return join(dir, 'bin', 'bash.exe');
  if (teil.id === 'python') return platform === 'win32' ? dir : join(dir, 'bin');
  return dir;
}

/** Which archive entry goes where: a relative path in the part's folder, or null to skip it. */
function archivZiel(teil, name, platform) {
  if (teil.id === 'claude') return name === `package/${teil.datei}` ? teil.datei : null;
  if (teil.id === 'python') return name.startsWith('python/') && name.length > 7 ? name.slice(7) : null;
  const ordner = teil.quelle.ordner;
  if (!name.startsWith(ordner)) return null;
  const rest = name.slice(ordner.length);
  if (!rest || rest.includes('/')) return null;
  // Windows: the tools and their DLLs only
  if (platform === 'win32' && !/\.(exe|dll)$/i.test(rest)) return null;
  return rest;
}

/** Debug symbols of the Windows Python (86 MB) are not needed to run it. */
function entbehrlich(teil, relativ) {
  return teil.id === 'python' && /\.pdb$/i.test(relativ);
}

/**
 * Safe relative path from an archive name: no absolute path, no «..», no drive, no backslash, no control characters.
 * Returns the segments, or null.
 */
function sichererPfad(name) {
  const n = String(name).replace(/^\.\//, '').replace(/\/+$/, '');
  if (!n || n.startsWith('/') || /[\\\u0000-\u001f:]/.test(n)) return null;
  const teile = n.split('/');
  if (teile.some((t) => t === '' || t === '.' || t === '..')) return null;
  return teile;
}

/** Target of a symbolic link inside the part's folder (Mac Python: bin/python3 → python3.13), or null. */
function sichererLink(eintrag, ziel) {
  if (!ziel || ziel.startsWith('/') || /[\\\u0000-\u001f:]/.test(ziel)) return null;
  const stand = eintrag.split('/').slice(0, -1);
  for (const t of ziel.split('/')) {
    if (t === '' || t === '.') continue;
    if (t === '..') { if (!stand.length) return null; stand.pop(); } else stand.push(t);
  }
  return stand.length ? ziel : null;
}

/** «sha512-<base64>» or a hex sha256 → { algo, erwartet } for crypto.createHash. */
function pruefsumme(quelle) {
  if (quelle.sri) {
    const m = /^(sha512|sha384|sha256)-([A-Za-z0-9+/]+={0,2})$/.exec(quelle.sri);
    if (!m) throw new Error('Unbekannte Prüfsumme.');
    return { algo: m[1], erwartet: Buffer.from(m[2], 'base64').toString('hex') };
  }
  if (/^[0-9a-f]{64}$/.test(quelle.sha256 || '')) return { algo: 'sha256', erwartet: quelle.sha256 };
  throw new Error('Ohne Prüfsumme wird nichts geladen.');
}

/** Hash of the pinned package list: a new list gets a new Python folder. */
function paketeHash(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

/**
 * Mark of a ready part, inside its folder: written last, after the probe, with every file and its size. A folder
 * without it is half done; one whose files no longer match (a virus scanner took one) is set up again.
 */
const FERTIG = '.sme-fertig.json';

/** Wait before the next attempt after `versuche` failures: 30 minutes, doubling, at most a day. */
function warteZeit(versuche) {
  return Math.min(30 * 60_000 * 2 ** Math.max(0, versuche - 1), 24 * 60 * 60_000);
}

/** Environment for a ready set of parts: { SME_…: path }; a missing part has no entry (the turn runs in the cloud). */
function laufzeitUmgebung(bereit) {
  const env = {};
  for (const [id, name] of Object.entries(UMGEBUNG)) if (bereit[id]) env[name] = bereit[id];
  return env;
}

/**
 * Environment for pip and the probes: no inherited Python or pip settings of the person. pip reads the global
 * configuration (ProgramData\pip\pip.ini, /etc/pip.conf) even with --isolated; PIP_CONFIG_FILE set to Python's
 * os.devnull makes it skip every configuration file. It must be Python's spelling («nul», not Node's os.devNull):
 * pip compares the value with os.devnull.
 */
function pythonEnv(base, platform = process.platform) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (/^(PYTHON|PIP_|VIRTUAL_ENV|CONDA|UV_)/i.test(k)) continue;
    env[k] = v;
  }
  env.PYTHONNOUSERSITE = '1';
  env.PYTHONDONTWRITEBYTECODE = '1';
  env.PIP_DISABLE_PIP_VERSION_CHECK = '1';
  env.PIP_CONFIG_FILE = platform === 'win32' ? 'nul' : '/dev/null';
  return env;
}

/** pip arguments: only the pinned wheels, checked against their hashes, nothing else (no sources, no dependencies). */
function pipArgs(lockDatei) {
  return [
    '-I', '-m', 'pip', 'install', '--isolated', '--no-input', '--disable-pip-version-check', '--no-cache-dir',
    '--require-hashes', '--only-binary=:all:', '--no-deps', '--no-warn-script-location', '--progress-bar=off',
    '-r', lockDatei,
  ];
}

/**
 * Self-extractor of the portable Git: «-y» answers its questions, «-o» names the folder. It then runs its own
 * post-install.bat hidden (git-bash --hide: /dev/fd and the other links) and exits after it; no window (workflow
 * laufzeit-probe, Server 2022 and 2025). Any other switch («-gm2», «-nr») ends its reading of switches, and it unpacks
 * next to itself instead: never add one.
 */
function sfxArgs(ziel) {
  return ['-y', `-o${ziel}`];
}

/** Probe of the Git Bash: its version and a process substitution (needs /dev/fd from its post-install.bat). */
const GIT_PROBE = ['-c', 'echo "bash $BASH_VERSION"; cat <(echo ok)'];

// ── tar ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const BLOCK = 512;

function cText(buf, start, laenge) {
  const s = buf.subarray(start, start + laenge);
  const ende = s.indexOf(0);
  return s.toString('utf8', 0, ende < 0 ? s.length : ende);
}

function oktal(buf, start, laenge) {
  if (buf[start] & 0x80) {
    // base-256 (GNU, files over 8 GB): big-endian after the marker bit
    let n = 0;
    for (let i = start + 1; i < start + laenge; i++) n = n * 256 + buf[i];
    return n;
  }
  const t = cText(buf, start, laenge).trim();
  return t ? parseInt(t, 8) : 0;
}

function kopfPruefen(kopf) {
  const soll = oktal(kopf, 148, 8);
  let summe = 0;
  for (let i = 0; i < BLOCK; i++) summe += i >= 148 && i < 156 ? 32 : kopf[i];
  return summe === soll;
}

/** PAX records «<len> key=value\n» → { key: value }. */
function paxLesen(buf) {
  const werte = {};
  let p = 0;
  while (p < buf.length) {
    const leer = buf.indexOf(0x20, p);
    if (leer < 0) break;
    const laenge = parseInt(buf.toString('utf8', p, leer), 10);
    if (!Number.isFinite(laenge) || laenge <= 0) break;
    const satz = buf.toString('utf8', leer + 1, p + laenge - 1);
    const gleich = satz.indexOf('=');
    if (gleich > 0) werte[satz.slice(0, gleich)] = satz.slice(gleich + 1);
    p += laenge;
  }
  return werte;
}

/**
 * Streaming tar reader. `schieben(stueck)` returns events in order:
 *   { art: 'eintrag', name, typ: 'datei'|'ordner'|'link'|'hardlink', groesse, modus, link }
 *   { art: 'daten', daten }   (only for files, in order)
 *   { art: 'ende' }           (the entry is complete)
 * PAX and GNU long names are applied to the next entry. A broken header throws. `schluss()` throws when the archive
 * stopped in the middle.
 */
class TarStrom {
  constructor() {
    this.rest = Buffer.alloc(0);
    this.daten = 0; // bytes of the current entry still to come
    this.polster = 0;
    this.eintrag = null; // 'datei' | 'sammeln' | 'weg'
    this.gesammelt = [];
    this.sammelArt = null;
    this.naechstes = {};
    this.fertig = false;
  }

  schieben(stueck) {
    const events = [];
    let buf = this.rest.length ? Buffer.concat([this.rest, stueck]) : stueck;
    let p = 0;
    while (p < buf.length && !this.fertig) {
      if (this.daten > 0) {
        const n = Math.min(this.daten, buf.length - p);
        const teil = buf.subarray(p, p + n);
        if (this.eintrag === 'datei') events.push({ art: 'daten', daten: teil });
        else if (this.eintrag === 'sammeln') this.gesammelt.push(Buffer.from(teil));
        this.daten -= n;
        p += n;
        if (this.daten === 0) this.eintragEnde(events);
        continue;
      }
      if (this.polster > 0) {
        const n = Math.min(this.polster, buf.length - p);
        this.polster -= n;
        p += n;
        continue;
      }
      if (buf.length - p < BLOCK) break;
      const kopf = buf.subarray(p, p + BLOCK);
      p += BLOCK;
      if (kopf.every((b) => b === 0)) { this.fertig = true; break; }
      if (!kopfPruefen(kopf)) throw new Error('Archiv beschädigt (Kopf).');
      this.kopf(kopf, events);
    }
    this.rest = this.fertig ? Buffer.alloc(0) : Buffer.from(buf.subarray(p));
    return events;
  }

  kopf(kopf, events) {
    const typZeichen = String.fromCharCode(kopf[156] || 0x30);
    let groesse = oktal(kopf, 124, 12);
    const ustar = kopf.toString('latin1', 257, 262) === 'ustar';
    const praefix = ustar ? cText(kopf, 345, 155) : '';
    let name = praefix ? `${praefix}/${cText(kopf, 0, 100)}` : cText(kopf, 0, 100);
    let link = cText(kopf, 157, 100);
    this.polster = (BLOCK - (groesse % BLOCK)) % BLOCK;

    if (typZeichen === 'x' || typZeichen === 'g' || typZeichen === 'L' || typZeichen === 'K') {
      this.eintrag = 'sammeln';
      this.sammelArt = typZeichen;
      this.gesammelt = [];
      this.daten = groesse;
      if (groesse === 0) this.eintragEnde(events);
      return;
    }
    const n = this.naechstes;
    this.naechstes = {};
    if (n.name) name = n.name;
    if (n.link) link = n.link;
    if (n.groesse !== undefined) {
      groesse = n.groesse;
      this.polster = (BLOCK - (groesse % BLOCK)) % BLOCK;
    }
    const typ = typZeichen === '0' || typZeichen === '7' ? 'datei'
      : typZeichen === '5' ? 'ordner'
        : typZeichen === '2' ? 'link'
          : typZeichen === '1' ? 'hardlink'
            : null;
    const modus = oktal(kopf, 100, 8);
    if (typ) events.push({ art: 'eintrag', name, typ, groesse: typ === 'datei' ? groesse : 0, modus, link });
    this.eintrag = typ === 'datei' ? 'datei' : 'weg';
    this.daten = groesse;
    if (groesse === 0) this.eintragEnde(events, Boolean(typ));
  }

  eintragEnde(events, mitEnde = this.eintrag === 'datei') {
    if (this.eintrag === 'sammeln') {
      const buf = Buffer.concat(this.gesammelt);
      if (this.sammelArt === 'x') {
        const pax = paxLesen(buf);
        if (pax.path) this.naechstes.name = pax.path;
        if (pax.linkpath) this.naechstes.link = pax.linkpath;
        if (pax.size !== undefined) this.naechstes.groesse = parseInt(pax.size, 10);
      } else if (this.sammelArt === 'L') {
        this.naechstes.name = cText(buf, 0, buf.length);
      } else if (this.sammelArt === 'K') {
        this.naechstes.link = cText(buf, 0, buf.length);
      }
      this.gesammelt = [];
      this.sammelArt = null;
    } else if (mitEnde) {
      events.push({ art: 'ende' });
    }
    this.eintrag = null;
  }

  schluss() {
    if (this.daten > 0 || this.eintrag) throw new Error('Archiv unvollständig.');
  }
}

/** The quiet line for the settings card (or null when there is nothing to say). */
function standZeile({ teile, laeuft, fehler }) {
  const alle = Object.values(teile);
  if (!alle.length) return null;
  if (alle.every(Boolean)) return null;
  if (laeuft) return 'Werkzeuge für Arbeiten auf diesem Computer werden eingerichtet.';
  if (Object.keys(fehler).length) return 'Einige Werkzeuge für diesen Computer fehlen noch, die App versucht es später nochmals. Bis dahin läuft die Arbeit in der Cloud.';
  return null;
}

module.exports = {
  CLAUDE, PYTHON, PDF, GIT, PYTHON_PROBE, UMGEBUNG, GIT_PROBE, FERTIG, warteZeit,
  plattform, teileFuer, laufzeitWurzel, teilPfad, archivZiel, entbehrlich, sichererPfad, sichererLink, pruefsumme, paketeHash,
  laufzeitUmgebung, pythonEnv, pipArgs, sfxArgs, TarStrom, standZeile,
};
