const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { executable } = require('./receiver.cjs');
function launchBackend({ file, directory, backup, config, onFailure = () => {} }) {
  const child = spawn(executable, ['--launch-engine', file, directory, backup, config], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  let stopping = false,
    finished = false,
    pid,
    resolveReady,
    rejectReady,
    stopPromise,
    detail = '';
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const timeout = setTimeout(() => {
    rejectReady(new Error('BeatDrop startup timed out.'));
    child.stdin.end('Q\n');
  }, 10000);
  const exited = new Promise((resolve) => {
    child.once('close', (code) => {
      finished = true;
      clearTimeout(timeout);
      resolve();
      const error = new Error(`BeatDrop engine stopped (${code ?? 'signal'}). ${detail}`);
      rejectReady(error);
      if (!stopping) onFailure(error);
    });
  });
  child.on('error', rejectReady);
  child.stdin.on('error', () => {});
  child.stderr.on('data', (value) => {
    detail = (detail + value).slice(-1500);
  });
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      const value = JSON.parse(line);
      if (Number.isInteger(value.pid) && value.pid > 0) {
        pid = value.pid;
        clearTimeout(timeout);
        resolveReady(pid);
      }
      if (value.unresponsive === true && !stopping)
        onFailure(
          new Error('BeatDrop is not responding. A complex preset may still be compiling.')
        );
      if (value.restored === false) detail = 'Could not restore the portable engine settings.';
    } catch {
      /* Only the guard protocol is accepted. */
    }
  });
  return {
    ready,
    get pid() {
      return pid;
    },
    get exitCode() {
      return finished ? 0 : null;
    },
    stop() {
      if (stopPromise) return stopPromise;
      stopping = true;
      stopPromise = (async () => {
        if (finished) return;
        child.stdin.end('Q\n');
        const killTimer = setTimeout(() => child.kill(), 6000);
        await exited;
        clearTimeout(killTimer);
      })();
      return stopPromise;
    }
  };
}
module.exports = { launchBackend };
