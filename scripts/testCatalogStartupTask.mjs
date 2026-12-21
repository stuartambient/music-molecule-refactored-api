import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers';
import { test } from 'node:test';
import { createCatalogStartup } from '../src/main/catalogStartupTask.js';
const tick = () => new Promise((resolve) => setImmediate(resolve));
function fixture(overrides = {}) {
  const workers = [],
    events = [];
  const initialize = createCatalogStartup({
    workerData: { dbPath: 'test.db', backupDirectory: 'backups' },
    createWorker(options) {
      const worker = new EventEmitter();
      workers.push(worker);
      events.push(['worker', options]);
      return worker;
    },
    closeDatabase() {
      events.push('close');
    },
    openDatabase() {
      events.push('open');
      return 'app-handle';
    },
    registerSearch(db) {
      events.push(['search', db]);
    },
    ...overrides
  });
  return { initialize, workers, events };
}

test('startup waits for worker exit before opening the app connection and registering search', async () => {
  const { initialize, workers, events } = fixture();
  const request = initialize();
  assert.equal(initialize(), request);
  await tick();
  assert.equal(events[0], 'close');
  assert.equal(workers.length, 1);
  workers[0].emit('message', { ok: true });
  await tick();
  assert(!events.includes('open'));
  workers[0].emit('exit', 0);
  assert.deepEqual(await request, { ok: true });
  assert.deepEqual(events.slice(-2), ['open', ['search', 'app-handle']]);
});

test('integrity and unsupported-schema failures keep the app handle closed and preserve recovery details', async () => {
  for (const status of [
    { ok: false, error: 'Database integrity check failed' },
    { ok: false, error: 'Newer schema', code: 'CATALOG_SCHEMA_TOO_NEW', repairable: false }
  ]) {
    const { initialize, workers, events } = fixture();
    const request = initialize();
    await tick();
    workers[0].emit('message', status);
    workers[0].emit('exit', 0);
    assert.deepEqual(await request, status);
    assert(!events.includes('open'));
  }
});

for (const mode of ['crash', 'missing', 'invalid', 'duplicate', 'exit-after-success']) {
  test('worker ' + mode + ' fails closed and a later attempt can retry', async () => {
    const { initialize, workers, events } = fixture();
    const request = initialize();
    await tick();
    const worker = workers[0];
    if (mode === 'crash') worker.emit('error', Error('Worker crashed'));
    if (mode === 'invalid') worker.emit('message', { ok: 'yes' });
    if (mode === 'duplicate') {
      worker.emit('message', { ok: true });
      worker.emit('message', { ok: true });
    }
    if (mode === 'exit-after-success') worker.emit('message', { ok: true });
    worker.emit('exit', mode === 'exit-after-success' ? 1 : 0);
    const status = await request;
    assert.equal(status.ok, false);
    assert(status.error);
    assert(!events.includes('open'));
    const retry = initialize();
    await tick();
    workers[1].emit('message', { ok: true });
    workers[1].emit('exit', 0);
    assert.equal((await retry).ok, true);
  });
}

test('worker construction failure returns recovery status without opening the catalog', async () => {
  const { initialize, events } = fixture({
    createWorker() {
      throw Error('Worker unavailable');
    }
  });
  assert.deepEqual(await initialize(), { ok: false, error: 'Worker unavailable' });
  assert(!events.includes('open'));
});

test('failure opening or configuring the main handle after verification closes it and reports failure', async () => {
  for (const key of ['openDatabase', 'registerSearch']) {
    const { initialize, workers, events } = fixture({
      [key]() {
        throw Error('App connection failed');
      }
    });
    const request = initialize();
    await tick();
    workers[0].emit('message', { ok: true });
    workers[0].emit('exit', 0);
    assert.equal((await request).ok, false);
    assert.equal(events.at(-1), 'close');
  }
});
