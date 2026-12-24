import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import {
  shuffledPlaylistOrder,
  movedPlaylistOrder
} from '../src/renderer/src/utility/playlistOrder.js';
import { serializePlaylist, parsePlaylist } from '../src/main/playlistCatalog.js';
import { MpvPlayback } from '../src/renderer/src/utility/mpvPlayback.js';
import { MpvService } from '../src/main/mpvService.js';
import { GaplessPlayback } from '../src/renderer/src/utility/gaplessPlayback.js';
const a = { track_id: 'a', audiotrack: 'C:/Music/a.flac' },
  b = { track_id: 'b', audiotrack: 'C:/Music/b.flac' },
  c = { track_id: 'c', audiotrack: 'C:/Music/c.flac' };
const queue = [a, b, b, c];
const initial = () => ({
  playlistTracks: queue,
  tracks: [a, c],
  activeList: 'playlistActive',
  active: 'b',
  newtrack: 2,
  playbackTrack: b,
  playbackQueue: queue,
  playbackRequest: 9,
  pause: false,
  playbackStartTime: 42,
  cover: 'existing-art',
  listSelections: { playlistActive: { trackId: 'b', index: 2, position: 42 } }
});
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('shuffle permutes current rows and keeps the playing duplicate occurrence without restarting', () => {
  const state = initial();
  const order = shuffledPlaylistOrder(queue.length, () => 0.1);
  assert.notDeepEqual(order, [0, 1, 2, 3]);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  const next = reducer(state, { type: 'playlist-shuffle', expectedPlaylist: queue, order });
  assert.equal(next.newtrack, order.indexOf(2));
  assert.equal(next.listSelections.playlistActive.index, order.indexOf(2));
  for (const key of ['playbackTrack', 'playbackRequest', 'pause', 'playbackStartTime', 'cover'])
    assert.equal(next[key], state[key]);
  assert.equal(next.playlistShuffle, true);
  assert.equal(next.playlistTracks.length, 4);
  assert.equal(next.playlistTracks.filter((track) => track === b).length, 2);
});

test('drag moves before/after rows and supports first/last positions', () => {
  assert.deepEqual(movedPlaylistOrder(4, 0, 3, true), [1, 2, 3, 0]);
  assert.deepEqual(movedPlaylistOrder(4, 3, 0, false), [3, 0, 1, 2]);
  assert.deepEqual(movedPlaylistOrder(4, 1, 2, false), [0, 1, 2, 3]);
  const state = initial();
  const next = reducer(state, {
    type: 'playlist-reorder',
    order: [2, 0, 3, 1],
    expectedPlaylist: queue
  });
  assert.equal(next.newtrack, 0);
  assert.equal(next.nextTrack, 'a');
  assert.equal(next.prevTrack, '');
  assert.equal(next.playlistShuffle, false);
  assert.equal(next.playbackRequest, 9);
  assert.equal(next.pause, false);
});

test('playlist edits do not disturb playback in other lists and keep a remembered selection aligned', () => {
  const state = {
    ...initial(),
    activeList: 'tracklistActive',
    active: 'a',
    newtrack: 0,
    playbackTrack: a
  };
  const next = reducer(state, { type: 'playlist-reorder', order: [2, 0, 3, 1] });
  assert.equal(next.newtrack, 0);
  assert.equal(next.playbackTrack, a);
  assert.equal(next.playbackQueue, queue);
  assert.equal(next.listSelections.playlistActive.index, 0);
});

test('stale drops, invalid permutations and actions during loading are ignored', () => {
  const state = initial();
  for (const action of [
    { order: [0, 0, 1, 2] },
    { order: [0, 1] },
    { order: [0, 1, 2, 9] },
    { order: [3, 2, 1, 0], expectedPlaylist: [...queue] }
  ])
    assert.equal(reducer(state, { type: 'playlist-reorder', ...action }), state);
  const loading = { ...state, playlistLoading: true };
  assert.equal(reducer(loading, { type: 'playlist-shuffle', order: [3, 2, 1, 0] }), loading);
});

test('M3U roundtrip preserves the displayed shuffled/manual order and duplicate tracks', () => {
  const state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  const text = serializePlaylist(state.playlistTracks, 'win32');
  assert.deepEqual(
    parsePlaylist(text, 'C:/lists/current.m3u'),
    state.playlistTracks.map((track) => track.audiotrack)
  );
});

test('mpv queue edits receive the exact current occurrence without loading or seeking again', async () => {
  let loads = 0;
  const edits = [];
  const api = {
    on: () => () => {},
    mpvLoad: async () => {
      loads++;
      return { ok: true };
    },
    mpvUpdateQueue: async (config) => {
      edits.push(config);
      return { ok: true };
    },
    mpvStop: async () => ({ ok: true })
  };
  const callbacks = new Proxy({}, { get: () => () => {} });
  const session = new MpvPlayback({
    track: b,
    index: 2,
    queue,
    source: 'playlistActive',
    gapless: true,
    startTime: 42,
    volume: 0.5,
    callbacks,
    api
  });
  await session.ready;
  session.updateQueue([b, c, a, b], 3);
  await tick();
  assert.equal(loads, 1);
  assert.equal(session.index, 3);
  assert.equal(edits[0].index, 3);
  assert.equal(session.position, 42);
  session.dispose();
});

test('native mpv retains the current entry and rebuilds its successor list using the explicit occurrence', async () => {
  const client = new EventEmitter();
  const calls = [];
  let native = [{ id: 10 }, { id: 11 }, { id: 12, playing: true }, { id: 13 }];
  client.command = async (args) => {
    calls.push(args);
    if (args[0] === 'get_property') return native;
    if (args[0] === 'playlist-remove') native.splice(args[1], 1);
    return null;
  };
  const service = new MpvService({ client });
  service.session = { sessionId: 'ordering', source: 'playlistActive', queue };
  service.currentId = 12;
  service.entries = new Map(queue.map((track, index) => [10 + index, { track, index }]));
  service.refresh = async () => {};
  assert.equal((await service.updateQueue('ordering', [b, c, a, b], 3)).ok, true);
  assert.equal(service.entries.get(12).index, 3);
  assert(native.some((entry) => entry.id === 12));
  assert(!calls.some((args) => ['stop', 'seek', 'set_property', 'loadfile'].includes(args[0])));
});

test('built-in gapless rebases the playing occurrence even before its buffer finishes loading', () => {
  const session = Object.create(GaplessPlayback.prototype);
  session.entry = { track: b, index: 2, buffer: null };
  session.updateQueue([b, c, a, b], 3);
  assert.equal(session.entry.index, 3);
});

test('a second shuffle click restores the exact original order and playing duplicate occurrence', () => {
  const original = initial();
  const shuffled = reducer(original, { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  assert.deepEqual(shuffled.playlistInOrder, queue);
  const restored = reducer(shuffled, {
    type: 'playlist-shuffle',
    expectedPlaylist: shuffled.playlistTracks
  });
  assert.deepEqual(restored.playlistTracks, queue);
  assert.equal(restored.playlistShuffle, false);
  assert.equal(restored.playlistShuffleRanks, null);
  assert.equal(restored.newtrack, 2);
  assert.equal(restored.listSelections.playlistActive.index, 2);
  for (const key of ['playbackTrack', 'playbackRequest', 'pause', 'playbackStartTime', 'cover'])
    assert.equal(restored[key], original[key]);
  assert.deepEqual(
    parsePlaylist(serializePlaylist(restored.playlistTracks, 'win32'), 'C:/current.m3u'),
    queue.map((track) => track.audiotrack)
  );
});

test('restoring removes deleted rows, keeps refreshed metadata and appends newly added rows', () => {
  let state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  const d = { track_id: 'd', audiotrack: 'C:/Music/d.flac' };
  state = reducer(state, { type: 'track-to-playlist', playlistTracks: [d] });
  state = reducer(state, { type: 'remove-track', id: 'c' });
  state = reducer(state, {
    type: 'catalog-tracks-updated',
    tracks: [{ ...a, title: 'Updated title' }]
  });
  const restored = reducer(state, { type: 'playlist-shuffle' });
  assert.deepEqual(
    restored.playlistTracks.map((track) => track.track_id),
    ['a', 'b', 'b', 'd']
  );
  assert.equal(restored.playlistTracks[0].title, 'Updated title');
  assert.equal(restored.newtrack, 2);
  assert.equal(restored.playlistShuffle, false);
});

test('manual dragging ends shuffle and becomes the baseline for the next shuffle toggle', () => {
  let state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  state = reducer(state, { type: 'playlist-reorder', order: [3, 0, 1, 2] });
  const manual = state.playlistTracks;
  assert.equal(state.playlistShuffle, false);
  assert.equal(state.playlistShuffleRanks, null);
  state = reducer(state, { type: 'playlist-shuffle', order: [3, 2, 1, 0] });
  state = reducer(state, { type: 'playlist-shuffle' });
  assert.deepEqual(state.playlistTracks, manual);
  assert.equal(state.newtrack, 1);
});

test('replacement playlists discard the old shuffle baseline', () => {
  const state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  const replaced = reducer(state, { type: 'load-playlist', playlistTracks: [c, a] });
  assert.equal(replaced.playlistShuffle, false);
  assert.equal(replaced.playlistShuffleRanks, null);
  const album = reducer(state, {
    type: 'play-this-album',
    playlistTracks: [c, a],
    list: 'playlistActive'
  });
  assert.equal(album.playlistShuffle, false);
  assert.equal(album.playlistShuffleRanks, null);
});

test('shuffle can turn off even after only one row survives', () => {
  let state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  state = reducer(state, { type: 'remove-track', id: 'b' });
  state = reducer(state, { type: 'remove-track', id: 'c' });
  assert.equal(state.playlistTracks.length, 1);
  state = reducer(state, { type: 'playlist-shuffle' });
  assert.equal(state.playlistShuffle, false);
  assert.deepEqual(state.playlistTracks, [a]);
});

test('dropping a shuffled row in its existing position does not end shuffle', () => {
  const state = reducer(initial(), { type: 'playlist-shuffle', order: [2, 3, 0, 1] });
  assert.equal(reducer(state, { type: 'playlist-reorder', order: [0, 1, 2, 3] }), state);
});
