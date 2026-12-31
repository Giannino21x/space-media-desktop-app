// The recording of the sound card: where the probe's tone (229 Hz) sounds, without gaps, and where it is quiet.
const fs = require('node:fs');

const RATE = 24000; const TON = 0.06 * RATE / (2 * Math.PI); const FENSTER = 240; // 10 ms

/** → [{ ab, bis }] in seconds; a pause under 60 ms belongs to the piece and is counted in `luecke` */
function stuecke(proben) {
  const k = 2 * Math.cos(2 * Math.PI * TON / RATE); const aus = []; let jetzt = null;
  for (let i = 0; i + FENSTER * 2 <= proben.length; i += FENSTER) {
    let a = 0; let b = 0; let summe = 0;
    for (let j = i; j < i + FENSTER * 2; j++) { const s = proben[j] + k * a - b; b = a; a = s; summe += proben[j] ** 2; }
    const anteil = summe ? (a * a + b * b - k * a * b) / (summe * FENSTER) : 0; // 1 = nothing but this tone
    const an = summe / (FENSTER * 2) > 300 ** 2 && anteil > 0.6;
    const t = i / RATE;
    if (an) { if (jetzt && t - jetzt.bis < 0.06) { jetzt.luecke = Math.max(jetzt.luecke, t - jetzt.bis - FENSTER / RATE); jetzt.bis = t; } else aus.push(jetzt = { ab: t, bis: t, luecke: 0 }); }
  }
  return aus.filter((s) => s.bis - s.ab > 0.05);
}

if (require.main === module) {
  const b = fs.readFileSync(process.argv[2]);
  const d = b.indexOf('data') + 8;
  const proben = new Int16Array(b.buffer.slice(b.byteOffset + d, b.byteOffset + d + ((b.length - d) & ~1)));
  const s = stuecke(proben);
  for (const x of s) console.log(`  ${x.ab.toFixed(2)} bis ${x.bis.toFixed(2)} s, Lücke ${Math.round(x.luecke * 1000)} ms`);
  // Counted by loudness, not by the tone: one stopped after 20 ms is too short to have a frequency
  let stellen = 0; let still = 1e9;
  // The tone has 8000: louder means two pieces sound over each other (31.12.2026: 45 ms at the end of the first sentence)
  let doppelt = 0;
  for (let i = 0; i + FENSTER / 2 <= proben.length; i += FENSTER / 2) {
    let hoch = 0; for (let j = i; j < i + FENSTER / 2; j++) hoch = Math.max(hoch, Math.abs(proben[j]));
    if (hoch > 300) { if (still > 0.06 * RATE) stellen++; still = 0; } else still += FENSTER / 2;
    if (hoch > 8800) doppelt += 5;
  }
  // At full loudness but broken for 15 ms and more: the last block of a piece plays on, also after the end of an answer (165 ms there)
  let bruch = 0; let folge = 0; const k = 2 * Math.cos(0.06);
  for (let i = FENSTER / 2; i + FENSTER / 2 < proben.length; i += FENSTER / 2) {
    let n = 0; for (let j = i; j < i + FENSTER / 2; j++) if (Math.abs(proben[j + 1] + proben[j - 1] - k * proben[j]) > 700) n++;
    folge = n ? folge + 1 : 0; if (folge === 3) bruch += 15; else if (folge > 3) bruch += 5;
  }
  // A gap is silence, not a seam: where a sentence starts anew the tone jumps but stays loud (31.12.2026: read as 20 ms)
  const spitze = (i) => { let m = 0; for (let j = i; j < i + 60; j++) m = Math.max(m, Math.abs(proben[j] ?? 0)); return m; };
  for (const x of s) { x.stumm = 0; let n = 0; for (let i = Math.round(x.ab * RATE) + FENSTER; i < Math.round(x.bis * RATE); i += 60) { n = spitze(i) < 3000 ? n + 2.5 : 0; x.stumm = Math.max(x.stumm, n); } }
  const stumm = Math.max(0, ...s.map((x) => x.stumm));
  const erst = s[0];
  const lang = s.filter((x) => x.bis - x.ab > 2.8);
  const ok = !!erst && erst.bis - erst.ab > 2.8 && stumm < 20 && lang.length >= 16 && stellen >= 8 && !doppelt && !bruch;
  console.log(`${ok ? 'ok  ' : 'FEHLT'} an der Tonkarte: ${stellen} Stellen mit Ton, davon ${lang.length} ganze Lesungen, ${doppelt} ms doppelt übereinander, ${bruch} ms zerbrochen, längste Stille darin ${stumm} ms, die erste Antwort klingt ${erst ? (erst.bis - erst.ab).toFixed(2) : 0} s am Stück`);
  process.exit(ok ? 0 : 1);
}
module.exports = { stuecke };
