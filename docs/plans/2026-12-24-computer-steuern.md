# Plan: Computer steuern (Vorbild Opensky, MIT, Stand cd7a42f) — S1 bis S3 frei (Chief 24.12.2026), S4 erst nach Diff

PLAN (Entwurf 24.12.2026)
1. Grundlage: Hülle auf `origin/insel` (v1.0.22). `main` enthält keine Hülle, nur Store-Dateien. Web auf `dev`.
2. Andocken: der Zug läuft schon in Claude Code am Computer. Das Relais des Connectors (`warm.ts` McpRelais) führt heute
   ein lokales Werkzeug selbst aus (Arbeitsordner). Daneben kommt `SPACE_COMPUTER`. Weg: Zug → Relais → Hülle → Helfer.
   Kein eigener Schlüssel, kein Login. Der Weg über `pc_anfragen` scheidet aus: er schriebe den Bildschirm in die Datenbank.
3. FUND: Werkzeug-Ergebnisse gehen heute roh in `connector_events`. Der Connector ersetzt Ergebnis und getippten Text von
   `SPACE_COMPUTER` durch «Schritt ausgeführt», bevor etwas an den Server geht. Test: nichts davon im Ereignis und im Log.
   Das Bild geht nur im Modell-Aufruf des Zugs mit.
4. Übernommen (MIT, `LIZENZEN-DRITTE.md`): `windows-helper.cs` (Bedienhilfen-Baum, gleiche Taste nochmals prüfen), Regeln
   aus `cost.js` (senden, zahlen, löschen, Befehl), `map.js`/`numbers.js` (Nummer zu Element), Tastennamen, App-Liste.
5. Neu geschrieben: Ablauf und Schutzstufen (Opensky `guard.js` hat 1644 Zeilen, wir nehmen die Regeln, nicht die Datei),
   Leiste, Rückfrage, Anbindung. Nicht übernommen: Modell-Anbindung, Whisper, Einrichtung, Browser-Erweiterung, Name, Bilder.
6. Eingaben: der C#-Helfer bekommt auch Klick, Tippen, Scrollen und Bildschirmfoto. Kein neues npm-Paket (Opensky braucht
   koffi). Gebaut mit dem csc von Windows; er muss beim Release mitsigniert werden (Betrieb).
7. Werkzeug, ein Aufruf: `sehen` (Bild und nummerierte Elemente) oder bis 8 Schritte: öffnen, klicken (Nummer oder Punkt),
   tippen, Taste, scrollen, zeigen (Beschriftung, Rahmen). Nach jeder Änderung wird neu geschaut, bevor wieder geklickt wird.
8. Schutz: Rückfrage vor senden, zahlen, löschen, verschieben, installieren, Befehl im Terminal und bei unbekanntem Ziel (unten).
   «Unbekannt» heisst eng: ein Element ohne Namen und Rolle an einer Stelle, die senden, zahlen oder löschen
   kann. Ein Klick auf ein benanntes gewöhnliches Element fragt nie. Ohne Antwort in 24 s heisst es Nein. Ja geht nur per Klick, erst nach 400 ms. Passwort- und Zahlungsfelder: nie, auch
   nicht mit Ja. Unsere eigenen Fenster sind gesperrt, sonst könnte der Bot seine eigene Freigabe drücken.
9. Stopp: Esc (Tastenhaken der Insel) und Knopf an der Pille. Er beendet den Helfer und verwirft offene Schritte. Klickt oder
   tippt die Person selbst, pausiert der Bot. Gesperrter Bildschirm oder versteckte Pille: kein Schritt.
10. Oberfläche: Pille und Insel statt einer neuen Leiste, neuer Zustand «arbeitet» mit Satz und Stopp. Rückfrage an der Pille,
    Marken in einem durchklickbaren Fenster. Schalter «Computer steuern» in Einstellungen → Bot → Insel, aus als Standard. Er
    gilt je Person an diesem Computer und liegt in der Hülle.
11. Stimme: die Diktat-Aufnahme der Pille mit neuem Zweck `steuern` (wie heute `notiz`). Der Text geht an den aktiven Bot,
    ohne dass sich das App-Fenster davorschiebt.
12. Mac: gleiche Schnittstelle des Helfers, Rechte Bedienhilfen und Bildschirmaufnahme beschrieben. Am Mac nichts geprüft.

SCHEIBEN
S0 Helfer: Diff an Chief vor dem ersten Lauf.
S1 Durchstich: Helfer, Ablauf, Stopp, fester Ablauf «öffne den Rechner und tippe 2+2» auf Windows, ohne Modell und Oberfläche.
S2 Schutzstufen, Nummern, Rückfrage, Pausieren, mit Tests.
S3 Pille, Marken, Schalter (Design zuerst), Vorher/Nachher und Film.
S4 Connector und Web: Werkzeug, Filter aus Punkt 3, Version = nächste freie auf dev (0.32.0 ist vergeben), Brücke. Diff vorher an Chief.
S5 Stimme. S6 Mac vorbereiten, Bericht.
S7 nur beschreiben: ein Zug aus der Cloud (Welt, Europa, «Nur Schweiz») erreicht denselben Helfer über den Connector, ohne
   dass ein Bild in der Datenbank landet. Ziel: jeder Bot, jedes Modell, solange die Desktop-App offen ist.

GRENZEN
- Läuft nur, wenn der Zug am gekoppelten Computer mit Claude Code läuft. In der Cloud, auf dem Handy oder mit einem anderen
  Modell sagt der Bot in einem Satz, was fehlt.
- Vom Laptop aus gibt es keinen Lauf mit echtem Modell. Den ersten macht jemand mit Staging.

BEDINGUNGEN (Chief 24.12.2026)
- Bild, Bildschirmtext und getippter Text: nie in `connector_events`, nie im Log, nie auf Platte, nie in Sentry, nie in einer
  Fehlermeldung. Je mit Test.
- Schalter aus als Standard. Beim ersten Wunsch («öffne …») bietet der Bot das Einschalten mit einem Klick an.
- Läufe ohne Maus und Tastatur (Invoke, Value, Baum, Bild nur vom eigenen Testfenster) und Tests: jederzeit. Läufe mit echter
  Eingabe oder Fokus: erst nach Ja von Chief, und nur, wenn das Testfenster vorne ist, sonst Abbruch.
