# The change of name on a GitHub machine (name-probe.yml), never on a person's computer: the released v1.0.21 is installed,
# gets marks a person would leave, and updates itself to a build of this branch from a local server. Afterwards there must
# be one program: one entry under «Apps», one folder, one shortcut per place, the data, autostart and a pinned shortcut
# still working, and the next update found. Then the same by hand with the installer, a fresh install, and a counter-check
# with a build whose program file changes its name too.
# Use (repo root, after npm ci): pwsh .github/name-probe/windows.ps1 <work folder> <picture folder>
param([Parameter(Mandatory)][string]$Arbeit, [Parameter(Mandatory)][string]$Bilder)
$ErrorActionPreference = 'Stop'

$alt = '1.0.21'; $neu = '1.0.22'; $naechste = '1.0.23'
$nameAlt = 'SPACE Media Engine'; $nameNeu = 'SPACE Engine'
$inst = Join-Path $env:LOCALAPPDATA 'Programs\space-media'
$exe = Join-Path $inst "$nameAlt.exe"
$yml = Join-Path $inst 'resources\app-update.yml'
$daten = Join-Path $env:APPDATA 'space-media'
$laufzeit = Join-Path $env:LOCALAPPDATA 'space-media\laufzeit'
$desktop = [Environment]::GetFolderPath('Desktop')
$start = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$leiste = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
$release = 'https://github.com/Giannino21x/space-media-desktop-app/releases/download'
$probe = '.github/laufzeit-probe'
$script:fehler = @()
$script:server = $null

function Fehler([string]$t) { Write-Host "NAME GESCHEITERT: $t"; exit 1 }
function Soll([bool]$ok, [string]$t) { Write-Host "  $(if ($ok) { 'ja  ' } else { 'NEIN' }) $t"; if (-not $ok) { $script:fehler += $t } }
function WartenBis([scriptblock]$b, [int]$s) {
  $ende = (Get-Date).AddSeconds($s)
  while ((Get-Date) -lt $ende) { if (& $b) { return $true }; Start-Sleep -Milliseconds 500 }
  return [bool](& $b)
}
# every entry under «Apps» that is ours, whatever its name and wherever it is registered
function Eintraege {
  @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall') |
    ForEach-Object { Get-ChildItem $_ -ErrorAction SilentlyContinue } | ForEach-Object { Get-ItemProperty $_.PSPath } |
    Where-Object { "$($_.Publisher) $($_.DisplayName)" -match 'SPACE (Media|Engine)' }
}
function Version { @(Eintraege) | Select-Object -First 1 -ExpandProperty DisplayVersion -ErrorAction SilentlyContinue }
# every shortcut that leads into a folder of ours or carries one of our names
function Verknuepfungen {
  $sh = New-Object -ComObject WScript.Shell
  @{ Desktop = $desktop; Startmenue = $start; Taskleiste = $leiste; DesktopAlle = [Environment]::GetFolderPath('CommonDesktopDirectory'); StartmenueAlle = [Environment]::GetFolderPath('CommonPrograms') }.GetEnumerator() | ForEach-Object {
    $ort = $_.Key
    Get-ChildItem $_.Value -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
      $z = $sh.CreateShortcut($_.FullName)
      if ($_.BaseName -match 'SPACE' -or $z.TargetPath -match 'space-media|SPACE (Media )?Engine') {
        $aumi = (New-Object -ComObject Shell.Application).Namespace($_.DirectoryName).ParseName($_.Name).ExtendedProperty('System.AppUserModel.ID')
        [pscustomobject]@{ Ort = $ort; Name = $_.BaseName; Ziel = $z.TargetPath; ZielDa = (Test-Path $z.TargetPath); Kennung = $aumi }
      }
    }
  }
}
function Autostart {
  $k = Get-Item 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue
  if ($k) { $k.GetValueNames() | ForEach-Object { [pscustomobject]@{ Wert = $_; Befehl = $k.GetValue($_) } } | Where-Object { "$($_.Wert) $($_.Befehl)" -match 'space' } }
}
function Ordner {
  @("$env:LOCALAPPDATA\Programs", $env:LOCALAPPDATA, $env:APPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)}) |
    ForEach-Object { Get-ChildItem $_ -Directory -ErrorAction SilentlyContinue | Where-Object Name -match '^space' | ForEach-Object FullName }
}
function Zeigen([string]$t) {
  Write-Host "--- $t"
  Eintraege | Select-Object DisplayName, DisplayVersion, Publisher, UninstallString, DisplayIcon, PSChildName | Format-List | Out-String | Write-Host
  Verknuepfungen | Format-Table -AutoSize -Wrap | Out-String -Width 250 | Write-Host
  Autostart | Format-List | Out-String | Write-Host
  Ordner | Write-Host
}
function AppBeenden {
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}
function AppStarten([string]$was = $exe) { Start-Process -FilePath $was -ArgumentList '--remote-debugging-port=9333', '--inspect=9229' | Out-Null }
function Haupt([string]$was, [int]$s = 90) {
  $a = node .github/name-probe/haupt.cjs 9229 $was $s
  if ($LASTEXITCODE -ne 0) { Fehler "App antwortet nicht auf «$was»" }
  return $a
}
# «Beenden» in the tray: does the app really end? Printed for both versions, it says nothing about the name.
function BeendenMessen([string]$v) {
  [void](Haupt 'beenden'); Start-Sleep -Seconds 25
  $n = @(Get-Process | Where-Object { $_.Path -eq $exe }).Count
  Write-Host "MESSUNG «Beenden» in ${v}: 25 s danach laufen noch $n Prozesse der App"
}
function Bild([string]$name) {
  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $b = New-Object Drawing.Bitmap $r.Width, $r.Height
    $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $g.Dispose()
    $b.Save((Join-Path $Bilder "$name.png")); $b.Dispose()
  } catch { Write-Host "Bild ${name}: $_" }
}
function BilderDerNamen([string]$stand) {
  Start-Process 'ms-settings:appsfeatures'; Start-Sleep -Seconds 9
  # filters the list to our entry, otherwise the picture shows only the start of the alphabet
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $feld = [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Descendants,
      (New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty), ([Windows.Automation.ControlType]::Edit))) |
      Where-Object { $_.Current.Name -like '*Search apps*' } | Select-Object -First 1
    if ($feld) { $feld.SetFocus(); Start-Sleep -Seconds 1; (New-Object -ComObject WScript.Shell).SendKeys('SPACE'); Start-Sleep -Seconds 4 }
    else { Write-Host 'Bild Einstellungen: Suchfeld nicht gefunden' }
  } catch { Write-Host "Bild Einstellungen: $_" }
  Bild "$stand-einstellungen-apps"
  Get-Process SystemSettings -ErrorAction SilentlyContinue | Where-Object SessionId -eq (Get-Process -Id $PID).SessionId | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Process appwiz.cpl; Start-Sleep -Seconds 6
  try {
    foreach ($f in (New-Object -ComObject Shell.Application).Windows()) {
      foreach ($i in $f.Document.Folder.Items()) { if ($i.Name -like 'SPACE*') { $f.Document.SelectItem($i, 29) } }
    }
    Start-Sleep -Seconds 2
  } catch { Write-Host "Bild Programme: $_" }
  Bild "$stand-programme-und-features"
  (New-Object -ComObject Shell.Application).Windows() | ForEach-Object { try { $_.Quit() } catch { } }
  (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep -Seconds 2; Bild "$stand-desktop"
  $w = New-Object -ComObject WScript.Shell
  $w.SendKeys('^{ESC}'); Start-Sleep -Seconds 4; Bild "$stand-startmenue"
  $w.SendKeys('SPACE'); Start-Sleep -Seconds 6; Bild "$stand-startmenue-suche"
  $w.SendKeys('{ESC}'); $w.SendKeys('{ESC}'); Start-Sleep -Seconds 1
}
function Bauen([string]$v, [string]$aus, [switch]$OhneFest) {
  $env:NAME_BAU_VERSION = $v; $env:NAME_BAU_AUS = Join-Path $Arbeit $aus; $env:NAME_OHNE_FEST = $(if ($OhneFest) { '1' } else { '' })
  npx electron-builder --win --config .github/name-probe/bau.cjs --publish never
  if ($LASTEXITCODE -ne 0) { Fehler "Bau $aus" }
}
function Installieren([string]$datei) {
  $p = Start-Process -PassThru -FilePath $datei -ArgumentList '/S'
  [void]$p.Handle
  $p.WaitForExit()
  if (-not (WartenBis { (Test-Path $exe) -and (Version) } 180)) {
    Write-Host "Installer Ende $($p.ExitCode), Programmdatei da: $(Test-Path $exe), Version: «$(Version)»"
    Get-ChildItem "$env:LOCALAPPDATA\Programs", $inst -ErrorAction SilentlyContinue | Out-String | Write-Host
    Zeigen 'Abbruch'
    Fehler "nach /S fehlt die App: $datei"
  }
  Start-Sleep -Seconds 4
}
function Quelle([string]$aus, [string]$v, [string]$von) {
  if ($script:server) { Stop-Process -Id $script:server.Id -Force -ErrorAction SilentlyContinue }
  $srv = Join-Path $Arbeit "server-$aus"
  New-Item -ItemType Directory -Force $srv | Out-Null
  Copy-Item (Join-Path $Arbeit "$aus\latest.yml"), (Join-Path $Arbeit "$aus\SPACE-Media-Engine-Setup-$v.exe*"), $von $srv
  $log = Join-Path $Arbeit "server-$aus.log"
  $script:server = Start-Process -PassThru -WindowStyle Hidden -FilePath (Get-Command node).Source -ArgumentList "$probe/update-server.cjs", "`"$srv`"", '15000' -RedirectStandardOutput $log -RedirectStandardError "$log.err"
  if (-not (WartenBis { (Test-Path $log) -and (Get-Content $log -Raw) -match 'bereit' } 20)) { Fehler 'Update-Server startet nicht' }
  # the installed app keeps its code; only the address of its update source points to this machine
  Set-Content $yml "provider: generic`nurl: http://127.0.0.1:8765/`nupdaterCacheDirName: space-media-updater"
}
function Entfernen {
  AppBeenden
  $e = @(Eintraege)[0]
  $un = [regex]::Match($e.UninstallString, '^"([^"]+)"').Groups[1].Value
  (Start-Process -PassThru -FilePath $un -ArgumentList '/S').WaitForExit()
  [void](WartenBis { -not (Test-Path $exe) -and -not (Eintraege) } 120)
  Start-Sleep -Seconds 3
}
function Saubermachen {
  Remove-Item $daten, "$env:LOCALAPPDATA\space-media", "$env:LOCALAPPDATA\space-media-updater", $inst -Recurse -Force -ErrorAction SilentlyContinue
  Verknuepfungen | ForEach-Object { Get-ChildItem $desktop, $start, $leiste -Filter "$($_.Name).lnk" -ErrorAction SilentlyContinue | Remove-Item -Force }
  Autostart | ForEach-Object { Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name $_.Wert }
}
# the installed 1.0.21 with what a person leaves in it
function Altstand {
  Installieren $setupAlt
  if ((Version) -ne $alt) { Fehler "Registry nach /S: $(Version)" }
  $script:ymlAlt = Get-Content -Raw $yml
  AppBeenden
  New-Item -ItemType Directory -Force $daten, $laufzeit, $leiste | Out-Null
  Set-Content (Join-Path $daten 'probe-82.txt') 'gehört der Person'
  Set-Content (Join-Path $laufzeit 'probe-82.txt') 'Werkzeuge des Agenten'
  Copy-Item (Join-Path $desktop "$nameAlt.lnk") $leiste
  AppStarten
  [void](Haupt 'saeen'); [void](Haupt 'autostart')
  $script:vorher = Haupt 'zustand' | ConvertFrom-Json
  Write-Host "vorher: $($script:vorher | ConvertTo-Json -Compress)"
  if ($vorher.cookie -ne 'bleibt' -or $vorher.speicher -ne 'bleibt' -or -not $vorher.autostart) { Fehler 'die Spuren der Person liessen sich nicht setzen' }
}
# one program, the person's things, both names in their places
function Pruefen([string]$v, [int]$desktopSoll = 1) {
  $e = @(Eintraege)
  Soll ($e.Count -eq 1) "ein Eintrag unter «Apps» ($($e.Count))"
  Soll ("$($e[0].DisplayName)" -eq "$nameNeu $v") "er heisst «$nameNeu $v» («$($e[0].DisplayName)»)"
  Soll ("$($e[0].DisplayVersion)" -eq $v) "Version $v"
  Soll (Test-Path $exe) 'die Programmdatei liegt am selben Ort unter demselben Namen'
  $exen = @(Get-ChildItem $inst -Filter *.exe | Where-Object Name -match '^SPACE' | ForEach-Object Name)
  Soll ($exen.Count -eq 1) "eine Programmdatei im Ordner ($($exen -join ', '))"
  Soll (@(Get-ChildItem "$env:LOCALAPPDATA\Programs" -Directory | Where-Object Name -match '^space').Count -eq 1) 'ein Ordner unter Programs'
  $vi = (Get-Item $exe -ErrorAction SilentlyContinue).VersionInfo
  Soll ("$($vi.FileDescription)" -eq $nameNeu) "Name im Task-Manager «$($vi.FileDescription)»"
  $l = @(Verknuepfungen)
  $s = @($l | Where-Object Ort -eq 'Startmenue'); $d = @($l | Where-Object Ort -eq 'Desktop')
  Soll ($s.Count -eq 1 -and $s[0].Name -eq $nameNeu -and $s[0].ZielDa -and $s[0].Kennung -eq 'ch.space-media.app') "Startmenü: eine Verknüpfung «$($s.Name -join ', ')», Ziel da, Kennung $($s[0].Kennung)"
  Soll ($d.Count -eq $desktopSoll -and -not ($d | Where-Object { $_.Name -ne $nameNeu -or -not $_.ZielDa })) "Desktop: $desktopSoll Verknüpfung ($($d.Count)) «$($d.Name -join ', ')»"
  Soll (-not ($l | Where-Object Ort -like '*Alle')) 'nichts für alle Benutzer'
}
function PruefenPerson {
  $t = @(Verknuepfungen | Where-Object Ort -eq 'Taskleiste')
  Soll ($t.Count -eq 1 -and $t[0].ZielDa) "angeheftete Verknüpfung führt noch zur App ($($t[0].Ziel))"
  $a = @(Autostart)
  $ziel = [regex]::Match("$($a[0].Befehl)", '^"?(.+?\.exe)').Groups[1].Value
  Soll ($a.Count -eq 1 -and $ziel -and (Test-Path $ziel)) "Autostart: ein Eintrag, sein Programm ist da ($($a[0].Befehl))"
  Soll (Test-Path (Join-Path $daten 'probe-82.txt')) 'Nutzerdaten noch da'
  Soll (Test-Path (Join-Path $laufzeit 'probe-82.txt')) 'Werkzeuge des Agenten noch da'
}
function PruefenApp([string]$v) {
  $n = Haupt 'zustand' | ConvertFrom-Json
  Write-Host "nachher: $($n | ConvertTo-Json -Compress)"
  Soll ($n.version -eq $v) "die App läuft als $v"
  Soll ($n.userData -eq $vorher.userData -and $n.name -eq $vorher.name) "gleicher Datenordner $($n.userData)"
  Soll ($n.exe -eq $vorher.exe) "gleiche Programmdatei $($n.exe)"
  Soll ($n.cookie -eq 'bleibt' -and $n.speicher -eq 'bleibt') 'Sitzung noch da (Cookie und localStorage)'
  Soll ([bool]$n.autostart) '«Mit Windows starten» noch an'
  Soll ([bool]$n.link) 'space-media:// führt zu dieser App'
  Soll ($n.titel -eq $nameNeu) "Fenstertitel «$($n.titel)»"
}

New-Item -ItemType Directory -Force $Arbeit, $Bilder | Out-Null
try { Set-DisplayResolution -Width 1600 -Height 900 -Force | Out-Null } catch { }
try {
  $setupAlt = Join-Path $Arbeit "SPACE-Media-Engine-Setup-$alt.exe"
  Invoke-WebRequest "$release/v$alt/SPACE-Media-Engine-Setup-$alt.exe" -OutFile $setupAlt
  Invoke-WebRequest "$release/v$alt/SPACE-Media-Engine-Setup-$alt.exe.blockmap" -OutFile "$setupAlt.blockmap"
  Invoke-WebRequest "$release/v$alt/latest.yml" -OutFile (Join-Path $Arbeit 'latest-alt.yml')
  $soll = [regex]::Match((Get-Content -Raw (Join-Path $Arbeit 'latest-alt.yml')), '(?m)^sha512:\s*(\S+)').Groups[1].Value
  $ist = [Convert]::ToBase64String([Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes($setupAlt)))
  if ($ist -ne $soll) { Fehler 'Prüfsumme der veröffentlichten 1.0.21' }
  Bauen $neu $neu
  Bauen $naechste $naechste
  Bauen $neu 'gegenprobe' -OhneFest

  Write-Host "`n===== A. Update der App selbst: $alt nach $neu über den Banner"
  Altstand
  Zeigen "nach der Installation von $alt"
  Bild 'A1-alt-fenster'
  BilderDerNamen 'A1-alt'
  BeendenMessen $alt
  AppBeenden
  Quelle $neu $neu "$setupAlt.blockmap"
  AppStarten
  node "$probe/update-klick.cjs" 9333 240
  if ($LASTEXITCODE -eq 1) { Fehler 'kein Fenster mit der Update-Brücke' }
  if (-not (WartenBis { (Version) -eq $neu -and (Test-Path $exe) } 240)) { Zeigen 'Abbruch'; Fehler "das Update kam nicht an: $(Version)" }
  Soll (WartenBis { Get-Process | Where-Object { $_.Path -eq $exe } } 60) 'die App startet nach dem Update von selbst'
  Start-Sleep -Seconds 12
  Bild 'A2-neu-nach-update'
  Zeigen "nach dem Update auf $neu"
  Get-Content (Join-Path $Arbeit "server-$neu.log") | ForEach-Object { Write-Host "  $($_.Substring(0, [Math]::Min(140, $_.Length)))" }
  Pruefen $neu; PruefenPerson
  Soll ((Get-Content -Raw $yml) -eq $ymlAlt) 'die neue App trägt dieselbe Update-Quelle wie 1.0.21'
  Get-Content $yml | ForEach-Object { Write-Host "    $_" }
  AppBeenden
  AppStarten
  PruefenApp $neu
  $k = Haupt 'kanal' | ConvertFrom-Json
  Soll ($k.gefunden -and $k.eigene -eq $neu -and -not $k.neuer) "die neue App liest die echte Quelle auf GitHub (dort $($k.gefunden), hier $($k.eigene))"
  Start-Sleep -Seconds 3; Bild 'A2-neu-fenster'
  BilderDerNamen 'A2-neu'
  BeendenMessen $neu
  AppBeenden

  Write-Host "`n===== B. Das nächste Update: $neu nach $naechste, gestartet über die neue Verknüpfung"
  Quelle $naechste $naechste (Join-Path $Arbeit "$neu\SPACE-Media-Engine-Setup-$neu.exe.blockmap")
  AppStarten (Join-Path $start "$nameNeu.lnk")
  Write-Host "Banner: $(Haupt 'banner' 240)"
  Bild 'B-banner'
  node "$probe/update-klick.cjs" 9333 60
  if (-not (WartenBis { (Version) -eq $naechste -and (Test-Path $exe) } 240)) { Fehler "das nächste Update kam nicht an: $(Version)" }
  Start-Sleep -Seconds 12
  Pruefen $naechste; PruefenPerson
  AppBeenden
  AppStarten
  PruefenApp $naechste

  Write-Host "`n===== C. Entfernen"
  Entfernen
  Soll (-not (Eintraege)) 'kein Eintrag mehr unter «Apps»'
  Soll (-not (Test-Path $exe)) 'die Programmdatei ist weg'
  Soll (-not (Verknuepfungen | Where-Object Ort -in 'Desktop', 'Startmenue')) 'keine Verknüpfung mehr'
  Soll (-not (Test-Path $laufzeit)) 'die Werkzeuge des Agenten sind weg'
  Soll (-not (Test-Path 'HKCU:\Software\Classes\space-media')) 'der Link ist weg'
  Saubermachen

  Write-Host "`n===== D. Installer von Hand über die laufende $alt, Verknüpfungen vorher gelöscht"
  Altstand
  Remove-Item (Join-Path $desktop "$nameAlt.lnk"), (Join-Path $start "$nameAlt.lnk")
  Installieren (Join-Path $Arbeit "$neu\SPACE-Media-Engine-Setup-$neu.exe")
  if (-not (WartenBis { (Version) -eq $neu } 120)) { Fehler "Installer von Hand: $(Version)" }
  Zeigen 'nach dem Installer von Hand'
  Pruefen $neu 0; PruefenPerson
  AppBeenden; AppStarten; PruefenApp $neu
  Entfernen; Saubermachen

  Write-Host "`n===== E. Neue Installation von $neu"
  Installieren (Join-Path $Arbeit "$neu\SPACE-Media-Engine-Setup-$neu.exe")
  Zeigen 'neu installiert'
  Pruefen $neu
  Entfernen; Saubermachen
  $echt = $script:fehler; $script:fehler = @()

  Write-Host "`n===== F. Gegenprobe: Programmdatei heisst mit neu ($nameNeu.exe). Hier muss etwas NEIN sein."
  Altstand; AppBeenden
  Start-Process -FilePath (Join-Path $Arbeit "gegenprobe\SPACE-Media-Engine-Setup-$neu.exe") -ArgumentList '/S' | Out-Null
  [void](WartenBis { (Version) -eq $neu } 180); Start-Sleep -Seconds 5
  Zeigen 'Gegenprobe'
  Pruefen $neu; PruefenPerson
  $gegen = $script:fehler
  if (-not $gegen) { Fehler 'die Gegenprobe fiel nicht durch, die Probe beweist nichts' }
  Write-Host "Gegenprobe fällt durch, wie sie soll: $($gegen.Count) Punkte"

  if ($echt) { Write-Host "`nOffen:"; $echt | ForEach-Object { Write-Host "  - $_" }; Fehler "$($echt.Count) Punkte" }
  Write-Host "`nNAME WINDOWS BESTANDEN"
} finally {
  Bild 'Z-ende'
  if ($script:server) { Stop-Process -Id $script:server.Id -Force -ErrorAction SilentlyContinue }
}
