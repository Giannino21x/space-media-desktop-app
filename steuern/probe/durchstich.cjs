// The first real run: «öffne den Rechner und tippe 2+2», a fixed sequence instead of a model. TAKES THE KEYBOARD for a
// moment, so only with --echte-eingabe and only when the person at this computer agreed.
// It works only with the calculator window it opened itself: the helper is bound to that one window, and with any other
// window in front the run stops before the first key.
// node steuern/probe/durchstich.cjs --echte-eingabe [folder for the picture of the calculator]
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { createAblauf } = require('../ablauf');
const { createHelfer, helferPfad } = require('../helfer');

const RECHNER = ['calculatorapp', 'applicationframehost', 'win32calc'];
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!process.argv.includes('--echte-eingabe')) throw new Error('Nur mit --echte-eingabe, nach dem Ja der Person.');
  const ordner = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const suche = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurMuster: true });
  let helfer = null;
  try {
    const rechner = async () => (await suche.ruf('fenster')).filter((f) => RECHNER.includes(f.programm));
    const vorher = new Set((await rechner()).map((f) => f.id));
    spawn('calc.exe', [], { stdio: 'ignore', detached: true }).unref();
    let neu = null;
    for (let i = 0; i < 40 && !neu; i++) { await warten(150); neu = (await rechner()).find((f) => !vorher.has(f.id)); }
    if (!neu) throw new Error('Es ging kein neuer Rechner auf. Abbruch, nichts getippt.');
    suche.beenden();
    await warten(600);
    helfer = createHelfer({ pfad: helferPfad(), eigene: [process.pid], nurFenster: [neu.id.split(':')[0]] });
    const vorne = await helfer.ruf('vorne');
    if (!vorne || vorne.id !== neu.id) throw new Error('Der Rechner ist nicht vorne. Abbruch, nichts getippt.');
    const ablauf = createAblauf({ helfer, an: () => true, sichtbar: () => true, starten: async () => {}, fragen: async () => false, melden: (s) => { if (s.satz) console.log(s.satz); } });
    const r = await ablauf.aufruf('durchstich', { schritte: [{ art: 'tippen', text: '2+2' }, { art: 'taste', taste: 'enter' }] });
    console.log(r.text);
    if (!r.ok) throw new Error('Der Durchstich lief nicht durch.');
    if (ordner) { fs.mkdirSync(ordner, { recursive: true }); fs.writeFileSync(path.join(ordner, 'rechner.png'), Buffer.from(r.bild.data, 'base64')); }
  } finally {
    suche.beenden();
    if (helfer) helfer.beenden();
  }
}
main().catch((err) => { console.error(err.message); process.exitCode = 1; });
