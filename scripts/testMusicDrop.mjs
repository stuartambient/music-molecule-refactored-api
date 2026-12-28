import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createMusicDropBridge } from '../src/preload/musicDropBridge.js';
import { createMusicDropController } from '../src/renderer/src/utility/musicDrop.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { createExplorerOpenController } from '../src/renderer/src/utility/explorerOpen.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';

const track = (id) => ({
  track_id: id,
  audiotrack: path.resolve(id + '.wav'),
  title: id,
  temporary: true
});
const a = track('a'),
  b = track('b');
const initial = () => ({
  playbackRequest: 0,
  playlistTracks: [a],
  tracks: [],
  listSelections: {},
  activeList: '',
  pause: true,
  player: true
});
const fixture = (prepare) => {
  let state = initial();
  const dispatch = (action) => {
    state = reducer(state, action);
  };
  return {
    dispatch,
    getState: () => state,
    controller: createMusicDropController({ getState: () => state, dispatch, prepare })
  };
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test('preload resolves disk-backed files before IPC and rejects invalid drops', async () => {
  const calls = [];
  const drop = createMusicDropBridge(
    {
      invoke: async (...args) => {
        calls.push(args);
        return 'ok';
      }
    },
    { getPathForFile: (file) => file.disk || '' }
  );
  assert.equal(await drop([{ disk: a.audiotrack }, { disk: b.audiotrack }]), 'ok');
  assert.deepEqual(calls, [['prepare-dropped-files', [a.audiotrack, b.audiotrack]]]);
  await assert.rejects(drop([{}]), /file manager/);
  await assert.rejects(drop([]), /10,000/);
  await assert.rejects(drop(new Array(10001).fill({})), /10,000/);
  assert.equal(calls.length, 1);
  validateIpcArguments('prepare-dropped-files', [[a.audiotrack]], 'main');
  for (const payload of [
    [],
    ['relative.wav'],
    ['https://example.com/a.wav'],
    new Array(10001).fill(a.audiotrack)
  ])
    assert.throws(() => validateIpcArguments('prepare-dropped-files', [payload], 'main'));
  assert.equal(canRequest('main', 'invoke', 'prepare-dropped-files'), true);
  for (const role of ['recovery', 'editor', 'cover', 'tag-cover'])
    assert.equal(canRequest(role, 'invoke', 'prepare-dropped-files'), false);
});

test('player drops append and play the new selection, and playlist drops append without interrupting it', async () => {
  const f = fixture(async () => ({ tracks: [b, a], skippedCount: 0 }));
  await f.controller.drop([], 'play');
  assert.deepEqual(f.getState().playlistTracks, [a, b, a]);
  assert.equal(f.getState().newtrack, 1);
  assert(f.getState().player && !f.getState().library);
  assert.equal(f.getState().active, 'b');
  assert.equal(f.getState().pause, false);
  assert.equal(f.getState().playbackStartTime, 0);
  assert.equal(f.getState().activeList, 'playlistActive');
  assert.equal(f.getState().listType, 'playlist');
  const request = f.getState().playbackRequest;
  await f.controller.drop([], 'append');
  assert.deepEqual(f.getState().playlistTracks, [a, b, a, b, a]);
  assert.equal(f.getState().playbackRequest, request);
  assert.equal(f.getState().active, 'b');
});

test('unreadable drops keep the current queue and explain the skipped files', async () => {
  const f = fixture(async () => ({
    tracks: [],
    skippedCount: 1,
    examples: [{ path: 'bad.wav', message: 'Unreadable' }]
  }));
  await f.controller.drop([], 'play');
  assert.deepEqual(f.getState().playlistTracks, [a]);
  assert.equal(f.getState().playbackRequest, 0);
  assert.equal(f.getState().musicNotice.entryCount, 1);
  const failed = fixture(async () => {
    throw new Error('fixture failure');
  });
  await failed.controller.drop([], 'play');
  assert.deepEqual(failed.getState().playlistTracks, [a]);
  assert.match(failed.getState().musicNotice.message, /kept/);
});

test('a delayed player drop cannot overwrite newer playback or an unmounted controller', async () => {
  const pending = deferred();
  const f = fixture(() => pending.promise);
  const work = f.controller.drop([], 'play');
  await Promise.resolve();
  f.dispatch({ type: 'select-track', track: a, index: 0, list: 'playlistActive', play: true });
  pending.resolve({ tracks: [b], skippedCount: 0 });
  await work;
  assert.equal(f.getState().active, 'a');
  assert.deepEqual(f.getState().playlistTracks, [a]);
  const disposed = fixture(async () => ({ tracks: [b], skippedCount: 0 }));
  const cancelled = disposed.controller.drop([], 'play');
  disposed.controller.dispose();
  await cancelled;
  assert.deepEqual(disposed.getState().playlistTracks, [a]);
});

test('concurrent append drops retain drop order and do not lose entries', async () => {
  const pending = deferred();
  let calls = 0;
  const f = fixture(() =>
    ++calls === 1 ? pending.promise : Promise.resolve({ tracks: [b], skippedCount: 0 })
  );
  const first = f.controller.drop([], 'append');
  const second = f.controller.drop([], 'append');
  await Promise.resolve();
  pending.resolve({ tracks: [a], skippedCount: 0 });
  await Promise.all([first, second]);
  assert.deepEqual(f.getState().playlistTracks, [a, a, b]);
  assert.equal(f.getState().playbackRequest, 1);
});

test('player and Playlist drops match Explorer Play and Add across player modes and playback states', async () => {
  for (const mode of ['play', 'append']) {
    for (const compact of [false, true]) {
      for (const expanded of [false, true]) {
        for (const playback of ['idle', 'playing', 'paused']) {
          const original = {
            ...initial(),
            minimalmode: compact,
            library: expanded,
            miniModePlaylist: compact && expanded,
            active: playback === 'idle' ? '' : a.track_id,
            playbackTrack: playback === 'idle' ? null : a,
            pause: playback !== 'playing',
            playbackStartTime: 23
          };
          let dropped = original,
            opened = original;
          const result = { tracks: [b, a], skippedCount: 0 };
          await createMusicDropController({
            getState: () => dropped,
            dispatch: (action) => (dropped = reducer(dropped, action)),
            prepare: async () => result
          }).drop([], mode);
          await createExplorerOpenController({
            getState: () => opened,
            dispatch: (action) => (opened = reducer(opened, action)),
            load: async () => result
          }).open({ id: 'equivalent', mode });
          assert.equal(dropped.library, expanded, 'Drop must preserve list visibility');
          assert.equal(opened.library, expanded, 'Explorer must preserve list visibility');
          assert.equal(dropped.minimalmode, compact, 'Drop must preserve Compact mode');
          assert.equal(opened.minimalmode, compact, 'Explorer must preserve Compact mode');
          assert.equal(opened.miniModePlaylist, compact && expanded);
          assert.equal(dropped.miniModePlaylist, compact && expanded);
          for (const key of [
            'playlistTracks',
            'active',
            'newtrack',
            'playbackRequest',
            'pause',
            'playbackStartTime',
            'player',
            'library',
            'minimalmode',
            'miniModePlaylist',
            'listType'
          ])
            assert.deepEqual(
              dropped[key],
              opened[key],
              `${mode}/${compact}/${expanded}/${playback}: ${key}`
            );
        }
      }
    }
  }
});
