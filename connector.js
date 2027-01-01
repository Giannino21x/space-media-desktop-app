// SPACE Connector host — «Eigenes Claude-Abo» without a terminal.
//
// The web app (Einstellungen → Datenschutz) asks for a pairing code and hands it to this shell through
// window.spaceConnector (preload.js). We download the connector bundle from the app origin, check its signature, run it with
// Electron's own Node (ELECTRON_RUN_AS_NODE) — `pair`, then `run` — and keep it alive while the app is open.
//
// Anthropic's rules (docs/plans/2026-10-21-eigenes-claude-abo.md in the web repo): the connector drives the
// unmodified `claude` binary; the person signs in to Claude Code themselves — `anmelden()` only starts Claude Code's
// own `claude auth login`, which completes in Anthropic's flow in the browser; this shell never reads, stores or
// forwards a Claude token. The only secret here is the SPACE device token, which the connector itself writes
// to config.json and which never goes to the page.

const { spawn, spawnSync, execFile } = require('child_process');
const { createPublicKey, verify } = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const CLAUDE_INSTALL_URL = 'https://claude.com/claude-code';
const BUNDLE_PATH = '/connector/space-connector.mjs';
const SIGNATUR_PATH = `${BUNDLE_PATH}.sig`;
/**
 * Public Ed25519 keys (base64, SPKI DER) the connector bundle may be signed with, the same list as
 * connector/signatur-schluessel.json in the web repo. The second one is the spare: to change the key, the web app signs
 * with it and every installed shell already knows it. The private keys are in no repo.
 */
const SIGNATUR_SCHLUESSEL = [
  'MCowBQYDK2VwAyEAe2TQv6dNa7TD2GKPA+3dwLBMkgHNa7NqX0EM4z7THaU=',
  'MCowBQYDK2VwAyEAlqTAr2rqRUURD6MPAkFaHldkpMZgvOM0R8XzrGqEUuY=',
];
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024;
const CLAUDE_CHECK_TTL_MS = 30_000;
const LOGIN_TIMEOUT_MS = 10 * 60_000;
const UNPAIR_TIMEOUT_MS = 10_000;

const MELDUNG = {
  claudeFehlt: 'Auf diesem Rechner fehlt ein KI-Abo (Claude Code oder Codex). Installiere eines — danach verbindet sich der Rechner von selbst.',
  nichtAngemeldet: 'Claude Code ist hier nicht angemeldet. «Anmelden» öffnet die Anmeldung von Claude im Browser.',
  abgelehnt: 'Die App kennt diesen Rechner nicht mehr. Koppel ihn neu, wenn der Chat wieder über dein Abo laufen soll.',
  laden: 'Der SPACE Connector liess sich nicht laden. Prüfe die Internetverbindung und versuche es nochmals.',
  signatur: 'Der geladene SPACE Connector trägt keine gültige Unterschrift von SPACE Media und startet darum nicht. Versuche es in ein paar Minuten nochmals.',
  fremdeAdresse: 'Die gespeicherte Kopplung gehört zu einer anderen Adresse. Bitte neu koppeln.',
  code: 'Der Koppel-Code ist ungültig.',
  koppelnLaeuft: 'Dieser Rechner wird gerade gekoppelt.',
  anmeldungLaeuft: 'Die Anmeldung läuft schon — bestätige sie im Browser.',
  anmeldungOffen: 'Die Anmeldung bei Claude wurde nicht abgeschlossen. Versuche es nochmals.',
  anmeldungAbgebrochen: 'Anmeldung abgebrochen.',
  laufzeitFehlt: 'Die Werkzeuge für Arbeiten auf diesem Computer sind noch nicht eingerichtet. Die App versucht es später nochmals, bis dahin läuft die Arbeit in der Cloud.',
  entkoppeltNurHier: 'Dieser Computer ist hier entkoppelt, in der App liess er sich nicht entfernen. Steht er dort noch, entferne ihn unter Einstellungen → Datenschutz.',
};

// ── Pure helpers (connector.test.js) ─────────────────────────────────────────

/**
 * Origin the connector may talk to, derived from the page that asked — never from a URL the page passes in.
 * Production: only the app origins. Dev (--dev): also http://localhost / 127.0.0.1.
 */
function connectorOrigin(url, { allowed, isDev }) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (allowed.some((a) => new URL(a).origin === u.origin)) return u.origin;
  if (isDev && u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return u.origin;
  return null;
}

/** Pairing codes look like SPACE-ABCD-EFGH; anything that could read as a CLI flag is rejected. */
function isPairingCode(code) {
  return typeof code === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{7,23}$/.test(code);
}

/**
 * Where a GUI app should look for `claude`: PATH first, then the usual install locations — apps started from the
 * Dock / Start menu often get a shorter PATH than a terminal (macOS: no ~/.local/bin, no Homebrew).
 */
function claudeSearchDirs(env, platform, home) {
  const win = platform === 'win32';
  const { delimiter, join } = win ? path.win32 : path.posix;
  const fromPath = (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean);
  const extra = win
    ? [join(home, '.local', 'bin'), env.APPDATA && join(env.APPDATA, 'npm')]
    : [join(home, '.local', 'bin'), join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin'];
  return [...new Set([...fromPath, ...extra.filter(Boolean)])];
}

/**
 * Is Codex (OpenAI, ChatGPT subscription) installed? Since connector 0.3.0 a computer with only Codex can serve the chat
 * too — the connector finds the binary itself (web repo, src/lib/connector/client/agenten.ts); here only: is it there.
 */
function codexInstalled(env, platform, home, exists = fs.existsSync) {
  if (env.CODEX_BIN) return exists(env.CODEX_BIN);
  const win = platform === 'win32';
  const { join } = win ? path.win32 : path.posix;
  return claudeSearchDirs(env, platform, home).some((dir) => (win
    ? exists(join(dir, 'codex.exe')) || exists(join(dir, 'codex.cmd'))
    : exists(join(dir, 'codex'))));
}

/** Same rules as resolveClaudeBin in the connector (web repo, src/lib/connector/client/claude.ts) + extra dirs. */
function resolveClaudeBin(env, platform, home, exists = fs.existsSync) {
  if (env.CLAUDE_BIN) return exists(env.CLAUDE_BIN) ? env.CLAUDE_BIN : null;
  const win = platform === 'win32';
  const { join } = win ? path.win32 : path.posix;
  for (const dir of claudeSearchDirs(env, platform, home)) {
    if (win) {
      if (exists(join(dir, 'claude.exe'))) return join(dir, 'claude.exe');
      // npm shim (claude.cmd): the real binary sits in the package next to it
      if (exists(join(dir, 'claude.cmd'))) {
        const native = join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
        if (exists(native)) return native;
      }
    } else if (exists(join(dir, 'claude'))) {
      return join(dir, 'claude');
    }
  }
  return null;
}

/**
 * `claude auth status --json` → signed in? Only `loggedIn` is read; the rest (e-mail, org) is never kept.
 * null = unknown (older Claude Code without `auth status`).
 */
function parseAuthStatus(stdout) {
  try {
    const json = JSON.parse(String(stdout).trim());
    return typeof json.loggedIn === 'boolean' ? json.loggedIn : null;
  } catch {
    return null;
  }
}

/** Names of the agent's tools on this computer (laufzeit-regeln.js UMGEBUNG): only the app sets them, never the person's env. */
const LAUFZEIT_NAMEN = ['SME_CLAUDE_LAUFZEIT', 'SME_PYTHON_ORDNER', 'SME_POPPLER_ORDNER', 'SME_GIT_BASH_PFAD'];

/**
 * Environment of the connector process. Uses the PATH key the platform already has (Windows: «Path»). `laufzeit`: the
 * ready tools of laufzeit.js ({ SME_…: absolute path }); one that is not ready is missing, the turn then runs in the cloud.
 */
function connectorEnv(base, { platform, home, connectorHome, bundle, claudeBin, laufzeit, computer }) {
  const env = { ...base };
  for (const name of LAUFZEIT_NAMEN) delete env[name];
  for (const name of LAUFZEIT_NAMEN) if (laufzeit && laufzeit[name]) env[name] = laufzeit[name];
  // The app's own Python must not pick up the person's Python or pip settings (PYTHONHOME would load another stdlib).
  if (env.SME_PYTHON_ORDNER) {
    for (const k of Object.keys(env)) if (/^(PYTHON|PIP_|VIRTUAL_ENV$|CONDA_PREFIX$)/i.test(k)) delete env[k];
  }
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  env[pathKey] = claudeSearchDirs(env, platform, home).join(platform === 'win32' ? ';' : ':');
  env.ELECTRON_RUN_AS_NODE = '1';
  env.SPACE_CONNECTOR_HOME = connectorHome;
  env.SPACE_CONNECTOR_BUNDLE = bundle;
  // Only the app says that it opened the channel for «Computer steuern» (computerAnschliessen)
  delete env.SME_COMPUTER;
  if (computer) env.SME_COMPUTER = '1';
  if (claudeBin) env.CLAUDE_BIN = claudeBin;
  // An API key would bill the API instead of the subscription (the connector strips it too).
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

/** Environment for running `claude` itself: like the connector's, but without Electron's node mode. */
function claudeEnv(base, opts) {
  const env = connectorEnv(base, opts);
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SPACE_CONNECTOR_BUNDLE;
  delete env.SME_COMPUTER;
  return env;
}

/**
 * Claude Code's own sign-in with the Claude subscription. The unmodified binary opens Anthropic's page in the
 * browser and receives the result on its own localhost callback — no code to copy, nothing passes through us.
 */
function claudeLoginArgs() {
  return ['auth', 'login', '--claudeai'];
}

/**
 * Did the sign-in work? A forced sign-in (the person clicked «Claude-Abo verbinden», Claude Code may already be
 * signed in) only counts when they confirmed on Anthropic's page — `claude auth login` ended with 0. Otherwise a
 * «Ablehnen» or a closed tab would pass because of the earlier sign-in.
 */
function anmeldungGeklappt({ exitCode, angemeldet, immer, abgebrochen }) {
  if (abgebrochen || angemeldet !== true) return false;
  return immer ? exitCode === 0 : true;
}

/**
 * Anthropic's sign-in page among the arguments of a second app start (BROWSER = this app, see main.js).
 * Only https on claude.com / claude.ai / anthropic.com — anything else is ignored.
 */
function anmeldeAdresse(argv) {
  for (const arg of argv || []) {
    let u;
    try { u = new URL(arg); } catch { continue; }
    if (u.protocol === 'https:' && /(^|\.)(claude\.com|claude\.ai|anthropic\.com)$/i.test(u.hostname)) return u.href;
  }
  return null;
}

/** Does a download look like the connector bundle (and not an error or login page)? */
function looksLikeConnector(text) {
  return typeof text === 'string'
    && text.length > 0 && text.length < MAX_BUNDLE_BYTES
    && text.includes('SPACE Connector')
    && /export\s*\{[^}]*\bmain\b/.test(text);
}

/** Is `sig` (the .sig file: base64, one line) an Ed25519 signature of exactly this bundle by one of our keys? Never throws. */
function signaturGueltig(bundle, sig, schluessel = SIGNATUR_SCHLUESSEL) {
  const text = String(sig ?? '').trim();
  if (!/^[A-Za-z0-9+/]{86}==$/.test(text)) return false;
  return schluessel.some((k) => {
    try {
      const key = createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' });
      return key.asymmetricKeyType === 'ed25519' && verify(null, Buffer.from(bundle), key, Buffer.from(text, 'base64'));
    } catch { return false; }
  });
}

/** The connector's stdout lines that change what the settings card shows. */
function connectorEvent(line) {
  const text = String(line).trim();
  if (/ läuft\. Verbunden mit /.test(text)) return { type: 'laeuft' };
  if (/kennt diesen Rechner nicht mehr/.test(text)) return { type: 'abgelehnt' };
  if (/«claude» wurde nicht gefunden|Weder «claude»/.test(text)) return { type: 'claude-fehlt' };
  if (text === 'Gekoppelt.') return { type: 'gekoppelt' };
  const fail = /^Koppeln fehlgeschlagen: (.+)$/.exec(text);
  if (fail) return { type: 'koppeln-fehler', meldung: fail[1] };
  return null;
}

/**
 * «Computer steuern» and «Zeigen» (steuern/steuern.js) for the bot's turns in this connector: calls come in over the child's IPC
 * channel and go back there. Never over stdout or stderr: every line of them is written to connector.log. Nothing here is
 * logged. When the connector ends, every turn it had ends too, so nothing goes on without the chat.
 *   in   { typ: 'computer', id, zug, fremd, angaben: { schritte? } }  fremd: the turn read something foreign; missing = yes
 *        { typ: 'computer-ende', zug }
 *        { typ: 'gezeigt', id, zug, gezeigt }  what the person pointed at for this turn's message, once
 *   out  { typ: 'computer', id, ergebnis: { ok, text, bild? } }
 */
function computerAnschliessen(proc, computer) {
  const zuege = new Set();
  proc.on('message', (n) => {
    if (!n || typeof n !== 'object' || typeof n.zug !== 'string' || !n.zug || n.zug.length > 80) return;
    if (n.typ === 'computer-ende') {
      if (zuege.delete(n.zug)) computer.zugEnde(n.zug);
      return;
    }
    if ((n.typ !== 'computer' && n.typ !== 'gezeigt') || !Number.isSafeInteger(n.id)) return;
    zuege.add(n.zug);
    const schritte = n.angaben && typeof n.angaben === 'object' ? n.angaben.schritte : undefined;
    Promise.resolve().then(() => (n.typ === 'gezeigt' ? computer.gezeigtes(n.zug, String(n.gezeigt)) : computer.aufruf(n.zug, schritte === undefined ? {} : { schritte }, { fremd: n.fremd !== false })))
      .catch(() => ({ ok: false, text: 'Am Computer ging etwas schief. Es lief nichts weiter.' }))
      .then((ergebnis) => { if (proc.connected) proc.send({ typ: 'computer', id: n.id, ergebnis }, () => {}); })
      .catch(() => { /* the connector is gone */ });
  });
  proc.once('exit', () => { for (const z of zuege) computer.zugEnde(z); zuege.clear(); });
}

/** Back-off after an unexpected exit: 5 s, 10 s, 20 s, 40 s, then every 60 s. */
function restartDelay(failures) {
  return Math.min(60_000, 5_000 * 2 ** Math.max(0, Math.min(failures - 1, 4)));
}

/**
 * Version of a bundle → [0, 37, 3], read from its own bytes, which the signature covers; never from a value next to them.
 * The line is the one the web app's build writes (src/lib/connector/client/version.ts there). null = it does not say one.
 */
function fassung(bytes) {
  const treffer = [...Buffer.from(bytes).toString('utf8').matchAll(/^(?:var|let|const) CONNECTOR_VERSION = (["'])(\d{1,6}(?:\.\d{1,6}){0,3})\1;?\r?$/gm)];
  return treffer.length === 1 ? treffer[0][2].split('.').map(Number) : null;
}

/** Would `neu` in the place of `hier` be a step back? The same version is none. One that does not say its version does not replace one that does. */
function istRueckschritt(neu, hier) {
  const [n, h] = [fassung(neu), fassung(hier)];
  if (!h) return false;
  if (!n) return true;
  for (let i = 0; i < 4; i++) if ((n[i] ?? 0) !== (h[i] ?? 0)) return (n[i] ?? 0) < (h[i] ?? 0);
  return false;
}

/**
 * Handed to Electron's Node with -e, never as a file. The bundle comes over stdin, four bytes of length first: exactly the
 * bytes whose signature was checked, nothing is read from the disk. They are loaded under their usual path, which contains
 * «space-connector», so the bundle starts itself exactly as with `node space-connector.mjs …`. Afterwards stdin stays
 * open and ends the connector when the app goes away (crash, Task Manager), so no connector outlives the app.
 */
const HOST_SCRIPT = `// SPACE Media desktop app: runs the SPACE Connector with Electron's Node.
const { registerHooks } = require('node:module')
const { pathToFileURL } = require('node:url')
let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  process.emit('SIGTERM')
  setTimeout(() => process.exit(0), 3000).unref()
}
const start = (source) => {
  const url = pathToFileURL(process.env.SPACE_CONNECTOR_BUNDLE).href
  registerHooks({
    resolve: (name, context, next) => (name === url ? { url, format: 'module', shortCircuit: true } : next(name, context)),
    load: (name, context, next) => (name === url ? { source, format: 'module', shortCircuit: true } : next(name, context)),
  })
  process.argv.splice(1, 0, process.env.SPACE_CONNECTOR_BUNDLE)
  // Claude Code and anything it starts must not inherit Electron's node mode.
  delete process.env.ELECTRON_RUN_AS_NODE
  import(url)
}
let got = Buffer.alloc(0)
const read = (piece) => {
  got = Buffer.concat([got, piece])
  if (got.length < 4 || got.length < 4 + got.readUInt32LE(0)) return
  process.stdin.off('data', read).resume()
  process.stdin.unref()
  start(got.subarray(4, 4 + got.readUInt32LE(0)))
}
process.stdin.on('end', stop).on('close', stop).on('error', stop).on('data', read)
`;

/**
 * This computer removes itself in the app: DELETE /api/connector/pair, the server revokes exactly the device of this
 * token (web repo, src/app/api/connector/pair/route.ts). Same rule as `space-connector unpair` (client/api.ts there):
 * done = the app does not have the computer any more, also if it was gone before. The sentence tells that 401 from one
 * of a network in between. `log` gets the HTTP status or the kind of error, never the token or an error text.
 */
async function geraetAbmelden({ origin, token, fetchImpl, log, timeoutMs = UNPAIR_TIMEOUT_MS }) {
  const abbruch = new AbortController();
  let timer;
  const frist = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
      abbruch.abort();
    }, timeoutMs);
  });
  const anfrage = (async () => {
    const res = await fetchImpl(`${origin}/api/connector/pair`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` },
      // The token goes to this address only, and no cookies go with it
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: abbruch.signal,
    });
    if (res.ok) return { ok: true, status: res.status };
    const body = res.status === 401 ? await res.json().catch(() => null) : null;
    return { ok: Boolean(body && /Gerät nicht erkannt/.test(body.error)), status: res.status };
  })();
  try {
    const { ok, status } = await Promise.race([anfrage, frist]);
    log(`Entkoppeln in der App: ${ok ? 'erledigt' : 'nicht bestätigt'} (HTTP ${status})`);
    return ok;
  } catch (err) {
    log(`Entkoppeln in der App: nicht bestätigt (${err && err.name === 'TimeoutError' ? 'keine Antwort' : 'keine Verbindung'})`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// ── Process management ───────────────────────────────────────────────────────

/**
 * @param {object} o
 * @param {string} o.userDataDir   app.getPath('userData')
 * @param {boolean} o.isDev
 * @param {string[]} o.allowedOrigins
 * @param {(url: string) => Promise<string>} o.fetchText
 * @param {string[]} [o.signaturSchluessel]  tests only; main.js never sets it
 * @param {typeof fetch} o.fetch    main: net.fetch (system proxy)
 * @param {string} o.execPath      process.execPath (Electron)
 * @param {string} o.home          os.homedir()
 * @param {string} o.deviceName
 * @param {(status: object) => void} o.onChange
 * @param {(satz: string) => void} [o.onHinweis]  one sentence the person has to see
 * @param {() => object|null} [o.computer]  «Computer steuern» (steuern/steuern.js), null where there is none
 */
function createConnectorHost(o) {
  const platform = o.platform ?? process.platform;
  const baseEnv = o.env ?? process.env;
  const dir = path.join(o.userDataDir, o.isDev ? 'connector-dev' : 'connector');
  const files = {
    config: path.join(dir, 'config.json'),
    prefs: path.join(dir, 'desktop.json'),
    // The last good copy: first line its signature, then the bundle. One file, so the two are always of one version.
    kopie: path.join(dir, 'space-connector.signiert'),
    // Up to 1.0.28 the copy was these two files. Still read; `bundle` is also the path the bundle is started under.
    bundle: path.join(dir, 'space-connector.mjs'),
    signatur: path.join(dir, 'space-connector.mjs.sig'),
    log: path.join(dir, 'connector.log'),
  };

  let child = null;
  let zustand = 'aus';
  let meldung = null;
  let failures = 0;
  let restartTimer = null;
  let healthyTimer = null;
  let starting = null;
  let pairing = null; // running koppeln(): a promise that ends with it
  let unpairing = null; // running entkoppeln()
  let shuttingDown = false;
  let claude = { at: 0, gefunden: false, angemeldet: null, bin: null };
  let logStarted = false;
  let login = null; // running `claude auth login`: { proc, abbrechen, url }
  let gestartetMit = ''; // the tools the running connector got (JSON of laufzeitUmgebung)

  /** The agent's tools on this computer (laufzeit.js): offered here at all, and the ones that are ready. */
  const eigeneLaufzeit = () => Boolean(o.laufzeit && o.laufzeit.verfuegbar());
  const laufzeitUmgebung = () => (o.laufzeit ? o.laufzeit.umgebung() : {});

  const log = (line) => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const entry = `[${new Date().toISOString()}] ${line}\n`;
      if (logStarted) fs.appendFileSync(files.log, entry);
      else { fs.writeFileSync(files.log, entry); logStarted = true; }
    } catch { /* logging must never break the connector */ }
  };

  const readConfig = () => {
    try {
      const c = JSON.parse(fs.readFileSync(files.config, 'utf8'));
      return c && typeof c.url === 'string' && typeof c.deviceId === 'string' && typeof c.token === 'string' && c.token.startsWith('spcdev_')
        ? { url: c.url, deviceId: c.deviceId }
        : null;
    } catch { return null; }
  };
  /** Only for entkoppeln(): the token stays out of readConfig(), so it can never reach the status or a log. */
  const readToken = () => JSON.parse(fs.readFileSync(files.config, 'utf8')).token;
  const readPrefs = () => {
    try { return JSON.parse(fs.readFileSync(files.prefs, 'utf8')) || {}; } catch { return {}; }
  };
  const writePrefs = (prefs) => {
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(files.prefs, JSON.stringify(prefs)); } catch { /* best effort */ }
  };

  const snapshot = () => {
    const cfg = readConfig();
    return {
      version: 1,
      claude: { gefunden: claude.gefunden, angemeldet: claude.angemeldet },
      gekoppelt: Boolean(cfg),
      deviceId: cfg ? cfg.deviceId : null,
      zustand: cfg || zustand === 'koppelt' ? zustand : 'aus',
      meldung,
      installUrl: CLAUDE_INSTALL_URL,
      /** `claude auth login` waits for the person to confirm in the browser */
      anmeldung: Boolean(login),
      /** the app knows the sign-in page and can open it again (v4) */
      anmeldeseite: Boolean(login && login.url),
      /** the agent's tools on this computer: { teile: { claude, python, pdf }, laeuft, zeile } (v5) */
      laufzeit: o.laufzeit ? o.laufzeit.stand() : null,
    };
  };
  const set = (z, m = null) => {
    zustand = z;
    meldung = m;
    try { o.onChange?.(snapshot()); } catch { /* window gone */ }
  };

  const checkClaude = async (fresh) => {
    if (!fresh && claude.at && Date.now() - claude.at < CLAUDE_CHECK_TTL_MS) return claude;
    const bin = resolveClaudeBin(baseEnv, platform, o.home);
    let angemeldet = null;
    if (bin) {
      angemeldet = await new Promise((resolve) => {
        const env = claudeEnv(baseEnv, { platform, home: o.home, connectorHome: dir, bundle: files.bundle });
        execFile(bin, ['auth', 'status', '--json'], { timeout: 20_000, windowsHide: true, env },
          (_err, stdout) => resolve(parseAuthStatus(stdout)));
      });
    }
    claude = { at: Date.now(), gefunden: Boolean(bin), angemeldet, bin };
    return claude;
  };

  const gueltig = (bundle, sig) => signaturGueltig(bundle, sig, o.signaturSchluessel ?? SIGNATUR_SCHLUESSEL);

  /** Bundle and signature from the app, nothing written yet. `signatur` on the error: it came, but not signed by us. */
  const laden = async (origin) => {
    const text = await o.fetchText(`${origin}${BUNDLE_PATH}`);
    if (!looksLikeConnector(text)) throw new Error('unerwarteter Inhalt');
    const sig = await o.fetchText(`${origin}${SIGNATUR_PATH}`).catch(() => '');
    const bytes = Buffer.from(text);
    if (!gueltig(bytes, sig)) throw Object.assign(new Error('keine gültige Signatur'), { signatur: true });
    return { bytes, sig: sig.trim() };
  };

  /** The newest validly signed copy on the disk, read and checked before every start → its bytes, or null */
  const kopieLesen = () => {
    let beste = null;
    for (const lesen of [
      () => { const alles = fs.readFileSync(files.kopie); const n = alles.indexOf(10); return [alles.subarray(n + 1), alles.toString('latin1', 0, Math.max(n, 0))]; },
      () => [fs.readFileSync(files.bundle), fs.readFileSync(files.signatur, 'utf8')],
    ]) {
      try {
        const [bytes, sig] = lesen();
        if (gueltig(bytes, sig) && (!beste || istRueckschritt(beste, bytes))) beste = bytes;
      } catch { /* not there */ }
    }
    return beste;
  };

  /** In one step: whenever it is interrupted, the copy from before or the new one is there, whole */
  const ablegen = ({ bytes, sig }) => {
    const neu = `${files.kopie}.tmp`;
    const griff = fs.openSync(neu, 'w');
    try {
      fs.writeFileSync(griff, Buffer.concat([Buffer.from(`${sig}\n`), bytes]));
      fs.fsyncSync(griff); // on the disk before it takes the place of the old one
    } finally { fs.closeSync(griff); }
    fs.renameSync(neu, files.kopie);
    for (const alt of [files.bundle, files.signatur]) fs.rmSync(alt, { force: true });
  };

  /**
   * The bytes to start: the bundle the app serves now; the last good copy if the app is unreachable, serves one we did not
   * sign, or an older one. Only bytes whose signature was checked here, and the caller starts exactly these.
   */
  const prepare = async (origin) => {
    fs.mkdirSync(dir, { recursive: true });
    let geladen = null;
    let fehler = null;
    try {
      // Once more at once: a deployment between the two requests gives a bundle and a signature of two versions
      geladen = await laden(origin).catch((err) => { if (err.signatur) return laden(origin); throw err; });
    } catch (err) { fehler = err; }
    const kopie = kopieLesen();
    if (!geladen) {
      log(`Bundle laden fehlgeschlagen (${fehler.message}), ${kopie ? 'die letzte gute Kopie läuft weiter' : 'keine gültige Kopie da'}`);
      if (!kopie) throw fehler;
      return kopie;
    }
    if (kopie && istRueckschritt(geladen.bytes, kopie)) {
      log(`Bundle der App ist älter (${fassung(geladen.bytes)?.join('.') ?? 'ohne Fassung'}) als die Kopie hier (${fassung(kopie).join('.')}), die Kopie läuft weiter`);
      return kopie;
    }
    try { ablegen(geladen); } catch (err) { log(`Kopie nicht abgelegt (${err.code ?? err.message}), das geladene Bundle läuft trotzdem`); }
    return geladen.bytes;
  };

  const spawnConnector = (args, bytes) => {
    const laufzeit = laufzeitUmgebung();
    const laeuft = args[0] === 'run';
    if (laeuft) gestartetMit = JSON.stringify(laufzeit);
    const computer = laeuft && o.computer ? o.computer() : null;
    const proc = spawn(o.execPath, ['-e', HOST_SCRIPT, '--', ...args], {
      cwd: dir,
      env: connectorEnv(baseEnv, { platform, home: o.home, connectorHome: dir, bundle: files.bundle, claudeBin: claude.bin, laufzeit, computer: Boolean(computer) }),
      stdio: computer ? ['pipe', 'pipe', 'pipe', 'ipc'] : ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      // POSIX: own process group, so stopping also ends a running `claude` job
      detached: platform !== 'win32',
    });
    const laenge = Buffer.alloc(4);
    laenge.writeUInt32LE(bytes.length);
    proc.stdin.on('error', () => { /* it ended before it had read everything; «exit» says so */ });
    proc.stdin.write(Buffer.concat([laenge, bytes]));
    if (computer) computerAnschliessen(proc, computer);
    const onLine = (handler) => (line) => { log(line); handler?.(line); };
    return { proc, lines: (handler) => {
      readline.createInterface({ input: proc.stdout }).on('line', onLine(handler));
      readline.createInterface({ input: proc.stderr }).on('line', onLine(handler));
    } };
  };

  const killTree = (proc) => {
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
    try {
      if (platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 5_000 });
      else process.kill(-proc.pid, 'SIGTERM');
    } catch {
      try { proc.kill(); } catch { /* already gone */ }
    }
  };

  const stopChild = async () => {
    clearTimeout(restartTimer); restartTimer = null;
    clearTimeout(healthyTimer); healthyTimer = null;
    const proc = child;
    child = null;
    if (!proc) return;
    const exited = new Promise((resolve) => { if (proc.exitCode !== null) resolve(); else proc.once('exit', resolve); });
    killTree(proc);
    await Promise.race([exited, new Promise((r) => setTimeout(r, 5_000))]);
  };

  const scheduleRestart = (err) => {
    failures++;
    const wait = restartDelay(failures);
    if (err?.signatur) set('fehler', MELDUNG.signatur);
    else set('startet', `Der Connector wurde unterbrochen — neuer Start in ${Math.round(wait / 1000)} s.`);
    restartTimer = setTimeout(() => { restartTimer = null; void start(); }, wait);
  };

  const start = () => {
    if (starting) return starting;
    starting = (async () => {
      if (child || shuttingDown || unpairing) return;
      const cfg = readConfig();
      if (!cfg) return set('aus');
      const origin = connectorOrigin(cfg.url, { allowed: o.allowedOrigins, isDev: o.isDev });
      if (!origin) return set('fehler', MELDUNG.fremdeAdresse);
      // The check of the app's own tools (about half a second, once per session, no download): without it a connector
      // next to Claude Code or Codex would start without them and keep running so for the whole session
      if (eigeneLaufzeit()) await o.laufzeit.pruefen?.();
      const c = await checkClaude(!claude.at);
      if (!c.gefunden && !codexInstalled(baseEnv, platform, o.home) && !laufzeitUmgebung().SME_CLAUDE_LAUFZEIT) {
        // The app's own runtime: set it up now that this computer is paired (laufzeit.js waits on its own after a
        // failure), wait quietly, laufzeitGeaendert() starts the connector when it is ready
        if (eigeneLaufzeit()) void o.laufzeit.einrichten?.();
        if (eigeneLaufzeit() && o.laufzeit.stand().laeuft) return set('startet');
        return set('fehler', eigeneLaufzeit() ? MELDUNG.laufzeitFehlt : MELDUNG.claudeFehlt);
      }
      set('startet');
      let bytes;
      try { bytes = await prepare(origin); } catch (err) { return scheduleRestart(err); }
      if (shuttingDown || readPrefs().pausiert) return;

      const { proc, lines } = spawnConnector(['run'], bytes);
      child = proc;
      let ende = null;
      lines((line) => {
        const ev = connectorEvent(line);
        if (!ev) return;
        if (ev.type === 'laeuft') {
          set('laeuft');
          // Running for a minute counts as healthy again: the next hiccup restarts quickly.
          healthyTimer = setTimeout(() => { failures = 0; }, 60_000);
          healthyTimer.unref();
        } else if (ev.type === 'abgelehnt' || ev.type === 'claude-fehlt') {
          ende = ev.type;
        }
      });
      proc.on('error', (err) => log(`Start fehlgeschlagen: ${err.message}`));
      proc.on('exit', (code) => {
        log(`Connector beendet (Code ${code})`);
        if (child !== proc) return; // stopped on purpose
        child = null;
        clearTimeout(healthyTimer);
        if (shuttingDown) return;
        if (ende === 'abgelehnt') {
          try { fs.rmSync(files.config, { force: true }); } catch { /* ignore */ }
          return set('aus', MELDUNG.abgelehnt);
        }
        if (ende === 'claude-fehlt') { claude.at = 0; return set('fehler', MELDUNG.claudeFehlt); }
        scheduleRestart();
      });
    })().finally(() => { starting = null; });
    return starting;
  };

  /**
   * Sign in to Claude Code without a terminal: start the unmodified `claude auth login`, which opens Anthropic's
   * sign-in in the browser; resolves once the person confirmed there (or cancelled / 10 min passed). Its output
   * is not read — the result comes from `claude auth status` (loggedIn only).
   */
  const anmelden = async ({ immer = false } = {}) => {
    if (login) return { ok: false, meldung: MELDUNG.anmeldungLaeuft, status: snapshot() };
    const c = await checkClaude(true);
    if (!c.gefunden) return { ok: false, grund: 'claude-fehlt', meldung: MELDUNG.claudeFehlt, status: snapshot() };
    // `immer`: always show Anthropic's page, even when Claude Code is already signed in
    if (c.angemeldet === true && !immer) return { ok: true, status: snapshot() };

    let abgebrochen = false;
    const env = claudeEnv(baseEnv, { platform, home: o.home, connectorHome: dir, bundle: files.bundle });
    // Windows: Claude Code opens the page via rundll32 from a background process — the browser then opens behind
    // other windows. With BROWSER = this app, the URL comes back here (second instance) and the app opens it itself.
    if (o.browserHelper) env.BROWSER = o.browserHelper;
    const proc = spawn(c.bin, claudeLoginArgs(), {
      env,
      stdio: ['pipe', 'ignore', 'ignore'],
      windowsHide: true,
    });
    const ende = new Promise((resolve) => {
      proc.on('error', () => resolve(-1));
      proc.on('exit', (code) => resolve(code ?? -1));
    });
    login = { proc, url: null, abbrechen: () => { abgebrochen = true; killTree(proc); } };
    const timer = setTimeout(() => login && login.abbrechen(), LOGIN_TIMEOUT_MS);
    set(zustand, meldung);
    const code = await ende;
    clearTimeout(timer);
    login = null;
    const nach = await checkClaude(true);
    log(`Claude-Anmeldung beendet (Code ${code}, angemeldet: ${nach.angemeldet})`);
    set(zustand, meldung);
    if (anmeldungGeklappt({ exitCode: code, angemeldet: nach.angemeldet, immer, abgebrochen })) return { ok: true, status: snapshot() };
    return { ok: false, meldung: abgebrochen ? MELDUNG.anmeldungAbgebrochen : MELDUNG.anmeldungOffen, status: snapshot() };
  };

  /** Pair with a fresh code from the app (POST /api/connector/pairing), then start. */
  const koppeln = async (code, origin) => {
    // A running entkoppeln() deletes the pairing at its end: let it finish, or it would take the new one with it
    if (unpairing) await unpairing;
    if (pairing) return { ok: false, meldung: MELDUNG.koppelnLaeuft, status: snapshot() };
    if (!isPairingCode(code)) return { ok: false, meldung: MELDUNG.code, status: snapshot() };
    let fertig;
    pairing = new Promise((resolve) => { fertig = resolve; });
    try {
      const c = await checkClaude(true);
      const codex = codexInstalled(baseEnv, platform, o.home);
      // With the app's own runtime the agent works on this computer without the person's subscription
      const eigene = eigeneLaufzeit();
      if (!c.gefunden && !codex && !eigene) return { ok: false, grund: 'claude-fehlt', meldung: MELDUNG.claudeFehlt, status: snapshot() };
      if (c.gefunden && c.angemeldet === false && !codex && !eigene) return { ok: false, grund: 'nicht-angemeldet', meldung: MELDUNG.nichtAngemeldet, status: snapshot() };

      set('koppelt');
      await starting;
      await stopChild();
      let bytes;
      try { bytes = await prepare(origin); } catch (err) {
        const satz = err.signatur ? MELDUNG.signatur : MELDUNG.laden;
        set(readConfig() ? 'fehler' : 'aus', satz);
        return { ok: false, meldung: satz, status: snapshot() };
      }

      const { proc, lines } = spawnConnector(['pair', code, '--url', origin, '--name', o.deviceName, '--no-run'], bytes);
      let fehler = null;
      lines((line) => { const ev = connectorEvent(line); if (ev?.type === 'koppeln-fehler') fehler = ev.meldung; });
      const exitCode = await new Promise((resolve) => {
        proc.on('error', () => resolve(1));
        proc.on('exit', (c2) => resolve(c2 ?? 1));
      });
      if (exitCode !== 0 || !readConfig()) {
        const text = `Koppeln fehlgeschlagen: ${fehler ?? 'unbekannter Fehler'}`;
        set(readConfig() ? 'startet' : 'aus', text);
        if (readConfig() && !readPrefs().pausiert) void start();
        return { ok: false, meldung: text, status: snapshot() };
      }

      writePrefs({ ...readPrefs(), pausiert: false });
      failures = 0;
      // Paired just now: the app's own tools are set up at once, not only at the next start of the app
      if (eigeneLaufzeit()) void o.laufzeit.einrichten?.();
      await start();
      try { o.onGekoppelt?.(); } catch { /* optional */ }
      return { ok: true, status: snapshot() };
    } finally {
      pairing = null;
      fertig();
    }
  };

  /**
   * Forget the pairing: first in the app (the token that proves which computer this is lies only in the config), then
   * here. Without a confirmation of the app it is unpaired here anyway, and the person learns where to remove it.
   */
  const entkoppelnJetzt = async () => {
    await pairing;
    await starting;
    await stopChild();
    const cfg = readConfig();
    let inDerApp = true;
    if (cfg) {
      const origin = connectorOrigin(cfg.url, { allowed: o.allowedOrigins, isDev: o.isDev });
      inDerApp = Boolean(origin) && await geraetAbmelden({ origin, token: readToken(), fetchImpl: o.fetch, log, timeoutMs: o.unpairTimeoutMs });
    }
    try { fs.rmSync(files.config, { force: true }); } catch { /* ignore */ }
    writePrefs({ ...readPrefs(), pausiert: false });
    set('aus', inDerApp ? null : MELDUNG.entkoppeltNurHier);
    if (!inDerApp) { try { o.onHinweis?.(MELDUNG.entkoppeltNurHier); } catch { /* optional */ } }
    return snapshot();
  };
  const entkoppeln = () => {
    unpairing ??= entkoppelnJetzt().finally(() => { unpairing = null; });
    return unpairing;
  };

  return {
    files,
    async status({ frisch = false } = {}) {
      await checkClaude(frisch);
      return snapshot();
    },
    koppeln,
    anmelden,
    /** Second app start with Anthropic's page as argument: open it from here, only while a sign-in waits. */
    anmeldeseiteAnnehmen(url) {
      if (!login || !url || anmeldeAdresse([url]) !== url) return false;
      login.url = url;
      log('Anmeldeseite geöffnet');
      try { o.openExternal?.(url); } catch { /* browser missing */ }
      set(zustand, meldung);
      return true;
    },
    /** «Seite nochmals öffnen» — the URL never goes to the page, only to the system browser. */
    anmeldeseiteOeffnen() {
      if (!login || !login.url) return false;
      try { o.openExternal?.(login.url); } catch { /* browser missing */ }
      return true;
    },
    anmeldenAbbrechen() {
      if (login) login.abbrechen();
      return snapshot();
    },
    async starten() {
      writePrefs({ ...readPrefs(), pausiert: false });
      failures = 0;
      await start();
      return snapshot();
    },
    async stoppen() {
      writePrefs({ ...readPrefs(), pausiert: true });
      await starting;
      await stopChild();
      set(readConfig() ? 'gestoppt' : 'aus');
      return snapshot();
    },
    entkoppeln,
    /**
     * A tool of laufzeit.js became ready (or failed): the card learns it, and the connector gets the new paths. A
     * connector that runs without them restarts at once only where it cannot be serving a turn yet (no Claude Code, no
     * Codex on this computer); otherwise the paths come with its next start, so no running turn is cut off.
     */
    laufzeitGeaendert() {
      try { o.onChange?.(snapshot()); } catch { /* window gone */ }
      if (shuttingDown || pairing || unpairing || starting || restartTimer || !readConfig() || readPrefs().pausiert) return;
      if (!child) { void start(); return; }
      if (JSON.stringify(laufzeitUmgebung()) === gestartetMit) return;
      if (claude.gefunden || codexInstalled(baseEnv, platform, o.home)) return;
      log('Werkzeuge für diesen Computer bereit: Connector neu gestartet');
      void (async () => { await stopChild(); failures = 0; await start(); })();
    },
    /** Is this computer paired (config written)? The app sets up the agent's tools only then (laufzeit.js). */
    gekoppelt: () => Boolean(readConfig()),
    /** App start: run again if this computer is paired and the person did not stop it. */
    autostart() {
      if (readConfig() && !readPrefs().pausiert) void start();
      else if (readConfig()) set('gestoppt');
    },
    /** App quit: synchronous, so the installer of an update never finds a running connector. */
    shutdown() {
      shuttingDown = true;
      if (login) login.abbrechen();
      clearTimeout(restartTimer);
      clearTimeout(healthyTimer);
      killTree(child);
      child = null;
    },
  };
}

module.exports = {
  CLAUDE_INSTALL_URL,
  HOST_SCRIPT,
  LAUFZEIT_NAMEN,
  SIGNATUR_SCHLUESSEL,
  anmeldeAdresse,
  anmeldungGeklappt,
  claudeEnv,
  claudeLoginArgs,
  codexInstalled,
  claudeSearchDirs,
  computerAnschliessen,
  connectorEnv,
  connectorEvent,
  connectorOrigin,
  createConnectorHost,
  fassung,
  geraetAbmelden,
  isPairingCode,
  looksLikeConnector,
  parseAuthStatus,
  resolveClaudeBin,
  restartDelay,
  signaturGueltig,
};
