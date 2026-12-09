/* global __filename, __dirname */
const process = require('node:process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const console = require('node:console');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-scan-progress-'));
  try {
    const env = { ...process.env, SCAN_PROGRESS_TEST_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(
      require('electron'),
      [__filename, ...process.argv.slice(2)],
      {
        env,
        stdio: 'inherit',
        windowsHide: true,
        timeout: 90000
      }
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.SCAN_PROGRESS_TEST_ROOT);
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
        entryPoints: [path.join(__dirname, 'scanProgressCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const html = path.join(process.env.SCAN_PROGRESS_TEST_ROOT, 'fixture.html');
      fs.writeFileSync(html, '<!doctype html><html><body></body></html>');
      await win.loadFile(html);
      await win.webContents.executeJavaScript(
        `document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(bundle.outputFiles.find((file) => file.path.endsWith('.css')).text)}}));`
      );
      await win.webContents.executeJavaScript(
        bundle.outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      for (const result of await win.webContents.executeJavaScript('window.scanProgressTests'))
        console.log(result);
      win.setContentSize(290, 350);
      await win.webContents.executeJavaScript('window.showScanProgressPreview()');
      const compactBounds = await win.webContents.executeJavaScript(`(() => {
        const panel = document.querySelector('.scan-progress');
        const bounds = panel.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, bottom: bounds.bottom,
          width: innerWidth, height: innerHeight, overflow: getComputedStyle(panel).overflowY };
      })()`);
      if (compactBounds.left < 0 || compactBounds.right > compactBounds.width ||
          compactBounds.bottom > compactBounds.height || compactBounds.overflow !== 'auto')
        throw new Error('Scan progress does not fit Compact: ' + JSON.stringify(compactBounds));
      console.log('PASS scan progress fits a 290 × 350 Compact window');
      win.setContentSize(1040, 760);
      const screenshotAt = process.argv.indexOf('--screenshot');
      if (screenshotAt >= 0) {
        const theme = require('esbuild').buildSync({
          entryPoints: [path.join(__dirname, '../src/renderer/src/appstyles/mainThemes.css')],
          bundle: true,
          write: false
        }).outputFiles[0].text;
        await win.webContents.executeJavaScript(
          `document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(theme)}})); document.documentElement.classList.add('basic');`
        );
        await win.webContents.executeJavaScript('window.showScanProgressPreview()');
        fs.writeFileSync(
          process.argv[screenshotAt + 1],
          (await win.webContents.capturePage()).toPNG()
        );
      }

      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
