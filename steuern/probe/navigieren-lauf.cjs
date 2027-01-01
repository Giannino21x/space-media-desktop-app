// The app window stands at another address than the app's: a sentence and a file from the island must reach the chat at the right
// one, and nothing the other page. Two addresses of this computer, real navigation, real sessionStorage.
//   node steuern/probe/nebenan.cjs steuern/probe/navigieren-lauf.cjs
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const { createNavigieren } = require('../../fenster');

let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  // What the chat page finds in the very first script of its head, as chat-start.ts of the web app looks for it
  const dienst = http.createServer((q, r) => {
    if (q.url === '/favicon.ico') { r.writeHead(200, { 'content-type': 'image/x-icon' }).end(Buffer.from('000001000100010100000100200030000000160000002800000001000000020000000100200000000000040000000000000000000000000000000000000000000000000000ff00000000', 'hex')); return; }
    r.writeHead(200, { 'content-type': 'text/html' }).end("<!doctype html><script>window.erster = sessionStorage.getItem('space-sagen-start')</script>");
  });
  await new Promise((ja) => { dienst.listen(0, ja); });
  const { port } = dienst.address();
  const [recht, alt] = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  const f = new BrowserWindow({ show: false });
  const js = (c) => f.webContents.executeJavaScript(c);
  const navigieren = createNavigieren({ fenster: () => f, adresse: `${recht}/` });
  const satz = async () => { const w = await js('window.erster'); return w && JSON.parse(w).text; };

  await f.loadURL(`${alt}/chat`);
  await navigieren('/chat?sagen=1', { sagen: { botId: null, text: 'Welche «Frist»?' } });
  pruefen('von der alten Adresse: der Chat steht auf der richtigen', f.webContents.getURL() === `${recht}/chat?sagen=1`);
  pruefen('sein erstes Skript findet den Satz', (await satz()) === 'Welche «Frist»?');
  await f.loadURL(`${alt}/chat`);
  pruefen('auf der alten liegt kein Satz', (await satz()) === null);
  await navigieren('/chat');
  pruefen('ohne Satz geht es direkt', f.webContents.getURL() === `${recht}/chat`);
  await js("window.next = { router: { push: (p) => { window.weg = p; } } }; 0");
  await navigieren('/settings', { sagen: { botId: null, text: 'Zwei' } });
  pruefen('auf der richtigen lädt nichts neu', (await js('window.weg')) === '/settings' && f.webContents.getURL() === `${recht}/chat`);
  // Two at once from the old address: the second waits until the page has taken the sentence
  await f.loadURL(`${alt}/chat`);
  const beide = [navigieren('/chat?sagen=1', { sagen: { botId: null, text: 'Drei' } }), navigieren('/heute')];
  await beide[0];
  pruefen('ein zweiter Sprung nimmt dem Satz den Chat nicht weg', (await satz()) === 'Drei' && f.webContents.getURL() === `${recht}/chat?sagen=1`);
  await js("sessionStorage.removeItem('space-sagen-start')");
  await beide[1];
  await new Promise((ja) => { setTimeout(ja, 300); });
  pruefen('danach geht er selbst los', f.webContents.getURL() === `${recht}/heute`);
  dienst.closeAllConnections(); dienst.close();
  console.log(fehler ? `${fehler} offen` : 'Alles belegt.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.log(`FEHLT ${err.stack}`); app.exit(1); });
