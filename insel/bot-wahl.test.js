// The bots at the island (ui/bot-wahl.js): whom a question goes to, that the page sends it to the very bot it shows, and
// that a bot stands there with his face.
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

test('beside the big helm: at most three others, first who waits for her, then who works', () => {
  const ARCHIE = bot('b5', 'Archie');
  const stand = (namen) => (b) => namen[b.name] || 'bereit';
  const wer = (team, namen = {}) => W.nebenan(team, stand(namen)).map((b) => b.name);
  assert.deepEqual(wer([...TEAM, ARCHIE]), ['Steno', 'Postino', 'Norma']);
  assert.deepEqual(wer([...TEAM, ARCHIE], { Norma: 'arbeitet', Archie: 'wartet', 'SPACE Bot': 'arbeitet' }), ['Archie', 'Norma', 'Steno']);
  assert.deepEqual(wer([SPACE]), []);
  assert.deepEqual(W.nebenan(undefined, stand({})), []);
});

// ---- the page's own lines, run with stand-ins for its elements ----

test('compact strip: every bot with his own picture, the drawn helm only without one; redrawn when a picture or a state comes', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8');
  const von = quelle.indexOf("  // ---- a bot's face, 18 px ----");
  const bis = quelle.indexOf('  // ---------------------------------------------------------------- overview');
  assert.ok(von > 0 && bis > von, 'der Abschnitt mit den Gesichtern steht nicht mehr da');
  const neben = [];
  const element = (tag) => ({ tag, kinder: [], dataset: {}, style: { setProperty(n, v) { if (n === '--neben') neben.push(v); } }, append(...k) { this.kinder.push(...k); }, replaceChildren(...k) { this.kinder = k; } });
  const leiste = element('div');
  let gezeichnet = 0;
  const lage = { team: [SPACE, { ...POSTINO, gesicht: 'data:image/webp;base64,cG9z' }, NORMA], freigaben: [], laufend: [] };
  const umfeld = {
    W, st: { lage, modus: 'kompakt' }, $: () => leiste, window: { devicePixelRatio: 1.25 }, zoom: () => 1, document: { createElement: element },
    mini: () => { gezeichnet += 1; }, minisWeg() {}, minisStarten() {}, aktiverBotInfo: () => SPACE,
  };
  vm.runInNewContext(`${quelle.slice(von, bis)}\nthis.zeichnen = teamKompakt;`, umfeld);
  const zeigt = () => leiste.kinder.map((w) => [w.kinder[0].tag, w.kinder[0].src, w.dataset.status]);
  umfeld.zeichnen();
  assert.deepEqual(zeigt(), [['img', 'data:image/webp;base64,cG9z', 'bereit'], ['canvas', undefined, 'bereit']]);
  assert.equal(gezeichnet, 1);
  umfeld.zeichnen();
  assert.equal(gezeichnet, 1); // nothing changed, nothing drawn anew
  // Norma asks for something: she comes first, with her mark, and by now her picture is there
  umfeld.st.lage = { ...lage, team: [SPACE, lage.team[1], { ...NORMA, gesicht: 'data:image/webp;base64,bm9y' }], freigaben: [{ bot: 'b4' }] };
  umfeld.zeichnen();
  assert.deepEqual(zeigt(), [['img', 'data:image/webp;base64,bm9y', 'wartet'], ['img', 'data:image/webp;base64,cG9z', 'bereit']]);
  assert.deepEqual(neben, [2, 2]); // the sentence leaves them their room
});

test('compact strip: it grows by all a long name needs, by an even number of pixels (faces stay on whole ones)', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8');
  const von = quelle.indexOf('  function kompaktBreite() {');
  const bis = quelle.indexOf('  function dauer(ms) {');
  assert.ok(von > 0 && bis > von);
  const breite = (braucht, platz) => {
    const gesetzt = {};
    const umfeld = {
      PANEL_H: 460, st: { modus: 'kompakt' }, geo: { ziel: { w: 288, h: 32 } }, geoZiel: (w, h) => Object.assign(gesetzt, { w, h }),
      document: { querySelector: () => ({ style: { setProperty: (n, v) => { gesetzt[n] = v; } }, toggleAttribute() {} }) },
      $: () => ({ scrollWidth: braucht, clientWidth: platz, offsetHeight: 16 }),
    };
    vm.runInNewContext(`${quelle.slice(von, bis)}\nkompaktBreite();`, umfeld);
    return gesetzt;
  };
  assert.deepEqual(breite(108, 108), { '--mehr': '0px' });
  assert.deepEqual(breite(157, 108), { '--mehr': '50px', w: 338, h: 32 });
  const css = fs.readFileSync(path.join(__dirname, 'ui', 'insel.css'), 'utf8');
  // Centred, the browser counts only the half that sticks out on the right: the time stood under the first face
  assert.match(css, /\.kompakt-mitte \{[^}]*justify-content: safe center;/);
  // «hidden» alone does not hide the sign, its own rule draws it: the sentence stood 10 px too far to the right
  assert.match(css, /\.kompakt-mitte > :empty \{ display: none; \}/);
});

test('overview: each tile of the team draws the same face, no helm of its own', () => {
  const quelle = fs.readFileSync(path.join(__dirname, 'ui', 'insel-ui.js'), 'utf8');
  assert.match(quelle, /k\.append\(gesichtVon\(b, 'raster'\), s\);/);
  assert.equal(quelle.match(/G\.erstellen\(/g).length, 3); // the two big helms, and the one that stands in for a missing picture
});

test('no sentence at the island carries a dash (Giannino 30.12.2026)', () => {
  const leer = (s) => s.replace(/[^\n]/g, ' ');
  const ohneKommentar = (s) => s.replace(/<!--[\s\S]*?-->/g, leer).replace(/\/\*[\s\S]*?\*\//g, leer).replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (alles, davor) => davor + leer(alles.slice(davor.length)));
  assert.equal(ohneKommentar("a('x — y'); // weg — hier").includes("'x — y'"), true);
  assert.equal(ohneKommentar('// weg — hier').includes('—'), false);
  const funde = ['.', 'ui'].flatMap((o) => fs.readdirSync(path.join(__dirname, o)).filter((f) => /\.(js|html)$/.test(f) && !/\.test\.js$/.test(f)).flatMap((f) =>
    ohneKommentar(fs.readFileSync(path.join(__dirname, o, f), 'utf8')).split('\n').flatMap((z, i) => (z.includes('—') && !/\blog\(/.test(z) ? [`${o}/${f}:${i + 1} ${z.trim()}`] : []))));
  assert.deepEqual(funde, []);
});

/** The section «ask» of insel-ui.js as it ships: draws, takes a tap, sends. `hier`: the answer comes in the island. */
function fragenAnsicht(lage, hier = false, mitDateien = false) {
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
  const st = { lage, botWahl: null, ansicht: 'fragen', modus: 'offen', einstellungen: { antwortHier: hier }, liegt: [], liest: [] };
  const umfeld = {
    W, st, $, gezeigt: {}, stand: (b) => (b ? `${b.id} ${b.gesicht || ''}` : ''),
    BOT_FARBEN: { sky: '51,170,255' }, document: { createElement: element },
    gesichtGross: { farbe: (rgb) => { helm = rgb; } }, aktiverBotInfo: () => lage.aktiverBot || SPACE,
    gesichtVon: () => element(), minisWeg() {}, minisStarten() {}, fokusAus() {}, hinweis() {}, uhr() {}, obenRuecken() {}, mitDateien: () => mitDateien,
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
  assert.equal(fragenAnsicht({ team: TEAM }, true, true).satz(), '');
});

test('every bot of the team has his capsule, also the thirteenth', () => {
  const gross = Array.from({ length: 13 }, (_, i) => bot(`n${i}`, `Bot ${i}`, i === 0));
  const s = fragenAnsicht({ team: gross, aktiverBot: offenMit(gross[12]) });
  assert.equal(s.alle().length, 13);
  assert.deepEqual(s.gewaehlt(), ['Bot 12']);
});

test('the recipient goes the whole way: page → preload → main → the chat', () => {
  const lies = (...p) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');
  assert.match(lies('preload.js'), /fragen: \(text, botId, dateien\) => ipcRenderer\.invoke\('insel:fragen', \{ text, botId, dateien \}\)/);
  const kanal = lies('insel.js').split("kanal('insel:fragen'")[1].split('kanal(')[0];
  assert.match(kanal, /const botId = \(typeof input\.botId === 'string' && input\.botId\) \|\| null;/);
  assert.match(kanal, /melden\(\{ art: 'frage', text, bot: botId \}\)/); // answered in the island
  assert.match(kanal, /sagen: \{ botId, text \}/); // answered in the chat
  assert.match(lies('..', 'main.js'), /navigieren: appNavigieren,/); // how it gets there: fenster.test.js
});
