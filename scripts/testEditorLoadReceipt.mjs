import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEditorLoadReceipt } from '../src/renderer/src/utility/editorLoadReceipt.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';
test('editor acknowledges the matching applied rows after paint, including an empty root', () => {
  const sent = [],
    frames = [];
  const receipt = createEditorLoadReceipt(
    (id) => sent.push(id),
    (callback) => frames.push(callback)
  );
  const rows = [{ track_id: 'a' }];
  receipt.receive('first', rows);
  receipt.applied([]);
  assert.equal(frames.length, 0, 'Reset rows must not complete a load');
  receipt.applied(rows);
  assert.deepEqual(sent, []);
  frames.shift()();
  assert.deepEqual(sent, []);
  frames.shift()();
  assert.deepEqual(sent, ['first']);
  receipt.applied(rows);
  assert.equal(frames.length, 0, 'A load must only be acknowledged once');
  const empty = [];
  receipt.receive('empty', empty);
  receipt.applied(empty);
  frames.shift()();
  frames.shift()();
  assert.deepEqual(sent, ['first', 'empty']);
});
test('a replacement or reset suppresses a previously scheduled acknowledgement', () => {
  const sent = [],
    frames = [],
    rows = [];
  const receipt = createEditorLoadReceipt(
    (id) => sent.push(id),
    (callback) => frames.push(callback)
  );
  receipt.receive('old', rows);
  receipt.applied(rows);
  frames.shift()();
  receipt.receive('new', []);
  frames.shift()();
  assert.deepEqual(sent, []);
  receipt.receive('closed', rows);
  receipt.applied(rows);
  frames.shift()();
  receipt.reset();
  frames.shift()();
  assert.deepEqual(sent, []);
});
test('load acknowledgements are editor-only and category load IDs are limited to roots', () => {
  assert.equal(canRequest('editor', 'send', 'tag-data-loaded'), true);
  for (const role of ['main', 'cover', 'tag-cover', 'recovery'])
    assert.equal(canRequest(role, 'send', 'tag-data-loaded'), false);
  validateIpcArguments('tag-data-loaded', ['receipt'], 'editor');
  assert.throws(() => validateIpcArguments('tag-data-loaded', [''], 'editor'));
  validateIpcArguments(
    'get-tracks-by-category',
    [{ listType: 'root-tracks', value: 'F:/Music', requestId: 'receipt' }],
    'main'
  );
  assert.throws(() =>
    validateIpcArguments(
      'get-tracks-by-category',
      [{ listType: 'artist-tracks', value: 'artist', requestId: 'receipt' }],
      'main'
    )
  );
});

test('ready rows are revealed before acknowledgement, including loads without a receipt ID', () => {
  const events = [], frames = [], rows = [];
  const receipt = createEditorLoadReceipt(
    (id) => events.push(['ack', id]),
    (callback) => frames.push(callback),
    (ready) => events.push(['ready', ready])
  );
  receipt.receive('root', rows);
  receipt.applied(rows);
  assert.deepEqual(events, []);
  frames.shift()();
  assert.deepEqual(events, [['ready', rows]]);
  frames.shift()();
  assert.deepEqual(events, [['ready', rows], ['ack', 'root']]);
  receipt.receive(undefined, rows);
  receipt.applied(rows);
  frames.shift()();
  frames.shift()();
  assert.deepEqual(events.at(-1), ['ready', rows]);
  assert.equal(events.length, 3);
});

test('a replaced or reset load never reveals its stale rows', () => {
  const ready = [], frames = [], rows = [];
  const receipt = createEditorLoadReceipt(
    () => {}, (callback) => frames.push(callback), (value) => ready.push(value)
  );
  receipt.receive('old', rows);
  receipt.applied(rows);
  receipt.reset();
  frames.shift()();
  assert.deepEqual(ready, []);
});

test('loading-message acknowledgements are editor-only and require a bounded request ID', () => {
  assert.equal(canRequest('editor', 'send', 'tag-load-started'), true);
  assert.equal(canRequest('main', 'send', 'tag-load-started'), false);
  assert.equal(canRequest('cover', 'send', 'tag-load-started'), false);
  assert.doesNotThrow(() => validateIpcArguments('tag-load-started', ['root-request'], 'editor'));
  assert.throws(() => validateIpcArguments('tag-load-started', [], 'editor'));
  assert.throws(() => validateIpcArguments('tag-load-started', [{}], 'editor'));
});
