// npm run proben: what has to stay quiet and whole on the screen, before every package build (Windows). Each probe at each
// scale, one after the other, on the invisible desktop. Not part of `npm test`: windows, about four minutes.
// Red (exit 1) when a probe finds something, does not end in time, or says nothing at all.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { abwarten } = require('./starten.cjs');
const { WIEDERHOLT } = require('./foto.cjs');

const SKALEN = ['100', '125', '150'];
const PROBEN = [
  { name: 'Diktat-Karte', skript: 'diktat-zeile.cjs', bilder: true },
  { name: 'Insel bleibt ruhig', skript: 'ruhig-lauf.cjs' },
  { name: 'Fenster wechselt ohne Sprung', skript: 'fenster-ruhig-lauf.cjs' },
  { name: 'Bildschirm teilen', skript: 'teilen-lauf.cjs', bilder: true },
  { name: 'Ton beim Vorlesen', skript: 'ton-lauf.cjs', skalen: ['100'] },
];

/** What a run of a probe says → null when all is well, else the reason in one line */
function befund({ status, text }) {
  const zeilen = text.split(/\r?\n/);
  const rot = zeilen.filter((z) => z.startsWith('FEHLT'));
  if (rot.length) return rot.join('\n');
  if (status !== 0) return `endete mit ${status}: ${zeilen.filter(Boolean).slice(0, 3).join(' | ') || 'keine Ausgabe (Zeit überschritten?)'}`;
  return zeilen.some((z) => z.startsWith('ok')) ? null : 'hat nichts geprüft';
}

/** What a green run has to say too: a picture taken a second time */
const nebenbei = (text) => text.split(/\r?\n/).filter((z) => z.startsWith(WIEDERHOLT));

function laufen() {
  if (process.platform !== 'win32') { console.error('Die Proben laufen nur unter Windows.'); return 1; }
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'space-vor-dem-bau-'));
  let rot = 0;
  let laeufe = 0;
  for (const p of PROBEN) {
    for (const skala of p.skalen || SKALEN) {
      laeufe++;
      const ab = Date.now();
      const r = abwarten(process.execPath, [path.join(__dirname, 'nebenan.cjs'), '--sekunden', '110', path.join(__dirname, p.skript), ...(p.bilder ? [path.join(ordner, skala)] : []), skala], { encoding: 'utf8' });
      const text = `${r.stdout || ''}\n${r.stderr || ''}`;
      const grund = befund({ status: r.status, text });
      if (grund) rot++;
      console.log(`${grund ? 'ROT ' : 'grün'} ${p.name}, ${skala} % (${Math.round((Date.now() - ab) / 1000)} s)${[...nebenbei(text), grund || ''].filter(Boolean).map((z) => `\n${z}`).join('')}`);
    }
  }
  console.log(rot ? `${rot} von ${laeufe} Läufen rot: kein Paket bauen.` : 'Alles grün, das Paket kann gebaut werden.');
  return rot ? 1 : 0;
}

if (require.main === module) process.exit(laufen());
module.exports = { befund, nebenbei, PROBEN };
