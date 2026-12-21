param([Parameter(Mandatory=$true)][string]$MakeNSIS)
$ErrorActionPreference = 'Stop'
$compiler = (Resolve-Path -LiteralPath $MakeNSIS).Path
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    $version = (Get-Content -Raw -LiteralPath 'desktop/package.json' | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
    node node_modules/electron-builder/cli.js --win --x64 --dir --config desktop/pilot.config.cjs --publish never
    if ($LASTEXITCODE) { throw 'Could not package the Windows app' }
    $dir = (Resolve-Path 'release/pilot/win-unpacked').Path
    $lines = foreach ($f in Get-ChildItem -LiteralPath $dir -Recurse -File -Force) {
        'Delete "$INSTDIR\' + $f.FullName.Substring($dir.Length+1) + '"'
    }
    $lines += foreach ($d in Get-ChildItem -LiteralPath $dir -Recurse -Directory | Sort-Object FullName -Descending) {
        'RMDir "$INSTDIR\' + $d.FullName.Substring($dir.Length+1) + '"'
    }
    $lines | Set-Content -LiteralPath 'desktop/pilot-files.nsh' -Encoding UTF8
    & $compiler /V2 "/DVERSION=$version" 'desktop/pilot.nsi'
    if ($LASTEXITCODE) { throw 'NSIS failed' }
    Get-FileHash -Algorithm SHA256 -LiteralPath "release/pilot/Food-Kiosk-Pilot-Setup-$version-x64.exe"
} finally { Pop-Location }
