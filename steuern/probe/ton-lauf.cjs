// The sound of the reading voice itself (insel/ui/ton.js), sample by sample, not its schedule. One unbroken tone goes in, cut
// into pieces as the network cuts it; the same tone must come out. 31.12.2026: Chromium played the last block of some pieces
// on for about 45 ms after their end, over the next sentence, while every start and length was right.
// Nobody hears it: the samples are taken before any speaker, and nebenan.cjs starts Electron mute.
//   node steuern/probe/nebenan.cjs steuern/probe/ton-lauf.cjs
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const path = require('node:path');

app.disableHardwareAcceleration();
let fehler = 0;
const pruefen = (satz, ok) => { console.log(`${ok ? 'ok  ' : 'FEHLT'} ${satz}`); if (!ok) fehler++; };

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await w.loadFile(path.join(__dirname, '../../insel/ui/insel.html')).catch(() => {});
  const { feste, zufall, echt } = await w.webContents.executeJavaScript(`(${seite})()`, true);
  const ms = (r) => `${r.falsch} falsche Werte${r.falsch ? `, von ${r.von} bis ${r.bis} s` : ''}`;
  pruefen(`Tipp auf «Vorlesen» (Sätze von 25, 42 und 95 Zeichen): ${ms(feste.tipp)}`, !feste.tipp.falsch);
  pruefen(`von selbst (25, 89 und 48 Zeichen): ${ms(feste.selbst)}`, !feste.selbst.falsch);
  pruefen(`dieselben Sätze in Echtzeit: am lautesten ${echt.hoch} von 8000, ${echt.sekunden} s Ton`, echt.hoch > 7900 && echt.hoch < 8100 && echt.sekunden > 3.1);
  pruefen(`${zufall.laeufe} Lesungen mit zufälligen Stücken (${zufall.stuecke} Stücke, ${zufall.sekunden} s): ${zufall.rot} mit falschem Ton`, zufall.stuecke > 2000 && !zufall.rot);
  console.log(fehler ? `${fehler} Fehler` : 'Ton in Ordnung.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });

/** Runs in the page */
async function seite() {
  const RATE = 24000; const HUB = 8000; const W = 0.06;
  const SCHRITT = HUB / 32768 * W * 1.02; // one step of the tone: at 44.1 kHz a seam lies between two samples
  /** The tone as 16 bit samples, cut after `laengen` bytes each */
  const bytes = (proben) => { const b = new Uint8Array(proben * 2); const v = new DataView(b.buffer); for (let i = 0; i < proben; i++) v.setInt16(i * 2, Math.round(HUB * Math.sin(i * W)), true); return b; };
  const saetze = (zeichen) => zeichen.flatMap((z) => { const n = Math.round(RATE * z * 0.02) * 2; const aus = []; for (let i = 0; i < n; i += 9601) aus.push(Math.min(9601, n - i)); return aus; });
  /** Plays the pieces through the real player into memory → where the sum is not the tone */
  async function rechnen(laengen, rate) {
    const alle = laengen.reduce((a, b) => a + b, 0) >> 1; const b = bytes(alle);
    let c;
    class Kontext extends OfflineAudioContext { constructor() { super(1, Math.ceil(rate * (alle / RATE + 0.3)), rate); c = this; this.resume = async () => {}; } }
    const stimme = window.SpaceTon.erstellen({ gehoert() {}, Kontext });
    let o = 0;
    for (const n of laengen) { stimme.stueck({ nr: 1, satz: 1, rate: RATE, daten: b.slice(o, o + n) }); o += n; }
    stimme.stueck({ nr: 1, satz: 1, ende: true });
    const x = (await c.startRendering()).getChannelData(0);
    let falsch = 0; let von = null; let bis = null;
    const letzter = Math.floor(alle / RATE * rate);
    for (let i = 0; i < x.length; i++) {
      if (Math.abs(i - letzter) <= rate / RATE + 1) continue; // the very last sample may still be on its way down
      const soll = i < letzter ? HUB / 32768 * Math.sin(i / rate * RATE * W) : 0;
      if (Math.abs(x[i] - soll) > SCHRITT) { falsch++; if (von === null) von = (i / rate).toFixed(3); bis = (i / rate).toFixed(3); }
    }
    return { falsch, von, bis };
  }
  const feste = { tipp: await rechnen(saetze([25, 42, 95]), 48000), selbst: await rechnen(saetze([25, 89, 48]), 48000) };

  // Always the same accidents
  let saat = 7; const z = () => (saat = (saat * 48271) % 2147483647) / 2147483647;
  const zufall = { laeufe: 200, stuecke: 0, sekunden: 0, rot: 0 };
  for (let i = 0; i < zufall.laeufe; i++) {
    const laengen = Array.from({ length: 12 }, () => 2 + Math.floor(z() * (z() < 0.3 ? 600 : 12000)));
    zufall.stuecke += laengen.length; zufall.sekunden += laengen.reduce((a, b) => a + b, 0) / 2 / RATE;
    if ((await rechnen(laengen, [48000, 44100, 96000][i % 3])).falsch) zufall.rot++;
  }
  zufall.sekunden = Math.round(zufall.sekunden);

  // The same in real time, as the island plays it: the pieces come while it sounds
  const echt = await new Promise((fertig) => {
    let c; const laengen = saetze([25, 42, 95]); const alle = laengen.reduce((a, b) => a + b, 0) >> 1; const b = bytes(alle);
    class Kontext extends AudioContext { constructor() { super({ sampleRate: 48000 }); c = this; } }
    let hoch = 0; let laut = 0;
    const verbinden = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (ziel, ...rest) {
      if (ziel !== c.destination || this.ohr) return verbinden.call(this, ziel, ...rest);
      const ohr = c.createScriptProcessor(4096, 1, 1); ohr.ohr = true; window.ohr = ohr;
      ohr.onaudioprocess = (e) => { const x = e.inputBuffer.getChannelData(0); for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]) * 32768; if (a > hoch) hoch = a; } for (let i = 0; i < x.length; i += 128) { let m = 0; for (let k = i; k < i + 128; k++) m = Math.max(m, Math.abs(x[k])); if (m > 0.05) laut += 128; } };
      ohr.connect(c.destination);
      return verbinden.call(this, ohr, ...rest);
    };
    const stimme = window.SpaceTon.erstellen({ Kontext, gehoert: () => setTimeout(() => { AudioNode.prototype.connect = verbinden; fertig({ hoch: Math.round(hoch), sekunden: +(laut / 48000).toFixed(2) }); }, 400) });
    let o = 0; let i = 0;
    const uhr = setInterval(() => {
      if (i === laengen.length) { clearInterval(uhr); stimme.stueck({ nr: 1, satz: 1, ende: true }); return; }
      stimme.stueck({ nr: 1, satz: 1, rate: RATE, daten: b.slice(o, o + laengen[i]) }); o += laengen[i++];
    }, 60);
  });
  return { feste, zufall, echt };
}
