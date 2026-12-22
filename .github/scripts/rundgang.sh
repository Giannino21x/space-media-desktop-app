#!/usr/bin/env bash
# Rundgang in der echten iOS-Hülle (Auftrag 40, 16.12.2026): Simulator-Build mit eigener
# server.url, XCUITest je Darstellung (hell, dunkel), Bilder und Film, Übersicht im Job-Summary.
#
#   bash .github/scripts/rundgang.sh vorbereiten | bauen | laufen | zusammenfassen
#   bash .github/scripts/rundgang.sh archiv_pruefen <App.xcarchive>   (TestFlight: vor dem Hochladen)
#
# Sicherheit (öffentliches Repo): Zugangsdaten nur maskiert in der Umgebung des Tests.
# Die Protokolle von xcodebuild (darin tippt XCTest die Zugangsdaten) und die Ergebnisdatei
# (.xcresult) bleiben auf dem Runner; ins Log kommen nur die Zeilen «RUNDGANG|…» mit festen
# Sätzen aus dem Test sowie Fehler des Compilers. Ins Artefakt kommen nur Bilder, Filme und
# die Übersicht; Diagnose nur verschlüsselt (Schlüssel bei Design, nicht im Repo).
#
# Kein Modell-Lauf über einen API-Schlüssel (Regel 17.12.2026): CHAT_SENDEN=true (Modell-Läufe erlaubt: echte Nachricht
# in Weg 02, To-do anlegen in Weg 10) nur mit einem Testkonto auf der KI-Option «abo»; der Test prüft sie nach der
# Anmeldung und bricht sonst vor dem ersten Senden ab (RUNDGANG_KI_PRUEFEN, Sonde). Standard ist false; dann
# beantwortet die Sonde das Senden im Chat fest (-RundgangAntwort, Auftrag 51). WEGE=02 fährt nur diese Wege
# (00 und 11 laufen immer). SCROLL_SPAET=2 lässt die Sonde die scroll-Ereignisse des Fadens zwei Bilder später
# weitergeben, wie sie am iPhone ankommen (Auftrag 51).
set -euo pipefail

RG="${RUNNER_TEMP:?}/rundgang"
AUS="$RG/aus"
PROJEKT="mobile/ios/App/App.xcodeproj"
BUNDLE="ch.spacemedia.app"
# Merkmale, die nur der Rundgang-Build trägt: Sonde und Nachstellung des Kalenders (RundgangSonde.m).
# Steht eins davon im TestFlight-Archiv, bricht der Lauf vor dem Hochladen ab.
MERKMALE='RundgangSonde|rundgang\.sonde|RundgangKalender|__rundgangKalender|RundgangAntwort|__rundgangAntwort'

# Dateien eines App-Bündels mit einem der Merkmale (relativ zum Bündel), leer wenn keine
merkmale_in() {
  grep -rlaE "$MERKMALE" "$1" 2>/dev/null | sed "s#^$1/##" || true
}

archiv_pruefen() {
  local archiv="${1:?Pfad zum Archiv fehlt}" app treffer
  app=$(find "$archiv/Products/Applications" -maxdepth 1 -name '*.app' 2>/dev/null | head -1 || true)
  [ -n "$app" ] || { echo "::error::Im Archiv steht kein App-Bündel."; exit 1; }
  treffer=$(merkmale_in "$app")
  if [ -n "$treffer" ]; then
    echo "::error::Das TestFlight-Archiv enthält Code des Rundgangs (Sonde oder Kalender-Nachstellung):"
    echo "$treffer"
    exit 1
  fi
  echo "Archiv ohne Rundgang: keine Sonde, keine Kalender-Nachstellung in $(basename "$app")."
}

maskieren() {
  if [ -n "${RUNDGANG_EMAIL:-}" ]; then echo "::add-mask::${RUNDGANG_EMAIL}"; fi
  if [ -n "${RUNDGANG_PASSWORT:-}" ]; then echo "::add-mask::${RUNDGANG_PASSWORT}"; fi
}

vorbereiten() {
  maskieren
  mkdir -p "$AUS"
  if [ -z "${RUNDGANG_EMAIL:-}" ] || [ -z "${RUNDGANG_PASSWORT:-}" ]; then
    echo "Geheimnisse RUNDGANG_EMAIL / RUNDGANG_PASSWORT fehlen."; exit 1
  fi
  if [ "${RUNDGANG_PRODUKTION:-0}" = "1" ]; then
    # Auftrag 73 (Zweig Giannino21x/huelle-produktion, nie mergen): Hülle 1.0.11 gegen Produktion, nur mit dem
    # Prüfkonto von Apple und nur lesend (Sperre der Sonde, -RundgangNurLesen); Senden und TestFlight sind hier aus
    if ! [[ "${ADRESSE:-}" =~ ^https://app\.space-media\.ch/?$ ]]; then
      echo "Adresse nicht erlaubt: im Lauf gegen Produktion nur https://app.space-media.ch."; exit 1
    fi
    if [ "${CHAT_SENDEN:-false}" = "true" ] || [ "${TESTFLIGHT:-0}" = "1" ]; then
      echo "Gegen Produktion weder Senden noch TestFlight."; exit 1
    fi
  # Nur Vorschau-Adressen des Teams, nie Produktion (app.space-media.ch, space-media-app.vercel.app)
  elif ! [[ "${ADRESSE:-}" =~ ^https://sme-[a-z0-9-]+\.vercel\.app/?$ ]]; then
    echo "Adresse nicht erlaubt: nur https://sme-….vercel.app (Vorschau), nie Produktion."; exit 1
  fi
  echo "Adresse für den Simulator: $ADRESSE"
  node -e '
    const fs = require("fs"); const [datei, url] = process.argv.slice(1)
    const c = JSON.parse(fs.readFileSync(datei, "utf8")); c.server = { ...(c.server || {}), url }
    fs.writeFileSync(datei, JSON.stringify(c, null, 2))' mobile/ios/App/App/capacitor.config.json "${ADRESSE%/}"

  if ! ruby -e 'require "xcodeproj"' 2>/dev/null; then
    gem install xcodeproj --no-document >/dev/null 2>&1 || gem install xcodeproj --no-document --user-install >/dev/null
  fi
  ruby mobile/ios/Rundgang/ziel-einrichten.rb "$PROJEKT" mobile/ios/Rundgang

  # iPhone mit Dynamic Island, neuestes iOS 26.x
  local wahl
  wahl=$(xcrun simctl list -j runtimes devicetypes | node -e '
    const d = JSON.parse(require("fs").readFileSync(0, "utf8"))
    const rt = d.runtimes.filter(r => r.isAvailable && r.platform === "iOS" && /^26\./.test(r.version))
      .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0]
    if (!rt) { console.error("Kein iOS 26 im Simulator"); process.exit(1) }
    const namen = ["iPhone 17", "iPhone 16", "iPhone 17 Pro", "iPhone 16 Pro"]
    const typen = rt.supportedDeviceTypes?.length ? rt.supportedDeviceTypes : d.devicetypes
    const typ = namen.map(n => typen.find(t => t.name === n)).find(Boolean)
    if (!typ) { console.error("Kein passendes iPhone"); process.exit(1) }
    console.log([typ.identifier, rt.identifier, typ.name, rt.version].join("|"))')
  IFS='|' read -r TYP RUNTIME NAME VERSION <<< "$wahl"
  echo "Simulator: $NAME, iOS $VERSION"
  defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
  # Simulator stumm: der Simulator spielt über den Ton des Macs, also diesen stumm schalten (Auftrag 66)
  osascript -e 'set volume output muted true' > /dev/null 2>&1 || true
  UDID=$(xcrun simctl create Rundgang "$TYP" "$RUNTIME")
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  xcrun simctl spawn "$UDID" defaults write com.apple.Preferences DidShowContinuousPathIntroduction -bool true || true
  xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true || true
  xcrun simctl status_bar "$UDID" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 \
    --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100 || true
  {
    echo "RUNDGANG_UDID=$UDID"
    echo "RUNDGANG_GERAET=$NAME, iOS $VERSION"
  } >> "$GITHUB_ENV"
}

bauen() {
  : "${RUNDGANG_UDID:?}"
  local status=0
  xcodebuild build-for-testing -project "$PROJEKT" -scheme Rundgang -configuration Debug \
    -destination "id=$RUNDGANG_UDID" -derivedDataPath "$RG/dd" CODE_SIGNING_ALLOWED=NO \
    > "$RG/bauen.log" 2>&1 || status=$?
  grep -E "error:|\*\* TEST BUILD (SUCCEEDED|FAILED) \*\*" "$RG/bauen.log" | sort -u | head -80 || true
  if [ "$status" -eq 0 ]; then
    # Gegenprobe: dieselbe Suche wie am TestFlight-Archiv muss die Sonde im Rundgang-Build finden,
    # sonst wäre die Prüfung am Archiv blind
    local app_pfad
    app_pfad=$(find "$RG/dd/Build/Products" -maxdepth 2 -name App.app -path '*iphonesimulator*' | head -1)
    if [ -n "$app_pfad" ] && [ -n "$(merkmale_in "$app_pfad")" ]; then
      echo "Gegenprobe: die Prüfung am Archiv erkennt die Sonde im Rundgang-Build."
    else
      echo "::error::Gegenprobe gescheitert: die Prüfung am Archiv fände die Sonde nicht."
      status=1
    fi
  fi
  return $status
}

laufen() {
  maskieren
  touch "$RG/.laufbeginn"
  : "${RUNDGANG_UDID:?}"
  local app_pfad
  app_pfad=$(find "$RG/dd/Build/Products" -maxdepth 2 -name App.app -path '*iphonesimulator*' | head -1)
  [ -n "$app_pfad" ] || { echo "App.app fehlt im Build"; exit 1; }
  local diag=0
  [ "${DIAGNOSE:-false}" = "true" ] && diag=1
  testmedien || echo "Testmedien: nicht vollständig (Weg 06 meldet es)"
  for thema in hell dunkel; do
    local aussehen=light senden=0
    [ "$thema" = dunkel ] && aussehen=dark
    [ "$thema" = hell ] && [ "${CHAT_SENDEN:-false}" = "true" ] && senden=1
    # Gegen Produktion nie (Auftrag 73)
    [ "${RUNDGANG_PRODUKTION:-0}" = "1" ] && senden=0
    # Nur eine Zahl von 0 bis 10 (Eingabe aus dem Dispatch)
    local spaet="${SCROLL_SPAET:-0}"
    case "$spaet" in ''|*[!0-9]*) spaet=0 ;; esac
    [ "$spaet" -gt 10 ] && spaet=10
    echo "::group::Rundgang $thema"
    # Welcher Stand der Web-App geprüft wird: /api/version des Ziels, nur die SHA (Auftrag Chief, 17.12.2026)
    local stand
    stand=$(curl -s -m 15 "${ADRESSE%/}/api/version" 2>/dev/null | node -e '
      let d = ""; process.stdin.on("data", c => d += c).on("end", () => {
        let s = "?"; try { const v = JSON.parse(d).sha; if (/^[0-9a-f]{7,40}$/.test(v)) s = v } catch {}
        process.stdout.write(s) })' 2>/dev/null || true)
    local vorspann="RUNDGANG|--|stand|$thema|/api/version ${stand:-?}|0|"
    echo "$vorspann"
    local versuch notiz=""
    for versuch in 1 2; do
    xcrun simctl ui "$RUNDGANG_UDID" appearance "$aussehen"
    # Auftrag 93: Bedienungshilfen «Kontrast erhöhen» und «Transparenz reduzieren» für diesen Lauf
    if [ "${WEGE:-}" = "93k" ]; then
      xcrun simctl ui "$RUNDGANG_UDID" increase_contrast enabled || true
      xcrun simctl spawn "$RUNDGANG_UDID" defaults write com.apple.Accessibility EnhancedBackgroundContrastEnabled -bool true || true
    fi
    # frische App: leere Sitzung, Anmeldeseite
    xcrun simctl terminate "$RUNDGANG_UDID" "$BUNDLE" 2>/dev/null || true
    xcrun simctl uninstall "$RUNDGANG_UDID" "$BUNDLE" 2>/dev/null || true
    xcrun simctl install "$RUNDGANG_UDID" "$app_pfad"
    xcrun simctl privacy "$RUNDGANG_UDID" grant microphone "$BUNDLE" 2>/dev/null || true
    xcrun simctl privacy "$RUNDGANG_UDID" grant photos "$BUNDLE" 2>/dev/null || true
    # Film erst nach der Anmeldung: beim Anmelden steht die Adresse des Kontos im Feld. Der Test legt
    # .film-los-<thema> in die Ausgabe, sobald die Anmeldung durch ist (Punktdateien: nie im Artefakt).
    rm -f "$AUS/.film-los-$thema" "$AUS/.film-pause-$thema" "$AUS/.film-steht-$thema"
    film_schleife "$thema" > "$RG/film-$thema.log" 2>&1 &
    local film=$!
    local start=$SECONDS
    TEST_RUNNER_RUNDGANG_EMAIL="$RUNDGANG_EMAIL" \
    TEST_RUNNER_RUNDGANG_PASSWORT="$RUNDGANG_PASSWORT" \
    TEST_RUNNER_RUNDGANG_THEMA="$thema" \
    TEST_RUNNER_RUNDGANG_AUSGABE="$AUS" \
    TEST_RUNNER_RUNDGANG_CHAT_SENDEN="$senden" \
    TEST_RUNNER_RUNDGANG_WEGE="${WEGE:-}" \
    TEST_RUNNER_RUNDGANG_SCROLL_SPAET="$spaet" \
    TEST_RUNNER_RUNDGANG_DIAGNOSE="$diag" \
    TEST_RUNNER_RUNDGANG_PRODUKTION="${RUNDGANG_PRODUKTION:-0}" \
      xcodebuild test-without-building -project "$PROJEKT" -scheme Rundgang \
        -destination "id=$RUNDGANG_UDID" -derivedDataPath "$RG/dd" \
        -resultBundlePath "$RG/ergebnis-$thema.xcresult" \
        -test-timeouts-enabled YES -default-test-execution-time-allowance 2400 -maximum-test-execution-time-allowance 2400 \
        2>&1 | tee "$RG/test-$thema.log" | grep --line-buffered -E '^RUNDGANG\|' || true
    film_beenden "$film" "$thema"
    echo "Dauer $thema: $(( (SECONDS - start) / 60 )) min $(( (SECONDS - start) % 60 )) s"
    echo "$thema$([ "$versuch" = 2 ] && echo -wiederholt) $(( SECONDS - start ))" >> "$RG/dauer.txt"
    # Früh unterbrochen (Lauf 8 und 50011714057 hell: Test endete nach der Anmeldeseite): einmal frisch wiederholen,
    # nur vor Weg 03, damit kein Weg doppelt zählt; die Chat-Nachricht geht nie zweimal hinaus
    local wege
    wege=$(grep -c -E '^RUNDGANG\|[0-9]{2}\|' "$RG/test-$thema.log" || true)
    if [ "$versuch" = 1 ] && [ "${wege:-0}" -lt 3 ] && { [ -f "$AUS/.unterbrochen-$thema" ] || [ "${wege:-0}" -eq 0 ]; }; then
      notiz="RUNDGANG|--|wiederholt|$thema|Durchgang nach ${wege:-0} Wegen unterbrochen, einmal frisch wiederholt|0|"
      echo "$notiz"
      echo "$thema: erster Versuch nach ${wege:-0} Wegen unterbrochen (wiederholt)" >> "$RG/gebrochen.txt"
      grep -q -E '^RUNDGANG\|02\|chat\|' "$RG/test-$thema.log" && senden=0
      mv -f "$RG/test-$thema.log" "$RG/test-$thema-1.log"
      rm -rf "$RG/ergebnis-$thema-1.xcresult"; mv -f "$RG/ergebnis-$thema.xcresult" "$RG/ergebnis-$thema-1.xcresult" 2>/dev/null || true
      mv -f "$AUS/ergebnis-$thema.jsonl" "$RG/ergebnis-$thema-1.jsonl" 2>/dev/null || true
      rm -f "$AUS/.unterbrochen-$thema" "$AUS"/film-"$thema"-*.mp4
      continue
    fi
    break
    done
    [ -n "$notiz" ] && vorspann="$vorspann"$'\n'"$notiz"
    { echo "$vorspann"; cat "$RG/test-$thema.log"; } > "$RG/test-$thema.log.neu"; mv -f "$RG/test-$thema.log.neu" "$RG/test-$thema.log"
    # Rot nur, wenn der Test selbst bricht (Chief, 17.12.2026): keine Zeilen, unterbrochen oder nicht bis Weg 11.
    # Gescheiterte Wege allein sind App-Befunde: der Lauf endet grün, die Befunde stehen in der Zusammenfassung
    if ! grep -q -E '^RUNDGANG\|[0-9]{2}\|' "$RG/test-$thema.log"; then
      echo "$thema: keine Zeilen vom Test" >> "$RG/gebrochen.txt"
    elif [ -f "$AUS/.unterbrochen-$thema" ]; then
      echo "$thema: Test in Weg $(grep -E '^RUNDGANG\|[0-9]{2}\|.*Test unterbrochen' "$RG/test-$thema.log" | tail -1 | cut -d'|' -f2-3 | tr '|' ' ') unterbrochen" >> "$RG/gebrochen.txt"
    elif ! grep -q -E '^RUNDGANG\|11\|' "$RG/test-$thema.log"; then
      echo "$thema: Durchgang endete vor Weg 11" >> "$RG/gebrochen.txt"
    fi
    rm -f "$AUS/.unterbrochen-$thema"
    # Film kleiner rechnen (macOS avconvert, 1080 hoch); scheitert es, bleibt das Original
    for teil in "$AUS"/film-"$thema"-*.mp4; do
      [ -s "$teil" ] || continue
      command -v avconvert > /dev/null || break
      if avconvert --source "$teil" --output "$RG/film-klein.mp4" --preset Preset1920x1080 --replace > /dev/null 2>&1 \
        && [ -s "$RG/film-klein.mp4" ]; then
        echo "$(basename "$teil"): $(( $(stat -f%z "$teil") / 1048576 )) MB -> $(( $(stat -f%z "$RG/film-klein.mp4") / 1048576 )) MB"
        mv -f "$RG/film-klein.mp4" "$teil"
      fi
    done
    # oben liefen nur die festen Zeilen aus dem Test mit; hier das Ende von xcodebuild
    grep -q -E '^RUNDGANG\|' "$RG/test-$thema.log" || echo "Keine Zeilen vom Test."
    grep -E "^\*\* TEST (EXECUTE )?(SUCCEEDED|FAILED) \*\*|Testing failed:|error: .*(launch|install|Runner)" "$RG/test-$thema.log" | sort -u | head -10 || true
    # Hergang des Tests aus xcodebuild: nur feste Muster, Adresse und Passwort durch *** ersetzt (dazu maskiert GitHub sie)
    grep -E "Test Case .*(started|passed|failed|skipped)|Executed [0-9]+ test|Restarting after|unexpected exit|[Cc]rash|Test runner|Early unexpected|Failing tests|skipped" "$RG/test-$thema.log" \
      | ohne_geheimnis | cut -c1-240 | head -20 || true
    # Rückfall: konnte der Test keine Bilder auf den Mac schreiben, die Anhänge aus dem Ergebnis holen
    if ! ls "$AUS"/*-"$thema".png > /dev/null 2>&1 && [ -d "$RG/ergebnis-$thema.xcresult" ]; then
      echo "Bilder aus den Anhängen"
      xcrun xcresulttool export attachments --path "$RG/ergebnis-$thema.xcresult" --output-path "$RG/anhang-$thema" > /dev/null 2>&1 || true
      if [ -f "$RG/anhang-$thema/manifest.json" ]; then
        node -e '
          const fs = require("fs"), path = require("path"); const [ordner, ziel] = process.argv.slice(1)
          for (const test of JSON.parse(fs.readFileSync(path.join(ordner, "manifest.json"), "utf8")))
            for (const a of test.attachments || []) {
              const name = (a.suggestedHumanReadableName || "").split("_")[0]
              if (/^weg-[0-9]{2}-[a-z0-9-]+$/.test(name)) fs.copyFileSync(path.join(ordner, a.exportedFileName), path.join(ziel, name + ".png"))
            }' "$RG/anhang-$thema" "$AUS"
      fi
    fi
    grep -E '^RUNDGANG\|' "$RG/test-$thema.log" > "$RG/zeilen-$thema.txt" || true
    echo "::endgroup::"
  done
  absturzberichte
}

# Absturzberichte der Hülle (ch.spacemedia.app) seit dem Beginn von «laufen» (Auftrag 66): je Bericht nur Zeit, Art der
# Ausnahme, Ende und die obersten Symbole des Codes im abgestürzten Faden, nie weitere Felder des Berichts
absturzberichte() {
  local liste
  liste=$(find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -newer "$RG/.laufbeginn" 2>/dev/null || true)
  node -e '
    const fs = require("fs")
    let n = 0
    for (const f of (process.argv[1] || "").split("\n").filter(Boolean)) {
      let kopf, inhalt
      try { const t = fs.readFileSync(f, "utf8"), i = t.indexOf("\n"); kopf = JSON.parse(t.slice(0, i)); inhalt = JSON.parse(t.slice(i + 1)) } catch { continue }
      if (kopf.bundleID !== "ch.spacemedia.app") continue
      n++
      const ex = inhalt.exception || {}, ende = inhalt.termination || {}, bilder = inhalt.usedImages || []
      const faden = (inhalt.threads || [])[inhalt.faultingThread] || {}
      console.log(`Absturz ${n}: ${kopf.timestamp || "?"}, ${ex.type || "?"} ${ex.signal || ""}, Ende ${ende.namespace || "?"} ${ende.code ?? ""}`)
      for (const fr of (faden.frames || []).slice(0, 8)) console.log(`    ${fr.symbol || "?"} (${(bilder[fr.imageIndex] || {}).name || "?"})`)
    }
    console.log(`Absturzberichte der Hülle seit Beginn: ${n}`)
  ' "$liste"
}

# Erfundenes Bild in die Fotomediathek und erfundene PDF nach «Auf meinem iPhone» (Weg 06 mit nativer Auswahl der
# Hülle: «Foto wählen» öffnet die Fotomediathek, «Datei wählen» die Dateien-App). Beide entstehen hier, ohne echte Daten.
testmedien() {
  local ordner="$RG/medien" bild pdf gruppe ablage
  mkdir -p "$ordner"
  bild="$ordner/rundgang-bild-erfunden.png"
  pdf="$ordner/Rundgang-Beleg (erfunden).pdf"
  python3 - "$bild" "$pdf" <<'PY'
import struct, sys, zlib
bild, pdf = sys.argv[1], sys.argv[2]
# PNG 640x420: blauer Grund, heller Balken (erfunden, ohne Text)
b, h = 640, 420
zeilen = b''.join(b'\x00' + b''.join((bytes((235, 240, 250)) if 150 <= y < 270 and 80 <= x < 560 else bytes((40, 90, 200))) for x in range(b)) for y in range(h))
def stueck(art, daten):
    return struct.pack('>I', len(daten)) + art + daten + struct.pack('>I', zlib.crc32(art + daten) & 0xffffffff)
with open(bild, 'wb') as f:
    f.write(b'\x89PNG\r\n\x1a\n' + stueck(b'IHDR', struct.pack('>IIBBBBB', b, h, 8, 2, 0, 0, 0))
            + stueck(b'IDAT', zlib.compress(zeilen, 9)) + stueck(b'IEND', b''))
# PDF eine Seite mit dem Satz «Rundgang-Beleg (erfunden)», Verweistabelle mit echten Abständen
inhalt = b'BT /F1 24 Tf 72 720 Td (Rundgang-Beleg \\(erfunden\\)) Tj ET'
objekte = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
           b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
           b'<< /Length %d >>\nstream\n' % len(inhalt) + inhalt + b'\nendstream',
           b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
aus = b'%PDF-1.4\n'
lagen = []
for i, o in enumerate(objekte, 1):
    lagen.append(len(aus))
    aus += b'%d 0 obj\n' % i + o + b'\nendobj\n'
xref = len(aus)
aus += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objekte) + 1) + b''.join(b'%010d 00000 n \n' % l for l in lagen)
aus += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objekte) + 1, xref)
open(pdf, 'wb').write(aus)
PY
  xcrun simctl addmedia "$RUNDGANG_UDID" "$bild" || return 1
  # Die Dateien-App einmal starten, damit «Auf meinem iPhone» (LocalStorage) angelegt ist
  xcrun simctl launch "$RUNDGANG_UDID" com.apple.DocumentsApp > /dev/null 2>&1 || true
  sleep 6
  xcrun simctl terminate "$RUNDGANG_UDID" com.apple.DocumentsApp > /dev/null 2>&1 || true
  gruppe=$(xcrun simctl get_app_container "$RUNDGANG_UDID" com.apple.DocumentsApp groups 2>/dev/null \
    | awk -F'\t' '/FileProvider.LocalStorage/ {print $2; exit}')
  if [ -z "$gruppe" ]; then
    gruppe=$(find "$HOME/Library/Developer/CoreSimulator/Devices/$RUNDGANG_UDID/data/Containers/Shared/AppGroup" \
      -maxdepth 2 -name "File Provider Storage" -print -quit 2>/dev/null | xargs -0 -I{} dirname "{}" 2>/dev/null || true)
  fi
  [ -n "$gruppe" ] || { echo "Testmedien: Ablage «Auf meinem iPhone» nicht gefunden"; return 1; }
  ablage="$gruppe/File Provider Storage"
  mkdir -p "$ablage"
  cp -f "$pdf" "$ablage/"
  echo "Testmedien: Bild in der Fotomediathek, PDF in «Auf meinem iPhone»"
}

# stdin nach stdout, Adresse und Passwort des Testkontos wörtlich durch *** ersetzt (ENVIRON: keine Escape-Auswertung)
ohne_geheimnis() {
  A="${RUNDGANG_EMAIL:-}" B="${RUNDGANG_PASSWORT:-}" awk '
    function weg(s, t,   i) { if (t == "") return s; while ((i = index(s, t)) > 0) s = substr(s, 1, i - 1) "***" substr(s, i + length(t)); return s }
    { print weg(weg($0, ENVIRON["A"]), ENVIRON["B"]) }'
}

# Film in Teilen (film-<thema>-01.mp4, -02 …): wartet auf .film-los-<thema>, nimmt auf, solange die Marke liegt.
# Legt der Test .film-pause-<thema> hin (Blatt mit der Adresse des Kontos), schliesst die Schleife den Teil ab
# (SIGINT) und bestätigt mit .film-steht-<thema>; ohne Pause beginnt der nächste Teil.
film_schleife() {
  local thema="$1" teil=0 rec="" fehl=0 beginn
  for _ in $(seq 1 1200); do [ -f "$AUS/.film-los-$thema" ] && break; sleep 0.5; done
  [ -f "$AUS/.film-los-$thema" ] || return 0
  while [ -f "$AUS/.film-los-$thema" ]; do
    if [ -f "$AUS/.film-pause-$thema" ]; then
      touch "$AUS/.film-steht-$thema"; sleep 0.3; continue
    fi
    rm -f "$AUS/.film-steht-$thema"
    teil=$((teil + 1)); beginn=$SECONDS
    xcrun simctl io "$RUNDGANG_UDID" recordVideo --codec=h264 --force "$AUS/film-$thema-$(printf %02d "$teil").mp4" &
    rec=$!
    while kill -0 "$rec" 2>/dev/null && [ -f "$AUS/.film-los-$thema" ] && [ ! -f "$AUS/.film-pause-$thema" ]; do
      sleep 0.3
    done
    kill -INT "$rec" 2>/dev/null || true
    # Einen langen Teil schreibt recordVideo nach SIGINT erst fertig (Lauf 50049627877: über 15 s); bis 30 s warten
    for _ in $(seq 1 60); do kill -0 "$rec" 2>/dev/null || break; sleep 0.5; done
    kill -KILL "$rec" 2>/dev/null || true
    wait "$rec" 2>/dev/null || true
    # bricht die Aufnahme sofort ab (Simulator weg), nicht endlos neu beginnen
    if [ $((SECONDS - beginn)) -lt 3 ] && [ ! -f "$AUS/.film-pause-$thema" ]; then
      fehl=$((fehl + 1)); [ "$fehl" -ge 5 ] && { echo "Aufnahme bricht immer wieder ab"; return 0; }; sleep 2
    fi
  done
}

# Film beenden: Marke weg, die Schleife schliesst den laufenden Teil ab (SIGINT); hängt sie, nach 30 s KILL.
film_beenden() {
  local pid="$1" thema="$2"
  if [ -f "$AUS/.film-los-$thema" ]; then
    sleep 1
    rm -f "$AUS/.film-los-$thema"
  else
    # der Test kam nie über die Anmeldung: die Schleife wartet noch auf die Marke
    kill -TERM "$pid" 2>/dev/null || true
  fi
  for _ in $(seq 1 60); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  if kill -0 "$pid" 2>/dev/null; then
    kill -KILL "$pid" 2>/dev/null || true
    pkill -INT -f "recordVideo.*/film-$thema-" 2>/dev/null || true
  fi
  wait "$pid" 2>/dev/null || true
  rm -f "$AUS/.film-pause-$thema" "$AUS/.film-steht-$thema"
}

zusammenfassen() {
  local s="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
  {
    echo "## Rundgang in der Hülle"
    echo
    echo "Adresse: \`${ADRESSE:-?}\` · Gerät: ${RUNDGANG_GERAET:-?}"
    if [ -n "${GH_TOKEN:-}" ]; then
      gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/jobs" --jq '.jobs[0].started_at' > "$RG/job-start.txt" 2>/dev/null || true
      gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID" --jq '.created_at' > "$RG/lauf-start.txt" 2>/dev/null || true
      node -e '
        const fs = require("fs"); const lies = f => { try { return new Date(fs.readFileSync(f, "utf8").trim()) } catch { return null } }
        const [lauf, job] = [lies(process.argv[1]), lies(process.argv[2])]
        if (!lauf || !job || isNaN(lauf) || isNaN(job)) process.exit(0)
        const min = ms => (ms / 60000).toFixed(1)
        console.log(`Wartezeit auf den Runner: ${min(job - lauf)} min · Laufzeit des Jobs bis hier: ${min(Date.now() - job)} min`)
      ' "$RG/lauf-start.txt" "$RG/job-start.txt" || true
    fi
    if [ -f "$RG/dauer.txt" ]; then
      echo
      awk '{ printf "Durchgang %s: %d min %d s · ", $1, $2 / 60, $2 % 60 } END { print "" }' "$RG/dauer.txt"
    fi
    echo
    { cat "$RG"/zeilen-*.txt 2>/dev/null || true; } | node -e '
      const zeilen = require("fs").readFileSync(0, "utf8").split("\n").filter(z => z.startsWith("RUNDGANG|"))
      const wege = new Map(), beobachtungen = []
      for (const z of zeilen) {
        const [, nr, weg, thema, status, sek, grund] = z.split("|")
        if (nr === "--") { beobachtungen.push(`${weg} (${thema}): ${status}`); continue }
        const k = nr + " " + weg
        if (!wege.has(k)) wege.set(k, {})
        wege.get(k)[thema] = { status, sek, grund }
      }
      const zeichen = { bestanden: "✅ bestanden", gescheitert: "❌ gescheitert", hinweis: "⚠️ Hinweis" }
      const zelle = e => e ? `${zeichen[e.status] || e.status} (${e.sek} s)` : "–"
      console.log("| Weg | hell | dunkel | Grund |")
      console.log("|---|---|---|---|")
      for (const [k, t] of wege) {
        const gruende = [...new Set([t.hell?.grund, t.dunkel?.grund].filter(Boolean))].join(" · ")
        console.log(`| ${k} | ${zelle(t.hell)} | ${zelle(t.dunkel)} | ${gruende} |`)
      }
      const alle = [...wege.values()].flatMap(t => Object.values(t))
      const n = s => alle.filter(e => e.status === s).length
      console.log(`\n${n("bestanden")} bestanden, ${n("gescheitert")} gescheitert, ${n("hinweis")} mit Hinweis.`)
      if (beobachtungen.length) console.log("\nBeobachtungen ausserhalb der Wege: " + [...new Set(beobachtungen)].join(" · "))
      if (alle.length === 0) console.log("Der Test hat keine Wege gemeldet (Bau oder Start gescheitert, siehe Log).")
      require("fs").writeFileSync(process.argv[1], alle.length ? String(n("gescheitert")) : "keine")' "$RG/gescheitert.txt"
    if [ -s "$RG/gebrochen.txt" ]; then
      echo
      echo "**Lauf rot: der Test ist gebrochen.** $(tr '\n' ';' < "$RG/gebrochen.txt" | sed 's/;$//; s/;/; /g')"
    elif [ "$(cat "$RG/gescheitert.txt" 2>/dev/null)" != "0" ] && [ "$(cat "$RG/gescheitert.txt" 2>/dev/null)" != "keine" ]; then
      echo
      echo "**Lauf grün mit App-Befunden:** Der Test lief in beiden Durchgängen ganz durch. Die gescheiterten Wege oben sind Befunde der App, mit Bild im Artefakt."
    fi
    echo
    echo "Bilder: $(ls "$AUS"/*.png 2>/dev/null | wc -l | tr -d ' ') · Filme: $(ls "$AUS"/*.mp4 2>/dev/null | wc -l | tr -d ' ') (Artefakt rundgang-$GITHUB_RUN_NUMBER, 7 Tage)"
  } >> "$s"

  # Diagnose nur verschlüsselt (öffentlicher Schlüssel im Repo, privater bei Design)
  if [ -d "$AUS/diagnose" ]; then
    if [ "${DIAGNOSE:-false}" = "true" ] && ls "$AUS/diagnose"/*.txt > /dev/null 2>&1; then
      local schluessel iv
      schluessel=$(openssl rand -hex 32)
      iv=$(openssl rand -hex 16)
      tar -C "$AUS" -czf "$RG/diagnose.tgz" diagnose
      openssl enc -aes-256-cbc -K "$schluessel" -iv "$iv" -in "$RG/diagnose.tgz" -out "$AUS/diagnose.tgz.enc"
      printf "%s %s" "$schluessel" "$iv" | openssl pkeyutl -encrypt -pubin -inkey mobile/ios/Rundgang/diagnose.pem \
        -out "$AUS/diagnose.schluessel.enc"
      rm -f "$RG/diagnose.tgz"
      schluessel=""; iv=""
    fi
    rm -rf "$AUS/diagnose"
  fi
  rm -f "$AUS"/ergebnis-*.jsonl.tmp
  ls -la "$AUS" | tail -n +2 | awk '{print $5, $9}'
}

"$@"
