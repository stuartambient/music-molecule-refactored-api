import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createApplicationRestart } from '../src/main/applicationRestart.js';
import { createRequire } from 'node:module';
import {
  launchFiles,
  createFileActivationInbox,
  registerFileActivation
} from '../src/main/fileActivation.js';
import { prepareExplorerMusic } from '../src/main/explorerMusic.js';
import { createExplorerOpenController } from '../src/renderer/src/utility/explorerOpen.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
const require = createRequire(import.meta.url);
const types = require('../src/shared/explorerFileTypes.cjs');
const a = { track_id: 'a', audiotrack: 'C:/Music/a.mp3', temporary: true };
const b = { track_id: 'b', audiotrack: 'C:/Music/b.flac' };
const initial = () => ({
  playbackRequest: 0,
  playlistTracks: [a],
  tracks: [],
  listSelections: {},
  activeList: '',
  pause: true,
  player: false,
  library: true,
  minimalmode: true,
  miniModePlaylist: true
});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

test('launch arguments preserve spaces, Unicode, relative and UNC paths but reject switches and URLs', () => {
  assert.deepEqual(
    launchFiles(
      [
        'mm.exe',
        '--test-profile',
        'C:\\Music\\Björk - a.mp3',
        'b.FLAC',
        '\\\\server\\music\\c.opus',
        'https://bad/a.mp3',
        'file:///C:/a.mp3',
        'notes.txt',
        'C:/bad\0.mp3'
      ],
      'C:\\Music',
      true,
      'win32'
    ),
    ['C:\\Music\\Björk - a.mp3', 'C:\\Music\\b.FLAC', '\\\\server\\music\\c.opus']
  );
  assert.deepEqual(
    launchFiles(['electron', 'out/main/index.js', './a.m3u8'], '/music', false, 'linux'),
    ['/music/a.m3u8']
  );
});

test('startup requests wait for renderer readiness, nearby launches batch, and IDs are one use', () => {
  let tick,
    shows = 0;
  const messages = [];
  const inbox = createFileActivationInbox({
    schedule: (fn) => {
      tick = fn;
      return 1;
    },
    cancel() {}
  });
  inbox.enqueue(['a.mp3']);
  tick();
  inbox.enqueue(['b.flac']);
  inbox.connect(
    (request) => messages.push(request),
    () => shows++
  );
  assert.equal(messages.length, 1);
  assert.equal(messages[0].count, 2);
  assert.deepEqual(inbox.take(messages[0].id), ['a.mp3', 'b.flac']);
  assert.throws(() => inbox.take(messages[0].id));
  inbox.enqueue([]);
  assert.equal(shows, 1);
  inbox.enqueue(['c.mp3']);
  inbox.enqueue(['d.mp3']);
  tick();
  assert.equal(messages.at(-1).count, 2);
  inbox.disconnect();
  inbox.connect(
    (request) => messages.push(request),
    () => {}
  );
  assert.deepEqual(inbox.take(messages.at(-1).id), ['c.mp3', 'd.mp3']);
  inbox.close();
});

test('second launches forward only supported paths and a secondary process does not initialize app handlers', () => {
  const app = new EventEmitter();
  app.isPackaged = true;
  const received = [];
  let data;
  app.requestSingleInstanceLock = (value) => {
    data = value;
    return true;
  };
  const inbox = { enqueue: (paths) => received.push(paths), close() {} };
  assert(
    registerFileActivation(app, inbox, {
      argv: ['mm.exe', 'a.mp3'],
      cwd: 'C:/Music',
      platform: 'win32'
    })
  );
  assert.deepEqual(data.files, ['C:\\Music\\a.mp3']);
  app.emit('second-instance', {}, ['mm.exe'], 'C:/Music', {
    files: ['C:/Music/b.flac', 'https://bad/c.mp3']
  });
  assert.deepEqual(received.at(-1), ['C:\\Music\\b.flac']);
  const other = new EventEmitter();
  other.isPackaged = true;
  other.requestSingleInstanceLock = () => false;
  assert.equal(registerFileActivation(other, inbox, { argv: ['mm.exe'], cwd: 'C:/Music' }), false);
  assert.equal(other.listenerCount('second-instance'), 0);
});

test('audio and M3U selections use existing loaders, preserve selection order and report failures', async () => {
  const calls = [];
  const result = await prepareExplorerMusic(['a.mp3', 'list.m3u8', 'broken.m3u', 'b.flac'], {
    prepareAudio: async (files) => {
      calls.push(files);
      return { tracks: [files[0] === 'a.mp3' ? a : b], skippedCount: 0, examples: [] };
    },
    readPlaylist: async (file) => {
      if (file === 'broken.m3u') throw new Error('Missing');
      return { tracks: [b, a], unavailableCount: 1, examples: [] };
    }
  });
  assert.deepEqual(calls, [['a.mp3'], ['b.flac']]);
  assert.deepEqual(result.tracks, [a, b, a, b]);
  assert.equal(result.skippedCount, 2);
  assert.equal(result.examples[0].path, 'broken.m3u');
});

test('Explorer opens in the full player, replaces the playlist, starts playing and retains list access', async () => {
  let state = initial(),
    closed = 0;
  const controller = createExplorerOpenController({
    getState: () => state,
    dispatch: (action) => (state = reducer(state, action)),
    load: async () => ({ tracks: [b, a], skippedCount: 0 }),
    beforeOpen: async () => closed++
  });
  await controller.open({ id: 'open-1' });
  assert.equal(closed, 1);
  assert.deepEqual(state.playlistTracks, [b, a]);
  assert.equal(state.active, b.track_id);
  assert.equal(state.pause, false);
  assert.equal(state.activeList, 'playlistActive');
  assert.equal(state.listType, 'playlist');
  assert(state.player && !state.library && !state.minimalmode && !state.miniModePlaylist);
  const normal = reducer(initial(), { type: 'drop-tracks', tracks: [b], mode: 'play' });
  assert(normal.library && normal.minimalmode, 'Normal drag/drop layout changed');
});

test('empty/failed selections retain playback and stale loads cannot replace newer user playback', async () => {
  let state = initial();
  const dispatch = (action) => (state = reducer(state, action));
  const waiting = deferred();
  const controller = createExplorerOpenController({
    getState: () => state,
    dispatch,
    load: () => waiting.promise
  });
  const work = controller.open({ id: 'old' });
  state = { ...state, playbackRequest: 2 };
  waiting.resolve({ tracks: [b], skippedCount: 0 });
  await work;
  assert.deepEqual(state.playlistTracks, [a]);
  for (const load of [
    async () => ({ tracks: [], skippedCount: 1, examples: [] }),
    async () => {
      throw new Error('Missing');
    }
  ]) {
    await createExplorerOpenController({ getState: () => state, dispatch, load }).open({
      id: 'empty'
    });
    assert.deepEqual(state.playlistTracks, [a]);
    assert(state.musicNotice.message.includes('kept'));
  }
});

test('only main player can claim issued Explorer IDs; MSIX registers explicit multiselection without default takeover', () => {
  assert(canRequest('main', 'invoke', 'load-explorer-files'));
  assert(!canRequest('editor', 'invoke', 'load-explorer-files'));
  validateIpcArguments('load-explorer-files', ['issued-id']);
  assert.throws(() => validateIpcArguments('load-explorer-files', [['C:/music/a.mp3']]));
  const xml = require('./msixTestConfig.cjs').manifest('1.0.18.0');
  assert.equal((xml.match(/MultiSelectModel="Player"/g) || []).length, 2);
  assert(xml.includes('windows.fileExplorerContextMenus'));
  assert(xml.includes('windows.comServer'));
  assert(xml.includes('A4EDC5A8-2598-486A-9D71-401B2EA78833'));
  for (const ext of types.extensions) assert(xml.includes(`<uap:FileType>.${ext}</uap:FileType>`));
  const config = require('js-yaml').load(
    require('node:fs').readFileSync('electron-builder.yml', 'utf8')
  );
  assert.deepEqual(
    config.fileAssociations.flatMap((item) => item.ext),
    types.extensions
  );
});

test('user playback during artwork collapse cancels activation and clears its busy notice', async () => {
  let state = initial();
  const dispatch = (action) => (state = reducer(state, action));
  const controller = createExplorerOpenController({
    getState: () => state,
    dispatch,
    load: async () => ({ tracks: [b], skippedCount: 0 }),
    beforeOpen: async () => {
      state = { ...state, playbackRequest: 5 };
    }
  });
  await controller.open({ id: 'artwork' });
  assert.deepEqual(state.playlistTracks, [a]);
  assert.equal(state.musicNotice, null);
});


test('Settings restart keeps launch switches but does not replay original Explorer files', () => {
  const original = process.argv;
  try {
    process.argv = ['mm.exe', '--test-profile', 'C:/Music/a.mp3', 'C:/Music/test.m3u8'];
    const app = new EventEmitter(); let args;
    app.quit = () => {}; app.relaunch = value => args = value.args;
    createApplicationRestart({ app, development: false, getBlockReason: () => '' })();
    app.emit('will-quit');
    assert.deepEqual(args, ['--test-profile']);
  } finally { process.argv = original; }
});


test('append commands retain playing track, seek position, mode and selection order', async () => {
  let state = reducer(initial(), { type: 'drop-tracks', tracks: [a], mode: 'play' });
  state = { ...state, playbackStartTime: 42, duration: 90, minimalmode: true };
  const before = state;
  const controller = createExplorerOpenController({ getState: () => state,
    dispatch: action => state = reducer(state, action), load: async () => ({ tracks: [b], skippedCount: 0 }),
    beforeOpen: () => { throw new Error('Append must not collapse artwork or change the view'); } });
  await controller.open({ id: 'append', mode: 'append' });
  assert.deepEqual(state.playlistTracks, [a, b]);
  for (const key of ['playbackRequest','active','pause','playbackStartTime','duration','minimalmode']) assert.equal(state[key], before[key], key);
});

test('play and append requests retain their modes across startup and second-instance delivery', () => {
  const notifications = [];
  const inbox = createFileActivationInbox({ schedule: () => 1, cancel() {} });
  inbox.enqueue(['a.mp3'], 'play'); inbox.enqueue(['b.flac'], 'append');
  inbox.connect(request => notifications.push(request), () => {});
  assert.deepEqual(notifications.map(request => request.mode), ['play','append']);
  assert.deepEqual(inbox.takeRequest(notifications[1].id), { files: ['b.flac'], mode: 'append' });
  const app = new EventEmitter(); app.isPackaged = true;
  let payload; app.requestSingleInstanceLock = data => { payload = data; return true; };
  const calls = [];
  registerFileActivation(app, { enqueue: (files, mode) => calls.push({files,mode}), close() {} },
    { argv: ['mm.exe', '--mm-explorer-append', 'a.mp3'], cwd: 'C:/Music', platform: 'win32' });
  assert.equal(payload.mode, 'append'); assert.equal(calls[0].mode, 'append');
  app.emit('second-instance', {}, ['mm.exe'], 'C:/Music', { files: ['b.mp3'], mode: 'append' });
  assert.equal(calls.at(-1).mode, 'append');
  inbox.close();
});

test('concurrent append requests keep their order without cancelling after user playback changes', async () => {
  let state = initial(); const first = deferred();
  const controller = createExplorerOpenController({ getState: () => state, dispatch: action => state = reducer(state, action),
    load: id => id === 'first' ? first.promise : Promise.resolve({tracks:[a],skippedCount:0}) });
  const one = controller.open({id:'first',mode:'append'});
  const two = controller.open({id:'second',mode:'append'});
  state = { ...state, playbackRequest: 10 };
  first.resolve({tracks:[b],skippedCount:0}); await Promise.all([one,two]);
  assert.deepEqual(state.playlistTracks, [a,b,a]); assert.equal(state.playbackRequest, 10);
});
