// For the dry run of ein-lauf.cjs: a calculator made of paper behind the helper's interface. No window, nothing reads or
// touches the screen. It proves the run itself, not Windows.
const { HelferFehler } = require('../helfer');

const BILD = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

function papier() {
  let text = '';
  let lauf = 0;
  let gezeigt = null;
  let fenster = { id: '4242:1:1', programm: 'applicationframehost', x: 1000, y: 200, breite: 340, hoehe: 540 };
  const knopf = (id, name, y) => ({ id, rolle: 'knopf', name, drueckbar: true, setzbar: false, geschuetzt: false, zustand: null, x: fenster.x + 10, y: fenster.y + y, breite: 80, hoehe: 40 });
  return {
    anzeige: () => `Die Anzeige lautet ${text || 0}`,
    /** Where the person pointed is the calculator, and there lies «Ist gleich» */
    stelle(ort) { fenster = { ...fenster, id: ort.fenster }; gezeigt = ort; },
    unterDieInsel(r) { gezeigt = null; fenster = { ...fenster, x: r.x, y: r.y, breite: r.width, hoehe: r.height }; },
    beenden() { lauf++; },
    async ruf(befehl, a = {}) {
      const meiner = lauf;
      await warten(3);
      if (meiner !== lauf) throw new HelferFehler('gestoppt');
      switch (befehl) {
        case 'vorne': return fenster;
        case 'fenster': return [fenster];
        case 'baum': return { fenster, elemente: [{ ...knopf('g', 'Ist gleich', 480), ...(gezeigt && { x: gezeigt.x, y: gezeigt.y, breite: gezeigt.breite, hoehe: gezeigt.hoehe }) }, knopf('l', 'Löschen', 200)], gekuerzt: false };
        case 'bild': return { x: fenster.x, y: fenster.y, breite: fenster.breite, hoehe: fenster.hoehe, faktor: 1, mime: 'image/png', daten: BILD };
        case 'fokus': return { id: 'f', rolle: 'knopf', name: '', geschuetzt: false };
        case 'druecken': text = a.element === 'g' ? String(text.split('+').reduce((s, n) => s + Number(n), 0)) : ''; return true;
        case 'tippen':
          for (const c of a.text) { await warten(4); if (meiner !== lauf) throw new HelferFehler('gestoppt'); text += c; }
          return true;
        default: return true;
      }
    },
  };
}

module.exports = { papier };
