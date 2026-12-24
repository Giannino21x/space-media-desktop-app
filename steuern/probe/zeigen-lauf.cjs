// Read-only run of pointing: the real helper on windows of our own at the back, a classic one (Testfenster.cs zeigen) and
// a web page in an Electron window (as in Chrome and Edge). Only «fenster», «unter» and «gezeigtes» are used: no mouse,
// no keyboard, no focus. The person's pointer is not read, the places come from here.
// node_modules/electron/dist/electron.exe steuern/probe/zeigen-lauf.cjs [new folder for the pictures]
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { app, BrowserWindow, nativeImage, screen } = require('electron');
const { createHelfer, helferPfad } = require('../helfer');
const { createZeiger } = require('../zeiger');

const ordner = process.argv[2] ? path.resolve(process.argv[2]) : null;
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-zeigen-')));
app.on('window-all-closed', () => {});

const SEITE = `<!doctype html><meta charset=utf-8><title>Seite</title><body style="font:16px Segoe UI;margin:16px;width:560px">
<p id=satz>Die Offerte ist bis Freitag gültig.</p><p><input id=betreff aria-label="Betreff" value="Offerte Muster"></p>
<p><input id=zugang type=password aria-label="Zugang" value="GEHEIM-1"></p><p><input id=iban aria-label="IBAN" value="GEHEIM-2"></p>
<p><button id=senden>Senden</button></p><table border=1><tr><td id=zelle>Total CHF 1200</td><td>exkl. MWST</td></tr></table>
<canvas id=bild width=300 height=80 style="background:#7ab"></canvas>${'<p>Füllzeile mit <a href="#">Link</a></p>'.repeat(400)}`;

const mitte = (r) => ({ x: r.x + r.breite / 2, y: r.y + r.hoehe / 2 });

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
  execFileSync(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/codepage:65001', `/out:${exe}`, path.join(__dirname, 'Testfenster.cs')], { stdio: 'inherit' });
  const kind = spawn(exe, ['zeigen'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let helfer = null; let seite = null; let vorne = false;
  const zeiten = { unter: [], gezeigtes: [] };
  const ablegen = (name, bild) => { if (ordner) { fs.mkdirSync(ordner, { recursive: true }); fs.writeFileSync(path.join(ordner, `${name}.png`), Buffer.from(bild.daten, 'base64')); } };
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z === 'vorne') vorne = true; if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 2) ja(alle); });
    });
    // Invisible until it lies behind everything
    seite = new BrowserWindow({ x: 760, y: 80, width: 620, height: 520, show: false, opacity: 0, focusable: false, skipTaskbar: true });
    await seite.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SEITE)}`);
    seite.showInactive();
    seite.moveAbove(`window:${griffe[0]}:0`);
    seite.setOpacity(1);
    const seitenGriff = String(seite.getNativeWindowHandle().readBigUInt64LE());
    // The page's window belongs to this process: the helper is told another process id as «its own»
    helfer = createHelfer({ pfad: helferPfad(), eigene: [kind.pid + 1_000_000], nurFenster: [...griffe, seitenGriff], nurMuster: true });
    const gemessen = { ruf: async (befehl, a, ms) => { const t = performance.now(); try { return await helfer.ruf(befehl, a, ms); } finally { if (zeiten[befehl]) zeiten[befehl].push(Math.round(performance.now() - t)); } } };
    const zeiger = createZeiger({ helfer: gemessen });

    const f = (await helfer.ruf('fenster')).find((w) => w.id.startsWith(`${griffe[0]}:`));
    const rand = { x: f.x + (f.breite - 620) / 2, y: f.y + f.hoehe - 420 - (f.breite - 620) / 2 };
    const klassisch = { satz: [60, 26], betreff: [100, 62], zugang: [100, 102], iban: [100, 142], senden: [60, 188], absatz: [60, 258], leer: [560, 200], verdeckt: [60, 380] };
    const alsPunkt = Object.fromEntries(Object.entries(klassisch).map(([k, [x, y]]) => [k, { x: rand.x + x, y: rand.y + y }]));
    await pruefen('klassisch', alsPunkt, { x: rand.x, y: rand.y, breite: 620, hoehe: 330 });
    const abs = await zeiger.nehmen({ punkt: alsPunkt.absatz });
    assert.equal(abs.ok, true);
    console.log('Absatz im Editor:', JSON.stringify([abs.wert.rolle, abs.wert.text]));
    // Under another window: that window is meant, never what it hides
    const unten = await zeiger.nehmen({ punkt: alsPunkt.verdeckt });
    assert.ok(!JSON.stringify({ ...unten.wert, bild: null }).includes('GEHEIM'));
    const ganz = await zeiger.nehmen({ punkt: alsPunkt.satz, bereich: { x: rand.x, y: rand.y, breite: 620, hoehe: 420 } });
    assert.ok(ganz.ok && !ganz.wert.text.includes('GEHEIM'), 'Verdecktes im Text');
    assert.equal(schwarzBei(ganz.wert.bild, alsPunkt.verdeckt), true, 'Verdecktes im Bild');

    const orte = await seite.webContents.executeJavaScript(`Object.fromEntries(['satz','betreff','zugang','iban','senden','zelle','bild'].map(i => { const r = document.getElementById(i).getBoundingClientRect(); return [i, { x: r.x + Math.min(r.width, 60) / 2, y: r.y + r.height / 2 }] }))`);
    const inhalt = seite.getContentBounds();
    const pixel = (p) => screen.dipToScreenPoint({ x: Math.round(inhalt.x + p.x), y: Math.round(inhalt.y + p.y) });
    const web = Object.fromEntries(Object.entries(orte).map(([k, p]) => [k, pixel(p)]));
    // Chromium builds its tree only once somebody asks: the first answers may be coarse
    for (let i = 0; i < 20; i++) { let r; await zeiger.verfolgen(web.senden, (x) => { r = x; }); if (r && r.element && r.element.rolle === 'knopf') { console.log(`Baum der Seite da nach ${i + 1} Anfragen`); break; } await new Promise((ja) => setTimeout(ja, 100)); }
    const o = pixel({ x: 0, y: 0 }); const u = pixel({ x: 590, y: 330 });
    await pruefen('webseite', { ...web, leer: web.bild }, { x: o.x, y: o.y, breite: u.x - o.x, hoehe: u.y - o.y });
    const zelle = await zeiger.nehmen({ punkt: web.zelle });
    assert.match(zelle.wert.text, /Total CHF 1200/);

    assert.equal(vorne, false, 'ein Testfenster kam nach vorne');
    assert.equal(seite.isFocused(), false);
    for (const [k, l] of Object.entries(zeiten)) { l.sort((a, b) => a - b); console.log(`${k}: ${l.length} Aufrufe, Mitte ${l[l.length >> 1]} ms, längster ${l.at(-1)} ms`); }
    console.log('Zeigen in Ordnung.');

    async function pruefen(wo, p, bereich) {
      for (const [ort, rolle, text] of [['satz', 'text', 'Freitag'], ['betreff', 'feld', 'Offerte Muster'], ['senden', 'knopf', 'Senden']]) {
        const r = await zeiger.nehmen({ punkt: p[ort] });
        console.log(wo, ort, r.ok ? `${r.wert.rolle} ${r.wert.bild.breite}×${r.wert.bild.hoehe}` : r.grund);
        assert.equal(r.ok, true, `${wo} ${ort}`);
        assert.equal(r.wert.rolle, rolle, `${wo} ${ort}`);
        assert.ok(`${r.wert.name}\n${r.wert.text}`.includes(text), `${wo} ${ort}: Text`);
        assert.ok(!r.wert.text.includes('GEHEIM'));
        for (const feld of ['zugang', 'iban']) assert.notEqual(schwarzBei(r.wert.bild, p[feld]), false, `${wo} ${ort}: ${feld} im Bild`);
        ablegen(`${wo}-${ort}`, r.wert.bild);
      }
      for (const feld of ['zugang', 'iban']) assert.deepEqual(await zeiger.nehmen({ punkt: p[feld] }), { ok: false, grund: 'gesperrt' }, `${wo} ${feld}`);
      const leer = await zeiger.nehmen({ punkt: p.leer });
      assert.ok(leer.ok && !leer.wert.text.includes('GEHEIM'), `${wo} leer`);
      const r = await zeiger.nehmen({ punkt: p.satz, bereich });
      assert.ok(r.ok && r.wert.text.includes('Freitag') && !r.wert.text.includes('GEHEIM'), `${wo} Bereich`);
      for (const feld of ['zugang', 'iban']) assert.equal(schwarzBei(r.wert.bild, p[feld]), true, `${wo} Bereich: ${feld} nicht schwarz`);
      assert.equal(schwarzBei(r.wert.bild, p.betreff), false);
      ablegen(`${wo}-bereich`, r.wert.bild);
    }
  } finally {
    if (helfer) helfer.beenden();
    if (seite && !seite.isDestroyed()) seite.destroy();
    kind.kill();
  }
}
app.whenReady().then(main).then(() => app.exit(0), (err) => { console.error(err.message); app.exit(1); });
