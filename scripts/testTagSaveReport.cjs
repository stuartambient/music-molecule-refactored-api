/* global process, __filename, __dirname, console */
// Run with node scripts/testTagSaveReport.cjs. Uses a hidden, isolated Electron window.
const { app, BrowserWindow } = require('electron');

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
    env,
    stdio: 'inherit',
    windowsHide: true
  });
  if (result.error) console.error(result.error);
  process.exit(result.status ?? 1);
} else {
  const { buildSync } = require('esbuild');
  const { join } = require('node:path');
  const { mkdtempSync, writeFileSync } = require('node:fs');
  const { tmpdir } = require('node:os');
  app.setPath('userData', mkdtempSync(join(tmpdir(), 'music-tag-save-report-')));
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({
      width: 1100,
      height: 720,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const result = buildSync({
        entryPoints: [join(__dirname, 'tagSaveReportCases.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.css': 'text' },
        logOverride: { 'ignored-bare-import': 'silent' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const fixtureHtml = join(app.getPath('userData'), 'lifecycle.html');
      writeFileSync(fixtureHtml, '<!doctype html><html><body></body></html>');
      await window.loadFile(fixtureHtml);
      await window.webContents.executeJavaScript(result.outputFiles[0].text);
      const results = await window.webContents.executeJavaScript('window.tagSaveReportTests');
      results.forEach((result) => console.log(result));
      for (const width of [1100, 620]) {
        window.setSize(width, 760);
        console.log(
          'PASS backup panel layout',
          await window.webContents.executeJavaScript('window.checkRepairBackupLayout()')
        );
      }
      window.setSize(1100, 720);
      if (process.argv.includes('--preview')) {
        for (const theme of ['light', 'dark']) {
          console.log(
            await window.webContents.executeJavaScript(`window.previewTagSaveStatus('${theme}')`)
          );
          await new Promise((resolve) => setTimeout(resolve, 200));
          const image = await window.webContents.capturePage();
          const file = join(app.getPath('userData'), `tag-save-${theme}.png`);
          writeFileSync(file, image.toPNG());
          console.log(file);
        }
      }
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
}
