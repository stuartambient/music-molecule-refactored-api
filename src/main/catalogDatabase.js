import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { assertSupportedSchema } from './catalogMigrations.js';

// Main process and startup worker use the same connection configuration.
export function openCatalogDatabase(dbPath) {
  let db;
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new Database(dbPath);
    assertSupportedSchema(db);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = normal');
    db.pragma('temp_store = memory');
    return db;
  } catch (error) {
    db?.close();
    throw error;
  }
}
