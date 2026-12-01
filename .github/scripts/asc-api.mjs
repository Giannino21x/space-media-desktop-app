// Gemeinsamer Zugang zur App-Store-Connect-API für die iOS-Abläufe.
// Schlüssel: ASC_KEY_ID, ASC_ISSUER_ID und entweder ASC_KEY_P8 (Inhalt) oder ASC_KEY_PATH (Datei).
// Schlüssel und Token erscheinen nie in der Ausgabe, auch nicht in Fehlermeldungen.
import { createPrivateKey, createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const API = 'https://api.appstoreconnect.apple.com'

export function ascClient(env = process.env) {
  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8, ASC_KEY_PATH } = env
  if (!ASC_KEY_ID || !ASC_ISSUER_ID || (!ASC_KEY_P8 && !ASC_KEY_PATH)) {
    throw new Error('ASC_KEY_ID, ASC_ISSUER_ID und ASC_KEY_P8 oder ASC_KEY_PATH fehlen.')
  }
  const schluessel = createPrivateKey(ASC_KEY_P8 ? ASC_KEY_P8.replace(/\\n/g, '\n') : readFileSync(ASC_KEY_PATH, 'utf8'))

  function token() {
    const b64url = (wert) => Buffer.from(wert).toString('base64url')
    const jetzt = Math.floor(Date.now() / 1000)
    const kopf = b64url(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }))
    const inhalt = b64url(JSON.stringify({ iss: ASC_ISSUER_ID, iat: jetzt, exp: jetzt + 600, aud: 'appstoreconnect-v1' }))
    const signierer = createSign('SHA256')
    signierer.update(`${kopf}.${inhalt}`)
    const signatur = signierer.sign({ key: schluessel, dsaEncoding: 'ieee-p1363' })
    return `${kopf}.${inhalt}.${b64url(signatur)}`
  }

  return async function asc(methode, pfad, body) {
    const antwort = await fetch(`${API}${pfad}`, {
      method: methode,
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (antwort.status === 204) return null
    const text = await antwort.text()
    let daten = null
    try { daten = text ? JSON.parse(text) : null } catch { daten = null }
    if (!antwort.ok) {
      const details = (daten?.errors ?? [])
        .map((e) => {
          const zeile = `  - ${e.code ?? ''} ${e.title ?? ''}: ${e.detail ?? ''}${e.source?.pointer ? ` (${e.source.pointer})` : ''}`
          // Apple nennt hier, was in App Store Connect fehlt (Altersfreigabe, Datenschutz …).
          const verbunden = Object.entries(e.meta?.associatedErrors ?? {})
            .flatMap(([wo, liste]) => (liste ?? []).map((a) => `      ${wo}: ${a.code ?? ''} ${a.title ?? ''} ${a.detail ?? ''}`))
          return [zeile, ...verbunden].join('\n')
        })
        .join('\n')
      const fehler = new Error(`${methode} ${pfad.split('?')[0]} -> ${antwort.status}\n${details}`)
      fehler.status = antwort.status
      throw fehler
    }
    return daten
  }
}
