// Downloads from the app (01.12.2026, «Protokoll als PDF liegt bei» opened an empty white window). Electron without a
// 'will-download' handler shows its own Save dialog, often behind the window, and a link with target="_blank" to a file
// left a raw, empty window behind. Now every download goes straight into «Downloads» (Chrome-style «Name (1).pdf» when
// taken), the taskbar shows the progress, and when it is done a PDF shows in the app's own PDF window; other files from
// the app's own addresses open with their default program (allowlist of dateien.js, without the old Office formats that
// can carry macros); everything else only shows in its folder. A window that only existed for the download closes.
// Pure apart from the injected callbacks; tested in herunterladen.test.js.

const path = require('path');
const { oeffnenErlaubt } = require('./dateien');

// Reserved device names: Windows opens the device, not a file («NUL.pdf», «con»)
const WINDOWS_GERAET = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
// Control and direction characters (U+202E can show «rechnung‮fdp.exe» as «rechnungexe.pdf»)
const UNSICHTBAR = /[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g;
const MAX_NAME = 180;

/** Name in the target folder: the file's own name, or «Name (1).ext», «Name (2).ext» … when taken (case-insensitive). */
function ablageName(name, vorhandene) {
  let basis = String(name || '').split(/[\\/]/).pop().replace(UNSICHTBAR, '').replace(/[<>:"|?*]/g, '_').replace(/[. ]+$/, '');
  if (WINDOWS_GERAET.test(basis)) basis = `_${basis}`;
  if (basis.length > MAX_NAME) {
    const ext = path.extname(basis).slice(0, 16);
    basis = basis.slice(0, MAX_NAME - ext.length).replace(/[. ]+$/, '') + ext;
  }
  basis = basis || 'Download';
  const belegt = new Set(vorhandene.map((n) => n.toLowerCase()));
  if (!belegt.has(basis.toLowerCase())) return basis;
  const ext = path.extname(basis);
  const stamm = ext ? basis.slice(0, -ext.length) : basis;
  for (let i = 1; ; i++) {
    const kandidat = `${stamm} (${i})${ext}`;
    if (!belegt.has(kandidat.toLowerCase())) return kandidat;
  }
}

// Old Office formats can carry macros: only shown in the folder, never opened by the app on its own
const NUR_ZEIGEN = new Set(['.doc', '.xls', '.ppt']);

/**
 * After a finished download: a PDF shows in the app's own PDF window (main.js pdfFenster: sandboxed viewer, on many PCs
 * the default PDF program is the browser); other allowlisted types open with their default program, but only when the
 * download came from the app's own address (`vonApp`); everything else shows in its folder.
 */
function nachDownload(name, vonApp = true) {
  const ext = path.extname(String(name)).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  return vonApp && oeffnenErlaubt(name) && !NUR_ZEIGEN.has(ext) ? 'oeffnen' : 'zeigen';
}

/**
 * Handler for session 'will-download'.
 * @param {object} o
 * @param {() => string} o.ordner             the Downloads folder (app.getPath('downloads'))
 * @param {(ordner: string) => string[]} o.vorhandene  names already in it
 * @param {(datei: string) => Promise<string>} o.oeffnen   shell.openPath ('' = ok)
 * @param {(datei: string) => void} o.zeigen            shell.showItemInFolder
 * @param {(url: string) => boolean} [o.vonApp]         the first address of the download is one of the app's (default: no)
 * @param {(datei: string) => void} [o.pdfZeigen]      shows a PDF in the app's own window
 * @param {(anteil: number) => void} [o.fortschritt]    taskbar progress, -1 = none
 * @param {(webContents: object) => void} [o.startFuer]  a download from this page started (keeps its hidden window)
 * @param {(webContents: object) => void} [o.fertigFuer] the download from this page is over (closes a window kept only for it)
 * @param {(zeile: string) => void} [o.log]
 */
function downloadWache(o) {
  const laufend = new Set();
  // Paths of running downloads: a double click must not give two downloads the same name (the file is not there yet)
  const vergeben = new Set();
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
  const versuchen = (fn, was) => {
    try { fn(); } catch (err) { if (o.log) o.log(`${was}: ${(err && err.message) || err}`); }
  };

  return function willDownload(_event, item, webContents) {
    const ordner = o.ordner();
    const imOrdner = [...o.vorhandene(ordner), ...[...vergeben].filter((p) => path.dirname(p) === path.join(ordner)).map((p) => path.basename(p))];
    const datei = path.join(ordner, ablageName(item.getFilename(), imOrdner));
    const kette = typeof item.getURLChain === 'function' ? item.getURLChain() : [];
    const vonApp = !!(o.vonApp && kette.length > 0 && o.vonApp(kette[0]));
    item.setSavePath(datei);
    vergeben.add(datei);
    laufend.add(item);
    melden();
    if (o.startFuer && webContents) versuchen(() => o.startFuer(webContents), 'startFuer');
    item.on('updated', melden);
    item.once('done', async (_e, zustand) => {
      laufend.delete(item);
      vergeben.delete(datei);
      melden();
      // Closed only now: the hidden window stays until the file is there, whatever Electron does with a closed page
      if (o.fertigFuer && webContents) versuchen(() => o.fertigFuer(webContents), 'fertigFuer');
      if (zustand !== 'completed') {
        if (o.log) o.log(`Download ${zustand}: ${path.basename(datei)}`);
        return;
      }
      let art = nachDownload(datei, vonApp);
      if (art === 'pdf') {
        if (o.pdfZeigen) {
          try { o.pdfZeigen(datei); return; } catch (err) { if (o.log) o.log(`PDF-Fenster ging nicht (${err.message})`); }
        }
        art = vonApp ? 'oeffnen' : 'zeigen';
      }
      if (art === 'oeffnen') {
        let fehler = '';
        try { fehler = await o.oeffnen(datei); } catch (err) { fehler = (err && err.message) || 'x'; }
        if (!fehler) return;
        if (o.log) o.log(`Öffnen ging nicht (${fehler}), zeige den Ordner`);
      }
      versuchen(() => o.zeigen(datei), 'zeigen');
    });
  };
}

module.exports = { ablageName, downloadWache, nachDownload };
