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
// TROCKEN=1 (Standard) liest nur und zeigt, was sich ändern würde.
// Schlüssel: wie asc-api.mjs (ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 oder ASC_KEY_PATH).
// Schlüssel und Token erscheinen nie in der Ausgabe.
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ascClient } from './asc-api.mjs'

const HIER = dirname(fileURLToPath(import.meta.url))
const {
  BUNDLE_ID = 'ch.spacemedia.app',
  VERSION, BUILD = '', NOTIZEN_DATEI = '',
  STORE_ORDNER = resolve(HIER, '../../store/ios'),
  GITHUB_STEP_SUMMARY,
} = process.env
const TROCKEN = process.env.TROCKEN !== '0'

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
// Zustand bei Apple lässt keinen Lauf zu: im Trockenlauf eine Warnung (Exit 0, damit die Schritte danach
// ihre eigene Diagnose zeigen), im echten Lauf ein Abbruch. Wie stopp() in asc-einreichen.mjs.
function stopp(text) {
  if (!TROCKEN) abbruch(text)
  warn(`Trockenlauf, würde abbrechen: ${text}`)
  schreibeZusammenfassung()
  process.exit(0)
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

// ---------- Inhalt aus dem Repo lesen und prüfen ----------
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

const asc = (() => { try { return ascClient() } catch (e) { return abbruch(e.message) } })()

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
if (!version) {
  const offen = versionen.find((v) => BEARBEITBAR.has(zustand(v)))
  if (offen) {
    sag(`Offene Version ${offen.attributes.versionString} (${zustand(offen)}) wird zu ${VERSION}.`)
    if (!TROCKEN) {
      await asc('PATCH', `/v1/appStoreVersions/${offen.id}`, { data: { type: 'appStoreVersions', id: offen.id, attributes: { versionString: VERSION } } })
    }
    version = offen
  } else {
    sag(`Version ${VERSION} wird neu angelegt (Freigabe nach der Prüfung).`)
    if (TROCKEN) {
      sag('Trockenlauf: ohne offene Version lässt sich der Rest nicht vergleichen. Erst mit TROCKEN=0 anlegen.')
      zeigeTexte()
      schreibeZusammenfassung()
      process.exit(0)
    }
    version = (await asc('POST', '/v1/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: { platform: 'IOS', versionString: VERSION, releaseType: 'AFTER_APPROVAL' },
        relationships: { app: { data: { type: 'apps', id: app.id } } },
      },
    })).data
  }
}
sag(`Version ${VERSION}: ${version.id} (${zustand(version)})`)

// ---------- Build ----------
if (BUILD) {
  const builds = (await asc('GET', `/v1/builds?filter[app]=${app.id}&filter[version]=${BUILD}&filter[preReleaseVersion.version]=${VERSION}&fields[builds]=version,processingState,expired,usesNonExemptEncryption`)).data
  const build = builds.find((b) => b.attributes.processingState === 'VALID' && !b.attributes.expired)
  if (!build) abbruch(`Kein gültiger Build ${VERSION} (${BUILD}) bei Apple.`)
  const jetzt = (await asc('GET', `/v1/appStoreVersions/${version.id}/relationships/build`)).data?.id
  if (jetzt === build.id) sag(`Build ${BUILD} ist schon zugeordnet.`)
  else {
    sag(`Build ${BUILD} zuordnen${jetzt ? ' (ersetzt den bisherigen)' : ''}.`)
    if (!TROCKEN) await asc('PATCH', `/v1/appStoreVersions/${version.id}/relationships/build`, { data: { type: 'builds', id: build.id } })
  }
  if (build.attributes.usesNonExemptEncryption !== false) warn(`Build ${BUILD}: Export-Compliance nicht beantwortet.`)
}

// ---------- Texte der Version ----------
const versionsTexte = (await asc('GET', `/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).data
const VERSIONS_FELDER = ['description', 'promotionalText', 'keywords', 'marketingUrl', 'supportUrl']
for (const sprache of sprachen) {
  const { texte } = inhalt[sprache]
  let lok = versionsTexte.find((l) => l.attributes.locale === sprache)
  const soll = Object.fromEntries(VERSIONS_FELDER.filter((f) => texte[f] != null).map((f) => [f, texte[f]]))
  // «Neu in dieser Version» kommt aus release_notes.json des Stands, nicht aus texte.json.
  if (notizen) {
    const passend = notizen.find((n) => n.language === sprache) ?? notizen.find((n) => n.language.split('-')[0] === sprache.split('-')[0])
    if (passend) soll.whatsNew = passend.text
  }
  if (!lok) {
    sag(`${sprache}: Sprache fehlt an der Version, wird angelegt.`)
    if (!TROCKEN) {
      lok = (await asc('POST', '/v1/appStoreVersionLocalizations', {
        data: { type: 'appStoreVersionLocalizations', attributes: { locale: sprache, ...soll }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } },
      })).data
      versionsTexte.push(lok)
    }
    continue
  }
  const anders = Object.keys(soll).filter((f) => (lok.attributes[f] ?? '') !== soll[f])
  sag(`${sprache}: Texte der Version ${anders.length ? `ändern: ${anders.join(', ')}` : 'stimmen schon'}`)
  if (anders.length && !TROCKEN) {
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
      if (TROCKEN) continue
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
const notiz = inhalt[sprachen[0]]?.texte.reviewNotes
const PRUEF_NAME = (process.env.APP_REVIEW_EMAIL ?? '').trim()
const PRUEF_WORT = process.env.APP_REVIEW_PASSWORT ?? ''
const mitKonto = !!(PRUEF_NAME && PRUEF_WORT)
const eingetragen = (d) => !!(d?.attributes?.demoAccountRequired && d?.attributes?.demoAccountName)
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
    if (!TROCKEN) {
      try {
        detail = detail
          ? (await stillAsc('PATCH', `/v1/appStoreReviewDetails/${detail.id}`, { data: { type: 'appStoreReviewDetails', id: detail.id, attributes: attribute } })).data
          : (await stillAsc('POST', '/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: attribute, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } } })).data
      } catch (e) { warn(`Prüf-Detail nicht geschrieben (${nurCodes(e)}).`) }
    }
  }
  if (!TROCKEN) {
    try { detail = (await asc('GET', `/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data } catch (e) { if (e.status !== 404) throw e }
  }
  sag(`Prüf-Anmeldung eingetragen: ${eingetragen(detail) ? 'ja' : 'nein'}`)
}

// ---------- Bilder ----------
for (const sprache of sprachen) {
  const lok = versionsTexte.find((l) => l.attributes.locale === sprache)
  if (!lok) { sag(`${sprache}: Bilder erst nach dem Anlegen der Sprache (Trockenlauf).`); continue }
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
    if (TROCKEN) continue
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
    if (!TROCKEN) await asc('DELETE', `/v1/appScreenshotSets/${satz.id}`)
  }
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
sag(TROCKEN ? '\nTrockenlauf: nichts geändert.' : '\nStore-Seite geschrieben. Eingereicht ist nichts.')
schreibeZusammenfassung()
