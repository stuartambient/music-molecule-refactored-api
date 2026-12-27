/* global structuredClone */
import test from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { createFileDialogs } from '../src/main/fileDialogs.js';
import { applyWindowAlwaysOnTop } from '../src/main/windowOnTop.js';
import { EventEmitter } from 'node:events';
import { createCompactListsWindow } from '../src/main/compactListsWindow.js';
import {
  companionBounds,
  ownerBoundsForDock,
  restoreDetachedBounds,
  listStatePatch,
  samePlaylistEntries
} from '../src/shared/companionLists.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
class Window extends EventEmitter {
  constructor(bounds) {
    super();
    this.bounds = bounds;
    this.visible = true;
    this.top = false;
    this.level = 'normal';
    this.raises = 0;
    this.destroyed = false;
    this.minimized = false;
    this.maximized = false;
    this.maximizable = false;
    this.sent = [];
    this.webContents = new EventEmitter();
    this.webContents.send = (...args) => this.sent.push(args);
  }
  getBounds() {
    return this.bounds;
  }
  setBounds(b) {
    const old = this.bounds;
    this.bounds = b;
    if (old.width !== b.width || old.height !== b.height) this.emit('resize');
    if (old.x !== b.x || old.y !== b.y) this.emit('move');
  }
  setMaximizable(value) {
    this.maximizable = value;
  }
  isMaximized() {
    return this.maximized;
  }
  getNormalBounds() {
    return this.maximized ? this.normalBounds : this.getBounds();
  }
  maximize() {
    if (!this.maximizable) return;
    this.normalBounds = { ...this.bounds };
    this.maximized = true;
    this.bounds = { x: 0, y: 0, width: 1920, height: 1040 };
    this.emit('maximize');
    this.emit('resize');
    this.emit('move');
  }
  unmaximize() {
    if (!this.maximized) return;
    this.maximized = false;
    this.bounds = this.normalBounds;
    this.emit('unmaximize');
    this.emit('resize');
    this.emit('move');
  }
  isDestroyed() {
    return this.destroyed;
  }
  isVisible() {
    return this.visible;
  }
  isMinimized() {
    return this.minimized;
  }
  isAlwaysOnTop() {
    return this.top;
  }
  setAlwaysOnTop(value, level) {
    const changed = this.top !== value;
    this.top = value;
    this.level = level;
    if (changed) this.emit('always-on-top-changed');
  }
  moveTop() {
    this.raises++;
  }
  focus() {
    this.emit('focus');
  }
  showInactive() {
    this.visible = true;
  }
  hide() {
    this.visible = false;
  }
  destroy() {
    this.destroyed = true;
    this.emit('closed');
  }
  close() {
    this.emit('close', { preventDefault() {} });
  }
}
test('companion bounds attach right, fall back left, and stay in a negative-origin monitor', () => {
  assert.deepEqual(
    companionBounds(
      { x: 100, y: 80, width: 290 },
      { width: 440, height: 500 },
      { x: 0, y: 0, width: 1920, height: 1040 }
    ),
    { x: 390, y: 80, width: 440, height: 500 }
  );
  assert.equal(
    companionBounds(
      { x: 1500, y: 80, width: 290 },
      { width: 440, height: 500 },
      { x: 0, y: 0, width: 1920, height: 1040 }
    ).x,
    1060
  );
  assert.deepEqual(
    companionBounds(
      { x: -1500, y: 900, width: 290 },
      { width: 440, height: 500 },
      { x: -1920, y: 0, width: 1920, height: 1040 }
    ),
    { x: -1210, y: 540, width: 440, height: 500 }
  );
});
test('native companion follows, preserves size, hides without closing, rejects stale commands and closes with owner', () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  let child,
    hidden = 0;
  const actions = [];
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => (child = new Window({ x: 0, y: 0, width: 440, height: 500 })),
    load() {},
    register() {},
    onAction: (a) => actions.push(a),
    onHide: () => hidden++
  });
  bridge.attach(owner);
  bridge.publish(
    { minimalmode: true, player: true, miniModePlaylist: true, playlistTracks: [] },
    0
  );
  assert.equal(child.isVisible(), false);
  bridge.ready(child.webContents);
  assert.equal(child.isVisible(), true);
  assert.equal(child.getBounds().x, 390);
  const epoch = child.sent.at(-1)[1].epoch;
  bridge.action(child.webContents, { epoch, id: 1, action: { type: 'playlist-clear' } });
  assert.equal(actions.length, 1);
  bridge.action({}, { epoch, id: 2 });
  assert.equal(actions.length, 1);
  child.setBounds({ ...child.getBounds(), width: 560, height: 600 });
  owner.bounds.x = 250;
  owner.emit('move');
  assert.equal(child.getBounds().x, 540);
  assert.equal(child.getBounds().width, 560);
  owner.top = true;
  owner.emit('always-on-top-changed');
  assert.equal(child.top, true);
  child.close();
  assert.equal(hidden, 1);
  assert.equal(child.destroyed, false);
  assert.equal(child.visible, false);
  bridge.action(child.webContents, { epoch, id: 3 });
  assert.equal(actions.length, 1);
  bridge.publish({ miniModePlaylist: false }, 1);
  bridge.publish({ miniModePlaylist: true }, 1);
  assert.equal(child.visible, true);
  assert.equal(child.getBounds().height, 600);
  bridge.publish({ pause: true }, 1);
  assert.deepEqual(child.sent.at(-1)[1].state, { pause: true });
  assert.equal(child.sent.at(-1)[1].full, false);
  owner.minimized = true;
  owner.emit('minimize');
  assert.equal(child.visible, false);
  owner.minimized = false;
  owner.emit('restore');
  assert.equal(child.visible, true);
  owner.destroy();
  assert.equal(child.destroyed, true);
});
test('state patches exclude playback resources and unchanged large arrays', () => {
  const tracks = [{ track_id: 'a', audiotrack: 'C:/a.mp3' }];
  const state = {
    tracks,
    audioRef: { current: {} },
    cover: 'data:image',
    covers: [],
    pause: false
  };
  assert.deepEqual(listStatePatch(state), { tracks, pause: false });
  assert.deepEqual(listStatePatch({ ...state, pause: true }, state), { pause: true });
  assert.equal(samePlaylistEntries(tracks, structuredClone(tracks)), true);
  assert.equal(samePlaylistEntries(tracks, []), false);
});
test('Lists IPC permits browsing and commands while denying independent playback and preference writes', () => {
  for (const channel of ['mpv-load', 'mpv-control', 'mpv-stop', 'save-preferences', 'update-roots'])
    assert.equal(canRequest('lists', 'invoke', channel), false, channel);
  assert.equal(canRequest('lists', 'invoke', 'get-tracks'), false);
  validateIpcArguments(
    'companion-lists-action',
    [{ id: 1, epoch: 1, action: { type: 'playlist-clear' } }],
    'lists'
  );
  assert.throws(() =>
    validateIpcArguments(
      'companion-lists-action',
      [{ id: 1, epoch: 1, action: { type: 'set-playback-backend', backend: 'mpv' } }],
      'lists'
    )
  );
  assert.throws(() =>
    validateIpcArguments(
      'companion-lists-action',
      [{ id: 1, epoch: 1, action: { type: 'select-track', playbackSnapshot: {} } }],
      'lists'
    )
  );
});

test('browsing choices are shared session state, with bounded fields and idempotent page status', () => {
  const state = { listType: 'files', tracks: [], albums: [], playlistTracks: [] };
  const searched = reducer(state, {
    type: 'list-browse',
    field: 'tracksSearchTerm',
    value: 'ambient'
  });
  assert.equal(searched.listBrowsing.tracksSearchTerm, 'ambient');
  assert.equal(state.listBrowsing, undefined);
  const expanded = reducer(searched, {
    type: 'list-browse',
    field: 'expandedAlbums',
    value: ['C:/Fixture']
  });
  assert.deepEqual(expanded.listBrowsing.expandedAlbums, ['C:/Fixture']);
  assert.equal(
    reducer(expanded, { type: 'list-browse', field: 'playbackBackend', value: 'mpv' }),
    expanded
  );
  const status = { tracks: { tracksLoading: true } };
  const loading = reducer(expanded, { type: 'list-page-status', status });
  assert.equal(
    reducer(loading, { type: 'list-page-status', status: structuredClone(status) }),
    loading
  );
  validateIpcArguments(
    'companion-lists-action',
    [{ id: 1, epoch: 1, action: { type: 'list-browse', field: 'filesSortType', value: 'ASC' } }],
    'lists'
  );
  assert.throws(() =>
    validateIpcArguments(
      'companion-lists-action',
      [{ id: 1, epoch: 1, action: { type: 'list-browse', field: 'filesSortType', value: 'DROP' } }],
      'lists'
    )
  );
});

test('Compact prepares Lists after a delay, keeps it hidden, and reuses it on demand', () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  let child,
    created = 0;
  const jobs = [];
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => {
      created++;
      return (child = new Window({ x: 0, y: 0, width: 440, height: 500 }));
    },
    load() {},
    register() {},
    onAction() {},
    onHide() {},
    scheduleWarmup: (callback) => {
      const job = { callback };
      jobs.push(job);
      return job;
    },
    cancelWarmup: (job) => {
      job.cancelled = true;
    }
  });
  bridge.attach(owner);
  bridge.publish(
    { minimalmode: true, player: true, miniModePlaylist: false, playlistTracks: [] },
    0
  );
  assert.equal(created, 0, 'Entering Compact must not synchronously create another renderer');
  assert.equal(jobs.length, 1);
  bridge.publish({ pause: true }, 0);
  assert.equal(jobs.length, 1, 'State updates must not restart the preparation timer');
  jobs[0].callback();
  assert.equal(created, 1);
  assert.equal(child.visible, false);
  bridge.ready(child.webContents);
  assert.equal(child.visible, false);
  assert.equal(child.sent.at(-1)[1].active, false);
  bridge.publish({ miniModePlaylist: true }, 0);
  assert.equal(created, 1);
  assert.equal(child.visible, true);
  bridge.close();
  assert.equal(child.destroyed, true);
});
test('early Show Lists bypasses preparation; exit, minimize and shutdown cancel pending work', () => {
  for (const action of ['show', 'exit', 'minimize', 'quit']) {
    const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
    let created = 0,
      job;
    const bridge = createCompactListsWindow({
      getOwner: () => owner,
      getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
      createWindow: () => {
        created++;
        return new Window({ x: 0, y: 0, width: 440, height: 500 });
      },
      load() {},
      register() {},
      onAction() {},
      onHide() {},
      scheduleWarmup: (callback) => (job = { callback }),
      cancelWarmup: (pending) => {
        pending.cancelled = true;
      }
    });
    bridge.attach(owner);
    bridge.publish({ minimalmode: true, player: true, miniModePlaylist: false }, 0);
    if (action === 'show') bridge.publish({ miniModePlaylist: true }, 0);
    if (action === 'exit') bridge.publish({ minimalmode: false }, 0);
    if (action === 'minimize') {
      owner.minimized = true;
      owner.emit('minimize');
    }
    if (action === 'quit') bridge.close();
    assert.equal(job.cancelled, true, action);
    assert.equal(created, action === 'show' ? 1 : 0, action);
    bridge.close();
  }
});

test('dragging detaches Lists; floating size/position survive hiding and mode switches, and Dock resumes following', () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  let child;
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => (child = new Window({ x: 0, y: 0, width: 440, height: 500 })),
    load() {},
    register() {},
    onAction() {},
    onHide() {}
  });
  bridge.attach(owner);
  bridge.publish({ minimalmode: true, player: true, miniModePlaylist: true }, 0);
  bridge.ready(child.webContents);
  assert.equal(child.sent.at(-1)[1].docked, true);
  let prevented = false;
  child.emit(
    'will-move',
    {
      preventDefault() {
        prevented = true;
      }
    },
    { x: 700, y: 160, width: 440, height: 500 }
  );
  child.setBounds({ x: 700, y: 160, width: 440, height: 500 });
  assert.equal(prevented, false, 'Dragging must be allowed');
  assert.equal(child.sent.at(-1)[1].docked, false);
  owner.bounds = { x: 350, y: 120, width: 290, height: 350 };
  owner.emit('move');
  assert.equal(child.getBounds().x, 700);
  child.setBounds({ x: 700, y: 160, width: 520, height: 600 });
  const floating = { ...child.getBounds() };
  bridge.publish({ miniModePlaylist: false }, 0);
  owner.bounds.x = 450;
  owner.emit('move');
  bridge.publish({ miniModePlaylist: true }, 0);
  assert.deepEqual(child.getBounds(), floating);
  assert.equal(child.sent.at(-1)[1].docked, false);
  bridge.publish({ minimalmode: false }, 0);
  bridge.publish({ minimalmode: true }, 0);
  assert.deepEqual(child.getBounds(), floating);
  bridge.setDocked({}, true);
  assert.equal(child.sent.at(-1)[1].docked, false, 'Another sender must not dock this window');
  bridge.setDocked(child.webContents, true);
  assert.equal(child.getBounds().x, owner.bounds.x + 290);
  assert.equal(child.getBounds().width, 440);
  assert.equal(child.getBounds().height, 500);
  assert.equal(child.sent.at(-1)[1].docked, true);
  owner.bounds.x = 500;
  owner.emit('move');
  assert.equal(child.getBounds().x, 790);
  assert.equal(child.sent.at(-1)[1].docked, true, 'Following must not trigger detachment');
  bridge.setDocked(child.webContents, false);
  assert.deepEqual(
    child.getBounds(),
    floating,
    'Detach restores the previous floating size and position'
  );
  assert.equal(child.sent.at(-1)[1].docked, false);
  bridge.close();
});
test('move fallback detaches without will-move; detached restore stays reachable after monitor changes', () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  let child;
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => (child = new Window({ x: 0, y: 0, width: 440, height: 500 })),
    load() {},
    register() {},
    onAction() {},
    onHide() {}
  });
  bridge.attach(owner);
  bridge.publish({ minimalmode: true, player: true, miniModePlaylist: true }, 0);
  bridge.ready(child.webContents);
  child.setBounds({ x: 800, y: 180, width: 440, height: 500 });
  assert.equal(child.sent.at(-1)[1].docked, false);
  child.setBounds({ x: -1800, y: 180, width: 440, height: 500 });
  bridge.publish({ miniModePlaylist: false }, 0);
  bridge.publish({ miniModePlaylist: true }, 0);
  assert.deepEqual(child.getBounds(), { x: 0, y: 180, width: 440, height: 500 });
  assert.deepEqual(
    restoreDetachedBounds(
      { x: -2300, y: 1200, width: 440, height: 500 },
      { x: -1920, y: 0, width: 1920, height: 1040 }
    ),
    { x: -1920, y: 540, width: 440, height: 500 }
  );
  validateIpcArguments('companion-lists-dock', [true], 'lists');
  assert.throws(() => validateIpcArguments('companion-lists-dock', ['true'], 'lists'));
  assert.equal(canRequest('main', 'send', 'companion-lists-dock'), false);
  assert.equal(canRequest('lists', 'send', 'companion-lists-dock'), true);
  bridge.close();
});

test('enlarged and maximized Lists dock to the starting size without covering Compact', () => {
  const area = { x: 0, y: 0, width: 1024, height: 768 };
  const owner = new Window({ x: 367, y: 80, width: 290, height: 350 });
  let child;
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => area,
    createWindow: () => (child = new Window({ x: 0, y: 0, width: 440, height: 500 })),
    load() {},
    register() {},
    onAction() {},
    onHide() {}
  });
  bridge.attach(owner);
  bridge.publish({ minimalmode: true, player: true, miniModePlaylist: true }, 0);
  bridge.ready(child.webContents);
  const overlap = (a, b) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  for (const [width, height] of [
    [900, 500],
    [440, 1200],
    [1200, 1200]
  ]) {
    bridge.setDocked(child.webContents, false);
    child.setBounds({ x: 10, y: 10, width, height });
    bridge.setDocked(child.webContents, true);
    assert.equal(child.getBounds().width, 440);
    assert.equal(child.getBounds().height, 500);
    assert.equal(overlap(owner.getBounds(), child.getBounds()), false);
  }
  bridge.toggleMaximized(child.webContents);
  assert.equal(child.isMaximized(), false, 'Docked window must not maximize');
  bridge.setDocked(child.webContents, false);
  child.setBounds({ x: 10, y: 10, width: 800, height: 600 });
  bridge.toggleMaximized({});
  assert.equal(child.isMaximized(), false);
  bridge.toggleMaximized(child.webContents);
  assert.equal(child.isMaximized(), true);
  assert.equal(child.sent.at(-1)[1].maximized, true);
  bridge.toggleMaximized(child.webContents);
  assert.equal(child.isMaximized(), false);
  assert.deepEqual(child.getBounds(), { x: 10, y: 10, width: 800, height: 600 });
  bridge.toggleMaximized(child.webContents);
  bridge.setDocked(child.webContents, true);
  assert.equal(child.isMaximized(), false);
  assert.equal(child.getBounds().width, 440);
  assert.equal(child.getBounds().height, 500);
  assert.equal(overlap(owner.getBounds(), child.getBounds()), false);
  bridge.setDocked(child.webContents, false);
  assert.deepEqual(
    child.getBounds(),
    { x: 10, y: 10, width: 800, height: 600 },
    'Maximizing must not replace remembered normal bounds'
  );
  const cramped = companionBounds(
    { x: 900, y: 80, width: 290, height: 350 },
    { width: 1700, height: 1300 },
    { x: 0, y: 0, width: 1920, height: 1040 }
  );
  assert.equal(overlap(cramped, { x: 900, y: 80, width: 290, height: 350 }), false);
  assert.notEqual(
    ownerBoundsForDock(
      { x: 367, y: 80, width: 290, height: 350 },
      { width: 440, height: 500 },
      area
    ).x,
    367
  );
  validateIpcArguments('companion-lists-maximize', [], 'lists');
  assert.throws(() => validateIpcArguments('companion-lists-maximize', [true], 'lists'));
  bridge.close();
});

test('Lists reapplies the native pin after show, dock and restore without restacking on playback updates', () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  owner.top = true;
  let child;
  const expected = process.platform === 'win32' ? 'pop-up-menu' : 'floating';
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => {
      child = new Window({ x: 0, y: 0, width: 440, height: 500 });
      const show = child.showInactive.bind(child);
      child.showInactive = () => {
        show();
        child.top = true;
        child.level = 'stale-native-level';
      };
      const style = child.setMaximizable.bind(child);
      child.setMaximizable = (value) => {
        style(value);
        child.level = 'stale-native-level';
      };
      return child;
    },
    load() {},
    register() {},
    onAction() {},
    onHide() {}
  });
  bridge.attach(owner);
  bridge.publish({ minimalmode: true, player: true, miniModePlaylist: true }, 0);
  bridge.ready(child.webContents);
  assert.equal(child.top, true);
  assert.equal(
    child.level,
    expected,
    'Showing must refresh the level even if the boolean is already true'
  );
  for (const docked of [false, true]) {
    bridge.setDocked(child.webContents, docked);
    assert.equal(child.top, true);
    assert.equal(child.level, expected);
  }
  const raises = child.raises;
  bridge.publish({ pause: true }, 0);
  bridge.publish({ volume: 0.4 }, 0);
  assert.equal(child.raises, raises, 'Playback changes must not raise Lists over editors');
  child.level = 'stale-native-level';
  bridge.refreshAlwaysOnTop();
  assert.equal(child.level, expected);
  owner.setAlwaysOnTop(false, 'normal');
  assert.equal(child.top, false);
  owner.setAlwaysOnTop(true, expected);
  assert.equal(child.top, true);
  bridge.publish({ miniModePlaylist: false }, 0);
  bridge.publish({ miniModePlaylist: true }, 0);
  assert.equal(child.level, expected);
  bridge.close();
});
test('native file dialogs can lower both windows and restore Lists afterward while honoring a changed pin preference', async () => {
  const owner = new Window({ x: 100, y: 80, width: 290, height: 350 });
  let child,
    preference = true;
  owner.top = true;
  const bridge = createCompactListsWindow({
    getOwner: () => owner,
    getWorkArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    createWindow: () => (child = new Window({ x: 0, y: 0, width: 440, height: 500 })),
    load() {},
    register() {},
    onAction() {},
    onHide() {}
  });
  bridge.attach(owner);
  bridge.publish({ minimalmode: true, player: true, miniModePlaylist: true }, 0);
  bridge.ready(child.webContents);
  let complete;
  const dialogs = createFileDialogs({
    dialog: { showOpenDialog: () => new Promise((resolve) => (complete = resolve)) },
    getWindows: () => [owner, child],
    restoreAlwaysOnTop: () => {
      applyWindowAlwaysOnTop(owner, preference);
      bridge.refreshAlwaysOnTop();
    }
  });
  for (const next of [true, false]) {
    const request = dialogs.showOpenDialog(owner, {});
    assert.equal(owner.top, false);
    assert.equal(child.top, false);
    owner.focus();
    child.focus();
    bridge.publish({ pause: true }, 0);
    assert.equal(child.top, false, 'Lists covered the native dialog');
    preference = next;
    complete({ canceled: true });
    await request;
    assert.equal(owner.top, next);
    assert.equal(child.top, next);
  }
  bridge.close();
});
