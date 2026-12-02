import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createAppTray } from '../src/main/appTray.js';
import { trayPlayback, trayToolTip } from '../src/shared/trayPlayback.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';

test('tray reflects playback, pause, completion, failure and reset for every source', () => {
  for (const activeList of ['albumTracksActive', 'tracklistActive', 'playlistActive']) {
    const state = {
      active: 'a',
      activeList,
      playbackTrack: { title: 'Track', performers: 'Artist', audiotrack: 'F:/Music/a.flac' }
    };
    assert.deepEqual(trayPlayback(state), { title: 'Track', artist: 'Artist', status: 'playing' });
    assert.equal(trayPlayback({ ...state, pause: true }).status, 'paused');
    assert.equal(
      trayPlayback({ ...state, listSelections: { [activeList]: { completed: true } } }).status,
      'finished'
    );
    assert.equal(trayPlayback({ ...state, playbackError: {} }).status, 'error');
    assert.equal(trayPlayback({ ...state, active: '' }).status, 'idle');
  }
  assert.equal(
    trayPlayback({ active: 'a', playbackTrack: { audiotrack: 'C:\\Music\\untagged.flac' } }).title,
    'untagged.flac'
  );
  assert.equal(trayToolTip(null), 'Music Molecule');
  assert.equal(
    trayToolTip({ title: 'Song', artist: 'Artist', status: 'paused' }),
    'Music Molecule\nPaused: Artist — Song'
  );
  const tip = trayToolTip({ title: '🎵'.repeat(400), artist: 'A\nB', status: 'playing' });
  assert.ok(tip.length <= 127 && tip.endsWith('…'));
  assert.ok(!tip.includes('A\nB'));
  assert.equal(
    trayToolTip({ title: 'Song', status: 'finished' }),
    'Music Molecule\nFinished: Song'
  );
});

test('tray click restores the same window without changing mode, bounds or playback', () => {
  const calls = [];
  const nativeTray = new EventEmitter();
  nativeTray.setToolTip = (value) => calls.push(['tooltip', value]);
  nativeTray.destroy = () => calls.push(['destroy']);
  let minimized = true;
  let visible = false;
  let destroyed = false;
  const window = {
    bounds: { x: 100, y: 200, width: 380, height: 620 },
    mode: 'mini-expanded',
    playback: 40,
    isDestroyed: () => destroyed,
    isMinimized: () => minimized,
    isVisible: () => visible,
    restore: () => {
      calls.push(['restore']);
      minimized = false;
      visible = true;
    },
    show: () => {
      calls.push(['show']);
      visible = true;
    },
    focus: () => calls.push(['focus'])
  };
  let created = 0;
  const controller = createAppTray({
    createTray: () => {
      created++;
      return nativeTray;
    },
    getWindow: () => window
  });
  controller.start();
  controller.start();
  assert.equal(created, 1);
  const before = JSON.stringify([window.bounds, window.mode, window.playback]);
  nativeTray.emit('click');
  assert.deepEqual(calls.slice(1), [['restore'], ['focus']]);
  assert.equal(JSON.stringify([window.bounds, window.mode, window.playback]), before);
  calls.length = 0;
  nativeTray.emit('click');
  assert.deepEqual(calls, [['focus']]);
  visible = false;
  calls.length = 0;
  nativeTray.emit('click');
  assert.deepEqual(calls, [['show'], ['focus']]);
  destroyed = true;
  calls.length = 0;
  nativeTray.emit('click');
  assert.equal(calls.length, 0);
  controller.update({ title: 'Song', artist: 'Artist', status: 'playing' });
  controller.update({ title: 'Song', artist: 'Artist', status: 'playing' });
  assert.equal(calls.length, 1);
  controller.destroy();
  controller.destroy();
  assert.equal(calls.filter((c) => c[0] === 'destroy').length, 1);
});

test('tray setup failure does not prevent the player from opening', () => {
  let error;
  const controller = createAppTray({
    createTray: () => {
      throw new Error('No tray');
    },
    getWindow: () => null,
    onError: (value) => {
      error = value;
    }
  });
  controller.start();
  controller.update(null);
  controller.destroy();
  assert.equal(error.message, 'No tray');
});

test('only the main window can send bounded tray presentation data', () => {
  assert.ok(canRequest('main', 'send', 'update-tray-playback'));
  for (const role of ['editor', 'cover', 'tag-cover', 'recovery'])
    assert.equal(canRequest(role, 'send', 'update-tray-playback'), false);
  validateIpcArguments(
    'update-tray-playback',
    [{ title: 'Song', artist: 'Artist', status: 'playing' }],
    'main'
  );
  for (const value of [
    { title: 'x', artist: 'a', status: 'bad' },
    { title: 'x', artist: 'a', status: 'playing', path: 'F:/x' },
    { title: 'x'.repeat(8193), artist: 'a', status: 'playing' }
  ]) {
    assert.throws(() => validateIpcArguments('update-tray-playback', [value], 'main'));
  }
});

test('tray clicks and dynamic Show Hide menu control only the popup', () => {
  const tray = new EventEmitter();
  let available = true,
    pinned = false;
  let visible = false,
    menu,
    opened = 0,
    dismissed = 0,
    quit = 0;
  tray.setToolTip = () => {};
  tray.destroy = () => {};
  tray.popUpContextMenu = (value) => {
    menu = value;
  };
  const popup = {
    open: () => {
      visible = true;
      opened++;
    },
    dismiss: () => {
      visible = false;
      dismissed++;
    },
    isVisible: () => visible,
    canShow: () => available,
    isPinned: () => pinned,
    setPinned: (value) => {
      pinned = value;
    },
    beginMenu: () => {},
    endMenu: () => {},
    trayHover: () => {},
    destroy: () => {}
  };
  const controller = createAppTray({
    createTray: () => tray,
    getWindow: () => {
      throw new Error('The player must not be restored by popup controls');
    },
    popup,
    quit: () => {
      quit++;
    },
    createMenu: (items) => Object.assign(new EventEmitter(), { items })
  });
  controller.start();
  tray.emit('right-click');
  assert.equal(menu.items[0].label, 'Show popup');
  menu.items[0].click();
  assert.equal(opened, 1);
  tray.emit('right-click');
  assert.equal(menu.items[0].label, 'Hide popup');
  menu.items[0].click();
  assert.equal(dismissed, 1);
  tray.emit('click');
  assert.equal(opened, 2);
  tray.emit('right-click');
  menu.items.find((item) => item.label === 'Keep popup open').click({ checked: true });
  tray.emit('right-click');
  assert.equal(menu.items.find((item) => item.label === 'Keep popup open').checked, true);
  available = false;
  tray.emit('right-click');
  assert.equal(menu.items[0].enabled, false);
  assert.equal(menu.items.find((item) => item.label === 'Keep popup open').enabled, false);
  menu.items.find((item) => item.label === 'Quit').click();
  assert.equal(quit, 1);
  controller.destroy();
});
