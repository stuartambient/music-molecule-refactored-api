import { setImmediate } from 'node:timers';
import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createCatalogUpdate } from '../src/main/catalogUpdate.js';
import { createScanCoordinator } from '../src/main/scanCoordinator.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { ipcContracts } from '../src/shared/ipcContract.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));
const target = () => ({
  messages: [],
  closed: false,
  isDestroyed() {
    return this.closed;
  },
  send(...args) {
    this.messages.push(args);
  }
});
function fixture() {
  const workers = [],
    progress = [],
    changed = [];
  const scan = createScanCoordinator({
    onStart: (kind) => {
      progress.push(kind);
      return kind;
    },
    onChange: (kind) => changed.push(kind)
  });
  const update = createCatalogUpdate((kind, target) =>
    scan({
      kind,
      target,
      workerData: 'catalog.db',
      createWorker() {
        const worker = new EventEmitter();
        worker.kind = kind;
        worker.postMessage = () => {};
        workers.push(worker);
        return worker;
      }
    })
  );
  const finish = (index, result = { nochange: false, new: [] }) => {
    workers[index].emit('message', { result });
    workers[index].emit('exit', 0);
  };
  return { update, workers, finish, progress, changed };
}

test('one catalog update runs folders before files, waiting for the folder worker to exit', async () => {
  const { update, workers, finish, progress, changed } = fixture();
  const window = target();
  const request = update(window);
  await tick();
  assert.deepEqual(
    workers.map((w) => w.kind),
    ['folders']
  );
  workers[0].emit('message', { result: { nochange: false, new: 2 } });
  await tick();
  assert.equal(workers.length, 1, 'A result before worker exit started the next scan');
  assert.deepEqual(window.messages, [], 'A phase result appeared behind progress');
  workers[0].emit('exit', 0);
  await tick();
  assert.deepEqual(
    workers.map((w) => w.kind),
    ['folders', 'files']
  );
  assert.deepEqual(window.messages, [], 'Folder completion appeared behind file progress');
  finish(1);
  await request;
  assert.deepEqual(progress, ['folders', 'files']);
  assert.deepEqual(changed, ['folders', 'files']);
  assert.deepEqual(
    window.messages.map((m) => m.slice(0, 2)),
    [['update-complete', 'catalog']]
  );
});

test('scheduled and repeated manual requests share the entire sequence, including requests during files', async () => {
  const { update, workers, finish } = fixture();
  const scheduled = update();
  const window = target();
  assert.equal(update(window), scheduled);
  assert.equal(update(window), scheduled);
  await tick();
  finish(0);
  await tick();
  const later = target();
  assert.equal(update(later), scheduled);
  assert.equal(workers.length, 2);
  finish(1);
  await scheduled;
  assert.equal(window.messages.length, 1);
  assert.deepEqual(
    later.messages.map((m) => m[1]),
    ['catalog']
  );
  const fresh = update(window);
  await tick();
  assert.equal(workers.length, 3);
  finish(2);
  await tick();
  finish(3);
  await fresh;
});

test('a failed folder scan reports its error but still checks files; future updates can retry', async () => {
  const { update, workers, finish } = fixture();
  const window = target();
  const request = update(window);
  const rejected = assert.rejects(request, AggregateError);
  await tick();
  workers[0].emit('message', { error: 'Cannot scan folders' });
  workers[0].emit('exit', 1);
  await tick();
  assert.equal(workers[1].kind, 'files');
  finish(1);
  await rejected;
  assert.deepEqual(
    window.messages.map((m) => m.slice(0, 2)),
    [['update-error', 'catalog-error']]
  );
  const retry = update(window);
  await tick();
  finish(2);
  await tick();
  finish(3);
  await retry;
});

test('closed windows do not prevent the second phase or delivery to other requesters', async () => {
  const { update, finish } = fixture();
  const closed = target(),
    live = target();
  const request = update(closed);
  update(live);
  closed.closed = true;
  await tick();
  finish(0);
  await tick();
  finish(1);
  await request;
  assert.deepEqual(closed.messages, []);
  assert.equal(live.messages.length, 1);
});

test('a synchronous launch failure also runs the remaining phase and releases the shared request', async () => {
  const calls = [];
  const update = createCatalogUpdate((kind) => {
    calls.push(kind);
    throw Error('Unavailable');
  });
  await assert.rejects(update(), (error) => error.errors.length === 2);
  await assert.rejects(update(), AggregateError);
  assert.deepEqual(calls, ['folders', 'files', 'folders', 'files']);
});

test('only one main-window scan operation is exposed and both menu and scheduler use it', () => {
  assert.equal(ipcContracts.main.invoke.updateCatalog, 'update-catalog');
  assert.equal(ipcContracts.main.invoke.updateFiles, undefined);
  assert.equal(ipcContracts.main.invoke.updateFolders, undefined);
  validateIpcArguments('update-catalog', [], 'main');
  assert.throws(() => validateIpcArguments('update-catalog', ['files'], 'main'));
  const main = readFileSync(new URL('../src/main/index.js', import.meta.url), 'utf8');
  assert.match(main, /run: \(\) => updateCatalog\(\)/);
  assert.match(main, /label: 'Update folders and files'/);
  assert.doesNotMatch(main, /label: 'Update (Files|Folders)'/);
});

test('the final summary carries both sets of counts and skipped roots, including for late joiners', async () => {
  const { update, finish } = fixture();
  const request = update();
  await tick();
  const skippedRoots = [{ root: 'Z:/Music', reason: 'Offline' }];
  finish(0, { new: 3, deleted: 2, skippedRoots });
  await tick();
  const late = target();
  update(late);
  finish(1, { new: ['one', 'two'], deleted: ['old'], skippedRoots: [] });
  await request;
  assert.deepEqual(late.messages.at(-1), [
    'update-complete',
    'catalog',
    {
      folders: { added: 3, removed: 2, skippedRoots },
      files: { added: 2, removed: 1, skippedRoots: [] }
    }
  ]);
});

test('the final summary retains a failed phase rather than implying zero changes', async () => {
  const { update, workers, finish } = fixture();
  const window = target();
  const request = update(window);
  const rejected = assert.rejects(request, AggregateError);
  await tick();
  workers[0].emit('message', { error: 'Folders unavailable' });
  workers[0].emit('exit', 1);
  await tick();
  finish(1, { nochange: true, new: [], deleted: [] });
  await rejected;
  assert.deepEqual(window.messages.at(-1), [
    'update-error',
    'catalog-error',
    {
      folders: { error: 'Folders unavailable' },
      files: { added: 0, removed: 0, skippedRoots: [] }
    }
  ]);
});
