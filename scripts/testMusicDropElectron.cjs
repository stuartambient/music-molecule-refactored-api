/* global __filename, __dirname */
const { setTimeout } = require('node:timers');
const process = require('node:process');
const console = require('node:console');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { Buffer } = require('node:buffer');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-drop-electron-'));
  try {
    const env = { ...process.env, MUSIC_DROP_TEST_ROOT: root };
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
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-drop-electron-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow, ipcMain, protocol } = require('electron');
  const { buildSync } = require('esbuild');
  const root = process.env.MUSIC_DROP_TEST_ROOT;
  app.setPath('userData', path.join(root, 'profile'));
  app.disableHardwareAcceleration();
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'streaming',
      privileges: { standard: true, stream: true, supportFetchAPI: true, corsEnabled: true }
    }
  ]);
  app.whenReady().then(async () => {
    let win, db;
    try {
      const { createDroppedMusic } = await import(
        pathToFileURL(path.join(__dirname, '../src/main/droppedMusic.js')).href
      );
      const { prepareExplorerMusic } = await import(
        pathToFileURL(path.join(__dirname, '../src/main/explorerMusic.js')).href
      );
      const { createStreamingHandler } = await import(
        pathToFileURL(path.join(__dirname, '../src/main/streamingProtocol.js')).href
      );
      const Database = require('better-sqlite3');
      db = new Database(':memory:');
      db.exec('CREATE TABLE "audio-tracks" (track_id, audiotrack, title, performers, album, like)');
      const wave = Buffer.alloc(44 + 4800);
      wave.write('RIFF');
      wave.writeUInt32LE(wave.length - 8, 4);
      wave.write('WAVEfmt ', 8);
      wave.writeUInt32LE(16, 16);
      wave.writeUInt16LE(1, 20);
      wave.writeUInt16LE(1, 22);
      wave.writeUInt32LE(48000, 24);
      wave.writeUInt32LE(96000, 28);
      wave.writeUInt16LE(2, 32);
      wave.writeUInt16LE(16, 34);
      wave.write('data', 36);
      wave.writeUInt32LE(4800, 40);
      const first = path.join(root, 'First & #1.wav'),
        known = path.join(root, 'Known.wav'),
        second = path.join(root, 'Second.wav'),
        unsupported = path.join(root, 'notes.txt');
      for (const file of [first, known, second]) fs.writeFileSync(file, wave);
      fs.writeFileSync(unsupported, 'not audio');
      db.prepare('INSERT INTO "audio-tracks" VALUES (?, ?, ?, ?, ?, ?)').run(
        'known',
        known.replaceAll('\\', '/'),
        'Known catalog title',
        'Artist',
        'Album',
        1
      );
      const service = createDroppedMusic({ getCatalog: () => db });
      ipcMain.handle('prepare-dropped-files', (_event, files) =>
        prepareExplorerMusic(files, {
          expandFolders: true,
          prepareAudio: (audio) => service.prepare(audio),
          readPlaylist: async () => {
            throw new Error('No playlist fixture');
          }
        })
      );
      let menuRequest;
      ipcMain.on('show-context-menu', (_event, id, type) => {
        menuRequest = { id, type };
      });
      protocol.handle('streaming', createStreamingHandler());
      const preload = path.join(root, 'drop-preload.cjs');
      fs.writeFileSync(
        preload,
        buildSync({
          stdin: {
            contents: `const {contextBridge,ipcRenderer,webUtils}=require('electron'); const {createMusicDropBridge}=require('./src/preload/musicDropBridge.js'); const {createBridge}=require('./src/preload/createBridge.js'); contextBridge.exposeInMainWorld('ipcApi',{...createBridge(ipcRenderer,'main'),dropMusicFiles:createMusicDropBridge(ipcRenderer,webUtils)});`,
            resolveDir: path.join(__dirname, '..')
          },
          bundle: true,
          platform: 'node',
          format: 'cjs',
          write: false,
          external: ['electron']
        }).outputFiles[0].text
      );
      win = new BrowserWindow({
        width: 950,
        height: 700,
        show: false,
        webPreferences: {
          preload,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      });
      const html = path.join(root, 'fixture.html');
      fs.writeFileSync(
        html,
        '<!doctype html><html><body><input type="file" multiple hidden><div id="root"></div></body></html>'
      );
      await win.loadFile(html);
      const bundle = buildSync({
        entryPoints: [path.join(__dirname, 'musicDropCases.jsx')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        jsx: 'automatic',
        loader: { '.css': 'empty' },
        define: { 'process.env.NODE_ENV': '"development"' }
      });
      await win.webContents.executeJavaScript(bundle.outputFiles[0].text);
      const js = (source) => win.webContents.executeJavaScript(source);
      const waitFor = async (expression) => {
        for (let attempt = 0; attempt < 200; attempt++) {
          if (await js(expression)) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error('Timed out: ' + expression);
      };
      await waitFor('!!window.dropSnapshot');
      win.webContents.debugger.attach('1.3');
      const document = await win.webContents.debugger.sendCommand('DOM.getDocument');
      const input = await win.webContents.debugger.sendCommand('DOM.querySelector', {
        nodeId: document.root.nodeId,
        selector: 'input'
      });
      const drop = async (files, selector) => {
        await win.webContents.debugger.sendCommand('DOM.setFileInputFiles', {
          nodeId: input.nodeId,
          files
        });
        await js(`window.performFileDrop(${JSON.stringify(selector)})`);
        await waitFor('!window.dropSnapshot().notice?.busy');
      };
      assert.equal(await js("document.querySelector('.player-drop-placeholder').textContent"), '');
      assert.equal(
        await js('!!document.querySelector(\'.player-file-drop-mini, [title*="file manager"]\')'),
        false
      );
      await drop([first, known, second], '.player-drop-placeholder');
      let state = await js('window.dropSnapshot()');
      assert.deepEqual(
        state.tracks.map((track) => track.title),
        ['First & #1.wav', 'Known catalog title', 'Second.wav']
      );
      assert.equal(state.pause, false);
      assert.equal(state.tracks[0].temporary, true);
      assert.equal(state.tracks[1].like, 1);
      assert.equal(state.active, state.tracks[0].track_id);
      assert.ok((await js('window.probeDroppedAudio()')) > 0);
      console.log(
        'PASS disk-backed File objects cross the real sandboxed preload; ordered player drop and built-in streaming work'
      );
      const request = state.request;
      await js("window.dropDispatch({type:'pauseplay'})");
      await waitFor('window.dropSnapshot().pause');
      await drop([second], '[data-music-drop="playlist"]');
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 4);
      assert.equal(state.request, request);
      assert.equal(state.pause, true);
      console.log('PASS playlist drop appends without interrupting paused playback');
      await drop([unsupported], '.player-drop-placeholder');
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 4);
      assert.equal(state.request, request);
      assert.equal(state.notice.entryCount, 1);
      const forged = await js(
        "window.ipcApi.dropMusicFiles([new File(['fake'],'fake.wav')]).then(()=>false,()=>true)"
      );
      assert.equal(forged, true);
      assert.equal(db.prepare('SELECT count(*) AS count FROM "audio-tracks"').get().count, 1);
      const temporaryId = state.tracks[0].track_id;
      await js("document.querySelector('.temporary-track-label').click()");
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 4, 'Clicking the Temporary status must not remove a track');
      assert.equal(state.active, temporaryId);
      assert.equal(state.request, request);
      await js(
        `document.querySelector('.temporary-track .item-menu [data-type="playlist"]').click()`
      );
      for (let attempt = 0; attempt < 100 && !menuRequest; attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(menuRequest, { id: temporaryId, type: 'playlist' });
      win.webContents.send('context-menu-command', {
        command: 'remove-from-playlist',
        context: menuRequest
      });
      await waitFor(
        `!window.dropSnapshot().tracks.some(track=>track.track_id===${JSON.stringify(temporaryId)})`
      );
      state = await js('window.dropSnapshot()');
      assert.equal(
        state.active,
        'known',
        'Removing the active temporary entry must select its next Playlist track'
      );
      assert.equal(state.pause, true, 'Removing a paused active entry must preserve pause');
      assert.equal(state.request, request + 1);
      console.log(
        'PASS unsupported files retain the queue, synthetic files are rejected, temporary entries can be removed, and the catalog is unchanged'
      );
      await js(
        "window.dropDispatch({type:'reset',pause:true}); window.dropDispatch({type:'load-playlist',playlistTracks:[]}); window.dropDispatch({type:'player-minimode',minimalmode:true,player:true,home:false})"
      );
      await waitFor("!!document.querySelector('.mini-artwork-toggle')");
      assert.equal(
        await js("document.querySelector('.mini-artwork-toggle').getAttribute('aria-disabled')"),
        'true'
      );
      await drop([first], '.mini-artwork-toggle');
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 1);
      assert.equal(state.active, state.tracks[0].track_id);
      assert.equal(state.pause, false);
      console.log('PASS dropping into empty mini artwork loads and starts a track');
      const folder = path.join(root, 'Folder album');
      fs.mkdirSync(path.join(folder, 'Disc 2'), { recursive: true });
      fs.writeFileSync(path.join(folder, '01.wav'), wave);
      fs.writeFileSync(path.join(folder, 'Disc 2', '02.wav'), wave);
      fs.writeFileSync(path.join(folder, 'notes.txt'), 'ignored');
      await js(
        "window.dropDispatch({type:'reset',pause:true}); window.dropDispatch({type:'player-minimode',minimalmode:true,player:true,home:false}); window.dropDispatch({type:'mini-mode-playlist',library:false,miniModePlaylist:false})"
      );
      await waitFor("!!document.querySelector('.mini-artwork-toggle')");
      await drop([folder], '[data-music-drop="playlist"]');
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 3);
      assert.equal(state.active, state.tracks[1].track_id);
      assert.equal(state.pause, false);
      assert.equal(state.minimalmode, true);
      assert.equal(state.library, false);
      assert.equal(state.miniModePlaylist, false);
      await drop([known], '.mini-artwork-toggle');
      state = await js('window.dropSnapshot()');
      assert.equal(state.tracks.length, 4);
      assert.equal(state.active, 'known');
      assert.equal(state.library, false);
      assert.equal(state.minimalmode, false);
      assert.equal(db.prepare('SELECT count(*) AS count FROM "audio-tracks"').get().count, 1);
      console.log(
        'PASS native directory File drop expands nested audio, starts the idle Compact player without opening its panel; subsequent player drop appends and plays'
      );

      win.webContents.debugger.detach();
      win.destroy();
      db.close();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win?.destroy();
      db?.close();
      app.exit(1);
    }
  });
}
