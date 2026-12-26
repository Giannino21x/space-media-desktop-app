#!/bin/bash
# After the release: the released version before, unchanged, finds the new one on GitHub by itself, loads it and becomes it.
# No server, no changed file. VORAB=1 (before the release): the old one starts and reads the real source, nothing more.
# Use (repo root): bash .github/freigabe/mac.sh <work folder> <old version> <new version>
set -euo pipefail
arbeit="$1"; alt="$2"; neu="$3"; mkdir -p "$arbeit/alt"; arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
app="/Applications/SPACE Media Engine.app"
ja() { echo "  ja   $1"; }; nein() { echo "  NEIN $1"; exit 1; }
haupt() { node .github/name-probe/haupt.cjs 9229 "$1" 180; }
feld() { node -e 'console.log(JSON.parse(process.argv[1])[process.argv[2]])' "$1" "$2"; }
beenden() { pkill -f "$app/Contents/MacOS/" || true; sleep 4; }
version() { /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist" 2>/dev/null || true; }
curl -fsSL -o "$arbeit/alt.zip" "https://github.com/Giannino21x/space-media-desktop-app/releases/download/v$alt/SPACE-Media-Engine-$alt-$arch.zip"
ditto -xk "$arbeit/alt.zip" "$arbeit/alt"; ditto "$arbeit/alt/SPACE Media Engine.app" "$app"
req="$(codesign -d -r- "$app" 2>/dev/null | sed -n 's/^designated => //p')"; [ -n "$req" ] || nein 'keine Bedingung'
open "$app" --args --remote-debugging-port=9333 --inspect=9229
haupt saeen; v="$(haupt zustand)"; echo "vorher ($arch): $v"; [ "$(feld "$v" version)" = $alt ] || nein "nicht $alt"
if [ -n "${VORAB:-}" ]; then echo "Quelle: $(haupt kanal)"; beenden; echo 'VORAB BESTANDEN'; exit 0; fi
codesign --verify --deep --strict "$app" && ja "$alt ist unverändert signiert"
node .github/laufzeit-probe/update-klick.cjs 9333 420 || nein 'kein Banner'
ja "$alt hat $neu selbst gefunden, geladen und im Banner angeboten"
bis=$((SECONDS + 300)); while [ $SECONDS -lt $bis ] && [ "$(version)" != $neu ]; do sleep 1; done
[ "$(version)" = $neu ] && ja "installiert ist $neu" || { tail -30 "$HOME/Library/Caches/ch.space-media.app.ShipIt/"*.log || true; nein "Version $(version)"; }
sleep 12; pgrep -f "$app/Contents/MacOS/" >/dev/null && ja 'die App startet danach von selbst' || nein 'startet nicht'
codesign --verify --deep --strict -R="$req" "$app" && spctl --assess --type execute "$app" && ja 'echte Signatur, Gatekeeper in Ordnung' || nein 'Signatur'
name="$(osascript -l JavaScript -e "ObjC.import('Foundation'); \$.NSFileManager.defaultManager.displayNameAtPath('$app').js")"; echo "  Name im Finder: $name"
[ "${name%.app}" = 'SPACE Engine' ] && ja 'heisst «SPACE Engine»' || nein "heisst «$name»"
beenden; open "$app" --args --remote-debugging-port=9333 --inspect=9229
n="$(haupt zustand)"; echo "nachher: $n"
[ "$(feld "$n" version)" = $neu ] && [ "$(feld "$n" titel)" = 'SPACE Engine' ] && [ "$(feld "$n" userData)" = "$(feld "$v" userData)" ] && ja "läuft als «SPACE Engine» $neu, selber Datenordner" || nein 'Stand nach dem Update'
[ "$(feld "$n" cookie)$(feld "$n" speicher)" = bleibtbleibt ] && ja 'Sitzung noch da' || nein 'Sitzung weg'
echo "Quelle: $(haupt kanal)"; beenden; echo 'FREIGABE BESTANDEN'
