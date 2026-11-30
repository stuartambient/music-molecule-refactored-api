import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createScanReporter, createScanProgressHub } from '../src/main/scanProgress.js';
import { createScanCoordinator } from '../src/main/scanCoordinator.js';
import { runUpdateWorker } from '../src/main/updateWorkerDelivery.js';

test('scan estimates are throttled, stage-specific and unavailable until enough work is measured', () => {
  let now = 0;
  const sent = [];
  const report = createScanReporter(
    (value) => sent.push(value),
    () => now
  );
  report({ phase: 'discovering', root: 'F:/Music', processed: 0, total: null });
  for (let i = 1; i < 200; i++) {
    now++;
    report({ phase: 'discovering', root: 'F:/Music', processed: i, total: null });
  }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].estimatedSeconds, null);
  report({ phase: 'metadata', processed: 0, total: 100 });
  now += 1000;
  report({ phase: 'metadata', processed: 10, total: 100 });
  assert.equal(sent.at(-1).estimatedSeconds, null);
  now += 1000;
  report({ phase: 'metadata', processed: 20, total: 100 });
  assert.equal(sent.at(-1).estimatedSeconds, 8);
  report({ phase: 'saving', processed: 0, total: null });
  assert.equal(sent.at(-1).estimatedSeconds, null, 'Metadata estimate leaked into database phase');
});
test('progress does not complete shared scans early, survives joining requests, and clears on exit', async () => {
  let time = 0;
  const broadcasts = [];
  const hub = createScanProgressHub(
    (snapshot) => broadcasts.push(snapshot),
    () => ++time
  );
  const coordinate = createScanCoordinator({
    onStart: (kind) => hub.start(kind),
    onProgress: (id, detail) => hub.update(id, detail),
    onFinish: (id) => hub.finish(id)
  });
  const worker = new EventEmitter();
  worker.postMessage = () => {};
  const run = () =>
    coordinate({ kind: 'files', workerData: 'catalog', createWorker: () => worker });
  const first = run();
  worker.emit('message', { progress: { phase: 'metadata', processed: 10, total: 20 } });
  assert.equal(run(), first);
  assert.equal(hub.snapshot()[0].processed, 10);
  worker.emit('message', { result: { nochange: true } });
  assert.equal(hub.snapshot().length, 1, 'Progress disappeared before worker exit');
  worker.emit('exit', 0);
  await first;
  assert.deepEqual(hub.snapshot(), []);
  hub.update(broadcasts[0][0].id, { phase: 'metadata', processed: 99 });
  assert.deepEqual(hub.snapshot(), [], 'Late progress resurrected finished scan');
});
test('metadata worker progress is not mistaken for a terminal result and failure clears activity', () => {
  const worker = new EventEmitter();
  worker.postMessage = () => {};
  const messages = [],
    ended = [];
  runUpdateWorker(
    () => worker,
    'catalog',
    { isDestroyed: () => false, send: (...args) => messages.push(args) },
    'metadata',
    'meta-error',
    {
      onStart: () => 'job',
      onProgress: (id, p) => messages.push([id, p]),
      onFinish: (id) => ended.push(id)
    }
  );
  worker.emit('message', { progress: { phase: 'checking', processed: 5, total: 50 } });
  assert.deepEqual(ended, []);
  worker.emit('message', { error: 'unreadable catalog' });
  worker.emit('exit', 1);
  assert.deepEqual(ended, ['job']);
  assert.equal(messages.at(-1)[0], 'update-error');
});
