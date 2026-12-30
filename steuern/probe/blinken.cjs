// Where does the caret of a window really stand? Seen in pictures of that window: it is what comes and goes. For
// programs that cannot be asked (marke-lauf.cjs checks this against windows that can).
const { nurGeprueft } = require('./nebenan.cjs');
nurGeprueft();
const { nativeImage } = require('electron');
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The narrow upright line that changes between pictures of the same size, or null. Pure.
 * @param {{ breite: number, hoehe: number, daten: Buffer }[]} bilder four bytes per pixel
 */
function strich(bilder) {
  const [b, h] = [bilder[0].breite, bilder[0].hoehe];
  const wechselt = new Uint8Array(b * h);
  for (let i = 0; i < b * h; i++) {
    let klein = 255; let gross = 0;
    for (const { daten } of bilder) { const v = daten[i * 4 + 1]; if (v < klein) klein = v; if (v > gross) gross = v; }
    if (gross - klein > 60) wechselt[i] = 1;
  }
  // Runs from top to bottom in every column; next to each other they are one line
  const laeufe = [];
  for (let x = 0; x < b; x++) for (let y = 0; y < h; y++) {
    if (!wechselt[y * b + x]) continue;
    const y0 = y; while (y < h && wechselt[y * b + x]) y++;
    if (y - y0 < 10) continue;
    const l = laeufe.at(-1);
    const n = laeufe.find((o) => o.x1 === x - 1 && Math.abs(o.y0 - y0) <= 3 && Math.abs(o.y1 - y) <= 3);
    if (n) { n.x1 = x; n.y0 = Math.min(n.y0, y0); n.y1 = Math.max(n.y1, y); } else if (!l || l.x0 !== x || l.y0 !== y0) laeufe.push({ x0: x, x1: x, y0, y1: y });
  }
  const s = laeufe.filter((o) => o.x1 - o.x0 < 8).sort((p, q) => (q.y1 - q.y0) - (p.y1 - p.y0))[0];
  return s ? { x: s.x0, y: s.y0, hoehe: s.y1 - s.y0 } : null;
}

/** @param {() => Promise<{ daten: string, x: number, y: number, faktor: number }>} bild the helper's picture of the window → screen pixels, and the first picture */
async function blinkOrt(bild, ms = 1300) {
  const alle = [];
  let erstes = null;
  for (const ende = Date.now() + ms; Date.now() < ende; await warten(60)) {
    const o = await bild();
    if (erstes && (o.x !== erstes.x || o.y !== erstes.y || o.breite !== erstes.breite)) return null;
    erstes = erstes || o;
    const n = nativeImage.createFromBuffer(Buffer.from(o.daten, 'base64'), { scaleFactor: 1 });
    alle.push({ breite: o.breite, hoehe: o.hoehe, daten: n.toBitmap({ scaleFactor: 1 }) });
  }
  const s = strich(alle);
  return s ? { x: erstes.x + s.x / erstes.faktor, y: erstes.y + s.y / erstes.faktor, hoehe: s.hoehe / erstes.faktor, bild: erstes } : null;
}

module.exports = { blinkOrt, strich };
