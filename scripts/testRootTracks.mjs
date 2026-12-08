import assert from 'node:assert/strict';
import process from 'node:process';
import { createRequire, registerHooks } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test } from 'node:test';
import { findScanRoot } from '../src/main/utility/scanRoots.js';
import { createEditorCatalogChanges } from '../src/main/editorCatalogChanges.js';

const require = createRequire(import.meta.url);
if (!process.versions.electron) {
  const result = spawnSync(require('electron'), [fileURLToPath(import.meta.url)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit', windowsHide: true
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const Database = require('better-sqlite3');
const db = new Database(':memory:');
globalThis.__rootTrackTestDB = db;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './connection' && context.parentURL.endsWith('/src/main/stats.js'))
      return { url: 'data:text/javascript,export default globalThis.__rootTrackTestDB;', shortCircuit: true };
    return next(specifier, context);
  }
});
const { allTracksByRoot, countTracksByRoot } = await import('../src/main/stats.js');
db.exec('CREATE TABLE "audio-tracks"(track_id, audiotrack, root, "like"); CREATE INDEX audio_path_nocase ON "audio-tracks"(audiotrack COLLATE NOCASE)');
const windows = process.platform === 'win32';
const base = windows ? 'L:/music' : '/music';
const insert = db.prepare('INSERT INTO "audio-tracks" VALUES (?,?,?,?)');
const missingAlbum = "Various - Disco Inferno Revolution, Disco Inferno 70's";
insert.run('one', base + '/' + missingAlbum + '/CD1/01.m4a', 'No root found', 1);
insert.run('two', base + '/' + missingAlbum + '/CD2/02.m4a', 'old root', 0);
insert.run('three', base + '/A_100%/01.flac', base, 1);
insert.run('sibling', base + ' extras/Album/01.flac', base, 0);
insert.run('other-drive', (windows ? 'M:/music' : '/other') + '/Album/01.flac', base, 0);

test('root editor loads all catalog tracks physically under the root, including lost associations and nested discs', () => {
  const before = db.prepare('SELECT * FROM "audio-tracks"').all();
  for (const root of windows ? ['L:/music', 'L:\\music', 'l:\\MUSIC\\'] : ['/music', '/music/']) {
    const rows = allTracksByRoot(root);
    assert.equal(countTracksByRoot(root), rows.length);
    assert.deepEqual(rows.map((row) => row.track_id).sort(), ['one', 'three', 'two']);
    assert.equal(rows.find((row) => row.track_id === 'one').like, 1);
  }
  assert.deepEqual(db.prepare('SELECT * FROM "audio-tracks"').all(), before);
});
test('literal wildcard characters in a root never include similarly named sibling folders', () => {
  assert.deepEqual(allTracksByRoot(base + '/A_100%').map((row) => row.track_id), ['three']);
  assert.equal(countTracksByRoot(base + '/A_100%'), 1);
  assert.equal(countTracksByRoot(base + '/missing'), 0);
});
test('metadata root matching accepts native and scanner paths, chooses the deepest root and excludes siblings', () => {
  const root = path.resolve('root-fixture');
  const nested = path.join(root, 'nested');
  const file = path.join(nested, 'Disc 1', 'track.m4a');
  const scanner = windows ? file.replaceAll('\\', '/') : file;
  assert.equal(findScanRoot(scanner, [root]), root);
  assert.equal(findScanRoot(scanner, [root, nested]), nested);
  assert.equal(findScanRoot(path.join(root + ' extras', 'track.m4a'), [root]), undefined);
  if (windows) assert.equal(findScanRoot(scanner.toUpperCase(), [root]), root);
});
test('editor scan deltas read committed SQLite rows, retain duplicate paths and report only actual deletions', () => {
  const file = base + '/Sync/file.flac';
  insert.run('sync-one', file, base, 0);
  insert.run('sync-two', file, base, 0);
  db.prepare('UPDATE "audio-tracks" SET "like"=1 WHERE track_id=?').run('sync-one');
  const messages = [];
  const publish = createEditorCatalogChanges({
    getEditor: () => ({ isDestroyed: () => false, webContents: { send: (...args) => messages.push(args) } }),
    getCatalog: () => db, platform: process.platform
  });
  publish([file, file, base + '/removed.flac']);
  assert.deepEqual(messages[0][1].rows.map((row) => row.track_id).sort(), ['sync-one', 'sync-two']);
  assert.equal(messages[0][1].rows.find((row) => row.track_id === 'sync-one').like, 1);
  assert.deepEqual(messages[0][1].removedPaths, [base + '/removed.flac']);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM "audio-tracks" WHERE audiotrack=?').get(file).count, 2);
});

process.on('exit', () => { db.close(); hooks.deregister(); delete globalThis.__rootTrackTestDB; });
