// Quit probe: asks the app's main process over Node's inspector (started with --inspect=<port>), GitHub machines only.
// Use: node haupt.cjs <port> bereit|fenster|ohne-insel|banner|beenden|zaehler|zahlen|anmelden|angemeldet [seconds to wait]
//   bereit      app window, island, pill and pet are there (Mac: the app window); notes every quit event from here on
//   fenster     every window with its title, whether it can be closed and is visible, and the quit events so far
//   ohne-insel  destroys the windows that cannot be closed (the cause's counter-check on the released version)
//   banner      waits for the update banner and prints its text
//   beenden     app.quit()
//   zaehler     from here on: notes each request of the island to /api/profile and each state its windows get; lets the
//               app read only (every request but GET to our own address is refused, so nothing starts a model run)
//   zahlen      what was noted: seconds since «zaehler», status codes, no content
//   anmelden    signs in on the app's own sign-in page with PROBE_EMAIL and PROBE_PASSWORT (never printed)
//   angemeldet  waits until the island's windows know the sign-in, prints the seconds since the session cookie
const [port, was, frist = '90'] = process.argv.slice(2);
const ZUGANG = was === 'anmelden' ? { email: process.env.PROBE_EMAIL, passwort: process.env.PROBE_PASSWORT } : null;
if (ZUGANG && !(ZUGANG.email && ZUGANG.passwort)) { console.error('Zugang fehlt'); process.exit(1); }
const E = (ZUGANG ? `const ZUGANG = ${JSON.stringify(ZUGANG)};` : '') + "const r = (n) => process.mainModule.require(n); const { app, BrowserWindow } = r('electron'); const alle = BrowserWindow.getAllWindows();"
  + "const haupt = alle.find((w) => w.webContents.getURL().startsWith('https://app.space-media.ch'));";
const TEILE = {
  bereit: "if (!haupt || haupt.webContents.isLoading() || (process.platform === 'win32' && alle.filter((w) => !w.isClosable()).length < 3)) return '';"
    + "if (!globalThis.__probe) { globalThis.__probe = []; for (const n of ['before-quit', 'window-all-closed', 'will-quit', 'quit']) app.on(n, () => globalThis.__probe.push(n)); } return `bereit ${app.getVersion()}`;",
  fenster: "return { ereignisse: globalThis.__probe || [], fenster: alle.map((w) => ({ titel: w.getTitle(), schliessbar: w.isClosable(), sichtbar: w.isVisible() })) };",
  'ohne-insel': "const weg = alle.filter((w) => !w.isClosable()); const t = weg.map((w) => w.getTitle()); weg.forEach((w) => w.destroy()); return `zerstört: ${t.join(', ')}`;",
  banner: "return haupt ? await haupt.webContents.executeJavaScript(\"(document.getElementById('space-update-banner') || {}).innerText || ''\") : '';",
  zaehler: `if (globalThis.__zahl) return 'zählt schon';
    const s = r('electron').session.fromPartition('persist:spaceapp'); const z = globalThis.__zahl = { start: Date.now(), profil: [], verweigert: [] };
    const t = () => Math.round((Date.now() - z.start) / 100) / 10;
    const holen = s.fetch.bind(s);
    s.fetch = async (url, ...rest) => { const p = new URL(url).pathname; const e = p === '/api/profile' ? { s: t() } : null; if (e) z.profil.push(e); const a = await holen(url, ...rest); if (e) e.status = a.status; return a; };
    s.webRequest.onBeforeRequest({ urls: ['https://app.space-media.ch/*'] }, (d, weiter) => {
      const cancel = !['GET', 'HEAD', 'OPTIONS'].includes(d.method); if (cancel) z.verweigert.push(d.method); weiter({ cancel }); });
    s.cookies.on('changed', (_e, c, _g, weg) => { if (!weg && c.value && /^sb-.+-auth-token(\\.\\d+)?$/.test(c.name) && z.cookie === undefined) z.cookie = t(); });
    for (const w of alle.filter((w) => !w.isClosable())) { const senden = w.webContents.send.bind(w.webContents);
      w.webContents.send = (k, d) => { if (k === 'insel:lage' && d && d.angemeldet && z.insel === undefined) z.insel = t(); return senden(k, d); }; }
    return 'zählt';`,
  zahlen: `const z = globalThis.__zahl; return { sekunden: Math.round((Date.now() - z.start) / 1000), profil: z.profil, cookie: z.cookie, insel: z.insel, verweigert: z.verweigert.length, seite: haupt && new URL(haupt.webContents.getURL()).pathname === '/login' ? 'Anmeldung' : 'App' };`,
  anmelden: `if (!haupt || new URL(haupt.webContents.getURL()).pathname !== '/login') return '';
    return await haupt.webContents.executeJavaScript(\`(async () => {
      const da = async (f) => { for (let i = 0; i < 100; i++) { const e = f(); if (e) return e; await new Promise((r) => setTimeout(r, 100)); } throw new Error('Feld fehlt'); };
      const setzen = (e, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); };
      const mail = await da(() => document.querySelector('#email:not([disabled])')); setzen(mail, \${JSON.stringify(ZUGANG.email)}); mail.form.requestSubmit();
      const pw = await da(() => { const e = document.querySelector('#password:not([disabled])'); return e && e.offsetParent ? e : null; }); setzen(pw, \${JSON.stringify(ZUGANG.passwort)}); pw.form.requestSubmit();
      return 'abgeschickt'; })()\`);`,
  angemeldet: `const z = globalThis.__zahl; return z.insel === undefined || z.cookie === undefined || (haupt && new URL(haupt.webContents.getURL()).pathname === '/login') ? '' : { cookie: z.cookie, insel: z.insel, sekunden: Math.round((z.insel - z.cookie) * 10) / 10 };`,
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
