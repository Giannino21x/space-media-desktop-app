// What a run with real input needs to know about the computer it is on. Nothing here opens a window or presses anything.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ausfuehren } = require('./starten.cjs');

const still = (f) => { try { return f(); } catch { return null; } };

/** Where a program is installed: where Windows itself looks it up, else the usual folders; null = not here */
function programmPfad(exe) {
  for (const wurzel of ['HKCU', 'HKLM']) {
    const z = still(() => ausfuehren('reg', ['query', `${wurzel}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const p = z && /REG_(?:EXPAND_)?SZ\s+"?([^"\r\n]+?)"?\s*$/m.exec(z);
    const da = p && p[1].replace(/%([^%]+)%/g, (_g, n) => process.env[n] || '');
    if (da && fs.existsSync(da)) return da;
  }
  const in_ = { 'winword.exe': 'Microsoft Office\\root\\Office16', 'excel.exe': 'Microsoft Office\\root\\Office16', 'chrome.exe': 'Google\\Chrome\\Application', 'msedge.exe': 'Microsoft\\Edge\\Application' }[exe];
  const orte = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  return (in_ && orte.map((o) => path.join(o, in_, exe)).find((p) => fs.existsSync(p))) || null;
}

/** Names and sessions only, from Windows' own list → [{ name, pid, sitzung }] */
const prozesse = (csv) => csv.split(/\r?\n/).map((z) => /^"([^"]+)","(\d+)","[^"]*","(\d+)"/.exec(z)).filter(Boolean).map((m) => ({ name: m[1].toLowerCase(), pid: Number(m[2]), sitzung: Number(m[3]) }));

const SCHLIESSEN = [['space media engine.exe', 'SPACE (im Infobereich «Beenden»)'], ['notepad.exe', 'Editor'], ['winword.exe', 'Word'], ['excel.exe', 'Excel']];

/**
 * What stands in the way, and what the run will leave out. Pure.
 * @param {{ system: string, prozesse: object[], pid: number, bildschirme: { skala: number }[], da: Record<string, boolean>, ffmpeg: boolean }} o
 */
function beurteilen({ system, prozesse: alle, pid, bildschirme, da, ffmpeg }) {
  if (system !== 'win32') return { halt: ['Das ist kein Windows.'], fehlt: [] };
  const halt = [];
  const ich = alle.find((p) => p.pid === pid);
  const hier = alle.filter((p) => ich && p.sitzung === ich.sitzung);
  if (!hier.some((p) => p.name === 'explorer.exe')) halt.push('Dieser Befehl läuft nicht in der Sitzung mit dem Bildschirm der Person.');
  if (hier.some((p) => p.name === 'logonui.exe')) halt.push('Der Bildschirm ist gesperrt.');
  for (const [exe, name] of SCHLIESSEN) if (hier.some((p) => p.name === exe)) halt.push(`Noch offen, bitte schliessen: ${name}`);
  const fehlt = [];
  for (const [name, ok] of Object.entries(da)) if (!ok) fehlt.push(`${name} ist nicht installiert`);
  for (const [exe, name] of [['olk.exe', 'Das neue Outlook'], ['ms-teams.exe', 'Teams']]) if (!hier.some((p) => p.name === exe)) fehlt.push(`${name} ist nicht offen`);
  if (!bildschirme.length) halt.push('Kein Bildschirm gefunden.');
  for (const s of [100, 125]) if (!bildschirme.some((b) => Math.round(b.skala * 100) === s)) fehlt.push(`Kein Bildschirm steht auf ${s} %`);
  if (bildschirme.length < 2) fehlt.push('Kein zweiter Bildschirm');
  if (!ffmpeg) fehlt.push('ffmpeg fehlt, es gibt Bilder, aber keinen Film');
  return { halt, fehlt };
}

const RUHE_MS = 10 * 60_000;
/** The person's programs that have to stand open, by the name of their process */
const GAESTE = [['das neue Outlook', 'olk'], ['Teams', 'ms-teams']];
// SHQueryUserNotificationState: 5 = an ordinary desktop, 6 = the first hour of a new account. Everything else is a full screen, a game, a talk or nobody there
const DESKTOP = [5, 6];

/** Why the run may not start now, [] = it may. Pure. `lage`: nebenan.cjs lageDerPerson(GAESTE), null = Windows did not say */
function nochNicht(lage) {
  if (!lage) return ['Windows sagt nicht, ob jemand am Computer ist'];
  const gruende = [];
  if (!(lage.ruheMs >= RUHE_MS)) gruende.push('keine zehn Minuten ohne Maus und Tastatur');
  if (!DESKTOP.includes(lage.zustand)) gruende.push('ein Spiel, ein Vollbild oder ein gesperrter Bildschirm');
  GAESTE.forEach(([name], i) => { if (!(lage.offen[i] > 0)) gruende.push(`${name} steht nicht offen auf dem Bildschirm`); });
  return gruende;
}

function nachsehen(bildschirme) {
  return {
    system: process.platform, pid: process.pid, bildschirme,
    prozesse: prozesse(ausfuehren('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8', maxBuffer: 1 << 26 })),
    da: { Word: !!programmPfad('winword.exe'), Excel: !!programmPfad('excel.exe'), Chrome: !!programmPfad('chrome.exe'), Edge: !!programmPfad('msedge.exe') },
    ffmpeg: still(() => { ausfuehren('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; }) === true,
    windows: os.release(),
  };
}

module.exports = { GAESTE, RUHE_MS, beurteilen, nochNicht, nachsehen, programmPfad, prozesse };
