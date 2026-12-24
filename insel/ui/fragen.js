// The words of the question. Classic script for the island (window.SpaceSteuernFragen) and a module for the tests.
(function () {
  const PROGRAMM = {
    explorer: 'Explorer', chrome: 'Chrome', msedge: 'Edge', firefox: 'Firefox', outlook: 'Outlook', olk: 'Outlook', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint',
    'ms-teams': 'Teams', teams: 'Teams', 'whatsapp.root': 'WhatsApp', whatsapp: 'WhatsApp', windowsterminal: 'Terminal', cmd: 'Eingabeaufforderung', powershell: 'PowerShell', pwsh: 'PowerShell',
    calculatorapp: 'Rechner', notepad: 'Editor', mspaint: 'Paint',
    applicationframehost: '', // the frame of Windows round an app of the Store: says nothing about the app
  };
  // [question, the word on the button]: the button says what happens
  const ART = {
    einschalten: ['Darf {bot} deinen Computer steuern?', 'Einschalten', 'Nicht jetzt'],
    zahlen: ['Soll ich hier bezahlen oder bestellen?', 'Bezahlen'],
    loeschen: ['Soll ich das löschen?', 'Löschen'],
    befehl: ['Soll ich diesen Befehl ausführen?', 'Ausführen'],
    senden: ['Soll ich das senden?', 'Senden'],
    verschieben: ['Soll ich das verschieben oder ersetzen?', 'Ja, machen'],
    zustimmen: ['Soll ich dem zustimmen?', 'Zustimmen'],
    unbekannt: ['Darf ich hier klicken?', 'Klicken'],
    fremd: ['Darf ich jetzt an deinem Computer arbeiten?', 'Ja, weiter'],
  };

  // The same words stand in the shell's own window (main.js)
  const WOLKE = 'Der Bot läuft in der Cloud: Was er im Fenster sieht, geht dafür jedes Mal an unseren Server und an das KI-Modell.';

  const FREMD = 'Für diese Antwort habe ich auch Fremdes gelesen, etwa eine Mail oder eine Webseite. Sag nur Ja, wenn der Auftrag von dir kommt.';

  function programmName(p) {
    const n = String(p || '');
    return PROGRAMM[n.toLowerCase()] ?? (n ? n[0].toUpperCase() + n.slice(1) : '');
  }

  /** → { frage, ort, text, ja, nein } */
  function worte({ art, ziel, programm, text, wolke }, bot) {
    const [frage, ja, nein = 'Nein'] = ART[art] || ART.unbekannt;
    const wo = programmName(programm);
    const ort = art === 'einschalten'
      ? `Du siehst jeden Schritt und kannst jederzeit stoppen. Passwörter und Zahlungsdaten füllst immer du aus.${wolke ? ` ${WOLKE}` : ''}`
      : art === 'fremd' ? `${ziel ? `Als Nächstes: «${String(ziel).slice(0, 60)}». ` : ''}${FREMD}`
      : art === 'unbekannt' ? `Der Knopf${wo ? ` in ${wo}` : ''} hat keinen Namen. Ich weiss nicht sicher, was er tut.`
        : ziel ? `«${ziel}»${wo ? ` in ${wo}` : ''}` : wo ? `In ${wo}` : '';
    return { frage: art === 'fremd' && wo ? `Darf ich jetzt in ${wo} arbeiten?` : frage.replace('{bot}', bot || 'SPACE Bot'), ort, text: text || '', ja, nein };
  }

  const api = { ART, WOLKE, programmName, worte };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.SpaceSteuernFragen = api;
})();
