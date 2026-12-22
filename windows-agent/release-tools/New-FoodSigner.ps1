# Operator workstation only. Windows protects the private key for this user.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$dir=Join-Path $env:LOCALAPPDATA 'Aarya Innovtech\Food Kiosk Release'
$path=Join-Path $dir 'signer.dpapi'
if (Test-Path -LiteralPath $path) { throw 'Food signer already exists. Do not replace a deployed trust key.' }
[IO.Directory]::CreateDirectory($dir) | Out-Null
$key = node -e "const k=require('node:crypto').generateKeyPairSync('ed25519');process.stdout.write(k.privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))"
if ($LASTEXITCODE -ne 0 -or !$key) {throw 'Could not create signing identity'}
$raw=[Convert]::FromBase64String($key)
try {
  $sealed=[Security.Cryptography.ProtectedData]::Protect($raw,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
  try {$stream.Write($sealed,0,$sealed.Length)} finally {$stream.Dispose()}
  $key | node -e "const c=require('node:crypto');const k=c.createPrivateKey({key:Buffer.from(require('node:fs').readFileSync(0,'utf8').trim(),'base64'),format:'der',type:'pkcs8'});console.log(c.createPublicKey(k).export({format:'der',type:'spki'}).toString('base64'))"
  if ($LASTEXITCODE) {throw 'Could not read the public key'}
} finally {
  [Array]::Clear($raw,0,$raw.Length)
  $key=$null
}
