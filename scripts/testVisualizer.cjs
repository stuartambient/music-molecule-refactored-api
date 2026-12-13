/* global __dirname, __filename */
const fs = require('node:fs');
const { Buffer } = require('node:buffer');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const process = require('node:process');
const console = require('node:console');
if (!process.versions.electron) {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'music-visualizer-'));
  try {
    const env = { ...process.env, VISUALIZER_TEST_ROOT: fixture };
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
    assert.equal(path.dirname(fixture), os.tmpdir());
    assert(path.basename(fixture).startsWith('music-visualizer-'));
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow, protocol } = require('electron');
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'streaming',
      privileges: {
        stream: true,
        standard: true,
        bypassCSP: true,
        supportFetchAPI: true,
        corsEnabled: true
      }
    }
  ]);
  app.setPath('userData', process.env.VISUALIZER_TEST_ROOT);
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 960,
      height: 640,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    win.webContents.setAudioMuted(true);
    try {
      const count = 44100 * 8,
        data = Buffer.alloc(44 + count * 2);
      data.write('RIFF');
      data.writeUInt32LE(data.length - 8, 4);
      data.write('WAVEfmt ', 8);
      data.writeUInt32LE(16, 16);
      data.writeUInt16LE(1, 20);
      data.writeUInt16LE(1, 22);
      data.writeUInt32LE(44100, 24);
      data.writeUInt32LE(88200, 28);
      data.writeUInt16LE(2, 32);
      data.writeUInt16LE(16, 34);
      data.write('data', 36);
      data.writeUInt32LE(count * 2, 40);
      for (let i = 0; i < count; i++)
        data.writeInt16LE(
          Math.round(Math.sin((i * 440 * 2 * Math.PI) / 44100) * 16000),
          44 + i * 2
        );
      const tone = path.join(process.env.VISUALIZER_TEST_ROOT, 'tone.wav');
      fs.writeFileSync(tone, data);
      const html = path.join(process.env.VISUALIZER_TEST_ROOT, 'test.html');
      fs.writeFileSync(html, '<!doctype html><html><body><div id="root"></div></body></html>');
      const { createStreamingHandler } = await import('../src/main/streamingProtocol.js');
      const { streamingUrl } = await import('../src/shared/streamingUrl.js');
      protocol.handle('streaming', createStreamingHandler());
      await win.loadFile(html);
      await win.webContents.executeJavaScript(
        `window.visualizerTone=${JSON.stringify(streamingUrl(tone))}`
      );
      const bundle = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, 'visualizerAudioCases.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' }
      });
      await win.webContents.executeJavaScript(bundle.outputFiles[0].text);
      for (const message of await win.webContents.executeJavaScript('window.visualizerTests'))
        console.log(message);
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win.destroy();
      app.exit(1);
    }
  });
}
