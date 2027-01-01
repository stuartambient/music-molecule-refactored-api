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
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'music-genre-search-ui-'));
  assert.equal(path.dirname(temporaryRoot), os.tmpdir());
  assert.ok(path.basename(temporaryRoot).startsWith('music-genre-search-ui-'));
  try {
    const env = { ...process.env, GENRE_SEARCH_TEST_ROOT: temporaryRoot };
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
  app.setPath('userData', process.env.GENRE_SEARCH_TEST_ROOT);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 1040,
      height: 760,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const result = buildSync({
        entryPoints: [path.join(__dirname, 'genreSearchCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.jpg': 'dataurl' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const theme = buildSync({
        entryPoints: [path.join(__dirname, '../src/renderer/src/appstyles/mainThemes.css')],
        bundle: true,
        write: false
      });
      // Also compile the real Covers view, including its chooser/menu integration.
      buildSync({
        entryPoints: [path.join(__dirname, '../src/renderer/src/components/InfiniteList.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        jsx: 'automatic',
        loader: { '.css': 'empty', '.jpg': 'dataurl' }
      });
      await win.loadURL('about:blank');
      const css =
        theme.outputFiles[0].text +
        result.outputFiles.find((file) => file.path.endsWith('.css')).text +
        'body { font-family: system-ui; background: var(--ui-surface); }';
      await win.webContents.executeJavaScript(
        `document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(css)} }));`
      );
      await win.webContents.executeJavaScript(
        result.outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      const results = await win.webContents.executeJavaScript('window.genreTests');
      results.forEach((result) => console.log(result));
      for (const width of [660, 800, 1280]) {
        win.setContentSize(width, 760);
        for (const theme of ['basic', 'theme-1', 'theme-2'])
          assert.equal(
            await win.webContents.executeJavaScript(
              'window.checkCoversEqualizer(' + JSON.stringify(theme) + ')'
            ),
            true
          );
      }
      console.log(
        'PASS Covers EQ opens shared controls, follows enabled state, and fits between search and Gapless at 660/800/1280px across themes'
      );
      win.setContentSize(1040, 760);
      const at = process.argv.indexOf('--screenshot');
      if (at >= 0) {
        const output = process.argv[at + 1];
        for (const themeName of ['basic', 'theme-1']) {
          await win.webContents.executeJavaScript(
            `window.showGenreTheme(${JSON.stringify(themeName)}).then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));`
          );
          const screenshot = await win.webContents.capturePage();
          fs.writeFileSync(output.replace('.png', `-${themeName}.png`), screenshot.toPNG());
        }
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
