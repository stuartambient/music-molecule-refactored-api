const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const identity = 'MusicMolecule.MsixTest';
const publisher = 'CN=Music Molecule MSIX Test';
function packageVersion(value) {
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(value)) throw new Error('Use a numeric version such as 1.0.0.0.');
  const parts = value.split('.').map(Number);
  if (parts.length === 3) parts.push(0);
  if (!parts[0] || parts.some((part) => part > 65535)) throw new Error('MSIX version components must be 0–65535 with a nonzero major version.');
  return parts.join('.');
}
function sdkTool(name, base = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10')) {
  const candidates = [path.join(base, 'App Certification Kit', name)];
  const bin = path.join(base, 'bin');
  if (fs.existsSync(bin))
    for (const version of fs.readdirSync(bin).filter((entry) => /^\d+\.\d+\.\d+\.\d+$/.test(entry)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })))
      candidates.push(path.join(bin, version, 'x64', name));
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error(`Install the Windows SDK packaging tools: ${name} was not found.`);
  return found;
}
function manifest(version) {
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap rescap">
 <Identity Name="${identity}" Publisher="${publisher}" Version="${packageVersion(version)}" ProcessorArchitecture="x64" />
 <Properties><DisplayName>Music Molecule MSIX Test</DisplayName><PublisherDisplayName>Music Molecule Test</PublisherDisplayName><Description>Isolated Music Molecule MSIX compatibility test</Description><Logo>MsixAssets\\StoreLogo.png</Logo></Properties>
 <Resources><Resource Language="en-us" /></Resources>
 <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.19045.0" /></Dependencies>
 <Applications><Application Id="MusicMolecule" Executable="music-molecule-msix-test.exe" EntryPoint="Windows.FullTrustApplication">
 <uap:VisualElements DisplayName="Music Molecule MSIX Test" Description="Isolated Music Molecule MSIX compatibility test" BackgroundColor="transparent" Square150x150Logo="MsixAssets\\Square150x150Logo.png" Square44x44Logo="MsixAssets\\Square44x44Logo.png" />
 </Application></Applications>
 <Capabilities><Capability Name="internetClient" /><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`;
}
module.exports = { identity, publisher, packageVersion, sdkTool, manifest };
