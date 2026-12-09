/* global __dirname, __filename */
// Regenerate application icons from the existing, unchanged tray vector.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const process = require('node:process');
const console = require('node:console');
const { Buffer } = require('node:buffer');
if (!process.versions.electron) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-app-icons-'));
  if (
    path.dirname(temporary) !== os.tmpdir() ||
    !path.basename(temporary).startsWith('mm-app-icons-')
  )
    throw new Error('Unexpected temporary icon profile.');

  try {
    const env = { ...process.env, MM_ICON_PROFILE: temporary };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 60000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.MM_ICON_PROFILE);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await window.loadURL('about:blank');
      const root = path.resolve(__dirname, '..');
      const svg = fs.readFileSync(path.join(root, 'src/main/assets/tray.svg'));
      const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
      const images = new Map();
      for (const size of sizes) {
        const source = 'data:image/svg+xml;base64,' + svg.toString('base64');
        const png = await window.webContents.executeJavaScript(`(async () => {
          const image = new Image(); image.src = ${JSON.stringify(source)}; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = ${size};
          canvas.getContext('2d').drawImage(image, 0, 0, ${size}, ${size});
          return canvas.toDataURL('image/png').split(',')[1];
        })()`);
        images.set(size, Buffer.from(png, 'base64'));
      }
      for (const file of ['build/icon.png', 'resources/icon.png', 'src/main/assets/app-icon.png'])
        fs.writeFileSync(path.join(root, file), images.get(512));
      const icoSizes = sizes.filter((size) => size <= 256);
      const header = Buffer.alloc(6 + 16 * icoSizes.length);
      header.writeUInt16LE(1, 2);
      header.writeUInt16LE(icoSizes.length, 4);
      let offset = header.length;
      icoSizes.forEach((size, index) => {
        const at = 6 + index * 16,
          png = images.get(size);
        header[at] = header[at + 1] = size === 256 ? 0 : size;
        header.writeUInt16LE(1, at + 4);
        header.writeUInt16LE(32, at + 6);
        header.writeUInt32LE(png.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += png.length;
      });
      fs.writeFileSync(
        path.join(root, 'build/icon.ico'),
        Buffer.concat([header, ...icoSizes.map((size) => images.get(size))])
      );
      const entries = [
        [16, 'icp4'],
        [32, 'icp5'],
        [64, 'icp6'],
        [128, 'ic07'],
        [256, 'ic08'],
        [512, 'ic09'],
        [1024, 'ic10']
      ].map(([size, type]) => {
        const png = images.get(size),
          chunk = Buffer.alloc(8);
        chunk.write(type, 0, 'ascii');
        chunk.writeUInt32BE(png.length + 8, 4);
        return Buffer.concat([chunk, png]);
      });
      const icns = Buffer.alloc(8);
      icns.write('icns', 0, 'ascii');
      icns.writeUInt32BE(8 + entries.reduce((total, entry) => total + entry.length, 0), 4);
      fs.writeFileSync(path.join(root, 'build/icon.icns'), Buffer.concat([icns, ...entries]));
      console.log('Generated PNG, multi-size ICO and ICNS from the Music Molecule tray vector.');
      window.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      window.destroy();
      app.exit(1);
    }
  });
}
