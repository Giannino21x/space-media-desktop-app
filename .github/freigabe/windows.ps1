# After the release: the released version before, unchanged, finds the new one on GitHub by itself, loads it and becomes it.
# No server, no changed file. VORAB=1 (before the release): the old one starts and reads the real source, nothing more.
# Use (repo root): pwsh .github/freigabe/windows.ps1 <work folder> <old version> <new version>
param([string]$Arbeit, [Parameter(Mandatory)][string]$alt, [Parameter(Mandatory)][string]$neu)
$ErrorActionPreference = 'Stop'; New-Item -ItemType Directory -Force $Arbeit | Out-Null
$inst = "$env:LOCALAPPDATA\Programs\space-media"; $exe = "$inst\SPACE Media Engine.exe"; $setup = "$Arbeit\alt.exe"; $script:nein = 0
function Soll($ok, $t) { Write-Host "  $(if ($ok) { 'ja  ' } else { 'NEIN' }) $t"; if (-not $ok) { $script:nein++ } }
function WartenBis([scriptblock]$b, [int]$s) { $e = (Get-Date).AddSeconds($s); while ((Get-Date) -lt $e) { if (& $b) { return $true }; Start-Sleep -Milliseconds 500 }; return [bool](& $b) }
function Eintrag { @(Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall, HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { "$($_.DisplayName)" -match '^SPACE (Media )?Engine' }) }
function AppWeg { Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 3 }
function Haupt($was, $s = 180) { $a = node .github/name-probe/haupt.cjs 9229 $was $s; if ($LASTEXITCODE) { throw "App antwortet nicht auf $was" }; $a }
Invoke-WebRequest https://github.com/Giannino21x/space-media-desktop-app/releases/download/v$alt/SPACE-Media-Engine-Setup-$alt.exe -OutFile $setup
for ($i = 1; $i -le 8; $i++) {
  $p = Start-Process -PassThru -FilePath $setup -ArgumentList '/S'; [void]$p.Handle; $p.WaitForExit()
  if ($p.ExitCode -eq 0) { break }; Write-Host "  ${alt}: Ende 0x$('{0:X8}' -f $p.ExitCode), Versuch $i"
}
if (-not (WartenBis { (Test-Path $exe) -and (Eintrag) } 60)) { throw "$alt nicht installiert" }
Start-Sleep 4; AppWeg
Write-Host "installiert: $((Eintrag).DisplayName) $((Eintrag).DisplayVersion)"; Get-Content "$inst\resources\app-update.yml"
$hash = (Get-FileHash "$inst\resources\app.asar").Hash
Start-Process $exe -ArgumentList '--remote-debugging-port=9333', '--inspect=9229'
[void](Haupt 'saeen'); $v = Haupt 'zustand' | ConvertFrom-Json; Write-Host "vorher: $($v | ConvertTo-Json -Compress)"
Soll ($v.version -eq $alt) "läuft als $($v.version)"
if ($env:VORAB) { Write-Host "Quelle: $(Haupt 'kanal')"; AppWeg; if ($nein) { exit 1 }; Write-Host 'VORAB BESTANDEN'; exit 0 }
Soll ((Get-FileHash "$inst\resources\app.asar").Hash -eq $hash) "$alt unverändert"
node .github/laufzeit-probe/update-klick.cjs 9333 420
Soll ($LASTEXITCODE -eq 0) "$alt hat $neu selbst gefunden, geladen und im Banner angeboten"
Soll (WartenBis { @(Eintrag)[0].DisplayVersion -eq $neu -and (Test-Path $exe) } 420) "Version nach dem Update: $(@(Eintrag)[0].DisplayVersion)"
Soll (WartenBis { Get-Process | Where-Object Path -eq $exe } 120) 'die App startet danach von selbst'
Start-Sleep 12; $e = @(Eintrag)
Soll ($e.Count -eq 1 -and $e[0].DisplayName -eq "SPACE Engine $neu") "ein Eintrag «$($e.DisplayName -join ', ')»"
AppWeg; Start-Process $exe -ArgumentList '--remote-debugging-port=9333', '--inspect=9229'
$n = Haupt 'zustand' | ConvertFrom-Json; Write-Host "nachher: $($n | ConvertTo-Json -Compress)"
Soll ($n.version -eq $neu -and $n.titel -eq 'SPACE Engine') "startet als «$($n.titel)» $($n.version)"
Soll ($n.userData -eq $v.userData -and $n.exe -eq $v.exe) 'selber Ordner, selbe Daten'
Soll ($n.cookie -eq 'bleibt' -and $n.speicher -eq 'bleibt') 'Sitzung noch da'
$k = Haupt 'kanal' | ConvertFrom-Json; Soll ($k.gefunden -eq $neu -and -not $k.neuer) "liest GitHub: dort $($k.gefunden), nichts Neueres"
AppWeg; if ($nein) { Write-Host "GESCHEITERT: $nein"; exit 1 }; Write-Host 'FREIGABE BESTANDEN'
