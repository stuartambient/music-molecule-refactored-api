/* global __dirname, __filename */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const console = require('node:console');
const assert = require('node:assert/strict');
const { setTimeout } = require('node:timers');
if (!process.versions.electron) {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'music-nebula-'));
  try {
    const env = { ...process.env, NEBULA_TEST_ROOT: fixture };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 60000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    if (result.status === 0)
      assert(
        fs.existsSync(path.join(fixture, 'complete')),
        'Renderer exited before completing its checks'
      );
  } finally {
    assert.equal(path.dirname(fixture), os.tmpdir());
    assert(path.basename(fixture).startsWith('music-nebula-'));
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.NEBULA_TEST_ROOT);
  app.on('window-all-closed', () => {});
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  app.whenReady().then(async () => {
    let win;
    try {
      const bundle = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, '../src/renderer/src/visualizer.jsx')],
        bundle: true,
        write: false,
        outfile: 'test.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' }
      });
      const js = bundle.outputFiles.find((file) => file.path.endsWith('.js')).text;
      const css = bundle.outputFiles.find((file) => file.path.endsWith('.css')).text;
      const html = path.join(process.env.NEBULA_TEST_ROOT, 'test.html');
      fs.writeFileSync(html, '<!doctype html><html><body><div id="root"></div></body></html>');
      async function create(noWebGL = false) {
        const window = new BrowserWindow({
          width: 960,
          height: 640,
          show: false,
          webPreferences: { sandbox: true, backgroundThrottling: false }
        });
        window.webContents.on('console-message', (event) => {
          if (event.message.includes('Error')) console.log(event.message);
        });
        await window.loadFile(html);
        await window.webContents.executeJavaScript(`
          document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(css)}}));
          window.visualizerApi={getVisualizerState:async()=>({title:'Nebula test',artist:'Generated signal',playing:true,source:'mpv',available:true,level:.25,peak:.6}),on:(_name,callback)=>{window.visualizerReceive=callback;return()=>{};},visualizerAction:()=>{}};
          if(${noWebGL}) {const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl') ? null : original.call(this,type,...args);};}
          void 0;
        `);
        await window.webContents.executeJavaScript(js + '\nvoid 0;');
        return window;
      }
      async function until(expression, message) {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          if (await win.webContents.executeJavaScript(expression)) return;
          await wait(60);
        }
        throw new Error(message);
      }
      async function select(style) {
        await win.webContents.executeJavaScript(
          `(() => {const select=document.querySelector('select');select.value=${JSON.stringify(style)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`
        );
        await until(
          `document.querySelector('canvas').dataset.visualStyle===${JSON.stringify(style)} && document.querySelector('canvas').width>300 && !document.querySelector('.search-loading')`,
          `${style} did not render`
        );
      }
      win = await create();
      await until(
        `document.querySelector('canvas')?.dataset.visualStyle==='nebula' && document.querySelector('canvas').width>300 && !document.querySelector('.search-loading')`,
        'Nebula did not initialize'
      );
      await wait(400);
      assert.equal(
        await win.webContents.executeJavaScript(
          `document.querySelector('.visualizer-render-error')?.textContent || ''`
        ),
        ''
      );
      const image = await win.webContents.capturePage({ x: 180, y: 80, width: 600, height: 360 });
      const bitmap = image.toBitmap();
      let colored = 0;
      for (let index = 0; index < bitmap.length; index += 4)
        if (bitmap[index] > 35 || bitmap[index + 1] > 35 || bitmap[index + 2] > 35) colored++;
      assert(colored > 2500, 'Nebula canvas was blank or too faint');
      await win.webContents.executeJavaScript(
        `void(window.oldGL=document.querySelector('canvas').getContext('webgl2'));`
      );
      await select('flow');
      await wait(80);
      assert(
        await win.webContents.executeJavaScript('window.oldGL.isContextLost()'),
        'Switching to Flow leaked the previous WebGL context'
      );
      await select('nebula');
      await win.webContents.executeJavaScript(
        `window.visualizerReceive({title:'Paused track',artist:'Test artist',playing:false,source:'mpv',available:true,level:0,peak:0});`
      );
      await until(
        `document.querySelector('.visualizer-status').textContent.includes('Paused') && document.querySelector('h1').textContent==='Paused track'`,
        'Pause or track metadata did not reach Nebula'
      );
      await win.webContents.executeJavaScript(
        `document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();`
      );
      await until(
        `document.querySelector('select').value==='flow' && document.querySelector('canvas').width>300 && document.querySelector('.visualizer-render-error')?.textContent.includes('Showing Flow')`,
        'Lost context did not fall back to Flow'
      );
      win.destroy();
      win = await create(true);
      await until(
        `document.querySelector('select')?.value==='flow' && document.querySelector('canvas').width>300 && document.querySelector('.visualizer-render-error')?.textContent.includes('Showing Flow')`,
        'Unavailable WebGL did not fall back to Flow'
      );
      win.destroy();
      console.log(
        'PASS Nebula renders a visible Three.js cloud and switches to/from Flow without retaining its WebGL context'
      );
      console.log(
        'PASS Nebula receives pause/metadata and falls back to Flow on unavailable or lost WebGL'
      );
      fs.writeFileSync(path.join(process.env.NEBULA_TEST_ROOT, 'complete'), 'passed');
      app.exit(0);
    } catch (error) {
      console.error(error);
      if (win && !win.isDestroyed()) win.destroy();
      app.exit(1);
    }
  });
}
