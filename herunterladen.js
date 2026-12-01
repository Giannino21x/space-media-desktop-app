// Downloads from the app (01.12.2026, «Protokoll als PDF liegt bei» opened an empty white window). Electron without a
// 'will-download' handler shows its own Save dialog, often behind the window, and a link with target="_blank" to a file
// left a raw, empty window behind. Now every download goes straight into «Downloads» (Chrome-style «Name (1).pdf» when
// taken), the taskbar shows the progress, and when it is done a PDF shows in the app's own PDF window, other files open
// with their default program (allowlist of dateien.js) or, for any other type, shows in its folder. A window that only existed
// for the download closes. Pure apart from the injected callbacks; tested in herunterladen.test.js.

const path = require('path');
const { oeffnenErlaubt } = require('./dateien');

/** Name in the target folder: the file's own name, or «Name (1).ext», «Name (2).ext» … when taken (case-insensitive). */
function ablageName(name, vorhandene) {
  const basis = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '') || 'Download';
  const belegt = new Set(vorhandene.map((n) => n.toLowerCase()));
  if (!belegt.has(basis.toLowerCase())) return basis;
  const ext = path.extname(basis);
  const stamm = ext ? basis.slice(0, -ext.length) : basis;
  for (let i = 1; ; i++) {
    const kandidat = `${stamm} (${i})${ext}`;
    if (!belegt.has(kandidat.toLowerCase())) return kandidat;
  }
}

/**
 * After a finished download: a PDF shows in the app's own PDF window (main.js pdfFenster: on many PCs the default PDF
 * program is the browser), other allowlisted types open with their default program, everything else shows in its folder.
 */
function nachDownload(name) {
  if (path.extname(String(name)).toLowerCase() === '.pdf') return 'pdf';
  return oeffnenErlaubt(name) ? 'oeffnen' : 'zeigen';
}

/**
 * Handler for session 'will-download'.
 * @param {object} o
 * @param {() => string} o.ordner             the Downloads folder (app.getPath('downloads'))
 * @param {(ordner: string) => string[]} o.vorhandene  names already in it
 * @param {(datei: string) => Promise<string>} o.oeffnen   shell.openPath ('' = ok)
 * @param {(datei: string) => void} o.zeigen            shell.showItemInFolder
 * @param {(datei: string) => void} [o.pdfZeigen]      shows a PDF in the app's own window
 * @param {(anteil: number) => void} [o.fortschritt]    taskbar progress, -1 = none
 * @param {(webContents: object) => void} [o.fertigFuer] the download from this page is over (closes a window kept only for it)
 * @param {(zeile: string) => void} [o.log]
 */
function downloadWache(o) {
  const laufend = new Set();
  const melden = () => {
    if (!o.fortschritt) return;
    let gesamt = 0;
    let erhalten = 0;
    for (const item of laufend) {
      gesamt += item.getTotalBytes();
      erhalten += item.getReceivedBytes();
    }
    o.fortschritt(laufend.size === 0 ? -1 : gesamt > 0 ? Math.min(1, erhalten / gesamt) : 2);
  };

  return function willDownload(_event, item, webContents) {
    const ordner = o.ordner();
    const datei = path.join(ordner, ablageName(item.getFilename(), o.vorhandene(ordner)));
    item.setSavePath(datei);
    laufend.add(item);
    melden();
    item.on('updated', melden);
    item.once('done', async (_e, zustand) => {
      laufend.delete(item);
      melden();
      // Closed only now: the hidden window stays until the file is there, whatever Electron does with a closed page
      if (o.fertigFuer && webContents) o.fertigFuer(webContents);
      if (zustand !== 'completed') {
        if (o.log) o.log(`Download ${zustand}: ${path.basename(datei)}`);
        return;
      }
      const art = nachDownload(datei);
      if (art === 'pdf' && o.pdfZeigen) {
        try { o.pdfZeigen(datei); return; } catch (err) { if (o.log) o.log(`PDF-Fenster ging nicht (${err.message})`); }
      }
      if (art !== 'zeigen') {
        let fehler = '';
        try { fehler = await o.oeffnen(datei); } catch (err) { fehler = (err && err.message) || 'x'; }
        if (!fehler) return;
        if (o.log) o.log(`Öffnen ging nicht (${fehler}), zeige den Ordner`);
      }
      o.zeigen(datei);
    });
  };
}

module.exports = { ablageName, downloadWache, nachDownload };
