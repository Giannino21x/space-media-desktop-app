// Selbsttest der Messung am Film (Wege x7, x8) mit gebauten Filmen: node --test .github/scripts/tastatur-messen.test.mjs   (braucht ffmpeg)
// Ein Chat aus erfundenen Zeilen, ein Feld und eine Tastatur über einem stehenden Verlauf, als H.264 wie vom Simulator.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { messen, urteil } from './tastatur-messen.mjs'

const B = 402, H = 874, KOPF = 110, FELD = [742, 834], TAST = 546, WEG = -290
const ordner = mkdtempSync(join(tmpdir(), 'tastatur-'))
after(() => rmSync(ordner, { recursive: true, force: true }))

let saat = 7
const zufall = () => { let z = (saat = (saat + 0x6d2b79f5) | 0); z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296 }
/** Eine Fläche mit «Schrift»: Zeilen aus Wörtern aus Strichen, jede anders; null = durchsichtig */
function schrift(hoehe, zeile, rand = 30) {
  const f = new Int16Array(B * hoehe).fill(-1)
  for (let y = 6; y + 14 < hoehe; y += zeile) for (let x = rand; x < B - 60 - zufall() * 90;) {
    for (let w = 2 + Math.floor(zufall() * 7); w > 0; w--, x += 8) for (let j = 0; j < 12; j++) for (let i = 0; i < 6; i++) if (x + i < B && ((i < 2 && zufall() < 0.9) || j === Math.floor(zufall() * 12))) f[(y + j) * B + x + i] = 235
    x += 7
  }
  return f
}
const nachrichten = schrift(1400, 25), feldBild = schrift(92, 44, 40), tasten = schrift(H - TAST, 54, 12)
const grund = new Uint8Array(B * H).map((_, i) => 40 + 50 * Math.sin(i % B / 130) ** 2 + 40 * (Math.floor(i / B) / H))
function legen(bild, flaeche, hoehe, oben, [von, bis], deckt) {
  for (let y = Math.max(von, oben); y < Math.min(bis, oben + hoehe); y++) for (let x = 0; x < B; x++) { const w = flaeche[(y - oben) * B + x]; if (w >= 0) bild[y * B + x] = w; else if (deckt) bild[y * B + x] = deckt }
}
/** Ein Bild: das Feld um `f`, der Verlauf um `n` verschoben, die Oberkante der Tastatur bei `k` */
function bild(f, n, k) {
  const b = Buffer.from(grund)
  legen(b, nachrichten, 1400, 742 - 1400 + Math.round(n), [KOPF, FELD[0] + Math.round(f) - 2])
  legen(b, feldBild, 92, FELD[0] + Math.round(f), [0, H], 70)
  legen(b, tasten, H - TAST, Math.round(k), [0, H], 25)
  return b
}
const kurve = p => 1 - (1 - p) ** 3
/** Tastatur `mal`-mal auf und zu, 60 Bilder je Sekunde. `stoeren({ auf, nr, mal })` = px, um die der Verlauf in diesem Bild neben dem Weg steht; `anteil` = sein Weg gegen den des Felds */
async function film(name, { mal = 1, anteil = 1, stoeren = () => 0, feld = f => f } = {}) {
  const pfad = join(ordner, `${name}.mp4`), p = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${B}x${H}`, '-r', '60', '-i', '-', '-vf', 'scale=804:1748', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', '-threads', '2', pfad], { stdio: ['pipe', 'ignore', 'inherit'] })
  const fertig = new Promise((gut, nein) => p.on('close', c => (c ? nein(new Error(`ffmpeg ${c}`)) : gut())))
  const schreibe = b => new Promise(gut => (p.stdin.write(b) ? gut() : p.stdin.once('drain', gut)))
  const ruhe = async (f, k, n) => { const b = bild(f, f * anteil, k); for (let i = 0; i < n; i++) await schreibe(b) }
  await ruhe(0, H, 30)
  for (let m = 1; m <= mal; m++) for (const auf of [true, false]) {
    for (let nr = 1; nr <= 16; nr++) {
      const q = kurve(nr / 17), s = auf ? q : 1 - q, f = feld(WEG * s, { auf, nr, mal: m })
      await schreibe(bild(f, WEG * s * anteil + stoeren({ auf, nr, mal: m }), H - (H - TAST) * (auf ? kurve(Math.min(1, (nr + 1) / 17)) : s)))
    }
    await ruhe(auf ? WEG : 0, auf ? TAST : H, 70)
  }
  p.stdin.end()
  await fertig
  return messen(pfad, { hoehe: H, kopf: KOPF, feldZu: FELD, feldAuf: FELD.map(y => y + WEG), tast: TAST })
}

test('alles geht gemeinsam, dreimal auf und zu: grün, und die Gegenprobe schlägt in jedem Weg an', async () => {
  const m = await film('gemeinsam', { mal: 3 })
  assert.equal(urteil(m), 'gruen', JSON.stringify(m))
  assert.deepEqual([m.auf, m.zu, m.bilder, m.gegenprobe], [3, 3, 0, true])
  assert.ok(Math.abs(m.abstand) <= 1.2, `Rauschen ${m.abstand} px`)
})
test('der Verlauf geht weniger weit als das Feld: auch das ist ein gemeinsamer Weg', async () => {
  const m = await film('kurz', { anteil: 0.5 })
  assert.equal(urteil(m), 'gruen', JSON.stringify(m))
})
// Der Fall aus der Web-App: beim Schliessen steht die Nachricht im ersten Bild 2 bis 18 px daneben
for (const px of [3, 6, 18]) test(`beim Schliessen steht die Nachricht ein einziges Bild lang ${px} px daneben: rot, mit Zahl`, async () => {
  const m = await film(`daneben-${px}`, { stoeren: ({ auf, nr }) => (!auf && nr === 1 ? px : 0) })
  assert.equal(urteil(m), 'rot', JSON.stringify(m))
  assert.equal(m.bilder, 1)
  assert.ok(Math.abs(Math.abs(m.abstand) - px) <= 1, `${m.abstand} statt ${px} px`)
  assert.match(m.abstandBei, /^zu/)
})
test('die Nachricht springt im ersten Bild an ihr Ziel: rot', async () => {
  const m = await film('sprung', { stoeren: ({ auf, nr }) => (auf ? WEG * (1 - kurve(nr / 17)) : 0) })
  assert.equal(urteil(m), 'rot', JSON.stringify(m))
  assert.ok(Math.abs(m.abstand) > 150, `${m.abstand} px`)
})
test('das Feld läuft ein Bild lang zurück: rot', async () => {
  const m = await film('feld', { feld: (f, { auf, nr }) => (auf && nr === 12 ? f + 30 : f) })
  assert.equal(urteil(m), 'rot', JSON.stringify(m))
  assert.ok(m.feldZurueck > 10, `${m.feldZurueck} px`)
})
test('das Feld verschwindet ein Bild lang hinter der Tastatur: nicht grün', async () => {
  const m = await film('weg', { feld: (f, { auf, nr }) => (auf && nr === 12 ? f + 200 : f) })
  assert.notEqual(urteil(m), 'gruen', JSON.stringify(m))
})
