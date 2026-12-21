const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const output = path.join(root, process.env.MM_DPI_PROBE_VARIANT === 'v2' ? 'dist-msix-test/dpi-probe-v2' : 'dist-msix-test/dpi-probe');
module.exports = {
  extends: null,
  appId: 'com.musicmolecule.dpi-probe', productName: 'MM DPI Probe',
  electronVersion: require('electron/package.json').version,
  electronDist: path.join(output, 'electron-runtime'),
  directories: {
    app: path.join(__dirname, 'app'),
    output,
    buildResources: path.join(root, 'build')
  },
  files: ['main.cjs', 'index.html', 'package.json'],
  asar: true, npmRebuild: false,
  win: { icon: path.join(root, 'build/icon.ico'), executableName: 'mm-dpi-probe', signAndEditExecutable: true },
  publish: null
};
