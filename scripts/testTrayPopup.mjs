import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createTrayPopup, trayPopupBounds } from '../src/main/trayPopup.js';
import { trayCommandAction } from '../src/renderer/src/utility/trayCommands.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';

test('popup placement stays within the taskbar display, including negative monitor coordinates', () => {
  for (const area of [
    { x: 0, y: 0, width: 1920, height: 1040 },
    { x: -1280, y: -200, width: 1280, height: 720 },
    { x: 0, y: 0, width: 300, height: 190 }
  ]) {
    for (const anchor of [
      { x: area.x, y: area.y, width: 20, height: 20 },
      { x: area.x + area.width - 20, y: area.y + area.height, width: 20, height: 20 }
    ]) {
      const bounds = trayPopupBounds(anchor, area);
      assert.ok(bounds.x >= area.x && bounds.y >= area.y);
      assert.ok(
        bounds.x + bounds.width <= area.x + area.width &&
          bounds.y + bounds.height <= area.y + area.height
      );
    }
  }
});

test('bottom-taskbar popup height is stable when the tray icon moves into the overflow panel', () => {
  for (const display of [
    { x: 0, y: 0, width: 1920, height: 1080 },
    { x: -1920, y: -180, width: 1920, height: 1080 }
  ]) {
    const area = { ...display, height: display.height - 40 };
    const taskbarIcon = { x: display.x + 1800, y: display.y + 1048, width: 20, height: 20 };
    const overflowIcon = { ...taskbarIcon, y: display.y + 850 };
    const auto = trayPopupBounds(taskbarIcon, area, 320, 200, display);
    const manual = trayPopupBounds(overflowIcon, area, 320, 200, display);
    assert.equal(auto.y, area.y + area.height - 208);
    assert.deepEqual(manual, auto, 'Opening the hidden-icons panel must not lift the popup');
  }
});

test('popup respects top and side taskbars while remaining within the work area', () => {
  const display = { x: 0, y: 0, width: 1920, height: 1080 };
  const anchor = { x: 1800, y: 850, width: 20, height: 20 };
  assert.equal(trayPopupBounds(anchor, { x: 0, y: 40, width: 1920, height: 1040 }, 320, 200, display).y, 48);
  assert.equal(trayPopupBounds(anchor, { x: 40, y: 0, width: 1880, height: 1080 }, 320, 200, display).x, 48);
  assert.equal(trayPopupBounds(anchor, { x: 0, y: 0, width: 1880, height: 1080 }, 320, 200, display).x, 1552);
});

test('hover delay bridges tray to popup, never focuses the main player and cleans up during loading', async () => {
  let jobs = new Map(),
    next = 0;
  const timers = {
    setTimeout: (fn, ms) => {
      const id = ++next;
      jobs.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => jobs.delete(id)
  };
  const run = async (ms) => {
    for (const [id, job] of [...jobs])
      if (job.ms === ms) {
        jobs.delete(id);
        job.fn();
      }
    await Promise.resolve();
    await Promise.resolve();
  };
  let visible = false,
    destroyed = false,
    loads = 0;
  const popupWindow = new EventEmitter();
  const states = [];
  Object.assign(popupWindow, {
    isDestroyed: () => destroyed,
    isVisible: () => visible,
    show: () => {
      visible = true;
    },
    focus: () => {},
    hide: () => {
      visible = false;
    },
    destroy: () => {
      destroyed = true;
      visible = false;
    },
    showInactive: () => {
      visible = true;
    },
    setBounds: () => {},
    webContents: { send: (_channel, value) => states.push(value) }
  });
  const popup = createTrayPopup({
    createWindow: () => popupWindow,
    loadWindow: async () => {
      loads++;
    },
    registerWindow: () => {},
    getAnchor: () => ({ x: 500, y: 900, width: 20, height: 20 }),
    screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 900 } }) },
    timers
  });
  popup.trayHover(true);
  popup.trayHover(false);
  await run(200);
  assert.equal(loads, 0);
  popup.trayHover(true);
  await run(200);
  assert.ok(visible);
  assert.equal(loads, 1);
  popup.trayHover(false);
  popupWindow.emit('blur');
  assert.ok(visible, 'Focus change must allow time to reach the hover preview');
  popup.popupHover(true);
  await run(450);
  assert.ok(visible);
  popupWindow.emit('blur');
  await run(450);
  assert.ok(visible, 'Hover preview must remain open while the pointer is inside it');
  popup.popupHover(false);
  await run(450);
  assert.equal(visible, false);
  popup.setKeepOpen(true);
  popup.open();
  await run(0);
  assert.equal(visible, true, 'Explicit Show did not open popup');
  popup.trayHover(false);
  popup.popupHover(false);
  await run(450);
  assert.equal(visible, true, 'Explicit Show was dismissed by hover timeout');
  popup.beginMenu();
  popupWindow.emit('blur');
  assert.equal(visible, true, 'Menu hid the popup before Hide could be selected');
  popup.endMenu();
  popup.dismiss();
  assert.equal(visible, false);
  popup.trayHover(true);
  await run(200);
  assert.equal(visible, false, 'Hide immediately reopened from tray hover');
  popup.trayHover(false);
  popup.onMinimize();
  popup.trayHover(true);
  await run(200);
  assert.equal(visible, true);
  popup.update({ title: 'Track', volume: 0.25 });
  assert.equal(states.at(-1).volume, 0.25);
  assert.equal(popup.owns(popupWindow.webContents), true);
  popup.trayHover(true);
  await run(200);
  popup.trayHover(false);
  popup.setKeepOpen(false);
  popupWindow.emit('blur');
  await run(450);
  assert.equal(visible, false);
  popup.trayHover(true);
  popup.destroy();
  await run(200);
  assert.equal(jobs.size, 0);
  assert.equal(destroyed, true);
  let finish;
  destroyed = false;
  const delayed = createTrayPopup({
    createWindow: () => popupWindow,
    loadWindow: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    registerWindow: () => {},
    getAnchor: () => ({}),
    screen: {},
    timers
  });
  delayed.trayHover(true);
  await run(200);
  delayed.destroy();
  finish();
  await Promise.resolve();
  assert.equal(visible, false);
});

test('tray commands reuse existing playback actions, guard old tracks and restore muted volume', () => {
  const track = { track_id: 'a', audiotrack: 'F:/a.flac' };
  const state = {
    active: 'a',
    playbackTrack: track,
    playbackRequest: 7,
    activeList: 'playlistActive',
    playlistTracks: [track],
    volume: 0.35
  };
  const command = (operation) => ({ operation, request: 7, trackId: 'a' });
  assert.deepEqual(trayCommandAction(state, command('toggle-play')), { type: 'pauseplay' });
  assert.deepEqual(trayCommandAction(state, command('next')), {
    type: 'advance-track',
    direction: 1
  });
  assert.deepEqual(trayCommandAction(state, command('previous')), {
    type: 'advance-track',
    direction: -1
  });
  assert.deepEqual(trayCommandAction(state, command('stop')), { type: 'reset', pause: true });
  assert.equal(trayCommandAction(state, command('mute')).volume, 0);
  assert.equal(trayCommandAction({ ...state, volume: 0 }, command('mute'), 0.35).volume, 0.35);
  assert.equal(trayCommandAction(state, { ...command('volume'), value: 0.8 }).volume, 0.8);
  assert.equal(trayCommandAction(state, { ...command('volume'), value: 2 }), null);
  assert.equal(trayCommandAction(state, { ...command('stop'), request: 6 }), null);
  assert.equal(trayCommandAction(state, { ...command('next'), trackId: 'old' }), null);
  const replay = trayCommandAction(
    { ...state, listSelections: { playlistActive: { completed: true } } },
    command('toggle-play')
  );
  assert.equal(replay.type, 'select-track');
  assert.equal(replay.play, true);
  assert.equal(replay.track, track);
});

test('popup IPC permits only bounded playback controls and current-state reads', () => {
  for (const channel of ['get-tray-playback', 'tray-playback-command', 'tray-popup-hover'])
    assert.ok(canRequest('tray', channel === 'get-tray-playback' ? 'invoke' : 'send', channel));
  for (const channel of ['mpv-load', 'show-child', 'update-tags', 'get-tracks', 'save-preferences'])
    assert.equal(canRequest('tray', 'invoke', channel), false);
  validateIpcArguments(
    'tray-playback-command',
    [{ operation: 'volume', request: 1, trackId: 'a', value: 0.5 }],
    'tray'
  );
  for (const value of [
    { operation: 'volume', request: 1, trackId: 'a', value: 2 },
    { operation: 'quit', request: 1, trackId: 'a' },
    { operation: 'stop', request: -1, trackId: 'a' }
  ])
    assert.throws(() => validateIpcArguments('tray-playback-command', [value], 'tray'));
});

test('popup is available only while minimized and pinned display survives blur until hidden', async () => {
  let allowed = false,
    created = 0,
    visible = false,
    finish;
  const jobs = new Map();
  let next = 0;
  const timers = {
    setTimeout: (fn, ms) => {
      const id = ++next;
      jobs.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => jobs.delete(id)
  };
  const tick = async (ms) => {
    for (const [id, job] of [...jobs])
      if (job.ms === ms) {
        jobs.delete(id);
        job.fn();
      }
    await Promise.resolve();
    await Promise.resolve();
  };
  const native = new EventEmitter();
  Object.assign(native, {
    isDestroyed: () => false,
    isVisible: () => visible,
    hide: () => {
      visible = false;
    },
    destroy: () => {},
    setBounds: () => {},
    show: () => {
      visible = true;
    },
    showInactive: () => {
      visible = true;
    },
    focus: () => {},
    webContents: { send: () => {} }
  });
  const popup = createTrayPopup({
    canShow: () => allowed,
    createWindow: () => {
      created++;
      return native;
    },
    registerWindow: () => {},
    loadWindow: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    getAnchor: () => ({ x: 300, y: 500, width: 20, height: 20 }),
    screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }) },
    timers
  });
  popup.trayHover(true);
  popup.open();
  await tick(200);
  assert.equal(created, 0, 'Visible desktop player must suppress popup');
  allowed = true;
  popup.trayHover(true);
  await tick(200);
  assert.equal(created, 1);
  allowed = false;
  popup.hide();
  finish();
  await tick(0);
  assert.equal(visible, false, 'Late load reopened popup after restore');
  allowed = true;
  popup.setKeepOpen(true);
  await tick(0);
  assert.ok(visible && popup.isPinned());
  popup.trayHover(false);
  popup.popupHover(false);
  native.emit('blur');
  await tick(450);
  assert.ok(visible, 'Pinned popup disappeared on blur');
  popup.setKeepOpen(false);
  await tick(450);
  assert.equal(visible, false);
  popup.beginMenu();
  popup.open();
  popup.endMenu();
  await tick(0);
  assert.ok(visible && popup.isPinned(), 'Manual Show must pin even when auto-open is disabled');
  popup.trayHover(false);
  popup.popupHover(false);
  native.emit('blur');
  popup.update({ keepOpen: false, title: 'Next track' });
  await tick(450);
  assert.equal(visible, true, 'Manual Show disappeared after leaving the tray or popup');
  popup.dismiss();
  assert.equal(visible, false, 'Explicit Hide must close a manually shown popup');
  popup.onMinimize();
  await tick(0);
  assert.ok(!visible && !popup.isPinned(), 'Manual Show must not enable auto-open next minimize');
  popup.trayHover(true);
  await tick(200);
  assert.equal(visible, true, 'Hover preview should still work with auto-open disabled');
  popup.trayHover(false);
  await tick(450);
  assert.equal(visible, false, 'Hover-only popup should still close when the pointer leaves');
  allowed = false;
  popup.hide();
  assert.equal(popup.isPinned(), false);
  popup.open();
  await tick(0);
  assert.equal(visible, false);
  popup.destroy();
});

test('saved keep-open policy reopens on every minimize while Hide lasts only for that minimize', async () => {
  let minimized = false,
    visible = false,
    focused = 0;
  const win = new EventEmitter();
  Object.assign(win, {
    isDestroyed: () => false,
    isVisible: () => visible,
    hide: () => {
      visible = false;
    },
    destroy: () => {},
    show: () => {
      visible = true;
    },
    showInactive: () => {
      visible = true;
    },
    focus: () => {
      focused++;
    },
    setBounds: () => {},
    webContents: { send: () => {} }
  });
  const popup = createTrayPopup({
    canShow: () => minimized,
    createWindow: () => win,
    registerWindow: () => {},
    loadWindow: async () => {},
    getAnchor: () => ({ x: 700, y: 600, width: 20, height: 20 }),
    screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 800, height: 600 } }) }
  });
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  popup.update({ keepOpen: true });
  assert.equal(visible, false);
  minimized = true;
  popup.onMinimize();
  await settle();
  assert.ok(visible && popup.isPinned());
  assert.equal(focused, 0, 'Auto-open stole focus');
  minimized = false;
  popup.hide();
  assert.equal(visible, false);
  minimized = true;
  popup.onMinimize();
  await settle();
  assert.equal(visible, true, 'Saved preference was lost after restore');
  popup.dismiss();
  popup.update({ keepOpen: true, title: 'Next track' });
  popup.trayHover(false);
  popup.trayHover(true);
  await settle();
  assert.equal(visible, false, 'Current minimize Hide was overridden');
  minimized = false;
  popup.hide();
  minimized = true;
  popup.onMinimize();
  await settle();
  assert.equal(visible, true, 'Hide incorrectly erased saved preference');
  popup.update({ keepOpen: false });
  popup.hide();
  minimized = false;
  popup.hide();
  minimized = true;
  popup.onMinimize();
  await settle();
  assert.equal(visible, false, 'Disabled auto-open still opened popup');
  popup.destroy();
});
