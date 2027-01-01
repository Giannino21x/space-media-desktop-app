# The Windows check of a release candidate on GitHub machines (beenden-probe.yml), never on a person's computer. It takes
# the finished files of a run of windows-release.yml, the very files a release gets, and the released version before it.
# Parts, each on a machine of its own:
#   beenden     «Beenden» in the tray ends the app: window open, window closed, started hidden with Windows
#   abgemeldet  nobody signed in: the released version asks /api/profile every 20 s (counter-check), the candidate every 5 min
#   anmelden    a sign-in on the app's own page reaches the island at once; «Beenden» also ends the signed-in app
#   update      the released version becomes the candidate, on «Beenden» and through the banner; the candidate takes the next
# Nothing of the signed-in app gets into the log or the pictures (public repository). The app may only read there.
# Use (repo root): pwsh .github/beenden-probe/windows.ps1 <work folder> <picture folder> <candidate folder> <part>
param([Parameter(Mandatory)][string]$Arbeit, [Parameter(Mandatory)][string]$Bilder, [Parameter(Mandatory)][string]$Kandidat,
  [Parameter(Mandatory)][ValidateSet('beenden', 'abgemeldet', 'anmelden', 'update')][string]$Teil)
$ErrorActionPreference = 'Stop'
# 1.0.22 is the last version that asks every 20 s while signed out: the counter-check of «abgemeldet» needs it
$alt = if ($Teil -eq 'abgemeldet') { '1.0.22' } else { '1.0.26' }; $naechste = '1.0.28'
$neu = (Get-Content package.json -Raw | ConvertFrom-Json).version
$inst = Join-Path $env:LOCALAPPDATA 'Programs\space-media'
$exe = Join-Path $inst 'SPACE Media Engine.exe'
$titel = (Get-Content package.json -Raw | ConvertFrom-Json).build.productName # window title of this branch's build
$cache = Join-Path $env:LOCALAPPDATA 'space-media-updater'
$script:fehler = @(); $script:server = $null; $script:ohneBild = $false # true once somebody is signed in

function Fehler([string]$t) { Bild 'Z-fehler'; Write-Host "BEENDEN GESCHEITERT: $t"; exit 1 }
function Soll([bool]$ok, [string]$t) { Write-Host "  $(if ($ok) { 'ja  ' } else { 'NEIN' }) $t"; if (-not $ok) { $script:fehler += $t } }
function WartenBis([scriptblock]$b, [int]$s) {
  $ende = (Get-Date).AddSeconds($s)
  while ((Get-Date) -lt $ende) { if (& $b) { return $true }; Start-Sleep -Milliseconds 250 }
  return [bool](& $b)
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Maus {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static void Links(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(300); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  public static void Rechts(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(300); mouse_event(8, 0, 0, 0, UIntPtr.Zero); mouse_event(16, 0, 0, 0, UIntPtr.Zero); }
}
'@
function Bild([string]$name) {
  if ($script:ohneBild) { return }
  try {
    $r = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $b = New-Object Drawing.Bitmap $r.Width, $r.Height
    $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $g.Dispose()
    $b.Save((Join-Path $Bilder "$name.png")); $b.Dispose()
  } catch { Write-Host "Bild ${name}: $_" }
}
# every process whose program lies in the install folder, whatever its name
function Prozesse { @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) }) }
function Version {
  Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } |
    Where-Object { "$($_.UninstallString)" -match 'space-media' } | Select-Object -First 1 -ExpandProperty DisplayVersion
}
function Haupt([string]$was, [int]$s = 90) {
  $a = node .github/beenden-probe/haupt.cjs 9229 $was $s
  if ($LASTEXITCODE -ne 0) { Fehler "App antwortet nicht auf «$was»" }
  return $a
}
function Starten([string[]]$mehr = @()) {
  Start-Process -FilePath $exe -ArgumentList (@('--inspect=9229', '--remote-debugging-port=9333') + $mehr) | Out-Null
  Write-Host (Haupt 'bereit' 120)
  Start-Sleep -Seconds 3
}
# between two parts only, never as proof
function Aufraeumen { Prozesse | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3 }
function Suche([string]$muster, [string[]]$typen, [string]$ohne = '^$') {
  $w = [Windows.Automation.AutomationElement]::RootElement
  foreach ($f in $w.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)) {
    foreach ($t in $typen) {
      $c = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty), ([Windows.Automation.ControlType]::$t)
      foreach ($e in $f.FindAll([Windows.Automation.TreeScope]::Subtree, $c)) {
        try { if ($e.Current.Name -match $muster -and $e.Current.ClassName -notmatch $ohne -and -not $e.Current.BoundingRectangle.IsEmpty) { return $e } } catch { }
      }
    }
  }
}
function Zeigen {
  if ($script:ohneBild) { return }
  foreach ($f in [Windows.Automation.AutomationElement]::RootElement.FindAll([Windows.Automation.TreeScope]::Children, [Windows.Automation.Condition]::TrueCondition)) {
    Write-Host "Fenster: $($f.Current.Name) / $($f.Current.ClassName)"
    if ($f.Current.ClassName -match 'Shell_TrayWnd|Overflow|WidgetWin|32768') {
      $f.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) | Select-Object -First 60 |
        ForEach-Object { Write-Host "    $($_.Current.ControlType.ProgrammaticName) «$($_.Current.Name)» $($_.Current.ClassName) $($_.Current.BoundingRectangle)" }
    }
  }
}
function Mitte($e) { $r = $e.Current.BoundingRectangle; return @([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) }
# the person's way: open the hidden icons, right-click on ours, «Beenden»
function TrayBeenden([string]$bild) {
  $symbol = $null
  for ($k = 0; $k -lt 3 -and -not $symbol; $k++) {
    $pfeil = Suche 'Hidden Icons' @('Button')
    if ($pfeil) { $m = Mitte $pfeil; [Maus]::Links($m[0], $m[1]); Start-Sleep -Seconds 3 }
    Bild "$bild-symbole"
    # the button of the running window in the taskbar carries the same name, it is not the icon next to the clock
    $symbol = Suche '^\s*SPACE' @('Button') 'TaskList|Chrome_WidgetWin'
  }
  if (-not $symbol) { Zeigen; Fehler 'unser Symbol im Infobereich fehlt' }
  Write-Host "Symbol: $($symbol.Current.Name) / $($symbol.Current.ClassName)"
  $m = Mitte $symbol; [Maus]::Rechts($m[0], $m[1]); Start-Sleep -Seconds 2
  Bild $bild
  $punkt = Suche '^Beenden$' @('MenuItem')
  if (-not $punkt) { Zeigen; Fehler '«Beenden» fehlt im Menü' }
  $m = Mitte $punkt
  Write-Host "Infobereich: Klick auf «$($punkt.Current.Name)» bei $($m -join ',')"
  $script:uhr = [Diagnostics.Stopwatch]::StartNew()
  [Maus]::Links($m[0], $m[1])
}
# after «Beenden»: how many processes when; returns the seconds until none is left, or -1
function Zaehlen([int]$bis = 30) {
  $zeile = @(); $naechsteS = 0
  while ($uhr.Elapsed.TotalSeconds -lt $bis) {
    $n = (Prozesse).Count
    if ($n -eq 0) { $s = [math]::Round($uhr.Elapsed.TotalSeconds, 1); Write-Host "Prozesse der App: $($zeile -join ', '), 0 nach $s s"; return $s }
    if ($uhr.Elapsed.TotalSeconds -ge $naechsteS) { $zeile += "$n nach $([int]$uhr.Elapsed.TotalSeconds) s"; $naechsteS += 5 }
    Start-Sleep -Milliseconds 100
  }
  Write-Host "Prozesse der App: $($zeile -join ', '), noch $((Prozesse).Count) nach $bis s"
  return -1
}
function Bauen([string]$v) {
  $env:PROBE_VERSION = $v; $env:PROBE_AUS = Join-Path $Arbeit $v
  npx electron-builder --win --config .github/beenden-probe/bau.cjs --publish never | Select-Object -Last 3 | Write-Host
  if ($LASTEXITCODE -ne 0) { Fehler "Bau $v" }
}
function Installieren([string]$datei, [string]$v) {
  $p = Start-Process -PassThru -FilePath $datei -ArgumentList '/S'; [void]$p.Handle; $p.WaitForExit()
  if (-not (WartenBis { (Test-Path $exe) -and (Version) -eq $v } 180)) { Fehler "Installation $v (Ende $($p.ExitCode), Version «$(Version)»)" }
  Start-Sleep -Seconds 4
}
# the installed app keeps its code; only its update address points to this machine
function Quelle([string]$v) {
  if ($script:server) { Stop-Process -Id $script:server.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $cache -Recurse -Force -ErrorAction SilentlyContinue
  $log = Join-Path $Arbeit "server-$v-$(Get-Random).log"
  $script:server = Start-Process -PassThru -WindowStyle Hidden -FilePath (Get-Command node).Source -ArgumentList '.github/laufzeit-probe/update-server.cjs', "`"$(Join-Path $Arbeit $v)`"", '10000' -RedirectStandardOutput $log -RedirectStandardError "$log.err"
  if (-not (WartenBis { (Test-Path $log) -and (Get-Content $log -Raw) -match 'bereit' } 20)) { Fehler 'Update-Server startet nicht' }
  Set-Content (Join-Path $inst 'resources\app-update.yml') "provider: generic`nurl: http://127.0.0.1:8765/`nupdaterCacheDirName: space-media-updater"
}
# the app is really gone and stays gone, while an update may install
function Ende([string]$t) { $s = Zaehlen; Soll ($s -ge 0) "${t}: keine Prozesse mehr$(if ($s -ge 0) { " nach $s s" })" }

function Alt {
  $setup = Join-Path $Arbeit "alt-$alt.exe"
  if (-not (Test-Path $setup)) { Invoke-WebRequest "https://github.com/Giannino21x/space-media-desktop-app/releases/download/v$alt/SPACE-Media-Engine-Setup-$alt.exe" -OutFile $setup }
  Installieren $setup $alt
}
function Kandidat { Installieren (Join-Path $Arbeit "$neu\SPACE-Media-Engine-Setup-$neu.exe") $neu }
function Zahlen { return (Haupt 'zahlen' 20) | ConvertFrom-Json }
function Zeile($z) { Write-Host "  nach $($z.sekunden) s: $(@($z.profil).Count) Abrufe von /api/profile ($((@($z.profil) | ForEach-Object { "$($_.s) s → $($_.status)" }) -join ', ')), Seite: $($z.seite)" }

New-Item -ItemType Directory -Force $Arbeit, $Bilder | Out-Null
# the candidate's three files belong together: latest.yml carries the checksum of exactly this exe
$ordner = Join-Path $Arbeit $neu; New-Item -ItemType Directory -Force $ordner | Out-Null
Copy-Item (Join-Path $Kandidat '*') $ordner
$datei = Join-Path $ordner "SPACE-Media-Engine-Setup-$neu.exe"
$summe = [Convert]::ToBase64String([Security.Cryptography.SHA512]::HashData([IO.File]::ReadAllBytes($datei)))
$yml = Get-Content (Join-Path $ordner 'latest.yml') -Raw
Soll ($yml -match "(?m)^version: $([regex]::Escape($neu))\s*$" -and $yml.Contains($summe)) "Kandidat ${neu}: latest.yml passt zur Datei (SHA256 $((Get-FileHash $datei -Algorithm SHA256).Hash))"

if ($Teil -eq 'beenden') {
  Kandidat
  Write-Host "`n===== ${neu}: «Beenden» im Infobereich"
  Quelle $alt   # nothing to load: the folder does not exist
  Starten
  Write-Host "Fenster vorher: $(Haupt 'fenster')"
  Write-Host "Prozesse vorher: $((Prozesse).Count)"
  TrayBeenden 'B-neu-menue'
  Ende 'Beenden mit offenem Fenster'
  Start-Sleep -Seconds 5; Soll ((Prozesse).Count -eq 0) 'auch 5 s später nicht'
  Bild 'B-neu-nach-beenden'

  Write-Host "`n===== ${neu}: Schliessen im Fenstermenü, dann «Beenden»"
  Starten
  $h = [Maus]::FindWindow('Chrome_WidgetWin_1', $titel)
  if (-not [Maus]::IsWindowVisible($h)) { Fehler 'das App-Fenster ist nicht zu sehen' }
  [void][Maus]::PostMessage($h, 0x0112, [IntPtr]0xF060, [IntPtr]::Zero) # WM_SYSCOMMAND SC_CLOSE, «Schliessen» in the window menu (Alt+Space), Alt+F4
  Start-Sleep -Seconds 5
  $f = Haupt 'fenster'
  Write-Host "Fenster nach «Schliessen»: $f"
  $app = @(($f | ConvertFrom-Json).fenster | Where-Object titel -eq $titel)
  Soll (-not [Maus]::IsWindowVisible($h) -and $app.Count -eq 1 -and -not $app[0].sichtbar -and (Prozesse).Count -gt 0) "«Schliessen» versteckt das Fenster, die App läuft im Infobereich weiter wie gewollt ($((Prozesse).Count) Prozesse)"
  TrayBeenden 'C-neu-menue'
  Ende 'Beenden mit verstecktem Fenster'

  Write-Host "`n===== ${neu}: mit Windows gestartet (versteckt), dann «Beenden»"
  Starten @('--im-hintergrund')
  TrayBeenden 'D-neu-menue'
  Ende 'Beenden nach verstecktem Start'
}

if ($Teil -eq 'abgemeldet') {
  Write-Host "`n===== Gegenprobe: das veröffentlichte $alt, abgemeldet offen"
  Alt; Quelle $alt; Starten
  [void](Haupt 'zaehler'); Start-Sleep -Seconds 75
  $z = Zahlen; Zeile $z
  Soll (@($z.profil).Count -ge 3 -and $z.seite -eq 'Anmeldung') "$alt fragt abgemeldet alle 20 s"
  Aufraeumen
  Write-Host "`n===== ${neu}, abgemeldet offen"
  Kandidat; Quelle $alt; Starten
  [void](Haupt 'zaehler'); Start-Sleep -Seconds 75
  $z = Zahlen; Zeile $z
  Soll (@($z.profil).Count -le 1 -and $z.seite -eq 'Anmeldung') "$neu fragt in 75 s höchstens einmal"
  Bild 'abgemeldet'
  Start-Sleep -Seconds 285
  $z = Zahlen; Zeile $z
  $n = @($z.profil).Count
  Soll ($n -ge 1 -and $n -le 2) "$neu fragt in sechs Minuten ein- bis zweimal und bleibt damit wach"
  Aufraeumen
}

if ($Teil -eq 'anmelden') {
  Write-Host "`n===== ${neu}: abgemeldet offen, dann anmelden"
  Kandidat; Quelle $alt; Starten
  [void](Haupt 'zaehler'); Start-Sleep -Seconds 40
  $z = Zahlen; Zeile $z
  Soll ($null -eq $z.insel -and $z.seite -eq 'Anmeldung') 'vorher weiss die Insel von niemandem'
  $script:ohneBild = $true
  Write-Host "Anmeldung: $(Haupt 'anmelden' 30)"
  $a = (Haupt 'angemeldet' 60) | ConvertFrom-Json
  Soll ($a.sekunden -le 5) "die Insel kennt die Anmeldung $($a.sekunden) s nach dem Sitzungs-Cookie (vorher bis zu 20 s)"
  Start-Sleep -Seconds 10
  $z = Zahlen
  Soll ($z.seite -eq 'App') "die App ist offen, $($z.verweigert) schreibende Anfragen verweigert"
  Write-Host "Prozesse vorher: $((Prozesse).Count)"
  TrayBeenden 'angemeldet'
  Ende 'Beenden, wenn jemand angemeldet ist'
}

if ($Teil -eq 'update') {
  Bauen $naechste
  Write-Host "`n===== Das veröffentlichte $alt holt sich ${neu}: geladen, dann «Beenden»"
  Alt; Quelle $neu; Starten
  Write-Host "Banner: $(Haupt 'banner' 240)"
  TrayBeenden 'E-alt-menue'
  Ende 'Beenden mit geladenem Update'
  Soll (WartenBis { (Version) -eq $neu -and (Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like "$neu*" } 180) "Version nach dem Beenden $(Version)"
  Write-Host "Update da nach $([int]$uhr.Elapsed.TotalSeconds) s"
  Start-Sleep -Seconds 10
  Soll ((Prozesse).Count -eq 0) 'die App startet danach nicht von selbst'

  Write-Host "`n===== $neu holt sich die nächste Version ($naechste, nur hier gebaut)"
  Quelle $naechste; Starten
  Write-Host "Banner: $(Haupt 'banner' 240)"
  TrayBeenden 'E-neu-menue'
  Ende 'Beenden mit geladenem Update'
  Soll (WartenBis { (Version) -eq $naechste } 180) "Version nach dem Beenden $(Version)"
  Start-Sleep -Seconds 5

  Write-Host "`n===== Der Weg über den Banner: $alt nach $neu"
  Alt; Quelle $neu; Starten
  node .github/laufzeit-probe/update-klick.cjs 9333 240
  if ($LASTEXITCODE -ne 0) { Fehler 'kein Banner' }
  Soll (WartenBis { (Version) -eq $neu } 180) "Version nach dem Banner $(Version)"
  Soll (WartenBis { (Prozesse).Count -gt 0 } 90) 'die App startet danach von selbst'
  Start-Sleep -Seconds 5; Aufraeumen
}
Stop-Process -Id $script:server.Id -Force -ErrorAction SilentlyContinue

if ($script:fehler.Count) { Fehler "$($script:fehler.Count) Punkte: $($script:fehler -join ' | ')" }
Write-Host "`nWINDOWS BESTANDEN: $Teil"
