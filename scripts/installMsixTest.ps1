param([switch]$CheckOnly, [switch]$Elevate)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
Import-Module (Join-Path $PSHOME 'Modules\PKI\PKI.psd1') -ErrorAction Stop
Import-Module Appx -ErrorAction Stop
$output = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\dist-msix-test'))
$info = Get-Content -LiteralPath (Join-Path $output 'package-info.json') -Raw | ConvertFrom-Json
$signing = Get-Content -LiteralPath (Join-Path $output 'signing-info.json') -Raw | ConvertFrom-Json
$package = [System.IO.Path]::GetFullPath($info.package)
if (-not $package.StartsWith($output + '\', [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Package must be inside dist-msix-test.' }
if ($info.identity -ne 'MusicMolecule.MsixTest' -or $info.publisher -ne 'CN=Music Molecule MSIX Test' -or -not $info.signed) { throw 'This is not the signed MSIX trial.' }
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $info.sha256) { throw 'Package does not match its recorded hash. Rebuild it before installation.' }
$certificateFile = Join-Path $output 'MusicMolecule.MsixTest.cer'
$certificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($certificateFile)
$signature = Get-AuthenticodeSignature -LiteralPath $package
if ($certificate.Subject -ne $info.publisher -or $certificate.Thumbprint -ne $signing.thumbprint -or $signature.SignerCertificate.Thumbprint -ne $certificate.Thumbprint) { throw 'The package and test certificate do not match.' }
Write-Output ('Package: ' + $package)
Write-Output ('Test certificate: ' + $certificate.Subject + ' / ' + $certificate.Thumbprint)
if ($CheckOnly) { Write-Output 'Preflight passed. Nothing was trusted or installed.'; exit 0 }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$alreadyTrusted = Test-Path -LiteralPath ('Cert:\LocalMachine\TrustedPeople\' + $certificate.Thumbprint)
if (-not $alreadyTrusted -and -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  if (-not $Elevate) { throw 'Administrator approval is required to trust the local test certificate. Re-run with -Elevate or from an administrator PowerShell.' }
  $child = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoProfile','-File', ('"' + $PSCommandPath + '"')) -Verb RunAs -WindowStyle Hidden -PassThru -Wait
  $log = Join-Path $output 'installation.log'
  if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 25 }
  exit $child.ExitCode
}
Start-Transcript -LiteralPath (Join-Path $output 'installation.log') -Append | Out-Null
try {
  if (-not (Test-Path -LiteralPath ('Cert:\LocalMachine\TrustedPeople\' + $certificate.Thumbprint))) {
    Import-Certificate -FilePath $certificateFile -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null
  }
  if ((Get-AuthenticodeSignature -LiteralPath $package).Status -ne 'Valid') { throw 'The package signature did not validate after trusting the test certificate.' }
  $existing = Get-AppxPackage -Name 'MusicMolecule.MsixTest'
  if ($existing -and $existing.Publisher -ne $info.publisher) { throw 'An unrelated package already owns this test identity.' }
  Add-AppxPackage -Path $package
  $installed = Get-AppxPackage -Name 'MusicMolecule.MsixTest'
  if (-not $installed -or $installed.Version.ToString() -ne $info.version) { throw 'Installed package version was not confirmed.' }
  $installed | Select-Object Name,Version,PackageFamilyName,InstallLocation | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $output 'installed-package.json') -Encoding UTF8
  Write-Output ('Installed: ' + $installed.PackageFullName)
  Write-Output 'Open Music Molecule MSIX Test from the Start menu. Production and its catalog were not changed.'
} finally { Stop-Transcript | Out-Null }
