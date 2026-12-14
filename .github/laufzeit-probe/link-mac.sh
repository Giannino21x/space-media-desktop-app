#!/bin/bash
# Mac (workflow laufzeit-probe, job «link-mac»), on a GitHub machine only: the app's own link (einladung.js) with the
# test build (own appId, scheme space-engine-test, testbau.cjs), unsigned, never notarized. The link reaches the
# running app through open-url (a foreign link changes nothing) and opens the app at a cold start. app.space-media.ch
# resolves to nothing in this app, so no request leaves the machine; the DevTools port shows what the window loads.
# Use (repo root, after npm ci): bash .github/laufzeit-probe/link-mac.sh <work folder>
set -euo pipefail
aus="$1"
CSC_IDENTITY_AUTO_DISCOVERY=false TESTBAU_VERSION=1.0.22 TESTBAU_AUS="$aus" \
  npx electron-builder --mac dir --x64 --config .github/laufzeit-probe/testbau.cjs -c.mac.notarize=false --publish never
app="$(ls -d "$aus"/mac*/*.app | head -1)"
schema="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleURLTypes:0:CFBundleURLSchemes:0' "$app/Contents/Info.plist")"
echo "App: $app, Schema im Info.plist: $schema"
[ "$schema" = "space-engine-test" ] || { echo 'MAC GESCHEITERT: Schema fehlt im Info.plist'; exit 1; }
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"

token="PROBE$(printf 'x%.0s' $(seq 38))"
regel='--host-resolver-rules=MAP app.space-media.ch ~NOTFOUND'
probe=".github/laufzeit-probe/link-probe.cjs"
beenden() { pkill -f "$app/Contents/MacOS/" || true; sleep 3; }
trap beenden EXIT

# the running app
open -a "$app" --args --remote-debugging-port=9334 "$regel"
node "$probe" warten 9334 - 90 || { echo 'MAC GESCHEITERT: App ohne Fenster'; exit 1; }
open "space-engine-test://anmelden?t=$token"
node "$probe" nie 9334 '/anmelden' 8 || { echo 'MAC GESCHEITERT: ein fremder Link hat das Fenster geführt'; exit 1; }
open "space-engine-test://einladung?t=$token"
node "$probe" warten 9334 "/einladung?t=$token" 30 || { echo 'MAC GESCHEITERT: der Link erreicht die laufende App nicht'; exit 1; }
beenden

# a cold start through the link (open-url arrives before the app is ready)
open -a "$app" "space-engine-test://einladung?t=$token" --args --remote-debugging-port=9334 "$regel"
node "$probe" warten 9334 "/einladung?t=$token" 90 || { echo 'MAC GESCHEITERT: der Link öffnet die App beim Start nicht'; exit 1; }
echo 'MAC-LINK BESTANDEN'
