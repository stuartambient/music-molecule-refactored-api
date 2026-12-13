// Opt-in native Windows lifecycle tests; uses only a silent, owned fixture window.
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { executable } = require('./beatdropPreview/receiver.cjs');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
for (const mode of [
  'close',
  'parent-pipe-lost',
  'engine-exit',
  'hung-engine',
  'hung-notification'
]) {
  test(
    `native guard: ${mode}, owned engine gone, original settings restored`,
    { skip: process.platform !== 'win32' || !existsSync(executable), timeout: 30000 },
    async (t) => {
      const directory = await mkdtemp(path.join(tmpdir(), 'mm-guard-test-é-'));
      const backup = path.join(directory, 'original.ini'),
        config = path.join(directory, 'active.ini');
      const original = Buffer.from([0xef, 0xbb, 0xbf, 65, 0, 255, 13, 10]);
      await writeFile(backup, original);
      await writeFile(config, 'temporary preview settings');
      const child = spawn(
        executable,
        [
          '--launch-engine',
          executable,
          directory,
          backup,
          config,
          mode.startsWith('hung-') ? '--guard-fixture-hung' : '--guard-fixture'
        ],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      let pid,
        cloaked = false,
        hung = false;
      const exited = new Promise((resolve) => child.once('close', (code) => resolve(code)));
      t.after(async () => {
        if (child.exitCode === null) child.stdin.end('Q\n');
        await exited;
        assert.equal(path.dirname(directory), tmpdir());
        await rm(directory, { recursive: true, force: true });
      });
      const lines = createInterface({ input: child.stdout });
      const ready = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Guard did not start fixture')), 5000);
        lines.on('line', (line) => {
          const data = JSON.parse(line);
          cloaked ||= data.cloaked === true || data.hidden === true;
          hung ||= data.unresponsive === true;
          if (data.pid) {
            clearTimeout(timeout);
            pid = data.pid;
            resolve();
          }
        });
        child.once('error', reject);
      });
      await ready;
      const cloakDeadline = Date.now() + 3000;
      while (!cloaked && Date.now() < cloakDeadline) await pause(50);
      assert(alive(pid));
      assert(cloaked, 'Owned window was neither hidden nor cloaked at startup');
      if (mode === 'hung-notification') {
        const deadline = Date.now() + 22000;
        while (!hung && Date.now() < deadline) await pause(100);
        assert(hung, 'Unresponsive engine was not reported');
        assert(alive(pid), 'Supervisor killed engine without a user restart');
      }
      if (mode === 'engine-exit') process.kill(pid);
      else if (mode === 'parent-pipe-lost') child.stdin.destroy();
      else child.stdin.end('Q\n');
      assert.equal(await exited, 0);
      assert.equal(alive(pid), false);
      assert.deepEqual(await readFile(config), original);
    }
  );
}
