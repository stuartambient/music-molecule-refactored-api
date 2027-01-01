/* global __filename, __dirname */
const process = require('node:process'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  console = require('node:console');
if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-embedded-eq-'));
  try {
    const env = { ...process.env, MM_INLINE_EQ: profile };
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
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.MM_INLINE_EQ);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 300,
      height: 628,
      useContentSize: true,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const build = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'embeddedEqualizerCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'fixture.js',
        format: 'iife',
        platform: 'browser',
        loader: { '.jpg': 'dataurl' },
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const file = path.join(process.env.MM_INLINE_EQ, 'fixture.html');
      fs.writeFileSync(file, '<!doctype html><html><body><div id="root"></div></body></html>');
      await win.loadFile(file);
      await win.webContents.executeJavaScript(
        'document.head.append(Object.assign(document.createElement("style"),{textContent:' +
          JSON.stringify(build.outputFiles.find((f) => f.path.endsWith('.css')).text) +
          '}));void 0'
      );
      await win.webContents.executeJavaScript(
        build.outputFiles.find((f) => f.path.endsWith('.js')).text
      );
      await win.webContents.executeJavaScript('window.prepareEmbeddedEq({compact:true})');
      await win.webContents.executeJavaScript('window.checkEmbeddedEqFit(true)');
      await win.webContents.executeJavaScript('window.runEmbeddedEqBehavior()');
      for (const [name, width, height, view] of [
        ['compact', 290, 550, { compact: true }],
        ['compact-light', 290, 550, { compact: true, theme: 'theme-1' }]
      ]) {
        win.setContentSize(width, height);
        await win.webContents.executeJavaScript(
          'window.prepareEmbeddedEq(' + JSON.stringify(view) + ')'
        );
        await win.webContents.executeJavaScript(
          'window.checkEmbeddedEqFit(' + !!view.compact + ')'
        );
        await win.webContents.executeJavaScript(
          'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
        );
        fs.writeFileSync(
          path.join(os.tmpdir(), 'mm-eq-' + name + '.png'),
          (await win.webContents.capturePage()).toPNG()
        );
      }
      win.setContentSize(660, 700);
      await win.webContents.executeJavaScript('window.checkActualEqApp()');
      const nativeSource = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, '../src/main/windowPresentation.js')],
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs'
      }).outputFiles[0].text;
      const nativeModule = { exports: {} };
      new Function('module', 'exports', 'require', nativeSource)(
        nativeModule,
        nativeModule.exports,
        require
      );
      const presentation = nativeModule.exports.createWindowPresentation(() => win);
      presentation.setMode('mini');
      const before = win.getBounds();
      presentation.setMode('mini-equalizer');
      const after = win.getBounds();
      if (
        after.width !== 290 ||
        after.height !== 550 ||
        after.x !== before.x ||
        after.y !== before.y
      )
        throw Error('Native Compact EQ moved or resized the player incorrectly');
      presentation.setMode('mini');
      if (JSON.stringify(win.getBounds()) !== JSON.stringify(before))
        throw Error('Native Compact EQ did not restore its original bounds');
      console.log(
        'PASS native Compact window extends downward and restores exactly, without changing width or position'
      );
      console.log(
        'PASS actual App fixed attached EQ requests, unchanged regular/Lists modes and Compact transitions'
      );
      console.log(
        'PASS embedded EQ placement and controls in Compact, light/dark fit, icon toggle, closing preserves EQ and pending edits, named presets, no separate window or playback change'
      );
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
