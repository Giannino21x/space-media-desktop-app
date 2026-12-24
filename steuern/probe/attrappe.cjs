// For ein-zug.cjs --trocken: a pretend calculator behind the helper's interface. No window appears, the key hook is a
// plain emitter, nothing reads or touches the screen. It proves the run itself, not Windows.
const { EventEmitter } = require('node:events');
const { HelferFehler } = require('../helfer');

const BILD = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

function einrichten({ BrowserWindow }) {
  // Windows of the host exist, but never appear
  const sichtbar = new WeakSet();
  BrowserWindow.prototype.showInactive = function () { sichtbar.add(this); };
  BrowserWindow.prototype.show = BrowserWindow.prototype.showInactive;
  BrowserWindow.prototype.hide = function () { sichtbar.delete(this); };
  BrowserWindow.prototype.isVisible = function () { return sichtbar.has(this); };
  const uIOhook = new EventEmitter();
  const pfad = require.resolve('../../insel/hook');
  require.cache[pfad] = { id: pfad, filename: pfad, loaded: true, exports: { hookNehmen: () => ({ uIOhook, loslassen() {} }) } };

  let text = '';
  let offen = false;
  const fenster = { id: '4242:1:1', programm: 'applicationframehost', x: 100, y: 100, breite: 400, hoehe: 600 };
  const knopf = (id, name, y) => ({ id, rolle: 'knopf', name, drueckbar: true, setzbar: false, geschuetzt: false, zustand: null, x: 110, y, breite: 80, hoehe: 40 });
  const elemente = [knopf('l', 'Löschen', 200), knopf('g', 'Ist gleich', 600)];

  function helfer() {
    let laeuft = false;
    let lauf = 0;
    return {
      get laeuft() { return laeuft; },
      beenden() { laeuft = false; lauf++; },
      async ruf(befehl, a = {}) {
        laeuft = true;
        const meiner = lauf;
        await warten(3);
        if (meiner !== lauf) throw new HelferFehler('gestoppt');
        if (befehl === 'vorne') return offen ? fenster : null;
        if (befehl === 'fenster') return offen ? [fenster] : [];
        if (befehl === 'baum') return { fenster, elemente, gekuerzt: false };
        if (befehl === 'bild') return { x: 100, y: 100, breite: 400, hoehe: 600, faktor: 1, mime: 'image/png', daten: BILD };
        if (befehl === 'fokus') return { id: 'f', rolle: 'knopf', name: '', geschuetzt: false };
        if (befehl === 'druecken') { text = a.element === 'g' ? String(text.split('+').reduce((s, n) => s + Number(n), 0)) : ''; return true; }
        if (befehl === 'taste') { uIOhook.emit('keydown', { keycode: 1 }); text = ''; return true; }
        if (befehl === 'tippen') {
          for (const c of a.text) { await warten(4); if (meiner !== lauf) throw new HelferFehler('gestoppt'); text += c; }
          return true;
        }
        return true;
      },
    };
  }
  return {
    helfer,
    rechner: {
      bauen() {},
      oeffnen() { offen = true; },
      ruf(was) { return was === 'lesen' ? `Die Anzeige lautet ${text || 0}` : was === 'suchen' && offen ? '4242' : ''; },
    },
  };
}

module.exports = { einrichten };
