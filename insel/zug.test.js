// node --test insel/zug.test.js — the stage (buehne.js) and the turn on the island (zug.js) with a window that is not one.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { createBuehne } = require('./buehne');
const { inselAusweichen } = require('./regeln');

const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));

/** A clock the test turns by hand */
function uhrwerk() {
  const u = { zeit: 1000, nr: 0, liste: [] };
  u.jetzt = () => u.zeit;
  u.warten = (fn, ms) => { u.liste.push({ id: ++u.nr, ab: u.zeit + ms, fn }); return u.nr; };
  u.weg = (id) => { u.liste = u.liste.filter((e) => e.id !== id); };
  u.vor = (ms) => {
    const ende = u.zeit + ms;
    for (;;) {
      const n = u.liste.filter((e) => e.ab <= ende).sort((a, b) => a.ab - b.ab)[0];
      if (!n) break;
      u.zeit = Math.max(u.zeit, n.ab); u.weg(n.id); n.fn();
    }
    u.zeit = ende;
  };
  return u;
}
function buehne() {
  const u = uhrwerk();
  const gemalt = [];
  const b = createBuehne({ zeichnen: (s) => gemalt.push(s.zustand === 'handelt' ? s.satz : s.zustand), wirkung() {}, jetzt: u.jetzt, warten: u.warten, weg: u.weg });
  return { u, gemalt, b };
}

test('die Bühne: ein Zustand bleibt lesbar, was dazwischen kam und ging, erscheint nicht', () => {
  const { u, gemalt, b } = buehne();
  b.ereignis({ art: 'handelt', satz: 'Schaut' });
  u.vor(100);
  b.ereignis({ art: 'pause' });
  u.vor(100);
  b.ereignis({ art: 'weiter' });
  u.vor(1000);
  assert.deepEqual(gemalt, ['Schaut', 'Arbeitet']);
});

test('die Bühne: die Rückfrage kommt sofort, eine Meldung geht von selbst, Esc zweimal ist einmal', () => {
  const { u, gemalt, b } = buehne();
  b.ereignis({ art: 'handelt', satz: 'Schaut' });
  b.ereignis({ art: 'fragt', frage: { id: 1 } });
  assert.deepEqual(gemalt, ['Schaut', 'fragt']);
  b.ereignis({ art: 'stopp' });
  b.ereignis({ art: 'stopp' });
  assert.equal(b.gezeigt.satz, 'Gestoppt');
  u.vor(5000);
  assert.equal(b.gezeigt.zustand, 'ruhe');
  assert.equal(u.liste.length, 0);
});

test('die Bühne: kommt der Wecker eine Millisekunde zu früh, bleibt «Fertig» trotzdem nicht stehen', () => {
  const { u, b } = buehne();
  b.ereignis({ art: 'handelt', satz: 'Schaut' });
  b.ereignis({ art: 'steuernEnde' });
  assert.equal(b.gezeigt.satz, 'Fertig');
  u.liste[0].ab -= 1;
  u.vor(5000);
  assert.equal(b.gezeigt.zustand, 'ruhe');
  assert.equal(u.liste.length, 0);
});

test('Ausweichen: zur kürzeren Seite, nur wenn der Ort unter der Insel liegt, nie aus dem Bild', () => {
  const schirm = { x: 0, y: 0, width: 1920, height: 1080 };
  const fenster = { x: 600, y: 0 };
  const flaeche = { x: 140, y: 0, width: 440, height: 40 }; // 740–1180
  const weg = (x, y, f = fenster) => inselAusweichen({ fenster: f, flaeche, punkt: { x, y }, schirm });
  assert.equal(weg(960, 300), null);
  assert.equal(weg(400, 10), null);
  assert.equal(weg(960, -200), null);
  for (const x of [760, 960, 1170]) {
    const n = weg(x, 20);
    assert.ok(n + 140 >= x + 24 || n + 580 <= x - 24, String(x));
    assert.ok(n + 140 >= 0 && n + 580 <= 1920);
  }
  assert.ok(weg(760, 20) > 600);
  assert.ok(weg(1170, 20) < 600);
  assert.equal(weg(100, 20, { x: -100, y: 0 }), -16); // links wäre aus dem Bild
});

function insel(o = {}) {
  const w = { gesendet: [], pet: [], ansicht: 'versteckt', fenster: null, stopps: 0, antworten: [], log: [], chats: [], wirkungen: [], ruht: 0, halte: [] };
  const neu = () => ({ b: { x: 600, y: 0, width: 720, height: 400 }, isDestroyed: () => false, isVisible: () => true, getBounds() { return this.b; }, setBounds(b) { this.b = { ...this.b, ...b }; } });
  const alt = Module._load;
  Module._load = function laden(name, ...rest) {
    if (name === 'electron') return { screen: { getDisplayMatching: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) } };
    return alt.call(this, name, ...rest);
  };
  delete require.cache[require.resolve('./zug')];
  const { createZug } = require('./zug');
  Module._load = alt;
  w.zug = createZug({
    fenster: () => w.fenster, ansicht: () => w.ansicht, flaechen: () => [{ x: 140, y: 0, width: 440, height: 40 }], rahmen: () => ({ x: 600 }), ueber: () => false,
    anlegen: () => { w.fenster = neu(); if (!o.stumm) setTimeout(() => { w.ansicht = 'zug'; }, 30); },
    senden: (k, d) => w.gesendet.push(d), pet: (z) => w.pet.push(z), steuern: () => ({ stopp: () => { w.stopps++; w.zug.anzeige.melden({ art: 'stopp' }); }, weiter() {}, halten() { w.halte.push('halten'); }, loslassen() { w.halte.push('loslassen'); }, antwort: (id, ja) => w.antworten.push([id, ja]) }), log: (z) => w.log.push(z),
    imChat: (f, n) => w.chats.push(n ? `${f}#${n}` : f), ruht: () => { w.ruht++; }, bot: () => 'Postino', wirkung: (e) => w.wirkungen.push(e),
  });
  return w;
}

test('ein Zug ohne Insel: das Fenster kommt, und erst wenn die Seite ihn zeigt, geht es weiter', async () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Schaut' });
  assert.equal(w.zug.anzeige.sichtbar(), false);
  await w.zug.anzeige.auftreten();
  assert.equal(w.zug.anzeige.sichtbar(), true);
  assert.equal(w.zug.jetzt().gesicht, 'arbeitet');
  w.zug.aus();
});

test('Stopp auf der Insel hält die Steuerung einmal an; ein verschwundenes Fenster auch', async () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Schaut' });
  w.zug.taste('stopp');
  assert.equal(w.stopps, 1);
  assert.equal(w.zug.jetzt().satz, 'Gestoppt');
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Schaut' });
  w.zug.fensterWeg();
  assert.equal(w.stopps, 2);
  w.zug.fensterWeg();
  assert.equal(w.stopps, 2);
  w.zug.aus();
});

test('«Im Chat öffnen» führt in das Gespräch des Zugs, sonst nirgends hin', () => {
  const w = insel();
  w.zug.taste('chat');
  w.zug.anzeige.melden({ art: 'frage', text: 'Was steht an?', bot: null });
  assert.equal(w.zug.jetzt().bot, 'Postino');
  w.zug.anzeige.melden({ art: 'zugEnde', zug: 1, faden: 'f1', imChat: true });
  w.zug.taste('chat');
  assert.deepEqual(w.chats, ['f1']);
  assert.equal(w.zug.stand().zustand, 'ruhe');
  w.zug.aus();
});

test('ist die Antwort zu, erfährt es, wer das Gezeigte noch hält; der alte Zug geht nie an die Seite der Insel', () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'frage', text: 'Was steht an?', bot: null });
  w.zug.anzeige.melden({ art: 'teil', zug: 1, text: 'Viel.' });
  w.zug.anzeige.melden({ art: 'zeigen', hoert: true });
  assert.equal('daneben' in w.zug.jetzt(), false);
  assert.deepEqual(w.halte, ['halten']);
  assert.ok(w.gesendet.every((s) => !('daneben' in s)));
  w.zug.anzeige.melden({ art: 'gewaehlt', ziel: true });
  w.zug.anzeige.melden({ art: 'satz', text: '' });
  assert.equal(w.ruht, 0);
  assert.deepEqual(w.halte, ['halten', 'loslassen']);
  w.zug.taste('stopp');
  assert.equal(w.ruht, 1);
  w.zug.aus();
});

test('ein Stopp erreicht die Steuerung und den, der den Zug fährt', () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'frage', text: 'Was steht an?', bot: null });
  w.zug.esc();
  assert.equal(w.stopps, 1);
  assert.deepEqual(w.wirkungen.map((x) => [x.art, x.zug]), [['senden', 1], ['stoppen', 1]]);
  w.zug.aus();
});

test('Esc beim Steuern gehört dem Haken der Steuerung, sonst der Insel', () => {
  const w = insel();
  assert.equal(w.zug.esc(), false);
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Drückt Esc' });
  assert.equal(w.zug.esc(), false);
  assert.equal(w.stopps, 0);
  w.zug.aus();
  w.zug.anzeige.melden({ art: 'zeigen', hoert: false });
  assert.equal(w.zug.esc(), true);
  assert.equal(w.zug.jetzt().zustand, 'ruhe');
  w.zug.aus();
});

test('die Insel gleitet zur Seite und nach dem Zug wieder heim', async () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Klickt' });
  await w.zug.anzeige.auftreten();
  await w.zug.anzeige.ausweichen({ x: 1100, y: 20 });
  const x = w.fenster.getBounds().x;
  assert.ok(x + 580 <= 1100 - 24, String(x));
  w.zug.heim();
  await schlafen(300);
  assert.equal(w.fenster.getBounds().x, 600);
  w.zug.aus();
});

test('was gefragt, gezeigt und geantwortet wird, geht nur an die Insel: nicht ans Pet, nicht ins Protokoll', () => {
  const w = insel();
  w.zug.anzeige.melden({ art: 'handelt', satz: 'Klickt auf «GEHEIM»' });
  w.zug.anzeige.melden({ art: 'fragt', frage: { id: 1, ziel: 'GEHEIM', text: 'GEHEIM' } });
  assert.match(JSON.stringify(w.gesendet), /GEHEIM/);
  assert.doesNotMatch(JSON.stringify([w.pet, w.log]), /GEHEIM/);
  w.zug.aus();
});
