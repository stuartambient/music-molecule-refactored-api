import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileTagSaveResult } from '../src/renderer/src/utility/tagSaveResults.js';

test('a completed save preserves a newer edit to the same field and its visible grid value', () => {
  const submitted = { rowId: 'one', field: 'title', newValue: 'Saved title' };
  const newer = { rowId: 'one', field: 'title', newValue: 'New unsaved title' };
  const result = reconcileTagSaveResult([submitted, newer], new Set([submitted]), {
    passed: [{ track_id: 'one' }],
    res: { files: [{ track_id: 'one', title: 'Saved title', album: 'Catalog album' }] }
  });
  assert.deepEqual(result.remaining, [newer]);
  assert.equal(result.rows[0].title, 'New unsaved title');
  assert.equal(result.rows[0].album, 'Catalog album');
});

test('partial saves clear confirmed edits while failed requests remain editable', () => {
  const good = { rowId: 'good', field: 'title', newValue: 'Good' },
    bad = { rowId: 'bad', field: 'title', newValue: 'Retry this' };
  const result = reconcileTagSaveResult([good, bad], new Set([good, bad]), {
    passed: [{ track_id: 'good' }],
    res: { files: [{ track_id: 'bad', title: 'Actual on disk' }] }
  });
  assert.deepEqual(result.remaining, [bad]);
  assert.equal(result.rows[0].title, 'Retry this');
});

test('recovery clears its submitted request but preserves unrelated and newer edits', () => {
  const old = { rowId: 'one', field: 'title', newValue: 'Already saved' },
    other = { rowId: 'two', field: 'year', newValue: 2026 };
  const result = reconcileTagSaveResult([old, other], new Set([old]), {
    recovery: true,
    passed: [{ track_id: 'one' }],
    res: { files: [{ track_id: 'one', title: 'Already saved' }] }
  });
  assert.deepEqual(result.remaining, [other]);
  const reopened = reconcileTagSaveResult([other], new Set(), {
    recovery: true,
    passed: [{ track_id: 'two' }],
    res: { files: [{ track_id: 'two', year: 2025 }] }
  });
  assert.deepEqual(reopened.remaining, [other]);
  assert.equal(reopened.rows[0].year, 2026);
});

test('confirmed rebuilds discard that track edits while retaining unrelated edits and failed rebuild drafts', () => {
  const removed = { rowId: 'one', field: 'title', newValue: 'Old draft' };
  const keep = { rowId: 'two', field: 'title', newValue: 'Keep' };
  const result = {
    passed: [{ track_id: 'one' }],
    outcomes: [{ track_id: 'one', success: true, operation: 'rebuild' }],
    res: { files: [{ track_id: 'one', title: null }] }
  };
  const recovered = reconcileTagSaveResult([removed, keep], new Set(), result);
  assert.deepEqual(recovered.remaining, [keep]);
  assert.equal(recovered.rows[0].title, null);
  const failed = reconcileTagSaveResult([removed, keep], new Set(), {
    ...result,
    passed: [],
    outcomes: [{ track_id: 'one', success: false, operation: 'rebuild' }]
  });
  assert.deepEqual(failed.remaining, [removed, keep]);
});

test('metadata-preserving repair keeps submitted drafts and displays preserved catalog tags', () => {
  const draft = { rowId: 'one', field: 'title', newValue: 'Keep my draft' };
  const result = reconcileTagSaveResult([draft], new Set([draft]), {
    operation: 'repair',
    passed: [{ track_id: 'one' }],
    outcomes: [{ track_id: 'one', success: true, operation: 'repair' }],
    res: { files: [{ track_id: 'one', title: 'Preserved disk title', album: 'Preserved album' }] }
  });
  assert.deepEqual(result.remaining, [draft]);
  assert.equal(result.rows[0].title, 'Keep my draft');
  assert.equal(result.rows[0].album, 'Preserved album');
});

test('read-only recovery refreshes catalog fields and error without clearing pending drafts', () => {
  const draft = { rowId: 'one', field: 'title', newValue: 'Unsaved draft' };
  const result = reconcileTagSaveResult([draft], new Set([draft]), {
    operation: 'read-recovery',
    passed: [{ track_id: 'one' }],
    outcomes: [{ track_id: 'one', success: true, operation: 'read-recovery' }],
    res: {
      files: [
        {
          track_id: 'one',
          title: 'Recovered title',
          album: 'Recovered album',
          error: 'File unchanged; editing disabled'
        }
      ]
    }
  });
  assert.deepEqual(result.remaining, [draft]);
  assert.equal(result.rows[0].title, 'Unsaved draft');
  assert.equal(result.rows[0].album, 'Recovered album');
  assert.equal(result.rows[0].error, 'File unchanged; editing disabled');
});

test('restoring an original refreshes catalog errors while retaining unfinished editor drafts', () => {
  const draft = { rowId: 'one', field: 'title', newValue: 'Keep this draft' };
  const result = reconcileTagSaveResult([draft], new Set([draft]), {
    operation: 'restore',
    passed: [{ track_id: 'one' }],
    outcomes: [{ track_id: 'one', success: true, operation: 'restore' }],
    res: {
      files: [
        {
          track_id: 'one',
          title: 'Original title',
          album: 'Original album',
          error: 'MPEG audio header not found'
        }
      ]
    }
  });
  assert.deepEqual(result.remaining, [draft]);
  assert.equal(result.rows[0].title, 'Keep this draft');
  assert.equal(result.rows[0].album, 'Original album');
  assert.match(result.rows[0].error, /MPEG audio/);
});
