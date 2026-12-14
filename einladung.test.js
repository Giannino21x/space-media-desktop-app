// node --test einladung.test.js — the app's own link: only the invitation, nothing else.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { SCHEMA, schemaFuer, einladungsPfad, einladungAusArgv } = require('./einladung');
const pkg = require('./package.json');

const T = 'Ab3_-xYz0123456789abcdefghijklmnopqrstuvwxy'; // 43 characters of base64url, like istToken in the web app

test('the token in the test has the form of the web app', () => {
  assert.equal(T.length, 43);
  assert.match(T, /^[A-Za-z0-9_-]{43}$/);
});

test('accepts exactly space-media://einladung?t=<token>, also with «/» before «?»', () => {
  assert.equal(einladungsPfad(`space-media://einladung?t=${T}`), `/einladung?t=${T}`);
  assert.equal(einladungsPfad(`space-media://einladung/?t=${T}`), `/einladung?t=${T}`);
  // a browser may hand the scheme in capitals
  assert.equal(einladungsPfad(`SPACE-MEDIA://einladung?t=${T}`), `/einladung?t=${T}`);
});

test('everything else is ignored', () => {
  const falsch = [
    `space-media://anmelden?t=${T}`, // another host
    `space-media://EINLADUNG?t=${T}`,
    `space-media://einl%61dung?t=${T}`,
    `space-media://einladung/weiter?t=${T}`, // a path
    `space-media://einladung/..?t=${T}`,
    `space-media://einladung?t=${T}&weiter=https://boese.test`, // a second parameter
    `space-media://einladung?t=${T}&t=${T}`,
    `space-media://einladung?x=${T}`,
    `space-media://einladung?t=${T}#x`, // a fragment
    `space-media://nutzer@einladung?t=${T}`, // user
    `space-media://einladung:443?t=${T}`, // port
    `space-media://einladung?t=${T.slice(1)}`, // 42 characters
    `space-media://einladung?t=${T}A`, // 44 characters
    `space-media://einladung?t=${T.slice(0, 42)}%2F`, // «/» in the token
    `space-media://einladung?t=${T.slice(0, 42)}.`,
    `space-media://einladung?t=`,
    'space-media://einladung',
    `https://app.space-media.ch/einladung?t=${T}`, // not our scheme
    `space-media-x://einladung?t=${T}`,
    `javascript://einladung?t=${T}`,
    `space-media:einladung?t=${T}`, // without «//»
    `space-media://einladung?t=${T}${' '.repeat(200)}`, // too long
    '',
    null,
    undefined,
    42,
  ];
  for (const l of falsch) assert.equal(einladungsPfad(l), null, String(l));
});

test('from the arguments of a start (Windows) or a second start: the first link of this scheme', () => {
  const exe = 'C:\\Users\\X\\AppData\\Local\\Programs\\space-media\\SPACE Media Engine.exe';
  assert.equal(einladungAusArgv([exe, '--', `space-media://einladung?t=${T}`]), `/einladung?t=${T}`);
  assert.equal(einladungAusArgv([exe, '--im-hintergrund']), null);
  assert.equal(einladungAusArgv([exe, '--', 'space-media://einladung?t=kurz']), null);
  // a switch smuggled into the link is not a link of this scheme
  assert.equal(einladungAusArgv([exe, `--gpu-launcher=space-media://einladung?t=${T}`]), null);
  assert.equal(einladungAusArgv(null), null);
  // a test build only takes its own links
  assert.equal(einladungAusArgv([exe, `space-media://einladung?t=${T}`], 'space-engine-test'), null);
  assert.equal(einladungAusArgv([exe, `space-engine-test://einladung?t=${T}`], 'space-engine-test'), `/einladung?t=${T}`);
});

test('the scheme is the package name: production «space-media», test builds their own', () => {
  assert.equal(pkg.name, SCHEMA);
  assert.equal(schemaFuer(pkg.name), 'space-media');
  assert.equal(schemaFuer('space-engine-test'), 'space-engine-test');
  assert.equal(schemaFuer('Böse Name'), 'space-media');
  assert.equal(schemaFuer(undefined), 'space-media');
});

test('Mac: the scheme is in the build (Info.plist), the test build overrides it', () => {
  assert.deepEqual(pkg.build.protocols, [{ name: 'SPACE Media Engine', schemes: [SCHEMA] }]);
  const testbau = fs.readFileSync(path.join(__dirname, '.github', 'laufzeit-probe', 'testbau.cjs'), 'utf8');
  assert.match(testbau, /protocols:\s*\[\{\s*name:\s*'SPACE Engine Test',\s*schemes:\s*\[name\]\s*\}\]/);
});

test('Windows: the installer registers the scheme for this user and removes it only on uninstall', () => {
  const nsh = fs.readFileSync(path.join(__dirname, 'assets', 'installer.nsh'), 'utf8');
  const install = nsh.slice(nsh.indexOf('!macro customInstall'), nsh.indexOf('!macroend', nsh.indexOf('!macro customInstall')));
  assert.match(install, /WriteRegStr SHCTX "Software\\Classes\\\$\{APP_PACKAGE_NAME\}" "URL Protocol" ""/);
  // «--» ends the switches: nothing in the link can be read as a switch of Chromium
  assert.match(install, /WriteRegStr SHCTX "Software\\Classes\\\$\{APP_PACKAGE_NAME\}\\shell\\open\\command" "" '"\$appExe" "--" "%1"'/);
  const un = nsh.slice(nsh.indexOf('!macro customUnInstall'));
  const nichtUpdate = un.slice(un.indexOf('${ifNot} ${isUpdated}'));
  assert.match(nichtUpdate, /DeleteRegKey SHCTX "Software\\Classes\\\$\{APP_PACKAGE_NAME\}"/);
});
