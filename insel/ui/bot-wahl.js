/* «Fragen»: whom a question from the island goes to, and how the view names that bot. Pure, for insel-ui.js and for
   bot-wahl.test.js. One answer for what the person reads and for what is sent: up to 1.0.24 the island showed the bot open
   in the app but sent none, and the question went to the leading bot (30.12.2026). */
(() => {
  /** The bot the question goes to: the one tapped here, else the one open in the app, else the default bot, else the first. */
  function gefragt(lage, wahl) {
    const team = (lage && lage.team) || [];
    const mit = (id) => (id && team.find((b) => b.id === id)) || null;
    return mit(wahl) || mit(lage && lage.aktiverBot && lage.aktiverBot.id) || team.find((b) => b.standard) || team[0] || null;
  }

  /** Title, placeholder and name of the field: all three of the same bot. */
  function worte(bot) {
    const name = bot ? bot.name : 'SPACE Bot';
    return { titel: `${name} fragen`, platzhalter: `Frag ${name} …`, feld: `Frage an ${name}` };
  }

  /** The big figure wears the SPACE helm: with the default bot open in the app it is him, his small face would stand there twice. */
  function stehtGross(bot, aktiv) {
    return !!bot && !!bot.standard && (!aktiv || !!aktiv.standard);
  }

  /** The light of the big helm for the bot this view is about; null: the helm's own (default bot, nobody). */
  function helmLicht(bot, farben) {
    return (bot && !bot.standard && farben[bot.farbe]) || null;
  }

  /** The faces in the compact strip, beside the big helm: at most three, first who waits for her, then who works, then the
   *  order of the team. `standVon(bot)` → 'wartet' | 'arbeitet' | 'bereit' */
  function nebenan(team, standVon) {
    const rang = (b) => { const i = ['wartet', 'arbeitet'].indexOf(standVon(b)); return i < 0 ? 2 : i; };
    return (team || []).filter((b) => !b.standard).sort((a, b) => rang(a) - rang(b)).slice(0, 3);
  }

  const api = { gefragt, worte, stehtGross, helmLicht, nebenan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SpaceBotWahl = api;
})();
