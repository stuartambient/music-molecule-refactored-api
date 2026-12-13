const base = require('./electron-builder.test.cjs');
module.exports = {
  ...base,
  appId: 'com.musicmolecule.beatdrop-test',
  productName: 'Music Molecule BeatDrop Test',
  directories: { ...base.directories, output: 'dist-test/beatdrop' },
  files: ['out-test/beatdrop/**', 'package.json'],
  extraMetadata: { main: './out-test/beatdrop/main/index.js' },
  win: { ...base.win, executableName: 'music-molecule-beatdrop-test' }
};
