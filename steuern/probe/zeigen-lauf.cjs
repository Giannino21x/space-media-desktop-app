// Read-only run of pointing: the real helper on windows of our own at the back, a classic one (Testfenster.cs zeigen) and
// a web page in an Electron window (as in Chrome and Edge). Only «fenster», «unter» and «gezeigtes» are used: no mouse,
// no keyboard, no focus. The person's pointer is not read, the places come from here.
// With a second helper (built from an older state) «bild» of both is compared: steering has to see the same as before.
// It runs on a desktop nobody sees (Nebenan.cs): on the person's own one a test window came to the front (24.12.2026, cause open).
// nebenan.exe 40 out.txt node_modules/electron/dist/electron.exe steuern/probe/zeigen-lauf.cjs [new folder for the pictures] [older helper.exe]
// The paragraph of an editor is not found there; on the visible desktop (--sichtbar, only with the person's yes) it is.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, nativeImage, screen } = require('electron');
const { createHelfer, helferPfad } = require('../helfer');
const { createZeiger } = require('../zeiger');

const sichtbar = process.argv.includes('--sichtbar');
if (!process.env.SPACE_NEBENAN && !sichtbar) { console.error('Nur mit nebenan.exe.'); app.exit(2); process.exit(2); }
const ordner = process.argv[2] ? path.resolve(process.argv[2]) : null;
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-zeigen-')));
app.on('window-all-closed', () => {});
// Chromium treats a fully covered window as hidden and gives it no tree. Ours lies at the back on purpose; a person points at a visible one
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const SEITE = `<!doctype html><meta charset=utf-8><title>Seite</title><body style="font:16px Segoe UI;margin:16px;width:560px">
<p id=satz>Die Offerte ist bis Freitag gültig.</p><p><input id=betreff aria-label="Betreff" value="Offerte Muster">
<input id=ohne value="4111 1111 1111 1111"></p>
<p><input id=zugang type=password aria-label="Zugang" value="GEHEIM-1">
<input id=cc-number aria-label="Angabe" value="GEHEIM-4"></p><p><input id=iban aria-label="IBAN" value="GEHEIM-2">
<input id=ohneiban value="CH93 0076 2011 6238 5295 7"> <input id=auto autocomplete="cc-number" value="Muster"></p>
<p><button id=senden>Senden</button></p><table border=1><tr><td id=zelle>Total CHF 1200</td><td>exkl. MWST</td></tr></table>
<div role=listbox><div role=option id=zeile tabindex=0>Zahlung <input aria-label="Nr" value="4111 1111 1111 1111"></div></div>
<canvas id=bild width=300 height=80 style="background:#7ab"></canvas>${'<p>Füllzeile mit <a href="#">Link</a></p>'.repeat(400)}`;

/** How two pictures differ: null, or how many pixels, by how much, and where (never the pictures themselves) */
function unterschied(a, b) {
  const masse = ({ mime, breite, hoehe, x, y, faktor }) => JSON.stringify({ mime, breite, hoehe, x, y, faktor });
  if (masse(a) !== masse(b)) return `Masse ${masse(a)} statt ${masse(b)}`;
  const [p, q] = [a, b].map((n) => nativeImage.createFromBuffer(Buffer.from(n.daten, 'base64')).toBitmap());
  let zahl = 0; let hoechstens = 0; let l = 1e9; let o = 1e9; let r = -1; let u = -1;
  for (let i = 0; i < p.length; i += 4) {
    const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
    if (!d) continue;
    const x = (i / 4) % a.breite; const y = Math.floor(i / 4 / a.breite);
    zahl++; hoechstens = Math.max(hoechstens, d); l = Math.min(l, x); r = Math.max(r, x); o = Math.min(o, y); u = Math.max(u, y);
  }
  return zahl ? `${zahl} Pixel, höchstens um ${hoechstens}, zwischen ${l},${o} und ${r},${u}` : null;
}

/** Nothing of a protected field, whichever way it got in */
const sauber = (wert) => !/GEHEIM|4111|CH93/.test(JSON.stringify({ ...wert, bild: null }));

/** Are the pixels of the picture black where this field stands? `ort` in screen pixels. */
function schwarzBei(bild, ort) {
  const n = nativeImage.createFromBuffer(Buffer.from(bild.daten, 'base64'));
  const { width, height } = n.getSize();
  const px = Math.round((ort.x - bild.x) * bild.faktor); const py = Math.round((ort.y - bild.y) * bild.faktor);
  if (px < 0 || py < 0 || px >= width || py >= height) return null; // not in the picture at all
  const i = (py * width + px) * 4;
  return n.toBitmap().subarray(i, i + 3).every((v) => v === 0);
}

async function main() {
  const exe = path.join(__dirname, '..', 'helfer', 'bin', 'testfenster.exe');
  execFileSync(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/codepage:65001', `/out:${exe}`, path.join(__dirname, 'Testfenster.cs')], { stdio: 'inherit', windowsHide: true });
  const kind = spawn(exe, ['zeigen'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let helfer = null; let frueher = null; let seite = null; let breite = null; let vorne = false; let rufe = 0; let schritt = 'öffnen';
  const zeiten = { unter: [], gezeigtes: [] };
  const ablegen = (name, bild) => { if (ordner) { fs.mkdirSync(ordner, { recursive: true }); fs.writeFileSync(path.join(ordner, `${name}.png`), Buffer.from(bild.daten, 'base64')); } };
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z === 'vorne' && !vorne) { vorne = true; console.log('Testfenster vorne bei:', schritt); } if (z.startsWith('aktiviert ')) console.log(z, 'bei:', schritt); if (z.startsWith('ruhe ')) console.log('letzte Eingabe der Person vor', z.slice(5), 'ms'); if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 2) ja(alle); });
    });
    // Invisible until it lies behind everything
    const oeffnen = async (x, y, width) => {
      const w = new BrowserWindow({ x, y, width, height: 520, show: false, opacity: 0, focusable: false, skipTaskbar: true });
      await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SEITE)}`);
      w.showInactive();
      w.moveAbove(`window:${griffe[0]}:0`);
      w.setOpacity(1);
      return w;
    };
    // Wider than 1400 pixels: its picture is made smaller
    if (process.argv[3]) breite = await oeffnen(60, 500, 1700);
    seite = await oeffnen(760, 80, 620);
    const griff = (w) => String(w.getNativeWindowHandle().readBigUInt64LE());
    const seitenGriff = griff(seite);
    const erlaubt = [...griffe, seitenGriff, ...(breite ? [griff(breite)] : [])];
    schritt = 'klassisch';
    // The page's window belongs to this process: the helper is told another process id as «its own»
    helfer = createHelfer({ pfad: helferPfad(), eigene: [kind.pid + 1_000_000], nurFenster: erlaubt, nurMuster: true });
    const gemessen = { ruf: async (befehl, a, ms) => { schritt = `${schritt.split(' ')[0]} ${befehl} ${++rufe}`; const t = performance.now(); try { return await helfer.ruf(befehl, a, ms); } finally { if (zeiten[befehl]) zeiten[befehl].push(Math.round(performance.now() - t)); } } };
    const zeiger = createZeiger({ helfer: gemessen });

    const f = (await helfer.ruf('fenster')).find((w) => w.id.startsWith(`${griffe[0]}:`));
    const rand = { x: f.x + (f.breite - 620) / 2, y: f.y + f.hoehe - 420 - (f.breite - 620) / 2 };
    const klassisch = { satz: [60, 26], betreff: [100, 62], zugang: [100, 102], iban: [100, 142], senden: [60, 188], ohne: [360, 62], nurId: [360, 102], wertAlsName: [360, 142], geheimName: [360, 182], absatz: [60, 258], leer: [560, 200], verdeckt: [60, 380] };
    const alsPunkt = Object.fromEntries(Object.entries(klassisch).map(([k, [x, y]]) => [k, { x: rand.x + x, y: rand.y + y }]));
    for (let i = 0; i < 4; i++) { const t = performance.now(); let r; await zeiger.verfolgen(alsPunkt.satz, (x) => { r = x; }); console.log(`Anfrage ${i + 1} an ein neues Programm: ${r && r.element ? r.element.rolle : 'kein Element'}, ${Math.round(performance.now() - t)} ms`); }
    await pruefen('klassisch', alsPunkt, { x: rand.x, y: rand.y, breite: 620, hoehe: 330 }, ['zugang', 'iban', 'ohne', 'nurId', 'geheimName']);
    const doppelt = await zeiger.nehmen({ punkt: alsPunkt.wertAlsName });
    assert.deepEqual([doppelt.wert.rolle, doppelt.wert.name, doppelt.wert.text], ['feld', '', 'Muster AG']);
    const abs = await zeiger.nehmen({ punkt: alsPunkt.absatz });
    assert.equal(abs.ok, true);
    console.log('Absatz im Editor:', JSON.stringify([abs.wert.rolle, abs.wert.text]));
    if (sichtbar) assert.deepEqual([abs.wert.rolle, abs.wert.text], ['absatz', 'Zweiter Absatz mit Preis.']);
    // Under another window: that window is meant, never what it hides
    const unten = await zeiger.nehmen({ punkt: alsPunkt.verdeckt });
    assert.ok(sauber(unten.wert), 'Verdecktes');
    const ganz = await zeiger.nehmen({ punkt: alsPunkt.satz, bereich: { x: rand.x, y: rand.y, breite: 620, hoehe: 420 } });
    assert.ok(ganz.ok && sauber(ganz.wert), 'Verdecktes im Text');
    assert.equal(schwarzBei(ganz.wert.bild, alsPunkt.verdeckt), true, 'Verdecktes im Bild');

    schritt = 'webseite';
    const orte = await seite.webContents.executeJavaScript(`Object.fromEntries(['satz','betreff','zugang','iban','senden','zelle','bild','ohne','cc-number','ohneiban','auto','zeile'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [i, { x: r.x + Math.min(r.width, 60) / 2, y: r.y + r.height / 2 }] }))`);
    const inhalt = seite.getContentBounds();
    const pixel = (p) => screen.dipToScreenPoint({ x: Math.round(inhalt.x + p.x), y: Math.round(inhalt.y + p.y) });
    const web = Object.fromEntries(Object.entries(orte).map(([k, p]) => [k, pixel(p)]));
    // Chromium builds its tree only once somebody asks: the first answers may be coarse
    for (let i = 0; i < 20; i++) { let r; await zeiger.verfolgen(web.senden, (x) => { r = x; }); if (r && r.element && r.element.rolle === 'knopf') { console.log(`Baum der Seite da nach ${i + 1} Anfragen`); break; } await new Promise((ja) => setTimeout(ja, 100)); }
    const o = pixel({ x: 0, y: 0 }); const u = pixel({ x: 590, y: 330 });
    await pruefen('webseite', { ...web, leer: web.bild }, { x: o.x, y: o.y, breite: u.x - o.x, hoehe: u.y - o.y }, ['zugang', 'iban', 'ohne', 'cc-number', 'ohneiban']);
    const zelle = await zeiger.nehmen({ punkt: web.zelle });
    assert.match(zelle.wert.text, /Total CHF 1200/);
    const zeile = await zeiger.nehmen({ punkt: web.zeile });
    assert.ok(zeile.ok && sauber(zeile.wert), 'Zeile mit einer Kartennummer darin');
    console.log('Zeile mit Kartennummer darin:', JSON.stringify([zeile.wert.rolle, zeile.wert.name, zeile.wert.text]));
    const auto = await zeiger.nehmen({ punkt: web.auto });
    console.log('Feld nur mit autocomplete, harmloser Wert:', auto.ok ? 'nicht erkannt, der Browser meldet autocomplete nicht' : 'erkannt');

    if (process.argv[3]) {
      schritt = 'bild';
      frueher = createHelfer({ pfad: path.resolve(process.argv[3]), eigene: [kind.pid + 1_000_000], nurFenster: erlaubt, nurMuster: true });
      for (const g of [griffe[0], seitenGriff, griff(breite)]) {
        const id = (await helfer.ruf('fenster')).find((w) => w.id.startsWith(`${g}:`)).id;
        const jetzt = await helfer.ruf('bild', { fenster: id }, 10_000);
        assert.equal(unterschied(jetzt, await frueher.ruf('bild', { fenster: id }, 10_000)), null, 'Bild beim Steuern anders als vorher');
        console.log(`Bild beim Steuern gleich wie vorher: ${jetzt.breite}×${jetzt.hoehe}, Faktor ${jetzt.faktor.toFixed(3)}`);
      }
    }

    await new Promise((ja) => setTimeout(ja, 300)); // the test window looks every 100 ms
    assert.equal(vorne, false, 'ein Testfenster kam nach vorne');
    assert.equal(seite.isFocused(), false);
    for (const [k, l] of Object.entries(zeiten)) { l.sort((a, b) => a - b); console.log(`${k}: ${l.length} Aufrufe, Mitte ${l[l.length >> 1]} ms, längster ${l.at(-1)} ms`); }
    console.log('Zeigen in Ordnung.');

    async function pruefen(wo, p, bereich, geschuetzt) {
      for (const [ort, rolle, text] of [['satz', 'text', 'Freitag'], ['betreff', 'feld', 'Offerte Muster'], ['senden', 'knopf', 'Senden']]) {
        const r = await zeiger.nehmen({ punkt: p[ort] });
        console.log(wo, ort, r.ok ? `${r.wert.rolle} ${r.wert.bild.breite}×${r.wert.bild.hoehe}` : r.grund);
        assert.equal(r.ok, true, `${wo} ${ort}`);
        assert.equal(r.wert.rolle, rolle, `${wo} ${ort}`);
        assert.ok(`${r.wert.name}\n${r.wert.text}`.includes(text), `${wo} ${ort}: Text`);
        assert.ok(sauber(r.wert), `${wo} ${ort}`);
        for (const feld of geschuetzt) assert.notEqual(schwarzBei(r.wert.bild, p[feld]), false, `${wo} ${ort}: ${feld} im Bild`);
        ablegen(`${wo}-${ort}`, r.wert.bild);
      }
      for (const feld of geschuetzt) assert.deepEqual(await zeiger.nehmen({ punkt: p[feld] }), { ok: false, grund: 'gesperrt' }, `${wo} ${feld}`);
      const leer = await zeiger.nehmen({ punkt: p.leer });
      assert.ok(leer.ok && sauber(leer.wert), `${wo} leer`);
      const r = await zeiger.nehmen({ punkt: p.satz, bereich });
      assert.ok(r.ok && r.wert.text.includes('Freitag') && sauber(r.wert), `${wo} Bereich`);
      for (const feld of geschuetzt) assert.equal(schwarzBei(r.wert.bild, p[feld]), true, `${wo} Bereich: ${feld} nicht schwarz`);
      assert.equal(schwarzBei(r.wert.bild, p.betreff), false);
      ablegen(`${wo}-bereich`, r.wert.bild);
    }
  } finally {
    if (helfer) helfer.beenden();
    if (frueher) frueher.beenden();
    for (const w of [seite, breite]) if (w && !w.isDestroyed()) w.destroy();
    kind.kill();
  }
}
app.whenReady().then(main).then(() => app.exit(0), (err) => { console.error(err.message); app.exit(1); });
