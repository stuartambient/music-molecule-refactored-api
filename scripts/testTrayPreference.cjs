/* global __filename, __dirname */
const process = require('node:process');
const console = require('node:console');
const assert = require('node:assert/strict');
// Isolated renderer test: mock IPC and disposable user data.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'music-tray-preference-ui-'));
  assert.equal(path.dirname(temporaryRoot), os.tmpdir());
  assert.ok(path.basename(temporaryRoot).startsWith('music-tray-preference-ui-'));
  try {
    const env = { ...process.env, TRAY_PREFERENCE_TEST_ROOT: temporaryRoot };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 60000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(temporaryRoot, { recursive: true, force: true });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  const { buildSync } = require('esbuild');
  app.setPath('userData', process.env.TRAY_PREFERENCE_TEST_ROOT);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 800,
      height: 600,
      frame: false,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const result = buildSync({
        entryPoints: [path.join(__dirname, 'trayPreferenceCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.jpg': 'dataurl' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      await win.loadURL('about:blank');
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', {
        enabled: true
      });
      const css = result.outputFiles.find((file) => file.path.endsWith('.css'));
      if (css)
        await win.webContents.executeJavaScript(
          `document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(css.text)}}));`
        );
      await win.webContents.executeJavaScript(
        result.outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      const results = await win.webContents.executeJavaScript('window.trayPreferenceTests');
      results.forEach((result) => console.log(result));
      const at = process.argv.indexOf('--screenshot');
      if (at >= 0)
        fs.writeFileSync(process.argv[at + 1], (await win.webContents.capturePage()).toPNG());
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
