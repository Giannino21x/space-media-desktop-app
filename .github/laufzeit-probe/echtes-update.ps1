# The real update of the released app on a GitHub machine (workflow update-probe.yml), never on a person's computer:
# the installer of v<Von> from the public release (checked against that release's latest.yml), installed silently,
# then the app updates itself from the latest release through the window's banner, as a customer's app does, and
# is removed silently. No secrets, no signing; the app is never paired.
# Use: pwsh .github/laufzeit-probe/echtes-update.ps1 <work folder> <from version> <to version>
param([Parameter(Mandatory)][string]$Arbeit, [Parameter(Mandatory)][string]$Von, [Parameter(Mandatory)][string]$Nach)
$ErrorActionPreference = 'Stop'

$name = 'SPACE Media Engine'
$paket = 'space-media'
$repo = 'https://github.com/Giannino21x/space-media-desktop-app/releases/download'
$inst = Join-Path $env:LOCALAPPDATA "Programs\$paket"
$exe = Join-Path $inst "$name.exe"

function Fehler([string]$t) { Write-Host "UPDATE GESCHEITERT: $t"; exit 1 }
function Eintrag {
  Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
    ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like "$name*" }
}
function AppBeenden {
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
}
function WartenBis([scriptblock]$bedingung, [int]$sekunden) {
  $ende = (Get-Date).AddSeconds($sekunden)
  while ((Get-Date) -lt $ende) { if (& $bedingung) { return $true }; Start-Sleep -Milliseconds 500 }
  return [bool](& $bedingung)
}
$muster = { param($v) '^' + [regex]::Escape($v) + '(\.0)?$' }

try {
  # 1. The released installer of v$Von, checked against its own latest.yml
  New-Item -ItemType Directory -Force $Arbeit | Out-Null
  $setup = Join-Path $Arbeit "SPACE-Media-Engine-Setup-$Von.exe"
  Invoke-WebRequest "$repo/v$Von/SPACE-Media-Engine-Setup-$Von.exe" -OutFile $setup
  # served as application/octet-stream: Content would be bytes, so through a file
  $ymlDatei = Join-Path $Arbeit "latest-$Von.yml"
  Invoke-WebRequest "$repo/v$Von/latest.yml" -OutFile $ymlDatei
  $yml = Get-Content -Raw $ymlDatei
  $soll = [regex]::Match($yml, '(?m)^sha512:\s*(\S+)').Groups[1].Value
  $ist = [Convert]::ToBase64String([Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes($setup)))
  if (-not $soll -or $ist -ne $soll) { Fehler "Prüfsumme des Installers v$Von stimmt nicht" }
  Write-Host "Installer v$Von geladen und geprüft ($((Get-Item $setup).Length) Bytes)"

  # 2. Install silently
  $t = Get-Date
  (Start-Process -PassThru -FilePath $setup -ArgumentList '/S').WaitForExit()
  if (-not (WartenBis { Test-Path $exe } 180)) { Fehler 'nach /S fehlt die App' }
  $e = Eintrag
  if (-not $e -or $e.DisplayVersion -ne $Von) { Fehler "Registry nach /S: $($e.DisplayVersion)" }
  if ((Get-Item $exe).VersionInfo.ProductVersion -notmatch (& $muster $Von)) { Fehler "App nach /S: $((Get-Item $exe).VersionInfo.ProductVersion)" }
  Write-Host ("installiert v{0} in {1:N0} s: {2}" -f $Von, ((Get-Date) - $t).TotalSeconds, $inst)
  Start-Sleep -Seconds 3
  AppBeenden

  # 3. The app finds the latest release itself, loads it and shows the banner; one click restarts into the new version
  $t = Get-Date
  Start-Process -FilePath $exe -ArgumentList '--remote-debugging-port=9333' | Out-Null
  node .github/laufzeit-probe/update-klick.cjs 9333 600
  $klick = $LASTEXITCODE
  if ($klick -eq 1) { Fehler 'kein Fenster mit der Update-Brücke' }
  Write-Host ("Banner geklickt nach {0:N0} s" -f ((Get-Date) - $t).TotalSeconds)

  # 4. The new version is installed and runs
  $t = Get-Date
  if (-not (WartenBis { $x = Eintrag; $x -and $x.DisplayVersion -eq $Nach } 300)) { Fehler "Registry nach dem Update: $((Eintrag).DisplayVersion)" }
  if (-not (WartenBis { (Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -match (& $muster $Nach) } 120)) { Fehler "App nach dem Update: $((Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.ProductVersion)" }
  Write-Host ("Update auf v{0} in {1:N0} s nach dem Klick" -f $Nach, ((Get-Date) - $t).TotalSeconds)
  $neu = WartenBis { Get-Process | Where-Object { $_.Path -eq $exe } } 60
  Write-Host "App nach dem Update wieder gestartet: $neu"
  if (-not $neu) { Fehler 'die App startet nach dem Update nicht' }
  $log = Join-Path $env:LOCALAPPDATA "$paket-updater"
  if (Test-Path $log) { Get-ChildItem -Recurse $log | ForEach-Object { Write-Host "  updater: $($_.FullName.Substring($log.Length)) $($_.Length)" } }
  Start-Sleep -Seconds 5
  AppBeenden

  # 5. Remove silently
  (Start-Process -PassThru -FilePath (Join-Path $inst "Uninstall $name.exe") -ArgumentList '/S').WaitForExit()
  if (-not (WartenBis { -not (Test-Path $exe) -and -not (Eintrag) } 120)) { Fehler 'Entfernen unvollständig' }
  Write-Host 'entfernt'
  if ($klick -eq 2) { Write-Host 'Hinweis: der Banner kam nicht in die Seite, das Update lief über dieselbe Brücke' }
  Write-Host "UPDATE v$Von AUF v$Nach BESTANDEN"
} finally {
  AppBeenden
}
