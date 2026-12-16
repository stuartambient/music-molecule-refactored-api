const fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { hashFile } = require('../src/main/beatdropPackStore.cjs');
const curated = require('./curatedBeatdropPresets.cjs');
const root = path.resolve(__dirname, '..'),
  output = path.join(root, 'dist-test/beatdrop-addons');
(async () => {
  const engine = path.join(curated.stage, 'engine');
  if (!fs.existsSync(path.join(engine, 'receiver.exe')))
    throw new Error('Prepare curated BeatDrop assets first.');
  const presets = curated.verify(engine);
  fs.mkdirSync(output, { recursive: true });
  const metadata = {
    format: 1,
    id: 'beatdrop',
    version: curated.version,
    platform: 'win32-x64',
    privateTestOnly: true,
    selection: curated.selectionId
  };
  fs.writeFileSync(path.join(curated.stage, 'pack.json'), JSON.stringify(metadata, null, 2));
  const archive = path.join(output, curated.archiveName);
  // A fresh archive cannot retain deleted/previously bundled presets or textures.
  const building = path.join(output, '.building-' + randomUUID() + '.zip');
  const result = spawnSync(
    path.join(root, 'node_modules/7zip-bin/win/x64/7za.exe'),
    ['a', '-tzip', '-mx=1', '-y', building, 'engine', 'pack.json'],
    { cwd: curated.stage, windowsHide: true, stdio: 'inherit' }
  );
  if (result.status !== 0) throw new Error('Visualizer archive creation failed: ' + result.status);
  fs.renameSync(building, archive);
  const coreFiles = {};
  for (const file of curated.files(engine).filter((file) => /\.(exe|dll)$/i.test(file)))
    coreFiles[path.relative(engine, file).replaceAll('\\', '/')] = createHash('sha256')
      .update(fs.readFileSync(file))
      .digest('hex');
  const record = {
    ...metadata,
    sha256: await hashFile(archive),
    bytes: fs.statSync(archive).size,
    presets: presets.length,
    textures: 0,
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
    'Private curated BeatDrop test pack: ' +
      curated.archiveName +
      '\n' +
      presets.length +
      ' selectable presets, no external texture pool. Install using Visualizer > Install BeatDrop pack. Preset notices are included; native redistribution review remains pending. The older full private pack is retained only for rollback.\n'
  );
  console.log(
    'Curated add-on ready: ' +
      archive +
      '\nSHA256: ' +
      record.sha256 +
      '\n' +
      presets.length +
      ' presets; no external textures.'
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
