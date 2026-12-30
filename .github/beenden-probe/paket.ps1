# The island and «Computer steuern» out of the finished installer: its app.asar and its helper replace the files of this
# checkout, then the probes run on them. A file that differs from the source is named; nothing is built here.
# Use (repo root): pwsh .github/beenden-probe/paket.ps1 <candidate folder>
param([Parameter(Mandatory)][string]$Kandidat)
$ErrorActionPreference = 'Stop'
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = Get-ChildItem $Kandidat -Recurse -Filter "SPACE-Media-Engine-Setup-$v.exe" | Select-Object -First 1
Start-Process -Wait -FilePath $setup.FullName -ArgumentList '/S'
$res = Join-Path $env:LOCALAPPDATA 'Programs\space-media\resources'
if (-not (Test-Path "$res\app.asar")) { Write-Host 'NEIN: das Paket ist nicht installiert'; exit 1 }
Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith((Split-Path $res), [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
$aus = Join-Path $env:RUNNER_TEMP 'paket'
npx asar extract "$res\app.asar" $aus
if (-not (Test-Path "$aus\insel\insel.js")) { Write-Host 'NEIN: keine Insel im Paket'; exit 1 }
Get-ChildItem $aus -Directory | Where-Object Name -ne 'node_modules' | ForEach-Object { Copy-Item $_.FullName . -Recurse -Force }
Get-ChildItem $aus -File | Where-Object Name -ne 'package.json' | ForEach-Object { Copy-Item $_.FullName . -Force }
New-Item steuern\helfer\bin -ItemType Directory -Force | Out-Null
Copy-Item "$res\steuern\space-computer.exe" steuern\helfer\bin\ -Force
$anders = @(git -c core.autocrlf=input diff --ignore-cr-at-eol --name-only)
Write-Host "Paket $v, Dateien anders als im Zweig: $($anders.Count) $($anders -join ', ')"
$sig = Get-AuthenticodeSignature steuern\helfer\bin\space-computer.exe
Write-Host "Helfer: $((Get-FileHash steuern\helfer\bin\space-computer.exe).Hash) $($sig.Status) $($sig.SignerCertificate.Subject)"
exit 0
