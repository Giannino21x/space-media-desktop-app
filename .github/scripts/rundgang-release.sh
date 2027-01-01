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

# Schlechtes Netz (Weg o3): 700 kbit/s, 200 ms hin und zurück, 2 % Verlust, nur zu den Netzen, in denen die Adresse der App liegt.
# Eigene Regeln in einem Anker unter com.apple/*, den die Grundregeln von macOS schon aufrufen; die Grundregeln bleiben, wie sie sind
netz_zeit() { curl -s -o /dev/null -m 60 -w '%{time_total} s für %{size_download} Bytes' "${ADRESSE%/}/login" 2>/dev/null || echo "keine Antwort"; }
netz_an() {
  local host netze vorher
  host="${ADRESSE#https://}"; host="${host%%/*}"
  netze=$(for _ in 1 2 3 4 5; do dig +short "$host" A; done | grep -E '^[0-9.]+$' | sed -E 's/\.[0-9]+$/.0\/24/' | sort -u | paste -sd, - || true)
  [ -n "$netze" ] || { echo "Adresse nicht aufgelöst"; return 1; }
  vorher=$(netz_zeit)
  echo an > "$RG/netz-an"
  sudo dnctl pipe 9001 config bw 700Kbit/s delay 100 plr 0.02 > /dev/null 2>&1 || { echo "dnctl geht nicht"; return 1; }
  sudo dnctl pipe 9002 config bw 700Kbit/s delay 100 plr 0.02 > /dev/null 2>&1 || { echo "dnctl geht nicht"; return 1; }
  printf 'dummynet in quick proto { tcp udp } from { %s } to any pipe 9001\ndummynet out quick proto { tcp udp } from any to { %s } pipe 9002\n' "$netze" "$netze" \
    | sudo pfctl -a com.apple/rundgang -f - > "$RG/pfctl.log" 2>&1 || { echo "pfctl nimmt die Regeln nicht: $(tail -1 "$RG/pfctl.log")"; return 1; }
  sudo pfctl -E 2>&1 | awk '/Token/ {print $NF}' > "$RG/netz-token"
  echo "gedrosselt: Anmeldeseite vorher $vorher, jetzt $(netz_zeit)"
}
netz_aus() {
  [ -s "$RG/netz-an" ] || { echo "frei (war nie gedrosselt)"; return 0; }
  sudo pfctl -a com.apple/rundgang -F all > /dev/null 2>&1 || true
  if [ -s "$RG/netz-token" ]; then sudo pfctl -X "$(cat "$RG/netz-token")" > /dev/null 2>&1 || true; fi
  sudo dnctl pipe delete 9001 > /dev/null 2>&1 || true
  sudo dnctl pipe delete 9002 > /dev/null 2>&1 || true
  if sudo pfctl -a com.apple/rundgang -s dummynet 2>/dev/null | grep -q pipe; then echo "Regeln stehen noch"; return 1; fi
  : > "$RG/netz-an"; : > "$RG/netz-token"
  echo "frei: Anmeldeseite $(netz_zeit)"
}
# Drosselung allein prüfen, ohne Simulator
netzprobe() {
  adresse_pruefen
  trap 'netz_aus > /dev/null 2>&1 || true' EXIT
  netz_an
  netz_aus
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
    # VoiceOver (Wege v1 bis v3): der Test legt .vo-<Nummer>-an oder -aus an; in .steht steht, ob der Dienst läuft
    for w in "$AUS"/.vo-*-an "$AUS"/.vo-*-aus; do
      if [ ! -f "$w" ] || [ -f "$w.steht" ]; then continue; fi
      xcrun simctl spawn "$UDID" defaults write com.apple.Accessibility VoiceOverTouchEnabled -bool "$([ "${w##*-}" = an ] && echo true || echo false)" || true
      xcrun simctl spawn "$UDID" notifyutil -p com.apple.accessibility.VoiceOverStatusDidChange > /dev/null 2>&1 || true
      if [ "${w##*-}" = an ]; then xcrun simctl spawn "$UDID" launchctl kickstart system/com.apple.VoiceOverTouch > "$RG/voiceover.log" 2>&1 || true; fi
      sleep 2
      xcrun simctl spawn "$UDID" launchctl list 2>/dev/null | awk '/VoiceOverTouch/ {print ($1 == "-") ? "steht" : "laeuft"; da=1} END {if (!da) print "fehlt"}' > "$w.neu" || true
      mv "$w.neu" "$w.steht"
    done
    # Schlechtes Netz (Weg o3): der Test legt .netz-<Nummer>-an oder -aus an; in .steht steht, was gemessen wurde
    for w in "$AUS"/.netz-*-an "$AUS"/.netz-*-aus; do
      if [ ! -f "$w" ] || [ -f "$w.steht" ]; then continue; fi
      "netz_${w##*-}" > "$w.neu" 2>/dev/null || true
      mv "$w.neu" "$w.steht"
    done
    # Freigabe des Mikrofons (Weg s3); das System beendet dabei die App
    for w in revoke grant; do
      if [ -f "$AUS/.mikro-$w" ] && [ ! -f "$AUS/.mikro-$w.steht" ]; then
        if xcrun simctl privacy "$UDID" "$w" microphone "$BUNDLE"; then touch "$AUS/.mikro-$w.steht"; fi
      fi
    done
    # Leere Seite: der Test legt .leer-<Name> an, sobald 25 s lang nichts kam
    for w in "$AUS"/.leer-*; do
      case "$w" in *.steht) continue ;; esac
      if [ ! -f "$w" ] || [ -f "$w.steht" ]; then continue; fi
      leer_spuren "${w##*/.leer-}" || true
      touch "$w.steht"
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

# ---- Leere Seite auf iOS 27 (Weg 30, Auftrag 30.12.2026): liegt es am Simulator, am Test oder an der App? ----
# Je Fall fährt der Simulator neu hoch, denn leer blieb bisher nur der erste Start danach. Vier Fälle, je dreimal:
#   rein   die App ohne Sonde und ohne XCUITest, die Anmeldung steht
#   neu    dasselbe frisch installiert: Website-Speicher leer, keine Anmeldung
#   test   wie im Rundgang: Sonde und XCUITest; bleibt sie 60 s leer, lädt der Test dieselbe WebView einmal neu
#   still  wie «test», nur fragen Sonde und XCUITest die Seite 60 s lang nichts: steht sie dann, blockiert der Test sie
# Aufrufstapel und WebKit-Protokoll gehen nur verschlüsselt ins Artefakt (diagnose.pem), ohne Suchteile, Cookies und Tokens.

# Ist die Bildmitte eine einzige Farbe? Ausgang 0 = leer
bild_leer() {
  sips -z 200 92 -s format bmp "$1" --out "$RG/klein.bmp" > /dev/null 2>&1 || return 0
  python3 - "$RG/klein.bmp" <<'PY'
import struct, sys
d = open(sys.argv[1], 'rb').read()
ab, = struct.unpack_from('<I', d, 10)
b, h = struct.unpack_from('<ii', d, 18)
bits, = struct.unpack_from('<H', d, 28)
n, h = bits // 8, abs(h)
zeile = (b * n + 3) // 4 * 4
farben = [d[ab + y * zeile + x * n:ab + y * zeile + x * n + 3] for y in range(h // 6, h * 5 // 6) for x in range(4, b - 4)]
sys.exit(0 if all(max(f[i] for f in farben) - min(f[i] for f in farben) < 6 for i in range(3)) else 1)
PY
}

# WebKit-Zeilen ohne alles, was zu einer Person gehört
leer_sauber() {
  grep -viE 'cookie|authorization|bearer|password|passwort|token' \
    | sed -E 's#(https?://[^/ ?",]+)(/[^ ?",]*)?(\?[^ ",]*)?#\1\2#g; s/[A-Za-z0-9_=%-]{32,}/***/g' | ohne_geheimnis
}

# Was hängt? Stapel der drei WebKit-Prozesse und der App, Protokoll von WebKit, Last des Macs
leer_spuren() {
  local name="$1" ziel="$AUS/diagnose/leer-$1" pid prozess kinder=()
  mkdir -p "$ziel"
  uptime > "$ziel/last.txt"
  ps -axo pid,etime,time,pcpu,comm | grep -E 'com\.apple\.WebKit\.|/App\.app/App$' | grep -v grep > "$ziel/prozesse.txt" || true
  ps -axro pcpu,comm | head -12 | sed -E 's#/.*/##' > "$ziel/am-meisten.txt" || true
  while read -r pid _ _ _ prozess; do
    sudo -n sample "$pid" 2 -mayDie -file "$ziel/stapel-$(basename "$prozess")-$pid.txt" < /dev/null > /dev/null 2>&1 & kinder+=($!)
  done < "$ziel/prozesse.txt"
  for pid in "${kinder[@]:-}"; do [ -n "$pid" ] && wait "$pid" || true; done
  # perl statt timeout: das kennt macOS nicht
  perl -e 'alarm 60; exec @ARGV' xcrun simctl spawn "$UDID" log show --last 3m --style compact --info --debug \
    --predicate 'subsystem BEGINSWITH "com.apple.WebKit"' 2>/dev/null | leer_sauber | tail -20000 > "$ziel/webkit.log" || true
  leer_zeile "leer-spuren-$name" "$(leer_kurz "$ziel")"
}

# Kurzfassung fürs öffentliche Protokoll: nur Zahlen, Prozess- und Funktionsnamen
leer_kurz() {
  local ziel="$1" web
  web=$(find "$ziel" -name 'stapel-com.apple.WebKit.WebContent*' | head -1)
  printf 'Last %s; WebKit-Prozesse %s; Zeilen im Protokoll %s; didBecomeUnresponsive %s, zuerst %s; Hauptthread des Web-Prozesses: %s' \
    "$(sed -E 's/.*averages?: //' "$ziel/last.txt")" "$(grep -c WebKit "$ziel/prozesse.txt" || true)" "$(wc -l < "$ziel/webkit.log" | tr -d ' ')" \
    "$(grep -c 'didBecomeUnresponsive' "$ziel/webkit.log" || true)" "$(grep -m1 'didBecomeUnresponsive' "$ziel/webkit.log" | cut -c12-23 || true)" \
    "$([ -n "$web" ] && awk '/com.apple.main-thread/ {an=1; next} an && /Thread_/ {exit} an' "$web" | sed -E 's/^[ +!:|]*[0-9]+ //; s/ *\(in .*//; s/\(.*//' | tail -8 | cut -c1-70 | tr '\n' '<' || echo 'kein Stapel')"
}

leer_zeile() { printf 'RUNDGANG|--|%s|%s|%s|0|\n' "$1" "$THEMA" "$(printf %s "$2" | tr '|\n' '/ ')" | tee -a "$RG/zeilen.txt"; }

# Ein Start ohne Test und ohne Sonde; nur Bilder von aussen sagen, wann die Seite steht
leer_rein() {
  local name="$1" beginn=$SECONDS uhr steht="" spuren=0 b="$RG/leer.png"
  uhr=$(date -u +%H:%M:%S)
  xcrun simctl launch "$UDID" "$BUNDLE" -AppleLanguages '(de-CH)' -AppleLocale de_CH > /dev/null || true
  while [ $((SECONDS - beginn)) -lt 90 ]; do
    if xcrun simctl io "$UDID" screenshot "$b" > /dev/null 2>&1 && ! bild_leer "$b"; then
      # Das Startbild der App zählt nicht: erst ein zweites volles Bild gilt
      if [ -n "$steht" ] && [ $((SECONDS - beginn - steht)) -ge 4 ]; then break; fi
      if [ -z "$steht" ]; then steht=$((SECONDS - beginn)); fi
    else
      steht=""
    fi
    if [ "$spuren" = 0 ] && [ -z "$steht" ] && [ $((SECONDS - beginn)) -ge 30 ]; then spuren=1; leer_spuren "$name"; fi
    sleep 1
  done
  cp "$b" "$ABLAGE/30-$name-ios-$KENNUNG-$THEMA.png" 2>/dev/null || true
  leer_zeile "$name" "Start $uhr UTC; $([ -n "$steht" ] && echo "Seite steht nach $steht s" || echo "Seite nach 90 s leer"); Last $(uptime | sed -E 's/.*averages?: //')"
}

leer_hochfahren() {
  xcrun simctl shutdown "$UDID" > /dev/null 2>&1 || true
  xcrun simctl boot "$UDID"
  xcrun simctl bootstatus "$UDID" -b > /dev/null
}

leer_versuch() {
  local app="$1" xctestrun="$2" n helferpid ordner="$AUS" kopf
  # Das Dokument selbst, wie die Hülle es holt (ohne Anmeldung): Status, harmlose Kopfzeilen, erste und letzte Zeichen
  kopf=$(curl -s -m 20 -D "$RG/kopf.txt" -o "$RG/seite.html" -w '%{http_code}, %{size_download} Bytes, erstes Byte nach %{time_starttransfer} s' "${ADRESSE%/}/login" || true)
  leer_zeile "dokument" "$kopf; $(grep -iE '^(content-type|content-length|content-encoding|transfer-encoding|cache-control|x-vercel-cache):' "$RG/kopf.txt" | tr -d '\r' | tr '\n' ';'); beginnt $(head -c 24 "$RG/seite.html"); endet $(tail -c 24 "$RG/seite.html")"
  for n in 1 2 3; do
    for fall in rein test still neu; do
      if [ "$SECONDS" -gt 3700 ]; then leer_zeile "abbruch" "Zeit um vor $fall-$n"; return 0; fi
      if [ "$fall" = neu ]; then
        # Danach ist niemand mehr angemeldet: darum erst in der letzten Runde alle drei
        [ "$n" = 3 ] || continue
        for m in 1 2 3; do
          if [ "$SECONDS" -gt 3700 ]; then leer_zeile "abbruch" "Zeit um vor neu-$m"; return 0; fi
          leer_hochfahren
          xcrun simctl uninstall "$UDID" "$BUNDLE" 2>/dev/null || true
          xcrun simctl install "$UDID" "$app"
          leer_rein "neu-$m"
        done
        continue
      fi
      leer_hochfahren
      if [ "$fall" = rein ]; then leer_rein "rein-$n"; continue; fi
      AUS="$RG/leer-$fall-$n"; mkdir -p "$AUS"
      helfer "leer$fall$n" & helferpid=$!
      TEST_RUNNER_RUNDGANG_RELEASE=1 TEST_RUNNER_RUNDGANG_LEER="$fall-$n" \
      TEST_RUNNER_RUNDGANG_KENNUNG="$KENNUNG" TEST_RUNNER_RUNDGANG_THEMA="$THEMA" TEST_RUNNER_RUNDGANG_AUSGABE="$AUS" \
        xcodebuild test-without-building -xctestrun "$xctestrun" -destination "id=$UDID" -resultBundlePath "$RG/ergebnis-leer-$fall-$n.xcresult" \
          -test-timeouts-enabled YES -default-test-execution-time-allowance 400 -maximum-test-execution-time-allowance 400 \
          2>&1 | tee "$RG/test-leer-$fall-$n.log" | grep --line-buffered -E '^RUNDGANG\|' | ohne_geheimnis | tee -a "$RG/zeilen.txt" || true
      touch "$AUS/.helfer-ende"
      wait "$helferpid" || true
      find "$AUS" -maxdepth 1 -name '*.png' -exec cp {} "$ABLAGE/" \;
      if [ -d "$AUS/diagnose" ]; then mkdir -p "$ordner/diagnose"; cp -R "$AUS/diagnose/." "$ordner/diagnose/"; fi
      AUS="$ordner"
    done
  done
  # Läuft in der WebView der App ein Service Worker? WebKit legt dafür einen eigenen Ordner an
  leer_zeile "service-worker" "Ordner im Website-Speicher: $(find "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Library/WebKit" -maxdepth 5 -type d 2>/dev/null | sed -E 's#.*/##' | grep -E '^[A-Za-z]+$' | sort -u | tr '\n' ' ' || true)"
}

fahren() {
  : "${THEMA:?}" "${KENNUNG:?}"
  adresse_pruefen
  echo "::add-mask::${RUNDGANG_EMAIL:?Geheimnis RUNDGANG_EMAIL fehlt}"
  echo "::add-mask::${RUNDGANG_PASSWORT:?Geheimnis RUNDGANG_PASSWORT fehlt}"
  local haupt=26 app xctestrun stand start=$SECONDS versuch wege filmpid basis
  basis="$AUS"
  # Bricht der Lauf mitten im Weg o3 ab, wird das Netz trotzdem frei
  trap 'netz_aus > /dev/null 2>&1 || true' EXIT
  if [ "$KENNUNG" = neu ]; then haupt=27; fi
  # Weg 30 (leere Seite) gibt es nur auf iOS 27 und dort allein; iOS 26 fährt im selben Lauf die übrigen
  if [[ ",${WEGE:-}," == *,30,* ]]; then
    if [ "$KENNUNG" = neu ]; then WEGE=30; else WEGE=$(printf %s "$WEGE" | tr ',' '\n' | grep -vx 30 | paste -sd, - || true); fi
    if [ -z "$WEGE" ]; then WEGE=00; fi
    echo "Wege auf diesem Gerät: $WEGE"
  fi
  xcode_waehlen "$haupt"
  mkdir -p "$RG/dd"
  tar -C "$RG/dd" -xzf "$RG/huelle.tgz"
  app="$RG/dd/Products/Debug-iphonesimulator/App.app"
  xctestrun=$(find "$RG/dd/Products" -maxdepth 1 -name '*.xctestrun' | head -1)
  [ -d "$app" ] && [ -n "$xctestrun" ] || { echo "::error::Hülle oder Testplan fehlt im Bau"; exit 1; }
  simulator "$haupt"
  # Weg z1 misst Bildzeiten: Xcode zeichnet sonst jeden Test von sich aus als Film auf
  if [[ ",${WEGE:-}," == *,z1,* ]]; then
    python3 - "$xctestrun" <<'PY' || echo "::warning::Die Aufzeichnung von Xcode liess sich nicht abstellen"
import plistlib, sys
datei = sys.argv[1]
with open(datei, 'rb') as f: plan = plistlib.load(f)
ziele = 0
def setze(o):
    global ziele
    if isinstance(o, dict):
        if 'TestBundlePath' in o:
            print('Aufzeichnung vorher:', o.get('PreferredScreenCaptureFormat', 'nicht gesetzt'))
            o['PreferredScreenCaptureFormat'] = 'screenshots'
            o['SystemAttachmentLifetime'] = 'keepNever'
            ziele += 1
        for w in o.values(): setze(w)
    elif isinstance(o, list):
        for w in o: setze(w)
setze(plan)
with open(datei, 'wb') as f: plistlib.dump(plan, f)
print('Aufzeichnung von Xcode aus, Testziele:', ziele)
sys.exit(0 if ziele else 1)
PY
  fi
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
        -test-timeouts-enabled YES -default-test-execution-time-allowance 3900 -maximum-test-execution-time-allowance 3900 \
        2>&1 | tee "$RG/test-$versuch.log" | grep --line-buffered -E '^(RUNDGANG\||DATEI )' | ohne_geheimnis | tee "$RG/zeilen.txt" || true
    touch "$AUS/.helfer-ende"
    wait "$filmpid" || true
    netz_aus > /dev/null 2>&1 || true
    # Hergang aus xcodebuild: nur feste Muster
    grep -E "Test Case .*(started|passed|failed)|Executed [0-9]+ test|Restarting after|unexpected exit|Early unexpected|Failing tests|error: .*(launch|install|Runner)" "$RG/test-$versuch.log" \
      | ohne_geheimnis | cut -c1-240 | sort -u | head -12 || true
    wege=$(grep -c -E '^RUNDGANG\|[0-9a-z]{2}\|' "$RG/zeilen.txt" || true)
    # Auf einem frischen Simulator bricht der Test manchmal beim Anmelden ab: einmal wiederholen, nie nach dem ersten Weg
    if [ "${wege:-0}" -ge 3 ] || [ "$versuch" = 2 ]; then break; fi
    echo "::warning::Durchgang endete nach ${wege:-0} Zeilen beim Anmelden, einmal wiederholt"
  done

  if [ "${WEGE:-}" = 30 ]; then leer_versuch "$app" "$xctestrun" || echo "::warning::Der Versuch zur leeren Seite brach ab"; fi

  # Nur diese Dateien kommen ins Artefakt
  find "$AUS" -maxdepth 1 \( -name '*.png' -o -name '*.mp4' -o -name 'c1-*.json' -o -name 'x[78]-*.json' \) -exec cp {} "$ABLAGE/" \;
  cp "$RG/zeilen.txt" "$ABLAGE/zeilen-ios-$KENNUNG-$THEMA.txt"
  if { [ "${DIAGNOSE:-false}" = true ] || [ "${WEGE:-}" = 30 ] || [[ ",${WEGE:-}," == *,l1,* ]]; } && [ -d "$AUS/diagnose" ]; then diagnose_verschluesseln; fi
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
  bauen | fahren | gegenprobe | netzprobe) "$1" ;;
  *) echo "Aufruf: rundgang-release.sh bauen | fahren"; exit 2 ;;
esac
