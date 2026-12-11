import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { randomUUID } from 'node:crypto';
import {
  catalogTables,
  validateCatalogTables,
  ensureCatalogIndexes,
  createTagRepairBackupsTable
} from './catalogSchema.js';

export const catalogMigrations = [
  {
    version: 1,
    name: 'Adopt the existing catalog and tag-save journal',
    up(db) {
      for (const [, ddl] of catalogTables) db.exec(ddl);
    }
  },
  {
    version: 2,
    name: 'Retain original backups after tag repairs',
    up(db) {
      db.exec(createTagRepairBackupsTable);
    }
  }
];
export const CURRENT_SCHEMA_VERSION = catalogMigrations.at(-1).version;
export const SCHEMA_TOO_NEW = 'CATALOG_SCHEMA_TOO_NEW';
export const MIGRATION_FAILED = 'CATALOG_MIGRATION_FAILED';

export function assertSupportedSchema(db, supported = CURRENT_SCHEMA_VERSION) {
  const version = db.pragma('user_version', { simple: true });
  if (version > supported) {
    const error = new Error(
      `This catalog uses schema version ${version}, but this Music Molecule version supports up to ${supported}. Open it with the newer Music Molecule version. The catalog has not been downgraded.`
    );
    error.code = SCHEMA_TOO_NEW;
    throw error;
  }
  return version;
}

function snapshotBeforeUpgrade(db, from, to, backupDirectory) {
  // VACUUM INTO creates a consistent standalone SQLite snapshot, including WAL
  // content. Never copy an open .db file without its WAL. The target is unique.
  if (!db.name || db.name === ':memory:') return null;
  const hasData = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1")
    .get();
  if (!hasData) return null;
  const directory = path.join(
    backupDirectory || path.join(path.dirname(db.name), 'backups'),
    'schema-upgrades'
  );
  fs.mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = path.join(directory, `schema-${stamp}-v${from}-to-v${to}-${randomUUID()}.db`);
  try {
    db.prepare('VACUUM main INTO ?').run(filename);
    // Flush the completed snapshot before committing any schema changes.
    const descriptor = fs.openSync(filename, 'r+');
    try {
      fs.fsyncSync(descriptor);
    } finally {
      fs.closeSync(descriptor);
    }
    return filename;
  } catch (error) {
    try {
      fs.unlinkSync(filename);
    } catch {
      /* Only this operation's unique output. */
    }
    throw error;
  }
}

export function migrateCatalog(
  db,
  { backupDirectory, migrations = catalogMigrations, platform = process.platform } = {}
) {
  if (
    !migrations.length ||
    migrations.some((step, index) => step.version !== index + 1 || typeof step.up !== 'function')
  )
    throw new Error('Catalog migrations must be ordered and contiguous from version 1.');
  const target = migrations.at(-1).version;
  const before = assertSupportedSchema(db, target);
  let backup;
  try {
    if (before < target) backup = snapshotBeforeUpgrade(db, before, target, backupDirectory);
    return db
      .transaction(() => {
        // Re-read after obtaining the write lock: another instance may have upgraded.
        const current = assertSupportedSchema(db, target);
        if (current === 0) {
          const existing = db
            .prepare(
              "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )
            .all();
          if (
            existing.length &&
            !existing.some(({ name }) => catalogTables.some(([table]) => name === table))
          )
            throw new Error('This database is not a recognized Music Molecule catalog.');
        }
        for (const step of migrations) {
          if (step.version <= current) continue;
          step.up(db);
          db.pragma(`user_version = ${step.version}`);
        }
        validateCatalogTables(db);
        ensureCatalogIndexes(db, platform);
        return { from: current, to: target, ...(backup ? { backup } : {}) };
      })
      .immediate();
  } catch (cause) {
    if (cause.code === SCHEMA_TOO_NEW) throw cause;
    const error = new Error(
      `The catalog update could not finish: ${cause.message}. No upgrade was committed.${backup ? ` Safety snapshot: ${backup}` : ''}`
    );
    error.code = MIGRATION_FAILED;
    error.cause = cause;
    throw error;
  }
}
