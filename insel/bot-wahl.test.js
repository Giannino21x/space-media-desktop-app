// Whom a question from the island goes to (ui/bot-wahl.js), and that the page sends it to the very bot it shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const W = require('./ui/bot-wahl');

const bot = (id, name, standard = false) => ({ id, name, farbe: 'sky', standard, gesicht: null });
const SPACE = bot('b1', 'SPACE Bot', true);
const STENO = bot('b2', 'Steno');
const POSTINO = bot('b3', 'Postino');
const NORMA = bot('b4', 'Norma');
const TEAM = [SPACE, STENO, POSTINO, NORMA];
const offenMit = (b) => ({ id: b.id, name: b.name, farbe: b.farbe });

test('the bot tapped, else the one open in the app, else the default bot, else the first', () => {
  assert.equal(W.gefragt({ team: TEAM, aktiverBot: offenMit(NORMA) }, 'b3'), POSTINO);
  assert.equal(W.gefragt({ team: TEAM, aktiverBot: offenMit(NORMA) }, null), NORMA);
  assert.equal(W.gefragt({ team: TEAM }, null), SPACE);
  // a team without the SPACE Bot (package with one Fachbot)
  assert.equal(W.gefragt({ team: [NORMA] }, null), NORMA);
  // tapped or open, but no longer in the team
  assert.equal(W.gefragt({ team: TEAM, aktiverBot: { id: 'weg', name: 'Alt', farbe: 'red' } }, 'auch-weg'), SPACE);
  assert.equal(W.gefragt({ team: [] }, 'b3'), null);
  assert.equal(W.gefragt(null, 'b3'), null);
});

test('title, placeholder and name of the field name the same bot', () => {
  assert.deepEqual(W.worte(POSTINO), { titel: 'Postino fragen', platzhalter: 'Frag Postino …', feld: 'Frage an Postino' });
  assert.deepEqual(W.worte(null), { titel: 'SPACE Bot fragen', platzhalter: 'Frag SPACE Bot …', feld: 'Frage an SPACE Bot' });
});

test('the small face stays away only where the big figure is that bot already', () => {
  assert.equal(W.stehtGross(SPACE, SPACE), true);
  assert.equal(W.stehtGross(SPACE, null), true);
  assert.equal(W.stehtGross(SPACE, POSTINO), false); // the big figure has Postino's colour then
  assert.equal(W.stehtGross(POSTINO, POSTINO), false);
  assert.equal(W.stehtGross(null, SPACE), false);
});

test('the big helm wears the light of a Fachbot, and its own with the default bot', () => {
  const farben = { sky: '51,170,255', teal: '45,212,191' };
  assert.equal(W.helmLicht({ ...POSTINO, farbe: 'teal' }, farben), '45,212,191');
  assert.equal(W.helmLicht(SPACE, farben), null);
  assert.equal(W.helmLicht({ ...POSTINO, farbe: 'unbekannt' }, farben), null);
  assert.equal(W.helmLicht(null, farben), null);
});

// ---- the page's own lines, run with stand-ins for its elements ----

/** The section «ask» of insel-ui.js as it ships: draws, takes a tap, sends. `hier`: the answer comes in the island. */
function fragenAnsicht(lage, hier = false) {
  const quelle = fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8');
  const von = quelle.indexOf('  // ---------------------------------------------------------------- ask');
  const bis = quelle.indexOf('  // ---------------------------------------------------------------- note');
  assert.ok(von > 0 && bis > von, 'der Abschnitt «ask» steht nicht mehr da');
  const element = () => {
    const horcht = {};
    return {
      kinder: [], attr: {}, value: '', textContent: '', style: { setProperty() {} }, classList: { toggle() {} },
      setAttribute(n, v) { this.attr[n] = v; },
      addEventListener(n, fn) { horcht[n] = fn; },
      append(...k) { this.kinder.push(...k); },
      focus() {},
      los: (n) => horcht[n]({ preventDefault() {} }),
    };
  };
  const seite = {};
  const $ = (id) => (seite[id] = seite[id] || element());
  const gesendet = [];
  let helm;
  const st = { lage, botWahl: null, ansicht: 'fragen', modus: 'offen', einstellungen: { antwortHier: hier } };
  const umfeld = {
    W, st, $, gezeigt: {}, stand: (b) => (b ? `${b.id} ${b.gesicht || ''}` : ''),
    BOT_FARBEN: { sky: '51,170,255' }, document: { createElement: element },
    gesichtGross: { farbe: (rgb) => { helm = rgb; } }, aktiverBotInfo: () => lage.aktiverBot || SPACE,
    gesichtVon: () => element(), minisWeg() {}, minisStarten() {}, fokusAus() {}, hinweis() {}, uhr() {},
    K: { spielen() {} }, api: { fragen: async (text, botId) => { gesendet.push({ text, botId }); return hier; } },
  };
  vm.runInNewContext(`${quelle.slice(von, bis)}\nthis.zeichnen = fragenZeichnen;`, umfeld);
  umfeld.zeichnen();
  const kapseln = () => $('q-hinweis').kinder.slice(-1)[0].kinder;
  return {
    st, gesendet, zeichnen: umfeld.zeichnen,
    liest: () => [$('kopf-titel').textContent, $('q-eingabe').placeholder, $('q-eingabe').attr['aria-label']],
    alle: () => kapseln().map((k) => k.kinder[1].textContent),
    gewaehlt: () => kapseln().filter((k) => k.attr['aria-pressed'] === 'true').map((k) => k.kinder[1].textContent),
    tippen: (name) => kapseln().find((k) => k.kinder[1].textContent === name).los('click'),
    satz: () => $('q-hinweis').textContent,
    helm: () => helm,
    async fragen(text) { $('q-eingabe').value = text; await $('q-form').los('submit'); },
  };
}

test('nothing tapped: the bot open in the app is shown, and he gets the question (30.12.2026: it went to the SPACE Bot)', async () => {
  const s = fragenAnsicht({ team: TEAM, aktiverBot: offenMit(NORMA) });
  assert.deepEqual(s.liest(), ['Norma fragen', 'Frag Norma …', 'Frage an Norma']);
  assert.deepEqual(s.gewaehlt(), ['Norma']);
  await s.fragen('Welche Vorgaben gelten?');
  assert.deepEqual(s.gesendet, [{ text: 'Welche Vorgaben gelten?', botId: 'b4' }]);
});

test('a tap changes title, field, capsule and recipient together; after the question the app decides again', async () => {
  const s = fragenAnsicht({ team: TEAM, aktiverBot: offenMit(NORMA) });
  s.tippen('Postino');
  assert.deepEqual(s.liest(), ['Postino fragen', 'Frag Postino …', 'Frage an Postino']);
  assert.deepEqual(s.gewaehlt(), ['Postino']);
  assert.equal(s.helm(), '51,170,255');
  s.tippen('SPACE Bot');
  assert.equal(s.helm(), null); // the helm's own light again
  s.tippen('Postino');
  await s.fragen('Ist die Offerte draussen?');
  assert.deepEqual(s.gesendet, [{ text: 'Ist die Offerte draussen?', botId: 'b3' }]);
  s.zeichnen();
  assert.deepEqual(s.gewaehlt(), ['Norma']);
});

test('nobody open in the app: the default bot is named and sent, never an empty recipient', async () => {
  const s = fragenAnsicht({ team: TEAM });
  assert.deepEqual(s.liest()[1], 'Frag SPACE Bot …');
  await s.fragen('Was steht an?');
  assert.deepEqual(s.gesendet, [{ text: 'Was steht an?', botId: 'b1' }]);
});

test('while the view is open, a new state from the app never changes whom she is about to ask', async () => {
  const s = fragenAnsicht({ team: TEAM, aktiverBot: offenMit(NORMA) });
  s.st.lage = { team: TEAM, aktiverBot: offenMit(STENO) };
  s.zeichnen(true);
  assert.deepEqual(s.gewaehlt(), ['Norma']);
  await s.fragen('Und jetzt?');
  assert.equal(s.gesendet[0].botId, 'b4');
  // opened again, the bot open in the app counts
  s.zeichnen();
  assert.deepEqual(s.gewaehlt(), ['Steno']);
});

test('the answer comes in the island: the bot she tapped stays chosen for the next question', async () => {
  const s = fragenAnsicht({ team: TEAM, aktiverBot: offenMit(NORMA) }, true);
  s.tippen('Postino');
  await s.fragen('Ist die Offerte draussen?');
  s.zeichnen();
  await s.fragen('Und die Rechnung?');
  assert.deepEqual(s.gesendet.map((g) => g.botId), ['b3', 'b3']);
});

test('the sentence above the capsules says where the answer comes, short and without a dash', () => {
  assert.equal(fragenAnsicht({ team: TEAM }).satz(), 'Die Antwort kommt im Chat.');
  assert.equal(fragenAnsicht({ team: TEAM }, true).satz(), 'Die Antwort kommt hier.');
});

test('every bot of the team has his capsule, also the thirteenth', () => {
  const gross = Array.from({ length: 13 }, (_, i) => bot(`n${i}`, `Bot ${i}`, i === 0));
  const s = fragenAnsicht({ team: gross, aktiverBot: offenMit(gross[12]) });
  assert.equal(s.alle().length, 13);
  assert.deepEqual(s.gewaehlt(), ['Bot 12']);
});

test('the recipient goes the whole way: page → preload → main → the chat', () => {
  const lies = (...p) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
  assert.match(lies('preload.js'), /fragen: \(text, botId\) => ipcRenderer\.invoke\('insel:fragen', \{ text, botId \}\)/);
  const kanal = lies('insel.js').split("kanal('insel:fragen'")[1].split('kanal(')[0];
  assert.match(kanal, /const botId = \(typeof input\.botId === 'string' && input\.botId\) \|\| null;/);
  assert.match(kanal, /melden\(\{ art: 'frage', text, bot: botId \}\)/); // answered in the island
  assert.match(kanal, /sagen: \{ botId, text \}/); // answered in the chat
  assert.match(lies('..', 'main.js'), /sessionStorage\.setItem\('space-sagen-start', sagen\)/);
});
