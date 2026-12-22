// Eine von Apple angenommene iOS-Version im App Store freigeben (Version mit Freigabe von Hand, Zustand
// PENDING_DEVELOPER_RELEASE). Nur diese eine Version; sonst ändert das Skript nichts in App Store Connect.
//
//   VERSION=1.0.12 BUILD=1086 TROCKEN=0 node .github/scripts/asc-freigeben.mjs
//
// Ablauf
//   1. Version VERSION suchen; sie muss auf PENDING_DEVELOPER_RELEASE stehen und genau Build BUILD tragen.
//   2. Gestaffelte Verteilung (appStoreVersionPhasedRelease) an dieser Version: mit STAFFELUNG=weg (Standard) vor der
//      Freigabe entfernen, damit die Version für alle auf einmal kommt; mit STAFFELUNG=lassen bleibt sie.
//   3. Freigabe anfordern (appStoreVersionReleaseRequests), danach Zustand von Apple zurücklesen.
//
// TROCKEN=1 (Standard) liest nur und zeigt, was geschähe. Schlüssel wie asc-api.mjs; sie erscheinen nie in der Ausgabe.
import { appendFileSync } from 'node:fs'
import { ascClient } from './asc-api.mjs'

const { BUNDLE_ID = 'ch.spacemedia.app', VERSION, BUILD, STAFFELUNG = 'weg', GITHUB_STEP_SUMMARY } = process.env
const TROCKEN = process.env.TROCKEN !== '0'
const zeilen = []
const sag = (z = '') => { console.log(z); zeilen.push(z) }
const ende = (code) => {
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `## Freigeben\n\n\`\`\`\n${zeilen.join('\n')}\n\`\`\`\n`)
  process.exit(code)
}
const abbruch = (text) => { sag(`ABBRUCH: ${text}`); ende(1) }

if (!VERSION || !BUILD) abbruch('VERSION und BUILD fehlen.')
if (!['weg', 'lassen'].includes(STAFFELUNG)) abbruch(`STAFFELUNG «${STAFFELUNG}» unbekannt, erlaubt: weg, lassen.`)
const asc = (() => { try { return ascClient() } catch (e) { return abbruch(e.message) } })()
const zustand = (v) => `appVersionState=${v.attributes.appVersionState}, appStoreState=${v.attributes.appStoreState}`

sag(`Modus: ${TROCKEN ? 'TROCKENLAUF (nichts wird geändert)' : 'ECHT (Version wird freigegeben)'}`)
sag(`Ziel: Version ${VERSION}, Build ${BUILD}; gestaffelte Verteilung: ${STAFFELUNG === 'weg' ? 'entfernen, für alle auf einmal' : 'lassen'}`)

const app = (await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=name,bundleId`)).data.find((a) => a.attributes.bundleId === BUNDLE_ID)
if (!app) abbruch(`App ${BUNDLE_ID} nicht gefunden.`)
const lesen = async () => {
  const r = await asc('GET', `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${VERSION}&include=build` +
    '&fields[appStoreVersions]=versionString,appStoreState,appVersionState,releaseType,earliestReleaseDate,build&fields[builds]=version')
  const v = r.data.find((x) => x.attributes.versionString === VERSION)
  const b = (r.included ?? []).find((i) => i.type === 'builds' && i.id === v?.relationships?.build?.data?.id)
  return { v, build: b?.attributes.version }
}
let { v, build } = await lesen()
if (!v) abbruch(`Version ${VERSION} gibt es bei Apple nicht.`)
sag(`Version ${VERSION} (${v.id}): ${zustand(v)}, Build ${build}, Freigabeart ${v.attributes.releaseType}`)
if (build !== BUILD) abbruch(`An der Version hängt Build ${build}, verlangt ist ${BUILD}.`)
if (v.attributes.appVersionState !== 'PENDING_DEVELOPER_RELEASE' && v.attributes.appStoreState !== 'PENDING_DEVELOPER_RELEASE') {
  abbruch(`Version steht nicht auf PENDING_DEVELOPER_RELEASE. Nichts freigegeben.`)
}

let staffel = null
try { staffel = (await asc('GET', `/v1/appStoreVersions/${v.id}/appStoreVersionPhasedRelease`)).data } catch (e) { if (e.status !== 404) throw e }
sag(`Gestaffelte Verteilung: ${staffel ? `ja (${staffel.id}, ${staffel.attributes.phasedReleaseState})` : 'nein'}`)
if (staffel && STAFFELUNG === 'weg') {
  sag(`${TROCKEN ? 'Würde' : 'Wird'} die gestaffelte Verteilung an ${VERSION} entfernen.`)
  if (!TROCKEN) {
    await asc('DELETE', `/v1/appStoreVersionPhasedReleases/${staffel.id}`)
    let nach = null
    try { nach = (await asc('GET', `/v1/appStoreVersions/${v.id}/appStoreVersionPhasedRelease`)).data } catch (e) { if (e.status !== 404) throw e }
    if (nach) abbruch('Gestaffelte Verteilung hängt noch. Nicht freigegeben.')
    sag('Gestaffelte Verteilung entfernt.')
  }
}

sag(`${TROCKEN ? 'Würde' : 'Wird'} Version ${VERSION} (Build ${BUILD}) jetzt freigeben.`)
if (TROCKEN) { sag('Trockenlauf: nichts geändert.'); ende(0) }

const anfrage = await asc('POST', '/v1/appStoreVersionReleaseRequests', {
  data: { type: 'appStoreVersionReleaseRequests', relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } } } },
})
sag(`Freigabe angefordert: ${anfrage?.data?.id ?? '(ohne Kennung)'} um ${new Date().toISOString()}`)
for (let i = 0; i < 12; i++) {
  ;({ v } = await lesen())
  if (v.attributes.appStoreState !== 'PENDING_DEVELOPER_RELEASE') break
  await new Promise((r) => setTimeout(r, 5000))
}
sag(`Danach bei Apple: ${zustand(v)}`)
ende(0)
