// Private compatibility bundle. Never publishes, installs, or copies personal INI/cache files.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const source =
  process.env.MUSIC_MOLECULE_BEATDROP_SOURCE ||
  path.join(os.homedir(), 'Downloads/BeatDrop-1.5-portable/BeatDrop Music Visualizer v1.5');
const stage = path.join(root, 'out-test/beatdrop-assets'),
  engine = path.join(stage, 'engine'),
  preview = path.join(stage, 'preview');
fs.mkdirSync(engine, { recursive: true });
fs.mkdirSync(preview, { recursive: true });
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
for (const name of ['BeatDrop_x64.exe', 'LICENSE.txt', 'PRESET LICENSE.txt'])
  copy(path.join(source, name), path.join(engine, name));
// This clean configuration contains no user's audio-device IDs or absolute paths.
fs.writeFileSync(
  path.join(engine, 'beatdrop.ini'),
  '[settings]\r\nmax_fps_w=60\r\nmax_fps_fs=60\r\nbConfigured=1\r\nbSpoutOut=1\r\nbShaderPrecachingAtStartup=0\r\nbNeedsShaderReprecacheAtStartup=0\r\nbAlwaysOnTop=0\r\nbDebugOutput=0\r\nszPresetStartup=\r\n'
);
fs.writeFileSync(path.join(engine, 'beatdrop_img.ini'), '');
fs.writeFileSync(path.join(engine, 'beatdrop_msg.ini'), '');
for (const name of ['data', 'docs', 'presets', 'textures', 'startuppreset']) {
  console.log('Staging BeatDrop ' + name + '…');
  fs.cpSync(
    path.join(source, 'BeatDrop Resources', name),
    path.join(engine, 'BeatDrop Resources', name),
    { recursive: true }
  );
}
fs.cpSync(
  path.join(source, 'BeatDrop Resources/dlls/x64'),
  path.join(engine, 'BeatDrop Resources/dlls/x64'),
  { recursive: true }
);
copy(
  path.join(root, 'dist-msix-test/diagnostics/spout-sdk/receiver.exe'),
  path.join(engine, 'receiver.exe')
);
// App-local x64 CRT extracted from Microsoft's signed redistributable; never install it.
const crt = path.join(root, 'out-test/beatdrop-crt');
if (!fs.existsSync(crt))
  throw new Error(
    'Prepare the signed Microsoft x64 CRT payload first. See docs/BEATDROP_PREVIEW.md.'
  );
for (const name of fs.readdirSync(crt).filter((name) => name.endsWith('.dll')))
  copy(path.join(crt, name), path.join(engine, name));
fs.writeFileSync(
  path.join(engine, 'MICROSOFT-RUNTIME-NOTICE.txt'),
  'App-local x64 Visual C++ Runtime 14.52.37025 extracted without installation from Microsoft-signed vc_redist.x64.exe. Source: https://aka.ms/vc14/vc_redist.x64.exe\nSee https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files for deployment and license terms. This bundle is a private local test.\n'
);
const probe = spawnSync(path.join(engine, 'receiver.exe'), ['--engine-busy'], {
  windowsHide: true
});
if (![0, 1].includes(probe.status))
  throw new Error('Staged helper cannot load independently: ' + probe.status);
const spout = fs.readFileSync(
  path.join(root, 'dist-msix-test/diagnostics/spout-sdk/SpoutDX.h'),
  'utf8'
);
fs.writeFileSync(
  path.join(engine, 'SPOUT-LICENSE.txt'),
  spout.slice(spout.indexOf('Copyright'), spout.indexOf('*/'))
);
for (const name of [
  'main.cjs',
  'backend.cjs',
  'receiver.cjs',
  'presets.cjs',
  'runtime.cjs',
  'preload.cjs',
  'renderer.js',
  'preset-panel.js',
  'preview.html',
  'preview.css'
])
  copy(path.join(root, 'scripts/beatdropPreview', name), path.join(preview, name));
copy(path.join(root, 'src/main/beatdropPreviewMetadata.cjs'), path.join(preview, 'metadata.cjs'));
fs.writeFileSync(
  path.join(stage, 'PRIVATE TEST ONLY.txt'),
  'Private local compatibility test. Not a public release. BeatDrop/MilkDrop and Spout notices are included. The preset pack includes non-commercial ShaderToy conversions. Preset/texture rights, FFmpeg/DirectX and Microsoft runtime redistribution materials must be resolved before public release.\n'
);
copy(path.join(stage, 'PRIVATE TEST ONLY.txt'), path.join(engine, 'PRIVATE TEST ONLY.txt'));
const files = [];
function inventory(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'bundle.json') continue;
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Package staging contains a symlink: ' + file);
    if (entry.isDirectory()) inventory(file);
    else
      files.push({
        file: path.relative(stage, file).replaceAll('\\', '/'),
        bytes: fs.statSync(file).size
      });
  }
}
inventory(stage);
const manifest = {
  privateTestOnly: true,
  engine: 'BeatDrop 1.5 x64',
  presets: files.filter(
    (f) => f.file.startsWith('engine/BeatDrop Resources/presets/') && f.file.endsWith('.milk')
  ).length,
  bytes: files.reduce((sum, f) => sum + f.bytes, 0),
  receiverSha256: createHash('sha256')
    .update(fs.readFileSync(path.join(engine, 'receiver.exe')))
    .digest('hex'),
  files
};
fs.writeFileSync(path.join(engine, 'bundle.json'), JSON.stringify(manifest, null, 2));
console.log(
  `Staged ${manifest.presets} presets; ${(manifest.bytes / 1024 ** 3).toFixed(2)} GiB. No personal settings or shader cache copied.`
);
