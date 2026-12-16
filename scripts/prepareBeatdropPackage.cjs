// Private compatibility bundle. Never publishes, installs, or copies personal INI/cache files.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const curated = require('./curatedBeatdropPresets.cjs');
const root = path.resolve(__dirname, '..');
const source =
  process.env.MUSIC_MOLECULE_BEATDROP_SOURCE ||
  path.join(os.homedir(), 'Downloads/BeatDrop-1.5-portable/BeatDrop Music Visualizer v1.5');
(async () => {
  const engine = path.join(curated.stage, 'engine');
  fs.mkdirSync(engine, { recursive: true });
  function copy(from, to) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  for (const name of ['BeatDrop_x64.exe', 'LICENSE.txt'])
    copy(path.join(source, name), path.join(engine, name));
  fs.writeFileSync(
    path.join(engine, 'beatdrop.ini'),
    '[settings]\r\nmax_fps_w=60\r\nmax_fps_fs=60\r\nbConfigured=1\r\nbSpoutOut=1\r\nbShaderPrecachingAtStartup=0\r\nbNeedsShaderReprecacheAtStartup=0\r\nbAlwaysOnTop=0\r\nbDebugOutput=0\r\nszPresetStartup=\r\n'
  );
  fs.writeFileSync(path.join(engine, 'beatdrop_img.ini'), '');
  fs.writeFileSync(path.join(engine, 'beatdrop_msg.ini'), '');
  for (const name of ['data', 'dlls/x64'])
    fs.cpSync(
      path.join(source, 'BeatDrop Resources', name),
      path.join(engine, 'BeatDrop Resources', name),
      { recursive: true }
    );
  copy(
    path.join(root, 'dist-msix-test/diagnostics/spout-sdk/receiver.exe'),
    path.join(engine, 'receiver.exe')
  );
  const crt = path.join(root, 'out-test/beatdrop-crt');
  if (!fs.existsSync(crt)) throw new Error('Prepare the signed Microsoft x64 CRT payload first.');
  for (const name of fs.readdirSync(crt).filter((name) => name.endsWith('.dll')))
    copy(path.join(crt, name), path.join(engine, name));
  fs.writeFileSync(
    path.join(engine, 'MICROSOFT-RUNTIME-NOTICE.txt'),
    'Private test: app-local x64 Visual C++ Runtime 14.52.37025 extracted from a pinned Microsoft-signed redistributable without installation. Native redistribution review remains pending.\n'
  );
  const probe = spawnSync(path.join(engine, 'receiver.exe'), ['--engine-busy'], {
    windowsHide: true
  });
  if (![0, 1].includes(probe.status)) throw new Error('Staged helper cannot load independently.');
  const spout = fs.readFileSync(
    path.join(root, 'dist-msix-test/diagnostics/spout-sdk/SpoutDX.h'),
    'utf8'
  );
  fs.writeFileSync(
    path.join(engine, 'SPOUT-LICENSE.txt'),
    spout.slice(spout.indexOf('Copyright'), spout.indexOf('*/'))
  );
  await curated.populate(engine);
  fs.writeFileSync(
    path.join(engine, 'PRIVATE TEST ONLY.txt'),
    'Private local compatibility test. Selected preset licenses/credits are documented. FFmpeg, DirectX and Microsoft runtime redistribution materials remain pending. No external texture pool or other presets are included.\n'
  );
  const files = curated
    .files(engine)
    .filter((file) => path.basename(file) !== 'bundle.json')
    .map((file) => ({
      file: path.relative(curated.stage, file).replaceAll('\\', '/'),
      bytes: fs.statSync(file).size
    }));
  const manifest = {
    privateTestOnly: true,
    selection: curated.selectionId,
    engine: 'BeatDrop 1.5 x64',
    presets: curated.count,
    textures: 0,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    receiverSha256: createHash('sha256')
      .update(fs.readFileSync(path.join(engine, 'receiver.exe')))
      .digest('hex'),
    files
  };
  fs.writeFileSync(path.join(engine, 'bundle.json'), JSON.stringify(manifest, null, 2));
  console.log(
    'Staged ' +
      curated.count +
      ' reviewed presets, no external textures; ' +
      (manifest.bytes / 1024 ** 2).toFixed(1) +
      ' MiB.'
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
