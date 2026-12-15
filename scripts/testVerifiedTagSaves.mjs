// PowerShell: $env:ELECTRON_RUN_AS_NODE='1'; ./node_modules/electron/dist/electron.exe scripts/testVerifiedTagSaves.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'music-likes-test-'));
const sourceRoot = fileURLToPath(new URL('../src/main/', import.meta.url));
const electronStub =
  'data:text/javascript,' +
  encodeURIComponent(
    'export const app = { getPath: () => ' + JSON.stringify(temporaryRoot) + ' };'
  );
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'electron') return { url: electronStub, shortCircuit: true };
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.') && !path.extname(specifier))
        return next(specifier + '.js', context);
      throw error;
    }
  },
  load(url, context, next) {
    if (url.startsWith('file:') && fileURLToPath(url).startsWith(sourceRoot)) {
      const source = fs
        .readFileSync(fileURLToPath(url), 'utf8')
        .replaceAll('import.meta.env.PROD', 'false')
        .replaceAll(
          'import.meta.env.MAIN_VITE_DB_PATH_DEV',
          JSON.stringify(path.join(temporaryRoot, 'music.db'))
        )
        .replaceAll('import.meta.env.MAIN_VITE_DB_BACKUP_DEV', JSON.stringify(temporaryRoot));
      return { format: 'module', source, shortCircuit: true };
    }
    return next(url, context);
  }
});

const { initializeCatalog } = await import('../src/main/catalogStartup.js');
const { getDB, closeDB } = await import('../src/main/connection.js');
const { File, TagTypes, Id3v2Settings } = await import('node-taglib-sharp');
const { createHash } = await import('node:crypto');
const { default: updateTags } = await import('../src/main/updateTags.js');
const { parseMeta, insertFiles, updateFiles } = await import('../src/main/utility/utils.js');
const { expectedTagValues, verifyTagValues } = await import('../src/main/tagVerification.js');
const { runTagSaveBatch } = await import('../src/main/tagSaveWorkflow.js');
const { createTagSaveJournal, pendingTagSaveSummary } = await import(
  '../src/main/tagSaveJournal.js'
);
const mp3 =
  '/+MYxAAAAANIAAAAAExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxDsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV/+MYxHYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';
const flac =
  'ZkxhQwAAACIBkAGQAAAAAAM1AfQA8AAAAAAAAAAAAAAAAAAAAAAAAAAAhAAALAwAAABMYXZmNjMuNC4xMDABAAAAFAAAAGVuY29kZXI9TGF2ZjYzLjQuMTAw//h0CAABjyQAAAB9Xw==';

assert.equal(initializeCatalog().ok, true);
const db = getDB();
const root = () => temporaryRoot;
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function track(name, format = 'mp3') {
  const id = path.join(temporaryRoot, `${name}.${format}`);
  fs.writeFileSync(id, Buffer.from(format === 'mp3' ? mp3 : flac, 'base64'));
  const [row] = await parseMeta([id], 'new', root);
  assert.equal(row.error, null);
  assert.equal(insertFiles(db, [row]).success, true);
  db.prepare('UPDATE "audio-tracks" SET "like"=1 WHERE track_id=?').run(row.track_id);
  return { id, track_id: row.track_id };
}
const options = {
  db,
  expect: expectedTagValues,
  write: (edit) => updateTags(db, [edit]),
  verify: verifyTagValues,
  parse: (files) => parseMeta(files, 'mod', root),
  save: (files) => updateFiles(db, files),
  inspect: (file) => fs.promises.stat(file)
};
const saved = (id) => db.prepare('SELECT * FROM "audio-tracks" WHERE track_id=?').get(id);

test('genre edits preserve separate known/custom labels in ID3v2.3, ID3v2.4 and FLAC', async () => {
  for (const version of [3, 4, 'flac']) {
    const file = await track(`genres-${version}`, version === 'flac' ? 'flac' : 'mp3');
    if (version !== 'flac') {
      const opened = File.createFromPath(file.id);
      try {
        opened.getTag(TagTypes.Id3v2, true).version = version;
        opened.tag.genres = ['Electronic'];
        opened.save();
      } finally { opened.dispose(); }
    }
    const before = Id3v2Settings.useNumericGenres;
    const result = await runTagSaveBatch({ ...options, edits: [{ ...file, updates: { genres: 'Electronic, Abstract, Experimental' } }] });
    assert.equal(result.status, 'success', JSON.stringify(result));
    assert.equal(Id3v2Settings.useNumericGenres, before);
    const opened = File.createFromPath(file.id);
    try { assert.deepEqual(opened.tag.genres, ['Electronic', 'Abstract', 'Experimental']); }
    finally { opened.dispose(); }
    assert.equal(saved(file.track_id).genres, 'Electronic, Abstract, Experimental');
  }
});

test('real MP3 and FLAC saves are reopened, verified and reflected in the catalog', async () => {
  for (const format of ['mp3', 'flac']) {
    const file = await track(`confirmed-${format}`, format);
    const result = await runTagSaveBatch({
      ...options,
      edits: [
        {
          ...file,
          updates: { title: 'Verified title', year: 2026, genres: 'Jazz, Rock', album: 'Album' }
        }
      ]
    });
    assert.equal(result.status, 'success', JSON.stringify(result.outcomes));
    assert.equal(result.outcomes[0].verification.status, 'confirmed');
    assert.equal(saved(file.track_id).title, 'Verified title');
    assert.equal(saved(file.track_id).like, 1);
    assert.equal(result.pending.length, 0);
    const cleared = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { title: '-', year: '-', genres: '-' } }]
    });
    assert.equal(cleared.status, 'success', JSON.stringify(cleared.outcomes));
    assert.equal(saved(file.track_id).title, null);
  }
});

test('one failed catalog update keeps its recovery record while another file commits', async () => {
  const blocked = await track('blocked'),
    good = await track('independent');
  db.exec(
    `CREATE TRIGGER reject_tag_refresh BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${blocked.track_id}' BEGIN SELECT RAISE(ABORT,'Simulated lock'); END;`
  );
  const result = await runTagSaveBatch({
    ...options,
    edits: [blocked, good].map((file) => ({ ...file, updates: { title: 'Saved on disk' } }))
  });
  assert.equal(result.status, 'partial_status');
  assert.equal(result.outcomes[0].outcome, 'Tags saved; catalog refresh failed');
  assert.equal(result.outcomes[0].verification.status, 'confirmed');
  assert.equal(saved(blocked.track_id).title, null);
  assert.equal(saved(good.track_id).title, 'Saved on disk');
  assert.equal(result.pending.length, 1);
  const before = digest(blocked.id);
  db.exec('DROP TRIGGER reject_tag_refresh');
  const retry = await runTagSaveBatch({
    ...options,
    retry: true,
    write: () => {
      throw new Error('Recovery must not write tags');
    }
  });
  assert.equal(retry.status, 'success');
  assert.equal(retry.recovery, true);
  assert.equal(saved(blocked.track_id).title, 'Saved on disk');
  assert.equal(saved(blocked.track_id).like, 1);
  assert.equal(digest(blocked.id), before);
  assert.equal(retry.pending.length, 0);
});

test('a thrown tag setter is reported and actual on-disk metadata still refreshes', async () => {
  const file = await track('field-failure');
  const open = File.createFromPath;
  try {
    File.createFromPath = (...args) => {
      const opened = open(...args);
      Object.defineProperty(opened.tag, 'title', {
        configurable: true,
        get: () => undefined,
        set: () => {
          throw new Error('Simulated title setter failure');
        }
      });
      return opened;
    };
    const result = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { title: 'Rejected', album: 'This field saves' } }]
    });
    assert.equal(result.status, 'failed');
    assert.match(result.failed[0].error, /title setter failure/);
    assert.equal(result.outcomes[0].catalog.status, 'updated');
    assert.equal(saved(file.track_id).title, null);
    assert.equal(saved(file.track_id).album, 'This field saves');
    assert.equal(result.pending.length, 1);
  } finally {
    File.createFromPath = open;
  }
  // Correcting the requested edit is an explicit new save, not recovery rewriting it.
  const fixed = await runTagSaveBatch({
    ...options,
    edits: [{ ...file, updates: { title: 'Corrected' } }]
  });
  assert.equal(fixed.status, 'success');
});

test('journal records survive reopening; an interruption before writing is never confirmed or replayed', async () => {
  const file = await track('interrupted-before');
  const expected = expectedTagValues({ ...file, updates: { title: 'Not yet saved' } });
  createTagSaveJournal(db).begin(file, expected);
  const before = digest(file.id);
  const { default: Database } = await import('better-sqlite3');
  const { dbPath } = await import('../src/main/connection.js');
  const reopened = new Database(dbPath, { fileMustExist: true });
  const retry = await runTagSaveBatch({
    ...options,
    db: reopened,
    retry: true,
    write: () => {
      throw new Error('Must not replay');
    }
  });
  reopened.close();
  const outcome = retry.outcomes.find((row) => row.track_id === file.track_id);
  assert.equal(outcome.success, false);
  assert.equal(outcome.verification.status, 'mismatch');
  assert.equal(outcome.catalog.status, 'updated');
  assert.equal(digest(file.id), before);
  assert.equal(saved(file.track_id).title, null);
  assert.ok(pendingTagSaveSummary(db).some((row) => row.track_id === file.track_id));
  createTagSaveJournal(db).finish(file.track_id);
});

test('file changes during verification cannot report success or commit a stale metadata snapshot', async () => {
  const file = await track('changing-file');
  let checks = 0;
  const result = await runTagSaveBatch({
    ...options,
    edits: [{ ...file, updates: { title: 'Racing edit' } }],
    inspect: async () => ({ mtimeMs: ++checks, size: 123 })
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.outcomes[0].verification.status, 'unavailable');
  assert.equal(saved(file.track_id).title, null);
  assert.match(result.failed[0].error, /File changed/);
  const retry = await runTagSaveBatch({ ...options, retry: true });
  assert.equal(retry.status, 'success');
});

test('artwork addition and deletion are verified for MP3 and FLAC', async () => {
  const image = path.join(temporaryRoot, 'art.png');
  fs.writeFileSync(
    image,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64'
    )
  );
  for (const format of ['mp3', 'flac']) {
    const file = await track(`art-${format}`, format);
    const added = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { 'picture-location': image } }]
    });
    assert.equal(added.status, 'success', JSON.stringify(added.outcomes));
    assert.equal(saved(file.track_id).pictures, 1);
    const removed = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { pictures: '-' } }]
    });
    assert.equal(removed.status, 'success', JSON.stringify(removed.outcomes));
    assert.equal(saved(file.track_id).pictures, 0);
  }
});

test('a terminated worker leaves a durable job and recovery updates the catalog without rewriting audio', async () => {
  const { Worker } = await import('node:worker_threads');
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { dbPath } = await import('../src/main/connection.js');
  const file = await track('crashed-after-write');
  const expected = expectedTagValues({ ...file, updates: { title: 'Written before crash' } });
  const worker = new Worker(
    `
    const {parentPort,workerData}=require('node:worker_threads');
    const Database=require(workerData.databaseModule);
    const {File}=require(workerData.tagModule);
    (async()=>{
      const {createTagSaveJournal}=await import(workerData.journalModule);
      const db=new Database(workerData.catalog);
      createTagSaveJournal(db).begin(workerData.file, workerData.expected);
      const audio=File.createFromPath(workerData.file.id); audio.tag.title='Written before crash'; audio.save(); audio.dispose();
      parentPort.postMessage('written'); setInterval(()=>{},1000);
    })().catch(error=>{throw error});
  `,
    {
      eval: true,
      workerData: {
        catalog: dbPath,
        file,
        expected,
        databaseModule: require.resolve('better-sqlite3'),
        tagModule: require.resolve('node-taglib-sharp'),
        journalModule: new URL('../src/main/tagSaveJournal.js', import.meta.url).href
      }
    }
  );
  await new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  await worker.terminate();
  assert.equal(saved(file.track_id).title, null);
  const before = digest(file.id);
  const result = await runTagSaveBatch({
    ...options,
    retry: true,
    write: () => {
      throw new Error('Must not rewrite');
    }
  });
  assert.equal(result.status, 'success', JSON.stringify(result));
  assert.equal(saved(file.track_id).title, 'Written before crash');
  assert.equal(digest(file.id), before);
  assert.equal(result.pending.length, 0);
});

test('no audio file is written when the durable recovery record cannot be created', async () => {
  const file = await track('journal-blocked');
  const before = digest(file.id);
  db.exec(
    `CREATE TRIGGER reject_tag_job BEFORE INSERT ON tag_save_jobs BEGIN SELECT RAISE(ABORT, 'Journal unavailable'); END;`
  );
  let writes = 0;
  try {
    const result = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { title: 'Must not be written' } }],
      write: async () => {
        writes++;
        return { errors: [] };
      }
    });
    assert.equal(result.status, 'failed');
    assert.equal(result.outcomes[0].outcome, 'Tag write not started');
    assert.equal(writes, 0);
    assert.equal(digest(file.id), before);
  } finally {
    db.exec('DROP TRIGGER reject_tag_job');
  }
});

test('the real bundled save worker verifies and refreshes a file in the supplied catalog', async () => {
  const { build } = await import('esbuild');
  const { isBuiltin } = await import('node:module');
  const { Worker } = await import('node:worker_threads');
  const { dbPath } = await import('../src/main/connection.js');
  const file = await track('worker-integration');
  // Scanner paths use forward slashes, while Windows folder pickers return backslashes.
  if (process.platform === 'win32') {
    file.id = file.id.replaceAll('\\', '/');
    db.prepare('UPDATE "audio-tracks" SET audiotrack=? WHERE track_id=?').run(
      file.id,
      file.track_id
    );
  }
  db.prepare('INSERT OR IGNORE INTO roots(root) VALUES (?)').run(temporaryRoot);

  const workerFile = path.join(temporaryRoot, 'verified-save-worker.cjs');
  await build({
    entryPoints: [path.join(sourceRoot, 'updateTagsWorker.js')],
    outfile: workerFile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    plugins: [
      {
        name: 'external-native-dependencies',
        setup(builder) {
          builder.onResolve({ filter: /^[^./]/ }, ({ path: specifier, kind }) => {
            if (path.isAbsolute(specifier)) return;
            if (isBuiltin(specifier)) return { path: specifier, external: true };
            const resolved = import.meta.resolve(specifier);
            return {
              path: kind === 'dynamic-import' ? resolved : fileURLToPath(resolved),
              external: true
            };
          });
        }
      }
    ]
  });
  const result = await new Promise((resolve, reject) => {
    const replies = [];
    const worker = new Worker(workerFile, {
      workerData: {
        workerPath: dbPath,
        data: [{ ...file, updates: { title: 'Verified by real worker' } }]
      }
    });
    const timer = setTimeout(() => {
      void worker.terminate();
      reject(new Error('Worker did not finish'));
    }, 10000);
    worker.on('message', (reply) => replies.push(reply));
    worker.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.once('exit', (code) => {
      clearTimeout(timer);
      try {
        assert.equal(code, 0);
        assert.equal(replies.length, 1);
        resolve(replies[0]);
      } catch (error) {
        reject(error);
      }
    });
    worker.postMessage('');
  });
  assert.equal(result.status, 'success', JSON.stringify(result));
  assert.equal(result.outcomes[0].verification.status, 'confirmed');
  assert.equal(result.outcomes[0].catalog.status, 'updated');
  assert.equal(saved(file.track_id).title, 'Verified by real worker');
  assert.equal(saved(file.track_id).root, temporaryRoot);
  assert.equal(saved(file.track_id).like, 1);
  assert.equal(result.pending.length, 0);
  const beforeAudio = fs.readFileSync(file.id);
  const beforeVersion = getDB().pragma('user_version', { simple: true });
  getDB().pragma('user_version = 999');
  try {
    const failure = await new Promise((resolve, reject) => {
      let error;
      const worker = new Worker(workerFile, {
        workerData: {
          workerPath: dbPath,
          data: [{ ...file, updates: { title: 'Must not write' } }]
        }
      });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error('Worker did not refuse newer schema'));
      }, 10000);
      worker.once('error', (reported) => {
        error = reported;
      });
      worker.once('exit', () => {
        clearTimeout(timer);
        resolve(error);
      });
      worker.postMessage('');
    });
    assert.match(failure?.message || '', /newer Music Molecule/);
    assert.deepEqual(fs.readFileSync(file.id), beforeAudio);
    assert.equal(saved(file.track_id).title, 'Verified by real worker');
  } finally {
    getDB().pragma(`user_version = ${beforeVersion}`);
  }
  const invokeRecovery = (mode, selected = file, updates = {}) =>
    new Promise((resolve, reject) => {
      const worker = new Worker(workerFile, {
        workerData: {
          workerPath: dbPath,
          mode,
          data:
            mode === 'recover'
              ? selected.onlyRetry
                ? [{ track_id: selected.track_id }]
                : []
              : [{ ...selected, updates }]
        }
      });
      let result;
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error('Recovery worker timed out'));
      }, 10000);
      worker.on('message', (reply) => {
        result = reply;
      });
      worker.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      worker.once('exit', (code) => {
        clearTimeout(timer);
        code === 0 ? resolve(result) : reject(new Error('Recovery worker failed'));
      });
      worker.postMessage('');
    });
  const healthy = await track('healthy-repair-refusal');
  createTagSaveJournal(db).begin(healthy, { genres: ['Electronic', 'Abstract', 'Experimental'] });
  const unfinishedBefore = pendingTagSaveSummary(db).find(row => row.track_id === healthy.track_id);
  const healthyHash = digest(healthy.id);
  const refused = await invokeRecovery('repair', healthy);
  assert.equal(refused.status, 'failed');
  assert.equal(refused.outcomes[0].outcome, 'Repair not needed; file unchanged');
  assert.equal(refused.outcomes[0].write.status, 'not_started');
  assert.equal(digest(healthy.id), healthyHash);
  assert.deepEqual(pendingTagSaveSummary(db).find(row => row.track_id === healthy.track_id), unfinishedBefore);
  createTagSaveJournal(db).finish(healthy.track_id);

  // A restored damaged file at a healthy catalog path is discovered by an edit.
  const replaced = await track('replaced-after-healing');
  const seeded = await runTagSaveBatch({
    ...options,
    edits: [{ ...replaced, updates: { title: 'Known title', album: 'Known album' } }]
  });
  assert.equal(seeded.status, 'success');
  const beforeReplacement = saved(replaced.track_id);
  const openedReplacement = File.createFromPath(replaced.id);
  const replacementBoundary = openedReplacement.mediaStartPosition;
  const replacementEnd = openedReplacement.mediaEndPosition;
  openedReplacement.dispose();
  const taggedBytes = fs.readFileSync(replaced.id);
  const payload = taggedBytes.subarray(replacementBoundary, replacementEnd);
  fs.writeFileSync(
    replaced.id,
    Buffer.concat([
      taggedBytes.subarray(0, replacementBoundary),
      Buffer.alloc(1035, 7),
      payload,
      payload,
      taggedBytes.subarray(replacementEnd)
    ])
  );
  const damagedBytes = fs.readFileSync(replaced.id);
  db.exec(
    `CREATE TRIGGER reject_error_record BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${replaced.track_id}' BEGIN SELECT RAISE(ABORT,'Simulated error-record failure'); END;`
  );
  let failedRecord;
  try {
    failedRecord = await invokeRecovery('save', replaced, { title: 'Keep this unfinished edit' });
  } finally {
    db.exec('DROP TRIGGER reject_error_record');
  }
  assert.equal(failedRecord.status, 'failed');
  assert.equal(failedRecord.outcomes[0].catalog.status, 'failed');
  assert.equal(saved(replaced.track_id).error, null);
  assert.match(failedRecord.failed[0].error, /Simulated error-record failure/);
  assert(pendingTagSaveSummary(db).some((row) => row.track_id === replaced.track_id));
  const failedSave = await invokeRecovery('save', replaced, { title: 'Keep this unfinished edit' });
  assert.equal(failedSave.status, 'failed', JSON.stringify(failedSave));
  assert.equal(failedSave.outcomes[0].catalog.status, 'error_recorded');
  assert.match(failedSave.outcomes[0].verification.fileReadError, /MPEG audio header not found/);
  assert.match(saved(replaced.track_id).error, /MPEG audio header not found/);
  assert.deepEqual(saved(replaced.track_id), {
    ...beforeReplacement,
    error: saved(replaced.track_id).error
  });
  assert.equal(failedSave.res.files[0].error, saved(replaced.track_id).error);
  assert.deepEqual(fs.readFileSync(replaced.id), damagedBytes);
  const fromResult = failedSave.outcomes[0];
  const repairedResult = await invokeRecovery('repair', {
    track_id: fromResult.track_id,
    id: fromResult.id
  });
  assert.equal(repairedResult.status, 'success', JSON.stringify(repairedResult));
  assert.equal(repairedResult.operation, 'repair');
  assert.equal(repairedResult.res.files[0].error, null);
  assert.equal(saved(replaced.track_id).error, null);
  assert.equal(saved(replaced.track_id).title, 'Known title');
  assert.equal(saved(replaced.track_id).album, 'Known album');
  assert.equal(saved(replaced.track_id).like, 1);
  assert.deepEqual(fs.readFileSync(repairedResult.outcomes[0].backupPath), damagedBytes);
  assert(!pendingTagSaveSummary(db).some((row) => row.track_id === replaced.track_id));
  const { repairBackupSummaries } = await import('../src/main/tagRepairBackups.js');
  assert(repairBackupSummaries(db).some((row) => row.track_id === replaced.track_id));
  const { default: ReopenedDB } = await import('better-sqlite3');
  const reopenedBackups = new ReopenedDB(dbPath);
  try {
    assert(
      repairBackupSummaries(reopenedBackups).some((row) => row.track_id === replaced.track_id)
    );
  } finally {
    reopenedBackups.close();
  }
  const laterSave = await invokeRecovery('save', replaced, { title: 'Saved after repair' });
  assert.equal(laterSave.status, 'success', JSON.stringify(laterSave));
  assert(repairBackupSummaries(db).some((row) => row.track_id === replaced.track_id));
  const laterBytes = fs.readFileSync(replaced.id);
  db.exec(
    `CREATE TRIGGER reject_restore_catalog BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${replaced.track_id}' BEGIN SELECT RAISE(ABORT,'Simulated restore catalog failure'); END;`
  );
  let restoredFailure;
  try {
    restoredFailure = await invokeRecovery('restore', replaced);
  } finally {
    db.exec('DROP TRIGGER reject_restore_catalog');
  }
  assert.equal(restoredFailure.status, 'failed', JSON.stringify(restoredFailure));
  assert.equal(restoredFailure.outcomes[0].verification.status, 'confirmed');
  assert.equal(restoredFailure.outcomes[0].catalog.status, 'failed');
  assert.deepEqual(fs.readFileSync(replaced.id), damagedBytes);
  assert.deepEqual(fs.readFileSync(restoredFailure.outcomes[0].safetyPath), laterBytes);
  assert.equal(
    pendingTagSaveSummary(db).find((row) => row.track_id === replaced.track_id).operation,
    'restore'
  );
  const unrelatedPending = await track('unrelated-recheck');
  createTagSaveJournal(db).begin(unrelatedPending, { title: 'Leave this unfinished edit alone' });
  const restoredRetry = await invokeRecovery('recover', {
    track_id: replaced.track_id,
    onlyRetry: true
  });
  assert.equal(restoredRetry.status, 'success', JSON.stringify(restoredRetry));
  assert.equal(restoredRetry.operation, 'restore');
  assert(
    pendingTagSaveSummary(db).some((row) => row.track_id === unrelatedPending.track_id),
    'Single-track recheck touched another unfinished save'
  );
  createTagSaveJournal(db).finish(unrelatedPending.track_id);
  assert.deepEqual(fs.readFileSync(replaced.id), damagedBytes);
  assert.match(saved(replaced.track_id).error, /MPEG audio header not found/);
  assert.equal(saved(replaced.track_id).title, 'Known title');
  assert.equal(saved(replaced.track_id).like, 1);
  assert(!repairBackupSummaries(db).some((row) => row.track_id === replaced.track_id));
  assert(!pendingTagSaveSummary(db).some((row) => row.track_id === replaced.track_id));

  db.prepare('UPDATE "audio-tracks" SET error=? WHERE track_id=?').run(
    'Test tag error',
    file.track_id
  );
  db.exec(
    `CREATE TRIGGER reject_rebuild_refresh BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${file.track_id}' AND NEW.error IS NULL BEGIN SELECT RAISE(ABORT,'Simulated rebuild catalog failure'); END;`
  );
  let rebuilt;
  try {
    rebuilt = await invokeRecovery('rebuild');
  } finally {
    db.exec('DROP TRIGGER reject_rebuild_refresh');
  }
  assert.equal(rebuilt.status, 'failed', JSON.stringify(rebuilt));
  assert.equal(rebuilt.outcomes[0].verification.status, 'confirmed');
  assert.equal(rebuilt.outcomes[0].catalog.status, 'failed');
  assert(rebuilt.outcomes[0].backupPath && fs.existsSync(rebuilt.outcomes[0].backupPath));
  assert.deepEqual(fs.readFileSync(rebuilt.outcomes[0].backupPath), beforeAudio);
  const pending = pendingTagSaveSummary(db).find((entry) => entry.track_id === file.track_id);
  assert.equal(pending.operation, 'rebuild');
  assert.equal(pending.backupPath, rebuilt.outcomes[0].backupPath);
  const rebuiltHash = digest(file.id);
  const recovered = await invokeRecovery('recover');
  assert.equal(recovered.status, 'success', JSON.stringify(recovered));
  assert.equal(recovered.operation, 'rebuild');
  assert.equal(recovered.outcomes[0].backupPath, pending.backupPath);
  assert.equal(saved(file.track_id).error, null);
  assert.equal(saved(file.track_id).title, null);
  assert.equal(saved(file.track_id).like, 1);
  assert.equal(digest(file.id), rebuiltHash, 'Catalog retry rewrote the rebuilt file');
  assert.equal(recovered.pending.length, 0);

  const repairFile = await track('preserved-worker');
  const art = path.join(temporaryRoot, 'preserved-art.png');
  fs.copyFileSync(fileURLToPath(new URL('../build/icon.png', import.meta.url)), art);
  const tagged = await runTagSaveBatch({
    ...options,
    edits: [
      {
        ...repairFile,
        updates: {
          title: 'Preserved title',
          performers: 'Preserved performer',
          album: 'Preserved album',
          'picture-location': art
        }
      }
    ]
  });
  assert.equal(tagged.status, 'success');
  const opened = File.createFromPath(repairFile.id);
  const tagEnd = opened.mediaStartPosition;
  opened.dispose();
  const originalBytes = fs.readFileSync(repairFile.id);
  fs.writeFileSync(
    repairFile.id,
    Buffer.concat([
      originalBytes.subarray(0, tagEnd),
      Buffer.alloc(1044),
      originalBytes.subarray(tagEnd)
    ])
  );
  const faultyOriginal = fs.readFileSync(repairFile.id);
  const { readRepairSnapshot } = await import('../src/main/rebuildTrackTags.js');
  const preservedSnapshot = await readRepairSnapshot(repairFile.id);
  db.prepare('UPDATE "audio-tracks" SET error=? WHERE track_id=?').run(
    'MPEG audio header not found',
    repairFile.track_id
  );
  db.exec(
    `CREATE TRIGGER reject_preserve_refresh BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${repairFile.track_id}' AND NEW.error IS NULL BEGIN SELECT RAISE(ABORT,'Simulated repair catalog failure'); END;`
  );
  let repaired;
  try {
    repaired = await invokeRecovery('repair', repairFile);
  } finally {
    db.exec('DROP TRIGGER reject_preserve_refresh');
  }
  assert.equal(repaired.status, 'failed', JSON.stringify(repaired));
  assert.equal(repaired.outcomes[0].verification.status, 'confirmed');
  assert.deepEqual(await readRepairSnapshot(repairFile.id), preservedSnapshot);
  assert.deepEqual(fs.readFileSync(repaired.outcomes[0].backupPath), faultyOriginal);
  const pendingRepair = pendingTagSaveSummary(db).find(
    (entry) => entry.track_id === repairFile.track_id
  );
  assert.equal(pendingRepair.operation, 'repair');
  assert.equal(pendingRepair.backupPath, repaired.outcomes[0].backupPath);
  const repairedHash = digest(repairFile.id);
  const refreshed = await invokeRecovery('recover');
  assert.equal(refreshed.status, 'success', JSON.stringify(refreshed));
  assert.equal(refreshed.operation, 'repair');
  assert.equal(saved(repairFile.track_id).title, 'Preserved title');
  assert.equal(saved(repairFile.track_id).performers, 'Preserved performer');
  assert.equal(saved(repairFile.track_id).album, 'Preserved album');
  assert.equal(saved(repairFile.track_id).pictures, 1);
  assert.equal(saved(repairFile.track_id).like, 1);
  assert.equal(saved(repairFile.track_id).error, null);
  assert.equal(digest(repairFile.id), repairedHash, 'Catalog retry modified the preserved tags');
  assert.equal(refreshed.pending.length, 0);

  // Unknown nonzero prefix: read-only fallback must keep error, likes, pending saves,
  // metadata/artwork and original bytes, including when the catalog rejects the update.
  const dependentAudio = Buffer.from(mp3, 'base64');
  dependentAudio[4] = 1; // Retained MPEG2.5 first frame needs unavailable preceding data.
  const stable = fs.readFileSync(repairFile.id);
  const tagFile = File.createFromPath(repairFile.id);
  const boundary = tagFile.mediaStartPosition;
  tagFile.dispose();
  fs.writeFileSync(
    repairFile.id,
    Buffer.concat([
      stable.subarray(0, boundary),
      Buffer.alloc(1035, 7),
      dependentAudio,
      Buffer.from(mp3, 'base64')
    ])
  );
  db.prepare('UPDATE "audio-tracks" SET title=NULL,error=? WHERE track_id=?').run(
    'MPEG audio header not found',
    repairFile.track_id
  );
  const readHash = digest(repairFile.id);
  const journal = createTagSaveJournal(db);
  journal.begin(repairFile, { title: 'Unfinished user edit' });
  const pendingBefore = pendingTagSaveSummary(db);
  db.exec(
    `CREATE TRIGGER reject_read_refresh BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${repairFile.track_id}' BEGIN SELECT RAISE(ABORT,'Simulated read catalog failure'); END;`
  );
  let readFailure;
  try {
    readFailure = await invokeRecovery('repair', repairFile);
  } finally {
    db.exec('DROP TRIGGER reject_read_refresh');
  }
  assert.equal(readFailure.status, 'error');
  assert.equal(saved(repairFile.track_id).title, null);
  assert.equal(digest(repairFile.id), readHash);
  assert.deepEqual(pendingTagSaveSummary(db), pendingBefore);
  const readResult = await invokeRecovery('repair', repairFile);
  assert.equal(readResult.status, 'success', JSON.stringify(readResult));
  assert.equal(readResult.operation, 'read-recovery');
  assert.match(readResult.outcomes[0].outcome, /file unchanged/);
  assert.match(saved(repairFile.track_id).error, /editing remains disabled/);
  assert.equal(saved(repairFile.track_id).title, 'Preserved title');
  assert.equal(saved(repairFile.track_id).pictures, 1);
  assert.equal(saved(repairFile.track_id).like, 1);
  assert.equal(digest(repairFile.id), readHash);
  assert.deepEqual(pendingTagSaveSummary(db), pendingBefore);
  journal.finish(repairFile.track_id);

  // With an independently starting complete chain, physical repair is allowed.
  fs.writeFileSync(
    repairFile.id,
    Buffer.concat([
      stable.subarray(0, boundary),
      Buffer.alloc(1035, 7),
      Buffer.from(mp3, 'base64'),
      Buffer.from(mp3, 'base64')
    ])
  );
  const structuralOriginal = fs.readFileSync(repairFile.id);
  db.exec(
    `CREATE TRIGGER reject_structural_refresh BEFORE UPDATE ON "audio-tracks" WHEN NEW.track_id='${repairFile.track_id}' AND NEW.error IS NULL BEGIN SELECT RAISE(ABORT,'Simulated structural catalog failure'); END;`
  );
  let structural;
  try {
    structural = await invokeRecovery('repair', repairFile);
  } finally {
    db.exec('DROP TRIGGER reject_structural_refresh');
  }
  assert.equal(structural.status, 'failed', JSON.stringify(structural));
  assert.equal(structural.outcomes[0].verification.status, 'confirmed');
  assert.equal(structural.outcomes[0].catalog.status, 'failed');
  assert.deepEqual(fs.readFileSync(structural.outcomes[0].backupPath), structuralOriginal);
  const structuralHash = digest(repairFile.id);
  const retry = await invokeRecovery('recover');
  assert.equal(retry.status, 'success', JSON.stringify(retry));
  assert.equal(retry.operation, 'repair');
  assert.equal(saved(repairFile.track_id).error, null);
  assert.equal(saved(repairFile.track_id).title, 'Preserved title');
  assert.equal(saved(repairFile.track_id).pictures, 1);
  assert.equal(saved(repairFile.track_id).like, 1);
  assert.equal(digest(repairFile.id), structuralHash);
  assert.equal(retry.pending.length, 0);
});

test('forget removes only the reviewed recovery record and leaves files and catalog entries intact', async () => {
  const { forgetTagSaveJob } = await import('../src/main/tagSaveJournal.js');
  const one = await track('forget-one'),
    two = await track('keep-two');
  const journal = createTagSaveJournal(db);
  journal.begin(one, { title: 'Unfinished edit' });
  journal.begin(two, { title: 'Another edit' });
  const before = saved(one.track_id),
    audioBefore = digest(one.id);
  const record = pendingTagSaveSummary(db).find((row) => row.track_id === one.track_id);
  const result = forgetTagSaveJob(db, record);
  assert.equal(result.removed, true);
  assert.deepEqual(saved(one.track_id), before);
  assert.equal(digest(one.id), audioBefore);
  assert.deepEqual(
    result.pending.map((row) => row.track_id),
    [two.track_id]
  );
  assert.equal(forgetTagSaveJob(db, record).removed, false);
  journal.finish(two.track_id);
});

test('forget rejects a stale reviewed record instead of removing a newer pending save', async () => {
  const { forgetTagSaveJob } = await import('../src/main/tagSaveJournal.js');
  const file = await track('forget-stale');
  const journal = createTagSaveJournal(db);
  journal.begin(file, { title: 'First request' });
  const old = pendingTagSaveSummary(db)[0];
  journal.begin(file, { title: 'New request' });
  assert.throws(() => forgetTagSaveJob(db, old), /unfinished save changed/);
  const current = pendingTagSaveSummary(db)[0];
  assert.notEqual(current.revision, old.revision);
  assert.equal(forgetTagSaveJob(db, current).removed, true);
});

test('a recovery record can be forgotten after both its file and catalog entry were deleted', async () => {
  const { forgetTagSaveJob } = await import('../src/main/tagSaveJournal.js');
  const file = await track('deleted-on-purpose');
  createTagSaveJournal(db).begin(file, { title: 'No longer needed' });
  const record = pendingTagSaveSummary(db)[0];
  fs.unlinkSync(file.id);
  db.prepare('DELETE FROM "audio-tracks" WHERE track_id=?').run(file.track_id);
  const result = forgetTagSaveJob(db, record);
  assert.equal(result.removed, true);
  assert.deepEqual(result.pending, []);
  assert.equal(saved(file.track_id), undefined);
  assert.equal(fs.existsSync(file.id), false);
});

test('a failed reopen after clearing performer roles does not dispose the old file twice', async () => {
  const file = await track('failed-reopen');
  const open = File.createFromPath;
  let opened = 0,
    disposed = 0;
  try {
    File.createFromPath = (...args) => {
      if (++opened === 2) throw new Error('Simulated reopen failure');
      const handle = open(...args),
        close = handle.dispose.bind(handle);
      handle.dispose = () => {
        disposed++;
        close();
      };
      return handle;
    };
    const result = await updateTags(db, [{ ...file, updates: { performersRole: '-' } }]);
    assert.ok(result.errors.some((item) => item.error.includes('Simulated reopen failure')));
    assert.equal(result.errors.length, 1, 'Only the original reopen failure is reported');
    assert.equal(opened, 2);
    assert.equal(disposed, 1);
  } finally {
    File.createFromPath = open;
  }
});

test('experimental AAC/ALAC M4A, Vorbis and Opus saves verify on disk and refresh the database', async (t) => {
  if (spawnSync('ffmpeg', ['-version'], { windowsHide: true }).error) {
    t.skip('FFmpeg is required to generate additional format fixtures');
    return;
  }
  const image = path.join(temporaryRoot, 'experimental.png');
  fs.writeFileSync(
    image,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8X8AAAAASUVORK5CYII=',
      'base64'
    )
  );
  for (const [name, ext, codec] of [
    ['aac', 'm4a', 'aac'],
    ['alac', 'm4a', 'alac'],
    ['vorbis', 'ogg', 'libvorbis'],
    ['opus', 'opus', 'libopus']
  ]) {
    const id = path.join(temporaryRoot, `experimental-${name}.${ext}`);
    const generated = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=0.4',
        '-c:a',
        codec,
        '-metadata',
        'title=Before',
        id
      ],
      { windowsHide: true }
    );
    assert.equal(generated.status, 0, generated.stderr?.toString());
    const [row] = await parseMeta([id], 'new', root);
    assert.equal(row.error, null, `${name}: ${row.error}`);
    assert.equal(insertFiles(db, [row]).success, true);
    const file = { id, track_id: row.track_id };
    const updates = {
      title: 'Experimental title',
      album: 'Test album',
      performers: 'Test performer',
      genres: 'Ambient',
      year: 2026,
      track: 3,
      conductor: 'Test conductor'
    };
    const result = await runTagSaveBatch({ ...options, edits: [{ ...file, updates }] });
    assert.equal(result.status, 'success', `${name}: ${JSON.stringify(result.outcomes)}`);
    assert.equal(saved(file.track_id).title, updates.title);
    assert.equal(saved(file.track_id).conductor, updates.conductor);
    for (const artwork of [image, '-']) {
      const art = await runTagSaveBatch({
        ...options,
        edits: [{ ...file, updates: { 'picture-location': artwork } }]
      });
      assert.equal(art.status, 'success', `${name} artwork: ${JSON.stringify(art.outcomes)}`);
      assert.equal(saved(file.track_id).pictures, artwork === '-' ? 0 : 1);
    }
    const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', id, '-f', 'null', '-'], {
      windowsHide: true
    });
    assert.equal(decoded.status, 0, `${name}: ${decoded.stderr?.toString()}`);
  }
});

process.on('exit', () => {
  closeDB();
  hooks.deregister();
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

test('temporary write and read access failures do not label a healthy file corrupt', async () => {
  const file = await track('temporary-access');
  const before = saved(file.track_id);
  try {
    const writeFailure = await runTagSaveBatch({
      ...options,
      edits: [{ ...file, updates: { title: 'Not written' } }],
      write: () => {
        throw Object.assign(new Error('EPERM: file is locked'), { code: 'EPERM' });
      }
    });
    assert.equal(writeFailure.status, 'failed');
    assert.equal(saved(file.track_id).error, null);
    assert.equal(writeFailure.outcomes[0].catalog.status, 'updated');
    const open = File.createFromPath;
    try {
      File.createFromPath = () => {
        throw Object.assign(new Error('EACCES: read denied'), { code: 'EACCES' });
      };
      const readFailure = await runTagSaveBatch({
        ...options,
        edits: [{ ...file, updates: { title: 'Not written' } }],
        write: () => ({ errors: [] })
      });
      assert.equal(readFailure.status, 'failed');
      assert.equal(readFailure.outcomes[0].catalog.status, 'failed');
      assert.equal(readFailure.outcomes[0].verification.fileReadError, undefined);
      assert.equal(readFailure.res.files.length, 0);
      assert.equal(saved(file.track_id).error, null);
      assert.equal(saved(file.track_id).like, before.like);
    } finally {
      File.createFromPath = open;
    }
  } finally {
    createTagSaveJournal(db).finish(file.track_id);
  }
});
