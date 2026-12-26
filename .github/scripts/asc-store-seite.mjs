// Store-Seite der iOS-App über die App-Store-Connect-API auf den Stand von store/ios/ bringen:
// Name, Untertitel, Beschreibung, Werbetext, Stichwörter, Links, Notiz an die Prüfung und die
// Bilder je Gerät. Reicht nichts ein (das macht asc-einreichen.mjs).
//
//   VERSION=1.0.10 BUILD=1014 TROCKEN=0 node .github/scripts/asc-store-seite.mjs
//
// Ablauf
//   1. Offene App-Store-Version VERSION suchen; fehlt sie, anlegen (oder eine offene andere
//      Version umbenennen, wie asc-einreichen.mjs). Mit BUILD: diesen Build zuordnen.
//   2. Texte aus store/ios/<sprache>/texte.json an die Version (Beschreibung, Werbetext,
//      Stichwörter, Links; mit NOTIZEN_DATEI=release_notes.json auch «Neu in dieser Version») und an die bearbeitbare App-Info (Name, Untertitel). Lehnt Apple
//      den Namen ab (etwa: schon vergeben), bleibt der alte, der Lauf geht weiter und meldet es.
//   3. Notiz an die Prüfung (nur das Feld «notes»; Testkonto und Kontakt bleiben, wie sie sind).
//   4. Bilder aus store/ios/<sprache>/<geraet>/ in Dateinamen-Reihenfolge. Sind sie schon so bei
//      Apple (gleiche Prüfsummen, gleiche Reihenfolge), bleibt der Satz unberührt. Bildersätze
//      anderer Grössen derselben Geräteklasse (alte 6.5-Zoll-Bilder) werden geleert, damit
//      Apple überall die neuen Bilder zeigt.
//
// TROCKEN=1 (Standard) liest nur und vergleicht store/ios Feld für Feld und Bild für Bild mit der Zielversion; gibt es
// die noch nicht, mit der offenen Version, die umbenannt würde, sonst mit der zuletzt verkauften.
//
// Schutz gegen einen alten Stand: weicht store/ios von der Seite der zuletzt verkauften Version ab (ohne «Neu in dieser
// Version»), bricht der echte Lauf vor dem ersten Schreiben ab. Nur SEITE_AENDERN=ja erlaubt es. Der Trockenlauf meldet es.
// Schlüssel: wie asc-api.mjs (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 oder ASC_KEY_PATH).
// Schlüssel und Token erscheinen nie in der Ausgabe.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ascClient } from './asc-api.mjs'
import { abweichungen, istVerkauft, schlusszeile, vergleicheSeite, zaehle, zeigeVergleich, zuletztVerkauft } from './store-vergleich.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const {
  BUNDLE_ID = 'ch.spacemedia.app',
  VERSION, BUILD = '', NOTIZEN_DATEI = '',
  STORE_ORDNER = resolve(HIER, '../../store/ios'),
  GITHUB_STEP_SUMMARY, GITHUB_REF_NAME,
} = process.env
const TROCKEN = process.env.TROCKEN !== '0'
const SEITE_AENDERN = process.env.SEITE_AENDERN || 'nein'

// Ordnername -> Apples screenshotDisplayType und erlaubte Pixelmasse (Hochformat).
const GERAETE = {
  iphone: { typ: 'APP_IPHONE_67', masse: [[1320, 2868], [1290, 2796]], klasse: 'iphone' },
  ipad: { typ: 'APP_IPAD_PRO_3GEN_129', masse: [[2064, 2752], [2048, 2732]], klasse: 'ipad' },
}
const KLASSE = (typ) => (typ.startsWith('APP_IPHONE') ? 'iphone' : typ.startsWith('APP_IPAD') ? 'ipad' : 'andere')
const GRENZEN = { name: 30, subtitle: 30, promotionalText: 170, keywords: 100, description: 4000 }
const BEARBEITBAR = new Set(['PREPARE_FOR_SUBMISSION', 'READY_FOR_REVIEW', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'])
// App-Infos, die Apple noch ändern lässt (die anderen gehören zur Version im Store).
const INFO_BEARBEITBAR = new Set(['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'READY_FOR_REVIEW'])
// Versionen, die schon bei Apple liegen oder auf Freigabe warten (wie in asc-einreichen.mjs): dann wird nichts geschrieben.
const IN_PRUEFUNG = new Set([
  'WAITING_FOR_REVIEW', 'IN_REVIEW', 'WAITING_FOR_EXPORT_COMPLIANCE', 'ACCEPTED',
  'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE', 'PROCESSING_FOR_DISTRIBUTION',
])

const zusammenfassung = []
const sag = (zeile = '') => { console.log(zeile); zusammenfassung.push(zeile) }
const warn = (text) => { sag(`WARNUNG: ${text}`); console.log(`::warning title=Store-Seite::${text}`) }
function abbruch(text) {
  console.error(`\nABBRUCH: ${text}`)
  schreibeZusammenfassung()
  process.exit(1)
}
// Zustand bei Apple lässt keinen Lauf zu: im echten Lauf ein Abbruch, im Trockenlauf eine Warnung. Der Trockenlauf
// geht danach weiter bis zum Vergleich und endet mit Exit 0, damit die Schritte danach ihre eigene Diagnose zeigen.
function stopp(text) {
  if (!TROCKEN) abbruch(text)
  warn(`Trockenlauf, würde abbrechen: ${text}`)
}
function schreibeZusammenfassung() {
  if (!GITHUB_STEP_SUMMARY) return
  appendFileSync(GITHUB_STEP_SUMMARY, `## Store-Seite\n\n\`\`\`\n${zusammenfassung.join('\n')}\n\`\`\`\n`)
}
const zustand = (v) => v.attributes.appVersionState ?? v.attributes.appStoreState
const md5 = (puffer) => createHash('md5').update(puffer).digest('hex')

// PNG-Breite und -Höhe aus dem IHDR-Block.
function pngMasse(puffer) {
  if (puffer.readUInt32BE(0) !== 0x89504e47) return null
  return [puffer.readUInt32BE(16), puffer.readUInt32BE(20)]
}

// Woher store/ios stammt: der Stand, von dem der Workflow gestartet wurde. Das Datum braucht die ganze Geschichte
// (fetch-depth: 0); in einem flachen Checkout wäre es falsch und wird deshalb nicht genannt.
function herkunft() {
  const git = (...args) => execFileSync('git', ['-C', STORE_ORDNER, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  try {
    const stand = `Branch ${GITHUB_REF_NAME || git('branch', '--show-current') || '(keiner)'}, Commit ${git('rev-parse', 'HEAD')}`
    const zuletzt = git('rev-parse', '--is-shallow-repository') === 'true' ? 'unbekannt (flacher Checkout)' : git('log', '-1', '--format=%cs (%h)', '--', '.')
    return `${stand}; zuletzt geändert ${zuletzt || 'unbekannt'}`
  } catch { return 'unbekannt (kein Git-Stand lesbar)' }
}
sag(`store/ios stammt von: ${herkunft()}`)

// ---------- Inhalt aus dem Repo lesen und prüfen ----------
if (!['ja', 'nein'].includes(SEITE_AENDERN)) abbruch(`SEITE_AENDERN «${SEITE_AENDERN}» unbekannt, erlaubt: ja, nein.`)
if (!VERSION) abbruch('VERSION fehlt.')
if (!existsSync(STORE_ORDNER)) abbruch(`${STORE_ORDNER} fehlt.`)

const sprachen = readdirSync(STORE_ORDNER).filter((n) => statSync(join(STORE_ORDNER, n)).isDirectory())
const inhalt = {}
for (const sprache of sprachen) {
  const ordner = join(STORE_ORDNER, sprache)
  const texte = JSON.parse(readFileSync(join(ordner, 'texte.json'), 'utf8'))
  for (const [feld, grenze] of Object.entries(GRENZEN)) {
    const wert = texte[feld]
    if (wert != null && [...wert].length > grenze) abbruch(`${sprache}: ${feld} hat ${[...wert].length} Zeichen, erlaubt sind ${grenze}.`)
  }
  if (texte.keywords && /,\s/.test(texte.keywords)) abbruch(`${sprache}: Stichwörter ohne Leerzeichen nach dem Komma trennen.`)
  const bilder = {}
  for (const [geraet, def] of Object.entries(GERAETE)) {
    const gOrdner = join(ordner, geraet)
    if (!existsSync(gOrdner)) continue
    const dateien = readdirSync(gOrdner).filter((n) => /\.(png|jpe?g)$/i.test(n)).sort()
    if (dateien.length > 10) abbruch(`${sprache}/${geraet}: höchstens 10 Bilder, gefunden ${dateien.length}.`)
    bilder[geraet] = dateien.map((name) => {
      const puffer = readFileSync(join(gOrdner, name))
      const masse = pngMasse(puffer)
      if (!masse || !def.masse.some(([b, h]) => b === masse[0] && h === masse[1])) {
        abbruch(`${sprache}/${geraet}/${name}: ${masse ? masse.join('×') : 'kein PNG'}, erlaubt ${def.masse.map((m) => m.join('×')).join(' oder ')}.`)
      }
      return { name, puffer, groesse: puffer.length, pruefsumme: md5(puffer) }
    })
  }
  inhalt[sprache] = { texte, bilder }
}

const notizen = NOTIZEN_DATEI ? JSON.parse(readFileSync(NOTIZEN_DATEI, 'utf8')) : null

const client = (() => { try { return ascClient() } catch (e) { return abbruch(e.message) } })()
const asc = (methode, pfad, body) => {
  if (TROCKEN && methode !== 'GET') abbruch(`Trockenlauf darf nur lesen, nicht ${methode}.`)
  return client(methode, pfad, body)
}

const VERSIONS_FELDER = ['description', 'promotionalText', 'keywords', 'marketingUrl', 'supportUrl']
// Texte für die Version in einer Sprache. «Neu in dieser Version» kommt aus release_notes.json des Stands, nicht aus texte.json.
function sollVersion(sprache) {
  const { texte } = inhalt[sprache]
  const soll = Object.fromEntries(VERSIONS_FELDER.filter((f) => texte[f] != null).map((f) => [f, texte[f]]))
  const passend = notizen?.find((n) => n.language === sprache) ?? notizen?.find((n) => n.language.split('-')[0] === sprache.split('-')[0])
  if (passend) soll.whatsNew = passend.text
  return soll
}
const notiz = inhalt[sprachen[0]]?.texte.reviewNotes
const PRUEF_NAME = (process.env.APP_REVIEW_EMAIL ?? '').trim()
const PRUEF_WORT = process.env.APP_REVIEW_PASSWORT ?? ''
const mitKonto = !!(PRUEF_NAME && PRUEF_WORT)
const eingetragen = (d) => !!(d?.attributes?.demoAccountRequired && d?.attributes?.demoAccountName)

sag(`Modus: ${TROCKEN ? 'TROCKENLAUF (nichts wird geändert)' : 'ECHT (Store-Seite wird geschrieben, nichts eingereicht)'}`)
sag(`Ziel: Version ${VERSION}${BUILD ? `, Build ${BUILD}` : ''}; Sprachen im Repo: ${sprachen.join(', ')}`)

// ---------- App und Version ----------
const app = (await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=name,bundleId,primaryLocale`)).data
  .find((a) => a.attributes.bundleId === BUNDLE_ID)
if (!app) abbruch(`App ${BUNDLE_ID} nicht gefunden.`)
sag(`App: ${app.attributes.name} (${app.id})`)

const versionen = (await asc('GET',
  `/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=50&include=build&fields[builds]=version` +
  '&fields[appStoreVersions]=versionString,appStoreState,appVersionState,releaseType,build')).data
// Dieselben Sperren wie asc-einreichen.mjs, bevor etwas angelegt, umbenannt oder geschrieben wird.
const blockiert = versionen.find((v) => IN_PRUEFUNG.has(zustand(v)) || IN_PRUEFUNG.has(v.attributes.appStoreState))
if (blockiert) stopp(`Version ${blockiert.attributes.versionString} ist schon in Prüfung (${zustand(blockiert)}). Nichts geschrieben.`)
const einreichungen = (await asc('GET', `/v1/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&limit=50&fields[reviewSubmissions]=state`)).data
for (const e of einreichungen.filter((x) => !['COMPLETE', 'CANCELING', 'READY_FOR_REVIEW', 'UNRESOLVED_ISSUES'].includes(x.attributes.state))) {
  stopp(`Einreichung ${e.id} ist offen (${e.attributes.state}). Nichts geschrieben.`)
}
let version = versionen.find((v) => v.attributes.versionString === VERSION)
if (version && !BEARBEITBAR.has(zustand(version))) stopp(`Version ${VERSION} steht auf ${zustand(version)} und lässt sich nicht mehr bearbeiten.`)
const offen = version ? null : versionen.find((v) => BEARBEITBAR.has(zustand(v)))

let build = null
if (BUILD) {
  const builds = (await asc('GET', `/v1/builds?filter[app]=${app.id}&filter[version]=${BUILD}&filter[preReleaseVersion.version]=${VERSION}&fields[builds]=version,processingState,expired,usesNonExemptEncryption`)).data
  build = builds.find((b) => b.attributes.processingState === 'VALID' && !b.attributes.expired)
  if (!build) stopp(`Kein gültiger Build ${VERSION} (${BUILD}) bei Apple.`)
  else if (build.attributes.usesNonExemptEncryption !== false) warn(`Build ${BUILD}: Export-Compliance nicht beantwortet.`)
}

// ---------- Schutz gegen einen alten Stand ----------
const sollSeite = { sprachen: Object.fromEntries(sprachen.map((sprache, i) => {
  const { texte, bilder } = inhalt[sprache]
  const felder = sollVersion(sprache)
  for (const f of ['name', 'subtitle']) if (texte[f] != null) felder[f] = texte[f]
  if (i === 0 && notiz != null) felder.reviewNotes = notiz
  return [sprache, { felder, bilder }]
})) }
const verkauft = zuletztVerkauft(versionen)
const verkaufteSeite = verkauft ? await leseSeite(verkauft) : null
const abweichend = verkauft ? abweichungen(vergleicheSeite(verkaufteSeite, sollSeite)) : ['keine verkaufte Version gefunden, kein Vergleich möglich']
if (abweichend.length === 0) sag(`Schutz: store/ios stimmt mit der Seite der zuletzt verkauften Version ${verkauft.attributes.versionString} überein (ohne «Neu in dieser Version»).`)
else {
  const text = `store/ios weicht von der Seite der zuletzt verkauften Version ${verkauft?.attributes.versionString ?? '—'} ab: ${abweichend.join('; ')}.`
  if (SEITE_AENDERN === 'ja') sag(`Schutz: ${text} Erlaubt mit seite_aendern=ja.`)
  else stopp(`${text} Ist store/ios veraltet? Sonst mit seite_aendern=ja starten.`)
}

// ---------- Trockenlauf: vergleichen und enden ----------
if (TROCKEN) {
  const basis = version ?? offen ?? verkauft
  const seite = !basis ? null : basis === verkauft ? verkaufteSeite : await leseSeite(basis)
  if (version) sag(`Zielversion ${VERSION} gibt es schon (${zustand(version)}).`)
  else sag(offen ? `Offene Version ${offen.attributes.versionString} (${zustand(offen)}) würde zu ${VERSION}.` : `Version ${VERSION} würde neu angelegt (Freigabe von Hand, MANUAL).`)
  sag(`\nVergleich: Version ${basis?.attributes.versionString ?? '(keine)'} bei Apple -> store/ios`)
  // Ohne bearbeitbare App-Info schreibt der echte Lauf Name und Untertitel nicht; dann zählen sie auch hier nicht.
  for (const sprache of sprachen) {
    if (!seite || seite.sprachen[sprache].mitInfo) continue
    warn(`${sprache}: keine passende App-Info, Name und Untertitel werden nicht geschrieben.`)
    for (const f of ['name', 'subtitle']) delete sollSeite.sprachen[sprache].felder[f]
  }
  const vergleich = vergleicheSeite(seite, sollSeite)
  zeigeVergleich(vergleich).forEach((z) => sag(z))
  sag(`Anmeldung für die Prüfung eingetragen: ${seite?.anmeldung ? 'ja' : 'nein'}; würde geschrieben (zählt als 1 Feld): ${mitKonto ? 'ja' : 'nein'}`)
  const zugeordnet = build && version ? (await asc('GET', `/v1/appStoreVersions/${version.id}/relationships/build`)).data?.id : null
  const zahl = zaehle(vergleich, { neueVersion: !version && !offen })
  sag('\nTrockenlauf: nichts geändert.')
  sag(schlusszeile({ felder: zahl.felder + (mitKonto ? 1 : 0), bilder: zahl.bilder, build: build && zugeordnet !== build.id ? 1 : 0 }))
  schreibeZusammenfassung()
  process.exit(0)
}

// ---------- Ab hier nur der echte Lauf ----------
if (!version) {
  if (offen) {
    sag(`Offene Version ${offen.attributes.versionString} (${zustand(offen)}) wird zu ${VERSION}.`)
    await asc('PATCH', `/v1/appStoreVersions/${offen.id}`, { data: { type: 'appStoreVersions', id: offen.id, attributes: { versionString: VERSION } } })
    version = offen
  } else {
    sag(`Version ${VERSION} wird neu angelegt (Freigabe von Hand, MANUAL).`)
    version = (await asc('POST', '/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'IOS', versionString: VERSION, releaseType: 'MANUAL' },
        relationships: { app: { data: { type: 'apps', id: app.id } } },
      },
    })).data
  }
}
sag(`Version ${VERSION}: ${version.id} (${zustand(version)})`)

// ---------- Build ----------
if (build) {
  const jetzt = (await asc('GET', `/v1/appStoreVersions/${version.id}/relationships/build`)).data?.id
  if (jetzt === build.id) sag(`Build ${BUILD} ist schon zugeordnet.`)
  else {
    sag(`Build ${BUILD} zuordnen${jetzt ? ' (ersetzt den bisherigen)' : ''}.`)
    await asc('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: build.id } })
  }
}

// ---------- Texte der Version ----------
const versionsTexte = (await asc('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data
for (const sprache of sprachen) {
  let lok = versionsTexte.find((l) => l.attributes.locale === sprache)
  const soll = sollVersion(sprache)
  if (!lok) {
    sag(`${sprache}: Sprache fehlt an der Version, wird angelegt.`)
    lok = (await asc('POST', '/v1/appStoreVersionLocalizations', {
      data: { type: 'appStoreVersionLocalizations', attributes: { locale: sprache, ...soll }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } },
    })).data
    versionsTexte.push(lok)
    continue
  }
  const anders = Object.keys(soll).filter((f) => (lok.attributes[f] ?? '') !== soll[f])
  sag(`${sprache}: Texte der Version ${anders.length ? `ändern: ${anders.join(', ')}` : 'stimmen schon'}`)
  if (anders.length) {
    await asc('PATCH', `/v1/appStoreVersionLocalizations/${lok.id}`, {
      data: { type: 'appStoreVersionLocalizations', id: lok.id, attributes: Object.fromEntries(anders.map((f) => [f, soll[f]])) },
    })
  }
}

// ---------- Name und Untertitel (App-Info) ----------
const infos = (await asc('GET', `/v1/apps/${app.id}/appInfos`)).data
const info = infos.find((i) => INFO_BEARBEITBAR.has(i.attributes.state ?? i.attributes.appStoreState))
if (!info) warn('Keine bearbeitbare App-Info: Name und Untertitel bleiben (gibt es erst mit einer offenen Version).')
else {
  const infoTexte = (await asc('GET', `/v1/appInfos/${info.id}/appInfoLocalizations`)).data
  for (const sprache of sprachen) {
    const { texte } = inhalt[sprache]
    const lok = infoTexte.find((l) => l.attributes.locale === sprache)
    if (!lok) { warn(`${sprache}: keine App-Info in dieser Sprache, Name und Untertitel übersprungen.`); continue }
    for (const feld of ['subtitle', 'name']) {
      if (texte[feld] == null || lok.attributes[feld] === texte[feld]) {
        sag(`${sprache}: ${feld} stimmt schon («${lok.attributes[feld]}»)`)
        continue
      }
      sag(`${sprache}: ${feld} «${lok.attributes[feld]}» -> «${texte[feld]}»`)
      try {
        await asc('PATCH', `/v1/appInfoLocalizations/${lok.id}`, {
          data: { type: 'appInfoLocalizations', id: lok.id, attributes: { [feld]: texte[feld] } },
        })
        sag(`  gesetzt.`)
      } catch (e) {
        // Beim Namen lehnt Apple etwa ab, wenn ihn schon eine andere App trägt: dann bleibt der alte.
        warn(`${sprache}: ${feld} «${texte[feld]}» abgelehnt, bleibt «${lok.attributes[feld]}».\n${e.message}`)
      }
    }
  }
}

// ---------- Notiz und Anmeldung für die Prüfung ----------
// Anmeldung aus APP_REVIEW_EMAIL / APP_REVIEW_PASSWORT (Geheimnisse, im Workflow maskiert). Die Werte erscheinen nie in
// der Ausgabe: das Log dieses öffentlichen Repos ist öffentlich. Gemeldet wird nur «ja» oder «nein»; ein Fehler von Apple
// nur mit Status und Code, ohne Apples Text (der könnte einen Wert wiederholen).
const nurCodes = (e) => `Status ${e.status ?? '?'}${e.codes?.length ? `, ${e.codes.join(', ')}` : ''}`
async function stillAsc(methode, pfad, body) {
  try { return await asc(methode, pfad, body) } catch (e) {
    const fehler = new Error(`${methode} ${pfad.split('?')[0]} gescheitert`)
    fehler.status = e.status; fehler.codes = (String(e.message).match(/^\s+- (\S+)/gm) ?? []).map((z) => z.trim().slice(2))
    throw fehler
  }
}
if (notiz != null || mitKonto) {
  let detail = null
  try { detail = (await asc('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data } catch (e) { if (e.status !== 404) throw e }
  const attribute = {}
  if (notiz != null && detail?.attributes?.notes !== notiz) attribute.notes = notiz
  if (mitKonto) Object.assign(attribute, { demoAccountRequired: true, demoAccountName: PRUEF_NAME, demoAccountPassword: PRUEF_WORT })
  if (!mitKonto) sag('Anmeldung für die Prüfung: keine Geheimnisse APP_REVIEW_EMAIL / APP_REVIEW_PASSWORT, sie bleibt, wie sie ist.')
  if (Object.keys(attribute).length === 0) sag('Notiz an die Prüfung stimmt schon.')
  else {
    sag(`Prüf-Detail ${detail ? 'ändern' : 'anlegen'}: ${[attribute.notes != null && 'Notiz', mitKonto && 'Anmeldung'].filter(Boolean).join(', ')}.`)
    try {
      detail = detail
        ? (await stillAsc('PATCH', `/v1/appStoreReviewDetails/${detail.id}`, { data: { type: 'appStoreReviewDetails', id: detail.id, attributes: attribute } })).data
        : (await stillAsc('POST', '/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: attribute, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } } })).data
    } catch (e) { warn(`Prüf-Detail nicht geschrieben (${nurCodes(e)}).`) }
  }
  try { detail = (await asc('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data } catch (e) { if (e.status !== 404) throw e }
  sag(`Prüf-Anmeldung eingetragen: ${eingetragen(detail) ? 'ja' : 'nein'}`)
}

// ---------- Bilder ----------
for (const sprache of sprachen) {
  const lok = versionsTexte.find((l) => l.attributes.locale === sprache)
  const saetze = (await asc('GET', `/v1/appStoreVersionLocalizations/${lok.id}/appScreenshotSets?include=appScreenshots&limit[appScreenshots]=10&fields[appScreenshots]=fileName,sourceFileChecksum,assetDeliveryState`))
  const bilderVon = (satz) => (satz.relationships?.appScreenshots?.data ?? [])
    .map((r) => (saetze.included ?? []).find((i) => i.type === 'appScreenshots' && i.id === r.id))
    .filter(Boolean)

  for (const [geraet, def] of Object.entries(GERAETE)) {
    const neu = inhalt[sprache].bilder[geraet]
    if (!neu) continue
    let satz = saetze.data.find((s) => s.attributes.screenshotDisplayType === def.typ)
    const alt = satz ? bilderVon(satz) : []
    const gleich = alt.length === neu.length && alt.every((b, i) => b.attributes.sourceFileChecksum === neu[i].pruefsumme)
    if (gleich) { sag(`${sprache}/${geraet} (${def.typ}): ${neu.length} Bilder stimmen schon.`); continue }
    sag(`${sprache}/${geraet} (${def.typ}): ${alt.length} alte Bilder weg, ${neu.length} neue hochladen: ${neu.map((b) => b.name).join(', ')}`)
    if (!satz) {
      satz = (await asc('POST', '/v1/appScreenshotSets', {
        data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: def.typ }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: lok.id } } } },
      })).data
    }
    // Erst die neuen Bilder hochladen, dann die alten löschen: bricht ein Hochladen ab, bleibt der alte Satz
    // stehen. Nur wenn alt und neu zusammen über Apples Grenze von 10 kämen, zuerst löschen.
    const zuerstLoeschen = alt.length + neu.length > 10
    if (zuerstLoeschen) for (const b of alt) await asc('DELETE', `/v1/appScreenshots/${b.id}`)
    const ids = []
    for (const bild of neu) ids.push(await hochladen(satz.id, bild))
    if (!zuerstLoeschen) for (const b of alt) await asc('DELETE', `/v1/appScreenshots/${b.id}`)
    await asc('PATCH', `/v1/appScreenshotSets/${satz.id}/relationships/appScreenshots`, { data: ids.map((id) => ({ type: 'appScreenshots', id })) })
    sag(`  ${ids.length} hochgeladen, Reihenfolge gesetzt.`)
  }

  // Ältere Grössen derselben Geräteklasse leeren, sonst zeigt Apple dort noch die alten Bilder.
  const neueKlassen = new Set(Object.entries(GERAETE).filter(([g]) => inhalt[sprache].bilder[g]).map(([, d]) => d.klasse))
  const neueTypen = new Set(Object.values(GERAETE).map((d) => d.typ))
  for (const satz of saetze.data) {
    const typ = satz.attributes.screenshotDisplayType
    if (neueTypen.has(typ) || !neueKlassen.has(KLASSE(typ))) continue
    const alt = bilderVon(satz)
    sag(`${sprache}: alter Satz ${typ} (${alt.length} Bilder) wird entfernt.`)
    await asc('DELETE', `/v1/appScreenshotSets/${satz.id}`)
  }
}

// Seite einer Version bei Apple, nur gelesen: Texte, Name und Untertitel, Notiz, Bilder mit Prüfsumme. Von der Anmeldung
// für die Prüfung bleibt nur «eingetragen ja oder nein»; das Passwort wird gar nicht erst abgefragt.
async function leseSeite(v) {
  const loks = (await asc('GET', `/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations`)).data
  const alleInfos = (await asc('GET', `/v1/apps/${app.id}/appInfos`)).data
  const infoStand = (i) => i.attributes.state ?? i.attributes.appStoreState
  const passendeInfo = istVerkauft(v.attributes)
    ? alleInfos.find((i) => istVerkauft(i.attributes))
    : alleInfos.find((i) => INFO_BEARBEITBAR.has(infoStand(i))) ?? alleInfos.find((i) => IN_PRUEFUNG.has(infoStand(i)))
  const infoLoks = passendeInfo ? (await asc('GET', `/v1/appInfos/${passendeInfo.id}/appInfoLocalizations`)).data : []
  let detail = null
  try {
    detail = (await asc('GET', `/v1/appStoreVersions/${v.id}/appStoreReviewDetail?fields[appStoreReviewDetails]=notes,demoAccountRequired,demoAccountName`)).data
  } catch (e) { if (e.status !== 404) throw e }

  const seite = { anmeldung: eingetragen(detail), sprachen: {} }
  for (const sprache of sprachen) {
    const lok = loks.find((l) => l.attributes.locale === sprache)
    const infoLok = infoLoks.find((l) => l.attributes.locale === sprache)
    const eintrag = {
      felder: { ...lok?.attributes, name: infoLok?.attributes.name, subtitle: infoLok?.attributes.subtitle, reviewNotes: detail?.attributes.notes },
      bilder: {}, alteSaetze: [], mitInfo: !!infoLok,
    }
    seite.sprachen[sprache] = eintrag
    if (!lok) continue
    const saetze = await asc('GET', `/v1/appStoreVersionLocalizations/${lok.id}/appScreenshotSets?include=appScreenshots&limit[appScreenshots]=10&fields[appScreenshots]=fileName,sourceFileChecksum`)
    const klassen = new Set(Object.keys(inhalt[sprache].bilder).map((g) => GERAETE[g].klasse))
    for (const satz of saetze.data) {
      const typ = satz.attributes.screenshotDisplayType
      const bilder = (satz.relationships?.appScreenshots?.data ?? [])
        .map((r) => (saetze.included ?? []).find((i) => i.type === 'appScreenshots' && i.id === r.id)).filter(Boolean)
        .map((b) => ({ name: b.attributes.fileName, pruefsumme: b.attributes.sourceFileChecksum }))
      const geraet = Object.keys(GERAETE).find((g) => GERAETE[g].typ === typ)
      if (geraet) eintrag.bilder[geraet] = bilder
      else if (klassen.has(KLASSE(typ))) eintrag.alteSaetze.push({ typ, anzahl: bilder.length })
    }
  }
  return seite
}

// Ein Bild hochladen: Platz reservieren, Teile an Apples Adressen schicken, als fertig melden.
async function hochladen(satzId, bild) {
  const reserviert = (await asc('POST', '/v1/appScreenshots', {
    data: { type: 'appScreenshots', attributes: { fileName: bild.name, fileSize: bild.groesse }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: satzId } } } },
  })).data
  for (const op of reserviert.attributes.uploadOperations) {
    const kopf = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]))
    const antwort = await fetch(op.url, { method: op.method, headers: kopf, body: bild.puffer.subarray(op.offset, op.offset + op.length) })
    if (!antwort.ok) abbruch(`Hochladen ${bild.name} -> ${antwort.status}`)
  }
  await asc('PATCH', `/v1/appScreenshots/${reserviert.id}`, {
    data: { type: 'appScreenshots', id: reserviert.id, attributes: { uploaded: true, sourceFileChecksum: bild.pruefsumme } },
  })
  // Apple prüft das Bild danach; warten, bis es fertig oder abgelehnt ist (höchstens 2 Min.).
  for (let i = 0; ; i++) {
    const s = (await asc('GET', `/v1/appScreenshots/${reserviert.id}?fields[appScreenshots]=assetDeliveryState`)).data.attributes.assetDeliveryState
    if (s?.state === 'COMPLETE') break
    if (s?.state === 'FAILED') abbruch(`${bild.name} von Apple abgelehnt: ${(s.errors ?? []).map((e) => `${e.code} ${e.description ?? ''}`).join('; ')}`)
    if (i >= 23) { warn(`${bild.name}: nach 2 Minuten noch ${s?.state ?? 'ohne Zustand'}; Apple verarbeitet es weiter. Mit einem Trockenlauf nachsehen.`); break }
    await new Promise((r) => setTimeout(r, 5000))
  }
  return reserviert.id
}

function zeigeTexte() {
  for (const sprache of sprachen) {
    const { texte, bilder } = inhalt[sprache]
    sag(`${sprache}: Name «${texte.name}», Untertitel «${texte.subtitle}», Bilder ${Object.entries(bilder).map(([g, l]) => `${g} ${l.length}`).join(', ')}`)
  }
}

zeigeTexte()
sag('\nStore-Seite geschrieben. Eingereicht ist nichts.')
schreibeZusammenfassung()
