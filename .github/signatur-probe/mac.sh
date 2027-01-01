#!/bin/bash
# Installs the Mac package just built (ZIP, or DMG where there is none) and runs signatur.cjs on it. GitHub's machines only.
# Use (repo root): bash .github/signatur-probe/mac.sh <folder with the package>
set -euo pipefail
v="$(node -p "require('./package.json').version")"
arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
paket="$1/SPACE-Media-Engine-$v-$arch"; app="/Applications/SPACE Media Engine.app"
if [ -f "$paket.zip" ]; then
  ditto -xk "$paket.zip" /Applications
else
  platte="$(mktemp -d)"
  hdiutil attach -nobrowse -readonly -mountpoint "$platte" "$paket.dmg"
  ditto "$platte/SPACE Media Engine.app" "$app"
  hdiutil detach "$platte"
fi
node .github/signatur-probe/signatur.cjs "$app/Contents/MacOS/SPACE Media Engine" "$app/Contents/Resources/app.asar"
