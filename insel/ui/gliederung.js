// The simple structure of an answer for the island: paragraphs, headings, lists, bold, code, rows of a table. Everything
// else of Markdown becomes plain words. The text comes from the bot: it is only ever set as text, never as HTML.
// Classic script for the island (window.SpaceGliederung) and a module for the tests.
(function () {
  /** «**fett**» → [{ t, fett? }]; other marks go, links keep their words. A mark that is still open (the answer grows) goes too. */
  function teile(zeile) {
    const aus = [];
    const rein = zeile
      .replace(/!?\[([^\]\n]*)\]\([^)\s]+\)/g, '$1')
      .replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, '$1**$2**')
      .replace(/(^|[^\w*])\*(?![\s*])([^*\n]*[^\s*])\*(?![\w*])/g, '$1$2')
      .replace(/`([^`\n]+)`/g, '$1');
    rein.split('**').forEach((t, i, alle) => { if (t) aus.push(i % 2 && i < alle.length - 1 ? { t, fett: true } : { t }); });
    return aus;
  }

  /** → [{ art: 'absatz'|'titel'|'punkt'|'zahl'|'code', teile, tiefe?, nr? }] */
  function lesen(md) {
    const aus = [];
    let code = null;
    let offen = false; // the next plain line goes on with the paragraph before
    for (const roh of String(md || '').replace(/\r/g, '').split('\n')) {
      if (/^\s*(```|~~~)/.test(roh)) { code = code ? null : { art: 'code', teile: [{ t: '' }] }; if (code) aus.push(code); offen = false; continue; }
      if (code) { code.teile[0].t += `${code.teile[0].t ? '\n' : ''}${roh}`; continue; }
      const zeile = roh.replace(/^\s{0,3}(>\s?)+/, '');
      if (!zeile.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(zeile)) { offen = false; continue; }
      const titel = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(zeile);
      const punkt = /^(\s*)[-*+•]\s+(.*)$/.exec(zeile);
      const zahl = /^(\s*)(\d{1,3})[.)]\s+(.*)$/.exec(zeile);
      const tiefe = (vor) => Math.min(2, Math.floor(vor.replace(/\t/g, '  ').length / 2));
      if (titel) { aus.push({ art: 'titel', teile: teile(titel[1].replace(/\*\*/g, '')) }); offen = false; }
      else if (punkt) { aus.push({ art: 'punkt', tiefe: tiefe(punkt[1]), teile: teile(punkt[2].replace(/^\[([ xX])\]\s+/, (_g, x) => (x === ' ' ? '☐ ' : '☑ '))) }); offen = false; }
      else if (zahl) { aus.push({ art: 'zahl', tiefe: tiefe(zahl[1]), nr: Number(zahl[2]), teile: teile(zahl[3]) }); offen = false; }
      else if (/^\s*\|.*\|\s*$/.test(zeile)) {
        offen = false;
        if (!/^[\s|:-]+$/.test(zeile)) aus.push({ art: 'absatz', teile: teile(zeile.trim().slice(1, -1).split('|').map((z) => z.trim()).filter(Boolean).join(' · ')) });
      } else if (offen) aus[aus.length - 1].teile.push({ t: '\n' }, ...teile(zeile.trimEnd()));
      else { aus.push({ art: 'absatz', teile: teile(zeile.trim()) }); offen = true; }
    }
    return aus.filter((b) => b.teile.length > 0);
  }

  /** The words alone, for one line of the overview and for the screen reader */
  const blank = (md) => lesen(md).map((b) => `${b.art === 'zahl' ? `${b.nr}. ` : ''}${b.teile.map((t) => t.t).join('')}`).join('\n');

  /** Draws `md` into `el`; what stands there already stays as it is, so a selection survives while the answer grows */
  function zeichnen(el, md) {
    const bloecke = lesen(md);
    bloecke.forEach((b, i) => {
      const neu = JSON.stringify(b);
      const da = el.children[i];
      if (da && da.dataset.stand === neu) return;
      const z = document.createElement(b.art === 'code' ? 'pre' : 'p');
      z.className = `g-${b.art}`;
      z.dataset.stand = neu;
      if (b.tiefe) z.dataset.tiefe = b.tiefe;
      if (b.nr !== undefined) z.dataset.nr = `${b.nr}.`;
      for (const t of b.teile) {
        const s = document.createElement(t.fett ? 'strong' : 'span');
        s.textContent = t.t;
        z.append(s);
      }
      if (da) da.replaceWith(z); else el.append(z);
    });
    while (el.children.length > bloecke.length) el.lastElementChild.remove();
  }

  const api = { blank, lesen, zeichnen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.SpaceGliederung = api;
})();
