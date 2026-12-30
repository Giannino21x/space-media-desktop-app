// electron-builder hooks (package.json → build): every Windows build brings its own helper, whichever workflow or script
// starts it, and stops without it. electron-builder itself only warns when a file of extraResources is missing, and the
// installed app would have a switch without anything behind it.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { helferPfad } = require('../helfer');

function vorher({ electronPlatformName }) {
  if (electronPlatformName === 'win32') execFileSync(process.execPath, [path.join(__dirname, 'bauen.cjs')], { stdio: 'inherit' });
}

function nachher({ electronPlatformName, appOutDir }) {
  if (electronPlatformName !== 'win32') return;
  const ziel = helferPfad({ verpackt: true, ressourcen: path.join(appOutDir, 'resources') });
  if (!fs.existsSync(ziel) || fs.statSync(ziel).size === 0) throw new Error(`«Computer steuern»: im Paket fehlt ${ziel}`);
}

module.exports = { vorher, nachher };
