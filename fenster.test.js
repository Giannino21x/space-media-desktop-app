// node --test fenster.test.js — what may load in the app window (fenster.js, no Electron needed)

const test = require('node:test');
const assert = require('node:assert/strict');
const { APP_ID, KIND_FENSTER, appModelId, fensterWache, hoerenAufSeite, seitenHerkunft, vomHauptrahmen } = require('./fenster');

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

test('hoerenAufSeite: a call from anywhere else does not reach the bridge', () => {
  const hoerer = new Map();
  const ipcMain = { on: (k, f) => hoerer.set(k, f) };
  const da = [];
  hoerenAufSeite(ipcMain, (e) => (e.gut ? 'https://app.space-media.ch' : null))('x', (event, wert) => da.push(wert));
  hoerer.get('x')({ gut: false }, 1);
  hoerer.get('x')({ gut: true }, 2);
  assert.deepEqual(da, [2]);
});

test('main.js: no bridge listens to a page without asking where the call comes from', () => {
  const main = require('fs').readFileSync(require('path').join(__dirname, 'main.js'), 'utf8');
  assert.match(main, /const appSenderOrigin = \(event\) => seitenHerkunft\(event, \{ allowed: APP_ORIGINS, isDev \}\);/);
  assert.match(main, /const vonAppSeite = hoerenAufSeite\(ipcMain, appSenderOrigin\);/);
  for (const k of ['titlebar-theme', 'seite-aufnahme', 'restart-for-update', 'set-badge-count']) assert.match(main, new RegExp(`vonAppSeite\\('${k}'`), k);
  // Whatever else listens by hand asks before it does anything
  const teile = main.split(/ipcMain\.(?:on|handle)\(/).slice(1);
  assert.ok(teile.length > 10);
  for (const t of teile) assert.match(t.split('\n').slice(0, 4).join('\n'), /appSenderOrigin\(event\)|connectorSenderOrigin\(event\)/, t.slice(0, 60));
});
