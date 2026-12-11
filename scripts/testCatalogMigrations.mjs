import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { catalogTables, validateCatalogTables } from '../src/main/catalogSchema.js';
import {
  migrateCatalog,
  catalogMigrations,
  CURRENT_SCHEMA_VERSION,
  MIGRATION_FAILED,
  SCHEMA_TOO_NEW
} from '../src/main/catalogMigrations.js';

function fixture(t, legacy = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-schema-test-'));
  const filename = path.join(root, 'catalog.db');
  const db = new Database(filename, { timeout: 30 });
  const workers = [];
  db.pragma('journal_mode = WAL');
  t.after(async () => {
    await Promise.all(workers.map((w) => w.terminate()));
    if (db.open) db.close();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-schema-test-'));
    fs.rmSync(root, { recursive: true, force: true });
  });
  if (legacy) {
    for (const [, ddl] of catalogTables) db.exec(ddl);
    const insert = db.prepare(
      'INSERT INTO "audio-tracks" (track_id, audiotrack, like, title, error) VALUES (?, ?, ?, ?, ?)'
    );
    insert.run(
      'track-a',
      'I:/Music/Artist - Album/01 %.flac',
      1,
      'Original title',
      'retained error'
    );
    insert.run('track-b', 'I:/Music/Artist - Album/01 %.flac', 0, 'Other entry', null);
    db.exec(`INSERT INTO albums(id, fullpath, img) VALUES ('album-a', 'I:/Music/Artist - Album', 'cover.jpg'), ('album-b', 'I:/Music/Artist - Album', NULL);
      INSERT INTO roots(root) VALUES ('I:/Music');
      INSERT INTO tag_save_jobs VALUES ('track-a', 'I:/Music/Artist - Album/01 %.flac', '{"title":"Requested"}', 'incomplete', 'Retry needed', '2026-01-01');`);
  }
  return { db, root, filename, workers, options: { backupDirectory: path.join(root, 'backups') } };
}
const rows = (db) =>
  Object.fromEntries(
    catalogTables.map(([name]) => [
      name,
      db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()
    ])
  );

test('fresh catalogs get the current version without an unnecessary safety copy', (t) => {
  const f = fixture(t, false);
  const result = migrateCatalog(f.db, f.options);
  assert.deepEqual(result, { from: 0, to: CURRENT_SCHEMA_VERSION });
  assert.equal(f.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
  validateCatalogTables(f.db);
  assert.equal(fs.existsSync(f.options.backupDirectory), false);
});

test('legacy WAL catalogs retain every row, likes, errors, covers and unfinished tag saves', (t) => {
  const f = fixture(t);
  const before = rows(f.db);
  assert.ok(fs.existsSync(f.filename + '-wal'));
  const result = migrateCatalog(f.db, f.options);
  assert.deepEqual(rows(f.db), before);
  const snapshot = new Database(result.backup, { readonly: true, fileMustExist: true });
  try {
    assert.equal(snapshot.pragma('user_version', { simple: true }), 0);
    assert.deepEqual(rows(snapshot), before);
  } finally {
    snapshot.close();
  }
  assert.equal(f.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
  const indexes = f.db
    .prepare('SELECT name, "unique" FROM pragma_index_list(?)')
    .all('audio-tracks');
  assert.equal(indexes.find((index) => index.name === 'idx_audio_tracks_audiotrack').unique, 0);
  const schema = f.db.pragma('schema_version', { simple: true });
  const files = fs.readdirSync(path.dirname(result.backup));
  migrateCatalog(f.db, f.options);
  assert.equal(f.db.pragma('schema_version', { simple: true }), schema);
  assert.deepEqual(fs.readdirSync(path.dirname(result.backup)), files);
  assert.deepEqual(rows(f.db), before);
});

test('missing legacy journal is created and platform indexes are maintained without replaying upgrades', (t) => {
  const f = fixture(t);
  f.db.exec('DROP TABLE tag_save_jobs');
  migrateCatalog(f.db, { ...f.options, platform: 'win32' });
  assert.deepEqual(f.db.prepare('SELECT * FROM tag_save_jobs').all(), []);
  migrateCatalog(f.db, { ...f.options, platform: 'linux' });
  assert.ok(
    f.db.prepare("SELECT name FROM sqlite_master WHERE name='idx_audio_tracks_path_binary'").get()
  );
  assert.equal(f.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
});

test('later migrations run once in order and a failed multi-step upgrade rolls back completely', (t) => {
  const f = fixture(t);
  const before = rows(f.db);
  let calls = 0;
  const second = {
    version: CURRENT_SCHEMA_VERSION + 1,
    name: 'Test additional column',
    up(db) {
      calls++;
      db.exec('ALTER TABLE albums ADD COLUMN test_flag INTEGER DEFAULT 0');
      db.exec('UPDATE "audio-tracks" SET like=0');
    }
  };
  const broken = {
    version: CURRENT_SCHEMA_VERSION + 2,
    name: 'Test interruption',
    up() {
      throw new Error('injected migration failure');
    }
  };
  assert.throws(
    () =>
      migrateCatalog(f.db, { ...f.options, migrations: [...catalogMigrations, second, broken] }),
    (error) => error.code === MIGRATION_FAILED && /injected/.test(error.message)
  );
  assert.equal(f.db.pragma('user_version', { simple: true }), 0);
  assert.equal(
    f.db.prepare("SELECT name FROM pragma_table_info('albums') WHERE name='test_flag'").get(),
    undefined
  );
  assert.deepEqual(rows(f.db), before);
  assert.equal(calls, 1);
  const success = [
    ...catalogMigrations,
    second,
    {
      version: CURRENT_SCHEMA_VERSION + 2,
      name: 'Test support table',
      up(db) {
        db.exec('CREATE TABLE test_support (id)');
      }
    }
  ];
  migrateCatalog(f.db, { ...f.options, migrations: success });
  assert.equal(f.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION + 2);
  migrateCatalog(f.db, { ...f.options, migrations: success });
  assert.equal(calls, 2);
});

test('backup failures and unknown legacy structures never stamp or partially upgrade the catalog', (t) => {
  const f = fixture(t);
  const before = rows(f.db);
  const blocked = path.join(f.root, 'not-a-directory');
  fs.writeFileSync(blocked, 'fixture');
  assert.throws(
    () => migrateCatalog(f.db, { backupDirectory: blocked }),
    (error) => error.code === MIGRATION_FAILED
  );
  assert.equal(f.db.pragma('user_version', { simple: true }), 0);
  assert.deepEqual(rows(f.db), before);
  const sync = fs.fsyncSync;
  fs.fsyncSync = () => {
    throw new Error('injected snapshot flush failure');
  };
  try {
    assert.throws(() => migrateCatalog(f.db, f.options), /snapshot flush failure/);
  } finally {
    fs.fsyncSync = sync;
  }
  assert.equal(f.db.pragma('user_version', { simple: true }), 0);
  assert.deepEqual(rows(f.db), before);
  f.db.exec(
    `DROP TABLE albums; CREATE TABLE albums (id PRIMARY KEY); INSERT INTO albums VALUES ('retained')`
  );
  const schema = f.db.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all();
  assert.throws(() => migrateCatalog(f.db, f.options), /unsupported structure/);
  assert.equal(f.db.pragma('user_version', { simple: true }), 0);
  assert.deepEqual(f.db.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all(), schema);
  assert.equal(f.db.prepare('SELECT id FROM albums').pluck().get(), 'retained');
});

test('unrelated databases are not silently adopted as catalogs', (t) => {
  const f = fixture(t, false);
  f.db.exec('CREATE TABLE unrelated (value); INSERT INTO unrelated VALUES (42)');
  assert.throws(() => migrateCatalog(f.db, f.options), /not a recognized Music Molecule catalog/);
  assert.equal(f.db.pragma('user_version', { simple: true }), 0);
  assert.equal(
    f.db.prepare("SELECT count(*) FROM sqlite_master WHERE type='table'").pluck().get(),
    1
  );
  assert.equal(f.db.prepare('SELECT value FROM unrelated').pluck().get(), 42);
});

test('a lock failure leaves the old catalog intact and a later retry succeeds', (t) => {
  const f = fixture(t);
  const before = rows(f.db);
  const other = new Database(f.filename);
  try {
    other.exec('BEGIN IMMEDIATE; UPDATE "audio-tracks" SET like=0');
    assert.throws(
      () => migrateCatalog(f.db, f.options),
      (error) => error.code === MIGRATION_FAILED && /locked/.test(error.message)
    );
    other.exec('ROLLBACK');
    assert.equal(f.db.pragma('user_version', { simple: true }), 0);
    assert.deepEqual(rows(f.db), before);
    migrateCatalog(f.db, f.options);
    assert.equal(f.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
  } finally {
    if (other.inTransaction) other.exec('ROLLBACK');
    other.close();
  }
});

test('newer schema versions are refused without changes or snapshots', (t) => {
  const f = fixture(t);
  f.db.pragma('user_version = 999');
  const before = rows(f.db);
  assert.throws(
    () => migrateCatalog(f.db, f.options),
    (error) => error.code === SCHEMA_TOO_NEW
  );
  assert.equal(f.db.pragma('user_version', { simple: true }), 999);
  assert.deepEqual(rows(f.db), before);
  assert.equal(fs.existsSync(f.options.backupDirectory), false);
});

const moduleUrl = new URL('../src/main/catalogMigrations.js', import.meta.url).href;
const workerSource = `const {parentPort,workerData}=require('node:worker_threads');
(async()=>{const Database=require(workerData.sqlite);const {migrateCatalog,catalogMigrations}=await import(workerData.moduleUrl);let db;
try {db=new Database(workerData.filename,{timeout:5000}); let calls=0;
parentPort.postMessage('ready'); parentPort.once('message',()=>{try{
const steps=catalogMigrations.map(step=>({...step,up(handle){calls++;step.up(handle)}}));
if(workerData.interrupt)steps.push({version:steps.length+1,up(handle){handle.exec('ALTER TABLE albums ADD COLUMN interrupted; UPDATE "audio-tracks" SET like=0'); parentPort.postMessage('inside'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)}});
const result=migrateCatalog(db,{backupDirectory:workerData.backups,migrations:steps}); parentPort.postMessage({result,calls});
}catch(error){parentPort.postMessage({error:error.message})}finally{db.close();parentPort.close()}})
}catch(error){parentPort.postMessage({error:error.message});db?.close();parentPort.close()}})()`;
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function worker(f, interrupt = false) {
  const w = new Worker(workerSource, {
    eval: true,
    workerData: {
      filename: f.filename,
      backups: f.options.backupDirectory,
      moduleUrl,
      sqlite: require.resolve('better-sqlite3'),
      interrupt
    }
  });
  f.workers.push(w);
  return w;
}
const message = (w) =>
  new Promise((resolve, reject) => {
    w.once('message', resolve);
    w.once('error', reject);
  });

test('two simultaneous starts apply the baseline only once', async (t) => {
  const f = fixture(t);
  f.db.close();
  const workers = [worker(f), worker(f)];
  t.after(async () => {
    await Promise.all(workers.map((w) => w.terminate()));
  });
  await Promise.all(workers.map(async (w) => assert.equal(await message(w), 'ready')));
  const results = workers.map((w) => message(w));
  workers.forEach((w) => w.postMessage('go'));
  const replies = await Promise.all(results);
  await Promise.all(workers.map((w) => w.terminate()));
  assert.ok(
    replies.every((reply) => !reply.error),
    JSON.stringify(replies)
  );
  assert.equal(
    replies.reduce((sum, reply) => sum + reply.calls, 0),
    catalogMigrations.length
  );
});

test('terminating a worker inside an upgrade rolls back data, DDL and version', async (t) => {
  const f = fixture(t);
  migrateCatalog(f.db, f.options);
  const before = rows(f.db);
  f.db.close();
  const w = worker(f, true);
  t.after(async () => {
    await w.terminate();
  });
  assert.equal(await message(w), 'ready');
  const inside = message(w);
  w.postMessage('go');
  assert.equal(await inside, 'inside');
  await w.terminate();
  const recovered = new Database(f.filename);
  try {
    assert.equal(recovered.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
    assert.deepEqual(rows(recovered), before);
    assert.equal(
      recovered
        .prepare("SELECT name FROM pragma_table_info('albums') WHERE name='interrupted'")
        .get(),
      undefined
    );
  } finally {
    recovered.close();
  }
});

test('version 1 upgrades add restore records while preserving the old catalog and snapshot', (t) => {
  const f = fixture(t);
  f.db.exec('DROP TABLE tag_repair_backups');
  f.db.pragma('user_version = 1');
  const before = f.db.prepare('SELECT * FROM "audio-tracks"').all();
  const result = migrateCatalog(f.db, f.options);
  assert.equal(result.from, 1);
  assert.equal(result.to, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(f.db.prepare('SELECT * FROM "audio-tracks"').all(), before);
  assert.deepEqual(f.db.prepare('SELECT * FROM tag_repair_backups').all(), []);
  const snapshot = new Database(result.backup, { readonly: true });
  try {
    assert.equal(snapshot.pragma('user_version', { simple: true }), 1);
    assert.equal(
      snapshot.prepare("SELECT name FROM sqlite_master WHERE name='tag_repair_backups'").get(),
      undefined
    );
  } finally {
    snapshot.close();
  }
});
