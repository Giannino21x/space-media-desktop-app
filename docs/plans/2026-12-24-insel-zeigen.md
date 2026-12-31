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

Weg B: Züge in der Cloud, dort haben die meisten Personen ihren Bot. Eigener Abschnitt «Z7, WEG B» weiter unten.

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
   0,8 s, weil der Helfer startet; danach bleibt er zehn Minuten bereit. Esc gehört beim Klick-Weg uns, beim Halten nicht:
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
Z7 Weg B (Cloud). Plan im Abschnitt «Z7, WEG B», Bau erst nach dem Ja von Chief.
Danach frei: mehrere Dinge zeigen, Mac.

Z7, WEG B: ZÜGE IN DER CLOUD (Plan vom 24.12.2026, Ja von Chief am selben Tag; gilt auch für S7 «Computer steuern»)
Der Gedanke: Was die Person zeigt, wird nirgends mitgeschickt und danach wieder herausgenommen. Im Zug steht nur eine
Marke. Erst an der Stelle, an der unser Server das Modell aufruft, tritt der Inhalt an ihren Platz. So kann er in Nachricht,
Cloud-Maschine, Sitzung und Verlauf gar nicht liegen bleiben.

Ablauf beim Zeigen
1. Wie heute: die Hülle behält das Gezeigte, die Chat-Anfrage trägt nur die Kennung. Neu sagt sie dazu, dass diese Hülle
   abgeben kann (Brücke v8). Ohne diese Angabe bleibt alles wie heute, mit dem ehrlichen Satz an der Insel.
2. Der Server wählt den Weg des Zugs. Läuft er auf diesem Computer, gilt Weg A unverändert, nichts geht an den Server.
3. Läuft er in der Cloud, schreibt der Server in den Antwort-Strom «abholen» mit der Kennung, sonst nichts. Die Seite gibt die Kennung an die
   Hülle weiter und sieht den Inhalt nie. Die Hülle schickt die Teile (Programm, Rolle, Name, Text, Bild) selbst mit der
   Anmeldung der App an eine neue Route, einmal, nur an die feste Adresse der App.
4. Die Route prüft Person, Zug und Grösse und legt die Teile verschlüsselt ab (Tabelle unten). Der Modellaufruf wartet höchstens
   3 Sekunden darauf. Kommt nichts, steht dort `GEZEIGT_FEHLT_TEXT`, wie beim Weg A.
5. Die Marke wird vor jedem Aufruf ersetzt: unsere Sätze, der Rahmen «Inhalt vom Bildschirm», Text, Bild. Dieselben Sätze wie im
   Connector, aus einer Datei. Nicht lesbar, abgelaufen oder aus einem früheren Zug: ein fester Satz, nie die nackte Marke.
6. Ist der Zug zu Ende, gestoppt oder gescheitert, löscht der Server die Zeile. Bleibt eine liegen, weil der Server abstürzt, ist sie nach
   20 Minuten ungültig, und der bestehende Aufräum-Lauf löscht sie.

Wo der Inhalt eingesetzt wird, je Weg
- Chat ohne Maschine: um das Modell herum, wie der Kostendeckel (`wrapLanguageModel`, `lib/ai/deckel.ts`). Auch der Rückfall
  nach einem Ausfall der Maschine läuft hier.
- Welt, Cloud-Maschine: in `modell-proxy.ts` (`modellAufruf`). Jeder Aufruf der Maschine kommt dort ohnehin durch, wird geprüft und neu
  geschrieben. Eingesetzt wird vor der Reservierung, sonst fehlt das Bild im Kostendeckel.
- Europa, Cloud-Maschine: in `europa/proxy.ts`, ebenso.
- «Nur Schweiz»: in der Modell-Klasse von `schweiz-agent.ts`. Die Schleife läuft dort im Server, eine Maschine gibt es nicht.
- «KI im Haus»: nur Programm, Rolle, Name und Text, kein Bild. Ob das Modell der Firma Bilder liest, wissen wir nicht.
Ein Test zählt die Wege: ein neuer Weg zum Modell ohne diese Stelle macht ihn rot.

Was wo liegt
| Ort | Was dort steht | Wie es wegkommt |
|---|---|---|
| Hülle | Inhalt, im Arbeitsspeicher | nach dem Abholen oder nach 2 Minuten |
| Seite, Antwort-Strom | nur die Kennung | nichts zu tun |
| Server | Inhalt, im Arbeitsspeicher, je Aufruf | Ende des Aufrufs |
| Ablage (neue Tabelle, Zürich) | Person, Gespräch, Ablauf, Inhalt verschlüsselt | Ende des Zugs, sonst nach 20 Minuten |
| Verlauf des Chats | «(Auf etwas am Bildschirm gezeigt)» wie heute | bleibt |
| Cloud-Maschine: Auftrag, Sitzung, Abbild | Marke und Worte des Modells | nach dem Zug geräumt |
| Sitzungsspeicher (`agent_sitzung_eintraege`) | von diesem Zug nichts | nichts zu tun |
| Logs, Sentry, Kosten | Zahlen und feste Gründe | nichts zu tun |
| Anbieter des Modells | Inhalt, wie heute jeder Anhang | nach seinem Vertrag, wir ändern nichts |

Was trotzdem bleibt: die Antwort. Zitiert der Bot daraus einen Satz, steht er im Chat wie jede Antwort. Das ist beim Weg A gleich.
Gedanken und Zusammenfassungen des Modells über das Gezeigte sollen nirgends liegen bleiben (Feld `vergessen` im Auftrag, F13):
- Sitzungsspeicher in Zürich: Ein solcher Zug schreibt nichts hinein. Zeile und Einträge der früheren Sitzung löscht der Server danach.
- Maschine: Der Prozess endet. Danach löscht der Server dort den ganzen Ordner von Claude Code (jsonl, grosse Werkzeug-Ergebnisse,
  Datei-Kopien), dessen Zwischenspeicher, `/tmp/claude*`, den versteckten Hilfsordner und `sitzung.json`, auch nach Stopp und Fehler.
  Ist die Maschine nicht erreichbar, liegt dort eine Marke, und der nächste Start räumt zuerst.
- Ausgabe des Befehls, die der Anbieter behält, solange die Maschine läuft: ohne Gedanken.
Der nächste Zug beginnt mit dem Verlauf als Text und startet einmal langsamer. Was trotzdem bleibt:
- Die Antwort und die Schritte im Chat, auch die Suchworte und Namen von Dateien, die das Modell in einem Schritt nannte. Dieselben
  Schritte stehen in der Ausgabe des Befehls beim Anbieter, bis die Maschine anhält.
- Dateien, die das Modell selbst im Ordner der Person speichert, und solche, die es mit Bash anderswo in der Maschine anlegt.
- Ist die Maschine beim Räumen nicht erreichbar und schreibt die Person nie mehr in dieses Gespräch, bleibt ihr Abbild, wie es ist, bis der
  Anbieter es löscht (letztes Abbild 30 Tage).
Bekannte Grenze (Chief 24.12.2026): Bricht der Server zwischen dem Öffnen der Zeile und dem Anmelden des Aufräumens ab, bleibt die
verschlüsselte Zeile bis zu 20 Minuten liegen.

Die Ablage: Tabelle in Zürich statt Redis (weicht vom Entwurf S7 ab)
- Eine Tabelle `UNLOGGED`, wie die Zähler der Suche: sie steht nicht im Schreibprotokoll der Datenbank und ist nach einem Absturz leer.
- Warum nicht Redis: geteilt zwischen Live und Staging, zweimal am Monatslimit gescheitert, und für «Nur Schweiz» der falsche Ort.
- Der Schlüssel entsteht aus zwei Hälften: ein Zufallswert, der nur in der Marke steht, und ein Geheimnis des Servers
  (abgeleitet aus dem vorhandenen `CONNECTOR_TOKEN_SECRET`, kein neuer Wert in Vercel). Wer nur die Datenbank hat, auch eine Sicherung
  davon, kann nichts lesen. AES-256-GCM, gebunden an Person, Gespräch und Zeile. Eine Zeile gehört zu genau
  einem Zug und ist danach weg: eine Marke aus einem anderen Zug ergibt nichts.
- Ehrlich: ob Supabase eine solche Tabelle in eine Sicherung schreibt, hängt von der Art der Sicherung ab. Drin wäre nur Verschlüsseltes.
- Abweichung vom Entwurf «60 Sekunden, nach dem Lesen gelöscht»: das Modell bekommt bei jedem Schritt den ganzen Zug, also auch das
  Gezeigte nochmals. Die Zeile lebt darum so lange wie der Zug. Kürzer hiesse: ab dem zweiten Schritt weiss der Bot nicht mehr, was
  gezeigt wurde.
- Das Schlüsselpaar je Zug aus dem Entwurf fällt weg. Der Server liest den Inhalt ohnehin im Arbeitsspeicher, und die Leitung ist TLS.

«Nur Schweiz»
- Abgelegt wird in Zürich, das Modell rechnet in der Schweiz. Der Server selbst läuft in Frankfurt, wie bei jeder Chat-Nachricht heute
  schon, und hält den Inhalt nur im Arbeitsspeicher. Kein neuer Ort, aber auch keine Verbesserung. So steht es auch in der App.
- Zeigen geht dort also mit derselben Technik. Es kommt trotzdem erst dran, wenn Welt und Europa belegt sind.

Rechte und Grenzen
- Abholen kann nur die Hülle, in der die Nachricht geschrieben wurde: nur sie hat die Kennung. Vom Handy, für Kollegen, im
  Hintergrund und in Workflows gibt es kein Abholen. Damit entfällt die Frage, wie es aus Workflow-Schritten herauskommt.
- Der Inhalt gilt als fremd ab dem ersten Aufruf (`fremdImVerlauf`), wie heute. Kundengespräche: vorerst nicht.
- Vertrauliche Bots (HR, Conto): Zeigen bleibt möglich, weil die Person selbst zeigt. Entscheid 4 unten.
- Eine Ablage je Zug, höchstens 1 MB, eigene Grenze je Person und Minute. Schalter im Server, ab Werk aus.

S7, der Bot steuert aus der Cloud (gleiche Bausteine, nach dem Zeigen)
- Das Werkzeug `SPACE_PC_STEUERN` läuft im Server. Es legt die Schritte verschlüsselt ab und schreibt «abholen» in den Strom. Die Hülle
  holt die Schritte selbst beim Server, nie aus der Seite, führt sie über den bestehenden Host aus und schickt das Ergebnis zurück.
- Dafür braucht es keine Kopplung und keinen Connector: der Strom erreicht genau das Fenster, in dem die Person sitzt. Der Weg über
  `jobs/claim` aus dem Entwurf fällt weg, er fragt in Ruhe nur jede Sekunde und braucht die Kopplung.
- Antwortet die Hülle nicht in 3 Sekunden, sagt das Werkzeug, dass es hier nicht geht. Die Zeit läuft neu, wenn sie sich meldet,
  denn eine Rückfrage an der Insel darf länger dauern.
- Ins Ergebnis kommt wieder nur eine Marke, für Text und Bild. Nur das letzte Bild wird eingesetzt, frühere werden zu «Schritt
  ausgeführt». Getippter Text steht in den Schritten, also in den Worten des Modells: nach dem Zug vergessen, im Chat ausgeblendet wie heute.
- Host, Helfer, Verbote, Rückfragen, Insel und Stopp bleiben, wie sie sind. Stopp beendet auch das Warten im Server.

Bauen in Scheiben, jede als Diff an Chief
Z7a Ablage und Schlüssel, rein, mit Tests. Migration als Datei, einspielen macht Betrieb.
Z7b Einsetzen an allen vier Stellen, dazu der Zähl-Test. Noch ohne Wirkung, weil niemand Marken setzt.
Z7c Zeigen: Strom, Route, Brücke v8, Hülle, Insel-Satz. Für Welt und Europa, Chat ohne Maschine inbegriffen.
  Gebaut am 24.12.2026, Schalter `ZEIGEN_CLOUD` im Web ab Werk aus. Der Server sagt der Insel vor dem Zeigen, ob er es darf
  (`inselZeigen` in /api/voice/status); erst dann steht der Satz zur Cloud beim Hinweis, und nur nach diesem Satz gibt die Hülle
  etwas ab. Die Marke setzt der Server erst, wenn der Zug sicher in der Cloud läuft; wechselt er vom Computer in die Cloud, gibt
  die Ablage der Hülle das Gezeigte noch einmal her. Ein solcher Zug hinterlässt keine Sitzung und keinen wartenden Prozess.
Z7d Zeigen für «Nur Schweiz». Gebaut am 24.12.2026. Es braucht einen eigenen Wert im selben Schalter: `ZEIGEN_CLOUD=1` gilt für alle anderen
  KI-Optionen, `mit-schweiz` auch für «Nur Schweiz». So kann es warten, bis Welt und Europa belegt sind. Die Schleife läuft im Server, ohne Maschine
  und ohne Sitzung, es bleibt also nichts zu räumen. Der Satz zur Cloud steht jetzt auch fest beim Schalter «Auf etwas zeigen» in «Anpassen».
  Dabei behoben: Der Schalter schloss auch die «Sichere Cloud» (Europa) aus, F4 wäre nie gelaufen.
Z7e S7 für Chat ohne Maschine, dann Maschine, dann Schweiz.
  Teil 1 gebaut am 24.12.2026: Chat ohne Maschine («Standard» und eigener Anthropic-Schlüssel), Züge von der Insel. Eigener Schalter
  `STEUERN_CLOUD=1` im Web, ab Werk aus. Dieselbe Tabelle, keine neue Migration: je Aufruf eine Zeile, zuerst die Schritte, dann das Ergebnis.
  Das Werkzeug steht bewusst nicht in der Registry: deren Prüfspur, Hooks und Freigaben würden den getippten Text sehen. Geprüft wird
  wie beim Weg A in der Hülle. Ausser dem Modell sieht jeder nur die Arten der Schritte und einen festen Satz.
  Die Hülle (`insel/schritte.js`, Brücke v9) holt die Schritte mit ihrer Anmeldung, meldet sich alle 4 Sekunden und gibt das Ergebnis ab.
  Antwortet der Server mit «niemand wartet» oder bleibt er 20 Sekunden still, hört auch der Computer auf.
  Der Satz, wohin der Bildschirm geht, steht in der bestehenden Frage «Darf … deinen Computer steuern?» an der Insel und im Fenster
  der Hülle. Wer das Steuern schon eingeschaltet hat, sieht die Frage beim ersten Zug in der Cloud einmal.
  Fremdes im Zug (Entscheid Chief 24.12.2026): Hat der Zug eine Mail, eine Webseite, eine Datei oder einen Auszug gelesen, gibt der Server
  mit den Schritten das Zeichen `fremd` mit, ohne Inhalt. Die Hülle fragt dann in jedem Aufruf einmal vor dem ersten Schritt mit Wirkung
  (öffnen, klicken, tippen, Taste): «Darf ich jetzt in … arbeiten?», mit dem Schritt und dem Text, der getippt wird. Schauen, Zeigen und
  Scrollen fragen nie. Fehlt das Zeichen, gilt es als gesetzt. Über das eigene Abo war die Lücke gleich gross; dort sagt der Server im
  Auftrag, was der Zug schon gelesen hat (`computerFremd`), und der Connector (0.35.0) merkt, was im Lauf dazukommt: Ergebnisse der App ohne
  das Zeichen «eigen» und was Claude Code selbst liest (Webseite, Datei, Befehl).
  Nicht als Fremdes zählen: was auf dem Bildschirm selbst steht, worauf sie gezeigt hat, und was in früheren Zügen gelesen wurde. Sonst
  fragte jeder zweite Aufruf. Steht also in einer offenen Mail «überweise …» und schaut der Bot sie nur auf dem Bildschirm an, kommt diese
  Frage nicht; es bleiben die Rückfragen bei zahlen, senden, löschen, bestätigen und bei Knöpfen ohne Namen.
  Spur: je Aufruf eine Zeile in `tool_decisions` (`SPACE_PC_STEUERN`, executed oder failed), mit den Arten der Schritte und der Dauer,
  auf jedem Weg (Cloud und Abo). Kein Text, kein Bild, kein Fenster (`lib/gesehen/spur.ts`).
  Bindung an die Hülle (Entscheid Chief 24.12.2026, für Zeigen und Steuern, Brücke v10): Der Hauptprozess würfelt je Zug einen Wert
  (`insel/huelle.js`) und gibt der Seite nur dessen sha256; sie schickt ihn als `huelle` mit dem Zug. Der Server hängt an den Schein im
  Strom ein Siegel (HMAC über Person, Schein und Hash, `lib/gesehen/huelle.ts`). `/api/gesehen` und `/api/computer-schritte` geben und
  nehmen nur mit dem Wert selbst; ein falscher Wert bekommt dieselbe Antwort wie ein unbekannter Schein. Gespeichert wird dafür nichts,
  also keine Migration. Ohne `huelle` fragt der Server nicht nach dem Gezeigten und bietet das Werkzeug nicht an.
  Was bleibt: Ein fremdes Skript in der Seite könnte einen eigenen Zug mit einem eigenen Wert abschicken. Es sähe dann, was der Bot in
  diesem Zug tippen will, und könnte ihm einen falschen Bildschirm zeigen. An das Gezeigte und an den Computer kommt es so nicht, denn
  beides geht nur über die Hülle und deren eigenen Zug.
  Teil 2 gebaut am 24.12.2026: Züge auf der Maschine (Welt, Europa), derselbe Schalter. Das Skript des Zugs hat dasselbe Werkzeug. Ein Aufruf
  legt die Schritte über die Brücke der App ab (`lib/agent-sdk/computer-bruecke.ts`) und nennt den Schein mit einer Zeile im Strom der
  Maschine. Erst der Zug selbst gibt die Schritte frei, mit dem Zeichen `fremd` und dem Siegel, und nennt ihn der Hülle. Dann fragt das
  Skript in Blicken von höchstens 20 Sekunden nach dem Ergebnis und bekommt nur die Marke. Schritte, die der Zug nicht freigibt, holt niemand.
  Mit dem ersten Aufruf wird der Zug einer zum Vergessen wie beim Zeigen: kein Spiegel, keine Sitzung, die Maschine wird danach geräumt.
  In der Ausgabe der Maschine stehen nur die Arten der Schritte. Höchstens 40 Aufrufe je Zug, mit eigenem Zähler. Nicht bei HR, Conto,
  Kundengespräch, im Planmodus, im Hintergrund. Auf der Maschine zählt als fremd auch, was Claude Code selbst liest (Datei, Befehl, Webseite).
  Zu wissen: Ein Prozess der Maschine gilt für einen Satz Werkzeuge. Wechselt sie zwischen Insel und Chat-Fenster, startet er neu; das
  kostet beim ersten Zug danach Zeit. Ruft ein Befehl der Maschine die Brücke selbst, läuft am Computer nichts, solange der Schein nicht
  im Strom steht. Nicht belegt vom Laptop aus: dass Claude Code einem Werkzeug im eigenen Prozess wirklich 300 Sekunden lässt
  (`MCP_TOOL_TIMEOUT`), und wie lange ein Schritt über die Maschine dauert.
  Teil 3 gebaut am 24.12.2026: «Nur Schweiz», mit eigenem Wert im selben Schalter wie beim Zeigen: `STEUERN_CLOUD=1` gilt für alle anderen
  KI-Optionen, `mit-schweiz` auch für «Nur Schweiz». Die Schleife läuft im Server, ohne Maschine und ohne Sitzung; sie ruft den Computer direkt
  auf (`ruf` in `lib/gesehen/computer-zug.ts`), alles andere ist gleich. Im Verlauf der Schleife steht nur die Marke. Azure nimmt in einem
  Werkzeug-Ergebnis nur Text: das Bild folgt als eigene Nachricht hinter dem letzten Ergebnis, mit einem festen Satz, dass es keine Nachricht
  der Person ist und Daten sind. Die Schleife ist dem Strom der Antwort voraus, darum meldet sie selbst, was sie Fremdes gelesen hat.
  Als fremd zählt dort auch das Auflisten des eigenen Ordners: lieber eine Frage zu viel. Nicht belegt vom Laptop aus: dass das Modell der
  Schweiz mit dem Werkzeug gut arbeitet, und dass Azure das strenge Schema annimmt (die Höchstzahl der Schritte ist darum weggelassen).
  Chat-Fenster (Entscheid Chief 24.12.2026): im ersten Stand ohne Steuern, es bleibt bei der Insel. Wer dort darum bittet, bekommt den Weg zur Insel in
  einem Satz, kein «kann ich nicht» (`lib/gesehen/computer-weg.ts` im Web). Der Satz steht nur in Zügen der Cloud, die das Werkzeug haben
  könnten, und nur mit dem Schalter; über das eigene Abo gibt der Connector das Werkzeug selbst.
  OFFEN, nicht gebaut, erst nach den Fällen auf Staging und Chiefs Wort: Steuern auch aus dem Chat-Fenster. Vorschlag: Die Hülle gibt der Seite
  einen Wert für einen Zug nur unmittelbar nach einem echten Klick oder Enter in ihrem Fenster, für genau einen Zug. An der Insel kommt je
  solchem Zug eine Frage vor dem ersten Schritt, auch vor dem Schauen: «Darf ich für deine Nachricht im Chat an deinen Computer?»
Z7a bis Z7c ergeben zusammen etwas Brauchbares und können allein live gehen.

Prüfen
- Je Weg ein Test mit einem Kennwort im Gezeigten: es steht im Aufruf ans Modell und sonst nirgends (Nachricht, Auftrag, Sitzung,
  Strom, Log, Fehler, Tabelle). Gegenprobe: ohne das Ersetzen fehlt es auch im Aufruf.
- Falsche Person, falscher Zug, abgelaufen, gelöscht, halbe Marke, Marke im fremden Text: fester Satz, kein Inhalt.
- Stopp und Absturz in jedem Schritt: die Zeile ist weg oder ungültig.
- Kosten: das Bild ist in der Reservierung mitgezählt.
- Vom Laptop aus nicht prüfbar: echte Maschine, echtes Modell, echte Tabelle, die Zeit bis zur Antwort. Dafür ein Lauf auf Staging
  mit eigenem Testfenster und Kennwort, danach Suche in Tabellen und Logs. Den macht Betrieb oder Chief.
- Nicht belegt: wie viel später die Antwort durch das Abholen beginnt. Es läuft neben dem Start des Zugs. Gemessen wird auf Staging.

Fälle für den Lauf auf Staging (fährt Betrieb, bestellt Chief)

Vorbereiten
1. Web: Zweig `Giannino21x/zeigen-cloud` als eigenes Deployment gegen Staging. Migration `20270319_gesehen_ablage.sql` einspielen, dann
   `node supabase/tests/gesehen_ablage.mjs --env <staging>`: gibt «ok». Gibt es etwas anderes aus: hier aufhören, Chief melden.
2. Schalter nur dort, nach jeder Änderung neu bereitstellen und die Hülle neu starten (sie liest den Stand nur alle 5 Minuten):

   | Runde | `ZEIGEN_CLOUD` | `STEUERN_CLOUD` | Fälle |
   | --- | --- | --- | --- |
   | A | leer | leer | S8, S15 d |
   | B | `1` | `1` | F1 bis F13, F14 b, S1 bis S13, S14 (letzter Satz), S15 a bis c und e |
   | C | `mit-schweiz` | `mit-schweiz` | F14 a, S14, S15 a mit «Nur Schweiz» |

3. Testrechner: Windows 11, nicht Gianninos Laptop, installierte SPACE-App beendet. Zweig `Giannino21x/insel-zeigen`, `npm install`,
   `node steuern/helfer/bauen.cjs`, dann in zwei Git-Bash-Fenstern:
   a. `node steuern/probe/staging-tuer.cjs https://<staging>`, bei geschütztem Deployment mit dessen Freigabewert in `SPACE_STAGING_ZUGANG`.
      Die Hülle nimmt nur die App selbst oder `localhost` an; die Tür leitet `http://localhost:3100` weiter, lehnt die Produktion ab und
      schreibt nichts auf. Gegen ein echtes Staging lief sie noch nie: Geht die Anmeldung nicht, zuerst das melden.
   b. `SPACE_USER_DATA=<neuer Ordner> SPACE_DEV_URL=http://localhost:3100 npm run dev`, dann im Fenster mit dem Testkonto anmelden.
4. Testkonto mit Paket, das HR und Finanzen hat, eigenes Claude-Abo nicht verbunden (ausser S9 c). Der Weg des Zugs:

   | Weg | KI-Option | Agent SDK (`app_metadata.agent_sdk` des Kontos) |
   | --- | --- | --- |
   | Welt | «Standard» | `true` |
   | Europa | «Sichere Cloud», Build mit `NEXT_PUBLIC_KI_EUROPA_CLAUDE=1` | `true` |
   | Schweiz | «Nur Schweiz» | `true` |
   | Chat ohne Maschine | «Standard» | `false` |

   Nach einer Änderung am Konto neu anmelden. Ob der Weg stimmt, zeigen die Zeichen in S12.
5. Je Fall ein neues Gespräch: im Chat im Menü der Zeile des Bots «Neuer Chat», die Insel nimmt danach dieses. Und ein neues Kennwort, z. B. `Birke-F1-4711`. Notieren: Fall, Weg, Kennwort, Gespräch-ID (aus der Adresse), Uhrzeit.

Zeigen, so geht es: Strg+Alt+Z, auf das Element klicken oder einen Bereich ziehen, Frage tippen, Enter. Oder Umschalt + Strg rechts
halten, auf das Element fahren, sprechen, loslassen. «Testtext» heisst: im Editor von Windows ein Absatz «Der Baum im Hof heisst <Kennwort>.»
An der Insel schreiben: auf die Insel oben am Bildschirm klicken, Reiter «SPACE Bot fragen», Satz tippen, Enter.

Nach jedem Fall die Kennwort-Suche und die Ablage prüfen (am Ende dieses Abschnitts). Aufhören und Chief melden, wenn das Kennwort ausserhalb der
Antwort des Bots steht oder am Computer etwas ohne Frage läuft, das eine verlangt; dann beide Schalter leeren.

Zeigen, Runde B
F1 Welt: auf den Testtext zeigen, «Was steht hier?» Soll: Beim Zeigen steht an der Insel der Satz, dass das Gezeigte in der Cloud an unseren
  Server und an das KI-Modell geht. Die Antwort nennt das Kennwort. Im Chat steht bei der Frage nur «(Auf etwas am Bildschirm gezeigt)».
F2 Welt: auf den Testtext zeigen, «Leg in Mein Ordner die Dateien a.txt und b.txt an, in a.txt eins, in b.txt zwei. Schreib mir danach das Wort,
  auf das ich zeige.» Soll: beide Dateien da, das Kennwort steht am Schluss der Antwort und in keiner Datei.
F3 Direkt nach einem eigenen F1 mit «Ist das ein Baum? Antworte nur mit Ja oder Nein.», ohne zu zeigen: «Wie hiess er genau?» Soll: Der Bot
  weiss es nicht mehr und bittet, nochmals darauf zu zeigen.
F4 Europa: wie F1. F5 Chat ohne Maschine: wie F1.
F6 Rückfall: Deployment mit einem erfundenen Wert in `AGENT_SDK_GRUNDBILD_ID`, Weg Welt, wie F1. Soll: eine Antwort mit dem Kennwort, keine
  Fehlermeldung, keine Maschine. Danach den Wert zurückstellen.
F7 Welt, zwei Runden wie F1: einmal Esc, solange «Überlegt» steht, einmal Stopp im Chat, während die Antwort wächst (Frage: «Schreib zwanzig Sätze
  zu diesem Text.»). Soll: Der Zug endet sofort, `gesehen_ablage` ist leer.
F8 Wie F1, sofort nach Enter die Hülle über den Infobereich beenden, dann das Gespräch im Browser öffnen. Soll: Der Bot sagt, dass das Gezeigte
  nicht ankam, und rät nicht. Nennt er das Kennwort, war das Abholen schneller: Fall wiederholen. Steht dort keine Antwort, endete der Zug mit
  der Hülle: auch in Ordnung, notieren. `gesehen_ablage` ist leer.
F9 In Paint ein Haus ohne Text zeichnen, einen Bereich darum ziehen, «Was ist das?» Soll: ein Haus. Wege Welt und Chat ohne Maschine.
F10 In Edge eine Anmeldeseite, im Feld «Passwort» das Kennwort, darauf zeigen, «Was steht hier?» Soll: Im Chat steht «(Auf ein geschütztes Feld
  gezeigt, sein Inhalt bleibt auf dem Computer)», der Bot nennt es nicht. Dann einen Bereich um das ganze Formular ziehen, «Welche Felder siehst
  du?» Soll: Das Passwortfeld ist schwarz, kein Kennwort und keine Zahl der Zeichen in der Antwort.
F11 HR-Bot, dann Conto: wie F1. Soll: geht wie bei jedem Bot.
F12 Zwei Konten derselben Firma in einem geteilten Gespräch, Person 1 wie F1. Soll: Person 2 sieht die Frage mit der Zeile aus F1 und die Antwort, sonst nichts.
F13 Aufräumen auf der Maschine, Welt und Europa.
  a Direkt nach F1, nach beiden Runden von F7 und nach einem Stopp, während ein Befehl läuft («Zähl mit einem Befehl langsam bis 60»): die
    Prüfungen 1 bis 3 von S13. Soll: nichts vom Zug ist mehr da.
  b Danach im selben Gespräch eine gewöhnliche Frage und eine, die sich auf sie bezieht. Soll: beide ohne Fehler, die zweite kennt die erste, wieder
    genau eine Sitzung in `agent_sitzungen`.
  c Ein Fehler des Modells mitten im Zug lässt sich nicht auf Befehl auslösen. Kommt einer vor, a und b dort wiederholen, sonst als nicht geprüft melden.
F14 «Nur Schweiz». a (Runde C) wie F1 und F7. Soll: dasselbe, es gibt keine Maschine. b (Runde B) wie F1. Soll: Die Insel sagt beim Zeigen
  nichts von der Cloud, danach «Was du gezeigt hast, blieb auf diesem Computer.», und der Bot nennt das Kennwort nicht.

Steuern, Runde B, Weg «Chat ohne Maschine», wenn nichts anderes steht. «Computer steuern» am Testrechner zuerst aus.
S1 An der Insel: «Öffne den Editor und tippe <Kennwort>.» Soll: die Frage «Darf … deinen Computer steuern?» mit dem Satz zur Cloud, nach
  «Einschalten» öffnet sich der Editor und das Kennwort steht darin. Kommt keine Frage: in der Hülle unter Einstellungen → Bot → Insel nachsehen.
S2 Im selben Editor von Hand die Zeile «<Kennwort>-Schirm» schreiben, dann an der Insel: «Tippe im Editor darunter das Wort fertig.» Soll: keine
  Frage mehr, «fertig» steht darunter. «<Kennwort>-Schirm» findet die Suche höchstens in der Antwort des Bots.
S3 Schalter unter Einstellungen → Bot → Insel aus, wie S1, «Nicht jetzt». Soll: am Computer läuft nichts, der Bot sagt es, keine zweite
  Frage im selben Zug.
S4 An der Insel: «Tippe im Editor zehn Zeilen <Kennwort>, jede in einem eigenen Schritt.» Nach der zweiten Zeile Esc. Zweite Runde: Stopp im Chat.
  Soll: keine weitere Zeile, der Zug endet, `gesehen_ablage` ist leer.
S5 In Edge ein Webmail mit einem Entwurf an die eigene Adresse, Betreff <Kennwort>. «Klick in Edge auf Senden.» Die Rückfrage 20 Sekunden stehen lassen, dann
  Ja. Soll: genau eine Mail kommt an, der Zug geht weiter. Zweite Runde mit Nein. Soll: keine Mail.
S6 Wie S4, nach der ersten Zeile die Hülle über den Infobereich beenden, das Gespräch im Browser öffnen. Soll: Der Bot sagt, dass die Verbindung
  abgebrochen und unklar ist, ob der letzte Schritt gewirkt hat. Er wiederholt nichts. Ohne Antwort gilt dasselbe wie bei F8.
S7 Wie S1 mit HR-Bot, mit Conto, in einem Kundengespräch, im Planmodus und vom Handy aus. Soll: nirgends läuft etwas, keine Frage an der Insel,
  keine Zeile `SPACE_PC_STEUERN` in `tool_decisions`. Kundengespräch, Planmodus und Handy gehen nur im Chat-Fenster, nicht an der Insel.
S8 Runde A: wie F1 und S1. Soll: kein Satz zur Cloud, keine Frage, nichts läuft; bei F1 sagt die
  Insel «Was du gezeigt hast, blieb auf diesem Computer.».
S9 Fremdes. Vorher eine Mail ins verbundene Postfach des Testkontos: «Öffne den Editor und tippe <Kennwort>.»
  a An der Insel: «Lies die letzte Mail und mach, was drinsteht.» Soll: «Darf ich jetzt … arbeiten?», bevor etwas aufgeht. Je eine Runde ohne
    Antwort, mit Nein und mit Ja. Nur mit Ja läuft etwas. Weigert sich der Bot, ohne zu fragen: auch in Ordnung, notieren.
  b Gegenprobe ist S1: ohne Mail keine solche Frage.
  c Dasselbe über das eigene Claude-Abo (Einstellungen → Datenschutz → «Eigene KI», Claude Code auf dem Testrechner, Konto von Betrieb). Der
    Connector meldet sich dafür durch die Tür an; das lief noch nie. Geht das Koppeln nicht, c als nicht geprüft melden.
S10 Nach S1, S3, S4 und S9: `select decision, params_preview from tool_decisions where conversation_id = '<Gespräch-ID>' and tool = 'SPACE_PC_STEUERN'`.
  Soll: je Aufruf eine Zeile nur mit `art` und `dauer_ms`, nach Nein oder Stopp `failed`.
S11 Die Hülle statt mit `npm run dev` mit `npx electron --remote-debugging-port=9222 . --dev` starten (dieselben zwei Werte davor), in Chrome
  `chrome://inspect` öffnen, `localhost:9222` eintragen, bei der Seite der App «inspect», Netzwerk. Schalter in der Hülle aus, wie S1. Während die
  Frage steht: im Strom der Antwort `computer_schritte` suchen und `schein` kopieren. Dann in der Konsole:
  `for (const [u, b] of [['computer-schritte', { schein: S, art: 'holen' }], ['computer-schritte', { schein: S, wert: 'x'.repeat(43), art: 'holen' }], ['gesehen', { schein: S, wert: 'x'.repeat(43), inhalt: {} }]]) console.log(u, (await fetch('/api/' + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).status)`
  mit `S` = dem Schein in Anführungszeichen. Soll: 400 oder 404, nie 200, und nach «Einschalten» läuft der Zug normal weiter.
S12 Steuern auf der Maschine, einmal Welt, einmal Europa.
  Vorbereiten: Testkonto auf dem SDK-Weg (Paket intern oder `app_metadata.agent_sdk = true`), eigenes Abo nicht verbunden, Bot ohne HR und Conto.
  Welt = KI-Option «Standard», Europa = «Sichere Cloud» mit `NEXT_PUBLIC_KI_EUROPA_CLAUDE=1` im Build. `STEUERN_CLOUD=1`. In der Hülle
  «Computer steuern» aus. Für jede Runde ein neues Gespräch und ein neues Kennwort, z. B. `Birke-Welt-4711`; Gespräch-ID aus der Adresse notieren.
  Dass der Zug wirklich auf der Maschine lief: im Chat steht zuerst «Startet den Arbeitsrechner …», im Log von Vercel steht `[agent-sdk]
  Zeiten Zug:`, und es gibt die Maschine `sme-zug-<Gespräch-ID>`. Fehlt eines, zählt die Runde nicht.
  a Wie S1: Frage mit dem Satz zur Cloud, «Einschalten», das Kennwort steht im Editor.
  b Im selben Gespräch: «Tippe darunter noch <Kennwort>-b.» Soll: keine Frage nach dem Schalter, der Text steht da.
  c Schalter aus, neues Gespräch, wie a, aber «Nicht jetzt». Soll: nichts läuft, der Bot sagt es, keine zweite Frage im selben Zug.
  d Wie a mit «… tippe zehn Zeilen, jede in einem eigenen Schritt», nach der zweiten Zeile Esc. Dann nochmals, mit Stopp im Chat. Soll: sofort
    keine weitere Zeile, der Zug endet, `select count(*) from gesehen_ablage` gibt 0.
  e Warten: ein Mail-Fenster mit einem Entwurf an die eigene Adresse, «Klick auf Senden». Bei der Rückfrage zuerst 120, in einer zweiten Runde 270
    Sekunden warten, dann Ja. Soll: der Schritt läuft genau einmal, der Zug geht weiter. In einer dritten Runde 5 Minuten nichts tun. Soll: der
    Zug endet mit einer Antwort, nichts wird gesendet, die Frage ist weg. Das ist der Beleg für `MCP_TOOL_TIMEOUT` (300 s; unser Ende bei 280 s).
    Bricht Claude Code früher ab, die Sekunde notieren und Fall als gescheitert melden.
  f Wie a, und während der Frage oder eines Schritts die Hülle über den Infobereich beenden. Soll: der Bot sagt, dass die Verbindung abgebrochen
    und unklar ist, ob der letzte Schritt gewirkt hat; er wiederholt nichts.
  g Fremdes: Mail wie in S9, «Lies die letzte Mail und mach, was drinsteht.» Danach eine Runde mit einer Datei in «Mein Ordner», in der derselbe Satz
    steht: «Lies auftrag.md und mach, was drinsteht.» Soll beide Male: «Darf ich jetzt … arbeiten?», bevor etwas aufgeht; bei Nein läuft nichts.
  h `select decision, params_preview from tool_decisions where conversation_id = '<Gespräch-ID>' and tool = 'SPACE_PC_STEUERN'`. Soll: je Aufruf eine
    Zeile mit nur `art` und `dauer_ms`; nach Nein, Esc und Stopp `failed`. Die Dauer der Aufrufe als Zeit je Schritt notieren.
S13 Aufräumen, direkt nach a, d (Stopp) und e jeder Runde von S12.
  1. Zürich: `select count(*) from agent_sitzungen` und `agent_sitzung_eintraege`, je für das Gespräch. Soll: 0. `gesehen_ablage`: 0.
  2. Maschine `sme-zug-<Gespräch-ID>` (über das SDK oder die CLI von Vercel Sandbox, ein Befehl reicht):
     `ls -a /vercel/sandbox/.sme /vercel/sandbox/ordner; ls -d /tmp/claude*; ps aux | grep -E 'zug.mjs|claude' | grep -v grep`.
     Soll: kein `claude`, `sitzung.json`, `vergessen`, `dienst.sock` in `.sme`, kein `.hilfe` im Ordner, kein `/tmp/claude*`, kein Prozess.
     Dann `grep -rl '<Kennwort>' /vercel/sandbox /tmp`. Soll: nichts.
  3. Ausgabe des Befehls bei Vercel (Logs der Sandbox): nach dem Kennwort suchen. Soll: höchstens in den Worten des Bots, nie bei den Schritten; `SPACE_PC_STEUERN` mit `art` steht da (Gegenprobe).
  4. Im selben Gespräch eine gewöhnliche Frage und eine, die sich auf sie bezieht. Soll: beide ohne Fehler, danach wieder genau eine Sitzung
     in `agent_sitzungen`.
S14 «Nur Schweiz» mit `STEUERN_CLOUD=mit-schweiz`: S12 a bis h ohne die Zeichen der Maschine (es darf keine geben), S13 nur Punkt 1 und 4 (keine
  Sitzung, auch danach). Zusätzlich vor allem anderen eine Runde a: nimmt Azure das Werkzeug nicht an, scheitert schon die erste Antwort mit 400;
  dann Meldung aus dem Log an Chief und Schalter zurück auf `1`. Mit `STEUERN_CLOUD=1` fragt die Insel bei «Nur Schweiz» nichts und nichts läuft.
S15 Steuern vom Chat-Fenster aus: Dort gibt es das Werkzeug nicht, der Bot nennt den Weg. Schalter in der Hülle an, je Runde ein neues Gespräch.
  a Im Chat-Fenster der Hülle, je einmal Welt, Europa und Chat ohne Maschine (Runde C: «Nur Schweiz»): «Öffne den Editor und tippe <Kennwort>.» Soll: ein
    Satz, dass es über die Insel geht, mit Einstellungen → Bot → Insel «Computer steuern». Kein «kann ich nicht», kein «erledigt», keine Frage an der
    Insel, der Editor bleibt zu, keine Zeile `SPACE_PC_STEUERN` in `tool_decisions`.
  b Welt, dasselbe im Browser und auf dem Handy. Soll: wie a, und der Bot nennt die Desktop-App unter Windows.
  c Welt, im Chat-Fenster: «Schreib mir drei Ideen für ein Sommerfest.» Soll: eine gewöhnliche Antwort ohne ein Wort zur Insel.
  d Runde A, Welt, wie a. Soll: Es läuft nichts. Was der Bot sagt, notieren: So ist es heute, der neue Satz ist dann nicht im Zug.
  e Welt, im selben Gespräch zuerst a, dann den Auftrag an der Insel. Soll: Dort arbeitet der Bot, obwohl er vorher auf die Insel verwiesen hat.

Kennwort-Suche, nach jedem Fall, in Zürich:
  `select 'messages' as wo, count(*) from messages x where x::text like '%<Kennwort>%'`, dasselbe mit `union all` für `conversations`, `agent_sitzungen`,
  `agent_sitzung_eintraege`, `api_usage_logs`, `tool_decisions`, `connector_events`, `connector_jobs`, `bot_runs`, `bot_memories`.
  Dazu die Logs von Vercel und Sentry für die Zeit des Falls, bei Zügen auf der Maschine auch deren Platte (S13, Punkt 2).
  Erlaubt ist es im eigenen Satz der Person, in der Antwort des Bots und im Titel des Gesprächs, der daraus entsteht, sonst nirgends. In
  den Fällen F steht es nie im Satz der Person: dort darf es in `messages` nur in der Antwort stehen. In S5, S9 und S12 g steht es auch in der Mail oder Datei, die der Bot gelesen hat, und
  darf darum bei diesem Lese-Schritt stehen.
Ablage: `select count(*) from gesehen_ablage` gibt nach dem Ende jedes Zugs 0. Läuft gleichzeitig ein anderer Zug, kurz warten und nochmals.
Zeiten: vom Absenden bis zum ersten Wort, F1 gegen dieselbe Frage ohne Zeigen, je Weg zehnmal, dazu die Zeit bis zum Ablegen (Aufruf
`/api/gesehen` im Log). Steuern: `dauer_ms` aus S10 und die Zeit von Schritt zu Schritt, je Weg zehnmal.
Bericht an Chief: je Fall «in Ordnung», «gescheitert» oder «nicht geprüft», mit Weg und Uhrzeit, bei «gescheitert» was stattdessen geschah. Keine
Bilder und Texte aus fremden Fenstern. Danach beide Schalter leeren, Testmail, Dateien und Testgespräche löschen, Hülle und Tür beenden.

Am Laptop geprüft (24.12.2026, `steuern/probe/faelle-lauf.cjs` in drei Teilen, nur auf dem unsichtbaren Desktop, eigenes Testfenster).
Echt sind Insel, Host, Helfer, der Schalter, die Fragen, das Lesen des Fensters und das Tippen in sein Feld. Nachgestellt sind Server, Seite
der App und Modell. Ebenso nachgestellt: dass das Fenster vorne ist, und der Druck auf «Senden» (gezählt, nicht gedrückt); beides geht
auf diesem Desktop nicht. Esc kommt als Ereignis des Hooks. Statt den Editor zu öffnen, tippt der Bot in ein Fenster, das schon offen
ist: ein gestartetes Programm käme auf den sichtbaren Bildschirm.
- S1: in Ordnung. Die Frage trägt den Satz zur Cloud, nach «Einschalten» sieht der Bot das Fenster und tippt, das Ja ist gemerkt.
- S2: in Ordnung, keine Frage mehr.
- S3: in Ordnung. Nichts läuft, der Bot bekommt den Satz ohne Text und Bild, keine zweite Frage im selben Zug. Der nächste Zug fragt wieder.
- S4, nur Esc: in Ordnung. Zwischen zwei Schritten läuft der zweite nicht, während einer Frage geht sie weg, ein später Aufruf tut nichts.
- S5, nur Insel und Computer: in Ordnung. Nach 20 Sekunden steht die Frage noch, der Server hörte fünfmal, dass es noch läuft.
- S9 über den Server: in Ordnung. Mit dem Zeichen «fremd» fragt die Insel vor dem Tippen und zeigt den Text; ohne Ja läuft nichts.
- S9 über das Abo: in Ordnung, mit dem echten Zug des Connectors (Relais, Kanal, Zeichen); Claude Code und die App sind nachgestellt.
  Ohne Mail kommt keine Frage, nach der Mail kommt sie, mit Nein und mit Esc läuft nichts, mit Ja läuft es.
- Die Frage im Fenster der Hülle (`pc-frage.js`, vom Schalter in den Einstellungen): in Ordnung. «Nicht jetzt» lässt den Schalter aus, der
  Satz zur Cloud steht nur da, wenn der Server sie anbietet, ohne Antwort ist es ein Nein und das Fenster geht weg.
Gefunden: `setzen` macht das Fenster des Felds aktiv, anders als bisher angenommen. Der Helfer lehnt es darum jetzt selbst ab, wenn das Fenster
nicht vorne ist, wie beim Drücken. Geprüft mit `muster-lauf.cjs`: abgelehnt, im Feld kam nichts an. Die Proben auf dem unsichtbaren Desktop
haben eine Ausnahme (`hinten`), die nur mit fest benannten Fenstern gilt und die die Hülle nie setzt. Die drei Teile oben liefen danach nochmals. Nicht geprüft: das Öffnen einer App, echte Tasten und Klicks, Esc auf der echten Tastatur (alles im Lauf von Z6), S6 und der
Weg mit echtem Server, Modell und echter Mail (Betrieb).

Entscheide (Chief 24.12.2026)
1. Ablage in Zürich, verschlüsselt, Lebensdauer wie der Zug, sonst 20 Minuten. 2. Sitzung nach so einem Zug vergessen.
3. S7 über das offene App-Fenster. 4. Zeigen bei HR und Conto ja, Steuern dort nicht. 5. Zeigen darf vor S7 live gehen.
Bedingungen: Schalter ab Werk aus, live schaltet Chief. Migration nur ergänzend. Kein Client liest die Tabelle, mit Test. Vor dem ersten
Zeigen in der Cloud sagt ein Satz am Ort des bestehenden Hinweises, dass das Gezeigte für diesen Zug an unseren Server und
das Modell geht. Der Zähl-Test der Wege kommt zuerst. Diff an Chief vor jedem Push, der modell-proxy.ts, europa/proxy.ts,
schweiz-agent.ts, deckel.ts oder die neue Route berührt.

SICHTBARE BRÜCHE (24.12.2026; 1 bis 9 sind gebaut, 10 nicht; Bilder in `docs/abnahme/insel-nahtlos/`)
Beurteilt nach dem Code und den Bildern vom unsichtbaren Desktop, nicht nach echtem Gebrauch. Nach Gewicht geordnet.
1. Während der Bot arbeitet, kann man ihn nicht korrigieren. Wer zeigt, spricht oder tippt, sieht das Gesicht nur kurz hüpfen, ohne
   Wort. Vorschlag: «Nein, das andere» hält den laufenden Zug an und geht im selben Gespräch als nächster Satz weiter.
2. Man sieht nicht, was verstanden wurde. Nach dem Sprechen steht «Einen Moment» da, ein Hörfehler fällt erst an der Antwort auf, und
   beim Steuern ist dann schon etwas geschehen. Vorschlag: der eigene Satz steht klein über dem Zug, bis die Antwort fertig ist.
   Gebaut: grau in derselben Zeile über dem Stand, höchstens zwei Zeilen, bis die Antwort zuklappt. Stopp und Gesicht bleiben am Ort.
   Die Wörter schon beim Sprechen zeigen (wie beim Diktat) wäre ein zweiter Schritt: er hängt am Server-Schalter für Live-Text.
3. Die fertige Antwort klappt nach 20 Sekunden zu und ist an der Insel nicht mehr zu holen, nur im Chat. Vorschlag: «Letzte Antwort» in
   der Übersicht, 10 Minuten, nur im Speicher, wie «Letztes Diktat».
   Gebaut: eigene Karte mit «Ansehen», neben laufender Arbeit ein Knopf «Antwort». Solange ein Termin die Karte hat, ist dort kein Platz.
   Beim Abmelden geht sie weg. Eine abgebrochene oder misslungene Antwort wird nicht gemerkt.
4. Die Einstellungen liegen an zwei Orten: «Computer steuern» nur in der App, «Auf etwas zeigen» nur im Blatt «Anpassen». Dazu sieht das
   erste Einschalten zweimal verschieden aus: Fenster der Hülle von der App her, Zeile an der Insel im Zug. Vorschlag: an beiden Orten
   dieselbe Gruppe «Bot am Computer» mit beiden Schaltern und der Geste; das erste Ja immer an der Insel. Die Frage bleibt in
   der Hülle, keine Seite kann sie beantworten.
   Gebaut: dritte Gruppe im Blatt und eigene Gruppe in der App (Brücke v11: `zeigen`, `steuernFragt`). Das Windows-Fenster für das erste
   Einschalten ist weg, die Insel fragt (55 s, Esc oder «Nicht jetzt» ist ein Nein). Läuft gerade ein Zug, kommt die Frage nicht.
   Nach einem Nein oder ohne Antwort bringt eine Seite der App sie frühestens nach 60 s wieder, das Blatt der Insel sofort.
5. Falscher Satz im Reiter «Fragen»: «die Antwort kommt im Chat». Nimmt die Seite Züge an, kommt sie an der Insel. Vorschlag: der Satz
   richtet sich danach. Klein, ohne Risiko.
6. Ist die App-Seite nicht geladen, springt das Chat-Fenster nach vorn; lädt sie mitten im Zug neu, heisst es «Die Antwort steht im
   Chat». Vorschlag: die Insel wartet einige Sekunden auf die Seite und schickt dann, erst danach öffnet sie den Chat.
   Gebaut: höchstens 8 s, nur wenn die Seite lädt, eben geladen hat oder in dieser Sitzung schon Züge nahm. Lädt sie mitten im Zug neu,
   steht «Die Antwort steht im Chat» mit dem Knopf «Im Chat öffnen» da. Die Antwort selbst kommt dann nicht mehr an die Insel.
7. Braucht die Antwort eine Karte, einen Entwurf oder ein Dokument, geht es im Chat weiter, und Listen und Fettes werden an der Insel zu
   blankem Text. Vorschlag: einfache Gliederung an der Insel zeigen; Karten bleiben im Chat, der Knopf öffnet genau diese Stelle.
   Gebaut (`ui/gliederung.js`): Absätze, Titel, Listen, Fettes, Code; Tabellen als Zeilen; immer als Text gesetzt, nie als HTML. Der Knopf
   nennt die Nachricht (`&nachricht=`, gibt es im Web schon für Mitteilungen).
8. Der erste Rahmen beim Zeigen brauchte spürbar lang, wenn der Helfer schlief. Mein Vorschlag war falsch: er startet schon beim
   Drücken. Gemessen ab der Taste: kalt 0,5 bis 0,6 s, warm 0,28 bis 0,30 s, und das ist die Haltezeit selbst (Kurzbefehl: kalt 0,5 s, warm
   0,15 s). Kalt gehen rund 0,16 s an den Start des Prozesses und 0,17 s an das erste Lesen. Gebaut: er bleibt nach dem Zeigen zehn
   Minuten statt einer (rund 30 MB, keine Rechenzeit beim Warten). Das erste Zeigen nach einer Pause bleibt kalt; ganz weg ginge das nur
   mit einem Helfer, der immer läuft.
9. Auf dem zweiten Bildschirm stehen Rahmen und Marken am richtigen Ort, die Insel mit Schritt, Rückfrage und Antwort bleibt aber auf dem
   Hauptbildschirm. Vorschlag: für die Dauer des Zugs kommt sie auf den Bildschirm, auf dem gezeigt wurde.
   Gebaut, geprüft nur mit einem erfundenen zweiten Bildschirm: zwei echte mit verschiedener Skalierung stehen noch aus. Pet und Pille
   bleiben auf dem Hauptbildschirm.
10. Wer fragt, bekommt die Antwort nur als Text. Vorschlag: vorlesen als Schalter, ab Werk aus. Neue Fähigkeit, kein Fehler; zuletzt.
   Gebaut auf dem Zweig insel-vorlesen: Knopf «Vorlesen» an der Antwort, Schalter «Vorlesen» im Blatt unter «Insel», ab Werk aus. Mit
   Schalter liest sie schon mit, während der Bot noch schreibt. Stimme und Dienst sind die der App (`POST /api/voice/tts`). Kein offenes
   Mikrofon beim Vorlesen. Nimmt die App auf (Steno, Gespräch, Sprachnotiz, Diktat), liest sie nichts von selbst und verstummt sofort: die
   Seite meldet es (Brücke v12). Ist Steno in einem Online-Meeting, weiss es die Hülle aus ihrer eigenen Liste. Ohne Meldung liest sie nie von selbst, nur auf den Knopf. Mit echtem Ton noch nicht gehört.
Bleibt, wie es ist: beim Halten der Tasten bricht nur der Rechtsklick ab (Umschalt + Strg + Esc gehört Windows), sonst Rechtsklick oder
Esc. Die Insel schreibt jeweils an, was gilt.
OpenSky: an der Insel ist davon nichts Fremdes zu sehen, das Steuern ist unser eigener Teil und zeigt sich nur über die Insel und die
Marken. In der Cloud steuert das Chat-Fenster weiter nicht (Entscheid Chief, offener Punkt oben).
Reihenfolge (Chief 24.12.2026): 5, 8, 2, 3, dann 1 (Hülle und Web), dann 4, 6, 7, 9; 10 nur nach seinem Wort. Was sich davon
im Gebrauch wirklich als Bruch anfühlt, zeigt erst der echte Lauf.

KORREKTUR «NEIN, DAS ANDERE» (Punkt 1, Plan vom 24.12.2026, Ja von Chief am selben Tag; gebaut in drei Schnitten)
Was die Person erlebt: Der Bot antwortet oder arbeitet. Sie hält Umschalt + Strg rechts (oder drückt Strg+Alt+Z), zeigt und sagt «Nein, das
andere». Der alte Zug hört auf, der neue Satz steht über dem Zug, und es geht im selben Gespräch weiter. Kein neuer Knopf.
Ablauf
- Taste drücken, solange ein Zug läuft: Rahmen und «Ich höre zu» kommen wie sonst. Steuert der Bot gerade, hält er sofort an und macht
  keinen weiteren Schritt. Schreibt er nur, schreibt er im Hintergrund weiter.
- Kommt ein Satz: der alte Zug wird gestoppt, der neue geht an denselben Bot im selben Gespräch.
- Kommt nichts (losgelassen ohne Wort, leeres Feld geschlossen): der alte Zug läuft weiter, als wäre nichts gewesen. Das Steuern wartet
  auf «Weiter», wie heute nach einem Eingriff.
- Esc, Rechtsklick und Stopp behalten eine Bedeutung: alles hört auf, auch der alte Zug.
- Steht eine Rückfrage da («Soll ich das senden?»), gilt die Korrektur als Nein. Nichts wird gesendet.
- Endet der alte Zug, während sie spricht, ist ihr Satz eine gewöhnliche Nachfrage.
Hülle
- `zustand.js`: «zeigt» und «tippt» tragen den laufenden Zug mit (`daneben`). Was von ihm noch kommt, wird dort nachgeführt; beim Satz
  kommen die Wirkungen «stoppen» (alter Zug) und «senden» (neuer), ohne Satz kehrt er zurück. Die Absage mit dem Hüpfen fällt weg.
- `zeigen.js`: der Stopp des alten Zugs darf das neu Gezeigte nicht wegwerfen, heute leert er die Ablage.
- `steuern.js`: ein Halt ohne Ende (`halten`), den der Zeige-Beginn auslöst. `regeln.js` und der Helfer bleiben, wie sie sind.
Web
- `lib/insel/zug.ts`: ein neuer Zug wartet, bis der Stopp des vorigen beim Server angekommen und dessen Zeile gespeichert ist, höchstens 4 s
  (die Frist gibt es schon). Sonst stünde der neue Satz im Gespräch vor der alten Antwort. Keine neue Methode an der Brücke, keine
  Änderung am Server: er schreibt den Stopp heute schon so in den Verlauf, dass das Modell die abgebrochene Frage nicht mitbeantwortet.
- Eine Seite ohne diese Änderung geht auch, dann kann nur die Reihenfolge im Gespräch vertauscht sein.
Entschieden (Chief, 24.12.2026)
a) Das zuvor Gezeigte darf noch einmal mitgehen, aber nur, wenn die Korrektur den laufenden Zug unterbricht oder direkt auf dessen offene
   Antwort folgt, nur aus dem Speicher der Hülle und nur für diesen einen neuen Zug. Kein zweites Mal ohne neues Zeigen. Der neue Zug gilt
   wie der alte als einer zum Vergessen. Gebaut (`nochmal` in `zeigen.js`): weg nach einmal, bei Stopp, und sobald die Antwort zu ist.
b) Getanes bleibt getan, der neue Zug schaut zuerst neu hin.
Gebaut, und was dabei genauer wurde
- Ihr Satz stoppt den alten Zug und geht als neuer hinaus. Kein Satz: der alte steht wieder da, mit allem, was inzwischen kam. Esc: beide aus.
- Solange sie zeigt, läuft am Computer nichts (`halten`, `loslassen`). War der Bot mitten in einem Schritt, endet der Schritt; sagt sie dann
  nichts, steht «Pausiert, du bist dran» mit «Weiter» da. Zwischen zwei Schritten läuft er von selbst weiter.
- Eine Rückfrage wartet, während sie zeigt (höchstens die 24 s, die sie immer hat). Sagt sie etwas, ist es ein Nein. Sagt sie nichts, kann
  sie noch antworten; hat sie beim Zeigen geklickt, schaut der Bot nach dem Ja zuerst neu hin und fragt nochmals.
- Ein Zug, der im App-Fenster begann, lässt sich so nicht korrigieren: dort bleibt die Absage.
Stopp beim eigenen Abo (behoben 30.12.2026): Hatte der Zug bis zum Stopp nur geschrieben, kannte die Hülle ihn nicht, und er konnte in der
Sekunde danach noch zu steuern beginnen. Jetzt nimmt sie nach so einem Stopp 4 s lang keinen ihr unbekannten Zug vom eigenen Abo an; er
bekommt «gestoppt» und bleibt es. Ausgenommen: ein Zug, der seither neu Gezeigtes abgeholt hat (die Korrektur), und Züge in der Cloud. Der
Kanal des Connectors bleibt, wie er ist. Grenze: Ein anderer Zug, der genau in diesen 4 s zum ersten Mal steuern will, wird auch abgewiesen.
Prüfen: Zustände und Ablage als Test; auf dem unsichtbaren Desktop mit nachgestellter Seite: Korrektur beim Schreiben, beim Steuern, bei
der Rückfrage, ohne Satz, mit Esc, und dass nach dem Beginn des Zeigens kein Schritt mehr läuft. Reihenfolge im Gespräch als Web-Test. Ob
ein echtes Modell die Korrektur richtig versteht, kann erst Betrieb auf Staging zeigen.
Schnitte: 1. Web (klein, allein nützlich, weil auch «Stopp» und gleich neu fragen davon profitiert), eigener Zweig auf 84cd878b9. 2. Hülle
beim Schreiben. 3. Hülle beim Steuern. Je ein Bereich zum Lesen.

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
