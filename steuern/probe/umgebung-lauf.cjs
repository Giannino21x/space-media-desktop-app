// Read-only run of `umgebung`: the real helper on three windows of our own at the back (Testfenster.cs dialoge). Only
// «fenster», «baum» and «umgebung» are used: no mouse, no keyboard, no focus. node steuern/probe/umgebung-lauf.cjs
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const { createHelfer, helferPfad } = require('../helfer');
const { rueckfrage } = require('../regeln');

async function main() {
  const exe = path.join(__dirname, '..', 'helfer', 'bin', 'testfenster.exe');
  const csc = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(csc, ['/nologo', '/target:winexe', '/codepage:65001', `/out:${exe}`, path.join(__dirname, 'Testfenster.cs')], { stdio: 'inherit' });
  const kind = spawn(exe, ['dialoge'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let helfer = null;
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => { if (z.startsWith('fenster ') && alle.push(z.slice(8)) === 3) ja(alle); });
    });
    helfer = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: griffe, nurMuster: true });
    const liste = await helfer.ruf('fenster');
    assert.equal(liste.length, 3);
    const gesehen = [];
    for (const f of liste) {
      const { elemente } = await helfer.ruf('baum', { fenster: f.id });
      // Windows lists the dialogs of a window under it as well: the main window is told by its own field
      const betreff = elemente.find((e) => e.name === 'Betreff');
      const ok = betreff ? null : elemente.find((e) => e.name === 'OK');
      const feld = betreff || elemente.find((e) => e.name === 'Name');
      const t = performance.now();
      const amFeld = await helfer.ruf('umgebung', { fenster: f.id, element: feld.id, nurDialog: true });
      const ms = Math.round(performance.now() - t);
      const amKnopf = ok ? await helfer.ruf('umgebung', { fenster: f.id, element: ok.id }) : null;
      assert.ok(!JSON.stringify([amFeld, amKnopf]).includes('FELDINHALT'));
      gesehen.push({
        dialog: amFeld.dialog, titel: amFeld.titel, text: amFeld.text.trim(), ganz: amFeld.ganz,
        enter: rueckfrage({ art: 'taste', taste: { name: 'enter' }, wirkung: 'keine' }, { feld, programm: f.programm, umgebung: amFeld }),
        ok: ok ? rueckfrage({ art: 'klicken', wirkung: 'keine' }, { element: ok, programm: f.programm, umgebung: amKnopf }) : null,
      });
      console.log(JSON.stringify({ ...gesehen.at(-1), ms }));
    }
    const wort = (s) => gesehen.find((g) => JSON.stringify([g.dialog, g.text]) === JSON.stringify(s));
    assert.deepEqual(wort([true, 'Die Datei wird gelöscht.']), { dialog: true, titel: 'Testdialog', text: 'Die Datei wird gelöscht.', ganz: true, enter: 'loeschen', ok: 'loeschen' });
    assert.deepEqual(wort([true, '']), { dialog: true, titel: 'Testdialog', text: '', ganz: true, enter: 'unbekannt', ok: 'unbekannt' });
    assert.deepEqual(wort([false, '']), { dialog: false, titel: '', text: '', ganz: true, enter: null, ok: null });
    console.log('Umgebung in Ordnung.');
  } finally {
    if (helfer) helfer.beenden();
    kind.kill();
  }
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
