// «Bildschirm teilen» in the real package, on GitHub's machines only (beenden-probe.yml, «teilen»): the page gets a screen only
// through the picker, and then it is a real picture. The app stands at its sign-in page; nothing is stored or sent, and the
// pictures are of GitHub's empty desktop.
//   node teilen.mjs <folder for pictures> [eigene]     «eigene»: on a Mac our own picker, as macOS 14 and older show it
import { writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const [ordner, weise = ''] = process.argv.slice(2); mkdirSync(ordner, { recursive: true })
const P = process.env.PROBE_SEITE || 9333, I = process.env.PROBE_HAUPT || 9229, mac = process.platform === 'darwin', apple = mac && weise !== 'eigene'
const pause = (ms) => new Promise((j) => setTimeout(j, ms)); let fehler = 0
const soll = (ok, satz, was = '') => { console.log(`  ${ok ? 'ja  ' : 'NEIN'} ${satz} ${ok && !was ? '' : JSON.stringify(was)}`); if (!ok) fehler++ }
async function bis(f, ms) { for (const e = Date.now() + ms; Date.now() < e; await pause(200)) { const r = await f().catch(() => null); if (r) return r } return null }
const liste = (p) => fetch(`http://127.0.0.1:${p}/json`).then((r) => r.json())
async function verbinden(url) {
  const w = new WebSocket(url); await new Promise((j, n) => { w.onopen = j; w.onerror = () => n(new Error('keine Verbindung')) })
  let nr = 0; const offen = new Map(); w.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { offen.get(m.id)?.(m); offen.delete(m.id) } }
  return (expression, geste = false) => Promise.race([new Promise((j) => { offen.set(++nr, j); w.send(JSON.stringify({ id: nr, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: geste } })) }), pause(20_000).then(() => ({ frist: true }))])
    .then((m) => { if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 400)); return m.result?.result?.value })
}
const ziel = () => liste(P).then((z) => z.find((t) => t.type === 'page' && t.url.startsWith('https://app.space-media.ch')))
const z = await bis(ziel, 90_000); if (!z) { console.log('  NEIN keine Seite der App'); process.exit(1) }
await pause(5000)
const h = await verbinden((await liste(I))[0].webSocketDebuggerUrl); await h(`globalThis.E = process.mainModule.require('electron'); 0`)
let s = await verbinden((await ziel()).webSocketDebuggerUrl)
const wahl = `E.BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Bildschirm teilen' && w.isVisible())`
const inWahl = (js) => h(`${wahl}.webContents.executeJavaScript(${JSON.stringify(js)})`)
const bild = async (name) => { const b = await h(`${wahl}.webContents.capturePage().then((b) => b.toPNG().toString('base64'))`); if (b) writeFileSync(`${ordner}/${name}.png`, Buffer.from(b, 'base64')) }
const schirm = (name) => { try { execFileSync('screencapture', ['-x', `${ordner}/${name}.png`]) } catch { console.log(`  Bild ${name} ging nicht`) } }
console.log(`Fassung ${await h('E.app.getVersion()')}, ${process.platform} ${await h('process.getSystemVersion()')}, ${apple ? 'Auswahl von Apple' : 'eigene Auswahl'}`)
await h(`E.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('https://app.space-media.ch')).show(); 0`)
if (process.platform === 'linux') await h(`(() => { const d = E.desktopCapturer, echt = d.getSources.bind(d); d.getSources = (o) => echt({ ...o, types: ['screen'] }) })(); 0`) // a screen without a window manager has no list of windows

// 1. past the picker: nothing
const quelle = mac ? 'screen:1:0' : (await h(`E.desktopCapturer.getSources({ types: ['screen'] }).then((a) => a[0] && a[0].id)`)) || 'screen:0:0'
await s('window.__alt = 1; 0')
const alt = await Promise.race([s(`navigator.mediaDevices.getUserMedia({ video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: '${quelle}' } } }).then((s) => { s.getTracks().forEach((t) => t.stop()); return 'BEKOMMEN' }, (e) => e.name)`, true).catch((e) => e.message), pause(6000).then(() => 'Seite beendet')])
s = await bis(async () => { const v = await verbinden((await ziel()).webSocketDebuggerUrl); return (await v(`document.readyState === 'complete' && !window.__alt`)) ? v : null }, 40_000)
soll(alt !== 'BEKOMMEN', 'an der Auswahl vorbei gibt es kein Bild', alt); soll(!!s, 'die Seite lädt danach neu'); if (!s) process.exit(1)
await pause(3000)

if (weise === 'eigene' && mac) await h(`(() => { const sys = E.systemPreferences; const { createTeilen } = process.mainModule.require('./teilen/teilen'); const haupt = E.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('https://app.space-media.ch'));
  globalThis.T = createTeilen({ BrowserWindow: E.BrowserWindow, quellen: (was) => E.desktopCapturer.getSources(was), fenster: () => haupt, darf: (e) => e.senderFrame.url.startsWith('https://app.space-media.ch'), teilbar: (w) => w === haupt, aussehen: () => 'dark', plattform: 'darwin', macRecht: () => sys.getMediaAccessStatus('screen'), oeffnen: (u) => { globalThis.GEOEFFNET = u } });
  haupt.webContents.session.setDisplayMediaRequestHandler(T.anfrage, { useSystemPicker: false }); haupt.webContents.session.setPermissionRequestHandler((w, r, ja) => ja(r === 'media')); })(); 0`)
const fragen = (ton = false) => s(`window.__r = null; navigator.mediaDevices.getDisplayMedia({ video: true, audio: ${ton} }).then(async (s) => {
  const v = document.createElement('video'); v.muted = true; v.srcObject = s; await v.play(); await new Promise((j) => setTimeout(j, 1200));
  const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 160, 90); const d = x.getImageData(0, 0, 160, 90).data; const f = new Set(); for (let i = 0; i < d.length; i += 4) f.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
  window.__r = { namen: s.getTracks().map((t) => t.kind + ' ' + t.label), breite: v.videoWidth, hoehe: v.videoHeight, farben: f.size }; s.getTracks().forEach((t) => t.stop()) }, (e) => { window.__r = { nein: e.name } }); 0`, true)
const antwort = (ms = 20_000) => bis(() => s('window.__r'), ms)
soll(await s('!!window.spaceBildschirm').catch(() => false) || process.platform === 'linux', 'die Seite sieht, dass es hier geht')
const ohne = await s(`navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'BEKOMMEN', (e) => e.name)`); soll(ohne !== 'BEKOMMEN', 'ohne Klick der Person nichts', ohne)

if (apple) {
  await fragen(); await pause(5000); schirm('apple-auswahl')
  soll(!(await h(`!!${wahl}`)), 'unsere eigene Auswahl bleibt zu'); soll((await s('window.__r')) === null, 'ohne Wahl bekommt die Seite nichts', await s('window.__r'))
  if (process.env.PROBE_WAHL) { execFileSync('bash', ['-c', process.env.PROBE_WAHL], { stdio: 'inherit' }); const r = await antwort(); schirm('apple-danach'); soll(!!r && r.breite > 0 && r.farben > 3, 'nach der Wahl kommt ein echtes Bild', r) }
} else {
  await fragen(); const da = await bis(() => h(`!!${wahl}`), 20_000); soll(!!da, 'die Auswahl erscheint'); if (!da) process.exit(1)
  const art = await inWahl('document.body.innerText'); const recht = mac ? await h(`E.systemPreferences.getMediaAccessStatus('screen')`) : 'granted'; console.log(`  Recht: ${recht}`)
  await bild(`auswahl-${recht}`); if (mac) schirm(`schirm-${recht}`)
  if (recht !== 'granted') {
    soll(/Datenschutz & Sicherheit/.test(art), 'fehlt das Recht, steht der Weg in die Systemeinstellungen da', art.slice(0, 200)); await inWahl(`document.getElementById('ja').click(); 0`).catch(() => {})
    const r = await antwort(); soll(r?.nein === 'NotAllowedError', 'die Seite bekommt ein Nein', r); soll(/Privacy_ScreenCapture/.test(await h('globalThis.GEOEFFNET || ""')), 'der Knopf führt in die richtige Einstellung')
  } else {
    const st = await inWahl(`({ an: document.querySelectorAll('[name=quelle]:checked').length, ja: !document.getElementById('ja').disabled, zahl: document.querySelectorAll('[name=quelle]').length, bilder: [...document.images].filter((i) => i.naturalWidth > 0).length })`)
    soll(st.an === 0 && !st.ja, 'nichts ist vorgewählt', st); soll(st.bilder > 0, 'die Auswahl zeigt echte Vorschaubilder')
    await inWahl(`document.querySelectorAll('[name=quelle]')[0].click(); 0`); await bild('auswahl-gewaehlt'); await inWahl(`document.getElementById('ja').click(); 0`).catch(() => {})
    let r = await antwort(); soll(!!r && r.breite > 0 && r.farben > 3, 'ganzer Bildschirm: ein echtes Bild', r); soll(!!r && /Bildschirm$/.test(r.namen?.[0] || ''), 'der Name verrät nichts', r?.namen)
    await fragen(); if (await bis(() => h(`!!${wahl}`), 20_000)) {
      const n = await inWahl(`document.querySelectorAll('[name=quelle]').length`); if (n > 1) { await inWahl(`[...document.querySelectorAll('[name=quelle]')].at(-1).click(); 0`); await inWahl(`document.getElementById('ja').click(); 0`).catch(() => {}); r = await antwort(); soll(!!r && r.breite > 0 && /Fenster$/.test(r.namen?.[0] || ''), 'ein Fenster: Bild, ohne Titel', r) } else { console.log('  kein Fenster in der Liste'); await inWahl(`document.getElementById('nein').click(); 0`).catch(() => {}); await antwort() } }
    await fragen(); await bis(() => h(`!!${wahl}`), 20_000); await inWahl(`document.getElementById('nein').click(); 0`).catch(() => {}); r = await antwort(); soll(r?.nein === 'NotAllowedError', 'Abbrechen ist ein Nein', r); soll(!(await h(`!!${wahl}`)), 'die Auswahl ist zu')
  }
}
console.log(fehler ? `TEILEN ${fehler} offen` : 'TEILEN BESTANDEN'); process.exit(fehler ? 1 : 0)
