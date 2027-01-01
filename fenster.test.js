// node --test fenster.test.js — what may load in the app window (fenster.js, no Electron needed)

const test = require('node:test');
const assert = require('node:assert/strict');
const { APP_ID, KIND_FENSTER, appModelId, createNavigieren, fensterWache, seitenHerkunft, vomHauptrahmen } = require('./fenster');

const APP = ['https://app.space-media.ch', 'https://space-media-app.vercel.app'];

function wache(isDev) {
  const extern = [];
  return { extern, ...fensterWache({ allowed: APP, isDev, openExternal: (url) => extern.push(url) }) };
}

test('imFenster: only the exact app origins', () => {
  const { imFenster } = wache(false);
  assert.equal(imFenster('https://app.space-media.ch/chat'), true);
  assert.equal(imFenster('https://app.space-media.ch'), true);
  assert.equal(imFenster('https://app.space-media.ch:443/settings?tab=abo'), true);
  assert.equal(imFenster('https://APP.Space-Media.ch/login'), true);
  assert.equal(imFenster('https://space-media-app.vercel.app/login'), true);
  // Prefix tricks the old startsWith check let through
  assert.equal(imFenster('https://app.space-media.ch.evil.com/login'), false);
  assert.equal(imFenster('https://app.space-media.chX/'), false);
  assert.equal(imFenster('https://space-media-app.vercel.app.evil.com/'), false);
  assert.equal(imFenster('https://app.space-media.ch@evil.com/'), false);
  assert.equal(imFenster('https://app.space-media.ch:8443/'), false);
  assert.equal(imFenster('http://app.space-media.ch/'), false);
  assert.equal(imFenster('https://evil.com/?r=https://app.space-media.ch'), false);
  assert.equal(imFenster('about:blank'), false);
  assert.equal(imFenster('javascript:alert(1)'), false);
  assert.equal(imFenster('file:///C:/Windows/win.ini'), false);
  assert.equal(imFenster(''), false);
});

test('imFenster: localhost only with --dev', () => {
  assert.equal(wache(false).imFenster('http://localhost:3000/chat'), false);
  assert.equal(wache(false).imFenster('http://127.0.0.1:3000/'), false);
  const dev = wache(true);
  assert.equal(dev.imFenster('http://localhost:3000/chat'), true);
  assert.equal(dev.imFenster('http://localhost:3100/'), true);
  assert.equal(dev.imFenster('http://127.0.0.1:3000/'), true);
  assert.equal(dev.imFenster('https://app.space-media.ch/chat'), true);
  assert.equal(dev.imFenster('http://localhost.evil.com/'), false);
  assert.equal(dev.imFenster('http://localhost:3000@evil.com/'), false);
});

test('oeffnen (window.open): app pages get a window, the rest goes to the system browser', () => {
  const w = wache(false);
  // Hidden until a real page commits (main.js kindFenster): a link to a download never shows an empty window
  const versteckt = { action: 'allow', overrideBrowserWindowOptions: KIND_FENSTER };
  assert.equal(KIND_FENSTER.show, false);
  assert.equal(KIND_FENSTER.webPreferences.plugins, true);
  assert.deepEqual(w.oeffnen({ url: 'https://app.space-media.ch/api/mcp/download?id=1' }), versteckt);
  assert.deepEqual(w.oeffnen({ url: 'https://app.space-media.ch/api/meetings/m1/export?format=pdf' }), versteckt);
  // window.open('') (opened in the click, address set after a fetch): a hidden window of the app, not the system browser
  assert.deepEqual(w.oeffnen({ url: 'about:blank' }), versteckt);
  assert.deepEqual(w.oeffnen({ url: '' }), versteckt);
  assert.deepEqual(w.extern, []);
  assert.deepEqual(w.oeffnen({ url: 'https://app.space-media.ch.evil.com/' }), { action: 'deny' });
  assert.deepEqual(w.oeffnen({ url: 'http://localhost:3000/' }), { action: 'deny' });
  assert.deepEqual(w.oeffnen({ url: 'https://unsubscribe.example.com/u?x=1' }), { action: 'deny' });
  assert.deepEqual(w.extern, ['https://app.space-media.ch.evil.com/', 'http://localhost:3000/', 'https://unsubscribe.example.com/u?x=1']);
});

test('navigieren (will-navigate): sign-in, OAuth and payment hosts leave the window, the way back stays in it', () => {
  const w = wache(false);
  const nav = (url) => {
    let verhindert = false;
    w.navigieren({ preventDefault: () => { verhindert = true; } }, url);
    return verhindert;
  };
  // The app itself: login, mail confirmation, OAuth return (Composio/GitHub), Stripe return, legacy host
  assert.equal(nav('https://app.space-media.ch/login'), false);
  assert.equal(nav('https://app.space-media.ch/auth/confirm?token_hash=x&type=signup&next=/'), false);
  assert.equal(nav('https://app.space-media.ch/api/mcp/callback?app=gmail&status=success'), false);
  assert.equal(nav('https://app.space-media.ch/settings?tab=abo&kasse=ok'), false);
  assert.equal(nav('https://space-media-app.vercel.app/chat'), false);
  assert.deepEqual(w.extern, []);
  // Out to the system browser, as before: Stripe Checkout/portal, Composio and provider OAuth, GitHub
  const extern = [
    'https://checkout.stripe.com/c/pay/cs_test_x',
    'https://billing.stripe.com/p/session/x',
    'https://backend.composio.dev/api/v3/s/x',
    'https://accounts.google.com/o/oauth2/v2/auth?client_id=x',
    'https://github.com/login/oauth/authorize?client_id=x',
    'https://app.space-media.ch.evil.com/login',
    'http://localhost:3000/',
  ];
  for (const url of extern) assert.equal(nav(url), true, url);
  assert.deepEqual(w.extern, extern);
});

test('app ID: the installed app keeps its ID, dev runs never share it', () => {
  assert.equal(appModelId(true), APP_ID);
  assert.equal(APP_ID, 'ch.space-media.app'); // the installer's shortcut and every notification hang on it
  assert.notEqual(appModelId(false), APP_ID);
});

test('vomHauptrahmen: the page itself, never a frame in it or one that is gone', () => {
  const mainFrame = {};
  assert.equal(vomHauptrahmen({ sender: { mainFrame }, senderFrame: mainFrame }), true);
  assert.equal(vomHauptrahmen({ sender: { mainFrame }, senderFrame: {} }), false);
  assert.equal(vomHauptrahmen({ sender: { mainFrame }, senderFrame: null }), false);
  assert.equal(vomHauptrahmen({ sender: {}, senderFrame: undefined }), false);
});

test('seitenHerkunft: the app\'s own page in its main frame, nobody else', () => {
  const regel = { allowed: ['https://app.space-media.ch'], isDev: false };
  const von = (url, mehr) => { const rahmen = { url }; return { sender: { mainFrame: rahmen }, senderFrame: rahmen, ...mehr }; };
  assert.equal(seitenHerkunft(von('https://app.space-media.ch/chat'), regel), 'https://app.space-media.ch');
  assert.equal(seitenHerkunft(von('https://app.space-media.ch/chat', { senderFrame: { url: 'https://app.space-media.ch/chat' } }), regel), null, 'a frame inside it, even of the same origin');
  assert.equal(seitenHerkunft(von('https://app.space-media.ch/chat', { senderFrame: null }), regel), null);
  for (const url of ['https://app.space-media.ch.evil.com/', 'http://localhost:3000/', 'about:blank', 'file:///C:/x.html']) assert.equal(seitenHerkunft(von(url), regel), null, url);
});

/** The app window at `url`; its pages run what the shell gives them, each address with a sessionStorage of its own */
function appFenster(url) {
  const vm = require('node:vm');
  const speicher = {}; const geladen = []; const pfade = []; const ereignisse = [];
  const f = {
    url, geht: true, weg: false, isDestroyed: () => f.weg,
    webContents: {
      getURL: () => f.url,
      async executeJavaScript(code) {
        if (!f.geht) throw new Error('no page');
        const u = new URL(f.url); const s = speicher[u.origin] ||= {};
        return vm.runInNewContext(code, { location: { origin: u.origin, pathname: u.pathname, search: u.search }, sessionStorage: { setItem: (k, v) => { s[k] = v; }, getItem: (k) => s[k] ?? null }, Event, window: { next: { router: { push: (p) => pfade.push(p) } }, dispatchEvent: (e) => ereignisse.push(e.type) } });
      },
    },
    async loadURL(z) { geladen.push(z); await null; f.url = z; },
  };
  const satz = (o = APP[0]) => { const w = speicher[o] && speicher[o]['space-sagen-start']; if (!w) return null; assert.equal(JSON.parse(w).botId, 'bot-7'); return JSON.parse(w).text; };
  const senden = () => { delete speicher[APP[0]]['space-sagen-start']; }; // what the chat does when the sentence goes out
  return { f, geladen, pfade, ereignisse, satz, senden, navigieren: createNavigieren({ fenster: () => f, adresse: APP[0], warteMs: 60 }) };
}
const SAGEN = { sagen: { botId: 'bot-7', text: 'Was steht «heute» an?' } };

test('to a path of the app: its page goes there itself, with the sentence', async () => {
  const a = appFenster(`${APP[0]}/dateien`);
  await a.navigieren('/chat?sagen=1', SAGEN);
  assert.deepEqual([a.pfade, a.geladen, a.satz()], [['/chat?sagen=1'], [], SAGEN.sagen.text]);
  a.f.url = `${APP[0]}/chat`;
  await a.navigieren('/chat');
  assert.deepEqual([a.pfade.length, a.ereignisse], [1, ['insel:datei']], 'already there: it is told of the file');
});

test('the window stands at the old address, elsewhere or nowhere: the right one is loaded, the sentence is there first and never in the other page', async () => {
  for (const url of [`${APP[1]}/chat`, 'https://app.space-media.ch.evil.com/chat', '']) {
    const a = appFenster(url);
    await a.navigieren('/chat');
    assert.deepEqual([a.geladen, a.pfade, a.ereignisse], [[`${APP[0]}/chat`], [], []], url);
    const b = appFenster(url);
    const laden = b.f.loadURL;
    b.f.loadURL = async (z) => { if (z.endsWith('sagen=1')) assert.equal(b.satz(), SAGEN.sagen.text, 'before the chat loads'); return laden(z); };
    await b.navigieren('/chat?sagen=1', SAGEN);
    assert.deepEqual(b.geladen, [`${APP[0]}/favicon.ico`, `${APP[0]}/chat?sagen=1`], url);
    assert.equal(b.satz(APP[1]), null);
  }
});

test('the page does not answer: loaded, the sentence still comes along; no window, nothing', async () => {
  const a = appFenster(`${APP[0]}/x`);
  const laden = a.f.loadURL;
  a.f.geht = false;
  a.f.loadURL = async (z) => { a.f.geht = true; return laden(z); };
  await a.navigieren('/chat?sagen=1', SAGEN);
  assert.deepEqual([a.geladen.at(-1), a.satz()], [`${APP[0]}/chat?sagen=1`, SAGEN.sagen.text]);
  const b = appFenster(`${APP[1]}/x`);
  // The small file leads somewhere else: nothing is left there
  const c = appFenster('');
  const dorthin = c.f.loadURL;
  c.f.loadURL = async (z) => { await dorthin(z); if (z.endsWith('.ico')) c.f.url = `${APP[1]}/login`; };
  await c.navigieren('/chat?sagen=1', SAGEN);
  assert.equal(c.satz(APP[1]), null);
  b.f.weg = true;
  const n = b.geladen.length;
  await b.navigieren('/chat');
  assert.equal(b.geladen.length, n);
});

test('only a path of the app, whatever it is glued to', async () => {
  for (const pfad of ['@boese.tld', '.boese.tld', ':80@boese.tld/x', '//boese.tld', '/x/..//boese.tld', '/.//boese.tld', '/x/%2e%2e//boese.tld', '/x/..\\/boese.tld', '/x\\y', '/\\boese.tld', '/\t/boese.tld', 'https://boese.tld/', 'javascript:1', '', null, undefined]) {
    for (const url of ['', `${APP[0]}/x`]) {
      const a = appFenster(url);
      await a.navigieren(pfad, SAGEN);
      assert.deepEqual([a.geladen, a.pfade, a.satz()], [[], [], null], String(pfad));
    }
  }
  const a = appFenster('');
  await a.navigieren('/@boese.tld?x=1');
  assert.deepEqual(a.geladen, [`${APP[0]}/@boese.tld?x=1`]);
});

test('a jump while a sentence is on its way waits until the chat has sent it, from either address', { timeout: 5000 }, async () => {
  for (const url of [`${APP[1]}/x`, `${APP[0]}/x`]) {
    const a = appFenster(url);
    const wege = [];
    const laden = a.f.loadURL;
    a.f.loadURL = (z) => { wege.push(new URL(z).pathname); return laden(z); };
    a.pfade.push = (p) => { wege.push(p); return 0; };
    const zwei = { sagen: { botId: 'bot-7', text: 'Zwei' } };
    const alle = [a.navigieren('/chat?sagen=1', SAGEN), a.navigieren('/team'), a.navigieren('/chat?sagen=1', zwei), a.navigieren('/heute'), a.navigieren('/settings')];
    await alle[0];
    assert.equal(a.satz(), SAGEN.sagen.text, url);
    const bis = wege.length;
    await new Promise((ja) => { setTimeout(ja, 20); });
    assert.equal(wege.length, bis, 'nobody goes on while it waits');
    a.senden();
    await alle[2];
    assert.equal(a.satz(), 'Zwei');
    a.senden();
    await Promise.all(alle);
    assert.equal(wege.at(-1), '/settings');
    assert.ok(!wege.includes('/team') && !wege.includes('/heute'), 'without a sentence the last one wins');
  }
});

test('a sentence carries the time it was said, also when its jump had to wait for the one before', { timeout: 5000 }, async () => {
  for (const url of [`${APP[1]}/x`, `${APP[0]}/x`]) {
    const a = appFenster(url);
    const zeiten = [];
    const { executeJavaScript } = a.f.webContents;
    a.f.webContents.executeJavaScript = (c) => { const m = /\\"at\\":(\d+)/.exec(c); if (m) zeiten.push(Number(m[1])); return executeJavaScript(c); };
    const eins = a.navigieren('/chat?sagen=1', SAGEN);
    const gesagt = Date.now();
    const zwei = a.navigieren('/chat?sagen=1', { sagen: { botId: 'bot-7', text: 'Zwei' } });
    await eins;
    await new Promise((ja) => { setTimeout(ja, 30); });
    a.senden();
    await zwei;
    assert.equal(a.satz(), 'Zwei');
    assert.ok(zeiten.at(-1) - gesagt < 20, `${url}: ${zeiten.at(-1) - gesagt} ms younger than it is`);
    a.senden();
    // the island waited itself before (a page that was loading): its time counts
    await a.navigieren('/chat?sagen=1', { sagen: { botId: 'bot-7', text: 'Drei', at: 4711 } });
    assert.equal(zeiten.at(-1), 4711);
  }
});

test('whatever hangs on the way of a sentence, the next jump comes after a while, and the late one no longer disturbs it', { timeout: 5000 }, async () => {
  for (const was of ['favicon', 'legen', 'seite']) {
    const a = appFenster(was === 'seite' ? `${APP[0]}/x` : `${APP[1]}/x`);
    const { loadURL } = a.f; const { executeJavaScript } = a.f.webContents;
    let weiter;
    const haengt = new Promise((ja) => { weiter = ja; });
    let erstes = true;
    if (was === 'favicon') a.f.loadURL = async (z) => { if (z.endsWith('.ico')) { await haengt; return; } await loadURL(z); };
    else a.f.webContents.executeJavaScript = async (c) => { if (erstes) { erstes = false; await haengt; if (was === 'seite') throw new Error('gone'); return; } return executeJavaScript(c); };
    const eins = a.navigieren('/chat?sagen=1', SAGEN);
    await a.navigieren('/settings');
    const da = () => [...a.geladen, ...a.pfade].filter((z) => !z.endsWith('.ico'));
    assert.equal(da().length, 1, was);
    assert.match(da()[0], /\/settings$/);
    weiter();
    await eins;
    assert.equal(da().length, 1, `${was}: the late one goes nowhere`);
    assert.equal(a.satz(), null);
  }
});

test('a chat that never takes the sentence, or never loads, holds the next jump only for a while', { timeout: 5000 }, async () => {
  for (const haengt of [false, true]) {
    const a = appFenster(`${APP[1]}/x`);
    const laden = a.f.loadURL;
    a.f.loadURL = (z) => (haengt && z.endsWith('sagen=1') ? new Promise(() => {}) : laden(z));
    a.navigieren('/chat?sagen=1', SAGEN);
    await a.navigieren('/settings');
    assert.ok(a.pfade.includes('/settings') || a.geladen.includes(`${APP[0]}/settings`));
  }
});
