import Database from 'better-sqlite3';
import { openDatabase, closeDB, dbPath, backupDirectory } from './connection.js';
import { checkCatalog, catalogStartupFailure } from './catalogChecks.js';
import { assertSupportedSchema, SCHEMA_TOO_NEW } from './catalogMigrations.js';
import { dbDiagnosticRepair } from './dbMaintenance.js';

export function initializeCatalog() {
  try {
    return checkCatalog(openDatabase(), { backupDirectory });
  } catch (error) {
    closeDB();
    return catalogStartupFailure(error);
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
