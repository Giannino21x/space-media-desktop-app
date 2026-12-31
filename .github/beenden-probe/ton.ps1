# Plays the reading probe aloud (GitHub's machine only, nobody sits there) and records the sound card. Use: ton.ps1 <folder>
param([Parameter(Mandatory)][string]$Ordner)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { Write-Host 'Nur auf GitHubs Maschine.'; exit 2 }
New-Item $Ordner -ItemType Directory -Force | Out-Null
$g = 'steuern/probe/geraete.cjs'; $t = Get-Content $g -Raw
if (-not $t.Contains(", 'mute-audio'")) { Write-Host 'NEIN: der Schalter mute-audio steht nicht mehr dort'; exit 1 }
$t.Replace(", 'mute-audio'", '') | Set-Content $g -NoNewline
$liste = (& ffmpeg -hide_banner -list_devices true -f dshow -i dummy 2>&1 | Out-String); Write-Host $liste
$geraet = [regex]::Match($liste, '"([^"]*CABLE Output[^"]*)"').Groups[1].Value
if (-not $geraet) { Write-Host 'NEIN: keine Tonkarte zum Aufnehmen'; exit 1 }
$wav = Join-Path $Ordner 'aufnahme.wav'
$auf = Start-Process ffmpeg -PassThru -NoNewWindow -RedirectStandardError (Join-Path $Ordner 'ffmpeg.txt') -ArgumentList '-hide_banner', '-nostdin', '-y', '-f', 'dshow', '-i', "`"audio=$geraet`"", '-t', '200', '-ac', '1', '-ar', '24000', "`"$wav`""
Start-Sleep 3
$env:TON_MAL = 7
node steuern/probe/nebenan.cjs --sekunden 190 steuern/probe/vorlesen-lauf.cjs (Join-Path $Ordner 'bilder')
$r = $LASTEXITCODE
$auf.WaitForExit()
git checkout -q -- $g
node .github/beenden-probe/ton-messen.cjs $wav
if ($LASTEXITCODE -ne 0 -or $r -ne 0) { Write-Host "TON ROT (Probe $r, Messung $LASTEXITCODE)"; exit 1 }
Write-Host 'TON BESTANDEN'
