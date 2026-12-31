#!/bin/bash
# Would the installed, released app accept this signed Mac build as its update? Needs no Apple account. GitHub Mac only.
#   1. the signature: the new app meets the released app's own designated requirement (what Squirrel.Mac checks);
#      counter-check: the same app signed by nobody (ad hoc) must be refused
#   2. for real: the released app, not one file changed, loads the build from this machine and becomes it
# Use (repo root): bash .github/kandidat/mac-pruefen.sh <folder with zip, latest-mac.yml> <work folder> <new version> [released version]
set -euo pipefail
kandidat="$1"; arbeit="$2"; neu="$3"; alt="${4:-1.0.24}"
arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
app="/Applications/SPACE Media Engine.app"; repo="$PWD"; server=''
mkdir -p "$arbeit/alt" "$arbeit/neu" "$arbeit/adhoc"
nein() { echo "  NEIN $1"; exit 1; }
ja() { echo "  ja   $1"; }
haupt() { node "$repo/.github/name-probe/haupt.cjs" 9229 "$1" "${2:-120}"; }
feld() { node -e 'console.log(JSON.parse(process.argv[1])[process.argv[2]])' "$1" "$2"; }
beenden() { pkill -f "$app/Contents/MacOS/" || true; sleep 4; }
ende() { local s=$?; [ -n "$server" ] && kill "$server" 2>/dev/null || true; exit "$s"; }
trap ende EXIT
version() { /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist" 2>/dev/null || true; }
warten_version() { local bis=$((SECONDS + 300)); while [ $SECONDS -lt $bis ]; do [ "$(version)" = "$neu" ] && return 0; sleep 1; done; return 1; }

curl -fsSL --retry 5 --retry-all-errors --retry-delay 5 -o "$arbeit/alt.zip" "https://github.com/Giannino21x/space-media-desktop-app/releases/download/v$alt/SPACE-Media-Engine-$alt-$arch.zip"
ditto -xk "$arbeit/alt.zip" "$arbeit/alt"
ditto -xk "$kandidat/SPACE-Media-Engine-$neu-$arch.zip" "$arbeit/neu"
altapp="$arbeit/alt/SPACE Media Engine.app"; neuapp="$arbeit/neu/SPACE Media Engine.app"

echo "===== 1. Signatur ($arch)"
req="$(codesign -d -r- "$altapp" 2>/dev/null | sed -n 's/^designated => //p')"
[ -n "$req" ] || nein "keine Bedingung in $alt"
echo "Bedingung von $alt: $req"
codesign -dvv "$neuapp" 2>&1 | grep -E 'Identifier|Authority|Timestamp'
codesign --verify --deep --strict -R="$req" "$neuapp" && ja "$neu erfüllt die Bedingung von $alt" || nein "$neu erfüllt die Bedingung von $alt nicht"
spctl --assess --type execute --verbose "$neuapp" 2>&1 && ja 'Gatekeeper lässt die App zu' || nein 'Gatekeeper'
xcrun stapler validate "$neuapp" >/dev/null && ja 'Beglaubigung von Apple hängt an der App' || nein 'Beglaubigung'
ditto "$neuapp" "$arbeit/adhoc/x.app"; codesign --force --deep -s - "$arbeit/adhoc/x.app" 2>/dev/null
if codesign --verify --deep --strict -R="$req" "$arbeit/adhoc/x.app" 2>/dev/null; then nein 'die Gegenprobe ohne Signierer wurde angenommen, die Prüfung beweist nichts'; else ja 'Gegenprobe: dieselbe App ohne unseren Signierer wird abgelehnt'; fi

echo "===== 2. Das veröffentlichte $alt, unverändert, holt sich $neu"
rm -rf "$app"; ditto "$altapp" "$app"
node "$repo/.github/laufzeit-probe/update-server.cjs" "$kandidat" > "$arbeit/server.log" 2>&1 & server=$!
open "$app" --args --remote-debugging-port=9333 --inspect=9229
haupt saeen; vorher="$(haupt zustand)"; echo "vorher: $vorher"
sleep 12 # its own check on GitHub is over
echo "Suche: $(haupt quelle)"
codesign --verify --deep --strict "$app" && ja "$alt ist unverändert signiert"
node "$repo/.github/laufzeit-probe/update-klick.cjs" 9333 240 || nein 'kein Banner'
warten_version || { cat "$HOME/Library/Caches/ch.space-media.app.ShipIt/"*.log 2>/dev/null | tail -30; nein "das Update kam nicht an ($(version))"; }
ja "aus $alt wurde $(version)"
sleep 10; pgrep -f "$app/Contents/MacOS/" >/dev/null && ja 'die App startet danach von selbst' || nein 'die App startet nicht'
codesign --verify --deep --strict -R="$req" "$app" && ja 'die installierte App trägt die echte Signatur'
[ "$(find /Applications -maxdepth 1 -iname 'space*' | wc -l | tr -d ' ')" = 1 ] && ja 'ein Programm' || nein 'mehr als ein Programm'
beenden; open "$app" --args --inspect=9229
n="$(haupt zustand)"; echo "nachher: $n"
[ "$(feld "$n" version)" = "$neu" ] && [ "$(feld "$n" userData)" = "$(feld "$vorher" userData)" ] && ja "läuft als $neu mit demselben Datenordner" || nein 'Stand nach dem Update'
[ "$(feld "$n" cookie)$(feld "$n" speicher)" = bleibtbleibt ] && ja 'Sitzung noch da (Schlüsselbund und Speicher)' || nein 'Sitzung weg'
beenden
echo 'KANDIDAT MAC BESTANDEN'
