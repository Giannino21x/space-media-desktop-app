/* Files that lie at the island for the next question: how many, how big, and the sentences about them. Pure, for insel-ui.js
   and for anhang.test.js. The limits are those of the chat (web repo lib/chat/attachments.ts: MAX_ANHAENGE_PRO_NACHRICHT,
   MAX_ANHANG_BYTES), change both together. */
(() => {
  const HOECHSTENS = 20;
  const MAX_BYTES = 10 * 1024 * 1024;

  /** What the drop zone says: `zahl` files are over it (0: she opened the view herself) */
  function worte(bot, zahl) {
    const name = bot ? bot.name : 'SPACE Bot';
    if (!zahl) return { titel: `Datei für ${name}`, text: 'Zieh sie hierher oder wähle sie aus.' };
    return { titel: zahl > 1 ? `${zahl} Dateien für ${name}` : `Für ${name}`, text: 'Loslassen, dann fragst du dazu.' };
  }

  /**
   * New files beside those that lie there → { dazu, satz }: which of them are taken, and what to say about the others.
   * `ordner(datei)`: it is a folder, which arrives as a file nobody can read.
   */
  function annehmen(da, neue, ordner = () => false) {
    const saetze = [];
    const gut = [];
    for (const d of neue) {
      if (ordner(d)) saetze.push(`«${d.name}» ist ein Ordner. Zieh die Dateien darin hierher.`);
      else if (!d.size) saetze.push(`«${d.name}» ist leer.`);
      else if (d.size > MAX_BYTES) saetze.push(`«${d.name}» ist grösser als 10 MB.`);
      else gut.push(d);
    }
    const dazu = gut.slice(0, Math.max(0, HOECHSTENS - da));
    if (dazu.length < gut.length) saetze.push(`${da + dazu.length} von ${da + gut.length} liegen bereit. Mehr gehen nicht pro Frage.`);
    return { dazu, satz: saetze.length > 2 ? `${saetze.slice(0, 1)[0]} ${saetze.length - 1} weitere gingen auch nicht.` : saetze.join(' ') };
  }

  function groesse(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1).replace('.0', '')} MB`;
  }

  const api = { HOECHSTENS, MAX_BYTES, worte, annehmen, groesse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SpaceAnhang = api;
})();
