#!/bin/bash
# Quitting on a GitHub Mac still works (beenden-probe.yml): a build of this branch, signed ad hoc, ends completely with
# app.quit() and with the quit event macOS sends (Cmd+Q, Dock). Use: bash .github/beenden-probe/mac.sh <work folder>
set -euo pipefail
arbeit="$1"; mkdir -p "$arbeit"
export PROBE_VERSION="$(node -p "require('./package.json').version")" PROBE_AUS="$arbeit/bau"
npx electron-builder --mac dir --config .github/beenden-probe/bau.cjs --publish never | tail -3
app="$(ls -d "$arbeit"/bau/mac*/*.app)"
codesign --force --deep -s - "$app"
zahl() { pgrep -f "$app/Contents/" | wc -l | tr -d ' ' || true; }
haupt() { node .github/beenden-probe/haupt.cjs 9229 "$1" "${2:-120}"; }
ende() {
  local start=$SECONDS
  while [ $((SECONDS - start)) -lt 30 ]; do
    if [ "$(zahl)" = 0 ]; then echo "  ja   ${1}: vorher ${vorher}, 0 Prozesse nach $((SECONDS - start)) s"; return 0; fi
    sleep 0.5
  done
  echo "  NEIN ${1}: noch $(zahl) Prozesse nach 30 s"; exit 1
}
starten() { open "$app" --args --inspect=9229; haupt bereit; sleep 3; vorher="$(zahl)"; [ "$vorher" -gt 0 ]; }
starten; haupt beenden; ende 'app.quit()'
sleep 2; starten; osascript -e "tell application \"$app\" to quit"; ende 'Beenden durch macOS (wie Cmd+Q und Dock)'
echo 'BEENDEN MAC BESTANDEN'
