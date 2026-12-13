/* global __dirname, WebSocket, fetch, setTimeout, clearTimeout */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const process = require('node:process');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist-test');
const executable = path.join(output, 'win-unpacked', 'music-molecule-test.exe');
const resources = path.join(output, 'win-unpacked', 'resources');
const asar = require('@electron/asar');
const archive = path.join(resources, 'app.asar');
require('./buildButterchurnNotices.cjs').verifyButterchurnNotices(resources);
const files = asar.listPackage(archive);
assert.ok(files.some((file) => file.replaceAll('\\', '/').endsWith('/out-test/main/index.js')));
assert.ok(
  !files.some((file) => /\.(?:db|sqlite|sqlite3)(?:-|$)|(?:^|[/\\])\.env(?:$|\.)/.test(file)),
  'Personal data was packaged'
);
const metadata = JSON.parse(asar.extractFile(archive, 'package.json').toString());
assert.equal(metadata.main, './out-test/main/index.js');
assert.match(
  require('./compiledMain.cjs').readArchivedMain(archive, 'out-test/main'),
  /const testProfile = true;/,
  'Package is not forced into test mode'
);
assert.deepEqual(JSON.parse(fs.readFileSync(path.join(resources, 'preferences.json'), 'utf8')), {});
assert.ok(fs.existsSync(path.join(resources, 'mpv', 'mpv.exe')));
assert.ok(
  fs.existsSync(
    path.join(
      resources,
      'app.asar.unpacked',
      'node_modules',
      'better-sqlite3',
      'build',
      'Release',
      'better_sqlite3.node'
    )
  )
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
class DebugPage {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.pending = new Map();
    this.next = 1;
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    this.ws.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('Test page closed'));
      }
      this.pending.clear();
    });
  }
  async evaluate(expression) {
    await this.ready;
    const result = await new Promise((resolve, reject) => {
      const id = this.next++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Packaged page response timed out'));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true }
        })
      );
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description || result.exceptionDetails.text
      );
    return result.result.value;
  }
  close() {
    this.ws.close();
  }
}
(async () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'music-package-smoke-'));
  assert.equal(path.dirname(temporary), path.resolve(os.tmpdir()));
  let child, main, editor, exit;
  let exited = false,
    exitCode;
  try {
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise((resolve) => server.close(resolve));
    const data = path.join(temporary, 'data');
    const env = { ...process.env, MUSIC_MOLECULE_TEST_DATA_DIR: data };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.MUSIC_MOLECULE_TEST_PROFILE;
    child = spawn(executable, [`--remote-debugging-port=${port}`], {
      cwd: path.dirname(executable),
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let errors = '';
    child.stdout.on('data', () => {});
    child.stderr.on('data', (chunk) => {
      errors = (errors + chunk).slice(-5000);
    });
    exit = new Promise((resolve) =>
      child.once('exit', (code) => {
        exited = true;
        exitCode = code;
        resolve(code);
      })
    );
    child.once('error', (error) => {
      errors = error.message;
    });
    async function target(fragment) {
      const deadline = Date.now() + 45000;
      while (Date.now() < deadline) {
        if (exited) throw new Error(`Packaged app exited (${exitCode}): ${errors}`);
        try {
          const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
          const page = pages.find((page) => page.type === 'page' && page.url.includes(fragment));
          if (page) return page;
        } catch {
          /* Debugging endpoint is not ready yet. */
        }
        await delay(200);
      }
      throw new Error(`Packaged window did not appear: ${fragment}. ${errors}`);
    }
    main = new DebugPage((await target('/index.html')).webSocketDebuggerUrl);
    let status;
    for (let attempt = 0; attempt < 100; attempt++) {
      status = await main.evaluate(
        `(async()=>({profile:window.testProfile,badge:document.querySelector('.test-profile-badge')?.textContent?.trim(),db:await window.ipcApi?.dbCheck(),mpv:await window.ipcApi?.mpvStatus(),title:document.title}))()`
      );
      if (status.profile === true && status.badge === 'TEST PROFILE' && status.db?.ok) break;
      await delay(200);
    }
    assert.equal(status.profile, true);
    assert.equal(status.badge, 'TEST PROFILE');
    assert.equal(status.db.ok, true);
    assert.equal(status.mpv.available, true);
    assert.ok(fs.existsSync(path.join(data, 'music.db')));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data, 'preferences.json'), 'utf8')), {});
    const devices = await main.evaluate('window.ipcApi.mpvAudioDevices()');
    assert.ok(devices.some((device) => device.name === 'auto'));
    await main.evaluate(
      `window.ipcApi.showChild({name:'table-data',data:{listType:'root-tracks',results:[]}})`
    );
    editor = new DebugPage((await target('/metadataEditing.html')).webSocketDebuggerUrl);
    let grid;
    for (let attempt = 0; attempt < 100; attempt++) {
      grid = await editor.evaluate(
        `({bridge:!!window.tagEditApi,grid:!!document.querySelector('.ag-root-wrapper')})`
      );
      if (grid.bridge && grid.grid) break;
      await delay(100);
    }
    assert.equal(grid.bridge, true);
    assert.equal(grid.grid, true);
    editor.close();
    editor = null;
    await main.evaluate(`window.ipcApi.windowAction('close')`).catch(() => {});
    await Promise.race([exit, delay(10000)]);
    assert.equal(exited, true, 'Packaged app did not close');
    assert.equal(exitCode, 0);
    const report =
      'PASS packaged startup, SQLite catalog, isolated test profile, sandboxed preloads, bundled mpv device query, AG Grid editor and clean exit.\nNo music scan, tag write, installation or production-data access was requested.\n';
    fs.writeFileSync(path.join(output, 'SMOKE-TEST.txt'), new Date().toISOString() + '\n' + report);
    process.stdout.write(report);
  } finally {
    main?.close();
    editor?.close();
    if (child && !exited) {
      child.kill();
      await Promise.race([exit, delay(5000)]);
    }
    if (!child || exited)
      fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch((error) => {
  process.stderr.write(error.stack + '\n');
  process.exitCode = 1;
});
