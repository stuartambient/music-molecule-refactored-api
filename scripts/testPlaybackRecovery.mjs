/* global EventTarget, Event, setImmediate */
// Run with node --test scripts/testPlaybackRecovery.mjs. No music files or catalog are modified.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { getAdjacentTrack, getPlaybackQueue } from '../src/renderer/src/utility/playbackState.js';
import { createPlaybackSession } from '../src/renderer/src/utility/playbackSession.js';
import { findPlayingAlbum } from '../src/renderer/src/utility/albumPlayback.js';
import handleTrackSelect from '../src/renderer/src/utility/audioUtils.js';

const track = (id) => ({ track_id: id, audiotrack: id + '.mp3', title: id, like: 1 });
const a = track('a'),
  b = track('b'),
  c = track('c');
function initial(queue = [a, b, c]) {
  return {
    tracks: [],
    playlistTracks: queue,
    active: '',
    activeList: '',
    newtrack: '',
    playbackTrack: null,
    playbackQueue: [],
    playbackRequest: 0,
    playbackError: null,
    pendingAdvance: null,
    tracksHasMore: false,
    tracksPageNumber: 0,
    pause: true
  };
}
const select = (state, entry, index, list = 'playlistActive', play = true) =>
  reducer(state, { type: 'select-track', track: entry, index, list, play });
const fail = (state) =>
  reducer(state, {
    type: 'playback-error',
    request: state.playbackRequest,
    error: { message: 'Decode failed' }
  });

test('playlist advancement uses its own sequence even when the library is empty or hidden', () => {
  let state = select(initial(), a, 0);
  state = { ...state, listType: 'albums', library: false, listScroll: false };
  state = reducer(state, { type: 'advance-track', direction: 1 });
  assert.equal(state.active, 'b');
  assert.equal(state.newtrack, 1);
  assert.equal(state.pause, false);
  state = reducer(state, { type: 'advance-track', direction: -1 });
  assert.equal(state.active, 'a');
  assert.equal(state.newtrack, 0);
});

test('a failed track pauses, retains its queue, and retries the same source with a fresh request', () => {
  const selected = select(initial(), b, 1);
  const failed = fail(selected);
  assert.equal(failed.pause, true);
  assert.equal(failed.active, 'b');
  assert.equal(failed.playlistTracks, selected.playlistTracks);
  const retried = reducer(failed, { type: 'retry-track' });
  assert.equal(retried.active, 'b');
  assert.equal(retried.newtrack, 1);
  assert.equal(retried.pause, false);
  assert.equal(retried.playbackError, null);
  assert.equal(retried.playbackRequest, selected.playbackRequest + 1);
});

test('consecutive failures can be skipped one at a time and the final failure never wraps', () => {
  let state = fail(select(initial(), a, 0));
  state = reducer(state, { type: 'advance-track', direction: 1 });
  assert.equal(state.active, 'b');
  assert.equal(state.pause, false);
  state = fail(state);
  state = reducer(state, { type: 'advance-track', direction: 1 });
  assert.equal(state.active, 'c');
  state = fail(state);
  assert.equal(getAdjacentTrack(state, 1), null);
  assert.equal(reducer(state, { type: 'advance-track', direction: 1 }), state);
  assert.equal(state.pause, true);
  const reset = reducer(state, { type: 'reset', pause: true });
  assert.equal(reset.playbackTrack, null);
  assert.equal(reset.playbackError, null);
});

test('an album track stops on completion while manual navigation remains available', () => {
  const playing = reducer(initial(), {
    type: 'select-track',
    track: a,
    index: 0,
    list: 'albumTracksActive',
    queue: [a, b, c],
    play: true
  });
  const ended = reducer(playing, {
    type: 'advance-track',
    direction: 1,
    ended: true,
    play: true,
    request: playing.playbackRequest
  });
  assert.equal(ended.active, '');
  assert.equal(ended.playbackTrack, null);
  assert.equal(ended.pause, true);
  assert.equal(ended.playbackRequest, playing.playbackRequest + 1);
  assert.deepEqual(ended.playbackQueue, []);
  const manual = reducer(playing, { type: 'advance-track', direction: 1 });
  assert.equal(manual.active, 'b');
  assert.equal(manual.pause, false);
  assert.equal(
    reducer(manual, {
      type: 'advance-track',
      direction: 1,
      ended: true,
      request: playing.playbackRequest
    }),
    manual
  );
  const library = select({ ...initial(), tracks: [a, b] }, a, 0, 'tracklistActive');
  assert.equal(reducer(library, { type: 'advance-track', direction: 1, ended: true }).active, 'b');
});

test('playing album matching uses folder boundaries and the nearest matching path', () => {
  const albums = [
    { id: 'album', fullpath: 'C:\\Music\\Album' },
    { id: 'other', fullpath: 'C:\\Music\\Album Deluxe' },
    { id: 'disc', fullpath: 'C:\\Music\\Album\\Disc 2\\' }
  ];
  assert.equal(findPlayingAlbum(albums, { audiotrack: 'c:/MUSIC/Album/song.flac' }).id, 'album');
  assert.equal(
    findPlayingAlbum(albums, { audiotrack: 'C:/Music/Album Deluxe/song.flac' }).id,
    'other'
  );
  assert.equal(
    findPlayingAlbum(albums, { audiotrack: 'C:/Music/Album/Disc 2/song.flac' }).id,
    'disc'
  );
  assert.equal(
    findPlayingAlbum(albums, { audiotrack: 'C:/Music/Album Remastered/song.flac' }),
    null
  );
  assert.equal(findPlayingAlbum(albums, null), null);
  assert.equal(findPlayingAlbum([], a), null);
});

test('normal end-of-track advances once and pauses at the end of the queue', () => {
  const selected = select(initial(), b, 1);
  const ended = {
    type: 'advance-track',
    direction: 1,
    play: true,
    ended: true,
    request: selected.playbackRequest
  };
  const advanced = reducer(selected, ended);
  assert.equal(advanced.active, 'c');
  assert.equal(reducer(advanced, ended), advanced);
  const finished = reducer(advanced, { ...ended, request: advanced.playbackRequest });
  assert.equal(finished.active, 'c');
  assert.equal(finished.pause, true);
  assert.equal(finished.playbackError, null);
});

test('duplicate playlist entries use the selected occurrence', () => {
  const state = select(initial([a, a, b]), a, 1);
  const advanced = reducer(state, { type: 'advance-track', direction: 1 });
  assert.equal(advanced.active, 'b');
  assert.equal(advanced.newtrack, 2);
});

test('removing the active Playlist track advances in full and mini players, preserving paused state', () => {
  for (const minimalmode of [false, true])
    for (const paused of [false, true]) {
      const state = { ...select(initial(), b, 1), minimalmode, pause: paused, listType: 'albums' };
      const removed = reducer(state, { type: 'remove-track', id: 'b' });
      assert.equal(removed.active, 'c');
      assert.equal(removed.newtrack, 1);
      assert.equal(removed.playbackStartTime, 0);
      assert.equal(removed.pause, paused);
      assert.equal(removed.minimalmode, minimalmode);
      assert.equal(removed.listType, 'albums');
      assert.equal(removed.playbackRequest, state.playbackRequest + 1);
      assert.deepEqual(removed.playlistTracks, [a, c]);
      assert.equal(
        reducer(removed, {
          type: 'advance-track',
          direction: 1,
          ended: true,
          request: state.playbackRequest
        }),
        removed
      );
    }
});

test('removing other Playlist entries preserves playback and rebases its occurrence', () => {
  const state = select(initial([a, b, c, b]), b, 1);
  const removed = reducer(state, { type: 'remove-track', id: 'a' });
  assert.equal(removed.active, 'b');
  assert.equal(removed.newtrack, 0);
  assert.equal(removed.playbackTrack, state.playbackTrack);
  assert.equal(removed.playbackRequest, state.playbackRequest);
  assert.equal(reducer(removed, { type: 'advance-track', direction: 1 }).active, 'c');
  const upcoming = reducer(state, { type: 'remove-track', id: 'c' });
  assert.equal(upcoming.active, 'b');
  assert.equal(upcoming.newtrack, 1);
  assert.equal(upcoming.playbackRequest, state.playbackRequest);
});

test('removing the last active Playlist entry stops and clears selection without wrapping', () => {
  for (const queue of [[a, b, c], [c]]) {
    const state = select(initial(queue), c, queue.length - 1);
    const removed = reducer(state, { type: 'remove-track', id: 'c' });
    assert.equal(removed.playbackTrack, null);
    assert.equal(removed.active, '');
    assert.equal(removed.activeList, '');
    assert.equal(removed.pause, true);
    assert.equal(removed.playbackRequest, state.playbackRequest + 1);
    assert.equal(removed.listSelections.playlistActive, undefined);
  }
});

test('Playlist removal never advances Tracks or Albums playback of the same file', () => {
  for (const list of ['tracklistActive', 'albumTracksActive']) {
    const state = reducer(
      { ...initial(), tracks: [a, b, c] },
      {
        type: 'select-track',
        track: b,
        index: 1,
        list,
        queue: [a, b, c],
        albumPath: 'album',
        play: true
      }
    );
    const removed = reducer(state, { type: 'remove-track', id: 'b' });
    assert.equal(removed.playbackTrack, state.playbackTrack);
    assert.equal(removed.activeList, list);
    assert.equal(removed.playbackRequest, state.playbackRequest);
    assert.equal(removed.pause, false);
  }
});

test('removing repeated active IDs selects the following surviving occurrence', () => {
  const state = select(initial([a, b, a, c]), b, 1);
  const removed = reducer(state, { type: 'remove-track', id: 'b' });
  assert.equal(removed.active, 'a');
  assert.equal(removed.newtrack, 1);
  const repeated = select(initial([b, b, c]), b, 0);
  const next = reducer(repeated, { type: 'remove-track', id: 'b' });
  assert.equal(next.active, 'c');
  assert.equal(next.newtrack, 0);
});

test('stale artwork, like, metadata, error, and ended events cannot overwrite a newer selection', () => {
  const first = select(initial(), a, 0);
  const second = select(first, b, 1);
  const request = first.playbackRequest;
  for (const action of [
    { type: 'set-cover', cover: 'old' },
    { type: 'update-like', isLiked: false },
    { type: 'duration', duration: '99:99' },
    { type: 'set-delay', delay: true },
    { type: 'playback-error', error: { message: 'old failure' } },
    { type: 'advance-track', direction: 1, ended: true }
  ]) {
    assert.equal(reducer(second, { ...action, request }), second);
  }
});

test('clicking nested track text selects index zero from the anchor and can recover from an error', () => {
  let state = initial();
  const actions = [];
  const event = {
    preventDefault() {},
    currentTarget: { id: 'a', getAttribute: () => '0' },
    target: { id: '' }
  };
  handleTrackSelect(event, state, (action) => actions.push(action), { list: 'playlistActive' });
  state = reducer(state, actions[0]);
  assert.equal(state.active, 'a');
  assert.equal(state.newtrack, 0);
  assert.equal(state.pause, true);
  state = fail(state);
  handleTrackSelect(
    event,
    state,
    (action) => {
      state = reducer(state, action);
    },
    { list: 'playlistActive' }
  );
  assert.equal(state.pause, false);
  assert.equal(state.playbackError, null);
});

test('library playback keeps its sequence when a search replaces visible rows', () => {
  const state = select({ ...initial(), tracks: [a, b] }, a, 0, 'tracklistActive');
  const changed = reducer(state, { type: 'add-tracks', tracks: [c] });
  assert.deepEqual(getPlaybackQueue(changed), [a, b]);
  assert.equal(reducer(changed, { type: 'advance-track', direction: 1 }).active, 'b');
});

test('resetting library playback clears progress and ignores events from the old order', () => {
  const playing = {
    ...select({ ...initial(), tracks: [a, b, c] }, b, 1, 'tracklistActive'),
    duration: '03:00',
    delay: true,
    seeking: true,
    pendingAdvance: { play: true }
  };
  const reset = reducer(playing, { type: 'reset', pause: true });
  assert.equal(reset.playbackTrack, null);
  assert.deepEqual(reset.playbackQueue, []);
  assert.equal(reset.active, '');
  assert.equal(reset.activeList, '');
  assert.equal(reset.newtrack, '');
  assert.equal(reset.nextTrack, '');
  assert.equal(reset.prevTrack, '');
  assert.equal(reset.duration, '');
  assert.equal(reset.delay, false);
  assert.equal(reset.seeking, false);
  assert.equal(reset.isLiked, false);
  assert.equal(reset.pendingAdvance, null);
  assert.equal(reset.pause, true);
  for (const action of [
    { type: 'duration', duration: '03:00' },
    { type: 'set-cover', cover: 'old artwork' },
    { type: 'set-delay', delay: true },
    { type: 'advance-track', direction: 1, ended: true, play: true }
  ]) {
    assert.equal(reducer(reset, { ...action, request: playing.playbackRequest }), reset);
  }

  const reordered = reducer(reset, { type: 'add-tracks', tracks: [c, b, a] });
  assert.equal(reordered.playbackTrack, null);
  assert.equal(reducer(reordered, { type: 'pauseplay' }), reordered);
  const selected = reducer(reordered, {
    type: 'select-track',
    track: c,
    index: 0,
    list: 'tracklistActive'
  });
  assert.equal(selected.active, 'c');
  assert.equal(selected.pause, true);
  assert.equal(reducer(selected, { type: 'pauseplay' }).pause, false);
});

test('sorting resets active Tracks playback with either shuffle flag enabled or disabled', () => {
  for (const tracksShuffle of [false, true]) {
    for (const playlistShuffle of [false, true]) {
      for (const pause of [false, true]) {
        const playing = {
          ...select({ ...initial(), tracks: [a, b, c] }, b, 1, 'tracklistActive'),
          tracksShuffle,
          playlistShuffle,
          tracksPageNumber: 3,
          pause,
          pendingAdvance: { play: true }
        };
        const sorted = reducer(playing, { type: 'sort-tracks' });
        assert.equal(sorted.playbackTrack, null);
        assert.equal(sorted.active, '');
        assert.equal(sorted.newtrack, '');
        assert.equal(sorted.pause, true);
        assert.equal(sorted.tracksShuffle, false);
        assert.equal(sorted.playlistShuffle, playlistShuffle);
        assert.equal(sorted.tracksPageNumber, 0);
        assert.deepEqual(sorted.tracks, []);
        assert.equal(sorted.pendingAdvance, null);
        const reloaded = reducer(sorted, { type: 'add-tracks', tracks: [c, b, a] });
        assert.equal(reloaded.playbackTrack, null);
        assert.equal(reloaded.pause, true);
      }
    }
  }
});

test('sorting Tracks preserves playback from another list', () => {
  const playing = select(initial(), b, 1);
  const sorted = reducer(playing, { type: 'sort-tracks' });
  assert.equal(sorted.playbackTrack, b);
  assert.equal(sorted.playbackRequest, playing.playbackRequest);
  assert.equal(sorted.pause, false);
});

test('advancement fetches the next library page without scrolling and resumes when it arrives', () => {
  let state = select({ ...initial(), tracks: [a], tracksHasMore: true }, a, 0, 'tracklistActive');
  state = reducer(state, { type: 'advance-track', direction: 1, ended: true, play: true });
  assert.equal(state.tracksPageNumber, 1);
  assert.ok(state.pendingAdvance);
  assert.equal(reducer(state, { type: 'advance-track', direction: 1 }), state);
  const next = reducer(state, { type: 'tracks-playlist', tracks: [b] });
  assert.equal(next.active, 'b');
  assert.equal(next.pause, false);
  assert.equal(next.pendingAdvance, null);
  const failed = reducer(state, {
    type: 'tracks-load-failed',
    error: { message: 'Page unavailable' }
  });
  assert.equal(failed.pause, true);
  assert.equal(failed.pendingAdvance, null);
  assert.equal(failed.playbackError.message, 'Page unavailable');
});

class FakeAudio extends EventTarget {
  src = '';
  paused = true;
  error = null;
  loadCount = 0;
  playImplementation = () => Promise.resolve();
  play() {
    this.paused = false;
    return this.playImplementation();
  }
  pause() {
    this.paused = true;
  }
  load() {
    this.loadCount++;
    this.error = null;
  }
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
}
function fixture() {
  const audio = new FakeAudio(),
    errors = [],
    ended = [],
    metadata = [];
  const callbacks = {
    onError: (error) => errors.push(error),
    onEnded: () => ended.push(true),
    onMetadata: (element) => metadata.push(element),
    onSeeking() {},
    onVolume() {}
  };
  return { audio, errors, ended, metadata, callbacks };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('media errors and rejected play promises produce one visible failure and stop advancement', async () => {
  for (const code of [1, 2, 3, 4]) {
    const { audio, errors, ended, callbacks } = fixture();
    audio.playImplementation = () => Promise.reject(new Error('play rejected'));
    const session = createPlaybackSession(audio, 'streaming://failed.mp3', callbacks);
    session.play();
    audio.error = { code, message: 'native failure' };
    audio.dispatchEvent(new Event('error'));
    audio.dispatchEvent(new Event('ended'));
    await tick();
    assert.equal(errors.length, 1);
    assert.equal(errors[0].code, code);
    assert.equal(audio.paused, true);
    assert.equal(ended.length, 0);
    session.dispose();
  }
});

test('play promise failures without a media error are surfaced', async () => {
  const { audio, errors, callbacks } = fixture();
  audio.playImplementation = () => Promise.reject(new Error('Output device failed'));
  const session = createPlaybackSession(audio, 'streaming://track.mp3', callbacks);
  session.play();
  await tick();
  assert.equal(errors.length, 1);
  assert.equal(errors[0].detail, 'Output device failed');
  assert.equal(audio.paused, true);
  session.dispose();
});

test('late rejection from a replaced source cannot stop the new track', async () => {
  const { audio, errors, callbacks } = fixture();
  let reject;
  audio.playImplementation = () =>
    new Promise((_resolve, rejection) => {
      reject = rejection;
    });
  const old = createPlaybackSession(audio, 'streaming://old.mp3', callbacks);
  old.play();
  old.dispose();
  audio.playImplementation = () => Promise.resolve();
  const current = createPlaybackSession(audio, 'streaming://new.mp3', callbacks);
  current.play();
  reject(new Error('Old source aborted'));
  await tick();
  assert.equal(errors.length, 0);
  assert.equal(audio.src, 'streaming://new.mp3');
  assert.equal(audio.paused, false);
  current.dispose();
});

test('pause and resume ignore the earlier aborted play request', async () => {
  const { audio, errors, callbacks } = fixture();
  let reject;
  audio.playImplementation = () =>
    new Promise((_resolve, rejection) => {
      reject = rejection;
    });
  const session = createPlaybackSession(audio, 'streaming://track.mp3', callbacks);
  session.play();
  session.pause();
  audio.playImplementation = () => Promise.resolve();
  session.play();
  reject(new Error('Aborted by pause'));
  await tick();
  assert.equal(errors.length, 0);
  assert.equal(audio.paused, false);
  session.dispose();
});

test('retry creates a fresh media load and normal metadata/ended events work afterward', () => {
  const { audio, errors, ended, metadata, callbacks } = fixture();
  const failed = createPlaybackSession(audio, 'streaming://track.mp3', callbacks);
  audio.error = { code: 3 };
  audio.dispatchEvent(new Event('error'));
  failed.dispose();
  const retry = createPlaybackSession(audio, 'streaming://track.mp3', callbacks);
  retry.play();
  audio.dispatchEvent(new Event('loadedmetadata'));
  audio.dispatchEvent(new Event('ended'));
  assert.equal(errors.length, 1);
  assert.equal(metadata.length, 1);
  assert.equal(ended.length, 1);
  assert.equal(audio.loadCount, 3);
  retry.dispose();
  audio.error = { code: 4 };
  audio.dispatchEvent(new Event('error'));
  assert.equal(errors.length, 1);
});

test('replacing an M3U stops and unloads previous Playlist playback, including paused and shared tracks', () => {
  for (const pause of [false, true]) {
    for (const playlistTracks of [[c], [c, b, a]]) {
      const playing = { ...select(initial(), b, 1), pause, playbackStartTime: 42,
        pendingAdvance: { play: true }, cover: 'old artwork', duration: '3:00' };
      const replaced = reducer(playing, { type: 'load-playlist', playlistTracks,
        partial: true, replacePlayback: true });
      assert.equal(replaced.playbackTrack, null);
      assert.deepEqual(replaced.playbackQueue, []);
      assert.equal(replaced.active, '');
      assert.equal(replaced.activeList, '');
      assert.equal(replaced.pause, true);
      assert.equal(replaced.playbackStartTime, 0);
      assert.equal(replaced.playbackRequest, playing.playbackRequest + 1);
      assert.equal(replaced.title, '');
      assert.equal(replaced.artist, '');
      assert.equal(replaced.album, '');
      assert.equal(replaced.duration, '');
      assert.notEqual(replaced.cover, 'old artwork');
      assert.equal(replaced.pendingAdvance, null);
      assert.equal(replaced.listSelections.playlistActive, undefined);
      assert.equal(replaced.playlistTracks, playlistTracks);
    }
  }
});

test('later M3U batches and completion preserve playback started from its newly loaded tracks', () => {
  const old = select(initial(), a, 0);
  const first = reducer(old, { type: 'load-playlist', playlistTracks: [b], replacePlayback: true, partial: true });
  const playingNew = select(first, b, 0);
  for (const partial of [true, false]) {
    const extended = reducer(playingNew, { type: 'load-playlist', playlistTracks: [b, c],
      replacePlayback: false, partial });
    assert.equal(extended.playbackTrack, b);
    assert.equal(extended.active, 'b');
    assert.equal(extended.pause, false);
    assert.equal(extended.playbackRequest, playingNew.playbackRequest);
    assert.equal(reducer(extended, { type: 'advance-track', direction: 1 }).active, 'c');
  }
});

test('loading an M3U leaves playback originating in Tracks or expanded Albums alone', () => {
  for (const list of ['tracklistActive', 'albumTracksActive']) {
    const playing = select({ ...initial(), tracks: [a,b,c] }, b, 1, list);
    const loaded = reducer(playing, { type: 'load-playlist', playlistTracks: [c], replacePlayback: true });
    assert.equal(loaded.playbackTrack, b);
    assert.equal(loaded.playbackRequest, playing.playbackRequest);
    assert.equal(loaded.pause, false);
  }
});
