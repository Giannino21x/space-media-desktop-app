// «Apple-Zustand»: zeigt, was Apple über die iOS-App weiss, ohne etwas zu ändern.
//
//   - Builds (neueste 10): processingState, Version, Build-Nummer, Datum, TestFlight-Zustand
//   - Upload-Meldungen je Build (buildUploads: Fehler, Warnungen, Hinweise), soweit die API sie liefert
//   - App-Store-Versionen: appVersionState/appStoreState, Build
//   - Einreichungen zur Review (reviewSubmissions) samt Posten
//
// Mit WARTE_BUILD=<Build-Nummer> wartet es zuerst, bis Apple diesen Build verarbeitet hat
// (höchstens WARTE_MINUTEN, Standard 30). Ende:
//   VALID                     -> grün
//   INVALID / FAILED          -> rot (Exit 1)
//   Zeit abgelaufen / fehlt   -> gelb (Warnung, Exit 0)
//
// Schreibt in die Konsole und, wenn gesetzt, nach GITHUB_STEP_SUMMARY. Schlüssel und Token
// erscheinen nie in der Ausgabe.
import { appendFileSync } from 'node:fs'
import { ascClient } from './asc-api.mjs'

const {
  BUNDLE_ID = 'ch.spacemedia.app',
  WARTE_BUILD = '', WARTE_VERSION = '',
  GITHUB_STEP_SUMMARY,
} = process.env
const WARTE_MINUTEN = Number(process.env.WARTE_MINUTEN || 30)
const INTERVALL_S = Number(process.env.INTERVALL_S || 60)

const asc = ascClient()
const zusammenfassung = []
const md = (zeile = '') => zusammenfassung.push(zeile)
const tag = (d) => (d ? d.replace('T', ' ').slice(0, 16) : '—')
const zelle = (t) => String(t ?? '—').replace(/\|/g, '\\|').replace(/\n/g, ' ')
const schlaf = (s) => new Promise((r) => setTimeout(r, s * 1000))

function schreibeZusammenfassung() {
  if (!GITHUB_STEP_SUMMARY) return
  appendFileSync(GITHUB_STEP_SUMMARY, `${zusammenfassung.join('\n')}\n`)
}

async function lies(pfad) {
  try { return { daten: await asc('GET', pfad) } } catch (e) { return { fehler: e } }
}

// ---------- App ----------
const apps = await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=name,bundleId`)
const app = apps.data.find((a) => a.attributes.bundleId === BUNDLE_ID)
if (!app) {
  console.error(`App ${BUNDLE_ID} nicht gefunden.`)
  process.exit(1)
}
console.log(`App: ${app.attributes.name} (${app.id})`)
md(`## Apple-Zustand: ${app.attributes.name}`)
md(`Stand ${tag(new Date().toISOString())} UTC, gelesen über die App-Store-Connect-API.`)
md()

// ---------- Upload-Meldungen (buildUploads) ----------
// Apple führt seit 2025 je Upload einen Datensatz mit Zustand, Fehlern, Warnungen und Hinweisen.
// Fehlt der Endpunkt oder die Berechtigung, steht das in der Ausgabe statt eines Abbruchs.
async function leseUploads() {
  const versuche = [
    `/v1/apps/${app.id}/buildUploads?limit=50&sort=-uploadedDate`,
    `/v1/apps/${app.id}/buildUploads?limit=50`,
  ]
  let letzterFehler
  for (const pfad of versuche) {
    const { daten, fehler } = await lies(pfad)
    if (daten) return { uploads: daten.data ?? [] }
    letzterFehler = fehler
    if (fehler.status !== 400) break
  }
  return { uploads: null, fehler: letzterFehler }
}

const meldungen = (liste) => (Array.isArray(liste) ? liste : [])
  .map((m) => [m.code, m.description ?? m.message ?? m.title ?? m.detail].filter(Boolean).join(' '))
  .filter(Boolean)

function uploadInfo(u) {
  const s = u.attributes?.state
  const zustand = typeof s === 'string' ? s : s?.state
  return {
    version: u.attributes?.cfBundleShortVersionString,
    build: u.attributes?.cfBundleVersion,
    datum: u.attributes?.uploadedDate ?? u.attributes?.createdDate,
    zustand,
    fehler: meldungen(s?.errors),
    warnungen: meldungen(s?.warnings),
    hinweise: meldungen(s?.infos),
  }
}

// ---------- Warten auf den eben hochgeladenen Build ----------
let ergebnis = 'kein Warten'
let rot = false
if (WARTE_BUILD) {
  const ziel = `${WARTE_VERSION ? `${WARTE_VERSION} ` : ''}(${WARTE_BUILD})`
  console.log(`\nWarte auf Verarbeitung von Build ${ziel}, höchstens ${WARTE_MINUTEN} Minuten …`)
  const ende = Date.now() + WARTE_MINUTEN * 60_000
  let zuletzt = ''
  for (;;) {
    const { daten } = await lies(
      `/v1/builds?filter[app]=${app.id}&filter[version]=${encodeURIComponent(WARTE_BUILD)}` +
      '&include=preReleaseVersion&fields[builds]=version,processingState,uploadedDate,preReleaseVersion&fields[preReleaseVersions]=version&limit=10')
    const vorab = new Map((daten?.included ?? []).filter((i) => i.type === 'preReleaseVersions').map((p) => [p.id, p.attributes.version]))
    const build = (daten?.data ?? []).find((b) => !WARTE_VERSION || vorab.get(b.relationships?.preReleaseVersion?.data?.id) === WARTE_VERSION)
    const { uploads } = await leseUploads()
    const upload = (uploads ?? []).map(uploadInfo)
      .find((u) => u.build === WARTE_BUILD && (!WARTE_VERSION || u.version === WARTE_VERSION))

    const bz = build?.attributes.processingState
    const uz = upload?.zustand
    const jetzt = `Build: ${bz ?? 'noch nicht sichtbar'}, Upload: ${uz ?? '—'}`
    if (jetzt !== zuletzt) console.log(`  ${tag(new Date().toISOString())}  ${jetzt}`)
    zuletzt = jetzt

    if (bz === 'VALID') { ergebnis = `VALID: Build ${ziel} ist verarbeitet.`; break }
    if (bz === 'INVALID' || bz === 'FAILED' || uz === 'FAILED') {
      ergebnis = `${bz ?? uz}: Apple hat Build ${ziel} nicht angenommen.`
      if (upload?.fehler.length) ergebnis += ` Fehler: ${upload.fehler.join('; ')}`
      rot = true
      break
    }
    if (Date.now() >= ende) {
      ergebnis = `Nach ${WARTE_MINUTEN} Minuten noch nicht fertig (${jetzt}). In App Store Connect nachsehen oder diesen Ablauf erneut starten.`
      console.log(`::warning title=Apple-Zustand::${ergebnis}`)
      break
    }
    await schlaf(INTERVALL_S)
  }
  console.log(`\n${ergebnis}`)
  if (rot) console.log(`::error title=Apple-Zustand::${ergebnis}`)
  md(`### Build ${ziel}`)
  md(`${rot ? '🔴' : ergebnis.startsWith('VALID') ? '🟢' : '🟡'} ${zelle(ergebnis)}`)
  md()
}

// ---------- Builds (neueste 10) ----------
const { uploads, fehler: uploadFehler } = await leseUploads()
const uploadListe = (uploads ?? []).map(uploadInfo)
const builds = await asc('GET',
  `/v1/builds?filter[app]=${app.id}&sort=-uploadedDate&limit=10&include=preReleaseVersion,buildBetaDetail` +
  '&fields[builds]=version,processingState,uploadedDate,expired,usesNonExemptEncryption,preReleaseVersion,buildBetaDetail' +
  '&fields[preReleaseVersions]=version&fields[buildBetaDetails]=internalBuildState,externalBuildState')
const vorab = new Map((builds.included ?? []).filter((i) => i.type === 'preReleaseVersions').map((p) => [p.id, p.attributes.version]))
const beta = new Map((builds.included ?? []).filter((i) => i.type === 'buildBetaDetails').map((d) => [d.id, d.attributes]))

console.log('\nBuilds bei Apple (neueste 10):')
md('### Builds (neueste 10)')
md('| Version | Build | processingState | hochgeladen (UTC) | TestFlight intern / extern | abgelaufen | Upload-Datensatz: Meldungen |')
md('|---|---|---|---|---|---|---|')
for (const b of builds.data) {
  const version = vorab.get(b.relationships?.preReleaseVersion?.data?.id)
  const d = beta.get(b.relationships?.buildBetaDetail?.data?.id) ?? {}
  const u = uploadListe.find((x) => x.build === b.attributes.version && (!x.version || x.version === version))
  const texte = u ? [
    ...u.fehler.map((t) => `Fehler: ${t}`),
    ...u.warnungen.map((t) => `Warnung: ${t}`),
    ...u.hinweise.map((t) => `Hinweis: ${t}`),
  ] : []
  const meldung = uploads === null ? 'nicht lesbar'
    : u ? `${u.zustand ?? '—'}: ${texte.join('; ') || 'keine Meldung'}` : 'kein Upload-Datensatz'
  console.log(`  ${String(version).padEnd(8)} (${b.attributes.version})  ${String(b.attributes.processingState).padEnd(10)} ` +
    `hochgeladen ${tag(b.attributes.uploadedDate)}  TestFlight ${d.internalBuildState ?? '—'} / ${d.externalBuildState ?? '—'}  ` +
    `abgelaufen=${b.attributes.expired}  Upload ${uploads === null ? 'nicht lesbar' : u?.zustand ?? '—'}`)
  for (const t of texte) console.log(`      ${t}`)
  md(`| ${zelle(version)} | ${zelle(b.attributes.version)} | ${zelle(b.attributes.processingState)} | ${tag(b.attributes.uploadedDate)} | ` +
    `${zelle(d.internalBuildState)} / ${zelle(d.externalBuildState)} | ${b.attributes.expired ? 'ja' : 'nein'} | ${zelle(meldung)} |`)
}
md()

// Uploads, zu denen (noch) kein Build gehört, etwa abgelehnte oder laufende.
if (uploads === null) {
  console.log(`\nUpload-Meldungen (buildUploads) nicht lesbar: ${uploadFehler?.message.split('\n')[0]}`)
  md(`Upload-Meldungen (buildUploads) nicht lesbar: ${zelle(uploadFehler?.message.split('\n')[0])}`)
  md()
} else {
  // Nur Uploads, die Apple abgelehnt hat oder die Fehler tragen und zu keinem der Builds oben gehören.
  const ohneBuild = uploadListe
    .filter((u) => u.zustand === 'FAILED' || u.fehler.length > 0)
    .filter((u) => !builds.data.some((b) => b.attributes.version === u.build))
    .slice(0, 10)
  if (ohneBuild.length) {
    console.log('\nUploads ohne Build in der Liste oben:')
    md('### Abgelehnte Uploads ohne Build')
    md('| Version | Build | Upload-Zustand | Datum (UTC) | Meldungen |')
    md('|---|---|---|---|---|')
    for (const u of ohneBuild) {
      const texte = [...u.fehler.map((t) => `Fehler: ${t}`), ...u.warnungen.map((t) => `Warnung: ${t}`), ...u.hinweise.map((t) => `Hinweis: ${t}`)]
      console.log(`  ${String(u.version).padEnd(8)} (${u.build})  ${u.zustand}  ${tag(u.datum)}  ${texte.join('; ')}`)
      md(`| ${zelle(u.version)} | ${zelle(u.build)} | ${zelle(u.zustand)} | ${tag(u.datum)} | ${zelle(texte.join('; ') || 'keine')} |`)
    }
    md()
  }
}

// ---------- App-Store-Versionen ----------
const versionen = await asc('GET',
  `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=10&include=build` +
  '&fields[appStoreVersions]=versionString,appStoreState,appVersionState,releaseType,createdDate,build&fields[builds]=version')
const buildNummer = new Map((versionen.included ?? []).filter((i) => i.type === 'builds').map((b) => [b.id, b.attributes.version]))
console.log('\nApp-Store-Versionen (iOS):')
md('### App-Store-Versionen (iOS)')
md('| Version | appVersionState | appStoreState | Build | Freigabe | angelegt |')
md('|---|---|---|---|---|---|')
for (const v of versionen.data) {
  const b = v.relationships?.build?.data?.id
  const a = v.attributes
  console.log(`  ${a.versionString.padEnd(8)} appVersionState=${a.appVersionState ?? '—'}  appStoreState=${a.appStoreState ?? '—'}  ` +
    `Build ${b ? buildNummer.get(b) : '—'}  ${a.releaseType ?? ''}  angelegt ${a.createdDate?.slice(0, 10)}`)
  md(`| ${zelle(a.versionString)} | ${zelle(a.appVersionState)} | ${zelle(a.appStoreState)} | ${zelle(b ? buildNummer.get(b) : null)} | ${zelle(a.releaseType)} | ${zelle(a.createdDate?.slice(0, 10))} |`)
}
md()

// ---------- Einreichungen zur Review ----------
const einreichungen = await asc('GET',
  `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&limit=10&fields[reviewSubmissions]=state,submittedDate,platform`)
console.log('\nEinreichungen zur Review (iOS, neueste 10):')
md('### Einreichungen zur Review (iOS)')
md('| Einreichung | Zustand | eingereicht (UTC) | Versionen | Posten-Zustand |')
md('|---|---|---|---|---|')
if (einreichungen.data.length === 0) {
  console.log('  keine')
  md('| keine | | | | |')
}
for (const e of einreichungen.data) {
  const { daten: posten } = await lies(
    `/v1/reviewSubmissions/${e.id}/items?include=appStoreVersion&fields[reviewSubmissionItems]=state,appStoreVersion&fields[appStoreVersions]=versionString`)
  const vs = (posten?.included ?? []).filter((i) => i.type === 'appStoreVersions').map((i) => i.attributes.versionString)
  const ps = (posten?.data ?? []).map((p) => p.attributes.state)
  console.log(`  ${e.id}  ${String(e.attributes.state).padEnd(20)} eingereicht ${tag(e.attributes.submittedDate)}  Versionen: ${vs.join(', ') || '—'}  Posten: ${ps.join(', ') || '—'}`)
  md(`| ${e.id.slice(0, 8)}… | ${zelle(e.attributes.state)} | ${tag(e.attributes.submittedDate)} | ${zelle(vs.join(', ') || null)} | ${zelle(ps.join(', ') || null)} |`)
}
md()

// ---------- Was die API nicht zeigt ----------
const luecken = [
  'Ablehnungsgründe und Nachrichten des Review-Teams (Resolution Center): kein Endpunkt; bei REJECTED/UNRESOLVED_ISSUES in App Store Connect nachlesen.',
  'Mails von Apple zu einem Upload (z. B. ITMS-90725, SDK-Warnungen): buildUploads hätte Felder für Fehler/Warnungen, '
    + 'aber Uploads über xcodebuild (ab 1.0.6 (1004)) bleiben dort AWAITING_UPLOAD ohne Meldung; ITMS-90725 zu 1.0.8 (1012) fehlt. Nur im Postfach.',
  'Export-Compliance-Fragen, Altersfreigabe, Datenschutz: erst als Fehler beim Einreichen (associatedErrors), nicht als Zustand.',
]
console.log('\nNicht über die API sichtbar:')
for (const l of luecken) console.log(`  - ${l}`)
md('<details><summary>Nicht über die API sichtbar</summary>')
md()
for (const l of luecken) md(`- ${l}`)
md()
md('</details>')

schreibeZusammenfassung()
process.exit(rot ? 1 : 0)
