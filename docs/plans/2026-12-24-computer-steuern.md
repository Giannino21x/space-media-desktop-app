# Plan: Computer steuern (Vorbild Opensky, MIT, Stand cd7a42f) — S1 bis S5 gebaut, Web-Teil frei für dev, Release offen (Liste am Schluss)

PLAN (Entwurf 24.12.2026)
1. Grundlage: Hülle auf `origin/insel` (v1.0.22). `main` enthält keine Hülle, nur Store-Dateien. Web auf `dev`.
2. Andocken: der Zug läuft schon in Claude Code am Computer. Das Relais des Connectors (`warm.ts` McpRelais) führt heute
   ein lokales Werkzeug selbst aus (Arbeitsordner). Daneben kommt `SPACE_PC_STEUERN`. Weg: Zug → Relais → Hülle → Helfer.
   Kein eigener Schlüssel, kein Login. Der Weg über `pc_anfragen` scheidet aus: er schriebe den Bildschirm in die Datenbank.
3. FUND: Werkzeug-Ergebnisse gehen heute roh in `connector_events`. Der Connector ersetzt Ergebnis und getippten Text von
   `SPACE_PC_STEUERN` durch «Schritt ausgeführt», bevor etwas an den Server geht. Test: nichts davon im Ereignis und im Log.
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
S5 Stimme. S6 Mac nur beschrieben (unten). S7 nur beschrieben (unten).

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

NACHTRAG ZU S4 (Chief 24.12.2026, drei Punkte vor dem Merge)
- Einschalten: das erste Mal je Computer bestätigt die Person in einem Fenster der Hülle (`main.js`, `steuernBestaetigt`).
  Die Seite kann nur darum bitten. Danach schaltet sie frei, aus geht immer sofort.
- Rückfrage: die Hülle entscheidet aus Name und Rolle des Elements und dem Programm (`steuern/regeln.js`). Die Angabe des
  Modells kann eine Frage auslösen, nie eine wegnehmen.
- Neutrales Ja («OK», «Weiter», «Continue», «Next», «Fortfahren», «Übernehmen», «Apply», auch mit Enter oder Leertaste):
  die Hülle liest zuerst Titel und Beschriftungen des Fensters darum herum, das Nächste zuerst, höchstens 600 Zeichen, nie
  den Inhalt von Feldern (`umgebung` im Helfer). Darauf gilt dieselbe Wortliste, dazu Sätze wie «… wird gelöscht». Trifft
  sie, wird gefragt. Ein Dialog, der nicht zu lesen ist, fragt als «unbekannt». Der Text bleibt in der Hülle. Grenze:
  steht die Wirkung nur in einem Bild oder in anderen Worten, erkennt sie niemand.
- Enter in einem Textfeld eines Dialogs zählt wie dessen Standardknopf: gleiche Wortliste, nicht lesbar heisst «unbekannt».
  In gewöhnlichen Fenstern (Suchfeld, Adresszeile, Formular einer Seite) liest die Hülle nichts und es bleibt wie bisher.
  Als Dialog gilt ein Fenster, das zu einem anderen gehört, eines der Klasse `#32770` oder ein modales. Grenze: ein Dialog,
  den eine Webseite selbst zeichnet, gilt als gewöhnliches Fenster, wenn der Browser ihn nicht als eigenes Fenster meldet.
- `umgebung` ist am echten Helfer geprüft, nur mit eigenen Testfenstern (`steuern/probe/umgebung-lauf.cjs`, 24.12.2026):
  Dialog mit Satz, Dialog ohne lesbaren Text, gewöhnliches Fenster, dazu zwei Fenster im Fenster: was sich vergrössern lässt,
  ist ein Dokument, das andere ein Dialog. Nicht geprüft: Dialoge fremder Programme.
- Platte: alle Züge starten Claude Code mit `--no-session-persistence`. Gemessen mit Claude Code 2.1.358 und Attrappen für
  Modell und Werkzeug: ohne den Schalter bleiben Bild und Texte im Sitzungsordner, mit ihm bleibt nichts, auch nicht
  mitten im Zug und nach hartem Abbruch. Ein Test hält den Schalter fest.

S5 STIMME
Strg rechts mit Umschalt halten und sprechen, oder «Auftrag sprechen» im Menü des Pets. Beides nur, wenn «Computer steuern»
an ist. Aufnahme, Pille, Modell auf dem Gerät und Füllwörter sind dieselben wie beim Diktat. Der Satz geht als Nachricht an
den Bot des offenen Chats, das App-Fenster bleibt hinten. Er wird nie eingefügt und nicht als letztes Diktat gemerkt.

S6 MAC (beschrieben, nichts gebaut oder geprüft)
- Gleich bleiben: `ablauf.js`, `regeln.js`, `eingabe.js`, Leiste und Marken, der Kanal zum Connector.
- Neu: ein Helfer in Swift mit demselben Vertrag, eine JSON-Zeile je Frage und Antwort: start, begrenzen, fenster, vorne,
  holen, baum, fokus, umgebung, bild, druecken, setzen, klicken, scrollen, tippen, taste, dazu dieselben Absagen (`HelferFehler`).
  Baum und Drücken über AXUIElement, Eingaben über CGEvent, Bild eines Fensters über ScreenCaptureKit.
- Rechte: Bedienungshilfen und Bildschirmaufnahme. Beide gibt die Person selbst in den Systemeinstellungen, der Helfer muss
  mit unserem Zertifikat signiert sein, sonst fragt macOS nach jedem Update neu.
- Anzupassen: Tastennummern (heute die von Windows), Programmnamen in `regeln.js` (Bundle-ID statt Prozessname), App-Liste,
  Ort des Helfers (`helferPfad`), `computerErlaubt` im Web (heute nur `win32`). Die Insel läuft heute nur unter Windows;
  Leiste, Schalter und Tastenhaken brauchen auf dem Mac ihren eigenen Start.

S7 JEDER BOT, JEDES MODELL (beschrieben, nicht gebaut)
Ziel: ein Zug in der Cloud (Welt, Europa, «Nur Schweiz») steuert denselben Computer, solange die Desktop-App offen ist.
1. Weg: das Werkzeug läuft im Server als App-Werkzeug. Es stellt eine Anfrage an den Connector dieses Computers. Der Connector
   fragt heute schon dauernd nach Arbeit (`jobs/claim`); er bekommt dort zusätzlich «Steuer-Anfrage» und gibt sie über
   denselben Kanal an die Hülle. Helfer, Leiste, Rückfrage, Stopp und Schalter bleiben, wie sie sind.
2. Datenbank: nur Kennung, Zug, Computer, Zustand und Zeit. Nie Schritte, Text oder Bild.
3. Inhalt: Schritte und Ergebnis gehen verschlüsselt durch einen Speicher mit Ablauf (Redis, höchstens 60 Sekunden, nach dem
   Lesen gelöscht). Den Schlüssel gibt es je Zug: der Connector erzeugt ein Paar und schickt den öffentlichen Teil, der
   Server ebenso; der geheime Teil bleibt je im Arbeitsspeicher. Im Speicher liegt so nur Unlesbares.
   Folge: ein Zug, der den Server-Prozess wechselt, verliert den Schlüssel und muss neu schauen. Das ist gewollt.
4. Modell: das Bild geht nur an das Modell, das die Person gewählt hat. Es wird vor dem Speichern des Zugs entfernt und durch
   «Schritt ausgeführt» ersetzt, auch in Sitzungen der Cloud-Maschine und im Verlauf eines wiederaufgenommenen Zugs. Genau
   das ist der schwierige Teil: die Maschine behält heute ihre Sitzung, und Läufe in Workflows speichern ihre Schritte.
   Vorschlag: zuerst nur Chat-Züge ohne Maschine und ohne Workflow, Maschine erst mit einem Test wie dem zur Platte oben.
5. Grösse: Vercel nimmt höchstens 4,5 MB je Anfrage. Das Bild muss klein genug bleiben, und nur das letzte bleibt im Zug.
6. Rechte: wie heute nur der Computer, an dem die Person sitzt (`hier`), nie Hintergrund, nie Kollegen-Bots, nie vom Handy.
7. Offen für den Entscheid: Redis steht geteilt zwischen Live und Staging, und «Nur Schweiz» braucht einen Speicher in der
   Schweiz oder den Verzicht auf diesen Weg.

WAS FÜR DAS DESKTOP-RELEASE NOCH FEHLT (Stand 24.12.2026)
ZUERST, Betrieb: ein `v*`-Tag startet `build.yml`. Dessen Release-Job ersetzt den Installer am Release durch einen anderen. Dann
passt die Prüfsumme in `latest.yml` nicht mehr, und das Update schlägt bei allen fehl. Vor dem nächsten Tag klären: den
Release-Job entfernen oder den Lauf sofort abbrechen (so war es bei 1.0.15 bis 1.0.18 und 1.0.21). Betrieb entscheidet.

Vorher, in dieser Reihenfolge:
1. Lauf mit echter Eingabe (`ein-lauf.cjs --echte-eingabe`), wenn Giannino das Fenster freigibt. Danach Bilder und Film in `docs/abnahme/computer-steuern/` ersetzen.
2. Web-Teil mit Connector 0.33.0 auf dev. Dann ein erster Zug mit echtem Modell auf Staging, mit einer unverpackten Hülle.
   Dabei prüfen: Frage der Hülle beim ersten Einschalten, Zeile in den Einstellungen, Auftrag mit echter Stimme.
3. Web-Teil auf Produktion, bevor die neue Hülle verteilt wird. Ohne ihn hat der Schalter keine Seite.
Betrieb:
4. Helfer im Paket: erledigt. electron-builder baut `space-computer.exe` vor jedem Windows-Paket und bricht ab, wenn es im Paket
   fehlt (`beforePack`, `afterPack`, `steuern/helfer/paket.cjs`). Das gilt für jeden Weg, auch `windows-release.yml`. Am
   24.12.2026 auf dem Laptop gebaut: mit Helfer im Installer, ohne Helfer Abbruch. Auf GitHub lief es noch nicht.
5. Signieren: 1.0.22 ist unsigniert (App, Deinstallierer, `elevate.exe`), der Helfer auch. `windows-release.yml` signiert mit
   Azure, sobald die sieben Werte gesetzt sind; beim Bau von 1.0.22 fehlten sie. Der Helfer liegt jetzt so im Bau, dass
   electron-builder ihn mitsigniert (vorher hätte es ihn still ausgelassen). Der Schritt «Signatur
   pruefen» lässt einen signierten Bau scheitern, wenn der Helfer nicht gültig signiert ist. Defender hat den Helfer am
   24.12.2026 auf dem Laptop nie gemeldet (Ereignisprotokoll und Fundliste). Ob Ausschlüsse gesetzt sind, sieht nur ein
   Administrator. Nicht geprüft: SmartScreen und andere Virenschutz-Programme.
6. Version in `package.json` von 1.0.22 auf 1.0.23, vor dem Tag. Den Hüllen-Zweig vorher in `insel` bringen.
7. `npm test`, dann `dist\win-unpacked` einmal starten: der Schalter ist aus, und nach dem Einschalten startet der Helfer.
8. Ausliefern wie 1.0.22: `windows-release.yml` von Hand auf dem Zweig starten, Installer, `.blockmap` und `latest.yml` aus
   demselben Lauf von Hand ans Release hängen. `latest.yml` trägt die Prüfsumme genau dieses Installers. Der Mac kommt aus
   `release-kandidat.yml`.
9. Mac: nicht Teil dieses Release. Dort gibt es weder Helfer noch Schalter.
