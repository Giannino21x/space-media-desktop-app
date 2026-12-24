# Plan: Zeigen, Sprechen, Steuern als ein Ding an der Insel (Ja von Chief am 24.12.2026, im Bau)

ZIEL
Die Person hält eine Taste, zeigt auf etwas am Bildschirm und sagt oder tippt, was sie will. Der Bot weiss, was gemeint ist,
und antwortet in der Insel oder handelt. Das App-Fenster kommt nicht nach vorne.

WAS ANDERE MACHEN
- Grok Bot, «Point and Chat», ab Version 1.11.1 vom 11.12.2026. Belegt aus zweiter Hand: Kurzbefehl oder Menüleiste öffnet
  einen Zeiger-Modus, Vorgabe Option+Leertaste, dann klickt man auf etwas und tippt die Frage ([Knup][1]). Das Fenster kann
  oben bleiben, und es geht auch während eines Sprachanrufs ([Flavio Copes][2]). Offiziell nur macOS; Windows melden nur
  einzelne Personen ([Knup][1]). Ziehen über einen Bereich nennt nur ein Suchtreffer zu einem [Beitrag von Grok auf X][3].
  Den Beitrag und das [Änderungsprotokoll von xAI][4] konnte ich nicht öffnen. Nicht belegt: Markieren beim Darüberfahren,
  was genau ans Modell geht, wie man abbricht. Eine gehaltene Taste fand ich nirgends: das ist unsere eigene Geste.
- Offener Nachbau [rakazo, PR 61][5] (gelesen, nicht übernommen): Rahmen und Schild beim Darüberfahren, Klick oder Ziehen, mit
  Strg mehrere, Esc bricht ab. An den Bot gehen Text, Rolle, Programm und Fenstertitel, ein Bild nur bei einem Bereich.
  Passwortfelder werden abgelehnt. Ein Prüfer fand dort die Lücke, dass ein gezogener Bereich ein Passwortfeld treffen kann.
- Opensky (Stand cd7a42f): Zeigen geht nur in die andere Richtung, der Bot markiert für die Person. Eine Leiste oben (240 × 42)
  wächst nur, wenn sie etwas zu zeigen hat, und «Stopp» sitzt immer am selben Ort. Die Rückfrage hat dort ein eigenes Fenster.
  Wir übernehmen die Regeln «ein Ort», «Stopp fest» und «wächst nur bei Bedarf», keinen Code.

GESTE (alles in EINER Datei `insel/geste.js`, rein und getestet, damit sie sich leicht ändern lässt)
- Taste: Umschalt + Strg rechts halten, wie heute «zum Bot sprechen». Neu auch, wenn «Computer steuern» aus ist.
- Ab 0,28 s gehalten: Aufnahme läuft, das Element unter dem Zeiger bekommt den Rahmen. Vorher blitzt nichts auf.
- Ziehen mit der linken Maustaste (ab 8 px) markiert einen Bereich statt des Elements.
- Loslassen mit Satz: geht los. Loslassen ohne Satz: die Insel öffnet ihr Feld, das Gezeigte steht als Schild darüber, tippen.
- Zeigt der Zeiger auf nichts Erlaubtes: der Satz geht ohne Gezeigtes, die Insel sagt es.
- Esc: alles weg, nichts gesendet. Strg rechts allein bleibt das normale Diktat, unverändert.
- Es zählt, worauf der Zeiger beim Loslassen steht, oder der zuletzt gezogene Bereich.
- Zweite Geste, wie bei Grok Bot: Strg+Alt+Z (ein Wert in `geste.js`) oder «Zeigen» im Menü des Pets schaltet den Zeige-Modus
  ein, Klick oder Ziehen wählt, dann tippen oder mit der Taste sprechen. Esc, rechte Maustaste oder nochmals der Kurzbefehl
  bricht ab. Beide Gesten führen in dieselbe Zustandsmaschine. Alt+Leertaste ist unter Windows das Fenstermenü, Strg+Alt+Leertaste
  und Strg+Umschalt+Leertaste nehmen andere verbreitete Programme (nicht geprüft, aus meinem Wissen).
- Kurz getippt mit Umschalt tut nichts mehr. Freihändig zum Bot sprechen geht weiter über «Auftrag sprechen» im Menü des Pets.

Zwei Folgen für den Bau:
- Solange gezeigt wird, liegt ein Fenster über dem Bildschirm, das die Maus nimmt. Sonst würde Ziehen im Programm darunter
  Text markieren oder Fenster verschieben. Es nimmt nie den Fokus und geht beim Loslassen, bei Esc und nach höchstens 60 s weg.
- Ein Mausklick bricht heute die Aufnahme ab (`andere`). Im Zeige-Zustand darf er das nicht.

ZUSTÄNDE (eine reine Zustandsmaschine `insel/zustand.js` im Hauptprozess; Insel und Pet zeichnen nur, was sie meldet)

| Zustand | Insel | Pet | Weiter mit |
| --- | --- | --- | --- |
| Ruhe | versteckt oder kompakt wie heute | wie heute | Taste ≥ 0,28 s oder Kurzbefehl → Zeigen |
| Zeigen und Hören | kompakt, Gesicht hört, Schild «Knopf in Outlook» | hört | Loslassen → Denken oder Tippen, Esc → Ruhe |
| Tippen | offen, Schild und Feld | wartet | Enter → Denken, Esc → Ruhe |
| Denken | kompakt, «Überlegt», Stopp | arbeitet | erster Text → Antwort, erster Schritt → Handeln |
| Handeln | kompakt, Satz zum Schritt, Stopp | arbeitet | Rückfrage, Pause, Antwort, Fertig |
| Rückfrage | offen, Karte mit Ja, Nein, Stopp | wartet, bernstein | Ja oder Nein → Handeln, 24 s → Nein |
| Pause | kompakt, «Du bist dran», Weiter, Stopp | wartet | Weiter → Handeln |
| Antwort | offen, Text wächst mit, danach Feld für die nächste Frage, «Im Chat öffnen» | schreibt | Klick daneben oder Zeit → Ruhe |
| Fertig | kompakt, ✓ und ein Satz, 1,8 s | fröhlich | Ruhe |
| Gestoppt, Fehler | kompakt, ein Satz | genervt | Ruhe |

- Vorrang: Rückfrage vor Pause vor Handeln vor Antwort vor Denken. Freigaben, Termine und Dateien der Insel warten, solange
  ein Zug sichtbar ist, und kommen danach.
- Übergänge: immer dieselbe Fläche, die ihre Grösse ändert (heutige Kurve der Insel), der Inhalt blendet darin über. Jeder
  Zustand steht mindestens 400 ms, ausser Stopp und Rückfrage. «Stopp» steht immer rechts am selben Ort.
- Rahmen: gleitet in 120 ms zum nächsten Element und wechselt erst, wenn der Zeiger 60 ms darauf bleibt, sonst flackert er
  über Listen. «Bewegung reduzieren»: kein Gleiten.
- Die Steuer-Leiste unten fällt weg. Ihre Regeln ziehen mit um: Klicks zählen erst nach 400 ms, nur aus unserem Fenster, kein
  Schritt ohne sichtbare Anzeige, Absturz der Anzeige heisst Stopp. Die Marken bleiben am Element, im selben Fenster wie der
  Rahmen beim Zeigen.
- Ist die Insel ausgeschaltet, erscheint sie nur für die Dauer des Zugs. Sonst sähe niemand, was der Bot tut.
- Liegt die Insel über dem Ziel eines Klicks (Titelleisten, Browser-Reiter), rückt sie vor dem Schritt seitlich weg. Unsere
  Fenster sind für den Helfer gesperrt, der Klick scheiterte sonst.

WAS ERFASST WIRD
- Element: neuer Lesebefehl im Helfer, `unter` (Fenster, Punkt). Er steigt im Baum des Programms ab, nicht über das oberste Fenster am
  Punkt, denn dort liegt unser eigenes. Anders als `baum` kennt er auch Text, Bilder, Zeilen und Zellen. Höchstens eine
  Anfrage gleichzeitig. Unklar und zuerst zu messen: wie schnell und wie fein Chrome und Office antworten.
- Ans Modell: Programm, Rolle, Name, sichtbarer Text (höchstens 2000 Zeichen) und ein Bild des Ausschnitts (höchstens 1024 px
  an der langen Seite). Ohne Element: Ausschnitt 640 × 400 um den Zeiger. Kein Fenstertitel.
- Nie: Passwort- und Zahlungsfelder, Programme aus `GESPERRT`, eigene Fenster. Solche Felder werden auch im Ausschnitt
  geschwärzt, nicht nur als Ziel abgelehnt (die Lücke aus dem Nachbau). Der sichtbare Text geht durch dieselbe Schwärzung wie das Bild. Programme, die ihre Felder nicht melden, können wir
  nicht schützen: dort sieht das Modell, was die Person zeigt. Das steht einmal in der Insel beim ersten Zeigen.

WEG ZUM MODELL
Vorschlag A (zuerst): das Gezeigte verlässt den Computer nur im Aufruf ans Modell, wie der gesehene Bildschirm heute.
1. Die Hülle behält es im Arbeitsspeicher unter einer Zufallskennung, für einen Abruf und höchstens 2 Minuten.
2. Der Satz geht wie heute über die Chat-Seite, neu mit der Kennung (`gezeigt`). Im Verlauf steht «Auf etwas am Bildschirm gezeigt».
3. Der Auftrag trägt die Kennung zum Connector auf diesem Computer. Er meldet zuerst `sme_computer_gesehen`, holt dann Text und
   Bild über den bestehenden Kanal bei der Hülle und legt beides der Nachricht bei. Nichts davon in Datei, Ereignis oder Log.
Geht nur, wenn der Zug mit Claude Code auf diesem Computer läuft. In der Cloud schickt die Insel bis Z7 den Satz und sagt dazu, wie
es mit Gezeigtem geht (Bot auf diesem Computer).
Das Bild steht bei allen drei Startarten von Claude Code (dauernd, vorgewärmt, kalt) in der einen Nachricht. Geprüft mit
nachgestelltem Claude Code; mit dem echten Modell ungeprüft. Der dauernde Prozess eines Fadens endet nach so einem Zug, damit das
Gezeigte im nächsten nicht mehr da ist.

Weg B (Scheibe Z7, direkt nach Z6): Züge in der Cloud, dort haben die meisten Personen ihren Bot. Das Gezeigte geht durch
unseren Server und muss aus Nachricht, Cloud-Maschine und Workflow-Schritten wieder heraus. Der Plan dafür wird bis dahin hier
fertig geschrieben, zusammen mit S7 aus «Computer steuern»: was bleibt wo liegen, wie kommt es heraus, «Nur Schweiz».

FRAGE ODER AUFTRAG
Das entscheidet das Modell im selben Zug, nicht eine Wortliste. Schreibt es nur, ist es eine Antwort in der Insel. Ruft es
`SPACE_PC_STEUERN` auf, wird daraus Handeln, und das gezeigte Element ist die Nummer 1 der ersten Liste. Ist «Computer steuern»
aus, beantwortet der Bot, was ohne geht, und die Insel sagt in einem Satz, wo man es einschaltet.

WEB-TEIL (eigener Zweig)
1. `sagen` und die Chat-Anfrage nehmen `gezeigt` (nur eine Kennung), der Auftrag gibt sie weiter, nur an diesen Computer.
2. Connector: Abruf, Marke, Beilage. Neue Version, älterer Connector: Satz ohne Gezeigtes, mit Hinweis.
3. Brücke zur Insel v7: Text der laufenden Antwort und ihr Ende, nur für Züge, die an der Insel begannen. Dazu «weiter in diesem Chat» für die nächste Frage.
4. Brauchen die Knöpfe einer Antwort den Chat (Freigabe, Dokument), zeigt die Insel «Im Chat öffnen».
5. Heute beginnt ein Satz von der Insel einen neuen Chat und wechselt dafür die Seite im App-Fenster. Das fällt weg: der Zug läuft,
   ohne dass die offene Seite wechselt, der Chat entsteht im Hintergrund, «Im Chat öffnen» führt hin. Wird das gross, geht zuerst
   ein Befund an Chief.

SCHEIBEN (je Commit mit Test)
Z1 Geste und Zustandsmaschine, rein. Noch nichts sichtbar.
Z2 Helfer: `unter`, Ausschnitt mit Schwärzen. Diff an Chief vor dem ersten Lauf, dann nur lesend auf eigene Testfenster, mit Zeiten.
Z3 Insel: Handeln, Pause, Rückfrage, Antwort, Tippen. Die Steuer-Leiste fällt weg.
   Gebaut (24.12.2026): `insel/buehne.js`, `insel/zug.js`, `insel/ui/zug-ui.js`. Die Zeile mit Stopp steht in jedem Bild an
   derselben Stelle (gemessen: höchstens 0,2 px, `insel-bilder.cjs`), Insel und Steuer-Host laufen zusammen mit echten
   Fenstern auf dem unsichtbaren Desktop (`insel-lauf.cjs`, Insel an und aus). Ungeprüft bis zum Lauf nach Z6: das Ausweichen
   unter der echten Maus und Esc auf der echten Tastatur.
Z4 Rahmen, Ziehen und Schild, mit Z1 und Z2 verbunden. Bis hier geht der Satz noch ohne Gezeigtes.
   Gebaut (24.12.2026): `insel/zeigen.js`, `insel/ui/maske.*`. Von Anfang bis Ende gelaufen auf dem unsichtbaren Desktop mit echtem
   Helfer und eigenem Testfenster, Maus, Tasten und Stimme vorgetäuscht (`zeigen-insel-lauf.cjs`). Der erste Rahmen braucht rund
   0,8 s, weil der Helfer startet; danach bleibt er eine Minute bereit. Esc gehört beim Klick-Weg uns, beim Halten nicht:
   Umschalt+Strg+Esc ist der Task-Manager und lässt sich nicht belegen. Dort bricht der Rechtsklick ab, die Insel schreibt es an.
Z5 Web und Connector: Kennung, Abruf, Marke, Antwort in der Insel. Diff an Chief vor dem Push.
   Gebaut (24.12.2026): im Web-Repo `lib/insel/zug.ts` (der Zug läuft in der Seite des App-Fensters, ohne dass sie wechselt, im
   Faden des Bots) und Connector 0.34.0. Hier: Brücke v7, «Im Chat öffnen». Die Hülle gibt nur die Teile
   heraus (Programm, Rolle, Name, Text, Bild); die Sätze für das Modell und den Rahmen «Inhalt vom Bildschirm» setzt der
   Connector, denselben wie um eine fremde Seite. Auf der Platte bleibt nichts davon (gemessen: kalter, warmer und dauernder Start). Steuert der Bot im selben
   Zug, kommt ein Fenster im Hintergrund zuerst nach vorne (`holen`), und das Gezeigte ist im ersten Blick Nummer 1, ohne passendes
   Element die Stelle im Bild. Holt niemand das Gezeigte ab (Cloud, alter Connector), sagt es die Insel unter der Antwort.
   Nimmt die Seite keine Züge an (ältere Web-App, nicht geladen), geht der Satz wie bisher in den Chat, ohne Gezeigtes.
   Geprüft von Anfang bis Ende auf dem unsichtbaren Desktop, die Seite der App nachgestellt. Ungeprüft: die echte Seite in
   der echten Hülle, mit Server und Modell.
Z6 Ein Lauf-Skript für alles mit echter Maus und Taste, Bilder und Film. Läuft erst mit Chiefs Fenster.
   Gebaut (24.12.2026): `steuern/probe/ein-lauf.cjs` mit `Hand.cs` (die Hand der Person: sie fragt vor jedem Druck, welches
   Fenster ihn bekäme, und drückt nur in eigene; die erste echte Eingabe der Person beendet alles) und `film.cjs`. A misst
   Word, Excel, Chrome und Edge mit eigenen Testdateien, B zeigt, C geht vom Zeigen zum Steuern am Rechner. Trocken auf dem
   unsichtbaren Desktop in rund 35 s durchgelaufen, Chrome dort echt gelesen (Absatz, erstes `unter` 0,6 bis 0,8 s, danach rund
   0,1 s). Ungeprüft bis zum echten Lauf: alles mit echter Eingabe, Word, Excel. Edge ist auf diesem Rechner nicht installiert.
Z7 Weg B (Cloud). Zuerst der fertige Plan als Diff an Chief, dann der Bau.
Danach frei: mehrere Dinge zeigen, Mac.

PRÜFEN
- Rein: jede Zeile der Tabelle, Esc aus jedem Zustand, Vorrang, Mindestzeit.
- Dass Text, Bild und Name nie in Log, Fehler, Ereignis oder Datei stehen: je ein Test mit einem Kennwort im Testinhalt.
- Nahtlos: Film der Insel in Einzelbildern, kein leeres Bild und kein Sprung zwischen zwei Zuständen.
- Zielwerte, noch nicht gemessen: Rahmen höchstens 100 ms nach der Haltezeit, danach höchstens 50 ms je Wechsel.
- Vom Laptop aus nicht prüfbar: ein Zug mit echtem Modell, echte Stimme.

VORFALL FOKUS (24.12.2026) UND REGEL FÜR ALLE LÄUFE
- Der Lauf von Z2 holte auf Gianninos Bildschirm ein Testfenster nach vorne. Schuld war der Helfer: Beim Zeigen in ein klassisches
  Textfeld (Edit, RichEdit) bestimmte er den Absatz mit `ExpandToEnclosingUnit`, und die Bibliothek von Windows macht dafür das
  Fenster aktiv. Das hätte auch das fertige Zeigen getan. Klassische Felder gelten jetzt als Ganzes, der Aufruf kommt dort nie vor.
- UNGEPRÜFT: derselbe Aufruf bei Word und auf Webseiten in Chrome und Edge. Dort beantwortet ihn das Programm selbst. Im Lauf nach
  Z6: Word, Excel, Chrome und Edge je einmal mit `unter` und `gezeigtes`, mit Zeiten und mit der Prüfung des Vordergrunds.
- Jedes Skript, das ein Fenster öffnet, läuft über `steuern/probe/nebenan.cjs` auf einem eigenen, unsichtbaren Desktop und bricht
  sonst ab. Konsolenprogramme starten ohne Fenster. Befehle mit Wirkung nur dort, nur gegen eigene Testfenster.
- `steuern/probe/vordergrund-lauf.cjs` hält fest, dass kein lesender Befehl ein Fenster aktiv macht. Einen Vordergrund gibt es auf
  dem unsichtbaren Desktop nicht, darum läuft der Helfer dort im Prozess des Testfensters, wo Windows jede Aktivierung meldet. Als
  Gegenprobe muss «holen» bemerkt werden.

DESIGN
Die Skills frontend-design, interface-design und better-typography sind hier nicht installiert. Ich nehme emil-design-eng und
frontend-ui-engineering und das bestehende Aussehen der Insel. Keine neuen Farben: der Rahmen trägt die Farbe des Bots mit
hellem Rand, damit er auf jedem Programm sichtbar ist.

ENTSCHEIDE (Chief 24.12.2026)
1. Weg A zuerst, Weg B als Z7 direkt nach Z6.
2. Zeigen ist ab Werk an, mit Hinweis beim ersten Mal und Schalter im Blatt «Anpassen». «Computer steuern» bleibt ab Werk aus.
3. Die Steuer-Leiste fällt ganz weg. Der Lauf mit echter Eingabe kommt einmal nach Z6 für alles zusammen.

[1]: https://knup.com/blog/how-to-use-point-and-chat-in-grok-bot/
[2]: https://flaviocopes.com/grok-bot/
[3]: https://x.com/grok/status/2131660128239661404
[4]: https://x.ai/changelog/bot
[5]: https://github.com/rjdotdev/rakazo/pull/61

VORFALL MIKROFON (24.12.2026, 17:39)
- Der erste Lauf von `zeigen-insel-lauf.cjs` (17:39:03 bis 17:39:11) spielte «halten und sprechen» durch, und die Pille öffnete dafür
  das echte Mikrofon: zwischen 17:39:08 und 17:39:11, höchstens rund zwei Sekunden. Ich hatte nicht daran gedacht, dass der
  unsichtbare Desktop Geräte nicht trennt.
- Die Aufnahme lag nur im Speicher der Seite und wurde mit Esc verworfen, nie umgewandelt, nie gesendet (die App-Adresse
  des Laufs war 127.0.0.1:9). Nachgesehen: im Datenordner des Laufs 22 Dateien, keine Ton-Datei, keine Kennung von WebM, Opus oder
  WAV, `blob_storage` leer; das Protokoll wird nur bei Fehlern gedruckt und enthält nur Zustände. Der Lauf hatte keinen.
- Seither: `steuern/probe/geraete.cjs` im einzigen Startweg. Ohne Schein-Mikrofon, Schein-Kamera und stummen Ton bricht jede Probe ab;
  Zwischenablage, Tastenhaken und Bildschirmaufnahme sind durch Attrappen ersetzt. `steuern/probe.test.js` hält das fest.
