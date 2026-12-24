// electron-builder afterPack; the build config takes one hook, so the name on the Mac runs from here too
const macName = require('../../assets/mac-name.cjs');
const { nachher } = require('./paket.cjs');

module.exports = async (paket) => {
  await macName(paket);
  nachher(paket);
};
