const fs = require('node:fs'),
  path = require('node:path');
const { spawnSync } = require('node:child_process');
const asar = require('@electron/asar');
const root = path.resolve(__dirname, '..');
if (process.platform !== 'win32') throw new Error('BeatDrop packaging requires Windows.');
function run(file, args = []) {
  const result = spawnSync(process.execPath, [path.join(root, file), ...args], {
    cwd: root,
    windowsHide: true,
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(file + ' failed: ' + result.status);
}
if (!process.argv.includes('--reuse-assets')) {
  run('scripts/beatdropPreview/build.cjs');
  run('scripts/setupBeatdropCrt.cjs');
  run('scripts/prepareBeatdropPackage.cjs');
} else if (!fs.existsSync(path.join(root, 'out-test/beatdrop-assets/engine/bundle.json')))
  throw new Error('No staged BeatDrop bundle to reuse.');
if (!process.argv.includes('--reuse-assets') || !require('../src/main/beatdropPacks.json').length)
  run('scripts/buildBeatdropAddon.cjs');
run('node_modules/electron-vite/bin/electron-vite.js', [
  'build',
  '--config',
  'electron.vite.beatdrop-test.config.mjs'
]);
const mainFolder = path.join(root, 'out-test/beatdrop/main');
const mainSource = fs
  .readdirSync(mainFolder)
  .filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(mainFolder, f), 'utf8'))
  .join('\n');
if (
  !/const beatdropTestProfile = true;/.test(mainSource) ||
  !/const testProfile = true;/.test(mainSource)
)
  throw new Error('Isolated BeatDrop test profile was not compiled in.');
run('node_modules/electron-builder/cli.js', [
  '--win',
  '--x64',
  '--dir',
  '--config',
  'electron-builder.beatdrop-test.cjs',
  '--publish',
  'never'
]);
const output = path.join(root, 'dist-test/beatdrop'),
  payload = path.join(output, 'win-unpacked');
require('./buildButterchurnNotices.cjs').verifyButterchurnNotices(path.join(payload, 'resources'));
const names = asar.listPackage(path.join(payload, 'resources/app.asar'));
if (names.some((name) => /\.(?:db|sqlite|sqlite3)(?:-|$)|(?:^|[/\\])\.env(?:$|\.)/.test(name)))
  throw new Error('Personal data found in package.');
if (fs.readFileSync(path.join(payload, 'resources/preferences.json'), 'utf8').trim() !== '{}')
  throw new Error('Preferences are not clean.');
for (const file of ['resources/beatdrop-preview/main.cjs', 'resources/mpv/mpv.exe'])
  if (!fs.existsSync(path.join(payload, file))) throw new Error('Missing runtime: ' + file);
if (fs.existsSync(path.join(payload, 'resources/beatdrop')))
  throw new Error('Base application must not include the optional engine/preset pack.');
fs.writeFileSync(
  path.join(output, 'Start BeatDrop Test.cmd'),
  '@echo off\r\nstart "" "%~dp0win-unpacked\\music-molecule-beatdrop-test.exe"\r\n'
);
fs.writeFileSync(
  path.join(output, 'READ ME.txt'),
  'Music Molecule BeatDrop Test — private local test\r\n\r\nRun Start BeatDrop Test.cmd. Data: %LOCALAPPDATA%/Music Molecule BeatDrop Test\r\nInstall the separate .mmvisualizer archive using hamburger > Visualizer > Install BeatDrop pack. Butterchurn is included without it. Keep win-unpacked together.\r\nNo install, publication, production update or production catalog copy was performed.\r\nSee resources/beatdrop/PRIVATE TEST ONLY.txt before any redistribution.\r\n'
);
console.log('Private test package ready: ' + output);
