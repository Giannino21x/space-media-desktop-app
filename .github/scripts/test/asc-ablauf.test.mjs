// asc-store-seite.mjs und asc-zurueckziehen.mjs gegen eine erfundene App Store Connect (apple-attrappe.mjs).
// Kein Netz, der Schlüssel wird für jeden Lauf frisch erzeugt.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const tmp = mkdtempSync(join(tmpdir(), 'store-test-'))
after(() => rmSync(tmp, { recursive: true, force: true }))

const FELDER = { name: 'Muster', subtitle: 'Untertitel', description: 'Beschreibung', promotionalText: 'Werbung', keywords: 'a,b', marketingUrl: 'https://example.com', supportUrl: 'https://example.com', reviewNotes: 'NOTIZ-GEHEIM' }
const png = (farbe) => { const b = Buffer.alloc(32, farbe); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(1320, 16); b.writeUInt32BE(2868, 20); return b }
const md5 = (b) => createHash('md5').update(b).digest('hex')
mkdirSync(join(tmp, 'ios/de-DE/iphone'), { recursive: true })
writeFileSync(join(tmp, 'ios/de-DE/texte.json'), JSON.stringify(FELDER))
writeFileSync(join(tmp, 'ios/de-DE/iphone/01-a.png'), png(1))
writeFileSync(join(tmp, 'ios/de-DE/iphone/02-b.png'), png(2))
writeFileSync(join(tmp, 'notizen.json'), JSON.stringify([{ language: 'de-DE', text: 'Neu 9.0.1' }]))
const BILDER = [['01-a.png', md5(png(1))], ['02-b.png', md5(png(2))]]
const ALTE_BILDER = [['01-alt.png', 'x'], ['02-b.png', 'y']]

const verkauft = (mehr) => ({ id: 'v0', nummer: '9.0.0', zustand: 'READY_FOR_DISTRIBUTION', build: 'b6', felder: { ...FELDER, whatsNew: 'Neu 9.0.0' }, bilder: BILDER, ...mehr })
const ID = '3dafbe22-2517-4c5d-abcc-06ee398c3139'

function lauf(skript, stand, env) {
  const log = join(tmp, 'anfragen.log')
  writeFileSync(log, '')
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { GITHUB_STEP_SUMMARY: _, ...umgebung } = process.env
  const r = spawnSync(process.execPath, ['--import', new URL('./apple-attrappe.mjs', import.meta.url).href, fileURLToPath(new URL(`../${skript}`, import.meta.url))], {
    encoding: 'utf8',
    env: {
      ...umgebung, ASC_KEY_ID: 'k', ASC_ISSUER_ID: 'i', ASC_KEY_P8: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      ATTRAPPE: JSON.stringify(stand), ATTRAPPE_LOG: log, INTERVALL_S: '0', TROCKEN: '1', SEITE_AENDERN: 'nein', ...env,
    },
  })
  const text = r.stdout + r.stderr
  assert.doesNotMatch(text, /GEHEIM|PRIVATE KEY/, 'nichts Geheimes in der Ausgabe')
  if (process.env.ZEIGE) console.log(text)
  const geschrieben = readFileSync(log, 'utf8').split('\n').filter((z) => z && !z.startsWith('GET '))
  return { code: r.status, text, letzte: r.stdout.trim().split('\n').at(-1), geschrieben }
}
const seite = (stand, env) => lauf('asc-store-seite.mjs', stand, {
  STORE_ORDNER: join(tmp, 'ios'), NOTIZEN_DATEI: join(tmp, 'notizen.json'), VERSION: '9.0.1', BUILD: '7',
  APP_REVIEW_EMAIL: 'MAIL-GEHEIM', APP_REVIEW_PASSWORT: 'WORT-GEHEIM', ...env,
})

test('Trockenlauf, neue Version, gleiche Seite: nur «Neu» und Build, die Anmeldung zählt nicht', () => {
  const r = seite({ versionen: [verkauft()] })
  assert.equal(r.code, 0, r.text)
  assert.match(r.text, /^store\/ios stammt von: /)
  assert.match(r.text, /Schutz: store\/ios stimmt/)
  assert.equal(r.letzte, 'würde schreiben: 1 Felder, 0 Bilder, 1 Build')
  assert.match(r.text, /würde geschrieben \(zählt unten nicht als Feld\): ja/)
  assert.deepEqual(r.geschrieben, [])
})

test('Trockenlauf, neue Version, alter Stand: meldet jede Abweichung und schreibt nichts', () => {
  const r = seite({ versionen: [verkauft({ felder: { ...FELDER, keywords: 'c' }, bilder: ALTE_BILDER })] })
  assert.equal(r.code, 0, r.text)
  assert.match(r.text, /würde abbrechen: store\/ios weicht .* 9\.0\.0 ab: de-DE keywords; de-DE\/iphone 01-a\.png \(neu\); .*02-b\.png \(wird ersetzt\); .*01-alt\.png \(fällt weg\)/)
  assert.equal(r.letzte, 'würde schreiben: 2 Felder, 2 Bilder, 1 Build')
  assert.deepEqual(r.geschrieben, [])
})

test('Trockenlauf, Zielversion besteht: Vergleich mit ihr, Schutz weiter gegen die verkaufte', () => {
  const ziel = verkauft({ id: 'v1', nummer: '9.0.1', zustand: 'DEVELOPER_REJECTED', build: 'b7', bilder: ALTE_BILDER })
  const r = seite({ versionen: [ziel, verkauft()] })
  assert.match(r.text, /Vergleich: Version 9\.0\.1/)
  assert.match(r.text, /Schutz: store\/ios stimmt/)
  assert.equal(r.letzte, 'würde schreiben: 1 Felder, 2 Bilder')
  assert.deepEqual(r.geschrieben, [])
})

test('Trockenlauf, Version in Prüfung: warnt und vergleicht trotzdem', () => {
  const r = seite({ einreichung: 'WAITING_FOR_REVIEW', versionen: [verkauft({ id: 'v1', nummer: '9.0.1', zustand: 'WAITING_FOR_REVIEW' }), verkauft()] })
  assert.equal(r.code, 0, r.text)
  assert.match(r.text, /würde abbrechen: Version 9\.0\.1 ist schon in Prüfung/)
  assert.match(r.letzte, /^würde schreiben: /)
  assert.deepEqual(r.geschrieben, [])
})

test('Echter Lauf bricht bei Abweichung vor dem ersten Schreiben ab', () => {
  const r = seite({ versionen: [verkauft({ felder: { ...FELDER, keywords: 'c' } })] }, { TROCKEN: '0' })
  assert.equal(r.code, 1)
  assert.match(r.text, /ABBRUCH: store\/ios weicht/)
  assert.deepEqual(r.geschrieben, [])
})

test('Echter Lauf ohne verkaufte Version bricht ab', () => {
  const r = seite({ versionen: [] }, { TROCKEN: '0' })
  assert.equal(r.code, 1)
  assert.deepEqual(r.geschrieben, [])
})

test('Echter Lauf schreibt bei gleicher Seite, und mit seite_aendern=ja auch bei Abweichung', () => {
  const gleich = seite({ versionen: [verkauft()] }, { TROCKEN: '0' })
  assert.equal(gleich.code, 0, gleich.text)
  assert.match(gleich.geschrieben[0], /^POST \/v1\/appStoreVersions .*"MANUAL"/)
  const anders = seite({ versionen: [verkauft({ felder: { ...FELDER, keywords: 'c' } })] }, { TROCKEN: '0', SEITE_AENDERN: 'ja' })
  assert.equal(anders.code, 0, anders.text)
  assert.ok(anders.geschrieben.some((z) => z.startsWith('PATCH /v1/appStoreVersionLocalizations/') && z.includes('"keywords":"a,b"')))
})

test('Leerer Build: der zugeordnete Build bleibt, im Trockenlauf und echt', () => {
  const stand = { versionen: [verkauft({ id: 'v1', nummer: '9.0.1', zustand: 'DEVELOPER_REJECTED', build: 'b7' }), verkauft()] }
  const trocken = seite(stand, { BUILD: '' })
  assert.equal(trocken.code, 0, trocken.text)
  assert.equal(trocken.letzte, 'würde schreiben: 1 Felder, 0 Bilder')
  const echt = seite(stand, { BUILD: '', TROCKEN: '0' })
  assert.equal(echt.code, 0, echt.text)
  assert.ok(echt.geschrieben.length > 0)
  assert.ok(!echt.geschrieben.some((z) => z.includes('/relationships/build')))
})

test('Einreichen mit einem Build, der nicht zur Version passt, bricht vor dem ersten Schreiben ab', () => {
  const stand = { versionen: [verkauft({ id: 'v1', nummer: '9.0.1', zustand: 'DEVELOPER_REJECTED', build: 'b7' }), verkauft()] }
  const r = lauf('asc-einreichen.mjs', stand, { VERSION: '9.0.1', BUILD: '1014', TROCKEN: '0' })
  assert.equal(r.code, 1)
  assert.match(r.text, /ABBRUCH: Kein gültiger Build 9\.0\.1 \(1014\) bei Apple/)
  assert.deepEqual(r.geschrieben, [])
})

const wartend = (mehr) => ({ einreichung: 'WAITING_FOR_REVIEW', versionen: [verkauft({ id: 'v1', nummer: '9.0.1', zustand: 'WAITING_FOR_REVIEW', eingereicht: true })], ...mehr })
const zurueck = (stand, env) => lauf('asc-zurueckziehen.mjs', stand, { EINREICHUNG: ID, ...env })

test('Rückzug: Trockenlauf liest nur, auch ohne gesetztes TROCKEN', () => {
  for (const TROCKEN of ['1', '']) {
    const r = zurueck(wartend(), { TROCKEN })
    assert.equal(r.code, 0, r.text)
    assert.match(r.letzte, /^Würde diese Einreichung zurückziehen/)
    assert.deepEqual(r.geschrieben, [])
  }
})

test('Rückzug: andere oder leere Kennung und falscher Zustand werden abgelehnt', () => {
  for (const EINREICHUNG of ['', '00000000-0000-0000-0000-000000000000']) {
    const r = zurueck(wartend(), { EINREICHUNG, TROCKEN: '0' })
    assert.equal(r.code, 1)
    assert.match(r.text, /nicht erlaubt/)
    assert.deepEqual(r.geschrieben, [])
  }
  const r = zurueck(wartend({ einreichung: 'COMPLETE' }), { TROCKEN: '0' })
  assert.equal(r.code, 1)
  assert.match(r.text, /steht auf COMPLETE/)
  assert.deepEqual(r.geschrieben, [])
})

test('Rückzug echt: genau ein PATCH, danach Zustand und Anzahl', () => {
  const r = zurueck(wartend(), { TROCKEN: '0' })
  assert.equal(r.code, 0, r.text)
  assert.deepEqual(r.geschrieben, [`PATCH /v1/reviewSubmissions/${ID} {"data":{"type":"reviewSubmissions","id":"${ID}","attributes":{"canceled":true}}}`])
  assert.match(r.text, /Danach bei Apple: Einreichung COMPLETE\nVersion 9\.0\.1: appVersionState=DEVELOPER_REJECTED.*\n.*1 Build \(7\), 1 Sprachen mit 6 gefüllten Textfeldern, 1 Bildersätze mit 2 Bildern/)
})

test('Rückzug: fehlende Berechtigung gibt eine Zeile aus und endet nach einem Versuch', () => {
  const r = zurueck(wartend({ verboten: true }), { TROCKEN: '0' })
  assert.equal(r.code, 1)
  assert.equal(r.letzte, 'ABBRUCH: Apple antwortet 403: FORBIDDEN_ERROR Verboten: Rolle reicht nicht.')
  assert.equal(r.geschrieben.length, 1)
})
