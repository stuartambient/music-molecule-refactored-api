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
    const window = new BrowserWindow({ width: 660, height: 500, show: false,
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
      app.exit(0);
    } catch (error) { console.error(error); app.exit(1); }
  });
}
