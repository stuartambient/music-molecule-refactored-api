// electron-vite exits with Electron. Relaunch the whole dev server for an explicit restart.
const { spawn } = require('node:child_process');
const path = require('node:path');
const process = require('node:process');
function runDevelopment({
  launch = spawn, onExit = (code) => { process.exitCode = code; },
  onError = (error) => process.stderr.write(error.message + '\n')
} = {}) {
  const root = path.resolve(__dirname, '..');
  let stopping = false;
  let child;
  function start() {
    child = launch(process.execPath, [
      path.join(root, 'node_modules/electron-vite/bin/electron-vite.js'), 'dev', '--watch'
    ], { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
    child.once('error', (error) => { onError(error); onExit(1); });
    child.once('exit', (code) => {
      if (code === 42 && !stopping) start();
      else onExit(code ?? 1);
    });
  }
  start();
  return { stop: (signal) => { stopping = true; child?.kill(signal); } };
}
module.exports = { runDevelopment };
if (require.main === module) {
  const session = runDevelopment();
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => session.stop(signal));
}
