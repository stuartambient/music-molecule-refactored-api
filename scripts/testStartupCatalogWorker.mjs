// Run with Electron's Node runtime for the bundled SQLite ABI. Uses disposable catalogs only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { setInterval, clearInterval } from 'node:timers';
import { test } from 'node:test';
import { build } from 'esbuild';
import Database from 'better-sqlite3';
import { createCatalogStartup } from '../src/main/catalogStartupTask.js';
import { CURRENT_SCHEMA_VERSION, SCHEMA_TOO_NEW } from '../src/main/catalogMigrations.js';
import { openCatalogDatabase } from '../src/main/catalogDatabase.js';
import { registerLibrarySearch } from '../src/main/librarySearch.js';
import { catalogTables } from '../src/main/catalogSchema.js';

const require = createRequire(import.meta.url);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-startup-worker-'));
const workers = [];
const bundle = path.join(root, 'startup.cjs');
await build({
  entryPoints: [fileURLToPath(new URL('../src/main/catalogStartupWorker.js', import.meta.url))],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  plugins: [
    {
      name: 'sqlite-runtime',
      setup(builder) {
        builder.onResolve({ filter: /^(better-sqlite3|remove-accents)$/ }, ({ path: name }) => ({
          path: require.resolve(name),
          external: true
        }));
      }
    }
  ]
});
function fixture(name, delayed = false) {
  const dbPath = path.join(root, name, 'music.db'),
    backupDirectory = path.join(root, name, 'backups');
  let handle;
  const initialize = createCatalogStartup({
    workerData: { dbPath, backupDirectory },
    createWorker({ workerData }) {
      const worker = delayed
        ? new Worker(
            'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250);require(' +
              JSON.stringify(bundle) +
              ');',
            { eval: true, workerData }
          )
        : new Worker(bundle, { workerData });
      workers.push(worker);
      return worker;
    },
    closeDatabase() {
      handle?.close();
      handle = null;
    },
    openDatabase() {
      handle = openCatalogDatabase(dbPath);
      return handle;
    },
    registerSearch: registerLibrarySearch
  });
  return {
    initialize,
    dbPath,
    backupDirectory,
    get db() {
      return handle;
    },
    close() {
      handle?.close();
      handle = null;
    }
  };
}

test('real startup workers preserve fresh, legacy, invalid and future catalogs while keeping the main event loop responsive', async (suite) => {
  try {
    await suite.test(
      'fresh catalog initializes in a worker and the main timer keeps running during slow checks',
      async () => {
        const trial = fixture('fresh', true);
        let beats = 0;
        const timer = setInterval(() => beats++, 10);
        try {
          assert.deepEqual(await trial.initialize(), { ok: true });
          assert(beats >= 5, 'Main event loop did not run while the startup worker was checking');
          assert.equal(trial.db.pragma('user_version', { simple: true }), CURRENT_SCHEMA_VERSION);
          assert.equal(trial.db.prepare("SELECT library_search('Björk','bjork')").pluck().get(), 1);
        } finally {
          clearInterval(timer);
          trial.close();
        }
      }
    );
    await suite.test(
      'legacy migration keeps liked tracks and creates its pre-upgrade safety snapshot',
      async () => {
        const trial = fixture('legacy');
        fs.mkdirSync(path.dirname(trial.dbPath), { recursive: true });
        const original = new Database(trial.dbPath);
        for (const [, ddl] of catalogTables) original.exec(ddl);
        original
          .prepare('INSERT INTO "audio-tracks" (track_id,audiotrack,like) VALUES (?,?,?)')
          .run('kept', 'D:/Music/track.mp3', 1);
        original.close();
        try {
          assert.equal((await trial.initialize()).ok, true);
          assert.equal(
            trial.db
              .prepare('SELECT like FROM "audio-tracks" WHERE track_id=?')
              .pluck()
              .get('kept'),
            1
          );
          const snapshots = fs.readdirSync(path.join(trial.backupDirectory, 'schema-upgrades'));
          assert.equal(snapshots.length, 1);
          const saved = new Database(
            path.join(trial.backupDirectory, 'schema-upgrades', snapshots[0]),
            { readonly: true }
          );
          try {
            assert.equal(saved.pragma('user_version', { simple: true }), 0);
            assert.equal(saved.prepare('SELECT like FROM "audio-tracks"').pluck().get(), 1);
          } finally {
            saved.close();
          }
        } finally {
          trial.close();
        }
      }
    );
    await suite.test(
      'a corrupt catalog fails closed without replacing its file, then can reopen a restored catalog',
      async () => {
        const trial = fixture('corrupt');
        fs.mkdirSync(path.dirname(trial.dbPath), { recursive: true });
        fs.writeFileSync(trial.dbPath, 'intentionally invalid catalog');
        const before = fs.readFileSync(trial.dbPath);
        assert.equal((await trial.initialize()).ok, false);
        assert.equal(trial.db, null);
        assert.deepEqual(fs.readFileSync(trial.dbPath), before);
        fs.renameSync(trial.dbPath, trial.dbPath + '.preserved');
        try {
          assert.equal((await trial.initialize()).ok, true);
        } finally {
          trial.close();
        }
      }
    );
    await suite.test(
      'a newer schema retains the repair block and leaves its bytes unchanged',
      async () => {
        const trial = fixture('future');
        fs.mkdirSync(path.dirname(trial.dbPath), { recursive: true });
        const future = new Database(trial.dbPath);
        future.pragma('user_version=' + (CURRENT_SCHEMA_VERSION + 1));
        future.close();
        const before = fs.readFileSync(trial.dbPath);
        const status = await trial.initialize();
        assert.equal(status.ok, false);
        assert.equal(status.code, SCHEMA_TOO_NEW);
        assert.equal(status.repairable, false);
        assert.equal(trial.db, null);
        assert.deepEqual(fs.readFileSync(trial.dbPath), before);
      }
    );
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
    assert.equal(path.dirname(root), os.tmpdir());
    assert(path.basename(root).startsWith('mm-startup-worker-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
