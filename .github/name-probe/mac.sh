#!/bin/bash
# The change of name on a GitHub Mac (name-probe.yml), never on a person's computer: the released v1.0.21 updates itself to
# a build of this branch from a local server and must stay one app at the same place with the person's data.
# Squirrel.Mac only accepts an update signed by the same signer as the running app. Without the Apple certificate both
# sides are signed here with one self-signed certificate made on this machine: the released 1.0.21 (its code unchanged,
# only the update address) and the new builds. The requirement of the released app is printed: it must not carry the name.
# Use (repo root, after npm ci): bash .github/name-probe/mac.sh <work folder> <picture folder>
set -euo pipefail
arbeit="$1"; bilder="$2"
alt=1.0.21; neu=1.0.22; naechste=1.0.23
arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
app="/Applications/SPACE Media Engine.app"
daten="$HOME/Library/Application Support/space-media"
repo="$PWD"; probe="$repo/.github/laufzeit-probe"
mkdir -p "$arbeit" "$bilder"
fehler=0; server=''
soll() { if eval "$1"; then echo "  ja   $2"; else echo "  NEIN $2"; fehler=$((fehler + 1)); fi; }
abbruch() { echo "NAME GESCHEITERT: $1"; exit 1; }
wert() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Contents/Info.plist" 2>/dev/null || true; }
haupt() { node "$repo/.github/name-probe/haupt.cjs" 9229 "$1" "${2:-90}"; }
feld() { node -e 'console.log(JSON.parse(process.argv[1])[process.argv[2]])' "$1" "$2"; }
apps() { find /Applications "$HOME/Applications" -maxdepth 1 -iname 'space*' 2>/dev/null || true; }
beenden() { pkill -f "/Applications/SPACE.*Engine.app/Contents/MacOS/" || true; sleep 3; }
starten() { open -a "$1" --args --remote-debugging-port=9333 --inspect=9229; }
bild() { screencapture -x "$bilder/$1.png" 2>/dev/null || echo "Bild $1 ging nicht"; }
anzeige() { osascript -l JavaScript -e "ObjC.import('Foundation'); \$.NSFileManager.defaultManager.displayNameAtPath('$1').js"; }
warten_bis() { local ende=$((SECONDS + $2)); while [ $SECONDS -lt $ende ]; do if eval "$1"; then return 0; fi; sleep 1; done; return 1; }
ende() { local s=$?; bild Z-ende; [ -n "$server" ] && kill "$server" 2>/dev/null || true; pkill -f "/Applications/SPACE.*Engine.app/Contents/MacOS/" || true; exit "$s"; }
trap ende EXIT

# one certificate for this run
kc="$arbeit/probe.keychain-db"; pw="$(uuidgen)"
cat > "$arbeit/cert.cnf" <<C
[req]
distinguished_name=dn
x509_extensions=ext
prompt=no
[dn]
CN=Name Probe
[ext]
basicConstraints=critical,CA:false
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
C
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 2 -config "$arbeit/cert.cnf" -keyout "$arbeit/k.pem" -out "$arbeit/c.pem" 2>/dev/null
/usr/bin/openssl pkcs12 -export -inkey "$arbeit/k.pem" -in "$arbeit/c.pem" -out "$arbeit/c.p12" -passout "pass:$pw"
security create-keychain -p "$pw" "$kc"; security set-keychain-settings -lut 21600 "$kc"; security unlock-keychain -p "$pw" "$kc"
security import "$arbeit/c.p12" -k "$kc" -P "$pw" -T /usr/bin/codesign >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pw" "$kc" >/dev/null
security list-keychains -d user -s "$kc" $(security list-keychains -d user | tr -d '"')
sudo security add-trusted-cert -d -r trustRoot -p codeSign -k /Library/Keychains/System.keychain "$arbeit/c.pem"
signieren() {
  local s="$1/Contents/Frameworks/Squirrel.framework/Versions/A/Resources/ShipIt"
  [ -f "$s" ] && codesign --force --options runtime --keychain "$kc" -s 'Name Probe' "$s"
  codesign --force --deep --options runtime --entitlements "$repo/assets/entitlements.mac.plist" --keychain "$kc" -s 'Name Probe' "$1"
  codesign --verify --deep --strict "$1"
}

bauen() { # version, folder, [1 = without the fixed file name]
  echo "Bau $2"
  export NAME_BAU_VERSION="$1" NAME_BAU_AUS="$arbeit/$2-app" NAME_OHNE_FEST="${3:-}"
  # with zip as target, not dir: only then electron-builder writes app-update.yml, as in the release
  npx electron-builder --mac zip "--$arch" --config .github/name-probe/bau.cjs --publish never | tail -4
  local a; a="$(ls -d "$arbeit/$2-app"/mac*/*.app)"
  signieren "$a"
  export NAME_BAU_AUS="$arbeit/$2"
  npx electron-builder --prepackaged "$a" --mac zip dmg "--$arch" --config .github/name-probe/bau.cjs --publish never | tail -6
  [ -f "$arbeit/$2/latest-mac.yml" ] || abbruch "latest-mac.yml fehlt nach dem Bau $2"
}
quelle() { # folder, app: its update address points to this machine, then it is signed again
  [ -n "$server" ] && kill "$server" 2>/dev/null || true
  node "$probe/update-server.cjs" "$arbeit/$1" 15000 > "$arbeit/server-$1.log" 2>&1 & server=$!
  warten_bis "grep -q bereit '$arbeit/server-$1.log'" 20 || abbruch 'Update-Server startet nicht'
  printf 'provider: generic\nurl: http://127.0.0.1:8765/\nupdaterCacheDirName: space-media-updater\n' > "$2/Contents/Resources/app-update.yml"
  signieren "$2"
}
altstand() {
  rm -rf /Applications/SPACE*Engine.app "$daten" "$HOME/Library/Caches/space-media-updater" "$HOME/Library/Caches/ch.space-media.app.ShipIt"
  ditto "$arbeit/original/SPACE Media Engine.app" "$app"
}

curl -fsSL -o "$arbeit/alt.zip" "https://github.com/Giannino21x/space-media-desktop-app/releases/download/v$alt/SPACE-Media-Engine-$alt-$arch.zip"
mkdir -p "$arbeit/original"; ditto -xk "$arbeit/alt.zip" "$arbeit/original"
orig="$arbeit/original/SPACE Media Engine.app"
echo "== Signatur der veröffentlichten $alt"
codesign -dvv "$orig" 2>&1 | grep -E 'Identifier|Authority|TeamIdentifier' || true
bedingung="$(codesign -d -r- "$orig" 2>/dev/null)"; echo "$bedingung"
soll '[[ "$bedingung" == *"identifier \"ch.space-media.app\""* && "$bedingung" != *"Media Engine"* ]]' 'die Bedingung für Updates nennt Kennung und Signierer, nicht den Namen'
ymlalt="$(cat "$orig/Contents/Resources/app-update.yml")"

bauen "$neu" "$neu"
bauen "$naechste" "$naechste"
bauen "$neu" gegenprobe 1

echo; echo "===== A. Update der App selbst: $alt nach $neu über den Banner"
altstand
starten "$app"
haupt saeen; echo 'gehört der Person' > "$daten/probe-82.txt"
vorher="$(haupt zustand)"; echo "vorher: $vorher"
echo "Name im Finder vorher: $(anzeige "$app")"
security dump-keychain 2>/dev/null | grep -i 'safe storage' | sort -u || true
bild A1-alt-fenster
beenden
quelle "$neu" "$app"
soll "[ \"\$(codesign -d -r- \"$app\" 2>/dev/null | grep -c 'ch.space-media.app')\" = 1 ]" 'gleiche Kennung nach dem Signieren für die Probe'
starten "$app"
node "$probe/update-klick.cjs" 9333 240 || [ $? = 2 ] || abbruch 'kein Fenster mit der Update-Brücke'
pruefen() { # version
  echo "/Applications: $(apps | tr '\n' ';')"
  soll '[ "$(apps | wc -l | tr -d " ")" = 1 ]' 'eine App in Programme'
  soll "[ \"\$(wert \"$app\" CFBundleShortVersionString)\" = $1 ]" "Version $1 am selben Ort unter demselben Dateinamen"
  soll "[ \"\$(wert \"$app\" CFBundleIdentifier)\" = ch.space-media.app ]" 'gleiche Kennung'
  soll "[ \"\$(anzeige \"$app\")\" = 'SPACE Engine' ]" "Name im Finder «$(anzeige "$app")»"
  soll "[ \"\$(wert \"$app\" CFBundleName)\" = 'SPACE Engine' ]" "Name im Menü «$(wert "$app" CFBundleName)»"
  soll "[ -f \"$daten/probe-82.txt\" ]" 'Nutzerdaten noch da'
}
pruefen_app() { # version
  local n; n="$(haupt zustand)"; echo "nachher: $n"
  soll "[ '$(feld "$n" version)' = $1 ]" "die App läuft als $1"
  soll "[ '$(feld "$n" userData)' = '$(feld "$vorher" userData)' ]" "gleicher Datenordner $(feld "$n" userData)"
  soll "[ '$(feld "$n" cookie)$(feld "$n" speicher)' = bleibtbleibt ]" 'Sitzung noch da (Cookie und localStorage)'
  soll "[ '$(feld "$n" titel)' = 'SPACE Engine' ]" "Fenstertitel «$(feld "$n" titel)»"
}
warten_bis "[ \"\$(wert \"$app\" CFBundleShortVersionString)\" = $neu ]" 240 || { cat "$HOME/Library/Caches/ch.space-media.app.ShipIt/"*.log 2>/dev/null | tail -40; apps; abbruch 'das Update kam nicht an'; }
soll 'warten_bis "pgrep -f \"/Applications/SPACE.*Engine.app/Contents/MacOS/\" >/dev/null" 60' 'die App startet nach dem Update von selbst'
sleep 10; bild A2-neu-nach-update
cut -c1-140 "$arbeit/server-$neu.log"
pruefen "$neu"
echo "Name der laufenden App: $(osascript -l JavaScript -e "ObjC.import('AppKit'); ObjC.deepUnwrap(\$.NSRunningApplication.runningApplicationsWithBundleIdentifier('ch.space-media.app').js.map(a => a.localizedName.js)).join(', ')" || true)"
soll '[ "$(cat "$app/Contents/Resources/app-update.yml")" = "$ymlalt" ]' 'die neue App trägt dieselbe Update-Quelle wie 1.0.21'
beenden; starten "$app"; pruefen_app "$neu"
k="$(haupt kanal)"; echo "$k"
soll "[ '$(feld "$k" neuer)' = false ] && [ -n '$(feld "$k" gefunden)' ]" "die neue App liest die echte Quelle auf GitHub (dort $(feld "$k" gefunden))"
security dump-keychain 2>/dev/null | grep -i 'safe storage' | sort -u || true
sleep 3; bild A2-neu-fenster
osascript -e 'tell application "System Events" to set visible of every process whose name is not "Finder" to false' 2>/dev/null || true
open -R "$app"; sleep 5; bild A2-neu-finder
beenden

echo; echo "===== B. Das nächste Update: $neu nach $naechste beim Beenden"
quelle "$naechste" "$app"
starten "$app"
echo "Banner: $(haupt banner 240)"
sleep 15 # Squirrel takes the file from the updater after the banner shows
haupt beenden
warten_bis "[ \"\$(wert \"$app\" CFBundleShortVersionString)\" = $naechste ]" 240 || { apps; abbruch 'das nächste Update kam nicht an'; }
sleep 5; pruefen "$naechste"
starten "$app"; pruefen_app "$naechste"; beenden

echo; echo '===== C. Das Fenster des DMG'
dmg="$(ls "$arbeit/$neu"/*.dmg)"; hdiutil attach "$dmg" >/dev/null; ls /Volumes; open "/Volumes/SPACE Engine $neu"; sleep 6; bild C-dmg
soll "[ -d '/Volumes/SPACE Engine $neu' ]" "das DMG heisst «SPACE Engine ${neu}»"
hdiutil detach "/Volumes/SPACE Engine $neu" >/dev/null || true
echt=$fehler; fehler=0

echo; echo '===== D. Gegenprobe: die Programmdatei heisst mit neu. Hier muss etwas NEIN sein.'
altstand; mkdir -p "$daten"; echo x > "$daten/probe-82.txt"
quelle gegenprobe "$app"
starten "$app"
node "$probe/update-klick.cjs" 9333 240 || [ $? = 2 ] || abbruch 'Gegenprobe ohne Fenster'
warten_bis "[ -d '/Applications/SPACE Engine.app' ] || [ \"\$(wert \"$app\" CFBundleShortVersionString)\" = $neu ]" 240 || true
sleep 5; pruefen "$neu"
[ $fehler -gt 0 ] || abbruch 'die Gegenprobe fiel nicht durch, die Probe beweist nichts'
echo "Gegenprobe fällt durch, wie sie soll: $fehler Punkte"

[ $echt = 0 ] || abbruch "$echt Punkte"
echo; echo 'NAME MAC BESTANDEN'
