# Computer steuern: Bilder und Film (24.12.2026)

Stand vor der Insel (Zweig `insel-zeigen`): die Leiste gibt es nicht mehr, der Zug zeigt sich an der Insel, und die Skripte
`bilder.cjs`, `host-lauf.cjs` und `ein-zug.cjs` sind weg, an ihrer Stelle steht `steuern/probe/ein-lauf.cjs`. Neue Bilder und der Lauf mit echter Eingabe folgen dort.

- `leiste-alle-zustaende.png`: Leiste und Rückfrage, dunkel und hell, offscreen gezeichnet (`steuern/probe/bilder.cjs`).
- `film.mp4`, `lauf-am-testfenster.png`: ein Lauf der echten Teile (Host, Leiste, Marken, Hook, Windows-Helfer) in Electron
  am eigenen Testfenster, mit einem festen Ablauf statt Modell (`steuern/probe/host-lauf.cjs`, Stand vom ersten Bau). Zusammengesetzt aus Bildern
  nur der eigenen Fenster (`steuern/probe/film.cjs`), der Bildschirm selbst wurde nie aufgenommen.
- Vorher gab es diese Oberfläche nicht, darum kein Vorher-Bild.

Nicht gezeigt, weil nie gelaufen: Maus und getippte Tasten in fremden Programmen, ein Lauf mit Modell, der Mac.
Der gefilmte Lauf nahm beim Drücken der Knöpfe sehr wahrscheinlich den Fokus: Windows holt dafür das Fenster nach vorne.
Seither gilt Drücken als echte Eingabe und läuft nur noch mit `--echte-eingabe`.

Bereit, noch nie echt gelaufen: `steuern/probe/ein-lauf.cjs` belegt am Windows-Rechner in einem Zug Angebot, Marke, 2+2,
Rückfrage und Stopp mit Esc (höchstens 55 Sekunden). Mit `--trocken` fährt er dieselben Schritte ohne Fenster an einer Attrappe.
