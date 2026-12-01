// Reicht einen Build, der schon bei Apple liegt (TestFlight), über die App-Store-Connect-API
// zur App-Review ein: App-Store-Version anlegen oder wiederverwenden, Build zuordnen,
// «Neu in dieser Version» aus release_notes.json, Freigabe nach der Prüfung, einreichen.
//
// TROCKEN=1 liest nur und zeigt, was eingereicht würde, samt Zustand der App bei Apple.
// Schlüssel und Token erscheinen nie in der Ausgabe.
import { createPrivateKey, createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const {
  ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH,
  BUNDLE_ID = 'ch.spacemedia.app',
  VERSION, BUILD, NOTIZEN_DATEI, PROJEKT_DATEI,
} = process.env
const TROCKEN = process.env.TROCKEN !== '0'
const API = 'https://api.appstoreconnect.apple.com'

// Versionen, die Apple noch bearbeiten lässt (appVersionState bzw. das ältere appStoreState).
const BEARBEITBAR = new Set([
  'PREPARE_FOR_SUBMISSION', 'READY_FOR_REVIEW', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY',
])
// Versionen, die schon bei Apple liegen oder auf Freigabe warten: dann wird nichts eingereicht.
const IN_PRUEFUNG = new Set([
  'WAITING_FOR_REVIEW', 'IN_REVIEW', 'WAITING_FOR_EXPORT_COMPLIANCE', 'ACCEPTED',
  'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE', 'PROCESSING_FOR_DISTRIBUTION',
])

function fehler(text) {
  console.error(`\nABBRUCH: ${text}`)
  process.exit(1)
}

if (!ASC_KEY_ID || !ASC_ISSUER_ID || !ASC_KEY_PATH) fehler('ASC_KEY_ID, ASC_ISSUER_ID oder ASC_KEY_PATH fehlt.')
if (!VERSION) fehler('VERSION fehlt.')

const schluessel = createPrivateKey(readFileSync(ASC_KEY_PATH, 'utf8'))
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

async function asc(methode, pfad, body) {
  const antwort = await fetch(`${API}${pfad}`, {
    method: methode,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (antwort.status === 204) return null
  const text = await antwort.text()
  const daten = text ? JSON.parse(text) : null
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
    throw new Error(`${methode} ${pfad.split('?')[0]} -> ${antwort.status}\n${details}`)
  }
  return daten
}

const zustand = (v) => v.attributes.appVersionState ?? v.attributes.appStoreState

// ---------- Lesen ----------
console.log(`Modus: ${TROCKEN ? 'TROCKENLAUF (nichts wird geändert)' : 'ECHT (wird eingereicht)'}`)
console.log(`Ziel: Version ${VERSION}${BUILD ? `, Build ${BUILD}` : ', neuester gültiger Build'}\n`)

if (PROJEKT_DATEI) {
  const projekt = readFileSync(PROJEKT_DATEI, 'utf8')
  const versionen = [...new Set([...projekt.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]))]
  console.log(`MARKETING_VERSION im Projekt: ${versionen.join(', ')}`)
  if (versionen.length !== 1 || versionen[0] !== VERSION) fehler(`Projekt hat ${versionen.join(', ')}, verlangt ist ${VERSION}.`)
}

let notizen = null
if (NOTIZEN_DATEI) {
  notizen = JSON.parse(readFileSync(NOTIZEN_DATEI, 'utf8'))
  console.log(`«Neu»-Texte aus release_notes.json: ${notizen.map((n) => n.language).join(', ')}`)
}

const apps = await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=name,bundleId,primaryLocale`)
const app = apps.data.find((a) => a.attributes.bundleId === BUNDLE_ID)
if (!app) fehler(`App ${BUNDLE_ID} nicht gefunden.`)
console.log(`App: ${app.attributes.name} (${app.id}), Hauptsprache ${app.attributes.primaryLocale}`)

const versionsAntwort = await asc('GET',
  `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=50&include=build` +
  '&fields[appStoreVersions]=versionString,appStoreState,appVersionState,releaseType,createdDate,build&fields[builds]=version')
const buildNummer = new Map((versionsAntwort.included ?? []).filter((i) => i.type === 'builds').map((b) => [b.id, b.attributes.version]))
const versionen = versionsAntwort.data
console.log('\nApp-Store-Versionen (iOS):')
for (const v of versionen) {
  const b = v.relationships?.build?.data?.id
  console.log(`  ${v.attributes.versionString.padEnd(8)} ${String(zustand(v)).padEnd(24)} appStoreState=${v.attributes.appStoreState}  Build ${b ? buildNummer.get(b) : '—'}  angelegt ${v.attributes.createdDate?.slice(0, 10)}`)
}

const einreichungen = await asc('GET',
  `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&limit=50&fields[reviewSubmissions]=state,submittedDate,platform`)
console.log('\nEinreichungen zur Review (iOS):')
if (einreichungen.data.length === 0) console.log('  keine')
const offeneEinreichungen = []
for (const e of einreichungen.data) {
  const posten = await asc('GET',
    `/v1/reviewSubmissions/${e.id}/items?include=appStoreVersion&fields[reviewSubmissionItems]=state,appStoreVersion&fields[appStoreVersions]=versionString`)
  const vs = (posten.included ?? []).filter((i) => i.type === 'appStoreVersions').map((i) => i.attributes.versionString)
  const ps = posten.data.map((p) => p.attributes.state)
  console.log(`  ${e.id}  ${String(e.attributes.state).padEnd(20)} eingereicht ${e.attributes.submittedDate?.slice(0, 16) ?? '—'}  Versionen: ${vs.join(', ') || '—'}  Posten: ${ps.join(', ') || '—'}`)
  if (!['COMPLETE', 'CANCELING'].includes(e.attributes.state)) offeneEinreichungen.push({ ...e, versionen: vs })
}

const builds = await asc('GET',
  `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=40&include=preReleaseVersion` +
  '&fields[builds]=version,processingState,uploadedDate,expired,usesNonExemptEncryption,preReleaseVersion&fields[preReleaseVersions]=version')
const vorab = new Map((builds.included ?? []).filter((i) => i.type === 'preReleaseVersions').map((p) => [p.id, p.attributes.version]))
const alleBuilds = builds.data.map((b) => ({ ...b, marketing: vorab.get(b.relationships?.preReleaseVersion?.data?.id) }))
console.log('\nBuilds bei Apple (neueste 40):')
for (const b of alleBuilds) {
  console.log(`  ${String(b.marketing).padEnd(8)} (${b.attributes.version})  ${b.attributes.processingState.padEnd(10)} hochgeladen ${b.attributes.uploadedDate?.slice(0, 16)}  abgelaufen=${b.attributes.expired}  Verschlüsselung=${b.attributes.usesNonExemptEncryption}`)
}

// ---------- Prüfen ----------
const kandidaten = alleBuilds.filter((b) => b.marketing === VERSION && (!BUILD || b.attributes.version === BUILD))
const build = kandidaten.find((b) => b.attributes.processingState === 'VALID' && !b.attributes.expired)
if (!build) fehler(`Kein gültiger Build ${VERSION}${BUILD ? ` (${BUILD})` : ''} bei Apple. Erst über TestFlight hochladen.`)
if (build.attributes.usesNonExemptEncryption !== false) {
  fehler(`Build ${build.attributes.version}: Export-Compliance nicht beantwortet (usesNonExemptEncryption=${build.attributes.usesNonExemptEncryption}). In App Store Connect beim Build beantworten.`)
}
console.log(`\nBuild für die Einreichung: ${VERSION} (${build.attributes.version}), id ${build.id}`)

const blockiert = versionen.find((v) => IN_PRUEFUNG.has(zustand(v)) || IN_PRUEFUNG.has(v.attributes.appStoreState))
if (blockiert) fehler(`Version ${blockiert.attributes.versionString} ist schon in Prüfung (${zustand(blockiert)}). Nichts eingereicht.`)

let version = versionen.find((v) => v.attributes.versionString === VERSION)
let plan
if (version) {
  if (!BEARBEITBAR.has(zustand(version)) && !BEARBEITBAR.has(version.attributes.appStoreState)) {
    fehler(`Version ${VERSION} steht auf ${zustand(version)} und lässt sich nicht mehr bearbeiten.`)
  }
  plan = `Version ${VERSION} wiederverwenden (${zustand(version)})`
} else {
  const offen = versionen.find((v) => BEARBEITBAR.has(zustand(v)) || BEARBEITBAR.has(v.attributes.appStoreState))
  if (offen) {
    version = offen
    plan = `offene Version ${offen.attributes.versionString} (${zustand(offen)}) auf ${VERSION} umbenennen und wiederverwenden`
  } else {
    plan = `Version ${VERSION} neu anlegen`
  }
}

const fremdeEinreichung = offeneEinreichungen.find((e) => e.versionen.some((v) => v !== VERSION && v !== version?.attributes.versionString))
if (fremdeEinreichung) fehler(`Offene Einreichung ${fremdeEinreichung.id} (${fremdeEinreichung.attributes.state}) enthält andere Versionen: ${fremdeEinreichung.versionen.join(', ')}.`)
const wiederEinreichung = offeneEinreichungen.find((e) => ['READY_FOR_REVIEW', 'UNRESOLVED_ISSUES'].includes(e.attributes.state))

console.log('\nPlan:')
console.log(`  1. ${plan}, Freigabe: nach der Prüfung (AFTER_APPROVAL)`)
console.log(`  2. Build ${build.attributes.version} zuordnen`)
console.log(`  3. «Neu in dieser Version» setzen: ${notizen ? notizen.map((n) => n.language).join(', ') : 'nein (keine Datei)'}`)
console.log(`  4. ${wiederEinreichung ? `Einreichung ${wiederEinreichung.id} (${wiederEinreichung.attributes.state}) wiederverwenden` : 'neue Einreichung anlegen'} und zur Review abschicken`)

if (version) await pruefeTexte(version.id, false)

if (TROCKEN) {
  console.log('\nTrockenlauf: nichts geändert.')
  process.exit(0)
}

// ---------- Schreiben ----------
if (!version) {
  const neu = await asc('POST', '/v1/appStoreVersions', {
    data: {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: VERSION, releaseType: 'AFTER_APPROVAL' },
      relationships: { app: { data: { type: 'apps', id: app.id } } },
    },
  })
  version = neu.data
  console.log(`\nVersion ${VERSION} angelegt (${version.id}).`)
} else if (version.attributes.versionString !== VERSION || version.attributes.releaseType !== 'AFTER_APPROVAL') {
  await asc('PATCH', `/v1/appStoreVersions/${version.id}`, {
    data: { type: 'appStoreVersions', id: version.id, attributes: { versionString: VERSION, releaseType: 'AFTER_APPROVAL' } },
  })
  console.log(`\nVersion ${version.id} auf ${VERSION}, AFTER_APPROVAL gesetzt.`)
}

await asc('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: build.id } })
console.log(`Build ${build.attributes.version} zugeordnet.`)

await pruefeTexte(version.id, true)

let einreichung = wiederEinreichung
if (!einreichung) {
  einreichung = (await asc('POST', '/v1/reviewSubmissions', {
    data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: app.id } } } },
  })).data
  console.log(`Einreichung ${einreichung.id} angelegt.`)
}
const vorhandenePosten = await asc('GET', `/v1/reviewSubmissions/${einreichung.id}/items?include=appStoreVersion`)
const schonDrin = (vorhandenePosten.data ?? []).some((p) => p.relationships?.appStoreVersion?.data?.id === version.id)
if (!schonDrin) {
  await asc('POST', '/v1/reviewSubmissionItems', {
    data: {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: { data: { type: 'reviewSubmissions', id: einreichung.id } },
        appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } },
      },
    },
  })
  console.log(`Version ${VERSION} zur Einreichung hinzugefügt.`)
}
const abgeschickt = await asc('PATCH', `/v1/reviewSubmissions/${einreichung.id}`, {
  data: { type: 'reviewSubmissions', id: einreichung.id, attributes: { submitted: true } },
})
console.log(`\nEingereicht: ${abgeschickt.data.attributes.state}, ${abgeschickt.data.attributes.submittedDate ?? ''}`)

const danach = await asc('GET', `/v1/appStoreVersions/${version.id}?fields[appStoreVersions]=versionString,appStoreState,appVersionState`)
console.log(`Version ${danach.data.attributes.versionString}: ${zustand(danach.data)} (appStoreState=${danach.data.attributes.appStoreState})`)

// «Neu»-Text je Sprache setzen (schreiben=true) bzw. nur zeigen; Bilder je Sprache zählen.
async function pruefeTexte(versionId, schreiben) {
  const lok = await asc('GET', `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,whatsNew`)
  for (const l of lok.data) {
    const sets = await asc('GET', `/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?fields[appScreenshotSets]=screenshotDisplayType&include=appScreenshots&limit[appScreenshots]=10`)
    const bilder = (sets.included ?? []).filter((i) => i.type === 'appScreenshots').length
    console.log(`  Sprache ${l.attributes.locale}: ${sets.data.length} Bildersätze, ${bilder} Bilder, «Neu» bisher: ${l.attributes.whatsNew ? 'gesetzt' : 'leer'}`)
    if (!schreiben || !notizen) continue
    const passend = notizen.find((n) => n.language === l.attributes.locale)
      ?? notizen.find((n) => n.language.split('-')[0] === l.attributes.locale.split('-')[0])
      ?? notizen[0]
    await asc('PATCH', `/v1/appStoreVersionLocalizations/${l.id}`, {
      data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { whatsNew: passend.text } },
    })
    console.log(`    «Neu» gesetzt (${passend.language}).`)
  }
}
