// Ersetzt fetch durch eine erfundene App Store Connect (per --import geladen). Es geht nichts ins Netz.
// ATTRAPPE: JSON mit dem Stand. Jede Anfrage steht danach in der Datei ATTRAPPE_LOG.
import { appendFileSync } from 'node:fs'

const stand = JSON.parse(process.env.ATTRAPPE)
const antwort = (daten, status = 200) => new Response(status === 204 ? null : JSON.stringify(daten), { status })

globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const { pathname: p } = new URL(url)
  appendFileSync(process.env.ATTRAPPE_LOG, `${method} ${p} ${body ?? ''}\n`)
  const nr = p.split('/')[3]
  const v = stand.versionen.find((x) => x.id === nr || `lok-${x.id}` === nr || `info-${x.id}` === nr)
  if (method !== 'GET') {
    if (stand.verboten) return antwort({ errors: [{ code: 'FORBIDDEN_ERROR', title: 'Verboten', detail: 'Rolle reicht nicht.' }] }, 403)
    if (p.startsWith('/v1/reviewSubmissions/')) { stand.einreichung = 'COMPLETE'; stand.versionen.forEach((x) => { if (x.zustand === 'WAITING_FOR_REVIEW') x.zustand = 'DEVELOPER_REJECTED' }) }
    if (p === '/v1/appStoreVersions') { const n = { ...stand.versionen[0], id: 'neu', nummer: '9.0.1', zustand: 'PREPARE_FOR_SUBMISSION', build: null }; stand.versionen.push(n); return antwort({ data: version(n) }) }
    return antwort(null, 204)
  }
  if (p === '/v1/apps') return antwort({ data: [{ id: 'app', attributes: { name: 'Muster', bundleId: 'ch.spacemedia.app' } }] })
  if (p.endsWith('/appStoreVersions')) return antwort({ data: stand.versionen.map(version) })
  if (p === '/v1/reviewSubmissions') return antwort({ data: stand.einreichung ? [{ id: 'e', attributes: { state: stand.einreichung } }] : [] })
  if (p.endsWith('/items')) return antwort({ data: stand.versionen.filter((x) => x.eingereicht).map((x) => ({ attributes: { state: 'READY_FOR_REVIEW' }, relationships: { appStoreVersion: { data: { id: x.id } } } })) })
  if (p.startsWith('/v1/reviewSubmissions/')) return antwort({ data: { attributes: { state: stand.einreichung, platform: 'IOS' } } })
  if (p === '/v1/builds') return antwort({
    data: [{ id: 'b7', attributes: { version: '7', processingState: 'VALID', expired: false, usesNonExemptEncryption: false }, relationships: { preReleaseVersion: { data: { id: 'pv' } } } }],
    included: [{ type: 'preReleaseVersions', id: 'pv', attributes: { version: '9.0.1' } }],
  })
  if (p.endsWith('/relationships/build')) return antwort({ data: v.build ? { id: v.build } : null })
  if (p.endsWith('/appInfos')) return antwort({ data: stand.versionen.map((x) => ({ id: `info-${x.id}`, attributes: { state: x.zustand } })) })
  if (p.endsWith('/appInfoLocalizations')) return antwort({ data: [{ id: 'il', attributes: { locale: 'de-DE', name: v.felder.name, subtitle: v.felder.subtitle } }] })
  if (p.endsWith('/appStoreVersionLocalizations')) return antwort({ data: [{ id: `lok-${v.id}`, attributes: { locale: 'de-DE', ...v.felder } }] })
  if (p.endsWith('/appStoreReviewDetail')) return antwort({ data: { id: 'rd', attributes: { notes: v.felder.reviewNotes, demoAccountRequired: true, demoAccountName: 'KONTO-GEHEIM' } } })
  if (p.endsWith('/appScreenshotSets')) {
    return antwort({
      data: [{ id: 'satz', attributes: { screenshotDisplayType: 'APP_IPHONE_67' }, relationships: { appScreenshots: { data: v.bilder.map((_, i) => ({ id: `s${i}` })) } } }],
      included: v.bilder.map(([fileName, sourceFileChecksum], i) => ({ type: 'appScreenshots', id: `s${i}`, attributes: { fileName, sourceFileChecksum } })),
    })
  }
  if (p.startsWith('/v1/appStoreVersions/')) return antwort({ data: version(v), included: v.build ? [{ type: 'builds', attributes: { version: '7' } }] : [] })
  throw new Error(`Attrappe kennt ${method} ${p} nicht`)
}

function version(x) {
  return { id: x.id, attributes: { versionString: x.nummer, appVersionState: x.zustand, appStoreState: x.zustand === 'READY_FOR_DISTRIBUTION' ? 'READY_FOR_SALE' : x.zustand } }
}
