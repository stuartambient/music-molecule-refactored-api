import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { requestMusicTracks } from '../src/renderer/src/utility/musicRequests.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { MpvPlayback } from '../src/renderer/src/utility/mpvPlayback.js';
import { canRequest } from '../src/shared/ipcContract.js';
const a = { track_id: 'a', audiotrack: 'a.wav' },
  b = { track_id: 'b', audiotrack: 'b.wav', like: 1 };
const initial = () => ({
  playlistTracks: [a, b],
  tracks: [a, b],
  playbackRequest: 0,
  listSelections: {},
  pause: true,
  playlistShuffle: true
});
const select = (list, track = a, index = 0) =>
  reducer(initial(), { type: 'select-track', track, index, list, queue: [a, b], play: true });
test('liked loading does not autoplay and respects the current playback source', () => {
  const idle = reducer(initial(), { type: 'load-liked-playlist', playlistTracks: [b] });
  assert.deepEqual(idle.playlistTracks, [b]);
  assert.equal(idle.playbackRequest, 0);
  assert.equal(idle.pause, true);
  assert.equal(idle.playlistShuffle, false);
  const excluded = select('playlistActive');
  const partial = reducer(excluded, {
    type: 'load-liked-playlist',
    playlistTracks: [b],
    partial: true
  });
  assert.equal(partial.playbackTrack, excluded.playbackTrack);
  const stopped = reducer(excluded, { type: 'load-liked-playlist', playlistTracks: [b] });
  assert.equal(stopped.playbackTrack, null);
  assert.equal(stopped.pause, true);
  const liked = select('playlistActive', b, 1);
  const retained = reducer(liked, { type: 'load-liked-playlist', playlistTracks: [b] });
  assert.equal(retained.playbackTrack, liked.playbackTrack);
  assert.equal(retained.newtrack, 0);
  assert.equal(retained.playbackRequest, liked.playbackRequest);
  assert.equal(retained.pause, false);
  for (const list of ['tracklistActive', 'albumTracksActive']) {
    const state = select(list);
    const next = reducer(state, { type: 'load-liked-playlist', playlistTracks: [b] });
    assert.equal(next.playbackTrack, state.playbackTrack);
    assert.equal(next.activeList, list);
    assert.equal(next.playbackRequest, state.playbackRequest);
  }
});
test('empty and failed liked requests keep the existing Playlist with a clear notice', async () => {
  const previous = globalThis.window;
  try {
    let state = initial();
    const dispatch = (action) => {
      state = reducer(state, action);
    };
    globalThis.window = {
      ipcApi: {
        loadLikedTracks: async () => ({
          tracks: [],
          requestedCount: 0,
          unavailableCount: 0,
          missingCatalogCount: 0,
          examples: []
        })
      }
    };
    assert.deepEqual(
      await requestMusicTracks('load-liked-tracks', [], dispatch, 'Liked tracks'),
      []
    );
    assert.deepEqual(state.playlistTracks, [a, b]);
    assert.match(state.musicNotice.message, /No liked tracks/);
    globalThis.window.ipcApi.loadLikedTracks = async () => {
      throw new Error('fixture failure');
    };
    assert.equal(await requestMusicTracks('load-liked-tracks', [], dispatch, 'Liked tracks'), null);
    assert.deepEqual(state.playlistTracks, [a, b]);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
  validateIpcArguments('load-liked-tracks', [], 'main');
  assert.throws(() => validateIpcArguments('load-liked-tracks', [1], 'main'));
  assert.equal(canRequest('main', 'invoke', 'load-liked-tracks'), true);
  for (const role of ['editor', 'cover', 'tag-cover', 'recovery'])
    assert.equal(canRequest(role, 'invoke', 'load-liked-tracks'), false);
});

test('an interrupted progressive load reports incomplete results and removes its listener', async () => {
  const previous = globalThis.window;
  let listener,
    removed = false,
    progressCount = 0;
  let state = initial();
  try {
    globalThis.window = {
      ipcApi: {
        on: (_channel, callback) => {
          listener = callback;
          return () => {
            removed = true;
          };
        },
        openPlaylist: async (requestId) => {
          listener({ requestId, tracks: [b], checked: 250, total: 500 });
          throw new Error('worker interrupted');
        }
      }
    };
    const result = await requestMusicTracks(
      'open-playlist',
      [],
      (action) => {
        state = reducer(state, action);
      },
      'Playlist',
      () => true,
      false,
      () => {
        progressCount++;
      }
    );
    assert.equal(result, null);
    assert.equal(progressCount, 1);
    assert.equal(removed, true);
    assert.match(state.musicNotice.message, /before completion/);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test('mpv accepts catalog-sized queues when starting and extending playback', () => {
  const ids = Array.from({ length: 10001 }, (_, index) => `track-${index}`);
  validateIpcArguments(
    'mpv-load',
    [
      {
        sessionId: 'large-queue',
        ids,
        index: 10000,
        source: 'playlistActive',
        gapless: true,
        startTime: 0,
        volume: 0.5
      }
    ],
    'main'
  );
  validateIpcArguments('mpv-update-queue', [{ sessionId: 'large-queue', ids }], 'main');
  assert.throws(() =>
    validateIpcArguments('mpv-update-queue', [{ sessionId: 'bad', ids: [''] }], 'main')
  );
});

test('mpv plays a large loaded queue and coalesces later loading batches', async () => {
  const queue = Array.from({ length: 10001 }, (_, i) => ({
    track_id: `track-${i}`,
    audiotrack: `${i}.wav`
  }));
  const updates = [];
  let finishUpdate;
  const api = {
    on: () => () => {},
    mpvLoad: async (config) => {
      validateIpcArguments('mpv-load', [config], 'main');
      return { ok: true };
    },
    mpvUpdateQueue: (config) => {
      validateIpcArguments('mpv-update-queue', [config], 'main');
      updates.push(config.ids.length);
      return new Promise((resolve) => {
        finishUpdate = resolve;
      });
    },
    mpvControl: async () => ({ ok: true }),
    mpvStop: async () => ({ ok: true })
  };
  const session = new MpvPlayback({
    track: queue[0],
    index: 0,
    queue,
    source: 'playlistActive',
    gapless: true,
    api,
    callbacks: {
      onError: (error) => {
        throw new Error(error.message);
      }
    }
  });
  try {
    await session.ready;
    await session.play();
    session.updateQueue([...queue, b]);
    await Promise.resolve();
    session.updateQueue([...queue, b, a]);
    session.updateQueue([...queue, b, a, b]);
    assert.deepEqual(updates, [10002]);
    finishUpdate({ ok: true });
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(updates, [10002, 10004]);
    finishUpdate({ ok: true });
    await Promise.resolve();
    assert.equal(session.failed, undefined);
  } finally {
    session.dispose();
  }
});

test('liked Playlist origin survives browsing and reordering but a replacement or Clear permits a new load', () => {
  let state = reducer(initial(), { type: 'load-liked-playlist', playlistTracks: [b, a] });
  assert.equal(state.playlistOrigin, 'liked');
  state = reducer(state, { type: 'set-list-type', listType: 'files' });
  state = reducer(state, { type: 'set-list-type', listType: 'playlist' });
  state = reducer(state, { type: 'playlist-reorder', order: [1, 0] });
  assert.equal(state.playlistOrigin, 'liked');
  const replaced = reducer(state, { type: 'load-playlist', playlistTracks: [a] });
  assert.equal(replaced.playlistOrigin, 'm3u');
  const cleared = reducer(state, { type: 'playlist-clear', playlistTracks: [], pause: true });
  assert.equal(cleared.playlistOrigin, null);
  const partial = reducer(state, {
    type: 'load-liked-playlist',
    playlistTracks: [b],
    partial: true
  });
  assert.equal(partial.playlistOrigin, null);
  const empty = reducer(state, { type: 'load-liked-playlist', playlistTracks: [] });
  assert.equal(empty, state);
});
