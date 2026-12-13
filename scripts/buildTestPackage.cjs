/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
if (process.platform !== 'win32')
  throw new Error('This test packaging command currently targets Windows.');
function run(script, args) {
  const result = spawnSync(process.execPath, [path.join(root, 'node_modules', script), ...args], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run('electron-vite/bin/electron-vite.js', ['build', '--config', 'electron.vite.test.config.mjs']);
const compiledMain = require('./compiledMain.cjs').readCompiledMain(path.join(root, 'out-test/main'));
if (!/const testProfile = true;/.test(compiledMain))
  throw new Error('Refusing to package: test-profile isolation was not compiled in.');
run('electron-builder/cli.js', [
  '--win',
  '--x64',
  '--dir',
  '--config',
  'electron-builder.test.cjs',
  '--publish',
  'never'
]);
const output = path.join(root, 'dist-test');
require('./buildButterchurnNotices.cjs').verifyButterchurnNotices(path.join(output, 'win-unpacked/resources'));
fs.writeFileSync(
  path.join(output, 'Start Music Molecule Test.cmd'),
  '@echo off\r\nsetlocal\r\nset "MUSIC_MOLECULE_TEST_PROFILE=1"\r\nstart "" "%~dp0win-unpacked\\music-molecule-test.exe" --test-profile\r\n'
);
fs.writeFileSync(
  path.join(output, 'READ ME.txt'),
  'Music Molecule Test\r\n\r\nDouble-click Start Music Molecule Test.cmd.\r\nThis package always uses the isolated test profile, including direct EXE launches.\r\nData: %LOCALAPPDATA%/Music Molecule Test\r\nKeep the complete win-unpacked folder together. Nothing is installed.\r\n'
);
process.stdout.write('\nTest package: ' + output + '\nLaunch: Start Music Molecule Test.cmd\n');
