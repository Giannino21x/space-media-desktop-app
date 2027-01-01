// node --test name.test.js — the app is called «SPACE Engine» since 21.12.2026; everything an installed app hangs on
// keeps its earlier name. Change one of these and customers get a second program, lose their sign-in or stop updating.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pkg = require('./package.json');
const b = pkg.build;

test('what a person reads is «SPACE Engine»', () => {
  assert.equal(b.productName, 'SPACE Engine'); // entry under «Apps», task manager, Mac menu, installer
  assert.equal(b.nsis.shortcutName, 'SPACE Engine');
  assert.equal(b.dmg.title, 'SPACE Engine ${version}');
  assert.match(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), /const APP_NAME = 'SPACE Engine';/);
});

test('what installation, data and update hang on stays word for word', () => {
  assert.equal(b.appId, 'ch.space-media.app'); // Windows: uninstall key and app user model id; Mac: bundle id, permissions
  assert.equal(pkg.name, 'space-media'); // install folder, %APPDATA%, Application Support, link scheme, update cache
  assert.equal(pkg.productName, undefined); // would change app.getName() and with it the data folder
  assert.equal(b.executableName, 'SPACE Media Engine'); // the .exe (autostart, taskbar pins) and the .app
  assert.equal(b.win.executableName, undefined);
  assert.equal(b.mac.executableName, undefined);
  assert.equal(b.nsis.guid, undefined);
  assert.equal(b.win.artifactName, 'SPACE-Media-Engine-Setup-${version}.${ext}'); // difference download from the version before
  assert.equal(b.mac.artifactName, 'SPACE-Media-Engine-${version}-${arch}.${ext}');
  assert.deepEqual(b.publish, { provider: 'github', owner: 'Giannino21x', repo: 'space-media-desktop-app' });
});

test('Mac: Finder shows the new name for the unchanged file name', async () => {
  const nachDemPacken = require(path.join(__dirname, b.afterPack));
  assert.deepEqual(b.mac.extendInfo, { CFBundleDisplayName: b.executableName, LSHasLocalizedDisplayName: true });
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mac-name-'));
  try {
    const res = path.join(tmp, 'SPACE Media Engine.app', 'Contents', 'Resources');
    for (const n of ['de.lproj', 'en.lproj', 'fr.lproj']) fs.mkdirSync(path.join(res, n), { recursive: true });
    const packager = { appInfo: { productFilename: b.executableName, productName: b.productName } };
    await nachDemPacken({ electronPlatformName: 'darwin', appOutDir: tmp, packager });
    for (const n of ['de.lproj', 'en.lproj', 'fr.lproj']) {
      const text = fs.readFileSync(path.join(res, n, 'InfoPlist.strings'), 'utf8');
      assert.equal(text, '"CFBundleDisplayName" = "SPACE Engine";\n'); // no CFBundleName: Electron finds its helpers by it
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('no visible text of the shell carries an earlier name', () => {
  const dateien = ['main.js', 'preload.js', 'update-text.js', 'dateien.js', 'herunterladen.js', 'laufzeit.js', 'lokal.js', 'connector.js',
    ...fs.readdirSync(path.join(__dirname, 'insel')).filter((n) => n.endsWith('.js') && !n.endsWith('.test.js')).map((n) => `insel/${n}`),
    ...fs.readdirSync(path.join(__dirname, 'insel/ui')).filter((n) => /\.(js|html)$/.test(n)).map((n) => `insel/ui/${n}`)];
  const funde = [];
  for (const d of dateien) {
    fs.readFileSync(path.join(__dirname, d), 'utf8').split('\n').forEach((z, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(z)) return;
      // The cookie of the web app that names the open company: a technical name, nobody reads it.
      if (/\bSME\b|Space Media Engine/i.test(z.replace("'sme-firma'", ''))) funde.push(`${d}:${i + 1} ${z.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(funde, []);
});
