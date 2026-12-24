/* global __filename, __dirname */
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
  const { app, BrowserWindow } = require('electron');
  const { buildSync } = require('esbuild');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-playlist-order-'));
  app.setPath('userData', path.join(dir, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    let win;
    try {
      const js = buildSync({
        entryPoints: [path.join(__dirname, 'playlistOrderingCases.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'text' },
        logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      }).outputFiles[0].text;
      const root = path.resolve(__dirname, '../src/renderer/src');
      const css = ['appstyles/mainThemes.css', 'style/InfiniteList.css', 'style/Controls.css']
        .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
        .join('\n');
      const page = path.join(dir, 'index.html');
      fs.writeFileSync(
        page,
        '<!doctype html><html class="basic"><style>' + css + '</style><div id="root"></div>'
      );
      win = new BrowserWindow({
        width: 440,
        height: 680,
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          offscreen: true,
          backgroundThrottling: false
        }
      });
      await win.loadFile(page);
      await win.webContents.executeJavaScript(js);
      (await win.webContents.executeJavaScript('window.runPlaylistCases()')).forEach((line) =>
        console.log(line)
      );
      fs.writeFileSync(
        path.join(dir, 'playlist.png'),
        (await win.webContents.capturePage()).toPNG()
      );
      console.log('Playlist preview: ' + dir);
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      win?.destroy();
      app.quit();
    }
  });
}
