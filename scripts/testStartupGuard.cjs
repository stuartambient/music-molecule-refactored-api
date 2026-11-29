/* global __filename, __dirname */
const process = require('node:process');
const console = require('node:console');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-startup-guard-'));
  try {
    const env = { ...process.env, STARTUP_GUARD_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 60000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-startup-guard-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  const { buildSync } = require('esbuild');
  app.setPath('userData', process.env.STARTUP_GUARD_ROOT);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const html = path.join(process.env.STARTUP_GUARD_ROOT, 'fixture.html');
      fs.writeFileSync(html, '<!doctype html><html><body></body></html>');
      await win.loadFile(html);
      const bundle = buildSync({
        entryPoints: [path.join(__dirname, 'startupGuardCases.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.css': 'empty' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      await win.webContents.executeJavaScript(bundle.outputFiles[0].text);
      const results = await win.webContents.executeJavaScript('window.startupGuardTests');
      results.forEach((result) => console.log(result));
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
