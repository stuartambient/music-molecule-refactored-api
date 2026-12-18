/* global __dirname */
const path = require('node:path');
const fs = require('node:fs');
const process = require('node:process');
const base = require('js-yaml').load(
  fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8')
);
module.exports = {
  ...base,
  extends: null,
  appId: 'com.musicmolecule.msix-test',
  productName: 'Music Molecule MSIX Test',
  directories: { ...base.directories, output: 'dist-msix-test' },
  files: ['out-msix-test/**', 'package.json'],
  extraMetadata: {
    main: './out-msix-test/main/index.js',
    version: process.env.MUSIC_MOLECULE_MSIX_TEST_VERSION || require('./package.json').version
  },
  extraResources: [
    ...base.extraResources.filter(
      (resource) =>
        resource.to !== './preferences.json' &&
        resource.to !== 'preferences.json' &&
        !resource.to.replace(/^\.\//, '').startsWith('beatdrop-preview')
    ),
    { from: 'build/test-preferences.json', to: 'preferences.json' },
    {
      from: 'dist-msix-test/diagnostics/explorer-command/MusicMoleculeExplorer.dll',
      to: 'explorer-command/MusicMoleculeExplorer.dll'
    }
  ],
  win: { ...base.win, executableName: 'music-molecule-msix-test', signAndEditExecutable: true },
  publish: null
};
