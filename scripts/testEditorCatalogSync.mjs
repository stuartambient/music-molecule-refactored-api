import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { createEditorCatalogChanges } from '../src/main/editorCatalogChanges.js';
import { runUpdateWorker } from '../src/main/updateWorkerDelivery.js';
import { createEditorRowOrder, matchesEditorSelection, editorCatalogTransaction, rebaseEditorUndos, combineEditorCatalogChanges, discardRemovedTrackEdits } from '../src/renderer/src/utility/editorCatalogSync.js';

test('selection membership follows artist/genre and literal folder boundaries on both platforms', () => {
  const row = { performers: 'Performer', genres: 'Rock', audiotrack: 'L:\\Music\\Album_%\\CD1\\track.flac' };
  assert(matchesEditorSelection(row, { listType: 'root-tracks', value: 'l:/music' }, 'win32'));
  assert(matchesEditorSelection(row, { listType: 'album-tracks', value: ['L:/Music/Album_%'] }, 'win32'));
  assert(!matchesEditorSelection(row, { listType: 'root-tracks', value: 'L:/Music/Al' }, 'win32'));
  assert(matchesEditorSelection(row, { listType: 'artist-tracks', value: ['Performer'] }, 'win32'));
  assert(!matchesEditorSelection(row, { listType: 'genre-tracks', value: 'Ambient' }, 'win32'));
  assert(matchesEditorSelection({ genres: '' }, { listType: 'genre-tracks', value: 'No Genres Specified' }, 'linux'));
  assert(!matchesEditorSelection({ audiotrack: '/Music/a.flac' }, { listType: 'root-tracks', value: '/music' }, 'linux'));
});

test('scan rows leaving a category defer removal while dirty, without changing unrelated rows', () => {
  const old = { track_id: 'a', audiotrack: '/music/a.flac', genres: 'Rock', title: 'Before' };
  const change = { rows: [{ ...old, genres: 'Jazz' }], removedPaths: [], platform: 'linux' };
  const selection = { listType: 'genre-tracks', value: 'Rock' };
  const edit = { rowId: 'a', field: 'title', oldValue: 'Before', newValue: 'Mine' };
  const dirty = editorCatalogTransaction([old], change, [edit], selection);
  assert.equal(dirty.transaction.update[0].title, 'Mine');
  assert.equal(dirty.deferred.rows.length, 1);
  const clean = editorCatalogTransaction([old], change, [], selection);
  assert.deepEqual(clean.transaction.remove, [old]);
  assert.equal(clean.transaction.update.length, 0);
  assert.equal(rebaseEditorUndos([edit], change.rows)[0], edit);
});

test('publisher reads latest database rows only for changed paths and skips own saves/closed editors', () => {
  const sent = [], queried = [];
  const sender = { send: (...args) => sent.push(args) };
  let closed = false;
  const publish = createEditorCatalogChanges({ platform: 'win32', getEditor: () => ({ isDestroyed: () => closed, webContents: sender }),
    getCatalog: () => ({ prepare: () => ({ all: (file) => { queried.push(file); return file === 'gone' ? [] : [{ track_id: 'a', audiotrack: file, title: 'DB value' }]; } }) }) });
  publish(['a', 'a', 'gone']);
  assert.deepEqual(queried, ['a', 'gone']);
  assert.equal(sent[0][1].rows[0].title, 'DB value');
  assert.deepEqual(sent[0][1].removedPaths, ['gone']);
  publish(['a'], sender);
  closed = true;
  publish(['a']);
  assert.equal(sent.length, 1);
});

test('metadata refresh notifies an editor even if its report window has closed; failures do not publish', () => {
  const worker = new EventEmitter(); worker.postMessage = () => {};
  const changes = [];
  runUpdateWorker(() => worker, 'test.db', { isDestroyed: () => true }, 'metadata', 'meta-error', { onChange: (result) => changes.push(result) });
  worker.emit('message', { result: { details: { modified: [{ id: 'a' }] } } });
  worker.emit('exit', 0);
  assert.equal(changes.length, 1);
  const failed = new EventEmitter(); failed.postMessage = () => {};
  runUpdateWorker(() => failed, 'test.db', null, 'metadata', 'meta-error', { onChange: (result) => changes.push(result) });
  failed.emit('message', { error: 'Database locked' });
  assert.equal(changes.length, 1);
});


test('newer scans and successful saves replace deferred data rather than restoring stale values', () => {
  const old = { track_id: 'a', audiotrack: 'L:/Music/a.flac', title: 'Older' };
  const latest = { ...old, title: 'Latest database value' };
  const combine = (changes) => combineEditorCatalogChanges(changes.map((change) => ({ rows: [], removedPaths: [], platform: 'win32', ...change })));
  assert.deepEqual(combine([{ rows: [old] }, { rows: [latest] }]).rows, [latest]);
  assert.deepEqual(combine([{ removedPaths: ['l:\\music\\a.flac'] }, { rows: [latest] }]).removedPaths, []);
  assert.deepEqual(combine([{ rows: [latest] }, { removedPaths: ['l:\\music\\a.flac'] }]).rows, []);
});


test('confirmed file removals discard only that file undo/redo history and remove dirty rows', () => {
  const row = { track_id: 'gone', audiotrack: 'L:/Music/gone.flac', title: 'Draft' };
  const gone = { rowId: 'gone', audiotrack: row.audiotrack, field: 'title', newValue: 'Draft' };
  const keep = { rowId: 'keep', audiotrack: 'L:/Music/keep.flac', field: 'title', newValue: 'Keep draft' };
  const change = { rows: [], removedPaths: ['l:\\music\\gone.flac'], platform: 'win32' };
  assert.deepEqual(discardRemovedTrackEdits([gone, keep], change), [keep]);
  assert.deepEqual(discardRemovedTrackEdits([keep, gone], change), [keep]);
  const result = editorCatalogTransaction([row], change, [gone, keep], { listType: 'root-tracks', value: 'L:/Music' });
  assert.deepEqual(result.transaction.remove, [row]);
  assert.deepEqual(result.deferred.removedPaths, []);
});


test('scan additions follow sorted neighbours, including filters and restored IDs, without moving saved edits', () => {
  const nodes = (ids) => ids.map((id) => ({ id }));
  const order = createEditorRowOrder();
  const initial = nodes(['edited', 'b', 'z', 'hidden']);
  order.capture({ forEachNodeAfterFilterAndSort: (fn) => initial.forEach(fn), forEachNode: (fn) => initial.forEach(fn) });
  const sorted = nodes(['a', 'b', 'edited', 'middle', 'z', 'zz']);
  order.apply({ nodes: sorted });
  assert.deepEqual(sorted.map((node) => node.id), ['edited', 'a', 'b', 'middle', 'z', 'zz']);
  const filtered = nodes(['z', 'b']);
  order.apply({ nodes: filtered });
  assert.deepEqual(filtered.map((node) => node.id), ['b', 'z']);
  order.forget([{ track_id: 'b' }]);
  order.apply({ nodes: nodes(['edited', 'a', 'middle', 'z', 'zz']) });
  const restored = nodes(['a', 'b', 'edited', 'middle', 'z', 'zz', 'hidden']);
  order.apply({ nodes: restored });
  assert.deepEqual(restored.map((node) => node.id), ['b', 'edited', 'a', 'middle', 'z', 'hidden', 'zz']);
  order.reset();
  const descending = nodes(['z', 'm', 'a']);
  order.capture({ forEachNodeAfterFilterAndSort: (fn) => nodes(['z', 'a']).forEach(fn), forEachNode: () => {} });
  order.apply({ nodes: descending });
  assert.deepEqual(descending.map((node) => node.id), ['z', 'm', 'a']);
});
