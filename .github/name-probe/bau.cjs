// electron-builder config for the name probe: the app's own build config with its real identity (appId, folders, file
// names), only the version and the output folder come from the environment. For GitHub machines only: on a computer with
// the real app this build would replace it. NAME_OHNE_FEST=1 leaves the fixed file name out (counter-check: that build
// must fail the probe). Never signed, never published.
const pkg = require('../../package.json');
const b = JSON.parse(JSON.stringify(pkg.build));
if (!process.env.NAME_BAU_VERSION || !process.env.NAME_BAU_AUS) throw new Error('NAME_BAU_VERSION and NAME_BAU_AUS are needed');
if (process.env.NAME_OHNE_FEST) {
  delete b.executableName;
  delete b.afterPack;
  delete b.mac.extendInfo;
}
module.exports = {
  ...b,
  extraMetadata: { version: process.env.NAME_BAU_VERSION },
  directories: { ...b.directories, output: process.env.NAME_BAU_AUS },
  mac: { ...b.mac, identity: null, notarize: false },
};
