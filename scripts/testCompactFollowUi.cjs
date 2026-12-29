/* global __dirname */
const process = require('node:process');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
// Reuse the native two-window fixture with a fresh session for follow scrolling.
const result = spawnSync(
  process.execPath,
  [path.join(__dirname, 'testCompactListsUi.cjs'), '--follow'],
  {
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 60000
  }
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
