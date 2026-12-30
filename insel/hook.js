// One global key and mouse hook for everything that listens (dictation in insel.js, stop and take-over in
// steuern/steuern.js): the library allows one per process, so it runs while at least one of them holds it.
const halter = new Set();

/** → { uIOhook, UiohookKey, loslassen }. Throws when the hook is not available here. */
function hookNehmen() {
  const { uIOhook, UiohookKey } = require('uiohook-napi');
  const ich = {};
  if (!halter.size) uIOhook.start();
  halter.add(ich);
  return {
    uIOhook,
    UiohookKey,
    loslassen() { if (halter.delete(ich) && !halter.size) uIOhook.stop(); },
  };
}

module.exports = { hookNehmen };
