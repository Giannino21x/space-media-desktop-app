// Talks to the Windows helper (steuern/helfer/SpaceComputer.cs): one process, one JSON line per request and answer.
// It starts with the first request and ends at once with `beenden()` — that is the stop: what has not left the process
// never happens. Answers carry the screen: they are never logged and never put into an error.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const MAX_ANTWORT = 32 * 1024 * 1024;
const MAX_FEHLSTARTS = 3;
const FRIST_MS = 5000;
/**
 * Commands that take the person's keyboard, mouse or focus («druecken» too: Windows brings the window forward for it). Not
 * «setzen»: it takes no key and no mouse, but the window of the field becomes active (WM_ACTIVATE measured 24.12.2026 on a
 * test window, faelle-lauf.cjs). The helper refuses it for a window that is not in front, like «druecken».
 */
const ECHTE_EINGABE = new Set(['druecken', 'klicken', 'scrollen', 'tippen', 'taste', 'holen']);

/** A refusal with a code (`grund`), never with text of another app */
class HelferFehler extends Error {
  constructor(grund) { super(`Helfer: ${grund}`); this.name = 'HelferFehler'; this.grund = grund; }
}

/** Beside the archive in the installed app (signed there), from source where bauen.cjs puts it */
function helferPfad({ verpackt, ressourcen } = {}) {
  return verpackt ? path.join(ressourcen, 'steuern', 'space-computer.exe') : path.join(__dirname, 'helfer', 'bin', 'space-computer.exe');
}

/**
 * @param {object} o
 * @param {string} o.pfad
 * @param {number[] | (() => number[])} o.eigene  process ids whose windows the helper never touches (the app itself, all its processes)
 * @param {string[]} [o.nurFenster] window handles: the helper works with these only
 * @param {boolean} [o.nurMuster]   no real input (tests while a person works at the computer)
 * @param {boolean} [o.hinten]      «setzen» also behind other windows; probes on the invisible desktop, only with `nurFenster`
 */
function createHelfer({ pfad, eigene, nurFenster, nurMuster = false, hinten = false, start = spawn, da = fs.existsSync }) {
  let prozess = null;
  let naechste = 1;
  let fehlstarts = 0;

  function schluss(p, grund) {
    if (!p || p.zu) return;
    p.zu = true;
    if (prozess === p) prozess = null;
    if (!p.bereit && grund !== 'gestoppt') fehlstarts++;
    for (const w of p.offen.values()) { clearTimeout(w.uhr); w.nein(new HelferFehler(grund)); }
    p.offen.clear();
    try { p.kind.kill(); } catch { /* already gone */ }
  }

  function anfrage(p, befehl, angaben, ms) {
    return new Promise((ja, nein) => {
      const id = naechste++;
      // An app that does not answer blocks the whole helper: it goes, the next request starts a new one
      const uhr = setTimeout(() => schluss(p, 'zeit'), ms);
      p.offen.set(id, { ja, nein, uhr });
      try { p.kind.stdin.write(`${JSON.stringify({ ...angaben, befehl, id })}\n`); } catch { schluss(p, 'fehler'); }
    });
  }

  function oeffnen() {
    if (prozess) return prozess;
    if (fehlstarts >= MAX_FEHLSTARTS || !da(pfad)) throw new HelferFehler('fehlt');
    const wurzel = process.env.SystemRoot || 'C:\\Windows';
    // Nothing of the app's environment: the helper needs none of it
    const kind = start(pfad, [], { cwd: path.join(wurzel, 'System32'), env: { SystemRoot: wurzel, WINDIR: wurzel }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const p = { kind, offen: new Map(), bereit: false, zu: false, start: null };
    prozess = p;
    let stuecke = [];
    let laenge = 0;
    const weg = () => schluss(p, 'fehler');
    kind.on('error', weg);
    kind.on('exit', weg);
    kind.stdin.on('error', weg);
    kind.stdout.setEncoding('utf8');
    kind.stdout.on('data', (d) => {
      if (p.zu) return;
      laenge += d.length;
      if (laenge > MAX_ANTWORT) { weg(); return; }
      stuecke.push(d);
      if (!d.includes('\n')) return;
      const zeilen = stuecke.join('').split('\n');
      const rest = zeilen.pop();
      stuecke = [rest];
      laenge = rest.length;
      for (const z of zeilen) {
        let a;
        try { a = JSON.parse(z); } catch { weg(); return; }
        const w = p.offen.get(a.id);
        if (!w) continue;
        p.offen.delete(a.id);
        clearTimeout(w.uhr);
        if (a.ok === true) w.ja(a.wert); else w.nein(new HelferFehler(typeof a.grund === 'string' ? a.grund.slice(0, 40) : 'fehler'));
      }
    });
    p.start = (async () => {
      await anfrage(p, 'start', { eigene: typeof eigene === 'function' ? eigene() : eigene }, 15_000);
      if (nurFenster) await anfrage(p, 'begrenzen', { fenster: nurFenster.join(','), ...(hinten ? { hinten } : {}) }, FRIST_MS);
      p.bereit = true;
      fehlstarts = 0;
    })();
    p.start.catch(() => schluss(p, 'fehler'));
    return p;
  }

  return {
    async ruf(befehl, angaben = {}, ms = FRIST_MS) {
      if (nurMuster && ECHTE_EINGABE.has(befehl)) throw new HelferFehler('nur-muster');
      const p = oeffnen();
      await p.start;
      if (p.zu) throw new HelferFehler('gestoppt');
      return anfrage(p, befehl, angaben, ms);
    },
    beenden() { schluss(prozess, 'gestoppt'); },
    get laeuft() { return !!prozess; },
  };
}

module.exports = { ECHTE_EINGABE, HelferFehler, createHelfer, helferPfad };
