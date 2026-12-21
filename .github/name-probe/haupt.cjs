// Name probe: asks the app's main process over Node's inspector (the app runs with --inspect=<port>), on GitHub
// machines only. Use: node haupt.cjs <port> saeen|autostart|zustand|kanal|quelle|banner|beenden [seconds to wait for the port]
//   saeen      leaves marks a person would leave: a cookie and a localStorage value in the app's session
//   autostart  «Mit Windows starten» as the tray menu switches it on
//   zustand    name, folders, window title, the marks, autostart, link: one JSON line
//   kanal      a real update check with the address the installed app carries
//   quelle     checks for an update on this machine (127.0.0.1:8765) without touching a file of the signed app
//   banner     waits for the update banner and prints its text
//   beenden    quits as «Beenden» in the tray does (a loaded update installs on quit)
const [port, was, frist = '90'] = process.argv.slice(2);
const E = "const r = (n) => process.mainModule.require(n); const { app, session, BrowserWindow } = r('electron');"
  + "const ses = session.fromPartition('persist:spaceapp'); const URL0 = 'https://app.space-media.ch';"
  + 'const fenster = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith(URL0));';
const TEILE = {
  saeen: "await ses.cookies.set({ url: URL0, name: 'probe82', value: 'bleibt', secure: true, httpOnly: true, expirationDate: Date.now() / 1000 + 86400 });"
    + "await fenster.webContents.executeJavaScript(\"localStorage.setItem('probe82', 'bleibt')\"); await ses.cookies.flushStore(); ses.flushStorageData(); await new Promise((f) => setTimeout(f, 1500)); return 'ok';",
  autostart: "app.setLoginItemSettings({ openAtLogin: true, args: ['--im-hintergrund'] }); return 'ok';",
  zustand: "const c = await ses.cookies.get({ url: URL0, name: 'probe82' });"
    + "return { name: app.getName(), version: app.getVersion(), exe: app.getPath('exe'), userData: app.getPath('userData'), titel: fenster && fenster.getTitle(),"
    + " adresse: fenster && fenster.webContents.getURL(), cookie: c[0] ? c[0].value : null, speicher: fenster ? await fenster.webContents.executeJavaScript(\"localStorage.getItem('probe82')\") : null,"
    + " autostart: app.getLoginItemSettings({ args: ['--im-hintergrund'] }).openAtLogin, link: app.isDefaultProtocolClient('space-media', process.execPath, ['--']) };",
  kanal: "const e = await r('electron-updater').autoUpdater.checkForUpdates(); return { gefunden: e.updateInfo.version, eigene: app.getVersion(), neuer: e.isUpdateAvailable };",
  quelle: "const u = r('electron-updater').autoUpdater; u.setFeedURL({ provider: 'generic', url: 'http://127.0.0.1:8765/' }); const e = await u.checkForUpdates(); return { gefunden: e.updateInfo.version, eigene: app.getVersion() };",
  banner: "return fenster ? await fenster.webContents.executeJavaScript(\"(document.getElementById('space-update-banner') || {}).innerText || ''\") : '';",
  beenden: "setTimeout(() => app.quit(), 300); return 'ok';",
};

const warten = (ms) => new Promise((f) => setTimeout(f, ms));
async function einmal() {
  const [ziel] = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) })).json();
  const ws = new WebSocket(ziel.webSocketDebuggerUrl);
  await new Promise((ok, nein) => { ws.addEventListener('open', ok); ws.addEventListener('error', () => nein(new Error('inspector'))); });
  try {
    const antwort = new Promise((ok, nein) => {
      ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id === 1) ok(m); });
      setTimeout(() => nein(new Error('no answer')), 60_000);
    });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => { ${E} ${TEILE[was]} })()`, awaitPromise: true, returnByValue: true } }));
    const m = await antwort;
    if (m.error || m.result.exceptionDetails) throw new Error(JSON.stringify(m.error || m.result.exceptionDetails.exception || m.result.exceptionDetails).slice(0, 600));
    return m.result.result.value;
  } finally { ws.close(); }
}

(async () => {
  if (!TEILE[was]) throw new Error(`unknown: ${was}`);
  const ende = Date.now() + Number(frist) * 1000;
  let fehler;
  while (Date.now() < ende) {
    try {
      const v = await einmal();
      if (v && !(was === 'zustand' && !v.titel)) { console.log(typeof v === 'string' ? v : JSON.stringify(v)); process.exit(0); }
      fehler = new Error(`empty: ${JSON.stringify(v)}`);
    } catch (e) { fehler = e; }
    await warten(1000);
  }
  console.error(`haupt.cjs ${was}: ${fehler && fehler.message}`);
  process.exit(1);
})();
