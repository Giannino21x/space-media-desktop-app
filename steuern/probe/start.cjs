// The runs with real mouse and keyboard on any Windows computer, with one command:
//   node steuern/probe/start.cjs             only looks: displays, scale, programs, what is in the way. Presses nothing.
//   node steuern/probe/start.cjs --los [--stunden 12]
//                                            waits until the computer stands as the person left it for this (rechner.cjs: SPACE,
//                                            Notepad, Word and Excel closed, new Outlook and Teams open, nobody there for ten
//                                            minutes, no game, no full screen), then runs both (ein-lauf.cjs, then its part for
//                                            the throw). It closes and opens nothing of hers. Her first own input ends a run at
//                                            once; it then waits again and does what is still missing.
//   node steuern/probe/start.cjs --trocken   the same chain on the invisible desktop, nothing real
const { abwarten, ausfuehren, starten } = require('./starten.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hier = (n) => path.join(__dirname, n);
const los = process.argv.includes('--los');
const trocken = !los && process.argv.includes('--trocken');
const nach = process.argv.indexOf('--stunden');
const stunden = nach < 0 ? 12 : Number(process.argv[nach + 1]);
const NOCHMALS_MS = 30_000;
const LAUF_MS = 10 * 60_000; // a run takes two minutes; one that hangs is ended with everything of its own
const enden = (satz) => { console.error(satz); process.exit(1); };
const warten = (ms) => new Promise((ja) => { setTimeout(ja, ms); });

if (process.platform !== 'win32') enden('Das ist kein Windows.');
if (!(stunden > 0 && stunden <= 48)) enden('--stunden: eine Zahl bis 48.');
try { require.resolve('electron'); } catch { enden('Zuerst im Ordner des Zweigs: npm ci'); }
const { GAESTE, aufraeumen, beurteilen, eigenesBeenden, nachsehen, nochNicht } = require('./rechner.cjs');
const { lageDerPerson } = require('./nebenan.cjs');

const person = (o) => nochNicht(lageDerPerson(GAESTE.map(([, prozess]) => prozess)), o);
const lesen = (datei) => { try { return JSON.parse(fs.readFileSync(datei, 'utf8')); } catch { return null; } };
/** Displays and programs → { lage, halt, fehlt } */
function ansehen() {
  const seh = abwarten(process.execPath, [hier('nebenan.cjs'), '--sekunden', '20', hier('bildschirme.cjs')], { encoding: 'utf8' });
  const zeile = /^BILDSCHIRME (.*)$/m.exec(seh.stdout || '');
  if (!zeile) return { halt: ['Die Bildschirme liessen sich nicht lesen.'], fehlt: [] };
  const lage = nachsehen(JSON.parse(zeile[1]));
  return { lage, ...beurteilen(lage) };
}
function sagen({ lage, halt, fehlt }) {
  if (lage) console.log(`Windows ${lage.windows}, ${lage.bildschirme.map((b) => `${b.breite}×${b.hoehe} bei ${Math.round(b.skala * 100)} %${b.haupt ? ' (Hauptbildschirm)' : ''}`).join(', ')}`);
  for (const f of fehlt) console.log(`Nicht dabei: ${f}`);
  for (const h of halt) console.log(`Hält auf: ${h}`);
}

let ordner = null;
let nummer = 0;
let ruhigSeit = 0;
/** Of a run only its result and its pictures stay (`film.json` until the film is made) */
function weg(ziel) { const rest = aufraeumen(ziel); if (rest.length) console.log(`Liess sich nicht löschen: ${rest.join(', ')} in ${ziel}`); }
async function lauf(name, ...mehr) {
  const ziel = path.join(ordner, `${name}-${++nummer}`);
  console.log(`\n=== ${name}, ${new Date().toLocaleTimeString('de-CH')}`);
  const art = los ? ['--echte-eingabe'] : ['--sekunden', '120'];
  const kind = starten(process.execPath, [hier('nebenan.cjs'), ...art, hier('ein-lauf.cjs'), ziel, ...mehr], { stdio: 'inherit', env: { ...process.env, SPACE_LAUF_RUHIG_SEIT: String(ruhigSeit) } });
  let uhr;
  const status = await Promise.race([new Promise((ja) => { kind.on('exit', ja); }), new Promise((ja) => { uhr = setTimeout(() => ja('haengt'), LAUF_MS); })]);
  clearTimeout(uhr);
  if (status === 'haengt') {
    const buero = lageDerPerson(['winword', 'excel']);
    const blieb = eigenesBeenden(lesen(path.join(ziel, 'eigene.json')) || [], buero ? { 'winword.exe': buero.offen[0], 'excel.exe': buero.offen[1] } : {});
    kind.kill();
    console.log(`Nach zehn Minuten abgebrochen, alles Eigene beendet.${blieb.length ? ` Offen geblieben: ${blieb.join(', ')}` : ''}`);
    await warten(2000);
  }
  const e = lesen(path.join(ziel, 'ergebnis.json')) || {}; // {}: it never got that far
  if (e.offenGeblieben) console.log(`Offen geblieben: ${e.offenGeblieben.join(', ')}`);
  ruhigSeit = e.handWeg || 0;
  if (name !== 'zeigen-und-steuern' || e.person) weg(ziel);
  return { ok: status === 0, person: e.person === true, da: !!e.sekunden, ziel };
}

(async () => {
  let a = ansehen();
  if (!los) sagen(a);
  if (!los && !trocken) {
    const nicht = person();
    for (const g of nicht) console.log(`Wartet noch: ${g}`);
    console.log(a.halt.length || nicht.length ? 'So startet der Lauf nicht.' : 'Bereit. Es wurde nichts gestartet.');
    process.exit(a.halt.length || nicht.length ? 1 : 0);
  }
  ausfuehren(process.execPath, [hier('../helfer/bauen.cjs')], { stdio: 'ignore' });
  ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'space-lauf-'));

  let eins = null;
  let zwei = null;
  let zuletzt = '';
  const ende = Date.now() + stunden * 3_600_000;
  for (;;) {
    if (los) {
      // The quick look first, the thorough one only when it says yes, and the quick one again right before the start
      let gruende = person();
      if (!gruende.length) { a = ansehen(); gruende = a.halt.length ? a.halt : person(); }
      ruhigSeit = Date.now();
      if (gruende.length) {
        const satz = gruende.join('; ');
        if (satz !== zuletzt) console.log(`${new Date().toLocaleTimeString('de-CH')} Wartet: ${satz}`);
        zuletzt = satz;
        if (Date.now() > ende) enden(`In ${stunden} Stunden nicht so weit gewesen. ${nummer ? `Ergebnis bis hier: ${ordner}` : 'Es wurde nichts gestartet.'}`);
        await warten(NOCHMALS_MS);
        continue;
      }
      zuletzt = '';
      sagen(a);
    }
    if (!eins) {
      const r = await lauf('zeigen-und-steuern');
      if (los && r.person) { console.log('Jemand ist am Computer. Es wartet wieder.'); continue; }
      eins = r;
      if (!r.da) break;
      if (los && person({ weiter: true }).length) { console.log('Der Computer steht nicht mehr so da. Es wartet wieder.'); continue; }
    }
    const r = await lauf('wurf', 'wurf');
    if (los && r.person) { console.log('Jemand ist am Computer. Es wartet wieder.'); continue; }
    zwei = r;
    break;
  }
  if (a.lage && a.lage.ffmpeg && eins.da) {
    const film = abwarten(process.execPath, [hier('film.cjs'), eins.ziel, path.join(ordner, 'film.mp4')], { stdio: 'inherit' });
    if (film.status !== 0) console.log('Der Film ging nicht, die Bilder sind da.');
  }
  weg(eins.ziel);
  const gut = eins.ok && !!zwei && zwei.ok;
  console.log(`\n${gut ? 'Beide Läufe belegt.' : 'Nicht alles belegt, siehe oben.'} Ergebnis, Bilder und Film: ${ordner}`);
  process.exit(gut ? 0 : 1);
})();
