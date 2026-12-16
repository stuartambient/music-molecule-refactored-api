/* Isolated proof of concept: does not load MM preferences, catalog or normal windows. */
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
    env,
    stdio: 'inherit',
    windowsHide: true
  });
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const managed = process.argv.includes('--managed-preview') && typeof process.send === 'function';
  const notifyOwner = (value) => {
    if (managed && process.connected) process.send(value, () => {});
  };
  let managedReady = false,
    managedQuitRequested = false;
  function managedQuit() {
    managedQuitRequested = true;
    if (managedReady) app.quit();
  }
  const { createReceiver, executable } = require('./receiver.cjs');
  const { launchBackend } = require('./backend.cjs');
  const { scanPresets, createPresetController } = require('./presets.cjs');
  const { createMetadataServer } = require(
    app.isPackaged ? './metadata.cjs' : '../../src/main/beatdropPreviewMetadata.cjs'
  );
  const presentationTools = require(
    app.isPackaged ? './presentation.cjs' : '../../src/shared/visualizerPresentation.cjs'
  );
  let initialPresentation;
  try {
    initialPresentation = presentationTools.normalize(
      JSON.parse(process.env.MM_BEATDROP_PRESENTATION || 'null')
    );
  } catch {}
  let firstPainted = false;
  function signalReady() {
    if (managed && managedReady && firstPainted && !managedQuitRequested && win?.isVisible())
      notifyOwner({ type: 'beatdrop-preview-ready', visible: true });
  }
  const engineLifecycleTest = process.argv.includes('--engine-lifecycle-test');
  const curatedTest = process.argv.includes('--curated-presets-test');
  const lifecycleTest = process.argv.includes('--lifecycle-test');
  const smoke = process.argv.includes('--smoke-test') || lifecycleTest,
    presetTest = process.argv.includes('--preset-test'),
    nativeTest = process.argv.includes('--beatdrop-test') || presetTest || engineLifecycleTest || curatedTest;
  const sessionRoot = process.env.MM_BEATDROP_DATA || os.tmpdir();
  fs.mkdirSync(sessionRoot, { recursive: true });
  const profile = fs.mkdtempSync(path.join(sessionRoot, 'music-beatdrop-preview-'));
  app.setPath(
    'userData',
    smoke ? profile : path.join(sessionRoot, 'music-molecule-beatdrop-preview')
  );
  if (!smoke && !app.requestSingleInstanceLock()) {
    if (managed) process.send({ type: 'beatdrop-preview-ready' }, () => app.exit(0));
    else app.exit(0);
    return;
  }
  const focusPreview = () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  };
  if (managed) {
    process.on('message', (message) => {
      if (message?.type === 'beatdrop-preview-focus') focusPreview();
      if (message?.type === 'beatdrop-preview-quit') managedQuit();
      if (
        message?.type === 'beatdrop-preview-capture' &&
        Number.isInteger(message.id) &&
        win &&
        !win.isDestroyed()
      ) {
        void presentationTools
          .capture(win, message.includeImage === true)
          .then((value) => {
            if (process.connected)
              notifyOwner({ type: 'beatdrop-preview-presentation', id: message.id, value });
          })
          .catch(() => {});
      }
    });
    process.on('disconnect', managedQuit);
  }
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) {
      win.restore();
      win.show();
      win.focus();
    }
  });
  let backendDirectory = path.join(
    os.homedir(),
    'Downloads/BeatDrop-1.5-portable/BeatDrop Music Visualizer v1.5'
  );
  const diagnostics =
    process.env.MM_BEATDROP_DATA || path.resolve(__dirname, '../../dist-msix-test/diagnostics');
  let win,
    receiver,
    backend,
    testSender,
    originalConfig,
    configPath,
    timer,
    metadataServer,
    presetController,
    song = { title: '', artist: '', status: 'idle' },
    inFlight = false,
    closing = false,
    hidden = false,
    pendingPaint = 0,
    playbackHeld = false,
    initialFrameNeeded = true,
    readFailed = false;
  let backupPath,
    preparedConfig,
    cleanupPromise,
    restartPromise,
    suspended = false,
    generation = 0,
    allowQuit = false,
    rendererReloads = 0,
    faultError;
  let started = 0,
    received = 0,
    lastFrameHadPixels = false;
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function authorized(event) {
    return (
      win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame
    );
  }
  function updateSong(value) {
    song = value;
    playbackHeld = value.status !== 'playing';
    presetController?.setPlaying(!playbackHeld);
    if (win && !win.isDestroyed()) win.webContents.send('preview-song', { ...song, freeze: playbackHeld });
    if (!playbackHeld) void nextFrame();
  }
  async function nextFrame() {
    if (
      closing ||
      suspended ||
      (playbackHeld && !initialFrameNeeded) ||
      readFailed ||
      inFlight ||
      pendingPaint >= 2 ||
      !win ||
      win.isDestroyed()
    )
      return;
    inFlight = true;
    const frameGeneration = generation;
    try {
      const frame = await receiver.request();
      if (closing || suspended || frameGeneration !== generation || (playbackHeld && !initialFrameNeeded)) return;
      lastFrameHadPixels = !!frame.width;
      if (frame.width) {
        initialFrameNeeded = false;
        received++;
        presetController?.ready();
        if (backend && !hidden && !process.argv.includes('--visible-source-test')) {
          receiver.command('H');
          hidden = true;
        }
      }
      frame.epoch = generation;
      pendingPaint++;
      win.webContents.send('preview-frame', frame);
    } catch (error) {
      if (!closing && frameGeneration === generation) failEngine(error);
    } finally {
      if (frameGeneration === generation || !restartPromise) inFlight = false;
      if (!closing && !restartPromise && lastFrameHadPixels && pendingPaint < 2) void nextFrame();
    }
  }
  function failEngine(error) {
    if (closing) return;
    faultError = error;
    if (!firstPainted) notifyOwner({ type: 'beatdrop-preview-failed', message: error.message });
    readFailed = true;
    lastFrameHadPixels = false;
    clearTimeout(timer);
    presetController?.setActive(false);
    if (win && !win.isDestroyed()) win.webContents.send('preview-frame', { error: error.message });
  }
  async function startEngine() {
    fs.writeFileSync(configPath, preparedConfig);
    backend = launchBackend({
      file: path.join(backendDirectory, 'BeatDrop_x64.exe'),
      directory: backendDirectory,
      backup: backupPath,
      config: configPath,
      onFailure: failEngine
    });
    await backend.ready;
  }
  function restartEngine() {
    if (restartPromise || closing) return restartPromise;
    restartPromise = (async () => {
      readFailed = true;
      generation++;
      clearTimeout(timer);
      presetController?.setActive(false);
      await receiver?.close();
      await backend?.stop();
      if (closing) return;
      await presetController?.reset();
      if (!smoke) await startEngine();
      if (closing) {
        await backend?.stop();
        return;
      }
      receiver = createReceiver(smoke ? 'MMSpoutTest' : 'BeatDrop', backend?.pid || 0, failEngine);
      hidden = false;
      pendingPaint = 0;
      inFlight = false;
      faultError = undefined;
      readFailed = false;
      presetController?.setActive(!suspended);
      initialFrameNeeded = true;
      win.webContents.send('preview-reset');
      void nextFrame();
    })()
      .catch(failEngine)
      .finally(() => {
        restartPromise = null;
      });
    return restartPromise;
  }
  ipcMain.on('preview-restart', (event) => {
    if (authorized(event)) void restartEngine();
  });
  ipcMain.on('preview-ready', (event) => {
    if (authorized(event)) {
      initialFrameNeeded = true;
      win.webContents.send('preview-song', { ...song, freeze: playbackHeld });
      if (presetController) {
        win.webContents.send('preview-preset-catalog', presetController.catalog());
        win.webContents.send('preview-presets', presetController.state());
      }
      pendingPaint = 0;
      if (faultError) {
        failEngine(faultError);
        return;
      }
      if (backend && backend.exitCode !== null) {
        failEngine(new Error('BeatDrop engine has stopped.'));
        return;
      }
      readFailed = false;
      presetController?.setActive(!suspended);
      void nextFrame();
    }
  });
  ipcMain.on('preview-painted', (event, stats) => {
    if (authorized(event) && !closing && !suspended && !readFailed && stats?.epoch === generation) {
      if (lastFrameHadPixels && !firstPainted) {
        firstPainted = true;
        signalReady();
      }
      pendingPaint = Math.max(0, pendingPaint - (stats?.count === 2 ? 2 : 1));
      clearTimeout(timer);
      if (lastFrameHadPixels) void nextFrame();
      else timer = setTimeout(nextFrame, 250);
    }
  });
  ipcMain.on('preview-fullscreen', (event, mode) => {
    if (authorized(event))
      presentationTools.fullscreen(win, mode === 'exit' ? false : !win.isFullScreen());
  });
  ipcMain.on('preview-next', (event) => {
    if (authorized(event)) void presetController?.next().catch(() => {});
  });
  ipcMain.on('preview-select-preset', (event, id) => {
    if (authorized(event) && typeof id === 'string')
      void presetController
        ?.select(id)
        .catch((error) => win.webContents.send('preview-preset-error', error.message));
  });
  ipcMain.on('preview-preset-settings', (event, value) => {
    if (authorized(event) && presetController) {
      try {
        presetController.settings(value || {});
      } catch (error) {
        win.webContents.send('preview-preset-error', error.message);
      }
    }
  });
  ipcMain.on('preview-close', (event) => {
    if (authorized(event)) win.close();
  });
  function cleanup() {
    if (cleanupPromise) return cleanupPromise;
    closing = true;
    generation++;
    cleanupPromise = (async () => {
      clearTimeout(timer);
      metadataServer?.close();
      await restartPromise;
      await presetController?.close();
      await receiver?.close();
      await backend?.stop();
      testSender?.stdin.end('Q\n');
      if (testSender && testSender.exitCode === null)
        await Promise.race([
          new Promise((resolve) => testSender.once('close', resolve)),
          pause(2000)
        ]);
      if (testSender?.exitCode === null) testSender.kill();
      if (originalConfig !== undefined) fs.writeFileSync(configPath, originalConfig);
      const ownedPresets = path.join(profile, 'presets');
      if (presetController && presetController.directory === ownedPresets)
        fs.rmSync(ownedPresets, { recursive: true, force: true });
    })();
    return cleanupPromise;
  }
  app.on('before-quit', (event) => {
    if (allowQuit) return;
    event.preventDefault();
    void cleanup()
      .catch(console.error)
      .finally(() => {
        allowQuit = true;
        app.quit();
      });
  });
  app.on('window-all-closed', () => app.quit());
  process.on('SIGINT', () => app.quit());
  process.on('SIGTERM', () => app.quit());
  app.whenReady().then(async () => {
    try {
      if (managedQuitRequested) {
        app.quit();
        return;
      }
      if (smoke)
        testSender = spawn(executable, ['--test-sender'], {
          windowsHide: true,
          stdio: ['pipe', 'ignore', 'pipe']
        });
      else {
        if (process.env.MM_BEATDROP_BUNDLE)
          backendDirectory = require('./runtime.cjs').prepareRuntime(
            process.env.MM_BEATDROP_BUNDLE,
            path.join(profile, 'engine')
          );
        let presetRoot = path.join(backendDirectory, 'BeatDrop Resources/presets');
        if (presetTest) {
          presetRoot = path.join(profile, 'fixtures');
          fs.mkdirSync(presetRoot);
          for (const [name, color] of [
            ['A Red', '1,0,0'],
            ['B Blue', '0,0,1']
          ])
            fs.writeFileSync(
              path.join(presetRoot, name + '.milk'),
              `MILKDROP_PRESET_VERSION=201
PSVERSION=2
PSVERSION_WARP=2
PSVERSION_COMP=2
[preset00]
fGammaAdj=1
fDecay=0.98
warp_1=\`shader_body {ret=float3(0,0,0);}
comp_1=\`shader_body {ret=float3(${color});}
`
            );
        }
        const catalog = await scanPresets(presetRoot);
        presetController = await createPresetController({
          catalog,
          directory: path.join(profile, 'presets'),
          command: (value) => receiver?.command(value),
          onChange: (value) => {
            if (win && !win.isDestroyed()) win.webContents.send('preview-presets', value);
          }
        });
        // An old guard may still be restoring settings after its Electron parent died.
        const guardDeadline = Date.now() + 8000;
        while (spawnSync(executable, ['--engine-busy'], { windowsHide: true }).status === 1) {
          if (Date.now() > guardDeadline)
            throw new Error('The previous visualizer is still closing. Try again shortly.');
          await pause(200);
        }
        configPath = path.join(backendDirectory, 'beatdrop.ini');
        originalConfig = fs.readFileSync(configPath);
        let config = originalConfig.toString('utf8');
        for (const [key, value] of Object.entries({
          bSpoutOut: 1,
          bShaderPrecachingAtStartup: 0,
          bShowPresetInfo: 0,
          bShowPressF1ForHelp: 0,
          bSongTitleAnims: 0,
          bEnableSongTitlePoll: 0,
          bShowSongTitle: 0,
          bPresetLockOnAtStartup: 1,
          bAutoLockPresetWhenNoMusic: 0,
          bHardCutsDisabled: 1,
          bNeedsShaderReprecacheAtStartup: 0,
          fBlendTimeUser: 2.5,
          szPresetStartup: presetController.slots[0]
        })) {
          const pattern = new RegExp('^' + key + '=.*$', 'm');
          if (pattern.test(config)) config = config.replace(pattern, key + '=' + value);
          else config += `\r\n${key}=${value}\r\n`;
        }
        config = config.replace(
          /^szPresetStartup=.*$/m,
          () => `szPresetStartup=${presetController.slots[0]}`
        );
        if (/^szPresetDir=/m.test(config))
          config = config.replace(
            /^szPresetDir=.*$/m,
            () => `szPresetDir=${presetController.directory}\\`
          );
        else config += `\r\nszPresetDir=${presetController.directory}\\\r\n`;
        preparedConfig = config;
        backupPath = path.join(profile, 'original-beatdrop.ini');
        fs.writeFileSync(backupPath, originalConfig);
        if (managedQuitRequested) {
          app.quit();
          return;
        }
        await startEngine();
        if (managedQuitRequested) {
          app.quit();
          return;
        }
      }
      receiver = createReceiver(smoke ? 'MMSpoutTest' : 'BeatDrop', backend?.pid || 0, failEngine);
      win = new BrowserWindow({
        width: 960,
        height: 640,
        ...initialPresentation?.bounds,
        minWidth: 480,
        minHeight: 360,
        show: false,
        title: 'Music Molecule — BeatDrop embedded preview',
        icon: managed ? process.env.MM_BEATDROP_ICON : undefined,
        autoHideMenuBar: true,
        backgroundColor: '#080d17',
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
          offscreen: smoke || nativeTest
        }
      });
      let stateTimer;
      const publishPresentation = () => {
        if (managed && process.connected && win && !win.isDestroyed())
          notifyOwner({
            type: 'beatdrop-preview-presentation',
            value: { presentation: presentationTools.read(win) }
          });
      };
      for (const event of [
        'move',
        'resize',
        'maximize',
        'unmaximize',
        'enter-full-screen',
        'leave-full-screen'
      ])
        win.on(event, () => {
          clearTimeout(stateTimer);
          stateTimer = setTimeout(publishPresentation, 100);
        });
      win.on('closed', () => clearTimeout(stateTimer));
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.webContents.on('will-navigate', (event) => event.preventDefault());
      win.webContents.setAudioMuted(true);
      win.on('close', (event) => {
        publishPresentation();
        if (!allowQuit && !closing) {
          event.preventDefault();
          app.quit();
        }
      });
      win.on('minimize', () => {
        suspended = true;
        generation++;
        clearTimeout(timer);
        presetController?.setActive(false);
      });
      win.on('restore', () => {
        suspended = false;
        pendingPaint = 0;
        presetController?.setActive(!readFailed);
        if (faultError) failEngine(faultError);
        else if (!playbackHeld) {
          win.webContents.send('preview-reset');
          void nextFrame();
        } else if (initialFrameNeeded) void nextFrame();
      });
      win.webContents.on('render-process-gone', () => {
        readFailed = true;
        presetController?.setActive(false);
        // Reload only the shell; a manual Restart recovers the engine if needed.
        if (!closing && rendererReloads++ === 0)
          void win.loadFile(path.join(__dirname, 'preview.html'));
        else if (!closing) app.quit();
      });
      started = Date.now();
      await win.loadFile(path.join(__dirname, 'preview.html'));
      managedReady = true;
      if (managedQuitRequested) {
        app.quit();
        return;
      }
      if (!smoke && !nativeTest) {
        metadataServer = createMetadataServer({
          address: process.env.MM_BEATDROP_METADATA_ADDRESS,
          onUpdate: updateSong
        });
        presentationTools.apply(win, initialPresentation);
        win.show();
        // A GUI launched by a hidden parent must still become visibly ready.
        if (!win.isVisible()) win.show();
        if (!win.isVisible()) throw new Error('BeatDrop opened but its window could not be shown.');
        win.focus();
        publishPresentation();
        signalReady();
      }
      if (smoke || nativeTest) {
        const deadline = Date.now() + 20000;
        while (Date.now() < deadline && received < 20) await pause(100);
        assert(received >= 20, 'No live shared visuals reached the Electron canvas');
        if (curatedTest) {
          const catalog = presetController.catalog();
          const expected = JSON.parse(fs.readFileSync(path.join(process.env.MM_BEATDROP_BUNDLE, 'PRESET-SELECTION.json'))).presets.length;
          assert.equal(catalog.length, expected, 'Curated catalog must match its selection manifest');
          const report = [];
          const destination = path.join(diagnostics, 'curated-presets');
          fs.mkdirSync(destination, { recursive: true });
          const from = Number(process.env.MM_CURATED_FROM || 0);
          for (const [index, preset] of [...catalog.entries()].slice(from, from + Number(process.env.MM_CURATED_LIMIT || catalog.length))) {
            fs.writeFileSync(path.join(destination, 'current.json'), JSON.stringify({ index, name: preset.name, enginePid: backend.pid }));
            const previousSample = await win.webContents.executeJavaScript(
              "(() => { const c=document.querySelector('canvas'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let lit=0,min=255,max=0,n=0; const values=[]; for(let p=0;p<d.length;p+=196){ for(let k=0;k<3;k++){const v=d[p+k];min=Math.min(min,v);max=Math.max(max,v);values.push(v);} if(d[p]+d[p+1]+d[p+2]>30)lit++;n++; } return {litFraction:lit/n,min,max,values}; })()"
            );
            await presetController.select(preset.id);
            // The native engine blends for 2.5 seconds; inspect the settled result.
            await pause(Number(process.env.MM_CURATED_SETTLE_MS || 12000));
            assert(!readFailed && backend.exitCode === null, 'Native engine failed on ' + preset.name + ': ' + (faultError?.message || 'process exit'));
            const before = await win.webContents.executeJavaScript('window.previewStats.frames');
            const sample = await win.webContents.executeJavaScript(
              "(() => { const c=document.querySelector('canvas'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let lit=0,min=255,max=0,n=0; const values=[]; for(let p=0;p<d.length;p+=196){ for(let k=0;k<3;k++){const v=d[p+k];min=Math.min(min,v);max=Math.max(max,v);values.push(v);} if(d[p]+d[p+1]+d[p+2]>30)lit++;n++; } return {litFraction:lit/n,min,max,values}; })()"
            );
            assert(sample.values.some((value, i) => Math.abs(value - previousSample.values[i]) > 2), 'Native image remained frozen on ' + preset.name);
            await pause(500);
            const after = await win.webContents.executeJavaScript('window.previewStats.frames');
            assert(after > before, 'Shared frames stalled on ' + preset.name);
            fs.writeFileSync(path.join(destination, String(index + 1).padStart(2, '0') + '.png'),
              (await win.webContents.capturePage()).toPNG());
            const entry = { name: preset.name, frames: after - before, litFraction: sample.litFraction,
              min: sample.min, max: sample.max, picture: String(index + 1).padStart(2, '0') + '.png' };
            report.push(entry);
            fs.writeFileSync(path.join(destination, 'results.json'), JSON.stringify(report, null, 2));
            console.log('[curated ' + (index + 1) + '/' + catalog.length + '] ' + preset.name +
              ' | frames ' + entry.frames + ' | lit ' + entry.litFraction.toFixed(3));
          }
          console.log('PASS ' + report.length + ' selected presets rendered; engine and embedded frame delivery remained live.');
          await cleanup();
          win.destroy();
          app.exit(0);
          return;
        }
        if (lifecycleTest || engineLifecycleTest) {
          const frames = () => win.webContents.executeJavaScript('window.previewStats.frames');
          win.minimize();
          await pause(500);
          assert(win.isMinimized(), 'Minimize did not take effect');
          const stoppedAt = await frames();
          await pause(700);
          assert.equal(await frames(), stoppedAt, 'Frames continued while minimized');
          win.restore();
          await pause(900);
          assert((await frames()) > stoppedAt, 'Frames did not resume after restore');
          if (engineLifecycleTest) process.kill(backend.pid);
          else receiver.child.kill();
          const failureDeadline = Date.now() + 5000;
          while (!readFailed && Date.now() < failureDeadline) await pause(100);
          assert(readFailed, 'Engine/receiver exit was not reported');
          assert(
            await win.webContents.executeJavaScript(
              "document.querySelector('#waiting').textContent.includes('Restart')"
            )
          );
          win.minimize();
          await pause(150);
          win.restore();
          await pause(200);
          assert(
            await win.webContents.executeJavaScript(
              "document.querySelector('#waiting').textContent.includes('Restart')"
            ),
            'Recovery message was lost on restore'
          );
          const beforeRestart = await frames();
          await restartEngine();
          const restartDeadline = Date.now() + 15000;
          while (!readFailed && (await frames()) <= beforeRestart && Date.now() < restartDeadline)
            await pause(100);
          assert(
            !readFailed && (await frames()) > beforeRestart,
            'Restart failed to recover frame delivery'
          );
          console.log(
            'PASS minimize holds frames, restore resumes, ' +
              (engineLifecycleTest ? 'BeatDrop engine' : 'receiver') +
              ' crash reports and manual restart recovers'
          );
          win.close();
          return;
        }
        if (presetTest) {
          const red = presetController.catalog().find((p) => p.name === 'A Red'),
            blue = presetController.catalog().find((p) => p.name === 'B Blue');
          async function colorIs(channel) {
            const deadline = Date.now() + 10000;
            let lastPixel;
            while (Date.now() < deadline) {
              const pixel = await win.webContents.executeJavaScript(
                `(()=>{const c=document.querySelector('canvas');return Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data);})()`
              );
              lastPixel = pixel;
              if (pixel[channel] > 200 && pixel[channel === 0 ? 2 : 0] < 40) return;
              await pause(100);
            }
            fs.writeFileSync(
              path.join(diagnostics, 'preset-load-failure.png'),
              (await win.webContents.capturePage()).toPNG()
            );
            throw new Error(
              'Native preset color did not match requested selection: ' + JSON.stringify(lastPixel)
            );
          }
          presetController.settings({ auto: false, seconds: 5 });
          await colorIs(0);
          await pause(2800);
          await presetController.select(blue.id);
          await colorIs(2);
          presetController.setPlaying(true);
          await pause(5500);
          assert.equal(
            presetController.state().selectedId,
            blue.id,
            'Auto-off allowed preset cycling'
          );
          presetController.settings({ auto: true, seconds: 5 });
          const deadline = Date.now() + 8000;
          while (Date.now() < deadline && presetController.state().selectedId !== red.id)
            await pause(100);
          assert.equal(presetController.state().selectedId, red.id);
          await colorIs(0);
          updateSong({ title: 'Pause fixture', artist: '', status: 'paused' });
          await pause(250);
          const heldFrames = await win.webContents.executeJavaScript('window.previewStats.frames');
          const heldReads = received;
          await pause(5500);
          assert.equal(await win.webContents.executeJavaScript('window.previewStats.frames'), heldFrames, 'Paused playback changed the displayed image');
          assert.equal(received, heldReads, 'Paused playback kept reading native frames');
          assert.equal(
            presetController.state().selectedId,
            red.id,
            'Paused playback allowed cycling'
          );
          win.minimize();
          await pause(200);
          win.restore();
          await pause(300);
          assert.equal(await win.webContents.executeJavaScript('window.previewStats.frames'), heldFrames, 'Restore resumed paused visuals');
          assert(await win.webContents.executeJavaScript('document.querySelector("#waiting").hidden'), 'Restore hid the held image behind a connection message');
          await restartEngine();
          const pausedRestartDeadline = Date.now() + 8000;
          while ((await win.webContents.executeJavaScript('window.previewStats.frames')) === heldFrames && Date.now() < pausedRestartDeadline) await pause(100);
          const restartedFrames = await win.webContents.executeJavaScript('window.previewStats.frames');
          assert(restartedFrames > heldFrames, 'Restart while paused did not supply its initial image');
          await pause(500);
          assert.equal(await win.webContents.executeJavaScript('window.previewStats.frames'), restartedFrames, 'Restart resumed paused animation');
          updateSong({ title: 'Pause fixture', artist: '', status: 'playing' });
          await pause(500);
          assert((await win.webContents.executeJavaScript('window.previewStats.frames')) > restartedFrames, 'Resume did not restart visual frames');
          await win.webContents.executeJavaScript(
            `document.querySelector('.presets-controls').open=true;const s=document.querySelector('#preset-search');s.value='Blue';s.dispatchEvent(new Event('input',{bubbles:true}));`
          );
          await pause(300);
          assert(
            (
              await win.webContents.executeJavaScript(
                `Array.from(document.querySelector('#preset-list').options).map(o=>o.textContent)`
              )
            ).some((name) => name.includes('Blue'))
          );
          fs.writeFileSync(
            path.join(diagnostics, 'beatdrop-preset-controls.png'),
            (await win.webContents.capturePage()).toPNG()
          );
          console.log(
            'PASS native named selection, soft transitions, auto-off, timed cycling, pause hold and preset search'
          );
          await cleanup();
          win.destroy();
          app.exit(0);
          return;
        }
        const samplePixels = () =>
          win.webContents.executeJavaScript(
            `(()=>{const c=document.querySelector('canvas'),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const samples=[];for(let p=0;p<data.length;p+=492)samples.push(data[p],data[p+1],data[p+2]);return samples;})()`
          );
        let before = await samplePixels(),
          motion = false;
        const motionDeadline = Date.now() + 12000;
        while (Date.now() < motionDeadline) {
          await pause(600);
          const after = await samplePixels();
          if (
            after.some((value, index) => value > 20 && Math.abs(value - (before[index] || 0)) > 5)
          ) {
            motion = true;
            break;
          }
          before = after;
        }
        assert(
          motion,
          'No changing visuals reached the preview; the actual BeatDrop test requires audible music playing on the captured output device'
        );
        const sourceBefore = await win.webContents.executeJavaScript(
          'window.previewStats.sourceFrame'
        );
        await pause(2500);
        const sourceAfter = await win.webContents.executeJavaScript(
          'window.previewStats.sourceFrame'
        );
        if (sourceBefore || sourceAfter)
          assert(
            sourceAfter > sourceBefore,
            'The source engine stopped rendering after its window was cloaked'
          );
        console.log('Spout source counter', { sourceBefore, sourceAfter });

        if (nativeTest) {
          receiver.command('N');
          await pause(1200);
          assert(backend.exitCode === null, 'Next preset closed the backend');
        }
        win.setContentSize(720, 480);
        await pause(300);
        assert.equal(await win.webContents.executeJavaScript('innerWidth'), 720);
        if (!process.argv.includes('--skip-fullscreen-test')) {
          win.setFullScreen(true);
          await pause(500);
          assert(win.isFullScreen());
          win.setFullScreen(false);
          await pause(500);
        }
        const stats = await win.webContents.executeJavaScript('window.previewStats');
        fs.writeFileSync(
          path.join(
            diagnostics,
            smoke ? 'spout-test-pattern.png' : 'beatdrop-embedded-preview.png'
          ),
          (await win.webContents.capturePage()).toPNG()
        );
        fs.writeFileSync(
          path.join(
            diagnostics,
            smoke ? 'spout-test-pattern.json' : 'beatdrop-embedded-preview.json'
          ),
          JSON.stringify(
            { ...stats, backendHidden: hidden, seconds: (Date.now() - started) / 1000 },
            null,
            2
          )
        );
        console.log(
          'PASS embedded Spout frames, live motion, bounded queue and resize' +
            (process.argv.includes('--skip-fullscreen-test') ? '' : ' and fullscreen'),
          stats
        );
        await cleanup();
        win.destroy();
        app.exit(0);
      }
    } catch (error) {
      console.error(error);
      await cleanup();
      win?.destroy();
      app.exit(1);
    }
  });
}
