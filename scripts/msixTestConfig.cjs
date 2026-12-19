const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const fileTypes = require('../src/shared/explorerFileTypes.cjs');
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
 xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"
 xmlns:desktop4="http://schemas.microsoft.com/appx/manifest/desktop/windows10/4"
 xmlns:desktop5="http://schemas.microsoft.com/appx/manifest/desktop/windows10/5"
 xmlns:com="http://schemas.microsoft.com/appx/manifest/com/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap uap3 desktop4 desktop5 com rescap">
 <Identity Name="${identity}" Publisher="${publisher}" Version="${packageVersion(version)}" ProcessorArchitecture="x64" />
 <Properties><DisplayName>Music Molecule MSIX Test</DisplayName><PublisherDisplayName>Music Molecule Test</PublisherDisplayName><Description>Isolated Music Molecule MSIX compatibility test</Description><Logo>MsixAssets\\StoreLogo.png</Logo></Properties>
 <Resources><Resource Language="en-us" /></Resources>
 <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.19045.0" /></Dependencies>
 <Applications><Application Id="MusicMolecule" Executable="music-molecule-msix-test.exe" EntryPoint="Windows.FullTrustApplication">
 <uap:VisualElements DisplayName="Music Molecule MSIX Test" Description="Isolated Music Molecule MSIX compatibility test" BackgroundColor="transparent" Square150x150Logo="MsixAssets\\Square150x150Logo.png" Square44x44Logo="MsixAssets\\Square44x44Logo.png" />
 <Extensions>
 <uap:Extension Category="windows.fileTypeAssociation">
 <uap3:FileTypeAssociation Name="musicmoleculeaudio" MultiSelectModel="Player">
 <uap:DisplayName>Music Molecule audio</uap:DisplayName>
 <uap:SupportedFileTypes>${fileTypes.audio.map(ext => `<uap:FileType>.${ext}</uap:FileType>`).join('')}</uap:SupportedFileTypes>
 </uap3:FileTypeAssociation></uap:Extension>
 <uap:Extension Category="windows.fileTypeAssociation">
 <uap3:FileTypeAssociation Name="musicmoleculeplaylist" MultiSelectModel="Player">
 <uap:DisplayName>Music Molecule playlist</uap:DisplayName>
 <uap:SupportedFileTypes>${fileTypes.playlists.map(ext => `<uap:FileType>.${ext}</uap:FileType>`).join('')}</uap:SupportedFileTypes>
 </uap3:FileTypeAssociation></uap:Extension>
 <com:Extension Category="windows.comServer"><com:ComServer>
 <com:SurrogateServer DisplayName="Music Molecule Explorer commands">
 <com:Class Id="A4EDC5A8-2598-486A-9D71-401B2EA78833" Path="resources\\explorer-command\\MusicMoleculeExplorer.dll" ThreadingModel="STA" />
 <com:Class Id="A4EDC5A8-2598-486A-9D71-401B2EA78834" Path="resources\\explorer-command\\MusicMoleculeExplorer.dll" ThreadingModel="STA" />
 <com:Class Id="A4EDC5A9-2598-486A-9D71-401B2EA78833" Path="resources\\explorer-command\\MusicMoleculeExplorer.dll" ThreadingModel="STA" />
 <com:Class Id="A4EDC5A9-2598-486A-9D71-401B2EA78834" Path="resources\\explorer-command\\MusicMoleculeExplorer.dll" ThreadingModel="STA" />
 </com:SurrogateServer></com:ComServer></com:Extension>
 <desktop4:Extension Category="windows.fileExplorerContextMenus"><desktop4:FileExplorerContextMenus>
 ${fileTypes.extensions.map(ext => `<desktop5:ItemType Type=".${ext}"><desktop5:Verb Id="MusicMoleculePlay" Clsid="A4EDC5A8-2598-486A-9D71-401B2EA78833" /><desktop5:Verb Id="MusicMoleculeAppend" Clsid="A4EDC5A8-2598-486A-9D71-401B2EA78834" /></desktop5:ItemType>`).join('')}
 <desktop5:ItemType Type="Directory"><desktop5:Verb Id="MusicMoleculeFolderPlay" Clsid="A4EDC5A9-2598-486A-9D71-401B2EA78833" /><desktop5:Verb Id="MusicMoleculeFolderAppend" Clsid="A4EDC5A9-2598-486A-9D71-401B2EA78834" /></desktop5:ItemType>
 </desktop4:FileExplorerContextMenus></desktop4:Extension>
 </Extensions>
 </Application></Applications>
 <Capabilities><Capability Name="internetClient" /><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
`;
}
module.exports = { identity, publisher, packageVersion, sdkTool, manifest };
