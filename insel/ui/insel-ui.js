// The island's UI: hidden → compact (288×32) → open (640 × view height), the SPACE face, the views
// (overview, approval, ask, drop, file, mail, settings, note, greeting). Geometry and timing after Coucou for
// Windows (MIT code): growing on a spring (response 0.5 s, damping 0.72), shrinking on a 340 ms curve; compact folds
// away 60 s after the pointer left, the open island 15 s after (a 2 px countdown in the last 9 s); waiting cards pin.
// Data comes from main (insel.js) as `lage`; actions go back through window.spaceInsel.

(function () {
  const bruecke = window.spaceInsel || null;
  const demo = !bruecke || new URLSearchParams(location.search).get('demo') === '1';
  const api = bruecke || demoBruecke();
  const S = window.SpaceSymbole;
  const K = window.SpaceKlang;
  const G = window.SpaceGesicht;
  const W = window.SpaceBotWahl;
  const A = window.SpaceAnhang;
  const $ = (id) => document.getElementById(id);
  // Files with a question (DATEIEN_AN in main.js). Until it is switched on the island is the one of 1.0.27, in looks too:
  // steuern/probe/datei-aus-lauf.cjs compares them
  const mitDateien = () => document.documentElement.hasAttribute('data-dateien');
  const insel = $('insel');
  const PANEL = 720;
  const OFFEN_B = 640;
  const reduziert = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // At least so high; every view grows with what stands in it (hoeheFuer), up to the panel
  const HOEHE = { uebersicht: 160, freigabe: 160, fragen: 160, ablage: 176, datei: 176, mail: 240, einstellungen: 160, hinweis: 160, begruessung: 150 };
  const PANEL_H = 400;
  const TITEL = { uebersicht: '', freigabe: 'Freigabe', fragen: '', ablage: 'Datei ablegen', datei: '', mail: 'Per Mail senden', einstellungen: 'Anpassen', hinweis: '', begruessung: '' };
  const KOMPAKT_ZU_MS = 60_000;
  const OFFEN_ZU_MS = 15_000;
  const HOVER_ZU_MS = 600;
  const COUNTDOWN_MS = 9_000;

  // ---------------------------------------------------------------- state
  const st = {
    modus: 'versteckt',      // versteckt | kompakt | offen | zug (a turn, over everything else)
    zug: null,               // the turn's state while it shows
    nachZug: 'versteckt',    // the mode after it
    ansicht: 'uebersicht',
    gepinnt: false,
    durchHover: false,
    interagiert: false,
    drin: false,
    zeiger: null,
    lage: null,
    einstellungen: { diktat: true, taste: 'strgRechts', toene: true, pet: true, begruesst: true },
    gesehenFreigaben: new Set(),
    gesehenLaeufe: new Set(),
    gemeldet: new Set(),
    ersteLage: true,
    geladen: false,          // the first real answer from the app arrived (approvals then are not «new»)
    meldung: null,           // { text, art, bis }
    diktat: 'aus',
    datei: null,             // { name, type, daten, base64 }
    freigabeSeit: 0,
    botWahl: null,
    dateienOffen: false, // all of them, not the first two
    // What goes along with the next question. The content is in the main process (dateien.js); `liegt` is what it says,
    // `liest` what is still being read here, `dateien` both
    dateien: [], liegt: [], liest: [], runde: 0,
    dateiSatz: '',    // a sentence about them, below the list
    leise: false,     // the view comes by itself: the keyboard stays where she is
    zugWeg: -1e9,     // when the last turn left the screen
    begruessungBis: 0,
  };
  const uhren = {};
  const uhr = (name, ms, fn) => {
    clearTimeout(uhren[name]);
    uhren[name] = ms == null ? undefined : setTimeout(() => { uhren[name] = undefined; fn(); }, ms);
  };
  const laeuft = (name) => uhren[name] !== undefined;

  // ---------------------------------------------------------------- icons
  for (const b of document.querySelectorAll('[data-tab]')) b.innerHTML = S[b.dataset.tab];
  $('f-zu').innerHTML = S.zuklappen;
  $('q-senden').innerHTML = S.senden;
  $('d-ok').innerHTML = S.check;
  $('m-datei').innerHTML = S.datei + '<span></span>';

  // ---------------------------------------------------------------- faces
  const gesichtKlein = G.erstellen($('gesicht-klein'), { groesse: 24, rahmen: 'eng' });
  const grossCanvas = $('gesicht-gross');
  const GROSS = 110; // canvas size of the big face; scaled down per view, never up
  // Hearts on hover stay silent: a hover is no action of the person (sounds only answer a click or key, see klang.js)
  const gesichtGross = G.erstellen(grossCanvas, { groesse: GROSS });
  const schein = $('schein');
  const fg = { x: 68, y: 100, d: 58, vx: 0, vy: 0, vd: 0, ziel: { x: 68, y: 100, d: 58 } };
  let minis = [];            // { engine, el }

  // ---------------------------------------------------------------- geometry: spring up, timed curve down
  const geo = { w: 184, h: 0, r: 14, vw: 0, vh: 0, vr: 0, ziel: { w: 184, h: 0, r: 14 }, zeit: null };
  let geoLaeuft = false;
  let gemeldetRect = null;

  function bezier(x1, y1, x2, y2) {
    const a = (a1, a2) => 1 - 3 * a2 + 3 * a1;
    const b = (a1, a2) => 3 * a2 - 6 * a1;
    const c = (a1) => 3 * a1;
    const kurve = (t, a1, a2) => ((a(a1, a2) * t + b(a1, a2)) * t + c(a1)) * t;
    const steigung = (t, a1, a2) => 3 * a(a1, a2) * t * t + 2 * b(a1, a2) * t + c(a1);
    return (x) => {
      let t = x;
      for (let i = 0; i < 6; i++) {
        const s = steigung(t, x1, x2);
        if (Math.abs(s) < 1e-6) break;
        t -= (kurve(t, x1, x2) - x) / s;
      }
      return kurve(Math.min(1, Math.max(0, t)), y1, y2);
    };
  }
  const zuKurve = bezier(0.45, 0, 0.2, 1);
  const OMEGA = (2 * Math.PI) / 0.5;
  const ZETA = 0.72;
  // Sideways nothing goes beyond its place and back: the width moves both edges, so its spring made the whole notice swing
  // left and right (steuern/probe/ruhig-lauf.cjs). Critically damped, and a little stiffer so it arrives as early
  const QUER = new Set(['w', 'x']);
  const federn = (k, weg, tempo) => (QUER.has(k) ? -OMEGA * OMEGA * 1.7 * weg - 2 * Math.sqrt(1.7) * OMEGA * tempo : -OMEGA * OMEGA * weg - 2 * ZETA * OMEGA * tempo);

  function geoZiel(w, h, r) {
    const schrumpft = h < geo.h - 0.5 || w < geo.w - 0.5;
    geo.ziel = { w, h, r };
    geo.zeit = schrumpft || reduziert ? { start: performance.now(), von: { w: geo.w, h: geo.h, r: geo.r }, dauer: reduziert ? 120 : 340 } : null;
    if (!geoLaeuft && !fensterKommt) { geoLaeuft = true; requestAnimationFrame(geoBild); }
  }

  // From the strip to the panel the window moves its left edge, and until the next picture it shows the last one there. So the
  // handle goes first, then the window grows, and only then the island is drawn (steuern/probe/fenster-ruhig-lauf.cjs)
  let fensterKommt = false;
  let fensterGerufen = false;
  const imStreifen = () => window.innerHeight < 80;
  function fensterHolen() {
    if (!imStreifen()) { fensterDa(); api.ansicht(st.modus); return; }
    // Another view while it is still growing: main hears that one too
    if (fensterKommt) { if (fensterGerufen) api.ansicht(st.modus); return; }
    fensterKommt = true;
    fensterGerufen = false;
    const rufen = () => { if (fensterGerufen || !fensterKommt) return; fensterGerufen = true; api.ansicht(st.modus); uhr('fensterDa', 200, fensterDa); };
    requestAnimationFrame(() => requestAnimationFrame(rufen));
    // A covered window draws nothing: it does not wait for that
    uhr('fensterRufen', 60, rufen);
  }
  function fensterDa() {
    uhr('fensterRufen', null);
    uhr('fensterDa', null);
    if (!fensterKommt) return;
    fensterKommt = false;
    if (geo.zeit) geo.zeit.start = performance.now();
    if (!geoLaeuft) { geoLaeuft = true; requestAnimationFrame(geoBild); }
  }

  let geoZuletzt = 0;
  function geoBild(t) {
    const dt = geoZuletzt ? Math.min(0.05, (t - geoZuletzt) / 1000) : 1 / 60;
    geoZuletzt = t;
    let fertig = false;
    if (geo.zeit) {
      const p = Math.min(1, (t - geo.zeit.start) / geo.zeit.dauer);
      const e = zuKurve(p);
      for (const k of ['w', 'h', 'r']) geo[k] = geo.zeit.von[k] + (geo.ziel[k] - geo.zeit.von[k]) * e;
      geo.vw = geo.vh = geo.vr = 0;
      fertig = p >= 1;
    } else {
      const schritte = Math.max(1, Math.round(dt * 240));
      const h = dt / schritte;
      for (let i = 0; i < schritte; i++) {
        for (const k of ['w', 'h', 'r']) {
          const v = 'v' + k;
          const a = federn(k, geo[k] - geo.ziel[k], geo[v]);
          geo[v] += a * h;
          geo[k] += geo[v] * h;
        }
      }
      fertig = ['w', 'h', 'r'].every((k) => Math.abs(geo[k] - geo.ziel[k]) < 0.01 && Math.abs(geo['v' + k]) < 0.05);
    }
    if (fertig) { geo.w = geo.ziel.w; geo.h = geo.ziel.h; geo.r = geo.ziel.r; }
    insel.style.width = `${geo.w.toFixed(2)}px`;
    insel.style.height = `${Math.max(0, geo.h).toFixed(2)}px`;
    insel.style.borderRadius = `0 0 ${geo.r.toFixed(2)}px ${geo.r.toFixed(2)}px`;
    flaechenMelden();
    if (fertig) { geoLaeuft = false; geoZuletzt = 0; return; }
    requestAnimationFrame(geoBild);
  }

  /** The island's outline in window coordinates → main decides click-through with it. */
  /** S7: the page's zoom (island size) — only while the panel shows; the hidden strip keeps 1. */
  function zoom() { return st.modus === 'versteckt' ? 1 : (Number(st.einstellungen.groesse) || 1); }
  function zoomSetzen() {
    const f = zoom();
    document.documentElement.style.zoom = f === 1 ? '' : String(f);
    gemeldetRect = null;
  }
  /** S7: light or dark, from main (like the app, or fixed). */
  function aussehenSetzen() {
    if (st.einstellungen.aussehen === 'hell') document.documentElement.dataset.aussehen = 'hell';
    else delete document.documentElement.dataset.aussehen;
  }
  function flaechenMelden() {
    if (st.modus === 'versteckt') return;
    // window px for main: the island's CSS px times the page zoom (S7 size)
    const f = zoom();
    const r = { x: ((PANEL - geo.w) / 2) * f, y: 0, width: geo.w * f, height: Math.max(2, geo.h) * f };
    const g = gemeldetRect;
    if (g && Math.abs(g.x - r.x) < 0.5 && Math.abs(g.width - r.width) < 0.5 && Math.abs(g.height - r.height) < 0.5) return;
    gemeldetRect = r;
    api.flaechen([r]);
  }

  // ---------------------------------------------------------------- the big face follows the view
  function gesichtZiel(x, y, d) {
    fg.ziel = { x, y, d };
    if (!fgLaeuft) { fgLaeuft = true; requestAnimationFrame(fgBild); }
  }
  let fgLaeuft = false;
  let fgZuletzt = 0;
  function fgBild(t) {
    const dt = fgZuletzt ? Math.min(0.05, (t - fgZuletzt) / 1000) : 1 / 60;
    fgZuletzt = t;
    const schritte = Math.max(1, Math.round(dt * 240));
    const h = dt / schritte;
    for (let i = 0; i < schritte; i++) {
      for (const k of ['x', 'y', 'd']) {
        const v = 'v' + k;
        const a = federn(k, fg[k] - fg.ziel[k], fg[v]);
        fg[v] += a * h;
        fg[k] += fg[v] * h;
      }
    }
    const fertig = ['x', 'y', 'd'].every((k) => Math.abs(fg[k] - fg.ziel[k]) < 0.05 && Math.abs(fg['v' + k]) < 0.05);
    if (fertig) { fg.x = fg.ziel.x; fg.y = fg.ziel.y; fg.d = fg.ziel.d; }
    gesichtSetzen();
    if (fertig) { fgLaeuft = false; fgZuletzt = 0; return; }
    requestAnimationFrame(fgBild);
  }
  function gesichtSetzen() {
    // canvas = Ø/0.6 square, helmet width = Ø; the helmet's centre sits at 60 % of the canvas height
    const c = fg.d / 0.6;
    grossCanvas.style.transform = `translate(${(fg.x - c / 2).toFixed(1)}px, ${(fg.y - c * 0.6).toFixed(1)}px) scale(${(c / GROSS).toFixed(4)})`;
    grossCanvas.style.transformOrigin = '0 0';
    const s = fg.d * 2.2;
    schein.style.width = `${s}px`;
    schein.style.height = `${s}px`;
    schein.style.transform = `translate(${(fg.x - s / 2).toFixed(1)}px, ${(fg.y - s / 2).toFixed(1)}px)`;
  }
  grossCanvas.style.left = '0';
  grossCanvas.style.top = '0';
  gesichtSetzen();

  const FACE = {
    uebersicht: () => [68, karteMitte(hoeheFuer('uebersicht')), 58],
    freigabe: () => [62, karteMitte(hoeheFuer('freigabe')), 56],
    fragen: () => [46, karteMitte(hoeheFuer('fragen')) - 2, 46],
    ablage: () => [140, 104, 62],
    datei: () => [60, karteMitte(hoeheFuer('datei')), 56],
    hinweis: () => [62, karteMitte(hoeheFuer('hinweis')), 56],
    begruessung: () => [320, 50, 50],
    mail: null,
    einstellungen: null,
  };
  function karteMitte(h) { return 42 + (h - 52) / 2 + 2; }

  /** What the children of a column need, whatever height it has right now */
  function bedarf(el) {
    const s = getComputedStyle(el);
    const kinder = [...el.children].filter((k) => k.offsetHeight > 0);
    return kinder.reduce((h, k) => {
      const m = getComputedStyle(k);
      return h + k.offsetHeight + parseFloat(m.marginBottom) + (k.classList.contains('fuss') ? 0 : parseFloat(m.marginTop)); // the footer's is «auto»
    }, parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + Math.max(0, kinder.length - 1) * (parseFloat(s.rowGap) || 0));
  }
  /** Height of a view: nothing in it is ever cut off, the island grows instead (30.12.2026). 52 = head and lower edge, 2 = the card's border */
  function hoeheFuer(name) {
    const ansicht = document.querySelector(`.ansicht[data-name="${name}"]`);
    const stapel = ansicht && ansicht.querySelector('.stapel');
    let h = 0;
    if (name === 'uebersicht') h = Math.max(bedarf(stapel), rasterHoehe());
    else if (stapel) h = bedarf(stapel);
    else if (name === 'fragen') {
      const brauch = () => $('q-oben').offsetTop + $('q-oben').offsetHeight + 10 + 36 + 8;
      const bots = $('q-hinweis').querySelector('.frage-bots');
      const oben = bots ? bots.scrollTop : 0;
      if (bots) bots.style.maxHeight = '';
      h = brauch();
      // Many files and many bots: the bots roll, on whole rows (26 + 6), and the field stays free
      if (mitDateien() && bots && h + 54 > PANEL_H) {
        bots.style.maxHeight = `${Math.max(1, Math.floor((bots.offsetHeight - (h + 54 - PANEL_H) + 6) / 32)) * 32 - 6}px`;
        bots.scrollTop = oben;
        h = brauch();
      }
    }
    else if (name === 'datei') h = $('d-wahl').offsetTop + bedarf($('d-wahl')) + 14;
    else if (name === 'mail') h = bedarf($('m-form')) + 24;
    else if (name === 'einstellungen') h = bedarf($('e-liste')) + 14;
    else if (name === 'begruessung') h = bedarf($('b-text')) + 50;
    return Math.min(PANEL_H, Math.max(HOEHE[name] || 160, Math.ceil(h) + 54));
  }
  /** The team's tiles: rows of one height, so the list always ends on a whole one; what is below says `u-mehr` */
  function rasterHoehe() {
    const r = $('u-raster');
    const kacheln = [...r.children];
    if (!kacheln.length) return 0;
    r.style.gridAutoRows = 'max-content'; // «auto» would squeeze two lines into the tile's minimum
    r.dataset.spalten = '2';
    // A name that needs three lines or breaks inside a word gets the whole width
    if (kacheln.some((k) => { const n = k.querySelector('span'); return n.offsetHeight > 36 || n.scrollWidth > n.clientWidth; })) r.dataset.spalten = '1';
    const spalten = Number(r.dataset.spalten);
    const reihe = Math.max(28, ...kacheln.map((k) => k.offsetHeight));
    r.style.gridAutoRows = `${reihe}px`;
    const reihen = Math.ceil(kacheln.length / spalten);
    const platz = Math.floor((PANEL_H - 54 - 20 - 24 + 4) / (reihe + 4));
    const zeigt = Math.min(reihen, spalten === 1 ? 5 : 4, platz);
    const h = zeigt * (reihe + 4) - 4;
    r.style.height = `${h}px`;
    $('u-mehr').hidden = reihen <= zeigt;
    mehrSagen();
    return h + 20 + (reihen > zeigt ? 24 : 0);
  }
  function mehrSagen() {
    const r = $('u-raster');
    const unten = r.getBoundingClientRect().bottom;
    const n = [...r.children].filter((k) => k.getBoundingClientRect().top > unten - 2).length;
    const b = $('u-mehr');
    const text = n ? `${n} weitere${n === 1 ? 'r' : ''}` : 'Nach oben';
    if (b.textContent !== text) b.innerHTML = `<span>${text}</span>${S.zuklappen}`;
    b.toggleAttribute('data-hoch', !n);
  }
  /** Something in the open view changed: the island takes the height it needs now */
  const wache = new MutationObserver(nachziehen);
  function nachziehen() {
    if (st.modus !== 'offen') return;
    const h = hoeheFuer(st.ansicht);
    wache.takeRecords(); // measuring wrote the line under the team: no reason to measure again
    if (h === geo.ziel.h) return;
    geoZiel(OFFEN_B, h, 22);
    const f = FACE[st.ansicht] && !$('d-balken').classList.contains('an') && st.ansicht !== 'ablage' ? FACE[st.ansicht]() : null;
    if (f) gesichtZiel(f[0], f[1], f[2]);
  }

  /** The bot the person talks to in the app (reported by the app window), else the team's default bot. */
  function aktiverBotInfo() {
    const l = st.lage;
    if (!l) return null;
    const a = l.aktiverBot;
    if (a) return l.team.find((b) => b.id === a.id) || { id: a.id, name: a.name, farbe: a.farbe, standard: false };
    return l.team.find((b) => b.standard) || null;
  }

  // ---------------------------------------------------------------- modes and views
  function modusSetzen(neu) {
    // A turn stays on top: what wants to show meanwhile (an approval, a finished run) comes after it
    if (st.zug && neu !== 'zug') { st.nachZug = neu; return; }
    if (st.modus === neu) return;
    const vorher = st.modus;
    st.modus = neu;
    // Going away it keeps its size: the strip's own zoom comes with the strip
    if (neu !== 'versteckt') zoomSetzen();
    insel.dataset.modus = neu;
    if (neu === 'versteckt') {
      geoZiel(184, 0, 14);
      gesichtKlein.stoppen();
      gesichtGross.stoppen();
      minisStoppen();
      fokusAus();
      // let the 340 ms retract finish, then the window becomes the wake strip
      uhr('einklappen', 420, () => { if (st.modus === 'versteckt') { zoomSetzen(); fensterDa(); api.ansicht('versteckt'); } });
      return;
    }
    uhr('einklappen', null);
    delete document.documentElement.dataset.streifen;
    fensterHolen();
    gemeldetRect = null;
    if (neu === 'kompakt') {
      kompaktZeichnen();
      gesichtKlein.starten();
      gesichtGross.stoppen();
      fokusAus();
    } else if (neu === 'zug') {
      gesichtKlein.starten();
      gesichtGross.stoppen();
      fokusAus();
      countdownAus();
    } else {
      const h = hoeheFuer(st.ansicht);
      geoZiel(OFFEN_B, h, 22);
      // the face grows out of its compact spot (window x 256 → island x 216, y 16, Ø 20)
      Object.assign(fg, { x: 216, y: 16, d: 20, vx: 0, vy: 0, vd: 0 });
      gesichtSetzen();
      gesichtKlein.stoppen();
      gesichtGross.starten();
      ansichtZeigen(st.ansicht, true);
    }
    minisStarten();
  }

  const ZUG_B = 440;
  const zugBild = window.SpaceZug.erstellen({
    taste: (was, angaben) => api.zug(was, angaben),
    dateien: (weiter) => wennGelesen(() => weiter(st.liegt.map((d) => d.kennung))),
    hoehe: (h) => { if (st.modus === 'zug') geoZiel(ZUG_B, h, 20); },
    fokus: (feld) => { if (feld) fokusAn(feld); else fokusAus(); },
  });
  /** The turn's state from main (insel/zug.js): over whatever shows, and back to it afterwards. */
  function zugNeu(s) {
    if (s.zustand !== 'ruhe') {
      if (!st.zug) {
        st.nachZug = st.modus;
        // Not back into a field: that would take the keyboard from the window the person is in by then
        if (st.ansicht === 'fragen') st.ansicht = 'uebersicht';
        if (st.ansicht === 'mail') st.ansicht = 'datei';
      }
      st.zug = s;
      modusSetzen('zug');
      const bot = aktiverBotInfo();
      gesichtKlein.hoert(s.gesicht === 'hoert' || st.diktat === 'hoert');
      const cloud = !!st.lage && st.lage.zeigenCloud === true;
      zugBild.cloud = cloud;
      zugBild.hinweis = st.einstellungen.zeigenGesehen === false || (cloud && st.einstellungen.zeigenCloudGesehen === false);
      if (st.dateien.length || st.dateiSatz) imZugZeichnen(); // what it says about them depends on the state
      zugBild.zeichnen(s, s.bot || (st.lage && st.lage.steno && 'Steno') || (bot && bot.name) || 'SPACE Bot');
      gesichtZustand();
      return;
    }
    if (!st.zug) return;
    st.zug = null;
    st.zugWeg = performance.now();
    const tippte = fokus;
    gesichtKlein.hoert(st.diktat === 'hoert');
    zugBild.zeichnen(s, '');
    gesichtZustand();
    // Files wait, or came back with her sentence: they are what she sees next, and she types only if she did here before
    const feld = st.dateien.length > 0 || !!st.dateiSatz;
    if (feld) { if (st.ansicht !== 'datei' || !st.datei) st.ansicht = 'fragen'; st.leise = !tippte; }
    const nach = !st.einstellungen.an ? 'versteckt' : feld ? 'offen' : st.nachZug === 'versteckt' && etwasZuZeigen() ? 'kompakt' : st.nachZug;
    modusSetzen(nach);
    st.leise = false;
    pinnenPruefen();
    zuPlanen();
  }

  function ansichtZeigen(name, sofort) {
    const vorher = st.ansicht;
    st.ansicht = name;
    for (const s of document.querySelectorAll('.ansicht')) s.classList.toggle('an', s.dataset.name === name);
    for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === name || (name === 'datei' && b.dataset.tab === 'ablage') || (name === 'mail' && b.dataset.tab === 'ablage')));
    $('kopf-titel').textContent = TITEL[name] || '';
    $('kopf').style.visibility = name === 'begruessung' ? 'hidden' : '';
    // Drawn first: its height comes from what stands in it
    if (name === 'uebersicht') uebersichtZeichnen();
    if (name === 'einstellungen') { einstellungenZeichnen(); woerterLaden(); }
    if (name === 'ablage') ablageZeichnen();
    if (name === 'fragen') { anhangZeichnen(); fragenZeichnen(); } else helmFaerben();
    if (st.modus === 'offen') geoZiel(OFFEN_B, hoeheFuer(name), 22);
    const f = FACE[name] && FACE[name]();
    if (f) {
      grossCanvas.style.opacity = '1';
      if (sofort && vorher !== name && !fgLaeuft) { fg.x = f[0]; fg.y = f[1]; fg.d = f[2]; gesichtSetzen(); }
      gesichtZiel(f[0], f[1], f[2]);
    } else {
      grossCanvas.style.opacity = '0';
    }
    schein.hidden = !f;
    scheinFarbe();
    // keyboard only where the person types
    if ((name === 'fragen' || name === 'mail') && !st.leise) fokusAn(name === 'fragen' ? $('q-eingabe') : $('m-an'));
    else if (vorher === 'fragen' || vorher === 'mail') fokusAus();
    flaechenMelden();
  }

  let fokus = false;
  function fokusAn(feld) {
    if (!fokus) { fokus = true; api.fokus(true); }
    st.gepinnt = true;
    // Before any animation: what she types from here on belongs into the field (steuern/probe/tippen-lauf.cjs)
    if (feld) feld.focus({ preventScroll: true });
    // the sheet may be redrawn meanwhile: the Wörter field is found again, not the old element
    setTimeout(() => {
      const wo = document.activeElement;
      if (!fokus || (wo && wo !== document.body)) return;
      const ziel = feld && feld.isConnected ? feld : feld && feld.classList.contains('z-feld') ? document.querySelector('.z-feld') : null;
      if (ziel) ziel.focus({ preventScroll: true });
    }, 120);
  }
  function fokusAus() {
    if (!fokus) return;
    fokus = false;
    api.fokus(false);
    if (document.activeElement) document.activeElement.blur();
    pinnenPruefen();
  }
  // The person clicked into another app while typing here: give the keyboard back, fold as usual.
  window.addEventListener('blur', () => {
    if (!fokus) return;
    fokusAus();
    zuPlanen();
  });

  /** Waiting cards, typing, a file on its way and a half-written mail keep the island open; pinning stops every fold. */
  function pinnenPruefen() {
    st.gepinnt = fokus || !!st.datei || st.dateien.length > 0 || (st.ansicht === 'freigabe' && st.modus === 'offen') || st.ansicht === 'datei'
      || st.ansicht === 'mail' || (st.ansicht === 'ablage' && ziehenTiefe > 0);
    if (st.gepinnt) { uhr('offenZu', null); uhr('hoverZu', null); countdownAus(); }
  }

  /** Open the island on a view, from any mode (alerts: approval, drop, greeting). */
  function alarm(name) {
    uhr('kompaktZu', null);
    uhr('offenZu', null);
    countdownAus();
    if (st.modus !== 'offen') {
      st.ansicht = name;
      modusSetzen('offen');
    } else {
      ansichtZeigen(name);
    }
    pinnenPruefen();
  }

  function standardAnsicht() {
    return freigabeOffen() ? 'freigabe' : 'uebersicht';
  }

  // ---------------------------------------------------------------- hover, timers, countdown
  function mausRein() {
    st.drin = true;
    uhr('kompaktZu', null);
    uhr('offenZu', null);
    uhr('hoverZu', null);
    countdownAus();
    // «Beim Darüberfahren öffnen» is gone (Entscheid Chief 25.11.2026): a click opens the island
  }

  function mausRaus() {
    st.drin = false;
    uhr('hoverAuf', null);
    zuPlanen();
  }

  function etwasZuZeigen() {
    const l = st.lage;
    return !!(l && (l.laufend.length || freigabeOffen())) || !!(st.meldung && st.meldung.bis > Date.now()) || st.begruessungBis > Date.now();
  }

  /** Arm the fold timer for the current mode — once: new data every few seconds must not restart a running countdown. */
  function zuPlanen() {
    if (st.drin) return;
    if (st.modus === 'offen') {
      pinnenPruefen();
      if (st.gepinnt || laeuft('offenZu') || laeuft('hoverZu')) return;
      if (st.durchHover && !st.interagiert) {
        uhr('hoverZu', HOVER_ZU_MS, () => { if (!st.drin && !st.gepinnt && st.modus === 'offen') { modusSetzen('kompakt'); zuPlanen(); } });
        return;
      }
      countdownStarten(OFFEN_ZU_MS);
      uhr('offenZu', OFFEN_ZU_MS, () => {
        countdownAus();
        pinnenPruefen();
        if (st.drin || st.gepinnt || st.modus !== 'offen') return;
        modusSetzen('kompakt');
        zuPlanen();
      });
      return;
    }
    if (st.modus === 'kompakt') {
      if (etwasZuZeigen() || laeuft('kompaktZu')) return;
      uhr('kompaktZu', KOMPAKT_ZU_MS, () => { if (!st.drin && !etwasZuZeigen() && st.modus === 'kompakt') modusSetzen('versteckt'); });
    }
  }

  let countdownTimer = null;
  function countdownStarten(ms) {
    countdownAus();
    const ende = Date.now() + ms;
    const balken = $('countdown');
    countdownTimer = setInterval(() => {
      const rest = ende - Date.now();
      if (rest <= 0 || st.modus !== 'offen') { countdownAus(); return; }
      const fenster = Math.min(COUNTDOWN_MS, 0.6 * ms);
      if (rest > fenster) return;
      balken.classList.add('an');
      balken.style.width = `${(rest / fenster) * 160}px`;
    }, 100);
  }
  function countdownAus() {
    clearInterval(countdownTimer);
    countdownTimer = null;
    $('countdown').classList.remove('an');
  }

  // ---------------------------------------------------------------- pointer from main (eyes anywhere on screen)
  function zeigerFuer(canvas) {
    if (!st.zeiger) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width) return null;
    // the big face canvas is scaled; work in its unscaled 100-px space
    const skala = canvas === grossCanvas ? GROSS / r.width : 1;
    return { x: (st.zeiger.x - r.left) * skala, y: (st.zeiger.y - r.top) * skala };
  }

  let letzteHoverPos = null;
  function zeigerNeu(p) {
    st.zeiger = p;
    if (st.modus === 'kompakt' || st.modus === 'zug') gesichtKlein.zeiger(zeigerFuer($('gesicht-klein')));
    if (st.modus === 'offen') {
      gesichtGross.zeiger(zeigerFuer(grossCanvas));
      // hover on the face → love after 1.9 s (moving > 40 px restarts)
      // p is in window px; the island's own geometry in CSS px (S7: the page may be zoomed)
      const pc = { x: p.x / zoom(), y: p.y / zoom() };
      const ueber = grossCanvas.style.opacity !== '0' && Math.hypot(pc.x - (40 + fg.x), pc.y - fg.y) < fg.d / 1.2;
      if (ueber) {
        if (!letzteHoverPos) gesichtGross.hover(true);
        else if (Math.hypot(p.x - letzteHoverPos.x, p.y - letzteHoverPos.y) > 40) { gesichtGross.hoverBewegt(); letzteHoverPos = p; }
        if (!letzteHoverPos) letzteHoverPos = p;
      } else if (letzteHoverPos) {
        letzteHoverPos = null;
        gesichtGross.hover(false);
      }
    }
    for (const m of minis) m.engine.zeiger(zeigerFuer(m.el));
    if (ziehenTiefe > 0 && st.ansicht === 'ablage') ablageFolgen(p);
    if (p.drin !== st.drin) { if (p.drin) mausRein(); else mausRaus(); }
  }

  // ---------------------------------------------------------------- compact
  function kompaktZeichnen() {
    const l = st.lage;
    const mitte = $('k-mitte');
    const zeichen = $('k-zeichen');
    let text = '';
    let zeit = '';
    let art = '';
    if (st.meldung && st.meldung.bis > Date.now()) {
      text = st.meldung.text;
      art = st.meldung.art;
    } else if (l && freigabeOffen()) {
      text = l.freigaben.length > 1 ? `${l.freigaben.length} Freigaben warten` : 'Freigabe wartet';
    } else if (l && l.laufend.length) {
      const h = l.laufend[0];
      text = h.bot || 'Auftrag';
      zeit = h.start ? dauer(Date.now() - Date.parse(h.start)) : '';
    }
    mitte.dataset.art = art;
    zeichen.hidden = !art;
    zeichen.innerHTML = art === 'erfolg' ? S.check : art === 'fehler' ? S.kreuz : art ? S.glocke : '';
    $('k-text').textContent = text;
    $('k-zeit').textContent = zeit;
    teamKompakt();
    kompaktBreite();
  }
  /** The compact island takes the width its sentence needs, then further lines */
  function kompaktBreite() {
    const k = document.querySelector('.kompakt');
    k.style.setProperty('--mehr', '0px');
    k.toggleAttribute('data-mehrzeilig', false);
    const mitte = $('k-mitte');
    const mehr = Math.min(320, Math.max(0, 2 * Math.ceil((mitte.scrollWidth - mitte.clientWidth) / 2))); // even: both ends move by whole pixels, so the faces stay sharp
    k.style.setProperty('--mehr', `${mehr}px`);
    k.toggleAttribute('data-mehrzeilig', mehr === 320);
    const h = Math.min(PANEL_H, Math.max(32, $('k-text').offsetHeight + 14));
    if (st.modus === 'kompakt' && (geo.ziel.w !== 288 + mehr || geo.ziel.h !== h)) geoZiel(288 + mehr, h, 14);
  }

  function dauer(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function minisStoppen() { for (const m of minis) m.engine.stoppen(); }
  function minisStarten() {
    for (const m of minis) {
      const sichtbar = (st.modus === 'kompakt' && m.ort === 'kompakt') || (st.modus === 'offen' && st.ansicht === (m.ort === 'raster' ? 'uebersicht' : m.ort));
      if (sichtbar) m.engine.starten(); else m.engine.stoppen();
    }
  }
  function minisWeg(ort) {
    minis = minis.filter((m) => { if (m.ort === ort) { m.engine.stoppen(); return false; } return true; });
  }
  function mini(canvas, groesse, farbe, ort) {
    minis.push({ engine: G.erstellen(canvas, { groesse, rahmen: 'eng', farbe, details: false }), el: canvas, ort });
  }

  // ---- a bot's face, 18 px ----
  const GESICHT_PX = 18; // the same number in insel.js, which asks the app for the pictures
  /** As the app draws it: his picture (main hands it over with the team), a ring in his colour. Without a picture (an older web
   *  app, no net) the drawn helm with eyes in his colour, never a bare dot. */
  function gesichtVon(bot, ort) {
    const farbe = BOT_FARBEN[bot.farbe] || BOT_FARBEN.sky;
    const el = document.createElement(bot.gesicht ? 'img' : 'canvas');
    el.className = 'bot-gesicht';
    el.style.setProperty('--bot-rgb', farbe);
    // Whole pixels of this screen: at 125 % 18 px are 22.5 of them, and the exact file would be computed anew and look soft
    const punkt = 1 / ((window.devicePixelRatio || 1) * zoom());
    el.style.setProperty('--punkt', `${punkt}px`);
    if (bot.gesicht) {
      el.alt = '';
      el.draggable = false;
      el.decoding = 'sync';
      el.src = bot.gesicht;
    } else mini(el, GESICHT_PX, farbe, ort);
    el.style.width = el.style.height = `${Math.round(GESICHT_PX / punkt + 0.01) * punkt}px`;
    return el;
  }
  const gezeigt = {}; // what stands in a place now: drawn again only when it changed
  const stand = (b) => (b ? `${b.id} ${b.farbe} ${b.name} ${b.gesicht || ''}` : '');
  /** The face in front of a name (card of the overview, approval) */
  function werGesicht(id, bot, ort) {
    const b = W.stehtGross(bot, aktiverBotInfo()) ? null : bot;
    if (gezeigt[id] === stand(b)) return;
    gezeigt[id] = stand(b);
    minisWeg(ort);
    $(id).hidden = !b;
    $(id).replaceChildren(...(b ? [gesichtVon(b, ort)] : []));
    minisStarten();
  }

  const BOT_FARBEN = { sky: '51,170,255', amber: '251,191,36', emerald: '52,211,153', teal: '45,212,191', orange: '251,146,60', red: '248,113,113', gold: '234,179,8', slate: '148,163,184' };

  function botStatus(bot) {
    const l = st.lage;
    if (!l) return 'bereit';
    if (l.freigaben.some((f) => f.bot === bot.id)) return 'wartet';
    if (l.laufend.some((r) => r.bot && r.bot === bot.name)) return 'arbeitet';
    return 'bereit';
  }

  /** Three of the others, side by side; the default bot is the big face */
  function teamKompakt() {
    const andere = W.nebenan(st.lage && st.lage.team, botStatus);
    const neu = andere.map((b) => `${stand(b)} ${botStatus(b)}`).join('|');
    if (gezeigt['k-team'] === neu) return;
    gezeigt['k-team'] = neu;
    minisWeg('kompakt');
    $('k-mitte').style.setProperty('--neben', andere.length);
    $('k-team').replaceChildren(...andere.map((b) => {
      const wrap = document.createElement('div');
      wrap.className = 'mini';
      wrap.dataset.status = botStatus(b);
      wrap.append(gesichtVon(b, 'kompakt'));
      return wrap;
    }));
    minisStarten();
  }

  // ---------------------------------------------------------------- overview
  function knopf(text, klasse, fn, symbol) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `knopf ${klasse || ''}`.trim();
    b.innerHTML = (symbol ? S[symbol] : '') + `<span>${escape(text)}</span>`;
    b.addEventListener('click', fn);
    return b;
  }
  // «Notiz an mich» next to the main button: short label so both fit on one row; the full name stays in title and aria-label
  function notizKnopf() {
    return benannt(knopf('Notiz', 'leise', () => api.notiz()), 'Notiz an mich');
  }
  /** A short word on the button, the whole name in its tooltip and for the screen reader */
  function benannt(b, name) { b.title = name; b.setAttribute('aria-label', name); return b; }
  // The last answer of the bot for ten minutes: a card of its own, or a button beside a job that is running
  const antwortHolen = () => api.zug('nochmals');
  const antwortKnopf = () => benannt(knopf('Antwort', 'leise', antwortHolen), 'Letzte Antwort');
  function escape(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function uebersichtZeichnen() {
    const l = st.lage;
    const name = $('u-name');
    const rolle = $('u-rolle');
    const titel = $('u-titel');
    const zeit = $('u-zeit');
    const knoepfe = $('u-knoepfe');
    const karte = $('u-karte');
    knoepfe.innerHTML = '';
    delete titel.dataset.gekuerzt;
    titel.removeAttribute('title');
    const standard = aktiverBotInfo();
    let wer = standard; // whose name stands there
    if (!l || !l.angemeldet) {
      name.textContent = 'SPACE Bot';
      wer = null;
      rolle.textContent = 'nicht angemeldet';
      zeit.textContent = '';
      titel.className = 'titel';
      titel.textContent = 'Melde dich in SPACE Engine an, dann helfe ich dir hier.';
      knoepfe.append(knopf('SPACE Engine öffnen', 'haupt', () => api.oeffnen('/'), 'oeffnen'));
      karte.dataset.wash = '';
    } else if (l.termin) {
      // Plan «Treffen vor Ort», Teil 1: ein Termin vor Ort läuft oder beginnt gleich — die ganze Sitzung aufnehmen
      // (die App fragt die Einwilligung), oder danach eine Notiz an mich
      name.textContent = l.steno ? 'Steno' : (standard && standard.name) || 'SPACE Bot';
      rolle.textContent = l.termin.kicker;
      zeit.textContent = '';
      titel.className = 'titel';
      titel.textContent = l.termin.titel;
      knoepfe.append(knopf('Aufnehmen', 'haupt', () => api.oeffnen(`/sitzungen/new?event_id=${encodeURIComponent(l.termin.id)}`), 'oeffnen'));
      if (api.notiz) knoepfe.append(notizKnopf());
      karte.dataset.wash = 'blau';
    } else if (l.laufend.length) {
      const h = l.laufend[0];
      name.textContent = h.bot || (standard && standard.name) || 'SPACE Bot';
      if (h.bot) wer = l.team.find((b) => b.name === h.bot) || null;
      rolle.textContent = h.chat ? 'schreibt' : 'arbeitet';
      zeit.textContent = h.start ? dauer(Date.now() - Date.parse(h.start)) : '';
      titel.className = 'titel schimmer';
      titel.textContent = h.titel;
      if (h.chat) knoepfe.append(knopf('Zum Chat', '', () => api.oeffnen('/chat'), 'chat'));
      else knoepfe.append(knopf('Ansehen', '', () => api.oeffnen('/aktivitaet'), 'oeffnen'));
      if (st.letzteAntwort) knoepfe.append(antwortKnopf());
      else if (l.laufend.length > 1) knoepfe.append(benannt(knopf(`+${l.laufend.length - 1}`, 'leise', () => api.oeffnen('/aktivitaet')), l.laufend.length === 2 ? '1 weitere Arbeit ansehen' : `${l.laufend.length - 1} weitere Arbeiten ansehen`));
      karte.dataset.wash = 'blau';
    } else if (st.letzteAntwort) {
      const a = st.letzteAntwort;
      const min = Math.floor((Date.now() - a.zeit) / 60_000);
      name.textContent = a.bot || (standard && standard.name) || 'SPACE Bot';
      rolle.textContent = 'letzte Antwort';
      zeit.textContent = min < 1 ? 'eben' : `vor ${min} Min.`;
      titel.className = 'titel vorschau';
      titel.dataset.gekuerzt = '';
      titel.title = a.text;
      titel.textContent = a.text;
      knoepfe.append(knopf('Ansehen', '', antwortHolen));
      if (api.notiz) knoepfe.append(notizKnopf());
      karte.dataset.wash = '';
    } else if (l.fertigSitzung) {
      // Plan «Treffen vor Ort», Teil 3: die zuletzt fertige Sitzung mit «Entschieden» und «Als Nächstes»
      const f = l.fertigSitzung;
      name.textContent = l.steno ? 'Steno' : (standard && standard.name) || 'SPACE Bot';
      rolle.textContent = `${f.art} bereit`;
      zeit.textContent = '';
      titel.className = 'titel fertig-sitzung';
      titel.innerHTML = `<span class="fs-titel">${escape(f.titel)}</span>`
        + (f.entschieden ? `<span class="fs-zeile">Entschieden: ${escape(f.entschieden)}</span>` : '')
        + (f.alsNaechstes ? `<span class="fs-zeile">Als Nächstes: ${escape(f.alsNaechstes)}</span>` : '');
      knoepfe.append(knopf('Öffnen', 'haupt', () => api.oeffnen(`/sitzungen/${encodeURIComponent(f.id)}`), 'oeffnen'));
      if (api.notiz) knoepfe.append(notizKnopf());
      karte.dataset.wash = '';
    } else {
      name.textContent = (standard && standard.name) || (l.steno ? 'Steno' : 'SPACE Bot');
      rolle.textContent = 'bereit';
      zeit.textContent = '';
      titel.className = 'titel';
      titel.innerHTML = st.einstellungen.zeigenFrei === true && st.einstellungen.zeigen !== false && st.einstellungen.zeigenGesehen === false
        ? 'Neu: Zeig mir etwas mit <span class="tasten"><span class="taste">Strg</span> <span class="taste">Alt</span> <span class="taste">Z</span></span>'
        : st.einstellungen.diktat
        ? 'Halte <span class="taste">Strg</span> rechts, sprich, lass los.'
        : 'Frag mich etwas oder leg eine Datei ab.';
      knoepfe.append(benannt(knopf('Öffnen', '', () => api.oeffnen(l.steno ? '/sitzungen' : '/chat'), 'oeffnen'), l.steno ? 'Steno öffnen' : 'SPACE Engine öffnen'));
      if (api.notiz) knoepfe.append(notizKnopf());
      karte.dataset.wash = '';
    }

    werGesicht('u-gesicht', wer, 'uebersicht');

    // right card: the team (several bots) or quick actions — rebuilt only when something changed
    const raster = $('u-raster');
    const bots = l && l.angemeldet ? l.team : [];
    const aktivId = standard ? standard.id : '';
    const neu = `${!!(l && l.angemeldet)}|${l && l.steno}|${aktivId}|${bots.map((b) => `${stand(b)} ${botStatus(b)}`).join('|')}`;
    if (gezeigt.raster === neu) { minisStarten(); return; }
    gezeigt.raster = neu;
    minisWeg('raster');
    raster.innerHTML = '';
    if (bots.length > 1) {
      for (const b of bots) {
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'kachel';
        const status = botStatus(b);
        k.dataset.status = status;
        if (b.id === aktivId) k.dataset.aktiv = '';
        const s = document.createElement('span');
        s.textContent = b.name;
        k.append(gesichtVon(b, 'raster'), s);
        const p = document.createElement('i');
        p.className = 'k-punkt';
        k.append(p);
        k.title = `Mit ${b.name} chatten`;
        k.addEventListener('click', () => api.oeffnen(`/chat?bot=${encodeURIComponent(b.id)}`));
        raster.append(k);
      }
    } else {
      const aktionen = !l || !l.angemeldet
        ? [['App öffnen', '/', 'oeffnen']]
        : l.steno
          ? [['Aufnehmen', '/sitzungen/new', 'aufnahme'], ['Diktat', '/sitzungen/diktat', 'mikrofon'], ['Chat', '/chat', 'chat'], ['Dokumente', '/sitzungen/dokumente', 'datei']]
          : [['Chat', '/chat', 'chat'], ['Aufnehmen', '/sitzungen/new', 'aufnahme'], ['Mail', '/mail', 'mail'], ['Aktivität', '/aktivitaet', 'glocke']];
      for (const [label, pfad, symbol] of aktionen) {
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'kachel';
        k.innerHTML = `<i class="k-symbol">${S[symbol]}</i><span>${escape(label)}</span>`;
        k.addEventListener('click', () => api.oeffnen(pfad));
        raster.append(k);
      }
    }
    minisStarten();
  }

  // ---------------------------------------------------------------- approval
  function freigabeOffen() { return !!(st.lage && st.lage.freigaben.length); }

  function freigabeZeichnen() {
    const l = st.lage;
    const a = l && l.freigaben[0];
    if (!a) return;
    const bot = l.team.find((b) => b.id === a.bot) || l.team.find((b) => b.standard);
    $('f-name').textContent = bot ? bot.name : 'SPACE Bot';
    werGesicht('f-gesicht', bot, 'freigabe');
    const zeile = $('f-zeile');
    zeile.textContent = a.titel + (a.text ? ` · ${a.text}` : '');
    zeile.title = a.text || a.titel;
    $('f-zahl').textContent = l.freigaben.length > 1 ? `1/${l.freigaben.length}` : '';
    for (const id of ['f-ja', 'f-nein']) $(id).disabled = false;
  }

  async function entscheiden(entscheid) {
    // a card that pops up under a busy cursor must not take a stray click
    if (performance.now() - st.freigabeSeit < 600) return;
    const a = st.lage && st.lage.freigaben[0];
    if (!a) return;
    for (const id of ['f-ja', 'f-nein']) $(id).disabled = true;
    K.spielen(entscheid === 'approve' ? 'fertig' : 'stups');
    const r = await api.freigabe(a.id, entscheid);
    if (!r || !r.ok) {
      hinweis('Das ging nicht', (r && r.meldung) || 'Versuch es in SPACE Engine.', 'rot', [['In SPACE Engine ansehen', () => api.oeffnen('/aktivitaet')]]);
      return;
    }
    st.lage.freigaben.shift();
    st.gesehenFreigaben.add(a.id);
    if (entscheid === 'approve') gesichtGross.fertig();
    if (st.lage.freigaben.length) {
      st.freigabeSeit = performance.now();
      freigabeZeichnen();
    } else {
      st.gepinnt = false;
      gesichtZustand();
      ansichtZeigen('uebersicht');
      zuPlanen();
    }
  }

  // ---------------------------------------------------------------- ask
  let gefragterBot = null; // the bot on screen: he gets the question
  /** `bleibt`: the view is open already. A new lage may bring the faces, but never changes whom she is about to ask. */
  function fragenZeichnen(bleibt) {
    const bots = st.lage ? st.lage.team : [];
    gefragterBot = W.gefragt(st.lage, (bleibt && gefragterBot && gefragterBot.id) || st.botWahl);
    const worte = W.worte(gefragterBot);
    $('kopf-titel').textContent = worte.titel;
    $('q-eingabe').placeholder = worte.platzhalter;
    $('q-eingabe').setAttribute('aria-label', worte.feld);
    helmFaerben();
    const reihe = bots.length > 1 ? bots : [];
    const wo = st.einstellungen.antwortHier ? 'hier' : 'im Chat';
    const neu = `${wo}|${stand(gefragterBot)}|${reihe.map(stand).join('|')}`;
    if (gezeigt.fragen === neu) { minisStarten(); return; }
    gezeigt.fragen = neu;
    minisWeg('fragen');
    const hinweisEl = $('q-hinweis');
    // At the island it goes without saying
    const sagen = wo !== 'hier' || !mitDateien();
    hinweisEl.textContent = sagen ? `Die Antwort kommt ${wo}.` : '';
    hinweisEl.classList.toggle('mit-satz', sagen);
    if (!reihe.length) { obenRuecken(); return; }
    const wahl = document.createElement('div');
    wahl.className = 'frage-bots';
    wahl.setAttribute('role', 'group');
    wahl.setAttribute('aria-label', 'Bot wählen');
    for (const b of reihe) {
      const k = document.createElement('button');
      k.type = 'button';
      k.style.setProperty('--bot-rgb', BOT_FARBEN[b.farbe] || BOT_FARBEN.sky);
      k.setAttribute('aria-pressed', String(b === gefragterBot));
      const name = document.createElement('span');
      name.textContent = b.name;
      k.append(gesichtVon(b, 'fragen'), name);
      k.addEventListener('click', () => { st.botWahl = b.id; fragenZeichnen(); $('q-eingabe').focus(); });
      wahl.append(k);
    }
    hinweisEl.append(wahl);
    obenRuecken();
    minisStarten();
  }
  /** The big helm wears the light of the bot this view is about: the one she asks, else the one open in the app. */
  function helmFaerben() {
    const bot = st.ansicht === 'fragen' ? gefragterBot : st.ansicht === 'ablage' ? fuerWen() : aktiverBotInfo();
    gesichtGross.farbe(st.lage && !st.lage.steno ? W.helmLicht(bot, BOT_FARBEN) : null);
  }
  $('q-eingabe').addEventListener('mousedown', () => { if (dateienHier() || st.dateien.length || st.dateiSatz) fokusAn($('q-eingabe')); });
  $('q-eingabe').addEventListener('input', () => { $('q-senden').disabled = !$('q-eingabe').value.trim(); });
  $('q-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('q-eingabe').value.trim();
    if (!text) return;
    if (st.liest.length) { wennGelesen(() => $('q-form').requestSubmit()); anhangZeichnen('Einen Moment, ich lese noch.'); return; }
    st.dateiSatz = '';
    K.spielen('diktatStart');
    $('q-eingabe').value = '';
    $('q-senden').disabled = true;
    fokusAus();
    // The answer comes here: the next question goes to him again. In the chat he is open then, and the app says who is
    if (await api.fragen(text, gefragterBot ? gefragterBot.id : null, st.liegt.map((d) => d.kennung))) return;
    st.botWahl = null;
    hinweis('Unterwegs', 'Die Antwort kommt im Chat.', 'blau', []);
    uhr('nachHinweis', 1800, () => { if (st.ansicht === 'hinweis') { ansichtZeigen('uebersicht'); modusSetzen('kompakt'); zuPlanen(); } });
  });

  // ---------------------------------------------------------------- note
  const WARTET_MS = 30_000;
  function hinweis(titel, text, wash, knoepfe) {
    $('h-titel').textContent = titel;
    $('h-text').textContent = text;
    $('h-karte').dataset.wash = wash || '';
    const box = $('h-knoepfe');
    box.innerHTML = '';
    for (const [label, fn, klasse] of knoepfe || []) box.append(knopf(label, klasse || '', fn));
    if (st.modus === 'offen') ansichtZeigen('hinweis'); else alarm('hinweis');
    $('ansage').textContent = `${titel}. ${text}`;
  }

  /** «Computer steuern» went on or off (stand.js): a tap on the example sends it, to the leading bot (one for
   *  staff files or accounts never has the tool); it goes by itself, not under the mouse. `wartet`: she did not ask for it,
   *  so it comes only when no turn is on the island and she does nothing in it, and after half a minute not at all */
  function standZeigen(d, seit = Date.now()) {
    if (d.wartet && Date.now() - seit > WARTET_MS) return;
    if (d.wartet && (st.modus === 'zug' || (st.modus === 'offen' && st.ansicht !== 'uebersicht'))) { uhr('standSpaeter', 1000, () => standZeigen(d, seit)); return; }
    const zu = () => {
      if (st.ansicht !== 'hinweis' || $('h-titel').textContent !== d.titel) return;
      if (st.drin) { uhr('nachHinweis', 2000, zu); return; }
      ansichtZeigen('uebersicht'); modusSetzen('kompakt'); zuPlanen();
    };
    hinweis(d.titel, d.satz, d.wash, d.beispiel ? [[d.beispiel, () => { uhr('nachHinweis', null); void api.fragen(d.beispiel, null); }, 'haupt']] : []);
    uhr('nachHinweis', d.ms, zu);
  }

  // ---------------------------------------------------------------- the sheet «Diktat» (settings at the island)
  // One sheet, right-click on the island, the pill or «Einstellungen…» on the pet. Every row acts at once, no save
  // button; a row that differs from its default shows «Standard» (Plan 2026-11-25-insel-diktat.md, S1).
  /** The settings' footer: which service turns a dictation into text (lage.diktatDienst from the app, or the model on this PC). */
  function diktatDienstText(l, e) {
    if (e && e.lokalDiktat && e.lokalBereit) return 'Zu Text auf diesem PC. Nichts geht ins Netz.';
    const d = l && l.diktatDienst;
    if (!d) return 'Zu Text nach deiner KI-Option in SPACE Engine.';
    if (!d.server) return 'Für deine KI-Option geht Diktieren noch nicht.';
    return `Zu Text durch ${d.name} · ${d.ort}.`;
  }
  /** Change one setting: the sheet shows it at once, main stores it and tells every window (and the app). */
  async function setzen(schluessel, wert) {
    st.einstellungen = { ...st.einstellungen, [schluessel]: wert };
    if (schluessel === 'taste') st.einstellungen.diktat = wert !== 'aus';
    einstellungenZeichnen();
    const neu = await api.einstellung(schluessel, wert);
    if (neu && typeof neu === 'object') { st.einstellungen = { ...st.einstellungen, ...neu }; einstellungenZeichnen(); }
  }
  /** A row: title and a short line on the left, the control on the right, «Standard» when it differs. */
  function zeile(titel, unter, steuer, standard) {
    const z = document.createElement('div');
    z.className = 'e-zeile';
    z.innerHTML = `<span class="z-text"><span class="z-titel">${escape(titel)}</span>${unter ? `<span class="z-unter">${escape(unter)}</span>` : ''}</span>`;
    if (standard) {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = 'z-standard';
      s.textContent = 'Standard';
      s.title = `${titel}: zurück auf den Standard`;
      s.addEventListener('click', standard);
      z.append(s);
    }
    z.append(steuer);
    return z;
  }
  /** A segmented choice: [{ wert, inhalt (HTML), label }]. */
  function segment(name, wahl, aktuell, fn) {
    const g = document.createElement('div');
    g.className = 'segment';
    g.setAttribute('role', 'radiogroup');
    g.setAttribute('aria-label', name);
    for (const w of wahl) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(w.wert === aktuell));
      b.setAttribute('aria-label', w.label);
      b.innerHTML = w.inhalt;
      b.addEventListener('click', () => { if (w.wert !== aktuell) fn(w.wert); });
      g.append(b);
    }
    return g;
  }
  function schalter(name, an, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'schalter-knopf';
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(!!an));
    b.setAttribute('aria-label', name);
    b.addEventListener('click', () => fn(!an));
    return b;
  }
  // Three groups, one at a time (the panel is 400 px high): «Diktat», «Insel» (S7) and «Bot am Computer», the same as in the app; the open microphone list shows alone
  const blattSt = { gruppe: 'diktat', mikrofone: null, mikrofonOffen: false };
  const botGruppe = (e) => e.steuernFrei === true || e.zeigenFrei === true;
  function gruppenZeile() {
    // Each row of the third group hangs on its own yes of the server (insel/frei.js): without any the group is not there
    const frei = botGruppe(st.einstellungen);
    const z = document.createElement('div');
    z.className = 'e-gruppen';
    z.append(segment('Gruppe', [
      { wert: 'diktat', inhalt: 'Diktat', label: 'Diktat' },
      { wert: 'insel', inhalt: 'Insel', label: 'Insel' },
      ...(frei ? [{ wert: 'bot', inhalt: 'Bot am Computer', label: 'Bot am Computer' }] : []),
    ], blattSt.gruppe, (w) => { blattSt.gruppe = w; blattSt.mikrofonOffen = false; einstellungenZeichnen(); }));
    return z;
  }
  // ---- microphone (S7): the system's default or a chosen device; the list never opens the microphone
  async function mikrofoneLaden() {
    try {
      const geraete = await navigator.mediaDevices.enumerateDevices();
      let n = 0;
      blattSt.mikrofone = geraete
        .filter((g) => g.kind === 'audioinput' && g.deviceId !== 'default' && g.deviceId !== 'communications')
        .map((g) => ({ id: g.deviceId, name: g.label || `Mikrofon ${++n}` }));
    } catch {
      blattSt.mikrofone = [];
    }
    if (st.ansicht === 'einstellungen' && st.modus === 'offen') { einstellungenZeichnen();  }
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (blattSt.mikrofone) mikrofoneLaden(); });
  function mikrofonZeilen(liste) {
    const e = st.einstellungen;
    const m = e.mikrofon;
    const da = !m || !blattSt.mikrofone || blattSt.mikrofone.some((g) => g.id === m.id || g.name === m.name);
    const name = !m ? 'Standard von Windows' : `${m.name || 'Gewähltes Mikrofon'}${da ? '' : ' (nicht verbunden)'}`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'z-wahl';
    b.setAttribute('aria-expanded', String(blattSt.mikrofonOffen));
    b.innerHTML = `<span>${escape(name)}</span><span class="z-pfeil" aria-hidden="true">${blattSt.mikrofonOffen ? '▴' : '▾'}</span>`;
    b.addEventListener('click', () => {
      blattSt.mikrofonOffen = !blattSt.mikrofonOffen;
      if (blattSt.mikrofonOffen) mikrofoneLaden();
      einstellungenZeichnen();
    });
    liste.append(zeile('Mikrofon', da ? 'Womit du diktierst' : 'Solange gilt das Mikrofon von Windows', b, m ? () => setzen('mikrofon', null) : null));
    if (!blattSt.mikrofonOffen) return;
    const wahl = document.createElement('div');
    wahl.className = 'e-liste-wahl';
    wahl.setAttribute('role', 'radiogroup');
    wahl.setAttribute('aria-label', 'Mikrofon');
    const eintraege = [{ id: null, name: 'Standard von Windows' }, ...(blattSt.mikrofone || [])].slice(0, 5);
    for (const g of eintraege) {
      const r = document.createElement('button');
      r.type = 'button';
      r.setAttribute('role', 'radio');
      const an = g.id === null ? !m : !!m && (m.id === g.id || m.name === g.name);
      r.setAttribute('aria-checked', String(an));
      r.textContent = g.name;
      r.addEventListener('click', () => { blattSt.mikrofonOffen = false; setzen('mikrofon', g.id === null ? null : { id: g.id, name: g.name });  });
      wahl.append(r);
    }
    liste.append(wahl);
  }
  function einstellungenZeichnen() {
    const e = st.einstellungen;
    const liste = $('e-liste');
    // while the person types a word, a redraw (settings from main, the list loading) must not take the field away
    const feld = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('z-feld');
    liste.innerHTML = '';
    if (blattSt.gruppe === 'bot' && !botGruppe(e)) blattSt.gruppe = 'diktat';
    liste.append(gruppenZeile());
    if (blattSt.gruppe === 'insel') {
      const groesse = e.inselGroesse || 'normal';
      const zuKlein = groesse === 'gross' && Number(e.groesse) === 1;
      liste.append(zeile('Grösse', zuKlein ? 'Für «Gross» ist dieser Bildschirm zu klein' : 'Wie gross die Insel oben ist', segment('Grösse', [
        { wert: 'klein', inhalt: 'Klein', label: 'Klein' },
        { wert: 'normal', inhalt: 'Normal', label: 'Normal' },
        { wert: 'gross', inhalt: 'Gross', label: 'Gross' },
      ], groesse, (w) => setzen('inselGroesse', w)), groesse !== 'normal' ? () => setzen('inselGroesse', 'normal') : null));
      const aussehen = e.inselAussehen || 'app';
      liste.append(zeile('Aussehen', aussehen === 'app' ? 'Hell oder dunkel wie die App' : 'Insel, Pille und Pet', segment('Aussehen', [
        { wert: 'app', inhalt: 'Wie die App', label: 'Wie die App' },
        { wert: 'hell', inhalt: 'Hell', label: 'Hell' },
        { wert: 'dunkel', inhalt: 'Dunkel', label: 'Dunkel' },
      ], aussehen, (w) => setzen('inselAussehen', w)), aussehen !== 'app' ? () => setzen('inselAussehen', 'app') : null));
      // where it sits: dragged along the top edge (this screen set-up) or the middle
      if (e.inselVerschoben) {
        const mitte = knopf('Zurück in die Mitte', '', () => setzen('inselLage', null));
        mitte.classList.add('z-knopf');
        liste.append(zeile('Lage', 'Von dir an den Rand gezogen', mitte, null));
      }
      const petAn = e.petAktiv !== undefined ? !!e.petAktiv : !!e.pet;
      const zeigt = document.createElement('div');
      zeigt.className = 'e-chips';
      for (const [k, label, an] of [['pet', 'Pet', petAn], ['zeigtLaeufe', 'Laufende Arbeit', e.zeigtLaeufe !== false], ['zeigtFreigaben', 'Freigaben', e.zeigtFreigaben !== false]]) {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'e-chip';
        c.setAttribute('aria-pressed', String(an));
        c.textContent = label;
        c.addEventListener('click', () => setzen(k, !an));
        zeigt.append(c);
      }
      const alleAn = petAn && e.zeigtLaeufe !== false && e.zeigtFreigaben !== false;
      liste.append(zeile('Zeigt', petAn ? 'Das Pet unten rechts wirft dein Diktat ins Textfeld' : e.zeigtFreigaben === false ? 'Freigaben siehst du im Symbol unten rechts' : 'Was die Insel dir zeigt', zeigt,
        alleAn ? null : () => { setzen('pet', true); setzen('zeigtLaeufe', true); setzen('zeigtFreigaben', true); }));
      // Not in the group beside it: that one is only there with the server's yes, answers come to every island. Where the server
      // has no voice for her AI option its reason stands there instead of the switch
      if (st.lage && st.lage.vorlesen === true) liste.append(zeile('Vorlesen', '', schalter('Vorlesen', e.vorlesen === true, (an) => setzen('vorlesen', an)), null));
      else if (st.lage && st.lage.vorlesenGrund) liste.append(zeile('Vorlesen', st.lage.vorlesenGrund, document.createElement('span'), null));
    } else if (blattSt.gruppe === 'bot') {
      if (e.zeigenFrei === true) {
        const zeigen = schalter('Auf etwas zeigen', e.zeigen !== false, (an) => setzen('zeigen', an));
        liste.append(zeile('Auf etwas zeigen', 'Umschalt und Strg rechts halten, zeigen, sprechen. Oder Strg+Alt+Z',
          zeigen, e.zeigen === false ? () => setzen('zeigen', true) : null));
        // What the first hint says once (insel.html #z-cloud) stands here for good, wherever a turn in the cloud may get it
        if (st.lage && st.lage.zeigenCloud === true) {
          const satz = document.createElement('p');
          satz.className = 'e-satz';
          satz.id = 'e-zeigen-cloud';
          satz.textContent = 'Arbeitet der Bot in der Cloud, geht das Gezeigte für diese eine Antwort an unseren Server und an das KI-Modell.';
          zeigen.setAttribute('aria-describedby', satz.id);
          liste.append(satz);
        }
      }
      if (e.steuernFrei === true) {
        liste.append(zeile('Computer steuern', 'Dein Bot klickt und tippt hier, du siehst zu. Esc stoppt',
          schalter('Computer steuern', e.steuern === true, (an) => setzen('steuern', an)), null));
      }
    } else if (blattSt.mikrofonOffen) {
      mikrofonZeilen(liste);
    } else {
      // the last dictation once more (10 minutes, in memory only) — only the title, never the text (screen sharing)
      if (e.letztesDiktat) {
        const b = knopf('Einfügen', '', () => {
          fokusAus(); // the Wörter field may hold the focus: Ctrl+V must go to the window in front
          modusSetzen('kompakt');
          zuPlanen();
          if (api.inselNochmals) api.inselNochmals();
        });
        b.classList.add('z-knopf');
        liste.append(zeile('Letztes Diktat einfügen', 'Dort, wo du gerade schreibst', b, null));
      }
      const taste = e.taste || (e.diktat === false ? 'aus' : 'strgRechts');
      liste.append(zeile(
        'Taste fürs Diktat',
        taste === 'aus' ? 'Kein Diktat, auch nicht über die Knöpfe' : 'Halten und sprechen · zweimal tippen für freihändig',
        segment('Taste fürs Diktat', [
          { wert: 'strgRechts', inhalt: '<span class="taste">Strg</span> rechts', label: 'Strg rechts' },
          { wert: 'aus', inhalt: 'Aus', label: 'Aus' },
        ], taste, (w) => setzen('taste', w)),
        taste !== 'strgRechts' ? () => setzen('taste', 'strgRechts') : null,
      ));
      mikrofonZeilen(liste);
      liste.append(woerterZeile());
      // dictation on this PC (lokal.js) — only once the model is there; otherwise the app's service (the person's KI-Option)
      if (e.lokalBereit) {
        liste.append(zeile(
          'Diktat auf diesem PC',
          'Das Modell auf diesem Rechner hört, nichts geht ins Netz',
          schalter('Diktat auf diesem PC', !!e.lokalDiktat, (an) => setzen('lokalDiktat', an)),
          !e.lokalDiktat ? () => setzen('lokalDiktat', true) : null,
        ));
      }
    }
    const fuss = document.createElement('div');
    fuss.className = 'fuss';
    fuss.innerHTML = `<span>${escape(diktatDienstText(st.lage, e))}</span>`;
    const aus = knopf('Insel ausblenden', 'leise', () => api.einstellung('an', false));
    aus.title = 'Wieder einschalten: Symbol von SPACE Engine unten rechts oder in der App unter Einstellungen → Bot';
    fuss.append(aus);
    liste.append(fuss);
    if (feld) { const neu = liste.querySelector('.z-feld'); if (neu) { neu.focus({ preventScroll: true }); neu.setSelectionRange(neu.value.length, neu.value.length); } }
  }
  // ---- the company dictionary at the island (S3): see the first words, add one; deleting stays in the app (whole company)
  const woerterSt = { liste: null, meldung: '', entwurf: '', laedt: false };
  async function woerterLaden() {
    if (!api.woerter || woerterSt.laedt) return;
    woerterSt.laedt = true;
    const r = await api.woerter();
    woerterSt.laedt = false;
    woerterSt.liste = r && r.ok ? r.woerter : woerterSt.liste;
    woerterSt.meldung = r && r.ok ? '' : (r && r.meldung) || '';
    if (st.ansicht === 'einstellungen' && st.modus === 'offen') einstellungenZeichnen();
  }
  function woerterZeile() {
    const l = woerterSt.liste;
    const unter = woerterSt.meldung || (!l ? 'Namen und Fachwörter, die das Diktat richtig schreiben soll'
      : !l.length ? 'Zum Beispiel Namen von Kunden oder Projekten'
        : l.slice(0, 3).join(' · ') + (l.length > 3 ? ` · +${l.length - 3}` : ''));
    const feld = document.createElement('input');
    feld.type = 'text';
    feld.className = 'z-feld';
    feld.maxLength = 60;
    feld.placeholder = 'Wort dazu';
    feld.setAttribute('aria-label', 'Wort für das Wörterbuch');
    feld.spellcheck = false;
    feld.value = woerterSt.entwurf;
    feld.addEventListener('input', () => { woerterSt.entwurf = feld.value; });
    // the island never has focus on its own: the field asks for it, and gives it back with Enter, Esc or a click elsewhere
    feld.addEventListener('mousedown', () => fokusAn(feld));
    feld.addEventListener('keydown', async (ev) => {
      if (ev.key === 'Escape') { woerterSt.entwurf = ''; fokusAus(); einstellungenZeichnen(); return; }
      if (ev.key !== 'Enter') return;
      const wort = feld.value.trim();
      if (wort.length < 2) return;
      feld.disabled = true;
      const r = await api.wort(wort);
      if (r && r.ok) {
        woerterSt.entwurf = '';
        woerterSt.liste = [wort, ...(woerterSt.liste || []).filter((w) => w.toLowerCase() !== wort.toLowerCase())];
        woerterSt.meldung = '';
        fokusAus();
      } else {
        woerterSt.meldung = (r && r.meldung) || 'Das Wort liess sich nicht speichern.';
      }
      einstellungenZeichnen();
    });
    const z = zeile('Eigene Wörter', unter, feld, null);
    z.querySelector('.z-unter').title = l && l.length > 3 ? 'Alle Wörter: in SPACE Engine unter Sitzungen → Wörterbuch' : '';
    return z;
  }
  /** Right-click on the island, the pill or «Einstellungen…» on the pet: open straight into the sheet. */
  function blattOeffnen() {
    if (st.zug) return;
    blattSt.gruppe = 'diktat';
    st.durchHover = false;
    st.interagiert = true;
    if (st.modus !== 'offen') { st.ansicht = 'einstellungen'; modusSetzen('offen'); } else ansichtZeigen('einstellungen');
  }
  function tonSymbol() {
    const b = $('ton');
    b.innerHTML = st.einstellungen.toene ? S.tonAn : S.tonAus;
    b.setAttribute('aria-label', st.einstellungen.toene ? 'Töne aus' : 'Töne an');
    b.title = b.getAttribute('aria-label');
  }
  $('ton').addEventListener('click', () => {
    const neu = !st.einstellungen.toene;
    st.einstellungen.toene = neu;
    K.an = neu;
    tonSymbol();
    if (neu) K.spielen('hallo');
    api.einstellung('toene', neu);
  });

  // ---------------------------------------------------------------- the face's state
  function gesichtZustand() {
    const l = st.lage;
    let z = 'bereit';
    if (st.diktat === 'hoert') z = 'hoert';
    else if (st.zug) z = st.zug.gesicht;
    else if (st.diktat === 'denkt') z = 'arbeitet';
    else if (l && freigabeOffen()) z = 'wartet';
    else if (l && l.laufend.length) z = 'arbeitet';
    gesichtKlein.zustand(z);
    gesichtGross.zustand(z);
    scheinFarbe();
  }
  function scheinFarbe() {
    const farben = { wartet: '245,165,36', arbeitet: '64,166,255', fertig: '52,211,153', fehler: '244,80,94', hoert: '120,224,255' };
    const l = st.lage;
    const z = l && freigabeOffen() ? 'wartet' : l && l.laufend.length ? 'arbeitet' : 'bereit';
    const rgb = farben[z] || '166,218,255';
    schein.style.background = `radial-gradient(closest-side, rgba(${rgb},0.55), rgba(${rgb},0))`;
    schein.style.setProperty('--schein-deckung', z === 'bereit' ? '0.15' : '0.65');
  }

  // ---------------------------------------------------------------- data from main
  function lageNeu(lage) {
    if (demo && bruecke && lage && !lage.demo) return; // demo mode keeps its own data
    const vorher = st.lage;
    st.lage = lage;
    const erste = st.ersteLage;
    st.ersteLage = false;
    const ersteGeladen = lage.angemeldet && !st.geladen;
    if (lage.angemeldet) st.geladen = true;

    // finished runs → «Erledigt: …»
    if (vorher) {
      for (const f of lage.fertig) {
        if (!st.gesehenLaeufe.has(f.id) || st.gemeldet.has(f.id)) continue;
        st.gemeldet.add(f.id);
        meldung(f.chat ? `${f.bot || 'SPACE Bot'} hat geantwortet` : `${f.ok ? 'Erledigt' : 'Fehlgeschlagen'}: ${f.titel}`, f.ok ? 'erfolg' : 'fehler');
        if (f.ok) { gesichtKlein.fertig(); gesichtGross.fertig(); }
      }
    }
    for (const r of lage.laufend) st.gesehenLaeufe.add(r.id);

    // a new approval → the card opens and stays until answered (or folded)
    const neue = lage.freigaben.filter((a) => !st.gesehenFreigaben.has(a.id));
    for (const a of lage.freigaben) st.gesehenFreigaben.add(a.id);
    if (neue.length && !ersteGeladen && st.ansicht !== 'datei' && st.ansicht !== 'mail') {
      st.freigabeSeit = performance.now();
      freigabeZeichnen();
      alarm('freigabe');
    } else if (lage.freigaben.length && st.ansicht === 'freigabe') {
      freigabeZeichnen();
    } else if (!lage.freigaben.length && st.ansicht === 'freigabe') {
      ansichtZeigen('uebersicht');
    }

    // Steno has its own robot (the protocol astronaut), the Bot-Team the SPACE helmet
    const figur = lage.steno ? 'steno' : 'space';
    gesichtKlein.farbe(lage.steno ? null : W.helmLicht(aktiverBotInfo(), BOT_FARBEN));
    helmFaerben();
    insel.dataset.produkt = lage.steno ? 'steno' : 'team';
    gesichtKlein.figur(figur);
    gesichtGross.figur(figur);
    gesichtZustand();
    // work reveals the compact island
    if (st.modus === 'versteckt' && (lage.laufend.length || lage.freigaben.length)) modusSetzen('kompakt');
    if (st.modus === 'kompakt') kompaktZeichnen();
    if (st.modus === 'offen' && st.ansicht === 'fragen') fragenZeichnen(true);
    if (st.modus === 'offen' && st.ansicht === 'uebersicht') {
      uebersichtZeichnen();
    }
    if (!st.einstellungen.begruesst && erste) begruessen(true);
    zuPlanen();
  }

  function meldung(text, art) {
    st.meldung = { text, art, bis: Date.now() + 5000 };
    if (st.modus === 'versteckt') modusSetzen('kompakt');
    if (st.modus === 'kompakt') kompaktZeichnen();
    $('ansage').textContent = text;
    uhr('meldung', 5100, () => { if (st.modus === 'kompakt') kompaktZeichnen(); zuPlanen(); });
  }

  // timers in the texts
  setInterval(() => {
    if (!st.lage || !st.lage.laufend.length) return;
    if (st.modus === 'kompakt') kompaktZeichnen();
    if (st.modus === 'offen' && st.ansicht === 'uebersicht') {
      const h = st.lage.laufend[0];
      if (h && h.start) $('u-zeit').textContent = dauer(Date.now() - Date.parse(h.start));
    }
  }, 1000);

  // ---------------------------------------------------------------- dictation (the pill does the work)
  function diktatNeu(d) {
    st.diktat = d.zustand;
    gesichtKlein.hoert(d.zustand === 'hoert');
    gesichtGross.hoert(d.zustand === 'hoert');
    if (d.zustand === 'fertig') {
      st.diktat = 'aus';
      if (st.modus !== 'versteckt') {
        gesichtKlein.fertig();
        gesichtGross.fertig();
        if (st.modus === 'kompakt') meldung(`Eingefügt · ${d.woerter} ${d.woerter === 1 ? 'Wort' : 'Wörter'}`, 'erfolg');
      }
    }
    gesichtZustand();
  }

  // ---------------------------------------------------------------- drop a file
  let ziehenTiefe = 0;
  let ziehenZahl = 0;
  // The app's page takes files with a question (bridge v13); an older one only gets them into the field of its chat
  const dateienHier = () => !!(st.einstellungen.antwortHier && st.einstellungen.dateienHier);
  const fuerWen = () => (dateienHier() ? W.gefragt(st.lage, st.botWahl) : aktiverBotInfo());

  /** Before she lets go: for whom, and what comes then */
  function ablageZeichnen() {
    $('a-arten').hidden = $('z-input').multiple = mitDateien();
    $('a-text').hidden = !mitDateien();
    if (!mitDateien()) { $('a-titel').textContent = 'Datei hier ablegen'; helmFaerben(); return; }
    const bot = fuerWen();
    const w = A.worte(bot, ziehenTiefe ? ziehenZahl : 0);
    $('a-titel').textContent = w.titel;
    $('a-text').textContent = w.text;
    $('a-waehlen').hidden = ziehenTiefe > 0;
    minisWeg('ablage');
    for (const g of $('a-wer').querySelectorAll('.bot-gesicht')) g.remove();
    if (bot && !W.stehtGross(bot, aktiverBotInfo())) $('a-wer').prepend(gesichtVon(bot, 'ablage'));
    minisStarten();
    helmFaerben();
    $('ansage').textContent = `${w.titel}. ${w.text}`;
  }

  /** The files at a field: each with its ×, from four on two and how many more */
  function kapselnZeichnen(box, satzEl, satz, feld) {
    box.hidden = !st.dateien.length;
    const { zeigt, mehr } = A.auswahl(st.dateien, st.dateienOffen);
    box.replaceChildren(...zeigt.map((d) => {
      const el = A.kapsel(d.name, false, d.langsam);
      const weg = document.createElement('button');
      weg.type = 'button';
      weg.innerHTML = S.kreuz;
      el.append(weg);
      weg.setAttribute('aria-label', `${d.name} entfernen`);
      weg.title = 'Entfernen';
      weg.addEventListener('click', () => { dateiEntfernen(d); if (feld) feld.focus(); });
      return el;
    }));
    if (mehr || (st.dateienOffen && st.dateien.length > 3)) {
      const k = document.createElement('button');
      k.type = 'button';
      k.className = 'anhang mehr';
      k.textContent = mehr ? `+${mehr} weitere` : 'Weniger';
      k.setAttribute('aria-expanded', String(!mehr));
      k.addEventListener('click', () => { st.dateienOffen = !!mehr; anhangZeichnen(); if (feld) feld.focus(); });
      box.append(k);
    }
    // Below the list, never in it: what did not go stays in sight however many files there are
    satzEl.textContent = satz || '';
    satzEl.hidden = !satz;
  }

  /** The files above the question: they go along with it, or away with the ×. `satz` says something new about them */
  function anhangZeichnen(satz) {
    if (satz !== undefined) st.dateiSatz = satz;
    if (st.zug) { imZugZeichnen(); return; }
    kapselnZeichnen($('q-dateien'), $('q-satz'), st.dateiSatz, $('q-eingabe'));
    $('q-mail').hidden = !st.dateien.length;
    obenRuecken();
    pinnenPruefen();
    if (st.ansicht === 'fragen' && st.modus === 'offen') { geoZiel(OFFEN_B, hoeheFuer('fragen'), 22); gesichtZiel(...FACE.fragen()); }
  }
  /** While a turn is on they lie below it, for the question after it */
  function imZugZeichnen() {
    const zieht = ziehenTiefe > 0;
    const zahl = st.dateien.length;
    const wartet = st.zug.zustand !== 'antwortet' || st.zug.laeuft;
    const satz = zieht ? 'Loslassen, für die nächste Frage' : st.dateiSatz || (zahl && wartet ? `${zahl === 1 ? 'Liegt' : 'Liegen'} für die nächste Frage bereit` : '');
    kapselnZeichnen($('z-bereit-dateien'), $('z-bereit-satz'), satz, null);
    zugBild.bereit = zieht || zahl > 0 || !!st.dateiSatz;
  }
  /** Pointing is the one turn that takes none (its sentence is about what she shows) */
  const nimmtImZug = () => dateienHier() && !['zeigt', 'tippt'].includes(st.zug.zustand);
  function obenRuecken() { $('q-oben').classList.toggle('allein', $('q-dateien').hidden && $('q-satz').hidden && !$('q-hinweis').querySelector('.frage-bots')); }

  /** Let go: they lie at the question at once. Nothing is sent, and none is left out without a word */
  function dateienNehmen(neue, ordner) {
    gesichtGross.visierOeffnen(0);
    st.dateienOffen = false;
    const { dazu, satz } = A.annehmen(st.dateien.length, neue, ordner);
    st.liest.push(...dazu.map((f) => ({ name: f.name, type: f.type, groesse: f.size, file: f, runde: st.runde })));
    dateienZaehlen();
    K.spielen(dazu.length ? 'schluck' : 'fehler');
    st.dateiSatz = satz;
    if (st.zug) anhangZeichnen(); else alarm('fragen');
    void lesen();
    const zahl = st.dateien.length;
    if (zahl) $('ansage').textContent = `${zahl === 1 ? st.dateien[0].name : `${zahl} Dateien`} liegt bereit. Was willst du wissen? ${satz}`.replace('Dateien liegt', 'Dateien liegen');
  }

  function dateienZaehlen() { st.dateien = [...st.liegt, ...st.liest]; }

  /** One after the other: they keep their order, and never more than one is here in memory */
  let liestGerade = false;
  async function lesen() {
    if (liestGerade) return;
    liestGerade = true;
    while (st.liest.length) {
      const d = st.liest[0];
      const da = () => st.liest.includes(d); // not taken away meanwhile
      const lang = setTimeout(() => { d.langsam = true; if (da()) anhangZeichnen(); }, 300);
      const daten = await d.file.arrayBuffer().catch(() => null);
      const r = daten && da() ? await api.dateiDazu({ runde: d.runde, name: d.name, type: d.type, daten }).catch(() => null) : null;
      clearTimeout(lang);
      if (r && r.stand.runde === st.runde) st.liegt = r.stand.dateien;
      if (!da()) {
        if (r && r.ok) st.liegt = (await api.dateiWeg(r.kennung)).dateien;
        dateienZaehlen();
        anhangZeichnen();
        continue;
      }
      st.liest = st.liest.filter((x) => x !== d);
      dateienZaehlen();
      if (r && r.ok) { anhangZeichnen(); continue; }
      danach = null; // not without this one: she decides
      anhangZeichnen((r && r.satz) || `«${d.name}» liess sich nicht lesen.`);
      $('ansage').textContent = st.dateiSatz;
    }
    liestGerade = false;
    const weiter = danach;
    danach = null;
    if (weiter) weiter();
  }
  /** Her Enter while a file is still being read waits for it */
  let danach = null;
  function wennGelesen(weiter) { if (st.liest.length) danach = weiter; else weiter(); }

  function dateiEntfernen(d) {
    st.liest = st.liest.filter((x) => x !== d);
    st.liegt = st.liegt.filter((x) => x !== d);
    dateienZaehlen();
    if (d.kennung) void api.dateiWeg(d.kennung);
    anhangZeichnen('');
  }
  function alleEntfernen() {
    danach = null;
    st.liest = [];
    st.liegt = [];
    dateienZaehlen();
    void Promise.resolve(api.dateiWeg(null)).then((s) => { if (s) st.runde = s.runde; });
    anhangZeichnen('');
  }

  /** From main: what lies there now, and what became of a question (insel.js, dateienSenden) */
  function dateienNeu(p) {
    if (p.runde !== st.runde) {
      // One was still being read: main never had it and says nothing about it
      if (st.liest.length && p.satz === undefined) p = { ...p, verworfen: true, satz: st.liest.length === 1 ? `«${st.liest[0].name}» liegt nicht mehr bereit. Leg die Datei nochmals ab.` : 'Die Dateien liegen nicht mehr bereit. Leg sie nochmals ab.' };
      st.liest = [];
      danach = null;
    }
    st.runde = p.runde;
    st.liegt = p.dateien;
    dateienZaehlen();
    // Discarded: her sentence was about them, and it may be for another firm
    if (p.verworfen) for (const id of ['q-eingabe', 'm-an', 'm-betreff', 'm-text']) $(id).value = '';
    if (p.text && !$('q-eingabe').value.trim()) $('q-eingabe').value = p.text;
    $('q-senden').disabled = !$('q-eingabe').value.trim();
    if (st.datei && st.datei.kennung && !st.liegt.some((d) => d.kennung === st.datei.kennung)) dateiWeg();
    if (p.satz === undefined && p.text === undefined) { anhangZeichnen(); return; }
    st.dateiSatz = p.satz || '';
    const [erste] = st.liegt;
    if (p.alt && erste) einzelnZeigen(erste);
    const ziel = p.alt && erste ? 'datei' : 'fragen';
    if (st.zug) { st.ansicht = ziel; anhangZeichnen(); }
    // Nothing lies there any more and she is elsewhere: no reason to come out
    else if (st.modus === 'offen' || st.dateien.length) { st.leise = !fokus || ziel === 'datei'; alarm(ziel); st.leise = false; }
    else st.dateiSatz = '';
    if (p.satz) $('ansage').textContent = p.satz;
  }
  /** The app's page takes no files with a question: one of them goes into its chat, as before */
  function einzelnZeigen(d) {
    st.datei = { name: d.name, type: '', daten: true, kennung: d.kennung };
    $('d-titel').textContent = `${d.name} ist bereit.`;
    $('d-text').textContent = st.dateiSatz;
    $('d-balken').classList.remove('an');
    $('d-btext').classList.remove('an');
    $('d-wahl').classList.add('an');
  }

  const MAX_DATEI = 10 * 1024 * 1024;

  function hatDateien(e) { return !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')); }

  document.addEventListener('dragenter', (e) => {
    if (!hatDateien(e) || (st.zug && !nimmtImZug())) return;
    e.preventDefault();
    ziehenTiefe++;
    if (ziehenTiefe === 1) {
      ziehenZahl = Array.from(e.dataTransfer.items || []).filter((i) => i.kind === 'file').length || 1;
      if (st.zug) { anhangZeichnen(); K.spielen('hallo'); return; }
      if (st.ansicht !== 'ablage' || st.modus !== 'offen') alarm('ablage'); else ablageZeichnen();
      $('zone').dataset.heiss = '';
      gesichtGross.visierOeffnen(0.35);
      K.spielen('hallo');
      pinnenPruefen();
    }
  });
  document.addEventListener('dragover', (e) => {
    if (!hatDateien(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    ablageFolgen({ x: e.clientX / zoom(), y: e.clientY / zoom() });
  });
  document.addEventListener('dragleave', (e) => {
    if (!hatDateien(e)) return;
    ziehenTiefe = Math.max(0, ziehenTiefe - 1);
    if (ziehenTiefe === 0) {
      if (st.zug) { anhangZeichnen(); return; }
      delete $('zone').dataset.heiss;
      gesichtGross.visierOeffnen(0);
      const f = FACE.ablage();
      gesichtZiel(f[0], f[1], f[2]);
      if (st.ansicht === 'ablage') ablageZeichnen();
      pinnenPruefen();
      zuPlanen();
    }
  });
  document.addEventListener('drop', (e) => {
    if (!hatDateien(e)) return;
    e.preventDefault();
    ziehenTiefe = 0;
    delete $('zone').dataset.heiss;
    if (st.zug && dateienHier() && !nimmtImZug()) return;
    if (dateienHier()) {
      const alle = Array.from(e.dataTransfer.files || []);
      const ordner = new Set(Array.from(e.dataTransfer.items || []).filter((i) => i.kind === 'file').map((i, n) => (i.webkitGetAsEntry && i.webkitGetAsEntry() && i.webkitGetAsEntry().isDirectory ? alle[n] : null)));
      if (alle.length) dateienNehmen(alle, (d) => ordner.has(d));
      return;
    }
    const datei = e.dataTransfer.files && e.dataTransfer.files[0];
    if (datei) dateiNehmen(datei, { x: e.clientX / zoom(), y: e.clientY / zoom() });
  });
  $('z-waehlen').addEventListener('click', () => $('z-input').click());
  $('z-input').addEventListener('change', () => {
    const alle = Array.from($('z-input').files || []);
    $('z-input').value = '';
    if (dateienHier()) { if (alle.length) dateienNehmen(alle); return; }
    const datei = alle[0];
    if (datei) dateiNehmen(datei, { x: 40 + 320, y: 110 });
  });

  /** While dragging: the face follows the cursor along the card, the visor opens wide when it is close. */
  function ablageFolgen(p) {
    if (st.ansicht !== 'ablage') return;
    const x = Math.min(580, Math.max(60, p.x - 40));
    const nah = Math.abs(x - fg.x) < 60;
    gesichtGross.visierOeffnen(nah ? 0.8 : 0.4);
    gesichtZiel(x, 104, 62);
  }

  function dateiArt(d) {
    const n = d.name.toLowerCase();
    if (d.type === 'application/pdf' || n.endsWith('.pdf')) return 'PDF';
    if (d.type.startsWith('image/')) return 'BILD';
    if (/\.(docx?|odt|rtf)$/.test(n)) return 'WORD';
    if (/\.(xlsx?|ods|csv)$/.test(n)) return 'EXCEL';
    if (/\.(pptx?|odp)$/.test(n)) return 'FOLIEN';
    return 'DATEI';
  }

  async function dateiNehmen(datei, punkt) {
    if (st.datei && !st.datei.daten) return; // one file at a time — the first is still being read
    if (datei.size > MAX_DATEI) {
      gesichtGross.visierOeffnen(0);
      K.spielen('fehler');
      hinweis('Zu gross', `${datei.name} ist grösser als 10 MB. Leg sie in SPACE Engine unter «Dateien» ab.`, 'rot', [['Zurück', () => ansichtZeigen('ablage')]]);
      return;
    }
    const lesen = datei.arrayBuffer();
    const eintrag = { name: datei.name, type: datei.type || 'application/octet-stream', daten: null, base64: null };
    st.datei = eintrag;
    pinnenPruefen();
    const weg = () => st.datei !== eintrag; // cancelled meanwhile (Abbrechen, a new file)
    // the sheet flies from the cursor into the open visor
    const blatt = $('blatt');
    blatt.textContent = dateiArt(datei);
    const startX = punkt.x - 40 - 17;
    const startY = punkt.y - 21;
    const zielX = fg.x - 17;
    const zielY = fg.y - fg.d * 0.32 - 21;
    gesichtGross.visierOeffnen(1);
    if (!reduziert) {
      blatt.animate([
        { transform: `translate(${startX}px, ${startY}px) scale(1) rotate(-6deg)`, opacity: 0.95 },
        { transform: `translate(${(startX + zielX) / 2}px, ${Math.min(startY, zielY) - 18}px) scale(0.8) rotate(4deg)`, opacity: 0.95, offset: 0.55 },
        { transform: `translate(${zielX}px, ${zielY}px) scale(0.22) rotate(0deg)`, opacity: 0 },
      ], { duration: 380, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' });
    }
    await warten(reduziert ? 60 : 380);
    if (weg()) return;
    gesichtGross.schlucken();
    K.spielen('schluck');
    await warten(270);
    if (weg()) return;
    // reading: the face shrinks and rides the bar
    $('d-name').textContent = `Lese ${datei.name}`;
    $('d-prozent').textContent = '0 %';
    $('d-ok').classList.remove('an');
    $('d-wahl').classList.remove('an');
    $('d-fuellung').style.width = '0';
    ansichtZeigen('datei');
    gesichtZiel(46, 121, 22);
    await warten(250);
    if (weg()) return;
    $('d-balken').classList.add('an');
    $('d-btext').classList.add('an');
    const dauerMs = reduziert ? 400 : 2400;
    const start = performance.now();
    let daten = null;
    lesen.then((d) => { daten = d; }, () => { daten = false; });
    let zehntel = 0;
    await new Promise((fertig) => {
      // ends early when the file was dropped meanwhile
      const bild = (t) => {
        const p = Math.min(1, (t - start) / dauerMs);
        // 60 % by 40 % of the time, 92 % by 85 %, then the last push — and never ahead of the real read
        let w = p < 0.4 ? 0.6 * (1 - Math.pow(1 - p / 0.4, 2)) : p < 0.85 ? 0.6 + 0.32 * ((p - 0.4) / 0.45) : 0.92 + 0.08 * Math.pow((p - 0.85) / 0.15, 2);
        if (daten === null) w = Math.min(w, 0.9);
        $('d-fuellung').style.width = `${(w * 100).toFixed(2)}%`;
        $('d-prozent').textContent = `${Math.round(w * 100)} %`;
        gesichtZiel(46 + w * 474, 121, 22);
        const z = Math.floor(w * 10);
        if (z > zehntel) { zehntel = z; K.spielen('diktatStart'); }
        if ((p >= 1 && daten !== null) || daten === false || weg()) { fertig(); return; }
        requestAnimationFrame(bild);
      };
      requestAnimationFrame(bild);
    });
    if (weg()) return;
    if (!daten) {
      K.spielen('fehler');
      hinweis('Nicht lesbar', `${datei.name} liess sich nicht öffnen.`, 'rot', [['Zurück', () => ansichtZeigen('ablage')]]);
      st.datei = null;
      pinnenPruefen();
      return;
    }
    eintrag.daten = daten;
    $('d-prozent').textContent = '';
    $('d-ok').classList.add('an');
    K.spielen('fertig');
    gesichtGross.hupf(0.14);
    await warten(250);
    if (weg()) return;
    $('d-balken').classList.remove('an');
    $('d-btext').classList.remove('an');
    $('d-titel').textContent = `${datei.name} ist bereit.`;
    $('d-text').textContent = 'Was soll ich damit tun?';
    gesichtZiel(...FACE.datei());
    await warten(150);
    if (weg()) return;
    $('d-wahl').classList.add('an');
    $('ansage').textContent = `${datei.name} ist bereit. Was soll ich damit tun?`;
  }

  const warten = (ms) => new Promise((r) => setTimeout(r, ms));

  function dateiWeg() {
    st.datei = null;
    $('d-wahl').classList.remove('an');
    pinnenPruefen();
  }

  $('d-chat').addEventListener('click', async () => {
    if (!st.datei || !st.datei.daten) return;
    const { name, type, daten, kennung } = st.datei;
    if (kennung) { if (!await api.dateiInDenChat(kennung)) return; st.dateiSatz = ''; } else await api.dateiZumChat(name, type, daten);
    dateiWeg();
    hinweis('Liegt im Chat', `Frag, was du aus ${name} wissen willst.`, 'gruen', []);
    uhr('nachHinweis', 1800, () => { if (st.ansicht === 'hinweis' && st.dateien.length) { st.leise = true; ansichtZeigen('fragen'); st.leise = false; } else if (st.ansicht === 'hinweis') { ansichtZeigen('uebersicht'); modusSetzen('kompakt'); zuPlanen(); } });
  });
  /** What the mail takes along: the files at the question, or the one of the old way */
  const fuerMail = () => (st.dateien.length ? st.dateien : st.datei ? [st.datei] : []);
  $('d-mail').addEventListener('click', mailOeffnen);
  $('q-mail').innerHTML = `${S.mail}<span>Mail</span>`;
  $('q-mail').addEventListener('click', mailOeffnen);
  function mailOeffnen() {
    const alle = fuerMail();
    if (!alle.length) return;
    if (st.dateien.length && alle.reduce((n, d) => n + d.groesse, 0) > A.MAIL_BYTES) {
      hinweis('Zu gross für die Mail von hier.', 'Im Chat kann dein Bot sie danach verschicken.', '', [['Im Chat senden', () => ansichtZeigen('fragen'), 'haupt']]);
      return;
    }
    $('m-datei').querySelector('span').textContent = alle.map((d) => d.name).join(', ');
    $('m-betreff').value = alle[0].name;
    $('m-fehler').textContent = '';
    ansichtZeigen('mail');
  }
  $('d-weg').addEventListener('click', () => { dateiWeg(); ansichtZeigen(st.dateien.length ? 'fragen' : 'uebersicht'); zuPlanen(); });
  $('m-zurueck').addEventListener('click', () => { if (st.dateien.length) { ansichtZeigen('fragen'); return; } fokusAus(); ansichtZeigen('datei'); $('d-wahl').classList.add('an'); });

  function base64(buffer) {
    const bytes = new Uint8Array(buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  $('m-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alle = fuerMail();
    if (!alle.length) return;
    if (st.liest.length) { wennGelesen(() => $('m-form').requestSubmit()); return; }
    const kennungen = st.liegt.map((d) => d.kennung);
    if (!kennungen.length && !alle[0].daten) return;
    const an = $('m-an').value.trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(an)) { $('m-fehler').textContent = 'Bitte eine gültige Adresse.'; return; }
    $('m-senden').disabled = true;
    $('m-fehler').textContent = '';
    if (!kennungen.length) for (const d of alle) if (!d.base64) d.base64 = base64(d.daten);
    const r = await api.mail({ an, betreff: $('m-betreff').value.trim() || alle[0].name, text: $('m-text').value, dateien: kennungen.length ? kennungen : alle.map(({ name, type, base64: b }) => ({ name, type, base64: b })) });
    $('m-senden').disabled = false;
    if (!r || !r.ok) { $('m-fehler').textContent = (r && r.meldung) || 'Die Mail ging nicht raus.'; K.spielen('fehler'); return; }
    fokusAus();
    const name = alle.length > 1 ? `${alle.length} Dateien` : alle[0].name;
    st.dateiSatz = '';
    dateiWeg();
    $('m-an').value = '';
    $('m-text').value = '';
    K.spielen('fertig');
    hinweis('Gesendet', `${name} ${alle.length > 1 ? 'sind' : 'ist'} an ${an} unterwegs.`, 'gruen', []);
    gesichtGross.fertig();
    uhr('nachHinweis', 2400, () => { if (st.ansicht === 'hinweis') { ansichtZeigen('uebersicht'); modusSetzen('kompakt'); zuPlanen(); } });
  });

  // ---------------------------------------------------------------- greeting
  function begruessen(erstesMal) {
    const l = st.lage;
    const name = l && l.name ? ` ${l.name.split(' ')[0]}` : '';
    $('b-titel').textContent = erstesMal ? `Hallo${name}! Ich wohne jetzt hier oben.` : `Hallo${name}!`;
    $('b-unter').innerHTML = 'Halte <span class="taste">Strg</span> rechts, sprich und lass los. Der Text steht dort, wo du gerade schreibst.';
    st.begruessungBis = Date.now() + (erstesMal ? 9000 : 4600);
    alarm('begruessung');
    gesichtGross.zustand('bereit');
    sterneStarten();
    K.spielen('hallo');
    setTimeout(() => gesichtGross.winken(), 900);
    setTimeout(() => $('b-text').classList.add('an'), 1200);
    if (erstesMal) { st.einstellungen.begruesst = true; api.einstellung('begruesst', true); }
    uhr('begruessung', erstesMal ? 9000 : 4600, () => {
      $('b-text').classList.remove('an');
      sterneStoppen();
      if (st.ansicht !== 'begruessung') return;
      st.ansicht = standardAnsicht();
      if (st.drin) { ansichtZeigen(st.ansicht); return; }
      modusSetzen('kompakt');
      setTimeout(zuPlanen, 600);
    });
  }

  let sterneLauf = null;
  function sterneStarten() {
    const c = $('sterne');
    c.hidden = false;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = OFFEN_B * dpr;
    c.height = 160 * dpr;
    c.style.width = `${OFFEN_B}px`;
    c.style.height = '160px';
    const ctx = c.getContext('2d');
    let seed = 7;
    const zufall = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const sterne = Array.from({ length: 90 }, () => ({ x: zufall() * OFFEN_B, y: zufall() * 150, r: 0.4 + zufall() * 1.1, v: 4 + zufall() * 14, a: 0.25 + zufall() * 0.6 }));
    const streifen = Array.from({ length: 50 }, () => ({ x: zufall() * OFFEN_B, y: -zufall() * 160, l: 10 + zufall() * 30, v: 500 + zufall() * 500 }));
    const start = performance.now();
    const bild = (t) => {
      const s = (t - start) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, OFFEN_B, 160);
      for (const p of sterne) {
        ctx.globalAlpha = p.a * Math.min(1, s / 0.6) * (0.75 + 0.25 * Math.sin(t / 400 + p.x));
        ctx.fillStyle = '#dfe9ff';
        ctx.beginPath();
        ctx.arc((p.x + s * p.v) % OFFEN_B, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (s < 0.6) {
        ctx.strokeStyle = 'rgba(200,225,255,0.55)';
        ctx.lineWidth = 1;
        for (const q of streifen) {
          const y = q.y + s * q.v;
          ctx.globalAlpha = 1 - s / 0.6;
          ctx.beginPath();
          ctx.moveTo(q.x, y);
          ctx.lineTo(q.x, y + q.l);
          ctx.stroke();
        }
      }
      // ring burst at 0.45 s
      if (s > 0.45 && s < 1.8) {
        const p = (s - 0.45) / 1.35;
        ctx.globalAlpha = (1 - p) * 0.7;
        ctx.fillStyle = '#a6daff';
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(320 + Math.cos(a) * (30 + p * 220), 64 + Math.sin(a) * (20 + p * 70), 1.2 * (1 - p) + 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      sterneLauf = requestAnimationFrame(bild);
    };
    cancelAnimationFrame(sterneLauf);
    sterneLauf = requestAnimationFrame(bild);
  }
  function sterneStoppen() {
    cancelAnimationFrame(sterneLauf);
    sterneLauf = null;
    $('sterne').hidden = true;
  }

  // ---------------------------------------------------------------- input
  /** Open on the press, not on the click: from the hidden strip the window grows to the panel between press and
   *  release, so a «click» never completes there. In compact the window only takes the mouse over the island. */
  function aufklappen() {
    st.durchHover = false;
    st.interagiert = true;
    st.ansicht = standardAnsicht();
    if (st.ansicht === 'freigabe') { st.freigabeSeit = performance.now() - 600; freigabeZeichnen(); }
    modusSetzen('offen');
    K.spielen('hallo');
  }
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (st.modus === 'versteckt') { e.preventDefault(); aufklappen(); return; }
    if (st.modus === 'kompakt' && !e.target.closest('.offen')) {
      e.preventDefault();
      // S5: held and moved = drag along the top edge (main moves the window); released in place = open
      if (api.ziehen && api.onZiehenEnde) { st.zieht = true; api.ziehen().then((ok) => { if (!ok) { st.zieht = false; aufklappen(); } }); }
      else aufklappen();
    }
  });
  document.querySelector('.kompakt').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aufklappen(); }
  });
  for (const b of document.querySelectorAll('[data-tab]')) {
    b.addEventListener('click', () => {
      const ziel = b.dataset.tab;
      if (ziel === 'uebersicht' && freigabeOffen()) { freigabeZeichnen(); ansichtZeigen('freigabe'); return; }
      ansichtZeigen(st.ansicht === ziel && ziel !== 'uebersicht' ? 'uebersicht' : ziel);
    });
  }
  insel.addEventListener('mousedown', (e) => {
    st.interagiert = true;
    uhr('hoverZu', null);
    if (st.modus !== 'offen' || grossCanvas.style.opacity === '0') return;
    // a poke on the face (hit circle a little larger than the helmet)
    const x = e.clientX / zoom() - 40;
    if (Math.hypot(x - fg.x, e.clientY / zoom() - fg.y) < fg.d / 1.2 && !st.datei) {
      const r = gesichtGross.stups();
      if (r === 'schwindlig') {
        K.spielen('schwindlig');
        const zurueck = st.ansicht;
        hinweis('Huch …', 'Zu viele Stupser auf einmal.', 'pink', []);
        uhr('schwindlig', 3300, () => { if (st.ansicht === 'hinweis') { ansichtZeigen(zurueck === 'hinweis' ? 'uebersicht' : zurueck); gesichtGross.ausdruck('bogen', 1200); } });
      } else {
        K.spielen('stups');
      }
    }
  });
  $('f-ja').addEventListener('click', () => entscheiden('approve'));
  $('f-nein').addEventListener('click', () => entscheiden('reject'));
  $('f-ansehen').addEventListener('click', () => api.oeffnen('/aktivitaet'));
  $('f-zu').addEventListener('click', () => { st.gepinnt = false; modusSetzen('kompakt'); K.spielen('stups'); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (st.zug) { api.zug('stopp'); return; }
    // The same key ended the turn through the global hook: her files stay until the next one
    if ((st.dateien.length || st.dateiSatz) && performance.now() - st.zugWeg < 400) return;
    if (st.ansicht === 'freigabe' || st.modus === 'offen') {
      if (st.dateien.length || st.dateiSatz) alleEntfernen();
      if (st.datei) dateiWeg(); // Esc during the file or the mail = cancel it
      st.gepinnt = false;
      fokusAus();
      modusSetzen('kompakt');
      K.spielen('stups'); // the answer to the person's key
      zuPlanen();
    }
  });
  // right-click anywhere on the island opens the sheet «Diktat»
  document.addEventListener('contextmenu', (e) => { e.preventDefault(); blattOeffnen(); });
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

  // wake: the hidden window is the 240×6 strip — touching it peeks out
  function wecken() {
    if (st.modus !== 'versteckt') return;
    st.durchHover = false;
    st.interagiert = false;
    modusSetzen('kompakt');
    gesichtKlein.ausdruck('bogen', 900);

  }
  // The handle shows only while the window is the strip (after the 420 ms retract)
  function griffPruefen() {
    if (!imStreifen()) fensterDa();
    const streifen = st.modus === 'versteckt' && imStreifen();
    if (streifen) document.documentElement.dataset.streifen = 'oben';
    else delete document.documentElement.dataset.streifen;
  }
  window.addEventListener('resize', griffPruefen);
  setTimeout(griffPruefen, 400);
  window.addEventListener('mouseover', () => { if (st.modus === 'versteckt') wecken(); });
  window.addEventListener('mousemove', () => { if (st.modus === 'versteckt') wecken(); });

  // ---------------------------------------------------------------- wiring
  // Whoever changes something in the open view, the island follows
  wache.observe($('koerper'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  $('u-raster').addEventListener('scroll', mehrSagen);
  $('u-mehr').addEventListener('click', () => { const r = $('u-raster'); r.scrollTo({ top: $('u-mehr').hasAttribute('data-hoch') ? 0 : r.scrollTop + r.clientHeight, behavior: reduziert ? 'auto' : 'smooth' }); });
  api.onLage(lageNeu);
  const einstellungenNeu = (e) => {
    document.documentElement.toggleAttribute('data-dateien', e.mitDateien === true);
    st.einstellungen = { ...st.einstellungen, ...e };
    aussehenSetzen();
    zoomSetzen();
    flaechenMelden();
    K.an = st.einstellungen.toene;
    tonSymbol();
    if (st.ansicht === 'einstellungen' && st.modus === 'offen') { einstellungenZeichnen();  }
    if (st.ansicht === 'uebersicht' && st.modus === 'offen') uebersichtZeichnen();
    if (st.ansicht === 'fragen' && st.modus === 'offen') fragenZeichnen(true);
  };
  const letzteAntwortNeu = (a) => {
    st.letzteAntwort = a;
    if (st.ansicht === 'uebersicht' && st.modus === 'offen') uebersichtZeichnen();
  };
  if (api.onLetzteAntwort) api.onLetzteAntwort(letzteAntwortNeu);
  api.onEinstellungen(einstellungenNeu);
  // ask once we listen: what main sent at load may have come before (insel:hallo)
  if (api.hallo) api.hallo().then((d) => { if (d && d.einstellungen) einstellungenNeu(d.einstellungen); if (d && d.lage) lageNeu(d.lage); if (d && d.letzteAntwort) letzteAntwortNeu(d.letzteAntwort); if (d && d.dateien) dateienNeu(d.dateien); if (d && d.zug) zugNeu(d.zug); }).catch(() => {});
  api.onZeiger(zeigerNeu);
  api.onAussenKlick(() => {
    if (st.modus !== 'offen') return;
    pinnenPruefen();
    if (st.gepinnt) return;
    modusSetzen('kompakt');
    zuPlanen();
  });
  if (api.onWecken) api.onWecken(wecken);
  if (api.onAufklappen) api.onAufklappen(aufklappen);
  if (api.onBlatt) api.onBlatt(blattOeffnen);
  if (api.onZiehenEnde) api.onZiehenEnde((d) => { st.zieht = false; if (!d || !d.gezogen) aufklappen(); });
  document.addEventListener('mouseup', (e) => { if (e.button === 0 && st.zieht && api.ziehenLos) api.ziehenLos(); });
  api.onDiktat(diktatNeu);
  if (api.onZug) api.onZug(zugNeu);
  if (api.onDateien) api.onDateien(dateienNeu);
  if (api.onStand) api.onStand(standZeigen);
  if (api.onTon) { const stimme = window.SpaceTon.erstellen({ gehoert: (m) => api.gehoert(m) }); api.onTon(stimme.stueck); }
  // The key while a turn is on: no second one starts, the face says it was heard
  if (api.onAbsage) api.onAbsage(() => gesichtKlein.hupf(0.14));
  api.onPegel((p) => { gesichtKlein.pegel(p); gesichtGross.pegel(p); });

  tonSymbol();
  insel.dataset.modus = 'versteckt';

  // first contact: a short hello (the long greeting only the very first time — lageNeu decides)
  setTimeout(() => {
    if (st.einstellungen.begruesst && st.modus === 'versteckt') {
      modusSetzen('kompakt');
      gesichtKlein.winken();
      st.begruessungBis = Date.now() + 2600;
      uhr('hallo', 2600, zuPlanen);
    }
  }, 1200);

  // ---------------------------------------------------------------- demo (tests, screenshots)
  function demoBruecke() {
    const leer = () => () => {};
    let da = []; // the main process, in small
    const stand = () => ({ runde: 0, dateien: da });
    const log = (n) => (...a) => { console.log('[insel demo]', n, JSON.stringify(a).slice(0, 200)); return Promise.resolve({ ok: true }); };
    return {
      flaechen: log('flaechen'), ansicht: log('ansicht'), fokus: log('fokus'), neuLaden: log('neuLaden'), oeffnen: log('oeffnen'),
      fragen: log('fragen'), freigabe: log('freigabe'), dateiZumChat: log('dateiZumChat'), mail: log('mail'), einstellung: log('einstellung'),
      dateiDazu: async (d) => { da = [...da, { kennung: `d${da.length}-${performance.now()}`, name: d.name, groesse: d.daten.byteLength }]; return { ok: true, kennung: da.at(-1).kennung, stand: stand() }; },
      dateiWeg: async (k) => { da = k === null ? [] : da.filter((x) => x.kennung !== k); return stand(); }, dateiInDenChat: log('dateiInDenChat'),
      woerter: () => Promise.resolve({ ok: true, woerter: ['Huber Treuhand', 'Tremola', 'Gotthard Logistik', 'Brunner-Zehnder', 'Seeblick AG'] }), wort: log('wort'), inselNochmals: log('nochmals'), notiz: log('notiz'), zug: log('zug'),
      onLage: leer, onEinstellungen: leer, onZeiger: leer, onAussenKlick: leer, onAnzeige: leer, onDiktat: leer, onPegel: leer,
    };
  }
  if (demo) {
    window.inselDemo = {
      lage: (l) => lageNeu({ demo: true, angemeldet: true, steno: false, name: 'Giannino', laufend: [], fertig: [], freigabenZahl: 0, freigaben: [], team: [], ...l }),
      modus: modusSetzen,
      ansicht: (n) => { if (st.modus !== 'offen') { st.ansicht = n; modusSetzen('offen'); } else ansichtZeigen(n); },
      zeiger: zeigerNeu,
      begruessen,
      hinweis,
      stand: standZeigen,
      zieht: (zahl) => { ziehenTiefe = zahl ? 1 : 0; ziehenZahl = zahl; alarm('ablage'); if (zahl) { $('zone').dataset.heiss = ''; gesichtGross.visierOeffnen(0.4); } else delete $('zone').dataset.heiss; },
      dateien: (liste) => { ziehenTiefe = 0; delete $('zone').dataset.heiss; dateienNehmen(liste.map(([name, groesse]) => new File([new Uint8Array(groesse)], name))); },
      datei: (name, groesse) => dateiNehmen(new File([new Uint8Array(groesse || 2000)], name || 'Offerte Huber.pdf', { type: 'application/pdf' }), { x: 500, y: 90 }),
      diktat: diktatNeu,
      zug: zugNeu,
      dateienStand: dateienNeu,
      letzteAntwort: letzteAntwortNeu,
      st,
    };
  }
})();
