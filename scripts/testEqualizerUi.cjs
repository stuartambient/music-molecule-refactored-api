/* global __filename, __dirname */
const process = require('node:process'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  console = require('node:console');
if (!process.versions.electron) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-equalizer-ui-'));
  try {
    const env = { ...process.env, MM_EQUALIZER_UI: temporary };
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
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.MM_EQUALIZER_UI);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const window = new BrowserWindow({
      width: 480,
      height: 332,
      useContentSize: true,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const result = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'equalizerCases.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      const html = path.join(process.env.MM_EQUALIZER_UI, 'fixture.html');
      fs.writeFileSync(html, '<!doctype html><html><body><div id="root"></div></body></html>');
      await window.loadFile(html);
      await window.webContents.executeJavaScript(
        'document.head.append(Object.assign(document.createElement("style"),{textContent:' +
          JSON.stringify(result.outputFiles.find((file) => file.path.endsWith('.css')).text) +
          '}));void 0'
      );
      await window.webContents.executeJavaScript(
        result.outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      for (const line of await window.webContents.executeJavaScript('window.equalizerTests'))
        console.log(line);
      fs.writeFileSync(
        path.join(os.tmpdir(), 'mm-equalizer-preview.png'),
        (await window.webContents.capturePage()).toPNG()
      );
      window.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      window.destroy();
      app.exit(1);
    }
  });
}
