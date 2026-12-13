const fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { hashFile } = require('../src/main/beatdropPackStore.cjs');
const root = path.resolve(__dirname, '..'),
  stage = path.join(root, 'out-test/beatdrop-assets');
const output = path.join(root, 'dist-test/beatdrop-addons');
(async () => {
  if (!fs.existsSync(path.join(stage, 'engine/receiver.exe')))
    throw new Error('Prepare the private BeatDrop assets first.');
  fs.mkdirSync(output, { recursive: true });
  const metadata = {
    format: 1,
    id: 'beatdrop',
    version: '1.5',
    platform: 'win32-x64',
    privateTestOnly: true
  };
  fs.writeFileSync(path.join(stage, 'pack.json'), JSON.stringify(metadata, null, 2));
  const archive = path.join(output, 'BeatDrop-1.5-private.mmvisualizer');
  const zip = spawnSync(
    path.join(root, 'node_modules/7zip-bin/win/x64/7za.exe'),
    ['a', '-tzip', '-mx=1', '-y', archive, 'engine', 'pack.json'],
    { cwd: stage, windowsHide: true, stdio: 'inherit' }
  );
  if (zip.status !== 0) throw new Error('Visualizer archive creation failed: ' + zip.status);
  const coreFiles = {};
  function core(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) core(file);
      else if (/\.(exe|dll)$/i.test(entry.name))
        coreFiles[
          path.relative(path.join(stage, 'engine'), file).replaceAll(String.fromCharCode(92), '/')
        ] = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    }
  }
  core(path.join(stage, 'engine'));
  const record = {
    ...metadata,
    sha256: await hashFile(archive),
    bytes: fs.statSync(archive).size,
    presets: 11723,
    coreFiles
  };
  const catalogFile = path.join(root, 'src/main/beatdropPacks.json');
  const existing = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
  fs.writeFileSync(
    catalogFile,
    JSON.stringify([record, ...existing.filter((pack) => pack.sha256 !== record.sha256)], null, 2) +
      '\n'
  );
  fs.writeFileSync(
    path.join(output, 'READ ME.txt'),
    'Private BeatDrop test add-on. In MM choose Visualizer > Install BeatDrop pack and select the .mmvisualizer file. Do not extract manually. Full collection is not cleared for public redistribution.\n'
  );
  console.log(
    'BeatDrop add-on ready: ' +
      archive +
      '\nSHA256: ' +
      record.sha256 +
      '\nBuild MM after this step to include the recognized pack checksum.'
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
