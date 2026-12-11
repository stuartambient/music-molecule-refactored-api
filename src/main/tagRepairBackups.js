import { createTagSaveJournal, pendingTagSaveSummary } from './tagSaveJournal.js';
import { hashTrackFile, restoreTrackBackup, readExtendedMpeg } from './rebuildTrackTags.js';
import { sameCatalogPath } from './catalogPaths.js';

export function rememberRepairBackup(db, edit, info) {
  db.prepare(
    `INSERT INTO tag_repair_backups
    (track_id,file_path,backup_path,original_hash,repaired_hash,status,safety_path,updated_at)
    VALUES (?,?,?,?,?,'prepared',NULL,?) ON CONFLICT(track_id) DO UPDATE SET
    file_path=excluded.file_path,backup_path=excluded.backup_path,original_hash=excluded.original_hash,
    repaired_hash=excluded.repaired_hash,status='prepared',safety_path=NULL,updated_at=excluded.updated_at`
  ).run(
    edit.track_id,
    edit.id,
    info.backupPath,
    info.originalHash,
    info.repairedHash,
    new Date().toISOString()
  );
}
export function getRepairBackup(db, id) {
  return db
    .prepare(
      `SELECT b.*, a.audiotrack FROM tag_repair_backups b
    JOIN "audio-tracks" a ON a.track_id=b.track_id WHERE b.track_id=? AND b.status='available'`
    )
    .get(id);
}
export function repairBackupSummaries(db) {
  return db
    .prepare(
      `SELECT b.track_id, b.file_path AS id, b.backup_path AS backupPath,
    b.safety_path AS safetyPath, a.audiotrack AS currentPath FROM tag_repair_backups b JOIN "audio-tracks" a ON a.track_id=b.track_id
    WHERE b.status='available' ORDER BY b.updated_at DESC`
    )
    .all()
    .filter((row) => sameCatalogPath(row.currentPath, row.id))
    .map((row) => ({
      track_id: row.track_id,
      id: row.id,
      backupPath: row.backupPath,
      safetyPath: row.safetyPath
    }));
}

export async function runRestoreOriginal({ db, edit, retry = false, parse, save }) {
  const journal = createTagSaveJournal(db);
  const outcome = {
    track_id: edit.track_id,
    id: edit.id,
    operation: 'restore',
    success: false,
    write: { status: retry ? 'not_repeated' : 'not_started' },
    verification: { status: 'unavailable' },
    catalog: { status: 'not_started' }
  };
  const rows = [];
  let expected = retry ? edit.expected : null;
  try {
    const row = db
      .prepare('SELECT audiotrack FROM "audio-tracks" WHERE track_id=?')
      .get(edit.track_id);
    if (!sameCatalogPath(row?.audiotrack, edit.id))
      throw new Error('The catalog file changed. Open it again.');
    if (!retry) {
      const backup = getRepairBackup(db, edit.track_id);
      if (
        !backup ||
        !sameCatalogPath(backup.file_path, edit.id) ||
        (edit.backupRevision && edit.backupRevision !== backup.updated_at) ||
        (edit.backupPath && edit.backupPath !== backup.backup_path)
      )
        throw new Error('The repair backup changed. Review it again before restoring.');
      expected = {
        __restore: { backupPath: backup.backup_path, originalHash: backup.original_hash }
      };
      journal.begin(edit, expected);
      await restoreTrackBackup(edit.id, expected.__restore, {
        onSafety(info) {
          Object.assign(expected.__restore, info);
          journal.begin(edit, expected);
          db.prepare('UPDATE tag_repair_backups SET safety_path=? WHERE track_id=?').run(
            info.safetyPath,
            edit.track_id
          );
        }
      });
      outcome.write.status = 'restored';
    }
    const restore = expected.__restore;
    outcome.backupPath = restore.backupPath;
    outcome.safetyPath = restore.safetyPath;
    if ((await hashTrackFile(edit.id)) !== restore.originalHash)
      throw new Error(
        'The current file does not match the original backup. Restore was not confirmed.'
      );
    outcome.verification = { status: 'confirmed' };
    let parsed = (await parse([edit]))[0];
    if (!parsed) throw new Error('No metadata was returned for the restored file.');
    if (parsed.error) {
      const originalError = parsed.error;
      const recovered = (await parse([edit], readExtendedMpeg))[0];
      if (recovered?.error?.startsWith('Audio information recovered;'))
        parsed = { ...recovered, error: originalError };
    }
    if ((await hashTrackFile(edit.id)) !== restore.originalHash)
      throw new Error('The restored file changed during catalog refresh.');
    db.transaction(() => {
      const result = save([parsed]);
      if (!result?.success || !result.files?.[0])
        throw new Error(result?.message || 'Catalog refresh failed.');
      rows.push(result.files[0]);
      db.prepare(
        "UPDATE tag_repair_backups SET status='restored',safety_path=?,updated_at=? WHERE track_id=? AND backup_path=?"
      ).run(
        restore.safetyPath || null,
        new Date().toISOString(),
        edit.track_id,
        restore.backupPath
      );
      journal.finish(edit.track_id);
    }).immediate();
    outcome.restoredTrackError = parsed.error || null;
    outcome.catalog.status = 'updated';
    outcome.success = true;
    outcome.outcome = 'Original restored; catalog refreshed';
  } catch (error) {
    rows.length = 0;
    outcome.error = error.message || String(error);
    outcome.safetyPath = expected?.__restore?.safetyPath || error.safetyPath;
    outcome.backupPath = expected?.__restore?.backupPath;
    outcome.outcome =
      outcome.verification.status === 'confirmed'
        ? 'Original restored; catalog refresh needs attention'
        : 'Restore not confirmed';
    if (outcome.verification.status === 'confirmed')
      outcome.catalog = { status: 'failed', error: outcome.error };
    journal.failed(edit.track_id, outcome.error);
  }
  return {
    status: outcome.success ? 'success' : 'failed',
    operation: 'restore',
    recovery: retry,
    passed: outcome.success ? [{ track_id: edit.track_id, track: edit.id }] : [],
    failed: outcome.success ? [] : [{ track_id: edit.track_id, id: edit.id, error: outcome.error }],
    outcomes: [outcome],
    res: { success: outcome.success, files: rows },
    pending: pendingTagSaveSummary(db)
  };
}
