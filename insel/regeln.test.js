const test = require('node:test');
const assert = require('node:assert/strict');
const {
  HALTEN_MIN_MS, DOPPEL_MS, MAX_AUFNAHME_MS,
  diktatTaste, inselRahmen, streifenUnter, pillenRahmen, imRechteck, inselLage, multipart, diktatFehler,
} = require('./regeln');
const { GESICHT_PX, gesichtDatei, teamFuerInsel } = require('./regeln');

const ab = (taste, folge) => folge.map(([art, zeit]) => taste.ereignis({ art, zeit }));

test('hold right Ctrl, speak, let go → paste', () => {
  const t = diktatTaste();
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['diktatRunter', 30], ['diktatHoch', HALTEN_MIN_MS + 500]]), [['aufnahmeStart'], [], ['senden']]);
  assert.equal(t.zustand, 'ruhe');
});

test('a short tap alone is thrown away after the double-tap window', () => {
  const t = diktatTaste();
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['diktatHoch', 90], ['takt', 90 + DOPPEL_MS - 1], ['takt', 90 + DOPPEL_MS]]), [['aufnahmeStart'], [], [], ['verwerfen']]);
});

test('two quick taps → hands-free, one more tap sends', () => {
  const t = diktatTaste();
  const r = ab(t, [['diktatRunter', 0], ['diktatHoch', 80], ['diktatRunter', 200], ['diktatHoch', 260], ['andere', 900], ['diktatRunter', 5000], ['diktatHoch', 5080]]);
  assert.deepEqual(r, [['aufnahmeStart'], [], ['freihand', 'gehalten'], [], [], ['senden'], []]);
  assert.equal(t.zustand, 'ruhe');
});

test('right Ctrl as part of a shortcut is dropped silently', () => {
  const t = diktatTaste();
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['andere', 40], ['diktatHoch', 900]]), [['aufnahmeStart'], ['verwerfen'], []]);
});

test('Esc cancels while holding and hands-free', () => {
  const t = diktatTaste();
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['esc', 1500]]), [['aufnahmeStart'], ['abbrechen']]);
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['diktatHoch', 50], ['diktatRunter', 150], ['esc', 3000]]), [['aufnahmeStart'], [], ['freihand', 'gehalten'], ['abbrechen']]);
  assert.deepEqual(ab(t, [['esc', 10]]), [[]]);
});

test('a recording never runs forever', () => {
  const t = diktatTaste();
  assert.deepEqual(ab(t, [['diktatRunter', 0], ['takt', MAX_AUFNAHME_MS]]), [['aufnahmeStart'], ['gehalten', 'senden']]);
  // still holding the key: its release must not start anything
  assert.deepEqual(ab(t, [['diktatHoch', MAX_AUFNAHME_MS + 10]]), [[]]);
  assert.equal(t.zustand, 'ruhe');
});

test('windows sit top centre and above the taskbar', () => {
  assert.deepEqual(inselRahmen({ x: 0, y: 0, width: 1920, height: 1080 }, 680, 300), { x: 620, y: 0, width: 680, height: 300 });
  assert.deepEqual(inselRahmen({ x: -1920, y: 0, width: 1920, height: 1080 }, 680, 300), { x: -1300, y: 0, width: 680, height: 300 });
  assert.deepEqual(pillenRahmen({ x: 0, y: 0, width: 1920, height: 1040 }, 320, 120, 8), { x: 800, y: 912, width: 320, height: 120 });
});

test('point in rectangle with margin', () => {
  const r = { x: 100, y: 0, width: 200, height: 40 };
  assert.equal(imRechteck({ x: 100, y: 0 }, r), true);
  assert.equal(imRechteck({ x: 300, y: 10 }, r), false);
  assert.equal(imRechteck({ x: 305, y: 10 }, r, 6), true);
  assert.equal(imRechteck({ x: 5, y: 5 }, null), false);
});

test('island state from the app answers', () => {
  const lage = inselLage({
    laufend: { laufend: [{ id: 'r1', titel: 'Offerte prüfen', bot: 'Offerten-Bot', start: '2026-10-27T10:00:00Z' }], fertig: [], freigaben: 2 },
    freigaben: { approvals: [{ id: 'a1', title: 'Mail an Huber', summary: 'Antwort auf die Offerte', kind: 'email_send', bot_id: 'b1' }] },
    team: { bots: [{ id: 'b1', name: 'SPACE Bot', color: 'sky', isDefault: true }, { id: 'b2', name: 'Alt', color: 'red', archivedAt: '2026-01-01' }] },
    profil: { access: { plan: 'standard' }, nickname: 'Giannino' },
    sprache: { stt: true, tts: true, dienst: { name: 'OpenAI Whisper', ort: 'USA', server: true } },
  });
  assert.equal(lage.angemeldet, true);
  assert.equal(lage.steno, false);
  assert.equal(lage.name, 'Giannino');
  assert.deepEqual(lage.diktatDienst, { name: 'OpenAI Whisper', ort: 'USA', server: true });
  assert.equal(inselLage({ profil: {} }).diktatDienst, null);
  assert.equal(lage.laufend.length, 1);
  assert.equal(lage.freigabenZahl, 2);
  assert.equal(lage.freigaben[0].titel, 'Mail an Huber');
  assert.deepEqual(lage.team.map((b) => b.id), ['b1']);
  const leer = inselLage();
  assert.equal(leer.angemeldet, false);
  assert.deepEqual(leer.laufend, []);
  // Seit 01.12.2026 ist das Paket Steno im Team: die Insel zeigt keinen Steno-Modus mehr
  assert.equal(inselLage({ profil: { access: { plan: 'spacebot' } } }).steno, false);
});

test('Steno im Meeting: die Uhr läuft nur, solange er aufnimmt', () => {
  const start = '2026-12-31T09:00:00.000Z';
  const uhr = (x) => inselLage({ profil: {}, laufend: { laufend: [{ id: 'steno:b1', bot: 'Steno', art: 'meeting', meetingId: 'm1', start, ...x }] } }).laufend[0].start;
  assert.equal(uhr({ titel: 'Im Meeting: Jour fixe', nimmtAuf: false }), null, 'im Meeting, nimmt noch nicht auf');
  assert.equal(uhr({ titel: 'Nimmt auf: Jour fixe', nimmtAuf: true }), start);
  assert.equal(uhr({ titel: 'Pausiert: Jour fixe', nimmtAuf: true, pausiert: true }), null, 'in der Pause');
  // A server from before `nimmtAuf`
  assert.equal(uhr({ titel: 'Wartet im Warteraum: Jour fixe' }), null);
  assert.equal(uhr({ titel: 'Nimmt auf: Jour fixe' }), start);
  // Work of a bot counts as ever
  assert.equal(inselLage({ profil: {}, laufend: { laufend: [{ id: 'r1', titel: 'Offerte', bot: 'Postino', start }] } }).laufend[0].start, start);
});

test('a bot brings his face: the file with every pixel of this screen, only from the app\'s own portraits', () => {
  // as GET /api/team?gesicht=18 answers it
  const NORMA = '/images/bots/norma-icon-18.webp?v=22&g=18 18w, /images/bots/norma-icon-23.webp?v=22&g=18 23w, /images/bots/norma-icon-27.webp?v=22&g=18 27w, /images/bots/norma-icon-36.webp?v=22&g=18 36w';
  assert.equal(GESICHT_PX, 18);
  assert.equal(gesichtDatei(NORMA, 18), '/images/bots/norma-icon-18.webp?v=22&g=18');
  assert.equal(gesichtDatei(NORMA, 18 * 1.25), '/images/bots/norma-icon-23.webp?v=22&g=18');
  assert.equal(gesichtDatei(NORMA, 36), '/images/bots/norma-icon-36.webp?v=22&g=18');
  assert.equal(gesichtDatei(NORMA, 54), '/images/bots/norma-icon-36.webp?v=22&g=18', 'grösser als alles: die grösste');
  for (const fremd of [undefined, null, 7, '', 'https://boese.ch/images/bots/a-18.webp 18w', '//boese.ch/a.webp 18w', '/images/bots/../../api/profile 18w', '/api/profile 18w', '/images/bots/norma.webp']) {
    assert.equal(gesichtDatei(fremd, 18), null, String(fremd));
  }
});

test('the team for the island: all bots but the archived ones, each with his picture once it is there', () => {
  const bots = [{ id: 'chef', name: 'SPACE Bot', color: 'sky', isDefault: true, gesicht: 'A 18w' }, { id: 'alt', name: 'Alt', archivedAt: '2026-01-01' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, name: `Bot ${i}`, color: 'teal', gesicht: `B${i} 18w` }))];
  const da = { 'A 18w': 'data:a' };
  const team = teamFuerInsel({ bots }, (srcset) => da[srcset]);
  assert.equal(team.length, 13);
  assert.deepEqual(team[0], { id: 'chef', name: 'SPACE Bot', farbe: 'sky', standard: true, gesicht: 'data:a' });
  assert.equal(team[1].gesicht, null);
  // an older app sends no faces, and nothing is fetched
  assert.equal(teamFuerInsel({ bots: [{ id: 'x', name: 'X' }] })[0].gesicht, null);
  assert.deepEqual(teamFuerInsel(null), []);
  assert.equal(inselLage({ profil: {}, team: { bots }, bild: (srcset) => da[srcset] }).team[0].gesicht, 'data:a');
});

test('multipart body carries the file', () => {
  const { typ, koerper } = multipart('audio', 'diktat.webm', 'audio/webm', Buffer.from('abc'));
  const grenze = typ.split('boundary=')[1];
  const text = koerper.toString();
  assert.ok(text.startsWith(`--${grenze}\r\n`));
  assert.ok(text.includes('name="audio"; filename="diktat.webm"'));
  assert.ok(text.includes('Content-Type: audio/webm\r\n\r\nabc\r\n'));
  assert.ok(text.endsWith(`--${grenze}--\r\n`));
});

test('dictation errors in German', () => {
  assert.equal(diktatFehler(401, null), 'Bitte zuerst in SPACE Engine anmelden.');
  assert.equal(diktatFehler(403, { error: 'Sprache ist mit «Nur Schweiz» gesperrt.' }), 'Sprache ist mit «Nur Schweiz» gesperrt.');
  assert.equal(diktatFehler(500, {}), 'Das Diktat liess sich nicht lesen.');
});

test('the pill buttons: dictate hands-free, finish', () => {
  const t = diktatTaste();
  assert.deepEqual(t.freihand(0), ['aufnahmeStart', 'freihand', 'gehalten']);
  assert.deepEqual(t.freihand(10), []);
  assert.deepEqual(t.ereignis({ art: 'andere', zeit: 500 }), []);
  assert.deepEqual(t.fertig(), ['senden']);
  assert.equal(t.zustand, 'ruhe');
  assert.deepEqual(t.fertig(), []);
});

// ---- the SPACE Pet ----

const {
  DOESEN_MS, SCHLAFEN_MS, REAKTION_PAUSE_MS, WURF_MS,
  petRahmen, petLage, petAnRand, petGleiten, petArbeitsbereich, TASKLEISTE_DIP, inEcke, petVersteckBis, petVersteckt, petWachheit, petReaktion,
  lokalerTag, naechsterTag, petZaehlen, petLevel, petTooltip, wurfBogen, wurfLenkung, wurfOrt, wurfText, petFarbe,
} = require('./regeln');

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const FENSTER = { breite: 400, hoehe: 230 };
const FIGUR = { x: 320, y: 110, width: 52, height: 114 }; // window-local body of the figure

test('pet: bottom right by default, a remembered spot is kept, the figure never leaves the work area', () => {
  assert.deepEqual(petRahmen(WA, 400, 230), { x: 1520, y: 810, width: 400, height: 230 });
  assert.deepEqual(petLage(null, WA, FENSTER, FIGUR), { x: 1520, y: 810 });
  assert.deepEqual(petLage({ x: 'a', y: 5 }, WA, FENSTER, FIGUR), { x: 1520, y: 810 });
  assert.deepEqual(petLage({ x: 600, y: 300 }, WA, FENSTER, FIGUR), { x: 600, y: 300 });
  // pushed past the left edge: the body stops at the edge (the window may hang over)
  assert.deepEqual(petLage({ x: -2000, y: -500 }, WA, FENSTER, FIGUR), { x: -320, y: -110 });
  // pushed past the bottom right: the body stops in the corner
  assert.deepEqual(petLage({ x: 5000, y: 5000 }, WA, FENSTER, FIGUR), { x: 1920 - 372, y: 1040 - 224 });
});

test('pet: only the corner itself opens the hide menu', () => {
  const standard = petLage(null, WA, FENSTER, FIGUR);   // the figure sits 28 px from the right edge
  assert.equal(inEcke(standard, WA, FIGUR), false);
  assert.equal(inEcke({ x: 1920 - 372, y: 1040 - 224 }, WA, FIGUR), true);
  assert.equal(inEcke({ x: 1920 - 372 - 5, y: 1040 - 224 - 5 }, WA, FIGUR), true);
  assert.equal(inEcke({ x: 1920 - 372 - 20, y: 1040 - 224 }, WA, FIGUR), false);
  assert.equal(inEcke({ x: 1920 - 372, y: 1040 - 224 - 20 }, WA, FIGUR), false);
});

test('pet: hidden for a minute, an hour, or until brought back', () => {
  const t = 1_000_000;
  assert.equal(petVersteckBis('1min', t), t + 60_000);
  assert.equal(petVersteckBis('1std', t), t + 3_600_000);
  assert.equal(petVersteckBis('immer', t), -1);
  assert.equal(petVersteckBis('abbrechen', t), 0);
  assert.equal(petVersteckt(0, t), false);
  assert.equal(petVersteckt(t + 1, t), true);
  assert.equal(petVersteckt(t - 1, t), false);
  assert.equal(petVersteckt(-1, t), true);
  assert.equal(petVersteckt(undefined, t), false);
});

test('pet: dozes after 2 minutes, sleeps after 10', () => {
  assert.equal(petWachheit(0), 'wach');
  assert.equal(petWachheit(DOESEN_MS - 1), 'wach');
  assert.equal(petWachheit(DOESEN_MS), 'doest');
  assert.equal(petWachheit(SCHLAFEN_MS - 1), 'doest');
  assert.equal(petWachheit(SCHLAFEN_MS), 'schlaeft');
});

test('pet: reactions to what was said, at most one every 30 s', () => {
  assert.equal(petReaktion('Vielen Dank für die Offerte.', 5, null, 1000), 'herz');
  assert.equal(petReaktion('merci vilmal', 2, null, 1000), 'herz');
  assert.equal(petReaktion('Kommst du morgen?', 3, null, 1000), 'frage');
  assert.equal(petReaktion('Das Protokoll ist fertig', 4, null, 1000), 'huepfer');
  assert.equal(petReaktion('Erledigt.', 1, null, 1000), 'huepfer');
  assert.equal(petReaktion('Wort '.repeat(80), 80, null, 1000), 'daumen');
  assert.equal(petReaktion('Wort '.repeat(79), 79, null, 1000), null);
  assert.equal(petReaktion('Dankbarkeit ist fertigdankend', 3, null, 1000), null); // whole words only
  // priority: thanks before a question before done
  assert.equal(petReaktion('Danke, ist das fertig?', 4, null, 1000), 'herz');
  assert.equal(petReaktion('Ist das fertig?', 3, null, 1000), 'frage');
  // the pause
  assert.equal(petReaktion('Danke', 1, 1000, 1000 + REAKTION_PAUSE_MS - 1), null);
  assert.equal(petReaktion('Danke', 1, 1000, 1000 + REAKTION_PAUSE_MS), 'herz');
});

test('pet: words today, words ever, a streak of days, a level', () => {
  assert.equal(lokalerTag(new Date(2026, 9, 30, 23, 59)), '2026-10-30');
  assert.equal(naechsterTag('2026-10-31'), '2026-11-01');
  assert.equal(naechsterTag('2026-12-31'), '2027-01-01');
  assert.equal(naechsterTag('kaputt'), null);
  let z = petZaehlen(undefined, 12, '2026-10-30');
  assert.deepEqual(z, { tag: '2026-10-30', heute: 12, gesamt: 12, streak: 1 });
  z = petZaehlen(z, 8, '2026-10-30');
  assert.deepEqual(z, { tag: '2026-10-30', heute: 20, gesamt: 20, streak: 1 });
  z = petZaehlen(z, 5, '2026-10-31');                       // the next day: the streak grows
  assert.deepEqual(z, { tag: '2026-10-31', heute: 5, gesamt: 25, streak: 2 });
  z = petZaehlen(z, 0, '2026-11-02');                       // a new day, nothing said yet: today 0, streak untouched
  assert.deepEqual(z, { tag: '2026-10-31', heute: 0, gesamt: 25, streak: 2 });
  z = petZaehlen(z, 3, '2026-11-03');                       // a day skipped: back to 1
  assert.deepEqual(z, { tag: '2026-11-03', heute: 3, gesamt: 28, streak: 1 });
  assert.deepEqual(petZaehlen({ tag: '2026-11-03', heute: 'x', gesamt: -4, streak: 1.7 }, 2, '2026-11-03'), { tag: '2026-11-03', heute: 2, gesamt: 2, streak: 1 });
  assert.equal(petLevel(0), 1);
  assert.equal(petLevel(999), 1);
  assert.equal(petLevel(1000), 2);
  assert.equal(petLevel(5000), 3);
  assert.equal(petLevel(25_000), 4);
  assert.equal(petLevel(100_000), 5);
  assert.equal(petLevel(1e9), 5);
  assert.equal(petTooltip({ heute: 320, gesamt: 1200, streak: 4 }), 'Heute 320 Wörter · Level 2 · 4 Tage');
  assert.equal(petTooltip({ heute: 1, gesamt: 1, streak: 1 }, 'Pixel'), 'Pixel · Heute 1 Wort · Level 1 · 1 Tag');
  assert.equal(petTooltip(null, '  '), 'Heute 0 Wörter · Level 1 · 0 Tage');
});

test('pet: the throw flies in an arc from the pet to the pointer and lands within 450 ms', () => {
  assert.ok(WURF_MS <= 450);
  const von = { x: 1800, y: 900 };
  const nach = { x: 600, y: 300 };
  assert.deepEqual(wurfBogen(von, nach, 0), von);
  assert.deepEqual(wurfBogen(von, nach, 1), nach);
  const mitte = wurfBogen(von, nach, 0.5);
  assert.equal(mitte.x, 1200);
  assert.ok(mitte.y < 600 - 100, 'the arc rises above the straight line');
  assert.ok(mitte.y >= 600 - 160);
  // a tiny throw still lifts a little
  assert.ok(wurfBogen({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.5).y <= -36);
  assert.deepEqual(wurfBogen(von, nach, 1.5), nach);
  assert.equal(wurfText('Guten Tag Herr Huber, danke für die Offerte'), 'Guten Tag Herr Huber, …');
  assert.equal(wurfText('  Hallo  '), 'Hallo');
  assert.equal(wurfText('Donaudampfschifffahrtsgesellschaft'), 'Donaudampfschifffahrtsg…');
  assert.equal(wurfText(''), '');
});

test('Wurf: eine genauere Stelle im Flug übernimmt er ohne Sprung, sonst gar nicht', () => {
  const von = { x: 1800, y: 1000 }; const nach = { x: 900, y: 500 }; const neu = { x: 720, y: 480 };
  const ab = 0.3;
  const zu = wurfLenkung(von, nach, neu, ab, 400);
  assert.ok(zu);
  assert.deepEqual(wurfOrt(von, nach, ab, zu), wurfBogen(von, nach, ab), 'es beginnt genau dort, wo die Blase ist');
  const ende = wurfOrt(von, nach, 1, zu);
  assert.ok(Math.hypot(ende.x - neu.x, ende.y - neu.y) < 1e-6, 'und endet genau an der neuen Stelle');
  // In pictures of 60 a second: no step much longer than one of the throw as it was, no sudden change of pace
  const schritte = (z) => { const l = []; for (let ms = 0; ms + 16 <= 400; ms += 16) { const a = wurfOrt(von, nach, ms / 400, z); const b = wurfOrt(von, nach, (ms + 16) / 400, z); l.push({ x: b.x - a.x, y: b.y - a.y }); } return l; };
  const laenge = (s) => Math.hypot(s.x, s.y);
  const ruck = (l) => Math.max(...l.slice(1).map((s, i) => Math.hypot(s.x - l[i].x, s.y - l[i].y)));
  assert.ok(Math.max(...schritte(zu).map(laenge)) <= Math.max(...schritte(null).map(laenge)) * 2);
  assert.ok(ruck(schritte(zu)) <= 8, `${ruck(schritte(zu))} px`);
  assert.equal(wurfLenkung(von, nach, neu, 0.7, 400), null, 'zu spät');
  assert.equal(wurfLenkung(von, nach, { x: 100, y: 100 }, 0.3, 400), null, 'zu weit');
  assert.equal(wurfLenkung(von, nach, neu, 1.2, 400), null, 'schon gelandet');
  assert.deepEqual(wurfOrt(von, nach, 0.5), wurfBogen(von, nach, 0.5));
});

test('pet: wears the colour of the bot in the chat, else the default bot', () => {
  assert.equal(petFarbe({ aktiverBot: { farbe: 'amber' }, team: [{ standard: true, farbe: 'red' }] }), '251,191,36');
  assert.equal(petFarbe({ team: [{ farbe: 'red' }, { standard: true, farbe: 'emerald' }] }), '52,211,153');
  assert.equal(petFarbe({ aktiverBot: { farbe: 'neon' } }), '51,170,255');
  assert.equal(petFarbe(null), '51,170,255');
});

test('pet: an auto-hidden taskbar (work area = display) costs 48 DIP at the bottom, a visible one nothing', () => {
  assert.deepEqual(petArbeitsbereich(WA, { x: 0, y: 0, width: 1920, height: 1080 }), WA);
  assert.deepEqual(petArbeitsbereich({ x: 0, y: 0, width: 1920, height: 1080 }, { x: 0, y: 0, width: 1920, height: 1080 }), { x: 0, y: 0, width: 1920, height: 1080 - TASKLEISTE_DIP });
  assert.deepEqual(petArbeitsbereich(WA, null), WA);
});

// ---- S4: filler words out, nothing else ----
const { aufraeumen } = require('./regeln');

test('filler words go, with the comma that sets them off', () => {
  const faelle = [
    ['Ich, äh, komme morgen.', 'Ich komme morgen.'],
    ['Äh, ich komme.', 'Ich komme.'],
    ['Ich komme äh morgen.', 'Ich komme morgen.'],
    ['Ich komme, äh.', 'Ich komme.'],
    ['Ähm ähm, ja.', 'Ja.'],
    ['Gut. Äh, wir starten.', 'Gut. Wir starten.'],
    ['Ich weiss äh... nicht.', 'Ich weiss nicht.'],
    ['Ich hab ähm 3 Stück.', 'Ich hab 3 Stück.'],
    ['Das kostet, hm, etwa 200 Franken.', 'Das kostet etwa 200 Franken.'],
    ['Öhm also gut.', 'Also gut.'],
    ['Hm.', ''],
    ['Hm? Was meinst du?', 'Was meinst du?'],
    ['Gut. Hm? Weiter.', 'Gut. Weiter.'],
    ['Kommst du, äh?', 'Kommst du?'],
    ['a; äh b', 'a; b'],
    ['Zeile eins\näh\nZeile zwei', 'Zeile eins\nZeile zwei'],
    ['Wenn du kommst, äh, dann gehen wir.', 'Wenn du kommst dann gehen wir.'],
    ['Hm. Ja.', 'Ja.'],
    ['Gut. Hm. Weiter.', 'Gut. Weiter.'],
    ['Hmm.\nJa', 'Ja'],
    ['Echt?? Hm. Gut', 'Echt?? Gut'],
    ['Text\nähm ich', 'Text\nich'],
    ['Text.\nÄhm, ja', 'Text.\nJa'],
    ['Ja äh\nNein', 'Ja\nNein'],
    ['Zeile\r\näh\r\nWeiter', 'Zeile\r\nWeiter'],
    ['Ja\n\näh\n\nNein', 'Ja\n\nNein'],
    ['So.\näh?\nWeiter', 'So.\nWeiter'],
    ['Ja\näh', 'Ja'],
    ['Gut; äh; weiter', 'Gut; weiter'],
    ['  - zwei\nÄh, drei', '  - zwei\nDrei'],
    ['Und dann … ? Äh, ja.', 'Und dann … ? Ja.'],
  ];
  for (const [rein, raus] of faelle) assert.equal(aufraeumen(rein), raus, rein);
});

test('a text without a filler comes back character for character', () => {
  const gleich = [
    'Kunden, die die Rechnung bezahlt haben, bekommen eine Quittung.',
    'Ich weiss, dass das das Beste ist.',
    'Herr Hmmm kommt um zehn.',
    'Mhm, genau so.',
    'Ohm ist die Einheit.',
    'z. B. ca. drei Stück',
    '  zwei  Leerzeichen  ',
    'Ähnlich wie Hamburg und Hämmer.',
    'Ich kaufe bei HM ein.',
    'ÄH ist eine Abkürzung.',
    'Noch 5 hm weit.',
    'Die äh-Laute zählen.',
    'Zeile\r\nzwei',
    '',
  ];
  for (const t of gleich) assert.equal(aufraeumen(t), t, t);
  assert.equal(aufraeumen(null), null);
});

// ---- S1: the sheet «Diktat», the tray and the app change settings through one check ----
const { einstellungPruefen, tasteVon } = require('./regeln');

test('the key: «Strg rechts» or «Aus», stored as diktat (a step back to 1.0.15 keeps working)', () => {
  assert.deepEqual(einstellungPruefen('taste', 'aus'), { diktat: false });
  assert.deepEqual(einstellungPruefen('taste', 'strgRechts'), { diktat: true });
  assert.equal(einstellungPruefen('taste', 'shiftRechts'), null);
  assert.equal(einstellungPruefen('taste', true), null);
  assert.equal(tasteVon({ diktat: false }), 'aus');
  assert.equal(tasteVon({ diktat: true }), 'strgRechts');
  assert.equal(tasteVon({}), 'strgRechts');
});

test('switches stay switches; the page of 1.0.15 still may send diktat and hoverOeffnen', () => {
  assert.deepEqual(einstellungPruefen('diktat', 0), { diktat: false });
  assert.deepEqual(einstellungPruefen('hoverOeffnen', true), { hoverOeffnen: true });
  assert.deepEqual(einstellungPruefen('toene', 'ja'), { toene: true });
  assert.deepEqual(einstellungPruefen('pet', true), { pet: true, petVersteckt: 0 });
  assert.deepEqual(einstellungPruefen('pet', false), { pet: false });
  for (const k of ['petName', 'petLage', 'petZaehler', 'irgendwas', '__proto__']) assert.equal(einstellungPruefen(k, true), null, k);
});

// ---- S2: the last dictation, 10 minutes, in memory only ----
const { LETZTES_MS, nochDa } = require('./regeln');

test('the last dictation can be pasted again for 10 minutes', () => {
  assert.equal(nochDa({ text: 'Hallo', zeit: 0 }, LETZTES_MS - 1), true);
  assert.equal(nochDa({ text: 'Hallo', zeit: 0 }, LETZTES_MS), false);
  assert.equal(nochDa({ text: '', zeit: 0 }, 1), false);
  assert.equal(nochDa(null, 1), false);
});

// ---- S5: drag the island along the top edge ----
const { ZIEH_SCHWELLE, inselZiehen, inselAnteil } = require('./regeln');

test('the island sits where it was dragged, on screen', () => {
  const b = { x: 0, y: 0, width: 4096, height: 1152 };
  assert.deepEqual(inselRahmen(b, 720, 320), { x: 1688, y: 0, width: 720, height: 320 });
  assert.equal(inselRahmen(b, 720, 320, 0.5).x, 1688);
  assert.equal(inselRahmen(b, 720, 320, 0).x, 0);
  assert.equal(inselRahmen(b, 720, 320, 1).x, 4096 - 720);
  assert.equal(inselRahmen(b, 720, 320, 0.25).x, 1024 - 360);
  // the strip and the panel share the centre, on every screen, in every size, also where the edge holds the panel
  for (const width of [682, 683, 719, 720, 819, 1279, 1280, 1920, 4096]) {
    for (const breite of [612, 720, 864]) {
      for (const a of [0, 0.1, 0.3, 0.5, 0.93, 1]) {
        const panel = inselRahmen({ x: -50, y: 7, width, height: 700 }, breite, 320, a);
        const streifen = streifenUnter(panel, 300, 10);
        assert.equal(streifen.x + 150, panel.x + breite / 2, `${width} ${breite} ${a}`);
        assert.deepEqual([streifen.y, streifen.width, streifen.height], [7, 300, 10]);
        assert.ok(streifen.x >= -50 && streifen.x + 300 <= -50 + width, 'the handle is on the screen');
      }
    }
  }
  // a screen narrower than the window: in the middle, not pushed to one side
  assert.equal(inselRahmen({ x: 0, y: 0, width: 682, height: 512 }, 720, 400).x, -19);
});

test('a press that moves less than the threshold is a click; more is a drag, clamped', () => {
  const b = { x: 0, y: 0, width: 1920, height: 1080 };
  const start = { zeigerX: 1000, fensterX: 600, gezogen: false };
  assert.equal(inselZiehen(start, { x: 1000 + ZIEH_SCHWELLE - 1 }, b, 720), null);
  assert.equal(inselZiehen(start, { x: 1100 }, b, 720), 700);
  assert.equal(inselZiehen(start, { x: -5000 }, b, 720), 0);
  assert.equal(inselZiehen(start, { x: 9000 }, b, 720), 1200);
  assert.equal(inselZiehen({ ...start, gezogen: true }, { x: 1002 }, b, 720), 602);
  assert.ok(Math.abs(inselAnteil(600, b, 720) - (960 / 1920)) < 1e-9);
  assert.equal(inselRahmen(b, 720, 320, inselAnteil(123, b, 720)).x, 123);
});

// ---- S7: size, look, what the island shows, microphone ----
const { groesseFaktor, aussehenWirksam, lageFuerInsel, freigabenAbfragen, mikrofonPruefen } = require('./regeln');

test('size: three steps, «gross» only with room', () => {
  assert.equal(groesseFaktor({ inselGroesse: 'klein' }, 1920), 0.85);
  assert.equal(groesseFaktor({ inselGroesse: 'normal' }, 1920), 1);
  assert.equal(groesseFaktor({ inselGroesse: 'gross' }, 1920), 1.2);
  assert.equal(groesseFaktor({ inselGroesse: 'gross' }, 1100), 1);
  assert.equal(groesseFaktor({ inselGroesse: 'riesig' }, 1920), 1);
  assert.equal(groesseFaktor({}, 1920), 1);
});

test('look: like the app (its data-theme), else Windows; or fixed', () => {
  assert.equal(aussehenWirksam({ inselAussehen: 'app', appAussehen: 'liquid-glass' }, true), 'hell');
  assert.equal(aussehenWirksam({ inselAussehen: 'app', appAussehen: 'dark' }, false), 'dunkel');
  assert.equal(aussehenWirksam({ inselAussehen: 'app', appAussehen: null }, false), 'hell');
  assert.equal(aussehenWirksam({}, true), 'dunkel');
  assert.equal(aussehenWirksam({ inselAussehen: 'hell', appAussehen: 'dark' }, true), 'hell');
  assert.equal(aussehenWirksam({ inselAussehen: 'dunkel' }, false), 'dunkel');
});

test('what the island shows: runs and approvals hidden only in its copy; approvals fetched only when shown', () => {
  const l = { laufend: [{ id: 'a' }], fertig: [{ id: 'b' }], freigaben: [{ id: 'c' }], freigabenZahl: 1, steno: false };
  assert.deepEqual(lageFuerInsel(l, {}), l);
  const ohneLaeufe = lageFuerInsel(l, { zeigtLaeufe: false });
  assert.deepEqual([ohneLaeufe.laufend, ohneLaeufe.fertig, ohneLaeufe.freigaben.length], [[], [], 1]);
  const ohneFreigaben = lageFuerInsel(l, { zeigtFreigaben: false });
  assert.deepEqual([ohneFreigaben.freigaben, ohneFreigaben.freigabenZahl, ohneFreigaben.laufend.length], [[], 0, 1]);
  assert.equal(l.freigabenZahl, 1, 'the original (for the tray) stays untouched');
  assert.equal(freigabenAbfragen({}, 2), true);
  assert.equal(freigabenAbfragen({}, 0), false);
  assert.equal(freigabenAbfragen({ zeigtFreigaben: false }, 2), false);
});

test('microphone: a device with id and name, or the default; Windows pseudo devices count as default', () => {
  assert.deepEqual(mikrofonPruefen({ id: 'abc', name: 'Headset' }), { id: 'abc', name: 'Headset' });
  assert.equal(mikrofonPruefen(null), null);
  assert.equal(mikrofonPruefen({ id: 'default', name: 'Standard' }), null);
  assert.equal(mikrofonPruefen({ id: 'communications' }), null);
  assert.equal(mikrofonPruefen({ id: '' }), undefined);
  assert.equal(mikrofonPruefen('abc'), undefined);
  assert.equal(mikrofonPruefen({ id: 'x'.repeat(201) }), undefined);
  assert.deepEqual(einstellungPruefen('mikrofon', { id: 'abc', name: 'H' }), { mikrofon: { id: 'abc', name: 'H' } });
  assert.deepEqual(einstellungPruefen('inselAussehen', 'hell'), { inselAussehen: 'hell' });
  assert.equal(einstellungPruefen('inselGroesse', 'toString'), null);
  assert.deepEqual(einstellungPruefen('zeigtFreigaben', false), { zeigtFreigaben: false });
});

// ---- the island's place: the middle of its screen unless dragged on this very set-up (Fund 25.11.2026, 5120×1440) ----
const { inselAufbau, inselAnteilFuer } = require('./regeln');

test('default: the middle of the screen, any resolution and scaling (bounds are DIP)', () => {
  const bildschirme = [
    { name: '5120×1440 @125 %', bounds: { x: 0, y: 0, width: 4096, height: 1152 }, scaleFactor: 1.25 },
    { name: '5120×1440 @100 %', bounds: { x: 0, y: 0, width: 5120, height: 1440 }, scaleFactor: 1 },
    { name: '2560×1440 @100 %', bounds: { x: 0, y: 0, width: 2560, height: 1440 }, scaleFactor: 1 },
    { name: '1920×1080 @100 %', bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 },
    { name: '1920×1080 @150 %', bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 },
    { name: 'second screen right of the first', bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, scaleFactor: 1 },
    { name: 'screen left of the first (negative x)', bounds: { x: -2560, y: 0, width: 2560, height: 1440 }, scaleFactor: 1 },
  ];
  for (const d of bildschirme) {
    const a = inselAnteilFuer(null, inselAufbau(d));
    for (const breite of [720, 864, 612, 300]) {
      const r = inselRahmen(d.bounds, breite, 400, a);
      assert.equal(r.x + breite / 2, d.bounds.x + d.bounds.width / 2, `${d.name}, ${breite}`);
      assert.equal(r.y, d.bounds.y);
    }
  }
});

test('a dragged spot counts only on the set-up it was dragged on; elsewhere the middle', () => {
  const breit = { bounds: { x: 0, y: 0, width: 4096, height: 1152 }, scaleFactor: 1.25 };
  const lage = { aufbau: inselAufbau(breit), x: 0.25 };
  assert.equal(inselAnteilFuer(lage, inselAufbau(breit)), 0.25);
  assert.equal(inselRahmen(breit.bounds, 720, 400, inselAnteilFuer(lage, inselAufbau(breit))).x, 1024 - 360);
  // other monitor, other resolution, other scaling: back in the middle
  for (const d of [
    { bounds: { x: 0, y: 0, width: 2560, height: 1440 }, scaleFactor: 1 },
    { bounds: { x: 0, y: 0, width: 4096, height: 1152 }, scaleFactor: 1 },
    { bounds: { x: 0, y: 0, width: 3413, height: 960 }, scaleFactor: 1.5 },
  ]) assert.equal(inselAnteilFuer(lage, inselAufbau(d)), 0.5);
  // nonsense stored values: the middle
  for (const kaputt of [{ aufbau: lage.aufbau, x: -0.2 }, { aufbau: lage.aufbau, x: 1.5 }, { aufbau: lage.aufbau, x: 'links' }, { x: 0.3 }, 0.04]) {
    assert.equal(inselAnteilFuer(kaputt, lage.aufbau), 0.5);
  }
  // «Zurück in die Mitte» is the only value a window may set
  assert.deepEqual(einstellungPruefen('inselLage', null), { inselLage: null });
  assert.equal(einstellungPruefen('inselLage', { aufbau: lage.aufbau, x: 0.1 }), null);
});

// ---- Plan «Treffen vor Ort»: Termin und fertige Sitzung an der Insel ----
{
  const { terminFuerInsel, fertigFuerInsel, inselLage: lage } = require('./regeln');
  const JETZT = Date.parse('2026-11-25T14:00:00Z');
  const t = (minA, minE, extra = {}) => ({ id: 'e1', titel: 'Kaffee mit Kunde', beginn: new Date(JETZT + minA * 60000).toISOString(), ende: new Date(JETZT + minE * 60000).toISOString(), meetLink: null, ...extra });
  test('Termin an der Insel: in 10 Min. ja, in 11 nein, läuft ja, vorbei nein, online nie', () => {
    assert.deepEqual(terminFuerInsel(t(10, 60), JETZT), { id: 'e1', titel: 'Kaffee mit Kunde', kicker: 'in 10 Min.' });
    assert.equal(terminFuerInsel(t(11, 60), JETZT), null);
    assert.match(terminFuerInsel(t(-5, 30), JETZT).kicker, /^läuft · bis \d\d:\d\d$/);
    assert.equal(terminFuerInsel(t(-60, -1), JETZT), null);
    assert.equal(terminFuerInsel(t(5, 60, { meetLink: 'https://meet.google.com/abc' }), JETZT), null);
    assert.equal(terminFuerInsel(null, JETZT), null);
  });
  test('fertige Sitzung: Titel und zwei Zeilen, leere Zeilen null', () => {
    assert.deepEqual(fertigFuerInsel({ id: 'm1', titel: 'Bausitzung', art: 'Protokoll', entschieden: 'Pilot im Januar', alsNaechstes: '' }),
      { id: 'm1', titel: 'Bausitzung', art: 'Protokoll', entschieden: 'Pilot im Januar', alsNaechstes: null });
    assert.equal(fertigFuerInsel(null), null);
  });
  test('inselLage trägt Termin und fertige Sitzung', () => {
    const l = lage({ profil: {}, jetzt: { termin: t(3, 60), letzteFertig: { id: 'm1', titel: 'X' } }, jetztMs: JETZT });
    assert.equal(l.termin.kicker, 'in 3 Min.');
    assert.equal(l.fertigSitzung.id, 'm1');
    assert.equal(lage({ profil: {} }).termin, null);
  });
}

{
  const { formular } = require('./regeln');
  test('formular: Datei und Felder als multipart (Notiz an mich)', () => {
    const { typ, koerper } = formular([{ name: 'chunk', datei: 'chunk-0.webm', mime: 'audio/webm', bytes: Buffer.from('TON') }, { name: 'index', wert: '0' }, { name: 'mimeType', wert: 'audio/webm' }]);
    const grenze = typ.split('boundary=')[1];
    const text = koerper.toString('latin1');
    const CRLF = String.fromCharCode(13, 10);
    assert.ok(text.includes(`name="chunk"; filename="chunk-0.webm"${CRLF}Content-Type: audio/webm${CRLF}${CRLF}TON${CRLF}`));
    assert.ok(text.includes(`name="index"${CRLF}${CRLF}0${CRLF}`));
    assert.ok(text.includes(`name="mimeType"${CRLF}${CRLF}audio/webm${CRLF}`));
    assert.ok(text.endsWith(`--${grenze}--${CRLF}`));
  });
}

{
  const { notizErgebnis } = require('./regeln');
  test('notizErgebnis: gespeichert, Text später, oder noch nicht verarbeitet — nie verloren', () => {
    assert.equal(notizErgebnis('m1', { ok: true, status: 200, daten: { ok: true } }).art, 'info');
    assert.match(notizErgebnis('m1', { ok: true, status: 200, daten: { ok: true } }).text, /To-dos/);
    assert.match(notizErgebnis('m1', { ok: true, status: 200, daten: { warning: 'x' } }).text, /später/);
    assert.match(notizErgebnis('m1', { ok: false, status: 409, daten: null }).text, /später/);
    const weg = notizErgebnis('m1', { ok: false, status: 0, daten: null });
    assert.equal(weg.art, 'fehler');
    assert.match(weg.text, /Sitzungen/);
    assert.equal(notizErgebnis('m1', undefined).art, 'fehler');
  });
}

// ---- Live-Text (Plan live-text, Stufe 1) ----
{
  const { diktatTaste: taste, liveWeg, liveStabil, liveErgebnis, HALTEN_MIN_MS: H } = require('./regeln');
  test('gehalten: erst nach 0,28 s Halten, einmal; ein Kürzel-Tipp bekommt es nie', () => {
    const k = taste();
    assert.deepEqual(k.ereignis({ art: 'diktatRunter', zeit: 0 }), ['aufnahmeStart']);
    assert.deepEqual(k.ereignis({ art: 'takt', zeit: H - 1 }), []);
    assert.deepEqual(k.ereignis({ art: 'takt', zeit: H }), ['gehalten']);
    assert.deepEqual(k.ereignis({ art: 'takt', zeit: H + 100 }), []);
    assert.deepEqual(k.ereignis({ art: 'diktatHoch', zeit: H + 200 }), ['senden']);
    const kuerzel = taste();
    kuerzel.ereignis({ art: 'diktatRunter', zeit: 0 });
    assert.deepEqual(kuerzel.ereignis({ art: 'takt', zeit: 100 }), []);
    assert.deepEqual(kuerzel.ereignis({ art: 'andere', zeit: 150 }), ['verwerfen']);
    assert.deepEqual(kuerzel.ereignis({ art: 'takt', zeit: 400 }), []);
  });
  test('gehalten: zweimal tippen (freihändig) gibt es einmal, die nächste Aufnahme wieder', () => {
    const k = taste();
    k.ereignis({ art: 'diktatRunter', zeit: 0 }); k.ereignis({ art: 'diktatHoch', zeit: 60 });
    assert.deepEqual(k.ereignis({ art: 'diktatRunter', zeit: 150 }), ['freihand', 'gehalten']);
    assert.deepEqual(k.ereignis({ art: 'takt', zeit: 2000 }), []);
    assert.deepEqual(k.ereignis({ art: 'diktatRunter', zeit: 3000 }), ['senden']);
    k.ereignis({ art: 'diktatHoch', zeit: 3050 });
    k.ereignis({ art: 'diktatRunter', zeit: 5000 });
    assert.deepEqual(k.ereignis({ art: 'takt', zeit: 5000 + H }), ['gehalten']);
  });
  test('liveWeg: nur mit realtime vom Server, nur wenn das Diktat ohnehin in die Cloud ginge, nie für eine Notiz', () => {
    assert.equal(liveWeg({ realtime: true, lokalDiktat: false, lokalBereit: false }), 'scribe');
    assert.equal(liveWeg({ realtime: true, lokalDiktat: false, lokalBereit: true }), 'scribe', 'Schalter aus: Cloud wie heute');
    assert.equal(liveWeg({ realtime: true, lokalDiktat: false, zweck: 'diktat', lokalBereit: false }), 'scribe');
    // «Diktat auf diesem PC» an: Modell fehlt → der Ton geht heute ohnehin in die Cloud → live erlaubt
    assert.equal(liveWeg({ realtime: true, lokalDiktat: true, lokalBereit: false }), 'scribe');
    // …Modell da → alles bleibt auf dem PC, nie live
    assert.equal(liveWeg({ realtime: true, lokalDiktat: true, lokalBereit: true }), null);
    assert.equal(liveWeg({ realtime: true, lokalDiktat: true }), null, 'unbekannt = nie live');
    assert.equal(liveWeg({ realtime: true }), null, 'lokalDiktat fehlt = Standard an, Modell unbekannt');
    assert.equal(liveWeg({ realtime: false, lokalDiktat: false, lokalBereit: false }), null);
    assert.equal(liveWeg({ realtime: 'true', lokalDiktat: false, lokalBereit: false }), null);
    assert.equal(liveWeg({ realtime: true, lokalDiktat: false, lokalBereit: false, zweck: 'notiz' }), null);
    assert.equal(liveWeg({ realtime: true, lokalDiktat: true, lokalBereit: false, zweck: 'notiz' }), null);
    assert.equal(liveWeg(), null);
  });
  test('liveStabil: gemeinsamer Anfang bis zur Wortgrenze bleibt, nur das Ende ist neu', () => {
    assert.deepEqual(liveStabil('Ich schicke', 'Ich schicke dir'), { stabil: 'Ich schicke', neu: ' dir' });
    assert.deepEqual(liveStabil('Ich schick', 'Ich schicke dir'), { stabil: 'Ich ', neu: 'schicke dir' });
    assert.deepEqual(liveStabil('', 'Hallo'), { stabil: '', neu: 'Hallo' });
    assert.deepEqual(liveStabil('Hallo', 'Hallo'), { stabil: 'Hallo', neu: '' });
  });
  test('liveErgebnis: Schlusstext nimmt, leer nur bei stiller Aufnahme, sonst der heutige Weg', () => {
    assert.deepEqual(liveErgebnis({ text: ' Offerte heute ', peak: 0.2 }), { text: 'Offerte heute' });
    assert.deepEqual(liveErgebnis({ text: '', peak: 0.001 }), { text: '' });
    assert.equal(liveErgebnis({ text: '', peak: 0.2 }), null);
    assert.equal(liveErgebnis({ text: null, peak: 0.2 }), null);
    assert.equal(liveErgebnis({ peak: 0.001 }), null, 'kein Schlusstext = heutiger Weg');
  });
}

test('petAnRand: near the left or right edge the head comes to rest 8 px beside it, elsewhere it stays', () => {
  const rechts = (abstand) => WA.x + WA.width - FIGUR.x - FIGUR.width - abstand;
  for (const abstand of [0, 7, 23]) assert.deepEqual(petAnRand({ x: rechts(abstand), y: 300 }, WA, FIGUR), { x: rechts(8), y: 300 });
  assert.deepEqual(petAnRand({ x: WA.x - FIGUR.x + 3, y: 300 }, WA, FIGUR), { x: WA.x - FIGUR.x + 8, y: 300 });
  for (const abstand of [8, 24, 28, 900]) assert.equal(petAnRand({ x: rechts(abstand), y: 300 }, WA, FIGUR).x, rechts(abstand < 24 ? 8 : abstand));
});

test('petGleiten: from here to there, slowing down, never past the end', () => {
  const orte = [-0.1, 0, 0.25, 0.5, 0.75, 1, 1.4].map((t) => petGleiten({ x: 0, y: 5 }, { x: 100, y: 5 }, t).x);
  assert.deepEqual(orte, [0, 0, 58, 88, 98, 100, 100]);
});
