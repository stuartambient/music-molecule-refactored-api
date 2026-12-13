import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

let lastWindow;
class FakeWindow extends EventEmitter {
  constructor() {
    super();
    lastWindow = this;
    this.messages = [];
    this.webContents = {
      send: (channel, value) => this.messages.push({ channel, value }),
      setWindowOpenHandler() {}
    };
  }
  isDestroyed() {
    return !!this.destroyed;
  }
  isVisible() {
    return !!this.visible;
  }
  isMinimized() {
    return false;
  }
  show() {
    this.visible = true;
    this.emit('show');
  }
  focus() {}
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emit('closed');
  }
}
globalThis.__visualizerFakeWindow = FakeWindow;
const hooks = registerHooks({
  resolve(name, context, next) {
    let code;
    if (name === 'electron')
      code = 'export const BrowserWindow = globalThis.__visualizerFakeWindow;';
    if (name === './ipcAccess.js')
      code =
        'export const registerWindowAccess=()=>{}; export const rendererEntryUrl=()=>"file:///visualizer.html";';
    if (name === './rendererLocation.js') code = 'export const loadWindowRenderer=async()=>{};';
    return code
      ? { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true }
      : next(name, context);
  }
});
const { createVisualizerWindow } = await import('../src/main/visualizerWindow.js');
hooks.deregister();

test('native track events update metadata without renderer timers; stale frames cannot roll it back', async () => {
  const a = { track_id: 'a', title: 'First', performers: 'Artist A', audiotrack: 'A.flac' };
  const b = { track_id: 'b', title: 'Second', performers: 'Artist B', audiotrack: 'B.flac' };
  const c = { track_id: 'c', title: '', performers: '', audiotrack: 'C.flac' };
  const service = new EventEmitter();
  Object.assign(service, {
    client: { executable: 'unused', command: async () => {} },
    enqueue: async (operation) => operation(),
    session: { sessionId: 's', queue: [a, b, c] },
    entries: new Map([
      [1, { track: a }],
      [2, { track: b }],
      [3, { track: c }]
    ]),
    currentId: 1,
    state: { entryKey: 's:1', trackId: 'a', paused: false }
  });
  const controller = createVisualizerWindow({ getMainWindow: () => null, service });
  try {
    const stale = {
      trackId: 'a',
      title: 'First',
      artist: 'Artist A',
      source: 'mpv',
      playing: true,
      level: 0,
      peak: 0,
      available: true
    };
    controller.update(stale);
    const opening = controller.open();
    controller.rendered(lastWindow.webContents);
    await opening;
    service.currentId = 2;
    service.state = { entryKey: 's:2', trackId: 'b', paused: false };
    service.emit('state', service.state);
    assert.equal(lastWindow.messages.at(-1).value.title, 'Second');
    assert.equal(lastWindow.messages.at(-1).value.artist, 'Artist B');
    controller.update(stale);
    assert.equal(controller.snapshot().title, 'Second');
    controller.update({
      ...stale,
      trackId: 'b',
      title: 'Edited title',
      artist: 'Edited performer'
    });
    assert.equal(
      controller.snapshot().title,
      'Edited title',
      'Live saved metadata was overwritten by the native queue cache'
    );
    service.state.paused = true;
    service.emit('state', service.state);
    assert.equal(lastWindow.messages.at(-1).value.playing, false);
    service.currentId = 3;
    service.state = { entryKey: 's:3', trackId: 'c', paused: false };
    service.emit('state', service.state);
    assert.equal(lastWindow.messages.at(-1).value.title, 'C.flac');
    assert.equal(lastWindow.messages.at(-1).value.artist, '');
  } finally {
    await controller.close();
  }
  assert.equal(service.listenerCount('state'), 0);
});
