// Opt-in local packaged-app check. No scan, tag write or audio playback.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createMetadataPublisher } = require('../../src/main/beatdropPreviewMetadata.cjs');
const root = path.resolve(__dirname, '../..'),
  output = path.join(root, 'dist-test/beatdrop');
const exe = path.join(output, 'win-unpacked/music-molecule-beatdrop-test.exe');
const resources = path.join(output, 'win-unpacked/resources');
const addon = path.join(root, 'dist-test/beatdrop-addons/' + require('../curatedBeatdropPresets.cjs').archiveName);
const installedRoot = path.join(
  process.env.LOCALAPPDATA,
  'Music Molecule BeatDrop Test/visualizers/beatdrop'
);
const pointerFile = path.join(installedRoot, 'current.json');
let bundle, helper;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function port() {
  const server = net.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const value = server.address().port;
  await new Promise((r) => server.close(r));
  return value;
}
async function until(check, label, seconds = 30) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await pause(150);
  }
  throw new Error(label + (last ? ': ' + last.message : ''));
}
class Debug {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
    this.socket.addEventListener('message', (event) => {
      const value = JSON.parse(String(event.data)),
        item = this.pending.get(value.id);
      if (!item) return;
      clearTimeout(item.timer);
      this.pending.delete(value.id);
      if (value.error) item.reject(new Error(value.error.message));
      else item.resolve(value.result);
    });
    this.socket.addEventListener('close', () => {
      for (const item of this.pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error('Debug session closed'));
      }
      this.pending.clear();
    });
  }
  async evaluate(expression) {
    await this.ready;
    const id = ++this.id;
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Debug command timed out'));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(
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
    this.socket.close();
  }
}
async function target(debugPort, fragment) {
  return until(async () => {
    const items = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return items.find((item) => (fragment ? item.url.includes(fragment) : item.type === 'node'));
  }, 'Debug target did not appear: ' + fragment);
}
function launch(args, extraEnv = {}, ipc = false) {
  const env = { ...process.env, ...extraEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(exe, args, {
    cwd: path.dirname(exe),
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', ...(ipc ? ['ipc'] : [])]
  });
  child.stdout.resume();
  let errors = '';
  child.stderr.on('data', (value) => {
    errors = (errors + value).slice(-6000);
  });
  const result = { child, errors: () => errors, done: false };
  result.exit = new Promise((resolve) =>
    child.once('exit', (code) => {
      result.done = true;
      result.code = code;
      resolve(code);
    })
  );
  child.on('error', (error) => {
    errors += error.message;
  });
  return result;
}
async function checkExit(instance) {
  await Promise.race([instance.exit, pause(12000)]);
  assert(instance.done, 'Packaged process did not close: ' + instance.errors());
  assert.equal(instance.code, 0, instance.errors());
}
(async () => {
  assert(
    !fs.existsSync(path.join(resources, 'beatdrop')),
    'Base app includes optional engine resources'
  );
  const originalPointer = fs.existsSync(pointerFile) ? fs.readFileSync(pointerFile) : undefined;
  let installedByTest;
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-packaged-beatdrop-'));
  let app, auxiliary, inspector, page, preview, publisher;
  try {
    const inspectPort = await port(),
      rendererPort = await port();
    app = launch([`--inspect=127.0.0.1:${inspectPort}`, `--remote-debugging-port=${rendererPort}`]);
    inspector = new Debug((await target(inspectPort)).webSocketDebuggerUrl);
    page = new Debug((await target(rendererPort, '/index.html')).webSocketDebuggerUrl);
    await until(async () => {
      const value = await page.evaluate(
        '(async()=>({test:window.testProfile,db:await window.ipcApi?.dbCheck(),title:document.title}))()'
      );
      return value.test && value.db?.ok;
    }, 'Packaged test profile or catalog did not initialize');
    assert(
      await inspector.evaluate(
        "process.mainModule.require('electron').BrowserWindow.getAllWindows().some(w=>w.getTitle().includes('BEATDROP TEST'))"
      ),
      'Native test window title missing'
    );
    await inspector.evaluate(
      "globalThis.__mmElectron=process.mainModule.require('electron');globalThis.__mmElectron.Menu.prototype.popup=function(){globalThis.__mmMenu=this};globalThis.__mmElectron.dialog.showErrorBox=(title,message)=>{globalThis.__mmPreviewError=message};true"
    );
    await page.evaluate("window.ipcApi.showContextMenu(1,'menu')");
    const initialEnabled = await inspector.evaluate(
      "globalThis.__mmMenu?.items.find(i=>i.label==='Visualizer')?.submenu.items.find(i=>i.label.startsWith('BeatDrop'))?.enabled"
    );
    if (!originalPointer)
      assert.equal(initialEnabled, false, 'BeatDrop should wait for pack installation');
    console.log('Installing private add-on through the actual packaged menu…');
    await inspector.evaluate(
      `globalThis.__mmElectron.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(addon)}]});globalThis.__mmElectron.dialog.showMessageBox=async()=>({response:0});true`
    );
    await inspector.evaluate(
      "globalThis.__mmMenu.items.find(i=>i.label==='Visualizer').submenu.items.find(i=>i.label.startsWith('Install BeatDrop')).click();true"
    );
    await until(
      async () => {
        const error = await inspector.evaluate('globalThis.__mmPreviewError');
        if (error) throw new Error(error);
        return fs.existsSync(pointerFile);
      },
      'Add-on installation did not finish',
      180
    );
    const installed = JSON.parse(fs.readFileSync(pointerFile, 'utf8'));
    if (!originalPointer || JSON.parse(originalPointer).directory !== installed.directory)
      installedByTest = installed.directory;
    bundle = path.join(installedRoot, installed.directory, 'engine');
    helper = path.join(bundle, 'receiver.exe');
    await page.evaluate("window.ipcApi.showContextMenu(1,'menu')");
    await until(
      () =>
        inspector.evaluate(
          "globalThis.__mmMenu?.items.find(i=>i.label==='Visualizer')?.submenu.items.find(i=>i.label.startsWith('BeatDrop'))?.enabled"
        ),
      'Installed BeatDrop menu was not enabled'
    );
    const before = hash(path.join(bundle, 'beatdrop.ini'));
    await inspector.evaluate(
      "globalThis.__mmMenu.items.find(i=>i.label==='Visualizer').submenu.items.find(i=>i.label.startsWith('Butterchurn')).click();true"
    );
    await until(
      () =>
        inspector.evaluate(
          "globalThis.__mmElectron.BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().includes('/visualizer.html') && w.isVisible())"
        ),
      'Butterchurn did not open from packaged menu'
    );
    await inspector.evaluate(
      "globalThis.__mmMenu.items.find(i=>i.label==='Visualizer').submenu.items.find(i=>i.label.startsWith('BeatDrop')).click();true"
    );
    await until(
      async () => {
        const reason = await inspector.evaluate('globalThis.__mmPreviewError');
        if (reason) throw new Error(reason);
        return spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status === 1;
      },
      'Packaged menu did not start the bundled engine',
      12
    );
    await until(
      () =>
        inspector.evaluate(
          "!globalThis.__mmElectron.BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().includes('/visualizer.html'))"
        ),
      'Butterchurn remained open behind BeatDrop'
    );
    await inspector.evaluate(
      "globalThis.__mmMenu.items.find(i=>i.label==='Visualizer').submenu.items.find(i=>i.label.startsWith('Butterchurn')).click();true"
    );
    await until(
      async () =>
        spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status === 0 &&
        (await inspector.evaluate(
          "globalThis.__mmElectron.BrowserWindow.getAllWindows().some(w=>w.webContents.getURL().includes('/visualizer.html') && w.isVisible())"
        )),
      'BeatDrop helpers remained when switching to Butterchurn'
    );
    await inspector.evaluate(
      "globalThis.__mmMenu.items.find(i=>i.label==='Visualizer').submenu.items.find(i=>i.label.startsWith('BeatDrop')).click();true"
    );
    await until(
      () => spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status === 1,
      'Returning to BeatDrop failed'
    );
    const pipeSlash = String.fromCharCode(92);
    const profileData = path.join(process.env.LOCALAPPDATA, 'Music Molecule BeatDrop Test');
    const profilePipe =
      pipeSlash +
      pipeSlash +
      '.' +
      pipeSlash +
      'pipe' +
      pipeSlash +
      'music-molecule-beatdrop-' +
      createHash('sha256').update(profileData).digest('hex').slice(0, 16);
    await until(
      () =>
        new Promise((resolve, reject) => {
          const socket = net.createConnection(profilePipe);
          socket.once('connect', () => {
            socket.end();
            resolve(true);
          });
          socket.once('error', reject);
        }),
      'Packaged profile metadata pipe did not become available',
      10
    );
    await inspector.evaluate('setTimeout(()=>globalThis.__mmElectron.app.quit(),100);true');
    inspector.close();
    inspector = null;
    page.close();
    page = null;
    await checkExit(app);
    app = null;
    await until(
      () => spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status === 0,
      'Owned native guard remained after MM quit'
    );
    console.log(
      'PASS packaged profile, SQLite startup, actual menu, bundled engine and owner cleanup'
    );

    const previewPort = await port(),
      slash = String.fromCharCode(92),
      address =
        slash + slash + '.' + slash + 'pipe' + slash + 'mm-packaged-beatdrop-test-' + process.pid;
    auxiliary = launch(
      ['--beatdrop-preview', '--managed-preview', `--remote-debugging-port=${previewPort}`],
      {
        MM_BEATDROP_BUNDLE: bundle,
        MM_BEATDROP_DATA: temporary,
        MM_BEATDROP_METADATA_ADDRESS: address
      },
      true
    );
    preview = new Debug((await target(previewPort, '/preview.html')).webSocketDebuggerUrl);
    await until(
      async () => (await preview.evaluate('window.previewStats?.frames || 0')) > 5,
      'Packaged preview received no Spout frames'
    );
    await new Promise((resolve, reject) => {
      const probe = net.createConnection(address);
      probe.once('connect', () => {
        probe.end();
        resolve();
      });
      probe.once('error', reject);
    });
    publisher = createMetadataPublisher({ enabled: true, address, retryMs: 100 });
    publisher.update({
      title: 'Packaged visualizer check',
      artist: 'Music Molecule',
      status: 'paused'
    });
    await until(
      async () =>
        (await preview.evaluate("document.querySelector('#song-title').textContent")) ===
        'Packaged visualizer check',
      'Packaged metadata did not reach overlay',
      8
    ).catch((error) => {
      throw new Error(error.message + ' ' + auxiliary.errors());
    });
    const presets = await preview.evaluate("document.querySelector('#preset-count').textContent");
    assert.equal(presets, require('../curatedBeatdropPresets.cjs').count + ' presets');
    const oldFrames = await preview.evaluate('window.previewStats.frames');
    await preview.evaluate("document.querySelector('#restart').click()");
    await until(
      async () => (await preview.evaluate('window.previewStats.frames')) > oldFrames + 5,
      'Packaged Restart did not recover visuals'
    );
    assert.equal(
      fs.existsSync(path.join(temporary, 'music.db')),
      false,
      'Auxiliary process initialized a catalog'
    );
    publisher.close();
    publisher = null;
    preview.close();
    preview = null;
    auxiliary.child.send({ type: 'beatdrop-preview-quit' });
    await checkExit(auxiliary);
    auxiliary = null;
    assert.equal(hash(path.join(bundle, 'beatdrop.ini')), before, 'Installed INI changed');
    assert.equal(spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status, 0);
    const report =
      'PASS packaged menu, isolated catalog, optional pack installation, installed engine/resources, Spout frames, full preset catalog, metadata, restart, clean shutdown and unchanged installed INI. No scan, tag write, playback or production build access.\n';
    fs.writeFileSync(path.join(output, 'SMOKE-TEST.txt'), new Date().toISOString() + '\n' + report);
    console.log(report);
  } finally {
    publisher?.close();
    inspector?.close();
    page?.close();
    preview?.close();
    for (const instance of [auxiliary, app]) {
      if (!instance || instance.done) continue;
      if (instance.child.connected)
        instance.child.send({ type: 'beatdrop-preview-quit' }, () => {});
      await Promise.race([instance.exit, pause(3000)]);
      if (!instance.done) {
        instance.child.kill();
        await Promise.race([instance.exit, pause(3000)]);
      }
    }
    if (installedByTest) {
      assert(/^[a-f0-9]{16}-[a-f0-9]{8}$/.test(installedByTest));
      const ownedInstall = path.resolve(installedRoot, installedByTest);
      assert.equal(path.dirname(ownedInstall), path.resolve(installedRoot));
      fs.rmSync(ownedInstall, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      if (originalPointer) fs.writeFileSync(pointerFile, originalPointer);
      else if (fs.existsSync(pointerFile)) fs.unlinkSync(pointerFile);
    }
    // Never recursively follow the engine's junctions into installed resources.
    for (const entry of fs.readdirSync(temporary)) {
      const resourceDir = path.join(temporary, entry, 'engine/BeatDrop Resources');
      if (!fs.existsSync(resourceDir)) continue;
      for (const child of fs.readdirSync(resourceDir)) {
        const item = path.join(resourceDir, child);
        if (fs.lstatSync(item).isSymbolicLink()) fs.unlinkSync(item);
      }
    }
    assert.equal(path.dirname(temporary), os.tmpdir());
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
