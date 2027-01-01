# Installs the Windows package just built and runs signatur.cjs on it. GitHub's machines only.
# Use (repo root): .github/signatur-probe/windows.ps1 <folder with the installer>
param([Parameter(Mandatory)][string]$Ordner)
$ErrorActionPreference = 'Stop'
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = Get-Item -LiteralPath (Join-Path $Ordner "SPACE-Media-Engine-Setup-$v.exe")
Start-Process -Wait -FilePath $setup.FullName -ArgumentList '/S'
$inst = Join-Path $env:LOCALAPPDATA 'Programs\space-media'
Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($inst, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force; Start-Sleep 3
node .github/signatur-probe/signatur.cjs (Join-Path $inst 'SPACE Media Engine.exe') (Join-Path $inst 'resources\app.asar')
exit $LASTEXITCODE
