// node --test paket.test.js — what the packaged app needs must be in it. The tests run from source, so a file missing
// from build.files stays invisible here and stops the app at the first start after the update, before the updater runs:
// no window, no repair, every customer reinstalls by hand (nearly shipped with befehle-regeln.js in 1.0.13).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { builtinModules } = require('module');
const pkg = require('./package.json');

const einschluesse = pkg.build.files.filter((m) => !m.startsWith('!'));
const imPaket = (datei) => einschluesse.some((m) => m === datei || (m.endsWith('/**/*') && datei.startsWith(m.slice(0, -4))));

/** Every require() reachable from the entry files; relative ones as files, the others as package names. */
function erreichbar(start) {
  const dateien = new Set();
  const pakete = new Set();
  const offen = [...start];
  while (offen.length) {
    const datei = offen.pop();
    if (dateien.has(datei)) continue;
    dateien.add(datei);
    const text = fs.readFileSync(path.join(__dirname, datei), 'utf8');
    for (const [, ziel] of text.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      if (!ziel.startsWith('.')) { pakete.add(ziel); continue; }
      let rel = path.posix.normalize(path.posix.join(path.posix.dirname(datei), ziel));
      if (!path.posix.extname(rel)) rel += '.js';
      if (rel.endsWith('.js')) offen.push(rel);
    }
  }
  return { dateien, pakete };
}

const { dateien, pakete } = erreichbar([pkg.main, 'preload.js']);

test('every local file the app requires is in build.files', () => {
  assert.ok(dateien.size > 5);
  const fehlt = [...dateien].filter((d) => !imPaket(d));
  assert.deepEqual(fehlt, []);
});

test('every package the app requires ships with it', () => {
  const eingebaut = new Set([...builtinModules, 'electron']);
  const fehlt = [...pakete]
    .map((n) => n.replace(/^node:/, ''))
    .filter((n) => !eingebaut.has(n) && !eingebaut.has(n.split('/')[0]))
    .map((n) => (n.startsWith('@') ? n.split('/').slice(0, 2).join('/') : n.split('/')[0]))
    .filter((n) => !(pkg.dependencies && pkg.dependencies[n]));
  assert.deepEqual(fehlt, []);
});

test('the bridge has no way to run commands', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8'), /dateien:ausfuehren|ausfuehren\s*:\s*\(/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), /dateien:ausfuehren/);
});

test('a Windows build stops when the helper of «Computer steuern» is missing in the package', async () => {
  const os = require('os');
  const nachher = require(path.join(__dirname, pkg.build.afterPack));
  assert.equal(typeof require(path.join(__dirname, pkg.build.beforePack)), 'function');
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'space-paket-'));
  const ziel = path.join(appOutDir, 'resources', pkg.build.win.extraResources[0].to, 'space-computer.exe');
  try {
    await assert.rejects(nachher({ electronPlatformName: 'win32', appOutDir }), /im Paket fehlt/);
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, '');
    await assert.rejects(nachher({ electronPlatformName: 'win32', appOutDir }), /im Paket fehlt/);
    fs.writeFileSync(ziel, 'MZ');
    await nachher({ electronPlatformName: 'win32', appOutDir });
  } finally {
    fs.rmSync(appOutDir, { recursive: true, force: true });
  }
});

test('a package goes out only after the connector signature was checked on it', () => {
  for (const [name, mal] of [['build.yml', 2], ['windows-release.yml', 1], ['release-kandidat.yml', 1], ['mac-release.yml', 1]]) {
    const text = fs.readFileSync(path.join(__dirname, '.github', 'workflows', name), 'utf8').replace(/\r/g, '');
    const teile = text.split(/- uses: actions\/upload-artifact@|- name: An das Release haengen\n/);
    assert.equal(teile.length, mal + 1, name);
    for (const davor of teile.slice(0, -1)) assert.match(davor, /\n {8}run: (bash )?\.github\/signatur-probe\/(windows\.ps1|mac\.sh) dist\n\n {6}$/, name);
    // a red step stops the job: nothing ignores it, and no later step runs in spite of it
    assert.doesNotMatch(text, /continue-on-error|always\(\)|failure\(\)|cancelled\(\)/, name);
    assert.doesNotMatch(teile[0], /^ +(run: )?gh release|action-gh-release/m, name);
  }
});
