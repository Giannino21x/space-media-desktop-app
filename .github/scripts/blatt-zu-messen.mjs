// Filme des Wegs x4 (Blatt per X schliessen) auswerten: blatt-zu-messen.mjs <Ordner mit den Bildern> [Ergebnis.json] [Zeit, Teil des Namens]
// Der Baum der Seite sagt nicht, was gemalt ist: «Neuer Termin» stand 1 s lang leer da, und die Seite meldete 0 ms (01.01.2027). Darum
// zählt hier nur der Film. Jedes Filmbild wird in Zellen mit zwei Bildern des Tests verglichen, x4-…-offen (Blatt ganz) und x4-…-zu (Blatt weg).
//   in einem Stück   alle Zellen sind gleich weit zwischen offen und zu (auch beim Ausblenden)
//   Rest             ein Teil ist schon weg oder anders, ein anderer steht noch (leeres Blatt, «Sichern» allein), oder ein Schleier bleibt
// Je Film: rest = so lange ist ein Rest zu sehen (ms), tastatur = vom ersten Bild, in dem die Tastatur geht, bis das Blatt ganz weg ist (ms,
// ohne Grenze), oder unklar = warum der Film nichts belegt. Die Übersicht (rundgang-uebersicht.mjs) urteilt. Braucht ffmpeg.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [ordner, ziel, nur = ''] = process.argv.slice(2)
// Ein Neuntel der Bildpunkte; Zellen zu 3 × 3. Massstab: 874 Punkte hoch
const B = 134, H = 291, Z = 3, GROSS = B * H * 3
// Ohne Kopf und Tab-Leiste der Hülle: die kommen nach dem Schliessen für sich wieder
const BLATT = [115, 545], TASTATUR = [620, 850]
const WECHSEL = 8      // so viel müssen offen und zu in einer Zelle auseinander liegen (0 bis 255)
const KLAR = 0.35      // so nah an einem der beiden Bilder gilt die Zelle als dieses
const RAUSCHEN = 0.1   // Anteil Zellen, der abweichen darf (Schreibmarke, Liste hinter dem Blatt)
const RISS = 0.1       // ab diesem Anteil Zellen, die nicht mitgehen, ist es ein Rest
const SCHLEIER = 0.1   // ab diesem Anteil Zellen, die noch nicht wie «zu» sind, liegt etwas darüber (ohne: höchstens 0,05)
const AUSBLENDEN = 200 // so lange darf alles miteinander halb durchsichtig sein (150 ms und ein Filmbild), sonst steht ein Schleier

const klein = ['-vf', `scale=${B}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
const standbild = pfad => spawnSync('ffmpeg', ['-v', 'error', '-i', pfad, ...klein], { maxBuffer: 1 << 26 }).stdout
const strom = (befehl, args) => new Promise((gut, schlecht) => {
  const teile = [], p = spawn(befehl, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  p.stdout.on('data', t => teile.push(t))
  p.on('error', schlecht)
  p.on('close', c => (c === 0 ? gut(Buffer.concat(teile)) : schlecht(new Error(`${befehl} endete mit ${c}`))))
})

/** Zeiten der Filmbilder in ms. Der Simulator schreibt einzelne Gruppen um ganze Sekunden zu spät; die Reihenfolge der Bilder stimmt */
export function zeitenRichten(roh) {
  const t = [...roh]
  for (let i = t.length - 2; i >= 0; i--) if (t[i] > t[i + 1]) t[i] -= Math.ceil((t[i] - t[i + 1]) / 1000) * 1000
  return t
}

const abstand = (p, po, q, qo, x, y) => {
  let s = 0
  for (let j = 0; j < Z; j++) for (let i = 0; i < Z * 3; i++) { const k = ((y + j) * B + x) * 3 + i; s += Math.abs(p[po + k] - q[qo + k]) }
  return s / (Z * Z * 3)
}
function zellen(offen, zu, [von, bis]) {
  const l = []
  for (let y = Math.round(von / 874 * H); y + Z <= bis / 874 * H; y += Z) for (let x = 0; x + Z <= B; x += Z) {
    const d = abstand(offen, 0, zu, 0, x, y)
    if (d > WECHSEL) l.push([x, y, d])
  }
  return l
}
/** Anteil aller Zellen neben Kopf und Tastatur, die vom Bild «zu» abweichen: auch ein dünner Schleier über der Liste */
function schleier(film, o, zu) {
  let n = 0, anders = 0
  for (let y = Math.round(BLATT[0] / 874 * H); y + Z <= BLATT[1] / 874 * H; y += Z) for (let x = 0; x + Z <= B; x += Z) { n++; if (abstand(film, o, zu, 0, x, y) > 4) anders++ }
  return anders / n
}
/** Anteil der Zellen, die nicht wie `offen` bzw. nicht wie `zu` aussehen, und der Anteil, der nicht mit den übrigen geht */
function lage(film, o, offen, zu, liste) {
  let ab = 0, rest = 0
  const weit = []
  for (const [x, y, d] of liste) {
    const a = abstand(film, o, offen, 0, x, y), z = abstand(film, o, zu, 0, x, y)
    if (a > KLAR * d) ab++
    if (z > KLAR * d) rest++
    // Beim Ausblenden liegt die Zelle auf der Strecke von offen nach zu, dann ist a + z = d
    weit.push([a / (a + z || 1), (a + z) / d - 1])
  }
  const mitte = weit.map(w => w[0]).sort((p, q) => p - q)[weit.length >> 1] ?? 0
  const riss = weit.filter(([w, u]) => Math.abs(w - mitte) > KLAR || u > 1).length
  return { ab: ab / liste.length, rest: rest / liste.length, riss: riss / liste.length, mitte }
}

export async function messen(film, bildOffen, bildZu) {
  for (const [p, was] of [[bildOffen, 'Bild «offen»'], [bildZu, 'Bild «zu»']]) if (!existsSync(p)) return { unklar: `${was} fehlt` }
  const offen = standbild(bildOffen)
  let zu = standbild(bildZu)
  if (offen?.length !== GROSS || zu?.length !== GROSS) return { unklar: 'Bilder nicht lesbar' }
  const [f, v] = await Promise.all([
    strom('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'json', film]),
    strom('ffmpeg', ['-v', 'fatal', '-threads', '2', '-i', film, '-fps_mode', 'passthrough', ...klein.slice(0, -1), '-enc_time_base', '1/90000', '-']),
  ])
  const t = zeitenRichten(JSON.parse(f).frames.map(x => Number(x.best_effort_timestamp_time) * 1000))
  const n = Math.floor(v.length / GROSS)
  if (!n || n !== t.length) return { unklar: `${n} Bilder, ${t.length} Zeiten` }
  // Das Bild «zu» zeigte einmal noch das offene Blatt (alte Aufnahme des Simulators): dann gilt ein Filmbild kurz vor dem Ende
  let blatt = zellen(offen, zu, BLATT), ersatz = false
  if (blatt.length < 300) {
    const i = Math.max(0, t.findLastIndex(x => x < t[n - 1] - 500))
    zu = v.subarray(i * GROSS, (i + 1) * GROSS)
    blatt = zellen(offen, zu, BLATT)
    ersatz = true
  }
  const tast = zellen(offen, zu, TASTATUR)
  if (blatt.length < 300 || tast.length < 300) return { unklar: 'Bilder und Film zeigen nur das offene Blatt' }
  const b = [], k = []
  for (let i = 0; i < n; i++) { b.push(lage(v, i * GROSS, offen, zu, blatt)); k.push(lage(v, i * GROSS, offen, zu, tast)) }
  // Das letzte ganze Blatt, danach das erste Bild, in dem nichts mehr davon steht
  const ganz = b.findLastIndex(x => x.ab <= RAUSCHEN)
  if (ganz < 0) return { unklar: 'das offene Blatt ist im Film nicht zu sehen' }
  const weg = b.findIndex((x, i) => i > ganz && x.rest <= RAUSCHEN && schleier(v, i * GROSS, zu) <= SCHLEIER)
  if (weg < 0) return { unklar: 'das Ende des Schliessens ist im Film nicht zu sehen' }
  const steht = k.findLastIndex((x, i) => i < weg && x.ab <= RAUSCHEN)
  let teil = 0, ganzes = 0
  for (let i = ganz + 1; i < weg; i++) { if (b[i].riss >= RISS) teil += t[i + 1] - t[i]; else ganzes += t[i + 1] - t[i] }
  const rest = teil + (ganzes > AUSBLENDEN ? ganzes : 0)
  return {
    rest: Math.round(rest), tastatur: steht < 0 ? null : Math.round(t[weg] - t[steht + 1]), uebergang: Math.round(t[weg] - t[ganz + 1]),
    weg: Math.round(t[weg]), ...(ersatz ? { ersatz } : {}), ...(process.env.ALLES ? { bilder: b.slice(ganz, weg + 1).map((x, i) => [Math.round(t[ganz + i]), ...[x.ab, x.rest, x.riss, x.mitte].map(q => Math.round(q * 100))]) } : {}),
  }
}

if (ordner && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const filme = []
  const sammle = d => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) sammle(p); else if (/^x4-[a-z]+-ios-.*\.mp4$/.test(n) && n.includes(nur)) filme.push([n, p]) } }
  sammle(ordner)
  const aus = {}, liste = [...filme]
  await Promise.all([1, 2, 3].map(async () => {
    for (let f; (f = liste.shift());) {
      const [n, p] = f, bild = art => p.replace(/-ios-([^/]*)\.mp4$/, `-${art}-ios-$1.png`)
      aus[n.slice(0, -4)] = await messen(p, bild('offen'), bild('zu')).catch(e => ({ unklar: String(e.message ?? e).slice(0, 120) }))
    }
  }))
  const text = JSON.stringify(Object.fromEntries(Object.entries(aus).sort()), null, 1)
  if (ziel && ziel !== '-') writeFileSync(ziel, text)
  for (const [n, e] of Object.entries(aus).sort()) console.log(n, JSON.stringify(e))
}
