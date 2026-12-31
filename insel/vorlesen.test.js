const test = require('node:test');
const assert = require('node:assert/strict');
const { HINWEIS, REST, absaetze, lesbar, naechste } = require('./sprechtext');
const { createVorlesen, GEHT_NICHT } = require('./vorlesen');
const { stimmeDesBots } = require('./stimmen');
const { schritt, RUHE, ANTWORT_MS } = require('./zustand');

const ruhig = () => new Promise((r) => setImmediate(() => setImmediate(r)));

/** The reader with a played server and a played page */
function aufbau({ antwort } = {}) {
  const w = { geholt: [], gesendet: [], liest: [], log: [], stimmen: [] };
  w.v = createVorlesen({
    holen: async (text, stimme, signal) => {
      w.geholt.push(text); w.stimmen.push(stimme); w.signal = signal;
      if (antwort) return antwort(text, signal);
      return { rate: 24000, stuecke: (async function* s() { yield new Uint8Array(10); yield new Uint8Array(20); }()) };
    },
    senden: (m) => w.gesendet.push(m), liest: (an, satz) => w.liest.push(satz ? [an, satz] : an), log: (z) => w.log.push(z),
  });
  w.nr = () => w.gesendet.findLast((m) => m.nr).nr;
  w.hoeren = async (satz) => { w.v.gehoert({ nr: w.nr(), satz }); await ruhig(); };
  /** Hears everything there is */
  w.alles = async () => { for (let i = 1; i < 60; i++) { await ruhig(); if (!w.v.laeuft) return; await w.hoeren(i); } };
  return w;
}

test('only prose is spoken: tables, code and lists of data stay in writing, the hint comes once', () => {
  const md = '# Titel\n\nDu hast **drei** Termine, siehe [Kalender](https://x.ch/a_b).\n\n| Zeit | Was |\n|---|---|\n| 9 | A |\n\nAm Nachmittag ist frei.\n\n- 9 Uhr\n- 10 Uhr\n\n```\ncode\n```\n';
  assert.deepEqual(absaetze(md, true).absaetze, ['Du hast drei Termine, siehe Kalender.', HINWEIS, 'Am Nachmittag ist frei.']);
  assert.deepEqual(absaetze('- Zuerst schickst du die Offerte, weil die Frist am Freitag abläuft\n- Danach rufst du Frau Brunner an und fragst nach dem Plan\n', true).absaetze.length, 2);
  assert.equal(lesbar(md), true);
  assert.equal(lesbar('| a | b |\n|---|---|\n| 1 | 2 |'), false);
  assert.equal(lesbar(''), false);
});

test('Swiss German goes to the voice exactly as it stands there', async () => {
  const w = aufbau();
  const satz = 'Morn am Nüni hesch du es Träffe mit em Herr Müller z Züri, und nachher isch de Namittag frei.';
  w.v.ganz(1, satz, 'x');
  await w.alles();
  assert.equal(w.geholt.join(' '), satz);
});

test('sentences: an abbreviation is no end, a short one goes with the next, the first one is quick', () => {
  assert.deepEqual(naechste('Das kostet z. B. 3.50 Franken pro Stück, sagt Dr. Meier am Telefon. Ja. Danach rufen wir ihn nochmals an und fragen.').teile,
    ['Das kostet z. B. 3.50 Franken pro Stück, sagt Dr. Meier am Telefon.', 'Ja. Danach rufen wir ihn nochmals an und fragen.']);
  const lang = 'Am Freitag lohnt sich der frühe Zug, weil danach die Strecke gesperrt ist und der Bus länger braucht.';
  assert.equal(naechste(lang, { offen: true, anfang: true }).teile[0], 'Am Freitag lohnt sich der frühe Zug,');
  assert.deepEqual(naechste('Ich schaue kurz in deinen Kalender', { offen: true }).teile, []);
  assert.deepEqual(naechste('Ich schaue kurz nach.', { offen: true }).teile, []);
  assert.deepEqual(naechste('Ich schaue kurz nach.', { offen: true, pause: true }).teile, ['Ich schaue kurz nach.']);
});

test('while the bot writes: every word once, whatever pieces the text comes in', async () => {
  const md = 'Guten Morgen. Du hast heute drei Termine, der erste ist um neun Uhr bei Frau Brunner. Bring den Plan mit!\n\n- 9 Uhr\n- 11 Uhr\n\nAm Nachmittag ist nichts eingetragen. Soll ich die Zeit für die Offerte *Huber* reservieren? Sag [einfach Ja](https://x.ch).';
  const soll = absaetze(md, true).absaetze.join(' ');
  for (const schritte of [1, 3, 7, 40]) {
    const w = aufbau();
    for (let i = 1; i < md.length; i += schritte) w.v.strom(1, md.slice(0, i), 'x');
    w.v.strom(1, md, 'x', { fertig: true });
    await w.alles();
    assert.equal(w.geholt.join(' '), soll, `in steps of ${schritte}`);
    assert.deepEqual(w.liest, [true, false]);
  }
});

test('it speaks before the answer is finished, and loads at most one sentence ahead', async () => {
  const w = aufbau();
  w.v.strom(1, 'Der erste Satz ist lang genug, damit er allein gesprochen wird. Der zweite Satz ist auch lang genug für sich allein. Der dritte Satz ist ebenfalls lang genug für sich. Und', 'stimme');
  await ruhig(); await ruhig();
  assert.equal(w.geholt.length, 2);
  assert.deepEqual(w.gesendet.slice(0, 3).map((m) => [m.satz, m.ende || m.daten.length]), [[1, 10], [1, 20], [1, true]]);
  await w.hoeren(1);
  assert.equal(w.geholt.length, 3);
  assert.equal(w.stimmen[0], 'stimme');
});

test('what was said before a step is not said twice when the answer takes its place', async () => {
  const w = aufbau();
  w.v.strom(1, 'Ich schaue kurz in deinen Kalender.', 'x', { pause: true });
  await ruhig(); await w.hoeren(1);
  w.v.strom(1, '', 'x');
  w.v.strom(1, 'Du hast heute drei Termine und am Nachmittag frei.', 'x', { fertig: true });
  await w.alles();
  assert.deepEqual(w.geholt, ['Ich schaue kurz in deinen Kalender.', 'Du hast heute drei Termine und am Nachmittag frei.']);
});

test('silent at once: the request ends, the page is told, nothing more of this turn by itself, the button still works', async () => {
  let los;
  const w = aufbau({ antwort: async () => ({ rate: 24000, stuecke: (async function* s() { yield new Uint8Array(4); await new Promise((r) => { los = r; }); yield new Uint8Array(4); }()) }) });
  w.v.strom(3, 'Ein ganzer Satz, der lange genug dauert, um ihn zu unterbrechen. Und', 'x');
  await ruhig();
  assert.equal(w.v.still(), true);
  assert.equal(w.signal.aborted, true);
  assert.deepEqual(w.gesendet.at(-1), { still: true });
  const n = w.gesendet.length;
  los(); await ruhig();
  w.v.strom(3, 'Ein ganzer Satz, der lange genug dauert, um ihn zu unterbrechen. Und noch einer dazu.', 'x', { fertig: true });
  await ruhig();
  assert.equal(w.gesendet.length, n, 'nothing after the stop');
  assert.equal(w.v.still(), false);
  assert.deepEqual(w.liest, [true, false]);
  w.v.ganz(3, 'Nochmals von vorn.', 'x');
  await ruhig();
  assert.equal(w.v.laeuft, true);
  w.v.still();
});

test('the voice belongs to what the island shows', async () => {
  for (const [s, an] of [[{ zug: 1, zustand: 'antwortet' }, true], [{ zug: 1, zustand: 'handelt' }, true], [{ zug: 1, zustand: 'zeigt' }, false], [{ zug: 2, zustand: 'denkt' }, false], [{ zug: 1, zustand: 'ruhe' }, false], [{ zug: 1, zustand: 'antwortet', fehler: true }, false]]) {
    const w = aufbau();
    w.v.ganz(1, 'Ein Satz zum Vorlesen.', 'x');
    await ruhig();
    w.v.zeigt(s);
    assert.equal(w.v.laeuft, an, JSON.stringify(s));
    w.v.still();
  }
});

test('it does not work: the sentence of the server, and no word of the answer in the log', async () => {
  const w = aufbau({ antwort: async () => { throw Object.assign(new Error('GEHEIM'), { status: 403, satz: 'Kein Vorlesen mit deiner KI-Option.' }); } });
  w.v.ganz(1, 'GEHEIM steht hier.', 'x');
  await ruhig();
  assert.deepEqual(w.liest, [true, [false, 'Kein Vorlesen mit deiner KI-Option.']]);
  assert.deepEqual(w.log, ['vorlesen: 403']);
  const leer = aufbau({ antwort: async () => ({ rate: 24000, stuecke: (async function* s() { /* nothing */ }()) }) });
  leer.v.ganz(1, 'GEHEIM steht hier.', 'x');
  await ruhig();
  assert.deepEqual(leer.liest.at(-1), [false, GEHT_NICHT]);
});

test('a very long answer ends with a word where the rest is', async () => {
  const w = aufbau();
  w.v.ganz(1, 'Dieser Satz ist lang genug, um ihn allein zu sprechen, und kommt oft. '.repeat(100), 'x');
  for (let i = 1; w.v.laeuft && i < 200; i++) { await ruhig(); await w.hoeren(i); }
  assert.ok(w.geholt.join('').length < 3700);
  assert.equal(w.geholt.at(-1), REST);
});

test('an answer that is read aloud does not fold, twenty seconds after it does', () => {
  const lesen = (s, e) => schritt(s, e).stand;
  let s = { zustand: 'antwortet', laeuft: true, gesendet: true, zug: 1, antwort: 'Ja.' };
  s = lesen(s, { art: 'zugEnde', zug: 1, liest: true, zeit: 0 });
  assert.deepEqual([s.bis, s.liest], [null, true]);
  s = lesen(s, { art: 'drin', an: false, zeit: 5 });
  assert.equal(s.bis, null);
  s = lesen(s, { art: 'liest', an: false, zeit: 10 });
  assert.deepEqual([s.bis, s.liest], [10 + ANTWORT_MS, false]);
  s = lesen(lesen(s, { art: 'liest', an: true, zeit: 11 }), { art: 'drin', an: true, zeit: 12 });
  assert.equal(lesen(s, { art: 'liest', an: false, zeit: 13 }).bis, null, 'the pointer rests on it');
  assert.equal(schritt(RUHE, { art: 'liest', an: false, zeit: 1 }).stand, RUHE);
});

test('every bot speaks with the voice it has in the chat', () => {
  assert.equal(stimmeDesBots({ templateId: 'hr' }), '4yZGYlR0JpmqiCxBgPi5');
  assert.equal(stimmeDesBots({ templateId: 'archiv' }), stimmeDesBots({ templateId: 'archie' }));
  assert.equal(stimmeDesBots({ isDefault: true }), stimmeDesBots({ templateId: 'space' }));
  assert.equal(stimmeDesBots({ templateId: 'constructor' }), 'standard');
  assert.equal(stimmeDesBots(undefined), 'standard');
});

test('every piece ends at its own end, never by Chromium\'s reckoning (31.12.2026: 45 ms of it sounded over the next sentence)', () => {
  const { runInNewContext } = require('node:vm');
  const window = {}; const teile = [];
  class Kontext {
    currentTime = 0;
    createGain() { return { connect() {}, gain: { setTargetAtTime() {} } }; }
    createBuffer(_k, zahl, rate) { return { duration: zahl / rate, getChannelData: () => new Float32Array(zahl) }; }
    createBufferSource() { return { connect() {}, start(ab) { this.teil = { ab, dauer: this.buffer.duration, enden: [] }; teile.push(this.teil); }, stop(t) { this.teil.enden.push(t); } }; }
  }
  runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname, 'ui/ton.js'), 'utf8'), { window, Uint8Array, DataView, Map, Math });
  const ton = window.SpaceTon.erstellen({ gehoert() {}, Kontext });
  for (const n of [9601, 1915, 9601]) ton.stueck({ nr: 1, satz: 1, rate: 24000, daten: new Uint8Array(n) });
  assert.equal(teile.length, 3);
  for (const t of teile) assert.deepEqual(t.enden, [t.ab + t.dauer]);
  assert.equal(teile[2].ab, teile[0].dauer + teile[1].dauer);
  ton.stueck({ still: true });
  assert.deepEqual(teile.map((t) => t.enden.at(-1)), [0.02, 0.02, 0.02], 'quiet at once');
  // What ends sooner anyway keeps its own end
  ton.stueck({ nr: 2, satz: 1, rate: 24000, daten: new Uint8Array(480) });
  ton.stueck({ still: true });
  assert.equal(teile[3].enden.at(-1), 0.01);
});

test('off at the start, one word on switch and button, no other voice steps in', () => {
  const lesen = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, f), 'utf8');
  const quelle = lesen('insel.js');
  assert.match(quelle, /\n {2}vorlesen: false,/);
  assert.match(quelle, /case 'aufnahmeStart':\r?\n\s+vorlesen\.still\(\);/);
  assert.match(quelle, /if \(w\.art === 'senden' \|\| w\.art === 'stoppen'\) vorlesen\.still\(\);/);
  assert.match(lesen('ui/insel-ui.js'), /zeile\('Vorlesen', '', schalter\('Vorlesen'/);
  assert.match(lesen('ui/insel.html'), /id="z-lesen" hidden>Vorlesen</);
  for (const f of ['insel.js', 'vorlesen.js', 'ui/ton.js', 'ui/insel-ui.js']) assert.doesNotMatch(lesen(f), /speechSynthesis/);
  assert.doesNotMatch(lesen('ui/ton.js') + lesen('vorlesen.js'), /getUserMedia|console\./);
});
