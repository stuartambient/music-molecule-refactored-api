// Native switching check. Isolated windows/profile, no catalog or music playback.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename], {
    env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 90000
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow, screen } = require('electron'),
    { EventEmitter } = require('node:events'),
    http = require('node:http');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-switch-check-'));
  app.setPath('userData', path.join(profile, 'owner'));
  app.on('window-all-closed', () => {});
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function until(check, label) {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
      if (await check()) return;
      await pause(100);
    }
    throw new Error(label);
  }
  let controller, server;
  app.whenReady().then(async () => {
    try {
      const root = path.resolve(__dirname, '../..'),
        renderer = path.join(root, 'out-test/beatdrop/renderer');
      server = http.createServer((request, response) => {
        const file = path.resolve(renderer, '.' + decodeURIComponent(request.url.split('?')[0]));
        if (!file.startsWith(renderer + path.sep)) {
          response.writeHead(403);
          response.end();
          return;
        }
        fs.readFile(file, (error, data) => {
          if (error) {
            response.writeHead(404);
            response.end();
            return;
          }
          response.setHeader(
            'Content-Type',
            {
              '.html': 'text/html',
              '.js': 'application/javascript',
              '.css': 'text/css',
              '.png': 'image/png'
            }[path.extname(file)] || 'application/octet-stream'
          );
          response.end(data);
        });
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      process.env.ELECTRON_RENDERER_URL = `http://127.0.0.1:${server.address().port}/`;
      const { createVisualizerWindow } = await import('../../src/main/visualizerWindow.js');
      const { showVisualizerTransition } = await import('../../src/main/visualizerTransition.js');
      const { guardedIpc } = await import('../../src/main/ipcAccess.js');
      const {
        createBeatdropPreviewLauncher
      } = require('../../src/main/beatdropPreviewLauncher.cjs');
      const { createVisualizerSwitch } = require('../../src/main/visualizerSwitch.cjs');
      const { createBeatdropPackStore } = require('../../src/main/beatdropPackStore.cjs');
      const devRoot = path.join(process.env.APPDATA, 'music-molecule/development-visualizers');
      const instance = fs
        .readdirSync(devRoot)
        .map((name) => path.join(devRoot, name, 'beatdrop'))
        .find((folder) => fs.existsSync(path.join(folder, 'current.json')));
      if (!instance) throw new Error('Install the dev BeatDrop pack before running this check.');
      const store = createBeatdropPackStore({
        root: instance,
        catalog: require('../../src/main/beatdropPacks.json')
      });
      const bundle = await store.runtime();
      const service = new EventEmitter();
      Object.assign(service, {
        client: { executable: path.join(root, 'vendor/mpv/windows-x64/mpv.exe') },
        state: null,
        session: null,
        entries: new Map()
      });
      const milkdrop = createVisualizerWindow({
        getMainWindow: () => null,
        service,
        preloadPath: path.join(root, 'out-test/beatdrop/preload/visualizer.js')
      });
      guardedIpc.handle('get-visualizer-state', () => milkdrop.snapshot());
      guardedIpc.on('visualizer-ready', (event) => milkdrop.rendered(event.sender));
      guardedIpc.on('visualizer-style', (_event, value) => milkdrop.setStyle(value));
      guardedIpc.on('visualizer-action', (_event, value) => milkdrop.action(value));
      const beatdrop = createBeatdropPreviewLauncher({
        enabled: true,
        entry: path.join(__dirname, 'main.cjs'),
        executable: process.execPath,
        bundle,
        dataDirectory: path.join(profile, 'native'),
        spawnChild(...args) {
          const child = require('node:child_process').spawn(...args);
          child.on('message', (message) => {
            if (message?.type === 'beatdrop-preview-ready')
              assert.equal(
                message.visible,
                true,
                'BeatDrop reported ready without a visible window'
              );
          });
          return child;
        }
      });
      let covers = 0;
      const coveredTargets = new Set();
      controller = createVisualizerSwitch({
        milkdrop,
        beatdrop,
        transition: async (...args) => {
          covers++;
          coveredTargets.add(args[1]);
          return showVisualizerTransition(...args);
        }
      });
      const nativeBusy = () =>
        spawnSync(path.join(bundle, 'receiver.exe'), ['--engine-busy'], { windowsHide: true })
          .status;
      await controller.open('milkdrop');
      let view = BrowserWindow.getAllWindows().find((window) =>
        window.getTitle().includes('Visualizer')
      );
      assert(view);
      const work = screen.getPrimaryDisplay().workArea;
      const bounds = { x: work.x + 70, y: work.y + 70, width: 850, height: 520 };
      view.setBounds(bounds);
      await pause(150);
      await controller.open('beatdrop');
      assert(!milkdrop.isOpen());
      assert(beatdrop.isOpen());
      assert.equal(nativeBusy(), 1);
      assert.deepEqual((await beatdrop.presentation()).bounds, bounds);
      await controller.open('milkdrop');
      assert(milkdrop.isOpen());
      assert(!beatdrop.isOpen());
      assert.equal(nativeBusy(), 0);
      view = BrowserWindow.getAllWindows().find((window) =>
        window.getTitle().includes('Visualizer')
      );
      assert.deepEqual(view.getBounds(), bounds);
      milkdrop.action('fullscreen');
      await until(() => view.isFullScreen(), 'Butterchurn fullscreen did not engage');
      await pause(200);
      await controller.open('beatdrop');
      assert.equal((await beatdrop.presentation()).fullscreen, true);
      assert(!milkdrop.isOpen());
      await controller.open('milkdrop');
      view = BrowserWindow.getAllWindows().find((window) =>
        window.getTitle().includes('Visualizer')
      );
      assert(view.isFullScreen());
      view.setFullScreen(false);
      await until(() => !view.isFullScreen(), 'Fullscreen exit did not complete');
      await pause(200);
      assert.deepEqual(view.getBounds(), bounds);
      view.maximize();
      await until(() => view.isMaximized(), 'Butterchurn maximize did not engage');
      await controller.open('beatdrop');
      assert.equal((await beatdrop.presentation()).maximized, true);
      await controller.open('milkdrop');
      view = BrowserWindow.getAllWindows().find((window) =>
        window.getTitle().includes('Visualizer')
      );
      assert(view.isMaximized());
      milkdrop.action('fullscreen');
      await until(() => view.isFullScreen(), 'Maximized fullscreen did not engage');
      await controller.open('beatdrop');
      const maximizedFullscreen = await beatdrop.presentation();
      assert(maximizedFullscreen.fullscreen);
      assert(maximizedFullscreen.maximized);
      await controller.open('milkdrop');
      view = BrowserWindow.getAllWindows().find((window) =>
        window.getTitle().includes('Visualizer')
      );
      assert(view.isFullScreen());
      milkdrop.action('exit-fullscreen');
      await until(() => !view.isFullScreen(), 'Combined fullscreen exit failed');
      assert(view.isMaximized());
      assert(covers >= 2);
      assert(
        coveredTargets.has('milkdrop') && coveredTargets.has('beatdrop'),
        'Last-frame handoff was not exercised in both directions'
      );
      console.log('Last-frame handoffs:', covers);
      assert.equal(nativeBusy(), 0);
      await controller.close();
      controller = null;
      assert.equal(BrowserWindow.getAllWindows().length, 0);
      console.log(
        'PASS native Butterchurn/BeatDrop switching, exclusive helpers, last-frame handoff, normal bounds, fullscreen and maximized restore'
      );
      server.close();
      app.exit(0);
    } catch (error) {
      console.error(error);
      await controller?.close().catch(() => {});
      server?.close();
      app.exit(1);
    }
  });
}
