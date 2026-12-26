# Store-Seite der iOS-App

Die Store-Seite (App Store, Sprache de-DE) liegt im Repo und läuft mit jeder Version mit.

| Was | Wo |
|---|---|
| Name, Untertitel, Werbetext, Stichwörter, Beschreibung, Links, Notiz an die Prüfung | `store/ios/de-DE/texte.json` |
| Bilder iPhone 6.9 Zoll (1320 × 2868) | `store/ios/de-DE/iphone/*.png` |
| Bilder iPad 13 Zoll (2064 × 2752) | `store/ios/de-DE/ipad/*.png` |
| «Neu in dieser Version» | `release_notes.json` am Stand der Version (Tag `testflight-*` oder `ios-*`) |
| Skript | `.github/scripts/asc-store-seite.mjs` |

Bilder erscheinen in der Reihenfolge der Dateinamen. Grenzen von Apple: Name und Untertitel 30 Zeichen,
Werbetext 170, Stichwörter 100 (Komma ohne Leerzeichen), Beschreibung 4000. Das Skript prüft sie vor dem Lauf.

## Ablauf

1. Texte oder Bilder hier ändern, PR.
2. Workflow **iOS Store-Seite** (`ios-store-seite.yml`) mit `dry_run` zeigt, was sich bei Apple ändern würde;
   mit `dry_run=false` legt er die Version an, falls sie fehlt (gibt es eine andere offene Version, wird sie
   auf die neue Nummer umbenannt), hängt den Build an und schreibt Texte und Bilder. Eingereicht wird dabei nichts.
   Liegt schon eine Version oder Einreichung bei Apple in Prüfung, schreibt das Skript nichts.
3. Workflow **iOS App Store einreichen** (`ios-store-einreichen.yml`) schreibt die Store-Seite im Schritt
   «Store-Seite» noch einmal (ändert nur, was abweicht) und reicht danach ein.

Lokal geht dasselbe mit dem Schlüssel aus `.signing/` (nie ins Repo):

```sh
ASC_KEY_ID=… ASC_ISSUER_ID=… ASC_KEY_PATH=.signing/AuthKey_….p8 \
VERSION=1.0.10 BUILD=1014 NOTIZEN_DATEI=release_notes.json TROCKEN=1 \
node .github/scripts/asc-store-seite.mjs
```

Gleiche Bilder (gleiche MD5-Prüfsumme, gleiche Reihenfolge) lädt das Skript nicht neu. Bildersätze älterer
Grössen derselben Geräteklasse (etwa 6.5 Zoll) leert es, damit Apple überall die neuen Bilder zeigt.
Der Kontakt in den Prüf-Angaben bleibt, wie er in App Store Connect steht. Das Skript setzt die Notiz und, wenn die
Geheimnisse `APP_REVIEW_EMAIL` und `APP_REVIEW_PASSWORT` da sind, die Anmeldung für die Prüfung. Im Log steht davon
nur «ja» oder «nein».

## Schutz gegen einen alten Stand

`store/ios` kommt immer von dem Branch, von dem der Workflow gestartet wurde, nicht aus dem Eingang `ref`. Die erste
Zeile des Schritts «Store-Seite» nennt Branch, Commit und das Datum der letzten Änderung an `store/ios`.

Weicht `store/ios` von der Seite der zuletzt verkauften Version ab (Texte, Notiz oder Bilder, ohne «Neu in dieser
Version»), meldet der Trockenlauf jede Abweichung. Der echte Lauf bricht vor dem ersten Schreiben ab. Ist die Änderung
gewollt, startet man ihn mit `seite_aendern=ja`.

## Einreichung zurückziehen

Workflow **iOS Store-Seite** mit `modus=zurueckziehen` und der Kennung der Einreichung im Eingang `einreichung`.
`dry_run` liest nur. Die erlaubte Kennung steht fest in `.github/scripts/asc-zurueckziehen.mjs`.

## Tests

`node --test .github/scripts/test/*.test.mjs` (kein Netz, erfundene Daten).

## Regeln für die Texte

- Produkt «Space Engine», Firma «SPACE Media». Der Name unter dem Icon (CFBundleDisplayName) ist davon getrennt.
- Du-Form, Schweizer Rechtschreibung (ss), kurze Sätze, keine Gender-Doppelpunkte.
- Nur, was die App auf main heute kann oder was auf space-media-engine.ch steht.
  Nicht ohne Beleg: «Hosting in der Schweiz», «revDSG-konform» (die KI-Option «Standard» geht an Anthropic in die USA).

## Bilder neu aufnehmen

Echte Ansichten der Web-App von `main`, gegen Staging, mit einem Wegwerf-Konto und erfundener Firma,
dunkles Design. iPhone: Ansicht 440 × 856 Punkt bei 3x, darüber 300 Pixel mit einer kurzen Zeile.
iPad: 1032 × 1226 Punkt bei 2x, ebenso. Keine Kunden, keine echten Personen oder Mails.
Stand 1.0.10 (04.12.2026): Team, Chat mit dem SPACE Bot, Heute, Steno mit Protokoll, Postino.
