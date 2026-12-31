# Eine Datei an der Insel gehört zu einer Frage (1.0.27)

Auftrag Giannino: «muss einfach besser verknüpft sein mit dem Kontext», «Die Insel hinten die frisst».
Heute sagt die Insel vor dem Loslassen nicht, für wen die Datei ist, und «Im Chat fragen» legt sie in das Feld des gerade offenen Chats.

## Was die Person sieht
1. **Ziehen:** Gesicht und Licht des Bots, «Für Ada», darunter «Loslassen, dann fragst du dazu.», bei mehreren «3 Dateien für Ada». Wegziehen schliesst, nichts ist geschehen.
2. **Liegt bereit:** sofort die Ansicht «Fragen», die Dateien als Zeilen mit × über dem Feld, der Bot-Wähler wie bei jeder Frage, Schreibmarke im Feld. Gesendet ist nichts. «Per Mail senden» als leiser zweiter Knopf. Esc nimmt die Dateien weg.
3. **Gesendet:** der Zug wie heute, ihr Satz oben, darunter die Namen der Dateien. Die Antwort kommt an der Insel.

## Regeln
- Fortsetzen oder neuer Chat: genau wie bei einer Frage ohne Datei (`botFadenOeffnen`, keine zweite Regel).
- Grenzen des Chats: 20 Dateien pro Nachricht, 10 MB pro Datei. Darüber «20 von 23 liegen bereit. Mehr gehen nicht pro Frage.» Zu gross, leer oder ein Ordner: ein Satz mit dem Namen, die übrigen bleiben.
- Läuft ein Zug: die Dateien warten auf die nächste Frage, die Insel sagt es im Zug. Der laufende Zug bekommt sie nicht.
- Eine Datei geht nur mit, wenn sie beim Absenden am Feld zu sehen ist. Ein Satz per Diktat-Taste oder «Zeigen» nimmt sie nur mit, wenn sie dort steht.
- Nur im Speicher. Weg bei: gesendet, ×, Esc, Sperren, Abmelden, anderes Konto, 10 Minuten ohne Frage. Nie Name oder Inhalt in Log, Platte oder Fehler.
- Scheitert der Zug, bevor der Satz im Chat steht, liegen Satz und Dateien wieder am Feld.

## Brücke (v13, rückwärts verträglich)
- Die Seite meldet beim Anmelden der Züge, dass sie Dateien kann (`zuege({ zug, stopp, dateien: true })`). Ohne die Meldung gilt der heutige Weg über das Feld des Chats, neu mit dem Namen des Bots.
- Der Auftrag eines Zugs trägt nur Name, Art und Grösse. Den Inhalt holt die Seite einmal mit der Nummer des Zugs (`zugDateien(zug)`), nur die App-Seite, nur für diesen Zug.
- Ältere Hülle, neue Seite: `zugDateien` fehlt, der Auftrag hat keine Dateien, nichts ändert sich.

## Web
`lib/insel/zug.ts` nimmt die Dateien mit und benutzt den Weg des Chats: `chatAnhangLesen`, dieselbe Ablage, dieselben Grenzen und Sätze. Keine neue Route, keine Migration, kein neuer Dienst.

## Scheiben
1. Hülle: die drei Zustände, Bilder daraus an Chief und Giannino. 2. Hülle: Halten, Ablauf, Brücke v13, Tests und Probe. 3. Web: Zug mit Dateien, Diff an Chief. 4. Beides zusammen, von Betrieb auf Staging.
