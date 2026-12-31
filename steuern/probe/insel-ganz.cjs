// Nothing on the island is ever cut off (30.12.2026, a picture from a screen at 125 % with one word: «abgeschnitten»).
// Real windows of the island's page, every view with the longest names and sentences, in every size of the island. Each
// piece of text must stand whole inside everything that clips it, and none lies on another or under the face.
// node steuern/probe/nebenan.cjs --sekunden 200 steuern/probe/insel-ganz.cjs <folder> <100|125|150> [bilder]
require('./nebenan.cjs').nurNebenan();
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GROESSEN } = require('../../insel/regeln');
const { grundFuer } = require('../../insel/grund');
const { AUS, standFuerInsel } = require('../../insel/stand');
const { gesichtFuer } = require('../../insel/zustand');

const i = process.argv.findIndex((a) => a.endsWith('insel-ganz.cjs'));
const [ordnerArg, prozent, nurBilder] = process.argv.slice(i + 1);
const ordner = path.resolve(ordnerArg);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'space-insel-ganz-')));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', String(Number(prozent) / 100));

const warten = (ms) => new Promise((r) => setTimeout(r, ms));
const FARBEN = ['sky', 'amber', 'emerald', 'teal', 'orange', 'red', 'gold', 'slate'];
const team = (namen) => namen.map((name, n) => ({ id: `b${n}`, name, farbe: FARBEN[n % 8], standard: n === 0 }));
const TEAM = team(['SPACE Bot', 'Postino', 'Frankie', 'HR', 'Buchhaltung', 'Social Media', 'Verkauf', 'Support']);
const LANG = team(['Geschäftsleitungssekretariat', 'Buchhaltung und Rechnungen Schweiz', 'HR', 'Social Media und Newsletter', 'Kundendienst Hausverwaltung Seeblick', 'Verkauf', 'Offertenbearbeitung', 'IT', 'Marketingkommunikation', 'Postino', 'Frankie', 'Recht und Verträge', 'Einkauf']);
const SATZ = 'Vertrag mit der Hausverwaltung Seeblick und der Gotthard Logistik prüfen, die Kündigungsfrist für beide Parkplätze herausschreiben und den Entwurf an Frau Brunner-Zehnder vorbereiten';
// The longest reason the server gives for no voice (web repo lib/voice/sprachnotiz.ts)
const VORLESE_GRUND = 'Mit «KI im Haus» gibt es kein Vorlesen.';
const DATEI = 'Offerte_Umbau_Hausverwaltung_Seeblick_Gotthard_Logistik_Fassung_vom_30_Dezember_2026_mit_allen_Beilagen_unterschrieben_final.pdf';
const start = () => new Date(Date.now() - (3 * 3600 + 25 * 60) * 1000).toISOString();
const lage = (l) => `inselDemo.lage(${JSON.stringify({ team: TEAM, ...l })})`;
const ein = (e) => `Object.assign(inselDemo.st.einstellungen, ${JSON.stringify(e)})`;
const offen = (name) => `inselDemo.ansicht('${name}')`;
const klick = (wahl) => `document.querySelector(${JSON.stringify(wahl)}).click()`;
const freigabe = (l) => ({ id: 'f1', titel: 'Mail an Frau Brunner-Zehnder senden', text: `${SATZ}. ${SATZ}.`, art: 'mail', bot: 'b1', ...l });
const RUHE = { steuernFrei: true, zeigenFrei: true, zeigen: true, zeigenGesehen: true, diktat: true, begruesst: true, an: true, inselVerschoben: false, letztesDiktat: null, lokalBereit: false, inselGroesse: 'normal', inselAussehen: 'app', taste: 'strgRechts', pet: true, petAktiv: true, zeigtLaeufe: true, zeigtFreigaben: true };
const zug = (s) => `inselDemo.zug(${JSON.stringify({ ...s, gesicht: gesichtFuer(s) })})`;
const VIER = [1, 2, 3, 4].map((n) => ({ kennung: `k${n}`, name: n === 1 ? DATEI : `Beleg ${n}.pdf`, groesse: 5e4 }));
const bereit = (p) => `inselDemo.dateienStand(${JSON.stringify({ runde: 1, ...p })})`;
const stand = (daten) => `inselDemo.stand(${JSON.stringify(standFuerInsel({ ok: true, status: 200, daten }))})`;

// PROBE_DATEIEN=1: as it is with files switched on (DATEIEN_AN in main.js), and their cases; without: as it ships now
const MIT_DATEIEN = process.env.PROBE_DATEIEN === '1';

// name → what to do in the page; the names of the pictures
const FAELLE = {
  'uebersicht-neu': [ein({ zeigenGesehen: false }), lage({ aktiverBot: { id: 'b1' } }), offen('uebersicht')],
  uebersicht: [lage({ aktiverBot: { id: 'b1' } }), offen('uebersicht')],
  'uebersicht-ohne-diktat': [ein({ diktat: false }), lage({ team: TEAM.slice(0, 2) }), offen('uebersicht')],
  'uebersicht-allein': [ein({ zeigenGesehen: false }), lage({ team: TEAM.slice(0, 1) }), offen('uebersicht')],
  'uebersicht-steno': [lage({ steno: true, team: TEAM.slice(0, 1) }), offen('uebersicht')],
  'uebersicht-abgemeldet': [lage({ angemeldet: false, team: [] }), offen('uebersicht')],
  'uebersicht-lange-namen': [ein({ zeigenGesehen: false }), lage({ team: LANG }), offen('uebersicht')],
  'uebersicht-termin': [lage({ termin: { id: 't', titel: SATZ, kicker: 'läuft · bis 16:45' }, team: LANG.slice(0, 6) }), offen('uebersicht')],
  'uebersicht-arbeit': [lage({ laufend: [{ id: 'l1', titel: SATZ, bot: LANG[1].name, start: start() }, { id: 'l2', titel: 'b' }, { id: 'l3', titel: 'c' }], team: LANG }), offen('uebersicht')],
  'uebersicht-chat': [lage({ laufend: [{ id: 'l1', titel: 'Schreibt die Antwort', bot: 'Postino', chat: true, start: start() }, { id: 'l2', titel: 'b' }] }), offen('uebersicht')],
  'uebersicht-fertig': [lage({ fertigSitzung: { id: 's', titel: SATZ, art: 'Verhandlungsprotokoll', entschieden: SATZ, alsNaechstes: SATZ } }), offen('uebersicht')],
  'uebersicht-antwort': [`inselDemo.letzteAntwort(${JSON.stringify({ text: `${SATZ}. ${SATZ}. ${SATZ}.`, zeit: Date.now() - 180_000, bot: LANG[4].name })})`, lage({ team: LANG }), offen('uebersicht')],
  'uebersicht-antwort-arbeit': [lage({ laufend: [{ id: 'l1', titel: SATZ, bot: LANG[1].name, start: start() }, { id: 'l2', titel: 'b' }], team: LANG }), offen('uebersicht')],
  freigabe: ['inselDemo.letzteAntwort(null)', lage({ freigaben: [freigabe({ text: 'Offerte für den Umbau, wie besprochen.' })] }), 'inselDemo.st.gesehenFreigaben.clear()', lage({ freigaben: [] }), lage({ freigaben: [freigabe({ id: 'f0', text: 'Offerte für den Umbau, wie besprochen.' })] })],
  'freigabe-lang': [lage({ team: LANG, freigaben: [] }), lage({ team: LANG, freigaben: [freigabe({ id: 'f2' }), freigabe({ id: 'f3' })] })],
  fragen: [lage({}), offen('fragen')],
  'fragen-lange-namen': [lage({ team: LANG }), offen('fragen')],
  ablage: [lage({}), offen('ablage')],
  'ablage-zieht': [ein({ antwortHier: true, dateienHier: true }), lage({ team: LANG, aktiverBot: { id: 'b4' } }), 'inselDemo.zieht(3)'],
  'fragen-dateien': [`inselDemo.dateien(${JSON.stringify([[DATEI, 245000], ['a.pdf', 9e6], ['leer.txt', 0]])})`],
  'fragen-dateien-viele': [`inselDemo.dateien(${JSON.stringify(Array.from({ length: 23 }, (_, n) => [`Beleg ${n + 1}.pdf`, 52000]))})`],
  'fragen-dateien-weg': ["document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))", ein({ antwortHier: false, dateienHier: false }), lage({}), offen('ablage')],
  'datei-liest': [lage({}), offen('ablage'), `void inselDemo.datei('${DATEI}')`, 1500],
  datei: [2400],
  mail: [klick('#d-mail'), `document.getElementById('m-fehler').textContent = 'Die Mail ging nicht raus: Dein Postfach nimmt zurzeit keine Nachrichten mit einer so grossen Beilage an.'`],
  hinweis: [klick('#m-zurueck'), klick('#d-weg'), `inselDemo.hinweis ? inselDemo.hinweis('Liegt im Chat', ${JSON.stringify(`${DATEI} ist im Chat bereit — frag, was du wissen willst.`)}) : (document.getElementById('h-titel').textContent = 'Liegt im Chat', document.getElementById('h-text').textContent = ${JSON.stringify(`${DATEI} ist im Chat bereit — frag, was du wissen willst.`)}, inselDemo.ansicht('hinweis'))`],
  // The switch «Computer steuern» (insel/stand.js): the longest sentence of each reason the server gives
  'stand-bereit': [stand({ bereit: true, titel: 'Bereit', satz: 'Sag mir, was ich am Computer tun soll, zum Beispiel:', beispiel: 'Öffne den Rechner' })],
  'stand-limit': [stand({ bereit: false, satz: 'Dein Claude-Konto ist am Limit bis 28. September, 14:30 Uhr. Mit «SPACE Engine» geht es.' })],
  'stand-ki-wahl': [stand({ bereit: false, satz: 'Mit deinem ChatGPT-Abo geht es noch nicht. Mit deinem Claude-Abo oder «SPACE Engine» geht es.' })],
  'stand-nicht-verbunden': [stand({ bereit: false, satz: 'Dieser Computer hat dein Claude-Konto noch nicht gemeldet. Versuch es gleich nochmals.' })],
  'stand-abgemeldet': [stand({ bereit: false, satz: 'Dein gewähltes Claude-Konto ist auf diesem Computer nicht angemeldet.' })],
  'stand-veraltet': [stand({ bereit: false, satz: 'Die SPACE Engine auf diesem Computer ist nicht auf dem neusten Stand. Starte sie neu.' })],
  'stand-einrichtung': [stand({ bereit: false, satz: 'Dieser Computer wird noch eingerichtet. Versuch es in ein paar Minuten nochmals.' })],
  'stand-ungewiss': [`inselDemo.stand(${JSON.stringify(standFuerInsel(null))})`],
  'stand-aus': [`inselDemo.stand(${JSON.stringify(AUS)})`],
  'anpassen-diktat': [ein({ letztesDiktat: true, lokalBereit: true, lokalDiktat: false, taste: 'aus', mikrofon: { id: 'x', name: 'Mikrofonarray (Intel Smart Sound Technologie für digitale Mikrofone)' } }), lage({}), offen('uebersicht'), offen('einstellungen')],
  'anpassen-insel': [ein({ inselVerschoben: true, inselGroesse: 'gross', groesse: 1, inselAussehen: 'hell', zeigen: false, zeigtFreigaben: false }), lage({ zeigenCloud: true }), offen('uebersicht'), offen('einstellungen'), klick('.einstellungen [aria-label="Insel"]')],
  'anpassen-insel-vorlesen': [ein({ inselVerschoben: true, inselGroesse: 'gross', groesse: 1, vorlesen: true }), lage({ vorlesen: true }), offen('uebersicht'), offen('einstellungen'), klick('.einstellungen [aria-label="Insel"]'), 200, `document.querySelector('.einstellungen [aria-label="Vorlesen"]').scrollIntoView({ block: 'end' })`],
  'anpassen-insel-ohne-stimme': [ein({ inselVerschoben: false }), lage({ vorlesen: false, vorlesenGrund: VORLESE_GRUND }), offen('uebersicht'), offen('einstellungen'), klick('.einstellungen [aria-label="Insel"]'), 200, `[...document.querySelectorAll('.einstellungen .e-zeile')].at(-1).scrollIntoView({ block: 'end' })`],
  'anpassen-bot': [lage({ zeigenCloud: true }), offen('uebersicht'), offen('einstellungen'), klick('.einstellungen [aria-label="Bot am Computer"]')],
  begruessung: [lage({ name: 'Maximiliane-Alexandra' }), 'inselDemo.begruessen(true)', 1600],
  'klein-meldung': [lage({}), `inselDemo.modus('kompakt')`, lage({ laufend: [{ id: 'm1', titel: SATZ }] }), lage({ fertig: [{ id: 'm1', titel: SATZ, bot: 'Postino', ok: true }] })],
  'klein-arbeit': [ein({}), 5300, lage({ team: LANG, laufend: [{ id: 'k1', titel: 'x', bot: LANG[4].name, start: start() }] }), `inselDemo.modus('kompakt')`],
  'klein-freigaben': [lage({ laufend: [] }), 200, `inselDemo.st.lage.freigaben = [{}, {}, {}]; inselDemo.modus('versteckt'); inselDemo.modus('kompakt')`],
  'zug-zeigt': [lage({}), zug({ zustand: 'zeigt', hoert: true, schild: 'Knopf «Rechnung vom November öffnen»' })],
  'zug-handelt': [zug({ zustand: 'handelt', satz: 'Klickt auf «Rechnung vom November an die Hausverwaltung Seeblick öffnen»' })],
  'zug-pause': [zug({ zustand: 'pause' })],
  'zug-fragt': [zug({ zustand: 'fragt', frage: { id: 3, art: 'loeschen', ziel: 'Ordner «Hausverwaltung Seeblick, alle Verträge und Beilagen seit 2019» endgültig löschen', programm: 'explorer', text: '' } })],
  'zug-einschalten': [zug({ zustand: 'fragt', frage: { id: 1, art: 'einschalten', wolke: true } })],
  'zug-antwort': [zug({ zustand: 'antwortet', laeuft: false, antwort: 'Der Entwurf ist bereit.', faden: 'f', imChat: true })],
  'zug-fehler': [zug({ zustand: 'meldung', satz: 'Keine Verbindung zu SPACE Engine. Prüfe dein Netz und versuch es in einer Minute nochmals.', art: 'fehler' })],
  'zug-limit': [zug({ zustand: 'antwortet', laeuft: false, fehler: true, ki: true, antwort: grundFuer({ fehler: 'Claude AI weekly limit reached', wiederAb: Date.now() + 22 * 3_600_000 }).satz, faden: 'f', imChat: false })],
  'zug-gefragt': [zug({ zustand: 'denkt', gefragt: `${SATZ}. ${SATZ}.`, satz: 'Denkt nach', zug: 1 })],
  'zug-antwort-gefragt': [zug({ zustand: 'antwortet', laeuft: false, gefragt: `${SATZ}?`, antwort: `Drei Punkte:\n\n- **Frist:** ${SATZ}\n- Parkplatz 12\n- Parkplatz 14\n\n1. ${SATZ}\n2. Senden`, faden: 'f', imChat: true })],
  'zug-antwort-lange-namen': [lage({ team: LANG, aktiverBot: { id: 'b4' } }), zug({ zustand: 'antwortet', laeuft: false, antwort: 'Der Entwurf ist bereit.', faden: 'f', imChat: true })],
  'zug-antwort-lesbar': [zug({ zustand: 'antwortet', laeuft: false, lesbar: true, gefragt: `${SATZ}?`, antwort: `${SATZ}.`, faden: 'f', imChat: true })],
  'zug-antwort-liest': [zug({ zustand: 'antwortet', laeuft: false, lesbar: true, liest: true, gefragt: `${SATZ}?`, antwort: `${SATZ}.`, faden: 'f', imChat: true })],
  'zug-antwort-ohne-stimme': [zug({ zustand: 'antwortet', laeuft: false, lesbar: true, leseHinweis: VORLESE_GRUND, antwort: `${SATZ}.`, faden: 'f', imChat: true })],
  // Files with a question (insel.js, dateienSenden): below a turn, below its answer, back at the field, one at a time
  'dateien-im-zug': [zug({ zustand: 'denkt', satz: 'Vergleicht die Fristen', gefragt: `${SATZ}?`, dateien: [DATEI] }), bereit({ dateien: VIER })],
  'dateien-nachfragen': [zug({ zustand: 'antwortet', laeuft: false, gefragt: `${SATZ}?`, dateien: [DATEI], antwort: `${SATZ}.`, faden: 'f', imChat: true })],
  'dateien-zurueck': [zug({ zustand: 'ruhe' }), bereit({ dateien: VIER, text: SATZ, satz: 'Keine Verbindung zu SPACE Engine. Prüfe dein Netz und versuch es in einer Minute nochmals. Ein Teil der Dateien liegt nicht mehr bereit. Leg sie nochmals ab. 3 davon haben keinen Platz mehr, 20 gehen pro Frage.' })],
  'dateien-einzeln': [bereit({ dateien: VIER, satz: 'Hier geht eine Datei aufs Mal. Deine Frage steht noch im Feld.', alt: true })],
  'dateien-mail-zu-gross': [bereit({ dateien: [{ kennung: 'g', name: DATEI, groesse: 5e6 }], satz: '' }), klick('#q-mail')],
  'dateien-verworfen': [bereit({ dateien: [], verworfen: true, satz: 'Die Dateien liegen nicht mehr bereit. Leg sie nochmals ab.' })],
};
const BILDER = new Set(['dateien-im-zug', 'dateien-nachfragen', 'dateien-zurueck', 'dateien-einzeln', 'dateien-mail-zu-gross', 'dateien-verworfen', 'anpassen-insel-vorlesen', 'anpassen-insel-ohne-stimme', 'zug-antwort-lesbar', 'zug-antwort-liest', 'zug-antwort-ohne-stimme', 'stand-bereit', 'stand-limit', 'stand-ki-wahl', 'stand-aus', 'uebersicht-neu', 'uebersicht', 'uebersicht-lange-namen', 'uebersicht-termin', 'uebersicht-arbeit', 'uebersicht-fertig', 'freigabe-lang', 'fragen-lange-namen', 'mail', 'anpassen-insel', 'anpassen-diktat', 'klein-meldung', 'zug-handelt', 'zug-zeigt', 'zug-limit', 'datei', 'hinweis', 'fragen', 'begruessung', 'anpassen-bot', 'zug-gefragt', 'zug-antwort-gefragt', 'uebersicht-antwort', 'uebersicht-antwort-arbeit']);

/** In the page: everything that is cut off, lies on something else or scrolls without saying so. Runs as text. */
function pruefen() {
  const fund = [];
  const rund = (n) => Math.round(n * 10) / 10;
  const insel = document.getElementById('insel');
  const teil = { kompakt: '.kompakt', offen: '.offen', zug: '.zug' }[insel.dataset.modus];
  const wurzel = document.querySelector(teil);
  const da = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || (+s.opacity === 0)) return false;
    }
    return true;
  };
  const wer = (el) => `${el.id ? `#${el.id}` : `.${el.className || el.tagName}`} «${(el.textContent || el.placeholder || el.value || '').trim().slice(0, 40)}»`;
  const gewollt = (el) => !!el.closest('[data-gekuerzt]'); // shortened on purpose, the whole text is in the title
  const stuecke = [];
  const lauf = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT);
  for (let n = lauf.nextNode(); n; n = lauf.nextNode()) {
    const el = n.parentElement;
    if (!n.data.trim() || !da(el)) continue;
    const r = document.createRange();
    r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((q) => q.width > 0.5);
    stuecke.push({ el, rects });
    if (gewollt(el)) { if (!el.closest('[title]')) fund.push(`gekürzt ohne Titel: ${wer(el)}`); continue; }
    // Everything above it that clips. What scrolls may hide lines above and below, never the end of a line
    let rollt = false;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const roll = /auto|scroll/.test(s.overflowY);
      const b = e.getBoundingClientRect();
      if (e === el && e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline') fund.push(`breiter als sein Kasten (${e.scrollWidth} > ${e.clientWidth}): ${wer(e)}`);
      if (!roll && e !== insel && e.id !== 'clip' && e.scrollHeight > e.clientHeight + 1 && !e.querySelector('.karte') && s.display !== 'inline' && e === el) fund.push(`höher als sein Kasten (${e.scrollHeight} > ${e.clientHeight}): ${wer(e)}`);
      for (const q of rects) {
        const quer = q.left < b.left - 0.6 || q.right > b.right + 0.6;
        const hoch = q.top < b.top - 1.5 || q.bottom > b.bottom + 1.5;
        if (quer || (hoch && !roll && !rollt)) { fund.push(`abgeschnitten von ${e.id ? `#${e.id}` : `.${e.className}`}: ${wer(el)} [${[q.left - b.left, q.right - b.right, q.top - b.top, q.bottom - b.bottom].map(rund)}]`); break; }
      }
      if (roll) rollt = true;
    }
  }
  // A frame that does not clip must still go round its words
  for (const { el, rects } of stuecke) {
    const k = el.closest('button, .kachel, .z-schild, .zeile');
    const b = k && k.getBoundingClientRect();
    if (k && !/auto/.test(getComputedStyle(k).overflowY) && rects.some((q) => q.top < b.top - 0.6 || q.bottom > b.bottom + 0.6)) fund.push(`Text ragt aus seinem Knopf: ${wer(el)} (${rund(b.height)} px)`);
  }
  // Buttons and fields too, not only their words
  const kasten = insel.getBoundingClientRect();
  const knoepfe = [...wurzel.querySelectorAll('button, input, textarea')].filter((k) => k.type !== 'file' && da(k));
  const rollend = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return null; };
  for (const k of knoepfe) {
    const q = k.getBoundingClientRect();
    const karte = k.closest('.karte') || insel;
    const b = karte.getBoundingClientRect();
    const roller = k.closest('.raster, .einstellungen, .frage-bots');
    if (q.right > b.right + 0.6 || q.left < b.left - 0.6 || (!roller && (q.bottom > b.bottom + 0.6 || q.top < b.top - 0.6))) fund.push(`Knopf ragt hinaus: ${wer(k)}`);
    if (k.placeholder && !k.value) {
      const c = document.createElement('canvas').getContext('2d'); const s = getComputedStyle(k);
      c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      if (c.measureText(k.placeholder).width > k.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1) fund.push(`Platzhalter abgeschnitten: ${wer(k)}`);
    }
  }
  // Nothing on something else: every text against every other text's own lines and against foreign buttons
  const sichtbar = (q, el) => { const r = gewollt(el) || /auto|scroll/.test(getComputedStyle(el).overflowY) ? el : rollend(el); if (!r) return true; const b = r.getBoundingClientRect(); return q.top >= b.top - 1 && q.bottom <= b.bottom + 1; };
  const trifft = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
  const flach = stuecke.flatMap((s) => s.rects.filter((q) => sichtbar(q, s.el)).map((q) => ({ el: s.el, q })));
  for (let a = 0; a < flach.length; a++) {
    for (let b = a + 1; b < flach.length; b++) if (flach[a].el !== flach[b].el && !flach[a].el.contains(flach[b].el) && !flach[b].el.contains(flach[a].el) && trifft(flach[a].q, flach[b].q)) fund.push(`liegt aufeinander: ${wer(flach[a].el)} und ${wer(flach[b].el)}`);
    for (const k of knoepfe) if (!k.contains(flach[a].el) && sichtbar(k.getBoundingClientRect(), k) && trifft(flach[a].q, k.getBoundingClientRect())) fund.push(`Text unter einem Knopf: ${wer(flach[a].el)} und ${wer(k)}`);
  }
  const gross = document.getElementById('gesicht-gross').getBoundingClientRect();
  if (teil === '.offen' && document.getElementById('gesicht-gross').style.opacity !== '0') {
    // The helmet: 60 % of the canvas wide, its centre at 60 % of the height
    const g = { left: gross.left + gross.width * 0.2, right: gross.right - gross.width * 0.2, top: gross.top + gross.height * 0.35, bottom: gross.top + gross.height * 0.85 };
    if (g.bottom > kasten.bottom + 1) fund.push('das Gesicht ragt unten hinaus');
    for (const s of flach) if (trifft(s.q, g)) fund.push(`unter dem Gesicht: ${wer(s.el)}`);
  }
  // A list that scrolls shows whole rows and says that there is more
  for (const r of wurzel.querySelectorAll('.raster')) {
    if (!da(r)) continue;
    const b = r.getBoundingClientRect();
    const kacheln = [...r.children].map((k) => k.getBoundingClientRect());
    for (const q of kacheln) if (q.top < b.bottom - 0.6 && q.bottom > b.bottom + 0.6) { fund.push('Bot-Liste: angeschnittene Zeile'); break; }
    if (r.scrollHeight > r.clientHeight + 1) { const m = document.getElementById('u-mehr'); if (!m || !da(m)) fund.push('Bot-Liste: es gibt mehr, und nichts sagt es'); }
    const soll = window.inselDemo.st.lage.team.length;
    if (soll > 1 && r.children.length !== soll) fund.push(`Bot-Liste: ${r.children.length} von ${soll} Bots`);
  }
  if (kasten.bottom > innerHeight + 0.6 || kasten.left < -0.6 || kasten.right > innerWidth + 0.6) fund.push(`die Insel ist grösser als ihr Fenster (${rund(kasten.width)}×${rund(kasten.height)})`);
  return { fund: [...new Set(fund)], texte: stuecke.length };
}

app.whenReady().then(async () => {
  fs.mkdirSync(ordner, { recursive: true });
  let fehler = 0;
  // The three sizes side by side: each has its own window
  await Promise.all(Object.entries(GROESSEN).filter(([g]) => !nurBilder || g === 'normal').map(async ([groesse, f]) => {
    const w = new BrowserWindow({ width: Math.round(720 * f), height: Math.round(400 * f), show: false, frame: false, transparent: true, resizable: false, focusable: false, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
    w.webContents.on('console-message', (e) => { if (!/insel demo/.test(e.message)) { fehler++; console.log(`Seite: ${e.message}`); } });
    await w.loadFile(path.join(process.env.SPACE_GANZ_UI || path.join(__dirname, '..', '..', 'insel', 'ui'), 'insel.html'), { query: { demo: '1' } });
    w.showInactive();
    const js = (code) => w.webContents.executeJavaScript(code);
    if (await js('Math.round(devicePixelRatio * 100)') !== Number(prozent)) { console.log(`NICHT in Ordnung: das Fenster hat nicht ${prozent} %`); fehler++; }
    await w.webContents.insertCSS('html { background: #5d6b7c !important; }');
    let texte = 0; let rot = 0;
    if (MIT_DATEIEN) await js("document.documentElement.setAttribute('data-dateien', ''); 0");
    for (const [name, taten] of Object.entries(FAELLE)) {
      if (!MIT_DATEIEN && /dateien|ablage-zieht/.test(name)) continue;
      if (!['datei', 'mail', 'hinweis'].includes(name)) await js(`${ein({ ...RUHE, groesse: f })}; 0`);
      for (const t of taten) if (typeof t === 'number') await warten(t); else await js(`${t.startsWith('Object.assign') ? t.replace(/"groesse":1\b/, `"groesse":${f}`) : t}; 0`);
      await warten(name.startsWith('datei-liest') ? 50 : 620);
      let e = await js(`(${pruefen})()`);
      // A busy computer has not drawn the first view yet
      for (let n = 0; n < 10 && !e.texte; n++) { await warten(300); e = await js(`(${pruefen})()`); }
      texte += e.texte;
      if (!e.texte) e.fund.push('kein Text da, der Fall zeigt nichts');
      if (e.fund.length) { rot++; for (const z of e.fund) console.log(`${prozent} % ${groesse} ${name}: ${z}`); }
      if (groesse === 'normal' && BILDER.has(name)) fs.writeFileSync(path.join(ordner, `${name}-${prozent}.png`), (await w.webContents.capturePage()).toPNG());
      if (name.startsWith('zug')) await js(`inselDemo.zug({ zustand: 'ruhe', gesicht: 'bereit' }); 0`);
    }
    fehler += rot;
    console.log(`${prozent} %, Insel ${groesse}: ${Object.keys(FAELLE).length} Fälle, ${texte} Texte, ${rot} Fälle rot`);
  }));
  console.log(fehler ? `NICHT in Ordnung: ${fehler}` : 'Alles steht ganz da.');
  app.exit(fehler ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(1); });
