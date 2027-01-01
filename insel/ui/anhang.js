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
      else if (d.size > MAX_BYTES) saetze.push(`«${d.name}» ist zu gross (${groesse(d.size)}), höchstens 10 MB gehen.`);
      else gut.push(d);
    }
    const dazu = gut.slice(0, Math.max(0, HOECHSTENS - da));
    if (dazu.length < gut.length) saetze.push(`${da + dazu.length} von ${da + gut.length} liegen bereit. Mehr gehen nicht pro Frage.`);
    return { dazu, satz: saetze.length > 2 ? `${saetze.slice(0, 1)[0]} ${saetze.length - 1} weitere gingen auch nicht.` : saetze.join(' ') };
  }

  function groesse(bytes) {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    // Just over the limit must not read «10 MB»
    const mb = bytes / 1024 / 1024;
    return `${(bytes > MAX_BYTES ? Math.max(10.1, mb) : mb).toFixed(1).replace('.0', '')} MB`;
  }

  /** From four files on the first two and how many more there are; `offen`: she wants to see all */
  function auswahl(dateien, offen) {
    return offen || dateien.length < 4 ? { zeigt: dateien, mehr: 0 } : { zeigt: dateien.slice(0, 2), mehr: dateien.length - 2 };
  }

  /** The files of a mail from here, together: its request holds 4.5 MB and carries them a third larger */
  const MAIL_BYTES = 3 * 1024 * 1024;

  /** One file as it stands above the question and, after sending, below it; `mehr`: the one that stands for the others,
   *  `liest`: it is still being read */
  function kapsel(name, mehr, liest) {
    const el = document.createElement('span');
    el.className = mehr ? 'anhang mehr' : 'anhang';
    if (mehr) { el.textContent = name; return el; }
    el.innerHTML = `${window.SpaceSymbole.datei}<b></b>${liest ? '<i>liest</i>' : ''}`;
    el.querySelector('b').textContent = name;
    return el;
  }

  const api = { HOECHSTENS, MAX_BYTES, MAIL_BYTES, worte, annehmen, groesse, auswahl, kapsel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SpaceAnhang = api;
})();
