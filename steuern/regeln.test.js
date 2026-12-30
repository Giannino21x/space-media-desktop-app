const test = require('node:test');
const assert = require('node:assert/strict');
const { amPunkt, bisZumBlick, feldGesperrt, nummerieren, programmGesperrt, rueckfrage, schritteLesen, tasteLesen, wirkungAusName } = require('./regeln');

const el = (o) => ({ id: '1', rolle: 'knopf', name: 'OK', x: 0, y: 0, breite: 40, hoehe: 20, drueckbar: true, setzbar: false, geschuetzt: false, zustand: null, ...o });
const klick = (o = {}) => ({ art: 'klicken', nummer: 1, ...o });

test('Knöpfe mit Wirkung nach aussen: Rückfrage nach ihrem eigenen Namen', () => {
  for (const [name, art] of [
    ['Senden', 'senden'], ['Nachricht senden', 'senden'], ['Teilen', 'senden'], ['Veröffentlichen', 'senden'], ['Send now', 'senden'],
    ['Kostenpflichtig bestellen', 'zahlen'], ['Jetzt kaufen', 'zahlen'], ['Zur Kasse', 'zahlen'], ['Überweisen', 'zahlen'], ['Buy', 'zahlen'],
    ['Löschen', 'loeschen'], ['Nicht speichern', 'loeschen'], ['In den Papierkorb', 'loeschen'], ['Delete file', 'loeschen'],
    ['Umbenennen', 'verschieben'], ['Installieren', 'zustimmen'], ['Akzeptieren', 'zustimmen'],
  ]) assert.equal(rueckfrage(klick(), { element: el({ name }), programm: 'chrome' }), art, name);
});

test('ein gewöhnlicher Klick auf ein benanntes Element fragt nie', () => {
  for (const name of ['Speichern', 'Öffnen', 'Suchen', 'Datei', 'Bearbeiten', 'Format', 'Vier', 'Plus', 'Geteilt durch', 'Eingabe löschen', 'Gesendet', 'Bestellungen', 'Senden/Empfangen', 'Signatur', 'Sign in', 'Neue E-Mail', 'Kaufmann AG', 'Formatierung löschen', 'Buchungen']) {
    assert.equal(rueckfrage(klick(), { element: el({ name }), programm: 'chrome' }), null, name);
  }
});

// 30.12.2026: «Clear» on an English Windows was pressed without a question, «Löschen» was not
const LOESCHEN = {
  Deutsch: {
    knopf: ['Löschen', 'Alle löschen', 'Entfernen', 'Aus Liste entfernen', 'Leeren', 'Papierkorb leeren', 'Ordner entleeren', 'Verwerfen', 'Änderungen verwerfen', 'Zurücksetzen', 'Auf Werkseinstellungen', 'Formatieren', 'Deinstallieren', 'Nicht speichern', 'Bereinigen', 'Verschieben in den Papierkorb', 'Lo\u0308schen'],
    satz: ['Verlauf leeren?', 'Alle Einträge werden geleert.', 'Das kann nicht rückgängig gemacht werden.'],
    nicht: ['Leeres Dokument', 'Entfernung messen', 'Gelöschte Elemente'],
  },
  Englisch: {
    knopf: ['Clear', 'Clear all', 'Clear history', 'Delete', 'Delete forever', 'Remove', 'Remove from list', 'Discard', 'Discard changes', 'Erase', 'Erase disk', 'Reset', 'Reset to defaults', 'Wipe', 'Empty', 'Empty Recycle Bin', 'Move to Trash', 'Move to bin', 'Clean up', 'Purge', 'Revert', 'Uninstall', 'Don’t save', 'Close without saving'],
    satz: ['Clear browsing data?', 'Your settings will be reset.', 'This action cannot be undone.', "This can't be undone."],
    nicht: ['Nuclear', 'Clearance', 'Cancel', 'Close', 'Combine'],
  },
  Französisch: {
    knopf: ['Supprimer', 'Supprimer tout', 'Effacer', 'Enlever', 'Retirer', 'Vider', 'Vider la corbeille', 'Jeter', 'Réinitialiser', 'Désinstaller', 'Abandonner', 'Annuler les modifications', 'Ne pas enregistrer', 'Déplacer vers la corbeille', 'Formater', 'Supprimez', 'Re\u0301initialiser'],
    satz: ['Voulez-vous supprimer ce fichier ?', 'Le dossier sera supprimé.', 'Les modifications seront perdues.', 'Cette action est irréversible.'],
    nicht: ['Annuler', 'Enregistrer', 'Fermer', 'Vidéo'],
  },
  Italienisch: {
    knopf: ['Elimina', 'Eliminare', 'Cancella', 'Cancella tutto', 'Rimuovi', 'Svuota', 'Svuota cestino', 'Scarta', 'Scarta modifiche', 'Azzera', 'Reimposta', 'Ripristina', 'Disinstalla', 'Non salvare', 'Sposta nel cestino', 'Formatta'],
    satz: ['Vuoi eliminare il file?', 'La cartella verrà eliminata.', 'Le modifiche andranno perse.', 'Operazione irreversibile.'],
    nicht: ['Annulla', 'Salva', 'Chiudi', 'Apri'],
  },
};
for (const [sprache, { knopf, satz, nicht }] of Object.entries(LOESCHEN)) {
  test(`löschende Knöpfe fragen nach: ${sprache}`, () => {
    const frage = (name, o = {}) => rueckfrage(klick({ wirkung: 'keine' }), { element: el({ name, ...o }), programm: 'chrome' });
    for (const name of knopf) {
      for (const n of [name, name.toUpperCase(), `${name}…`]) assert.equal(frage(n), 'loeschen', n);
      for (const rolle of ['menue', 'link', 'haken']) assert.equal(frage(name, { rolle }), 'loeschen', `${rolle}: ${name}`);
    }
    // «OK» under such a sentence costs the same
    for (const text of satz) assert.equal(rueckfrage(klick({ wirkung: 'keine' }), { element: el({}), programm: 'chrome', umgebung: { titel: '', text, dialog: true, ganz: true } }), 'loeschen', text);
    for (const name of nicht) assert.equal(frage(name), null, name);
  });
}

test('Einträge, Felder und lange Links tragen Inhalt im Namen, keine Wirkung', () => {
  assert.equal(wirkungAusName('eintrag', 'Bitte Rechnung bezahlen und senden'), null);
  assert.equal(wirkungAusName('feld', 'Senden an'), null);
  assert.equal(wirkungAusName('link', 'Warum immer mehr Leute online kaufen und bestellen'), null);
  assert.equal(wirkungAusName('link', 'Jetzt kaufen und bis morgen gratis Versand erhalten'), 'zahlen');
});

test('das Modell kann eine Rückfrage auslösen, nie eine wegnehmen', () => {
  assert.equal(rueckfrage(klick({ wirkung: 'senden' }), { element: el({ name: 'Weiter' }) }), 'senden');
  assert.equal(rueckfrage(klick({ wirkung: 'keine' }), { element: el({ name: 'Senden' }) }), 'senden');
  assert.equal(rueckfrage(klick({ wirkung: 'senden' }), { element: el({ name: 'Bezahlen' }) }), 'zahlen');
});

test('sagt das Modell «keine», erkennt die Hülle die Wirkung selbst: am Knopf, an der Taste, am Programm', () => {
  const k = (name, programm = 'chrome', o = {}, e = {}) => rueckfrage(klick({ wirkung: 'keine', ...o }), { element: el({ name, ...e }), programm });
  const t = (taste, feld, programm) => rueckfrage({ art: 'taste', taste: tasteLesen(taste), wirkung: 'keine' }, { feld: el(feld), programm });
  // send, pay, delete, install, run: by the name of the control
  assert.equal(k('Senden'), 'senden');
  assert.equal(k('Jetzt bezahlen'), 'zahlen');
  assert.equal(k('Löschen'), 'loeschen');
  assert.equal(k('Installieren'), 'zustimmen');
  assert.equal(k('Als Administrator ausführen', 'explorer', {}, { rolle: 'menue' }), 'befehl');
  assert.equal(k('Ja'), 'zustimmen');
  // by the program and the control with the keyboard
  assert.equal(t('enter', { rolle: 'feld', name: '' }, 'windowsterminal'), 'befehl');
  assert.equal(t('enter', { rolle: 'feld', name: '' }, 'whatsapp'), 'senden');
  assert.equal(t('entf', { rolle: 'eintrag', name: 'Offerte.docx' }, 'explorer'), 'loeschen');
  assert.equal(t('enter', { rolle: 'feld', name: 'Adresse: C:' }, 'explorer'), 'befehl');
  assert.equal(t('enter', { rolle: 'eintrag', name: 'setup.exe' }, 'explorer'), 'befehl');
  assert.equal(t('enter', { rolle: 'feld', name: 'Suchfeld' }, 'searchhost'), 'befehl');
  assert.equal(k('setup.exe', 'explorer', { doppelt: true }, { rolle: 'eintrag' }), 'befehl');
  assert.equal(k('Text', 'windowsterminal', { rechts: true }, { rolle: 'feld' }), 'befehl');
  // a button nobody can name
  assert.equal(k(''), 'unbekannt');
  assert.equal(t('leertaste', { name: '' }, 'chrome'), 'unbekannt');
  assert.equal(rueckfrage(klick({ wirkung: 'keine' }), { element: null, programm: 'chrome' }), 'unbekannt');
});

test('ein neutrales Ja («OK», «Weiter») trägt die Wirkung des Fensters, in dem es steht', () => {
  const ok = (u, name = 'OK') => rueckfrage(klick({ wirkung: 'keine' }), { element: el({ name }), programm: 'chrome', umgebung: { titel: '', text: '', dialog: false, ganz: true, ...u } });
  for (const [text, art] of [
    ['Möchten Sie diese 3 Dateien endgültig löschen?', 'loeschen'], ['Alle Änderungen gehen verloren.', 'loeschen'], ['Die Datei wird gelöscht.', 'loeschen'],
    ['Ihre Karte wird mit CHF 49.00 belastet.', 'zahlen'], ['Die Einladung wird an 12 Personen gesendet.', 'senden'], ['Die Datei wird ersetzt.', 'verschieben'],
    ['Das Update wird jetzt installiert.', 'zustimmen'], ['Send this message?', 'senden'],
  ]) for (const name of ['OK', 'Weiter', 'Weiter >', 'Continue', 'Next', 'Fortfahren', 'Übernehmen', 'Apply']) assert.equal(ok({ text, dialog: true }, name), art, `${name}: ${text}`);
  assert.equal(ok({ titel: 'Datei löschen', text: 'Offerte.docx', dialog: true }), 'loeschen');
  // nothing about an effect: no question, in a dialog and in a window
  for (const text of ['Schritt 1 von 3', 'Zeilenabstand', 'Die Nachricht wurde gesendet.']) for (const dialog of [true, false]) assert.equal(ok({ text, dialog }), null, text);
  // unreadable: a dialog asks, an ordinary window does not, a missing answer asks
  assert.equal(ok({ titel: 'Hinweis', dialog: true }), 'unbekannt');
  assert.equal(ok({ text: 'Teil', dialog: true, ganz: false }), 'unbekannt');
  assert.equal(ok({}), null);
  assert.equal(rueckfrage(klick(), { element: el({ name: 'OK' }), programm: 'chrome' }), 'unbekannt');
  // the text around an ordinary button plays no part
  assert.equal(ok({ text: 'Alles löschen?', dialog: true }, 'Abbrechen'), null);
});

test('Enter in einem Textfeld zählt nur im Dialog wie der Standardknopf', () => {
  const enter = (umgebung, feld = {}, taste = 'enter') => rueckfrage({ art: 'taste', taste: { name: taste }, wirkung: 'keine' }, { feld: el({ rolle: 'feld', name: 'Name', ...feld }), programm: 'chrome', umgebung });
  const u = (text, dialog, ganz = true) => ({ titel: '', text, dialog, ganz });
  assert.equal(enter(u('Der Ordner wird gelöscht.', true)), 'loeschen');
  assert.equal(enter(u('', true)), 'unbekannt');
  assert.equal(enter(u('Teil', true, false)), 'unbekannt');
  assert.equal(enter(u('Neuer Name', true)), null);
  // an ordinary window: search field, address bar, form of a page
  for (const name of ['Suchen', 'Adress- und Suchleiste', 'Vorname']) assert.equal(enter(u('Alles löschen', false), { name }), null, name);
  assert.equal(enter(u('Der Ordner wird gelöscht.', true), {}, 'leertaste'), null);
});

test('«unbekannt» ist eng: Felder, Einträge und Zeichenflächen fragen nicht, Ordner und Dokumente öffnen auch nicht', () => {
  assert.equal(rueckfrage(klick(), { element: el({ rolle: 'feld', name: '' }), programm: 'whatsapp' }), null);
  assert.equal(rueckfrage(klick(), { element: el({ rolle: 'eintrag', name: '' }), programm: 'excel' }), null);
  assert.equal(rueckfrage(klick(), { element: null, programm: 'mspaint' }), null);
  assert.equal(rueckfrage(klick({ doppelt: true }), { element: el({ rolle: 'eintrag', name: 'Offerte.docx' }), programm: 'explorer' }), null);
  assert.equal(rueckfrage({ art: 'taste', taste: tasteLesen('enter') }, { feld: el({ rolle: 'eintrag', name: 'Projekte' }), programm: 'explorer' }), null);
});

test('Enter sendet in Nachrichten-Apps, führt im Terminal aus und fragt sonst nicht', () => {
  const taste = (t) => ({ art: 'taste', taste: tasteLesen(t) });
  const feld = el({ rolle: 'feld', name: '' });
  assert.equal(rueckfrage(taste('enter'), { feld, programm: 'whatsapp' }), 'senden');
  assert.equal(rueckfrage(taste('enter'), { feld, programm: 'windowsterminal' }), 'befehl');
  assert.equal(rueckfrage(taste('enter'), { feld: el({ rolle: 'feld', name: 'Nachricht schreiben' }), programm: 'chrome' }), 'senden');
  assert.equal(rueckfrage(taste('enter'), { feld: el({ rolle: 'feld', name: 'Suchen' }), programm: 'chrome' }), null);
  assert.equal(rueckfrage(taste('enter'), { feld: el({ name: 'Senden' }), programm: 'chrome' }), 'senden');
  assert.equal(rueckfrage(taste('strg+enter'), { feld, programm: 'outlook' }), 'senden');
  assert.equal(rueckfrage(taste('entf'), { feld, programm: 'explorer' }), 'loeschen');
  assert.equal(rueckfrage(taste('entf'), { feld, programm: 'winword' }), null);
  assert.equal(rueckfrage(taste('strg+v'), { feld, programm: 'powershell' }), 'befehl');
  assert.equal(rueckfrage(taste('strg+s'), { feld, programm: 'winword' }), null);
});

test('Passwort- und Zahlungsfelder sind gesperrt, auch ohne Kennzeichen von Windows', () => {
  for (const name of ['Passwort', 'Password', 'Kartennummer', 'CVC', 'Gültig bis', 'IBAN', 'PIN', 'Bestätigungscode', 'Card number']) assert.equal(feldGesperrt(el({ rolle: 'feld', name })), true, name);
  assert.equal(feldGesperrt(el({ rolle: 'feld', name: '', geschuetzt: true })), true);
  for (const name of ['Suchen', 'Betreff', 'Name', 'Ping', 'Tante', 'Spinat']) assert.equal(feldGesperrt(el({ rolle: 'feld', name })), false, name);
  assert.equal(programmGesperrt('1Password'), true);
  assert.equal(programmGesperrt('chrome'), false);
});

test('Tasten: Reihenfolge egal, Windows-Taste und Unsinn nicht', () => {
  assert.deepEqual(tasteLesen('Umschalt + Strg + D'), { name: 'strg+umschalt+d', codes: [17, 16, 68] });
  assert.equal(tasteLesen('Shift+Ctrl+D').name, 'strg+umschalt+d');
  assert.equal(tasteLesen('Return').name, 'enter');
  for (const t of ['win+r', 'meta', 'strg', 'strg++a', 'a+b', '', 'strg+strg+a', null]) assert.equal(tasteLesen(t), null, String(t));
});

test('Schritte: alles oder nichts', () => {
  assert.equal(schritteLesen([{ art: 'oeffnen', app: 'Taschenrechner' }, { art: 'tippen', text: '2+2' }]).schritte.length, 2);
  assert.match(schritteLesen([{ art: 'oeffnen', app: 'calc.exe & del' }]).fehler, /kenne ich nicht/);
  assert.match(schritteLesen([{ art: 'klicken' }]).fehler, /nummer/);
  assert.match(schritteLesen(Array(9).fill({ art: 'taste', taste: 'tab' })).fehler, /Höchstens 8/);
  assert.match(schritteLesen([{ art: 'tippen', text: 'a\u0003' }]).fehler, /Steuerzeichen/);
  assert.match(schritteLesen([{ art: 'taste', taste: 'tab', wirkung: 'harmlos' }]).fehler, /wirkung/);
  assert.match(schritteLesen([{ art: 'befehl', text: 'x' }]).fehler, /art ist/);
  assert.match(schritteLesen([{ art: 'oeffnen', app: 'constructor' }]).fehler, /kenne ich nicht/);
});

test('eine Nummer nach einer Änderung wartet auf das nächste Bild', () => {
  const lies = (l) => bisZumBlick(schritteLesen(l).schritte);
  assert.equal(lies([{ art: 'klicken', nummer: 1 }, { art: 'klicken', nummer: 2 }]).spaeter, 1);
  assert.equal(lies([{ art: 'klicken', nummer: 1 }, { art: 'tippen', text: 'x' }, { art: 'taste', taste: 'enter' }]).spaeter, 0);
  assert.equal(lies([{ art: 'zeigen', nummer: 1, text: 'hier' }, { art: 'klicken', nummer: 1 }]).spaeter, 0);
  assert.equal(lies([{ art: 'oeffnen', app: 'editor' }, { art: 'tippen', text: 'x', nummer: 3 }]).jetzt.length, 1);
});

test('Nummern: Lesereihenfolge, eine pro Stelle, das benannte Element gewinnt', () => {
  const n = nummerieren([
    el({ id: 'c', name: 'Drei', x: 0, y: 100 }), el({ id: 'b', name: 'Zwei', x: 60, y: 2 }), el({ id: 'a', name: 'Eins', x: 0, y: 0 }),
    el({ id: 'd', name: '', x: 0, y: 200 }), el({ id: 'e', name: 'Vier', x: 0, y: 200 }), el({ id: 'f', name: '', drueckbar: false, rolle: 'eintrag', y: 300 }),
  ]);
  assert.deepEqual(n.map((e) => [e.nummer, e.element.id]), [[1, 'a'], [2, 'b'], [3, 'c'], [4, 'e']]);
  assert.equal(nummerieren(Array.from({ length: 200 }, (_, i) => el({ id: String(i), y: i * 30 }))).length, 80);
});

test('am Punkt: das kleinste Element', () => {
  const gross = el({ id: 'g', breite: 500, hoehe: 500 });
  const klein = el({ id: 'k', x: 10, y: 10 });
  assert.equal(amPunkt([gross, klein], 20, 20).id, 'k');
  assert.equal(amPunkt([gross, klein], 400, 400).id, 'g');
  assert.equal(amPunkt([klein], 400, 400), null);
});
