# SPACE Media Desktop & Mobile

## What

Native Hüllen für die SPACE Media Web-App. Alle vier Builds laden dieselbe live laufende Vercel-App
(`https://app.space-media.ch`, Custom Domain des Vercel-Projekts; die alte `space-media-app.vercel.app` bleibt
parallel erreichbar, weil installierte Store-Apps sie fest laden) — hier liegt **keine** App-Logik, nur die Shell.
Änderungen an der Web-App sind sofort in allen Builds sichtbar; ein neuer Shell-Build ist nur nötig für
Fensterverhalten, Icons, Notifications, Auto-Update oder Capacitor-Konfiguration.

**Stack:** Electron 44 + electron-builder 26 + electron-updater 6 (Desktop) · Capacitor 8 (iOS/Android)
**CI:** GitHub Actions (Desktop) · Codemagic (Mobile)
**Sprache:** UI + Store-Texte auf Deutsch, Code + Comments auf Englisch

## Structure

```
main.js            → Electron Main: BrowserWindow (frameless), Auto-Updater, Taskbar-Badge-IPC,
                     GPU-Flags, Windows-Titlebar: Ziel-Theme per IPC (data-theme / theme-color) sofort,
                     ein capturePage nach dem Theme-Guss (≈1250 ms) + bei Fokus/Load/Route; kein 10-s-Tick
preload.js         → Drag-Region (body::after, 40 px), Badge-Observer (rAF-gedrosselt), Titlebar-Theme-IPC
                     (data-theme / data-hintergrund / data-brand → titlebar-theme),
                     window.__electronRestart, window.spaceConnector («Eigenes Claude-Abo»), window.spaceDateien (PC-Ordner)
insel/             → Die Insel (Desktop, Windows): SPACE oben am Bildschirmrand, auch wenn das App-Fenster zu ist —
                     Verhalten nach Coucou für Windows (MIT-Code, Louis Raillé; Figur, Icons, Töne sind UNSERE: SPACE-Helm
                     mit LED-Augen). insel.js = Main (zwei Fenster, Cursor-Poll, globaler Hook, Einfügen, App-API über die
                     App-Session), regeln.js = rein + Tests (Diktat-Taste, Lagen, Multipart), preload.js = window.spaceInsel,
                     ui/ = lokale Seiten (insel.html/-ui.js/.css, pille.html/-ui.js/.css, gesicht.js, symbole.js, klang.js);
                     ui/koepfe/kopf-<px>.png = der echte Helm der App-Bots mit leerem Visier (Higgsfield, 27.10.2026),
                     gesicht.js zeichnet darauf Augen und Visierrand in der Farbe des Bots (Geometrie KOPF);
                     pet.js = SPACE Pet (Main: Fenster unten rechts, Ziehen, Verstecken, Zähler, Wurf), ui/pet.html/-ui.js/.css
                     (der Kopf der Insel über gesicht.js) + ui/wurf.html/-ui.js/.css (Wurf-Overlay)
                     Ein Zug mit dem Bot (zeigen, denken, handeln, Rückfrage, Antwort, Stopp) hat EINEN Zustand: zustand.js (rein),
                     zeigen.js + geste.js = «Zeigen» (Standard an, Schalter `zeigen`, nur mit `inselSteuernFrei`): Umschalt + Strg rechts halten oder Strg+Alt+Z,
                     auf etwas zeigen, sprechen oder tippen; ui/maske.* = Rahmen-Fenster (nimmt die Maus, nie den Fokus). Das
                     Gezeigte bleibt im Speicher, einmal abholbar für den Connector und einmal für die Cloud (`createAblage`), nie in Log, Satz oder Zustand;
                     der eigene Satz (`gefragt`) steht über dem Zug, die letzte Antwort 10 Min. in der Übersicht (`antwortMerken`), beides nur im Speicher;
                     zeigen während eines Zugs = Korrektur: der alte wartet in `daneben`, ihr Satz ersetzt ihn, ohne Satz läuft er weiter;
                     solange sie zeigt, steht die Steuerung still (`halten`/`loslassen`), eine Nachfrage nimmt das Gezeigte einmal mit;
                     der Zug läuft in der Seite des App-Fensters, ohne dass sie wechselt (Brücke `spaceInselApp` v13: `zuege`,
                     `zugMelden`; Web `lib/insel/zug.ts`), das Gezeigte holt der Connector über seinen IPC-Kanal (`gezeigt`), in der
                     Cloud gibt es abgeben.js auf Anfrage des Servers selbst ab (`POST /api/gesehen`, nur nach dem Satz dazu an der Insel);
                     huelle.js = Wert je Zug: bleibt im Hauptprozess, die Seite bekommt nur den sha256, der Server gibt und nimmt nur mit dem Wert;
                     schritte.js = «Computer steuern» aus der Cloud (`POST /api/computer-schritte`): holt die Schritte selbst, führt sie über
                     den Host aus, gibt das Ergebnis ab; die Seite sieht nur den Schein;
                     dateien.js = Dateien zu einer Frage (gebaut, NICHT eingeschaltet: `DATEIEN_AN` in main.js; Plan `docs/plans/2026-12-31-insel-datei.md`):
                     Inhalt nur im Hauptprozess im Speicher, 10 Min., gehört genau einem Zug, die Seite holt Stück für Stück (`zugDatei`, Brücke v13).
                     Nur die Seite auf der Adresse der Insel (`adresse` in app-seite.js) wird gehört, nie die alte `space-media-app.vercel.app`: ihre Anmeldung kennt die Hülle nicht.
                     Weg bei Sperren, Abmelden, anderem Konto, anderer Firma (Cookie `sme-firma` und `besitzer` der Seite; die Meldung der Seite gilt nur, wenn die Cookies dasselbe sagen), Neuladen, Insel aus; nie ein Name im Log.
                     app-seite.js = wer aus dem App-Fenster gehört wird und was die Seite kann. Probe: `nebenan.cjs --sekunden 110 steuern/probe/datei-lauf.cjs`;
                     ausgeschaltet verhält sie sich und sieht aus wie 1.0.27 (`html[data-dateien]`): `datei-aus-lauf.cjs [<insel/ui von früher>]` vergleicht; `insel-ganz.cjs` mit `PROBE_DATEIEN=1` misst den Stand mit Schalter;
                     buehne.js (wann er zu sehen ist), zug.js (Fenster, Ausweichen, Stopp), ui/zug-ui.js + ui/fragen.js (Ansicht
                     `zug`, liegt über allem anderen der Insel); das Pet zeigt dasselbe Gesicht. Keine zweite Leiste. Insel aus =
                     das Fenster kommt nur für den Zug. Proben mit Fenstern NUR über `node steuern/probe/nebenan.cjs …`
                     (unsichtbarer Desktop): `insel-bilder.cjs <Ordner>` (Bilder, nichts springt), `insel-lauf.cjs` (Insel + Host), `zeigen-insel-lauf.cjs` (Zeigen), `faelle-lauf.cjs cloud|fenster|abo` (Fälle S1 bis S5 und S9 des Plans);
                     alles mit echter Maus und Taste nur in `ein-lauf.cjs --echte-eingabe` und nur mit dem Ja der Person, `film.cjs` macht den Film
steuern/           → «Computer steuern» (nur Windows, Standard aus): der Bot sieht, zeigt, klickt und tippt am Computer der Person.
                     steuern.js = Host (zeigt sich nur an der Insel über `anzeige`, Marken, Hook: Esc stoppt), ablauf.js = Lauf eines Aufrufs, regeln.js =
                     Rückfragen und Verbote (rein), eingabe.js = Eingabe der Person oder des Bots, helfer.js + helfer/ =
                     Windows-Helfer in C# (jeder Windows-Bau baut ihn mit und bricht ohne ihn ab, `helfer/paket.cjs`; lokal `node steuern/helfer/bauen.cjs`).
                     Weg: Claude Code → Relais des Connectors → IPC (`SME_COMPUTER=1`) → Host. Nie über stdout, nichts vom
                     Bildschirm in Log, Platte oder Fehler. Die Rückfrage hängt nie allein an der Angabe des Modells.
                     Nur wo der Server es erlaubt (insel/frei.js, `inselSteuernFrei` aus `GET /api/voice/status`): sonst kein Schalter an Insel, Menü
                     und App, der Host lehnt jeden Aufruf ab. Keine Antwort, abgemeldet, anderes Konto = nein; steht nie in insel.json.
                     Beim Ein- und Ausschalten sagt die Insel den Stand (insel/stand.js, `GET /api/computer-stand`; Sätze nur vom Server).
                     Probe: `sperre-lauf.cjs [<Paket>/resources/app.asar]`. «Auf etwas zeigen» hängt an derselben Antwort: ohne sie kein Schalter,
                     kein Kurzbefehl, keine Geste, kein Rahmen-Fenster, kein Helfer; Diktat, Fragen und Pet laufen weiter.
                     Das erste Einschalten bestätigt die Person an der Insel (`einschaltenFragen`), nie eine Seite.
                     Hülle gegen Staging: nur über `node steuern/probe/staging-tuer.cjs <Adresse>` (localhost, die Hülle nimmt sonst nichts an).
                     Echte Eingabe nur mit `--echte-eingabe` und dem Ja der Person. Plan `docs/plans/2026-12-24-computer-steuern.md`
tuer.js            → Die eine Tür von einer Seite zur Hülle (`createTuer`): fragt vor jeder Brücke, wer ruft. In main.js immer `vonAppSeite.on/handle`,
                     nirgends sonst Electrons ipcMain; `tuer.test.js` liest jede Datei und lädt main.js wirklich
connector.js       → SPACE Connector im Hintergrund: Bundle von <App>/connector/space-connector.mjs laden, Signatur
                     (.mjs.sig, Ed25519) gegen SIGNATUR_SCHLUESSEL prüfen (sonst letzte gute Kopie), mit
                     Electrons Node (ELECTRON_RUN_AS_NODE) `pair`/`run` starten, beim Beenden stoppen;
                     gestartet werden genau die geprüften Bytes: Startskript mit `-e`, Bundle über stdin, nichts von der Platte.
                     Kopie = eine Datei `space-connector.signiert` (erste Zeile Unterschrift), die zwei Dateien bis 1.0.28 werden noch gelesen;
                     reine Teile in connector.test.js (`npm test`)
dateien.js         → PC-Ordner für «Dateien» (nur Lesen): Freigaben in <userData>/dateien.json (Dev: dateien-dev.json),
                     Pfadprüfung, liste/alle/lesen, fs.watch; dateien.test.js (`npm test`)
pc-frage.js        → Das Ja der Person in einem Fenster der Hülle (Arbeiten in einem Ordner, Öffnen): keine Seite kann es geben,
                     ohne Antwort in 55 s ist es ein Nein
fenster.js         → Was im App-Fenster laden darf (window.open + will-navigate), exakte Herkunft wie bei den
                     Brücken, und wer eine Brücke benutzen darf (`seitenHerkunft`, nur der Hauptrahmen); `createNavigieren` = App-Fenster an einen Pfad bringen: steht es nicht
                     auf der Adresse der App, wird sie geladen, der Satz geht mit; fenster.test.js (`npm test`)
teilen/            → «Bildschirm teilen» (`getDisplayMedia`, Web «Ablauf aufnehmen»; die Seite erkennt es an `window.spaceBildschirm`): teilen.js = wer fragen darf, Liste,
                     Antwort; ui/ = die Auswahl. Jedes Mal neu gefragt, nichts vorgewählt, nichts gemerkt. Mac ab 15: Apples Auswahl (`useSystemPicker`), dann ruft Electron
                     `anfrage` gar nicht auf, darum prüft `erlauben` (Rechteanfrage der Session) dasselbe davor, und die Geste verlangt Chromium (`enableBlinkFeatures`).
                     Der ältere Weg (`getUserMedia` mit `chromeMediaSource`) ginge an der Auswahl vorbei und sieht dort gleich aus: bis 1.0.27 offen, jetzt endet die Seite und lädt neu.
                     Titel und Bilder nie in Log, Platte oder an die Seite (die Spur heisst nur «Fenster» oder «Bildschirm»). In der Liste stehen von den eigenen Fenstern nur die
                     aus `teilbar` (main.js). Ton des Computers nur unter Windows und nur mit Schalter. Probe: `nebenan.cjs steuern/probe/teilen-lauf.cjs <Ordner>`
lokal.js           → «KI auf dem Gerät» auf dem PC (Windows): Brücke `window.spaceLokal` v1 wie in der Handy-App — LFM3-Omni-2B
                     nach <userData>/lokal/modelle/, llama.cpp-Release (b11960, Hash) nach <userData>/lokal/bin/, llama-server
                     auf 127.0.0.1 mit Zufallsport + API-Key; lokal-regeln.js = rein + Tests (Katalog 1:1 aus dem Web-Repo,
                     Zip-Leser, Anfrage, Entscheid lokal/Cloud), lokal-wav.js = WAV-Encoder (Preload-Kopie + Pille)
laufzeit.js        → Werkzeuge des Agenten am Rechner (Windows x64, Mac), beim ersten Start still nach
                     %LOCALAPPDATA%\<App-Name>\laufzeit (Mac: <userData>/laufzeit):
                     Claude-Laufzeit (npm-Paket des Agent SDK, sha512), eigenes Python (python-build-standalone, sha256)
                     mit den Paketen der Cloud-Maschine (laufzeit-pakete.txt, pip --require-hashes), pdftotext/pdftoppm,
                     nur Windows: Git Bash (PortableGit, Selbstentpacker nur mit «-y -o», sonst entpackt er daneben);
                     fertig = Markierung .sme-fertig.json mit Dateiliste (nach der Probe geschrieben, bei jedem Start
                     geprüft: fehlt eine Datei, neu einrichten); Fehlversuche warten auf der Platte (versuche.json,
                     30 Min. doppelt bis 1 Tag), geprüfter Download bleibt bis zum Erfolg; Download mit Stillstand- und
                     Gesamtfrist; nur auf gekoppeltem Rechner. Der Connector bekommt nur fertige Teile als
                     SME_CLAUDE_LAUFZEIT, SME_PYTHON_ORDNER, SME_POPPLER_ORDNER, SME_GIT_BASH_PFAD; laufzeit-regeln.js
                     = rein + Tests. Beweis auf GitHub-Rechnern: Workflow laufzeit-probe (.github/laufzeit-probe/)
assets/            → icon.ico, icon.png, entitlements.mac.plist (buildResources)
.github/workflows/ → build.yml — Desktop-Build + GitHub Release
codemagic.yaml     → 3 Mobile-Workflows (iOS TestFlight, Android Debug-APK, Android Release-AAB)
mobile/            → Capacitor-Projekt (eigenes package.json), ios/ + android/ + capacitor.config.ts
legal/             → datenschutz-1-pager.html, subprozessoren.html
datenschutz.html   → Pflicht-Datenschutz-Seite für beide Stores (muss auf space-media.ch liegen)
dist/, downloads/  → Build-Output bzw. abgelegte APK/AAB — gitignored bzw. untracked
.signing/          → Zertifikate, Keys, Keystore — gitignored, NIE committen
```

**Identität:** Electron `appId` = `ch.space-media.app`, Capacitor/Android `appId` = `ch.spacemedia.app`.
Die beiden sind **absichtlich verschieden** (Store-Registrierung) — beim Ändern nicht angleichen.
Session-Partition: `persist:spaceapp`. Branch: `master`.

## How

**Lokal entwickeln**
```bash
npm install
npm start            # lädt die Vercel-Produktions-URL
npm run dev          # lädt http://localhost:3000 (SPACE_DEV_URL=http://localhost:3100 für anderen Port)
npm run build:win    # NSIS-Installer → dist/
npm run build:mac    # DMG x64 + arm64 (braucht einen Mac + Apple-Zertifikate)
```

**Desktop-Release**
```bash
# package.json version auf x.y.z setzen + committen, dann:
git tag vx.y.z && git push origin master --tags
```
`.github/workflows/build.yml` baut Windows-`.exe` und macOS-`.dmg` (signiert + notarisiert über
GitHub-Actions-Secrets), lädt beide als Artefakte hoch und erstellt daraus ein GitHub Release.

**Auto-Update** (verifiziert in `dist/win-unpacked/resources/app-update.yml`): electron-updater zieht
Releases von `Giannino21x/space-media-desktop-app` über den GitHub-Provider. `autoDownload` ist an; die
App prüft 5 s nach Start und danach alle 30 Minuten. Ist ein Update geladen, injiziert `main.js` ein
Banner in die Seite; ein Klick ruft `window.__electronRestart()` → `autoUpdater.quitAndInstall()`.
Im Dev-Modus (`--dev`) läuft kein Update-Check.

**Mobile-Builds (Codemagic)**
- `ios-workflow` — kein Trigger im YAML, nur manuell über die Codemagic-UI starten. Signiert mit
  vorab erzeugtem Distribution-Zertifikat + Provisioning-Profil (beide als base64-Env-Vars),
  Build-Nummer wird aus App Store Connect hochgezählt, Upload nach TestFlight (`Internal Testers`).
- `ios-testflight` — Tag `testflight-*`: derselbe Build (YAML-Anker auf `ios-workflow`), lädt aber nur zu
  TestFlight (Internal Testers) hoch, ohne Review. Eingereicht wird danach in App Store Connect oder per Tag `ios-*`.
- `android-workflow` — automatisch bei Push auf `master`, liefert eine installierbare Debug-APK.
- `android-release-workflow` — Trigger Tag `play-*` (z. B. `play-1.0.5`), baut ein signiertes AAB; installiert vorher das NDK für `llama-cpp-pro`.
  Play-Auto-Publish ist im YAML deaktiviert (kein Service-Account) → AAB manuell in der Play Console hochladen.

## Rules

- **KI auf dem Gerät (seit 29.10.2026):** Die Hülle stellt NUR Plugins bereit (`llama-cpp-pro`, `@capacitor/filesystem`);
  die Brücke `window.spaceLokal`, der Modell-Katalog und die Weiche leben im Web-Repo (`src/lib/lokal/`). Nie eine zweite
  Modell-Logik in Swift/Kotlin bauen; neue native Fähigkeit = Plugin dazu, Vertrag im Web-Repo (`lib/lokal/bruecke.ts`).
- **Jede App hat ihren Tag** (seit 30.12.2026): `v*` = Desktop-Release (GitHub Actions), `play-*` = Android-AAB (Codemagic),
  `android-*` = Test-APK (GitHub Actions), `testflight-*` und `ios-*` = iPhone. Codemagic liest die Regel aus dem
  Commit, auf den der Tag zeigt: Ein `v*`-Tag auf einem älteren Stand startet dort noch den Android-Bau.
- `package.json` → `version` **vor** dem Taggen auf die Tag-Version setzen. electron-updater vergleicht
  gegen diese Zahl; ein Tag ohne passenden Version-Bump erzeugt ein Release, das niemand als Update sieht.
- Android-Versionen leben in `mobile/android/app/build.gradle` (`versionCode`/`versionName`), die
  iOS-Version im Xcode-Projekt (`MARKETING_VERSION`). Beide sind unabhängig von der Electron-Version.
  Der Codemagic-Step erhöht `versionCode` nur, wenn die Play-Abfrage klappt — sonst gilt der Wert aus `build.gradle`.
- **Keine Secrets ins Repo.** Zertifikate, Keystores und `.p8`-Keys bleiben in `.signing/` (gitignored);
  die Werte selbst gehören in GitHub-Actions-Secrets bzw. die Codemagic-Env-Groups
  (`app_store_credentials`, `play_store_credentials`).
- `preload.js` liest den Badge-Count aus dem DOM der Web-App (`.notification-bell-badge`). Wird diese
  Klasse in der Web-App umbenannt, verschwindet der Taskbar-/Dock-Badge lautlos — beides zusammen ändern.
- Externe Links werden abgefangen und im Systembrowser geöffnet (`fenster.js`, für `setWindowOpenHandler` und
  `will-navigate`): im Fenster bleibt nur die **exakte Herkunft** aus `APP_ORIGINS` (`APP_URL`, `LEGACY_APP_URL`),
  `localhost`/`127.0.0.1` nur mit `--dev` — dieselbe Regel wie die Brücken (`connectorOrigin`). Nie mit `startsWith`
  prüfen: das liess `https://app.space-media.ch.evil.com` und im gepackten Build `http://localhost` ins Fenster
  (behoben 26.10.2026). Anmeldung bei Stripe, Composio/OAuth-Anbietern und GitHub läuft deshalb im Systembrowser,
  die Rückkehr landet dort auf `app.space-media.ch`. Beim Wechsel der Produktions-URL `APP_URL` in `main.js` **und**
  `server.url` in `mobile/capacitor.config.ts` anpassen.
- `datenschutz.html` und die Google-Verifizierungsdatei müssen auf `space-media.ch` erreichbar sein
  (Pflicht für beide Stores). Details in `DEPLOY_TO_SPACE_MEDIA.md`.
- `dist/`, `downloads/` und `node_modules/` gehören nicht in Commits.
- **Insel (insel/, seit 27.10.2026, nur Windows):** zwei transparente, nie fokussierte Fenster (`focusable: false`,
  `type: 'toolbar'`, `alwaysOnTop 'screen-saver'`). Insel oben (Mitte, seit 25.11.2026 seitlich ziehbar, `inselLage` je Bildschirm-Aufbau, sonst Mitte): versteckt ein 300×10-Streifen,
  der die Maus nimmt (Windows hält Fenster ≥ ~38 px hoch; `streifenSetzen`), sichtbar ein 720×400-Panel (× Grösse); Durchklicken entscheidet der 16-ms-Cursor-Poll im Main im selben Takt (nie im Renderer per IPC — verliert
  Klicks), Rand 14 px; solange die linke Taste im Panel gedrückt ist, nimmt es die Maus (sonst findet ein Explorer-Drag kein
  Ziel). Pille unten Mitte über der Taskleiste (520×170, Ruhe 44×8). Diktat: `uiohook-napi` (N-API-Prebuilds, deshalb
  `npmRebuild: false` — electron-builder kennt die ABI von Electron 44 nicht), rechte Strg halten ≥ 0,28 s / zweimal tippen
  freihändig / Esc / andere Taste = Kürzel → verworfen (Regeln in `regeln.js`), Aufnahme im Pillen-Fenster (Session `insel`,
  nur Mikrofon, nur file://), Transkription über `POST /api/voice/transcribe` der App mit der App-Session (KI-Option gilt),
  Einfügen = Zwischenablage → Strg+V (uiohook `keyTap`) → alte Zwischenablage (Text/HTML/RTF/Bild) nach 700 ms zurück, nur
  wenn unverändert. Der Hook beobachtet nur, speichert und sendet keine Tasten (deshalb kann er nichts schlucken: rechte Strg + Esc öffnet zusätzlich das Startmenü, wie bei Coucou; aus Explorer kopierte Dateien in der Zwischenablage gehen beim Einfügen verloren — Electron kann sie nicht zurückschreiben). Daten: `/api/profile` + `/api/team` alle
  5 Min., `/api/runs/laufend` alle 20 s (offen 6 s), `/api/approvals` nur bei offenen Freigaben. Abgelegte Datei → «Im Chat
  fragen» legt sie in main.js bereit, das App-Fenster holt sie einmal über `window.spaceInselDatei.nehmen()` (Web:
  `desktopDateiNehmen` in `lib/insel/ablage.ts`, Ereignis `insel:datei`). Infobereich: Gesicht (`assets/tray.ico`, bernstein
  `tray-wartet.ico` bei Freigaben, aus `freigabenZahl`), Menü «Insel oben anzeigen» / «SPACE Pet anzeigen» / «Mit Windows starten». Einstellungen in
  `<userData>/insel.json` (pro Rechner); die App ändert sie unter Einstellungen → Bot → Insel über `window.spaceInselApp`
  v5 (`einstellungen()`, `setzen()`, `beobachten()` — `an`, `diktat`, `toene`, `hoverOeffnen` (seit 1.0.16 ohne Wirkung, nur noch
  angenommen), seit v3 `pet` (bool, `setzen('pet', true)` holt ein verstecktes Pet zurück) und `petName` (String), v4 `lokalDiktat`,
  v5 `taste` ('strgRechts' | 'aus', gespeichert als `diktat`); Web: `lib/insel/desktop.ts`), Änderungen auf der Insel oder im
  Infobereich meldet main.js dem App-Fenster sofort. Jede Änderung (Blatt, Infobereich, App) geht durch `einstellungPruefen`
  in `regeln.js`.
- **Blatt «Anpassen» an der Insel (seit 25.11.2026, Plan `docs/plans/2026-11-25-insel-diktat.md`):** Rechtsklick auf Insel oder
  Pille, «Einstellungen…» im Pet-Menü. Zwei Gruppen: «Diktat» (Letztes Diktat einfügen — 10 Min. nur im Speicher, nur der
  Titel; Taste Strg rechts · Aus; Mikrofon Standard oder Gerät; Eigene Wörter = Firmen-Wörterbuch, nur ansehen und
  dazufügen; Diktat auf diesem PC) und «Insel» (Grösse klein/normal/gross per CSS-`zoom` nur in insel.html und nur bei
  offenem Panel — `setZoomFactor` gälte für alle Insel-Fenster derselben Session; Aussehen wie SME/hell/dunkel: preload meldet
  `data-theme` der App-Seite per `app:aussehen`, nur `dark`/`liquid-glass`, sonst Windows; Farben nur über Tokens
  `rgb(var(--ueber) / a)`; Zeigt Pet · Laufende Arbeit · Freigaben — gefiltert nur die Kopie für die Fenster,
  `lageFuerInsel`). Jede Zeile wirkt sofort, «Standard» nur an abweichenden Einstellungen. «Beim Darüberfahren öffnen» ist
  weg (Entscheid Chief 25.11.2026). Füllwörter («äh», «ähm», «öhm», «hm») fallen aus jedem Diktat (`aufraeumen`, 1:1 wie
  `src/lib/voice/fuellwoerter.ts` im Web-Repo — beide zusammen ändern).
- **SPACE Pet (insel/pet.js, seit 30.10.2026, nur Windows, Standard an; seit 05.11.2026 der Kopf der Insel, Giannino: «so ein
  kopf von der insel … ähnlich wie bei aqua, nicht das jetzige pet»):** nur der Helm mit den LED-Augen unten rechts über der
  Taskleiste, kein ganzer Körper — kompakt wie der «Droplet» von Aqua Voice (aquavoice.com/pet), Helm, Farben und Bewegung sind
  unsere. Dieselbe Maschine wie auf der Insel (`ui/gesicht.js`, Canvas 110 px = Helm 66×57 px, `koepfe/kopf-<px>.png`, Optionen
  `nurBild`, `boden` = Kontaktschatten, `bewegtMs: 16`); Augen und Visierrand in der Farbe von `aktiverBot` bzw. Standard-Bot
  (`petFarbe` in regeln.js), Steno behält Gold und Amber. Die Augen folgen dem Zeiger überall auf dem Bildschirm: der Cursor-Poll
  schickt `pet:blick` nur, wenn er sich bewegt hat, und nicht im Schlaf. Kein Ton.
  Zwei Fenster wie die Pille (`focusable: false`, `toolbar`, `screen-saver`): `pet` 400×300 (Kopf auf einem Canvas, Pille
  «Diktiert mit SPACE Bot» links davon, Tooltip, Menü) mit eigenem Cursor-Poll
  (33 ms, 16 ms beim Ziehen; Trefferflächen = Helm aus `rahmen()` der Maschine + Pille + Menü, als Layout-Kasten ohne Pop-Skalierung
  gemeldet) und `wurf` = ganzer Bildschirm, immer durchklickbar, nur für den Wurf sichtbar (≈ 0,65 s). Diktat: die Pille unten
  Mitte nimmt weiter auf (derselbe Code), zeigt aber nichts (`petAktiv` in den Fenster-Einstellungen, `body.pet`), sendet die
  neun Bänder (`pille:pegel`) und ihre Meldungen (`pille:meldung`) ans Pet. Nach der Transkription `pet.werfen(text)`: Blase mit
  den ersten Worten (`wurfText`) fliegt im Bogen (`wurfBogen`, `WURF_MS` = 400 ≤ 450) von der Figur zur
  Schreibmarke des Felds, in das der Text geht (`insel/marke.js`, siehe unten); seit 1.0.17 gleichzeitig `einfuegen()` (der Wurf hält nichts auf) — bestehender Weg
  Zwischenablage → Strg+V. Fehler: rote LEDs mit genervtem Blick und ×, Pille rot. Leben (rein in regeln.js, getestet): `petReaktion`
  (danke/merci → Herzen, «?» → grosse Augen und «?», fertig/erledigt → Hüpfer, ≥ 80 Wörter → Augenrolle und Funken, höchstens alle
  30 s), `petWachheit` (2 Min dösen = Augen halb zu, 10 Min schlafen = zZz, Diktat weckt), Klick = Squash und genervter Blick, dreimal
  in 1,7 s = schwindlig (Spiralen, 3,3 s), Zeiger 1,9 s darauf = Herzen, Wurf = kleiner Hüpfer mit fröhlichen Augen; Atmen und
  Blinzeln wie auf der Insel. «Bewegung reduzieren» (in `gesicht.js`, gilt auch für die Insel): kein Hüpfer, kein Atmen, keine
  aufsteigenden Herzen, Funken und zZz, nichts dreht oder wackelt; den Zustand tragen Augenform und Farbe. Der Tooltip steht neben
  dem Kopf, über ihm steigen die Herzen. Ganz am linken Bildschirmrand ragen Pille, Menü und Tooltip aus dem Bild (das Fenster
  liegt links vom Kopf), offen. Zähler nur in `insel.json` (`petZaehler`: tag/heute/gesamt/streak,
  `petZaehlen`, Level aus Gesamtwörtern 1k/5k/25k/100k, Tooltip `petTooltip` «Heute 320 Wörter · Level 2 · 4 Tage»), kein Shop,
  keine Rangliste, kein Netz. Ziehen mit linker Taste (Main bewegt das Fenster im Poll, `petLage` klemmt den Körper in den
  Arbeitsbereich, Position `petLage` in insel.json); in die Ecke unten rechts ziehen (`inEcke`) → Menü 1 Minute / 1 Stunde / bis ich
  es zurückhole (`petVersteckt`: ms, −1, 0) — versteckt übernimmt die Pille unten Mitte wieder. Rechtsklick: Diktieren, SPACE
  öffnen, Verstecken, Name ändern (das Namensfeld holt sich den Fokus über `pet:fokus`, wie die Insel). Infobereich: «SPACE Pet
  anzeigen» (holt auch ein verstecktes Pet zurück). Debug ungepackt: `SPACE_INSEL_PET_LOG=1` loggt Trefferflächen, Klicks,
  Fokus und die Konsole der Pet-Seite. Tests: `insel/regeln.test.js` (Pet-Regeln) + `insel/pet-kopf.test.js`.
  **Automatisch ausgeblendete Taskleiste:** dann ist der Arbeitsbereich der ganze Bildschirm, und eine Figur ganz unten stünde
  genau dort, wo die Taskleiste beim Annähern der Maus hochfährt und jeden Klick nimmt — darum hält das Pet in diesem Fall
  48 DIP Abstand (`petArbeitsbereich`, `TASKLEISTE_DIP`). Die Fenster der Insel sind nie fokussierbar; wird das Pet-Fenster
  trotzdem aktiviert, gibt es den Fokus im `focus`-Ereignis sofort zurück (Strg+V geht ans Vordergrundfenster). Ein unsichtbares
  DOM-Element darf nie über der Pille liegen: `[hidden]` verliert gegen eine eigene `display`-Regel (30.10.2026 fing das
  «versteckte» Menü die ✓-Klicks der Pille ab — `.menue[hidden] { display: none }`). GUI-Tests mit synthetischer Maus nur,
  wenn die Person gerade nicht am Rechner ist (`GetLastInputInfo`), sonst klauen sie ihr Klicks und Fokus. Electron 44.2 hat
  nur noch `clipboard.readText/read/write`: `ablageLesen()` liest HTML/RTF/Bild nur, wenn die API da ist, und wirft nie — vorher
  scheiterte jedes Einfügen mit «clipboard.readHTML is not a function» (behoben 30.10.2026). Ungepackt mit `SPACE_INSEL_TEST_TEXT`
  behält die Pille auch stille Aufnahmen (`testDiktat`), damit der Wurf ohne Mikrofon-Signal prüfbar ist. Das App-Fenster darf jetzt das Mikrofon und (seit 29.10.2026, Kamera-Modus) die Kamera (nur Ton/Bild, nie den Bildschirm, nur App-Origin) — vorher war jede `media`-Anfrage
  abgelehnt. Tests: `npm test` (regeln), Demo-Daten nur ungepackt mit `SPACE_INSEL_DEMO=1` (`window.inselDemo`), fester
  Diktat-Text ungepackt mit `SPACE_INSEL_TEST_TEXT`. Nie einen Einfüge-Test laufen lassen, ohne vorher zu prüfen, welches Fenster
  vorne ist (Strg+V landet sonst in der App der Person). Eine zweite Test-Instanz hört die rechte Strg der Person mit — im
  Test-Profil vorher `"diktat": false` in `insel.json` setzen.
- **Nichts an der Insel ist abgeschnitten (seit 30.12.2026):** jede Ansicht misst ihren Inhalt und wird so hoch, wie er braucht
  (`bedarf`, `hoeheFuer` in `ui/insel-ui.js`); was höher ist als das Fenster, rollt, und die Knöpfe bleiben im Bild. Kein
  `text-overflow: ellipsis` und kein `line-clamp` in `insel.css`. Die Bot-Liste zeigt ganze Zeilen und sagt darunter «8 weitere».
  Nach jeder Änderung an Text oder Stil: `node steuern/probe/nebenan.cjs steuern/probe/insel-ganz.cjs <Ordner> <100|125|150>`
  (misst jeden Text bei drei Insel-Grössen). Deckt nur `insel.html` ab, nicht Pille und Pet.
- **Diktat-Karte (seit 30.12.2026, `ui/live-zeile.js` und `.css`, dieselbe für Pet und Pille):** oben klein, wer zuhört, darunter das Gesprochene
  in bis zu drei Zeilen, danach rollt es. Der Text wird immer von Anfang an gesetzt und hängt unten: das Ende ist nie abgeschnitten, volle
  Zeilen brechen nie neu um. Was seit dem letzten Stück gleich blieb, ist fest, der Rest leiser (nur Farbe). Probe:
  `steuern/probe/diktat-zeile.cjs <Ordner> <100|125|150>`, sie prüft auch die übrigen Texte von Pet und Pille. Wiederholt der Dienst nach seinem
  eigenen Abschluss den alten Zwischentext, steht er nicht zweimal da (`letztesStueck` in live.js).
- **An der Insel schwingt nichts seitlich (seit 31.12.2026):** Breite der Insel und Ort des Gesichts gehen ohne Überschwingen an ihren Platz (`federn` in
  insel-ui.js), nur die Höhe federt. Probe: `node steuern/probe/nebenan.cjs steuern/probe/ruhig-lauf.cjs <100|125|150>` misst Ränder, Text und Gesicht in jedem Bild.
  Vom Streifen zum Panel geht erst der Griff, dann wächst das Fenster, dann kommt die Insel (`fensterHolen`), sonst steht das letzte Bild kurz 210 px links.
  Der Streifen liegt immer unter der Mitte des Panels (`streifenUnter`), nie nach einem eigenen Anteil der Breite: am Rand und auf schmalen Bildschirmen wären es zwei Mitten.
  Probe: `fenster-ruhig-lauf.cjs <100|125|150>` (Lage auf dem Bildschirm aus Fenster und Bild, auch bei grosser Insel, 1024 × 768 bis 3840 × 2160). Mit `force-device-scale-factor` teilt Electron `bounds` zweimal durch die Skalierung (`workArea` nur einmal): eine Probe gibt den Bildschirm darum selbst an.
- **Der Wurf endet an der Schreibmarke (seit 30.12.2026, `insel/marke.js`, Helfer-Befehl `schreibmarke`):** Reihenfolge: Marke von
  Windows, vom Programm gemeldete Marke, UI Automation, sonst Rand des Felds, sonst Mitte des Fensters; ist gar nichts bekannt, gibt es
  keinen Wurf. Höchstens 150 ms, das Einfügen wartet nie darauf. Chrome, Edge und Electron werden dafür nie über UI Automation gefragt:
  das schaltet dort die Bedienungshilfen ein, und Seiten zeichnen rund ein Drittel langsamer. Im Protokoll nur Art und Quelle, nie ein
  Ort. War nur das Fenster bekannt (das Programm antwortete nicht rechtzeitig), fragt die Hülle einmal nach, und die Blase lenkt im Flug auf
  die genauere Stelle (`wurfLenkung`): nur mit mindestens 150 ms Rest und nie seitlich schneller, als sie fliegt, sonst bleibt der erste Ort. Probe: `node steuern/probe/nebenan.cjs --sekunden 60 steuern/probe/marke-lauf.cjs <100|125|150>` (höchstens eine Zeilenhöhe daneben).
  WPF meldet Textstellen über UI Automation ohne die Skalierung von Windows, sie zählen darum nicht. Fremde Programme: `node steuern/probe/start.cjs`
  (prüft nur den Rechner; `--trocken` = alles unsichtbar; `--los` = beide Läufe mit echter Maus und Taste, nur mit dem Ja der Person).
- **Die Insel liest Antworten vor (`insel/vorlesen.js`, Standard aus):** nur auf den Knopf «Vorlesen» an der Antwort oder mit dem Schalter `vorlesen`
  im Blatt unter «Insel» (nicht unter «Bot am Computer»: die Gruppe fehlt ohne `inselSteuernFrei`). `sprechtext.js` macht aus der Antwort Sätze,
  `POST /api/voice/tts` (PCM, App-Session) den Ton, `ui/ton.js` spielt ihn ohne Lücke; höchstens ein Satz ist voraus geholt. `stimmen.js` = Stimme je
  Bot, 1:1 wie `lib/team/sprecher.ts` im Web-Repo, beide zusammen ändern. Sofort still: Stopp, Esc (das zweite Esc schliesst), Diktat-Taste, neue Frage,
  Sperren, Abmelden, Schalter aus, Aufnahme der App. Von selbst liest sie nur, solange die App-Seite sicher nicht aufnimmt (`insel/aufnahme.js`,
  Brücke v12 `aufnahme`, Web `desktopInselAufnahme`): keine Meldung, ältere Seite, Neuladen = nicht von selbst, der Knopf geht immer.
  Dasselbe gilt, solange Steno in einem Online-Meeting ist: das liest die Hülle aus ihrer eigenen Liste (`GET /api/runs/laufend`, `meetingAus`, `createMeeting`),
  auch bei geschlossenem App-Fenster, bis 20 s später. Liste nicht lesbar, `stenoUnbekannt: true` darin oder älter als 60 s = nicht von selbst, leere Liste = kein Meeting. Nie ein offenes Mikrofon dabei, nie Text oder Ton in Log oder auf der Platte. Ob es geht, sagt
  `tts`/`ttsGrund` aus `GET /api/voice/status`. Probe: `steuern/probe/vorlesen-lauf.cjs` (ohne Lautsprecher).
  Jedes Tonstück bekommt sein Ende gesagt (`stop`, nicht als drittes Argument von `start`): Ohne das verrechnet Chromium 152 das Ende rund jedes zehnten Stücks und wiederholt
  dessen letzten Block rund 45 ms über dem nächsten. Zeiten und Längen sehen dabei richtig aus, darum misst `ton-lauf.cjs` (in `npm run proben`) den Ton selbst.
- **Kein Buchstabe geht verloren (seit 30.12.2026):** ein Feld der Insel nimmt die Tastatur in dem Moment, in dem es aufgeht (`fokusAn`,
  bei «Zeigen» gibt sie schon der Hauptprozess, `tippen` in zug.js), nie nach einer Animation. Probe: `steuern/probe/tippen-lauf.cjs`.
- **Ein Zug endet nie still (seit 30.12.2026):** `insel/grund.js` macht aus dem Fehler der Seite einen Satz mit dem, was hilft
  (Limit mit Zeit, nicht angemeldet, Computer nicht verbunden, kein Netz, sonst der Satz selbst). Ein Zug ohne Wort, Schritt oder
  Verweis auf den Chat ist ein Fehler, nie «Fertig». Der Satz bleibt stehen, bis die Person ihn schliesst; «KI wählen» öffnet
  `/settings?tab=datenschutz`.
- **«Eigenes Claude-Abo» (connector.js):** nur die unveränderte `claude`-Binary, die Person meldet sich selbst in
  Claude Code an, die Hülle liest von `claude auth status` nur `loggedIn` und sieht nie ein Claude-Token. Die IPC
  `connector:*` nimmt die Adresse aus dem anfragenden Frame (nur `APP_URL`/`LEGACY_APP_URL`, localhost nur mit
  `--dev`). Kopplung + Gerätetoken liegen in `<userData>/connector/` (Dev: `connector-dev/`), Protokoll dort in
  `connector.log`. Der Connector selbst (CLI, Bundle) lebt im Web-Repo unter `src/lib/connector/client/`.
  `entkoppeln()` meldet den Computer seit 24.12.2026 zuerst in der App ab (`DELETE /api/connector/pair` mit dem Gerätetoken,
  10 s, nur an `APP_ORIGINS`, ohne Cookies und Weiterleitung), dann löscht es lokal. Bestätigt die App nicht, wird trotzdem
  lokal entkoppelt, und ein Fenster der Hülle sagt, wo er zu entfernen ist (Regel 1:1 wie `unpair` in `client/api.ts`).
- **Der Connector geht nie zurück (seit 1.0.29):** Ist das Bundle der App älter als die Kopie am Rechner, läuft die Kopie weiter (eine Zeile in
  `connector.log`). Die Fassung ist die Zeile `var CONNECTOR_VERSION = "x.y.z"` im unterschriebenen Bundle: Im Web-Repo muss sie genau einmal
  und nicht minifiziert darin stehen, sonst ersetzt das neue Bundle keine Kopie mehr. Gleiche Fassung mit anderen Bytes gilt.
  **Web-App absichtlich zurücksetzen:** Rechner mit der neueren Kopie behalten den neueren Connector, auch gegen den älteren Server; Rechner ohne
  Kopie nehmen den älteren. Soll auch der Connector zurück, den alten Code mit einer **höheren** Fassung bauen, unterschreiben und ausliefern
  (0.38.0 war schlecht → alter Stand als 0.38.1). Er kommt beim nächsten Start des Connectors an.
- **PC-Ordner (dateien.js, `window.spaceDateien`):** Vertrag «D» im Web-Repo (`docs/plans/2026-10-26-dateien.md`) ist die
  einzige Schnittstelle — neue Felder oder Methoden nur mit Versionssprung und Eintrag dort. Lesen, und seit **v2**
  (31.10.2026, Vertrag «E» Scheibe 1, `docs/plans/2026-10-31-pc-befehle.md` im Web-Repo) `schreiben(id, pfad, inhalt,
  { ueberschreiben })`: EINE Textdatei (UTF-8, ≤ 1 MB) in einer Freigabe, nachdem die Person es im Chat bestätigt hat —
  nie versteckte oder Systemnamen, nie durch einen Link, Bestehendes nur mit `ueberschreiben` und nur eine echte Datei;
  nichts wird verschoben, gelöscht oder ausgeführt; dazu `oeffnen(id, pfad)`: Datei oder Ordner der Freigabe mit dem
  Standardprogramm (`shell.openPath`), ebenfalls nur nach Bestätigung; und `ausfuehren(id, befehl, { zeitMs })`: EIN
  Befehl in der Wurzel der Freigabe (cmd.exe /c bzw. /bin/sh -c), kleine Umgebung (`umgebungFuer`, nie Schlüssel), ≤ 5 Min.,
  Ausgabe ≤ 1 MB, Prozessbaum wird bei Zeitüberschreitung beendet; was nie läuft, steht in `befehle-regeln.js` — 1:1 wie
  `src/lib/pc/befehle-regeln.ts` im Web-Repo, beide zusammen ändern. Nur Ordner, die
  die Person im System-Dialog gewählt hat (`ordnerWaehlen` nur direkt nach einem Klick, `navigator.userActivation`);
  jeder Pfad gegen die echte Wurzel aufgelöst (`realpath`, Links nach draussen unsichtbar, Wurzel ersetzt → «weg»).
  Nie freigebbar: Laufwerkswurzeln (auch `\\server\share`), Benutzerordner und darüber, versteckte Ordner,
  AppData/Library, der eigene Datenordner (Gerätetoken des Connectors!), Systemordner, Netzwerkpfade zurück auf diesen
  PC (`\\localhost\c$\…` — sonst AppData über die Hintertür) und `$`-Freigaben; zusätzlich Vergleich über die
  Datei-Identität (dev/ino). Versteckte Einträge, node_modules, Thumbs.db, desktop.ini, `~$…` erscheinen nirgends.
  Windows-Junctions auf `\??\Volume{…}` sieht `lstat` nicht als Link — Ordner darum immer per `realpath` prüfen. IPC `dateien:*` wie beim Connector nur für die App-Seiten; Antworten `{ ok, wert }` /
  `{ ok: false, meldung }`, damit die Seite die deutsche Meldung bekommt. Watcher gehören der Seite: Neuladen,
  Navigation, Absturz und Fenster-Ende räumen sie weg.
- **KI auf dem Gerät auf dem PC (lokal.js, `window.spaceLokal`, seit 29.10.2026, nur Windows):** dieselbe Brücke v1 wie die
  Handy-App — Vertrag `src/lib/lokal/bruecke.ts` im Web-Repo ist die einzige Schnittstelle (`stand`, `frage`, `hoeren`,
  `modelle`, `laden`, `abbrechen`, `entfernen`; Ereignis `lokal-stand-geaendert`; `sprechen` fehlt absichtlich → die Seite nimmt
  wie auf dem Handy `speechSynthesis`). Katalog, Dateinamen, URLs und System-Prompts stehen in `lokal-regeln.js` **1:1** wie in
  `lib/lokal/modelle.ts` / `capacitor.ts` — ändert das Web-Repo etwas, hier nachziehen, sonst antworten Handy und PC verschieden.
  Kein `llama-cpp-pro/desktop`: dessen Sidecar ist ein 5-MB-Eigenbau eines älteren llama.cpp ohne LFM3 (`cpp/llama-arch.h` von
  0.2.4 kennt nur LFM2) mit eigener Lade-API; stattdessen das offizielle Windows-Release `ggml-org/llama.cpp` **b11960 = v0.8.0**
  (28.10.2026, das erste mit LFM3), Tag und sha256 beider Zips (vulkan, cpu) in `LLAMA` gepinnt — ein anderer Tag braucht neue
  Hashes aus den Asset-Digests (`gh api repos/ggml-org/llama.cpp/releases/tags/<tag>`). Aus dem Zip kommen nur Server + DLLs
  (`benoetigteDatei`). Modelldateien: Grösse immer geprüft, sha256 gegen `lfs.oid` der Hugging-Face-Tree-API (best effort),
  `.teil` mit Range fortgesetzt. Vulkan zuerst (NVIDIA/AMD/Intel ohne Hersteller-Runtime); stirbt der Server vor `/health`
  ohne Modell-Fehler → einmal CPU-Build, gemerkt in `<userData>/lokal/lokal.json` mit dem Stand von llama.cpp (`geprueft`). Fehlt der Stand
  (bis 1.0.25 genügte ein besetzter Port) oder ist er alt, prüft der nächste Start die Grafikkarte einmal neu, ohne Download. Kaputte Modelldatei → «beschädigt — bitte
  entfernen», kein Build-Wechsel. Server: ein Slot, `--api-key` zufällig, `--no-webui`, `--reasoning off`, Kontext 4096, stoppt
  nach 15 Min. Ruhe, `stand()` wärmt vor (wie das Handy), PID in `server.json` → ein Waisenprozess nach Absturz wird beim
  nächsten Start beendet (nur wenn die PID noch `llama-server.exe` heisst). Anfragen: OpenAI-API `POST /v1/chat/completions`,
  Bild als Data-URL (`bildDataUrl`: nur JPEG/PNG/WebP), Ton als WAV-base64 `input_audio` — der Renderer dekodiert WebM/Opus zu
  WAV 16 kHz mono (Preload ist sandboxed, darf keine lokalen Dateien laden → Kopie des Encoders aus `lokal-wav.js` im Preload;
  beide zusammen ändern). IPC `lokal:*` nur für App-Seiten, Antworten `{ ok, wert }` / `{ ok: false, meldung }`. Insel-Diktat:
  Schalter `lokalDiktat` in `insel.json` (Standard an) + Infobereich «Diktat auf diesem PC» (nur wählbar, wenn das Modell da
  ist); die Pille sendet WAV, wenn `insel:einstellungen` `lokalBereit` meldet, `diktatWeg` entscheidet, bei Fehler fällt es auf
  `/api/voice/transcribe` zurück. Tests: `npm test` (lokal-regeln, lokal mit lokalem HTTP-Server + Node-Attrappe für
  llama-server); ungepackt `SPACE_LOKAL_TEST_KATALOG=<json>` mit `{ modelle, llama }` für kleine Dateien statt 1,3 GB.
  Geprüft 29.10.2026 mit `electron . --dev` (Playwright) und dem echten Modell: Vulkan auf RTX 4090, Bildfrage «Was steht da?»
  gibt den Rechnungstext wortgetreu, WAV-Diktat korrekt, Antworten 0,2–0,6 s warm; auf CPU-Build 5–30 s.

## Current State

- **KI auf dem Gerät auf dem PC (29.10.2026, Branch, noch kein Release):** `lokal.js` + Brücke `window.spaceLokal` v1 (siehe
  Rules), Kamera-Erlaubnis fürs App-Fenster, Insel-Diktat lokal, Infobereich «Diktat auf diesem PC». Noch offen: Release
  taggen (dann `v1.0.12`), auf einem PC ohne Vulkan-Treiber den CPU-Wechsel live sehen, Mac (kein llama.cpp-Binary gepinnt →
  dort gibt es die Brücke nicht, die Seite zeigt den Handy-Hinweis).
- **KI auf dem Gerät, Handy, vorbereitet (29.10.2026, nicht gebaut, nicht im Store):** `mobile/` hat die Plugins `llama-cpp-pro` 0.2.4
  (llama.cpp iOS/Android, MIT) und `@capacitor/filesystem` 8 in `package.json`, das Kamera-Recht (`NSCameraUsageDescription`,
  `android.permission.CAMERA` — fehlte bisher, der Kamera-Modus der Web-App braucht es auch ohne Modell), `android:largeHeap`
  und `PrivacyInfo.xcprivacy` (Filesystem: FileTimestamp C617.1, im pbxproj als Resource). Die Logik liegt in der Web-App
  (`src/lib/lokal/capacitor.ts` baut `window.spaceLokal` auf `Capacitor.Plugins.LlamaCpp`), die Hülle bringt nur die Plugins —
  Plan `docs/plans/2026-10-29-handy-app.md` im Web-Repo. **Blocker vor dem ersten Build:** das Plugin 0.2.4 bündelt ein
  llama.cpp mit LFM2, aber ohne LFM3 (`cpp/llama-arch.h`, prebuilt `ios/Frameworks/llama-cpp.framework`); LFM3-Omni-2B
  braucht llama.cpp ≥ v0.8.0 (b11960). Also Fork des Plugins mit aktuellem Upstream (`scripts/bootstrap.sh` bzw.
  `third_party/llama.cpp`), iOS-Framework auf dem Mac neu bauen (`scripts/ensure-llama-ios-xcframework.sh`), Android baut
  per NDK/CMake selbst. Danach `npx cap sync` (Codemagic macht das), TestFlight + Debug-APK, Modell in Einstellungen → Bot
  → «KI auf dem Gerät» laden. Lädt das Modell nicht, zeigt die Karte den Fehler des Plugins.
- **PC-Ordner, Brücke `window.spaceDateien` v1 (26.10.2026, released mit Desktop `v1.0.11`):** `ordnerWaehlen`,
  `freigaben`, `freigabeAendern`, `freigabeEntfernen`, `liste`, `alle`, `lesen`, `beobachten` nach Vertrag D. Gegenstück im
  Web-Repo: Teil E (Sync in «Meine Dateien», Live-Zugriff der Bots, `PcBruecke`, `/api/pc/*`). Geprüft mit `node --test` und
  `electron . --dev` gegen eine Testseite (Playwright, Dialog im Main-Prozess ersetzt): Wählen nur nach Klick,
  Liste/Lesen/Ausbruch, Änderungen entprellt, Neuladen räumt Watcher weg.
- **Desktop:** letztes veröffentlichtes GitHub Release ist `v1.0.18` (26.11.2026, aus `02ca84b` auf `insel`, nach dem
  Web-Release main 190ea9a5d: Termin und fertige Sitzung an der Insel, «Notiz an mich», Live-Text beim Diktat mit 90-s-Grenze
  — auf Produktion still aus, solange der Server `inselLive` nicht meldet. Geprüft am gebauten Paket mit eigenem Profil, Insel
  aus, Fenster versteckt: lädt app.space-media.ch, UA space-media/1.0.18, Brücken da; Insel-Seiten in versteckten Fenstern
  ohne eigene Fehler; kein echtes Diktat am Paket). Davor `v1.0.17` (25.11.2026, aus `89a7af7` auf Branch
  `Giannino21x/insel-diktat`: Text sofort einfügen, Wurf gleichzeitig; Infobereich «Nach Update suchen (Version x)» mit
  Ergebnis in einem Satz (`update-text.js`); Brücke gibt `taste` als Text weiter. Geprüft am gebauten Paket: echtes Diktat
  über LFM3, Text einmal im eigenen Editor). Davor `v1.0.16` (25.11.2026, aus `85c730d` auf Branch
  `Giannino21x/insel-diktat`: Blatt «Anpassen» an der Insel, Letztes Diktat, Wörter, Ziehen, Grösse/Aussehen/Mikrofon, Füllwörter,
  `insel:hallo` — vorher kamen die Einstellungen beim Fenster-Start nie an, das Diktat auf dem PC lief deshalb nie; Installer-Fix
  aus `insel`). Geprüft am gebauten Paket mit eigenem Profil: echtes Diktat über LFM3 mit WAV als Fake-Mikrofon
  (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`), Einfügen in ein eigenes WinForms-Fenster,
  Wörter gegen Staging (unverpackt, Fixture-Sitzung, Cookies per CDP). GUI-Tests nur bei Leerlauf > 5 Min (`GetLastInputInfo`;
  eigene synthetische Eingaben zählen mit). Davor `v1.0.15` (25.11.2026, Taskleiste, Ruhe im Hintergrund). Davor `v1.0.14`
  (05.11.2026, aus `6872dc1` = v1.0.13 + SME Pet als Kopf der Insel; uncommittete Arbeit einer anderen Sitzung im Ordner (Live-Fenster, `updates.js`, `beenden.js`) ist NICHT drin und kommt
  frühestens mit `v1.0.15`. Lokal gebaut in einem sauberen `git worktree` mit `npm ci`, `gh release create --target`; der Tag-Build
  scheiterte am Mac-Signieren, der Release-Job lief deshalb nicht und überschrieb nichts). Davor `v1.0.13` (02.11.2026: Schreiben und Öffnen auf dem PC nur mit Ja im
  Dialog des Hauptprozesses, Live-Freigabe und erlaubter Dateiart; `ausfuehren` ist nicht in der Brücke, der Code bleibt ungenutzt
  liegen, bis es eine Programm-Allowlist ohne Shell gibt, Web `docs/plans/2026-10-31-pc-befehle.md`). Vor jedem Release: `npm run proben` (Windows, Diktat-Karte, Ruhe der Insel, Fensterwechsel bei 100, 125 und 150 %, rot = nicht bauen) und `npm test`
  (`paket.test.js` prüft `build.files` von den Einstiegsdateien aus), danach `dist\win-unpacked` einmal starten; die Tests laufen
  aus den Quellen und sehen eine fehlende Datei nicht. Bei einem Tag bricht der Build ab, sonst kommt auch ein Mac-Installer dazu.
  Offen: Freigaben gelten pro Rechner statt pro Konto. Seit der Signatur-Prüfung (Item 88) vor jedem Release prüfen: die Live-App
  liefert `/connector/space-connector.mjs.sig` aus, sonst startet der Connector auf neuen Installationen nicht.
  Davor `v1.0.12` (30.10.2026). Davor `v1.0.11` (26.10.2026: PC-Ordner für «Dateien» — Brücke
  `window.spaceDateien` v1, nur Lesen; das App-Fenster prüft die Herkunft exakt (`fenster.js`) statt mit `startsWith`).
  Davor `v1.0.10` (23.10.2026: läuft im Hintergrund — X versteckt das
  Fenster (Windows), Symbol im Infobereich mit «SPACE öffnen» / «Mit Windows starten» / «Beenden»; Koppeln schaltet den
  Start mit Windows ein (`--im-hintergrund`, startet versteckt); `before-quit` lässt «Beenden» und Updates wirklich schliessen;
  einmaliger Hinweis, Merker in `<userData>/hintergrund.json`). Davor `v1.0.9` (23.10.2026: die App öffnet Anthropics Anmeldeseite
  selbst — `claude auth login` mit `BROWSER` = App-exe, die zweite Instanz reicht die Adresse per `second-instance` an
  die laufende App, die sie mit `shell.openExternal` aus dem Vordergrund öffnet; vorher kam der Browser über rundll32
  im Hintergrund und blieb hinter den Fenstern. Neu: nur eine App pro Benutzer (`requestSingleInstanceLock`, gepackt),
  `SPACE_USER_DATA` für Tests, Brücke v4 `anmeldeseiteOeffnen()`). Davor `v1.0.8` (23.10.2026: «Claude-Abo verbinden» öffnet immer
  Anthropics Seite «Autorisieren», auch wenn Claude Code schon angemeldet ist; nur «Autorisieren» zählt — Brücke v3,
  `anmelden({ immer: true })`). Davor `v1.0.7` (22.10.2026: «Claude-Abo verbinden» startet bei Bedarf
  die Anmeldung von Claude Code selbst — `claude auth login` öffnet Anthropics Seite im Browser, «Autorisieren», fertig;
  Brücke v2 mit `anmelden()`/`anmeldenAbbrechen()`). Davor `v1.0.6` (22.10.2026: «Eigenes Claude-Abo» ohne Terminal —
  `connector.js` koppelt diesen Rechner aus Einstellungen → Datenschutz und lässt den SPACE Connector laufen, solange die
  App offen ist). Davor `v1.0.5` (13.10.2026: Fenster, Verknüpfung und Installer heissen
  «SPACE Media Engine», der Fenstertitel folgt nicht mehr der Webseite). Davor `v1.0.4` (13.10.2026, neues App-Icon wie auf dem Handy: SPACE Bot
  im blauen Ring, aus `mobile/assets/icon-foreground.png`; `build.publish` steht jetzt in `package.json`, sonst fehlt
  `app-update.yml` im Build und die App findet keine Updates mehr). Davor `v1.0.3` (17.09.2026, Update-Banner-Neustart via
  `contextBridge` gefixt). Lokal gebaut, Release per `gh release create --target <sha>` → das neue Tag hat die
  GitHub-Actions-Pipeline gestartet (sofort per `gh run cancel` abgebrochen, sonst überschreibt deren Release-Job
  die Assets ohne passendes `latest.yml`) und Codemagic `android-release-workflow` (harmlos, kein Auto-Publish).
  Nutzer auf ≤1.0.2: Banner-Klick tut nichts → App über X schliessen installiert das Update.
- **iOS:** `master` steht auf `MARKETING_VERSION` 1.0.4 (Commit 51a9b7f, 25.09.2026): echtes Liquid Glass wie in
  der Sport-Nexus-Hülle — `UIGlassContainerEffect` + `cornerConfiguration(.capsule)`, kein `clipsToBounds` (1.0.3
  hatte das Glas abgeschnitten → matte Pille), Theme-fähig (hell/dunkel inkl. Status-Leiste), alle Glas-Parameter
  kommen aus `NativeChromeBridge.tsx` der Web-App (`glass`-Feld) — nachjustieren ohne Store-Durchlauf; optional
  Apples System-Tab-Bar unten (`useSystemTabBar`). **Codemagic `ios-workflow` manuell starten**, dann TestFlight
  testen, dann ASC 1.0.4 einreichen. Store: 1.0.3 live seit 21.08.2026 (Build 19). Die Tastatur handhabt die Web-App
  selbst (`KeyboardViewport` + `keyboard-mobile.css` im Web-Repo).
- **iOS 1.0.5 — Tab-Leiste aus der Web-App (11.10.2026):** die Hülle setzt `html[data-native-tabs]` und nimmt das
  Feld `tabs` ([{id, symbol, label, action?}]) der nativeChrome-Meldung an → Apples echte `UITabBarController`-Leiste
  unten mit genau diesen Tabs, oben nichts Natives. Welche Tabs: `src/lib/navigation/mobile-tabs.ts` im Web-Repo (pro
  Paket: SPACE Bot vs. Betrieb). `action` = Aktions-Tab (Diktat, blauer Kreis, wählt nicht aus). Ohne `tabs` gilt das
  alte Verhalten (Pille oben). Gebaut + eingereicht per Tag `ios-*` (Codemagic `ios-workflow`, `submit_to_app_store`,
  «Neu in dieser Version» aus `release_notes.json`).
- **iOS 1.0.5 (11.10.2026): Live Activity «Aufnahme läuft»** in Dynamic Island + Sperrbildschirm.
  Widget-Erweiterung `SpaceLiveActivity` (eigenes Target, Bundle-ID `ch.spacemedia.app.LiveActivity`, ab iOS 16.2,
  von Hand in `project.pbxproj` eingetragen — IDs `A71CE…`), gemeinsame `Shared/AufnahmeAttributes.swift` in beiden
  Targets, `App/LiveActivityBridge.swift` (Kanal `webkit.messageHandlers.liveActivity`, Gegenstück
  `src/lib/mobile/live-activity.ts` + `useRecording.ts` im Web-Repo). «Stopp» öffnet die App über
  `spacemedia://aufnahme/stopp` (AppDelegate → `window.__nativeAufnahme('stopp')`). Info.plist: `NSSupportsLiveActivities`,
  URL-Schema `spacemedia`, `UIBackgroundModes` audio (damit die WebView-Aufnahme bei gesperrtem Telefon weiterlaufen
  kann — auf dem Gerät prüfen, ob wirklich Ton ankommt). Signieren: der Codemagic-Schritt legt App-ID
  `ch.spacemedia.app.LiveActivity` + App-Store-Profil selbst an (`app-store-connect fetch-signing-files --create`, ASC-Key
  aus `app_store_credentials`, Schlüssel des vorhandenen Verteilungs-Zertifikats); ein vorgegebenes Profil in
  `IOS_LIVEACTIVITY_PROFILE_BASE64` hat Vorrang.
- **iOS 1.0.6 (Branch `huelle-1.0.6`, noch nicht eingereicht) — Mobile 2.0, Bauplan Etappe 3:**
  - Insel «Steno schreibt» / «Protokoll bereit» (`html[data-native-insel="2"]`), «Fertig» als App Intent
    (`AufnahmeFertigIntent`), Links `spacemedia://oeffne?pfad=…` und `spacemedia://konto/…`.
  - **Aufnahme bei gesperrtem iPhone:** `App/NativeAufnahme.swift` (Kanal `nativeAufnahme`, Flag
    `html[data-native-aufnahme="1"]`, Gegenstück `src/lib/mobile/native-recorder.ts` + `useRecording.ts`).
    `AVAudioRecorder` schreibt AAC in ADTS-Rahmen (`.aac`, 48 kbit/s Mono); alle 30 s gehen die neuen Bytes als Teil
    an `audio/upload`, am Ende `audio/finalize` — beides mit einem Aufnahme-Ticket der Web-App
    (`Authorization: Bearer`, `POST /api/meetings/[id]/audio/ticket`), nicht mit der Sitzung der WebView. Stand und
    Teile liegen in Application Support/Aufnahmen/<sitzung>; nach einem Absturz gehen sie beim nächsten Start hoch.
    Die Hülle führt die Insel während ihrer Aufnahme selbst. Notschalter im Web (`HUELLE_NIMMT_AUF`).
  - **Diktier-Kreis:** `html[data-native-kreis="1"]` — ein Aktions-Tab mit `placement: "trailing"` wird unter
    iOS 26 ein `UISearchTab` (Apples abgesetzter Kreis rechts neben der Leiste), nie ausgewählt
    (`shouldSelectTab`), gezeichnet in den `farben` der Web-App (Steno-Gelb bzw. Ring aus den Bot-Farben);
    Grössen über `glass.aktionKreis` / `glass.aktionSymbol` nachjustierbar. Vor iOS 26: Tab in der Leiste.
  - **Aktionsleiste in Liquid Glass:** `html[data-native-aktionen="1"]`, Feld `aktionen` ({text?, knoepfe:[{id, label,
    stil: haupt|neben, aus?}], akzent?, tinte?} | null) → `App/NativeAktionsleiste.swift` (iOS 26: `.glass()` /
    `.prominentGlass()` über weichem Rand; davor Material). Tipp → `window.__nativeAktion(id)`, Höhe →
    `--native-aktionen-h`. Gegenstück `src/lib/mobile/native-aktionen.ts` + `useNativeAktionsleiste` (Dokument).
    Apples Tab-Leiste geht ab iOS 18 mit `setTabBarHidden(_:animated:)` weg (Chat, Dokument).
  - **Prüfen ohne Mac:** `.github/workflows/ios-pruefen.yml` kompiliert bei Push auf `huelle-*` für den
    Simulator, ohne Signatur und ohne App Store (12.10.2026: grün mit Xcode 26.3, keine Warnungen in den eigenen
    Dateien; `UITab.selectedImage` kennt dieses SDK noch nicht). Danach Tags `testflight-1.0.6`, `testflight-1.0.6-2` (mit Aktionsleiste) → nur TestFlight.
    Auf dem Gerät prüfen: Ton bei gesperrtem iPhone, «Fertig» in der Insel, Kreis tippbar und Farben,
    Anruf während der Aufnahme, Neustart der App mitten in einer Aufnahme.
- **Android:** Store hat `versionCode 4` / 1.0.3 (gebaut vor dem `resizeOnFullScreen`-Fix — Tastatur
  überdeckt dort den WebView). `master` steht auf `versionCode 5` / `versionName 1.0.4`; AAB via
  Codemagic gebaut (`downloads/app-release-v1.0.4.aab`), Play-Upload läuft manuell. `insel` steht seit 30.12.2026 auf
  `versionCode 6` / `versionName 1.0.5` (neues Symbol, Name «SPACE Engine»), noch nicht gebaut.
  **Startsymbol (27.12.2026):** `ic_launcher*` nicht mit `capacitor-assets` neu erzeugen: Es setzt den Einzug von
  16.7 % wieder in `mipmap-anydpi-v26/*.xml`, und der dunkle Rand um den Kopf ist zurück. Die Bilder kommen aus dem
  Web-Bild `maskable-512.png`, 90 dp breit in der 108-dp-Ebene, ohne Einzug. Der Name unter dem Symbol ist
  `title_activity_main` in `values/strings.xml`, nicht nur `app_name`.
- **Eigenes Claude-Abo ohne Terminal (22.10.2026):** `connector.js` + Brücke `window.spaceConnector`, released mit
  Desktop `v1.0.6`, Anmeldung bei Claude aus der App seit `v1.0.7` (nur Claude Codes eigener Login, die Ausgabe wird
  nicht gelesen; Ergebnis kommt aus `claude auth status`). Gegenstück im Web: Karte `ClaudeAboKarte.tsx` und der Connector mit `windowsHide` (ohne das öffnet
  jeder Lauf unter Windows ein Konsolenfenster) — beide müssen live sein. Mac: noch kein DMG mit diesem Stand.
- Offene Punkte und die manuellen Store-Schritte sind in `RESUME.md` dokumentiert, die fertigen
  Store-Texte in `STORE_LISTING.md`, das Play-Setup in `PLAY_STORE_SETUP.md`.
