// Langsames Netz für den Weg l1: ein Proxy auf dem Mac, durch den nur die WebView der Hülle geht (RundgangSonde.m, -RundgangNetz).
// Alles läuft mit 1,6 Mbit/s und 150 ms Vorlauf; den Code der Karten im Chat hält er zusätzlich so lange zurück, wie in <ordner>/.netz
// steht. Er erkennt ihn am Inhalt (genui-card) und daran, dass die Datei nicht schon im Dokument der Seite steht. Aufgeschrieben werden nur
// Namen und Zeiten von JavaScript-Dateien (<ordner>/.netz-log), nie Kopfzeilen, Adressen mit Suchteil oder Inhalte.
// Aufruf: node rundgang-netz.mjs <port> <host> <schluessel.pem> <zertifikat.pem> <ordner>
import { appendFileSync, readFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'

const [port, host, schluessel, zertifikat, ordner] = process.argv.slice(2)
const BYTES_JE_MS = 200, VORLAUF_MS = 150
const imDokument = new Set()
const agent = new https.Agent({ keepAlive: true, maxSockets: 30 })
const verzoegerung = () => { try { return JSON.parse(readFileSync(join(ordner, '.netz'), 'utf8')).karten || 0 } catch { return 0 } }
const notiz = o => { try { appendFileSync(join(ordner, '.netz-log'), JSON.stringify(o) + '\n') } catch { /* Ordner weg: der Lauf ist zu Ende */ } }
const warte = ms => new Promise(r => setTimeout(r, ms))

// Eine Leitung für alles: jedes Stück wartet, bis die davor durch sind
let frei = 0
const leitung = () => new Transform({
  async transform(stueck, _, fertig) {
    for (let i = 0; i < stueck.length; i += 8192) {
      const teil = stueck.subarray(i, i + 8192)
      frei = Math.max(frei, Date.now()) + teil.length / BYTES_JE_MS
      const pause = frei - Date.now()
      if (pause > 4) await warte(pause)
      this.push(teil)
    }
    fertig()
  },
})
const klartext = (kopf, daten) => {
  const art = kopf['content-encoding']
  try { return (art === 'br' ? brotliDecompressSync(daten) : art === 'gzip' ? gunzipSync(daten) : daten).toString('utf8') } catch { return '' }
}
const WEG = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'alt-svc', 'http2-settings'])

async function anfrage(req, res) {
  const an = Date.now(), pfad = req.url.split('?')[0]
  const kopf = { host }
  for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !WEG.has(k)) kopf[k] = v
  kopf.host = host
  kopf['accept-encoding'] = 'gzip, br'
  await warte(VORLAUF_MS)
  const oben = https.request({ host, port: 443, method: req.method, path: req.url, headers: kopf, agent }, async antwort => {
    const zurueck = {}
    for (const [k, v] of Object.entries(antwort.headers)) if (!WEG.has(k)) zurueck[k] = v
    antwort.on('error', () => res.destroy?.())
    const js = pfad.endsWith('.js'), dokument = String(antwort.headers['content-type']).includes('text/html')
    if (!js && !dokument) { res.writeHead(antwort.statusCode, zurueck); antwort.pipe(leitung()).pipe(res); return }
    const stuecke = []
    try { for await (const s of antwort) stuecke.push(s) } catch { res.destroy?.(); return }
    const daten = Buffer.concat(stuecke), text = klartext(antwort.headers, daten)
    if (dokument) for (const [, name] of text.matchAll(/src="([^"?]+\.js)/g)) imDokument.add(name)
    const karten = js && text.includes('genui-card') && !imDokument.has(pfad)
    const warten = karten ? Math.max(0, an + verzoegerung() - Date.now()) : 0
    if (warten) await warte(warten)
    const frei = Date.now()
    res.writeHead(antwort.statusCode, zurueck)
    const durch = leitung()
    durch.pipe(res)
    res.on('finish', () => { if (js) notiz({ datei: pfad.split('/').pop(), karten, bytes: daten.length, an, frei, fertig: Date.now() }) })
    durch.end(daten)
  })
  oben.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
  res.on('close', () => { if (!res.writableFinished) oben.destroy() })
  req.pipe(oben)
}

const innen = http2.createSecureServer({ key: readFileSync(schluessel), cert: readFileSync(zertifikat), allowHTTP1: true }, anfrage)
innen.on('error', () => {}); innen.on('sessionError', () => {}); innen.on('tlsClientError', e => notiz({ fehler: String(e.code || 'tls') }))
const aussen = http.createServer((_, res) => { res.writeHead(200); res.end('rundgang-netz') })
aussen.on('connect', (req, leitungAussen, rest) => {
  const [ziel, zielPort] = req.url.split(':')
  leitungAussen.on('error', () => {})
  if (ziel === host) {
    leitungAussen.write('HTTP/1.1 200 OK\r\n\r\n')
    if (rest.length) leitungAussen.unshift(rest)
    innen.emit('connection', leitungAussen)
    return
  }
  // Andere Ziele (Speicher, Schriften): nur gedrosselt, nicht gelesen
  const hin = net.connect(+zielPort || 443, ziel, () => {
    leitungAussen.write('HTTP/1.1 200 OK\r\n\r\n')
    if (rest.length) hin.write(rest)
    leitungAussen.pipe(hin)
    hin.pipe(leitung()).pipe(leitungAussen)
  })
  hin.on('error', () => leitungAussen.destroy())
  leitungAussen.on('close', () => hin.destroy())
})
process.on('uncaughtException', e => notiz({ fehler: String(e.code || e.name) }))
aussen.listen(+port, '127.0.0.1', () => notiz({ bereit: Date.now() }))
