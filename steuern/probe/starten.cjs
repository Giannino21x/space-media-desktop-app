// The only way a probe starts another program: never with a console window. On Windows 11 such a window may be a terminal
// on the person's screen, also when the probe itself runs on the invisible desktop. steuern/probe.test.js holds it.
const kind = require('node:child_process');

const OHNE_FENSTER = { windowsHide: true };

module.exports = {
  starten: (programm, args = [], o = {}) => kind.spawn(programm, args, { ...o, ...OHNE_FENSTER }),
  ausfuehren: (programm, args = [], o = {}) => kind.execFileSync(programm, args, { ...o, ...OHNE_FENSTER }),
  abwarten: (programm, args = [], o = {}) => kind.spawnSync(programm, args, { ...o, ...OHNE_FENSTER }),
};
