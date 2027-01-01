#!/bin/bash
# «Bildschirm teilen» of the signed Mac package, on a GitHub Mac: Apple's picker, then our own without and with the permission.
# Use (repo root): bash .github/teilen-probe/mac.sh <folder with the zip> <folder for pictures>
set -uo pipefail
v="$(node -p "require('./package.json').version")"; arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
app="/Applications/SPACE Media Engine.app"; rm -rf "$app"; ditto -xk "$(find "$1" -name "SPACE-Media-Engine-$v-$arch.zip" | head -1)" /Applications
[ -d "$app" ] || { echo 'NEIN: das Paket ist nicht da'; exit 1; }
schlecht=0
zu() { pkill -f "$app/Contents/MacOS/" || true; sleep 4; }
lauf() { echo "===== $1"; open "$app" --args --remote-debugging-port=9333 --inspect=9229; node .github/teilen-probe/teilen.mjs "$2/$1" "${3:-}" || schlecht=1; zu; }
lauf apple "$2"
lauf eigene-ohne-recht "$2" eigene
# the permission as the person would give it in the system settings; only on GitHub's machine
id=ch.space-media.app; db="/Library/Application Support/com.apple.TCC/TCC.db"
spalten="$(sudo sqlite3 "$db" "select group_concat(name) from pragma_table_info('access')")"; echo "TCC: $spalten"
sudo sqlite3 "$db" "insert or replace into access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier,flags) values ('kTCCServiceScreenCapture','$id',0,2,4,1,'UNUSED',0)" && sudo pkill -x tccd; sleep 2
lauf eigene-mit-recht "$2" eigene
exit $schlecht
