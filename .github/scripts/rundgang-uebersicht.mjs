// Übersicht des Rundgangs vor dem Release: je Weg, iOS und Darstellung bestanden oder nicht, Bilder ist/soll.
//   node rundgang-uebersicht.mjs <Ordner mit den Artefakten> <release-wege.json> <Kennungen, z. B. neu,26> [Wege, z. B. 01,02]
// Schreibt Markdown nach stdout. Ausgang 1 (rot), wenn ein Weg scheitert, ein Bild fehlt oder ein Lauf abbrach.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const [ordner, wegeDatei, kennungen = 'neu,26', auswahl = ''] = process.argv.slice(2)
const nur = auswahl.split(',').map(s => s.trim()).filter(Boolean)
const wege = JSON.parse(readFileSync(wegeDatei, 'utf8')).filter(w => !nur.length || nur.includes(w.nr))
const dateien = new Map()
const sammle = d => {
  if (!existsSync(d)) return
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) sammle(p)
    else if (statSync(p).size > 0) dateien.set(n, p)
  }
}
sammle(ordner)

const laeufe = kennungen.split(',').flatMap(k => ['hell', 'dunkel'].map(thema => ({ k, thema, id: `ios-${k}-${thema}` })))
const rot = []
for (const l of laeufe) {
  const lies = n => (dateien.has(n) ? readFileSync(dateien.get(n), 'utf8') : '')
  l.info = JSON.parse(lies(`lauf-${l.id}.json`) || 'null')
  l.zeilen = new Map()
  l.beobachtungen = []
  for (const z of lies(`zeilen-${l.id}.txt`).split(/\r?\n/)) {
    const [marke, nr, weg, , status, sek, ...grund] = z.split('|')
    if (marke !== 'RUNDGANG') continue
    if (nr === '--') l.beobachtungen.push(`${weg}: ${status}`)
    else l.zeilen.set(`${nr} ${weg}`, { status, sek, grund: grund.join('|') })
  }
  l.ist = 0
  l.soll = 0
}

const kopf = laeufe.map(l => `iOS ${l.k} ${l.thema}`)
const tabelle = []
const gruende = []
// Weg mit seinen Bildern; ohne Zeile kam der Lauf nie so weit
const reihe = (nr, weg, bilder, film) => {
  const zellen = laeufe.map(l => {
    const e = l.zeilen.get(`${nr} ${weg}`)
    const fehlt = bilder.filter(b => !dateien.has(`${b}-${l.id}.png`))
    const da = bilder.length - fehlt.length
    const ohneFilm = film && !dateien.has(`${film}-${l.id}.mp4`)
    l.ist += da
    l.soll += bilder.length
    const ok = e && ['bestanden', 'hinweis'].includes(e.status) && !fehlt.length && !ohneFilm
    if (!ok) rot.push(`${nr} ${weg}, iOS ${l.k} ${l.thema}`)
    const luecken = [...fehlt, ...(ohneFilm ? [`${film} (Film)`] : [])]
    const grund = [e ? e.grund : 'nicht gelaufen', luecken.length ? `fehlt: ${luecken.join(', ')}` : ''].filter(Boolean).join('; ')
    if (grund) gruende.push(`- ${ok ? '' : '❌ '}**${nr} ${weg}**, iOS ${l.k} ${l.thema}: ${grund}`)
    const zeichen = !ok ? '❌ nicht bestanden' : e.status === 'hinweis' ? '⚠️ Hinweis' : '✅ bestanden'
    return zeichen + (bilder.length ? ` ${da}/${bilder.length}` : '') + (film ? (ohneFilm ? ', Film fehlt' : ', Film') : '')
  })
  tabelle.push(`| ${nr} ${weg} | ${zellen.join(' | ')} |`)
}
reihe('00', 'anmelden', [])
reihe('00', 'thema', [])
for (const w of wege) reihe(w.nr, w.weg, w.bilder, w.film)
reihe('17', 'nichts-gesendet', [])

const aus = ['## Rundgang vor dem Release', '']
aus.push(
  rot.length
    ? `**ROT: ${rot.length} Prüfungen nicht bestanden. Kein Release, bevor sie geklärt sind.**`
    : '**GRÜN: alle Wege gelaufen, alle Bilder da. Vor dem Release die Bilder ansehen.**',
  '',
  '| Lauf | Gerät | Web-App | Bilder ist/soll | Dauer |',
  '|---|---|---|---|---|',
)
for (const l of laeufe) {
  const i = l.info
  const dauer = i ? `${Math.floor(i.sekunden / 60)} min ${i.sekunden % 60} s${i.versuche > 1 ? ', 2 Versuche' : ''}` : '–'
  aus.push(`| iOS ${l.k} ${l.thema} | ${i?.geraet ?? '❌ abgebrochen'} | ${i ? `${i.adresse} (${i.stand.slice(0, 9)})` : '–'} | ${l.ist === l.soll ? '' : '❌ '}${l.ist}/${l.soll} | ${dauer} |`)
}
aus.push('', `| Weg | ${kopf.join(' | ')} |`, `|---|${kopf.map(() => '---').join('|')}|`, ...tabelle, '')
aus.push('**Nur am Bild zu sehen:** Balken neben der Tastatur (03, 18, 19), Unschärfe über dem Inhalt (01, 02, 03, 06, 13), Flecken statt Knöpfen im Mail-Kopf (06, 07).', '')
if (gruende.length) aus.push('<details><summary>Messungen und Gründe</summary>', '', ...gruende, '', '</details>', '')
const beob = [...new Set(laeufe.flatMap(l => l.beobachtungen.map(b => `iOS ${l.k} ${l.thema}, ${b}`)))]
if (beob.length) aus.push('Beobachtungen: ' + beob.join(' · '), '')
console.log(aus.join('\n'))
process.exitCode = rot.length ? 1 : 0
