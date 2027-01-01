/* global __dirname */
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  process = require('node:process');
const root = path.resolve(__dirname, '..'),
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-attached-eq-'));
const fixture = path.join(root, 'out/main/attachedEqualizer.fixture.mjs');
try {
  require('esbuild').buildSync({
    stdin: {
      resolveDir: root,
      sourcefile: 'attached-eq-fixture.mjs',
      contents: `
 import {app,BrowserWindow} from 'electron';
 import process from 'node:process';
 import console from 'node:console';
 import assert from 'node:assert/strict';
 import {setTimeout as delay} from 'node:timers/promises';
 import {createAttachedEqualizerWindow} from './src/main/attachedEqualizerWindow.js';
 import {createEqualizerStore} from './src/main/equalizerStore.js';
 import {guardedIpc} from './src/main/ipcAccess.js';
 app.setPath('userData',process.env.MM_ATTACHED_EQ_PROFILE);app.disableHardwareAcceleration();
 app.whenReady().then(async()=>{
 const owner=new BrowserWindow({x:30,y:30,width:900,height:700,frame:false,show:false});await owner.loadURL('about:blank');owner.showInactive();
 const baseline=owner.getBounds();let hidden=0,theme='basic',pinned=false;
 const store=createEqualizerStore({getPreferences:async()=>({}),savePreferences:async()=>true,apply:async()=>{}});
 const read=async()=>({settings:await store.read(),engine:'mpv',available:true,theme});
 const panel=createAttachedEqualizerWindow({getMainWindow:()=>owner,read,getAlwaysOnTop:()=>pinned,onHide:()=>hidden++});
 const wait=async(test,message)=>{for(let i=0;i<250;i++){if(await test())return;await delay(30);}throw Error(message);};
 guardedIpc.handle('get-equalizer',read);
 guardedIpc.handle('update-equalizer',async(_event,command)=>{await store.update(command);return read();});
 guardedIpc.handle('close-attached-equalizer',event=>{assert.equal(event.sender,panel.getWindow().webContents);return panel.hide(true);});
 try {
 await panel.set({visible:true,left:0,top:428,width:300});const child=panel.getWindow();
 try { await wait(()=>child.isVisible(),'Panel did not show'); } catch(error) { console.log({ownerVisible:owner.isVisible(),ownerMinimized:owner.isMinimized(),childBounds:child.getBounds(),loading:child.webContents.isLoading()}); console.log(await child.webContents.executeJavaScript('({ready:document.readyState,attached:window.attachedEqualizer,cells:document.querySelectorAll("input[type=range]").length})'));throw error; }
 await wait(()=>child.webContents.executeJavaScript('document.querySelectorAll("input[type=range]").length===11'),'Attached renderer missing controls');
 assert.deepEqual(owner.getBounds(),baseline,'Opening EQ resized the parent/Lists');
 assert.equal(child.getParentWindow(),owner);assert.equal(child.isMovable(),false);assert.equal(child.isResizable(),false);
 const check=top=>{const p=owner.getContentBounds();assert.deepEqual(child.getBounds(),{x:p.x,y:p.y+top,width:300,height:200});};check(428);
 assert.equal(await child.webContents.executeJavaScript('window.attachedEqualizer'),true,'Preload did not identify attached EQ');
 assert.equal(await child.webContents.executeJavaScript('document.querySelector(".equalizer-page").scrollHeight <= document.querySelector(".equalizer-page").clientHeight + 1'),true);
 owner.setPosition(70,55,false);await wait(()=>child.getBounds().x===owner.getContentBounds().x,'Panel did not follow owner movement');check(428);
 owner.setSize(1100,750,false);await panel.set({visible:true,left:0,top:500,width:300});check(500);
 const lists=owner.getBounds();assert.equal(lists.width,1100);assert.equal(lists.height,750);
 panel.hide();assert.deepEqual(owner.getBounds(),lists,'Closing EQ resized Lists');
 await panel.set({visible:true,left:0,top:500,width:300});check(500);assert.deepEqual(owner.getBounds(),lists);
 owner.hide();await wait(()=>!child.isVisible(),'Panel stayed visible when owner hid');
 owner.showInactive();await wait(()=>child.isVisible(),'Panel did not return with owner');
 owner.minimize();await wait(()=>!child.isVisible(),'Panel stayed visible when owner minimized');owner.restore();await wait(()=>child.isVisible(),'Panel did not return after owner restored');
 pinned=true;owner.setAlwaysOnTop(true,'pop-up-menu');panel.refreshPin();await wait(()=>child.isAlwaysOnTop(),'EQ did not inherit on-top');pinned=false;owner.setAlwaysOnTop(false,'normal');panel.refreshPin();await wait(()=>!child.isAlwaysOnTop(),'EQ did not clear on-top');
 theme='theme-1';await panel.refresh();await wait(()=>child.webContents.executeJavaScript('document.documentElement.className === "theme-1"'),'Attached theme was stale');
 await child.webContents.executeJavaScript('window.ipcApi.updateEqualizer({type:"set",settings:{enabled:true,preamp:0,bands:Array(10).fill(0)}})');
 await child.webContents.executeJavaScript('window.ipcApi.closeAttachedEqualizer()');
 assert.equal(hidden,1);assert.equal(child.isVisible(),false);assert.equal((await store.read()).enabled,true,'Closing panel disabled EQ');
 owner.hide();owner.showInactive();await delay(50);assert.equal(child.isVisible(),false,'Closed panel reopened with owner');
 panel.close();assert.equal(child.isDestroyed(),true);
 const second=createAttachedEqualizerWindow({getMainWindow:()=>owner,read});
 const opening=second.set({visible:true,left:0,top:500,width:300});await second.set({visible:false,left:0,top:0,width:300});await opening;await delay(100);
 assert.equal(second.getWindow().isVisible(),false,'Late renderer readiness reopened a hidden panel');second.close();
 assert.deepEqual(owner.getBounds(),lists);owner.destroy();
 console.log('PASS attached EQ native ownership, fixed player width, unchanged parent/Lists bounds, follow movement, hide/restore, theme/pin, close preserves EQ and no late reopen');app.exit(0);
 }catch(error){console.error(error);panel.close();owner.destroy();app.exit(1);}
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
  const env = { ...process.env, MM_ATTACHED_EQ_PROFILE: profile };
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
