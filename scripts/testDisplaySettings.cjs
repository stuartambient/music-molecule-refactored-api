const { app, BrowserWindow } = require('electron');
if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename], { env, stdio: 'inherit', windowsHide: true });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
} else {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-display-settings-'));
  app.setPath('userData', path.join(directory, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({ width: 660, height: 500, show: false, frame: false, transparent: true,
      x: -10000, y: -10000, skipTaskbar: true,
      webPreferences: { sandbox: true, backgroundThrottling: false } });
    try {
      const bundle = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'displayPreferenceCases.jsx')],
        bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
        loader: { '.css': 'text' }, logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const file = path.join(directory, 'index.html');
      fs.writeFileSync(file, '<!doctype html><html><body><div id="root"></div></body></html>');
      await window.loadFile(file);
      await window.webContents.executeJavaScript(bundle.outputFiles[0].text);
      console.log('Display settings UI:', await window.webContents.executeJavaScript('window.runCases()'));
      const assert = require('node:assert/strict');
      const presentationFile = path.join(directory, 'presentation.cjs');
      require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, '../src/main/windowPresentation.js')],
        bundle: true, platform: 'node', format: 'cjs', outfile: presentationFile
      });
      let preferences = {};
      const presentation = require(presentationFile).createWindowPresentation(() => window, () => preferences);
      let competingWindow;
      const readOrder = process.platform === 'win32' ? require('./nativeWindowOrder.cjs') : null;
      if (readOrder) {
        competingWindow = new BrowserWindow({
          x: -12000, y: -12000, width: 100, height: 100, frame: false, show: false, skipTaskbar: true
        });
        await competingWindow.loadURL('about:blank');
        competingWindow.showInactive();
        window.showInactive();
        window.setAlwaysOnTop(true, 'floating');
        competingWindow.moveTop();
        console.log('Legacy floating level actual Windows order:', readOrder(window, competingWindow));
      }
      for (const mode of ['default', 'player-library', 'player', 'mini', 'mini-expanded']) {
        presentation.setMode(mode);
        assert.equal(window.isAlwaysOnTop(), false, mode + ' defaults off');
        const before = window.getBounds();
        preferences = { mainWindowAlwaysOnTop: true };
        presentation.refreshAlwaysOnTop();
        assert.equal(window.isAlwaysOnTop(), true, mode + ' enables native pin');
        assert.deepEqual(window.getBounds(), before, mode + ' pin keeps bounds');
        if (readOrder) {
          competingWindow.moveTop();
          const order = readOrder(window, competingWindow);
          assert.ok(order.topmost && order.mainRank >= 0 && order.mainRank < order.otherRank,
            mode + ' must actually stay above an ordinary window: ' + JSON.stringify(order));
        }
        preferences = { mainWindowAlwaysOnTop: false };
        presentation.refreshAlwaysOnTop();
        assert.equal(window.isAlwaysOnTop(), false, mode + ' disables native pin');
        assert.deepEqual(window.getBounds(), before, mode + ' unpin keeps bounds');
        if (readOrder) {
          competingWindow.moveTop();
          const order = readOrder(window, competingWindow);
          assert.ok(!order.topmost && order.otherRank >= 0 && order.otherRank < order.mainRank,
            mode + ' must allow ordinary windows above when disabled: ' + JSON.stringify(order));
        }
      }
      console.log('Native always-on-top: 5 regular/compact modes passed.');
      const managerFile = path.join(directory, 'window-manager.cjs');
      await require('esbuild').build({
        entryPoints: [path.join(__dirname, '../src/main/windowManager.js')],
        bundle: true, platform: 'node', format: 'cjs', outfile: managerFile,
        external: ['electron'],
        define: { 'import.meta.url': JSON.stringify(require('node:url').pathToFileURL(managerFile).href) },
        plugins: [{
          name: 'no-editor-document-needed-for-native-stacking-check',
          setup(build) {
            build.onLoad({ filter: /rendererLocation\.js$/ }, () => ({
              contents: "export const rendererEntryUrl = name => 'https://fixture.invalid/' + name; export const loadWindowRenderer = () => Promise.resolve();",
              loader: 'js'
            }));
          }
        }]
      });
      const manager = require(managerFile).createWindowManager({
        getMainWindow: () => window,
        getThemePreferences: () => ({ theme: 'dark', mainTheme: 'basic', editorTheme: 'follow' })
      });
      window.on('always-on-top-changed', manager.refreshChildAlwaysOnTop);
      const openChild = (name, preload, layout, role) => {
        manager.createOrUpdateChildWindow(name, 'fixture', {
          width: 580, height: 550, show: false, preload, layout, role, resizable: true
        });
        return manager.getWindow(name);
      };
      const grid = openChild('grid', 'metadataEditing', 'grid');
      const card = openChild('card', 'metadataEditing', 'track-card');
      const search = openChild('search', 'coverSearchAlt');
      const tagSearch = openChild('tag-search', 'coverSearchAlt', undefined, 'tag-cover');
      const children = [grid, card, search, tagSearch];
      for (const child of children) {
        assert.equal(child.isAlwaysOnTop(), false);
        assert.equal(child.getParentWindow(), null);
        assert.equal(child.isModal(), false);
      }
      preferences = { mainWindowAlwaysOnTop: true };
      presentation.refreshAlwaysOnTop();
      for (const child of children) assert.equal(child.isAlwaysOnTop(), true);
      const laterCard = openChild('later-card', 'metadataEditing', 'track-card');
      assert.equal(laterCard.isAlwaysOnTop(), true);
      children.push(laterCard);
      preferences = { mainWindowAlwaysOnTop: false };
      presentation.refreshAlwaysOnTop();
      for (const child of children) assert.equal(child.isAlwaysOnTop(), false);
      if (readOrder) {
        preferences = { mainWindowAlwaysOnTop: true };
        presentation.refreshAlwaysOnTop();
        for (const child of children) {
          child.setPosition(-15000, -15000);
          child.showInactive();
          manager.refreshChildAlwaysOnTop();
          const order = readOrder(child, window);
          assert.ok(order.topmost && order.mainRank >= 0 && order.mainRank < order.otherRank,
            'Editor/cover search must actually be above the pinned player: ' + JSON.stringify(order));
        }
      }
      children.forEach(child => child.destroy());
      if (readOrder) {
        competingWindow.moveTop();
        const order = readOrder(window, competingWindow);
        assert.ok(order.topmost && order.mainRank >= 0 && order.mainRank < order.otherRank,
          'Closing editors must leave the player above ordinary windows: ' + JSON.stringify(order));
      }
      competingWindow?.destroy();
      console.log('Native editor stacking: grid, individual forms and artwork search follow live on/off changes.');
      app.exit(0);
    } catch (error) { console.error(error); app.exit(1); }
  });
}
