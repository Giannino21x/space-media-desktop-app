// The reading commands of the helper never change which window is active. The counter-check comes last: «holen», which is
// meant to, must be noticed, or the run says nothing. node steuern/probe/nebenan.cjs --node steuern/probe/vordergrund-lauf.cjs
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const { bauen, nurNebenan } = require('./nebenan.cjs');
nurNebenan();
const { createHelfer, helferPfad } = require('../helfer');
const { FELD_MUSTER } = require('../regeln');

async function main() {
  const exe = bauen('vordergrund.exe', ['Vordergrund.cs', 'Testfenster.cs'], ['/main:Vordergrund', '/platform:x64', `/win32manifest:${path.join(__dirname, '..', 'helfer', 'SpaceComputer.manifest')}`]);
  const kind = spawn(exe, [helferPfad()], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let wechsel = 0;
  const griffe = [];
  const da = new Promise((ja, nein) => {
    setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
    readline.createInterface({ input: kind.stderr }).on('line', (z) => {
      if (z === 'wechsel') wechsel++;
      if (z.startsWith('fenster ') && griffe.push(z.slice(8)) === 2) ja();
    });
  });
  const ruhe = () => new Promise((r) => setTimeout(r, 250));
  try {
    await da;
    await ruhe();
    console.log(`Beim Öffnen der Testfenster: ${wechsel} Wechsel`);
    const helfer = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: griffe, start: () => kind });
    const f = (await helfer.ruf('fenster')).find((w) => w.id.startsWith(`${griffe[0]}:`));
    const { elemente } = await helfer.ruf('baum', { fenster: f.id });
    const knopf = elemente.find((e) => e.name === 'Senden');
    const p = { x: Math.round(knopf.x + 10), y: Math.round(knopf.y + 10), feldMuster: FELD_MUSTER, frist: 1000 };
    const zeigen = async (x, y) => {
      const u = await helfer.ruf('unter', { ...p, x, y });
      return helfer.ruf('gezeigtes', { ...p, x, y, fenster: f.id, ...(u.element ? { element: u.element.id } : {}) });
    };
    const lesend = {
      fenster: () => helfer.ruf('fenster'),
      vorne: () => helfer.ruf('vorne'),
      baum: () => helfer.ruf('baum', { fenster: f.id }),
      bild: () => helfer.ruf('bild', { fenster: f.id }),
      fokus: () => helfer.ruf('fokus', { fenster: f.id }),
      umgebung: () => helfer.ruf('umgebung', { fenster: f.id, element: knopf.id }),
      'unter und gezeigtes am Knopf': () => zeigen(p.x, p.y),
      'unter und gezeigtes im Editor': () => zeigen(p.x + 30, p.y + 75),
      'gezeigtes als Bereich': () => helfer.ruf('gezeigtes', { ...p, fenster: f.id, links: f.x, oben: f.y, breite: f.breite, hoehe: f.hoehe }),
    };
    for (const [name, tun] of Object.entries(lesend)) {
      const vorher = wechsel;
      await tun();
      await ruhe();
      assert.equal(wechsel, vorher, `${name} macht ein Fenster aktiv`);
      console.log(`${name}: kein Wechsel`);
    }
    const vorher = wechsel;
    await helfer.ruf('holen', { fenster: f.id }).catch(() => {}); // «in front» does not exist on this desktop
    await ruhe();
    assert.ok(wechsel > vorher, 'die Gegenprobe wurde nicht bemerkt');
    console.log('Gegenprobe holen: bemerkt');
    console.log('Vordergrund in Ordnung.');
  } finally { kind.kill(); }
}
main().then(() => process.exit(0), (err) => { console.error(err.grund ? `Helfer: ${err.grund}` : err.message); process.exit(1); });
