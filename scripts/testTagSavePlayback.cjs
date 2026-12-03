/* global __filename, Buffer, setTimeout */
const process = require('node:process'),
  console = require('node:console');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-tag-playback-'));
  try {
    const env = { ...process.env, TAG_PLAYBACK_TEST_ROOT: root };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = require('node:child_process').spawnSync(require('electron'), [__filename], {
      env,
      stdio: 'inherit',
      windowsHide: true,
      timeout: 90000
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-tag-playback-'));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow, protocol } = require('electron');
  const root = process.env.TAG_PLAYBACK_TEST_ROOT;
  app.setPath('userData', path.join(root, 'profile'));
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('mute-audio');
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'streaming',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true
      }
    }
  ]);
  const hooks = require('node:module').registerHooks({
    resolve(specifier, context, next) {
      try {
        return next(specifier, context);
      } catch (error) {
        if (specifier.startsWith('.') && !path.extname(specifier))
          return next(specifier + '.js', context);
        throw error;
      }
    }
  });
  app.whenReady().then(async () => {
    let win, service, db;
    try {
      const [
        { createStreamingHandler },
        { streamingUrl },
        { MpvService },
        { default: Database },
        { createAudioTracks },
        { parseMeta, insertFiles, updateFiles },
        { default: updateTags },
        { runTagSaveBatch },
        { expectedTagValues, verifyTagValues }
      ] = await Promise.all([
        import('../src/main/streamingProtocol.js'),
        import('../src/shared/streamingUrl.js'),
        import('../src/main/mpvService.js'),
        import('better-sqlite3'),
        import('../src/main/catalogSchema.js'),
        import('../src/main/utility/utils.js'),
        import('../src/main/updateTags.js'),
        import('../src/main/tagSaveWorkflow.js'),
        import('../src/main/tagVerification.js')
      ]);
      protocol.handle('streaming', createStreamingHandler());
      db = new Database(':memory:');
      db.exec(createAudioTracks);
      const html = path.join(root, 'player.html');
      fs.writeFileSync(html, '<!doctype html><html><body></body></html>');
      win = new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true, backgroundThrottling: false }
      });
      await win.loadFile(html);
      const image = path.join(root, 'front.png');
      fs.writeFileSync(
        image,
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8X8AAAAASUVORK5CYII=',
          'base64'
        )
      );
      const wait = async (predicate) => {
        const deadline = Date.now() + 10000;
        while (!(await predicate())) {
          if (Date.now() > deadline) throw Error('Playback did not reach the requested state');
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      };
      for (const backend of ['builtin', 'mpv'])
        for (const extension of ['mp3', 'flac']) {
          const file = path.join(root, backend + '.' + extension);
          const encoded = require('node:child_process').spawnSync(
            'ffmpeg',
            [
              '-v',
              'error',
              '-f',
              'lavfi',
              '-i',
              'sine=frequency=440:sample_rate=44100',
              '-t',
              '30',
              '-metadata',
              'title=Before edit',
              file
            ],
            { windowsHide: true }
          );
          if (encoded.error || encoded.status !== 0)
            throw Error(encoded.error?.message || encoded.stderr.toString());
          const [row] = await parseMeta([file], 'new', () => root);
          assert.equal(row.error, null);
          assert.equal(insertFiles(db, [row]).success, true);
          const sessionId = 'test-' + backend + '-' + extension;
          if (backend === 'builtin') {
            await win.webContents.executeJavaScript(
              `window.testAudio=new Audio(${JSON.stringify(streamingUrl(file))});testAudio.volume=0;testAudio.play()`
            );
            await wait(() => win.webContents.executeJavaScript('testAudio.currentTime>0.1'));
          } else {
            service = new MpvService({
              executable: path.resolve('vendor/mpv/windows-x64/mpv.exe'),
              extraArgs: ['--ao=null']
            });
            const loaded = await service.load(
              {
                sessionId,
                index: 0,
                source: 'albumTracksActive',
                gapless: false,
                startTime: 0,
                volume: 0,
                audioDevice: 'auto'
              },
              [row]
            );
            assert.equal(loaded.ok, true);
            await service.control(sessionId, 'pause', false);
            await wait(() => service.state.position > 0.1);
          }
          const before =
            backend === 'builtin'
              ? await win.webContents.executeJavaScript('testAudio.currentTime')
              : service.state.position;
          const edit = {
            id: file,
            track_id: row.track_id,
            updates: {
              title: 'Saved during playback',
              performers: 'Fixture artist',
              album: 'Fixture album',
              'picture-location': image
            }
          };
          const originalLog = console.log;
          let result;
          try {
            console.log = () => {};
            result = await runTagSaveBatch({
              db,
              edits: [edit],
              expect: expectedTagValues,
              write: (entry) => updateTags(db, [entry]),
              verify: verifyTagValues,
              parse: (files) => parseMeta(files, 'mod', () => root),
              save: (files) => updateFiles(db, files),
              inspect: (entry) => fs.promises.stat(entry)
            });
          } finally {
            console.log = originalLog;
          }
          assert.equal(result.status, 'success', JSON.stringify(result.outcomes));
          assert.equal(result.pending.length, 0);
          const saved = result.res.files[0];
          assert.equal(saved.title, 'Saved during playback');
          assert.equal(saved.performers, 'Fixture artist');
          assert.equal(saved.album, 'Fixture album');
          assert.equal(saved.pictures, 1);
          if (backend === 'builtin') {
            await wait(() =>
              win.webContents.executeJavaScript(`testAudio.currentTime>${before + 0.1}`)
            );
            assert.equal(
              await win.webContents.executeJavaScript('testAudio.paused || !!testAudio.error'),
              false
            );
            await win.webContents.executeJavaScript(
              'testAudio.pause();testAudio.removeAttribute("src");testAudio.load();'
            );
          } else {
            await wait(() => service.state.position > before + 0.1);
            assert.equal(service.session.sessionId, sessionId);
            assert.equal(service.state.paused, false);
            assert.ok(!service.state.error);
            await service.close();
            service = null;
          }
          console.log(
            `PASS ${backend}/${extension}: real tag and artwork writes, verification, catalog update and uninterrupted active playback on synthetic files`
          );
        }
      win.destroy();
      db.close();
      hooks.deregister();
      app.exit(0);
    } catch (error) {
      console.error(error);
      await service?.close();
      win?.destroy();
      db?.close();
      hooks.deregister();
      app.exit(1);
    }
  });
}
