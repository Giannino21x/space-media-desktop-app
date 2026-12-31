// The part of ein-lauf.cjs for the throw: does it end at the caret in programs that are not ours? They cannot be asked for
// the truth, so it is seen: the caret is what blinks in the picture of their window (blinken.cjs). Per program three small
// pictures around the place, from the throw as it flies. Only windows with files of this run are ever in a picture.
const { nurGeprueft } = require('./nebenan.cjs');
nurGeprueft();
const fs = require('node:fs');
const path = require('node:path');
const { ipcMain, nativeImage, screen } = require('electron');
const { blinkOrt } = require('./blinken.cjs');
const { createHelfer, helferPfad } = require('../helfer');
const { eigenePids } = require('../steuern');
const { createPet } = require('../../insel/pet');

const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const bis = async (f, ms) => { for (const ende = Date.now() + ms; Date.now() < ende; await warten(20)) if (await f()) return true; return false; };
const ZEILE = 'Die Offerte Muster ist bis Freitag gueltig. ';

/** Notepad and Word as they are, for the browsers a page with a text field; Excel has no caret until one types */
function schreibbar(programme, ordner, zeichen) {
  const absatz = ZEILE.repeat(4).trim();
  const text = path.join(ordner, `${zeichen}-wurf.txt`);
  const web = path.join(ordner, `${zeichen}-wurf.html`);
  fs.writeFileSync(text, `${ZEILE.trim()}\r\n`.repeat(60));
  fs.writeFileSync(web, `<!doctype html><meta charset="utf-8"><title>${zeichen}</title><style>body{margin:0}textarea{display:block;width:100vw;height:100vh;box-sizing:border-box;border:0;padding:16px;font:18px sans-serif}</style><textarea>${`${absatz}\n`.repeat(20)}</textarea>`);
  return [
    { name: 'Editor', prozess: 'notepad', exe: path.join(process.env.SystemRoot, 'System32', 'notepad.exe'), args: [text], alleine: true },
    ...programme.filter((p) => p.name !== 'Excel').map((p) => ({ ...p, args: p.args.map((a) => (/^file:/.test(a) ? `file:///${web.replace(/\\/g, '/')}` : a)) })),
  ];
}

/** The pet alone, without the island → { werfen, ende, wurf: () => what the overlay was told and its window } */
async function kleinesPet() {
  let letzter = null;
  const kanaele = [];
  const pet = createPet({
    fensterOptionen: (o) => ({ ...o, show: false, frame: false, transparent: true, hasShadow: false, focusable: false, skipTaskbar: true, type: 'toolbar', webPreferences: { preload: path.join(__dirname, '../../insel/preload.js'), sandbox: true } }),
    fensterSichern(f) { f.setAlwaysOnTop(true, 'screen-saver'); }, anzeige: () => screen.getPrimaryDisplay(),
    einstellungen: () => ({ pet: true, petVersteckt: 0, petZaehler: {} }), aendern() {},
    senden(f, name, d) { if (name === 'wurf:start') letzter = { d, f }; if (f && !f.isDestroyed()) f.webContents.send(name, d); },
    kanal(name, _wer, f) { kanaele.push(name); ipcMain.handle(name, f); },
    taste() {}, oeffnen() {}, blatt() {}, letztes: () => null, aussehen: () => 'dunkel', nochmals() {}, log() {},
  });
  pet.abgleichen();
  await bis(() => pet.sichtbar(), 3000);
  await warten(700); // its page measures the head
  return { werfen: (t, z) => pet.werfen(t, z), nachzielen: (z) => pet.nachzielen(z), fenster: () => pet.wurfFenster, wurf: () => letzter, ende() { pet.shutdown(); for (const k of kanaele) ipcMain.removeHandler(k); } };
}

/** Where the bubble ends, screen pixels */
function endpunkt({ d, f }) {
  const b = f.getBounds();
  return screen.dipToScreenPoint({ x: Math.round(b.x + d.nach.x), y: Math.round(b.y + d.nach.y) });
}

/** The program's picture with the bubble over it, `kante` DIP around the place, as PNG */
function zusammen(unten, oben, ort, faktor, kante = 220) {
  const n = Math.round(kante * faktor);
  const [u, o] = [unten.bild.toBitmap({ scaleFactor: 1 }), oben.bild && oben.bild.toBitmap({ scaleFactor: 1 })];
  const us = unten.bild.getSize(1); const os = oben.bild && oben.bild.getSize(1);
  const aus = Buffer.alloc(n * n * 4, 255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = ort.x - n / 2 + x; const sy = ort.y - n / 2 + y;
    const z = (y * n + x) * 4;
    const ux = Math.round((sx - unten.x) * unten.faktor); const uy = Math.round((sy - unten.y) * unten.faktor);
    if (ux >= 0 && uy >= 0 && ux < us.width && uy < us.height) u.copy(aus, z, (uy * us.width + ux) * 4, (uy * us.width + ux) * 4 + 3);
    if (!o) continue;
    const ox = Math.round((sx - oben.x) * (os.width / oben.breite)); const oy = Math.round((sy - oben.y) * (os.width / oben.breite));
    if (ox < 0 || oy < 0 || ox >= os.width || oy >= os.height) continue;
    const q = (oy * os.width + ox) * 4; const a = o[q + 3] / 255;
    for (let k = 0; k < 3; k++) aus[z + k] = Math.min(255, Math.round(o[q + k] + aus[z + k] * (1 - a))); // the page's pixels already carry their opacity
  }
  return nativeImage.createFromBitmap(aus, { width: n, height: n, scaleFactor: 1 }).toPNG();
}

async function messen({ offen, b, ho, bild: schirm, nummer, trocken, ordner, ergebnis, beleg, klickAuf, vorne, merken }) {
  if (!offen.length) return;
  ergebnis.wurf = ergebnis.wurf || {};
  const prozent = Math.round(schirm.scaleFactor * 100);
  const helfer = createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: offen.map((p) => p.h), nurMuster: true, ...(trocken && { hinten: true }) });
  const pet = await kleinesPet();
  merken.wurf = () => { helfer.beenden(); pet.ende(); };
  const faktor = schirm.scaleFactor;
  const liste = await helfer.ruf('fenster');
  for (const programm of offen) {
    const p = { ...programm, name: `${programm.name}, Bildschirm ${nummer} (${prozent} %)`, datei: `${programm.name}-${nummer}` };
    const id = (liste.find((f) => f.id.startsWith(`${p.h}:`)) || {}).id;
    const angaben = trocken ? { fenster: id } : {};
    await klickAuf({ x: p.x + b * 0.4, y: p.y + ho * 0.7 });
    await warten(350);
    if (!trocken && (await vorne()) !== p.h) { beleg(`${p.name}: das Fenster ist vorne`, false); continue; }
    const zeiten = [];
    let o = null;
    for (let n = 0; n < 10; n++) { const ab = performance.now(); o = await helfer.ruf('schreibmarke', angaben); zeiten.push(Math.round(performance.now() - ab)); }
    const bild = () => helfer.ruf('bild', { fenster: id });
    const wahr = trocken ? null : await blinkOrt(bild).catch(() => null);
    const m = ergebnis.wurf[p.name] = { art: o && o.art, quelle: o && o.quelle, skala: prozent, msErster: zeiten[0], msZehnter: zeiten[9] };
    if (!o) { beleg(`${p.name}: ein Ort`, false); continue; }

    const unten = await bild();
    unten.bild = nativeImage.createFromBuffer(Buffer.from(unten.daten, 'base64'), { scaleFactor: 1 });
    const flug = pet.werfen('Die Offerte liegt bei', o);
    for (const n of [1, 2, 3]) {
      await warten([0, 180, 140, 110][n]);
      const w = pet.wurf();
      const f = w && w.f.getBounds();
      const teil = f && screen.screenToDipRect(null, { x: Math.round(o.x - 110 * faktor), y: Math.round(o.y - 110 * faktor), width: Math.round(220 * faktor), height: Math.round(220 * faktor) });
      const x = f && Math.max(0, teil.x - f.x); const y = f && Math.max(0, teil.y - f.y);
      const oben = f && await w.f.webContents.capturePage({ x, y, width: Math.min(220, f.width - x), height: Math.min(220, f.height - y) }).catch(() => null);
      const ecke = f && screen.dipToScreenPoint({ x: f.x + x, y: f.y + y });
      fs.writeFileSync(path.join(ordner, 'bilder', `wurf-${p.datei}-${n}.png`), zusammen(unten, oben && !oben.isEmpty() ? { bild: oben, x: ecke.x, y: ecke.y, breite: Math.min(220, f.width - x) * faktor } : {}, o, faktor));
    }
    await flug;
    const ende = pet.wurf() && endpunkt(pet.wurf());
    beleg(`${p.name}: der Wurf flog`, !!ende);
    if (!ende) continue;
    if (trocken) { console.log(`         ${p.name}: ${o.art} ${o.quelle}, ${zeiten[0]}/${zeiten[9]} ms; ohne Tastatur keine Marke, der Abstand wird nur im echten Lauf gemessen`); continue; }
    if (!wahr) { ergebnis.nichtGemessen[`${p.name}: Abstand`] = 'im Bild war kein Blinken zu sehen'; console.log(`         ${p.name}: ${o.art} ${o.quelle}, Abstand nicht gemessen, im Bild war kein Blinken zu sehen`); continue; }
    Object.assign(m, { dx: Math.round(ende.x - wahr.x), dy: Math.round(ende.y - (wahr.y + wahr.hoehe / 2)), zeile: Math.round(wahr.hoehe) });
    beleg(`${p.name}: der Wurf endet ${m.dx} / ${m.dy} px neben der Marke, Zeile ${m.zeile} px, ${o.art} ${o.quelle}, ${zeiten[0]}/${zeiten[9]} ms`, Math.hypot(m.dx, m.dy) <= m.zeile);
  }
  merken.wurf();
  merken.wurf = null;
}

// Where a message is written, as parts of the window: in Outlook in the middle, in Teams at the bottom, looked for from below
const STELLEN = {
  olk: [0.6, 0.7, 0.5, 0.8].flatMap((y) => [0.6, 0.72, 0.5].map((x) => [x, y])),
  'ms-teams': [0.97, 0.955, 0.94, 0.925, 0.91, 0.895, 0.88, 0.86, 0.84].map((y) => [0.6, y]),
};
/** One click where the pointer is one for text, else none → the window it went to, or null */
async function insTextfeld({ hand, griffe, prozess }) {
  await hand.ruf('gast', ...griffe);
  for (const h of griffe) {
    const rand = await hand.ruf('gastrand', h).catch((err) => { if (/klein/.test(err.message)) return null; throw err; });
    if (!rand) continue;
    const [l, o, b, ho] = rand.split(' ').map(Number);
    for (const [x, y] of STELLEN[prozess]) {
      await hand.ruf('maus', Math.round(l + b * x), Math.round(o + ho * y), 160);
      await warten(120);
      if ((await hand.ruf('textklick', h)) === '1') return h;
    }
  }
  return null;
}

/** Programs with the person's own things: the hand clicks into the message that stands open there, we only learn what kind of
 *  place they tell. No key, no picture, no title; whether it really was the message nobody looks up */
async function fragen({ gaeste, ergebnis, beleg, hand }) {
  for (const g of gaeste) {
    const nicht = (grund) => { ergebnis.nichtGemessen[g.name] = grund; console.log(`         ${g.name}: nicht gemessen, ${grund}`); };
    const helfer = createHelfer({ pfad: helferPfad(), eigene: eigenePids, nurFenster: g.griffe, nurMuster: true });
    try {
      await helfer.ruf('schreibmarke').catch(() => null); // started before the click, so its first answer is not the slow one
      if (!(await insTextfeld({ hand, ...g }))) { nicht('kein Textfeld gefunden, es wurde nicht geklickt'); continue; }
      let o = null;
      await bis(async () => { o = (await helfer.ruf('schreibmarke').catch(() => null)) || o; return !!o && o.art === 'marke'; }, 4000);
      if (!o) { nicht('es kam nach dem Klick nicht nach vorne'); continue; }
      (ergebnis.wurf = ergebnis.wurf || {})[g.name] = { art: o.art, quelle: o.quelle };
      if (o.art === 'marke') beleg(`${g.name}: meldet die Marke (${o.quelle})`, true);
      else nicht(`es meldet keine Marke, der Wurf geht ${o.art === 'feld' ? 'an den Rand des Felds' : 'in die Mitte des Fensters'}; vielleicht stand dort nur Text und kein Schreibfeld`);
    } finally { helfer.beenden(); }
  }
}

module.exports = { schreibbar, messen, fragen, insTextfeld, kleinesPet, endpunkt };
