// Opt-in integration check: actual Electron menu and owned BeatDrop preview, no catalog.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename], {
    env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 60000
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const { app, Menu } = require('electron');
  const {
    createBeatdropPreviewLauncher,
    visualizerMenu
  } = require('../../src/main/beatdropPreviewLauncher.cjs');
  const { executable } = require('./receiver.cjs');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-beatdrop-menu-'));
  app.setPath('userData', profile);
  const config = path.join(
    os.homedir(),
    'Downloads/BeatDrop-1.5-portable/BeatDrop Music Visualizer v1.5/beatdrop.ini'
  );
  const original = fs.readFileSync(config);
  let preview,
    failure,
    styles = 0;
  const launchOptions = {
    enabled: true,
    entry: path.join(__dirname, 'main.cjs'),
    ...(process.env.MM_TEST_BUNDLE
      ? {
          bundle: process.env.MM_TEST_BUNDLE,
          dataDirectory: path.join(profile, 'preview-sessions')
        }
      : {})
  };
  app.whenReady().then(async () => {
    try {
      preview = createBeatdropPreviewLauncher({
        ...launchOptions
      });
      const menu = Menu.buildFromTemplate([
        visualizerMenu({
          visualizer: {
            open: async () => {
              styles++;
            }
          },
          beatdrop: preview,
          beatdropEnabled: true,
          showError: (_title, message) => {
            failure = new Error(message);
          }
        })
      ]);
      const entries = menu.items[0].submenu.items;
      entries[0].click();
      assert.equal(styles, 1);
      entries[1].click();
      await preview.open();
      if (failure) throw failure;
      await preview.open(); // Real IPC focus path; no second engine launch.
      await preview.close();
      assert.deepEqual(fs.readFileSync(config), original, 'Portable settings were not restored');
      assert.equal(
        spawnSync(executable, ['--engine-busy'], { windowsHide: true }).status,
        0,
        'Owned engine guard remained after MM close'
      );
      let ownedChild;
      const captureSpawn = (...args) => {
        ownedChild = require('node:child_process').spawn(...args);
        return ownedChild;
      };
      preview = createBeatdropPreviewLauncher({
        ...launchOptions,
        spawnChild: captureSpawn
      });
      await preview.open();
      const disconnected = new Promise((resolve) => ownedChild.once('exit', resolve));
      ownedChild.disconnect();
      await disconnected;
      await preview.close();
      assert.deepEqual(
        fs.readFileSync(config),
        original,
        'Lost owner connection did not restore settings'
      );
      preview = createBeatdropPreviewLauncher({
        ...launchOptions
      });
      const cancelled = assert.rejects(preview.open(), /could not open/);
      await preview.close();
      await cancelled;
      assert.deepEqual(fs.readFileSync(config), original, 'Cancelled startup changed settings');
      console.log(
        'PASS native menu, repeat-open focus, clean close, owner disconnect and cancelled startup; original settings restored'
      );
      app.exit(0);
    } catch (error) {
      console.error(error);
      await preview?.close();
      app.exit(1);
    }
  });
}
