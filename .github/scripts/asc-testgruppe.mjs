// Einen Build derselben internen TestFlight-Gruppe zuweisen, in der ein Vorbild-Build steht.
//
//   VORBILD=1012  BUILD=1013  TROCKEN=1|0
//
// Ablauf: App über BUNDLE_ID, beide Builds über die Build-Nummer, Gruppen des Vorbilds über
// /v1/betaGroups?filter[builds]=… . Genau eine Gruppe und nur intern, sonst Abbruch (keine
// externe Gruppe, keine neuen Tester). Im Trockenlauf nur lesen. Sonst Build der Gruppe
// zuordnen und bis WARTE_MINUTEN (Standard 10) warten, bis buildBetaDetail.internalBuildState
// IN_BETA_TESTING meldet. Nichts wird zur Review eingereicht.
//
// Schlüssel und Token erscheinen nie in der Ausgabe (asc-api.mjs).
import { appendFileSync } from 'node:fs'
import { ascClient } from './asc-api.mjs'

const { BUNDLE_ID = 'ch.spacemedia.app', VORBILD, BUILD, TROCKEN = '1', GITHUB_STEP_SUMMARY } = process.env
const WARTE_MINUTEN = Number(process.env.WARTE_MINUTEN || 10)
const trocken = TROCKEN !== '0'
const asc = ascClient()
const md = []
const sag = (zeile = '') => { console.log(zeile); md.push(zeile) }
const ende = (code) => {
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${md.join('\n')}\n`)
  process.exit(code)
}
const schlaf = (s) => new Promise((r) => setTimeout(r, s * 1000))

if (!/^\d+$/.test(VORBILD ?? '') || !/^\d+$/.test(BUILD ?? '')) {
  console.error('VORBILD und BUILD müssen Build-Nummern sein.')
  process.exit(1)
}

const apps = await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=name,bundleId`)
const app = apps.data.find((a) => a.attributes.bundleId === BUNDLE_ID)
if (!app) { console.error(`App ${BUNDLE_ID} nicht gefunden.`); process.exit(1) }

async function build(nr) {
  const r = await asc('GET', `/v1/builds?filter[app]=${app.id}&filter[version]=${nr}&include=preReleaseVersion,buildBetaDetail&limit=5`)
  if (r.data.length !== 1) throw new Error(`Build ${nr}: ${r.data.length} Treffer statt 1.`)
  const b = r.data[0]
  const pre = (r.included ?? []).find((i) => i.type === 'preReleaseVersions')
  const detail = (r.included ?? []).find((i) => i.type === 'buildBetaDetails')
  return { id: b.id, nr, version: pre?.attributes?.version ?? '?', processing: b.attributes.processingState, expired: b.attributes.expired, detail }
}
async function gruppen(buildId) {
  const r = await asc('GET', `/v1/betaGroups?filter[app]=${app.id}&filter[builds]=${buildId}&fields[betaGroups]=name,isInternalGroup,hasAccessToAllBuilds&limit=50`)
  return r.data.map((g) => ({ id: g.id, name: g.attributes.name, intern: g.attributes.isInternalGroup, alle: g.attributes.hasAccessToAllBuilds }))
}
const zustand = (b) => `intern ${b.detail?.attributes?.internalBuildState ?? '—'}, extern ${b.detail?.attributes?.externalBuildState ?? '—'}`
const gruppeText = (g) => `«${g.name}» (${g.intern ? 'intern' : 'EXTERN'}${g.alle ? ', alle Builds' : ''})`

sag(`## TestFlight-Gruppe: ${app.attributes.name}${trocken ? ' (Trockenlauf)' : ''}`)
const vorbild = await build(VORBILD)
const ziel = await build(BUILD)
const vorbildGruppen = await gruppen(vorbild.id)
const zielGruppen = await gruppen(ziel.id)
sag(`- Vorbild ${vorbild.version} (${vorbild.nr}): ${zustand(vorbild)}; Gruppen: ${vorbildGruppen.map(gruppeText).join(', ') || 'keine'}`)
sag(`- Ziel ${ziel.version} (${ziel.nr}): ${ziel.processing}, ${zustand(ziel)}; Gruppen: ${zielGruppen.map(gruppeText).join(', ') || 'keine'}`)

if (vorbildGruppen.length !== 1) { sag(`Abbruch: Vorbild steht in ${vorbildGruppen.length} Gruppen, erwartet genau 1.`); ende(1) }
const gruppe = vorbildGruppen[0]
if (!gruppe.intern) { sag(`Abbruch: Gruppe ${gruppeText(gruppe)} ist extern.`); ende(1) }
if (ziel.processing !== 'VALID' || ziel.expired) { sag(`Abbruch: Ziel ist ${ziel.processing}${ziel.expired ? ', abgelaufen' : ''}.`); ende(1) }

if (zielGruppen.some((g) => g.id === gruppe.id)) {
  sag(`Ziel steht schon in ${gruppeText(gruppe)}; nichts zu tun.`)
} else if (trocken) {
  sag(`Würde ${ziel.version} (${ziel.nr}) der Gruppe ${gruppeText(gruppe)} zuweisen. Trockenlauf: nichts geändert.`)
  ende(0)
} else {
  await asc('POST', `/v1/betaGroups/${gruppe.id}/relationships/builds`, { data: [{ type: 'builds', id: ziel.id }] })
  sag(`Zugewiesen: ${ziel.version} (${ziel.nr}) -> ${gruppeText(gruppe)}.`)
}

// Zustand lesen, bis IN_BETA_TESTING oder Zeit um
const bis = Date.now() + WARTE_MINUTEN * 60_000
let jetzt = await build(BUILD)
while (jetzt.detail?.attributes?.internalBuildState !== 'IN_BETA_TESTING' && Date.now() < bis) {
  await schlaf(30)
  jetzt = await build(BUILD)
}
const nachher = await gruppen(jetzt.id)
sag(`- Danach ${jetzt.version} (${jetzt.nr}): ${zustand(jetzt)}; Gruppen: ${nachher.map(gruppeText).join(', ') || 'keine'}`)
const ok = jetzt.detail?.attributes?.internalBuildState === 'IN_BETA_TESTING' && nachher.some((g) => g.id === gruppe.id)
sag(ok ? 'IN_BETA_TESTING: für die Tester der Gruppe sichtbar.' : `Noch nicht IN_BETA_TESTING nach ${WARTE_MINUTEN} Min.`)
ende(ok ? 0 : 1)
