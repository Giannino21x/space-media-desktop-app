// What she says while dictating (Plan docs/plans/2026-11-25-live-text.md), in up to three lines under the head row of
// the card, then it rolls: the newest words are always there. Shared by the pill (pille-ui.js) and the pet's pill
// (pet-ui.js). The words come from main (insel.js → live.js) and are only shown: what is pasted is the final text.
//
// Calm: the whole text is set from its beginning, so a line that is full never breaks anew; what stayed the same since
// the last piece is firm, the rest quieter (liveStabil in regeln.js); the card grows by whole lines and never shrinks
// during a take; a new piece at most every ~60 ms (the service sends several per second).

(function () {
  const R = window.SpaceRegeln;
  const ZEILEN = 3;
  const SCHUB_MS = 140;

  /** @param {{ karte: HTMLElement, text: HTMLElement, stabil: HTMLElement, neu: HTMLElement, beiAenderung?: (an: boolean) => void }} o */
  function erstellen({ karte, text, stabil, neu, beiAenderung = () => {} }) {
    const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');
    let gezeigt = '';
    let zeilen = 0;  // of the whole text
    let hoch = 0;    // of the card
    let fertig = false;
    let wartend = null;
    let uhr = null;
    function festmachen() { stabil.textContent += neu.textContent; neu.textContent = ''; }

    function setzen(roh) {
      const t = roh.replace(/\s+/g, ' ').trim();
      const { stabil: fest, neu: lose } = R.liveStabil(gezeigt, t);
      const erst = !gezeigt;
      gezeigt = t;
      stabil.textContent = fest;
      neu.textContent = lose;
      if (fertig) festmachen();
      karte.dataset.text = '';
      const hoehe = parseFloat(getComputedStyle(text).lineHeight);
      const n = Math.max(1, Math.round(text.offsetHeight / hoehe));
      const dazu = erst ? 0 : n - zeilen;
      zeilen = n;
      const h = Math.max(hoch, Math.min(ZEILEN, n));
      karte.toggleAttribute('data-rollt', n > ZEILEN);
      // A new line pushes the others up instead of jumping
      if (dazu > 0 && !ruhig.matches) text.animate([{ transform: `translateY(${Math.min(dazu, 1) * hoehe}px)` }, { transform: 'none' }], { duration: SCHUB_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      if (h !== hoch || erst) { hoch = h; karte.style.setProperty('--zeilen', String(h)); beiAenderung(true); }
    }

    return {
      /** What has been heard so far, from the beginning; the latest wins. */
      zeigen(t) {
        if (typeof t !== 'string' || !t.trim()) return;
        wartend = t;
        if (uhr) return;
        uhr = setTimeout(function weiter() {
          uhr = null;
          if (wartend !== null) { setzen(wartend); wartend = null; uhr = setTimeout(weiter, 60); }
        }, 60);
        setzen(wartend); wartend = null;
      },
      /** She has stopped speaking: nothing is open any more */
      fest() { fertig = true; festmachen(); },
      leeren() {
        clearTimeout(uhr); uhr = null; wartend = null; fertig = false;
        if (!gezeigt) return;
        gezeigt = ''; zeilen = 0; hoch = 0;
        delete karte.dataset.text;
        karte.removeAttribute('data-rollt');
        stabil.textContent = ''; neu.textContent = '';
        beiAenderung(false);
      },
      /** Lines the card shows now, 0 = no text */
      get zeilen() { return hoch; },
    };
  }

  window.SpaceLiveZeile = { erstellen };
})();
