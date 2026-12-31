# Eine Datei an der Insel gehört zu einer Frage (1.0.27)

Auftrag Giannino: «muss einfach besser verknüpft sein mit dem Kontext», «Die Insel hinten die frisst».
Heute sagt die Insel vor dem Loslassen nicht, für wen die Datei ist, und «Im Chat fragen» legt sie in das Feld des gerade offenen Chats.

Stand 31.12.2026: Bilder abgenommen, Ansicht gebaut und nicht eingeschaltet. Zweite Fassung nach dem Gegenlesen (18 Funde). Die Zahl in
Klammern nennt den Fund. Das Web beginnt nach dem Ja des Chiefs zu dieser Fassung.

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
- **Verfall (10):** Wartende Dateien sind weg bei ×, Esc ohne Zug, 10 Minuten ohne Frage, `lock-screen`, `suspend`, Abmelden, 401,
  anderem Konto oder anderer Firma, `did-navigate`, Insel aus, Fenster der Insel weg, Beenden der Hülle.
- **Nie auf der Platte, nie im Log (12):** Das gilt für die Hülle bis zum Senden. Danach gelten die Regeln des Chats. Neue Zeilen im
  Protokoll nennen nur Anzahl und Ausgang («3 bereit», «abgegeben», «verfallen»), nie einen Namen.

## Hülle: wer die Dateien hält
Neu `insel/dateien.js` (rein, mit Tests). Den Inhalt hat nur der Hauptprozess, das Fenster der Insel gibt ihn Datei für Datei ab und behält
Name und Grösse (8). Jede Datei bekommt eine zufällige Kennung. Der Hauptprozess prüft Zahl und Grösse selbst nochmals.

**Drei Zustände (2):** *wartend* (am Feld), *zugeteilt* (gehört zu genau einem Zug), *weg*.
- Absenden teilt die Dateien, die am Feld stehen, dem neuen Zug zu.
- Die Hülle behält sie am Zug, bis die Meldung `faden` kommt, dann löscht sie. `faden` heisst: Alle Dateien sind geholt und hochgeladen, und
  der Satz steht im Chat.
- Bei `ende` mit Fehler vor `faden`, bei Stopp vor `faden`, bei `dateiNein` und bei `seiteWeg` gehen Satz und Dateien zurück ans Feld.
  Liegen dort inzwischen neue, kommen die alten davor, bis 20; was darüber ist, nennt der Satz mit der Zahl. Jeder neue Versuch ist ein
  neuer Zug mit neuer Nummer.
- **Frist (10):** 2 Minuten ohne Lebenszeichen der Seite (eine geholte Datei oder `hochgeladen`), höchstens 10 Minuten im Ganzen. Dann stoppt
  die Hülle den Zug und legt alles zurück. *Abweichung vom Fund:* Eine harte Frist von 2 Minuten bräche 20 Dateien zu 10 MB auf einer
  Leitung mit 5 Mbit/s ab (rund 5½ Minuten), obwohl alles gut läuft.

**`zugDatei`, wörtlich nach dem Fund (6):** «Prüfung mit `vonAppFenster` (Absender ist mainWindow und Herkunft stimmt), nicht nur
`appSenderOrigin`. Nur wenn `zug === fahrt.zug` und diesem Zug beim Absenden Dateien zugeteilt wurden. Wartende Dateien ohne Zug sind über
keinen Kanal der Seite erreichbar. Kein Argument ausser der Zugnummer, kein Pfad, kein Name als Schlüssel.» Dazu kommt aus Fund 8 der Platz
in der Liste dieses Zugs, `zugDatei(zug, i)`: eine ganze Zahl von 0 bis zur Zahl seiner Dateien, sonst `null`. Dieselbe Datei darf vor
`faden` nochmals geholt werden, nach `faden` gibt es `null`.

## Firmengrenze (5)
Eine Datei, die in Firma A abgelegt wurde, geht nie an einen Bot von Firma B. Dafür gibt es drei Stellen, jede für sich genügt:
1. **Hülle, von selbst:** Sie beobachtet die Cookies der Sitzung schon heute (`frei.js`) und erkennt ein anderes Konto sofort. Neu liest sie
   auch `sme-firma` (`<Person>.<Firma>`, der Server setzt es mit fast jeder Antwort). Ein anderer Wert als beim Ablegen verwirft alles.
2. **Seite an Hülle:** `zuege(...)` meldet `besitzerJetzt()` (`person|firma`, `lib/konto/wechsel.ts`) und bei jedem Wechsel neu. Die Hülle
   merkt ihn beim Ablegen und vergleicht beim Zuteilen und bei jedem `zugDatei`. Fehlt er, gilt der alte Weg.
3. **Seite:** Der Auftrag trägt den Besitzer vom Ablegen. Stimmt er nicht mit `besitzerJetzt()` überein, holt die Seite nichts, speichert
   keinen Satz und meldet `ende` mit Fehler. Die Hülle verwirft dann, statt zurückzulegen.

## Neue Hülle, ältere oder ladende Seite (3)
- **Reihenfolge:** Das Web ist zuerst live, dann kommt die Hülle.
- Das Merkmal `dateien` gilt nur, solange die Seite Züge nimmt. Es fällt mit `zugSeiteWeg` weg und wird nicht gemerkt.
- Entschieden wird beim Zustellen (`seite.zug`, `seiteDa`), nicht in `anDenBot`. Lädt die Seite gerade, wartet der Zug wie heute bis 8 s.
- Kann die Seite dann keine Dateien, zeigt die Insel die heutige Datei-Ansicht mit einer Datei und sendet keinen Satz selbst. Ihr Satz
  bleibt im Feld der Insel, ein Satz sagt, dass hier eine Datei aufs Mal geht, die übrigen bleiben liegen.
- Mit Dateien geht nie ein Zug über `/chat?sagen=1`: Dort ginge der Satz ohne sie hinaus.
- **Den alten Weg nicht abräumen (17):** `spaceInselDatei` v1, `insel:datei-chat` und `desktopDateiNehmen` bleiben. Auf ihm verspricht das
  Ziehen nicht mehr, dass die Person an der Insel fragt.
- Ältere Hülle, neue Seite: `zugDatei` fehlt, der Auftrag hat keine Dateien, nichts ändert sich.

## Brücke v13
| Richtung | Neu |
|---|---|
| Seite → Hülle | `zuege({ zug, stopp, dateien: true, besitzer })`, `besitzerMelden(besitzer)` bei jedem Wechsel |
| Auftrag | `dateien: [{ name, type, size }]`, `besitzer`. Nie Inhalt, nie Pfad, nie Kennung für andere Kanäle |
| Seite → Hülle | `zugDatei(zug, i)` → `{ name, type, daten, kennung }` oder `null` |
| Meldung | `{ art: 'dateiNein', name, satz, i }`: Diese Datei nimmt der Chat nicht (4) |
| Meldung | `{ art: 'hochgeladen', i }`: Lebenszeichen für die Frist |

`dateiNein` (4): Die Seite prüft **alle** Dateien, bevor sie etwas hochlädt oder den Satz speichert: `chatAnhangLesen` (Art, Grösse),
`dateiAblehnung` (`AUSFUEHRBAR` samt `lnk`) und `istProgramm` (die ersten Bytes). Bei einem Nein sendet sie nichts und meldet jede abgelehnte
Datei. Die Insel nimmt diese Kapseln weg und zeigt den Satz, Frage und übrige Dateien bleiben. Es gibt keine zweite Typenliste in der Hülle.

## Web
**Zuerst der Sendeweg (1).** Heute steckt er in `ChatWorkspace.tsx`, `chatAnhangLesen` liest nur. `fensterAnfrage` allein meldet über 3 MB
`FENSTER_ZU_GROSS`. Neu `lib/chat/anhaenge-senden.ts`:

`anhaengeSenden({ faden, dateien, zugang, signal, fortschritt, schonDa })` → `{ zeilen, anfrage, gescheitert, hinweise }`

Darin steht, was heute an drei Stellen im Chat steht, in derselben Reihenfolge und mit denselben Entscheiden: «Mein Ordner/eingang/»
(`fuerOrdner`, `inOrdnerEingang`), Aufteilen ab 3 MB (`anhaengeAufteilen`), `dateiDirektHochladen` über `uploadSchlange`, Bilder über
`/api/chat/upload`, die Zeilen für die Nachricht und `toChatAttachments` für den Rest. Texte im Feld, Entwurf und Leiste bleiben im Chat.
`ChatWorkspace` und `zug.ts` rufen beide die eine Funktion. Der Umzug ist ein eigener Commit ohne Änderung am Verhalten, die vorhandenen
Tests des Chats bleiben dabei unverändert grün.

**Der Zug mit Dateien** (`zug.ts`): Besitzer prüfen → Dateien nacheinander holen → alle prüfen (`dateiNein`) → Faden öffnen →
`anhaengeSenden` → Satz mit den Zeilen speichern → `faden` melden → Anfrage. Der Satz wird also erst nach den Uploads gespeichert.
Scheitert ein Upload, geht an der Insel nichts ab. Der Chat sendet dann ohne diese Datei; an der Insel käme so eine Antwort ohne sie.

**Nichts doppelt beim zweiten Versuch (2).** So ist es heute:
- Direkter Upload: Der Server erkennt gleichen Namen und gleichen Inhalt im selben Faden und legt keine zweite Datei an
  (`uploadAbschliessen`, `sha256`).
- «Mein Ordner/eingang/»: Der Browser merkt sich das `File`-Objekt. Die Insel gibt beim zweiten Mal ein neues, der Ordner bekäme «… (2)».
- Bilder: Jeder Versuch legt ein neues ab.

Darum merkt sich die Seite je Faden und Kennung der Hülle die fertige Zeile (`schonDa`, nur Text, höchstens 40 Einträge) und lädt nicht nochmals
hoch. Eine Datei ohne Satz steht nicht im Faden, erst die Nachricht nennt sie. **Rest:** Lädt die Seite zwischen den Versuchen neu, kann in
«eingang/» eine zweite Kopie liegen.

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
- `zugDatei` von fremdem Absender, falscher Herkunft oder anderem Fenster: `null`. Falsche Zugnummer, falscher Platz: `null`. Nach `faden`:
  `null`. Wartende Dateien: über keinen Kanal der Seite abholbar.
- Der Auftrag trägt nur Name, Art, Grösse und Besitzer.
- Verfall: 10 Minuten, `lock-screen`, `suspend`, 401, anderes Konto, **andere Firma** (Cookie und Meldung der Seite je einzeln),
  `did-navigate`, Insel aus, Fenster weg, Beenden.
- Ein laufender Zug bekommt später abgelegte Dateien nicht. Esc bei laufendem Zug lässt sie liegen, das zweite nimmt sie weg.
- Die 21. Datei, eine mit 10 MB + 1 Byte zwischen kleinen, ein Ordner, eine leere Datei, `.lnk` auf Datei, Ordner und `.exe`.
- Scheitern, Stopp und `seiteWeg` vor `faden` legen Satz und Dateien zurück. Die Frist mit und ohne Lebenszeichen.
- `dateiNein` nimmt nur diese Datei weg. Senden, während gelesen wird, wartet.
- «Zeigen» und ein Diktat in ein anderes Programm nehmen nie Dateien mit.
- Eine Seite ohne `dateien` nimmt den alten Weg und sendet keinen Satz. Das Merkmal ist weg nach `zugSeiteWeg`.
- Kein Dateiname im Log: Der Test liest die Ausgabe des ganzen Laufs mit. Nichts davon auf der Platte.
- «Mail» trägt alle Dateien.

**Web** (Jest):
- Ein Zug mit 4 MB geht durch und nimmt den direkten Upload.
- Eine abgelehnte Art und ein umbenanntes Programm: nichts gesendet, nichts hochgeladen, `dateiNein` mit Name und Satz.
- Der Satz wird erst nach den Uploads gespeichert. Stopp während des Uploads: kein Satz, keine Anfrage.
- Zweiter Versuch: keine zweite Datei, kein zweites Bild, kein «(2)» in «eingang/».
- Anderer Besitzer: nichts geholt, nichts gesendet. **Datei aus Firma A nie an den Bot von Firma B.**
- Konto «Nur Schweiz» und markierter Faden: dieselben Aufrufe wie aus dem Chat.
- Brücke ohne `zugDatei`: unverändert. Kein Name in einem Ereignis für Sentry.

## Scheiben
1. Hülle: Ansicht und Bilder. **Fertig, nicht eingeschaltet** (`dateienHier` setzt niemand).
2. Hülle: `insel/dateien.js`, Brücke v13, Firmengrenze, Verfall, alter Weg, Tests und Probe. Diff an Chief.
3. Web, Zweig `insel-datei` von `origin/dev`: zuerst der Umzug des Sendewegs als eigener Commit, dann der Zug mit Dateien. Diff an Chief vor dem Push.
4. Beides zusammen, von Betrieb auf Staging, auch mit verstecktem App-Fenster (Bilder verkleinern im Hintergrund). Web live, danach die Hülle.
