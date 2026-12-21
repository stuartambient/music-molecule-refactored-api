const { manifest: testManifest, packageVersion, sdkTool } = require('./msixTestConfig.cjs');
const identity = 'StuartAmbient.MusicMolecule';
const publisher = 'CN=DC081C1D-E145-4F3C-B3C0-00A659DAFD40';
const publisherDisplayName = 'StuartAmbient';
function manifest(version) {
  // Keep file associations and full-trust extensions aligned with the tested MSIX.
  // The Store has distinct COM classes so a local test installation can coexist.
  return testManifest(packageVersion(version))
    .replaceAll('MusicMolecule.MsixTest', identity)
    .replaceAll('CN=Music Molecule MSIX Test', publisher)
    .replaceAll(
      '<PublisherDisplayName>Music Molecule Test</PublisherDisplayName>',
      `<PublisherDisplayName>${publisherDisplayName}</PublisherDisplayName>`
    )
    .replaceAll('Music Molecule MSIX Test', 'Music Molecule')
    .replaceAll(
      'Isolated Music Molecule MSIX compatibility test',
      'Music collection browsing, playback and metadata editing'
    )
    .replaceAll('music-molecule-msix-test.exe', 'music-molecule.exe')
    .replaceAll('A4EDC5A8-', 'B4EDC5A8-')
    .replaceAll('A4EDC5A9-', 'B4EDC5A9-');
}
module.exports = { identity, publisher, publisherDisplayName, packageVersion, sdkTool, manifest };
