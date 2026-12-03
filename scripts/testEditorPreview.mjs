import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import path from 'node:path';
import { createEditorPreviews } from '../src/main/editorPreview.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';

const file = path.resolve('fixture.m4a');
class Service extends EventEmitter {
  loads = [];
  controls = [];
  stops = [];
  closed = 0;
  async load(config, queue) {
    this.loads.push({ config, queue });
    return { ok: true };
  }
  async control(...args) {
    this.controls.push(args);
    return { ok: true };
  }
  async stop(id) {
    this.stops.push(id);
    return { ok: true };
  }
  async close() {
    this.closed++;
  }
}
const sender = () =>
  Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    sent: [],
    send(...args) {
      this.sent.push(args);
    }
  });

test('editor previews resolve only catalog paths and isolate player, sender and shutdown ownership', async () => {
  const services = [];
  const a = sender(),
    b = sender();
  const previews = createEditorPreviews({
    createService: () => {
      const service = new Service();
      services.push(service);
      return service;
    },
    getCatalog: () => ({
      prepare: () => ({
        get: (p) => (p === file ? { track_id: 'catalog-id', audiotrack: file } : undefined)
      })
    }),
    getPreferences: () => ({ mpvAudioDevice: 'saved-device' })
  });
  const config = { sessionId: 'a', path: file, volume: 0.4 };
  await assert.rejects(
    previews.load(a, { ...config, path: path.resolve('not-in-catalog.opus') }),
    /catalog/
  );
  assert.equal(services.length, 0);
  await previews.load(a, config);
  await previews.load(b, { ...config, sessionId: 'b' });
  assert.equal(services.length, 2);
  assert.equal(services[0].loads[0].config.gapless, false);
  assert.equal(services[0].loads[0].config.audioDevice, 'saved-device');
  assert.equal(services[0].loads[0].queue[0].audiotrack, file);
  services[0].emit('state', { sessionId: 'a' });
  assert.equal(a.sent.length, 1);
  assert.equal(b.sent.length, 0);
  await previews.control(a, { sessionId: 'a', operation: 'pause', value: true });
  assert.equal(services[0].controls.length, 1);
  assert.equal(services[1].controls.length, 0);
  await previews.stop(a, 'a');
  assert.deepEqual(services[0].stops, ['a']);
  a.emit('did-start-navigation', { isMainFrame: false });
  assert.equal(services[0].closed, 0);
  a.emit('destroyed');
  assert.equal(services[0].closed, 1);
  services[0].emit('state', {});
  assert.equal(a.sent.length, 1);
  assert.equal((await previews.control(a, { sessionId: 'a' })).cancelled, true);
  b.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  assert.equal(services[1].closed, 1);
  await previews.close();
  assert.equal(services[1].closed, 1);
});

test('only editors can request bounded preview operations, without main-player or executable access', () => {
  for (const channel of ['editor-preview-load', 'editor-preview-control', 'editor-preview-stop']) {
    assert.equal(canRequest('editor', 'invoke', channel), true);
    for (const role of ['main', 'tray', 'recovery', 'cover'])
      assert.equal(canRequest(role, 'invoke', channel), false);
  }
  const config = { sessionId: 'session', path: file, volume: 0.5 };
  assert.doesNotThrow(() => validateIpcArguments('editor-preview-load', [config], 'editor'));
  for (const patch of [
    { path: 'https://example.com/music' },
    { path: 'relative.m4a' },
    { volume: 2 },
    { executable: 'cmd' },
    { ids: ['x'] }
  ])
    assert.throws(() =>
      validateIpcArguments('editor-preview-load', [{ ...config, ...patch }], 'editor')
    );
  assert.throws(() =>
    validateIpcArguments(
      'editor-preview-control',
      [{ sessionId: 's', operation: 'run', value: 'cmd' }],
      'editor'
    )
  );
  assert.throws(() =>
    validateIpcArguments(
      'editor-preview-control',
      [{ sessionId: 's', operation: 'seek', value: -1 }],
      'editor'
    )
  );
});
