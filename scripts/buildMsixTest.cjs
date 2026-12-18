/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const asar = require('@electron/asar');
const { identity, publisher, packageVersion, sdkTool, manifest } = require('./msixTestConfig.cjs');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist-msix-test');
if (process.platform !== 'win32') throw new Error('MSIX test packaging requires Windows.');
const args = process.argv.slice(2);
let version = packageVersion(require('../package.json').version), packOnly = false, sign = false;
while (args.length) {
  const option = args.shift();
  if (option === '--version') version = packageVersion(args.shift() || '');
  else if (option === '--pack-only') packOnly = true;
  else if (option === '--sign') sign = true;
  else throw new Error(`Unknown option: ${option}`);
}
const makeappx = sdkTool('makeappx.exe');
const makepri = sdkTool('makepri.exe');
const signtool = sign ? sdkTool('signtool.exe') : null;
const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function run(executable, args, env = process.env) {
  const result = spawnSync(executable, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(executable)} failed (${result.status}).`);
}
if (!packOnly) {
  run(process.execPath, [path.join(root, 'scripts/buildExplorerCommand.cjs')]);
  run(process.execPath, [path.join(root, 'node_modules/electron-vite/bin/electron-vite.js'), 'build', '--config', 'electron.vite.msix-test.config.mjs']);
  const compiled = require('./compiledMain.cjs').readCompiledMain(path.join(root, 'out-msix-test/main'));
  if (!/const msixTestProfile = true;/.test(compiled) || !/const testProfile = true;/.test(compiled))
    throw new Error('Refusing to package: MSIX test-profile isolation was not compiled in.');
  run(process.execPath, [path.join(root, 'node_modules/electron-builder/cli.js'), '--win', '--x64', '--dir', '--config', 'electron-builder.msix-test.cjs', '--publish', 'never'],
    { ...process.env, MUSIC_MOLECULE_MSIX_TEST_VERSION: version.split('.').slice(0,3).join('.') });
}
const payload = path.join(output, 'win-unpacked');
require('./buildButterchurnNotices.cjs').verifyButterchurnNotices(path.join(payload, 'resources'));
const archive = path.join(payload, 'resources/app.asar');
const names = asar.listPackage(archive);
if (names.some((name) => /\.(?:db|sqlite|sqlite3)(?:-|$)|(?:^|[/\\])\.env(?:$|\.)/.test(name))) throw new Error('Personal data was included in the package.');
const main = require('./compiledMain.cjs').readArchivedMain(archive, 'out-msix-test/main');
if (!names.some((name) => /[/\\]app-icon-[^/\\]+\.png$/.test(name))) throw new Error('Bundled application icon is missing.');
if (!/const beatdropAvailable = false;/.test(main)) throw new Error('MSIX must disable the BeatDrop feature.');
if (fs.existsSync(path.join(payload, 'resources/beatdrop-preview'))) throw new Error('MSIX must exclude BeatDrop preview resources.');
if (names.some((name) => /(?:BeatDrop_x64\.exe|\.mmvisualizer|\.milk)$/i.test(name))) throw new Error('A native BeatDrop pack was included in MSIX.');
if (!/const msixTestProfile = true;/.test(main) || !/const testProfile = true;/.test(main)) throw new Error('Payload is not isolated.');
if (fs.readFileSync(path.join(payload, 'resources/preferences.json'), 'utf8').trim() !== '{}') throw new Error('Preferences must be empty.');
for (const file of ['resources/explorer-command/MusicMoleculeExplorer.dll', 'music-molecule-msix-test.exe', 'resources/mpv/mpv.exe', 'resources/app.asar.unpacked/node_modules/better-sqlite3/build/Release/better_sqlite3.node'])
  if (!fs.existsSync(path.join(payload, file))) throw new Error(`Required package file missing: ${file}`);
run(powershell, ['-NoProfile','-NonInteractive','-File',path.join(__dirname, 'msixTestTools.ps1'),'-Action','Assets','-SourceIcon',path.join(root,'build/icon.png'),'-AssetsDirectory',path.join(payload,'MsixAssets')]);
fs.writeFileSync(path.join(payload, 'AppxManifest.xml'), manifest(version));
// Windows resolves the target-size/unplated artwork through the package resource index.
function indexArtwork(args) {
  const result = spawnSync(makepri, args, { cwd: root, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`MakePri ${args[0]} failed: ${result.stdout.toString('utf16le')} ${result.stderr.toString('utf16le')}`);
  process.stdout.write(`MakePri ${args[0]} completed.\n`);
}
const priConfig = path.join(output, 'priconfig.xml');
indexArtwork(['createconfig', '/cf', priConfig, '/dq', 'en-US', '/o']);
indexArtwork(['new', '/pr', payload, '/cf', priConfig, '/mn', path.join(payload, 'AppxManifest.xml'), '/of', path.join(payload, 'resources.pri'), '/o']);
if (!fs.statSync(path.join(payload, 'resources.pri')).size) throw new Error('Package resource index is empty.');
for (const size of [16, 24, 32, 48, 256])
  if (!fs.existsSync(path.join(payload, 'MsixAssets', `Square44x44Logo.targetsize-${size}_altform-unplated.png`)))
    throw new Error(`Unplated taskbar icon is missing: ${size}px.`);

const packageFile = path.join(output, `music-molecule-msix-test-${version}-x64.msix`);
run(makeappx, ['pack', '/d', payload, '/p', packageFile, '/o']);
if (sign) run(powershell, ['-NoProfile','-NonInteractive','-File',path.join(__dirname,'msixTestTools.ps1'),'-Action','Sign','-Package',packageFile,'-SignTool',signtool,'-OutputDirectory',output]);
fs.writeFileSync(path.join(output, 'package-info.json'), JSON.stringify({ identity, publisher, version, package: packageFile,
  sha256: createHash('sha256').update(fs.readFileSync(packageFile)).digest('hex'),
  signed: sign, dataProfile: '%LOCALAPPDATA%/Music Molecule MSIX Test', makeappx }, null, 2));
process.stdout.write(`\nMSIX test package: ${packageFile}\n${sign ? 'Signed with a local test certificate' : 'Unsigned: run with --sign before local installation'}. Nothing has been installed or published.\n`);
