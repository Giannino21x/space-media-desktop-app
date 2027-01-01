// Filme der Wege x7 und x8 (Tastatur im Chat) auswerten: tastatur-messen.mjs <Ordner mit den Bildern> [Ergebnis.json] [Teil des Namens]
// Frage: Geht eine Nachricht in jedem Filmbild mit dem Feld, wenn die Tastatur auf- oder zugeht? Der Film entscheidet, nicht der Baum der Seite.
// Der Test legt neben jeden Film <Name>.json mit der Lage in Ruhe (Punkte): hoehe, kopf (Unterkante), feldZu, feldAuf ([oben, unten]), tast (Oberkante).
// Je Filmbild: Lage des Felds (sein Platzhalter und seine Knöpfe) und Lage mehrerer Streifen aus dem Verlauf, gesucht per Kreuzkorrelation. Der
// gemeinsame Weg: ist das Feld zu einem Anteil p angekommen, ist es jeder Streifen auf seinem eigenen Weg auch. Was daneben liegt, zählt in px.
//   abstand, bilder   grösster Abstand neben dem Weg und Zahl der Bilder mit mehr als TOLERANZ; zurueck = Nachricht läuft zurück (px)
//   feldZurueck       das Feld läuft zurück (px); feldFehlt = Bilder, in denen es nicht zu finden ist; verdeckt = so tief liegt das Feld hinter der Tastatur (px); nachlauf = Feld hinter der Tastatur (ms)
//   Steht starr: false dabei, geht jeder Streifen seinen eigenen Weg (leerer Chat), sonst der Verlauf als Ganzes
//   blitz             Bilder, die nach der Ankunft noch einmal anders aussehen
//   gegenprobe        in einem Bild je Weg wird der Verlauf um GEGEN px versetzt: die Messung muss es melden, sonst gilt der Film als unklar
// Braucht ffmpeg. Selbsttest mit gebauten Filmen: node --test .github/scripts/tastatur-messen.test.mjs
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { zeitenRichten } from './blatt-zu-messen.mjs'

export const TOLERANZ = 2  // px neben dem Weg, wie tests/e2e/fixtures/gemalte-bilder.ts in der Web-App
export const GEGEN = 5     // so weit versetzt die Gegenprobe
const B = 134              // Breite der verkleinerten Bilder; die Höhe ist die des Geräts in Punkten, 1 Zeile = 1 px
const GLATT = 9            // halbe Höhe des Mittels, das vom Bild abgezogen wird: Verlauf und Glas dahinter stehen still
const STREIFEN = 26, SCHRITT = 13
const KLAR = 0.8           // ab dieser Korrelation ist ein Streifen gefunden
const DAVOR = 250, DANACH = 700 // ms rund um den Weg des Felds, die mit angesehen werden

const strom = (befehl, args) => new Promise((gut, schlecht) => {
  const teile = [], p = spawn(befehl, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  p.stdout.on('data', t => teile.push(t))
  p.on('error', schlecht)
  p.on('close', c => (c === 0 ? gut(Buffer.concat(teile)) : schlecht(new Error(`${befehl} endete mit ${c}`))))
})

/** Ohne das, was langsam über die Höhe wechselt (Hintergrund, Glas): übrig bleiben Schrift, Ränder, Knöpfe */
function scharf(roh, H) {
  const aus = new Float32Array(B * H), n = 2 * GLATT + 1
  for (let x = 0; x < B; x++) {
    let s = 0
    const an = y => roh[Math.min(H - 1, Math.max(0, y)) * B + x]
    for (let y = -GLATT; y <= GLATT; y++) s += an(y)
    for (let y = 0; y < H; y++) { aus[y * B + x] = an(y) - s / n; s += an(y + GLATT + 1) - an(y - GLATT) }
  }
  return aus
}
const links = 5, rechts = B - 5
function kraft(bild, y, h) {
  let s = 0
  for (let j = y; j < y + h; j++) for (let x = links; x < rechts; x++) s += bild[j * B + x] ** 2
  return s
}
/** Ähnlichkeit des Streifens (Oberkante y in `vorlage`) mit der Stelle z im Bild: 1 = gleich */
function gleich(vorlage, y, h, bild, z, k) {
  let s = 0, q = 0
  for (let j = 0; j < h; j++) {
    const a = (y + j) * B, b = (z + j) * B
    for (let x = links; x < rechts; x++) { const w = bild[b + x]; s += vorlage[a + x] * w; q += w * w }
  }
  return q > 0 && k > 0 ? s / Math.sqrt(q * k) : 0
}
/** Wo der Streifen im Bild steht, als Versatz zu y (Bruchteile aus den Nachbarn); `naechst`: das beste andere Fundstück, mehr als 8 px weg */
function suche(vorlage, y, h, bild, H, von, bis) {
  const k = kraft(vorlage, y, h), a = Math.max(-y, Math.floor(von)), e = Math.min(H - h - y, Math.ceil(bis)), werte = []
  for (let d = a; d <= e; d++) werte.push(gleich(vorlage, y, h, bild, y + d, k))
  if (!werte.length) return { d: 0, r: 0, naechst: 0 }
  let i = 0
  werte.forEach((w, n) => { if (w > werte[i]) i = n })
  const [l, m, r] = [werte[i - 1], werte[i], werte[i + 1]]
  const fein = l !== undefined && r !== undefined && l - 2 * m + r < 0 ? (l - r) / (2 * (l - 2 * m + r)) : 0
  return { d: a + i + fein, r: m, naechst: Math.max(0, ...werte.filter((_, n) => Math.abs(n - i) > 8)) }
}

/** Zuerst nahe der Stelle, an der es stehen müsste; erst wenn es dort nicht klar steht, über den ganzen Weg */
function sucheNah(vorlage, y, h, bild, H, von, bis, um, weit, klar) {
  const nah = suche(vorlage, y, h, bild, H, Math.max(von, um - weit), Math.min(bis, um + weit))
  return nah.r >= klar ? nah : suche(vorlage, y, h, bild, H, von, bis)
}

/** Der Film als Graubilder, eine Zeile je Punkt des Geräts, und die Zeiten in ms */
async function laden(film, H) {
  const [f, v] = await Promise.all([
    strom('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'json', film]),
    strom('ffmpeg', ['-v', 'fatal', '-threads', '2', '-i', film, '-fps_mode', 'passthrough', '-vf', `scale=${B}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-enc_time_base', '1/90000', '-']),
  ])
  const t = zeitenRichten(JSON.parse(f).frames.map(x => Number(x.best_effort_timestamp_time) * 1000)), n = Math.floor(v.length / (B * H))
  if (!n || n !== t.length) throw new Error(`${n} Bilder, ${t.length} Zeiten`)
  return { t, n, roh: i => v.subarray(i * B * H, (i + 1) * B * H) }
}

const rund = (w, s = 10) => Math.round(w * s) / s
const mitte = l => [...l].sort((a, b) => a - b)[l.length >> 1]

/** Ein Weg der Tastatur: Bilder a bis e, davor und danach Ruhe. `feld[i]` = Versatz des Felds gegen seine Lage bei geschlossener Tastatur */
function einWeg({ t, roh, H, lage, feld, tast }, a, e, auf) {
  const hole = new Map(), bild = i => { if (!hole.has(i)) hole.set(i, scharf(roh(i), H)); return hole.get(i) }
  const von = feld[a].d, nach = feld[e].d, weg = nach - von
  const oben = Math.round(lage.kopf) + 4, feldOben = Math.min(lage.feldZu[0] + von, H) - 4
  // Streifen aus dem Bild davor, die im Bild danach wieder da sind und nur einmal passen
  let streifen = []
  for (let y = oben; y + STREIFEN <= feldOben; y += SCHRITT) {
    if (kraft(bild(a), y, STREIFEN) / (STREIFEN * (rechts - links)) < 12) continue
    const s = suche(bild(a), y, STREIFEN, bild(e), H, Math.min(0, weg) - 60, Math.max(0, weg) + 60)
    const endet = y + s.d
    if (s.r >= 0.88 && s.naechst < s.r - 0.08 && endet >= oben && endet + STREIFEN <= lage.feldZu[0] + nach - 4) streifen.push({ y, d: s.d })
  }
  // Ein Verlauf geht als Ganzes: gleichlautende Absätze finden sonst ihren Nachbarn. Im leeren Chat (starr: false) geht jedes Teil seinen eigenen Weg
  if (lage.starr !== false) {
    const gruppe = s => streifen.filter(o => Math.abs(o.d - s.d) <= 1.5)
    streifen = streifen.map(gruppe).reduce((m, g) => (g.length > m.length ? g : m), [])
  }
  if (!streifen.length) return { auf, unklar: 'keine Nachricht, die vorher und nachher im Bild steht' }
  /** Abstand neben dem Weg im Bild i: der grösste, den zwei Streifen gleich melden (ein einzelner nur, wenn er sehr klar ist) */
  const daneben = (i, b = bild(i)) => {
    const p = weg ? (feld[i].d - von) / weg : 1, l = []
    for (const s of streifen) {
      // Unter dem Kopf oder hinter dem Feld ist er in diesem Bild nicht zu sehen
      if (s.y + p * s.d < oben || s.y + STREIFEN + p * s.d > lage.feldZu[0] + feld[i].d - 2) continue
      const r = sucheNah(bild(a), s.y, STREIFEN, b, H, Math.min(0, s.d) - 50, Math.max(0, s.d) + 50, p * s.d, 24, KLAR)
      if (r.r >= KLAR) l.push({ ab: r.d - p * s.d, r: r.r, gang: Math.abs(s.d) > 4 ? r.d * Math.sign(s.d) : 0, y: s.y })
    }
    const gilt = l.filter(x => l.some(o => o !== x && Math.abs(o.ab - x.ab) <= 1.5) || (x.r >= 0.95 && streifen.length < 3))
    const schlimm = gilt.reduce((m, x) => (Math.abs(x.ab) > Math.abs(m?.ab ?? 0) || !m ? x : m), null)
    return { p, ab: schlimm?.ab ?? null, lagen: new Map(gilt.map(x => [x.y, x.gang])) }
  }
  let abstand = 0, bei = 0, bilder = 0, ms = 0, gemessen = 0, ohne = 0, zurueck = 0, feldZurueck = 0, unterwegs = 0, feldWeit = 0, blitz = 0, verdeckt = 0, feldFehlt = 0, angekommen = false
  const weit = new Map(), spur = [], r = Math.sign(weg)
  const ruhe = bild(e), anders = b => {
    let n = 0, m = 0
    for (let y = oben; y + 6 <= lage.feldZu[0] + nach - 4; y += 6) for (let x = links; x + 6 <= rechts; x += 6) {
      let s = 0
      for (let j = 0; j < 6; j++) for (let q = 0; q < 6; q++) s += Math.abs(b[(y + j) * B + x + q] - ruhe[(y + j) * B + x + q])
      m++; if (s / 36 > 8) n++
    }
    return n / m
  }
  let letztes = null
  for (let i = a + 1; i <= e; i++) {
    const geht = Math.abs(feld[i].d - von) > 1 && Math.abs(feld[i].d - nach) > 1
    if (geht) unterwegs++
    const gang = (feld[i].d - von) * r
    if (feld[i].r >= KLAR) { feldZurueck = Math.max(feldZurueck, feldWeit - gang); feldWeit = Math.max(feldWeit, gang) }
    else feldFehlt++
    if (tast?.[i] && feld[i].r >= KLAR) verdeckt = Math.max(verdeckt, lage.feldZu[1] + feld[i].d - tast[i])
    const m = letztes && roh(i).equals(roh(i - 1)) ? letztes : feld[i].r >= KLAR ? daneben(i) : { ab: null, lagen: new Map(), p: 0 }
    letztes = m
    if (m.ab === null) { ohne++; continue }
    gemessen++
    for (const [y, g] of m.lagen) { zurueck = Math.max(zurueck, (weit.get(y) ?? 0) - g); weit.set(y, Math.max(weit.get(y) ?? 0, g)) }
    if (Math.abs(m.ab) > Math.abs(abstand)) { abstand = m.ab; bei = m.p }
    if (Math.abs(m.ab) > TOLERANZ) { bilder++; ms += i < e ? t[i + 1] - t[i] : 0; if (spur.length < 12) spur.push(`${Math.round(t[i] - t[a])} ms ${Math.round(m.p * 100)} %: ${rund(m.ab)} px`) }
    // Nach der Ankunft sieht jedes Bild aus wie das letzte
    const d = anders(bild(i))
    if (angekommen && d > 0.1) blitz++
    if (Math.abs(m.p - 1) < 0.005 && d < 0.02) angekommen = true
  }
  // Gegenprobe: dasselbe Bild in der Mitte des Wegs, der Verlauf um GEGEN px versetzt
  let probe = null
  const mitten = [...Array(e - a - 1).keys()].map(k => a + 1 + k).filter(i => feld[i].r >= KLAR).sort((x, y) => Math.abs(feld[x].d - von - weg / 2) - Math.abs(feld[y].d - von - weg / 2))
  for (const i of mitten.slice(0, 4)) {
    const echt = daneben(i)
    if (echt.ab === null) continue
    const q = Buffer.from(roh(i)), grenze = Math.round(lage.feldZu[0] + feld[i].d) - 3, seite = echt.ab < 0 ? -1 : 1
    for (let y = oben; y < grenze; y++) { const z = Math.min(grenze - 1, Math.max(oben, y - seite * GEGEN)); roh(i).copy(q, y * B, z * B, (z + 1) * B) }
    const falsch = daneben(i, scharf(q, H)).ab
    probe = { bild: Math.round(t[i] - t[a]), ohne: rund(echt.ab), mit: falsch === null ? null : rund(falsch), rot: falsch !== null && Math.abs(falsch) > TOLERANZ && Math.abs(Math.abs(falsch - echt.ab) - GEGEN) <= 1.5 }
    break
  }
  // Nachlauf: die Mitte des Wegs beim Feld gegen die bei der Tastatur
  const halb = (wert, x, y) => { for (let i = a + 1; i <= e; i++) if (wert(i) !== null && (wert(i) - (x + y) / 2) * Math.sign(y - x) >= 0) return t[i]; return null }
  const tv = tast?.[a] ?? H, tn = tast?.[e] ?? H, hf = halb(i => feld[i].d, von, nach), ht = tast && Math.abs(tn - tv) > 50 ? halb(i => tast[i] ?? H, tv, tn) : null
  return {
    auf, abstand: rund(abstand), bei: rund(bei, 100), bilder, ms: Math.round(ms), gemessen, unterwegs, ohne, streifen: streifen.length, wegFeld: Math.round(weg), wegNachricht: Math.round(mitte(streifen.map(s => s.d))),
    zurueck: rund(zurueck), feldZurueck: rund(feldZurueck), feldFehlt, verdeckt: rund(verdeckt), nachlauf: hf !== null && ht !== null ? Math.round(hf - ht) : null, blitz, gegenprobe: probe, ...(spur.length ? { spur } : {}),
  }
}

export async function messen(film, lage) {
  const H = Math.round(lage.hoehe), { t, n, roh } = await laden(film, H)
  const [zuOben, zuUnten] = lage.feldZu, ganzerWeg = lage.feldAuf[0] - zuOben
  if (!(ganzerWeg < -80)) return { unklar: 'das Feld ging nicht mit der Tastatur' }
  // Vorlage des Felds: das erste Bild, in dem es unten steht. Seine obere Hälfte (Platzhalter) liegt nie hinter der Tastatur
  const y = Math.round(zuOben) + 6, h = Math.round((zuUnten - zuOben) * 0.9) - 6
  const erstes = scharf(roh(0), H)
  const feld = [], tast = []
  // Tastatur: die Buchstabenreihen aus dem ersten Bild, in dem das Feld oben steht
  let tasten = null
  const ty = Math.round(lage.tast) + 50, th = Math.min(90, H - ty - 2)
  for (let i = 0; i < n; i++) {
    // Gleiche Bilder nicht zweimal rechnen: in Ruhe schreibt der Simulator viele
    if (i && roh(i).equals(roh(i - 1))) { feld.push(feld[i - 1]); continue }
    const b = scharf(roh(i), H)
    const s = sucheNah(erstes, y, h, b, H, ganzerWeg - 30, 30, feld[i - 1]?.d ?? 0, 30, 0.9), o = s.r >= KLAR ? s : suche(erstes, y, Math.round(h / 2), b, H, ganzerWeg - 30, 30)
    feld.push(o.r > s.r ? o : s)
  }
  if (feld[0].r < 0.9 || Math.abs(feld[0].d) > 2) return { unklar: 'das Feld steht am Anfang des Films nicht unten' }
  // Wege: von der Ruhe an einem Ende bis zur Ruhe am anderen
  const ende = i => (feld[i].r < KLAR ? null : Math.abs(feld[i].d) < 1.5 ? 'zu' : Math.abs(feld[i].d - ganzerWeg) < 2.5 ? 'auf' : null)
  const wege = []
  let steht = 'zu', zuletzt = 0
  for (let i = 0; i < n; i++) {
    const w = ende(i)
    if (w && w !== steht) { wege.push([zuletzt, i, w === 'auf']); steht = w }
    if (w) zuletzt = i
  }
  if (!wege.length) return { unklar: 'kein Weg der Tastatur im Film' }
  // Das letzte ruhige Bild vor dem nächsten Weg zeigt die Tastatur ganz offen
  const offen = wege.findIndex(w => w[2])
  if (offen >= 0) tasten = { b: scharf(roh(wege[offen + 1]?.[0] ?? n - 1), H) }
  const liste = wege.map(([a, e, auf], nr) => {
    const grenzeA = nr ? (wege[nr - 1][1] + a) >> 1 : 0, grenzeE = nr + 1 < wege.length ? (e + wege[nr + 1][0] + 1) >> 1 : n - 1
    while (a > grenzeA && t[wege[nr][0]] - t[a] < DAVOR) a--
    while (e < grenzeE && t[e] - t[wege[nr][1]] < DANACH) e++
    if (tasten && th > 30) for (let i = a; i <= e; i++) {
      if (i > a && roh(i).equals(roh(i - 1))) { tast[i] = tast[i - 1]; continue }
      const s = sucheNah(tasten.b, ty, th, scharf(roh(i), H), H, -6, H - ty - th, (tast[i - 1] ?? H) - lage.tast, 30, 0.9)
      tast[i] = s.r >= 0.75 ? lage.tast + s.d : null
    }
    return einWeg({ t, roh, H, lage, feld, tast: tasten ? tast : null }, a, e, auf)
  })
  const gut = liste.filter(w => !w.unklar), sum = k => gut.reduce((s, w) => s + w[k], 0), max = k => gut.reduce((m, w) => Math.max(m, w[k]), 0)
  const schlimm = gut.reduce((m, w) => (Math.abs(w.abstand) > Math.abs(m?.abstand ?? -1) || !m ? w : m), null)
  const aus = {
    wege: liste.length, auf: liste.filter(w => w.auf).length, zu: liste.filter(w => !w.auf).length,
    abstand: schlimm?.abstand ?? null, abstandBei: schlimm && `${schlimm.auf ? 'auf' : 'zu'} ${liste.filter((w, i) => w.auf === schlimm.auf && i <= liste.indexOf(schlimm)).length}`,
    bilder: sum('bilder'), gemessen: sum('gemessen'), unterwegs: sum('unterwegs'), zurueck: max('zurueck'), feldZurueck: max('feldZurueck'), feldFehlt: sum('feldFehlt'), verdeckt: max('verdeckt'), blitz: sum('blitz'),
    nachlauf: gut.filter(w => w.nachlauf !== null).map(w => w.nachlauf), gegenprobe: gut.length > 0 && gut.every(w => w.gegenprobe?.rot === true), liste,
  }
  if (!gut.length) return { ...aus, unklar: liste[0].unklar }
  if (gut.length < liste.length) aus.unklar = `${liste.length - gut.length} von ${liste.length} Wegen ohne messbare Nachricht`
  else if (aus.feldFehlt) aus.unklar = `in ${aus.feldFehlt} Bildern ist das Feld nicht zu finden`
  else if (gut.some(w => w.unterwegs < 3)) aus.unklar = 'weniger als drei Filmbilder unterwegs'
  else if (gut.some(w => w.ohne > w.gemessen / 2)) aus.unklar = 'in zu vielen Bildern ist keine Nachricht zu finden'
  else if (!aus.gegenprobe) aus.unklar = 'die Gegenprobe schlug nicht an'
  return aus
}

/** rot, gruen oder unklar; was rot ist, bleibt rot, auch wenn ein anderer Weg im Film nicht messbar war */
export const urteil = m => (m.bilder > 0 || m.zurueck > TOLERANZ || m.feldZurueck > TOLERANZ ? 'rot' : m.unklar ? 'unklar' : 'gruen')

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ordner, ziel, nur = ''] = process.argv.slice(2)
  const filme = []
  const sammle = d => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) sammle(p); else if (/^x[78]-.*\.mp4$/.test(n) && n.includes(nur)) filme.push([n.slice(0, -4), p]) } }
  sammle(ordner)
  const aus = {}, liste = [...filme]
  await Promise.all([1, 2, 3].map(async () => {
    for (let f; (f = liste.shift());) {
      const [n, p] = f, daten = p.replace(/\.mp4$/, '.json')
      const m = await (existsSync(daten) ? messen(p, JSON.parse(readFileSync(daten, 'utf8'))) : Promise.resolve({ unklar: 'die Lage in Ruhe fehlt' })).catch(e => ({ unklar: String(e.message ?? e).slice(0, 120) }))
      aus[n] = { urteil: urteil(m), ...m }
    }
  }))
  const sortiert = Object.fromEntries(Object.entries(aus).sort())
  if (ziel && ziel !== '-') writeFileSync(ziel, JSON.stringify(sortiert, null, 1))
  for (const [n, e] of Object.entries(sortiert)) console.log(n, JSON.stringify(e))
}
