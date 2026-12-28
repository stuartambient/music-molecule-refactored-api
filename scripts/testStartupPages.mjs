import { validateIpcArguments } from '../src/main/ipcValidation.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  initialNavigation,
  normalizeStartupPage,
  startupNavigation,
  startupPages
} from '../src/shared/startupPage.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { mainHelpTopic, pageHelp } from '../src/renderer/src/utility/pageHelp.js';
test('startup choices select one surface with explicit full and compact layout flags', () => {
  for (const [page] of startupPages) {
    const view = startupNavigation(page);
    assert.equal(
      [view.home, view.update, view.player, view.tagEditor].filter(Boolean).length,
      1,
      page
    );
    assert.equal(view.minimalmode, page === 'compact');
    assert.equal(view.miniModePlaylist, false);
    assert.equal(view.library, ['tracks', 'albums', 'playlist'].includes(page));
  }
  assert.equal(startupNavigation('albums').listType, 'albums');
  assert.equal(startupNavigation('playlist').listType, 'playlist');
  assert.equal(normalizeStartupPage('obsolete'), 'automatic');
  assert.equal(startupNavigation(null).home, true);
});
test('empty catalogs offer setup even with saved roots; a chosen startup page skips onboarding', () => {
  const fresh = initialNavigation([], { tracks: 0 }, {});
  assert.equal(fresh.navigation.update, true);
  assert.equal(fresh.showWelcome, true);
  assert.equal(initialNavigation(['D:/Music'], { tracks: 0 }).showWelcome, true);
  assert.equal(
    initialNavigation([], { tracks: 0 }, { startupPage: 'automatic' }).showWelcome,
    true
  );
  const ready = initialNavigation(['D:/Music'], { tracks: 5 });
  assert.equal(ready.navigation.home, true);
  assert.equal(ready.showWelcome, false);
  const player = initialNavigation([], { tracks: 0 }, { startupPage: 'player' });
  assert.equal(player.navigation.player, true);
  assert.equal(player.showWelcome, false);
  assert.equal(initialNavigation([], null).showWelcome, true);
});
test('late startup responses cannot override user navigation, queued files, or playback', () => {
  const action = { type: 'initialize-startup', ...initialNavigation([], { tracks: 0 }) };
  for (const current of [
    { navigationTouched: true },
    { playbackTrack: { audiotrack: 'D:/Music/one.mp3' } },
    { playlistTracks: [{ audiotrack: 'D:/Music/one.mp3' }] }
  ])
    assert.equal(reducer(current, action), current);
  const initial = { pause: true, playbackRequest: 42, playlistTracks: [], playbackTrack: null };
  const setup = reducer(initial, action);
  assert.equal(setup.startupWelcome, true);
  const player = reducer(setup, { type: 'choose-startup', page: 'playlist' });
  assert.equal(player.startupWelcome, false);
  assert.equal(player.player, true);
  assert.equal(player.library, true);
  assert.equal(player.listType, 'playlist');
  assert.equal(player.pause, true);
  assert.equal(player.playbackRequest, 42);
  assert.equal(reducer(player, action), player);
});
test('context help follows the active page and every displayed topic has useful text', () => {
  for (const [state, expected] of [
    [{ home: true }, 'covers'],
    [{ update: true }, 'settings'],
    [{ tagEditor: true }, 'tags'],
    [{ listType: 'files' }, 'tracks'],
    [{ listType: 'albums' }, 'albums'],
    [{ listType: 'playlist' }, 'playlist']
  ])
    assert.equal(mainHelpTopic(state), expected);
  for (const topic of Object.values(pageHelp)) {
    assert(topic.title && topic.paragraphs.length + (topic.sections?.length || 0) >= 3);
    assert(topic.paragraphs.every((text) => typeof text === 'string' && text.length > 20));
  }
});

test('startup preference saves pass the real IPC boundary only for valid main-window choices', () => {
  for (const [startupPage] of startupPages) {
    assert.doesNotThrow(() => validateIpcArguments('save-preferences', [{ startupPage }], 'main'));
    for (const role of ['editor', 'visualizer', 'coverSearch'])
      assert.throws(() => validateIpcArguments('save-preferences', [{ startupPage }], role));
  }
  for (const startupPage of ['unknown', '', null, true, 7, {}, []])
    assert.throws(() => validateIpcArguments('save-preferences', [{ startupPage }], 'main'));
});

test('saved Compact startup opens the Compact player without Lists or automatic playback', () => {
  for (const tracks of [0, 10]) {
    const selected = initialNavigation(['D:/Music'], { tracks }, { startupPage: 'compact' });
    const next = reducer(
      { pause: true, playbackRequest: 7, playlistTracks: [], playbackTrack: null },
      { type: 'initialize-startup', ...selected }
    );
    assert.equal(next.player, true);
    assert.equal(next.minimalmode, true);
    assert.equal(next.library, false);
    assert.equal(next.miniModePlaylist, false);
    assert.equal(next.startupWelcome, false);
    assert.equal(next.pause, true);
    assert.equal(next.playbackRequest, 7);
  }
});
