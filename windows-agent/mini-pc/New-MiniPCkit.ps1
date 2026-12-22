param(
  [Parameter(Mandatory=$true)][string]$PilotDirectory,
  [Parameter(Mandatory=$true)][string]$Destination,
  [string]$PairingImage,
  [string]$UpgradeImage,
  [string]$ExitImage
)
$ErrorActionPreference = 'Stop'
$version = (Get-Content -LiteralPath "$PSScriptRoot\..\desktop\package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected pilot version.' }
$name = "Food-Kiosk-$version-Mini-PC"
$filename = "Food-Kiosk-Pilot-Setup-$version-x64.exe"
$installer = Get-Item -LiteralPath (Join-Path $PilotDirectory $filename) -ErrorAction Stop
$destinationDir = (Resolve-Path -LiteralPath $Destination).Path
$dir = Join-Path $destinationDir $name
$archive = "$dir.zip"
if ((Test-Path -LiteralPath $dir) -or (Test-Path -LiteralPath $archive)) {
  throw "Choose a fresh output directory. A kit already exists for $version."
}
$hash = (Get-FileHash -LiteralPath $installer.FullName -Algorithm SHA256).Hash
$appHash = (Get-FileHash -LiteralPath "$PilotDirectory\win-unpacked\Food Kiosk Pilot.exe" -Algorithm SHA256).Hash
New-Item -ItemType Directory -Path "$dir\setup" | Out-Null
Copy-Item -LiteralPath $installer.FullName -Destination "$dir\setup\$filename"
foreach ($file in 'SETUP.bat','VERIFY-SETUP.bat','UNINSTALL.bat','START-HERE.txt') {
  $source = Get-Content -LiteralPath (Join-Path $PSScriptRoot $file) -Raw
  $source = $source.Replace('@VERSION@',$version).Replace('@INSTALLER_HASH@',$hash).Replace('@APP_HASH@',$appHash)
  $source = $source.TrimEnd() -replace '\r?\n',"`r`n"
  Set-Content -LiteralPath (Join-Path $dir $file) -Value $source -Encoding Ascii
}
if ($PairingImage) { Copy-Item -LiteralPath $PairingImage -Destination "$dir\Connect-kiosk.png" }
if ($UpgradeImage) { Copy-Item -LiteralPath $UpgradeImage -Destination "$dir\Pair-again.png" }
if ($ExitImage) { Copy-Item -LiteralPath $ExitImage -Destination "$dir\Staff-exit.png" }
if ((Get-FileHash -LiteralPath "$dir\setup\$filename" -Algorithm SHA256).Hash -ne $hash) {
  throw 'Installer copy did not match the original pilot.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($dir,$archive,[IO.Compression.CompressionLevel]::Fastest,$true)
Get-FileHash -LiteralPath $archive -Algorithm SHA256
