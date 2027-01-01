// Filme des Wegs c1 (Clips der Figuren) auswerten: rundgang-clips.mjs <Ordner mit den Filmen> <Ablage>
// Neben der Figur steht in jedem Bild ein Streifen mit der Zeit der Seite, dem Clip und dem Abschnitt (kClips in RundgangSonde.m). So ist eine
// Lücke der Aufnahme von einem Sprung der Figur zu unterscheiden: über eine Lücke hinweg wird nicht geurteilt.
// Ergebnis: figuren.md, figuren.json und je Übergang ein Blatt mit zwölf Einzelbildern (<Film>-<Figur>-<Clip>-anfang.jpg, -ende.jpg).
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [quelle, ziel] = process.argv.slice(2)
mkdirSync(ziel, { recursive: true })
const LISTEN = {
  fehler: ['archiv fehler', 'argus fehler', 'bericht fehler', 'hr fehler', 'norma fehler', 'offerten fehler'],
  gegen: ['postfach fehler', 'protokoll fehler', 'space fehler', 'argus hoert-zu', 'buchhaltung hoert-zu', 'hr hoert-zu'],
  rest: ['archiv hoert-zu', 'norma hoert-zu', 'offerten hoert-zu', 'buchhaltung denkt', 'norma arbeitet'],
}
const SEITE = 260, LUECKE = 50, ZELLEN = 25
const VOR = { anfang: 4, ende: 8 }, STUECK = 12

/** Streifen lesen: Mitte der Zellen, erst weiss, dann schwarz, am Schluss die Prüfzelle. null = kein Streifen in dieser Zeile */
function streifen(b, w, y) {
  const x0 = Math.round(w / 2) - 162
  const hell = (x, yy) => { const i = (yy * w + x) * 3; return (b[i] + b[i + 1] + b[i + 2]) / 3 }
  const rand = hell(x0 + 5, y)
  if (rand < 90 || rand > 165) return null
  const z = []
  for (let k = 0; k < ZELLEN; k++) {
    const v = hell(x0 + 12 + k * 12 + 6, y)
    if (v > 60 && v < 195) return null
    z.push(v >= 195 ? 1 : 0)
  }
  if (z[0] !== 1 || z[1] !== 0 || z.slice(2, -1).reduce((p, q) => p ^ q, 0) !== z.at(-1)) return null
  const zahl = (von, n) => z.slice(von, von + n).reduce((s, q) => s * 2 + q, 0)
  return { nr: zahl(2, 5), ph: zahl(7, 3), t: zahl(10, 14) * 4 }
}

const abstand = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }

async function film(datei) {
  const pfad = join(quelle, datei)
  const mass = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height:frame=best_effort_timestamp_time', '-of', 'json', pfad], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const j = JSON.parse(mass.stdout)
  const w = Math.round(j.streams[0].width / (process.env.FAKTOR || 3)), h = Math.round(j.streams[0].height / (process.env.FAKTOR || 3))
  const zeiten = j.frames.map(f => Number(f.best_effort_timestamp_time) * 1000)
  const hoehe = Math.min(h, 700) & ~1, breite = w & ~1
  const ff = spawn('ffmpeg', ['-v', 'error', '-i', pfad, '-fps_mode', 'passthrough', '-vf', `scale=${breite}:${h & ~1}:flags=area,crop=${breite}:${hoehe}:0:0`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-enc_time_base', '1/90000', '-'], { stdio: ['ignore', 'pipe', 'inherit'] })
  const gross = breite * hoehe * 3
  const puffer = Buffer.alloc(gross)
  let voll = 0, n = -1, y0 = null, vorT = null, um = 0, letzte = null
  let lauf = null
  const laeufe = [], ring = []
  const bild = () => {
    n++
    let s = null
    if (y0 !== null) s = streifen(puffer, breite, y0)
    if (!s) for (let y = 440; y < hoehe - 4 && !s; y += 4) { s = streifen(puffer, breite, y); if (s) y0 = y }
    if (!s || s.ph === 0) { lauf = null; letzte = null; return }
    // Die Zeit im Streifen beginnt alle 65 s neu
    if (vorT !== null && s.t + um < vorT - 30000) um += 65536
    s.t += um
    vorT = s.t
    const oben = y0 - 18 - 320, links = Math.round(breite / 2) - SEITE / 2
    const f = Buffer.alloc(SEITE * SEITE * 3)
    for (let y = 0; y < SEITE; y++) puffer.copy(f, y * SEITE * 3, ((y + oben) * breite + links) * 3, ((y + oben) * breite + links + SEITE) * 3)
    if (!lauf || lauf.nr !== s.nr || (s.ph === 1 && lauf.ph > 1)) { lauf = { nr: s.nr, ph: 0, m: [], blatt: {}, ruhe: {} }; laeufe.push(lauf); letzte = null; ring.length = 0 }
    // Dasselbe Bild noch einmal aufgenommen: kein neues Bild der Seite
    if (letzte && s.t === letzte.t) { lauf.ph = s.ph; return }
    const x = { t: s.t, z: zeiten[n], ph: s.ph, v: letzte ? abstand(f, letzte.f) : 0, dt: letzte ? s.t - letzte.t : 0 }
    // Zurück auf das Bild davor (1 bis 3 Bilder später): die Figur war kurz anders
    for (let k = 2; k <= 4 && ring.length >= k; k++) { const a = ring[ring.length - k]; if (a) x['r' + k] = abstand(f, a.f) }
    lauf.m.push(x)
    letzte = { t: s.t, f }
    for (const b of Object.values(lauf.blatt)) if (b.length < STUECK) b.push({ f, x })
    if (s.ph === 3 && lauf.ph < 3) lauf.blatt.anfang = [...ring.slice(-VOR.anfang), { f, x }]
    if (s.ph === 4 && lauf.ph === 3) lauf.blatt.ende = [...ring.slice(-VOR.ende), { f, x }]
    if (s.ph === 1) lauf.ruhe.vor = f
    if (s.ph === 4) lauf.ruhe.nach = f
    ring.push({ f, x })
    if (ring.length > 8) ring.shift()
    lauf.ph = s.ph
  }
  for await (const teil of ff.stdout) {
    let ab = 0
    while (ab < teil.length) {
      const k = Math.min(gross - voll, teil.length - ab)
      teil.copy(puffer, voll, ab, ab + k)
      voll += k; ab += k
      if (voll === gross) { bild(); voll = 0 }
    }
  }
  return { laeufe, bilder: n + 1 }
}

/** Ein Bild ändert sich um mehr als 1,2 von 255 und um mehr als das Vierfache seiner je acht Nachbarn (Regel der App-Tests) */
function spruenge(m) {
  const e = m.map((x, i) => ({ ...x, i })).filter(x => x.i > 0 && x.v > 0.05)
  const da = [], unklar = []
  e.forEach((x, k) => {
    const nachbarn = [...e.slice(Math.max(0, k - 8), k), ...e.slice(k + 1, k + 9)].map(y => y.v)
    if (nachbarn.length < 4) return
    const h = Math.max(...nachbarn)
    if (x.v > 1.2 && x.v > 4 * h) (x.dt > LUECKE ? unklar : da).push({ t: x.t, v: x.v, h })
  })
  m.forEach((x, i) => {
    for (const k of [2, 3, 4]) {
      const weg = m[i - k + 1]
      if (weg && x['r' + k] !== undefined && weg.v > 1.2 && x['r' + k] < 0.25 * weg.v && x.t - weg.t < 90) { if (!da.some(s => s.kurz && s.t === weg.t)) da.push({ t: weg.t, v: weg.v, h: x['r' + k], kurz: true }); break }
    }
  })
  return { da, unklar }
}

function blattSchreiben(name, stuecke) {
  const sp = 6, ze = Math.ceil(stuecke.length / sp), W = sp * SEITE, H = ze * SEITE, b = Buffer.alloc(W * H * 3, 128)
  stuecke.forEach((s, i) => { for (let y = 0; y < SEITE; y++) s.f.copy(b, ((Math.floor(i / sp) * SEITE + y) * W + (i % sp) * SEITE) * 3, y * SEITE * 3, (y + 1) * SEITE * 3) })
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-frames:v', '1', '-q:v', '2', join(ziel, name)], { input: b })
}

const zahl = v => v.toFixed(1).replace('.', ',')
const alle = [], md = ['## Clips der Figuren', '']
for (const datei of readdirSync(quelle).filter(d => /^c1-.*\.mp4$/.test(d)).sort()) {
  const kurz = datei.replace(/\.mp4$/, ''), liste = LISTEN[datei.split('-')[1]] ?? []
  const { laeufe, bilder } = await film(datei)
  md.push(`**${kurz}** (${bilder} Bilder)`, '', '| Clip | Durchgang | Ergebnis | Anfang: Abweichung je Bild (ms seit dem ersten Clip-Bild) | Ende | Standbild vorher/nachher | Lücken |', '|---|---|---|---|---|---|---|')
  const mal = {}
  for (const l of laeufe) {
    const clip = liste[l.nr] ?? `Clip ${l.nr}`
    mal[clip] = (mal[clip] ?? 0) + 1
    const a = l.m.find(x => x.ph === 3), z = l.m.find(x => x.ph === 4)
    const { da, unklar } = spruenge(l.m)
    const wo = t => (a ? `${Math.round(t - a.t)} ms` : '?') + (z && Math.abs(t - z.t) < 500 ? ' (Ende)' : a && Math.abs(t - a.t) < 500 ? ' (Anfang)' : '')
    const offen = unklar.length ? ` nicht beurteilbar (Lücke der Aufnahme) ${unklar.map(s => wo(s.t)).join('; ')}` : ''
    const text = (!a ? 'Clip lief nicht' : !z ? 'Film endet im Clip' : da.length ? 'SPRINGT ' + da.map(s => `${wo(s.t)}: ${zahl(s.v)} statt ${zahl(s.h)}${s.kurz ? ', kurz' : ''}`).join('; ')
      : unklar.length ? '' : 'in Ordnung') + offen
    const reihe = b => (b ?? []).map(s => `${Math.round(s.x.t - (a?.t ?? 0))}:${zahl(s.x.v)}${s.x.dt > LUECKE ? '↯' : ''}`).join(' ')
    const ruhe = l.ruhe.vor && l.ruhe.nach ? abstand(l.ruhe.vor, l.ruhe.nach) : null
    const luecken = l.m.filter(x => x.dt > LUECKE)
    for (const [art, b] of Object.entries(l.blatt)) blattSchreiben(`${kurz}-${clip.replace(' ', '-')}-${mal[clip]}-${art}.jpg`, b)
    md.push(`| ${clip} | ${mal[clip]} | ${text} | ${reihe(l.blatt.anfang)} | ${reihe(l.blatt.ende)} | ${ruhe === null ? '' : zahl(ruhe)} | ${luecken.length}${luecken.length ? `, längste ${Math.max(...luecken.map(x => x.dt))} ms` : ''} |`)
    alle.push({ film: kurz, clip, durchgang: mal[clip], ergebnis: text, spruenge: da, unklar, ruhe, luecken: luecken.length, bilder: l.m.map(x => [Math.round(x.t), Math.round(x.z), x.ph, Math.round(x.v * 100) / 100]) })
  }
  md.push('')
}
md.push('↯ = Lücke von über 50 ms zwischen zwei Bildern, dort wird nicht geurteilt. Durchgang 2 misst zugleich in der Seite.', '')
writeFileSync(join(ziel, 'figuren.md'), md.join('\n'))
writeFileSync(join(ziel, 'figuren.json'), JSON.stringify(alle))
console.log(md.join('\n'))
