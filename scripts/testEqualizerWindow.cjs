/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const process = require('node:process');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-equalizer-window-'));
const fixture = path.join(root, 'out/main/equalizerWindow.fixture.mjs');
try {
  if (!fs.existsSync(path.join(root, 'out/preload/index.js')))
    throw new Error('Run npm run build before the native window check.');
  require('esbuild').buildSync({
    stdin: {
      resolveDir: root,
      sourcefile: 'equalizer-window-fixture.mjs',
      contents: `
      import { app, BrowserWindow } from 'electron';
      import assert from 'node:assert/strict';
      import process from 'node:process';
      import console from 'node:console';
      import { setTimeout as delay } from 'node:timers/promises';
      import { createEqualizerWindow } from './src/main/equalizerWindow.js';
      import { createEqualizerStore } from './src/main/equalizerStore.js';
      import { guardedIpc } from './src/main/ipcAccess.js';
      app.setPath('userData', process.env.MM_EQUALIZER_PROFILE);
      app.disableHardwareAcceleration();
      app.whenReady().then(async () => {
      const owner = new BrowserWindow({show:false});
      const store = createEqualizerStore({getPreferences:async()=>({}),savePreferences:async()=>true,apply:async()=>{}});
      const read = async()=>({settings:await store.read(),engine:'mpv',theme:'basic',available:true,error:''});
      const equalizer = createEqualizerWindow({getMainWindow:()=>owner,read});
      guardedIpc.handle('get-equalizer', read);
      guardedIpc.handle('update-equalizer',async(_event, command)=>{await store.update(command);return read();});
      try {
        await equalizer.open();
        const window=equalizer.getWindow();
        window.hide();
        for(let i=0;i<100;i++) {
          if(await window.webContents.executeJavaScript('document.querySelectorAll("input[type=range]").length === 11'))break;
          await delay(50);
        }
        assert.equal(window.getTitle(),'Music Molecule — Equalizer');
        await window.webContents.executeJavaScript('document.title = "Electron"');
        await delay(50);
        assert.equal(window.getTitle(),'Music Molecule — Equalizer');
        assert.equal(await window.webContents.executeJavaScript('window.equalizerWindow'),true);
        assert.equal(await window.webContents.executeJavaScript('document.querySelectorAll("input[type=range]").length'),11);
        assert.equal(await window.webContents.executeJavaScript('typeof window.ipcApi.getPreferences'),'undefined');
        await window.webContents.executeJavaScript('window.ipcApi.updateEqualizer({type:"save",name:"Native window preset"})');
        assert.equal((await store.read()).presets[0].name,'Native window preset');
        await assert.rejects(window.webContents.executeJavaScript('window.ipcApi.updateEqualizer({type:"set",settings:{af:"arbitrary"}})'));
        window.close();
        assert.equal(window.isDestroyed(),false);
        assert.equal(window.isVisible(),false);
        await equalizer.open();
        assert.equal(equalizer.getWindow(),window);
        assert.equal(window.isVisible(),true);
        await equalizer.toggle();
        assert.equal(window.isVisible(),false);
        await equalizer.toggle();
        assert.equal(window.isVisible(),true);
        window.hide();
        owner.setAlwaysOnTop(true);
        assert.equal(window.isAlwaysOnTop(),true);
        owner.setAlwaysOnTop(false);
        assert.equal(window.isAlwaysOnTop(),false);
        equalizer.close();
        assert.equal(window.isDestroyed(),true);
        console.log('PASS native equalizer renderer, restricted IPC, named save, hide/reopen, pin inheritance and shutdown');
        owner.destroy();app.exit(0);
      } catch(error) {console.error(error);equalizer.close();owner.destroy();app.exit(1);}
      });
    `
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: fixture,
    external: ['electron']
  });
  const env = { ...process.env, MM_EQUALIZER_PROFILE: profile };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'), [fixture], {
    env,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 30000
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(fixture, { force: true });
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
