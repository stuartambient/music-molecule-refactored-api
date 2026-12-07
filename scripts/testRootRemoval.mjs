import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import path from 'node:path';
import { replaceLibraryRoots } from '../src/main/libraryRoots.js';
import { commitScanChanges } from '../src/main/utility/scanWrites.js';
const require = createRequire(import.meta.url);
if (!process.versions.electron) {
  const result = spawnSync(require('electron'), [fileURLToPath(import.meta.url)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'inherit', windowsHide: true
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}
const Database = require('better-sqlite3');
function fixture(t) {
  const db = new Database(':memory:');
  t.after(() => db.close());
  db.exec(`CREATE TABLE roots(root TEXT UNIQUE);
    CREATE TABLE "audio-tracks"(track_id,audiotrack,root,"like");
    CREATE TABLE albums(id,fullpath,rootlocation);
    CREATE TABLE tag_save_jobs(track_id,file_path);`);
  return db;
}
const base = path.resolve('root-fixture');
const kept = path.join(base, 'keep');
const removed = path.join(base, 'removed');
const offline = path.join(base, 'offline');
function track(db, id, root, stored = 'No root found', liked = 1) {
  const file = path.join(root, 'Album', id + '.flac');
  db.prepare('INSERT INTO "audio-tracks" VALUES (?,?,?,?)').run(id,file,stored,liked);
  db.prepare('INSERT INTO albums VALUES (?,?,?)').run(id,path.join(root,'Album'),stored);
  db.prepare('INSERT INTO tag_save_jobs VALUES (?,?)').run(id,file);
  return file;
}
test('saving roots removes orphan tracks, albums and pending jobs while retaining offline roots and likes', (t) => {
  const db = fixture(t);
  db.prepare('INSERT INTO roots VALUES (?)').run(kept);
  track(db,'keep',kept);
  track(db,'offline',offline);
  track(db,'removed',removed);
  track(db,'sibling',kept+' extras');
  replaceLibraryRoots(db,[kept,offline]);
  assert.deepEqual(db.prepare('SELECT track_id,"like" FROM "audio-tracks" ORDER BY track_id').all(),
    [{track_id:'keep',like:1},{track_id:'offline',like:1}]);
  assert.deepEqual(db.prepare('SELECT id FROM albums ORDER BY id').all().map(r=>r.id),['keep','offline']);
  assert.equal(db.prepare('SELECT count(*) n FROM tag_save_jobs').get().n,2);
  replaceLibraryRoots(db,[]);
  for(const table of ['roots','"audio-tracks"','albums','tag_save_jobs'])
    assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
});
test('retained nested roots protect their tracks when a parent root is removed', (t) => {
  const db=fixture(t);
  db.prepare('INSERT INTO roots VALUES (?)').run(base);
  const nested=path.join(base,'nested');
  track(db,'nested',nested);
  track(db,'parent-only',base);
  replaceLibraryRoots(db,[nested]);
  assert.deepEqual(db.prepare('SELECT track_id FROM "audio-tracks"').all(),[{track_id:'nested'}]);
});
test('catalog cleanup and root replacement roll back together on failure', (t) => {
  const db=fixture(t);
  db.prepare('INSERT INTO roots VALUES (?)').run(removed);
  track(db,'removed',removed);
  db.exec("CREATE TRIGGER stop_cleanup BEFORE DELETE ON albums BEGIN SELECT RAISE(ABORT,'cleanup failed'); END;");
  assert.throws(()=>replaceLibraryRoots(db,[kept]),/cleanup failed/);
  assert.deepEqual(db.prepare('SELECT root FROM roots').all(),[{root:removed}]);
  assert.equal(db.prepare('SELECT count(*) n FROM "audio-tracks"').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM tag_save_jobs').get().n,1);
});
test('Windows mixed separators, case, percent and underscore characters retain only the intended root', {skip:process.platform!=='win32'}, (t) => {
  const db=fixture(t);
  db.prepare('INSERT INTO "audio-tracks" VALUES (?,?,?,?)')
    .run('one','L:/A_100%/Album/01.flac','No root found',1);
  db.prepare('INSERT INTO albums VALUES (?,?,?)').run('one','L:\\A_100%/Album','old');
  db.prepare('INSERT INTO "audio-tracks" VALUES (?,?,?,?)')
    .run('sibling','L:/AX100percent/Album/02.flac','old',1);
  replaceLibraryRoots(db,['l:\\A_100%']);
  assert.equal(db.prepare('SELECT count(*) n FROM "audio-tracks"').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM albums').get().n,1);
});
test('an old scan cannot reinsert removed-root rows after a settings save', (t) => {
  const db=fixture(t);
  db.prepare('INSERT INTO roots VALUES (?)').run(removed);
  replaceLibraryRoots(db,[kept]);
  assert.throws(()=>commitScanChanges(db,'files',[
    {track_id:'stale',audiotrack:path.join(removed,'Album','01.flac')}
  ],[],()=>assert.fail('Must not insert'),[removed]),/folders changed/);
  assert.equal(db.prepare('SELECT count(*) n FROM "audio-tracks"').get().n,0);
});
