// The runs with real mouse and keyboard on any Windows computer, with one command:
//   node steuern/probe/start.cjs             only looks: displays, scale, programs, what is in the way. Presses nothing.
//   node steuern/probe/start.cjs --los       looks, then runs both (ein-lauf.cjs, then its part for the throw). Only with
//                                            the person's own word, she must not touch mouse or keyboard meanwhile.
//   node steuern/probe/start.cjs --trocken   the same chain on the invisible desktop, nothing real
const { abwarten, ausfuehren } = require('./starten.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hier = (n) => path.join(__dirname, n);
const los = process.argv.includes('--los');
const trocken = !los && process.argv.includes('--trocken');
const enden = (satz) => { console.error(satz); process.exit(1); };

if (process.platform !== 'win32') enden('Das ist kein Windows.');
try { require.resolve('electron'); } catch { enden('Zuerst im Ordner des Zweigs: npm ci'); }
const { beurteilen, nachsehen } = require('./rechner.cjs');

const seh = abwarten(process.execPath, [hier('nebenan.cjs'), '--sekunden', '20', hier('bildschirme.cjs')], { encoding: 'utf8' });
const zeile = /^BILDSCHIRME (.*)$/m.exec(seh.stdout || '');
if (!zeile) enden('Die Bildschirme liessen sich nicht lesen.');
const lage = nachsehen(JSON.parse(zeile[1]));
const { halt, fehlt } = beurteilen(lage);
console.log(`Windows ${lage.windows}, ${lage.bildschirme.map((b) => `${b.breite}×${b.hoehe} bei ${Math.round(b.skala * 100)} %${b.haupt ? ' (Hauptbildschirm)' : ''}`).join(', ')}`);
for (const f of fehlt) console.log(`Nicht dabei: ${f}`);
for (const h of halt) console.log(`Hält auf: ${h}`);
if (!los && !trocken) { console.log(halt.length ? 'So startet der Lauf nicht.' : 'Bereit. Es wurde nichts gestartet.'); process.exit(halt.length ? 1 : 0); }
if (los && halt.length) enden('Es wurde nichts gestartet.');

ausfuehren(process.execPath, [hier('../helfer/bauen.cjs')], { stdio: 'ignore' });
const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'space-lauf-'));
fs.writeFileSync(path.join(ordner, 'rechner.json'), JSON.stringify({ windows: lage.windows, bildschirme: lage.bildschirme, fehlt }, null, 2));
const lauf = (name, ...mehr) => {
  const ziel = path.join(ordner, name);
  console.log(`\n=== ${name}`);
  const art = los ? ['--echte-eingabe'] : ['--sekunden', '120'];
  const r = abwarten(process.execPath, [hier('nebenan.cjs'), ...art, hier('ein-lauf.cjs'), ziel, ...mehr], { stdio: 'inherit' });
  let e = {};
  try { e = JSON.parse(fs.readFileSync(path.join(ziel, 'ergebnis.json'), 'utf8')); } catch { /* it never got that far */ }
  return { ok: r.status === 0, person: e.person === true, da: !!e.sekunden, ziel };
};
// The throw comes last: at its end she herself clicks into Outlook and Teams
const eins = lauf('zeigen-und-steuern');
let zwei = null;
if (eins.person || !eins.da) console.log('Der zweite Lauf startet nicht.'); else zwei = lauf('wurf', 'wurf');
if (lage.ffmpeg && eins.da) {
  const film = abwarten(process.execPath, [hier('film.cjs'), eins.ziel, path.join(ordner, 'film.mp4')], { stdio: 'inherit' });
  if (film.status !== 0) console.log('Der Film ging nicht, die Bilder sind da.');
}
console.log(`\n${eins.ok && zwei && zwei.ok ? 'Beide Läufe belegt.' : 'Nicht alles belegt, siehe oben.'} Ergebnis, Bilder und Film: ${ordner}`);
process.exit(eins.ok && zwei && zwei.ok ? 0 : 1);
