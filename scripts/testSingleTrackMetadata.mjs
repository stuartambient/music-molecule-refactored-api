import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  singleTrackFields,
  singleTrackDraft,
  singleTrackChanges,
  singleTrackEditReason
} from '../src/shared/singleTrackFields.js';
import { tagEditingFormat, tagEditingSummary, tagEditReason } from '../src/shared/tagEditing.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { trayPlayback } from '../src/shared/trayPlayback.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments, validateCatalogAccess } from '../src/main/ipcValidation.js';
import path from 'node:path';
const track = {
  track_id: 'one',
  audiotrack: path.resolve('fixture.flac'),
  title: 'Old title',
  performers: 'Old artist',
  album: 'Old album',
  track: 1,
  like: 1
};

test('card fields submit only changed supported tags, including deletion, numbers and artwork', () => {
  const draft = singleTrackDraft(track);
  assert.deepEqual(singleTrackChanges(track, draft), {});
  assert.deepEqual(
    singleTrackChanges(
      track,
      { ...draft, title: 'New title', album: '', track: '2' },
      path.resolve('front.png')
    ),
    { title: 'New title', album: '-', track: 2, 'picture-location': path.resolve('front.png') }
  );
  assert.throws(() => singleTrackChanges(track, { ...draft, year: 'not a number' }), /valid year/);
  assert.throws(() => singleTrackChanges(track, { ...draft, disc: '-1' }), /valid disc number/);
  assert.equal(
    singleTrackChanges(track, { ...draft, replayGainTrackGain: '-3.5' }).replayGainTrackGain,
    -3.5
  );
  assert.ok(
    !singleTrackFields.some((field) =>
      ['audiotrack', 'duration', 'audioBitrate', 'audioSampleRate', 'like'].includes(field.key)
    )
  );
  assert.match(singleTrackEditReason({ ...track, temporary: true }), /catalog/);
  for (const ext of ['m4a', 'ogg', 'oga', 'opus', 'ape'])
    assert.equal(singleTrackEditReason({ ...track, audiotrack: `album.${ext}` }), '');
  assert.match(singleTrackEditReason({ ...track, audiotrack: 'album.wav' }), /read-only/);
  assert.match(singleTrackEditReason({ ...track, error: 'Cannot read' }), /Recheck/);
  assert.equal(singleTrackEditReason(track), '');
});

test('catalog row refresh updates lists and player display without changing playback or selections', () => {
  const other = { track_id: 'two', audiotrack: 'other.flac', title: 'Other' };
  const before = {
    tracks: [track, other],
    playlistTracks: [track, other],
    playlistInOrder: [track, other],
    playbackQueue: [track, other],
    active: 'one',
    activeList: 'playlistActive',
    playbackTrack: track,
    playbackRequest: 17,
    pause: false,
    playbackStartTime: 31,
    newtrack: 0,
    listSelections: { playlistActive: { trackId: 'one', position: 31 } },
    cover: 'old-image',
    album: 'Old album'
  };
  const updated = {
    ...track,
    title: 'New title',
    performers: 'New artist',
    album: 'New album',
    pictures: 1
  };
  const after = reducer(before, { type: 'catalog-tracks-updated', tracks: [updated] });
  for (const key of ['tracks', 'playlistTracks', 'playlistInOrder', 'playbackQueue']) {
    assert.equal(after[key][0].title, 'New title');
    assert.equal(after[key][1], other);
  }
  assert.equal(after.playbackTrack.title, 'New title');
  assert.equal(after.artist, 'New artist');
  assert.equal(after.album, 'New album');
  for (const key of [
    'playbackRequest',
    'pause',
    'playbackStartTime',
    'newtrack',
    'listSelections',
    'active',
    'activeList'
  ])
    assert.equal(after[key], before[key]);
  assert.equal(after.artworkRevision, 1);
  assert.equal(trayPlayback(after).title, 'New title');
  assert.equal(
    reducer(after, { type: 'set-cover', request: 17, artworkRevision: 0, cover: 'stale' }),
    after
  );
  assert.equal(
    reducer(after, { type: 'set-cover', request: 17, artworkRevision: 1, cover: 'fresh' }).cover,
    'fresh'
  );
  const paused = reducer(
    { ...before, pause: true },
    { type: 'catalog-tracks-updated', tracks: [updated] }
  );
  assert.equal(paused.pause, true);
  const mismatched = reducer(before, {
    type: 'catalog-tracks-updated',
    tracks: [{ ...updated, audiotrack: 'replaced.flac' }]
  });
  assert.equal(mismatched.playbackTrack, track);
});

test('card opens only from main and artwork reads require editor authorization', () => {
  assert.equal(canRequest('main', 'invoke', 'open-track-editor'), true);
  assert.equal(canRequest('editor', 'invoke', 'open-track-editor'), false);
  assert.equal(canRequest('editor', 'invoke', 'get-tag-artwork'), true);
  assert.equal(canRequest('main', 'invoke', 'get-tag-artwork'), false);
  assert.throws(() =>
    validateIpcArguments('open-track-editor', [{ path: track.audiotrack }], 'main')
  );
  assert.throws(() =>
    validateCatalogAccess('get-tag-artwork', ['one', path.resolve('unpicked.png')], 'editor', {
      artworkAllowed: () => false
    })
  );
});


test('format policy distinguishes tested, experimental and read-only formats consistently', () => {
  for (const ext of ['mp3', 'flac']) assert.deepEqual(tagEditingFormat(`A.${ext}`), { label: ext.toUpperCase(), supported: true, experimental: false });
  for (const ext of ['m4a', 'ogg', 'oga', 'opus', 'ape']) {
    assert.equal(tagEditingFormat(`A.${ext.toUpperCase()}`).experimental, true);
    assert.equal(tagEditReason({ ...track, audiotrack: `A.${ext}` }), '');
    assert.match(tagEditReason({ ...track, audiotrack: `A.${ext}`, error: 'bad' }), /Recheck/);
  }
  for (const ext of ['wav', 'aac', 'dsf']) assert.match(tagEditReason({ ...track, audiotrack: `A.${ext}` }), /read-only/);
  assert.equal(tagEditingSummary([{ audiotrack: 'a.mp3' }, { audiotrack: 'b.flac' }]), '');
  assert.equal(tagEditingSummary([{ audiotrack: 'a.ogg' }, { audiotrack: 'b.oga' }, { audiotrack: 'c.wav' }]),
    'Experimental tag editing: Ogg. Read-only formats: WAV.');
});
