/* global __dirname, __filename */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const console = require('node:console');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
    env,
    windowsHide: true,
    stdio: 'inherit',
    timeout: 60000
  });
  if (result.error) console.error(result.error);
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow } = require('electron');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-startup-help-'));
  app.setPath('userData', path.join(directory, 'profile'));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 800,
      height: 650,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false, offscreen: true }
    });
    try {
      const root = path.resolve(__dirname, '..');
      const js = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'startupHelpCases.jsx')],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'text' },
        logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      }).outputFiles[0].text;
      const styles = ['appstyles/mainThemes.css', 'style/PageHelp.css']
        .map((file) => fs.readFileSync(path.join(root, 'src/renderer/src', file), 'utf8'))
        .join('\n');
      const file = path.join(directory, 'index.html');
      fs.writeFileSync(
        file,
        '<!doctype html><html><head><style>' +
          styles +
          '</style></head><body><div id="root"></div></body></html>'
      );
      await win.loadFile(file);
      await win.webContents.executeJavaScript(js);
      const results = await win.webContents.executeJavaScript('window.runCases()');
      results.forEach((result) => console.log(result));
      for (const theme of ['basic', 'theme-1']) {
        await win.webContents.executeJavaScript(
          `window.showWelcomePreview(${JSON.stringify(theme)})`
        );
        fs.writeFileSync(
          path.join(directory, theme + '.png'),
          (await win.webContents.capturePage()).toPNG()
        );
      }
      win.setContentSize(460, 600);
      await win.webContents.executeJavaScript('window.showWelcomePreview("theme-1")');
      const layout = await win.webContents.executeJavaScript(
        '(()=>{const d=document.querySelector("dialog");return {scroll:d.scrollWidth,width:d.clientWidth};})()'
      );
      if (layout.scroll > layout.width + 2) throw Error('Narrow welcome overflows horizontally');
      fs.writeFileSync(
        path.join(directory, 'narrow.png'),
        (await win.webContents.capturePage()).toPNG()
      );
      console.log('PASS narrow welcome layout. Previews: ' + directory);
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
}
