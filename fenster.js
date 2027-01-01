// What may load in the app window. Only the app's own pages stay inside — exact origin, the same rule the bridges use
// (connectorOrigin): a prefix check let https://app.space-media.ch.evil.com and, in the packaged build,
// http://localhost into the frameless window. Everything else opens in the system browser. Pure, tested in
// fenster.test.js; main.js hangs the handlers on the window.

const { connectorOrigin } = require('./connector');

// A new window of the app's own origin (target="_blank", window.open) starts hidden (01.12.2026): a link to a file
// (export routes answer with Content-Disposition: attachment) never commits a page, and the window used to stay empty
// and white next to Electron's Save dialog. main.js kindFenster shows it once a real page commits, closes it when it
// only carried a download (herunterladen.js), and after a while if nothing came.
// plugins: Chromium's PDF viewer, for a PDF the server sends inline (without it the window stays grey and empty).
const KIND_FENSTER = Object.freeze({ show: false, autoHideMenuBar: true, webPreferences: Object.freeze({ plugins: true }) });

// window.open('') opens the window inside the click and sets the address after a fetch (chat attachments, company
// files): it reaches the handler as about:blank. It used to go to the system browser as an empty tab.
const leer = (url) => !url || url === 'about:blank';

/** A call from the page itself, never from a frame inside it (an embedded page has no bridge today, and gets none by accident) */
const vomHauptrahmen = (event) => !!event.senderFrame && !!event.sender && event.senderFrame === event.sender.mainFrame;

/** The app's own page a call comes from (its origin), else null: the origin of the asking frame, never of the page's arguments */
function seitenHerkunft(event, { allowed, isDev }) {
  return vomHauptrahmen(event) ? connectorOrigin(event.senderFrame.url, { allowed, isDev }) : null;
}

function fensterWache({ allowed, isDev, openExternal }) {
  const imFenster = (url) => connectorOrigin(url, { allowed, isDev }) !== null;
  return {
    imFenster,
    // webContents.setWindowOpenHandler
    oeffnen({ url }) {
      if (imFenster(url) || leer(url)) return { action: 'allow', overrideBrowserWindowOptions: KIND_FENSTER };
      openExternal(url);
      return { action: 'deny' };
    },
    // webContents 'will-navigate'
    navigieren(event, url) {
      if (imFenster(url)) return;
      event.preventDefault();
      openExternal(url);
    },
  };
}

// Windows groups taskbar buttons and finds name and symbol through this ID: it takes the Start menu shortcut that
// carries it. A dev run (`npm run dev`, plain electron.exe) under the same ID let a shortcut to electron.exe claim it
// once — then the installed app showed «Electron» with the Electron symbol. Dev runs get their own ID.
const APP_ID = 'ch.space-media.app';
function appModelId(isPackaged) {
  return isPackaged ? APP_ID : `${APP_ID}.dev`;
}

/**
 * Brings the app window to a path of the app: without a reload when its page is the app at `adresse`, else that address is loaded.
 * The app's old one may be signed in as somebody else, and a file or a sentence from the island is never handed to that page.
 * `sagen`: a sentence for the chat. It waits in the page's sessionStorage, which each address has for itself: from another
 * page a small file of the right address is opened first, to put it there.
 * The chat takes it from there when it sends it. Until then a later jump waits, at most `warteMs` from the moment the
 * jump with the sentence begins, whatever hangs; then that one gives way. Among jumps without a sentence the last wins.
 */
function createNavigieren({ fenster, adresse, warteMs = 10_000 }) {
  const { origin } = new URL(adresse);
  let nummer = 0;
  let kette = Promise.resolve(); // over when the last sentence is with the chat
  const legen = (sagen) => `if (location.origin === ${JSON.stringify(origin)}) sessionStorage.setItem('space-sagen-start', ${JSON.stringify(sagen)})`;
  const pause = (ms) => new Promise((ja) => { setTimeout(ja, ms); });

  /** The chat has taken the sentence, or the window shows a page that never will */
  async function angekommen(f) {
    for (const ende = Date.now() + warteMs; Date.now() < ende && !f.isDestroyed(); await pause(Math.min(100, warteMs))) {
      if (await f.webContents.executeJavaScript(`location.origin !== ${JSON.stringify(origin)} || !sessionStorage.getItem('space-sagen-start')`).catch(() => false)) return;
    }
  }

  /** → { laden } the page on its way, null = nothing to wait for */
  async function springen(ziel, satz, gilt) {
    const f = fenster();
    if (!f || f.isDestroyed() || !gilt()) return null;
    const wc = f.webContents;
    const sagen = satz ? JSON.stringify(satz) : null;
    let dort = false;
    try { dort = new URL(wc.getURL()).origin === origin; } catch { /* no page yet */ }
    if (dort) {
      const ok = await wc.executeJavaScript(`(function (p) {
        try { ${sagen ? legen(sagen) : ''} } catch (e) {}
        if (location.pathname + location.search === p) { window.dispatchEvent(new Event('insel:datei')); return; }
        if (window.next && window.next.router && typeof window.next.router.push === 'function') window.next.router.push(p);
        else location.assign(p);
      })(${JSON.stringify(ziel.pathname + ziel.search)})`).then(() => true, () => false);
      if (f.isDestroyed() || !gilt()) return null;
      if (ok) return { f };
    }
    if (sagen) {
      try {
        await f.loadURL(`${origin}/favicon.ico`);
        if (f.isDestroyed() || !gilt()) return null;
        await wc.executeJavaScript(legen(sagen));
      } catch { /* no net: the chat page says so itself */ }
      if (f.isDestroyed() || !gilt()) return null;
    }
    return { f, laden: f.loadURL(ziel.href).catch(() => { /* a redirect, or no net: the window shows it */ }) };
  }

  return async function navigieren(pfad, opts) {
    // Never glued together: «https://app…» + «@boese.tld» would be another host. «/x/..//boese.tld» is one for the page's router
    let ziel = null;
    try { ziel = new URL(pfad, origin); } catch { /* no path */ }
    if (!ziel || !/^\/[^\\]*$/.test(pfad) || ziel.origin !== origin || ziel.pathname.startsWith('//')) return;
    // The time it was said, not the one of the jump: that may wait, and somebody else may sign in meanwhile
    const satz = opts && opts.sagen ? { at: Date.now(), ...opts.sagen } : null;
    const diese = ++nummer;
    let vorbei = false;
    const dran = kette;
    const lauf = dran.then(() => springen(ziel, satz, () => diese === nummer || (!!satz && !vorbei)));
    if (satz) {
      const da = lauf.then(async (r) => { if (r) { await r.laden; await angekommen(r.f); } });
      kette = Promise.race([da, dran.then(() => pause(warteMs)).then(() => { vorbei = true; })]).catch(() => {});
    }
    const r = await lauf;
    if (r) await r.laden;
  };
}

module.exports = { createNavigieren, vomHauptrahmen, seitenHerkunft, APP_ID, KIND_FENSTER, appModelId, fensterWache };
