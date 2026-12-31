/* global __dirname */
const process = require('node:process');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const result = spawnSync(
  process.execPath,
  [path.join(__dirname, 'testCompactListsUi.cjs'), '--mode-switch'],
  {
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 60000
  }
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
