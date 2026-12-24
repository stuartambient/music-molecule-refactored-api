/* global __dirname, __filename */
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  process = require('node:process'),
  console = require('node:console');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
    env,
    windowsHide: true,
    stdio: 'inherit',
    timeout: 60000
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const { buildSync } = require('esbuild');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-player-visualizer-'));
  app.setPath('userData', path.join(dir, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    let win,
      visualWindow,
      opens = 0,
      windows = 0,
      fail = false;
    const { createVisualizerSwitch } = require('../src/main/visualizerSwitch.cjs');
    const coordinator = createVisualizerSwitch({
      milkdrop: {
        isOpen: () => !!visualWindow && !visualWindow.isDestroyed(),
        async open() {
          if (fail) {
            fail = false;
            throw Error('Simulated visualizer launch failure');
          }
          opens++;
          if (!visualWindow) {
            visualWindow = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
            windows++;
          }
        },
        async stop() {
          visualWindow?.destroy();
          visualWindow = null;
        },
        async close() {
          visualWindow?.destroy();
          visualWindow = null;
        }
      },
      beatdrop: { isOpen: () => false, async stop() {}, async close() {} }
    });
    try {
      ipcMain.handle('toggle-butterchurn', async () => {
        await coordinator.toggle('milkdrop');
        return !!visualWindow && !visualWindow.isDestroyed();
      });
      ipcMain.handle('test-shortcut-stats', () => ({ opens, windows }));
      ipcMain.handle('test-shortcut-fail', () => {
        fail = true;
      });
      const root = path.resolve(__dirname, '..');
      const preload = path.join(dir, 'preload.cjs');
      buildSync({
        stdin: {
          contents:
            'import {contextBridge,ipcRenderer} from "electron";import {createBridge} from ' +
            JSON.stringify(path.join(root, 'src/preload/createBridge.js').replaceAll('\\', '/')) +
            ';contextBridge.exposeInMainWorld("ipcApi",createBridge(ipcRenderer,"main"));contextBridge.exposeInMainWorld("testApi",{stats:()=>ipcRenderer.invoke("test-shortcut-stats"),failNext:()=>ipcRenderer.invoke("test-shortcut-fail")});',
          resolveDir: root
        },
        outfile: preload,
        bundle: true,
        platform: 'node',
        format: 'cjs',
        external: ['electron']
      });
      const js = buildSync({
        entryPoints: [path.join(__dirname, 'playerVisualizerShortcutCases.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'text' },
        logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      }).outputFiles[0].text;
      const styles = [
        'appstyles/mainThemes.css',
        'style/Player.css',
        'style/Extras.css',
        'style/PageHelp.css'
      ]
        .map((file) => fs.readFileSync(path.join(root, 'src/renderer/src', file), 'utf8'))
        .join('\n');
      const page = path.join(dir, 'index.html');
      fs.writeFileSync(page, '<!doctype html><style>' + styles + '</style><div id="root"></div>');
      win = new BrowserWindow({
        width: 340,
        height: 280,
        show: false,
        webPreferences: {
          preload,
          sandbox: true,
          contextIsolation: true,
          offscreen: true,
          backgroundThrottling: false
        }
      });
      await win.loadFile(page);
      await win.webContents.executeJavaScript(js);
      const results = await win.webContents.executeJavaScript('window.runShortcutCases()');
      results.forEach((value) => console.log(value));
      for (const theme of ['basic', 'theme-1']) {
        await win.webContents.executeJavaScript(
          'window.showShortcutPreview({mainTheme:' + JSON.stringify(theme) + '})'
        );
        fs.writeFileSync(
          path.join(dir, theme + '.png'),
          (await win.webContents.capturePage()).toPNG()
        );
      }
      console.log('Shortcut previews: ' + dir);
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      await coordinator.close();
      win?.destroy();
      app.quit();
    }
  });
}
