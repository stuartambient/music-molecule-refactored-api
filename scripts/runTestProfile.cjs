/* global __dirname */
const { spawn } = require('node:child_process');
const path = require('node:path');
const process = require('node:process');
const child = spawn(
  process.execPath,
  [path.resolve(__dirname, '../node_modules/electron-vite/bin/electron-vite.js'), 'dev', '--watch'],
  {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, MUSIC_MOLECULE_TEST_PROFILE: '1' },
    stdio: 'inherit',
    windowsHide: true
  }
);
child.on('error', (error) => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
