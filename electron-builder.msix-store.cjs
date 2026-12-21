const process = require('node:process');
const test = require('./electron-builder.msix-test.cjs');
module.exports = {
  ...test,
  appId: 'StuartAmbient.MusicMolecule',
  productName: 'Music Molecule',
  directories: { ...test.directories, output: 'dist-msix-store' },
  files: ['out-msix-store/**', 'package.json'],
  extraMetadata: {
    main: './out-msix-store/main/index.js',
    version: process.env.MUSIC_MOLECULE_STORE_VERSION || '1.0.0',
    description: 'Music collection browsing, playback and metadata editing',
    author: 'StuartAmbient',
    homepage: 'https://stuartambient.github.io/musicapp-intro/'
  },
  extraResources: test.extraResources.map((resource) =>
    resource.to === 'explorer-command/MusicMoleculeExplorer.dll'
      ? {
          ...resource,
          from: 'dist-msix-store/diagnostics/explorer-command/MusicMoleculeExplorer.dll'
        }
      : resource
  ),
  win: { ...test.win, executableName: 'music-molecule' },
  publish: null
};
