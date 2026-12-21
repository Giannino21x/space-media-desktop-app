// electron-builder config for the quit probe: the app's own build with its real identity, only version and output folder
// come from the environment. GitHub machines only (it would replace the real app). Never signed, never published.
const pkg = require('../../package.json');
const b = pkg.build;
if (!process.env.PROBE_VERSION || !process.env.PROBE_AUS) throw new Error('PROBE_VERSION and PROBE_AUS are needed');
module.exports = {
  ...b,
  extraMetadata: { version: process.env.PROBE_VERSION },
  directories: { ...b.directories, output: process.env.PROBE_AUS },
  mac: { ...b.mac, identity: null, notarize: false },
};
