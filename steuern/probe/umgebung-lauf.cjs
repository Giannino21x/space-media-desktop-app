// Read-only run of `umgebung`: the real helper on windows of our own at the back (Testfenster.cs). Only «fenster», «baum»
// and «umgebung» are used: no mouse, no keyboard, no focus. node steuern/probe/umgebung-lauf.cjs
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');
const { createHelfer, helferPfad } = require('../helfer');
const { rueckfrage } = require('../regeln');

const exe = path.join(__dirname, '..', 'helfer', 'bin', 'testfenster.exe');
const SATZ = 'Die Datei wird gelöscht.';

/** Starts the test window and hands the helper, limited to its windows, to `pruefen`. */
async function mit(art, anzahl, pruefen) {
  const kind = spawn(exe, [art], { stdio: ['pipe', 'pipe', 'inherit'] });
  let helfer = null;
  let vorne = false;
  try {
    const griffe = await new Promise((ja, nein) => {
      const alle = [];
      setTimeout(() => nein(new Error('Testfenster kamen nicht')), 10_000).unref();
      readline.createInterface({ input: kind.stdout }).on('line', (z) => {
        if (z === 'vorne') vorne = true;
        if (z.startsWith('fenster ') && alle.push(z.slice(8)) === anzahl) ja(alle);
      });
    });
    helfer = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: griffe, nurMuster: true });
    await pruefen(helfer, await helfer.ruf('fenster'));
    assert.equal(vorne, false, 'ein Testfenster kam nach vorne');
  } finally {
    if (helfer) helfer.beenden();
    kind.kill();
  }
}

/** What the shell would ask for Enter in the field and for «OK» */
async function lesen(helfer, f, feld, ok) {
  const amFeld = await helfer.ruf('umgebung', { fenster: f.id, element: feld.id, nurDialog: true });
  const amKnopf = ok ? await helfer.ruf('umgebung', { fenster: f.id, element: ok.id }) : null;
  assert.ok(!JSON.stringify([amFeld, amKnopf]).includes('FELDINHALT'));
  return {
    dialog: amFeld.dialog, text: amFeld.text.trim(), ganz: amFeld.ganz,
    enter: rueckfrage({ art: 'taste', taste: { name: 'enter' }, wirkung: 'keine' }, { feld, programm: f.programm, umgebung: amFeld }),
    ok: ok ? rueckfrage({ art: 'klicken', wirkung: 'keine' }, { element: ok, programm: f.programm, umgebung: amKnopf }) : null,
  };
}

async function main() {
  const csc = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  execFileSync(csc, ['/nologo', '/target:winexe', '/codepage:65001', `/out:${exe}`, path.join(__dirname, 'Testfenster.cs')], { stdio: 'inherit' });

  await mit('dialoge', 3, async (helfer, liste) => {
    assert.equal(liste.length, 3);
    const gesehen = [];
    for (const f of liste) {
      const { elemente } = await helfer.ruf('baum', { fenster: f.id });
      // Windows lists the dialogs of a window under it as well: the main window is told by its own field
      const betreff = elemente.find((e) => e.name === 'Betreff');
      gesehen.push(await lesen(helfer, f, betreff || elemente.find((e) => e.name === 'Name'), betreff ? null : elemente.find((e) => e.name === 'OK')));
    }
    const wort = (dialog, text) => gesehen.find((g) => g.dialog === dialog && g.text === text);
    assert.deepEqual(wort(true, SATZ), { dialog: true, text: SATZ, ganz: true, enter: 'loeschen', ok: 'loeschen' });
    assert.deepEqual(wort(true, ''), { dialog: true, text: '', ganz: true, enter: 'unbekannt', ok: 'unbekannt' });
    assert.deepEqual(wort(false, ''), { dialog: false, text: '', ganz: true, enter: null, ok: null });
    console.log('Dialoge und gewöhnliches Fenster in Ordnung.');
  });

  // Two windows inside one program, both with the same sentence: what can be made large is a document, the other a dialog
  await mit('dokumente', 1, async (helfer, [f]) => {
    const { elemente } = await helfer.ruf('baum', { fenster: f.id });
    const felder = elemente.filter((e) => e.name === 'Name').sort((a, b) => a.x - b.x);
    const knoepfe = elemente.filter((e) => e.name === 'OK').sort((a, b) => a.x - b.x);
    assert.equal(felder.length, 2);
    assert.deepEqual(await lesen(helfer, f, felder[0], knoepfe[0]), { dialog: false, text: '', ganz: true, enter: null, ok: 'loeschen' });
    assert.deepEqual(await lesen(helfer, f, felder[1], knoepfe[1]), { dialog: true, text: SATZ, ganz: true, enter: 'loeschen', ok: 'loeschen' });
    console.log('Fenster im Fenster in Ordnung.');
  });
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
