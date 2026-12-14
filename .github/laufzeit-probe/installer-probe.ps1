# Installer path of a test build on a GitHub machine (laufzeit-probe.yml, job «installer»), never on a person's computer:
# install 1.0.20 silently, update to 1.0.21 through the window's banner against a local server, uninstall silently.
# The agent's tools (%LOCALAPPDATA%\<package>\laufzeit) must stay on the update and go with the uninstall
# (customUnInstall in assets/installer.nsh). The app's own link (einladung.js, scheme = package name) is registered for
# this user, opens /einladung?t=… in the running app and at a cold start, and goes with the uninstall. Own appId,
# folders and scheme (testbau.cjs), no signing, no secrets.
# Start-Process -Wait would wait for the whole process tree (the app the installer starts); WaitForExit waits for the
# installer alone.
# Use (from the repo root, after npm ci): pwsh .github/laufzeit-probe/installer-probe.ps1 <work folder>
param([Parameter(Mandatory)][string]$Arbeit)
$ErrorActionPreference = 'Stop'

$name = 'SPACE Engine Test'
$paket = 'space-engine-test'
$inst = Join-Path $env:LOCALAPPDATA "Programs\$paket"
$exe = Join-Path $inst "$name.exe"
$lz = Join-Path $env:LOCALAPPDATA "$paket\laufzeit"
$verknuepfungen = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"),
  (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$name.lnk")
)

function Fehler([string]$t) { Write-Host "INSTALLER GESCHEITERT: $t"; exit 1 }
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

$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
foreach ($v in '1.0.20', '1.0.21') {
  $env:TESTBAU_VERSION = $v
  $env:TESTBAU_AUS = Join-Path $Arbeit $v
  npx electron-builder --win --config .github/laufzeit-probe/testbau.cjs --publish never
  if ($LASTEXITCODE -ne 0) { Fehler "Bau $v" }
}

$server = $null
try {
  # 1. Install 1.0.20 silently
  $t = Get-Date
  (Start-Process -PassThru -FilePath (Join-Path $Arbeit '1.0.20\SPACE-Engine-Test-Setup-1.0.20.exe') -ArgumentList '/S').WaitForExit()
  if (-not (WartenBis { Test-Path $exe } 60)) { Fehler 'nach /S fehlt die App' }
  $e = Eintrag
  if (-not $e -or $e.DisplayVersion -ne '1.0.20') { Fehler "Registry nach /S: $($e.DisplayVersion)" }
  Write-Host ("installiert 1.0.20 in {0:N0} s: {1}" -f ((Get-Date) - $t).TotalSeconds, $inst)
  foreach ($l in $verknuepfungen) { Write-Host "Verknüpfung $(if (Test-Path $l) { 'da' } else { 'fehlt' }): $l" }
  Start-Sleep -Seconds 3
  AppBeenden

  # 2. The agent's tools as they would lie there (no download: the probe of laufzeit.js runs in job «windows»)
  New-Item -ItemType Directory -Force $lz | Out-Null
  Set-Content (Join-Path $lz 'probe.txt') 'Werkzeuge des Agenten'

  # 3. Update server with 1.0.21, then the app with a DevTools port
  $srv = Join-Path $Arbeit 'server'
  New-Item -ItemType Directory -Force $srv | Out-Null
  Copy-Item (Join-Path $Arbeit '1.0.21\latest.yml'), (Join-Path $Arbeit '1.0.21\SPACE-Engine-Test-Setup-1.0.21.exe*'), (Join-Path $Arbeit '1.0.20\SPACE-Engine-Test-Setup-1.0.20.exe.blockmap') $srv
  $serverLog = Join-Path $Arbeit 'server.log'
  $server = Start-Process -PassThru -WindowStyle Hidden -FilePath (Get-Command node).Source -ArgumentList '.github/laufzeit-probe/update-server.cjs', "`"$srv`"", '15000' -RedirectStandardOutput $serverLog -RedirectStandardError (Join-Path $Arbeit 'server.err')
  if (-not (WartenBis { (Test-Path $serverLog) -and (Get-Content $serverLog -Raw) -match 'bereit' } 20)) { Fehler 'Update-Server startet nicht' }

  Start-Process -FilePath $exe -ArgumentList '--remote-debugging-port=9333' | Out-Null
  node .github/laufzeit-probe/update-klick.cjs 9333 180
  $klick = $LASTEXITCODE
  if ($klick -eq 1) { Fehler 'kein Fenster mit der Update-Brücke' }

  # 4. The new version is installed, the tools stayed
  $t = Get-Date
  if (-not (WartenBis { $x = Eintrag; $x -and $x.DisplayVersion -eq '1.0.21' } 180)) { Fehler "Registry nach dem Update: $((Eintrag).DisplayVersion)" }
  if (-not (WartenBis { (Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -match '^1\.0\.21(\.0)?$' } 60)) { Fehler "App nach dem Update: $((Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo.ProductVersion)" }
  Write-Host ("Update auf 1.0.21 in {0:N0} s nach dem Klick" -f ((Get-Date) - $t).TotalSeconds)
  Write-Host 'Server:'; Get-Content $serverLog | ForEach-Object { Write-Host "  $_" }
  $voll = @(Get-Content $serverLog | Where-Object { $_ -match 'GET /SPACE-Engine-Test-Setup-1\.0\.21\.exe\s*$' }).Count
  Write-Host "Download: $(if ($voll) { 'ganzer Installer (der Differenz-Download ging nicht)' } else { 'nur die geänderten Blöcke' })"
  if (-not (Test-Path (Join-Path $lz 'probe.txt'))) { Fehler 'das Update hat die Werkzeuge gelöscht' }
  Write-Host 'Werkzeuge nach dem Update noch da'
  $neu = WartenBis { Get-Process | Where-Object { $_.Path -eq $exe } } 30
  Write-Host "App nach dem Update wieder gestartet: $neu"
  Start-Sleep -Seconds 3
  AppBeenden

  # 4b. The app's own link. app.space-media.ch resolves to nothing in this app (Chromium switch), so the window tries
  #     /einladung?t=<made-up token> and no request leaves the runner; the DevTools port shows what it loads.
  $befehl = (Get-ItemProperty "HKCU:\Software\Classes\$paket\shell\open\command" -ErrorAction SilentlyContinue).'(default)'
  if ($befehl -ne "`"$exe`" `"--`" `"%1`"") { Fehler "Link nicht registriert: $befehl" }
  Write-Host "Link registriert: $befehl"
  $token = 'PROBE' + ('x' * 38)
  $regel = '"--host-resolver-rules=MAP app.space-media.ch ~NOTFOUND"'
  Start-Process -FilePath $exe -ArgumentList '--remote-debugging-port=9334', $regel | Out-Null
  node .github/laufzeit-probe/link-probe.cjs warten 9334 - 60
  if ($LASTEXITCODE -ne 0) { Fehler 'App ohne Fenster' }
  Start-Process "${paket}://anmelden?t=$token"
  node .github/laufzeit-probe/link-probe.cjs nie 9334 '/anmelden' 8
  if ($LASTEXITCODE -ne 0) { Fehler 'ein fremder Link hat das Fenster geführt' }
  Start-Process "${paket}://einladung?t=$token"
  node .github/laufzeit-probe/link-probe.cjs warten 9334 "/einladung?t=$token" 30
  if ($LASTEXITCODE -ne 0) { Fehler 'der Link erreicht die laufende App nicht' }
  # the second start handed the link over and quit: one app (Chromium's helpers carry --type=)
  $apps = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $exe -and $_.CommandLine -notmatch '--type=' })
  if ($apps.Count -ne 1) { Fehler "$($apps.Count) Apps statt einer" }
  AppBeenden
  Start-Sleep -Seconds 2
  # a cold start with the registered command (plus the DevTools port and the rule)
  Start-Process -FilePath $exe -ArgumentList '--remote-debugging-port=9334', $regel, '--', "${paket}://einladung?t=$token" | Out-Null
  node .github/laufzeit-probe/link-probe.cjs warten 9334 "/einladung?t=$token" 60
  if ($LASTEXITCODE -ne 0) { Fehler 'der Link öffnet die App beim Start nicht' }
  Write-Host 'Link: laufende App und Kaltstart laden /einladung'
  AppBeenden

  # 5. Uninstall silently: app, entry, shortcuts and tools gone
  $t = Get-Date
  (Start-Process -PassThru -FilePath (Join-Path $inst "Uninstall $name.exe") -ArgumentList '/S').WaitForExit()
  $weg = WartenBis { -not (Test-Path $exe) -and -not (Eintrag) -and -not (Test-Path $lz) } 120
  Write-Host ("entfernt in {0:N0} s" -f ((Get-Date) - $t).TotalSeconds)
  if (Test-Path $exe) { Fehler 'die App ist noch da' }
  if (Eintrag) { Fehler 'der Eintrag in der Registry ist noch da' }
  if (Test-Path $lz) { Fehler "die Werkzeuge sind noch da: $lz" }
  foreach ($l in $verknuepfungen) { if (Test-Path $l) { Fehler "Verknüpfung noch da: $l" } }
  if (-not $weg) { Fehler 'Entfernen unvollständig' }
  $rest = Join-Path $env:LOCALAPPDATA $paket
  if (Test-Path $rest) { Fehler "der leere Ordner bleibt: $rest" }
  Write-Host "Werkzeuge und $rest entfernt"
  if (Test-Path "HKCU:\Software\Classes\$paket") { Fehler 'der Link ist nach dem Entfernen noch registriert' }
  Write-Host 'Link entfernt'

  if ($klick -eq 2) { Write-Host 'Hinweis: der Banner kam nicht in die Seite, das Update lief über dieselbe Brücke' }
  Write-Host 'INSTALLER BESTANDEN'
} finally {
  if ($server) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  AppBeenden
}
