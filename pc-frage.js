// The person's own yes on this PC (security review 02.11.2026): before a bot opens something, once per folder before the
// bot may work in it (Scheibe 4), and once per computer before «Computer steuern» goes on. Runs in the main process, so a
// page cannot answer it, only someone at this computer can. One question at a time, the careful answer is the default, no
// answer within 55 s is a no. No parent window: the main window may be hidden in the tray.
const { WOLKE } = require('./insel/ui/fragen');

/** The web tool waits 90 s (WARTEN_BESTAETIGUNG_MS), a request can take up to 30 s to arrive: an unanswered question ends first, as a no. */
const PC_FRAGE_MS = 55_000;

/** `dialog`: Electron's; `name`: the app's name on the window */
function createPcFrage({ dialog, name, fristMs = PC_FRAGE_MS }) {
  let offen = false;
  return async function aufDiesemPcBestaetigen(frage) {
    if (offen) return false;
    offen = true;
    const abbruch = new AbortController();
    const zeit = setTimeout(() => abbruch.abort(), fristMs);
    try {
      const arbeit = frage.art === 'arbeit';
      const steuert = frage.art === 'steuern';
      const { response } = await dialog.showMessageBox({
        type: 'question',
        title: name,
        message: steuert ? 'Darf dein Bot diesen Computer steuern?' : arbeit
          ? `Darf ${name} in «${frage.name}» arbeiten?`
          : (frage.ordner ? 'Ein Bot möchte diesen Ordner auf diesem PC öffnen.' : 'Ein Bot möchte diese Datei auf diesem PC öffnen.'),
        detail: steuert ? ['Er klickt und tippt hier, du siehst jeden Schritt, und Esc stoppt ihn sofort.', ...(frage.wolke ? ['', WOLKE] : [])].join('\n') : arbeit
          ? [frage.ort, '', 'Der Bot legt Ordner an, verschiebt Dateien und schreibt neue Dateien. Gelöscht wird nichts. Jede Änderung lässt sich zurücknehmen.'].join('\n')
          : frage.ort,
        buttons: steuert ? ['Nicht jetzt', 'Einschalten'] : arbeit ? ['Nur lesen', 'Arbeiten lassen'] : ['Abbrechen', 'Öffnen'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        signal: abbruch.signal,
      });
      return response === 1;
    } finally {
      clearTimeout(zeit);
      offen = false;
    }
  };
}

module.exports = { createPcFrage };
