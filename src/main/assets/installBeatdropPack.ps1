param([Parameter(Mandatory=$true)][string]$Archive,[Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = [System.IO.Path]::GetFullPath($Destination).TrimEnd([char]92) + [char]92
$zip = [System.IO.Compression.ZipFile]::OpenRead($Archive)
try {
  $names = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  [long]$total = 0
  if ($zip.Entries.Count -gt 30000) { throw 'Too many files in visualizer pack.' }
  foreach ($entry in $zip.Entries) {
    $name = $entry.FullName.Replace([char]92, [char]47)
    $parts = $name.TrimEnd([char]47).Split([char]47)
    if (!$name -or [System.IO.Path]::IsPathRooted($name) -or $name.Contains(':') -or $name -match '[\x00-\x1f]') { throw 'Invalid archive path.' }
    foreach ($part in $parts) {
      if (!$part -or $part -eq '.' -or $part -eq '..' -or $part -match '[. ]$' -or $part -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)') { throw 'Unsafe archive path.' }
    }
    $target = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $name))
    if (!$target.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or !$names.Add($target.TrimEnd([char]92))) { throw 'Duplicate or escaping archive path.' }
    if ((($entry.ExternalAttributes -shr 16) -band 61440) -eq 40960) { throw 'Archive links are not supported.' }
    $total += $entry.Length
    if ($total -gt 6442450944) { throw 'Visualizer pack is too large.' }
  }
  foreach ($entry in $zip.Entries) {
    $target = [System.IO.Path]::Combine($root, $entry.FullName.Replace([char]47, [char]92))
    if (!$entry.Name) { [System.IO.Directory]::CreateDirectory($target) | Out-Null; continue }
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($target)) | Out-Null
    $inputStream = $entry.Open()
    try {
      $outputStream = [System.IO.File]::Open($target, [System.IO.FileMode]::CreateNew)
      try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
    } finally { $inputStream.Dispose() }
  }
} finally { $zip.Dispose() }
