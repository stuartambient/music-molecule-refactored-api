param(
  [Parameter(Mandatory=$true)][ValidateSet('Assets','Sign')][string]$Action,
  [string]$SourceIcon,
  [string]$AssetsDirectory,
  [string]$Package,
  [string]$SignTool,
  [string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
if ($Action -eq 'Assets') {
  Add-Type -AssemblyName System.Drawing
  [System.IO.Directory]::CreateDirectory($AssetsDirectory) | Out-Null
  $image = [System.Drawing.Image]::FromFile($SourceIcon)
  try {
    $assets = @(@('StoreLogo.png',50), @('Square150x150Logo.png',150), @('Square44x44Logo.png',44))
    foreach ($scale in @(100,125,150,200,400)) {
      foreach ($base in @(@('StoreLogo',50), @('Square150x150Logo',150), @('Square44x44Logo',44))) {
        $assets += ,@(($base[0] + '.scale-' + $scale + '.png'), [int]($base[1] * $scale / 100))
      }
    }
    foreach ($size in @(16,20,24,32,40,44,48,64,96,256)) {
      foreach ($form in @('', '_altform-unplated', '_altform-lightunplated')) {
        $assets += ,@(('Square44x44Logo.targetsize-' + $size + $form + '.png'), $size)
      }
    }
    foreach ($item in $assets) {
      $size = [int]$item[1]
      $bitmap = New-Object System.Drawing.Bitmap $size,$size
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.Clear([System.Drawing.Color]::Transparent)
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $scale = [Math]::Min($size / $image.Width, $size / $image.Height)
        $width = [int]($image.Width * $scale)
        $height = [int]($image.Height * $scale)
        $graphics.DrawImage($image, [int](($size-$width)/2), [int](($size-$height)/2), $width, $height)
        $bitmap.Save((Join-Path $AssetsDirectory $item[0]), [System.Drawing.Imaging.ImageFormat]::Png)
      } finally { $graphics.Dispose(); $bitmap.Dispose() }
    }
  } finally { $image.Dispose() }
  exit 0
}
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
Import-Module (Join-Path $PSHOME 'Modules\PKI\PKI.psd1') -ErrorAction Stop
$subject = 'CN=Music Molecule MSIX Test'
$certificate = Get-ChildItem Cert:\CurrentUser\My | Where-Object {
  $_.Subject -eq $subject -and $_.Issuer -eq $subject -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date).AddDays(7)
} | Sort-Object NotAfter -Descending | Select-Object -First 1
if (-not $certificate) {
  $certificate = New-SelfSignedCertificate -Type Custom -Subject $subject -FriendlyName 'Music Molecule MSIX local test only' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -KeyExportPolicy NonExportable -CertStoreLocation 'Cert:\CurrentUser\My' -NotAfter (Get-Date).AddYears(1) -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3','2.5.29.19={text}')
}
$certificateFile = Join-Path $OutputDirectory 'MusicMolecule.MsixTest.cer'
Export-Certificate -Cert $certificate -FilePath $certificateFile -Force | Out-Null
& $SignTool sign /fd SHA256 /sha1 $certificate.Thumbprint /s My $Package
if ($LASTEXITCODE -ne 0) { throw "SignTool failed ($LASTEXITCODE)." }
@{ subject=$certificate.Subject; thumbprint=$certificate.Thumbprint; expires=$certificate.NotAfter.ToUniversalTime().ToString('o'); certificate=$certificateFile; package=$Package } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $OutputDirectory 'signing-info.json') -Encoding UTF8
Write-Output ('Signed local test package: ' + $Package)
Write-Output 'Signing did not change certificate trust or install a package.'
