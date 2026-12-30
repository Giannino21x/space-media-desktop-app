// Opens one of the fixed apps (APPS in regeln.js). A program is looked up first: Windows' own «cannot find» box would
// stand on the person's screen, where the bot must answer in the chat instead.

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path').win32; // Windows only, and its tests run on every system

/** Where Windows registered an installed program («App Paths»), or null */
function ausRegister(name, ausfuehren = execFile, wurzel = process.env.SystemRoot || 'C:\\Windows') {
  const reg = path.join(wurzel, 'System32', 'reg.exe');
  const fragen = (zweig) => new Promise((r) => {
    ausfuehren(reg, ['query', `${zweig}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${name}`, '/ve'], { windowsHide: true, timeout: 3000 }, (err, aus) => {
      const m = err ? null : /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(String(aus));
      r(m ? m[1].replace(/^"|"$/g, '') : null);
    });
  });
  return fragen('HKCU').then((p) => p || fragen('HKLM'));
}

function createStarter({ shell, da = fs.existsSync, register = ausRegister, umgebung = process.env }) {
  return async ({ ziel }) => {
    if (/^[a-z][a-z-]+:/i.test(ziel)) { await shell.openExternal(ziel); return; }
    const wurzel = umgebung.SystemRoot || 'C:\\Windows';
    const orte = [path.join(wurzel, 'System32', ziel), path.join(wurzel, ziel), umgebung.LOCALAPPDATA && path.join(umgebung.LOCALAPPDATA, 'Microsoft', 'WindowsApps', ziel)].filter(Boolean);
    const pfad = orte.find((o) => da(o)) || await register(ziel);
    if (!pfad || await shell.openPath(pfad)) throw new Error('nicht installiert');
  };
}

module.exports = { ausRegister, createStarter };
