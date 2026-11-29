import Database from 'better-sqlite3';
import { openDatabase, closeDB, dbPath, backupDirectory } from './connection.js';
import { initializeDatabase } from './sql.js';
import { assertSupportedSchema, SCHEMA_TOO_NEW, MIGRATION_FAILED } from './catalogMigrations.js';
import { dbDiagnosticRepair, dbHealthCheck } from './dbMaintenance.js';

export function initializeCatalog() {
  try {
    const db = openDatabase();
    const integrity = db.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error('Database integrity check failed: ' + integrity);

    const migration = initializeDatabase({ backupDirectory });
    if (migration.from < migration.to) console.info('Catalog schema upgraded:', migration);
    if (!dbHealthCheck(db)) throw new Error('The music catalog could not be initialized.');
    return { ok: true };
  } catch (error) {
    closeDB();
    return {
      ok: false,
      error: error.message,
      ...([SCHEMA_TOO_NEW, MIGRATION_FAILED].includes(error.code)
        ? { code: error.code, repairable: false }
        : {})
    };
  }
}

export function repairCatalog() {
  let repairDB;
  try {
    closeDB();
    repairDB = new Database(dbPath, { fileMustExist: true });
    assertSupportedSchema(repairDB);
    if (!dbDiagnosticRepair(repairDB)) {
      return {
        fixed: false,
        error: 'The catalog could not be repaired. Restore a backup to continue.'
      };
    }
  } catch (error) {
    return {
      fixed: false,
      error: error.message,
      ...(error.code === SCHEMA_TOO_NEW ? { code: error.code, repairable: false } : {})
    };
  } finally {
    repairDB?.close();
  }

  const status = initializeCatalog();
  return {
    fixed: status.ok,
    error: status.error,
    ...(status.repairable === false ? { repairable: false, code: status.code } : {})
  };
}
