# Eine Datei an der Insel gehört zu einer Frage (1.0.27)

Auftrag Giannino: «muss einfach besser verknüpft sein mit dem Kontext», «Die Insel hinten die frisst».
Heute sagt die Insel vor dem Loslassen nicht, für wen die Datei ist, und «Im Chat fragen» legt sie in das Feld des gerade offenen Chats.

Stand 31.12.2026: Hülle gebaut und nicht eingeschaltet (`DATEIEN_AN = false` in main.js). Dritte Fassung: Die Zahl in Klammern nennt den Fund des ersten
Gegenlesens (18), «A1» bis «A9» die Auflagen des zweiten. Das Web ist gebaut und angenommen (Zweig `insel-datei`, `aee62f3c95`), noch nicht live.

## Was die Person sieht
1. **Ziehen:** Gesicht und Licht des Bots, «Für Ada», darunter «Loslassen, dann fragst du dazu.», bei mehreren «3 Dateien für Ada». Kennt
   der Browser die Zahl vor dem Loslassen nicht, steht «Dateien für Ada» (15). Wegziehen schliesst, nichts ist geschehen.
2. **Liegt bereit:** die Ansicht «Fragen», die Dateien als Kapseln mit × über dem Feld, Schreibmarke im Feld. Ab vier Dateien zwei und
   «+18 weitere». Gesendet ist nichts. «Mail» in der Zeile der Bots schickt alle Dateien, die da liegen, nie still nur eine (18).
3. **Gesendet:** der Zug wie heute, ihr Satz oben, darunter die Dateien ohne ×. Die Antwort kommt an der Insel.

## Regeln
- **Fortsetzen oder neuer Chat:** wie bei einer Frage ohne Datei (`botFadenOeffnen`, keine zweite Regel).
- **Grenzen:** 20 Dateien pro Frage, 10 MB pro Datei. Darüber «20 von 23 liegen bereit. Mehr gehen nicht pro Frage.» Zu gross, leer oder
  ein Ordner: ein Satz mit dem Namen, die übrigen bleiben. Ordner erkennt `webkitGetAsEntry().isDirectory` (14). Ein zweites Ablegen
  ergänzt bis 20 und ersetzt nichts (16). Der Chat nimmt auf manchen Wegen grössere Dateien, die Insel nicht: Sie hält alles im Speicher.
- **Was der Bot liest:** je Zug höchstens 5 Bilder, 3 PDF und 3 Dokumente direkt (`MODELL_LIEST`), die übrigen kennt er beim Namen und
  liest sie bei Bedarf (16). Das ist die Regel des Chats, die Insel sagt dazu nichts Eigenes.
- **Gelesen wird beim Ablegen, als Momentaufnahme. Kein `webUtils.getPathForFile`, kein `fs` im Hauptprozess (7).** Solange eine Datei
  gelesen wird, steht in ihrer Kapsel «liest», und Enter wartet: Der Satz geht ab, sobald alle da sind. Lässt sich eine nicht lesen, geht
  nichts ab, und ein Satz nennt sie.
- **Womit Dateien mitgehen (11):** nur mit einem Satz aus dem Feld der Insel, das die Dateien zeigt, mit Enter oder dem Pfeil. Das ist der
  Kanal `insel:fragen` und das Feld «Nachfragen» im Zug. Heute sind die Wege schon getrennt: Das Diktat fügt über Strg+V dort ein, wo die
  Person schreibt (`einfuegen`), und sendet nie. Landet es im Feld der Insel, geht es erst mit ihrem Enter ab. «Zeigen» geht über
  `abschicken` und nimmt nie Dateien mit, auch wenn welche liegen; sie bleiben liegen. Ein Diktat für Word berührt die Dateien nie.
- **Läuft ein Zug (9):** Die Insel nimmt Dateien auch dann an, sagt «Liegt für die nächste Frage bereit» und zeigt sie am Feld
  «Nachfragen», sobald es da ist. Der laufende Zug bekommt sie nicht. Heute bricht `dragenter` bei `st.zug` ab, das wird umgebaut.
- **Esc (9):** Das erste Esc stoppt einen laufenden Zug oder schliesst eine fertige Antwort, die Dateien bleiben. Erst ohne Zug nimmt Esc
  sie weg.
- **Verfall (10):** Wartende Dateien sind weg bei ×, Esc ohne Zug und 10 Minuten nach dem Ablegen.
- **Verworfen wird in jedem Zustand (A5):** bei `lock-screen`, `suspend`, Abmelden, 401, anderem Konto oder anderer Firma, `did-navigate`,
  Insel aus, Fenster der Insel weg, Beenden der Hülle. Das gilt auch für Dateien, die schon einem Zug gehören, und für den Satz dazu.
- **Nie auf der Platte, nie im Log (12):** Das gilt für die Hülle bis zum Senden. Danach gelten die Regeln des Chats. Neue Zeilen im
  Protokoll nennen nur Anzahl und Ausgang («3 bereit», «abgegeben», «verfallen»), nie einen Namen.

## Hülle: wer die Dateien hält
Neu `insel/dateien.js` (rein, mit Tests). Den Inhalt hat nur der Hauptprozess, das Fenster der Insel gibt ihn Datei für Datei ab und behält
Name und Grösse (8). Jede Datei bekommt eine zufällige Kennung. Der Hauptprozess prüft Zahl und Grösse selbst nochmals.

**Drei Zustände (2):** *wartend* (am Feld), *zugeteilt* (gehört zu genau einem Zug), *weg*.
- Absenden teilt die Dateien, die am Feld stehen, dem neuen Zug zu.
- Die Hülle behält sie am Zug, bis die Meldung `faden` kommt, dann löscht sie. `faden` heisst: Alle Dateien sind hochgeladen, und der Satz
  steht im Chat.
- **Zurück ans Feld** gehen Satz und Dateien, wenn der Zug vorher scheitert: `ende` mit Fehler, Stopp, `dateiNein`, `seiteWeg` ohne
  Navigation (Absturz der Seite), Ablauf der Frist. Liegen dort inzwischen neue, kommen die alten davor, bis 20; was darüber ist, nennt der
  Satz mit der Zahl. Jeder neue Versuch ist ein neuer Zug mit neuer Nummer.
- **Verwerfen schlägt Zurücklegen (A5).** Was zurückkommt, behält Besitzer und Zeit vom Ablegen und lebt nicht nochmals 10 Minuten (A8). Ist
  die Zeit um oder der Besitzer ein anderer, ist es weg, und die Insel sagt: «Die Dateien liegen nicht mehr bereit. Leg sie nochmals ab.»
- Solange ein Zug läuft, verfallen seine Dateien nicht an der Zeit, nur an der Frist.
- **Frist (10):** 2 Minuten ohne Lebenszeichen der Seite, höchstens 10 Minuten im Ganzen. Dann stoppt die Hülle den Zug und legt zurück.
  Lebenszeichen sind eine geholte Datei und jeder Fortschritt **während** des Hochladens (A8), höchstens einer je Sekunde. (Hart 2 Minuten
  bräche 20 Dateien zu 10 MB bei 5 Mbit/s ab, obwohl alles läuft. Angenommen vom Chief.)

**Kein doppelter Satz (A2).** Zwischen «Satz speichern» und `faden` weiss die Hülle nicht, ob er schon im Chat steht. Darum gilt:
- Die Hülle gibt jeder Frage mit Dateien einen Schlüssel `versuch` (UUID), die Seite speichert den Satz damit. Derselbe Schlüssel ist auf
  dem Server dieselbe Zeile, ein neuer Text ersetzt den alten (`versuchNachziehen`, der Weg von «Nochmals versuchen» im Chat).
- Kommen Satz und Dateien zurück, bleibt der Schlüssel, auch wenn sie den Text ändert. Wählt sie einen anderen Bot, gibt es einen neuen.
  Nach «Neuer Chat» gehört der Schlüssel zum alten Faden: Die Seite führt je Faden einen eigenen und verlässt sich dafür nicht auf den Server.
- Die Seite meldet `speichert`, bevor sie speichert. Ein **Stopp danach** gilt wie heute: Der Satz steht im Chat mit «Gestoppt» und kommt nicht
  zurück. `seiteWeg`, Frist oder Fehler danach legen zurück, mit demselben Schlüssel.
- **Rest:** Stand der Satz schon dort und sie fragt nicht nochmals, bleibt er einmal ohne Antwort im Chat.

**`zugDatei`, wörtlich nach dem Fund (6):** «Prüfung mit `vonAppFenster` (Absender ist mainWindow und Herkunft stimmt), nicht nur
`appSenderOrigin`. Nur wenn `zug === fahrt.zug` und diesem Zug beim Absenden Dateien zugeteilt wurden. Wartende Dateien ohne Zug sind über
keinen Kanal der Seite erreichbar. Kein Argument ausser der Zugnummer, kein Pfad, kein Name als Schlüssel.» Dazu kommt aus Fund 8 der Platz
in der Liste dieses Zugs, `zugDatei(zug, i)`: eine ganze Zahl von 0 bis n−1 bei n Dateien, sonst `null` (A7). Dieselbe Datei darf vor
`faden` nochmals geholt werden, nach `faden` gibt es `null`.

## Firmengrenze (5)
Eine Datei, die in Firma A abgelegt wurde, geht nie an einen Bot von Firma B. Dafür gibt es drei Stellen, jede für sich genügt:
1. **Hülle, von selbst:** Sie beobachtet die Cookies der Sitzung schon heute (`frei.js`) und erkennt ein anderes Konto sofort. Neu liest sie
   auch `sme-firma` (`<Person>.<Firma>`, der Server setzt es mit fast jeder Antwort). Ein anderer Wert als beim Ablegen verwirft alles.
2. **Seite an Hülle:** `zuege(...)` meldet `besitzerJetzt()` (`person|firma`, `lib/konto/wechsel.ts`) und bei jedem Wechsel neu. Die Hülle
   merkt ihn beim Ablegen und vergleicht beim Zuteilen und bei jedem `zugDatei`. Fehlt er, gilt der alte Weg.
   **Die Meldung gilt nur, wenn die Cookies dasselbe sagen** (Konto aus der Sitzung und `sme-firma`, beide müssen da sein). Eine veraltete
   Seite kann den früheren Besitzer so nie zurückholen. Meldet die Seite die neue Firma zuerst, gibt es Dateien, sobald das Cookie folgt.
   Nennt sie einen anderen Besitzer als die Cookies oder niemanden mehr, ist auch die Datei weg, die für den Chat wartet.
   **Nach `grund: 'besitzer'`** gibt es keinen Besitzer, bis die Seite sich wieder meldet: Dass der Server die Person kennt, sagt nicht, wem die
   Seite gehört. Hat sie seit dem Absenden schon einen anderen genannt, gilt dieses neuere Wort.
   **Nach einem 401** gibt es keinen Besitzer, bis die Seite sich meldet oder der Server die Person wieder kennt
   (`GET /api/runs/laufend` gelingt). Dann zählt die letzte Meldung der Seite wieder, wenn sie zu den Cookies passt. Die Hülle fragt die Seite
   dafür nicht: Die Seite meldet jeden Wechsel, eine Antwort wäre dieselbe Meldung. Nach dem Neuladen zählt keine frühere Meldung.
   Ist noch eine Sitzung da, fragt die Insel nach 20 s einmal nach, danach alle 5 Minuten: Ein einzelnes falsches 401 sperrt nicht lange.
   **Gehört wird nur die Seite auf der Adresse, mit deren Sitzung die Insel fragt.** Auf der alten Adresse kann jemand anderes angemeldet sein.
   Nimmt die Seite keine Züge mehr an, bleibt der Besitzer für den laufenden Zug; was sie danach über ihn sagt, zählt weiter.
3. **Seite:** Der Auftrag trägt den Besitzer vom Ablegen. Stimmt er nicht mit `besitzerJetzt()` überein, holt die Seite nichts, speichert
   keinen Satz und meldet `ende` mit `grund: 'besitzer'`. Sie prüft das vor jedem Holen und nochmals vor dem Speichern. Die Hülle verwirft
   dann, statt zurückzulegen (A1).

Wechselt die Firma mitten im Zug, liegt danach nichts von Firma A am Feld, weder Datei noch Satz (A5, eigener Test).

## «Mail» mit allen Dateien (A6)
Heute gibt das Fenster der Insel den Inhalt selbst mit. Neu hat es ihn nicht mehr:
- `insel:mail` trägt `{ an, betreff, text, dateien: [Kennung] }`. Der Hauptprozess nimmt den Inhalt aus seinem Speicher, nur für *wartende*
  Dateien, nach derselben Prüfung des Besitzers, und schickt ihn mit der Sitzung der App an `POST /api/mail/send`. Kein Pfad, nichts auf der
  Platte. Die Seite der App ist nicht beteiligt.
- Eine Kennung, die fehlt oder verfallen ist: Es geht keine Mail hinaus, nie eine mit weniger Dateien als angezeigt.
- Diese Anfrage fasst 4.5 MB, die Dateien als Text sind ein Drittel grösser. Über 3 MB zusammen sagt die Insel es, sobald sie
  «Mail» wählt: «Zu gross für die Mail von hier.», mit dem Knopf «Im Chat senden». Er führt zurück ans Feld, die Dateien liegen dort noch, und
  der Bot kann sie nach dem Hochladen selbst verschicken.
- **Wie die Grenze später fällt:** Die Datei geht zuerst hoch, wie bei einer Frage, und die Mail nennt nur den Verweis darauf. Der Server hängt
  sie selbst an. Diesen Weg gibt es für die Mails des Bots schon (`lib/mail/anhang-ref.ts`, `alsMailAnhaenge`); `/api/mail/send` müsste
  Verweise annehmen. Das ist ein eigener Schritt nach 1.0.27.
- Erst nach dem Ja des Servers sind die Dateien weg. Der alte Weg mit einer Datei bleibt, wie er ist (17).

## Neue Hülle, ältere oder ladende Seite (3)
- **Reihenfolge:** Das Web ist zuerst live, dann kommt die Hülle.
- Meldet sich die Seite neu an und nennt keinen Besitzer (oder kann keine Dateien), verwirft die Hülle alles: Sie weiss nicht mehr, wem es gehört.
- Das Merkmal `dateien` gilt nur, solange die Seite Züge nimmt. Es fällt mit `zugSeiteWeg` weg und wird nicht gemerkt.
- Entschieden wird beim Zustellen (`seite.zug`, `seiteDa`), nicht in `anDenBot`. Lädt die Seite gerade, wartet der Zug wie heute bis 8 s.
- Kann die Seite dann keine Dateien, zeigt die Insel die heutige Datei-Ansicht mit einer Datei und sendet keinen Satz selbst. Ihr Satz
  bleibt im Feld der Insel, ein Satz sagt, dass hier eine Datei aufs Mal geht, die übrigen bleiben liegen.
- Mit Dateien geht nie ein Zug über `/chat?sagen=1`: Dort ginge der Satz ohne sie hinaus.
- **Auch der alte Weg hat die Firmengrenze**, mit und ohne Schalter: Die Datei für den Chat holt nur die Seite des App-Fensters, einmal, innert
  2 Minuten und nur bei gleichem Konto und gleicher Firma (Cookies der Sitzung), nie abgemeldet und nie nach einem 401. Mit Schalter gilt dazu
  dieselbe Regel wie für die Dateien: Die Seite muss denselben Besitzer nennen. Der Chat fragt beim Laden, bevor die Seite sich gemeldet hat,
  darum wartet die Antwort auf diese Meldung, höchstens 8 s. Danach ist sie weg, auch ungeholt. Fällt sie vorher weg
  (401, Abmelden, Wechsel), sagt es die Insel, auch mit Schalter aus, aber nie über einen Zug oder über ein Feld, in dem sie gerade ist, und nach 30 s gar nicht mehr.
- **Schalter aus = 1.0.27, auch im Aussehen** (`data-dateien` an der Seite). `datei-aus-lauf.cjs` vergleicht beide Seiten Schritt für Schritt.
- **Den alten Weg nicht abräumen (17):** `spaceInselDatei` v1, `insel:datei-chat` und `desktopDateiNehmen` bleiben. Auf ihm verspricht das
  Ziehen nicht mehr, dass die Person an der Insel fragt.
- Ältere Hülle, neue Seite: `zugDatei` fehlt, der Auftrag hat keine Dateien, nichts ändert sich.

## Brücke v13
| Richtung | Neu |
|---|---|
| Seite → Hülle | `zuege({ zug, stopp, dateien: true, besitzer, dateienWeg })`, `besitzerMelden(besitzer)` bei jedem Wechsel |
| Auftrag | `dateien: [{ name, type, size }]`, `besitzer`, `versuch`. Nie Inhalt, nie Pfad |
| Seite → Hülle | `zugDatei(zug, i)` → `{ name, type, daten, kennung }` oder `null` |
| Hülle → Seite | `dateienWeg(kennungen)`: Diese Dateien fragt niemand mehr, die Seite räumt auf (A9) |
| Meldung | `{ art: 'dateiNein', name, satz, i }`: Diese Datei nimmt der Chat nicht (4) |
| Meldung | `{ art: 'laedt', i }`: Lebenszeichen, auch während einer Datei (A8) |
| Meldung | `{ art: 'speichert' }`: ab jetzt kann der Satz im Chat stehen (A2) |
| Meldung | `{ art: 'ende', …, grund: 'besitzer' }`: verwerfen statt zurücklegen (A1). Ohne `grund` wie bisher |

**Format (A1):** `daten` ist ein `ArrayBuffer`, genau so lang wie `size`, eine Kopie und kein `Buffer` von Node. `name` ist der Name ohne Ordner,
höchstens 200 Zeichen. `type` ist der Typ des Browsers und darf leer sein; was die Datei ist, entscheidet die Seite. `kennung` ist eine UUID, sie
bleibt über mehrere Züge gleich. `besitzer` ist `person|firma`, die Hülle vergleicht ihn nur.

`dateiNein` (4): Die Seite prüft **alle** Dateien, bevor sie etwas hochlädt oder den Satz speichert: Art und Grösse (`chatDateiArt`,
`dateiAblehnung` mit `AUSFUEHRBAR` samt `lnk`) und `istProgramm` (die ersten Bytes). Bei einem Nein sendet sie nichts und meldet jede
abgelehnte Datei. Die Insel nimmt diese Kapseln weg und zeigt den Satz, Frage und übrige Dateien bleiben. Es gibt keine zweite Typenliste in der
Hülle. **Lehnt erst der Server eine Datei ab** (Inhalt passt nicht zur Art, Ordner voll), meldet die Seite ebenso `dateiNein` mit seinem Satz
und dem Namen (A9). Als Ablehnung zählt nur ein Satz des Ordners oder 400, 413 und 415; bei allem anderen (Netz, 500) bleibt die Datei am Feld.

## Web
**Zuerst der Sendeweg (1).** Heute steckt er in `ChatWorkspace.tsx`, `chatAnhangLesen` liest nur. `fensterAnfrage` allein meldet über 3 MB
`FENSTER_ZU_GROSS`. Neu `lib/chat/anhaenge-senden.ts`:

`anhaengeSenden({ faden, dateien, zugang, platz, signal, fortschritt, direktFortschritt, nein, … })` → `{ gestoppt, dateien, … }`, je Datei der Weg
(`ordner`, `direkt`, `bild`, `anfrage`, `nein`) und ihre Zeile

Darin steht, was heute an drei Stellen im Chat steht, mit denselben Entscheiden: «Mein Ordner/eingang/» (`fuerOrdner`, `inOrdnerEingang`),
Aufteilen ab 3 MB (`anhaengeAufteilen`), `dateiDirektHochladen` über `uploadSchlange`, Bilder über `/api/chat/upload`, die Zeilen für die
Nachricht und `toChatAttachments` für den Rest. Texte im Feld, Entwurf und Leiste bleiben im Chat. `ChatWorkspace` und `zug.ts` rufen beide
die eine Funktion. Der Umzug ist ein eigener Commit ohne Änderung am Verhalten, die vorhandenen Tests des Chats bleiben dabei unverändert grün.

**Nie alle Dateien zugleich in der Seite (A3).** Das regelt `lib/insel/zug-dateien.ts` vor dem gemeinsamen Weg:
1. *Prüfen:* eine Datei nach der anderen holen, Art, Grösse und erste Bytes ansehen, loslassen.
2. *Hochladen:* in Paketen bis 12 MB nochmals holen, hochladen, loslassen. Zwei grosse Dateien liegen nie zugleich in der Seite, kleine gehen
   zusammen; dazu kommen die höchstens 3 MB, die in der Anfrage selbst mitgehen. Bilder werden beim Holen verkleinert.

**Der Zug mit Dateien** (`zug.ts`): Besitzer → alle prüfen (`dateiNein`) → Faden öffnen → `anhaengeSenden` → Besitzer → `speichert` → Satz mit
Zeilen und `versuch` speichern → `faden` → Anfrage. Scheitert ein Upload, geht an der Insel nichts ab. (Der Chat sendet dann ohne diese Datei;
an der Insel käme so eine Antwort ohne sie. Angenommen vom Chief.)

**Fortschritt während einer Datei (A8).** `dateiDirektHochladen` nimmt neu `fortschritt` und `signal`. Mit ihnen geht die Datei über den
fortsetzbaren Weg, den «Dateien» schon benutzt (`fortsetzbarHochladen`); er meldet Bytes und lässt sich stoppen. Der Chat ruft es wie bisher
ohne beide. Der Speicher der Chat-Dateien nimmt diesen Weg an, mit demselben signierten Zugang; über 25 MB antwortet er mit 413 (von Betrieb auf
Staging gemessen, 31.12.2026). Die Prüfung auf 10 MB vor dem Upload bleibt. Durch die App selbst ist es noch nicht gemessen.

**Der Faden (A4).** `botFadenOeffnen` gibt den einen laufenden Faden dieses Bots, auch beim zweiten Versuch. Ein leerer ist keiner zu viel: Er
ist der Faden, den der Bot ohnehin hat, und die nächste Frage nimmt ihn. Geöffnet wird erst, wenn alle Dateien geprüft sind.

**Nichts doppelt beim zweiten Versuch (2, A4).** So ist es heute:
- Direkter Upload: Der Server erkennt gleichen Namen und gleichen Inhalt im selben Faden (`uploadAbschliessen`, `sha256`).
- «Mein Ordner/eingang/»: Der Browser merkt sich das `File`-Objekt. Die Insel gibt beim zweiten Mal ein neues, der Ordner bekäme «… (2)».
- Bilder: Jeder Versuch legt ein neues ab.

Darum merkt sich die Seite je Kennung, was schon wo liegt (Zeile, Weg, Faden; nie Inhalt, höchstens 40 Einträge):
- Bilder gehören der Person: Der Eintrag gilt auch in einem anderen Faden.
- «Mein Ordner» und der direkte Upload gelten nur im selben Faden. In einem anderen («Neuer Chat», anderer Bot) geht die Datei neu hinauf, und die
  alte Kopie kommt in den Papierkorb. Ob der neue Faden denselben Ort hat, weiss nur der Server; so braucht es keine Frage an ihn.
- Eine Datei, die schon vorher im Chat lag (der Server nennt ihre alte Kennung), wird nie weggeräumt.

**Aufräumen nach einem gescheiterten Zug (A9).** Solange die Dateien am Feld liegen, bleibt das Hochgeladene für den nächsten Versuch. Nimmt die
Person sie weg oder verfallen sie, meldet die Hülle `dateienWeg`, und die Seite legt sie in den Papierkorb: im Faden über `DELETE
/api/chat/dateien/[id]`, sonst sähe der Bot dort später eine Datei, zu der niemand gefragt hat; in «eingang/» über den Weg der Seite «Dateien».
Ab `speichert` kann ihr Satz im Chat die Dateien nennen, darum bleiben sie dann liegen, auch wenn der Zug danach scheitert.
In «Mein Ordner» räumt sie nur auf, was direkt in «eingang/» liegt, nie in «HR/».
Bei anderem Konto oder anderer Firma räumt niemand auf, denn die Seite gehört dann schon zur neuen Sitzung.
**Reste, hingenommen:** Nach einem Neuladen kann in «eingang/» eine Kopie liegen. Ein Bild ohne Nachricht bleibt in der Ablage der Bilder, dafür
gibt es keinen Weg zum Löschen. Beides sieht nur die Person selbst. Scheitert ein Versuch im Faden des HR-Bots, bleibt die Datei in «HR/» liegen
(vom Chief angenommen, kommt in die Liste für Codex beim Release).

**Vertraulich und «Nur Schweiz» (13):** Alle Entscheide bleiben, wo sie sind: `zugangBeimSenden` im Browser, `ordnerEingangOffen` und
`dateiSchreibrecht` auf dem Server, je Faden. Keine neue Route, keine Migration, kein neuer Dienst.

## Die vier offenen Fragen
1. **Löst der Firmenwechsel eine Navigation aus? Ja.** `lib/konto/wechsel.ts` lädt bei anderer Person **oder** anderer Firma das ganze
   Dokument neu, die Hülle sieht `did-navigate`. Verschiebt ein Admin die Person, bleibt das Token bis zu einer Stunde alt; dafür setzt der
   Server `sme-firma`. Darum liest die Hülle dieses Cookie selbst.
2. **Kann der Faden eines Bots vertraulich sein? Ja.** Ein Zug, der HR- oder Finanzdaten las, markiert ihn (`fadenMarkieren`), und die
   Marke bleibt. Eine Datei nimmt dann den eigenen Weg des Chats statt «Mein Ordner»; beim HR-Bot mit Recht geht sie nach «HR/». Das
   entscheidet der Server am Faden, die Insel bekommt keine eigene Regel.
3. **Sentry im Web:** Jedes Ereignis geht durch `scrubEvent`: ohne Text der Anfrage, ohne Konsole, der Text eines Fehlers nur als Klasse und
   fester Satz. Bildschirmaufnahmen sind nicht eingebaut. Ein Name kommt nur durch, wenn unser Code ihn mit `festerText` freigibt; der neue
   Weg tut das nicht, und ein Test hält es fest.
4. **Löst Chromium unter Windows eine `.lnk` auf? Nein,** beim Ziehen nimmt es die Pfade aus `CF_HDROP` mit `DragQueryFile` und folgt keiner
   Verknüpfung (gelesen im Quelltext, `clipboard_util_win.cc`, noch nicht mit der Maus geprüft). Die Insel bekommt also «Name.lnk» als kleine
   Datei, auch wenn das Ziel ein Ordner ist, und der Chat lehnt sie ab (`dateiNein`). Käme doch das Ziel an, gälten dessen Art und Grösse.
   Die Probe prüft `.lnk` auf Datei, Ordner und `.exe` (14), der Lauf mit echter Maus bestätigt es.

## Tests, jeder vorher rot
**Hülle** (`insel/dateien.test.js`, Probe `steuern/probe/datei-lauf.cjs` auf dem unsichtbaren Desktop):
- `zugDatei` von fremdem Absender, falscher Herkunft oder anderem Fenster: `null`. Falsche Zugnummer, Platz −1, n und 0.5: `null`. Nach `faden`:
  `null`. Wartende Dateien: über keinen Kanal der Seite abholbar.
- Der Auftrag trägt nur Name, Art, Grösse und Besitzer.
- Verfall nach 10 Minuten. Verworfen, je einmal *wartend* und *zugeteilt*: `lock-screen`, `suspend`, 401, anderes Konto, **andere Firma**
  (Cookie, Meldung der Seite und `grund: 'besitzer'` je einzeln), `did-navigate`, Insel aus, Fenster weg, Beenden.
- **Firmenwechsel mitten im Zug, danach Fehler, Stopp und Frist: Am Feld liegt nichts von Firma A.**
- Zurückgelegtes behält Besitzer und Zeit: 9 Minuten alt, Zug scheitert, nach einer weiteren Minute ist es weg.
- `seiteWeg`, Frist und Fehler nach `speichert`: zurück mit demselben `versuch`. Stopp nach `speichert`: nichts kommt zurück. Anderer Bot: neuer Schlüssel.
- Ein laufender Zug bekommt später abgelegte Dateien nicht. Esc bei laufendem Zug lässt sie liegen, das zweite nimmt sie weg.
- Die 21. Datei, eine mit 10 MB + 1 Byte zwischen kleinen, ein Ordner, eine leere Datei, `.lnk` auf Datei, Ordner und `.exe`.
- Scheitern, Stopp und `seiteWeg` vor `faden` legen Satz und Dateien zurück. Die Frist mit und ohne
  Lebenszeichen, auch eine einzige Datei, die 3 Minuten lang Fortschritt meldet.
- `dateiNein` nimmt nur diese Datei weg. Senden, während gelesen wird, wartet.
- «Zeigen» und ein Diktat in ein anderes Programm nehmen nie Dateien mit.
- Eine Seite ohne `dateien` nimmt den alten Weg und sendet keinen Satz. Das Merkmal ist weg nach `zugSeiteWeg`.
- Kein Dateiname im Log: Der Test liest die Ausgabe des ganzen Laufs mit. Nichts davon auf der Platte.
- «Mail»: alle Dateien aus dem Speicher; fremde oder verfallene Kennung, anderer Besitzer und mehr als 3 MB senden nichts.

**Web** (Jest):
- Ein Zug mit 4 MB geht durch und nimmt den direkten Upload.
- Eine abgelehnte Art und ein umbenanntes Programm: nichts gesendet, nichts hochgeladen, `dateiNein` mit Name und Satz.
- Der Satz wird erst nach den Uploads gespeichert. Stopp während des Uploads: kein Satz, keine Anfrage.
- Zweiter Versuch: keine zweite Datei, kein zweites Bild, kein «(2)» in «eingang/», auch nach «Neuer Chat». **Fehler zwischen Speichern und
  `faden`: nach dem zweiten Versuch steht der Satz einmal im Chat.**
- 20 Dateien zu 10 MB: nie zwei davon zugleich gehalten, kleine gehen zusammen (der Test zählt geholte und losgelassene).
- `dateienWeg` legt das Hochgeladene in den Papierkorb. Eine Ablehnung des Servers nennt die Datei.
- Der Chat ruft `dateiDirektHochladen` weiter ohne Fortschritt.
- Anderer Besitzer, vor dem Holen und erst vor dem Speichern: nichts gesendet, `grund: 'besitzer'`. **Datei aus Firma A nie an den Bot von Firma B.**
- Konto «Nur Schweiz» und markierter Faden: dieselben Aufrufe wie aus dem Chat.
- Brücke ohne `zugDatei`: unverändert. Kein Name in einem Ereignis für Sentry.

## Scheiben
1. Hülle: Ansicht und Bilder. **Fertig.**
2. Hülle: `insel/dateien.js`, `insel/app-seite.js`, Brücke v13, Firmengrenze, Verfall, alter Weg, Tests und Probe. **Gebaut, nicht eingeschaltet.** Diff an Chief.
3. Web, Zweig `insel-datei` von `origin/dev`: zuerst der Umzug des Sendewegs als eigener Commit, dann der Zug mit Dateien. Diff an Chief vor dem Push.
4. Beides zusammen, von Betrieb auf Staging, auch mit verstecktem App-Fenster (Bilder verkleinern im Hintergrund). Web live, danach
   die Hülle. Vor dem Einschalten der Hülle: `.lnk` mit echter Maus, nur mit dem Ja der Person.
