/* global __dirname, __filename */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const process = require('node:process');
const console = require('node:console');
const assert = require('node:assert/strict');
const { setTimeout } = require('node:timers');
if (!process.versions.electron) {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'music-milkdrop-'));
  try {
    const env = { ...process.env, MILKDROP_TEST_ROOT: fixture };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 480000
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
    assert(path.basename(fixture).startsWith('music-milkdrop-'));
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.MILKDROP_TEST_ROOT);
  app.on('window-all-closed', () => {});
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  app.whenReady().then(async () => {
    let win;
    try {
      const fixture = process.env.MILKDROP_TEST_ROOT;
      const bundle = require('esbuild').buildSync({
        entryPoints: [path.join(__dirname, '../src/renderer/src/visualizer.jsx')],
        bundle: true,
        write: false,
        outfile: 'visualizer.js',
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' }
      });
      for (const file of bundle.outputFiles)
        fs.writeFileSync(path.join(fixture, path.basename(file.path)), file.contents);
      const csp = fs
        .readFileSync(path.join(__dirname, '../src/renderer/visualizer.html'), 'utf8')
        .match(/content="([^"]+)"/)[1];
      fs.writeFileSync(
        path.join(fixture, 'test.html'),
        `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}"><link rel="stylesheet" href="./visualizer.css"></head><body><div id="root"></div><script src="./fixture.js"></script><script src="./visualizer.js"></script></body></html>`
      );
      fs.writeFileSync(
        path.join(fixture, 'fixture.js'),
        `
    window.policyFailures=[];window.addEventListener('securitypolicyviolation',event=>window.policyFailures.push(event.violatedDirective));
    window.shaderFailures=[];
    const getContext=HTMLCanvasElement.prototype.getContext;
    const observedContexts=new WeakSet();
    HTMLCanvasElement.prototype.getContext=function(...args){
      const gl=getContext.apply(this,args);
      if(args[0]==='webgl2' && gl && !observedContexts.has(gl)){
        observedContexts.add(gl);
        const link=gl.linkProgram;
        gl.linkProgram=function(program){link.call(this,program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))window.shaderFailures.push(gl.getProgramInfoLog(program));};
      }
      return gl;
    };

    window.testFrame={title:'Generated music',artist:'Butterchurn test',source:'builtin',playing:true,available:true,level:.25,peak:.7,waveform:Array(1024).fill(128)};
    window.visualizerApi={getVisualizerState:async()=>window.testFrame,on:(_channel,callback)=>{window.testReceive=callback;return()=>{};},visualizerAction:()=>{}};
    setInterval(()=>{if(!window.testFrame.playing || window.pauseSignal)return;const t=performance.now()/1000;window.testFrame.waveform=Array.from({length:1024},(_,i)=>{const p=t+i/44100;return Math.round(128+(40*Math.sin(p*80*Math.PI*2)+32*Math.sin(p*440*Math.PI*2)+20*Math.sin(p*3500*Math.PI*2))*(.7+.3*Math.sin(t*9)));});window.testReceive?.({...window.testFrame});},80);
   `
      );
      win = new BrowserWindow({
        width: 960,
        height: 640,
        show: false,
        webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false }
      });
      win.webContents.on('console-message', (event) => {
        if (event.message.includes('Error')) console.log(event.message);
      });
      await win.loadFile(path.join(fixture, 'test.html'));
      async function until(expression, message) {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          if (await win.webContents.executeJavaScript(`Boolean(${expression})`)) return;
          await wait(50);
        }
        throw new Error(message);
      }
      await until(
        `document.querySelector('canvas')?.dataset.visualStyle==='milkdrop' && document.querySelector('canvas').width>300 && !document.querySelector('.search-loading')`,
        'Butterchurn did not mount'
      );
      await wait(700);
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-presets').open"
        ),
        false
      );
      await win.webContents.executeJavaScript(
        "document.querySelector('.visualizer-presets summary').click()"
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-presets').open"
        ),
        true
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          `document.querySelector('select[aria-label="Butterchurn preset"]').options.length`
        ),
        80
      );
      assert.equal(
        await win.webContents.executeJavaScript('window.policyFailures.length'),
        0,
        'Preset or texture loading violated the production CSP'
      );
      const panelPoint = await win.webContents.executeJavaScript(
        `(()=>{const r=document.querySelector('.visualizer-preset-controls').getBoundingClientRect();return {x:Math.round(r.x+3),y:Math.round(r.y+3)};})()`
      );
      const clickAt = (point) => {
        win.webContents.sendInputEvent({
          type: 'mouseDown',
          ...point,
          button: 'left',
          clickCount: 1
        });
        win.webContents.sendInputEvent({
          type: 'mouseUp',
          ...point,
          button: 'left',
          clickCount: 1
        });
      };
      clickAt(panelPoint);
      await wait(80);
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-presets').open"
        ),
        true,
        'Clicking inside the preset panel must leave it open'
      );
      clickAt({ x: 100, y: 150 });
      await until(
        "!document.querySelector('.visualizer-presets').open",
        'Clicking outside did not close presets'
      );
      await win.webContents.executeJavaScript(
        "document.querySelector('.visualizer-presets summary').click()"
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-presets').open"
        ),
        true,
        'The preset panel must reopen after dismissal'
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-render-error')?.textContent || ''"
        ),
        '',
        'Initial preset failed to render'
      );
      const clip = { x: 200, y: 160, width: 560, height: 240 };
      const image = await win.webContents.capturePage(clip);
      const bitmap = image.toBitmap();
      let colored = 0;
      for (let i = 0; i < bitmap.length; i += 4)
        if (Math.max(bitmap[i], bitmap[i + 1], bitmap[i + 2]) > 35) colored++;
      assert(colored > 1000, 'Butterchurn rendered a blank canvas');
      assert.equal(
        await win.webContents.executeJavaScript(
          `document.querySelector('input[aria-label="Auto change presets"]').checked`
        ),
        false,
        'Automatic preset cycling should start off'
      );
      const captureDirectory = path.join(
        __dirname,
        '../dist-msix-test/diagnostics/butterchurn-expanded'
      );
      fs.mkdirSync(captureDirectory, { recursive: true });
      const firstPreset = Number(process.env.MM_BUTTERCHURN_TEST_START || 0);
      assert(Number.isInteger(firstPreset) && firstPreset >= 0 && firstPreset < 80);
      const failedPresets = [];
      for (let index = firstPreset; index < 80; index++) {
        await win.webContents.executeJavaScript('window.shaderFailures = []');
        await win.webContents.executeJavaScript(
          `(()=>{const select=document.querySelector('select[aria-label="Butterchurn preset"]');select.value='${index}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`
        );
        await wait(3300);
        console.log('Rendered preset', index + 1, 'of 80');
        const failures = await win.webContents.executeJavaScript('window.shaderFailures');
        if (failures.length) failedPresets.push({ index, failures });
        if ([34, 35, 36, 37, 38, 39, 40, 41, 42, 48, 54, 64, 70, 76, 79].includes(index))
          fs.writeFileSync(
            path.join(captureDirectory, 'preset-' + index + '.png'),
            (await win.webContents.capturePage()).toPNG()
          );
        assert.equal(
          await win.webContents.executeJavaScript(
            `document.querySelector('select[aria-label="Butterchurn preset"]').value`
          ),
          String(index)
        );
        assert.equal(
          await win.webContents.executeJavaScript(
            `document.querySelector('.visualizer-render-error')?.textContent || ''`
          ),
          ''
        );
      }
      await win.webContents.executeJavaScript(
        `document.querySelector('.visualizer-presets summary').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          "document.querySelector('.visualizer-presets').open"
        ),
        false
      );
      assert.deepEqual(failedPresets, [], 'Preset shaders failed to link');
      win.setContentSize(480, 360);
      await wait(250);
      await win.webContents.executeJavaScript(
        "document.querySelector('.visualizer-presets summary').click()"
      );
      assert.equal(
        await win.webContents.executeJavaScript(
          `(()=>{const r=document.querySelector('.visualizer-preset-controls').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;})()`
        ),
        true,
        'Preset panel exceeds the compact window'
      );
      await wait(1600);
      fs.writeFileSync(
        path.join(__dirname, '../dist-msix-test/diagnostics/milkdrop-preset-panel.png'),
        (await win.webContents.capturePage()).toPNG()
      );
      win.setContentSize(960, 640);
      await win.webContents.executeJavaScript(
        "document.querySelector('.visualizer-presets summary').click()"
      );
      await win.webContents.executeJavaScript(
        `window.testFrame={...window.testFrame,playing:false};window.testReceive(window.testFrame);`
      );
      await until(
        `document.querySelector('.visualizer-status').textContent.includes('Paused')`,
        'Pause did not reach the renderer'
      );
      await wait(100);
      await win.webContents.executeJavaScript(
        `window.pausedDraws=0;(()=>{const gl=document.querySelector('canvas').getContext('webgl2');for(const name of ['drawArrays','drawElements']){const original=gl[name];gl[name]=function(...args){window.pausedDraws++;return original.apply(this,args);};}})()`
      );
      await wait(250);
      assert.equal(
        await win.webContents.executeJavaScript('window.pausedDraws'),
        0,
        'Butterchurn kept drawing while paused'
      );
      await win.webContents.executeJavaScript(
        `window.testFrame={...window.testFrame,playing:true,title:'Resumed music'};window.testReceive(window.testFrame);`
      );
      await wait(200);
      assert.equal(
        await win.webContents.executeJavaScript(`document.querySelector('h1').textContent`),
        'Resumed music'
      );
      await win.webContents.executeJavaScript(
        `window.testGL=document.querySelector('canvas').getContext('webgl2');void 0;`
      );

      await win.webContents.executeJavaScript(
        `window.pauseSignal=true;window.testFrame={...window.testFrame,source:'mpv',waveform:undefined};window.testReceive(window.testFrame);`
      );
      await wait(100);
      assert.equal(
        await win.webContents.executeJavaScript(
          `document.querySelector('.visualizer-engine-note')?.textContent || ''`
        ),
        '',
        'Normal waveform preparation should stay silent'
      );
      await win.webContents.executeJavaScript(
        `window.testFrame={...window.testFrame,analysisError:'Test analysis failure'};window.testReceive(window.testFrame);`
      );
      await until(
        `document.querySelector('.visualizer-engine-note')?.textContent.includes('Test analysis failure')`,
        'Analysis errors should remain visible'
      );
      await win.webContents.executeJavaScript(
        `delete window.testFrame.analysisError;window.testReceive(window.testFrame);`
      );
      await win.webContents.executeJavaScript('window.pauseSignal=false;');
      await until(
        `!document.querySelector('.visualizer-engine-note')`,
        'Analysis error did not clear'
      );
      assert.equal(await win.webContents.executeJavaScript('window.policyFailures.length'), 0);
      fs.writeFileSync(path.join(fixture, 'complete'), 'passed');
      console.log(
        `PASS Butterchurn presets ${firstPreset + 1}–80 load under the production CSP, blend and pause/resume`
      );
      console.log(
        'PASS Butterchurn is the included visualizer; routine mpv preparation stays silent while analysis errors remain visible'
      );
      win.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      if (win && !win.isDestroyed()) win.destroy();
      app.exit(1);
    }
  });
}
