/* global __dirname */
const path = require('node:path');
const fs = require('node:fs');
const base = require('js-yaml').load(
  fs.readFileSync(path.join(__dirname, 'electron-builder.yml'), 'utf8')
);
module.exports = {
  ...base,
  extends: null,
  appId: 'com.musicmolecule.test',
  productName: 'Music Molecule Test',
  directories: { ...base.directories, output: 'dist-test' },
  files: ['out-test/**', 'package.json'],
  extraMetadata: { main: './out-test/main/index.js' },
  extraResources: [
    ...base.extraResources.filter(
      (resource) => resource.to !== './preferences.json' && resource.to !== 'preferences.json'
    ),
    { from: 'build/test-preferences.json', to: 'preferences.json' }
  ],
  win: { ...base.win, executableName: 'music-molecule-test', signAndEditExecutable: true },
  publish: null
};
