// The picker of «Bildschirm teilen» (teilen.js). No bridge: the shell calls `zeigen` and waits for `wahl`, which ends with
// { nr, ton }, 'einstellungen' or null. Names come from other programs and are only ever set as text.
const $ = (id) => document.getElementById(id);
const el = (art, klasse, ...kinder) => { const e = document.createElement(art); if (klasse) e.className = klasse; e.append(...kinder); return e; };
const bildVon = (adresse) => { const b = el('img'); b.alt = ''; b.src = adresse; return b; };

let fertig;
var wahl = new Promise((ja) => { fertig = ja; }); // read from outside

const TEXT = {
  wahl: ['Was möchtest du teilen?', 'Geteilt wird nur, was du hier wählst.'],
  recht: ['SPACE Engine darf den Bildschirm noch nicht aufnehmen', 'Schalte SPACE Engine in den Systemeinstellungen unter «Datenschutz & Sicherheit», «Bildschirmaufnahme» ein und starte SPACE Engine danach neu.'],
  fehler: ['Bildschirme und Fenster liessen sich nicht lesen', 'Schliesse dieses Fenster und versuche es nochmals.'],
};

function quelle({ nr, name, bild, symbol }) {
  const knopf = el('input');
  Object.assign(knopf, { type: 'radio', name: 'quelle', value: String(nr) });
  knopf.addEventListener('change', () => { $('ja').disabled = false; });
  return el('label', 'quelle', knopf,
    el('span', 'vorschau', bild ? bildVon(bild) : 'Keine Vorschau'),
    el('span', 'name', ...(symbol ? [bildVon(symbol)] : []), el('span', '', name || 'Ohne Titel')),
    el('span', 'haken'));
}

const gruppe = (titel, quellen) => (quellen.length ? [el('fieldset', '', el('legend', '', titel), el('div', 'reihe', ...quellen.map(quelle)))] : []);

/** Ends when all pictures stand, so the window comes up whole */
async function zeigen(d) {
  document.documentElement.dataset.theme = d.aussehen === 'liquid-glass' ? 'liquid-glass' : 'dark';
  [$('titel').textContent, $('satz').textContent] = TEXT[d.art];
  if (d.art !== 'wahl') {
    $('ja').hidden = d.art !== 'recht';
    $('ja').disabled = false;
    $('ja').textContent = 'Systemeinstellungen öffnen';
    $('nein').textContent = 'Schliessen';
    $('blatt').addEventListener('submit', (e) => { e.preventDefault(); fertig(d.art === 'recht' ? 'einstellungen' : null); });
    (d.art === 'recht' ? $('ja') : $('nein')).focus();
    return;
  }
  $('liste').append(...gruppe(d.schirme.length > 1 ? 'Bildschirme' : 'Bildschirm', d.schirme), ...gruppe('Fenster', d.fenster));
  $('liste').hidden = false;
  $('ton').hidden = !d.ton;
  $('blatt').addEventListener('submit', (e) => {
    e.preventDefault();
    const an = document.querySelector('input[name="quelle"]:checked');
    if (an) fertig({ nr: Number(an.value), ton: d.ton && $('ton-an').checked });
  });
  // The keyboard starts at the list; standing on one does not choose it
  document.querySelector('input[name="quelle"]').focus();
  await Promise.all([...document.images].map((b) => b.decode().catch(() => { /* stays empty */ })));
}

$('nein').addEventListener('click', () => fertig(null));
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') fertig(null); });
