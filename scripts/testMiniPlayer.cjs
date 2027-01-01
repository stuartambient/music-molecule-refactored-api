/* global __filename, __dirname */
const process = require('node:process');
const console = require('node:console');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-mini-ui-'));
  try {
    const env = { ...process.env, MINI_UI_TEST_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(
      require('electron'),
      [__filename, ...process.argv.slice(2)],
      { env, stdio: 'inherit', windowsHide: true, timeout: 60000 }
    );
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-mini-ui-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  const { buildSync } = require('esbuild');
  const root = process.env.MINI_UI_TEST_ROOT;
  app.setPath('userData', root);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 290,
      height: 620,
      useContentSize: true,
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false }
    });
    try {
      const css = buildSync({
        stdin: {
          contents: [
            'assets/index.css',
            'appstyles/mainThemes.css',
            'App.css',
            'style/MainNav.css',
            'style/EqualizerButton.css',
            'style/Player.css',
            'style/Controls.css',
            'style/MediaMenu.css',
            'style/SearchField.css',
            'style/InfiniteList.css',
            'style/ArtworkView.css',
            'style/GaplessToggle.css'
          ]
            .map((file) => `@import './${file}';`)
            .join('\n'),
          loader: 'css',
          resolveDir: path.join(__dirname, '../src/renderer/src')
        },
        bundle: true,
        write: false
      }).outputFiles[0].text;
      const html = path.join(root, 'mini.html');
      fs.writeFileSync(
        html,
        '<!doctype html><html><head><style>' +
          css +
          'body{margin:0;font-family:Segoe UI,sans-serif}</style></head><body><div id="root"></div></body></html>'
      );
      await win.loadFile(html);
      const bundle = buildSync({
        entryPoints: [path.join(__dirname, 'miniPlayerCases.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.css': 'empty' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      await win.webContents.executeJavaScript(bundle.outputFiles[0].text);
      const results = await win.webContents.executeJavaScript('window.miniPlayerTests');
      results.forEach((line) => console.log(line));
      await win.webContents.executeJavaScript('window.setMiniPreview({expanded:true,info:true})');
      win.webContents.debugger.attach('1.3');
      await win.webContents.executeJavaScript(
        "document.addEventListener('pointerdown',event=>window.nativePointerId=event.pointerId,true); window.miniNativeDrags=[]; document.addEventListener('dragstart',event=>window.miniNativeDrags.push(event.defaultPrevented)); window.getSelection().removeAllRanges()"
      );
      for (const selector of [
        '.mini-artwork-toggle',
        '.mini-track-info .volume-outline',
        '.mini-track-info .seekbar-outline'
      ]) {
        const point = await win.webContents.executeJavaScript(
          `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {width:r.width,x:r.left+r.width/2,y:${selector === '.mini-artwork-toggle' ? 'r.top+55' : 'r.top+r.height/2'}}})()`
        );
        const input = (type, extra) =>
          win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
            type,
            x: point.x,
            y: point.y,
            ...extra
          });
        await input('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
        if (selector !== '.mini-artwork-toggle') {
          const captured = await win.webContents.executeJavaScript(
            `document.querySelector(${JSON.stringify(selector)}).hasPointerCapture(window.nativePointerId)`
          );
          assert.equal(captured, true, 'Slider did not capture the native pointer');
        }

        await input('mouseMoved', { x: point.x + 30, y: point.y - 25, button: 'left', buttons: 1 });
        await input('mouseReleased', {
          x: point.x + 30,
          y: point.y - 25,
          button: 'left',
          buttons: 0,
          clickCount: 1
        });
        if (selector !== '.mini-artwork-toggle') {
          const values = await win.webContents.executeJavaScript('window.readSliderValues()');
          const ratio = Math.min(1, 0.5 + 30 / point.width);
          const actual = selector.includes('volume') ? values.volume : values.position / 243;
          assert.ok(Math.abs(actual - ratio) < 0.002, 'Slider lost the drag outside its track');
          assert.equal(
            await win.webContents.executeJavaScript(
              `document.querySelector(${JSON.stringify(selector)}).hasPointerCapture(window.nativePointerId)`
            ),
            false,
            'Slider kept pointer capture after release'
          );
        }
        const selected = await win.webContents.executeJavaScript(
          "window.getSelection().containsNode(document.querySelector('.mini-artwork'),true)"
        );
        assert.equal(selected, false, 'Dragging selected the mini artwork');
        await win.webContents.executeJavaScript('window.setMiniPreview({expanded:true,info:true})');
      }
      assert.deepEqual(
        await win.webContents.executeJavaScript(
          'window.miniNativeDrags.filter(prevented=>!prevented)'
        ),
        [],
        'Browser image dragging was not suppressed'
      );
      win.webContents.debugger.detach();
      console.log(
        'PASS native mouse drags on artwork, volume and scrubber do not select or drag the image'
      );
      win.setContentSize(660, 500);
      await win.webContents.executeJavaScript('window.setFullPlaylistPreview()');
      await win.webContents.executeJavaScript('window.checkPlaylistActionsFit()');
      console.log('PASS liked-track button fits full-player and mini-player Playlist toolbars');
      win.setContentSize(290, 620);
      for (const theme of [
        'basic',
        'theme-1',
        'theme-2',
        'theme-3',
        'theme-4',
        'theme-5',
        'theme-6'
      ]) {
        await win.webContents.executeJavaScript(
          'window.setMiniPreview(' + JSON.stringify({ expanded: true, info: false, theme }) + ')'
        );
        const fit = await win.webContents.executeJavaScript(
          '(()=>{try{return window.checkCompactListFit()}catch(error){return {error:error.message}}})()'
        );
        assert.equal(fit, true, JSON.stringify(fit));
      }
      const searchFit = await win.webContents.executeJavaScript(
        '(async()=>{try{return await window.checkCompactSearchFit()}catch(error){return {error:error.message}}})()'
      );
      assert.equal(searchFit, true, JSON.stringify(searchFit));
      console.log(
        'PASS 290px Compact list rows, hover details, search and expanded album controls fit'
      );
      const option = process.argv.indexOf('--screenshot-dir');
      if (option >= 0) {
        const output = process.argv[option + 1];
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(
          path.join(output, 'full-playlist.png'),
          (await win.webContents.capturePage()).toPNG()
        );
        for (const [name, expanded, info, landscape, theme] of [
          ['mini', false, false, false, 'basic'],
          ['mini-info', false, true, false, 'basic'],
          ['mini-lists', true, false, false, 'basic'],
          ['mini-lists-info', true, true, true, 'theme-1']
        ]) {
          win.setContentSize(290, expanded ? 620 : 350);
          await win.webContents.executeJavaScript(
            `window.setMiniPreview(${JSON.stringify({ expanded, info, landscape, theme })})`
          );
          fs.writeFileSync(
            path.join(output, name + '.png'),
            (await win.webContents.capturePage()).toPNG()
          );
        }
        win.setContentSize(960, 700);
        for (const theme of ['basic', 'theme-1']) {
          await win.webContents.executeJavaScript(
            `window.setMiniPreview(${JSON.stringify({ expanded: false, info: false, theme })})`
          );
          await win.webContents.executeJavaScript('window.showArtworkPreview(true)');
          await win.webContents.executeJavaScript(
            'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
          );
          fs.writeFileSync(
            path.join(output, `artwork-${theme}.png`),
            (await win.webContents.capturePage()).toPNG()
          );
          await win.webContents.executeJavaScript('window.showArtworkPreview(false)');
        }
        console.log('Mini player screenshots: ' + output);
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
