/* global __filename, __dirname */
const process = require('node:process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const console = require('node:console');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-editor-grid-load-'));
  try {
    const env = { ...process.env, EDITOR_GRID_LOAD_TEST_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 90000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.EDITOR_GRID_LOAD_TEST_ROOT);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 1040,
      height: 760,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const bundle = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'editorGridLoadCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const html = path.join(process.env.EDITOR_GRID_LOAD_TEST_ROOT, 'fixture.html');
      fs.writeFileSync(html, '<!doctype html><html><body></body></html>');
      await win.loadFile(html);
      await win.webContents.executeJavaScript(
        `document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(bundle.outputFiles.find((file) => file.path.endsWith('.css')).text)}}));`
      );
      await win.webContents.executeJavaScript(
        bundle.outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      for (const result of await win.webContents.executeJavaScript('window.editorGridLoadTests'))
        console.log(result);
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
