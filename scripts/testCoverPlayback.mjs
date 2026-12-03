import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { getCoverPlaybackAlbum } from '../src/renderer/src/utility/coverPlayback.js';
const album = 'I:/Music/Example Album';
const tracks = [1, 2].map((n) => ({
  track_id: String(n),
  audiotrack: album + '/' + n + '.flac',
  title: 'Track ' + n
}));
const initial = () => ({
  tracks: [],
  playlistTracks: [],
  listSelections: {},
  playbackRequest: 0,
  pause: true
});
const play = (state) =>
  reducer(state, {
    type: 'play-this-album',
    albumPath: album,
    expectedPlaylist: state.playlistTracks,
    playlistTracks: tracks,
    list: 'playlistActive',
    play: true
  });

test('Covers play state follows Playlist Clear and starts correctly again', () => {
  const playing = play(initial());
  assert.equal(getCoverPlaybackAlbum(playing), album);
  assert.equal(playing.active, '1');
  assert.equal(playing.pause, false);
  const request = playing.playbackRequest;
  const cleared = reducer(playing, {
    type: 'playlist-clear',
    playlistTracks: [],
    active: '',
    newtrack: '',
    pause: true
  });
  assert.equal(getCoverPlaybackAlbum(cleared), '');
  assert.equal(cleared.coverPlaybackAlbum, '');
  assert.equal(cleared.playbackTrack, null);
  assert.equal(cleared.pause, true);
  const restarted = play(cleared);
  assert.equal(getCoverPlaybackAlbum(restarted), album);
  assert.ok(restarted.playbackRequest > request);
});

test('late album loading cannot refill or restart a cleared Playlist', () => {
  const before = initial();
  const expectedPlaylist = before.playlistTracks;
  const cleared = reducer(before, {
    type: 'playlist-clear',
    playlistTracks: [],
    active: '',
    pause: true
  });
  const late = reducer(cleared, {
    type: 'play-this-album',
    expectedPlaylist,
    albumPath: album,
    playlistTracks: tracks,
    list: 'playlistActive',
    play: true
  });
  assert.equal(late, cleared);
  assert.equal(late.playbackRequest, 0);
  assert.deepEqual(late.playlistTracks, []);
});

test('pause, view switches and other playback retain the batch; replacement and explicit Stop release it', () => {
  const playing = play(initial());
  assert.equal(
    getCoverPlaybackAlbum(reducer(playing, { type: 'load-liked-playlist', playlistTracks: [] })),
    album
  );
  assert.equal(getCoverPlaybackAlbum({ ...playing, pause: true }), album);
  assert.equal(
    getCoverPlaybackAlbum(reducer(playing, { type: 'set-list-type', listType: 'albums' })),
    album
  );
  for (const action of [
    { type: 'load-playlist', playlistTracks: tracks },
    { type: 'load-liked-playlist', playlistTracks: tracks },
    { type: 'stop-this-album' },
    { type: 'reset', pause: true }
  ])
    assert.equal(getCoverPlaybackAlbum(reducer(playing, action)), '');
  assert.equal(getCoverPlaybackAlbum({ ...playing, activeList: 'albumTracksActive' }), album);
  const sibling = { track_id: 'sibling', audiotrack: album + ' Extra/one.flac' };
  assert.equal(
    getCoverPlaybackAlbum({
      ...playing,
      active: 'sibling',
      playbackTrack: sibling,
      playlistTracks: [sibling]
    }),
    ''
  );
  const appended = reducer(playing, { type: 'play-album', playlistTracks: [sibling] });
  assert.equal(getCoverPlaybackAlbum(appended), album);
  const removed = reducer(playing, { type: 'remove-track', id: '1' });
  assert.equal(removed.active, '2');
  assert.equal(getCoverPlaybackAlbum(removed), album);
});

test('removing album tracks individually stops on the final removal and clears Covers', () => {
  let state = play(initial());
  const firstRequest = state.playbackRequest;
  state = reducer(state, { type: 'remove-track', id: '1' });
  assert.equal(state.active, '2');
  assert.equal(state.pause, false);
  assert.ok(state.playbackRequest > firstRequest);
  assert.equal(getCoverPlaybackAlbum(state), album);
  state = reducer(state, { type: 'remove-track', id: '2' });
  assert.deepEqual(state.playlistTracks, []);
  assert.equal(state.playbackTrack, null);
  assert.equal(state.active, '');
  assert.equal(state.pause, true);
  assert.equal(state.coverPlaybackAlbum, '');
  assert.equal(getCoverPlaybackAlbum(state), '');
  const restored = reducer(state, { type: 'play-album', playlistTracks: tracks });
  assert.equal(getCoverPlaybackAlbum(restored), '');
  assert.equal(getCoverPlaybackAlbum(play(restored)), album);
});

test('removing a nonplaying track leaves playback untouched; paused removals stay paused', () => {
  const playing = play(initial());
  const reduced = reducer(playing, { type: 'remove-track', id: '2' });
  assert.equal(reduced.active, playing.active);
  assert.equal(reduced.playbackTrack, playing.playbackTrack);
  assert.equal(reduced.playbackRequest, playing.playbackRequest);
  assert.equal(reduced.pause, false);
  assert.equal(getCoverPlaybackAlbum(reduced), album);
  const empty = reducer(reduced, { type: 'remove-track', id: '1' });
  assert.equal(getCoverPlaybackAlbum(empty), '');
  assert.equal(empty.playbackTrack, null);
  const paused = reducer({ ...playing, pause: true }, { type: 'remove-track', id: '1' });
  assert.equal(paused.active, '2');
  assert.equal(paused.pause, true);
  assert.equal(getCoverPlaybackAlbum(paused), album);
});

test('emptying Playlist while another list plays clears Covers without disturbing that track', () => {
  const cover = play(initial());
  const other = { track_id: 'other', audiotrack: 'I:/Music/Elsewhere/song.flac' };
  let state = reducer(cover, {
    type: 'select-track',
    track: other,
    index: 0,
    list: 'tracklistActive',
    queue: [other],
    play: true
  });
  const request = state.playbackRequest;
  for (const id of ['1', '2']) state = reducer(state, { type: 'remove-track', id });
  assert.deepEqual(state.playlistTracks, []);
  assert.equal(state.coverPlaybackAlbum, '');
  assert.equal(state.playbackTrack, other);
  assert.equal(state.active, 'other');
  assert.equal(state.playbackRequest, request);
  assert.equal(state.pause, false);
});

for (const append of ['play-album', 'track-to-playlist']) {
  test(`Covers batch ends after its final track is removed while appended music continues (${append})`, () => {
    const b = { track_id: 'b', audiotrack: 'I:/Music/Other Album/one.flac' };
    let state = reducer(play(initial()), { type: append, playlistTracks: [b] });
    // Moving to B does not return A's cover to Play while A still has queued tracks.
    state = reducer(state, {
      type: 'select-track',
      track: b,
      index: 2,
      list: 'playlistActive',
      queue: state.playlistTracks,
      play: true
    });
    assert.equal(getCoverPlaybackAlbum(state), album);
    const request = state.playbackRequest;
    state = reducer(state, { type: 'remove-track', id: '1' });
    assert.equal(getCoverPlaybackAlbum(state), album);
    state = reducer(state, { type: 'remove-track', id: '2' });
    assert.equal(getCoverPlaybackAlbum(state), '');
    assert.equal(state.coverPlaybackAlbum, '');
    assert.deepEqual(state.playlistTracks, [b]);
    assert.equal(state.playbackTrack, b);
    assert.equal(state.active, 'b');
    assert.equal(state.pause, false);
    assert.equal(state.playbackRequest, request);
    state = reducer(state, { type: append, playlistTracks: tracks });
    assert.equal(
      getCoverPlaybackAlbum(state),
      '',
      'Appending A again must not resurrect its old Stop state'
    );
  });
}

test('removing the playing final A entry advances into B and returns A to Play', () => {
  const b = { track_id: 'b', audiotrack: 'I:/Music/Other Album/one.flac' };
  let state = reducer(play(initial()), { type: 'play-album', playlistTracks: [b] });
  state = reducer(state, { type: 'remove-track', id: '1' });
  assert.equal(state.active, '2');
  assert.equal(getCoverPlaybackAlbum(state), album);
  state = reducer(state, { type: 'remove-track', id: '2' });
  assert.equal(state.active, 'b');
  assert.equal(state.pause, false);
  assert.deepEqual(state.playlistTracks, [b]);
  assert.equal(getCoverPlaybackAlbum(state), '');
});

test('remaining earlier A tracks retain Stop when removing its last playing entry stops playback', () => {
  let state = play(initial());
  state = reducer(state, {
    type: 'select-track',
    track: tracks[1],
    index: 1,
    list: 'playlistActive',
    queue: tracks,
    play: true
  });
  state = reducer(state, { type: 'remove-track', id: '2' });
  assert.equal(state.playbackTrack, null);
  assert.equal(state.pause, true);
  assert.deepEqual(state.playlistTracks, [tracks[0]]);
  assert.equal(getCoverPlaybackAlbum(state), album);
  state = reducer(state, { type: 'remove-track', id: '1' });
  assert.equal(getCoverPlaybackAlbum(state), '');
});
