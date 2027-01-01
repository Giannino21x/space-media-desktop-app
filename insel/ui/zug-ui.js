// The turn on the island: one row with what the bot is doing (Stopp always in the same place), below it the question,
// the answer or the field to type into. insel.js sends the state, this draws it and decides nothing.
(function () {
  const F = window.SpaceSteuernFragen;
  const G = window.SpaceGliederung;
  const S = window.SpaceSymbole;
  const $ = (id) => document.getElementById(id);
  const MIT_STOPP = new Set(['zeigt', 'tippt', 'denkt', 'handelt', 'fragt', 'pause']);

  function satzFuer(s, bot) {
    switch (s.zustand) {
      case 'zeigt': return s.hoert ? 'Ich höre zu' : 'Zeig, was du meinst';
      case 'tippt': return s.hoert ? 'Ich höre zu' : 'Was soll ich damit tun?';
      case 'fragt': return 'Wartet auf dein Ja';
      case 'pause': return 'Pausiert, du bist dran';
      case 'antwortet': return s.laeuft ? s.satz || bot : s.fehler ? 'Das hat nicht geklappt' : bot;
      default: return s.satz || '';
    }
  }

  const FENSTER_H = 400; // the panel's window (insel-ui.js, PANEL_H)

  /**
   * @param {object} o
   * @param {(was: string, angaben?: object) => void} o.taste
   * @param {(hoehe: number) => void} o.hoehe      the island's height for what is shown now
   * @param {(feld: HTMLElement|null) => void} o.fokus  the keyboard for a field, null gives it back
   * @param {(weiter: (kennungen: string[]) => void) => void} [o.dateien]  the files that lie at «Nachfragen», once all are read
   */
  function erstellen({ taste, hoehe, fokus, dateien: mitDateien = (weiter) => weiter([]) }) {
    let s = { zustand: 'ruhe' };
    let teil = '';
    let bereit = false;  // files wait for the next question, or are being dragged over
    let hinweis = false; // the first time: what goes along, and what is blackened

    $('z-stopp').innerHTML = '<span>Stopp</span><kbd>Esc</kbd>';
    $('z-zu').innerHTML = S.kreuz;
    $('z-senden').innerHTML = S.senden;

    function teilZeigen(name) {
      for (const t of document.querySelectorAll('.z-teil')) {
        const da = t.dataset.teil.split(' ').includes(name);
        // Only what is new comes in, below the row; what stood there stays still
        t.classList.toggle('neu', da && (t.hidden || (name === teil && t.classList.contains('neu'))));
        t.hidden = !da;
      }
      teil = name;
    }

    function zeichnen(neu, bot) {
      const vorher = s;
      s = neu;
      const satz = satzFuer(s, bot);
      $('z-satz').textContent = satz;
      $('z-satz').title = satz;
      $('z-gefragt').textContent = s.gefragt || '';
      $('z-gefragt').title = s.gefragt || '';
      $('z-gefragt').hidden = !s.gefragt;
      const dateien = s.dateien || [];
      const A = window.SpaceAnhang;
      const { zeigt, mehr } = A.auswahl(dateien, false);
      $('z-dateien').replaceChildren(...zeigt.map((name) => A.kapsel(name)), ...(mehr ? [A.kapsel(`+${mehr}`, true)] : []));
      $('z-dateien').title = dateien.join('\n');
      $('z-dateien').hidden = !dateien.length;
      $('z-schild').textContent = s.schild || '';
      $('z-schild').hidden = !s.schild;
      const art = s.zustand === 'meldung' ? s.art : s.fehler ? 'fehler' : '';
      $('z-art').dataset.art = art;
      $('z-art').innerHTML = art === 'gut' ? S.check : art === 'fehler' ? S.kreuz : '';
      $('z-art').hidden = art !== 'gut' && art !== 'fehler';
      $('z-chat').hidden = !s.faden;
      $('z-chat').classList.toggle('haupt', s.imChat === true);
      const dazu = [s.hinweis, s.leseHinweis].filter(Boolean).join(' ');
      $('z-dazu').textContent = dazu;
      $('z-dazu').hidden = !dazu;
      $('z-hilft').hidden = s.ki !== true;
      $('z-weiter').hidden = s.zustand !== 'pause';
      const laeuft = MIT_STOPP.has(s.zustand) || (s.zustand === 'antwortet' && s.laeuft);
      // While a finished answer is read aloud, Stopp and Esc end the voice; the answer stays
      $('z-stopp').hidden = !laeuft && !s.liest;
      $('z-lesen').hidden = !s.lesbar || s.liest === true;
      // With Shift and Ctrl held, Esc belongs to Windows
      $('z-stopp').lastChild.textContent = s.zustand === 'zeigt' && s.hoert ? 'Rechtsklick' : 'Esc';
      $('z-zu').hidden = laeuft || s.zustand !== 'antwortet';

      if (s.zustand === 'fragt') {
        const w = F.worte(s.frage, bot);
        $('z-frage').textContent = w.frage;
        $('z-ort').textContent = w.ort;
        $('z-ort').hidden = !w.ort;
        $('z-ort').classList.toggle('ganz', ['einschalten', 'fremd'].includes(s.frage.art)); // what she agrees to is never cut off
        $('z-text').textContent = w.text;
        $('z-text').hidden = !w.text;
        $('z-text').scrollTop = 0;
        $('z-ja').textContent = w.ja;
        $('z-nein').textContent = w.nein;
        $('ansage').textContent = `${w.frage} ${w.ort}`;
      } else if (satz !== $('ansage').textContent) $('ansage').textContent = s.zustand === 'antwortet' && !s.laeuft ? `${G.blank(s.antwort)} ${s.hinweis || ''}` : satz;

      if (s.zustand === 'antwortet') {
        const a = $('z-antwort');
        const unten = a.scrollHeight - a.scrollTop - a.clientHeight < 8;
        G.zeichnen(a, s.antwort);
        // While it writes, the newest line stays in sight, unless she scrolled up
        if (s.laeuft && unten) a.scrollTop = a.scrollHeight;
      }
      const feld = s.zustand === 'tippt' || (s.zustand === 'antwortet' && !s.laeuft);
      teilZeigen(s.zustand === 'fragt' ? 'fragt' : s.zustand === 'antwortet' ? (feld ? 'antwort-feld' : 'antwort') : hinweis && s.zustand === 'zeigt' ? 'hinweis' : hinweis && feld ? 'hinweis-feld' : feld ? 'feld' : '');
      bereitZeigen();
      $('z-eingabe').placeholder = s.zustand === 'tippt' ? 'Schreib oder sprich' : 'Nachfragen';
      if (s.zustand !== vorher.zustand) {
        if (!feld) { $('z-eingabe').value = ''; $('z-senden').disabled = true; fokus(null); }
        // She asked for the field herself; under an answer it waits for her click
        if (s.zustand === 'tippt') fokus($('z-eingabe'));
      }
      messen();
    }

    /** What she points at never takes a file along: at that field none is shown */
    function bereitZeigen() { $('z-bereit').hidden = !bereit || s.zustand === 'zeigt' || s.zustand === 'tippt'; }

    /** The row (a long sentence makes it higher) plus whatever is below it */
    function messen() {
      const a = $('z-antwort');
      const mitDateien = document.documentElement.hasAttribute('data-dateien'); // then the turn is a card with an edge of 6 px
      const brauch = () => $('z-zeile').offsetHeight + (teil || !$('z-bereit').hidden ? $('z-koerper').offsetHeight : 0) + (mitDateien ? 12 : 0);
      if (!mitDateien) { hoehe(brauch()); return; }
      const oben = a.scrollTop;
      const unten = a.scrollHeight - oben - a.clientHeight < 8;
      a.style.maxHeight = '';
      // Files for the next question below a long answer: the answer gives way and rolls, the field stays in the window
      const zuviel = brauch() - FENSTER_H;
      if (zuviel > 0 && a.offsetHeight) {
        a.style.maxHeight = `${Math.max(44, a.offsetHeight - zuviel)}px`;
        a.scrollTop = s.laeuft && unten ? a.scrollHeight : oben;
      }
      hoehe(brauch());
    }

    $('z-stopp').addEventListener('click', () => taste(s.liest ? 'still' : 'stopp'));
    $('z-lesen').addEventListener('click', () => taste('lesen'));
    $('z-zu').addEventListener('click', () => taste('zu'));
    $('z-ki').addEventListener('click', () => taste('ki'));
    $('z-chat').addEventListener('click', () => taste('chat'));
    $('z-weiter').addEventListener('click', () => taste('weiter'));
    for (const was of ['ja', 'nein']) $(`z-${was}`).addEventListener('click', () => { if (s.frage) taste(was, { id: s.frage.id }); });
    $('z-eingabe').addEventListener('mousedown', () => fokus($('z-eingabe')));
    $('z-eingabe').addEventListener('input', () => { $('z-senden').disabled = !$('z-eingabe').value.trim(); });
    $('z-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('z-eingabe').value.trim();
      if (!text) return;
      if (s.zustand === 'tippt') taste('eingabe', { text });
      else mitDateien((dateien) => taste('eingabe', { text: $('z-eingabe').value.trim() || text, dateien }));
    });
    // A button never takes the keyboard from the window the bot works in
    $('zug').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });

    return { zeichnen, set bereit(an) { bereit = an; bereitZeigen(); messen(); }, set hinweis(an) { hinweis = an; }, set cloud(an) { $('z-cloud').hidden = !an; } };
  }

  window.SpaceZug = { erstellen };
})();
