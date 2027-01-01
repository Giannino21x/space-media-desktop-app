// Übersicht des Rundgangs vor dem Release: je Weg, iOS und Darstellung bestanden oder nicht, Bilder ist/soll.
//   node rundgang-uebersicht.mjs <Ordner mit den Artefakten> <release-wege.json> <Kennungen, z. B. neu,26> [Wege, z. B. 01,02] [hell,dunkel]
// Schreibt Markdown nach stdout und das Urteil nach urteil.json: gruen, rot, kein-mac oder nicht-zustande. Ein Fund ist kein
// gescheiterter Lauf: Ausgang 1 nur, wenn der Bau oder ein Gerät abbrach; sonst mailt GitHub jeden Fund als «failed». Liegt jobs.json
// (GitHub-API) im Ordner, stehen Wartezeit und Laufzeit getrennt da, und «kein Mac frei» ist von einem App-Befund unterschieden.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [ordner, wegeDatei, kennungen = 'neu,26', auswahl = '', themen = 'hell,dunkel'] = process.argv.slice(2)
const nur = auswahl.split(',').map(s => s.trim()).filter(Boolean)
const wege = JSON.parse(readFileSync(wegeDatei, 'utf8')).filter(w => (nur.length ? nur.includes(w.nr) : !w.aufWunsch))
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

const laeufe = kennungen.split(',').flatMap(g => { const [k, eines] = g.split('-'); return (eines ? [eines] : themen.split(',')).map(thema => ({ k, thema, id: `ios-${k}-${thema}` })) })
const rot = []
const jobs = JSON.parse((dateien.has('jobs.json') && readFileSync(dateien.get('jobs.json'), 'utf8')) || '{}').jobs ?? []
const jobInfo = name => {
  const j = jobs.find(x => x.name === name)
  if (!j) return null
  const ohneMac = !j.steps?.length && ['cancelled', 'failure'].includes(j.conclusion)
  const bis = ohneMac ? j.completed_at : j.started_at
  return { ohneMac, uebersprungen: j.conclusion === 'skipped', warten: Math.max(0, Math.round((Date.parse(bis) - Date.parse(j.created_at)) / 1000)) }
}
// Weg x4: Was nach dem X im Film noch steht (blatt-zu-messen.mjs). Nur das macht den Weg rot; was allein im Baum der Seite fehlt, ist ein Hinweis
let blattFilme = {}
try { if (dateien.has('blatt-zu.json')) blattFilme = JSON.parse(readFileSync(dateien.get('blatt-zu.json'), 'utf8')) } catch { /* unlesbar: jeder Film gilt als nicht ausgewertet */ }
const BAUM_MS = 150
const blattZu = (film, e) => {
  const m = blattFilme[film] ?? { unklar: 'nicht ausgewertet' }
  const baum = Number(e.grund.match(/im Baum der Seite davon (\d+) ms/)?.[1] ?? 0)
  const nurBaum = baum > BAUM_MS ? `im Baum der Seite ${baum} ms ohne Titel` : ''
  if (m.unklar) return { hinweis: true, text: [`Film belegt das Schliessen nicht (${m.unklar})`, nurBaum].filter(Boolean).join(', ') }
  const zeit = m.tastatur == null ? 'Abgang der Tastatur im Film nicht zu sehen' : `Film: Blatt weg ${m.tastatur} ms nach dem Abgang der Tastatur`
  if (m.rest > 0) return { rot: true, text: `nach dem X bleibt im Bild ${m.rest} ms ein Rest des Blatts stehen; ${zeit}` }
  return { hinweis: Boolean(nurBaum), text: [zeit, nurBaum && `${nurBaum}, im Bild kein Rest`].filter(Boolean).join('; ') }
}
// Wege x7 und x8: Nachricht gegen Feld, gemessen am Film (tastatur-messen.mjs). Ohne Messung ist x7 nicht bestanden: er hat sonst kein Urteil
let tastFilme = {}
try { if (dateien.has('tastatur.json')) tastFilme = JSON.parse(readFileSync(dateien.get('tastatur.json'), 'utf8')) } catch { /* unlesbar: jeder Film gilt als nicht ausgewertet */ }
const tastatur = (film, nr) => {
  const m = tastFilme[film] ?? { urteil: 'unklar', unklar: 'nicht ausgewertet' }
  const daneben = m.bilder > 0 || m.zurueck > 2, feld = m.feldZurueck > 2
  const zahlen = m.abstand == null ? '' : `Film: Nachricht höchstens ${Math.abs(m.abstand)} px neben dem Weg des Felds (beim ${m.abstandBei.slice(-1)}. ${m.abstandBei.startsWith('zu') ? 'Schliessen' : 'Öffnen'}), ${m.bilder} von ${m.gemessen} Bildern über 2 px, auf ${m.auf}×, zu ${m.zu}×`
    + `${m.zurueck > 2 ? `, läuft ${m.zurueck} px zurück` : ''}${feld ? `, das Feld läuft ${m.feldZurueck} px zurück` : ''}${m.verdeckt > 1 ? `, Feld bis ${m.verdeckt} px hinter der Tastatur` : ''}`
    + `${m.nachlauf?.length ? `, Feld gegen Tastatur ${m.nachlauf.join('/')} ms` : ''}${m.blitz ? `, ${m.blitz} Bilder nach der Ankunft anders` : ''}, Gegenprobe ${m.gegenprobe ? 'schlug an' : 'schlug NICHT an'}`
  const text = [m.unklar && `UNGEPRÜFT, der Film belegt es nicht (${m.unklar})`, zahlen].filter(Boolean).join('; ')
  // Im leeren Chat und unter dem Vortag geht jedes Teil seinen eigenen Weg: dort ist der Abstand ein Hinweis, das Feld nicht
  return { rot: feld || (nr === 'x7' && (daneben || Boolean(m.unklar))), hinweis: daneben || Boolean(m.unklar) || m.verdeckt > 2 || m.blitz > 0, text }
}
const bau = jobInfo('Hülle bauen')
const zeit = s => `${Math.floor(s / 60)} min ${s % 60} s`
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
  l.job = jobInfo(`iOS ${l.k} ${l.thema}`)
  // Bekam schon der Bau keinen Mac, liefen die vier Läufe gar nicht an
  l.ohneMac = !l.info && Boolean(l.job?.ohneMac || bau?.ohneMac)
  l.ist = 0
  l.soll = 0
}

const kopf = laeufe.map(l => `iOS ${l.k} ${l.thema}`)
const tabelle = []
const gruende = []
// Weg mit seinen Bildern; ohne Zeile kam der Lauf nie so weit
const reihe = (nr, weg, bilder, film, nurGeraet, mitTastatur) => {
  const zellen = laeufe.map(l => {
    // Für ein einziges Gerät bestellt: auf den anderen fehlt nichts
    if (nurGeraet && nurGeraet !== `${l.k}-${l.thema}`) return '–'
    // Weg 30 (leere Seite) fährt nur iOS neu und dort allein, siehe rundgang-release.sh
    if (nur.includes('30') && /^[^01]|^1[0-68-9]|^0[1-9]/.test(nr) && (nr === '30') !== (l.k === 'neu')) return '–'
    if (l.ohneMac) {
      l.soll += bilder.length
      return '⏳ kein Mac frei'
    }
    const e = l.zeilen.get(`${nr} ${weg}`)
    const fehlt = bilder.filter(b => !dateien.has(`${b}-${l.id}.png`))
    const da = bilder.length - fehlt.length
    const ohneFilm = film && !dateien.has(`${film}-${l.id}.mp4`)
    l.ist += da
    l.soll += bilder.length
    const blatt = nr === 'x4' && e && !ohneFilm ? blattZu(`${film}-${l.id}`, e) : mitTastatur && e && !ohneFilm ? tastatur(`${film}-${l.id}`, nr) : null
    const ok = e && ['bestanden', 'hinweis'].includes(e.status) && !fehlt.length && !ohneFilm && !blatt?.rot
    if (!ok) rot.push(`${nr} ${weg}, iOS ${l.k} ${l.thema}`)
    const luecken = [...fehlt, ...(ohneFilm ? [`${film} (Film)`] : [])]
    const grund = [blatt?.text, e ? e.grund : 'nicht gelaufen', luecken.length ? `fehlt: ${luecken.join(', ')}` : ''].filter(Boolean).join('; ')
    if (grund) gruende.push(`- ${ok ? '' : '❌ '}**${nr} ${weg}**, iOS ${l.k} ${l.thema}: ${grund}`)
    const zeichen = !ok ? '❌ nicht bestanden' : e.status === 'hinweis' || blatt?.hinweis ? '⚠️ Hinweis' : '✅ bestanden'
    return zeichen + (bilder.length ? ` ${da}/${bilder.length}` : '') + (film ? (ohneFilm ? ', Film fehlt' : ', Film') : '')
  })
  tabelle.push(`| ${nr} ${weg} | ${zellen.join(' | ')} |`)
}
reihe('00', 'anmelden', [])
reihe('00', 'thema', [])
for (const w of wege) reihe(w.nr, w.weg, w.bilder, w.film, w.nurGeraet, w.tastatur)
reihe('17', 'nichts-gesendet', [])

const ohneMac = laeufe.filter(l => l.ohneMac).map(l => `iOS ${l.k} ${l.thema}`)
const aus = ['## Rundgang vor dem Release', '']
if (ohneMac.length) aus.push(`**KEIN MAC FREI: ${ohneMac.join(', ')}. GitHub gab in 15 Minuten keinen Mac her; das sagt nichts über die App. Lauf wiederholen, vorher kein Release.**`, '')
aus.push(
  ohneMac.length && !rot.length
    ? ohneMac.length < laeufe.length ? 'Die übrigen Läufe sind vollständig.' : 'Kein Lauf kam zustande.'
    : rot.length
    ? `**ROT: ${rot.length} Prüfungen nicht bestanden. Kein Release, bevor sie geklärt sind.**`
    : '**GRÜN: alle Wege gelaufen, alle Bilder da. Vor dem Release die Bilder ansehen.**',
  '',
  '| Lauf | Gerät | Web-App | Bilder ist/soll | Warten auf den Mac | Dauer |',
  '|---|---|---|---|---|---|',
)
for (const l of laeufe) {
  const i = l.info
  const dauer = i ? `${zeit(i.sekunden)}${i.versuche > 1 ? ', 2 Versuche' : ''}` : '–'
  aus.push(`| iOS ${l.k} ${l.thema} | ${i?.geraet ?? (l.ohneMac ? '⏳ kein Mac frei' : '❌ abgebrochen')} | ${i ? `${i.adresse} (${i.stand.slice(0, 9)})` : '–'} | ${l.ist === l.soll ? '' : '❌ '}${l.ist}/${l.soll} | ${l.job && !l.job.uebersprungen ? zeit(l.job.warten) : '–'} | ${dauer} |`)
}
// «ist/soll» zählt nur die verlangten Bilder. Was sonst im Artefakt liegt, steht hier mit Namen, damit die Zahlen aufgehen
const verlangt = new Set(wege.flatMap(w => w.bilder))
aus.push('')
for (const l of laeufe) {
  const alle = [...dateien.keys()].filter(n => n.endsWith(`-${l.id}.png`)).map(n => n.slice(0, -`-${l.id}.png`.length))
  if (!alle.length) continue
  const vomTest = alle.filter(n => n.startsWith('weg-'))
  const dazu = alle.filter(n => !n.startsWith('weg-') && !verlangt.has(n)).sort()
  aus.push(`iOS ${l.k} ${l.thema}: ${alle.length} Bilder im Artefakt = ${l.ist} von ${l.soll} verlangten, ${dazu.length} zusätzliche${dazu.length ? ` (${dazu.join(', ')})` : ''}, ${vomTest.length} vom Test bei Hinweis oder Fehler.`, '')
}
aus.push('', `| Weg | ${kopf.join(' | ')} |`, `|---|${kopf.map(() => '---').join('|')}|`, ...tabelle, '')
aus.push('**Nur am Bild zu sehen:** Unschärfe über dem Inhalt (01, 02, 03, 06, 13) und helle oder farbige Ränder neben der Tastatur (03, 18, 19). Unsichtbare Kopf-Knöpfe (06, 07, 13) und die harte Kante neben der Tastatur (Hinweis) misst der Test.', '')
// Je Lauf einzeln: was auf To-dos steht, und welches Bild der Test selbst geschwärzt hat
const einzeln = laeufe.flatMap(l => [...l.zeilen].flatMap(([weg, e]) => {
  const saetze = [e.grund.match(/To-dos: Zurück \S+, Plus \S+, Leiste (?:da|fehlt)(?: \([^)]*\))?/)?.[0], ...(e.grund.match(/Bild \S+: Feld vom Test geschwärzt, kein Fehler der App/g) ?? [])]
  return saetze.filter(Boolean).map(s => `- iOS ${l.k} ${l.thema}, ${weg}: ${s}`)
}))
if (einzeln.length) aus.push('**Einzeln:**', '', ...einzeln, '')
if (gruende.length) aus.push('<details><summary>Messungen und Gründe</summary>', '', ...gruende, '', '</details>', '')
const beob = [...new Set(laeufe.flatMap(l => l.beobachtungen.map(b => `iOS ${l.k} ${l.thema}, ${b}`)))]
if (beob.length) aus.push('Beobachtungen: ' + beob.join(' · '), '')
console.log(aus.join('\n'))
const abgebrochen = laeufe.filter(l => !l.info && !l.ohneMac).map(l => `iOS ${l.k} ${l.thema}`)
const urteil = abgebrochen.length ? 'nicht-zustande' : ohneMac.length ? 'kein-mac' : rot.length ? 'rot' : 'gruen'
writeFileSync('urteil.json', JSON.stringify({ urteil, nichtBestanden: rot, ohneMac, abgebrochen }))
process.exitCode = abgebrochen.length ? 1 : 0
