/* global __filename,__dirname,setTimeout */
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  process = require('node:process'),
  console = require('node:console');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = require('node:child_process').spawnSync(require('electron'), [__filename], {
    env,
    windowsHide: true,
    stdio: 'inherit',
    timeout: 60000
  });
  if (r.error) throw r.error;
  process.exitCode = r.status ?? 1;
} else {
  const { app, BrowserWindow } = require('electron'),
    { buildSync } = require('esbuild');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-list-layout-'));
  app.setPath('userData', path.join(dir, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    let win;
    try {
      const root = path.resolve(__dirname, '../src/renderer/src');
      const js = buildSync({
        entryPoints: [path.join(__dirname, 'listLayoutCases.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'text' },
        logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      }).outputFiles[0].text;
      const css = [
        'appstyles/mainThemes.css',
        'style/InfiniteList.css',
        'style/MainNav.css',
        'style/Player.css',
        'style/HelpButton.css'
      ]
        .filter((file) => fs.existsSync(path.join(root, file)))
        .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
        .join('\n');
      const html = path.join(dir, 'index.html');
      fs.writeFileSync(
        html,
        '<!doctype html><style>body{margin:0} *{box-sizing:border-box} a{text-decoration:none} .layout-fixture{display:grid;grid-template-columns:1fr;grid-template-rows:32px 1fr;width:100vw;height:100vh;overflow:hidden} .track-details .track-field-value{max-width:100%} ' +
          css +
          '</style><div id="root"></div>'
      );
      win = new BrowserWindow({
        width: 1620,
        height: 620,
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          offscreen: true,
          backgroundThrottling: false
        }
      });
      await win.loadFile(html);
      await win.webContents.executeJavaScript(js);
      (await win.webContents.executeJavaScript('window.runListLayoutCases()')).forEach((v) =>
        console.log(v)
      );
      for (const width of [720, 1550]) {
        await win.webContents.executeJavaScript('window.showListLayout(' + width + ',"basic")');
        await new Promise((r) => setTimeout(r, 100));
        fs.writeFileSync(
          path.join(dir, width + '.png'),
          (await win.webContents.capturePage()).toPNG()
        );
      }
      console.log('List layout previews: ' + dir);
    } catch (e) {
      console.error(e);
      process.exitCode = 1;
    } finally {
      win?.destroy();
      app.quit();
    }
  });
}
