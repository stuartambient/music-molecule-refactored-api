/* global __filename, __dirname */
const console = require('node:console');
const { setTimeout } = require('node:timers');
const process = require('node:process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-companion-ui-'));
  try {
    const env = { ...process.env, MM_COMPANION_TEST: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const run = require('node:child_process').spawnSync(
      require('electron'),
      [__filename, ...process.argv.slice(2)],
      {
        env,
        stdio: 'inherit',
        windowsHide: true,
        timeout: 60000
      }
    );
    if (run.error) throw run.error;
    process.exitCode = run.status ?? 1;
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('mm-companion-ui-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  const { buildSync } = require('esbuild');
  const { pathToFileURL } = require('node:url');
  const root = process.env.MM_COMPANION_TEST;
  app.setPath('userData', root);
  app.disableHardwareAcceleration();
  const project = path.join(__dirname, '..');
  const bundle = (contents, platform = 'browser') =>
    buildSync({
      stdin: { contents, resolveDir: project, loader: 'jsx' },
      bundle: true,
      write: false,
      platform,
      format: platform === 'node' ? 'cjs' : 'iife',
      jsx: 'automatic',
      loader: { '.css': platform === 'browser' ? 'css' : 'empty' },
      external: platform === 'node' ? ['electron'] : [],
      define: platform === 'browser' ? { 'process.env.NODE_ENV': '"development"' } : {},
      outdir: root
    });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function wait(read, message) {
    for (let i = 0; i < 150; i++) {
      if (await read()) return;
      await sleep(25);
    }
    throw new Error(message);
  }
  app.whenReady().then(async () => {
    let owner, child;
    try {
      const native = bundle(
        "export { createCompactListsWindow } from './src/main/compactListsWindow.js'; export { guardedIpc,registerWindowAccess } from './src/main/ipcAccess.js';",
        'node'
      ).outputFiles[0].text;
      const nativePath = path.join(root, 'native.cjs');
      fs.writeFileSync(nativePath, native);
      const { createCompactListsWindow, guardedIpc, registerWindowAccess } = require(nativePath);
      const html = path.join(root, 'fixture.html');
      fs.writeFileSync(
        html,
        '<!doctype html><html><head></head><body><div id="root"></div></body></html>'
      );
      const url = pathToFileURL(html).href;
      const errors = [];
      const make = (role) => {
        const window = new BrowserWindow({
          width: role === 'main' ? 290 : 440,
          height: role === 'main' ? 350 : 500,
          frame: false,
          show: false,
          parent: role === 'lists' ? owner : undefined,
          modal: false,
          webPreferences: {
            preload: path.join(project, 'out/preload/index.js'),
            additionalArguments: ['--window-role=' + role],
            sandbox: true,
            contextIsolation: true,
            backgroundThrottling: false
          }
        });
        registerWindowAccess(window, role, url);
        window.webContents.on('console-message', (_e, level, message) => {
          if (level >= 3) {
            errors.push(message);
            console.error('RENDERER', message);
          }
        });
        return window;
      };
      owner = make('main');
      const bridge = createCompactListsWindow({
        // Simulate an on-screen Compact without showing test windows on the desktop.
        getOwner: () => ({
          getBounds: () => owner.getBounds(),
          isVisible: () => true,
          isDestroyed: () => owner.isDestroyed(),
          isMinimized: () => owner.isMinimized(),
          isAlwaysOnTop: () => owner.isAlwaysOnTop(),
          setBounds: (bounds) => owner.setBounds(bounds)
        }),
        getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
        createWindow: () => {
          child = make('lists');
          child.webContents.debugger.attach('1.3');
          // Hidden native test windows do not reliably update Chromium's viewport.
          // Drive it explicitly while the production controller still handles bounds.
          child.on('resize', () => {
            if (child.isDestroyed() || !child.webContents.debugger.isAttached()) return;
            const bounds = child.getBounds();
            void child.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
              width: bounds.width,
              height: bounds.height,
              deviceScaleFactor: 1,
              mobile: false
            });
          });
          let visible = false,
            maximized = false,
            normal;
          const hide = child.hide.bind(child);
          child.isVisible = () => visible;
          child.showInactive = () => {
            visible = true;
          };
          child.hide = () => {
            visible = false;
            hide();
          };
          // Exercise maximize state/resize without displaying a native test window.
          child.isMaximized = () => maximized;
          child.getNormalBounds = () => (maximized ? normal : child.getBounds());
          child.maximize = () => {
            normal = { ...child.getBounds() };
            maximized = true;
            child.setBounds({ x: 0, y: 0, width: 1920, height: 1040 });
            child.emit('maximize');
          };
          child.unmaximize = () => {
            maximized = false;
            child.setBounds(normal);
            child.emit('unmaximize');
          };
          return child;
        },
        register() {},
        load: (window) =>
          window.loadFile(html).then(async () => {
            const result = bundle(
              "import React from 'react';import {createRoot} from 'react-dom/client';import CompactLists from './src/renderer/src/CompactLists.jsx';import './src/renderer/src/assets/index.css';createRoot(document.getElementById('root')).render(<React.StrictMode><CompactLists/></React.StrictMode>);"
            );
            for (const output of result.outputFiles.filter((file) => file.path.endsWith('.css')))
              await window.webContents.insertCSS(output.text);
            await window.webContents.executeJavaScript(
              result.outputFiles.find((file) => file.path.endsWith('.js')).text
            );
          }),
        onAction: (request) => owner.webContents.send('companion-lists-action', request),
        onHide: () => owner.webContents.send('companion-lists-hidden')
      });
      bridge.attach(owner);
      guardedIpc.on('companion-lists-state', (_e, patch, ack) => bridge.publish(patch, ack));
      guardedIpc.on('companion-lists-ready', (e) => bridge.ready(e.sender));
      guardedIpc.on('companion-lists-action', (e, r) => bridge.action(e.sender, r));
      guardedIpc.on('companion-lists-hide', (e) => bridge.hide(e.sender));
      guardedIpc.on('companion-lists-dock', (e, value) => bridge.setDocked(e.sender, value));
      guardedIpc.on('companion-lists-maximize', (e) => bridge.toggleMaximized(e.sender));
      const tracks = Array.from({ length: 160 }, (_, i) => ({
        track_id: 'track-' + i,
        audiotrack: 'C:/Fixture/' + i + '.flac',
        title: 'Title ' + i,
        performers: 'Performer ' + i,
        album: 'Fixture album',
        duration: 120000,
        year: 2024,
        genres: 'Electronic',
        audioBitrate: 1411,
        audioSampleRate: 96000,
        codecs: 'FLAC Audio',
        albumArtists: 'Fixture Ensemble',
        composers: 'Fixture Composer',
        conductor: 'Fixture Conductor',
        like: 1
      }));
      const sortReads = [];
      let reads = 0,
        liked = 0,
        saved;
      guardedIpc.handle('get-tracks', (event, cursor, term, sort) => {
        sortReads.push({ kind: 'files', sort });
        assert.equal(
          event.sender,
          owner.webContents,
          'Catalog pages must belong to the playback owner'
        );
        reads++;
        return {
          items: cursor ? tracks.slice(80) : tracks.slice(0, 80),
          nextCursor: cursor ? null : { scope: 'fixture', key: [null, 'track-79', 80] }
        };
      });
      guardedIpc.handle('get-albums', (_event, _cursor, _term, sort) => {
        sortReads.push({ kind: 'albums', sort });
        return {
          items: [
            {
              id: 'album-one',
              fullpath: 'C:/Fixture/Album One',
              foldername:
                'The Evening Ensemble - A Very Long Album Name That Should Use The Available Space'
            },
            {
              id: 'album-two',
              fullpath: 'C:/Fixture/Album Two',
              foldername: 'Evening Ensemble - Second Album'
            }
          ],
          nextCursor: null
        };
      });
      guardedIpc.handle('prepare-music-tracks', () => ({
        tracks: tracks.slice(0, 3),
        catalogTracks: tracks.slice(0, 3),
        requestedCount: 3,
        unavailableCount: 0,
        missingCatalogCount: 0,
        examples: []
      }));
      guardedIpc.handle('load-liked-tracks', async (e, id) => {
        liked++;
        for (let start = 0; start < 12; start += 4) {
          e.sender.send('playlist-load-progress', {
            requestId: id,
            checked: start + 4,
            total: 12,
            tracks: tracks.slice(start, start + 4)
          });
          await sleep(100);
        }
        return {
          streamed: true,
          tracks: [],
          requestedCount: 12,
          unavailableCount: 0,
          missingCatalogCount: 0,
          examples: []
        };
      });
      guardedIpc.handle('save-playlist', (_e, rows) => {
        saved = rows;
        return 'Playlist saved successfully';
      });
      const initial = {
        mainTheme: 'basic',
        minimalmode: true,
        miniModePlaylist: false,
        library: false,
        player: true,
        home: false,
        tagEditor: false,
        update: false,
        playlistTracks: tracks.slice(0, 5),
        tracks: [],
        albums: [],
        listSelections: {},
        listType: 'playlist',
        tracksPageNumber: 0,
        albumsPageNumber: 0,
        tracksRevision: 0,
        albumsRevision: 0,
        tracksShuffle: false,
        playlistShuffle: false,
        playbackQueue: [],
        playbackTrack: null,
        playbackRequest: 0,
        active: '',
        activeList: '',
        pause: true
      };
      await owner.loadFile(html);
      const source =
        "import React,{useReducer} from 'react';import {createRoot} from 'react-dom/client';import reducer from './src/renderer/src/audioPlayerReducer.js';import useCompactLists from './src/renderer/src/hooks/useCompactLists.js';import InfiniteList from './src/renderer/src/components/InfiniteList.jsx';import {MainAudioContext} from './src/renderer/src/mainAudioContext';function Owner(){const [state,dispatch]=useReducer(reducer," +
        JSON.stringify(initial) +
        ");window.fixtureState=state;window.fixtureDispatch=dispatch;useCompactLists(state,dispatch);return <MainAudioContext.Provider value={{state,dispatch}}><InfiniteList active={false} queryActive /></MainAudioContext.Provider>;}createRoot(document.getElementById('root')).render(<React.StrictMode><Owner/></React.StrictMode>);";
      await owner.webContents.executeJavaScript(
        bundle(source).outputFiles.find((file) => file.path.endsWith('.js')).text
      );
      assert.equal(child, undefined, 'Compact should appear before its companion is prepared');
      await wait(() => !!child, 'Background preparation did not create Lists');
      await wait(
        () => child.webContents.executeJavaScript("!!document.querySelector('.list-surface')"),
        'Prepared renderer did not initialize'
      );
      assert.equal(child.isVisible(), false, 'Background preparation showed Lists');
      assert.equal(
        child.getParentWindow(),
        owner,
        'Lists must retain native ownership while detachable'
      );
      const prepared = child;
      await owner.webContents.executeJavaScript(
        "window.fixtureDispatch({type:'mini-mode-playlist',miniModePlaylist:true,library:true})"
      );
      assert.equal(child, prepared, 'Opening Lists replaced the prepared renderer');
      await wait(
        () =>
          child?.webContents.executeJavaScript(
            "document.querySelectorAll('[data-playlist-row]').length>0"
          ),
        'Companion did not render Playlist'
      );
      const js = (text) => child.webContents.executeJavaScript(text);
      const state = () => owner.webContents.executeJavaScript('window.fixtureState');
      const send = (action) =>
        owner.webContents.executeJavaScript(
          'window.fixtureDispatch(' + JSON.stringify(action) + ')'
        );
      if (process.argv.includes('--mode-switch')) {
        bridge.setDocked(child.webContents, false);
        child.setBounds({ x: 900, y: 120, width: 520, height: 650 });
        const floating = { ...child.getBounds() };
        await send({
          type: 'select-track',
          track: tracks[0],
          index: 0,
          list: 'playlistActive',
          queue: tracks.slice(0, 2),
          play: false
        });
        const request = (await state()).playbackRequest;
        await send({
          type: 'set-page',
          player: true,
          library: true,
          home: false,
          update: false,
          tagEditor: false
        });
        await wait(
          () => !child.isVisible(),
          'Detached Lists stayed visible after regular navigation cleared Compact flags'
        );
        assert.equal((await state()).minimalmode, undefined);
        await send({ type: 'catalog-changed', kind: 'files' });
        await sleep(100);
        assert.equal(
          child.isVisible(),
          false,
          'Scan refresh reopened detached Lists in regular mode'
        );
        owner.webContents.send('companion-lists-hidden');
        await sleep(100);
        assert.equal((await state()).library, true, 'Delayed native close hid regular Lists');
        assert.equal(
          (await state()).playbackRequest,
          request,
          'Mode switch restarted paused playback'
        );
        await send({
          type: 'enter-mini-from-fullplaylist',
          minimalmode: true,
          miniModePlaylist: true
        });
        await wait(() => child.isVisible(), 'Detached Lists did not return on entering Compact');
        assert.equal(await js("document.querySelector('.compact-lists').dataset.docked"), 'false');
        assert.deepEqual(
          child.getBounds(),
          floating,
          'Returning to Compact lost the detached position'
        );
        await send({
          type: 'set-page',
          player: false,
          library: false,
          home: false,
          update: false,
          tagEditor: true
        });
        await wait(() => !child.isVisible(), 'Detached Lists stayed visible on Tags');
        assert.equal(errors.length, 0, errors.join('\n'));
        console.log(
          'PASS: Compact/full/Tags navigation hides detached Lists; scan updates and late close events do not reopen it or hide regular Lists'
        );
        owner.destroy();
        bridge.close();
        app.quit();
        return;
      }
      if (process.argv.includes('--follow')) {
        // Keep target calculation real, but finish scrolling in this hidden window
        // without depending on Chromium's off-screen animation scheduling.
        await js(
          "const scrollTo=Element.prototype.scrollTo;Element.prototype.scrollTo=function(options,...args){return scrollTo.call(this,typeof options==='object'?{...options,behavior:'instant'}:options,...args)};void 0"
        );
        await send({ type: 'load-playlist', playlistTracks: tracks.slice(0, 12) });
        await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
        for (const docked of [true, false]) {
          bridge.setDocked(child.webContents, docked);
          child.setSize(440, 300);
          for (const kind of ['files', 'playlist']) {
            await send({ type: 'set-list-type', listType: kind });
            await wait(
              () => js("!!document.querySelector('.compact-follow-track')"),
              'Follow control is missing'
            );
            if ((await state()).listScroll)
              await js("document.querySelector('.compact-follow-track').click()");
            await wait(
              async () => !(await state()).listScroll,
              'Follow off did not reach playback owner'
            );
            const rows = (await state())[kind === 'files' ? 'tracks' : 'playlistTracks'];
            const playbackList = kind === 'files' ? 'tracklistActive' : 'playlistActive';
            await send({
              type: 'select-track',
              track: rows[0],
              index: 0,
              list: playbackList,
              queue: rows,
              play: true
            });
            const scroller = kind === 'files' ? '.files-list' : '.playlist-list';
            await wait(
              () => js("!!document.querySelector('" + scroller + "')"),
              'Follow test scroller missing'
            );
            await js(
              "document.querySelector('" +
                scroller +
                "').scrollTop=500;document.querySelector('" +
                scroller +
                "').dispatchEvent(new Event('scroll'))"
            );
            await sleep(100);
            const browsing = await js("document.querySelector('" + scroller + "').scrollTop");
            assert.ok(browsing > 80, 'Follow test did not scroll away');
            await send({
              type: 'select-track',
              track: rows[1],
              index: 1,
              list: playbackList,
              queue: rows,
              play: true
            });
            await sleep(100);
            assert.ok(
              Math.abs(
                (await js("document.querySelector('" + scroller + "').scrollTop")) - browsing
              ) < 5,
              'Follow off moved the browsing position'
            );
            await js("document.querySelector('.compact-follow-track').click()");
            await wait(
              async () => (await state()).listScroll === true,
              'Follow on did not reach playback owner'
            );
            await wait(
              () =>
                js(
                  "(()=>{const list=document.querySelector('" +
                    scroller +
                    "'),row=list.querySelector('.item.active');return !!row && row.getBoundingClientRect().top>=list.getBoundingClientRect().top-2 && row.getBoundingClientRect().bottom<=list.getBoundingClientRect().bottom+2})()"
                ),
              'Follow on did not return to playback: ' + kind + ' docked=' + docked
            );
            assert.equal(
              await js(
                "document.querySelector('.compact-follow-track').getAttribute('aria-pressed')"
              ),
              'true'
            );
          }
        }

        assert.equal(errors.length, 0, errors.join('\n'));
        console.log(
          'PASS: Compact follow playback — Tracks and Playlist, docked and detached, Off retains browsing and On returns to playback'
        );
        owner.destroy();
        bridge.close();
        app.quit();
        return;
      }
      assert.equal(await js('typeof window.ipcApi.mpvLoad'), 'undefined');
      let layout = await js(
        "(()=>{const c=document.querySelector('.compact-lists').getBoundingClientRect(),r=document.querySelector('.results').getBoundingClientRect();return {width:c.width,height:c.height,top:r.top,bottom:r.bottom}})()"
      );
      assert.equal(layout.width, 440);
      assert.equal(layout.height, 500);
      assert.ok(layout.top >= 95 && layout.bottom <= 500, JSON.stringify(layout));
      assert.equal(
        await js(
          "getComputedStyle(document.querySelector('.compact-lists-header')).webkitAppRegion"
        ),
        'drag'
      );
      assert.equal(
        await js("getComputedStyle(document.querySelector('.compact-lists-dock')).webkitAppRegion"),
        'no-drag'
      );
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("document.querySelector('.compact-lists').dataset.docked==='false'"),
        'Detach did not reach Lists'
      );
      child.setBounds({ x: 200, y: 140, width: 480, height: 560 });
      await sleep(100);
      const floating = { ...child.getBounds() };
      owner.setPosition(400, 100);
      await sleep(100);
      assert.deepEqual(child.getBounds(), floating, 'Detached Lists followed Compact');
      await js("document.querySelector('.compact-lists-hide').click()");
      await wait(
        async () => (await state()).miniModePlaylist === false,
        'Detached Lists did not hide'
      );
      await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
      await wait(
        () => js("getComputedStyle(document.querySelector('.list-surface')).display==='contents'"),
        'Detached Lists did not reopen'
      );
      assert.deepEqual(child.getBounds(), floating, 'Detached window position or size was lost');
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("document.querySelector('.compact-lists').dataset.docked==='true'"),
        'Dock button did not reattach'
      );
      assert.equal(child.getBounds().x, owner.getBounds().x + owner.getBounds().width);
      assert.deepEqual(child.getSize(), [440, 500], 'Dock did not restore starting size');
      assert.equal(
        await js("!!document.querySelector('.compact-lists-maximize')"),
        false,
        'Maximize is visible while docked'
      );
      const dockedBounds = { ...child.getBounds() };
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("!!document.querySelector('.compact-lists-maximize')"),
        'Detached maximize button is missing'
      );
      assert.deepEqual(
        child.getBounds(),
        dockedBounds,
        'Detach moved away from the current docked position'
      );
      for (const width of [440, 720, 1100, 1480]) {
        child.setBounds({ x: 100, y: 80, width, height: 850 });
        await wait(() => js('window.innerWidth===' + width), 'Expanded viewport did not resize');
        const fields = await js(
          "(()=>{const row=document.querySelector('.playlist-list [data-playlist-row]'),shown=label=>row.querySelector('[data-field=\"'+label+'\"]').getBoundingClientRect().width>0;return {results:document.querySelector('.results').getBoundingClientRect().width,root:document.querySelector('.compact-lists').getBoundingClientRect().width,primaryDisplay:getComputedStyle(row.querySelector('.track-facts--primary')).display,row:row.getBoundingClientRect().width,primary:shown('Genre'),audio:shown('Sample rate'),extended:shown('Composer'),labels:row.querySelector('.track-field-label').getBoundingClientRect().width,scroll:document.querySelector('.playlist-list').scrollWidth>document.querySelector('.playlist-list').clientWidth}})()"
        );
        assert.equal(
          fields.primary,
          width >= 600,
          'Primary details at ' +
            width +
            ' ' +
            JSON.stringify({ bounds: child.getBounds(), fields })
        );
        assert.equal(fields.audio, width >= 960, 'Audio details at ' + width);
        assert.equal(fields.extended, width >= 1400, 'Extended details at ' + width);
        if (width >= 600)
          assert.ok(
            fields.labels > 10 && fields.scroll,
            'Wide Lists lost labels or horizontal scrolling'
          );
      }
      const normal = { ...child.getBounds() };
      await js("document.querySelector('.compact-lists-maximize').click()");
      await wait(
        () =>
          js(
            "document.querySelector('.compact-lists-maximize')?.getAttribute('aria-label')==='Restore Lists'"
          ),
        'Maximize button did not become Restore'
      );
      assert.equal(child.isMaximized(), true);
      assert.deepEqual(owner.getSize(), [290, 350]);
      await js("document.querySelector('.compact-lists-maximize').click()");
      await wait(() => !child.isMaximized(), 'Restore did not return to normal size');
      assert.deepEqual(child.getBounds(), normal);
      await js("document.querySelector('.compact-lists-maximize').click()");
      await wait(() => child.isMaximized(), 'Second maximize failed');
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("document.querySelector('.compact-lists').dataset.docked==='true'"),
        'Dock from maximized failed'
      );
      assert.equal(child.isMaximized(), false);
      assert.deepEqual(child.getSize(), [440, 500]);
      assert.ok(
        child.getBounds().x >= owner.getBounds().x + owner.getBounds().width ||
          child.getBounds().x + child.getBounds().width <= owner.getBounds().x,
        'Docked Lists overlaps Compact'
      );
      owner.setAlwaysOnTop(true, process.platform === 'win32' ? 'pop-up-menu' : 'floating');
      await wait(() => child.isAlwaysOnTop(), 'Detached Lists did not inherit Always on Top');
      owner.setAlwaysOnTop(false);
      await wait(() => !child.isAlwaysOnTop(), 'Lists did not clear Always on Top');
      let prevented = false;
      child.emit(
        'will-move',
        {
          preventDefault() {
            prevented = true;
          }
        },
        { x: 230, y: 160, width: 480, height: 560 }
      );
      assert.equal(prevented, true);
      assert.deepEqual(child.getPosition(), [230, 160]);
      assert.deepEqual(owner.getPosition(), [-60, 160]);
      assert.equal(await js("document.querySelector('.compact-lists').dataset.docked"), 'true');
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("document.querySelector('.compact-lists').dataset.docked==='false'"),
        'Detach did not release Lists'
      );
      child.setPosition(330, 200);
      assert.deepEqual(owner.getPosition(), [-60, 160]);
      await js("document.querySelector('.compact-lists-dock').click()");
      await wait(
        () => js("document.querySelector('.compact-lists').dataset.docked==='true'"),
        'Lists did not dock after dragging'
      );
      child.setSize(440, 500);
      await sleep(100);
      await js("document.querySelector('[data-playlist-row] .track-details').click()");
      await wait(
        async () => (await state()).active === 'track-0',
        'Selection did not reach playback owner'
      );
      await send({ type: 'pauseplay' });
      await wait(
        () => js("!!document.querySelector('.item.active')"),
        'Owner playback highlight did not return to companion'
      );
      await js("document.querySelector('.playlist-liked').click()");
      await wait(
        async () => (await state()).playlistOrigin === 'liked',
        'Streaming liked load failed'
      );
      assert.equal((await state()).playlistTracks.length, 12);
      assert.equal(liked, 1);
      await js("document.querySelector('.playlist-liked').click()");
      await sleep(100);
      assert.equal(liked, 1);
      const order = (await state()).playlistTracks.map((t) => t.track_id);
      await send({ type: 'playlist-shuffle' });
      await sleep(100);
      await send({ type: 'playlist-shuffle' });
      await sleep(100);
      assert.deepEqual(
        (await state()).playlistTracks.map((t) => t.track_id),
        order
      );
      await js(
        "document.querySelector('.playlist-drag-handle').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true}))"
      );
      await wait(
        async () => (await state()).playlistTracks[0].track_id === 'track-1',
        'Reordering did not reach owner'
      );
      await js("document.querySelector('#playlist-save').click()");
      await wait(() => !!saved, 'Save did not use companion playlist');
      assert.equal(saved[0].track_id, 'track-1');
      await wait(
        () => js("document.querySelector('[data-playlist-row] .track-details').id==='track-1'"),
        'Companion did not show acknowledged order'
      );
      assert.equal(await js("document.documentElement.classList.contains('basic')"), true);
      await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      assert.ok(await js("document.querySelectorAll('[data-playlist-row]').length>=8"));
      fs.writeFileSync(
        path.join(os.tmpdir(), 'mm-companion-preview.png'),
        (await child.webContents.capturePage()).toPNG()
      );
      await js("document.querySelector('.compact-lists-hide').click()");
      await wait(
        async () => (await state()).miniModePlaylist === false,
        'Close did not hide Lists'
      );
      assert.equal(child.isDestroyed(), false);
      const before = (await state()).active;
      await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
      await wait(
        () => js("getComputedStyle(document.querySelector('.list-surface')).display==='contents'"),
        'Reopen failed'
      );
      assert.equal((await state()).active, before);
      await send({ type: 'set-list-type', listType: 'files' });
      await send({ type: 'list-scroll-option' });
      await wait(
        () => js("document.querySelectorAll('.files-list .item').length>5"),
        'Tracks did not load'
      );
      await js(
        "document.querySelector('.files-list').scrollTop=700;document.querySelector('.files-list').dispatchEvent(new Event('scroll'))"
      );
      await sleep(150);
      const scroll = await js("document.querySelector('.files-list').scrollTop");
      assert.ok(scroll > 500);
      await send({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false });
      await sleep(100);
      await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
      await sleep(200);
      assert.ok(
        Math.abs((await js("document.querySelector('.files-list').scrollTop")) - scroll) < 5,
        'Browsing position was lost'
      );
      child.setSize(290, 650);
      await sleep(100);
      assert.deepEqual(owner.getSize(), [290, 350]);
      const small = await js("document.querySelector('.results').getBoundingClientRect().width");
      assert.ok(small <= 290 && small > 270);
      child.setSize(520, 600);
      await sleep(100);
      assert.ok(await js("document.querySelector('.results').getBoundingClientRect().width>500"));
      await send({ type: 'set-list-type', listType: 'albums' });
      await wait(
        () => js("document.querySelectorAll('.albums-list .item-albumname').length===2"),
        'Album headers did not render'
      );
      await js("document.querySelector('.albums-list .item-albumtrack').click()");
      await wait(
        () => js("document.querySelectorAll('.albums-list .albumtrack').length===3"),
        'Expanded album tracks did not load'
      );
      if (!child.webContents.debugger.isAttached()) child.webContents.debugger.attach('1.3');
      await child.webContents.debugger.sendCommand('DOM.enable');
      await child.webContents.debugger.sendCommand('CSS.enable');
      for (const theme of ['basic', 'theme-1']) {
        await send({ type: 'set-main-theme', mainTheme: theme });
        for (const width of [290, 440, 700]) {
          child.setSize(width, 600);
          await sleep(100);
          const geometry = await js(
            "(()=>{const rect=e=>e.getBoundingClientRect();return {tabBottom:rect(document.querySelector('.tabs .tab.active')).bottom,line:rect(document.querySelector('.results')).top,albums:[...document.querySelectorAll('.albums-list .item-albumname')].map(name=>{const item=name.closest('.item'),menu=item.querySelector('.item-menu'),plus=item.querySelector('.item-albumtrack'),tracks=item.querySelector('.albumtracks');return {row:rect(item).width,name:rect(name).width,menu:rect(menu).width,plus:rect(plus).width,ordered:rect(plus).right<=rect(name).left && rect(name).right<=rect(menu).left,tracks:tracks ? rect(tracks).width : null}})}})()"
          );
          assert.ok(
            Math.abs(geometry.tabBottom - geometry.line) <= 1,
            'Tabs are floating above the list divider: ' + JSON.stringify(geometry)
          );
          assert.ok(
            await js(
              "document.querySelector('.albums-list .hasmoretracks').getBoundingClientRect().height<48"
            ),
            'Album footer was squeezed into a narrow column'
          );
          const sortPosition = await js(
            "(()=>{const sorts=document.querySelector('.compact-sort-menu').getBoundingClientRect(),tabs=document.querySelector('.tabs').getBoundingClientRect();return {right:sorts.right,tabs:tabs.left,height:sorts.height}})()"
          );
          assert.ok(
            sortPosition.right <= sortPosition.tabs && sortPosition.height <= 24,
            'Sort controls overlap the tabs'
          );
          for (const album of geometry.albums) {
            assert.ok(
              album.name > album.row - 85,
              'Album name is squeezed: ' + JSON.stringify(album)
            );
            assert.ok(
              album.menu <= 26 && album.plus <= 26 && album.ordered,
              'Album controls stretch or overlap: ' + JSON.stringify(album)
            );
            if (album.tracks !== null)
              assert.ok(album.tracks > album.row - 20, 'Expanded tracks do not span the row');
          }
          if (width === 440) {
            const selector = '.albums-list #album-one';
            for (const expanded of [true, false]) {
              if (!expanded) {
                await js("document.querySelector('" + selector + " .item-albumtrack').click()");
                await wait(
                  () =>
                    js(
                      "!!document.querySelector('" +
                        selector +
                        "') && !document.querySelector('" +
                        selector +
                        " .albumtracks')"
                    ),
                  'Album did not collapse for hover check'
                );
              }
              const before = await js(
                "getComputedStyle(document.querySelector('" + selector + "')).backgroundColor"
              );
              const { root: documentRoot } =
                await child.webContents.debugger.sendCommand('DOM.getDocument');
              const { nodeId } = await child.webContents.debugger.sendCommand('DOM.querySelector', {
                nodeId: documentRoot.nodeId,
                selector
              });
              assert.ok(nodeId, 'Album hover target is missing');
              await child.webContents.debugger.sendCommand('CSS.forcePseudoState', {
                nodeId,
                forcedPseudoClasses: ['hover']
              });
              const hover = await js(
                "(()=>{const row=document.querySelector('" +
                  selector +
                  "'),selected=row.classList.contains('album-selected'),playing=row.classList.contains('album-playing'),probe=document.createElement('i');probe.style.background=selected?'var(--active)':'var(--item-hover)';row.append(probe);const result={color:getComputedStyle(row).backgroundColor,expected:getComputedStyle(probe).backgroundColor,selected,playing};probe.remove();return result})()"
              );
              assert.equal(
                hover.color,
                hover.expected,
                'Compact hover differs from the theme: ' + theme + ' expanded=' + expanded
              );
              if (!hover.selected && !hover.playing)
                assert.notEqual(
                  hover.color,
                  before,
                  'Album hover is invisible: ' + theme + ' expanded=' + expanded
                );
              await child.webContents.debugger.sendCommand('CSS.forcePseudoState', {
                nodeId,
                forcedPseudoClasses: []
              });
              assert.equal(
                await js(
                  "getComputedStyle(document.querySelector('" + selector + "')).backgroundColor"
                ),
                before,
                'Hover changed the persistent album state'
              );
            }
            await js("document.querySelector('" + selector + " .item-albumtrack').click()");
            await wait(
              () => js("document.querySelectorAll('" + selector + " .albumtrack').length===3"),
              'Album did not expand after hover check'
            );
          }
          for (const source of ['files', 'playlist']) {
            await wait(
              () =>
                js(
                  "(()=>{const button=document.querySelector('.albums-list .albumtrack .album-track-play');if(!button || !button.getBoundingClientRect().width)return false;button.click();return true;})()"
                ),
              'Album preview button was not available at ' + width + 'px in ' + theme
            );
            await wait(
              async () => (await state()).activeList === 'albumTracksActive',
              'Album preview did not start'
            );
            await send({ type: 'set-list-type', listType: source });
            const selector = source === 'files' ? '.files-list' : '.playlist-list';
            await wait(
              () =>
                js("document.querySelector('" + selector + "').getBoundingClientRect().height>0"),
              'Destination list did not appear'
            );
            await wait(
              () =>
                js(
                  "(()=>{const track=document.querySelector('" +
                    selector +
                    " .track-details');if(!track || !track.getBoundingClientRect().width)return false;track.click();return true;})()"
                ),
              'Destination track was not available in ' + source
            );
            await wait(
              async () =>
                (await state()).activeList ===
                (source === 'files' ? 'tracklistActive' : 'playlistActive'),
              'Playback source did not change'
            );
            await send({ type: 'set-list-type', listType: 'albums' });
            await wait(
              () =>
                js(
                  "!!document.querySelector('.albums-list .albumtrack.is-remembered')?.getBoundingClientRect().width"
                ),
              'Remembered album track did not return'
            );
            const remembered = await js(
              "(()=>{const row=document.querySelector('.albums-list .albumtrack.is-remembered'),button=row.querySelector('.album-track-play'),title=row.querySelector('.album-track-title');return {row:row.getBoundingClientRect().width,button:button.getBoundingClientRect().width,title:title.getBoundingClientRect().width,text:title.textContent}})()"
            );
            assert.ok(
              remembered.button > remembered.row / 2 && remembered.title > 30,
              'Remembered album title is clipped after ' +
                source +
                ' at ' +
                width +
                'px in ' +
                theme +
                ': ' +
                JSON.stringify(remembered)
            );
            assert.equal(remembered.text, 'Title 0');
          }
          if (theme === 'basic' && width === 440)
            fs.writeFileSync(
              path.join(os.tmpdir(), 'mm-compact-albums-preview.png'),
              (await child.webContents.capturePage()).toPNG()
            );
        }
      }
      await send({ type: 'set-main-theme', mainTheme: 'basic' });
      await send({ type: 'set-list-type', listType: 'files' });
      for (const kind of ['files', 'albums']) {
        await send({ type: 'set-list-type', listType: kind });
        await wait(
          () =>
            js(
              "document.querySelector('.compact-sort-menu button')?.getAttribute('aria-label').includes('" +
                (kind === 'files' ? 'tracks' : 'albums') +
                "')"
            ),
          'Sort arrows did not follow the current list'
        );
        for (const order of ['ASC', 'DESC']) {
          const start = sortReads.length;
          await js("document.querySelector('.compact-sort-menu #" + order + "').click()");
          await wait(
            () => sortReads.slice(start).some((read) => read.kind === kind && read.sort === order),
            'Compact sort did not reach the existing query: ' + kind + ' ' + order
          );
          await wait(
            () =>
              js(
                "document.querySelector('.compact-sort-menu #" +
                  order +
                  "').getAttribute('aria-pressed')==='true'"
              ),
            'Sort arrow did not show its selected state'
          );
        }
      }
      await send({ type: 'set-list-type', listType: 'playlist' });
      await wait(
        () => js("!document.querySelector('.compact-sort-menu')"),
        'Playlist shows catalog sort arrows'
      );
      await send({ type: 'set-list-type', listType: 'files' });
      const hiddenReads = reads;
      await send({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false });
      await sleep(100);
      await send({ type: 'catalog-changed', kind: 'files' });
      await sleep(150);
      assert.ok(reads > hiddenReads, 'Playback owner did not refresh hidden Tracks');
      await send({
        type: 'select-track',
        track: tracks[79],
        index: 79,
        list: 'tracklistActive',
        play: true
      });
      await send({ type: 'advance-track', direction: 1, play: true, ended: true });
      await wait(
        async () => (await state()).active === 'track-80',
        'Hidden Lists stopped playback at a page boundary'
      );
      assert.equal((await state()).pause, false);
      assert.equal(errors.length, 0, errors.join('\n'));
      console.log(
        'PASS: two isolated Electron renderers — selection, owner highlight, streamed Likes, no reload, shuffle, reordering, M3U order, hide/reopen, owner-only paging, hidden page advance and no playback API'
      );
      owner.destroy();
      assert.equal(
        child.isDestroyed(),
        true,
        'Closing Compact did not close its owned Lists window'
      );
      bridge.close();
      app.quit();
    } catch (error) {
      console.error(error);
      child?.destroy();
      owner?.destroy();
      app.exit(1);
    }
  });
}
