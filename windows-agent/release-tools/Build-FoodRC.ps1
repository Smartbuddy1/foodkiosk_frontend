param(
  [Parameter(Mandatory=$true)][string]$Previous,
  [Parameter(Mandatory=$true)][string]$Next,
  [Parameter(Mandatory=$true)][string]$OutputFile,
  [Parameter(Mandatory=$true)][string]$Notes
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$path=Join-Path $env:LOCALAPPDATA 'Aarya Innovtech\Food Kiosk Release\signer.dpapi'
$raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
try {
  [Convert]::ToBase64String($raw) | node "$PSScriptRoot\sign-rc.cjs" $Previous $Next $OutputFile $Notes
  if ($LASTEXITCODE) {throw 'Release signing failed. Nothing was published.'}
} finally { [Array]::Clear($raw,0,$raw.Length) }
