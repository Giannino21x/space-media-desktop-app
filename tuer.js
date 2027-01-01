// The one door from a page to the shell. Whoever registers a bridge says who may call, once for all of them, and a call from
// anybody else never reaches the code behind it. No other file listens by itself (tuer.test.js reads them all).

/**
 * @param {object} ipcMain                      Electron's
 * @param {(event: object) => any} darf         truthy = this caller may
 */
function createTuer(ipcMain, darf) {
  if (typeof darf !== 'function') throw new TypeError('createTuer: who may call?');
  const offen = [];
  return {
    on(kanal, fn) {
      const h = (event, ...args) => { if (darf(event)) fn(event, ...args); };
      ipcMain.on(kanal, h);
      offen.push(() => ipcMain.removeListener(kanal, h));
    },
    /** `nein`: what anybody else gets, null without it */
    handle(kanal, fn, nein = () => null) {
      ipcMain.handle(kanal, (event, ...args) => (darf(event) ? fn(event, ...args) : nein()));
      offen.push(() => ipcMain.removeHandler(kanal));
    },
    /** Everything registered here ends */
    zu() { for (const f of offen.splice(0)) f(); },
  };
}

module.exports = { createTuer };
