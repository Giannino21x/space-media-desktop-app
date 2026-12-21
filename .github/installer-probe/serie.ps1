# How often does a first installation crash? GitHub machines only: installs, checks, removes everything, again and again.
# Use: pwsh serie.ps1 <installer> <rounds> <still|fenster> [-Voreintrag] [-Abbild <folder>]
#   still       /S, exit code read
#   fenster     opened by Explorer as with a double click, with its window; the app starts afterwards
#   -Voreintrag the location is registered before each round (what the fix does), with the installer unchanged
#   -Abbild     keeps a memory dump of the first crash and prints what the crashing instruction read
param([Parameter(Mandatory)][string]$Datei, [Parameter(Mandatory)][int]$Runden, [Parameter(Mandatory)][ValidateSet('still', 'fenster')][string]$Art, [switch]$Voreintrag, [string]$Abbild)
$ErrorActionPreference = 'Stop'
$Datei = (Resolve-Path $Datei).Path; $name = Split-Path $Datei -Leaf; $kurz = [IO.Path]::GetFileNameWithoutExtension($name)
$inst = Join-Path $env:LOCALAPPDATA 'Programs\space-media'; $exe = Join-Path $inst 'SPACE Media Engine.exe'
$schluessel = 'HKCU:\Software\95511fed-2f23-56a1-9b01-7acd012e4c6d'
function WartenBis([scriptblock]$b, [int]$s) { $e = (Get-Date).AddSeconds($s); while ((Get-Date) -lt $e) { if (& $b) { return $true }; Start-Sleep -Milliseconds 200 }; return [bool](& $b) }
function AppWeg { Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst) } | Stop-Process -Force -ErrorAction SilentlyContinue }
function Leer {
  AppWeg; Start-Sleep -Milliseconds 700
  $un = Join-Path $inst 'Uninstall SPACE Media Engine.exe'
  if (Test-Path $un) { (Start-Process -PassThru -FilePath $un -ArgumentList '/S').WaitForExit(); [void](WartenBis { -not (Test-Path $exe) -and -not (Test-Path $schluessel) } 60); Start-Sleep 1 }
  Remove-Item $inst, $schluessel -Recurse -Force -ErrorAction SilentlyContinue
  if ((Test-Path $exe) -or (Test-Path $schluessel)) { throw 'nicht leer' }
}
$os = Get-CimInstance Win32_OperatingSystem
Write-Host "$($os.Caption) $($os.Version), $env:PROCESSOR_ARCHITECTURE, Sitzung $((Get-Process -Id $PID).SessionId), Benutzer an der Oberfläche: $([Environment]::UserInteractive), Explorer: $(@(Get-Process explorer -ErrorAction SilentlyContinue).Count)"
if ($Abbild) {
  New-Item -ItemType Directory -Force $Abbild | Out-Null
  $k = "HKLM:\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\$name"
  New-Item $k -Force | Out-Null
  New-ItemProperty $k DumpFolder -Value $Abbild -PropertyType ExpandString -Force | Out-Null
  New-ItemProperty $k DumpType -Value 2 -PropertyType DWord -Force | Out-Null
  New-ItemProperty $k DumpCount -Value 2 -PropertyType DWord -Force | Out-Null
}
$seit = Get-Date; $ab = 0; $sonst = 0; $orte = @{}
Leer
for ($i = 1; $i -le $Runden; $i++) {
  if ($Voreintrag) { New-Item $schluessel -Force | Out-Null; Set-ItemProperty $schluessel InstallLocation $inst }
  $vor = Get-Date; $code = '-'
  if ($Art -eq 'still') {
    $p = Start-Process -PassThru -FilePath $Datei -ArgumentList '/S'; [void]$p.Handle; $p.WaitForExit(); $code = '0x{0:X8}' -f $p.ExitCode
  } else {
    Start-Process explorer.exe -ArgumentList "`"$Datei`""
    [void](WartenBis { @(Get-Process $kurz -ErrorAction SilentlyContinue).Count -gt 0 } 15)
    [void](WartenBis { @(Get-Process $kurz -ErrorAction SilentlyContinue).Count -eq 0 } 180)
  }
  $da = WartenBis { Test-Path $exe } 3
  if ($da) {
    $ort = (Get-ItemProperty $schluessel).InstallLocation; $orte[$ort] = 1 + $orte[$ort]
    if ($Art -eq 'fenster') { if (-not (WartenBis { @(Get-Process | Where-Object { $_.Path -eq $exe }).Count -gt 0 } 20)) { Write-Host "  ${i}: die App startete nicht" } }
  }
  $e = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = $vor } -ErrorAction SilentlyContinue | Where-Object Message -match ([regex]::Escape($name)))
  if (-not $da -and $e.Count -eq 0 -and $code -ne '0xC0000005') { Start-Sleep 4; $e = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = $vor } -ErrorAction SilentlyContinue | Where-Object Message -match ([regex]::Escape($name))) }
  if (-not $da -and ($e.Count -or $code -eq '0xC0000005')) { $ab++; Write-Host "  ${i}: Absturz, Ende $code, nach $([int]((Get-Date) - $vor).TotalSeconds) s, keine App" }
  elseif (-not $da -or ($code -ne '-' -and $code -ne '0x00000000')) { $sonst++; Write-Host "  ${i}: anders gescheitert, Ende $code, App da: $da" }
  Leer
}
$orte.GetEnumerator() | ForEach-Object { Write-Host "Ort $($_.Key): $($_.Value) mal" }
Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; StartTime = $seit } -ErrorAction SilentlyContinue | ForEach-Object { if ($_.Message -match 'Faulting module name: ([^,]+).*?Exception code: (\S+)\s+Fault offset: (\S+)' -or ($_.Message -replace '\s+', ' ') -match 'Faulting module name: ([^,]+).*?Exception code: (\S+) Fault offset: (\S+)') { "$($Matches[1]) $($Matches[2]) bei $($Matches[3])" } } | Group-Object | ForEach-Object { Write-Host "Ereignisanzeige: $($_.Count) mal $($_.Name)" }
Write-Host "SERIE $name, $Art$(if ($Voreintrag) { ', Ort vorher eingetragen' }): $ab von $Runden abgestürzt, $sonst anders gescheitert"
if ($Abbild) {
  $d = Get-ChildItem $Abbild -Filter *.dmp | Select-Object -First 1
  $cdb = @("${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x86\cdb.exe", "${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x64\cdb.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  Write-Host "Abbild: $($d.FullName), Werkzeug: $cdb"
  if ($d -and $cdb) {
    function Cdb([string]$c) { & $cdb -z $d.FullName -c "$c; q" | Where-Object { $_ -notmatch 'Building memory map|Mapping |symsrv|DBGHELP' } }
    $a = Cdb '.exr -1; .ecxr; u @eip L4'
    $a | Where-Object { $_ -match 'Exception(Address|Code)|Attempt to|^e[abi][xps]=|System!|^73|^[0-9a-f]{8} [0-9a-f]+ ' } | Write-Host
    # System.dll's copymem: mov al,[ecx+edx] / mov [edx],al / inc edx / dec esi, with edi = target. Read address ecx+edx,
    # start of the text ecx+edi, esi bytes are left of 2 x NSIS_MAX_STRLEN = 0x4000
    $r = @{}; foreach ($m in [regex]::Matches(($a -join ' ').Substring(($a -join ' ').IndexOf('Attempt to')), '(e[a-d]x|e[sd]i)=([0-9a-f]{8})')) { $r[$m.Groups[1].Value] = [Convert]::ToInt64($m.Groups[2].Value, 16) }
    $anfang = ($r.ecx + $r.edi) -band 0xffffffffL; $bis = ($r.ecx + $r.edx) -band 0xffffffffL
    Write-Host ('Text beginnt bei {0:x8}, Zugriff scheitert bei {1:x8} nach {2} Bytes, verlangt waren {3}' -f $anfang, $bis, ($bis - $anfang), ($bis - $anfang + $r.esi))
    Cdb ('du {0:x8} L60; !vprot {0:x8}; !vprot {1:x8}' -f $anfang, $bis) | Where-Object { $_ -match '^[0-9a-f]{8}  "|BaseAddress|Protect|State|RegionSize' } | Write-Host
  }
}
