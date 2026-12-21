/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const {
  identity,
  publisher,
  publisherDisplayName,
  packageVersion,
  sdkTool,
  manifest
} = require('./msixStoreConfig.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist-msix-store');
if (process.platform !== 'win32') throw new Error('Store MSIX packaging requires Windows.');
const args = process.argv.slice(2);
let version = '1.0.0.0';
while (args.length) {
  const option = args.shift();
  if (option === '--version') version = packageVersion(args.shift() || '');
  else throw new Error(`Unknown option: ${option}`);
}
const makeappx = sdkTool('makeappx.exe');
const makepri = sdkTool('makepri.exe');
const powershell = path.join(
  process.env.SystemRoot,
  'System32/WindowsPowerShell/v1.0/powershell.exe'
);
function run(executable, args, env = process.env, quiet = false) {
  const result = spawnSync(executable, args, {
    cwd: root,
    env,
    windowsHide: true,
    ...(quiet ? {} : { stdio: 'inherit' })
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (quiet)
      process.stderr.write(
        `${result.stdout?.toString('utf16le')} ${result.stderr?.toString('utf16le')}`
      );
    throw new Error(`${path.basename(executable)} failed (${result.status}).`);
  }
}
fs.mkdirSync(output, { recursive: true });
run(process.execPath, [path.join(root, 'scripts/buildExplorerCommand.cjs'), '--store']);
run(process.execPath, [
  path.join(root, 'node_modules/electron-vite/bin/electron-vite.js'),
  'build',
  '--config',
  'electron.vite.msix-store.config.mjs'
]);
const compiled = require('./compiledMain.cjs').readCompiledMain(
  path.join(root, 'out-msix-store/main')
);
assert.match(compiled, /const storeProfile = true;/);
assert.doesNotMatch(compiled, /const (?:msixTestProfile|testProfile) = true;/);
run(
  process.execPath,
  [
    path.join(root, 'node_modules/electron-builder/cli.js'),
    '--win',
    '--x64',
    '--dir',
    '--config',
    'electron-builder.msix-store.cjs',
    '--publish',
    'never'
  ],
  { ...process.env, MUSIC_MOLECULE_STORE_VERSION: version.split('.').slice(0, 3).join('.') }
);
const payload = path.join(output, 'win-unpacked');
const resources = path.join(payload, 'resources');
require('./buildButterchurnNotices.cjs').verifyButterchurnNotices(resources);
assert.deepEqual(
  fs.readdirSync(resources).sort(),
  [
    'app.asar',
    'app.asar.unpacked',
    'explorer-command',
    'licenses',
    'mpv',
    'preferences.json'
  ].sort(),
  'Unexpected resources: inspect before distributing.'
);
const archive = path.join(resources, 'app.asar');
const names = asar.listPackage(archive);
assert(
  !names.some((name) =>
    /\.(?:db|sqlite|sqlite3)(?:-|$)|(?:^|[/\\])\.env(?:$|\.)|\.mm-tag-backup-/i.test(name)
  ),
  'Personal data was included.'
);
assert(
  !names.some((name) => /(?:BeatDrop_x64\.exe|\.mmvisualizer|\.milk)$/i.test(name)),
  'Native BeatDrop content was included.'
);
const main = require('./compiledMain.cjs').readArchivedMain(archive, 'out-msix-store/main');
assert.match(main, /const storeProfile = true;/);
assert.match(main, /const beatdropAvailable = false;/);
assert.doesNotMatch(main, /const (?:msixTestProfile|testProfile) = true;/);
assert.equal(fs.readFileSync(path.join(resources, 'preferences.json'), 'utf8').trim(), '{}');
assert(
  names.some((name) => /[/\\]app-icon-[^/\\]+\.png$/.test(name)),
  'Application icon missing.'
);
for (const file of [
  'music-molecule.exe',
  'resources/explorer-command/MusicMoleculeExplorer.dll',
  'resources/mpv/mpv.exe',
  'resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node'
])
  assert(fs.existsSync(path.join(payload, file)), `Required package file missing: ${file}`);
run(powershell, [
  '-NoProfile',
  '-NonInteractive',
  '-File',
  path.join(__dirname, 'msixTestTools.ps1'),
  '-Action',
  'Assets',
  '-SourceIcon',
  path.join(root, 'build/icon.png'),
  '-AssetsDirectory',
  path.join(payload, 'MsixAssets')
]);
const xml = manifest(version);
assert(xml.includes(`Name="${identity}"`) && xml.includes(`Publisher="${publisher}"`));
assert(xml.includes(`<PublisherDisplayName>${publisherDisplayName}</PublisherDisplayName>`));
assert(!/MsixTest|MSIX Test|msix-test|A4EDC5A[89]-/.test(xml));
fs.writeFileSync(path.join(payload, 'AppxManifest.xml'), xml);
const priConfig = path.join(output, 'priconfig.xml');
run(makepri, ['createconfig', '/cf', priConfig, '/dq', 'en-US', '/o'], process.env, true);
run(
  makepri,
  [
    'new',
    '/pr',
    payload,
    '/cf',
    priConfig,
    '/mn',
    path.join(payload, 'AppxManifest.xml'),
    '/of',
    path.join(payload, 'resources.pri'),
    '/o'
  ],
  process.env,
  true
);
assert(fs.statSync(path.join(payload, 'resources.pri')).size > 0);
const packageFile = path.join(output, `music-molecule-store-${version}-x64.msix`);
run(makeappx, ['pack', '/d', payload, '/p', packageFile, '/o'], process.env, true);
fs.writeFileSync(
  path.join(output, 'package-info.json'),
  JSON.stringify(
    {
      identity,
      publisher,
      publisherDisplayName,
      version,
      package: packageFile,
      sha256: createHash('sha256').update(fs.readFileSync(packageFile)).digest('hex'),
      signed: false,
      purpose: 'Microsoft Store submission candidate; not installed or published',
      dataProfile: '%LOCALAPPDATA%/Music Molecule Store',
      dpi: 'Unchanged Electron manifest; see certification records',
      beatdrop: false
    },
    null,
    2
  )
);
process.stdout.write(
  `\nStore submission candidate: ${packageFile}\nUnsigned for Store upload. Nothing has been installed or published.\n`
);
