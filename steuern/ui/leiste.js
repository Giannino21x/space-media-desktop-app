// The bar and the question card. steuern.js sends one state («lage»), this page draws it and reports where it can be
// clicked. It decides nothing: whether a click counts is checked in the main process.
(function () {
  const api = window.spaceSteuern;
  const $ = (id) => document.getElementById(id);
  const leiste = $('leiste');
  const karte = $('karte');
  const gesicht = window.SpaceGesicht.erstellen($('gesicht'), { groesse: 26, rahmen: 'eng' });
  let frageId = null;

  function flaechen() {
    const an = karte.classList.contains('an') ? karte : leiste.classList.contains('an') ? leiste : null;
    if (!an) { api.flaechen([]); return; }
    const r = an.getBoundingClientRect();
    api.flaechen([{ x: r.x, y: r.y, width: r.width, height: r.height }]);
  }

  function zeichnen(l) {
    if (l.aussehen === 'hell') document.documentElement.dataset.aussehen = 'hell'; else delete document.documentElement.dataset.aussehen;
    const fragt = l.zustand === 'fragt';
    const an = l.zustand !== 'aus';
    if (l.bot) gesicht.farbe(l.bot.farbe);
    if (fragt) {
      const w = window.SpaceSteuernFragen.worte(l.frage, l.bot && l.bot.name);
      frageId = l.frage.id;
      $('frage').textContent = w.frage;
      $('ort').textContent = w.ort;
      $('text').textContent = w.text;
      $('text').scrollTop = 0;
      $('ja').textContent = w.ja;
      $('nein').textContent = w.nein;
      $('ansage').textContent = `${w.frage} ${w.ort}`;
    } else if (an) {
      frageId = null;
      const satz = l.zustand === 'pause' ? 'Pausiert, du bist dran' : l.satz;
      leiste.dataset.zustand = l.zustand;
      $('satz').textContent = satz;
      $('ansage').textContent = satz;
    }
    karte.classList.toggle('an', fragt);
    leiste.classList.toggle('an', an && !fragt);
    if (an && !fragt) { gesicht.starten(); gesicht.zustand(l.zustand === 'arbeitet' ? 'arbeitet' : 'bereit'); } else gesicht.stoppen();
    flaechen();
    // once more when it has its final size and place
    setTimeout(flaechen, 230);
  }

  for (const [id, was] of [['stopp', 'stopp'], ['k-stopp', 'stopp'], ['weiter', 'weiter'], ['ja', 'ja'], ['nein', 'nein']]) {
    $(id).addEventListener('click', () => api.taste(was, frageId));
  }
  api.onLage(zeichnen);
  // Ask once this page listens: what was sent before that is lost
  api.bereit().then(zeichnen);
})();
