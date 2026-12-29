#!/usr/bin/env bash
# Rundgang vor jedem Release (Item 525, 28.12.2026) in der echten iOS-Hülle. Workflow: rundgang-release.yml.
#
#   bash .github/scripts/rundgang-release.sh bauen     einmal, mit Xcode 26 wie der TestFlight-Build
#   bash .github/scripts/rundgang-release.sh fahren    je iOS (KENNUNG=neu|26) und Darstellung (THEMA=hell|dunkel)
#
# Dieselbe Hülle läuft auf beiden iOS: Mit Xcode 27 gebaut verhielte sie sich anders als der Build auf dem iPhone.
#
# Sicherheit (öffentliches Repo) wie in rundgang.sh: Zugangsdaten nur maskiert in der Umgebung des Tests; Protokoll und
# .xcresult von xcodebuild bleiben auf dem Runner, ins Log und ins Artefakt kommen nur die Zeilen «RUNDGANG|…».
# Der Film läuft nur auf dem Weg 16, nie beim Anmelden. chat_senden gibt es hier nicht.
set -euo pipefail

RG="${RUNNER_TEMP:?}/rundgang"
# Arbeitsordner des Tests; was ins Artefakt darf, kopiert «fahren» am Ende nach ABLAGE
AUS="$RG/aus"
ABLAGE="$RG/ablage"
PROJEKT="mobile/ios/App/App.xcodeproj"
BUNDLE="ch.spacemedia.app"
mkdir -p "$AUS" "$ABLAGE"

# Neustes fertiges Xcode einer Hauptversion. Auf dem Runner zeigt z. B. Xcode_27.3.app auf Xcode_27.3_Release_Candidate.app:
# Verweise zuerst auflösen, dann alles ausser «Xcode_<Zahl>.app» weglassen.
xcode_waehlen() {
  local haupt="$1" pfad echt wahl=""
  wahl=$(for pfad in /Applications/Xcode_"$haupt"*.app; do
    [ -e "$pfad" ] || continue
    echt=$(cd "$pfad" && pwd -P)
    if [[ "$(basename "$echt")" =~ ^Xcode_[0-9]+(\.[0-9]+)*\.app$ ]]; then echo "$echt"; fi
  done | sort -u -V | tail -1)
  [ -n "$wahl" ] || { echo "::error::Kein fertiges Xcode $haupt auf dem Runner"; ls -d /Applications/Xcode*.app; exit 1; }
  sudo xcode-select -s "$wahl"
  echo "Xcode: $(basename "$wahl"), $(xcodebuild -version | tr '\n' ' ')"
}

adresse_pruefen() {
  # Nur Vorschau-Adressen des Teams, nie Produktion
  if ! [[ "${ADRESSE:-}" =~ ^https://sme-[a-z0-9-]+\.vercel\.app/?$ ]]; then
    echo "::error::Adresse nicht erlaubt: nur https://sme-….vercel.app, nie Produktion."; exit 1
  fi
}

bauen() {
  adresse_pruefen
  xcode_waehlen 26
  (cd mobile && npm ci --no-audit --no-fund --ignore-scripts && npx cap sync ios)
  node -e '
    const fs = require("fs"); const [datei, url] = process.argv.slice(1)
    const c = JSON.parse(fs.readFileSync(datei, "utf8")); c.server = { ...(c.server || {}), url }
    fs.writeFileSync(datei, JSON.stringify(c, null, 2))' mobile/ios/App/App/capacitor.config.json "${ADRESSE%/}"
  if ! ruby -e 'require "xcodeproj"' 2>/dev/null; then
    gem install xcodeproj --no-document >/dev/null 2>&1 || gem install xcodeproj --no-document --user-install >/dev/null
  fi
  ruby mobile/ios/Rundgang/ziel-einrichten.rb "$PROJEKT" mobile/ios/Rundgang
  # Pakete vorab holen, einmal nachfassen: am 29.12.2026 brach ein ganzer Lauf ab, weil der Paket-Ordner beim Holen fehlte
  local pakete=(xcodebuild -resolvePackageDependencies -project "$PROJEKT" -scheme Rundgang -derivedDataPath "$RG/dd")
  "${pakete[@]}" > "$RG/pakete.log" 2>&1 || { echo "Pakete: zweiter Versuch"; sleep 10; "${pakete[@]}" > "$RG/pakete.log" 2>&1 || true; }
  local status=0
  xcodebuild build-for-testing -project "$PROJEKT" -scheme Rundgang -configuration Debug \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$RG/dd" \
    ARCHS='arm64 x86_64' ONLY_ACTIVE_ARCH=NO COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO \
    > "$RG/bauen.log" 2>&1 || status=$?
  grep -E "error:|\*\* TEST BUILD (SUCCEEDED|FAILED) \*\*" "$RG/bauen.log" | sort -u | head -60 || true
  [ "$status" -eq 0 ] || { tail -5 "$RG/bauen.log"; exit "$status"; }
  # tar behält Rechte und Verweise, die das Artefakt sonst verliert
  tar -C "$RG/dd/Build" -czf "$RG/huelle.tgz" Products
  ls -la "$RG/huelle.tgz" | awk '{print "Hülle gepackt:", int($5 / 1048576), "MB"}'
}

# Neuste fertige Laufzeit, die zum gewählten Xcode passt und ein iPhone 17 oder 16 kennt (27.1 gibt es nur für iPhone Duo).
# Ein Build, der auf einen Kleinbuchstaben endet, ist eine Beta.
laufzeit_waehlen() {
  local haupt="$1" sdk
  sdk=$(xcrun --sdk iphonesimulator --show-sdk-version)
  xcrun simctl list -j runtimes devicetypes | node -e '
    const [haupt, sdk] = process.argv.slice(1)
    const d = JSON.parse(require("fs").readFileSync(0, "utf8"))
    const vgl = (a, b) => a.localeCompare(b, undefined, { numeric: true })
    const namen = ["iPhone 17", "iPhone 16", "iPhone 17 Pro", "iPhone 16 Pro"]
    const wahl = d.runtimes
      .filter(r => r.isAvailable && r.platform === "iOS" && r.version.split(".")[0] === haupt && !/[a-z]$/.test(r.buildversion || ""))
      .filter(r => vgl(r.version.split(".").slice(0, 2).join("."), sdk) <= 0)
      .map(r => { const t = r.supportedDeviceTypes?.length ? r.supportedDeviceTypes : d.devicetypes
        return { r, typ: namen.map(n => t.find(x => x.name === n)).find(Boolean) } })
      .filter(x => x.typ).sort((a, b) => vgl(b.r.version, a.r.version))[0]
    if (!wahl) { console.error("Keine passende iOS-Laufzeit " + haupt + ", vorhanden: " + d.runtimes.map(r => r.name + " " + r.buildversion).join(", ")); process.exit(1) }
    console.log([wahl.typ.identifier, wahl.r.identifier, wahl.typ.name, wahl.r.version + " (" + wahl.r.buildversion + ")"].join("|"))' "$haupt" "$sdk"
}

simulator() {
  local haupt="$1" wahl typ runtime d
  wahl=$(laufzeit_waehlen "$haupt")
  IFS='|' read -r typ runtime NAME VERSION <<< "$wahl"
  GERAET="$NAME, iOS $VERSION"
  echo "Simulator: $GERAET"
  defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
  osascript -e 'set volume output muted true' > /dev/null 2>&1 || true
  UDID=$(xcrun simctl create Rundgang "$typ" "$runtime")
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b > /dev/null
  for d in com.apple.Preferences com.apple.keyboard.preferences; do
    xcrun simctl spawn "$UDID" defaults write "$d" DidShowContinuousPathIntroduction -bool true || true
  done
  xcrun simctl status_bar "$UDID" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 \
    --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100 || true
  xcrun simctl ui "$UDID" appearance "$([ "$THEMA" = dunkel ] && echo dark || echo light)"
}

# Erfundene PDF nach «Auf meinem iPhone» (Weg 67, Anhang aus der Dateien-App); entsteht hier, ohne echte Daten. Wie testmedien
# in rundgang.sh, nur ohne Bild: die Fotomediathek des Simulators hat eigene
beleg_ablegen() {
  local pdf="$RG/Rundgang-Beleg (erfunden).pdf" gruppe=""
  python3 - "$pdf" <<'PY'
import sys
inhalt = b'BT /F1 24 Tf 72 720 Td (Rundgang-Beleg \\(erfunden\\)) Tj ET'
objekte = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
           b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
           b'<< /Length %d >>\nstream\n' % len(inhalt) + inhalt + b'\nendstream',
           b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
aus, lagen = b'%PDF-1.4\n', []
for i, o in enumerate(objekte, 1):
    lagen.append(len(aus))
    aus += b'%d 0 obj\n' % i + o + b'\nendobj\n'
xref = len(aus)
aus += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objekte) + 1) + b''.join(b'%010d 00000 n \n' % l for l in lagen)
aus += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objekte) + 1, xref)
open(sys.argv[1], 'wb').write(aus)
PY
  # Die Dateien-App einmal starten, damit «Auf meinem iPhone» (LocalStorage) angelegt ist
  for _ in 1 2 3; do
    xcrun simctl launch "$UDID" com.apple.DocumentsApp > /dev/null 2>&1 || true
    sleep 8
    gruppe=$(xcrun simctl get_app_container "$UDID" com.apple.DocumentsApp groups 2>/dev/null \
      | awk -F'\t' '/FileProvider.LocalStorage/ {print $2; exit}' || true)
    [ -z "$gruppe" ] || break
  done
  xcrun simctl terminate "$UDID" com.apple.DocumentsApp > /dev/null 2>&1 || true
  if [ -z "$gruppe" ]; then echo "::warning::«Auf meinem iPhone» nicht gefunden, die PDF fehlt"; return 0; fi
  mkdir -p "$gruppe/File Provider Storage"
  cp -f "$pdf" "$gruppe/File Provider Storage/"
  echo "Erfundene PDF liegt in «Auf meinem iPhone»"
}

# stdin nach stdout, Adresse und Passwort des Testkontos wörtlich durch *** ersetzt
ohne_geheimnis() {
  A="${RUNDGANG_EMAIL:-}" B="${RUNDGANG_PASSWORT:-}" awk '
    function weg(s, t,   i) { if (t == "") return s; while ((i = index(s, t)) > 0) s = substr(s, 1, i - 1) "***" substr(s, i + length(t)); return s }
    { print weg(weg($0, ENVIRON["A"]), ENVIRON["B"]); fflush() }'
}

# Wünsche des Tests an den Mac, je Wunsch eigene Marken im Ausgabeordner:
#   .film-<Name>.an    aufnehmen, .laeuft = Aufnahme läuft, .aus = Ende, .fertig = geschrieben. Der Film kommt nur ins Artefakt,
#                      wenn der Test .ok hinlegt (keine Kontoadresse im Bild): ein Film lässt sich nicht schwärzen.
#   .ruhig-<an|aus>    «Bewegung reduzieren» am Simulator, .ruhig-<an|aus>.steht = gesetzt
helfer() {
  local an name rec log w
  while [ ! -f "$AUS/.helfer-ende" ]; do
    for w in an aus; do
      if [ -f "$AUS/.ruhig-$w" ] && [ ! -f "$AUS/.ruhig-$w.steht" ]; then
        xcrun simctl spawn "$UDID" defaults write com.apple.Accessibility ReduceMotionEnabled -bool "$([ "$w" = an ] && echo true || echo false)" || true
        touch "$AUS/.ruhig-$w.steht"
      fi
    done
    # Textgrösse des iPhones (Weg 54); der Test legt .gross-<Stufe> an und wartet auf .steht
    for w in "$AUS"/.gross-*; do
      case "$w" in *.steht) continue ;; esac
      if [ ! -f "$w" ] || [ -f "$w.steht" ]; then continue; fi
      if xcrun simctl ui "$UDID" content_size "${w##*/.gross-}"; then touch "$w.steht"; fi
    done
    # Freigabe des Mikrofons (Weg s3); das System beendet dabei die App
    for w in revoke grant; do
      if [ -f "$AUS/.mikro-$w" ] && [ ! -f "$AUS/.mikro-$w.steht" ]; then
        if xcrun simctl privacy "$UDID" "$w" microphone "$BUNDLE"; then touch "$AUS/.mikro-$w.steht"; fi
      fi
    done
    for an in "$AUS"/.film-*.an; do
      [ -f "$an" ] || continue
      an="${an%.an}"
      if [ -f "$an.fertig" ]; then continue; fi
      name="${an##*/.film-}"
      log="$RG/film-$1-$name.log"
      xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$RG/film-$1-$name.mp4" > "$log" 2>&1 &
      rec=$!
      for _ in $(seq 1 60); do if grep -q "Recording started" "$log"; then break; fi; sleep 0.3; done
      touch "$an.laeuft"
      while [ ! -f "$an.aus" ] && [ ! -f "$AUS/.helfer-ende" ] && kill -0 "$rec" 2>/dev/null; do sleep 0.3; done
      kill -INT "$rec" 2>/dev/null || true
      for _ in $(seq 1 80); do kill -0 "$rec" 2>/dev/null || break; sleep 0.5; done
      kill -KILL "$rec" 2>/dev/null || true
      if [ -f "$an.ok" ]; then cp "$RG/film-$1-$name.mp4" "$AUS/$name-ios-$KENNUNG-$THEMA.mp4" || true; fi
      touch "$an.fertig"
    done
    sleep 0.3
  done
}

fahren() {
  : "${THEMA:?}" "${KENNUNG:?}"
  adresse_pruefen
  echo "::add-mask::${RUNDGANG_EMAIL:?Geheimnis RUNDGANG_EMAIL fehlt}"
  echo "::add-mask::${RUNDGANG_PASSWORT:?Geheimnis RUNDGANG_PASSWORT fehlt}"
  local haupt=26 app xctestrun stand start=$SECONDS versuch wege filmpid basis
  basis="$AUS"
  if [ "$KENNUNG" = neu ]; then haupt=27; fi
  xcode_waehlen "$haupt"
  mkdir -p "$RG/dd"
  tar -C "$RG/dd" -xzf "$RG/huelle.tgz"
  app="$RG/dd/Products/Debug-iphonesimulator/App.app"
  xctestrun=$(find "$RG/dd/Products" -maxdepth 1 -name '*.xctestrun' | head -1)
  [ -d "$app" ] && [ -n "$xctestrun" ] || { echo "::error::Hülle oder Testplan fehlt im Bau"; exit 1; }
  simulator "$haupt"
  # Nur auf Wunsch: der Weg 67 braucht eine Datei zum Anhängen
  if [[ ",${WEGE:-}," == *,67,* ]]; then beleg_ablegen || echo "::warning::Die erfundene PDF liess sich nicht ablegen"; fi
  stand=$(curl -s -m 15 "${ADRESSE%/}/api/version" 2>/dev/null | grep -oE '"sha" *: *"[0-9a-f]{7,40}"' | grep -oE '[0-9a-f]{7,40}' | tail -1 || true)
  echo "Web-App: ${ADRESSE%/} (${stand:-?})"
  echo "Bis zum Start des Tests: $((SECONDS - start)) s"

  for versuch in 1 2; do
    # Jeder Versuch schreibt in einen frischen Ordner: nichts aus einem abgebrochenen Versuch zählt mit
    AUS="$basis/$versuch"
    mkdir -p "$AUS"
    xcrun simctl uninstall "$UDID" "$BUNDLE" 2>/dev/null || true
    xcrun simctl install "$UDID" "$app"
    xcrun simctl privacy "$UDID" grant microphone "$BUNDLE" 2>/dev/null || true
    helfer "$versuch" & filmpid=$!
    TEST_RUNNER_RUNDGANG_RELEASE=1 \
    TEST_RUNNER_RUNDGANG_KENNUNG="$KENNUNG" \
    TEST_RUNNER_RUNDGANG_EMAIL="$RUNDGANG_EMAIL" \
    TEST_RUNNER_RUNDGANG_PASSWORT="$RUNDGANG_PASSWORT" \
    TEST_RUNNER_RUNDGANG_THEMA="$THEMA" \
    TEST_RUNNER_RUNDGANG_AUSGABE="$AUS" \
    TEST_RUNNER_RUNDGANG_WEGE="${WEGE:-}" \
    TEST_RUNNER_RUNDGANG_DIAGNOSE="$([ "${DIAGNOSE:-false}" = true ] && echo 1 || echo 0)" \
      xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$UDID" \
        -resultBundlePath "$RG/ergebnis-$versuch.xcresult" \
        -test-timeouts-enabled YES -default-test-execution-time-allowance 2700 -maximum-test-execution-time-allowance 2700 \
        2>&1 | tee "$RG/test-$versuch.log" | grep --line-buffered -E '^RUNDGANG\|' | ohne_geheimnis | tee "$RG/zeilen.txt" || true
    touch "$AUS/.helfer-ende"
    wait "$filmpid" || true
    # Hergang aus xcodebuild: nur feste Muster
    grep -E "Test Case .*(started|passed|failed)|Executed [0-9]+ test|Restarting after|unexpected exit|Early unexpected|Failing tests|error: .*(launch|install|Runner)" "$RG/test-$versuch.log" \
      | ohne_geheimnis | cut -c1-240 | sort -u | head -12 || true
    wege=$(grep -c -E '^RUNDGANG\|[0-9a-z]{2}\|' "$RG/zeilen.txt" || true)
    # Auf einem frischen Simulator bricht der Test manchmal beim Anmelden ab: einmal wiederholen, nie nach dem ersten Weg
    if [ "${wege:-0}" -ge 3 ] || [ "$versuch" = 2 ]; then break; fi
    echo "::warning::Durchgang endete nach ${wege:-0} Zeilen beim Anmelden, einmal wiederholt"
  done

  # Nur diese Dateien kommen ins Artefakt
  find "$AUS" -maxdepth 1 \( -name '*.png' -o -name '*.mp4' \) -exec cp {} "$ABLAGE/" \;
  cp "$RG/zeilen.txt" "$ABLAGE/zeilen-ios-$KENNUNG-$THEMA.txt"
  if [ "${DIAGNOSE:-false}" = true ] && [ -d "$AUS/diagnose" ]; then diagnose_verschluesseln; fi
  node -e '
    const [datei, kennung, thema, geraet, adresse, stand, sekunden, versuche] = process.argv.slice(1)
    require("fs").writeFileSync(datei, JSON.stringify({ kennung, thema, geraet, adresse, stand, sekunden: +sekunden, versuche: +versuche }))' \
    "$ABLAGE/lauf-ios-$KENNUNG-$THEMA.json" "$KENNUNG" "$THEMA" "$GERAET" "${ADRESSE%/}" "${stand:-?}" "$((SECONDS - start))" "$versuch"
  xcrun simctl shutdown "$UDID" > /dev/null 2>&1 || true
  echo "Bilder: $(find "$ABLAGE" -name '*.png' | wc -l | tr -d ' '), Dauer $(((SECONDS - start) / 60)) min $(((SECONDS - start) % 60)) s"
}

# Gegenprobe auf einem Simulator im Wechsel: ADRESSE (A) und GEGEN (B), je dreimal, vor jedem Durchgang ein Neustart der App.
# Die Hülle bleibt dieselbe, nur die Adresse in ihrer Konfiguration wechselt; die Anmeldung je Adresse bleibt erhalten.
gegenprobe() {
  : "${THEMA:?}" "${KENNUNG:?}" "${GEGEN:?}"
  local a="${ADRESSE%/}" b="${GEGEN%/}" haupt=26 app xctestrun marke url
  ADRESSE="$b" adresse_pruefen
  ADRESSE="$a" adresse_pruefen
  echo "::add-mask::${RUNDGANG_EMAIL:?Geheimnis RUNDGANG_EMAIL fehlt}"
  echo "::add-mask::${RUNDGANG_PASSWORT:?Geheimnis RUNDGANG_PASSWORT fehlt}"
  if [ "$KENNUNG" = neu ]; then haupt=27; fi
  xcode_waehlen "$haupt"
  mkdir -p "$RG/dd"
  tar -C "$RG/dd" -xzf "$RG/huelle.tgz"
  app="$RG/dd/Products/Debug-iphonesimulator/App.app"
  xctestrun=$(find "$RG/dd/Products" -maxdepth 1 -name '*.xctestrun' | head -1)
  [ -d "$app" ] && [ -n "$xctestrun" ] || { echo "::error::Hülle oder Testplan fehlt im Bau"; exit 1; }
  simulator "$haupt"
  : > "$RG/zeilen.txt"
  for marke in A1 B1 A2 B2 A3 B3; do
    url="$a"; if [ "${marke:0:1}" = B ]; then url="$b"; fi
    node -e '
      const fs = require("fs"); const [datei, url] = process.argv.slice(1)
      const c = JSON.parse(fs.readFileSync(datei, "utf8")); c.server = { ...(c.server || {}), url }
      fs.writeFileSync(datei, JSON.stringify(c, null, 2))' "$app/capacitor.config.json" "$url"
    xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
    xcrun simctl install "$UDID" "$app"
    echo "Durchgang $marke: $url"
    TEST_RUNNER_RUNDGANG_RELEASE=1 \
    TEST_RUNNER_RUNDGANG_GEGENPROBE="$marke" \
    TEST_RUNNER_RUNDGANG_KENNUNG="$KENNUNG" \
    TEST_RUNNER_RUNDGANG_EMAIL="$RUNDGANG_EMAIL" \
    TEST_RUNNER_RUNDGANG_PASSWORT="$RUNDGANG_PASSWORT" \
    TEST_RUNNER_RUNDGANG_THEMA="$THEMA" \
    TEST_RUNNER_RUNDGANG_AUSGABE="$AUS" \
      xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$UDID" \
        -resultBundlePath "$RG/ergebnis-$marke.xcresult" \
        -test-timeouts-enabled YES -default-test-execution-time-allowance 900 -maximum-test-execution-time-allowance 900 \
        2>&1 | tee "$RG/test-$marke.log" | grep --line-buffered -E '^RUNDGANG\|' | ohne_geheimnis | tee -a "$RG/zeilen.txt" || true
    grep -E "Test Case .*(passed|failed)|Early unexpected|Failing tests" "$RG/test-$marke.log" | ohne_geheimnis | cut -c1-200 | sort -u | head -4 || true
  done
  find "$AUS" -maxdepth 1 -name '*.png' -exec cp {} "$ABLAGE/" \;
  cp "$RG/zeilen.txt" "$ABLAGE/zeilen-ios-$KENNUNG-$THEMA.txt"
  echo "$GERAET" > "$ABLAGE/geraet.txt"
  xcrun simctl shutdown "$UDID" > /dev/null 2>&1 || true
}

# Bedienelemente gescheiterter Wege nur verschlüsselt (öffentlicher Schlüssel im Repo)
diagnose_verschluesseln() {
  local schluessel iv
  schluessel=$(openssl rand -hex 32); iv=$(openssl rand -hex 16)
  tar -C "$AUS" -czf "$RG/diagnose.tgz" diagnose
  openssl enc -aes-256-cbc -K "$schluessel" -iv "$iv" -in "$RG/diagnose.tgz" -out "$ABLAGE/diagnose-ios-$KENNUNG-$THEMA.tgz.enc"
  printf "%s %s" "$schluessel" "$iv" | openssl pkeyutl -encrypt -pubin -inkey mobile/ios/Rundgang/diagnose.pem \
    -out "$ABLAGE/diagnose-ios-$KENNUNG-$THEMA.schluessel.enc"
}

case "${1:-}" in
  bauen | fahren | gegenprobe) "$1" ;;
  *) echo "Aufruf: rundgang-release.sh bauen | fahren"; exit 2 ;;
esac
