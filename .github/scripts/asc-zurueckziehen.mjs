// Eine Einreichung zur App-Review zurückziehen (reviewSubmissions, canceled: true). Gesperrt auf genau eine
// Einreichung: für eine andere muss die Konstante ERLAUBT hier im Code geändert werden.
//
//   EINREICHUNG=<Kennung> TROCKEN=0 node .github/scripts/asc-zurueckziehen.mjs
//
// TROCKEN=1 (Standard) liest nur und sagt, was geschähe. Danach (echt) liest es Einreichung und Version zurück und
// zählt, was noch an der Version hängt; Inhalte erscheinen nie. Schlüssel wie asc-api.mjs, nie in der Ausgabe.
import { appendFileSync } from 'node:fs'
import { ascClient } from './asc-api.mjs'

const ERLAUBT = '3dafbe22-2517-4c5d-abcc-06ee398c3139'
const ZURUECKZIEHBAR = ['WAITING_FOR_REVIEW', 'IN_REVIEW']
const { EINREICHUNG = '', GITHUB_STEP_SUMMARY } = process.env
const TROCKEN = process.env.TROCKEN !== '0'
const INTERVALL_S = Number(process.env.INTERVALL_S || 5)

const zeilen = []
const sag = (z = '') => { console.log(z); zeilen.push(z) }
const ende = (code) => {
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `## Zurückziehen\n\n\`\`\`\n${zeilen.join('\n')}\n\`\`\`\n`)
  process.exit(code)
}
const abbruch = (text) => { sag(`ABBRUCH: ${text}`); ende(1) }

if (EINREICHUNG !== ERLAUBT) abbruch(`Diese Kennung ist nicht erlaubt. Das Skript zieht nur ${ERLAUBT} zurück.`)
const client = (() => { try { return ascClient() } catch (e) { return abbruch(e.message) } })()

// Jeder Fehler von Apple beendet den Lauf mit der ersten Fehlerzeile; es folgt kein weiterer Versuch.
let zurueckgezogen = false
async function asc(methode, pfad, body) {
  if (TROCKEN && methode !== 'GET') abbruch(`Trockenlauf darf nur lesen, nicht ${methode}.`)
  try { return await client(methode, pfad, body) } catch (e) {
    const zeile = String(e.message).match(/^\s+- (.+)$/m)?.[1] ?? String(e.message).split('\n')[0]
    if (zurueckgezogen) sag('Apple hat den Rückzug schon angenommen; nur das Nachlesen ist gescheitert.')
    else if (methode !== 'GET' && !(e.status >= 400 && e.status < 500)) sag('Ausgang unklar. Mit einem Trockenlauf nachsehen, ob der Rückzug angekommen ist.')
    return abbruch(`${e.status ? `Apple antwortet ${e.status}: ` : ''}${zeile}`)
  }
}

const leseEinreichung = async () =>
  (await asc('GET', `/v1/reviewSubmissions/${ERLAUBT}?fields[reviewSubmissions]=state,submittedDate,platform`)).data.attributes

async function zeigeVersion(id) {
  const v = await asc('GET', `/v1/appStoreVersions/${id}?include=build&fields[appStoreVersions]=versionString,appStoreState,appVersionState,build&fields[builds]=version`)
  const a = v.data.attributes
  sag(`Version ${a.versionString}: appVersionState=${a.appVersionState}, appStoreState=${a.appStoreState}`)
  const texte = (await asc('GET', `/v1/appStoreVersions/${id}/appStoreVersionLocalizations`)).data
  let saetze = 0
  let bilder = 0
  for (const l of texte) {
    const s = await asc('GET', `/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots&limit[appScreenshots]=10&fields[appScreenshots]=fileName`)
    saetze += s.data.length
    bilder += (s.included ?? []).filter((i) => i.type === 'appScreenshots').length
  }
  const felder = texte.flatMap((l) => ['description', 'promotionalText', 'keywords', 'whatsNew', 'supportUrl', 'marketingUrl'].filter((f) => l.attributes[f])).length
  const builds = (v.included ?? []).filter((i) => i.type === 'builds')
  sag(`  hängt an der Version: ${builds.length} Build${builds.length ? ` (${builds.map((b) => b.attributes.version).join(', ')})` : ''}, ` +
    `${texte.length} Sprachen mit ${felder} gefüllten Textfeldern, ${saetze} Bildersätze mit ${bilder} Bildern`)
}

sag(`Modus: ${TROCKEN ? 'TROCKENLAUF (nichts wird geändert)' : 'ECHT (Einreichung wird zurückgezogen)'}`)
const vorher = await leseEinreichung()
sag(`Einreichung ${ERLAUBT}: ${vorher.state}, ${vorher.platform}, eingereicht ${vorher.submittedDate ?? '—'}`)

// Die Version jetzt merken: nach dem Rückzug kann der Posten aus der Einreichung verschwinden.
const posten = await asc('GET', `/v1/reviewSubmissions/${ERLAUBT}/items?include=appStoreVersion&fields[reviewSubmissionItems]=state,appStoreVersion&fields[appStoreVersions]=versionString`)
const versionen = posten.data.filter((p) => p.attributes.state !== 'REMOVED').map((p) => p.relationships?.appStoreVersion?.data?.id).filter(Boolean)
for (const id of versionen) await zeigeVersion(id)
if (versionen.length === 0) sag('Keine App-Store-Version in der Einreichung gefunden.')

if (!ZURUECKZIEHBAR.includes(vorher.state)) abbruch(`Einreichung steht auf ${vorher.state}, zurückziehen geht nur bei ${ZURUECKZIEHBAR.join(' oder ')}. Nichts geändert.`)
if (TROCKEN) {
  sag('Würde diese Einreichung zurückziehen (PATCH canceled: true). Trockenlauf: nichts geändert.')
  ende(0)
}

await asc('PATCH', `/v1/reviewSubmissions/${ERLAUBT}`, { data: { type: 'reviewSubmissions', id: ERLAUBT, attributes: { canceled: true } } })
zurueckgezogen = true
sag(`Rückzug von Apple angenommen um ${new Date().toISOString()}.`)
// Apple zieht im Hintergrund zurück (CANCELING, dann COMPLETE): höchstens eine Minute warten, dann zeigen, was ist.
let nachher = await leseEinreichung()
for (let i = 0; i < 12 && nachher.state !== 'COMPLETE'; i++) {
  await new Promise((r) => setTimeout(r, INTERVALL_S * 1000))
  nachher = await leseEinreichung()
}
sag(`Danach bei Apple: Einreichung ${nachher.state}`)
for (const id of versionen) await zeigeVersion(id)
if (nachher.state !== 'COMPLETE') sag('Apple ist noch nicht fertig. Mit einem Trockenlauf später nachsehen.')
ende(0)
