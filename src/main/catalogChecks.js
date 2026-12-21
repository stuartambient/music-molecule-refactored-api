import { migrateCatalog } from './catalogMigrations.js';
import { registerLibrarySearch } from './librarySearch.js';
import { dbHealthCheck } from './dbMaintenance.js';

export function checkCatalog(db, { backupDirectory } = {}) {
  const integrity = db.pragma('integrity_check', { simple: true });
  if (integrity !== 'ok') throw new Error('Database integrity check failed: ' + integrity);
  registerLibrarySearch(db);
  const migration = migrateCatalog(db, { backupDirectory });
  if (migration.from < migration.to) console.info('Catalog schema upgraded:', migration);
  if (!dbHealthCheck(db)) throw new Error('The music catalog could not be initialized.');
  return { ok: true };
}
export { catalogStartupFailure } from './catalogStartupFailure.js';
