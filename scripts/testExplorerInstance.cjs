// Real Electron single-instance handoff using only disposable profiles and fake file paths.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const { buildSync } = require('esbuild');
const electron = require('electron');
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-explorer-instance-'));
  const children = [];
  try {
    const moduleFile = path.join(root, 'activation.cjs');
    fs.writeFileSync(
      moduleFile,
      buildSync({
        entryPoints: ['src/main/fileActivation.js'],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        write: false
      }).outputFiles[0].text
    );
    const fixture = path.join(root, 'fixture.cjs');
    fs.writeFileSync(
      fixture,
      `
      const {app}=require('electron');
      const fs=require('node:fs'),path=require('node:path');
      const {createFileActivationInbox,registerFileActivation}=require('./activation.cjs');
      app.setPath('userData',path.join(__dirname,'profile'));
      app.disableHardwareAcceleration();
      const inbox=createFileActivationInbox({delay:20});
      if(!registerFileActivation(app,inbox)) app.exit(0);
      else {
        const received=[];
        const timeout=setTimeout(()=>app.exit(2),20000);
        app.whenReady().then(()=> {
          inbox.connect(request=> {
            received.push(inbox.take(request.id));
            if(received.length===2) {
              fs.writeFileSync(path.join(__dirname,'result.json'),JSON.stringify(received));
              clearTimeout(timeout);app.quit();
            }
          },()=>{});
          fs.writeFileSync(path.join(__dirname,'ready'),'ready');
        });
      }
    `
    );
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const first = path.join(root, 'Cold launch & #1.mp3');
    const second = path.join(root, 'Warm launch Björk.flac');
    const launch = (files) => {
      const child = spawn(electron, [fixture, ...files], { env, windowsHide: true, stdio: 'pipe' });
      children.push(child);
      child.stderr.on('data', (data) => process.stderr.write(data));
      child.done = new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', resolve);
      });
      return child;
    };
    const primary = launch([first]);
    for (let n = 0; !fs.existsSync(path.join(root, 'ready')); n++) {
      if (n > 200) throw new Error('Primary Electron instance did not become ready');
      await wait(50);
    }
    const secondary = launch([second]);
    assert.equal(await secondary.done, 0);
    assert.equal(await primary.done, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'result.json'), 'utf8')), [
      [first],
      [second]
    ]);
    console.log(
      'PASS actual Electron cold launch and secondary-process file handoff, without catalog access'
    );
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill();
    assert.equal(path.dirname(root), os.tmpdir());
    assert(path.basename(root).startsWith('mm-explorer-instance-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
