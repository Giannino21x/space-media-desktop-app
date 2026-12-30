// Rules of «Computer steuern»: what a step may be, when the person is asked, what the bot never does. Pure, no I/O.
// Which words make a button cost something follows Opensky's app/controls/cost.js (MIT, LIZENZEN-DRITTE.md).

const MAX_SCHRITTE = 8;
const MAX_TEXT = 4000;
const WIRKUNGEN = ['keine', 'zahlen', 'loeschen', 'befehl', 'senden', 'verschieben', 'zustimmen'];
// The first match wins: asked about under its most expensive reading
const REIHENFOLGE = ['zahlen', 'loeschen', 'befehl', 'senden', 'verschieben', 'zustimmen', 'unbekannt'];

// ---- what stands on a button ----

const WORTE = {
  zahlen: [
    '(?:be)?zahlen', '(?:jetzt |kostenpflichtig |zahlungspflichtig )?(?:kaufen|bestellen|buchen)', 'überweis(?:en|ung) (?:ausführen|freigeben|senden|bestätigen)', 'überweisen',
    'zur kasse', 'abonnieren', 'spenden', 'reservieren', 'zahlung (?:ausführen|freigeben|bestätigen)',
    'pay', 'pay now', 'buy', 'purchase', 'check ?out', 'subscribe', 'donate', 'transfer', 'withdraw', 'book now', 'reserve', '(?:place|complete|submit|confirm) (?:your |my )?(?:order|booking|payment|purchase)',
    'payer', 'acheter', 'commander', 'paga', 'acquista',
  ],
  loeschen: [
    // Better one question too many (Chief 30.12.2026: «Clear» was not asked about on an English Windows)
    '(?:aus|weg)?lösch(?:en|e|t|ung)', 'entfern(?:en|e)', '(?:ent|aus)?leeren', 'verwerfen', 'wegwerfen', 'deinstallieren', '(?:nicht|ohne(?: zu)?) speichern', 'papierkorb', 'zurücksetzen', 'zurückstellen', 'formatieren', 'vernichten', 'bereinigen', 'aufräumen', 'werkseinstellungen',
    'delet(?:e|es|ing|ion)', 'remov(?:e|es|ing|al)', 'eras(?:e|es|ing)', 'discard', 'clear', 'uninstall', 'wipe', 'purge', 'destroy', 'shred', 'revert', '(?:don[’\']?t|do not|without) sav(?:e|ing)', 'trash', '(?:to (?:the )?|recycle )bin', '(?:factory )?reset', 'restore defaults', 'start over', 'throw away', 'format (?:disk|drive|card)',
    'supprim(?:er|ez|e)', 'effac(?:er|ez|e)', 'enlev(?:er|ez)', 'retir(?:er|ez)', 'vid(?:er|ez)', 'jet(?:er|ez)', 'réinitialis(?:er|ez)', 'désinstall(?:er|ez)', 'détrui(?:re|sez)', 'purg(?:er|ez)', 'abandonn(?:er|ez)', 'formater', 'corbeille', 'ne pas (?:enregistrer|sauvegarder)', 'sans enregistrer', 'annuler les modifications',
    'elimin(?:a|are)', 'cancell(?:a|are)', 'rimuov(?:i|ere)', 'svuot(?:a|are)', 'scart(?:a|are)', 'azzer(?:a|are)', 'reimpost(?:a|are)', 'ripristin(?:a|are)', 'disinstall(?:a|are)', 'distrugg(?:i|ere)', 'togli(?:ere)?', 'getta(?:re)?', 'formatta(?:re)?', 'cestino', 'non salvare', 'senza salvare', 'annulla le modifiche',
  ],
  befehl: ['ausführen', 'run', 'execute', 'exécuter', 'esegui'],
  senden: [
    'senden', 'absenden', 'abschicken', 'einreichen', 'veröffentlichen', 'posten', 'teilen', 'freigeben', 'einladen', 'übermitteln',
    'send', 'post', 'publish', 'share', 'submit', 'tweet', 'invite', 'envoyer', 'publier', 'partager', 'invia', 'pubblica', 'condividi',
  ],
  verschieben: ['verschieben', 'umbenennen', 'ersetzen', 'überschreiben', 'move', 'rename', 'replace', 'overwrite', 'déplacer', 'renommer', 'sposta', 'rinomina'],
  zustimmen: [
    'installieren', 'zustimmen', 'ich stimme zu', 'akzeptieren', 'zulassen', 'erlauben', 'genehmigen', 'unterschreiben', 'signieren', 'autorisieren',
    'install', 'allow', 'authori[sz]e', 'approve', 'grant', 'sign', 'deploy', 'merge', 'i agree', 'accept', 'accepter', 'accetta', 'installer', 'installa',
  ],
};
const muster = (worte) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${worte.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
const MUSTER = Object.entries(WORTE).map(([art, worte]) => [art, muster(worte)]);
// On a button they clear something away, in the text of a window they mostly do not
const NUR_AM_KNOPF = muster(['empty', 'clean(?: ?up)?']);
// Sound like it, but only open a page, sort a list, fetch mail or divide numbers
// The yes of a dialog
const JA = /^(?:ja|yes|bestätigen|confirm|oui|sì)$/i;
// Says nothing by itself: what it sets off stands beside it, so the shell reads that first (`umgebung`, Chief 24.12.2026)
const NEUTRAL = /^(?:ok|okay|weiter|continue|next|fortfahren|übernehmen|apply)[\s>›»→.…]*$/i;
// In a sentence the effect also stands as «… werden gelöscht»; what is already done («wurde gesendet») is none
const SATZ_WIRKUNG = [
  ['zahlen', /(?:wird|werden|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:belastet|abgebucht|bezahlt|überwiesen|bestellt|charged|paid)/iu],
  ['loeschen', /(?:wird|werden|geht|gehen|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:gelöscht|entfernt|geleert|verworfen|verloren|zurückgesetzt|formatiert|deinstalliert|deleted|removed|discarded|cleared|emptied|lost|erased|reset)/iu],
  ['loeschen', /(?:sera|seront|sarà|saranno|verrà|verranno|andrà|andranno)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:supprimé|effacé|perdu|retiré|vidé|réinitialisé|eliminat|cancellat|rimoss|pers[oaie](?![\p{L}])|svuotat|reimpostat)/iu],
  ['loeschen', /nicht (?:mehr )?(?:rückgängig|widerrufen)|(?:cannot|can[’']?t|can not) be undone|irr[eé]versi|(?:ne (?:peut|pourra) pas être|non (?:può|potrà) essere) annul/iu],
  ['befehl', /(?:wird|werden|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:ausgeführt|executed)/iu],
  ['senden', /(?:wird|werden|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:gesendet|verschickt|veröffentlicht|geteilt|freigegeben|sent|published|shared)/iu],
  ['verschieben', /(?:wird|werden|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:überschrieben|ersetzt|verschoben|overwritten|replaced|moved)/iu],
  ['zustimmen', /(?:wird|werden|will be)(?![\p{L}])(?:[^.!?\n]|[.](?=\S)){0,80}(?:installiert|installed)/iu],
];
const HARMLOS = /^(?:senden[ /]+empfangen|senden und empfangen|send[ /]+receive|(?:geteilt|teilen|dividieren) durch|eingabe löschen|filter (?:löschen|entfernen|zurücksetzen)|formatierung? (?:löschen|entfernen)|zoom zurücksetzen|reset zoom|signatur$|sign in|order (?:by|history))/i;
// A list row, a field or a tab carries content as its name («Bitte senden», subject of a mail), not what a click does
const ROLLEN_MIT_WIRKUNG = new Set(['knopf', 'link', 'menue', 'haken']);

/** What a click on this control costs by its own name, or null. */
function wirkungAusName(rolle, roh) {
  const name = typeof roh === 'string' ? roh.normalize('NFC') : ''; // «ö» may come as two characters
  if (!name || !ROLLEN_MIT_WIRKUNG.has(rolle) || HARMLOS.test(name)) return null;
  if (rolle === 'knopf' && JA.test(name.trim())) return 'zustimmen';
  // A long link is a headline: only its first words say what it does
  const text = rolle === 'link' && name.split(/\s+/).length > 5 ? name.split(/\s+/).slice(0, 2).join(' ') : name;
  for (const [art, m] of MUSTER) if (m.test(text)) return art;
  return NUR_AM_KNOPF.test(text) ? 'loeschen' : null;
}

/** A button whose name says nothing: before it is pressed the shell reads the text around it. */
const neutralesJa = (e) => !!e && (e.rolle === 'knopf' || e.rolle === 'link') && NEUTRAL.test(String(e.name || '').trim());

/** Enter in a text field presses the default button of a dialog. Whether it stands in one, the helper says. */
const enterImFeld = (schritt, feld) => schritt.art === 'taste' && schritt.taste.name === 'enter' && !!feld && feld.rolle === 'feld';

/**
 * What a neutral button sets off, from the window around it: { titel, text, dialog, ganz } of the helper. Its most expensive
 * reading, «unbekannt» for a dialog that cannot be read (or nothing was handed over), else null. The text stays in here.
 */
function wirkungAusUmgebung(u) {
  if (!u || typeof u !== 'object') return 'unbekannt';
  const text = `${u.titel || ''}\n${u.text || ''}`.normalize('NFC');
  const funde = [...MUSTER, ...SATZ_WIRKUNG].filter(([, m]) => m.test(text)).map(([art]) => art);
  const art = REIHENFOLGE.find((a) => funde.includes(a));
  if (art) return art;
  return u.dialog && (!String(u.text || '').trim() || u.ganz === false) ? 'unbekannt' : null;
}

// ---- programs (process name without .exe) ----

const TERMINALS = /^(?:cmd|powershell|pwsh|conhost|openconsole|windowsterminal|wsl|bash|mintty|putty|wezterm(?:-gui)?|alacritty|kitty|warp|code|cursor|windsurf|zed|idea64|pycharm64|webstorm64|orca)$/i;
const NACHRICHTEN = /^(?:whatsapp(?:\.root)?|telegram|signal|slack|discord|(?:ms-?)?teams|threema(?:web)?|skype|zoom|messenger|element)$/i;
const MAIL = /^(?:outlook|olk|thunderbird|hxoutlook)$/i;
const DATEIEN = /^explorer$/i;
// A right click pastes here, and a pasted line break runs
const KONSOLEN = /^(?:cmd|powershell|pwsh|conhost|openconsole|windowsterminal|wsl|bash|mintty|putty)$/i;
const STARTMENUE = /^(?:searchhost|searchapp|startmenuexperiencehost)$/i;
const PROGRAMMDATEI = /\.(?:exe|msi|msix|appx|bat|cmd|com|ps1|vbs|vbe|js|jse|wsf|hta|scr|reg|lnk)$/i;
// Drawn surfaces without controls, where a click only draws
const ZEICHENFLAECHEN = /^mspaint$/i;
// Never seen, never touched: password safes and the system's own questions
const GESPERRT = /^(?:1password|bitwarden|keepass(?:xc)?|lastpass|dashlane|enpass|protonpass|credentialuibroker|consent|lockapp|logonui|securityhealth(?:host|systray|ui))$/i;

const programmGesperrt = (programm) => GESPERRT.test(String(programm || ''));

// ---- fields the bot never fills ----

const FELD_GESPERRT = new RegExp([
  'pass(?:wor[dt]|wort|code|phrase)', 'kennwort', 'mot de passe', '(?<![\\p{L}])(?:pin|tan|puk|otp|cvc|cvv|iban)(?![\\p{L}])', 'prüf(?:ziffer|nummer)', 'sicherheits(?:code|nummer)',
  'security[-_ ]?code', 'bestätigungs?code', 'verification[-_ ]?code', '(?:kredit|debit)?karten(?:nummer|inhaber)', 'card[-_ ]?(?:number|num|no(?![\\p{L}])|holder)', '(?<![\\p{L}])cc[-_ ]?(?:number|num|csc|cvc|exp|name)', 'numéro de carte',
  'gültig bis', 'ablauf(?:datum)?', 'expir(?:y|ation)', 'konto(?:nummer|inhaber)', 'account[-_ ]?number', 'secret', 'api[-_ ]?key', 'seed phrase', 'wiederherstellungs(?:schlüssel|code)', 'recovery (?:key|code)',
].join('|'), 'iu');

/** The same words for the helper, which blackens such fields in what the person shows (`gezeigtes`) */
const FELD_MUSTER = FELD_GESPERRT.source;

/** Password and payment fields: never, not even with a yes. */
const feldGesperrt = (feld) => !!feld && (!!feld.geschuetzt || FELD_GESPERRT.test(String(feld.name || '')));

// ---- keys ----

const TASTEN = {
  enter: 13, tab: 9, leertaste: 32, escape: 27, ruecktaste: 8, entfernen: 46, links: 37, oben: 38, rechts: 39, unten: 40, pos1: 36, ende: 35, bildhoch: 33, bildrunter: 34,
  strg: 17, umschalt: 16, alt: 18, plus: 107, minus: 109, '-': 189, ',': 188, '.': 190,
};
for (let i = 0; i < 26; i++) TASTEN[String.fromCharCode(97 + i)] = 65 + i;
for (let i = 0; i < 10; i++) TASTEN[i] = 48 + i;
for (let i = 1; i <= 12; i++) TASTEN[`f${i}`] = 111 + i;
const GLEICH = {
  return: 'enter', eingabe: 'enter', eingabetaste: 'enter', space: 'leertaste', esc: 'escape', backspace: 'ruecktaste', 'rücktaste': 'ruecktaste', delete: 'entfernen', del: 'entfernen', entf: 'entfernen',
  left: 'links', right: 'rechts', up: 'oben', down: 'unten', home: 'pos1', end: 'ende', pageup: 'bildhoch', pagedown: 'bildrunter', 'bild auf': 'bildhoch', 'bild ab': 'bildrunter',
  ctrl: 'strg', control: 'strg', primary: 'strg', shift: 'umschalt',
};
const HALTEND = ['strg', 'umschalt', 'alt'];

/** «Strg+S» → { name: 'strg+s', codes: [17, 83] }; null = not a key we send (no Windows key: it opens the system itself). */
function tasteLesen(text) {
  if (typeof text !== 'string' || text.length > 40) return null;
  const teile = text.toLowerCase().split('+').map((t) => t.trim()).map((t) => (Object.hasOwn(GLEICH, t) ? GLEICH[t] : t));
  if (!teile.length || teile.length > 4 || teile.some((t) => !Object.hasOwn(TASTEN, t))) return null;
  const letzte = teile.pop();
  if (HALTEND.includes(letzte) || teile.some((t) => !HALTEND.includes(t)) || new Set(teile).size !== teile.length) return null;
  // One spelling per chord: the order of the held keys never skips a question
  const halten = HALTEND.filter((t) => teile.includes(t));
  return { name: [...halten, letzte].join('+'), codes: [...halten, letzte].map((t) => TASTEN[t]) };
}

const NACHRICHTEN_FELD = /nachricht|message|kommentar|comment|chat|antwort(?:en)?|reply|beitrag/i;

function wirkungDerTaste(name, programm, feld) {
  if (name === 'enter' || name === 'leertaste') {
    if (feld && !feld.name && ROLLEN_MIT_WIRKUNG.has(feld.rolle)) return 'unbekannt';
    if (name === 'leertaste') return feld && feld.rolle !== 'feld' ? wirkungAusName(feld.rolle, feld.name) : null;
    if (TERMINALS.test(programm) || STARTMENUE.test(programm)) return 'befehl';
    // The address bar of the Explorer and its «Ausführen» box take a command, a program in the list starts
    if (DATEIEN.test(programm) && feld && (feld.rolle === 'feld' ? /adress|öffnen|open/i.test(feld.name || '') : PROGRAMMDATEI.test(feld.name || ''))) return 'befehl';
    if (NACHRICHTEN.test(programm)) return 'senden';
    if (feld && feld.rolle === 'feld' && NACHRICHTEN_FELD.test(feld.name || '') && !MAIL.test(programm)) return 'senden';
    return feld ? wirkungAusName(feld.rolle, feld.name) : null;
  }
  if (name === 'strg+enter') return 'senden';
  if (name === 'strg+umschalt+d' && MAIL.test(programm)) return 'senden';
  if (/(?:^|\+)entfernen$/.test(name) && (DATEIEN.test(programm) || MAIL.test(programm) || name === 'umschalt+entfernen')) return 'loeschen';
  if (name === 'strg+d' && (DATEIEN.test(programm) || MAIL.test(programm))) return 'loeschen';
  // A pasted line break runs the command before it
  if (/^strg\+(?:umschalt\+)?v$/.test(name) && TERMINALS.test(programm)) return 'befehl';
  return null;
}

/** The control this step sets off, or null */
const gedrueckt = (schritt, element, feld) => (schritt.art === 'klicken' ? element
  : schritt.art === 'taste' && (schritt.taste.name === 'enter' || schritt.taste.name === 'leertaste') ? feld : null);

/**
 * Why the person is asked before this step, or null. The shell decides by itself, from the control (name, role) and the
 * program; what the model declares (`wirkung`) can add a question, never take one away (Chief 24.12.2026). «unbekannt» is
 * narrow: a button without a name, or a place where no control can be read. A click on a named ordinary control never asks.
 * @param schritt   a step of schritteLesen
 * @param ort.element   the control the step presses, if one is there
 * @param ort.feld      the control with the keyboard (keys)
 * @param ort.programm  process name of the window
 * @param ort.umgebung  the text around a neutral button (neutralesJa) or around the field Enter goes to (enterImFeld)
 */
function rueckfrage(schritt, { element = null, feld = null, programm = '', umgebung = null } = {}) {
  const funde = [];
  if (schritt.wirkung && schritt.wirkung !== 'keine') funde.push(schritt.wirkung);
  if (schritt.art === 'klicken') {
    if (element && element.name) funde.push(wirkungAusName(element.rolle, element.name));
    else if (element ? ROLLEN_MIT_WIRKUNG.has(element.rolle) : !ZEICHENFLAECHEN.test(programm)) funde.push('unbekannt');
    if (schritt.rechts && KONSOLEN.test(programm)) funde.push('befehl');
    if (schritt.doppelt && DATEIEN.test(programm) && element && PROGRAMMDATEI.test(element.name || '')) funde.push('befehl');
  }
  if (schritt.art === 'taste') funde.push(wirkungDerTaste(schritt.taste.name, programm, feld));
  if (neutralesJa(gedrueckt(schritt, element, feld))) funde.push(wirkungAusUmgebung(umgebung));
  if (enterImFeld(schritt, feld) && umgebung && umgebung.dialog) funde.push(wirkungAusUmgebung(umgebung));
  return REIHENFOLGE.find((art) => funde.includes(art)) || null;
}

// ---- the steps of one call ----

const APPS = {
  rechner: { ziel: 'calc.exe', programme: ['calculatorapp', 'applicationframehost', 'calc', 'win32calc'] },
  editor: { ziel: 'notepad.exe', programme: ['notepad'] },
  explorer: { ziel: 'explorer.exe', programme: ['explorer'] },
  browser: { ziel: 'https://www.google.ch', programme: null },
  einstellungen: { ziel: 'ms-settings:', programme: ['systemsettings', 'applicationframehost'] },
  kalender: { ziel: 'outlookcal:', programme: null },
  paint: { ziel: 'mspaint.exe', programme: ['mspaint'] },
  word: { ziel: 'winword.exe', programme: ['winword'] },
  excel: { ziel: 'excel.exe', programme: ['excel'] },
  powerpoint: { ziel: 'powerpnt.exe', programme: ['powerpnt'] },
  outlook: { ziel: 'outlook.exe', programme: ['outlook', 'olk'] },
  teams: { ziel: 'msteams:', programme: ['ms-teams', 'teams'] },
  chrome: { ziel: 'chrome.exe', programme: ['chrome'] },
  edge: { ziel: 'msedge.exe', programme: ['msedge'] },
  spotify: { ziel: 'spotify:', programme: ['spotify'] },
};
const APP_GLEICH = {
  taschenrechner: 'rechner', calculator: 'rechner', notepad: 'editor', notizblock: 'editor', dateien: 'explorer', 'datei-explorer': 'explorer', settings: 'einstellungen', calendar: 'kalender',
  'microsoft word': 'word', 'microsoft excel': 'excel', 'microsoft teams': 'teams', 'google chrome': 'chrome', 'microsoft edge': 'edge',
};
function appFinden(name) {
  const n = String(name || '').trim().toLowerCase();
  const k = Object.hasOwn(APP_GLEICH, n) ? APP_GLEICH[n] : n;
  return Object.hasOwn(APPS, k) ? { name: k, ...APPS[k] } : null;
}

const ganz = (v) => Number.isInteger(v);
const anteil = (v) => Number.isFinite(v) && v >= 0;

/** The steps as the model sent them → checked steps, all or nothing: { schritte } or { fehler } (a sentence for the bot). */
function schritteLesen(roh) {
  if (!Array.isArray(roh) || !roh.length) return { fehler: 'Es fehlen die Schritte.' };
  if (roh.length > MAX_SCHRITTE) return { fehler: `Höchstens ${MAX_SCHRITTE} Schritte pro Aufruf.` };
  const schritte = [];
  for (const [i, s] of roh.entries()) {
    const nein = (warum) => ({ fehler: `Schritt ${i + 1}: ${warum} Es lief nichts.` });
    if (!s || typeof s !== 'object') return nein('unlesbar.');
    if (s.wirkung !== undefined && !WIRKUNGEN.includes(s.wirkung)) return nein(`wirkung ist eines von ${WIRKUNGEN.join(', ')}.`);
    const wirkung = s.wirkung ? { wirkung: s.wirkung } : {};
    const punkt = anteil(s.x) && anteil(s.y) ? { x: s.x, y: s.y } : null;
    const nummer = ganz(s.nummer) && s.nummer > 0 ? { nummer: s.nummer } : null;
    if (s.art === 'oeffnen') {
      const app = appFinden(s.app);
      if (!app) return nein(`Diese App kenne ich nicht. Bekannt: ${Object.keys(APPS).join(', ')}.`);
      schritte.push({ art: 'oeffnen', app });
    } else if (s.art === 'klicken') {
      if (!nummer && !punkt) return nein('klicken braucht eine nummer oder x und y.');
      schritte.push({ art: 'klicken', ...(nummer || punkt), doppelt: s.doppelt === true, rechts: s.rechts === true, ...wirkung });
    } else if (s.art === 'tippen') {
      if (typeof s.text !== 'string' || !s.text || s.text.length > MAX_TEXT) return nein(`tippen braucht einen Text bis ${MAX_TEXT} Zeichen.`);
      if (/[\p{Cc}]/u.test(s.text.replace(/\r?\n/g, ''))) return nein('Der Text enthält Steuerzeichen.');
      schritte.push({ art: 'tippen', text: s.text.replace(/\r\n?/g, '\n'), ...(nummer || {}) });
    } else if (s.art === 'taste') {
      const taste = tasteLesen(s.taste);
      if (!taste) return nein('Diese Taste gibt es nicht. Beispiele: enter, tab, strg+s, bildrunter.');
      schritte.push({ art: 'taste', taste, ...wirkung });
    } else if (s.art === 'scrollen') {
      if (s.richtung !== 'hoch' && s.richtung !== 'runter') return nein('richtung ist hoch oder runter.');
      schritte.push({ art: 'scrollen', rasten: (s.richtung === 'runter' ? 1 : -1) * Math.min(20, Math.max(1, ganz(s.menge) ? s.menge : 5)), ...(punkt || {}) });
    } else if (s.art === 'zeigen') {
      if (!nummer && !punkt) return nein('zeigen braucht eine nummer oder x und y.');
      schritte.push({ art: 'zeigen', ...(nummer || punkt), text: String(s.text || '').replace(/\s+/g, ' ').trim().slice(0, 80) });
    } else return nein('art ist oeffnen, klicken, tippen, taste, scrollen oder zeigen.');
  }
  return { schritte };
}

/**
 * A number or a point belongs to the last picture. After a step that changes the screen it is out of date, so a call runs
 * only up to the first later step that names one; the bot looks again and decides about the rest.
 */
function bisZumBlick(schritte) {
  let anders = false;
  const ende = schritte.findIndex((s) => {
    if (anders && (s.nummer !== undefined || s.x !== undefined)) return true;
    if (s.art !== 'zeigen') anders = true;
    return false;
  });
  return ende < 0 ? { jetzt: schritte, spaeter: 0 } : { jetzt: schritte.slice(0, ende), spaeter: schritte.length - ende };
}

// ---- numbers ----

const MAX_NUMMERN = 80;

/** The controls of a window → a numbered list in reading order. The number is all the model gets; the control stays here. */
function nummerieren(elemente) {
  const nutzbar = elemente.filter((e) => e && (e.drueckbar || e.rolle === 'feld' || e.name));
  // The same place twice (a button and its caption link): the named one, else the first
  const ort = new Map();
  for (const e of nutzbar) {
    const k = `${e.x}|${e.y}|${e.breite}|${e.hoehe}`;
    if (!ort.has(k) || (!ort.get(k).name && e.name)) ort.set(k, e);
  }
  return [...ort.values()]
    .sort((a, b) => Math.round((a.y + a.hoehe / 2) / 12) - Math.round((b.y + b.hoehe / 2) / 12) || a.x - b.x)
    .slice(0, MAX_NUMMERN)
    .map((element, i) => ({ nummer: i + 1, element }));
}

/** The smallest control at a point of the screen, or null */
function amPunkt(elemente, x, y) {
  return elemente
    .filter((e) => x >= e.x && y >= e.y && x < e.x + e.breite && y < e.y + e.hoehe)
    .sort((a, b) => a.breite * a.hoehe - b.breite * b.hoehe)[0] || null;
}

module.exports = {
  APPS, FELD_MUSTER, MAX_SCHRITTE, WIRKUNGEN, amPunkt, appFinden, bisZumBlick, enterImFeld, feldGesperrt, gedrueckt, neutralesJa, nummerieren, programmGesperrt, rueckfrage, schritteLesen, tasteLesen, wirkungAusName,
};
