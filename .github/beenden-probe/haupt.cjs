// Quit probe: asks the app's main process over Node's inspector (started with --inspect=<port>), GitHub machines only.
// Use: node haupt.cjs <port> bereit|fenster|ohne-insel|banner|beenden [seconds to wait]
//   bereit      app window, island, pill and pet are there (Mac: the app window); notes every quit event from here on
//   fenster     every window with its title, whether it can be closed and is visible, and the quit events so far
//   ohne-insel  destroys the windows that cannot be closed (the cause's counter-check on the released version)
//   banner      waits for the update banner and prints its text
//   beenden     app.quit()
const [port, was, frist = '90'] = process.argv.slice(2);
const E = "const r = (n) => process.mainModule.require(n); const { app, BrowserWindow } = r('electron'); const alle = BrowserWindow.getAllWindows();"
  + "const haupt = alle.find((w) => w.webContents.getURL().startsWith('https://app.space-media.ch'));";
const TEILE = {
  bereit: "if (!haupt || haupt.webContents.isLoading() || (process.platform === 'win32' && alle.filter((w) => !w.isClosable()).length < 3)) return '';"
    + "if (!globalThis.__probe) { globalThis.__probe = []; for (const n of ['before-quit', 'window-all-closed', 'will-quit', 'quit']) app.on(n, () => globalThis.__probe.push(n)); } return `bereit ${app.getVersion()}`;",
  fenster: "return { ereignisse: globalThis.__probe || [], fenster: alle.map((w) => ({ titel: w.getTitle(), schliessbar: w.isClosable(), sichtbar: w.isVisible() })) };",
  'ohne-insel': "const weg = alle.filter((w) => !w.isClosable()); const t = weg.map((w) => w.getTitle()); weg.forEach((w) => w.destroy()); return `zerstört: ${t.join(', ')}`;",
  banner: "return haupt ? await haupt.webContents.executeJavaScript(\"(document.getElementById('space-update-banner') || {}).innerText || ''\") : '';",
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
      setTimeout(() => nein(new Error('no answer')), 30_000);
    });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => { ${E} ${TEILE[was]} })()`, awaitPromise: true, returnByValue: true } }));
    const m = await antwort;
    if (m.error || m.result.exceptionDetails) throw new Error(JSON.stringify(m.error || m.result.exceptionDetails).slice(0, 600));
    return m.result.result.value;
  } finally { ws.close(); }
}
(async () => {
  if (!TEILE[was]) throw new Error(`unknown: ${was}`);
  const ende = Date.now() + Number(frist) * 1000;
  let fehler;
  do {
    try {
      const v = await einmal();
      if (v) { console.log(typeof v === 'string' ? v.replace(/\s+/g, ' ') : JSON.stringify(v)); process.exit(0); }
      fehler = new Error('empty');
    } catch (e) { fehler = e; }
    await warten(1000);
  } while (Date.now() < ende);
  console.error(`haupt.cjs ${was}: ${fehler && fehler.message}`);
  process.exit(1);
})();
