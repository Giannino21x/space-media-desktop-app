// electron-builder config for the installer probe (laufzeit-probe.yml, job «installer»): a test build that can never
// meet the real app on a computer. Own appId, product and package name (so its own folders in %LOCALAPPDATA% and
// %APPDATA%), own installer name, own link scheme (space-engine-test://, einladung.js), updates from a local server
// only. No signing, no secrets.
// Use: npx electron-builder --win --config .github/laufzeit-probe/testbau.cjs --publish never
// with TESTBAU_VERSION (the version to build) and TESTBAU_AUS (absolute output folder).
const pkg = require('../../package.json');

const NAME = 'SPACE Engine Test';
const name = 'space-engine-test';
const b = JSON.parse(JSON.stringify(pkg.build));

module.exports = {
  ...b,
  appId: 'ch.space-media.app.test',
  productName: NAME,
  executableName: NAME,
  extraMetadata: { name, version: process.env.TESTBAU_VERSION },
  protocols: [{ name: 'SPACE Engine Test', schemes: [name] }],
  directories: { ...b.directories, output: process.env.TESTBAU_AUS },
  mac: { ...b.mac, extendInfo: { ...b.mac.extendInfo, CFBundleDisplayName: NAME } },
  win: { ...b.win, artifactName: 'SPACE-Engine-Test-Setup-${version}.${ext}' },
  nsis: { ...b.nsis, shortcutName: NAME },
  publish: [{ provider: 'generic', url: 'http://127.0.0.1:8765/' }],
};
