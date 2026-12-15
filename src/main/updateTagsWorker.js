import { rememberRepairBackup, runRestoreOriginal } from './tagRepairBackups.js';
import { findScanRoot } from './utility/scanRoots.js';
import { createRootsTable } from './catalogSchema.js';
import { assertSupportedSchema } from './catalogMigrations.js';
import { parentPort, workerData } from 'worker_threads';
import process from 'node:process';
import fs from 'node:fs/promises';
import Database from 'better-sqlite3';
import updateTags from './updateTags';
import { updateFiles, parseMeta } from './utility/utils.js';
import { expectedTagValues, verifyTagValues } from './tagVerification.js';
import { runTagSaveBatch } from './tagSaveWorkflow.js';
import {
  forgetTagSaveJob,
  pendingTagSaveSummary,
  createTagSaveJournal,
  listTagSaveJobs
} from './tagSaveJournal.js';
import { rebuildTrackTags, readRepairSnapshot, readExtendedMpeg, assertTagRepairNeeded } from './rebuildTrackTags.js';
const db = new Database(workerData.workerPath, { fileMustExist: true });
assertSupportedSchema(db);

db.exec(createRootsTable);

let newestRoots;
const getRoots = () => {
  const roots = db.prepare('SELECT root FROM roots');

  newestRoots = roots.all().map((row) => row.root);
};

getRoots();

const findRoot = (file) => findScanRoot(file, newestRoots) ?? 'No root found';

const run = async () => {
  if (workerData.mode === 'forget')
    return { status: 'success', ...forgetTagSaveJob(db, workerData.data[0]) };
  const restore = (edit, retry = false) =>
    runRestoreOriginal({
      db,
      edit,
      retry,
      parse: (files, reader) => parseMeta(files, 'mod', findRoot, () => {}, reader),
      save: (files) => updateFiles(db, files)
    });
  if (workerData.mode === 'restore') return restore(workerData.data[0]);
  const retryTrackId = workerData.data?.[0]?.track_id;
  const retryJobs =
    workerData.mode === 'recover'
      ? listTagSaveJobs(db).filter((edit) => !retryTrackId || edit.track_id === retryTrackId)
      : null;
  const restored = [];
  for (const edit of retryJobs || [])
    if (edit.expected.__restore) restored.push(await restore(edit, true));
  // Only a structural validation refusal enables this read-only fallback. Lock/write/hash
  // failures must remain failures, and existing unfinished-save records stay intact.
  if (workerData.mode === 'repair' && workerData.data.length === 1) {
    const edit = workerData.data[0];
    const row = db.prepare('SELECT * FROM "audio-tracks" WHERE track_id=?').get(edit.track_id);
    if (!row || row.audiotrack !== edit.id) throw new Error('The catalog track changed.');
    if (!row.error && !pendingTagSaveSummary(db).some((file) => file.track_id === edit.track_id))
      throw new Error('This track no longer needs recovery.');
    try {
      await readRepairSnapshot(edit.id);
    } catch (error) {
      if (error.code !== 'UNVERIFIED_MPEG_BOUNDARY') throw error;
      const before = await fs.stat(edit.id);
      const parsed = await parseMeta([edit], 'mod', findRoot, () => {}, readExtendedMpeg);
      const recovered = parsed[0];
      if (!recovered?.error?.startsWith('Audio information recovered;'))
        throw new Error(recovered?.error || 'Extended recovery failed.');
      const after = await fs.stat(edit.id);
      if (
        before.mtimeMs !== after.mtimeMs ||
        before.size !== after.size ||
        before.ino !== after.ino
      )
        throw new Error('The file changed during recovery. Catalog was not updated.');
      const saved = updateFiles(db, parsed);
      if (!saved.success || saved.files?.length !== 1)
        throw new Error(saved.message || 'Catalog update failed.');
      return {
        status: 'success',
        operation: 'read-recovery',
        passed: [{ track_id: edit.track_id, track: edit.id }],
        failed: [],
        outcomes: [
          {
            track_id: edit.track_id,
            id: edit.id,
            operation: 'read-recovery',
            success: true,
            outcome: 'Metadata/audio information recovered; file unchanged',
            error: recovered.error
          }
        ],
        res: saved,
        pending: pendingTagSaveSummary(db)
      };
    }
  }
  const backups = new Map();
  const expectations = new Map();
  const rebuilding = workerData.mode === 'rebuild';
  const repairing = workerData.mode === 'repair';
  const report = await runTagSaveBatch({
    db,
    edits: workerData.data,
    retry: workerData.mode === 'recover',
    ...(retryJobs ? { jobs: retryJobs.filter((edit) => !edit.expected.__restore) } : {}),
    expect:
      rebuilding || repairing
        ? async (edit) => {
            const row = db
              .prepare('SELECT error FROM "audio-tracks" WHERE track_id=?')
              .get(edit.track_id);
            if (
              !row?.error &&
              !pendingTagSaveSummary(db).some((file) => file.track_id === edit.track_id)
            )
              throw new Error(
                'This track no longer has an error or unfinished save. No tags were rebuilt.'
              );
            // Refuse a no-op before the journal can replace the user's unfinished edit.
            if (repairing) assertTagRepairNeeded(edit.id);
            const expected = repairing
              ? { __repair: { snapshot: await readRepairSnapshot(edit.id) } }
              : { __rebuild: {}, pictures: [], title: null, performers: null, album: null };
            expectations.set(edit.track_id, expected);
            return expected;
          }
        : expectedTagValues,
    write: async (edit) => {
      if (!rebuilding && !repairing) return updateTags(db, [edit], workerData.logDir);
      const repaired = await rebuildTrackTags(edit.id, {
        preserveTags: repairing,
        onReady: repairing ? (info) => rememberRepairBackup(db, edit, info) : undefined,
        onBackup: (file) => {
          backups.set(edit.track_id, file);
          const expected = expectations.get(edit.track_id);
          (expected.__repair || expected.__rebuild).backupPath = file;
          createTagSaveJournal(db).begin(edit, expected);
        }
      });
      if (repairing)
        db.prepare(
          "UPDATE tag_repair_backups SET status='available' WHERE track_id=? AND backup_path=?"
        ).run(edit.track_id, repaired.backupPath);
      return { errors: [] };
    },
    verify: verifyTagValues,
    parse: (files) => parseMeta(files, 'mod', findRoot),
    save: (files) => updateFiles(db, files),
    inspect: (file) => fs.stat(file)
  });
  const recoveredOperation = report.outcomes[0]?.operation;
  if (
    rebuilding ||
    repairing ||
    (report.outcomes.length &&
      ['rebuild', 'repair'].includes(recoveredOperation) &&
      report.outcomes.every((file) => file.operation === recoveredOperation))
  ) {
    report.operation = repairing ? 'repair' : rebuilding ? 'rebuild' : recoveredOperation;
    for (const outcome of report.outcomes)
      outcome.backupPath = backups.get(outcome.track_id) || outcome.backupPath;
  }
  if (restored.length) {
    const reports = [...restored, report];
    const outcomes = reports.flatMap((item) => item.outcomes);
    const passed = reports.flatMap((item) => item.passed),
      failed = reports.flatMap((item) => item.failed);
    return {
      status: failed.length ? (passed.length ? 'partial_status' : 'failed') : 'success',
      recovery: true,
      ...(outcomes.every((item) => item.operation === 'restore') ? { operation: 'restore' } : {}),
      passed,
      failed,
      outcomes,
      res: { success: !failed.length, files: reports.flatMap((item) => item.res.files) },
      pending: pendingTagSaveSummary(db)
    };
  }
  return report;
};

parentPort.on('message', async () => {
  try {
    const finalResult = await run();
    parentPort.postMessage(finalResult);
  } catch (error) {
    console.error('caught in worker end: ', error);
    parentPort.postMessage({
      status: 'error',
      message: 'Worker execution failed',
      affected: (workerData.data || [])
        .filter(Boolean)
        .map((file) => ({ track_id: file.track_id, id: file.id })),
      error: error instanceof Error ? error.message : String(error),
      stack: error?.stack || null
    });
  } finally {
    db.close();
    process.exit(0);
  }
});
