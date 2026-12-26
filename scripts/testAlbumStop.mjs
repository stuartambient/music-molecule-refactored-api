import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
const track = { track_id: 'one', audiotrack: 'C:/Music/Album/one.flac' };
const selected = {
  active: 'one',
  activeList: 'albumTracksActive',
  playbackAlbumPath: 'C:/Music/Album',
  playbackTrack: track,
  playbackRequest: 4,
  playbackStartTime: 32,
  pause: false,
  playlistTracks: [track],
  listSelections: {
    albumTracksActive: { trackId: 'one', albumPath: 'C:/Music/Album', position: 32 },
    playlistActive: { trackId: 'elsewhere', position: 17 }
  }
};
const stop = { type: 'stop-album-track', trackId: 'one', albumPath: 'C:/Music/Album', request: 4 };
test('album Stop clears only its playback/selection and Play restarts at zero', () => {
  for (const pause of [false, true]) {
    const stopped = reducer({ ...selected, pause }, stop);
    assert.equal(stopped.playbackTrack, null);
    assert.equal(stopped.pause, true);
    assert.equal(stopped.playbackStartTime, 0);
    assert.deepEqual(stopped.playlistTracks, [track]);
    assert.deepEqual(stopped.listSelections, {
      playlistActive: { trackId: 'elsewhere', position: 17 }
    });
    const restarted = reducer(stopped, {
      type: 'select-track',
      track,
      index: 0,
      queue: [track],
      list: 'albumTracksActive',
      albumPath: stop.albumPath,
      play: true
    });
    assert.equal(restarted.playbackStartTime, 0);
    assert.equal(restarted.pause, false);
  }
});
test('an old album Stop cannot stop another source, track, album, or newer request', () => {
  for (const state of [
    { ...selected, activeList: 'playlistActive' },
    { ...selected, activeList: 'tracklistActive' },
    { ...selected, playbackAlbumPath: 'C:/Music/Other' },
    { ...selected, playbackTrack: { ...track, track_id: 'other' } },
    { ...selected, playbackRequest: 5 }
  ])
    assert.equal(reducer(state, stop), state);
});

test('finished album preview unloads its queue, clears player details and rejects late session events', () => {
  const playing = {
    ...selected,
    playbackQueue: [track],
    artist: 'Artist',
    title: 'Track',
    album: 'Album',
    cover: 'embedded',
    duration: '04:00',
    delay: true,
    seeking: true
  };
  const finished = reducer(playing, {
    type: 'advance-track',
    ended: true,
    direction: 1,
    request: 4
  });
  assert.equal(finished.playbackTrack, null);
  assert.equal(finished.playbackAlbumPath, null);
  assert.deepEqual(finished.playbackQueue, []);
  assert.equal(finished.playbackStartTime, 0);
  assert.equal(finished.playbackRequest, 5);
  for (const field of [
    'active',
    'activeList',
    'artist',
    'title',
    'album',
    'duration',
    'nextTrack',
    'prevTrack'
  ])
    assert.equal(finished[field], '');
  assert.equal(finished.delay, false);
  assert.equal(finished.seeking, false);
  assert.equal(finished.listSelections.albumTracksActive.completed, true);
  assert.equal(finished.listSelections.albumTracksActive.position, 0);
  assert.deepEqual(finished.playlistTracks, [track]);
  for (const action of [
    { type: 'advance-track', ended: true, direction: 1, request: 4 },
    { type: 'duration', duration: '04:00', request: 4 },
    { type: 'pauseplay' }
  ])
    assert.equal(reducer(finished, action), finished);
});
