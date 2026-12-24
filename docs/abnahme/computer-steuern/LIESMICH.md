# Computer steuern: Bilder und Film (24.12.2026)

- `leiste-alle-zustaende.png`: Leiste und Rückfrage, dunkel und hell, offscreen gezeichnet (`steuern/probe/bilder.cjs`).
- `film.mp4`, `lauf-am-testfenster.png`: ein Lauf der echten Teile (Host, Leiste, Marken, Hook, Windows-Helfer) in Electron
  am eigenen Testfenster, mit einem festen Ablauf statt Modell (`steuern/probe/host-lauf.cjs`). Zusammengesetzt aus Bildern
  nur der eigenen Fenster (`steuern/probe/film.cjs`), der Bildschirm selbst wurde nie aufgenommen.
- Vorher gab es diese Oberfläche nicht, darum kein Vorher-Bild.

Nicht gezeigt, weil nie gelaufen: Maus und getippte Tasten in fremden Programmen, ein Lauf mit Modell, der Mac.
Der gefilmte Lauf nahm beim Drücken der Knöpfe sehr wahrscheinlich den Fokus: Windows holt dafür das Fenster nach vorne.
Seither gilt Drücken als echte Eingabe und läuft nur noch mit `--echte-eingabe`.
