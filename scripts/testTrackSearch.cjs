/* global __filename, __dirname */
const process = require('node:process');
const console = require('node:console');
const { app, BrowserWindow } = require('electron');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = require('node:child_process').spawnSync(
    require('electron'),
    [__filename, ...process.argv.slice(2)],
    { env, stdio: 'inherit', windowsHide: true, timeout: 60000 }
  );
  if (run.error) throw run.error;
  process.exit(run.status ?? 1);
} else {
  const fs = require('node:fs'),
    path = require('node:path'),
    os = require('node:os');
  const { buildSync } = require('esbuild');
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-track-search-ui-'));
  app.setPath('userData', path.join(temporary, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({
      width: 880,
      height: 650,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const css = buildSync({
        stdin: {
          contents:
            "@import './appstyles/mainThemes.css'; @import './style/InfiniteList.css'; @import './style/MediaMenu.css'; @import './style/SearchField.css'; @import './style/CompactLists.css';",
          loader: 'css',
          resolveDir: path.join(__dirname, '../src/renderer/src')
        },
        bundle: true,
        write: false
      }).outputFiles[0].text;
      const bundle = buildSync({
        entryPoints: [path.join(__dirname, 'trackSearchCases.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'empty' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const file = path.join(temporary, 'index.html');
      fs.writeFileSync(
        file,
        '<html><head><style>' +
          css +
          'body{margin:0;font-family:Segoe UI,sans-serif}.search-fixture{height:610px;display:grid;grid-template-columns:1fr;grid-template-rows:0 65px 1fr;background:var(--list-background)}.results{grid-column:1;grid-row:3}.media-menu{grid-column:1;grid-row:2;box-sizing:border-box;padding:8px;margin:0}.track-details{text-decoration:none}' +
          '</style></head><body><div id="root"></div></body></html>'
      );
      await window.loadFile(file);
      await window.webContents.executeJavaScript(bundle.outputFiles[0].text);
      console.log(
        (await window.webContents.executeJavaScript('window.trackSearchTests')).join('\n')
      );
      const at = process.argv.indexOf('--screenshot');
      if (at >= 0) {
        for (const theme of ['basic', 'theme-1']) {
          await window.webContents.executeJavaScript(
            'window.showTrackSearchTheme(' + JSON.stringify(theme) + ')'
          );
          await window.webContents.executeJavaScript(
            'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
          );
          console.log(
            theme,
            await window.webContents.executeJavaScript('window.trackSearchLayout()')
          );
          fs.writeFileSync(
            process.argv[at + 1].replace('.png', '-' + theme + '.png'),
            (await window.webContents.capturePage()).toPNG()
          );
        }
      }
      window.webContents.debugger.attach('1.3');
      for (const width of [290, 440, 720, 1100, 1480]) {
        window.setContentSize(width, 650);
        await window.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
          width,
          height: 650,
          deviceScaleFactor: 1,
          mobile: false
        });
        for (const theme of ['basic', 'theme-1']) {
          for (const docked of [true, false]) {
            console.log(
              await window.webContents.executeJavaScript(
                'window.checkCompactTrackSearch(' +
                  width +
                  ',' +
                  JSON.stringify(theme) +
                  ',' +
                  docked +
                  ')'
              )
            );
          }
        }
      }
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
}
